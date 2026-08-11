import React, { useState, useMemo } from 'react';
import { Upload } from 'lucide-react';
import * as XLSX from 'xlsx';
import { CREATABLE_APPROVAL_TYPES, type TaskPreset } from '../lib/constants';

const fmt = (n: number): string => n.toLocaleString('zh-CN');

export function TaskCreateModal({
  onClose, onSubmit,
  presets, defaultType = '日常任务', title = '发起任务 / 申请', submitLabel = '提交',
  includeDailyTask = true,
  skuCatalog = [],
}: {
  onClose: () => void;
  onSubmit: (form: {
    title: string; type: string;
    sku?: string; qty?: number; skuName?: string;
    items?: { sku: string; qty: number }[];
  }) => void;
  presets: TaskPreset[];
  defaultType?: string;
  title?: string;
  submitLabel?: string;
  includeDailyTask?: boolean;
  skuCatalog?: { sku: string; name: string }[];
}) {
  const [formTitle, setFormTitle] = useState('');
  const [type, setType] = useState(defaultType);
  const [sku, setSku] = useState('');
  const [skuName, setSkuName] = useState('');
  const [qty, setQty] = useState('');

  // SKU 下拉搜索
  const [skuSearchText, setSkuSearchText] = useState('');
  const [skuDropdownOpen, setSkuDropdownOpen] = useState(false);

  const skuOptions = useMemo(() => {
    const q = skuSearchText.toLowerCase().trim();
    if (!q) return skuCatalog.slice(0, 50);
    return skuCatalog
      .filter((item) => item.sku.toLowerCase().includes(q) || item.name.toLowerCase().includes(q))
      .slice(0, 50);
  }, [skuCatalog, skuSearchText]);

  // 批量上传状态
  const [batchItems, setBatchItems] = useState<{ sku: string; qty: number }[]>([]);
  const [batchError, setBatchError] = useState('');

  const applyPreset = (p: TaskPreset) => {
    setFormTitle(p.title);
    setType(p.type);
  };

  const typeOptions = includeDailyTask
    ? ['日常任务', ...CREATABLE_APPROVAL_TYPES]
    : CREATABLE_APPROVAL_TYPES;

  const handleBatchFile = (file: File) => {
    setBatchError('');
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as unknown[][];
        if (rows.length < 2) { setBatchError('文件无数据'); return; }
        const items = rows.slice(1)
          .map((r) => ({ sku: String(r[0] ?? '').trim(), qty: Number(r[1]) || 0 }))
          .filter((r) => r.sku && r.qty > 0);
        if (!items.length) { setBatchError('未识别到有效的 SKU 和数量'); return; }
        setBatchItems(items);
      } catch {
        setBatchError('文件解析失败');
      }
    };
    reader.onerror = () => setBatchError('文件读取失败');
    reader.readAsArrayBuffer(file);
  };

  const batchTotal = useMemo(() => batchItems.reduce((a, r) => a + r.qty, 0), [batchItems]);
  const batchSkuCount = useMemo(() => new Set(batchItems.map((r) => r.sku)).size, [batchItems]);

  const submit = () => {
    if (!formTitle.trim()) return;
    onSubmit({
      title: formTitle.trim(),
      type,
      sku: sku.trim() || undefined,
      qty: Number(qty) || undefined,
      skuName: skuName.trim() || undefined,
      items: batchItems.length > 0 ? batchItems : undefined,
    });
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(0,0,0,0.4)',
    }} onClick={onClose}>
      <div style={{
        background: '#fff', borderRadius: 14, padding: 24, width: 700,
        maxHeight: '90vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
      }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: '#1e293b' }}>{title}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', fontSize: 18 }}>✕</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* 常用类型快速填写 */}
          <div>
            <label style={{ fontSize: 12, color: '#64748b' }}>常用类型（点击快速填写）</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {presets.map((p) => (
                <button key={p.label} type="button" onClick={() => applyPreset(p)}
                  style={{ fontSize: 12, background: '#f1f5f9', color: '#475569', padding: '4px 10px', borderRadius: 9999, border: 'none', cursor: 'pointer' }}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* 标题 */}
          <div>
            <label style={{ fontSize: 12, color: '#64748b' }}>任务/申请标题</label>
            <input value={formTitle} onChange={(e) => setFormTitle(e.target.value)}
              placeholder="例如：H001-1-BLACK-L 断货预警，申请紧急插单"
              style={{ width: '100%', marginTop: 4, border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
          </div>

          {/* 类型 */}
          <div>
            <label style={{ fontSize: 12, color: '#64748b' }}>类型</label>
            <select value={type} onChange={(e) => setType(e.target.value)}
              style={{ width: '100%', marginTop: 4, border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}>
              {typeOptions.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>

          {/* SKU + 数量 */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
            <div style={{ position: 'relative' }}>
              <label style={{ fontSize: 12, color: '#64748b' }}>SKU</label>
              <input
                value={skuDropdownOpen ? skuSearchText : (sku ? `${sku} · ${skuCatalog.find(o => o.sku === sku)?.name || ''}` : '')}
                onChange={(e) => { setSkuSearchText(e.target.value); setSkuDropdownOpen(true); }}
                onFocus={() => { setSkuSearchText(''); setSkuDropdownOpen(true); }}
                onBlur={() => { setTimeout(() => { setSkuDropdownOpen(false); if (!sku) setSkuSearchText(''); }, 150); }}
                placeholder="搜索或选择 SKU（选填）"
                style={{ width: '100%', marginTop: 4, border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
              />
              {skuDropdownOpen && skuOptions.length > 0 && (
                <div style={{
                  position: 'absolute', top: '100%', left: 0, right: 0,
                  maxHeight: 200, overflowY: 'auto', zIndex: 20,
                  background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8,
                  boxShadow: '0 8px 24px rgba(0,0,0,0.12)', marginTop: 2,
                }}>
                  {skuOptions.map((item) => (
                    <div
                      key={item.sku}
                      onMouseDown={(e) => { e.preventDefault(); setSku(item.sku); setSkuSearchText(''); setSkuDropdownOpen(false); }}
                      style={{
                        padding: '8px 12px', fontSize: 13, cursor: 'pointer',
                        borderBottom: '1px solid #f1f5f9',
                        background: sku === item.sku ? '#eef2ff' : '#fff',
                      }}
                      onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.background = '#f1f5f9'; }}
                      onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.background = sku === item.sku ? '#eef2ff' : '#fff'; }}
                    >
                      <span style={{ fontFamily: 'monospace', fontWeight: 500, color: '#334155' }}>{item.sku}</span>
                      <span style={{ color: '#94a3b8', marginLeft: 10 }}>{item.name || ''}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label style={{ fontSize: 12, color: '#64748b' }}>数量</label>
              <input type="number" value={qty} onChange={(e) => setQty(e.target.value)} min="1" placeholder="数量（选填）"
                style={{ width: '100%', marginTop: 4, border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
            </div>
          </div>

          {/* 批量上传 */}
          <div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>批量上传SKU和数量（Excel第1列SKU，第2列数量）</div>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleBatchFile(f); }}
              style={{ display: 'block', width: '100%', fontSize: 13 }}
            />
            {batchError && (
              <div style={{ marginTop: 4, fontSize: 12, color: '#dc2626' }}>{batchError}</div>
            )}
            {batchItems.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>
                  已识别：{batchSkuCount} 个 SKU，合计 {fmt(batchTotal)} 件
                </div>
                <div style={{ maxHeight: 140, overflow: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}>
                  <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                    <thead style={{ background: '#f8fafc' }}>
                      <tr>
                        <th style={{ textAlign: 'left', padding: '5px 10px', fontWeight: 600, color: '#64748b', fontSize: 11 }}>SKU</th>
                        <th style={{ textAlign: 'right', padding: '5px 10px', fontWeight: 600, color: '#64748b', fontSize: 11 }}>数量</th>
                      </tr>
                    </thead>
                    <tbody>
                      {batchItems.slice(0, 20).map((r, i) => (
                        <tr key={i} style={{ borderTop: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '4px 10px', color: '#334155' }}>{r.sku}</td>
                          <td style={{ padding: '4px 10px', color: '#334155', textAlign: 'right' }}>{fmt(r.qty)}</td>
                        </tr>
                      ))}
                      {batchItems.length > 20 && (
                        <tr><td colSpan={2} style={{ padding: '4px 10px', textAlign: 'center', color: '#94a3b8', fontSize: 11 }}>
                          还有 {batchItems.length - 20} 行未显示...
                        </td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* 新品立项：商品名称 */}
          {type === '新品立项申请' && (
            <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 8, padding: 12 }}>
              <label style={{ fontSize: 12, color: '#0369a1' }}>商品名称</label>
              <input value={skuName} onChange={(e) => setSkuName(e.target.value)} placeholder="新品的商品名称"
                style={{ width: '100%', marginTop: 4, border: '1px solid #bae6fd', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
              <div style={{ fontSize: 11, color: '#075985', marginTop: 6 }}>
                审批通过后，系统会自动生成一个"新品"类型的生产批次
              </div>
            </div>
          )}

          {/* 紧急插单提示 */}
          {type === '紧急插单申请' && (
            <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 8, padding: 12, fontSize: 11, color: '#92400e' }}>
              审批通过后，系统会按上面填写的SKU和数量自动生成一个生产批次
            </div>
          )}

          {/* 提交按钮 */}
          <button onClick={submit} style={{
            width: '100%', background: '#6366f1', color: '#fff',
            border: 'none', borderRadius: 8, padding: '10px 0', fontSize: 14, fontWeight: 600, cursor: 'pointer', marginTop: 4,
          }}>
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
