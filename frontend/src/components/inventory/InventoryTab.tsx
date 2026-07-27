import React, { useState, useMemo, useCallback } from 'react';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { useAuth } from '../../contexts/AuthContext';
import { useInventory, useSkuPrices } from '../../hooks/useData';
import { updateInventoryQty, insertInventoryRecord } from '../../lib/api';
import { WAREHOUSES, ALL_CHANNELS, DEFAULT_UNIT_PRICE, SELLTHROUGH_ALERT_DAYS } from '../../lib/constants';
import { InventoryImportModal } from './InventoryImportModal';
import { Upload, RefreshCw, Plus, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import type { InventoryRecord, Warehouse, Channel } from '../../types/database';

const fmt = (n: number): string => n.toLocaleString('zh-CN');
const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86400000);
const todayStr = (): string => new Date().toISOString().slice(0, 10);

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
  const [showAdd, setShowAdd] = useState(false);

  // Add form state
  const [addWarehouse, setAddWarehouse] = useState<string>(siteScoped && userSite ? userSite : WAREHOUSES[0]);
  const [addChannel, setAddChannel] = useState<string>(siteScoped && userChannel ? userChannel : 'TikTok');
  const [addSku, setAddSku] = useState('');
  const [addName, setAddName] = useState('');
  const [addQty, setAddQty] = useState('');
  const [addArrivedAt, setAddArrivedAt] = useState(todayStr());
  const [addError, setAddError] = useState('');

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

  // ---- 表格筛选 ----
  const filtered = useMemo(() => {
    let rows = enrichedRows;
    if (skuSearch.trim()) {
      const q = skuSearch.toLowerCase();
      rows = rows.filter((r) => r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q));
    }
    if (hideZero) {
      rows = rows.filter((r) => r.qty > 0);
    }
    return rows;
  }, [enrichedRows, skuSearch, hideZero]);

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

  // ---- Add single record ----
  const handleAdd = async () => {
    setAddError('');
    if (!addSku.trim()) { setAddError('请输入 SKU'); return; }
    const qty = parseInt(addQty, 10);
    if (isNaN(qty) || qty < 0) { setAddError('请输入有效数量'); return; }
    if (!canAdjust) return;

    try {
      await insertInventoryRecord({
        warehouse: addWarehouse,
        channel: addChannel,
        sku: addSku.trim(),
        name: addName.trim(),
        qty,
        arrivedAt: addArrivedAt,
      });
      setAddSku(''); setAddName(''); setAddQty(''); setAddArrivedAt(todayStr());
      setShowAdd(false);
      refetch();
      refetchAll();
    } catch (e) {
      setAddError(`添加失败: ${(e as Error).message}`);
    }
  };

  const handleImported = () => {
    setShowImport(false);
    refetch();
    refetchAll();
  };

  // ---- 下载导入模版 ----
  const downloadTemplate = () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['SKU', '商品名称', '库存(件)', '到仓日期'],
      ['H001-1-BLACK-L', '龙耀布包-黑色-大号', 100, '2026-07-09'],
      ['204-BLACK-F', '女士斜挎包', 50, '2026-07-09'],
    ]);
    ws['!cols'] = [{ wch: 22 }, { wch: 28 }, { wch: 12 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, '库存数据');
    XLSX.writeFile(wb, '库存导入模版.xlsx');
  };

  if (loading) return <div style={{ padding: 20, color: '#94a3b8' }}><LoadingSpinner /></div>;
  if (error) return <div style={{ padding: 20, color: '#ef4444' }}>加载失败: {error}</div>;

  return (
    <div>
      {/* Title + Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>库存管理</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => { refetch(); refetchAll(); }} style={outlineBtnStyle}><RefreshCw size={14} /> 刷新</button>
          {canAdjust && (
            <button onClick={() => { setShowAdd(true); setAddWarehouse(siteScoped && userSite ? userSite : WAREHOUSES[0]); setAddChannel(siteScoped && userChannel ? userChannel : 'TikTok'); setAddSku(''); setAddName(''); setAddQty(''); setAddArrivedAt(todayStr()); setAddError(''); }} style={outlineBtnStyle}>
              <Plus size={14} /> 新增
            </button>
          )}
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
          <select value={siteFilter} onChange={(e) => { setSiteFilter(e.target.value); setChannelFilter('全部'); }}
            style={selectFieldStyle}>
            <option value="全部">全部站点</option>
            {WAREHOUSES.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        )}
        {!siteScoped && (
          <select value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)}
            style={selectFieldStyle}>
            <option value="全部">全部渠道</option>
            {ALL_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
        <input value={skuSearch} onChange={(e) => setSkuSearch(e.target.value)} placeholder="搜索 SKU 或名称..."
          style={{ padding: '7px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, outline: 'none', width: 200 }} />
        <label style={{ fontSize: 13, color: '#475569', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} />
          隐藏零库存
        </label>
        {canAdjust && (
          <span style={{ fontSize: 12, color: '#94a3b8' }}>· 点击库存数字可直接修改</span>
        )}
      </div>

      {/* Table */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              <th style={thStyle}>仓库</th>
              <th style={thStyle}>渠道</th>
              <th style={thStyle}>运营负责人</th>
              <th style={thStyle}>SKU</th>
              <th style={thStyle}>商品名称</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>库存(件)</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>到仓日期</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>库龄(天)</th>
              <th style={thStyle}>状态</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, 300).map((r) => {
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
                          color: r.qty < 50 ? '#ef4444' : r.qty < 200 ? '#f59e0b' : '#334155',
                          fontWeight: r.qty < 50 ? 600 : 400,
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
      </div>

      {/* ===== Import Modal ===== */}
      {showImport && (
        <InventoryImportModal
          onClose={() => setShowImport(false)}
          onImported={handleImported}
          siteScoped={siteScoped}
          lockedSite={userSite}
          lockedChannel={userChannel}
        />
      )}

      {/* ===== Add Single Record Modal ===== */}
      {showAdd && (
        <div style={overlayStyle} onClick={(e) => { if (e.target === e.currentTarget) setShowAdd(false); }}>
          <div style={modalStyle} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: '#1e293b', marginBottom: 16 }}>新增库存记录</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={labelStyle}>仓库</label>
                  {siteScoped ? (
                    <div style={{ width: '100%', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, background: '#f1f5f9', color: '#94a3b8', boxSizing: 'border-box' }}>{userSite}（本站点）</div>
                  ) : (
                    <select value={addWarehouse} onChange={(e) => setAddWarehouse(e.target.value)} style={{ ...inputStyle, background: '#fff' }}>
                      {WAREHOUSES.map((w) => <option key={w} value={w}>{w}</option>)}
                    </select>
                  )}
                </div>
                <div>
                  <label style={labelStyle}>渠道</label>
                  {siteScoped ? (
                    <div style={{ width: '100%', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, background: '#f1f5f9', color: '#94a3b8', boxSizing: 'border-box' }}>{userChannel}（本渠道）</div>
                  ) : (
                    <select value={addChannel} onChange={(e) => setAddChannel(e.target.value)} style={{ ...inputStyle, background: '#fff' }}>
                      {ALL_CHANNELS.filter((c) => c !== '线下分销').map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  )}
                </div>
              </div>
              <div>
                <label style={labelStyle}>SKU</label>
                <input value={addSku} onChange={(e) => setAddSku(e.target.value)} placeholder="如 H001-1-BLACK-L" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>商品名称</label>
                <input value={addName} onChange={(e) => setAddName(e.target.value)} placeholder="如 龙耀布包-黑色-大号" style={inputStyle} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={labelStyle}>库存(件)</label>
                  <input type="number" value={addQty} onChange={(e) => setAddQty(e.target.value)} placeholder="0" min="0" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>到仓日期</label>
                  <input type="date" value={addArrivedAt} onChange={(e) => setAddArrivedAt(e.target.value)} style={inputStyle} />
                </div>
              </div>
              {addError && <div style={{ padding: '8px 12px', background: '#fef2f2', color: '#dc2626', borderRadius: 8, fontSize: 13 }}>{addError}</div>}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 18, justifyContent: 'flex-end' }}>
              <button onClick={() => setShowAdd(false)} style={outlineBtnStyle}>取消</button>
              <button onClick={handleAdd} style={primaryBtnStyle}>确认添加</button>
            </div>
          </div>
        </div>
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
const labelStyle: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 500, color: '#475569', marginBottom: 4 };
const inputStyle: React.CSSProperties = {
  width: '100%', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8,
  fontSize: 13, outline: 'none', boxSizing: 'border-box',
};
const overlayStyle: React.CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.3)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
};
const modalStyle: React.CSSProperties = {
  background: '#fff', borderRadius: 14, padding: 24, width: 420,
  boxShadow: '0 12px 40px rgba(0,0,0,0.15)',
};
