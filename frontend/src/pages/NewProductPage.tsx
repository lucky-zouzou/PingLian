import React, { useState, useMemo, useCallback } from 'react';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ChevronRight, Plus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNewProductProjects, useBatches } from '../hooks/useData';
import {
  NEW_PRODUCT_STAGES,
  NEW_PRODUCT_STAGE_DAYS,
  NEW_PRODUCT_STAGE_OWNER,
  NEW_PRODUCT_GATE_STAGES,
  DEFAULT_BATCH_QTY,
} from '../lib/constants';
import {
  createNewProductProject,
  advanceNewProductStage,
  abandonNewProductProject,
} from '../lib/api';
import { todayStr } from '../lib/utils';
import { Badge } from '../components/Badge';
import type { NewProductProject } from '../types/database';

// ---- SLA 计算 ----
function getSLA(project: NewProductProject) {
  if (project.status !== '进行中') return null;
  const targetDays = NEW_PRODUCT_STAGE_DAYS[project.current_stage];
  const enteredAt = project.stage_entered_at;
  if (!targetDays || !enteredAt) return null;
  const elapsedDays = Math.floor((new Date(todayStr()).getTime() - new Date(enteredAt).getTime()) / 86400000);
  const remaining = targetDays - elapsedDays;
  const overdue = remaining < 0;
  const approaching = !overdue && targetDays > 0 && elapsedDays / targetDays >= 0.8;
  return { targetDays, elapsedDays, remaining, overdue, approaching, level: overdue ? 'overdue' : approaching ? 'approaching' : 'ok' as const };
}

// ---- 创建项目模态框 ----
function CreateProjectModal({ onClose, onSubmit }: { onClose: () => void; onSubmit: (sku: string, name: string, reason: string) => void }) {
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const submit = () => {
    if (!sku.trim() || !name.trim() || !reason.trim()) { setError('SKU、商品名称、开发理由都需要填写'); return; }
    onSubmit(sku.trim(), name.trim(), reason.trim());
    onClose();
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.4)' }} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, padding: 24, width: 440, boxShadow: '0 20px 60px rgba(0,0,0,0.15)' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: '#1e293b' }}>发起新品孵化 · 选款立项</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', fontSize: 18 }}>✕</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ fontSize: 12, color: '#64748b' }}>候选SKU编码</label>
            <input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="新品的SKU编码（可以是还没入库存目录的新编码）"
              style={{ width: '100%', marginTop: 4, border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#64748b' }}>商品名称</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="新品的商品名称"
              style={{ width: '100%', marginTop: 4, border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#64748b' }}>开发理由</label>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="为什么选这个款：市场趋势、竞品对标、客户反馈等"
              style={{ width: '100%', marginTop: 4, border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box', resize: 'vertical' }} />
          </div>
          {error && <div style={{ fontSize: 12, color: '#ef4444' }}>{error}</div>}
          <div style={{ fontSize: 11, color: '#94a3b8' }}>
            提交后自动进入"运营市场调研"阶段，后续每个阶段（市场调研 → AI内容种草测试 → 财务测算 → 打板确认）都会在项目卡片里填写推进，种草测试和财务测算这两步可以选择放弃
          </div>
          <button onClick={submit} style={{ width: '100%', background: '#6366f1', color: '#fff', border: 'none', borderRadius: 8, padding: '10px 0', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
            提交，进入孵化流程
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- 项目卡片 ----
function ProjectCard({ project, canAct, sla, onAdvance, onAbandon }: {
  project: NewProductProject;
  canAct: boolean;
  sla: ReturnType<typeof getSLA>;
  onAdvance: (id: string, data: Record<string, unknown>) => void;
  onAbandon: (id: string, reason: string, data: Record<string, unknown>) => void;
}) {
  const [note1, setNote1] = useState('');
  const [note2, setNote2] = useState('');
  const [note3, setNote3] = useState('');

  const stage = project.current_stage;
  const isAbandoned = project.status === '已放弃';
  const isDone = project.status === '已完成';
  const isGate = NEW_PRODUCT_GATE_STAGES.includes(stage);
  const fmt = (n: number) => n.toLocaleString();

  const submitAdvance = () => {
    let data: Record<string, unknown> = {};
    if (stage === 1) data = { conclusion: note1, estimatedMonthlySales: note2 };
    else if (stage === 2) data = { summary: note1 };
    else if (stage === 3) data = { unitCost: note2, grossMarginPct: note3, note: note1 };
    else if (stage === 4) data = { result: note1 };
    onAdvance(project.id, data);
    setNote1(''); setNote2(''); setNote3('');
  };

  const submitAbandon = () => {
    onAbandon(project.id, note1 || '数据不理想，决定放弃', stage === 3 ? { unitCost: note2, grossMarginPct: note3 } : {});
    setNote1(''); setNote2(''); setNote3('');
  };

  const sd = project.stage_data || {};

  return (
    <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '16px 20px', opacity: isAbandoned ? 0.6 : 1 }}>
      {/* 头部 */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#1e293b' }}>
            {project.name} <span style={{ fontWeight: 400, color: '#94a3b8' }}>· {project.sku} · {project.id}</span>
          </div>
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
            开发理由：{(sd[0]?.developReason as string) || '—'} · 立项于 {project.created_at_date} · 首批目标 {fmt(project.qty)} 件
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {isAbandoned && <Badge tone="red">已放弃</Badge>}
          {isDone && <Badge tone="emerald">已生成生产批次</Badge>}
          {!isAbandoned && !isDone && sla?.overdue && <Badge tone="red">已超时{Math.abs(sla.remaining)}天</Badge>}
          {!isAbandoned && !isDone && sla?.approaching && <Badge tone="amber">临近超时</Badge>}
          {!isAbandoned && !isDone && <Badge tone="sky">孵化中</Badge>}
        </div>
      </div>

      {/* 阶段进度标签 */}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '2px 0', margin: '12px 0' }}>
        {NEW_PRODUCT_STAGES.map((s, i) => {
          const done = i < stage || (isDone && i === stage);
          const current = i === stage && !isAbandoned && !isDone;
          return (
            <React.Fragment key={s}>
              <span style={{
                fontSize: 11, padding: '4px 10px', borderRadius: 9999, border: '1px solid',
                fontWeight: 600, whiteSpace: 'nowrap',
                background: done ? '#22c55e' : current ? '#6366f1' : (isAbandoned && i === stage) ? '#fee2e2' : '#fff',
                color: done ? '#fff' : current ? '#fff' : (isAbandoned && i === stage) ? '#dc2626' : '#94a3b8',
                borderColor: done ? '#22c55e' : current ? '#6366f1' : (isAbandoned && i === stage) ? '#fecaca' : '#e2e8f0',
              }}>
                {s}{NEW_PRODUCT_STAGE_DAYS[i] ? ` · ${NEW_PRODUCT_STAGE_DAYS[i]}天` : ''}
              </span>
              {i < NEW_PRODUCT_STAGES.length - 1 && <ChevronRight size={14} color="#cbd5e1" style={{ margin: '0 2px' }} />}
            </React.Fragment>
          );
        })}
      </div>

      {/* 已完成阶段的历史记录 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
        {Object.entries(sd).filter(([k]) => Number(k) < stage || (isAbandoned && Number(k) <= stage)).map(([k, d]: [string, any]) => (
          <div key={k} style={{ fontSize: 12, color: '#64748b', background: '#f8fafc', borderRadius: 6, padding: '6px 10px' }}>
            <span style={{ fontWeight: 600, color: '#475569' }}>{NEW_PRODUCT_STAGES[Number(k)]}：</span>
            {k === '0' && d.developReason}
            {k === '1' && `${d.conclusion || ''}${d.estimatedMonthlySales ? `（预估月销量 ${d.estimatedMonthlySales}）` : ''}`}
            {k === '2' && d.summary}
            {k === '3' && `单位成本¥${d.unitCost || '—'} · 毛利率${d.grossMarginPct || '—'}%${d.note ? ` · ${d.note}` : ''}`}
            {k === '4' && d.result}
            <span style={{ color: '#94a3b8' }}> · {d.submittedBy} · {d.submittedAt}</span>
          </div>
        ))}
        {isAbandoned && <div style={{ fontSize: 12, color: '#ef4444' }}>放弃原因：{project.abandon_reason}</div>}
      </div>

      {/* 当前阶段操作区 */}
      {!isAbandoned && !isDone && (
        canAct ? (
          <div style={{ background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: 8, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: '#4338ca', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span>当前阶段：{NEW_PRODUCT_STAGES[stage]}（负责人：{NEW_PRODUCT_STAGE_OWNER[stage]}）</span>
              {sla && (
                <span style={{
                  padding: '2px 6px', borderRadius: 4, fontSize: 11,
                  background: sla.overdue ? '#fee2e2' : sla.approaching ? '#fef3c7' : '#f1f5f9',
                  color: sla.overdue ? '#dc2626' : sla.approaching ? '#b45309' : '#64748b',
                }}>
                  SLA{sla.targetDays}天{sla.overdue ? `，已超时${Math.abs(sla.remaining)}天` : `，剩余${sla.remaining}天`}
                </span>
              )}
            </div>

            {/* 阶段1：市场调研 */}
            {stage === 1 && (
              <>
                <textarea value={note1} onChange={(e) => setNote1(e.target.value)} rows={2} placeholder="调研结论：平台上是否有人在卖、价格带、竞品链接等"
                  style={{ border: '1px solid #c7d2fe', borderRadius: 6, padding: '6px 10px', fontSize: 13, outline: 'none', resize: 'vertical', width: '100%', boxSizing: 'border-box' }} />
                <input value={note2} onChange={(e) => setNote2(e.target.value)} placeholder="预估月销量（件）"
                  style={{ border: '1px solid #c7d2fe', borderRadius: 6, padding: '6px 10px', fontSize: 13, outline: 'none', width: '100%', boxSizing: 'border-box' }} />
              </>
            )}

            {/* 阶段2：种草测试 */}
            {stage === 2 && (
              <textarea value={note1} onChange={(e) => setNote1(e.target.value)} rows={2} placeholder="种草效果总结：互动、点赞、加购等数据表现"
                style={{ border: '1px solid #c7d2fe', borderRadius: 6, padding: '6px 10px', fontSize: 13, outline: 'none', resize: 'vertical', width: '100%', boxSizing: 'border-box' }} />
            )}

            {/* 阶段3：财务测算 */}
            {stage === 3 && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <input value={note2} onChange={(e) => setNote2(e.target.value)} placeholder="单位成本（¥）"
                    style={{ border: '1px solid #c7d2fe', borderRadius: 6, padding: '6px 10px', fontSize: 13, outline: 'none', width: '100%', boxSizing: 'border-box' }} />
                  <input value={note3} onChange={(e) => setNote3(e.target.value)} placeholder="预计毛利率（%）"
                    style={{ border: '1px solid #c7d2fe', borderRadius: 6, padding: '6px 10px', fontSize: 13, outline: 'none', width: '100%', boxSizing: 'border-box' }} />
                </div>
                <textarea value={note1} onChange={(e) => setNote1(e.target.value)} rows={2} placeholder="测算备注"
                  style={{ border: '1px solid #c7d2fe', borderRadius: 6, padding: '6px 10px', fontSize: 13, outline: 'none', resize: 'vertical', width: '100%', boxSizing: 'border-box' }} />
              </>
            )}

            {/* 阶段4：打板确认 */}
            {stage === 4 && (
              <textarea value={note1} onChange={(e) => setNote1(e.target.value)} rows={2} placeholder="打板结果说明：外观、质量是否达标"
                style={{ border: '1px solid #c7d2fe', borderRadius: 6, padding: '6px 10px', fontSize: 13, outline: 'none', resize: 'vertical', width: '100%', boxSizing: 'border-box' }} />
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button onClick={submitAdvance} style={{
                display: 'flex', alignItems: 'center', gap: 4,
                background: '#6366f1', color: '#fff', border: 'none',
                padding: '6px 12px', borderRadius: 6, fontSize: 12, fontWeight: 500, cursor: 'pointer',
              }}>
                {stage === 4 ? '打板通过，生成生产批次' : '完成本阶段，进入下一步'} <ChevronRight size={12} />
              </button>
              {isGate && (
                <button onClick={submitAbandon} style={{
                  background: '#fff', border: '1px solid #fecaca', color: '#ef4444',
                  padding: '6px 12px', borderRadius: 6, fontSize: 12, fontWeight: 500, cursor: 'pointer',
                }}>
                  数据不理想，放弃此项目
                </button>
              )}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 12, color: '#94a3b8', background: '#f8fafc', borderRadius: 8, padding: '8px 12px' }}>
            当前阶段「{NEW_PRODUCT_STAGES[stage]}」等待【{NEW_PRODUCT_STAGE_OWNER[stage]}】填写推进
          </div>
        )
      )}
    </div>
  );
}

// ============================================
// 主页面组件
// ============================================
export function NewProductPage() {
  const { isAdmin, role, siteScoped } = useAuth();
  const { data: projects, loading, error, refetch } = useNewProductProjects();
  const { data: batches } = useBatches();
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // ---- 权限判断 ----
  const canActOnStage = useCallback((p: NewProductProject) => {
    if (p.status !== '进行中') return false;
    const owner = NEW_PRODUCT_STAGE_OWNER[p.current_stage];
    if (isAdmin) return true;
    if (owner === '运营') return siteScoped;
    return !siteScoped && role === owner;
  }, [isAdmin, role, siteScoped]);

  // ---- 操作处理 ----
  const handleCreate = async (sku: string, name: string, reason: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await createNewProductProject({ sku, name, developReason: reason, creatorRole: role || '' });
      setShowModal(false);
      await refetch();
    } catch (e) {
      console.error('创建失败', e);
      alert('操作失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdvance = async (id: string, data: Record<string, unknown>) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await advanceNewProductStage(id, data, role || '');
      await refetch();
    } catch (e) {
      console.error('推进失败', e);
      alert('操作失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAbandon = async (id: string, reason: string, data: Record<string, unknown>) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await abandonNewProductProject(id, reason, data, role || '');
      await refetch();
    } catch (e) {
      console.error('放弃失败', e);
      alert('操作失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  // 筛选"新品"类型的生产批次
  const newProductBatches = useMemo(() => {
    return batches.filter((b) => b.type === '新品');
  }, [batches]);

  // ---- 加载/错误 ----
  if (loading) return <div style={{ padding: 20, color: '#94a3b8', fontSize: 14 }}><LoadingSpinner /></div>;
  if (error) return <div style={{ padding: 20, color: '#ef4444', fontSize: 14 }}>加载失败: {error}</div>;

  return (
    <div>
      {/* 标题行 */}
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>新品计划</h1>
            <p style={{ fontSize: 13, color: '#64748b', margin: '6px 0 0' }}>
              选款立项 → 运营市场调研 → AI内容种草测试 → 财务测算 → 打板确认 → 生产交付({DEFAULT_BATCH_QTY}件)，种草测试和财务测算这两步可以提前决定放弃
            </p>
          </div>
          {isAdmin && (
            <button onClick={() => setShowModal(true)} style={{
              display: 'flex', alignItems: 'center', gap: 6,
              background: '#6366f1', color: '#fff', border: 'none',
              padding: '7px 14px', borderRadius: 8, fontSize: 13, fontWeight: 500, cursor: 'pointer', flexShrink: 0,
            }}>
              <Plus size={14} /> 发起新品孵化
            </button>
          )}
        </div>
      </div>

      {/* 项目卡片列表 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {projects.length === 0 && (
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '40px 20px', textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>
            还没有新品孵化项目，点右上角"发起新品孵化"开始
          </div>
        )}

        {projects.map((p) => (
          <ProjectCard
            key={p.id}
            project={p}
            canAct={canActOnStage(p)}
            sla={getSLA(p)}
            onAdvance={handleAdvance}
            onAbandon={handleAbandon}
          />
        ))}
      </div>

      {/* 已进入正式生产的新品批次 */}
      <div style={{ marginTop: 28, paddingTop: 20, borderTop: '1px solid #e2e8f0' }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, color: '#1e293b', marginBottom: 4 }}>已进入正式生产的新品批次</h2>
        <p style={{ fontSize: 13, color: '#64748b', margin: '0 0 12px' }}>新品孵化打板通过后自动生成的生产批次，跟踪从计划提交到正式售卖的全流程</p>
        {newProductBatches.length === 0 ? (
          <div style={{ fontSize: 13, color: '#94a3b8', padding: '16px 0' }}>暂无</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {newProductBatches.map((b) => (
              <div key={b.id} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <span style={{ fontSize: 13, fontWeight: 600, color: '#1e293b' }}>{b.name}</span>
                  <span style={{ fontSize: 12, color: '#94a3b8', marginLeft: 8 }}>{b.sku} · {b.id}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, color: '#64748b' }}>{b.factory} · {b.qty?.toLocaleString()}件</span>
                  <Badge tone={b.type === '新品' ? 'sky' : 'slate'}>{b.type}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 创建模态框 */}
      {showModal && <CreateProjectModal onClose={() => setShowModal(false)} onSubmit={handleCreate} />}
    </div>
  );
}
