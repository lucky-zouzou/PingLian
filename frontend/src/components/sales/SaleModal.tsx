import { ButtonSpinner } from '../../components/LoadingSpinner';
import React, { useState, useMemo } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { WAREHOUSES, SITE_CHANNELS, DEFAULT_UNIT_PRICE } from '../../lib/constants';
import { insertSale } from '../../lib/api';
import { useSkuCatalog } from '../../hooks/useData';
import type { Warehouse, Channel } from '../../types/database';

interface SaleModalProps {
  onClose: () => void;
  onSuccess: () => void;
  prices: Record<string, number>;
}

export function SaleModal({ onClose, onSuccess, prices }: SaleModalProps) {
  const { data: skuCatalog } = useSkuCatalog();
  const { role, site: userSite, channel: userChannel, displayName } = useAuth();
  const siteScoped = role === '运营';

  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [site, setSite] = useState<Warehouse>(siteScoped ? (userSite as Warehouse) : WAREHOUSES[0]);
  const [channel, setChannel] = useState<Channel>(
    siteScoped && userChannel ? (userChannel as Channel) : SITE_CHANNELS[WAREHOUSES[0]][0].name,
  );

  // 运营用户只能看自己站点的渠道列表
  const availableSites = useMemo(() => {
    if (siteScoped && userSite) return [userSite as Warehouse];
    return WAREHOUSES;
  }, [siteScoped, userSite]);

  const availableChannels = useMemo(() => {
    return SITE_CHANNELS[site].map((c) => c.name);
  }, [site]);
  const [sku, setSku] = useState('');
  const [skuDropdownOpen, setSkuDropdownOpen] = useState(false);
  const [skuSearchText, setSkuSearchText] = useState('');
  const [qty, setQty] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // SKU 选项（来自 SKU 管理模块，H001 系列排前面）
  const skuOptions = useMemo(() => {
    const items = (skuCatalog || []).map(r => ({ sku: r.sku, name: r.name }));
    return items.sort((a, b) => {
      const aMain = a.sku.startsWith('H001');
      const bMain = b.sku.startsWith('H001');
      if (aMain !== bMain) return aMain ? -1 : 1;
      return a.sku.localeCompare(b.sku);
    });
  }, [skuCatalog]);

  // 下拉候选项
  const skuDropdownItems = useMemo(() => {
    const q = skuSearchText.toLowerCase().trim();
    if (!q) return skuOptions.slice(0, 50);
    return skuOptions
      .filter((item) => item.sku.toLowerCase().includes(q) || item.name.toLowerCase().includes(q))
      .slice(0, 50);
  }, [skuOptions, skuSearchText]);

  const unitPrice = prices[sku] || DEFAULT_UNIT_PRICE;
  const previewAmount = qty ? Math.round(Number(qty) * unitPrice) : 0;

  const handleSubmit = async () => {
    if (!qty || Number(qty) <= 0) return;
    if (!sku.trim()) { setError('请选择 SKU'); return; }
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
        operatorName: displayName || role || '',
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
              <select value={site} onChange={(e) => {
                const newSite = e.target.value as Warehouse;
                setSite(newSite);
                setChannel(SITE_CHANNELS[newSite][0].name);
              }} style={siteScoped ? disabledSelectStyle : selectStyle} disabled={siteScoped}>
                {availableSites.map((w) => <option key={w}>{w}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle}>渠道</label>
              <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)} style={siteScoped ? disabledSelectStyle : selectStyle} disabled={siteScoped}>
                {availableChannels.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
          </div>

          {/* SKU */}
          <div style={{ position: 'relative' }}>
            <label style={labelStyle}>SKU（从已有列表中选择）</label>
            <input
              value={skuDropdownOpen ? skuSearchText : (sku ? `${sku} · ${skuOptions.find(o => o.sku === sku)?.name || ''}` : '')}
              onChange={(e) => {
                const v = e.target.value;
                setSkuSearchText(v);
                setSkuDropdownOpen(true);
              }}
              onFocus={() => {
                setSkuSearchText('');
                setSkuDropdownOpen(true);
              }}
              onBlur={() => {
                setTimeout(() => {
                  setSkuDropdownOpen(false);
                  if (!sku) setSkuSearchText('');
                }, 150);
              }}
              placeholder="搜索或选择 SKU..."
              style={inputStyle}
            />
            {skuDropdownOpen && skuDropdownItems.length > 0 && (
              <div style={{
                position: 'absolute', top: '100%', left: 0, right: 0,
                maxHeight: 200, overflowY: 'auto',
                background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8,
                boxShadow: '0 8px 24px rgba(0,0,0,0.12)', zIndex: 10,
                marginTop: 2,
              }}>
                {skuDropdownItems.map((item) => (
                  <div
                    key={item.sku}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setSku(item.sku);
                      setSkuSearchText('');
                      setSkuDropdownOpen(false);
                      setError('');
                    }}
                    style={{
                      padding: '8px 12px',
                      fontSize: 13,
                      cursor: 'pointer',
                      borderBottom: '1px solid #f1f5f9',
                      transition: 'background 0.1s',
                    }}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.background = '#f1f5f9'; }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.background = '#fff'; }}
                  >
                    <span style={{ fontFamily: 'monospace', fontWeight: 500, color: '#334155' }}>{item.sku}</span>
                    <span style={{ color: '#94a3b8', marginLeft: 10 }}>{item.name}</span>
                  </div>
                ))}
              </div>
            )}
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
            {loading ? <ButtonSpinner text="保存中..." /> : '保存'}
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

const disabledSelectStyle: React.CSSProperties = {
  ...inputStyle, background: '#f1f5f9', color: '#64748b',
};

const closeBtnStyle: React.CSSProperties = {
  background: 'none', border: 'none', fontSize: 18, color: '#94a3b8',
  cursor: 'pointer', padding: '4px 8px', borderRadius: 6,
};
