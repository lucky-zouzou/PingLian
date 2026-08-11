import React, { useState, useMemo, useCallback } from 'react';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar,
} from 'recharts';
import { Plus, Upload, Filter } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useSales, useInventoryForSales, useSkuPrices, useSkuCatalog } from '../../hooks/useData';
import { WAREHOUSES, ALL_CHANNELS } from '../../lib/constants';
import { SaleModal } from './SaleModal';
import { ImportSalesModal } from './ImportSalesModal';
import type { Warehouse, Channel, SalesRecord } from '../../types/database';

const fmt = (n: number): string => n.toLocaleString('zh-CN');

/** 聚合销售数据：按日期统计销量 */
function buildChartData(
  sales: SalesRecord[],
  siteFilter: string,
  channelFilter: string,
  days: number,
): { date: string; qty: number }[] {
  const today = new Date();
  const cutoff = new Date(today);
  cutoff.setDate(cutoff.getDate() - (days - 1));
  const cutoffStr = cutoff.toISOString().slice(0, 10);

  const byDate: Record<string, number> = {};
  sales.forEach((r) => {
    if (r.date < cutoffStr) return;
    if (siteFilter !== '全部' && r.site !== siteFilter) return;
    if (channelFilter !== '全部' && r.channel !== channelFilter) return;
    byDate[r.date] = (byDate[r.date] || 0) + r.qty;
  });
  return Object.entries(byDate)
    .sort()
    .map(([date, qty]) => ({ date: date.slice(5), qty }));
}

/** 按站点聚合 */
function buildBySite(sales: SalesRecord[], channelFilter: string, siteScoped: boolean, userSite: string) {
  const sites = siteScoped ? [userSite] : WAREHOUSES;
  return sites.map((s) => ({
    site: s,
    qty: sales
      .filter((r) => r.site === s && (channelFilter === '全部' || r.channel === channelFilter))
      .reduce((a, r) => a + r.qty, 0),
  }));
}

/** 按渠道聚合 */
function buildByChannel(sales: SalesRecord[], siteFilter: string, siteScoped: boolean, userChannel: string) {
  const channels = siteScoped ? [userChannel] : ALL_CHANNELS;
  return channels
    .map((c) => ({
      channel: c,
      qty: sales
        .filter((r) => r.channel === c && (siteFilter === '全部' || r.site === siteFilter))
        .reduce((a, r) => a + r.qty, 0),
    }))
    .filter((c) => c.qty > 0);
}

export function SalesTab() {
  const { role, site: userSite, channel: userChannel, isAdmin, siteScoped } = useAuth();

  // Filters
  const [siteFilter, setSiteFilter] = useState<string>(siteScoped && userSite ? userSite : '全部');
  const [channelFilter, setChannelFilter] = useState<string>(siteScoped && userChannel ? userChannel : '全部');
  const [skuSearch, setSkuSearch] = useState('');
  const [trendDays, setTrendDays] = useState<7 | 21>(7);

  // Modals
  const [showSaleModal, setShowSaleModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);

  // Pagination
  const PAGE_SIZE = 20;
  const [page, setPage] = useState(1);

  // Sorting
  const [sortKey, setSortKey] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Effective filters
  const effSite = siteFilter !== '全部' ? siteFilter : null;
  const effChannel = channelFilter !== '全部' ? channelFilter : null;

  // Data
  const { data: sales, loading, error, refetch } = useSales(effSite, effChannel);
  const { data: allInventory } = useInventoryForSales();
  const { prices } = useSkuPrices();
  const { data: skuCatalog } = useSkuCatalog();

  // SKU → 商品名称映射
  const skuNameMap = useMemo(() => {
    const map = new Map<string, string>();
    (skuCatalog || []).forEach((item) => map.set(item.sku, item.name));
    return map;
  }, [skuCatalog]);

  // Filtered + sorted data
  const filtered = useMemo(() => {
    let rows = sales;
    if (skuSearch.trim()) {
      const q = skuSearch.toLowerCase();
      rows = rows.filter((r) => r.sku.toLowerCase().includes(q));
    }
    // 排序
    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        const va = (a as unknown as Record<string, unknown>)[sortKey] ?? '';
        const vb = (b as unknown as Record<string, unknown>)[sortKey] ?? '';
        if (typeof va === 'string' && typeof vb === 'string') {
          return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
        }
        const na = Number(va), nb = Number(vb);
        return sortDir === 'asc' ? na - nb : nb - na;
      });
    }
    return rows;
  }, [sales, skuSearch, sortKey, sortDir]);

  // Stats
  const stats = useMemo(() => {
    const total = filtered.reduce((s, r) => s + r.qty, 0);
    const uniqueSkus = new Set(filtered.map((r) => r.sku)).size;
    return { total, uniqueSkus, count: filtered.length };
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  // Chart data
  const chartData = useMemo(
    () => buildChartData(sales, siteFilter, channelFilter, trendDays),
    [sales, siteFilter, channelFilter, trendDays],
  );
  const bySite = useMemo(
    () => buildBySite(sales, channelFilter, siteScoped, userSite || ''),
    [sales, channelFilter, siteScoped, userSite],
  );
  const byChannel = useMemo(
    () => buildByChannel(sales, siteFilter, siteScoped, userChannel || ''),
    [sales, siteFilter, siteScoped, userChannel],
  );

  const handleRefresh = useCallback(() => {
    refetch();
  }, [refetch]);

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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* ===== 标题 + 操作按钮 ===== */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>
          销售数据{siteScoped ? ` · ${userChannel} · ${userSite}` : ''}
        </h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {/* 筛选 */}
          <Filter size={14} style={{ color: '#94a3b8' }} />
          {siteScoped ? (
            <span style={filterBadgeStyle}>{userSite}（本站点）</span>
          ) : (
            <select value={siteFilter} onChange={(e) => { setSiteFilter(e.target.value); setPage(1); }} style={miniSelectStyle}>
              <option value="全部">全部站点</option>
              {WAREHOUSES.map((w) => <option key={w}>{w}</option>)}
            </select>
          )}
          {siteScoped ? (
            <span style={filterBadgeStyle}>{userChannel}（本渠道）</span>
          ) : (
            <select value={channelFilter} onChange={(e) => { setChannelFilter(e.target.value); setPage(1); }} style={miniSelectStyle}>
              <option value="全部">全部渠道</option>
              {ALL_CHANNELS.map((c) => <option key={c}>{c}</option>)}
            </select>
          )}
          {/* SKU 搜索 */}
          <input
            value={skuSearch}
            onChange={(e) => { setSkuSearch(e.target.value); setPage(1); }}
            placeholder="搜索 SKU"
            style={{ ...miniSelectStyle, width: 140 }}
          />
          {/* 操作 */}
          <button onClick={() => setShowSaleModal(true)} style={primaryBtnStyle}>
            <Plus size={14} /> 录入今日销售
          </button>
          <button onClick={() => setShowImportModal(true)} style={darkBtnStyle}>
            <Upload size={14} /> 批量导入
          </button>
        </div>
      </div>

      {/* ===== KPI 卡片 ===== */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
        <StatCard label="销售记录" value={fmt(stats.count)} />
        <StatCard label="总销量（件）" value={fmt(stats.total)} />
        <StatCard label="SKU 数" value={fmt(stats.uniqueSkus)} />
      </div>

      {/* ===== 图表区 ===== */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {/* 销量趋势 */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: '#334155' }}>
              近{trendDays}天销量趋势{siteFilter !== '全部' ? ` · ${siteFilter}` : '（全部站点）'}{channelFilter !== '全部' ? ` · ${channelFilter}` : ''}
            </span>
            <div style={{ display: 'flex', gap: 4 }}>
              {[7, 21].map((d) => (
                <button
                  key={d}
                  onClick={() => setTrendDays(d as 7 | 21)}
                  style={{
                    fontSize: 11, padding: '2px 8px', borderRadius: 6, border: '1px solid #e2e8f0',
                    background: trendDays === d ? '#6366f1' : '#fff',
                    color: trendDays === d ? '#fff' : '#64748b',
                    cursor: 'pointer',
                  }}
                >
                  近{d}天
                </button>
              ))}
            </div>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Line type="monotone" dataKey="qty" stroke="#6366f1" strokeWidth={2} dot={{ r: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* 站点对比 */}
        <div style={cardStyle}>
          <div style={{ fontSize: 14, fontWeight: 600, color: '#334155', marginBottom: 8 }}>
            {siteScoped ? `近21天累计销量 · ${userSite}` : '近21天累计销量 · 5站点对比'}
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={bySite}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="site" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="qty" fill="#6366f1" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 渠道对比 */}
      <div style={cardStyle}>
        <div style={{ fontSize: 14, fontWeight: 600, color: '#334155', marginBottom: 8 }}>
          近21天累计销量 · 渠道对比{siteFilter !== '全部' ? `（${siteFilter}）` : '（全部站点，含印尼线下分销）'}
        </div>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={byChannel}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="channel" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <Bar dataKey="qty" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* ===== 数据表格 ===== */}
      <div style={{ ...cardStyle, overflow: 'hidden', padding: 0 }}>
        <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              <th onClick={() => handleSort('sku')} style={{ ...thStyle, cursor: 'pointer', userSelect: 'none' }}>SKU{sortArrow('sku')}</th>
              <th style={thStyle}>商品名称</th>
              <th onClick={() => handleSort('qty')} style={{ ...thStyle, textAlign: 'right', cursor: 'pointer', userSelect: 'none' }}>销量{sortArrow('qty')}</th>
              <th onClick={() => handleSort('site')} style={{ ...thStyle, cursor: 'pointer', userSelect: 'none' }}>站点{sortArrow('site')}</th>
              <th onClick={() => handleSort('channel')} style={{ ...thStyle, cursor: 'pointer', userSelect: 'none' }}>渠道{sortArrow('channel')}</th>
              <th onClick={() => handleSort('operator_name')} style={{ ...thStyle, cursor: 'pointer', userSelect: 'none' }}>负责人{sortArrow('operator_name')}</th>
              <th onClick={() => handleSort('date')} style={{ ...thStyle, cursor: 'pointer', userSelect: 'none' }}>日期{sortArrow('date')}</th>
            </tr>
          </thead>
          <tbody>
            {paged.map((r) => (
              <tr key={r.id} style={{ borderTop: '1px solid #f1f5f9' }}>
                <td style={{ ...tdStyle, fontWeight: 500 }}>{r.sku}</td>
                <td style={{ ...tdStyle, color: '#64748b' }}>{skuNameMap.get(r.sku) || '—'}</td>
                <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmt(r.qty)}</td>
                <td style={tdStyle}>{r.site}</td>
                <td style={{ ...tdStyle, color: '#64748b' }}>{r.channel}</td>
                <td style={{ ...tdStyle, color: '#94a3b8' }}>{r.operator_name || '—'}</td>
                <td style={tdStyle}>{r.date}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={7} style={{ ...tdStyle, textAlign: 'center', color: '#94a3b8', padding: '32px 0' }}>
                暂无销售数据
              </td></tr>
            )}
          </tbody>
        </table>
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6, padding: '10px 16px', borderTop: '1px solid #f1f5f9', fontSize: 13 }}>
            <button onClick={() => setPage(1)} disabled={page === 1} style={pageBtnStyle}>首页</button>
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} style={pageBtnStyle}>上一页</button>
            <span style={{ color: '#64748b', padding: '0 8px' }}>第 {page} / {totalPages} 页</span>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} style={pageBtnStyle}>下一页</button>
            <button onClick={() => setPage(totalPages)} disabled={page === totalPages} style={pageBtnStyle}>末页</button>
            <span style={{ color: '#94a3b8', marginLeft: 8 }}>共 {filtered.length} 条</span>
          </div>
        )}
      </div>

      {/* ===== Modals ===== */}
      {showSaleModal && (
        <SaleModal
          onClose={() => setShowSaleModal(false)}
          onSuccess={() => { setShowSaleModal(false); handleRefresh(); }}
          prices={prices}
        />
      )}
      {showImportModal && (
        <ImportSalesModal
          onClose={() => setShowImportModal(false)}
          onSuccess={() => { setShowImportModal(false); handleRefresh(); }}
          inventory={allInventory}
          prices={prices}
          skuCatalog={skuCatalog || []}
        />
      )}
    </div>
  );
}

// ---- Sub-components ----
function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div style={cardStyle}>
      <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: '#1e293b' }}>{value}</div>
    </div>
  );
}

// ---- Styles ----
const cardStyle: React.CSSProperties = {
  background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '16px 20px',
};

const filterBadgeStyle: React.CSSProperties = {
  fontSize: 13, padding: '4px 10px', borderRadius: 8,
  border: '1px solid #e2e8f0', background: '#f8fafc', color: '#64748b',
};

const miniSelectStyle: React.CSSProperties = {
  fontSize: 13, padding: '4px 10px', border: '1px solid #e2e8f0',
  borderRadius: 8, outline: 'none', background: '#fff', color: '#475569',
};

const primaryBtnStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, padding: '6px 14px',
  background: '#6366f1', color: '#fff', border: 'none', borderRadius: 8,
  cursor: 'pointer', fontWeight: 500,
};

const darkBtnStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, padding: '6px 14px',
  background: '#0f172a', color: '#fff', border: 'none', borderRadius: 8,
  cursor: 'pointer', fontWeight: 500,
};

const outlineBtnStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, padding: '6px 14px',
  background: '#fff', color: '#475569', border: '1px solid #e2e8f0', borderRadius: 8,
  cursor: 'pointer', fontWeight: 500,
};

const thStyle: React.CSSProperties = {
  textAlign: 'left', padding: '10px 14px', fontWeight: 600, color: '#64748b', fontSize: 12,
};

const tdStyle: React.CSSProperties = { padding: '9px 14px', color: '#334155' };

const pageBtnStyle: React.CSSProperties = {
  padding: '4px 10px', fontSize: 12, borderRadius: 6,
  border: '1px solid #e2e8f0', background: '#fff', color: '#475569',
  cursor: 'pointer',
};
