import React, { useState, useMemo } from 'react';
import { Upload, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { WAREHOUSES, ALL_CHANNELS } from '../../lib/constants';
import { importInventoryBatch } from '../../lib/api';
import type { Warehouse, Channel } from '../../types/database';

interface Props {
  onClose: () => void;
  onImported: () => void;
  siteScoped: boolean;
  lockedSite: Warehouse | null;
  lockedChannel: Channel | null;
}

// 库存导入仅支持线上渠道，线下分销不需要库存导入
const IMPORT_CHANNELS: Channel[] = ALL_CHANNELS.filter((c): c is Channel => c !== '线下分销');

/** 根据表头自动猜测各列名 */
function guessColumns(headers: string[]) {
  const guessSku =
    headers.find((h) => /^sku$/i.test(h.trim())) ||
    headers.find((h) => /sku/i.test(h) && !/parent/i.test(h)) ||
    headers.find((h) => /sku|编码|货号|商品编号|款号/i.test(h)) ||
    headers[0];
  const guessName = headers.find((h) => /商品名称|品名|name|product/i.test(h)) || '';
  const guessQty =
    headers.find((h) => /可用量|库存|数量|qty|quantity|stock/i.test(h)) ||
    headers[1] ||
    headers[0];
  const guessDate =
    headers.find((h) => /到仓日期|日期|date|到仓/i.test(h)) || '';
  const guessWarehouse =
    headers.find((h) => /仓库|站点|warehouse|site/i.test(h)) || '';
  const guessChannel =
    headers.find((h) => /^渠道$|channel/i.test(h)) || '';
  return { guessSku, guessName, guessQty, guessDate, guessWarehouse, guessChannel };
}

export function InventoryImportModal({ onClose, onImported, siteScoped, lockedSite, lockedChannel }: Props) {
  const [site, setSite] = useState<string>(siteScoped && lockedSite ? lockedSite : WAREHOUSES[0]);
  const [channel, setChannel] = useState<string>(siteScoped && lockedChannel ? lockedChannel : 'TikTok');
  const [fileName, setFileName] = useState('');
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [sheetName, setSheetName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [skuCol, setSkuCol] = useState('');
  const [nameCol, setNameCol] = useState('');
  const [qtyCol, setQtyCol] = useState('');
  const [dateCol, setDateCol] = useState('');
  const [warehouseCol, setWarehouseCol] = useState('');
  const [channelCol, setChannelCol] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ updated: number; created: number } | null>(null);
  const [importing, setImporting] = useState(false);

  const loadSheet = (wb: XLSX.WorkBook, name: string) => {
    const sheet = wb.Sheets[name];
    const json = XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Record<string, unknown>[];
    if (!json.length) {
      setHeaders([]);
      setRawRows([]);
      setError(`「${name}」这个工作表里没有数据，请换一个工作表试试`);
      return;
    }
    const hdrs = Object.keys(json[0]);
    const { guessSku, guessName, guessQty, guessDate, guessWarehouse, guessChannel } = guessColumns(hdrs);
    setHeaders(hdrs);
    setRawRows(json);
    setSkuCol(guessSku);
    setNameCol(guessName);
    setQtyCol(guessQty);
    setDateCol(guessDate);
    setWarehouseCol(guessWarehouse);
    setChannelCol(guessChannel);
    setError('');
  };

  const handleFile = (file: File) => {
    setError('');
    setResult(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: 'array' });
        setWorkbook(wb);
        const names = wb.SheetNames || [];
        setSheetNames(names);
        setFileName(file.name);
        setSheetName(names[0] || '');
        loadSheet(wb, names[0] || '');
      } catch {
        setError('文件解析失败，请确认是 Excel(.xlsx) 或 CSV 格式');
      }
    };
    reader.onerror = () => setError('文件读取失败，请重试');
    reader.readAsArrayBuffer(file);
  };

  const handleSheetChange = (name: string) => {
    setSheetName(name);
    if (workbook) loadSheet(workbook, name);
  };

  const previewRows = useMemo(() => {
    if (!skuCol || !qtyCol) return [];
    return rawRows
      .map((r) => ({
        warehouse: warehouseCol ? String(r[warehouseCol] ?? '').trim() : '',
        channel: channelCol ? String(r[channelCol] ?? '').trim() : '',
        sku: String(r[skuCol] ?? '').trim(),
        name: nameCol ? String(r[nameCol] ?? '').trim() : '',
        qty: Number(r[qtyCol]) || 0,
        arrivedAt: dateCol ? String(r[dateCol] ?? '').trim() : '',
      }))
      .filter((r) => r.sku);
  }, [rawRows, skuCol, nameCol, qtyCol, dateCol, warehouseCol, channelCol]);

  const submit = async () => {
    if (previewRows.length === 0) {
      setError('请先上传文件，并确认 SKU 列/库存数量列选择正确');
      return;
    }
    setImporting(true);
    setError('');
    try {
      // 按仓库+渠道分组，每组单独调用 importInventoryBatch
      const groups = new Map<string, typeof previewRows>();
      for (const row of previewRows) {
        const wh = row.warehouse || site;
        const ch = row.channel || channel;
        const key = `${wh}|${ch}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(row);
      }
      let totalUpdated = 0;
      let totalCreated = 0;
      for (const [key, rows] of groups) {
        const [wh, ch] = key.split('|');
        const res = await importInventoryBatch(rows, wh, ch);
        totalUpdated += res.updated;
        totalCreated += res.created;
      }
      setResult({ updated: totalUpdated, created: totalCreated });
      onImported();
    } catch (e) {
      setError(`导入失败: ${(e as Error).message}`);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div style={overlayStyle} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={modalStyle} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: '#1e293b', margin: 0 }}>批量导入库存</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Site & Channel */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>站点</label>
              {siteScoped ? (
                <div style={lockedTextStyle}>{lockedSite}（本站点）</div>
              ) : (
                <select value={site} onChange={(e) => setSite(e.target.value)} style={selectStyle}>
                  {WAREHOUSES.map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
              )}
            </div>
            <div>
              <label style={labelStyle}>渠道（虚拟仓库）</label>
              {siteScoped ? (
                <div style={lockedTextStyle}>{lockedChannel}（本渠道）</div>
              ) : (
                <select value={channel} onChange={(e) => setChannel(e.target.value)} style={selectStyle}>
                  {IMPORT_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              )}
            </div>
          </div>

          {/* File upload */}
          <div>
            <label style={labelStyle}>上传库存表（WMS/平台导出的 Excel 或 CSV 均可）</label>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
              style={{ display: 'block', width: '100%', marginTop: 4, fontSize: 13 }}
            />
            {fileName && <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>已读取：{fileName}</div>}
          </div>

          {/* Error */}
          {error && (
            <div style={{ padding: '8px 12px', background: '#fef2f2', color: '#dc2626', borderRadius: 8, fontSize: 13 }}>
              {error}
            </div>
          )}

          {/* Sheet selector */}
          {sheetNames.length > 1 && (
            <div>
              <label style={labelStyle}>工作表</label>
              <select value={sheetName} onChange={(e) => handleSheetChange(e.target.value)} style={selectStyle}>
                {sheetNames.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          )}

          {/* Column mapping */}
          {headers.length > 0 && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                <div>
                  <label style={labelStyle}>仓库列（可选）</label>
                  <select value={warehouseCol} onChange={(e) => setWarehouseCol(e.target.value)} style={selectStyle}>
                    <option value="">（使用上方选择）</option>
                    {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>渠道列（可选）</label>
                  <select value={channelCol} onChange={(e) => setChannelCol(e.target.value)} style={selectStyle}>
                    <option value="">（使用上方选择）</option>
                    {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>SKU 所在列</label>
                  <select value={skuCol} onChange={(e) => setSkuCol(e.target.value)} style={selectStyle}>
                    {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                <div>
                  <label style={labelStyle}>商品名称列（可选）</label>
                  <select value={nameCol} onChange={(e) => setNameCol(e.target.value)} style={selectStyle}>
                    <option value="">（不导入名称）</option>
                    {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>库存(件)列（共 {rawRows.length} 行）</label>
                  <select value={qtyCol} onChange={(e) => setQtyCol(e.target.value)} style={selectStyle}>
                    {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>到仓日期列（可选）</label>
                  <select value={dateCol} onChange={(e) => setDateCol(e.target.value)} style={selectStyle}>
                    <option value="">（默认今天）</option>
                    {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              </div>
            </>
          )}

          {/* Preview table */}
          {previewRows.length > 0 && (
            <div style={{ maxHeight: 180, overflow: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: '#f8fafc' }}>
                    <th style={{ textAlign: 'left', padding: '6px 10px', color: '#94a3b8', fontWeight: 500 }}>仓库</th>
                    <th style={{ textAlign: 'left', padding: '6px 10px', color: '#94a3b8', fontWeight: 500 }}>渠道</th>
                    <th style={{ textAlign: 'left', padding: '6px 10px', color: '#94a3b8', fontWeight: 500 }}>SKU</th>
                    <th style={{ textAlign: 'left', padding: '6px 10px', color: '#94a3b8', fontWeight: 500 }}>商品名称</th>
                    <th style={{ textAlign: 'right', padding: '6px 10px', color: '#94a3b8', fontWeight: 500 }}>库存(件)</th>
                    <th style={{ textAlign: 'right', padding: '6px 10px', color: '#94a3b8', fontWeight: 500 }}>到仓日期</th>
                  </tr>
                </thead>
                <tbody>
                  {previewRows.slice(0, 50).map((r, i) => (
                    <tr key={i} style={{ borderTop: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '5px 10px', color: '#334155' }}>{r.warehouse || site}</td>
                      <td style={{ padding: '5px 10px', color: '#334155' }}>{r.channel || channel}</td>
                      <td style={{ padding: '5px 10px', color: '#334155' }}>{r.sku}</td>
                      <td style={{ padding: '5px 10px', color: '#94a3b8' }}>{r.name || '—'}</td>
                      <td style={{ padding: '5px 10px', textAlign: 'right', color: '#334155', fontVariantNumeric: 'tabular-nums' }}>
                        {r.qty.toLocaleString('zh-CN')}
                      </td>
                      <td style={{ padding: '5px 10px', textAlign: 'right', color: '#94a3b8' }}>
                        {r.arrivedAt || '默认今天'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {previewRows.length > 50 && (
                <div style={{ fontSize: 11, color: '#94a3b8', padding: '4px 10px' }}>
                  仅预览前 50 行，实际会全部导入
                </div>
              )}
            </div>
          )}

          {/* Hint */}
          <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.6 }}>
            如果 Excel 中包含「仓库」「渠道」列则逐行使用对应值，否则统一使用上方选择的仓库和渠道。导入按 SKU 匹配 upsert：已有 SKU 更新数量和到仓日期，新 SKU 自动新增。
          </div>

          {/* Result */}
          {result && (
            <div style={{ padding: '10px 14px', background: '#f0fdf4', color: '#166534', borderRadius: 8, fontSize: 13 }}>
              导入成功：更新 {result.updated} 个 SKU，新增 {result.created} 个 SKU
            </div>
          )}

          {/* Submit */}
          <button
            onClick={submit}
            disabled={importing || previewRows.length === 0}
            style={{
              width: '100%',
              padding: '10px 0',
              background: importing ? '#a5b4fc' : '#6366f1',
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              cursor: importing ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <Upload size={15} /> {importing ? '导入中...' : '确认导入'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- Shared styles ----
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
const lockedTextStyle: React.CSSProperties = {
  width: '100%', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8,
  fontSize: 13, background: '#f1f5f9', color: '#94a3b8', boxSizing: 'border-box',
};
