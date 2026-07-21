import React, { useState, useMemo } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { WAREHOUSES, ALL_CHANNELS, SITE_CHANNELS, DEFAULT_UNIT_PRICE } from '../../lib/constants';
import { insertSale } from '../../lib/api';
import type { Warehouse, Channel, InventoryRecord } from '../../types/database';

const fmt = (n: number): string => n.toLocaleString('zh-CN');

interface SaleModalProps {
  onClose: () => void;
  onSuccess: () => void;
  inventory: InventoryRecord[];
  prices: Record<string, number>;
}

export function SaleModal({ onClose, onSuccess, inventory, prices }: SaleModalProps) {
  const { role, site: userSite, channel: userChannel, isAdmin } = useAuth();
  const siteScoped = role === '运营';

  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [site, setSite] = useState<Warehouse>(siteScoped ? (userSite as Warehouse) : WAREHOUSES[0]);
  const [channel, setChannel] = useState<Channel>(
    siteScoped ? (userChannel as Channel) : SITE_CHANNELS[WAREHOUSES[0]][0].name,
  );
  const [sku, setSku] = useState('');
  const [qty, setQty] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // SKU 选项（从库存中提取，H001 系列排前面）
  const skuOptions = useMemo(() => {
    const seen = new Map<string, string>();
    inventory.forEach((r) => {
      if (!seen.has(r.sku)) seen.set(r.sku, r.name);
    });
    return Array.from(seen.entries())
      .map(([s, name]) => ({ sku: s, name }))
      .sort((a, b) => {
        const aMain = a.sku.startsWith('H001');
        const bMain = b.sku.startsWith('H001');
        if (aMain !== bMain) return aMain ? -1 : 1;
        return a.sku.localeCompare(b.sku);
      });
  }, [inventory]);

  const unitPrice = prices[sku] || DEFAULT_UNIT_PRICE;
  const previewAmount = qty ? Math.round(Number(qty) * unitPrice) : 0;

  const handleSubmit = async () => {
    if (!qty || Number(qty) <= 0) return;
    if (!sku.trim()) { setError('请选择或输入 SKU'); return; }
    setLoading(true);
    setError('');
    try {
      await insertSale({
        date,
        site,
        channel,
        sku: sku.trim(),
        qty: Number(qty),
        amount: previewAmount,
        creatorRole: role || '',
      });
      onSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : '录入失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={overlayStyle}>
      <div style={modalStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ fontSize: 17, fontWeight: 700, color: '#1e293b' }}>录入今日销售</h3>
          <button onClick={onClose} style={closeBtnStyle}>✕</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* 站点 + 渠道 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>站点</label>
              {siteScoped ? (
                <div style={lockedInputStyle}>{userSite}（本站点）</div>
              ) : (
                <select value={site} onChange={(e) => {
                  const newSite = e.target.value as Warehouse;
                  setSite(newSite);
                  setChannel(SITE_CHANNELS[newSite][0].name);
                }} style={selectStyle}>
                  {WAREHOUSES.map((w) => <option key={w}>{w}</option>)}
                </select>
              )}
            </div>
            <div>
              <label style={labelStyle}>渠道</label>
              {siteScoped ? (
                <div style={lockedInputStyle}>{userChannel}（本渠道）</div>
              ) : (
                <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)} style={selectStyle}>
                  {SITE_CHANNELS[site].map((c) => <option key={c.name}>{c.name}</option>)}
                </select>
              )}
            </div>
          </div>

          {/* SKU */}
          <div>
            <label style={labelStyle}>SKU（可直接输入编码，或从下拉列表中选）</label>
            <input
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              list="sale-sku-options"
              placeholder="输入或选择 SKU"
              style={inputStyle}
            />
            <datalist id="sale-sku-options">
              {skuOptions.map((o) => (
                <option key={o.sku} value={o.sku}>{o.name ? `${o.sku} · ${o.name}` : o.sku}</option>
              ))}
            </datalist>
          </div>

          {/* 日期 + 销量 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>日期</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>销量（件）</label>
              <input
                type="number"
                value={qty}
                onChange={(e) => { setQty(e.target.value); setError(''); }}
                min="1"
                placeholder="输入销量"
                style={inputStyle}
              />
            </div>
          </div>

          {/* 单价预览 */}
          <div style={{ fontSize: 12, color: '#94a3b8' }}>
            该 SKU 单价 ¥{unitPrice}/件
            {qty ? ` · 预计销售额 ¥${fmt(previewAmount)}` : ''}
          </div>

          {error && <div style={{ fontSize: 12, color: '#ef4444' }}>{error}</div>}

          <button
            onClick={handleSubmit}
            disabled={loading || !qty.trim()}
            style={{
              width: '100%', padding: '10px 0', background: loading ? '#94a3b8' : '#6366f1',
              color: '#fff', border: 'none', borderRadius: 10, fontSize: 15, fontWeight: 600,
              cursor: loading ? 'not-allowed' : 'pointer',
            }}
          >
            {loading ? '保存中...' : '保存'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- Styles ----
const overlayStyle: React.CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
};

const modalStyle: React.CSSProperties = {
  background: '#fff', borderRadius: 16, padding: '28px 28px 24px',
  width: 460, maxHeight: '90vh', overflow: 'auto',
  boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
};

const labelStyle: React.CSSProperties = {
  fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4,
};

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8,
  fontSize: 14, outline: 'none', boxSizing: 'border-box',
};

const selectStyle: React.CSSProperties = {
  ...inputStyle, background: '#fff',
};

const lockedInputStyle: React.CSSProperties = {
  ...inputStyle, background: '#f8fafc', color: '#64748b',
};

const closeBtnStyle: React.CSSProperties = {
  background: 'none', border: 'none', fontSize: 18, color: '#94a3b8',
  cursor: 'pointer', padding: '4px 8px', borderRadius: 6,
};
