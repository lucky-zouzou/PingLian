import React, { useState, useMemo } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useBatches } from '../../hooks/useData';
import { BATCH_STAGES } from '../../lib/constants';
import type { Batch } from '../../types/database';

const fmt = (n: number): string => n.toLocaleString('zh-CN');

const STAGE_COLORS: Record<number, { bg: string; text: string; border: string }> = {
  0: { bg: '#f8fafc', text: '#475569', border: '#e2e8f0' },
  1: { bg: '#fffbeb', text: '#b45309', border: '#fcd34d' },
  2: { bg: '#f0f9ff', text: '#0369a1', border: '#bae6fd' },
  3: { bg: '#f5f3ff', text: '#6d28d9', border: '#c4b5fd' },
  4: { bg: '#ecfdf5', text: '#065f46', border: '#a7f3d0' },
  5: { bg: '#fff7ed', text: '#c2410c', border: '#fed7aa' },
  6: { bg: '#fdf2f8', text: '#9d174d', border: '#fbcfe8' },
  7: { bg: '#f0fdf4', text: '#166534', border: '#86efac' },
};

const BATCH_TYPES = ['全部', '老款', '新品'] as const;

export function BatchesTab() {
  const { isAdmin, siteScoped } = useAuth();
  const { data: batches, loading, error } = useBatches();
  const [stageFilter, setStageFilter] = useState<string>('全部');
  const [typeFilter, setTypeFilter] = useState<string>('全部');
  const [searchText, setSearchText] = useState('');

  const filtered = useMemo(() => {
    let rows = batches;
    if (stageFilter !== '全部') {
      const idx = BATCH_STAGES.indexOf(stageFilter as typeof BATCH_STAGES[number]);
      rows = rows.filter((b) => b.currentStage === idx || b.current_stage === idx);
    }
    if (typeFilter !== '全部') {
      rows = rows.filter((b) => b.type === typeFilter);
    }
    if (searchText.trim()) {
      const q = searchText.toLowerCase();
      rows = rows.filter((b) => b.id.toLowerCase().includes(q) || b.sku.toLowerCase().includes(q) || b.name.toLowerCase().includes(q));
    }
    return rows;
  }, [batches, stageFilter, typeFilter, searchText]);

  if (siteScoped) {
    return <div style={{ padding: 20, color: '#94a3b8' }}>运营角色仅可查看销售/库存，生产批次请由供应链或管理员账户查看</div>;
  }
  if (loading) return <div style={{ padding: 20, color: '#94a3b8' }}>加载中...</div>;
  if (error) return <div style={{ padding: 20, color: '#ef4444' }}>加载失败: {error}</div>;

  const currentStage = (b: Batch) => b.current_stage ?? 0;

  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', marginBottom: 20 }}>生产批次</h1>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}
          style={{ padding: '7px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, outline: 'none' }}>
          <option value="全部">全部环节</option>
          {BATCH_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}
          style={{ padding: '7px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, outline: 'none' }}>
          {BATCH_TYPES.map((t) => <option key={t} value={t === '全部' ? '全部' : t}>{t}</option>)}
        </select>
        <input value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="搜索批次号/SKU/名称..."
          style={{ padding: '7px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, outline: 'none', width: 220 }} />
        <span style={{ fontSize: 13, color: '#94a3b8' }}>共 {filtered.length} 个批次</span>
      </div>

      {/* Batch Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {filtered.map((batch) => {
          const stage = currentStage(batch);
          const colors = STAGE_COLORS[stage] || STAGE_COLORS[0];
          return (
            <div key={batch.id} style={{
              background: '#fff', border: `1px solid ${colors.border}`, borderRadius: 10,
              padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 16,
              borderLeft: `4px solid ${colors.text}`,
            }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                  <span style={{ fontWeight: 700, fontSize: 14, color: '#1e293b' }}>{batch.id}</span>
                  {batch.urgent && (
                    <span style={{ background: '#fef2f2', color: '#ef4444', padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600 }}>紧急</span>
                  )}
                  <span style={{
                    background: colors.bg, color: colors.text,
                    padding: '2px 10px', borderRadius: 4, fontSize: 12, fontWeight: 500,
                  }}>
                    {BATCH_STAGES[stage]}
                  </span>
                  <span style={{
                    background: batch.type === '新品' ? '#fdf4ff' : '#f8fafc',
                    color: batch.type === '新品' ? '#a21caf' : '#475569',
                    padding: '2px 8px', borderRadius: 4, fontSize: 11,
                  }}>
                    {batch.type}
                  </span>
                </div>
                <div style={{ fontSize: 13, color: '#475569' }}>
                  <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{batch.sku}</span>
                  <span style={{ margin: '0 8px', color: '#cbd5e1' }}>|</span>
                  {batch.name}
                  <span style={{ margin: '0 8px', color: '#cbd5e1' }}>|</span>
                  计划 {fmt(batch.qty)} 件
                  {batch.confirmed_qty && <span> · 确认 {fmt(batch.confirmed_qty)} 件</span>}
                  {batch.factory && <span> · {batch.factory}</span>}
                </div>
                {batch.delay_note && (
                  <div style={{ fontSize: 12, color: '#ef4444', marginTop: 4 }}>
                    ⚠ 延误: {batch.delay_note.slice(0, 80)}{batch.delay_note.length > 80 ? '...' : ''}
                  </div>
                )}
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                  {batch.submitted_at ? `提交: ${batch.submitted_at}` : ''}
                </div>
                {isAdmin && stage < 7 && (
                  <button style={{
                    marginTop: 6, padding: '4px 14px', background: '#6366f1', color: '#fff',
                    border: 'none', borderRadius: 6, fontSize: 12, cursor: 'pointer',
                  }}>
                    推进
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>暂无生产批次</div>
        )}
      </div>
    </div>
  );
}
