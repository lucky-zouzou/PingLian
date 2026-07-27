import React, { useState } from 'react';
import { CREATABLE_APPROVAL_TYPES, WAREHOUSES, DEPARTMENTS, APPROVAL_TYPE_DUE_DAYS, APPROVAL_DEFAULT_DUE_DAYS, type TaskPreset } from '../lib/constants';
import { todayStr, addDays } from '../lib/utils';
import type { Warehouse } from '../types/database';

export function TaskCreateModal({
  onClose, onSubmit, siteScoped, lockedSite,
  presets, defaultType = '日常任务', title = '发起任务 / 申请', submitLabel = '提交',
  includeDailyTask = true,
}: {
  onClose: () => void;
  onSubmit: (form: {
    title: string; department: string; site: Warehouse | null;
    assignee: string; dueDate: string; type: string;
    sku?: string; qty?: number; skuName?: string;
  }) => void;
  siteScoped: boolean;
  lockedSite: Warehouse | null;
  presets: TaskPreset[];
  defaultType?: string;
  title?: string;
  submitLabel?: string;
  includeDailyTask?: boolean;
}) {
  const [formTitle, setFormTitle] = useState('');
  const [department, setDepartment] = useState(DEPARTMENTS[0]);
  const [site, setSite] = useState<Warehouse>(lockedSite || WAREHOUSES[0]);
  const [assignee, setAssignee] = useState('');
  const [dueDate, setDueDate] = useState(addDays(todayStr(), 3));
  const [type, setType] = useState(defaultType);
  const [sku, setSku] = useState('');
  const [skuName, setSkuName] = useState('');
  const [qty, setQty] = useState('');

  const applyPreset = (p: TaskPreset) => {
    setFormTitle(p.title);
    setType(p.type);
    setDepartment(p.department);
    const days = APPROVAL_TYPE_DUE_DAYS[p.type] ?? APPROVAL_DEFAULT_DUE_DAYS;
    setDueDate(addDays(todayStr(), days));
  };

  const typeOptions = includeDailyTask
    ? ['日常任务', ...CREATABLE_APPROVAL_TYPES]
    : CREATABLE_APPROVAL_TYPES;

  const submit = () => {
    if (!formTitle.trim() || !assignee.trim()) return;
    if (type === '紧急插单申请' && (!sku.trim() || !Number(qty) || Number(qty) <= 0)) return;
    if (type === '新品立项申请' && (!sku.trim() || !skuName.trim() || !Number(qty) || Number(qty) <= 0)) return;
    const extra = type === '紧急插单申请'
      ? { sku: sku.trim(), qty: Number(qty) }
      : type === '新品立项申请'
        ? { sku: sku.trim(), skuName: skuName.trim(), qty: Number(qty) }
        : {};
    onSubmit({ title: formTitle.trim(), department, site: siteScoped ? lockedSite : site, assignee: assignee.trim(), dueDate, type, ...extra });
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(0,0,0,0.4)',
    }} onClick={onClose}>
      <div style={{
        background: '#fff', borderRadius: 14, padding: 24, width: 480,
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

          {/* 站点 + 部门 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ fontSize: 12, color: '#64748b' }}>关联站点</label>
              {siteScoped ? (
                <div style={{ marginTop: 4, border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13, background: '#f8fafc', color: '#64748b' }}>
                  {lockedSite}（本站点）
                </div>
              ) : (
                <select value={site} onChange={(e) => setSite(e.target.value as Warehouse)}
                  style={{ width: '100%', marginTop: 4, border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}>
                  {WAREHOUSES.map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
              )}
            </div>
            <div>
              <label style={{ fontSize: 12, color: '#64748b' }}>责任部门</label>
              <select value={department} onChange={(e) => setDepartment(e.target.value)}
                style={{ width: '100%', marginTop: 4, border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}>
                {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>

          {/* 类型 + 责任人 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ fontSize: 12, color: '#64748b' }}>类型</label>
              <select value={type} onChange={(e) => setType(e.target.value)}
                style={{ width: '100%', marginTop: 4, border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}>
                {typeOptions.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, color: '#64748b' }}>责任人</label>
              <input value={assignee} onChange={(e) => setAssignee(e.target.value)}
                placeholder="例如：谭雪(运营)"
                style={{ width: '100%', marginTop: 4, border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
            </div>
          </div>

          {/* 紧急插单：SKU + 数量 */}
          {type === '紧急插单申请' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 8, padding: 12 }}>
              <div>
                <label style={{ fontSize: 12, color: '#b45309' }}>插单SKU</label>
                <input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="输入SKU编码"
                  style={{ width: '100%', marginTop: 4, border: '1px solid #fcd34d', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: '#b45309' }}>插单数量</label>
                <input type="number" value={qty} onChange={(e) => setQty(e.target.value)} min="1" placeholder="需要插单的数量"
                  style={{ width: '100%', marginTop: 4, border: '1px solid #fcd34d', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
              </div>
              <div style={{ gridColumn: 'span 2', fontSize: 11, color: '#92400e' }}>
                审批通过后，系统会按这里填写的SKU和数量自动生成一个生产批次
              </div>
            </div>
          )}

          {/* 新品立项：SKU + 名称 + 数量 */}
          {type === '新品立项申请' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 8, padding: 12 }}>
              <div>
                <label style={{ fontSize: 12, color: '#0369a1' }}>新品SKU编码</label>
                <input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="新品的SKU编码"
                  style={{ width: '100%', marginTop: 4, border: '1px solid #bae6fd', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: '#0369a1' }}>商品名称</label>
                <input value={skuName} onChange={(e) => setSkuName(e.target.value)} placeholder="新品的商品名称"
                  style={{ width: '100%', marginTop: 4, border: '1px solid #bae6fd', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
              </div>
              <div style={{ gridColumn: 'span 2' }}>
                <label style={{ fontSize: 12, color: '#0369a1' }}>首批备货/打样数量</label>
                <input type="number" value={qty} onChange={(e) => setQty(e.target.value)} min="1" placeholder="首批数量"
                  style={{ width: '100%', marginTop: 4, border: '1px solid #bae6fd', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
              </div>
              <div style={{ gridColumn: 'span 2', fontSize: 11, color: '#075985' }}>
                审批通过后，系统会自动生成一个"新品"类型的生产批次
              </div>
            </div>
          )}

          {/* 截止日期 */}
          <div>
            <label style={{ fontSize: 12, color: '#64748b' }}>截止日期</label>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)}
              style={{ width: '100%', marginTop: 4, border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
          </div>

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
