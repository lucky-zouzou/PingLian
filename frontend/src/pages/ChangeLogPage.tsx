import React, { useState, useMemo } from 'react';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ArrowUpRight } from 'lucide-react';
import { useChangeLog } from '../hooks/useData';
import { Badge } from '../components/Badge';
import type { ChangeLogEntry } from '../types/database';

// ---- 导出全量数据备份 ----
async function exportFullBackup() {
  try {
    const { supabase } = await import('../lib/supabase');
    // 并行获取所有表数据
    const tables = ['sales', 'inventory', 'batches', 'tasks', 'new_product_projects', 'monthly_stocking_submissions', 'change_log', 'sku_prices'] as const;
    const results: Record<string, unknown[]> = {};

    await Promise.all(tables.map(async (table) => {
      const { data } = await supabase.from(table).select('*');
      results[table] = data || [];
    }));

    const blob = new Blob([JSON.stringify(results, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `loong-jump-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    console.error('导出失败', e);
    alert('导出失败，请重试');
  }
}

// ============================================
// 主页面组件
// ============================================
export function ChangeLogPage() {
  const { data: logs, loading, error } = useChangeLog();
  const [search, setSearch] = useState('');

  const filteredLog = useMemo(() => {
    if (!search.trim()) return logs;
    const q = search.toLowerCase();
    return logs.filter((l: ChangeLogEntry) =>
      (l.entity && l.entity.toLowerCase().includes(q)) ||
      (l.action && l.action.toLowerCase().includes(q)) ||
      (l.role && l.role.toLowerCase().includes(q)) ||
      (l.detail && l.detail.toLowerCase().includes(q)) ||
      (l.operator && l.operator.toLowerCase().includes(q))
    );
  }, [logs, search]);

  if (loading) return <div style={{ padding: 20, color: '#94a3b8', fontSize: 14 }}><LoadingSpinner /></div>;
  if (error) return <div style={{ padding: 20, color: '#ef4444', fontSize: 14 }}>加载失败: {error}</div>;

  return (
    <div>
      {/* 标题栏 */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>修改日志</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索内容/类型/身份"
            style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '7px 12px', fontSize: 13, outline: 'none', width: 220 }} />
          <button onClick={exportFullBackup} style={{
            display: 'flex', alignItems: 'center', gap: 6,
            background: '#334155', color: '#fff', border: 'none',
            padding: '7px 14px', borderRadius: 8, fontSize: 12, fontWeight: 500, cursor: 'pointer',
          }}>
            <ArrowUpRight size={14} /> 导出全量数据备份（JSON）
          </button>
        </div>
      </div>

      {/* 说明文字 */}
      <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 16 }}>
        记录看板内所有手动操作（提交、审批、驳回、推进、库存调整等），最多保留最近 500 条，全员可见；
        右上角"导出全量数据备份"可以把销售、库存、生产批次、任务、修改日志、备货计划等全部数据打包下载，用于定期备份或迁移到正式后端
      </div>

      {/* 日志表格 */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
        <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f8fafc', color: '#64748b', fontSize: 12 }}>
              <th style={{ textAlign: 'left', padding: '10px 16px', fontWeight: 500 }}>时间</th>
              <th style={{ textAlign: 'left', padding: '10px 16px', fontWeight: 500 }}>操作身份</th>
              <th style={{ textAlign: 'left', padding: '10px 16px', fontWeight: 500 }}>对象</th>
              <th style={{ textAlign: 'left', padding: '10px 16px', fontWeight: 500 }}>操作</th>
              <th style={{ textAlign: 'left', padding: '10px 16px', fontWeight: 500 }}>详情</th>
            </tr>
          </thead>
          <tbody>
            {filteredLog.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '40px 16px', textAlign: 'center', color: '#94a3b8' }}>暂无记录</td>
              </tr>
            ) : (
              filteredLog.map((l: ChangeLogEntry) => (
                <tr key={l.id} style={{ borderTop: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '10px 16px', color: '#64748b', whiteSpace: 'nowrap' }}>
                    {l.at ? l.at.slice(0, 16).replace('T', ' ') : '—'}
                  </td>
                  <td style={{ padding: '10px 16px' }}>
                    <Badge tone="slate">{l.role}</Badge>
                    {l.operator && l.operator !== l.role && (
                      <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{l.operator}</div>
                    )}
                  </td>
                  <td style={{ padding: '10px 16px', color: '#64748b' }}>{l.entity || '—'}</td>
                  <td style={{ padding: '10px 16px', fontWeight: 500 }}>{l.action || '—'}</td>
                  <td style={{ padding: '10px 16px', color: '#475569' }}>{l.detail || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
