import React, { useState, useMemo } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useInventory } from '../../hooks/useData';
import { WAREHOUSES, ALL_CHANNELS, SELLTHROUGH_ALERT_DAYS, DEFAULT_UNIT_PRICE } from '../../lib/constants';
import type { InventoryRecord } from '../../types/database';

const fmt = (n: number): string => n.toLocaleString('zh-CN');

export function InventoryTab() {
  const { isAdmin, siteScoped, site: userSite, channel: userChannel } = useAuth();
  const [siteFilter, setSiteFilter] = useState<string>(siteScoped && userSite ? userSite : '全部');
  const [channelFilter, setChannelFilter] = useState<string>(siteScoped && userChannel ? userChannel : '全部');
  const [skuSearch, setSkuSearch] = useState('');
  const [hideZero, setHideZero] = useState(false);

  const effectiveSite = siteFilter !== '全部' ? siteFilter : null;
  const effectiveChannel = channelFilter !== '全部' ? channelFilter : null;
  const { data: inventory, loading, error } = useInventory(effectiveSite, effectiveChannel);

  const filtered = useMemo(() => {
    let rows = inventory;
    if (skuSearch.trim()) {
      const q = skuSearch.toLowerCase();
      rows = rows.filter((r) => r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q));
    }
    if (hideZero) {
      rows = rows.filter((r) => r.qty > 0);
    }
    return rows;
  }, [inventory, skuSearch, hideZero]);

  const stats = useMemo(() => {
    const total = filtered.reduce((s, r) => s + r.qty, 0);
    const uniqueSkus = new Set(filtered.map((r) => r.sku)).size;
    const totalValue = filtered.reduce((s, r) => s + r.qty * DEFAULT_UNIT_PRICE, 0);
    return { total, uniqueSkus, totalValue };
  }, [filtered]);

  if (loading) return <div style={{ padding: 20, color: '#94a3b8' }}>加载中...</div>;
  if (error) return <div style={{ padding: 20, color: '#ef4444' }}>加载失败: {error}</div>;

  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', marginBottom: 20 }}>库存管理</h1>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12, marginBottom: 20 }}>
        <StatCard label="SKU 数" value={fmt(stats.uniqueSkus)} />
        <StatCard label="总库存（件）" value={fmt(stats.total)} />
        <StatCard label="库存总价值(估)" value={`¥${fmt(Math.round(stats.totalValue))}`} />
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        {!siteScoped && (
          <select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)}
            style={{ padding: '7px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, outline: 'none' }}>
            <option value="全部">全部站点</option>
            {WAREHOUSES.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        )}
        {!siteScoped && (
          <select value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)}
            style={{ padding: '7px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, outline: 'none' }}>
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
      </div>

      {/* Table */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              <th style={{ textAlign: 'left', padding: '10px 14px', fontWeight: 600, color: '#64748b' }}>站点</th>
              <th style={{ textAlign: 'left', padding: '10px 14px', fontWeight: 600, color: '#64748b' }}>渠道</th>
              <th style={{ textAlign: 'left', padding: '10px 14px', fontWeight: 600, color: '#64748b' }}>SKU</th>
              <th style={{ textAlign: 'left', padding: '10px 14px', fontWeight: 600, color: '#64748b' }}>名称</th>
              <th style={{ textAlign: 'right', padding: '10px 14px', fontWeight: 600, color: '#64748b' }}>库存</th>
              <th style={{ textAlign: 'right', padding: '10px 14px', fontWeight: 600, color: '#64748b' }}>最近到仓</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, 300).map((r) => (
              <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ padding: '8px 14px', color: '#334155' }}>{r.warehouse}</td>
                <td style={{ padding: '8px 14px', color: '#334155' }}>{r.channel}</td>
                <td style={{ padding: '8px 14px', fontFamily: 'monospace', fontSize: 12, color: '#334155' }}>{r.sku}</td>
                <td style={{ padding: '8px 14px', color: '#334155' }}>{r.name}</td>
                <td style={{
                  padding: '8px 14px', textAlign: 'right', fontVariantNumeric: 'tabular-nums',
                  color: r.qty < 50 ? '#ef4444' : r.qty < 200 ? '#f59e0b' : '#334155',
                  fontWeight: r.qty < 50 ? 600 : 400,
                }}>
                  {fmt(r.qty)}
                </td>
                <td style={{ padding: '8px 14px', textAlign: 'right', color: '#94a3b8' }}>{r.arrived_at || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>暂无库存数据</div>
        )}
      </div>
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
