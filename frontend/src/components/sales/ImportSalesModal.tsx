import { ButtonSpinner } from '../../components/LoadingSpinner';
import React, { useState, useMemo, useCallback } from 'react';
import * as XLSX from 'xlsx';
import { useAuth } from '../../contexts/AuthContext';
import { WAREHOUSES, SITE_CHANNELS } from '../../lib/constants';
import { importSalesBatch } from '../../lib/api';
import type { Warehouse, Channel, InventoryRecord } from '../../types/database';

const fmt = (n: number): string => n.toLocaleString('zh-CN');

interface ImportSalesModalProps {
  onClose: () => void;
  onSuccess: () => void;
  inventory: InventoryRecord[];
  prices: Record<string, number>;
}

export function ImportSalesModal({ onClose, onSuccess, inventory, prices }: ImportSalesModalProps) {
  const { role, site: userSite, channel: userChannel } = useAuth();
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
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [skuCol, setSkuCol] = useState('');
  const [qtyCol, setQtyCol] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    count: number; shortfalls: string[]; unmatchedSkus: string[];
  } | null>(null);
  const [loading, setLoading] = useState(false);

  // 自动猜测列名
  const guessColumns = useCallback((hdrs: string[]) => {
    const guessSku =
      hdrs.find((h) => /^sku$/i.test(h.trim())) ||
      hdrs.find((h) => /sku/i.test(h) && !/parent/i.test(h)) ||
      hdrs.find((h) => /sku|编码|货号|商品编号|款号/i.test(h)) ||
      hdrs[0] || '';
    const guessQty =
      hdrs.find((h) => /units.*confirmed/i.test(h)) ||
      hdrs.find((h) => /销量|数量|件数|销售量/i.test(h)) ||
      hdrs.find((h) => /\bqty\b|\bquantity\b/i.test(h)) ||
      hdrs.find((h) => /units/i.test(h)) ||
      hdrs[1] || hdrs[0] || '';
    return { guessSku, guessQty };
  }, []);

  const loadSheet = useCallback((wb: XLSX.WorkBook, name: string) => {
    const sheet = wb.Sheets[name];
    const json = XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Record<string, unknown>[];
    if (!json.length) {
      setHeaders([]); setRawRows([]);
      setError(`「${name}」工作表里没有数据，请换一个工作表`);
      return;
    }
    const hdrs = Object.keys(json[0]);
    const { guessSku, guessQty } = guessColumns(hdrs);
    setHeaders(hdrs); setRawRows(json);
    setSkuCol(guessSku); setQtyCol(guessQty);
    setError('');
  }, [guessColumns]);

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
    if (!skuCol || !qtyCol) return [];
    return rawRows
      .map((r) => ({ sku: String(r[skuCol] ?? '').trim(), qty: Number(r[qtyCol]) || 0 }))
      .filter((r) => r.sku && r.qty > 0);
  }, [rawRows, skuCol, qtyCol]);

  const totalQty = previewRows.reduce((a, r) => a + r.qty, 0);
  const uniqueSkus = new Set(previewRows.map((r) => r.sku)).size;

  const handleSubmit = async () => {
    if (previewRows.length === 0) { setError('请先上传文件，并确认 SKU 列 / 销量列选择正确'); return; }
    setLoading(true);
    setError('');
    try {
      const res = await importSalesBatch(
        previewRows,
        { date, site, channel },
        prices,
        role || '',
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
    <div style={overlayStyle}>
      <div style={modalStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ fontSize: 17, fontWeight: 700, color: '#1e293b' }}>批量导入今日销售</h3>
          <button onClick={onClose} style={closeBtnStyle}>✕</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* 日期 + 站点 + 渠道 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>日期</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle} />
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
            <label style={labelStyle}>上传表单（TikTok / Shopee 导出的 Excel 或 CSV）</label>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
              style={inputStyle}
            />
            {fileName && <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>已读取：{fileName}</div>}
            {error && <div style={{ fontSize: 12, color: '#ef4444', marginTop: 4 }}>{error}</div>}
          </div>

          {/* 工作表切换 */}
          {sheetNames.length > 1 && (
            <div>
              <label style={labelStyle}>工作表（文件里有多个表，选择包含 SKU 和销量的）</label>
              <select value={sheetName} onChange={(e) => handleSheetChange(e.target.value)} style={selectStyle}>
                {sheetNames.map((n) => <option key={n}>{n}</option>)}
              </select>
            </div>
          )}

          {/* 列映射 */}
          {headers.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={labelStyle}>SKU 所在列</label>
                <select value={skuCol} onChange={(e) => setSkuCol(e.target.value)} style={selectStyle}>
                  {headers.map((h) => <option key={h}>{h}</option>)}
                </select>
              </div>
              <div>
                <label style={labelStyle}>销量所在列（共 {rawRows.length} 行）</label>
                <select value={qtyCol} onChange={(e) => setQtyCol(e.target.value)} style={selectStyle}>
                  {headers.map((h) => <option key={h}>{h}</option>)}
                </select>
              </div>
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
                      <th style={{ ...thStyle, textAlign: 'right' }}>销量</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.slice(0, 30).map((r, i) => (
                      <tr key={i} style={{ borderTop: '1px solid #f1f5f9' }}>
                        <td style={tdStyle}>{r.sku}</td>
                        <td style={{ ...tdStyle, textAlign: 'right' }}>{fmt(r.qty)}</td>
                      </tr>
                    ))}
                    {previewRows.length > 30 && (
                      <tr><td colSpan={2} style={{ ...tdStyle, textAlign: 'center', color: '#94a3b8' }}>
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
              padding: '10px 14px', borderRadius: 8, fontSize: 12,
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

          <button
            onClick={handleSubmit}
            disabled={loading || previewRows.length === 0}
            style={{
              width: '100%', padding: '10px 0', background: loading ? '#94a3b8' : '#0f172a',
              color: '#fff', border: 'none', borderRadius: 10, fontSize: 15, fontWeight: 600,
              cursor: loading ? 'not-allowed' : 'pointer',
            }}
          >
            {loading ? <ButtonSpinner text="导入中..." /> : '确认导入'}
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
  width: 540, maxHeight: '90vh', overflow: 'auto',
  boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
};

const labelStyle: React.CSSProperties = { fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 };

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8,
  fontSize: 14, outline: 'none', boxSizing: 'border-box',
};

const selectStyle: React.CSSProperties = { ...inputStyle, background: '#fff' };

const lockedStyle: React.CSSProperties = {
  ...inputStyle, background: '#f8fafc', color: '#64748b',
};

const closeBtnStyle: React.CSSProperties = {
  background: 'none', border: 'none', fontSize: 18, color: '#94a3b8', cursor: 'pointer',
};

const thStyle: React.CSSProperties = {
  textAlign: 'left', padding: '6px 10px', fontWeight: 600, color: '#64748b', fontSize: 11,
};

const tdStyle: React.CSSProperties = { padding: '5px 10px', color: '#334155' };
