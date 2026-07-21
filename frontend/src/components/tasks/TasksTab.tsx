import React, { useState, useMemo } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useTasks } from '../../hooks/useData';
import { TASK_STAGES_NORMAL, TASK_STAGES_APPROVAL, APPROVAL_TASK_TYPES, isApprovalTaskType } from '../../lib/constants';
import type { Task } from '../../types/database';

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  '待处理': { bg: '#f8fafc', text: '#475569' },
  '进行中': { bg: '#fffbeb', text: '#b45309' },
  '已完成': { bg: '#f0fdf4', text: '#166534' },
  '已驳回': { bg: '#fef2f2', text: '#dc2626' },
};

export function TasksTab() {
  const { isAdmin, siteScoped, site: userSite } = useAuth();
  const { data: tasks, loading, error } = useTasks(siteScoped ? userSite : null);
  const [statusFilter, setStatusFilter] = useState<string>('全部');
  const [typeFilter, setTypeFilter] = useState<string>('全部');

  const filtered = useMemo(() => {
    let rows = tasks;
    if (statusFilter !== '全部') rows = rows.filter((t) => t.status === statusFilter);
    if (typeFilter !== '全部') rows = rows.filter((t) => t.type === typeFilter);
    return rows;
  }, [tasks, statusFilter, typeFilter]);

  if (loading) return <div style={{ padding: 20, color: '#94a3b8' }}>加载中...</div>;
  if (error) return <div style={{ padding: 20, color: '#ef4444' }}>加载失败: {error}</div>;

  const getStages = (t: Task) => isApprovalTaskType(t.type as never) ? TASK_STAGES_APPROVAL : TASK_STAGES_NORMAL;

  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', marginBottom: 20 }}>任务管理</h1>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
          style={{ padding: '7px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, outline: 'none' }}>
          <option value="全部">全部状态</option>
          <option value="待处理">待处理</option>
          <option value="进行中">进行中</option>
          <option value="已完成">已完成</option>
          <option value="已驳回">已驳回</option>
        </select>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}
          style={{ padding: '7px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, outline: 'none' }}>
          <option value="全部">全部类型</option>
          <option value="日常任务">日常任务</option>
          {APPROVAL_TASK_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <span style={{ fontSize: 13, color: '#94a3b8' }}>共 {filtered.length} 个任务</span>
      </div>

      {/* Task List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {filtered.map((task) => {
          const colors = STATUS_COLORS[task.status] || STATUS_COLORS['待处理'];
          const stages = getStages(task);
          return (
            <div key={task.id} style={{
              background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10,
              padding: '14px 18px', display: 'flex', alignItems: 'flex-start', gap: 14,
            }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <span style={{ fontWeight: 700, fontSize: 14, color: '#1e293b' }}>{task.title}</span>
                  <span style={{
                    background: colors.bg, color: colors.text,
                    padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600,
                  }}>
                    {task.status}
                  </span>
                  <span style={{
                    background: '#f1f5f9', color: '#475569',
                    padding: '2px 6px', borderRadius: 4, fontSize: 11,
                  }}>
                    {task.type}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: '#64748b', lineHeight: 1.6 }}>
                  负责人: {task.assignee}
                  {task.site && <span> · 站点: {task.site}</span>}
                  {task.department && <span> · 部门: {task.department}</span>}
                  {task.dueDate && <span> · 截止: {task.dueDate}</span>}
                  {task.sku && <span> · SKU: {task.sku}</span>}
                  {task.qty != null && <span> · 数量: {task.qty}</span>}
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                  环节: {stages[task.stage] || '-'} ({task.stage + 1}/{stages.length})
                </div>
                {/* Operation log */}
                {Array.isArray(task.log) && task.log.length > 0 && (
                  <div style={{ marginTop: 6, padding: '6px 10px', background: '#f8fafc', borderRadius: 6, fontSize: 11, color: '#64748b' }}>
                    {task.log.slice(-2).map((entry, i) => (
                      <div key={i}>{entry.at}: {entry.by} — {entry.text}</div>
                    ))}
                  </div>
                )}
              </div>
              <div style={{ flexShrink: 0, display: 'flex', gap: 6 }}>
                {isAdmin && task.status === '待处理' && (
                  <button style={{
                    padding: '5px 12px', background: '#6366f1', color: '#fff',
                    border: 'none', borderRadius: 6, fontSize: 12, cursor: 'pointer',
                  }}>开始处理</button>
                )}
                {isAdmin && task.status === '进行中' && (
                  <button style={{
                    padding: '5px 12px', background: '#22c55e', color: '#fff',
                    border: 'none', borderRadius: 6, fontSize: 12, cursor: 'pointer',
                  }}>完成</button>
                )}
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>暂无任务</div>
        )}
      </div>
    </div>
  );
}
