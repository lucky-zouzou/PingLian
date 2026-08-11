import React, { useState, useMemo, useRef } from 'react';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { Plus, Upload, Download, RefreshCw, Search } from 'lucide-react';
import * as XLSX from 'xlsx';
import { useAuth } from '../../contexts/AuthContext';
import { useSkuCatalog } from '../../hooks/useData';
import { insertSku, updateSku, deleteSku, importSkuBatch } from '../../lib/api';

const fmt = (n: number): string => n.toLocaleString('zh-CN');

export function SkuTab() {
  const { isAdmin } = useAuth();
  const { data, loading, error, refetch } = useSkuCatalog();
  const [search, setSearch] = useState('');

  // Modals
  const [showAdd, setShowAdd] = useState(false);
  const [editTarget, setEditTarget] = useState<{ sku: string; name: string } | null>(null);
  const [formSku, setFormSku] = useState('');
  const [formName, setFormName] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Import
  const [importMsg, setImportMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // Pagination & Sorting
  const PAGE_SIZE = 20;
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<string>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Filtered & sorted data
  const filtered = useMemo(() => {
    let rows = data || [];
    if (search.trim()) {
      const q = search.toLowerCase();
      rows = rows.filter(r => r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q));
    }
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
  }, [data, search, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  // Reset page on search
  const handleSearch = (v: string) => { setSearch(v); setPage(1); };

  const handleRefresh = () => refetch();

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

  // --- Add ---
  const openAdd = () => {
    setFormSku(''); setFormName(''); setFormError(''); setShowAdd(true);
  };
  const handleAdd = async () => {
    if (!formSku.trim() || !formName.trim()) { setFormError('SKU 和名称不能为空'); return; }
    setSaving(true); setFormError('');
    try { await insertSku(formSku.trim(), formName.trim()); setShowAdd(false); refetch(); }
    catch (e) { setFormError(e instanceof Error ? e.message : '新增失败'); }
    finally { setSaving(false); }
  };

  // --- Edit ---
  const openEdit = (sku: string, name: string) => {
    setEditTarget({ sku, name }); setFormName(name); setFormError('');
  };
  const handleEdit = async () => {
    if (!editTarget || !formName.trim()) return;
    setSaving(true); setFormError('');
    try { await updateSku(editTarget.sku, formName.trim()); setEditTarget(null); refetch(); }
    catch (e) { setFormError(e instanceof Error ? e.message : '更新失败'); }
    finally { setSaving(false); }
  };

  // --- Delete ---
  const handleDelete = async (sku: string) => {
    if (!window.confirm(`确认删除 SKU ${sku}？`)) return;
    try { await deleteSku(sku); refetch(); }
    catch (e) { alert(e instanceof Error ? e.message : '删除失败'); }
  };

  // --- Excel Import ---
  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportMsg('');
    try {
      const data = await file.arrayBuffer();
      const wb = XLSX.read(data, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      const rows = json.map(r => ({
        sku: String(r['SKU'] ?? r['sku'] ?? '').trim(),
        name: String(r['商品名称'] ?? r['name'] ?? r['名称'] ?? '').trim(),
      })).filter(r => r.sku && r.name);
      if (rows.length === 0) { setImportMsg('未识别到有效数据，请检查文件格式'); return; }
      const count = await importSkuBatch(rows);
      setImportMsg(`导入完成：处理 ${count} 条`);
      refetch();
    } catch (err) {
      setImportMsg(err instanceof Error ? err.message : '导入失败');
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  // --- Download Template ---
  const downloadTemplate = () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['SKU', '商品名称'],
      ['H001-4-BLUE-XS-SJ', '龙耀肩扣升级系列-深蓝-迷你'],
    ]);
    ws['!cols'] = [{ wch: 22 }, { wch: 30 }];
    XLSX.utils.book_append_sheet(wb, ws, 'SKU目录');
    XLSX.writeFile(wb, 'SKU导入模版.xlsx');
  };

  // --- Export All ---
  const exportAll = () => {
    if (!data || data.length === 0) return;
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data.map(r => ({ SKU: r.sku, 商品名称: r.name, 创建时间: r.created_at?.slice(0, 10) || '' })));
    ws['!cols'] = [{ wch: 22 }, { wch: 30 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, 'SKU目录');
    XLSX.writeFile(wb, 'SKU目录.xlsx');
  };

  if (loading) return <div style={{ padding: 20, color: '#94a3b8' }}><LoadingSpinner /></div>;
  if (error) return <div style={{ padding: 20, color: '#ef4444' }}>加载失败: {error}</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>SKU 管理</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={handleRefresh} style={outlineBtnStyle}><RefreshCw size={14} /> 刷新</button>
          {isAdmin && (
            <>
              <button onClick={openAdd} style={primaryBtnStyle}><Plus size={14} /> 新增</button>
              <button onClick={() => fileRef.current?.click()} style={darkBtnStyle}><Upload size={14} /> 批量导入</button>
              <button onClick={downloadTemplate} style={outlineBtnStyle}><Download size={14} /> 批量导入模版</button>
              <input ref={fileRef} type="file" accept=".xlsx,.xls" onChange={handleImport} style={{ display: 'none' }} />
            </>
          )}
          <button onClick={exportAll} style={outlineBtnStyle}><Download size={14} /> 导出全部</button>
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 12 }}>
        <StatCard label="SKU 总数" value={fmt(data?.length || 0)} />
        <StatCard label="当前筛选" value={fmt(filtered.length)} />
      </div>

      {/* Import message */}
      {importMsg && (
        <div style={{ padding: '8px 14px', background: importMsg.includes('失败') ? '#fef2f2' : '#f0fdf4', color: importMsg.includes('失败') ? '#dc2626' : '#166534', borderRadius: 8, fontSize: 13, border: `1px solid ${importMsg.includes('失败') ? '#fecaca' : '#bbf7d0'}` }}>{importMsg}</div>
      )}

      {/* Search */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Search size={14} style={{ color: '#94a3b8' }} />
        <input
          value={search}
          onChange={(e) => handleSearch(e.target.value)}
          placeholder="搜索 SKU 或名称..."
          style={{ fontSize: 13, padding: '5px 12px', border: '1px solid #e2e8f0', borderRadius: 8, outline: 'none', width: 240, color: '#475569' }}
        />
      </div>

      {/* Table */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden', padding: 0 }}>
        <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              <th onClick={() => handleSort('sku')} style={{ ...thStyle, cursor: 'pointer', userSelect: 'none' }}>SKU{sortArrow('sku')}</th>
              <th onClick={() => handleSort('name')} style={{ ...thStyle, cursor: 'pointer', userSelect: 'none' }}>商品名称{sortArrow('name')}</th>
              <th onClick={() => handleSort('created_at')} style={{ ...thStyle, textAlign: 'right', cursor: 'pointer', userSelect: 'none' }}>创建时间{sortArrow('created_at')}</th>
              {isAdmin && <th style={{ ...thStyle, textAlign: 'center', width: 120 }}>操作</th>}
            </tr>
          </thead>
          <tbody>
            {paged.map((r) => (
              <tr key={r.sku} style={{ borderTop: '1px solid #f1f5f9' }}>
                <td style={{ ...tdStyle, fontFamily: 'monospace', fontWeight: 500 }}>{r.sku}</td>
                <td style={tdStyle}>{r.name}</td>
                <td style={{ ...tdStyle, textAlign: 'right', color: '#94a3b8' }}>{r.created_at?.slice(0, 10) || '—'}</td>
                {isAdmin && (
                  <td style={{ ...tdStyle, textAlign: 'center' }}>
                    <button onClick={() => openEdit(r.sku, r.name)} style={linkBtnStyle}>编辑</button>
                    <button onClick={() => handleDelete(r.sku)} style={{ ...linkBtnStyle, color: '#dc2626', marginLeft: 8 }}>删除</button>
                  </td>
                )}
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={isAdmin ? 4 : 3} style={{ ...tdStyle, textAlign: 'center', color: '#94a3b8', padding: '32px 0' }}>
                暂无 SKU 数据
              </td></tr>
            )}
          </tbody>
        </table>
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

      {/* Add Modal */}
      {showAdd && (
        <div style={overlayStyle}>
          <div style={modalStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h3 style={{ fontSize: 17, fontWeight: 700, color: '#1e293b' }}>新增 SKU</h3>
              <button onClick={() => setShowAdd(false)} style={closeBtnStyle}>✕</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={labelStyle}>SKU 编码</label>
                <input value={formSku} onChange={(e) => { setFormSku(e.target.value); setFormError(''); }} placeholder="输入 SKU 编码" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>商品名称</label>
                <input value={formName} onChange={(e) => { setFormName(e.target.value); setFormError(''); }} placeholder="输入中文名称" style={inputStyle} />
              </div>
              {formError && <div style={{ fontSize: 12, color: '#ef4444' }}>{formError}</div>}
              <button onClick={handleAdd} disabled={saving} style={{
                width: '100%', padding: '10px 0', background: saving ? '#94a3b8' : '#6366f1',
                color: '#fff', border: 'none', borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: saving ? 'not-allowed' : 'pointer',
              }}>{saving ? '保存中...' : '确认新增'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editTarget && (
        <div style={overlayStyle}>
          <div style={modalStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h3 style={{ fontSize: 17, fontWeight: 700, color: '#1e293b' }}>编辑 SKU</h3>
              <button onClick={() => setEditTarget(null)} style={closeBtnStyle}>✕</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={labelStyle}>SKU 编码（不可修改）</label>
                <div style={{ ...inputStyle, background: '#f8fafc', color: '#64748b', fontFamily: 'monospace' }}>
                  {editTarget.sku}
                </div>
              </div>
              <div>
                <label style={labelStyle}>商品名称</label>
                <input value={formName} onChange={(e) => { setFormName(e.target.value); setFormError(''); }} placeholder="输入中文名称" style={inputStyle} />
              </div>
              {formError && <div style={{ fontSize: 12, color: '#ef4444' }}>{formError}</div>}
              <button onClick={handleEdit} disabled={saving} style={{
                width: '100%', padding: '10px 0', background: saving ? '#94a3b8' : '#6366f1',
                color: '#fff', border: 'none', borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: saving ? 'not-allowed' : 'pointer',
              }}>{saving ? '保存中...' : '保存修改'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- StatCard ----
function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div style={cardStyle}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: 13, color: '#94a3b8' }}>{label}</span>
        <span style={{ fontSize: 20, fontWeight: 700, color: '#1e293b' }}>{value}</span>
      </div>
    </div>
  );
}

// ---- Styles ----
const cardStyle: React.CSSProperties = {
  background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '16px 20px',
};

const overlayStyle: React.CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
};

const modalStyle: React.CSSProperties = {
  background: '#fff', borderRadius: 16, padding: '28px 28px 24px',
  width: 480, maxHeight: '90vh', overflow: 'auto',
  boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
};

const labelStyle: React.CSSProperties = { fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 };

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8,
  fontSize: 14, outline: 'none', boxSizing: 'border-box',
};

const closeBtnStyle: React.CSSProperties = {
  background: 'none', border: 'none', fontSize: 18, color: '#94a3b8', cursor: 'pointer',
};

const thStyle: React.CSSProperties = {
  textAlign: 'left', padding: '10px 14px', fontWeight: 600, color: '#64748b', fontSize: 12,
};

const tdStyle: React.CSSProperties = { padding: '9px 14px', color: '#334155' };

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

const linkBtnStyle: React.CSSProperties = {
  background: 'none', border: 'none', color: '#6366f1', cursor: 'pointer', fontSize: 12, fontWeight: 500,
};

const pageBtnStyle: React.CSSProperties = {
  padding: '4px 10px', fontSize: 12, borderRadius: 6,
  border: '1px solid #e2e8f0', background: '#fff', color: '#475569',
  cursor: 'pointer',
};
