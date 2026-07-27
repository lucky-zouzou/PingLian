import React, { useState } from 'react';
import {
  BATCH_STAGES, STAGE_OWNER,
  SEA_FREIGHT_STAGE_INDEX, WAREHOUSE_STAGE_INDEX,
  SHIP_CONFIRM_STAGE_INDEX,
  SEA_FREIGHT_SUB_STAGES, SEA_FREIGHT_SUB_STAGE_DAYS,
  SHIP_CONFIRM_SUB_STAGES, SHIP_CONFIRM_SUB_STAGE_OWNER, SHIP_CONFIRM_SUB_STAGE_DAYS,
  SHIPMENT_STAGES, SHIPMENT_STAGE_OWNER,
  MANAGEMENT_ROLES, DEFAULT_FACTORY,
  ARCHIVE_AFTER_DAYS,
  WAREHOUSES, SITE_SHARE,
} from '../../lib/constants';
import type { Batch, Shipment } from '../../types/database';

// ============================================
// Shared Helpers
// ============================================
export const fmt = (n: number): string => n.toLocaleString('zh-CN');

export function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export function isBatchDone(b: Batch): boolean {
  return (b.current_stage ?? 0) >= BATCH_STAGES.length - 1;
}

export function isBatchArchived(b: Batch): boolean {
  if (!isBatchDone(b)) return false;
  const actualDate = b.actual_dates?.[BATCH_STAGES.length - 1];
  if (!actualDate) return false;
  const doneAt = new Date(actualDate);
  const daysSince = (Date.now() - doneAt.getTime()) / (1000 * 60 * 60 * 24);
  return daysSince > ARCHIVE_AFTER_DAYS;
}

export function getStageSLA(b: Batch): { targetDays: number; remaining: number; overdue: boolean; approaching: boolean } | null {
  const stage = b.current_stage ?? 0;
  const targetDays = [null, 3, 30, null, null, 3, 2, null][stage];
  if (!targetDays) return null;
  const enteredAt = b.planned_dates?.[stage];
  if (!enteredAt) return null;
  const elapsed = (Date.now() - new Date(enteredAt).getTime()) / (1000 * 60 * 60 * 24);
  const remaining = targetDays - Math.floor(elapsed);
  return { targetDays, remaining, overdue: remaining < 0, approaching: remaining >= 0 && remaining <= 1 };
}

export function getSeaFreightSubStageSLA(b: Batch): { targetDays: number; remaining: number; overdue: boolean; approaching: boolean } | null {
  const subIdx = b.sea_freight_sub_stage ?? 0;
  const targetDays = SEA_FREIGHT_SUB_STAGE_DAYS[subIdx];
  if (!targetDays) return null;
  const enteredAt = b.planned_dates?.[SEA_FREIGHT_STAGE_INDEX];
  if (!enteredAt) return null;
  let cumulativeDays = 0;
  for (let i = 0; i < subIdx; i++) cumulativeDays += SEA_FREIGHT_SUB_STAGE_DAYS[i] || 0;
  const subEnteredAt = new Date(enteredAt).getTime() + cumulativeDays * 24 * 60 * 60 * 1000;
  const elapsed = (Date.now() - subEnteredAt) / (1000 * 60 * 60 * 24);
  const remaining = targetDays - Math.floor(elapsed);
  return { targetDays, remaining, overdue: remaining < 0, approaching: remaining >= 0 && remaining <= 1 };
}

export function getShipmentSeaFreightSubStageSLA(s: Shipment): { targetDays: number; remaining: number; overdue: boolean; approaching: boolean } | null {
  const subIdx = s.seaFreightSubStage ?? 0;
  if (subIdx >= SEA_FREIGHT_SUB_STAGE_DAYS.length) return null;
  const targetDays = SEA_FREIGHT_SUB_STAGE_DAYS[subIdx];
  if (!targetDays) return null;
  const enteredAt = s.plannedDates?.[1];
  if (!enteredAt) return null;
  let cumulativeDays = 0;
  for (let i = 0; i < subIdx; i++) cumulativeDays += SEA_FREIGHT_SUB_STAGE_DAYS[i] || 0;
  const subEnteredAt = new Date(enteredAt).getTime() + cumulativeDays * 24 * 60 * 60 * 1000;
  const elapsed = (Date.now() - subEnteredAt) / (1000 * 60 * 60 * 24);
  const remaining = targetDays - Math.floor(elapsed);
  return { targetDays, remaining, overdue: remaining < 0, approaching: remaining >= 0 && remaining <= 1 };
}

export function isDelayed(b: Batch): boolean {
  const sla = getStageSLA(b);
  if (sla?.overdue) return true;
  if ((b.current_stage ?? 0) === SEA_FREIGHT_STAGE_INDEX) {
    const subSla = getSeaFreightSubStageSLA(b);
    if (subSla?.overdue) return true;
  }
  return !!(b.delay_note && b.delay_note.length > 0);
}

export function isShipmentDelayed(s: Shipment): boolean {
  if (s.delayNote && s.delayNote.length > 0) return true;
  if (s.subStage === 1) {
    const subSla = getShipmentSeaFreightSubStageSLA(s);
    if (subSla?.overdue) return true;
  }
  return false;
}

export function getShipmentStageSLA(s: Shipment): { targetDays: number; remaining: number; overdue: boolean; approaching: boolean } | null {
  const targetDays = [4, null, 3, 2, null][s.subStage];
  if (!targetDays) return null;
  const enteredAt = s.plannedDates?.[s.subStage];
  if (!enteredAt) return null;
  const elapsed = (Date.now() - new Date(enteredAt).getTime()) / (1000 * 60 * 60 * 24);
  const remaining = targetDays - Math.floor(elapsed);
  return { targetDays, remaining, overdue: remaining < 0, approaching: remaining >= 0 && remaining <= 1 };
}

export function getShipSubStageSLA(b: Batch): { targetDays: number; remaining: number; overdue: boolean; approaching: boolean } | null {
  const subIdx = b.ship_sub_stage ?? 0;
  if (subIdx >= SHIP_CONFIRM_SUB_STAGE_DAYS.length) return null;
  const targetDays = SHIP_CONFIRM_SUB_STAGE_DAYS[subIdx];
  if (!targetDays) return null;
  const enteredAt = b.ship_sub_stage_entered_at;
  if (!enteredAt) return null;
  const elapsed = (Date.now() - new Date(enteredAt).getTime()) / (1000 * 60 * 60 * 24);
  const remaining = targetDays - Math.floor(elapsed);
  return { targetDays, remaining, overdue: remaining < 0, approaching: remaining >= 0 && remaining <= 1 };
}

export function defaultAllocation(totalQty: number): { site: string; qty: number }[] {
  const raw = WAREHOUSES.map((site) => ({ site, qty: Math.round(totalQty * (SITE_SHARE[site] || 0.13)) }));
  const diff = totalQty - raw.reduce((a, r) => a + r.qty, 0);
  if (diff !== 0) raw[0].qty += diff;
  return raw;
}

export function batchPhase(b: Batch): 'production' | 'logistics' {
  if (b.split_delivery) return (b.shipments || []).length > 0 ? 'logistics' : 'production';
  return (b.current_stage ?? 0) <= 2 ? 'production' : 'logistics';
}

// ============================================
// Shared Styles
// ============================================
export const styles = {
  badge: (tone: 'slate' | 'red' | 'amber' | 'emerald' | 'sky' | 'indigo'): React.CSSProperties => {
    const colors: Record<string, { bg: string; text: string; border: string }> = {
      slate: { bg: '#f1f5f9', text: '#475569', border: '#e2e8f0' },
      red: { bg: '#fef2f2', text: '#ef4444', border: '#fecaca' },
      amber: { bg: '#fffbeb', text: '#d97706', border: '#fcd34d' },
      emerald: { bg: '#ecfdf5', text: '#059669', border: '#a7f3d0' },
      sky: { bg: '#f0f9ff', text: '#0284c7', border: '#bae6fd' },
      indigo: { bg: '#eef2ff', text: '#4f46e5', border: '#c7d2fe' },
    };
    const c = colors[tone];
    return {
      display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px',
      borderRadius: 9999, fontSize: 11, fontWeight: 500,
      background: c.bg, color: c.text, border: `1px solid ${c.border}`,
    };
  },
  card: {
    background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '16px 20px',
  },
  filterInput: {
    padding: '7px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, outline: 'none',
  },
  filterSelect: {
    padding: '7px 12px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, outline: 'none', background: '#fff',
  },
  btn: (color: string): React.CSSProperties => ({
    display: 'inline-flex', alignItems: 'center', gap: 4, padding: '5px 14px',
    borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 500,
    background: color, color: '#fff',
  }),
};

// ============================================
// StageTracker - 环节进度条
// ============================================
export function StageTracker({ stages, currentIndex, ownerOf, delayed }: {
  stages: string[]; currentIndex: number; ownerOf: string[]; delayed: boolean;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0 }}>
      {stages.map((s, i) => {
        const done = i < currentIndex;
        const current = i === currentIndex;
        let bg = '#f8fafc', text = '#94a3b8', border = '#e2e8f0';
        if (done) { bg = '#ecfdf5'; text = '#059669'; border = '#a7f3d0'; }
        else if (current) {
          if (delayed) { bg = '#fef2f2'; text = '#dc2626'; border = '#fecaca'; }
          else { bg = '#eef2ff'; text = '#4f46e5'; border = '#c7d2fe'; }
        }
        return (
          <React.Fragment key={s}>
            <div style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center',
              padding: '4px 8px', borderRadius: 8, fontSize: 11,
              background: bg, color: text, border: `1px solid ${border}`,
              minWidth: 64, textAlign: 'center',
            }}>
              <span style={{ fontWeight: 600 }}>{s}</span>
              <span style={{ fontSize: 10, opacity: 0.7 }}>{ownerOf[i]}</span>
            </div>
            {i < stages.length - 1 && (
              <span style={{ color: done ? '#86efac' : '#e2e8f0', margin: '0 2px', fontSize: 14 }}>→</span>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ============================================
// SeaFreightPanel - 海运在途子阶段面板
// ============================================
export function SeaFreightPanel({ batch, canAct, subStageSLA, onAdvanceSubStage, onUpdateEta, onUpdateOrderNo }: {
  batch: Batch; canAct: boolean;
  subStageSLA: ReturnType<typeof getSeaFreightSubStageSLA>;
  onAdvanceSubStage: () => void;
  onUpdateEta: (dateStr: string) => void;
  onUpdateOrderNo: (orderNo: string) => void;
}) {
  const subIdx = batch.sea_freight_sub_stage ?? 0;
  const [etaDraft, setEtaDraft] = useState(batch.estimated_warehouse_at || '');
  const [orderNoDraft, setOrderNoDraft] = useState(batch.shipping_order_no || '');
  const commitEta = () => { if (etaDraft !== (batch.estimated_warehouse_at || '')) onUpdateEta(etaDraft); };
  const commitOrderNo = () => { if (orderNoDraft !== (batch.shipping_order_no || '')) onUpdateOrderNo(orderNoDraft); };
  const shippingLead = MANAGEMENT_ROLES.find(m => m.role === '海运负责人');

  return (
    <div style={{ marginTop: 10, background: 'rgba(6, 182, 212, 0.06)', border: '1px solid rgba(6, 182, 212, 0.2)', borderRadius: 8, padding: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: '#0e7490', marginBottom: 8 }}>海运在途 · 物流状态 · 负责人 {shippingLead?.name || '—'}</div>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 2, marginBottom: 8 }}>
        {SEA_FREIGHT_SUB_STAGES.map((s, i) => {
          const done = i < subIdx; const current = i === subIdx;
          let bg = '#fff', text = '#94a3b8', border = '#e2e8f0';
          if (done) { bg = '#059669'; text = '#fff'; border = '#059669'; }
          else if (current) {
            if (subStageSLA?.overdue) { bg = '#dc2626'; text = '#fff'; border = '#dc2626'; }
            else if (subStageSLA?.approaching) { bg = '#f59e0b'; text = '#fff'; border = '#f59e0b'; }
            else { bg = '#0891b2'; text = '#fff'; border = '#0891b2'; }
          }
          return (
            <React.Fragment key={s}>
              <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 9999, fontWeight: 500, background: bg, color: text, border: `1px solid ${border}` }}>{s}</span>
              {i < SEA_FREIGHT_SUB_STAGES.length - 1 && <span style={{ color: '#cbd5e1', fontSize: 10, margin: '0 2px' }}>›</span>}
            </React.Fragment>
          );
        })}
        {subStageSLA && (
          <span style={{ fontSize: 11, marginLeft: 6, padding: '2px 8px', borderRadius: 9999, display: 'inline-flex', alignItems: 'center', gap: 4,
            background: subStageSLA.overdue ? '#fef2f2' : subStageSLA.approaching ? '#fffbeb' : '#f8fafc',
            color: subStageSLA.overdue ? '#ef4444' : subStageSLA.approaching ? '#d97706' : '#94a3b8',
          }}>⏱ 该步SLA {subStageSLA.targetDays}天{subStageSLA.overdue ? `，已超时${Math.abs(subStageSLA.remaining)}天` : `，剩余${subStageSLA.remaining}天`}{subStageSLA.approaching && !subStageSLA.overdue && '（临近超时）'}</span>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#64748b', marginBottom: 4 }}>
        <span>发货单号/提单号：</span>
        {canAct ? (
          <input type="text" value={orderNoDraft} onChange={e => setOrderNoDraft(e.target.value)} onBlur={commitOrderNo} placeholder="填写货代提供的提单号/柜号，方便运营核对" style={{ border: '1px solid #e2e8f0', borderRadius: 4, padding: '2px 6px', fontSize: 12, width: 200 }} />
        ) : <span style={{ color: '#475569' }}>{batch.shipping_order_no || '待填写'}</span>}
        <span style={{ color: '#94a3b8' }}>（这个SKU对应的实际发货单号，填了之后运营那边能直接对上）</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 12, color: '#64748b', flexWrap: 'wrap' }}>
        <span>发船日期：{batch.ship_departed_at || '待发船'}</span>
        <span>预计到港：{batch.eta_at || '—'}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span>预计入仓时间：</span>
          {canAct ? (
            <input type="date" value={etaDraft} onChange={e => setEtaDraft(e.target.value)} onBlur={commitEta} style={{ border: '1px solid #e2e8f0', borderRadius: 4, padding: '2px 6px', fontSize: 12 }} />
          ) : <span style={{ color: '#475569' }}>{batch.estimated_warehouse_at || '待填写'}</span>}
        </div>
        {batch.estimated_warehouse_at && new Date(batch.estimated_warehouse_at) < new Date() && <span style={{ color: '#d97706', fontWeight: 500 }}>已超预计到港日期，请跟进货代</span>}
      </div>
      {canAct ? (
        subIdx < SEA_FREIGHT_SUB_STAGES.length - 1 ? (
          <button onClick={onAdvanceSubStage} style={{ ...styles.btn('#0891b2'), marginTop: 8 }}>更新至「{SEA_FREIGHT_SUB_STAGES[subIdx + 1]}」›</button>
        ) : <div style={{ fontSize: 12, color: '#0891b2', marginTop: 6 }}>物流状态已更新至"卸船"，可推进至「已到仓」</div>
      ) : <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>仅【海运】可更新物流状态</div>}
    </div>
  );
}

// ============================================
// ShipmentSeaFreightPanel - 分批交付的海运面板
// ============================================
export function ShipmentSeaFreightPanel({ s, canAct, subStageSLA, onAdvanceSubStage, onUpdateEta, onUpdateOrderNo }: {
  s: Shipment; canAct: boolean;
  subStageSLA: ReturnType<typeof getShipmentSeaFreightSubStageSLA>;
  onAdvanceSubStage: () => void; onUpdateEta: (dateStr: string) => void; onUpdateOrderNo: (orderNo: string) => void;
}) {
  const subIdx = s.seaFreightSubStage ?? 0;
  const [etaDraft, setEtaDraft] = useState(s.estimatedWarehouseAt || '');
  const [orderNoDraft, setOrderNoDraft] = useState(s.shippingOrderNo || '');
  const commitEta = () => { if (etaDraft !== (s.estimatedWarehouseAt || '')) onUpdateEta(etaDraft); };
  const commitOrderNo = () => { if (orderNoDraft !== (s.shippingOrderNo || '')) onUpdateOrderNo(orderNoDraft); };
  const shippingLead = MANAGEMENT_ROLES.find(m => m.role === '海运负责人');

  return (
    <div style={{ marginTop: 10, background: 'rgba(6, 182, 212, 0.06)', border: '1px solid rgba(6, 182, 212, 0.2)', borderRadius: 8, padding: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: '#0e7490', marginBottom: 8 }}>海运在途 · 物流状态 · 负责人 {shippingLead?.name || '—'}</div>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 2, marginBottom: 8 }}>
        {SEA_FREIGHT_SUB_STAGES.map((st, i) => {
          const done = i < subIdx; const current = i === subIdx;
          let bg = '#fff', text = '#94a3b8', border = '#e2e8f0';
          if (done) { bg = '#059669'; text = '#fff'; border = '#059669'; }
          else if (current) {
            if (subStageSLA?.overdue) { bg = '#dc2626'; text = '#fff'; border = '#dc2626'; }
            else if (subStageSLA?.approaching) { bg = '#f59e0b'; text = '#fff'; border = '#f59e0b'; }
            else { bg = '#0891b2'; text = '#fff'; border = '#0891b2'; }
          }
          return (
            <React.Fragment key={st}>
              <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 9999, fontWeight: 500, background: bg, color: text, border: `1px solid ${border}` }}>{st}</span>
              {i < SEA_FREIGHT_SUB_STAGES.length - 1 && <span style={{ color: '#cbd5e1', fontSize: 10, margin: '0 2px' }}>›</span>}
            </React.Fragment>
          );
        })}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#64748b', marginBottom: 4 }}>
        <span>发货单号/提单号：</span>
        {canAct ? (
          <input type="text" value={orderNoDraft} onChange={e => setOrderNoDraft(e.target.value)} onBlur={commitOrderNo} placeholder="填写提单号/柜号" style={{ border: '1px solid #e2e8f0', borderRadius: 4, padding: '2px 6px', fontSize: 12, width: 180 }} />
        ) : <span style={{ color: '#475569' }}>{s.shippingOrderNo || '待填写'}</span>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 12, color: '#64748b', flexWrap: 'wrap' }}>
        <span>发船日期：{s.shipDepartedAt || '待发船'}</span>
        <span>预计到港：{s.etaAt || '—'}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span>预计入仓时间：</span>
          {canAct ? (
            <input type="date" value={etaDraft} onChange={e => setEtaDraft(e.target.value)} onBlur={commitEta} style={{ border: '1px solid #e2e8f0', borderRadius: 4, padding: '2px 6px', fontSize: 12 }} />
          ) : <span style={{ color: '#475569' }}>{s.estimatedWarehouseAt || '待填写'}</span>}
        </div>
      </div>
      {canAct && subIdx < SEA_FREIGHT_SUB_STAGES.length - 1 && (
        <button onClick={onAdvanceSubStage} style={{ ...styles.btn('#0891b2'), marginTop: 8 }}>更新至「{SEA_FREIGHT_SUB_STAGES[subIdx + 1]}」›</button>
      )}
      {canAct && subIdx >= SEA_FREIGHT_SUB_STAGES.length - 1 && <div style={{ fontSize: 12, color: '#0891b2', marginTop: 6 }}>物流状态已更新至"卸船"，可推进至「已到仓」</div>}
      {!canAct && <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>仅【海运】可更新物流状态</div>}
    </div>
  );
}

// ============================================
// DelayNoteBox - 延误说明编辑
// ============================================
export function DelayNoteBox({ note, noteBy, noteAt, canEdit, onSave }: {
  note: string; noteBy?: string | null; noteAt?: string | null; canEdit: boolean; onSave: (note: string) => void;
}) {
  const [draft, setDraft] = useState(note || '');
  const [editing, setEditing] = useState(false);
  const save = () => { onSave(draft); setEditing(false); };
  const cancel = () => { setDraft(note || ''); setEditing(false); };
  return (
    <div style={{ marginTop: 8, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: '#b91c1c', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 4 }}>⚠ 延误异常说明</div>
      {editing ? (
        <>
          <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={2} placeholder="说明延误原因，例如：货代排仓紧张预计还需3天 / 目的港清关排队等" style={{ width: '100%', fontSize: 12, border: '1px solid #fecaca', borderRadius: 4, padding: '4px 8px', resize: 'vertical' }} />
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <button onClick={save} style={{ ...styles.btn('#dc2626'), fontSize: 11, padding: '3px 10px' }}>保存</button>
            <button onClick={cancel} style={{ fontSize: 11, color: '#94a3b8', background: 'none', border: 'none', cursor: 'pointer' }}>取消</button>
          </div>
        </>
      ) : (
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ fontSize: 12, color: '#b91c1c', flex: 1 }}>
            {note || <span style={{ color: '#f87171' }}>尚未填写延误原因</span>}
            {note && noteBy && <div style={{ fontSize: 10, color: '#f87171', marginTop: 2 }}>由【{noteBy}】更新于 {noteAt}</div>}
          </div>
          {canEdit && <button onClick={() => setEditing(true)} style={{ fontSize: 12, color: '#dc2626', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline', flexShrink: 0 }}>{note ? '修改' : '填写说明'}</button>}
        </div>
      )}
    </div>
  );
}

// ============================================
// AllocationEditor - 供应链分配编辑器
// ============================================
export function AllocationEditor({ initialQty, initialAllocations, onSubmit, submitLabel }: {
  initialQty: number; initialAllocations: { site: string; qty: number }[]; onSubmit: (qty: number, allocations: { site: string; qty: number }[]) => void; submitLabel: string;
}) {
  const [qty, setQty] = useState(initialQty);
  const [rows, setRows] = useState(initialAllocations && initialAllocations.length ? initialAllocations : defaultAllocation(initialQty));
  const total = rows.reduce((a, r) => a + (Number(r.qty) || 0), 0);
  const mismatch = total !== Number(qty);
  const updateRow = (i: number, field: string, value: unknown) => { setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, [field]: field === 'qty' ? Number(value) : value } : r))); };
  const addRow = () => { const used = new Set(rows.map((r) => r.site)); const avail = WAREHOUSES.find((w) => !used.has(w)) || WAREHOUSES[0]; setRows((prev) => [...prev, { site: avail, qty: 0 }]); };
  const removeRow = (i: number) => setRows((prev) => prev.filter((_, idx) => idx !== i));

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        <span style={{ fontSize: 12, color: '#64748b' }}>数量</span>
        <input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} style={{ width: 110, border: '1px solid #e2e8f0', borderRadius: 6, padding: '4px 8px', fontSize: 13 }} />
        <span style={{ fontSize: 12, color: '#94a3b8' }}>件</span>
      </div>
      {rows.map((r, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <select value={r.site} onChange={(e) => updateRow(i, 'site', e.target.value)} style={{ fontSize: 12, border: '1px solid #e2e8f0', borderRadius: 6, padding: '4px 8px' }}>
            {WAREHOUSES.map((w) => <option key={w}>{w}</option>)}
          </select>
          <input type="number" value={r.qty} onChange={(e) => updateRow(i, 'qty', e.target.value)} style={{ width: 100, border: '1px solid #e2e8f0', borderRadius: 6, padding: '4px 8px', fontSize: 13 }} />
          <span style={{ fontSize: 12, color: '#94a3b8' }}>件</span>
          {rows.length > 1 && <button onClick={() => removeRow(i)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', fontSize: 14, padding: 0 }}>✕</button>}
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
        <button onClick={addRow} style={{ fontSize: 12, color: '#4f46e5', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}>+ 调配到其他站点</button>
        <span style={{ fontSize: 12, color: mismatch ? '#ef4444' : '#94a3b8', fontWeight: mismatch ? 600 : 400 }}>当前分配合计 {fmt(total)} 件{mismatch ? `，与数量不一致（差 ${fmt(Number(qty) - total)} 件），请调整后再提交` : ''}</span>
      </div>
      <button onClick={() => onSubmit(Number(qty) || 0, rows.map((r) => ({ site: r.site, qty: Number(r.qty) || 0 })))}
        disabled={mismatch || !Number(qty)}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 8, fontSize: 12, padding: '6px 16px', borderRadius: 8, border: 'none',
          background: mismatch || !Number(qty) ? '#e2e8f0' : '#4f46e5', color: mismatch || !Number(qty) ? '#94a3b8' : '#fff', cursor: mismatch || !Number(qty) ? 'not-allowed' : 'pointer' }}>
        {submitLabel} ›
      </button>
    </div>
  );
}

// ============================================
// SiteConfirmRow - 站点运营确认行
// ============================================
export function SiteConfirmRow({ site, proposedQty, confirmed, canConfirm, onConfirm }: {
  site: string; proposedQty: number;
  confirmed: { qty: number; confirmedBy: string; confirmedAt: string } | undefined;
  canConfirm: boolean; onConfirm: (qty: number) => void;
}) {
  const [qty, setQty] = useState(confirmed ? confirmed.qty : proposedQty);
  if (confirmed) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 8, padding: '8px 12px' }}>
        <span>{site}：已确认 {fmt(confirmed.qty)} 件（{confirmed.confirmedBy}，{confirmed.confirmedAt}）</span>
        <span style={styles.badge('emerald')}>已确认</span>
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px' }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: '#475569', width: 64, flexShrink: 0 }}>{site}</span>
      <span style={{ fontSize: 12, color: '#94a3b8' }}>建议 {fmt(proposedQty)} 件，确认数量：</span>
      {canConfirm ? (
        <>
          <input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} style={{ width: 100, border: '1px solid #e2e8f0', borderRadius: 6, padding: '4px 8px', fontSize: 12 }} />
          <button onClick={() => onConfirm(Number(qty) || 0)} style={{ fontSize: 12, background: '#4f46e5', color: '#fff', border: 'none', borderRadius: 8, padding: '5px 12px', cursor: 'pointer' }}>确认</button>
        </>
      ) : <span style={{ fontSize: 12, color: '#d97706' }}>等待该站点运营确认</span>}
    </div>
  );
}

// ============================================
// ShipConfirmPanel - 运营确认发货三子阶段面板
// ============================================
export function ShipConfirmPanel({ batch, canPropose, canConfirmSite, canDispatch, subStageSLA, onPropose, onConfirmSite, onDispatch }: {
  batch: Batch; canPropose: boolean; canConfirmSite: (site: string) => boolean; canDispatch: boolean;
  subStageSLA: ReturnType<typeof getShipSubStageSLA>;
  onPropose: (qty: number, allocations: { site: string; qty: number }[]) => void;
  onConfirmSite: (site: string, qty: number) => void;
  onDispatch: () => void;
}) {
  const subIdx = batch.ship_sub_stage ?? 0;
  return (
    <div style={{ marginTop: 10, background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 8, padding: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: '#6d28d9', marginBottom: 8 }}>交付确认 · 工厂已备货 {fmt(batch.qty)} 件</div>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 2, marginBottom: 8 }}>
        {SHIP_CONFIRM_SUB_STAGES.map((s, i) => {
          const done = i < subIdx; const current = i === subIdx;
          let bg = '#fff', text = '#94a3b8', border = '#e2e8f0';
          if (done) { bg = '#059669'; text = '#fff'; border = '#059669'; }
          else if (current) {
            if (subStageSLA?.overdue) { bg = '#dc2626'; text = '#fff'; border = '#dc2626'; }
            else if (subStageSLA?.approaching) { bg = '#f59e0b'; text = '#fff'; border = '#f59e0b'; }
            else { bg = '#7c3aed'; text = '#fff'; border = '#7c3aed'; }
          }
          return (
            <React.Fragment key={s}>
              <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 9999, fontWeight: 500, background: bg, color: text, border: `1px solid ${border}` }}>{s}<span style={{ opacity: 0.7 }}> · {SHIP_CONFIRM_SUB_STAGE_OWNER[i]}</span></span>
              {i < SHIP_CONFIRM_SUB_STAGES.length - 1 && <span style={{ color: '#cbd5e1', fontSize: 10, margin: '0 2px' }}>›</span>}
            </React.Fragment>
          );
        })}
        {subStageSLA && (
          <span style={{ fontSize: 11, marginLeft: 6, padding: '2px 8px', borderRadius: 9999,
            background: subStageSLA.overdue ? '#fef2f2' : subStageSLA.approaching ? '#fffbeb' : '#f8fafc',
            color: subStageSLA.overdue ? '#ef4444' : subStageSLA.approaching ? '#d97706' : '#94a3b8',
          }}>⏱ SLA {subStageSLA.targetDays}天{subStageSLA.overdue ? `，已超时${Math.abs(subStageSLA.remaining)}天` : `，剩余${subStageSLA.remaining}天`}</span>
        )}
      </div>
      {subIdx === 0 && (canPropose ? (
        <AllocationEditor initialQty={batch.qty} initialAllocations={defaultAllocation(batch.qty)} onSubmit={onPropose} submitLabel="提交分配建议" />
      ) : <div style={{ fontSize: 12, color: '#94a3b8' }}>等待【供应链】提出发货分配建议</div>)}
      {subIdx === 1 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 12, color: '#64748b' }}>供应链建议分配（每个站点由该站点自己的运营确认/调整，全部站点确认完才会进入下一步）：</div>
          {(batch.proposed_allocations || []).filter((a) => a.qty > 0).map((a) => {
            const confirmed = batch.site_confirmations && batch.site_confirmations[a.site];
            return <SiteConfirmRow key={a.site} site={a.site} proposedQty={a.qty} confirmed={confirmed || undefined} canConfirm={canConfirmSite(a.site)} onConfirm={(qty) => onConfirmSite(a.site, qty)} />;
          })}
        </div>
      )}
      {subIdx === 2 && (
        <>
          {batch.confirmed_qty != null && (
            <div style={{ fontSize: 12, color: '#475569', background: 'rgba(255,255,255,0.6)', borderRadius: 6, padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span>各站点已确认：{fmt(batch.confirmed_qty)} 件 →</span>
              {(batch.allocations || []).filter((a) => a.qty > 0).map((a) => <span key={a.site} style={styles.badge('slate')}>{a.site} {fmt(a.qty)}</span>)}
            </div>
          )}
          {canDispatch ? (
            <button onClick={onDispatch} style={{ ...styles.btn('#4f46e5'), marginTop: 8 }}>确认发货，进入「海运在途」›</button>
          ) : <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>等待【供应链】完成发货</div>}
        </>
      )}
    </div>
  );
}

// ============================================
// ShipmentConfirmPanel - 分批交付的确认面板
// ============================================
export function ShipmentConfirmPanel({ s, batchId, canPropose, canConfirmSite, canDispatch, onPropose, onConfirmSite, onDispatch }: {
  s: Shipment; batchId: string; canPropose: boolean; canConfirmSite: (site: string) => boolean; canDispatch: boolean;
  onPropose: (qty: number, allocations: { site: string; qty: number }[]) => void;
  onConfirmSite: (site: string, qty: number) => void;
  onDispatch: () => void;
}) {
  const subIdx = s.shipSubStage ?? 0;
  return (
    <div style={{ marginTop: 10, background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 8, padding: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: '#6d28d9', marginBottom: 8 }}>这一批交付确认 · 工厂已备货 {fmt(s.qty)} 件</div>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 2, marginBottom: 8 }}>
        {SHIP_CONFIRM_SUB_STAGES.map((st, i) => {
          const done = i < subIdx; const current = i === subIdx;
          let bg = '#fff', text = '#94a3b8', border = '#e2e8f0';
          if (done) { bg = '#059669'; text = '#fff'; border = '#059669'; }
          else if (current) { bg = '#7c3aed'; text = '#fff'; border = '#7c3aed'; }
          return (
            <React.Fragment key={st}>
              <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 9999, fontWeight: 500, background: bg, color: text, border: `1px solid ${border}` }}>{st}<span style={{ opacity: 0.7 }}> · {SHIP_CONFIRM_SUB_STAGE_OWNER[i]}</span></span>
              {i < SHIP_CONFIRM_SUB_STAGES.length - 1 && <span style={{ color: '#cbd5e1', fontSize: 10, margin: '0 2px' }}>›</span>}
            </React.Fragment>
          );
        })}
      </div>
      {subIdx === 0 && (canPropose ? (
        <AllocationEditor initialQty={s.qty} initialAllocations={defaultAllocation(s.qty)} onSubmit={onPropose} submitLabel="提交分配建议" />
      ) : <div style={{ fontSize: 12, color: '#94a3b8' }}>等待【供应链】提出这一批的发货分配建议</div>)}
      {subIdx === 1 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 12, color: '#64748b' }}>供应链建议分配（每个站点由该站点自己的运营确认/调整）：</div>
          {(s.proposedAllocations || []).filter((a) => a.qty > 0).map((a) => {
            const confirmed = s.siteConfirmations && s.siteConfirmations[a.site];
            return <SiteConfirmRow key={a.site} site={a.site} proposedQty={a.qty} confirmed={confirmed || undefined} canConfirm={canConfirmSite(a.site)} onConfirm={(qty) => onConfirmSite(a.site, qty)} />;
          })}
        </div>
      )}
      {subIdx === 2 && (
        <>
          {s.confirmedQty != null && (
            <div style={{ fontSize: 12, color: '#475569', background: 'rgba(255,255,255,0.6)', borderRadius: 6, padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span>各站点已确认：{fmt(s.confirmedQty)} 件 →</span>
              {(s.allocations || []).filter((a) => a.qty > 0).map((a) => <span key={a.site} style={styles.badge('slate')}>{a.site} {fmt(a.qty)}</span>)}
            </div>
          )}
          {canDispatch ? (
            <button onClick={onDispatch} style={{ ...styles.btn('#4f46e5'), marginTop: 8 }}>确认发货，进入「海运在途」›</button>
          ) : <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>等待【供应链】完成发货</div>}
        </>
      )}
    </div>
  );
}
