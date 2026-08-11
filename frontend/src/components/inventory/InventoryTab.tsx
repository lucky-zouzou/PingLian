import React, { useState, useMemo, useCallback } from 'react';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { useAuth } from '../../contexts/AuthContext';
import { useInventory, useSkuPrices, useSkuCatalog } from '../../hooks/useData';
import { updateInventoryQty } from '../../lib/api';
import { WAREHOUSES, ALL_CHANNELS, DEFAULT_UNIT_PRICE, SELLTHROUGH_ALERT_DAYS } from '../../lib/constants';
import { InventoryImportModal } from './InventoryImportModal';
import { Upload, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import type { InventoryRecord, Warehouse, Channel } from '../../types/database';

const fmt = (n: number): string => n.toLocaleString('zh-CN');
const normalizeDate = (s: string) => s.replace(/\//g, '-');
const daysBetween = (a: string, b: string) => Math.round((new Date(`${normalizeDate(b)}T00:00:00Z`).getTime() - new Date(`${normalizeDate(a)}T00:00:00Z`).getTime()) / 86400000);
const todayStr = (): string => {
  const d = new Date();
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
};

// 库龄 → 库存状态
const getStockStatus = (age: number): { label: string; tone: string } => {
  if (age <= 30) return { label: '健康', tone: '#22c55e' };
  if (age <= 50) return { label: '观察', tone: '#64748b' };
  if (age <= 60) return { label: '预警', tone: '#f59e0b' };
  return { label: '超期', tone: '#ef4444' };
};

export function InventoryTab() {
  const { isAdmin, siteScoped, site: userSite, channel: userChannel } = useAuth();
  const [siteFilter, setSiteFilter] = useState<string>(siteScoped && userSite ? userSite : '全部');
  const [channelFilter, setChannelFilter] = useState<string>(siteScoped && userChannel ? userChannel : '全部');
  const [skuSearch, setSkuSearch] = useState('');
  const [hideZero, setHideZero] = useState(false);
  const [showImport, setShowImport] = useState(false);

  // Pagination
  const PAGE_SIZE = 20;
  const [page, setPage] = useState(1);

  // Sorting
  const [sortKey, setSortKey] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  // 表格数据（按筛选条件）
  const effectiveSite = siteFilter !== '全部' ? siteFilter : null;
  const effectiveChannel = channelFilter !== '全部' ? channelFilter : null;
  const { data: inventory, loading, error, refetch } = useInventory(effectiveSite, effectiveChannel);

  // 总览数据（全量，不受筛选影响；RLS 自动限制运营可见范围）
  const { data: allInventory, refetch: refetchAll } = useInventory(null, null);

  // SKU 单价
  const { prices: skuPrices } = useSkuPrices();

  // SKU 目录（用于新增弹窗下拉选择）
  const { data: skuCatalog } = useSkuCatalog();

  const canAdjust = isAdmin || (siteScoped && userSite && userChannel);

  // 点击总览卡片 → 设置筛选到该站点
  const handleCellClick = (site: Warehouse, _channel: Channel) => {
    if (siteScoped) return;
    setSiteFilter(site);
    setChannelFilter(_channel);
  };

  // ---- 富化库存行：附加负责人、库龄、状态、单价 ----
  const enrichedRows = useMemo(() => {
    const today = todayStr();
    return inventory.map((r) => {
      const age = r.arrived_at ? daysBetween(r.arrived_at, today) : null;
      const status = age != null ? getStockStatus(age) : null;
      const price = skuPrices[r.sku] ?? DEFAULT_UNIT_PRICE;
      return { ...r, age, status, price };
    });
  }, [inventory, skuPrices]);

  // ---- 表格筛选 + 排序 ----
  const filtered = useMemo(() => {
    let rows = enrichedRows;
    if (skuSearch.trim()) {
      const q = skuSearch.toLowerCase();
      rows = rows.filter((r) => r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q));
    }
    if (hideZero) {
      rows = rows.filter((r) => r.qty > 0);
    }
    // 排序
    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        let va: unknown, vb: unknown;
        if (sortKey === 'age') {
          va = a.age ?? -1; vb = b.age ?? -1;
        } else if (sortKey === 'status') {
          va = a.age ?? -1; vb = b.age ?? -1;
        } else {
          va = (a as unknown as Record<string, unknown>)[sortKey] ?? '';
          vb = (b as unknown as Record<string, unknown>)[sortKey] ?? '';
        }
        if (typeof va === 'string' && typeof vb === 'string') {
          return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
        }
        const na = Number(va), nb = Number(vb);
        return sortDir === 'asc' ? na - nb : nb - na;
      });
    }
    return rows;
  }, [enrichedRows, skuSearch, hideZero, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const stats = useMemo(() => {
    const total = filtered.reduce((s, r) => s + r.qty, 0);
    const uniqueSkus = new Set(filtered.map((r) => r.sku)).size;
    return { total, uniqueSkus };
  }, [filtered]);

  // ---- Inline edit handlers ----
  const startEdit = useCallback((record: InventoryRecord) => {
    setEditingId(record.id);
    setEditValue(String(record.qty));
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
    setEditValue('');
  }, []);

  const saveEdit = useCallback(async (record: InventoryRecord) => {
    const newQty = parseInt(editValue, 10);
    if (isNaN(newQty) || newQty < 0) {
      cancelEdit();
      return;
    }
    try {
      await updateInventoryQty(record.id, newQty);
      refetch();
      refetchAll();
    } catch (e) {
      console.error('库存更新失败', e);
    }
    cancelEdit();
  }, [editValue, refetch, refetchAll, cancelEdit]);

  const handleEditKey = useCallback((e: React.KeyboardEvent, record: InventoryRecord) => {
    if (e.key === 'Enter') saveEdit(record);
    if (e.key === 'Escape') cancelEdit();
  }, [saveEdit, cancelEdit]);

  const handleImported = () => {
    setShowImport(false);
    refetch();
    refetchAll();
  };

  // ---- 下载导入模版 ----
  const downloadTemplate = () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['SKU', '库存(件)', '到仓日期'],
      ['H001-1-BLACK-L', 100, '2026/08/11'],
      ['204-BLACK-F', 50, '2026/08/11'],
    ]);
    ws['!cols'] = [{ wch: 22 }, { wch: 12 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, '库存数据');
    XLSX.writeFile(wb, '库存导入模版.xlsx');
  };

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const sortArrow = (key: string) => {
    if (sortKey !== key) return <span style={{ color: '#cbd5e1', marginLeft: 2 }}> ⇅</span>;
    return <span style={{ color: '#6366f1', marginLeft: 2 }}>{sortDir === 'asc' ? ' ↑' : ' ↓'}</span>;
  };

  if (loading) return <div style={{ padding: 20, color: '#94a3b8' }}><LoadingSpinner /></div>;
  if (error) return <div style={{ padding: 20, color: '#ef4444' }}>加载失败: {error}</div>;

  return (
    <div>
      {/* Title + Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>库存管理</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setShowImport(true)} style={primaryBtnStyle}>
            <Upload size={14} /> 批量导入
          </button>
          <button onClick={downloadTemplate} style={outlineBtnStyle}>
            <Download size={14} /> 下载模版
          </button>
        </div>
      </div>

      {/* ===== 10个虚拟仓库库存总览 · 5站点 × TikTok/Shopee ===== */}
      {!siteScoped && (
        <div style={{
          background: '#fff',
          border: '1px solid #e2e8f0',
          borderRadius: 12,
          padding: '16px 20px',
          marginBottom: 20,
        }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#475569', marginBottom: 12 }}>
            10个虚拟仓库库存总览 · 5站点 × TikTok/Shopee
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12 }}>
            {WAREHOUSES.map((w) => {
              const tiktokQty = allInventory
                .filter((r) => r.warehouse === w && r.channel === 'TikTok')
                .reduce((a, r) => a + r.qty, 0);
              const shopeeQty = allInventory
                .filter((r) => r.warehouse === w && r.channel === 'Shopee')
                .reduce((a, r) => a + r.qty, 0);
              const siteTotal = tiktokQty + shopeeQty;

              return (
                <div
                  key={w}
                  onClick={() => handleCellClick(w, 'TikTok')}
                  style={{
                    background: '#eef2ff',
                    border: '1px solid #e0e7ff',
                    borderRadius: 8,
                    padding: '12px 14px',
                    cursor: 'pointer',
                    transition: 'border-color 0.15s',
                  }}
                  onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.borderColor = '#c7d2fe'; }}
                  onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.borderColor = '#e0e7ff'; }}
                  title={`点击筛选 ${w}`}
                >
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#334155', marginBottom: 10 }}>
                    {w}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, fontSize: 12 }}>
                    <span style={{ color: '#94a3b8' }}>TikTok</span>
                    <span style={{ fontWeight: 500, color: '#1e293b', fontVariantNumeric: 'tabular-nums' }}>
                      {fmt(tiktokQty)} 件
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                    <span style={{ color: '#94a3b8' }}>Shopee</span>
                    <span style={{ fontWeight: 500, color: '#1e293b', fontVariantNumeric: 'tabular-nums' }}>
                      {fmt(shopeeQty)} 件
                    </span>
                  </div>
                  <div style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    marginTop: 6, paddingTop: 6,
                    borderTop: '1px solid #f1f5f9',
                    fontSize: 12,
                  }}>
                    <span style={{ color: '#94a3b8' }}>合计</span>
                    <span style={{ fontWeight: 600, color: '#6366f1', fontVariantNumeric: 'tabular-nums' }}>
                      {fmt(siteTotal)} 件
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12, marginBottom: 20 }}>
        <StatCard label="当前筛选 SKU 数" value={fmt(stats.uniqueSkus)} />
        <StatCard label="当前筛选库存（件）" value={fmt(stats.total)} />
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        {!siteScoped && (
          <select value={siteFilter} onChange={(e) => { setSiteFilter(e.target.value); setChannelFilter('全部'); setPage(1); }}
            style={selectFieldStyle}>
            <option value="全部">全部站点</option>
            {WAREHOUSES.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        )}
        {!siteScoped && (
          <select value={channelFilter} onChange={(e) => { setChannelFilter(e.target.value); setPage(1); }}
            style={selectFieldStyle}>
            <option value="全部">全部渠道</option>
            {ALL_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
        <input value={skuSearch} onChange={(e) => { setSkuSearch(e.target.value); setPage(1); }} placeholder="搜索 SKU 或名称..."
          style={{ padding: '7px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, outline: 'none', width: 200 }} />
        <label style={{ fontSize: 13, color: '#475569', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={hideZero} onChange={(e) => { setHideZero(e.target.checked); setPage(1); }} />
          隐藏零库存
        </label>
        {canAdjust && (
          <span style={{ fontSize: 12, color: '#94a3b8' }}>· 点击库存数字可直接修改</span>
        )}
      </div>

      {/* Table */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'auto' }}>
        {/* 库龄状态图例 */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 14, padding: '8px 14px', borderBottom: '1px solid #e2e8f0', fontSize: 11, color: '#94a3b8' }}>
          <span style={{ marginRight: 4 }}>库龄状态：</span>
          {[
            { label: '健康 (≤30天)', color: '#22c55e' },
            { label: '观察 (31-50天)', color: '#64748b' },
            { label: '预警 (51-60天)', color: '#f59e0b' },
            { label: '超期 (>60天)', color: '#ef4444' },
          ].map((s) => (
            <span key={s.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: s.color, display: 'inline-block' }} />
              {s.label}
            </span>
          ))}
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              <th onClick={() => handleSort('warehouse')} style={{ ...thStyle, cursor: 'pointer', userSelect: 'none' }}>仓库{sortArrow('warehouse')}</th>
              <th onClick={() => handleSort('channel')} style={{ ...thStyle, cursor: 'pointer', userSelect: 'none' }}>渠道{sortArrow('channel')}</th>
              <th style={thStyle}>运营负责人</th>
              <th onClick={() => handleSort('sku')} style={{ ...thStyle, cursor: 'pointer', userSelect: 'none' }}>SKU{sortArrow('sku')}</th>
              <th onClick={() => handleSort('name')} style={{ ...thStyle, cursor: 'pointer', userSelect: 'none' }}>商品名称{sortArrow('name')}</th>
              <th onClick={() => handleSort('qty')} style={{ ...thStyle, textAlign: 'right', cursor: 'pointer', userSelect: 'none' }}>库存(件){sortArrow('qty')}</th>
              <th onClick={() => handleSort('arrived_at')} style={{ ...thStyle, textAlign: 'right', cursor: 'pointer', userSelect: 'none' }}>到仓日期{sortArrow('arrived_at')}</th>
              <th onClick={() => handleSort('age')} style={{ ...thStyle, textAlign: 'right', cursor: 'pointer', userSelect: 'none' }}>库龄(天){sortArrow('age')}</th>
              <th onClick={() => handleSort('status')} style={{ ...thStyle, cursor: 'pointer', userSelect: 'none' }}>状态{sortArrow('status')}</th>
            </tr>
          </thead>
          <tbody>
            {paged.map((r) => {
              const isEditing = editingId === r.id;
              return (
                <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={tdStyle}>{r.warehouse}</td>
                  <td style={tdStyle}>{r.channel}</td>
                  <td style={{ ...tdStyle, color: '#94a3b8' }}>—</td>
                  <td style={{ ...tdStyle, fontFamily: 'monospace', fontSize: 12 }}>{r.sku}</td>
                  <td style={{ ...tdStyle, color: '#64748b' }}>{r.name || '—'}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {isEditing ? (
                      <input
                        type="number"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => handleEditKey(e, r)}
                        onBlur={() => saveEdit(r)}
                        autoFocus
                        min="0"
                        style={{
                          width: 80, textAlign: 'right', padding: '4px 8px',
                          border: '2px solid #6366f1', borderRadius: 6, fontSize: 13, outline: 'none',
                        }}
                      />
                    ) : (
                      <span
                        onClick={() => canAdjust && startEdit(r)}
                        style={{
                          color: '#334155',
                          cursor: canAdjust ? 'pointer' : 'default',
                          padding: '2px 4px',
                          borderRadius: 4,
                          transition: 'background 0.1s',
                        }}
                        title={canAdjust ? '点击修改库存数量' : undefined}
                      >
                        {fmt(r.qty)}
                      </span>
                    )}
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: '#94a3b8' }}>{r.arrived_at || '—'}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#64748b' }}>
                    {r.age != null ? r.age : '—'}
                  </td>
                  <td style={tdStyle}>
                    {r.status ? (
                      <span style={{
                        background: r.status.tone + '18',
                        color: r.status.tone,
                        padding: '2px 10px',
                        borderRadius: 4,
                        fontWeight: 600,
                        fontSize: 11,
                      }}>
                        {r.status.label}
                      </span>
                    ) : (
                      <span style={{ color: '#94a3b8' }}>—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>暂无库存数据</div>
        )}
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6, padding: '10px 16px', borderTop: '1px solid #e2e8f0', fontSize: 13 }}>
            <button onClick={() => setPage(1)} disabled={page === 1} style={pageBtnStyle}>首页</button>
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} style={pageBtnStyle}>上一页</button>
            <span style={{ color: '#64748b', padding: '0 8px' }}>第 {page} / {totalPages} 页</span>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} style={pageBtnStyle}>下一页</button>
            <button onClick={() => setPage(totalPages)} disabled={page === totalPages} style={pageBtnStyle}>末页</button>
            <span style={{ color: '#94a3b8', marginLeft: 8 }}>共 {filtered.length} 条</span>
          </div>
        )}
      </div>

      {/* ===== Import Modal ===== */}
      {showImport && (
        <InventoryImportModal
          onClose={() => setShowImport(false)}
          onImported={handleImported}
          siteScoped={siteScoped}
          lockedSite={userSite}
          lockedChannel={userChannel}
          skuCatalog={skuCatalog || []}
        />
      )}

    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ padding: '16px 20px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10 }}>
      <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: '#1e293b', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
    </div>
  );
}

// ---- Shared styles ----
const thStyle: React.CSSProperties = { textAlign: 'left', padding: '10px 14px', fontWeight: 600, color: '#64748b', fontSize: 12 };
const tdStyle: React.CSSProperties = { padding: '8px 14px', color: '#334155' };
const selectFieldStyle: React.CSSProperties = {
  padding: '7px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, outline: 'none', background: '#fff',
};
const primaryBtnStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6,
  padding: '8px 16px', background: '#6366f1', color: '#fff',
  border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer',
};
const outlineBtnStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6,
  padding: '8px 16px', background: '#fff', color: '#475569',
  border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, cursor: 'pointer',
};
const pageBtnStyle: React.CSSProperties = {
  padding: '4px 10px', fontSize: 12, borderRadius: 6,
  border: '1px solid #e2e8f0', background: '#fff', color: '#475569',
  cursor: 'pointer',
};
