import { ButtonSpinner } from '../../components/LoadingSpinner';
import React, { useState, useMemo, useCallback } from 'react';
import { Upload, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { useAuth } from '../../contexts/AuthContext';
import { WAREHOUSES, SITE_CHANNELS } from '../../lib/constants';
import { importSalesBatch } from '../../lib/api';
import type { Warehouse, Channel, InventoryRecord, SkuCatalogItem } from '../../types/database';

const fmt = (n: number): string => n.toLocaleString('zh-CN');

interface ImportSalesModalProps {
  onClose: () => void;
  onSuccess: () => void;
  inventory: InventoryRecord[];
  prices: Record<string, number>;
  skuCatalog: SkuCatalogItem[];
}

export function ImportSalesModal({ onClose, onSuccess, inventory, prices, skuCatalog }: ImportSalesModalProps) {
  const { role, site: userSite, channel: userChannel, displayName } = useAuth();
  const siteScoped = role === '运营';

  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [site, setSite] = useState<Warehouse>(siteScoped ? (userSite as Warehouse) : WAREHOUSES[0]);
  const [channel, setChannel] = useState<Channel>(
    siteScoped ? (userChannel as Channel) : SITE_CHANNELS[WAREHOUSES[0]][0].name,
  );

  // File parsing state
  const [fileName, setFileName] = useState('');
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [sheetName, setSheetName] = useState('');
  const [rawRows, setRawRows] = useState<unknown[][]>([]);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    count: number; shortfalls: string[]; unmatchedSkus: string[];
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const loadSheet = useCallback((wb: XLSX.WorkBook, name: string) => {
    const sheet = wb.Sheets[name];
    // header: 1 返回二维数组，第1行为表头，从第2行开始取数据
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as unknown[][];
    if (rows.length < 2) {
      setRawRows([]);
      setError(`「${name}」工作表里没有数据，请换一个工作表`);
      return;
    }
    // 跳过第1行表头，从第2行开始
    setRawRows(rows.slice(1));
    setError('');
  }, []);

  const handleFile = useCallback((file: File) => {
    setError(''); setResult(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: 'array' });
        setWorkbook(wb); setSheetNames(wb.SheetNames);
        setFileName(file.name); setSheetName(wb.SheetNames[0]);
        loadSheet(wb, wb.SheetNames[0]);
      } catch {
        setError('文件解析失败，请确认是 Excel(.xlsx) 或 CSV 格式');
      }
    };
    reader.onerror = () => setError('文件读取失败，请重试');
    reader.readAsArrayBuffer(file);
  }, [loadSheet]);

  const handleSheetChange = useCallback((name: string) => {
    setSheetName(name);
    if (workbook) loadSheet(workbook, name);
  }, [workbook, loadSheet]);

  const previewRows = useMemo(() => {
    if (!rawRows.length) return [];
    const map = new Map<string, string>();
    skuCatalog.forEach((item) => map.set(item.sku, item.name));
    return rawRows
      .map((r) => {
        const sku = String(r[0] ?? '').trim();
        return { sku, name: map.get(sku) || '', qty: Number(r[6]) || 0 };
      })
      .filter((r) => r.sku && r.qty > 0);
  }, [rawRows, skuCatalog]);

  const totalQty = previewRows.reduce((a, r) => a + r.qty, 0);
  const uniqueSkus = new Set(previewRows.map((r) => r.sku)).size;

  const handleSubmit = async () => {
    if (previewRows.length === 0) { setError('未识别到有效的 SKU 和销量数据，请检查文件格式'); return; }
    // 校验是否有不在 SKU 目录中的 SKU
    const skuNameMap = new Map<string, string>();
    skuCatalog.forEach((item) => skuNameMap.set(item.sku, item.name));
    const unknownSkus = previewRows
      .map((r) => r.sku)
      .filter((sku, i, arr) => arr.indexOf(sku) === i && !skuNameMap.has(sku));
    if (unknownSkus.length > 0) {
      setError(`以下 ${unknownSkus.length} 个 SKU 不在系统 SKU 目录中，请先在「SKU 管理」中添加：${unknownSkus.slice(0, 10).join('、')}${unknownSkus.length > 10 ? '...' : ''}`);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await importSalesBatch(
        previewRows,
        { date, site, channel },
        prices,
        role || '',
        displayName || role || '',
        inventory,
      );
      setResult(res);
      onSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : '导入失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={overlayStyle} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={modalStyle} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: '#1e293b', margin: 0 }}>批量导入今日销售</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* 日期 + 站点 + 渠道 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>日期</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={selectStyle} />
            </div>
            <div>
              <label style={labelStyle}>站点</label>
              {siteScoped ? (
                <div style={lockedStyle}>{userSite}</div>
              ) : (
                <select value={site} onChange={(e) => setSite(e.target.value as Warehouse)} style={selectStyle}>
                  {WAREHOUSES.map((w) => <option key={w}>{w}</option>)}
                </select>
              )}
            </div>
            <div>
              <label style={labelStyle}>渠道</label>
              {siteScoped ? (
                <div style={lockedStyle}>{userChannel}</div>
              ) : (
                <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)} style={selectStyle}>
                  {SITE_CHANNELS[site].map((c) => <option key={c.name}>{c.name}</option>)}
                </select>
              )}
            </div>
          </div>

          {/* 文件上传 */}
          <div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 6 }}>请按照模版格式上传</div>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
              style={{ display: 'block', width: '100%', fontSize: 13 }}
            />
            {fileName && <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>已读取：{fileName}</div>}
          </div>

          {/* Error */}
          {error && (
            <div style={{ padding: '8px 12px', background: '#fef2f2', color: '#dc2626', borderRadius: 8, fontSize: 13 }}>
              {error}
            </div>
          )}

          {/* 工作表切换 */}
          {sheetNames.length > 1 && (
            <div>
              <label style={labelStyle}>工作表</label>
              <select value={sheetName} onChange={(e) => handleSheetChange(e.target.value)} style={selectStyle}>
                {sheetNames.map((n) => <option key={n}>{n}</option>)}
              </select>
            </div>
          )}

          {/* 预览 */}
          {previewRows.length > 0 && (
            <div>
              <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>
                预览：{uniqueSkus} 个 SKU，合计 {fmt(totalQty)} 件
              </div>
              <div style={{ maxHeight: 180, overflow: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}>
                <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                  <thead style={{ background: '#f8fafc', position: 'sticky', top: 0 }}>
                    <tr>
                      <th style={thStyle}>SKU</th>
                      <th style={thStyle}>商品名称</th>
                      <th style={{ ...thStyle, textAlign: 'right' }}>销量</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.slice(0, 30).map((r, i) => (
                      <tr key={i} style={{ borderTop: '1px solid #f1f5f9' }}>
                        <td style={tdStyle}>{r.sku}</td>
                        <td style={{ ...tdStyle, color: '#94a3b8' }}>{r.name || '—'}</td>
                        <td style={{ ...tdStyle, textAlign: 'right' }}>{fmt(r.qty)}</td>
                      </tr>
                    ))}
                    {previewRows.length > 30 && (
                      <tr><td colSpan={3} style={{ ...tdStyle, textAlign: 'center', color: '#94a3b8' }}>
                        还有 {previewRows.length - 30} 行未显示...
                      </td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 导入结果 */}
          {result && (
            <div style={{
              padding: '10px 14px', borderRadius: 8, fontSize: 13,
              background: result.shortfalls.length > 0 ? '#fef2f2' : '#f0fdf4',
              color: result.shortfalls.length > 0 ? '#dc2626' : '#166534',
              border: `1px solid ${result.shortfalls.length > 0 ? '#fecaca' : '#bbf7d0'}`,
            }}>
              ✅ 成功导入 {result.count} 个 SKU，合计 {fmt(totalQty)} 件
              {result.shortfalls.length > 0 && (
                <div style={{ marginTop: 4 }}>⚠ 库存不足：{result.shortfalls.join('、')}</div>
              )}
              {result.unmatchedSkus.length > 0 && (
                <div style={{ marginTop: 4 }}>ℹ {site} 无库存记录：{result.unmatchedSkus.join('、')}（未扣减）</div>
              )}
            </div>
          )}

          {/* Hint */}
          <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.6 }}>
            商品名称自动匹配，按 SKU 更新已有数量或新增记录。非系统 SKU 将被拦截。
          </div>

          {/* Submit */}
          <button
            onClick={handleSubmit}
            disabled={loading || previewRows.length === 0}
            style={{
              width: '100%',
              padding: '10px 0',
              background: loading ? '#a5b4fc' : '#6366f1',
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              cursor: loading ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <Upload size={15} /> {loading ? <ButtonSpinner text="导入中..." /> : '确认导入'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- Styles ----
const overlayStyle: React.CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.3)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
};

const modalStyle: React.CSSProperties = {
  background: '#fff', borderRadius: 14, padding: 24, width: 540,
  maxHeight: '90vh', overflow: 'auto',
  boxShadow: '0 12px 40px rgba(0,0,0,0.15)',
};

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: 12, fontWeight: 500, color: '#64748b', marginBottom: 4,
};

const selectStyle: React.CSSProperties = {
  width: '100%', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8,
  fontSize: 13, outline: 'none', boxSizing: 'border-box', background: '#fff',
};

const lockedStyle: React.CSSProperties = {
  width: '100%', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8,
  fontSize: 13, background: '#f1f5f9', color: '#94a3b8', boxSizing: 'border-box',
};

const thStyle: React.CSSProperties = {
  textAlign: 'left', padding: '6px 10px', fontWeight: 600, color: '#64748b', fontSize: 11,
};

const tdStyle: React.CSSProperties = { padding: '5px 10px', color: '#334155' };
