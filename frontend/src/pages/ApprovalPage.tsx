import React, { useState, useMemo, useCallback } from 'react';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Zap, Users, Clock, Plus, Check, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTasks, useSkuCatalog } from '../hooks/useData';
import {
  TASK_STAGES_APPROVAL,
  isApprovalTaskType,
  TASK_APPROVAL_STAGE_OWNER,
  ARCHIVE_AFTER_DAYS,
  TASK_PRESETS_APPROVAL,
} from '../lib/constants';
import { advanceTask, rejectTaskApi, reopenTask, createTask } from '../lib/api';
import { todayStr } from '../lib/utils';
import { Badge } from '../components/Badge';
import { StageTracker } from '../components/StageTracker';
import { TaskCreateModal } from '../components/TaskCreateModal';
import type { Task } from '../types/database';

export function ApprovalPage() {
  const { isAdmin, role, siteScoped, site: userSite, displayName } = useAuth();
  const { data: tasks, loading, error, refetch } = useTasks(siteScoped ? userSite : null);
  const { data: skuCatalog } = useSkuCatalog();

  const [showArchived, setShowArchived] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [advancingId, setAdvancingId] = useState<string | null>(null);
  const [advanceComment, setAdvanceComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // ---- 权限判断 ----
  const canAdvanceTask = useCallback((t: Task) => {
    if (isAdmin) return true;
    if (t.type === '备货计划审批') return TASK_APPROVAL_STAGE_OWNER[t.stage] === role;
    if (t.creator_role === role) return true;
    return TASK_APPROVAL_STAGE_OWNER[t.stage] === role;
  }, [isAdmin, role]);

  // ---- 归档判断 ----
  const isArchived = useCallback((t: Task) => {
    if (t.status !== '已完成' && t.status !== '已驳回') return false;
    const updatedAt = new Date(t.updated_at);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - ARCHIVE_AFTER_DAYS);
    return updatedAt < cutoff;
  }, []);

  // ---- 过滤后的任务列表 ----
  const filteredTasks = useMemo(() => {
    return tasks
      .filter((t) => isApprovalTaskType(t.type as never))
      .filter((t) => showArchived || !isArchived(t));
  }, [tasks, showArchived, isArchived]);

  const archivedCount = useMemo(() => {
    return tasks
      .filter((t) => isApprovalTaskType(t.type as never))
      .filter((t) => isArchived(t))
      .length;
  }, [tasks, isArchived]);

  // ---- 操作处理 ----
  const handleAdvance = async (taskId: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await advanceTask(taskId, role || '', advanceComment || undefined);
      setAdvancingId(null);
      setAdvanceComment('');
      await refetch();
    } catch (e) {
      console.error('审批通过失败', e);
      alert('操作失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async (taskId: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await rejectTaskApi(taskId, role || '', rejectReason || undefined);
      setRejectingId(null);
      setRejectReason('');
      await refetch();
    } catch (e) {
      console.error('驳回失败', e);
      alert('操作失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReopen = async (taskId: string) => {
    if (submitting) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    // 备货计划审批从"审批确认"阶段重新开始
    const resetStage = task.type === '备货计划审批' ? 2 : 0;
    setSubmitting(true);
    try {
      await reopenTask(taskId, role || '', resetStage);
      await refetch();
    } catch (e) {
      console.error('重新提交失败', e);
      alert('操作失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreate = async (form: {
    title: string; type: string;
    sku?: string; qty?: number; skuName?: string;
    items?: { sku: string; qty: number }[];
  }) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const base = { creatorRole: role || '', site: userSite, department: role || '', assignee: displayName || '' };
      if (form.items && form.items.length > 0) {
        for (const item of form.items) {
          await createTask({ title: form.title, type: form.type, sku: item.sku, qty: item.qty, ...base });
        }
      } else {
        await createTask({ title: form.title, type: form.type, sku: form.sku, qty: form.qty, skuName: form.skuName, ...base });
      }
      setShowModal(false);
      await refetch();
    } catch (e) {
      console.error('创建申请失败', e);
      alert('操作失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  // ---- 加载/错误状态 ----
  if (loading) {
    return <div style={{ padding: 20, color: '#94a3b8', fontSize: 14 }}><LoadingSpinner /></div>;
  }
  if (error) {
    return <div style={{ padding: 20, color: '#ef4444', fontSize: 14 }}>加载失败: {error}</div>;
  }

  return (
    <div>
      {/* 标题栏 */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        flexWrap: 'wrap', gap: 12, marginBottom: 20,
      }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>
          审批中心{siteScoped ? ` · ${userSite}` : ''}
        </h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#64748b', cursor: 'pointer' }}>
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            显示已归档
          </label>
          <button onClick={() => setShowModal(true)} style={{
            display: 'flex', alignItems: 'center', gap: 6,
            background: '#6366f1', color: '#fff', border: 'none',
            padding: '7px 14px', borderRadius: 8, fontSize: 13, fontWeight: 500,
            cursor: 'pointer',
          }}>
            <Plus size={14} /> 发起申请
          </button>
        </div>
      </div>

      {/* 归档提示 */}
      {!showArchived && archivedCount > 0 && (
        <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 12 }}>
          另有 {archivedCount} 条审批已完成/已驳回超过{ARCHIVE_AFTER_DAYS}天，自动归档未显示，勾选"显示已归档"可查看
        </div>
      )}

      {/* 任务卡片列表 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {filteredTasks.length === 0 && (
          <div style={{
            background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10,
            padding: '40px 20px', textAlign: 'center', color: '#94a3b8', fontSize: 14,
          }}>
            暂无审批申请
          </div>
        )}

        {filteredTasks.map((t) => {
          const stagesArr = TASK_STAGES_APPROVAL;
          const overdue = new Date(t.due_date) < new Date(todayStr()) && t.status !== '已完成' && t.status !== '已驳回';
          const rejected = t.status === '已驳回';
          const archived = isArchived(t);
          const canAct = !rejected && t.stage < stagesArr.length - 1 && canAdvanceTask(t);
          const responsibleRole = TASK_APPROVAL_STAGE_OWNER[t.stage];
          const lastLog = Array.isArray(t.log) && t.log.length ? t.log[t.log.length - 1] : null;
          const canReopen = rejected && (isAdmin || t.creator_role === role);

          return (
            <div key={t.id} style={{
              background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10,
              padding: '16px 20px', opacity: archived ? 0.7 : 1,
            }}>
              {/* 头部：标题 + 标签 */}
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 8 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Zap size={14} color="#f59e0b" />
                    {t.title}
                  </div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <Users size={12} /> {t.department} · {t.assignee}
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <Clock size={12} /> 截止 {t.due_date}
                    </span>
                    {t.sku && <span>SKU: {t.sku}</span>}
                    {t.qty != null && <span>数量: {t.qty}</span>}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {archived && <Badge tone="slate">已归档</Badge>}
                  {rejected && <Badge tone="red">已驳回</Badge>}
                  {overdue && <Badge tone="red">已逾期</Badge>}
                  {t.site && <Badge tone="sky">{t.site}</Badge>}
                  <Badge tone="amber">{t.type}</Badge>
                </div>
              </div>

              {/* 阶段追踪条 */}
              <StageTracker stages={stagesArr} currentIndex={t.stage} overdue={overdue} />

              {/* 操作日志 */}
              {lastLog && (
                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 8 }}>
                  最近动态：{lastLog.by} · {lastLog.text}（{lastLog.at}）
                </div>
              )}

              {/* 操作按钮区 */}
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                marginTop: 12, paddingTop: 12, borderTop: '1px solid #f1f5f9',
                gap: 8,
              }}>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                  {t.status}{t.creator_role ? ` · 提交人身份：${t.creator_role}` : ''}
                </div>

                {rejected ? (
                  canReopen ? (
                    <button onClick={() => handleReopen(t.id)} disabled={submitting} style={{
                      display: 'flex', alignItems: 'center', gap: 4,
                      background: '#334155', color: '#fff', border: 'none',
                      padding: '6px 12px', borderRadius: 6, fontSize: 12, fontWeight: 500,
                      cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.6 : 1,
                    }}>
                      重新提交
                    </button>
                  ) : (
                    <span style={{ fontSize: 12, color: '#94a3b8' }}>仅提交人可重新提交</span>
                  )
                ) : t.stage < stagesArr.length - 1 ? (
                  canAct ? (
                    rejectingId === t.id ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input autoFocus value={rejectReason} onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="驳回原因（可选）"
                          style={{ fontSize: 12, border: '1px solid #e2e8f0', borderRadius: 6, padding: '5px 8px', width: 160, outline: 'none' }} />
                        <button onClick={() => handleReject(t.id)} disabled={submitting} style={{
                          background: '#ef4444', color: '#fff', border: 'none',
                          padding: '5px 10px', borderRadius: 6, fontSize: 12, fontWeight: 500,
                          cursor: submitting ? 'not-allowed' : 'pointer',
                        }}>
                          确认驳回
                        </button>
                        <button onClick={() => { setRejectingId(null); setRejectReason(''); }} style={{
                          background: 'none', border: 'none', color: '#94a3b8', fontSize: 12, cursor: 'pointer',
                        }}>
                          取消
                        </button>
                      </div>
                    ) : advancingId === t.id ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input autoFocus value={advanceComment} onChange={(e) => setAdvanceComment(e.target.value)}
                          placeholder="通过备注（可选）"
                          style={{ fontSize: 12, border: '1px solid #e2e8f0', borderRadius: 6, padding: '5px 8px', width: 180, outline: 'none' }} />
                        <button onClick={() => handleAdvance(t.id)} disabled={submitting} style={{
                          background: '#334155', color: '#fff', border: 'none',
                          padding: '5px 10px', borderRadius: 6, fontSize: 12, fontWeight: 500,
                          cursor: submitting ? 'not-allowed' : 'pointer',
                        }}>确认通过</button>
                        <button onClick={() => { setAdvancingId(null); setAdvanceComment(''); }} style={{
                          background: 'none', border: 'none', color: '#94a3b8', fontSize: 12, cursor: 'pointer',
                        }}>取消</button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button onClick={() => setRejectingId(t.id)} style={{
                          display: 'flex', alignItems: 'center', gap: 3,
                          background: '#fff', border: '1px solid #fecaca', color: '#ef4444',
                          padding: '6px 12px', borderRadius: 6, fontSize: 12, fontWeight: 500,
                          cursor: 'pointer',
                        }}>
                          <X size={12} /> 驳回
                        </button>
                        <button onClick={() => { setAdvancingId(t.id); setAdvanceComment(''); }} disabled={submitting} style={{
                          display: 'flex', alignItems: 'center', gap: 3,
                          background: '#334155', color: '#fff', border: 'none',
                          padding: '6px 12px', borderRadius: 6, fontSize: 12, fontWeight: 500,
                          cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.6 : 1,
                        }}>
                          <Check size={12} /> 通过至「{stagesArr[t.stage + 1]}」
                        </button>
                      </div>
                    )
                  ) : (
                    <span style={{ fontSize: 12, color: '#94a3b8' }}>
                      仅【{responsibleRole}】或提交人可处理
                    </span>
                  )
                ) : (
                  t.status === '已完成' && (
                    <span style={{ fontSize: 12, color: '#16a34a', fontWeight: 500 }}>✓ 已完成</span>
                  )
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 任务创建模态框 */}
      {showModal && (
        <TaskCreateModal
          onClose={() => setShowModal(false)}
          onSubmit={handleCreate}
          presets={TASK_PRESETS_APPROVAL}
          defaultType="紧急插单申请"
          title="发起申请"
          submitLabel="提交申请"
          includeDailyTask={false}
          skuCatalog={skuCatalog || []}
        />
      )}
    </div>
  );
}
