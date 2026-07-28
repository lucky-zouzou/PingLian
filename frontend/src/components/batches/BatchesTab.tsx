import React, { useState, useMemo } from 'react';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { useAuth } from '../../contexts/AuthContext';
import { useBatches } from '../../hooks/useData';
import {
  BATCH_STAGES, STAGE_OWNER,
  SEA_FREIGHT_STAGE_INDEX, WAREHOUSE_STAGE_INDEX,
  SHIP_CONFIRM_STAGE_INDEX,
  SHIPMENT_STAGES, SHIPMENT_STAGE_OWNER,
  MANAGEMENT_ROLES, FACTORIES, DEFAULT_FACTORY, ARCHIVE_AFTER_DAYS, WAREHOUSES,
} from '../../lib/constants';
import type { Batch, BatchAllocation } from '../../types/database';
import { supabase } from '../../lib/supabase';
import {
  fmt, todayStr, isBatchDone, isBatchArchived,
  getStageSLA, getSeaFreightSubStageSLA, getShipmentSeaFreightSubStageSLA,
  isDelayed, isShipmentDelayed, getShipmentStageSLA, getShipSubStageSLA,
  batchPhase, defaultAllocation,
  styles, StageTracker, SeaFreightPanel, ShipmentSeaFreightPanel,
  DelayNoteBox, AllocationEditor, SiteConfirmRow,
  ShipConfirmPanel, ShipmentConfirmPanel,
} from './BatchComponents';

// ============================================
// AddShipmentForm - 工厂添加交付批次
// ============================================
function AddShipmentForm({ remaining, onAdd }: { remaining: number; onAdd: (qty: number) => void }) {
  const [qty, setQty] = useState(remaining);
  return (
    <div style={{ marginTop: 12, background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: 8, padding: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: '#4f46e5', marginBottom: 8 }}>安排下一批交付</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, color: '#64748b' }}>本批数量</span>
        <input type="number" value={qty} onChange={e => setQty(Number(e.target.value))} min={1} max={remaining}
          style={{ width: 110, border: '1px solid #e2e8f0', borderRadius: 6, padding: '4px 8px', fontSize: 13 }} />
        <span style={{ fontSize: 12, color: '#94a3b8' }}>件（剩余待安排 {fmt(remaining)} 件）</span>
        <button onClick={() => { if (qty > 0 && qty <= remaining) onAdd(qty); }}
          disabled={!qty || qty <= 0 || qty > remaining}
          style={{ ...styles.btn(qty > 0 && qty <= remaining ? '#4f46e5' : '#e2e8f0'), color: qty > 0 && qty <= remaining ? '#fff' : '#94a3b8', cursor: qty > 0 && qty <= remaining ? 'pointer' : 'not-allowed' }}>
          确认安排 ›
        </button>
      </div>
    </div>
  );
}

// ============================================
// ProductionTab - 生产批次主组件
// ============================================
export function BatchesTab() {
  const { isAdmin, role: currentRole, site, siteScoped } = useAuth();
  const { data: batches, loading, error, setData } = useBatches();
  const currentMonthKey = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

  const [searchText, setSearchText] = useState('');
  const [typeFilter, setTypeFilter] = useState('全部');
  const [stageFilter, setStageFilter] = useState('全部');
  const [delayedOnly, setDelayedOnly] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  // Production phase = stages 0-2 or split delivery without shipments yet
  const productionBatches = useMemo(() => batches.filter(b => batchPhase(b) === 'production'), [batches]);

  const filteredBatches = useMemo(() => {
    let rows = productionBatches;
    if (typeFilter !== '全部') rows = rows.filter(b => b.type === typeFilter);
    if (stageFilter !== '全部') {
      const idx = BATCH_STAGES.indexOf(stageFilter as typeof BATCH_STAGES[number]);
      rows = rows.filter(b => (b.current_stage ?? 0) === idx);
    }
    if (searchText.trim()) {
      const q = searchText.toLowerCase();
      rows = rows.filter(b => b.id.toLowerCase().includes(q) || b.sku.toLowerCase().includes(q) || b.name.toLowerCase().includes(q));
    }
    if (delayedOnly) rows = rows.filter(b => isDelayed(b));
    if (!showArchived) rows = rows.filter(b => !isBatchArchived(b));
    return rows;
  }, [productionBatches, typeFilter, stageFilter, searchText, delayedOnly, showArchived]);

  const archivedCount = useMemo(() => productionBatches.filter(b => isBatchArchived(b)).length, [productionBatches]);

  const summary = useMemo(() => {
    const count = filteredBatches.length;
    const planQty = filteredBatches.reduce((s, b) => s + b.qty, 0);
    const confirmedQty = filteredBatches.reduce((s, b) => s + (b.confirmed_qty || 0), 0);
    const delayedCount = filteredBatches.filter(b => isDelayed(b)).length;
    const byType: Record<string, number> = { '老款': 0, '新品': 0 };
    filteredBatches.forEach(b => { byType[b.type] = (byType[b.type] || 0) + 1; });
    return { count, planQty, confirmedQty, delayedCount, byType };
  }, [filteredBatches]);

  // ---- Permissions ----
  const canActOnBatch = (b: Batch): boolean => {
    if (isAdmin) return true;
    if (isBatchDone(b)) return false;
    const stage = b.current_stage ?? 0;
    const owner = STAGE_OWNER[stage];
    return currentRole === owner;
  };

  const canActOnShipment = (s: { subStage: number }): boolean => {
    if (isAdmin) return true;
    if (s.subStage >= SHIPMENT_STAGES.length - 1) return false;
    const owner = SHIPMENT_STAGE_OWNER[s.subStage];
    return currentRole === owner;
  };

  const canConfirmSite = (targetSite: string): boolean => {
    if (isAdmin) return true;
    if (currentRole === '供应链') return true;
    if (currentRole === '运营') return site === targetSite;
    return false;
  };

  // ---- Mutations ----
  const refreshBatches = async () => {
    const { data, error } = await supabase.from('batches').select('*').order('created_at', { ascending: false });
    if (!error && data) setData(data as Batch[]);
  };

  // Advance main stage
  const advanceBatch = async (batchId: string) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return;
    const stage = batch.current_stage ?? 0;
    const newStage = stage + 1;
    const plannedDates = [...(batch.planned_dates || [])];
    const actualDates = [...(batch.actual_dates || [])];
    if (!plannedDates[newStage]) plannedDates[newStage] = todayStr();
    if (!actualDates[stage]) actualDates[stage] = todayStr();
    const { error } = await supabase.from('batches').update({
      current_stage: newStage,
      planned_dates: plannedDates,
      actual_dates: actualDates,
      updated_at: new Date().toISOString(),
    }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  // Advance sea freight sub-stage
  const advanceSeaFreightSubStage = async (batchId: string) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return;
    const subIdx = (batch.sea_freight_sub_stage ?? 0) + 1;
    const actualDates = [...(batch.actual_dates || [])];
    if (!actualDates[SEA_FREIGHT_STAGE_INDEX]) actualDates[SEA_FREIGHT_STAGE_INDEX] = todayStr();
    if (subIdx >= 5) {
      const { error } = await supabase.from('batches').update({
        sea_freight_sub_stage: subIdx, current_stage: SEA_FREIGHT_STAGE_INDEX + 1,
        actual_dates: actualDates, updated_at: new Date().toISOString(),
      }).eq('id', batchId);
      if (!error) await refreshBatches();
    } else {
      const { error } = await supabase.from('batches').update({
        sea_freight_sub_stage: subIdx, actual_dates: actualDates, updated_at: new Date().toISOString(),
      }).eq('id', batchId);
      if (!error) await refreshBatches();
    }
  };

  const updateEstimatedWarehouseAt = async (batchId: string, dateStr: string) => {
    const { error } = await supabase.from('batches').update({ estimated_warehouse_at: dateStr || null, updated_at: new Date().toISOString() }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  const updateShippingOrderNo = async (batchId: string, orderNo: string) => {
    const { error } = await supabase.from('batches').update({ shipping_order_no: orderNo || null, updated_at: new Date().toISOString() }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  const updateDelayNote = async (batchId: string, note: string) => {
    const { error } = await supabase.from('batches').update({ delay_note: note, delay_note_by: currentRole, delay_note_at: todayStr(), updated_at: new Date().toISOString() }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  // Ship confirm: propose allocation
  const proposeAllocation = async (batchId: string, qty: number, allocations: { site: string; qty: number }[]) => {
    const { error } = await supabase.from('batches').update({
      proposed_qty: qty, proposed_allocations: allocations, proposed_by: currentRole, proposed_at: todayStr(),
      ship_sub_stage: 1, ship_sub_stage_entered_at: todayStr(), updated_at: new Date().toISOString(),
    }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  // Ship confirm: site confirms portion
  const confirmSitePortion = async (batchId: string, targetSite: string, qty: number) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return;
    const siteConfirmations = { ...(batch.site_confirmations || {}) };
    siteConfirmations[targetSite] = { qty, confirmedBy: currentRole || '', confirmedAt: todayStr() };
    const proposedSites = (batch.proposed_allocations || []).filter(a => a.qty > 0).map(a => a.site);
    const allConfirmed = proposedSites.every(s => siteConfirmations[s]);
    if (allConfirmed) {
      const confirmedQty = Object.values(siteConfirmations).reduce((sum, c) => sum + (c.qty || 0), 0);
      const confirmedAllocations = proposedSites.map(s => ({ site: s, qty: siteConfirmations[s]?.qty || 0 }));
      const { error } = await supabase.from('batches').update({
        site_confirmations: siteConfirmations, confirmed_qty: confirmedQty, allocations: confirmedAllocations,
        ship_sub_stage: 2, ship_sub_stage_entered_at: todayStr(), updated_at: new Date().toISOString(),
      }).eq('id', batchId);
      if (!error) await refreshBatches();
    } else {
      const { error } = await supabase.from('batches').update({ site_confirmations: siteConfirmations, updated_at: new Date().toISOString() }).eq('id', batchId);
      if (!error) await refreshBatches();
    }
  };

  // Ship confirm: dispatch
  const dispatchShipment = async (batchId: string) => {
    const { error } = await supabase.from('batches').update({
      current_stage: SEA_FREIGHT_STAGE_INDEX,
      planned_dates: (() => {
        const batch = batches.find(b => b.id === batchId);
        const dates = [...(batch?.planned_dates || [])];
        if (!dates[SEA_FREIGHT_STAGE_INDEX]) dates[SEA_FREIGHT_STAGE_INDEX] = todayStr();
        return dates;
      })(),
      updated_at: new Date().toISOString(),
    }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  // Split delivery
  const enableSplitDelivery = async (batchId: string) => {
    const { error } = await supabase.from('batches').update({ split_delivery: true, updated_at: new Date().toISOString() }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  const addShipment = async (batchId: string, qty: number) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return;
    const shipments = [...(batch.shipments || [])];
    const sId = `SHP-${batchId}-${shipments.length + 1}`;
    const now = todayStr();
    shipments.push({
      id: sId, qty, subStage: 0,
      confirmedQty: null, allocations: null,
      shipSubStage: null, shipSubStageEnteredAt: null,
      proposedQty: null, proposedAllocations: null, proposedBy: null, proposedAt: null,
      siteConfirmations: null,
      shipDepartedAt: null, etaAt: null,
      seaFreightSubStage: null, estimatedWarehouseAt: null, shippingOrderNo: null,
      delayNote: '', delayNoteBy: null, delayNoteAt: null,
      plannedDates: [now], actualDates: [],
      createdAt: now,
    });
    const { error } = await supabase.from('batches').update({ shipments, updated_at: new Date().toISOString() }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  // Shipment mutations
  const advanceShipment = async (batchId: string, shipmentId: string) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return;
    const shipments = [...(batch.shipments || [])];
    const sIdx = shipments.findIndex(s => s.id === shipmentId);
    if (sIdx === -1) return;
    const s = shipments[sIdx];
    const newStage = Math.min(s.subStage + 1, SHIPMENT_STAGES.length - 1);
    const plannedDates = [...(s.plannedDates || [])];
    if (!plannedDates[newStage]) plannedDates[newStage] = todayStr();
    shipments[sIdx] = { ...s, subStage: newStage, plannedDates };
    const { error } = await supabase.from('batches').update({ shipments, updated_at: new Date().toISOString() }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  const advanceShipmentSeaFreight = async (batchId: string, shipmentId: string) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return;
    const shipments = [...(batch.shipments || [])];
    const sIdx = shipments.findIndex(s => s.id === shipmentId);
    if (sIdx === -1) return;
    const s = { ...shipments[sIdx] };
    const subIdx = (s.seaFreightSubStage ?? 0) + 1;
    s.seaFreightSubStage = subIdx;
    if (subIdx >= 5) s.subStage = 2;
    shipments[sIdx] = s;
    const { error } = await supabase.from('batches').update({ shipments, updated_at: new Date().toISOString() }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  const updateShipmentEta = async (batchId: string, shipmentId: string, dateStr: string) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return;
    const shipments = [...(batch.shipments || [])];
    const sIdx = shipments.findIndex(s => s.id === shipmentId);
    if (sIdx === -1) return;
    shipments[sIdx] = { ...shipments[sIdx], estimatedWarehouseAt: dateStr || null };
    const { error } = await supabase.from('batches').update({ shipments, updated_at: new Date().toISOString() }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  const updateShipmentOrderNo = async (batchId: string, shipmentId: string, orderNo: string) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return;
    const shipments = [...(batch.shipments || [])];
    const sIdx = shipments.findIndex(s => s.id === shipmentId);
    if (sIdx === -1) return;
    shipments[sIdx] = { ...shipments[sIdx], shippingOrderNo: orderNo || null };
    const { error } = await supabase.from('batches').update({ shipments, updated_at: new Date().toISOString() }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  const proposeShipmentAllocation = async (batchId: string, shipmentId: string, qty: number, allocations: BatchAllocation[]) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return;
    const shipments = [...(batch.shipments || [])];
    const sIdx = shipments.findIndex(s => s.id === shipmentId);
    if (sIdx === -1) return;
    shipments[sIdx] = { ...shipments[sIdx], proposedQty: qty, proposedAllocations: allocations, proposedBy: currentRole, proposedAt: todayStr(), shipSubStage: 1, shipSubStageEnteredAt: todayStr() };
    const { error } = await supabase.from('batches').update({ shipments, updated_at: new Date().toISOString() }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  const confirmShipmentSite = async (batchId: string, shipmentId: string, targetSite: string, qty: number) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return;
    const shipments = [...(batch.shipments || [])];
    const sIdx = shipments.findIndex(s => s.id === shipmentId);
    if (sIdx === -1) return;
    const s = shipments[sIdx];
    const siteConfirmations = { ...(s.siteConfirmations || {}) };
    siteConfirmations[targetSite] = { qty, confirmedBy: currentRole || '', confirmedAt: todayStr() };
    const proposedSites = (s.proposedAllocations || []).filter(a => a.qty > 0).map(a => a.site);
    const allConfirmed = proposedSites.every(st => siteConfirmations[st]);
    if (allConfirmed) {
      const confirmedQty = Object.values(siteConfirmations).reduce((sum, c) => sum + (c.qty || 0), 0);
      const confirmedAllocations = proposedSites.map(st => ({ site: st, qty: siteConfirmations[st]?.qty || 0 }));
      shipments[sIdx] = { ...s, siteConfirmations, confirmedQty, allocations: confirmedAllocations, shipSubStage: 2, shipSubStageEnteredAt: todayStr() };
    } else {
      shipments[sIdx] = { ...s, siteConfirmations };
    }
    const { error } = await supabase.from('batches').update({ shipments, updated_at: new Date().toISOString() }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  const dispatchShipmentDelivery = async (batchId: string, shipmentId: string) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return;
    const shipments = [...(batch.shipments || [])];
    const sIdx = shipments.findIndex(s => s.id === shipmentId);
    if (sIdx === -1) return;
    const s = shipments[sIdx];
    const plannedDates = [...(s.plannedDates || [])];
    if (!plannedDates[1]) plannedDates[1] = todayStr();
    shipments[sIdx] = { ...s, subStage: 1, shipDepartedAt: todayStr(), plannedDates };
    const { error } = await supabase.from('batches').update({ shipments, updated_at: new Date().toISOString() }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  const updateShipmentDelayNote = async (batchId: string, shipmentId: string, note: string) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return;
    const shipments = [...(batch.shipments || [])];
    const sIdx = shipments.findIndex(s => s.id === shipmentId);
    if (sIdx === -1) return;
    shipments[sIdx] = { ...shipments[sIdx], delayNote: note, delayNoteBy: currentRole, delayNoteAt: todayStr() };
    const { error } = await supabase.from('batches').update({ shipments, updated_at: new Date().toISOString() }).eq('id', batchId);
    if (!error) await refreshBatches();
  };

  // ---- Render ----
  if (siteScoped) return <div style={{ padding: 20, color: '#94a3b8' }}>运营角色仅可查看销售/库存，生产批次请由供应链或管理员账户查看</div>;
  if (loading) return <div style={{ padding: 20, color: '#94a3b8' }}><LoadingSpinner /></div>;
  if (error) return <div style={{ padding: 20, color: '#ef4444' }}>加载失败: {error}</div>;

  return (
    <div>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>生产进度追踪</h1>
        <p style={{ fontSize: 14, color: '#94a3b8', marginTop: 4 }}>
          工厂生产阶段（计划提交→供应链确认→工厂生产）的批次，责任人可点击"推进下一环节"更新进度
        </p>
      </div>

      {/* Factory Info */}
      <div style={{ ...styles.card, marginBottom: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: '#334155', marginBottom: 8 }}>生产工厂</div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {Object.values(FACTORIES).map((f) => (
            <div key={f.name} style={{ border: '1px solid #f1f5f9', borderRadius: 8, padding: '8px 14px', fontSize: 13 }}>
              <span style={{ fontWeight: 600 }}>{f.name}</span>
              <span style={{ color: '#94a3b8', fontSize: 12 }}> · {f.location} · 负责人 {f.owner}</span>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>{f.role} · {f.note}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Summary & Filters */}
      <div style={{ ...styles.card, marginBottom: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: '#334155', marginBottom: 12 }}>已下达生产计划 · 筛选与汇总</div>
        <div style={{ display: 'flex', gap: 10, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <input value={searchText} onChange={e => setSearchText(e.target.value)} placeholder="搜索 SKU / 名称 / 批次号" style={{ ...styles.filterInput, width: 200 }} />
          <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} style={styles.filterSelect}>
            <option>全部</option><option>老款</option><option>新品</option>
          </select>
          <select value={stageFilter} onChange={e => setStageFilter(e.target.value)} style={styles.filterSelect}>
            <option>全部</option>
            {BATCH_STAGES.map(s => <option key={s}>{s}</option>)}
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#64748b', cursor: 'pointer' }}>
            <input type="checkbox" checked={delayedOnly} onChange={e => setDelayedOnly(e.target.checked)} />仅看延误
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#64748b', cursor: 'pointer' }}>
            <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />显示已归档
          </label>
        </div>
        {!showArchived && archivedCount > 0 && (
          <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 8 }}>另有 {archivedCount} 个批次已完成超过{ARCHIVE_AFTER_DAYS}天，自动归档未显示，勾选"显示已归档"可查看</div>
        )}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ ...styles.badge('slate'), fontSize: 12, padding: '6px 12px' }}><span style={{ color: '#64748b' }}>筛选结果 </span><span style={{ fontWeight: 700, color: '#1e293b' }}>{summary.count}</span><span style={{ color: '#94a3b8' }}> 笔</span></div>
          <div style={{ ...styles.badge('slate'), fontSize: 12, padding: '6px 12px' }}><span style={{ color: '#64748b' }}>计划数量合计 </span><span style={{ fontWeight: 700, color: '#1e293b' }}>{fmt(summary.planQty)}</span><span style={{ color: '#94a3b8' }}> 件</span></div>
          {summary.confirmedQty > 0 && <div style={{ ...styles.badge('emerald'), fontSize: 12, padding: '6px 12px' }}><span style={{ color: '#059669' }}>已确认发货合计 </span><span style={{ fontWeight: 700, color: '#065f46' }}>{fmt(summary.confirmedQty)}</span><span style={{ color: '#6ee7b7' }}> 件</span></div>}
          <div style={{ ...styles.badge('slate'), fontSize: 12, padding: '6px 12px' }}><span style={{ color: '#64748b' }}>老款 </span><span style={{ fontWeight: 700, color: '#1e293b' }}>{summary.byType['老款'] || 0}</span><span style={{ color: '#94a3b8' }}> 笔 · 新品 </span><span style={{ fontWeight: 700, color: '#1e293b' }}>{summary.byType['新品'] || 0}</span><span style={{ color: '#94a3b8' }}> 笔</span></div>
          {summary.delayedCount > 0 && <div style={{ ...styles.badge('red'), fontSize: 12, padding: '6px 12px' }}><span style={{ color: '#ef4444' }}>延误 </span><span style={{ fontWeight: 700, color: '#dc2626' }}>{summary.delayedCount}</span><span style={{ color: '#f87171' }}> 笔</span></div>}
        </div>
      </div>

      {/* Batch Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {filteredBatches.length === 0 ? (
          <div style={{ ...styles.card, textAlign: 'center', padding: '40px 20px', color: '#94a3b8', fontSize: 14 }}>没有符合筛选条件的生产计划</div>
        ) : filteredBatches.map(b => {
          const stage = b.current_stage ?? 0;
          const delayed = isDelayed(b);
          const done = isBatchDone(b);
          const archived = isBatchArchived(b);
          const deliveredQty = (b.shipments || []).reduce((a, s) => a + s.qty, 0);
          const remain = b.split_delivery ? b.qty - deliveredQty : 0;

          return (
            <div key={b.id} style={{ ...styles.card, opacity: archived ? 0.7 : 1 }}>
              {/* Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#1e293b' }}>{b.name} <span style={{ color: '#94a3b8', fontWeight: 400 }}>· {b.sku} · {b.id}</span></div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>数量 {fmt(b.qty)} 件 · 提交于 {b.submitted_at || '—'} · 生产工厂 {b.factory || DEFAULT_FACTORY}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {archived && <span style={styles.badge('slate')}>已归档</span>}
                  {b.urgent && <span style={styles.badge('red')}>紧急插单</span>}
                  {b.split_delivery && <span style={styles.badge('sky')}>分批交付</span>}
                  {delayed && <span style={styles.badge('amber')}>延误</span>}
                  {done && <span style={styles.badge('emerald')}>{BATCH_STAGES[BATCH_STAGES.length - 1]}</span>}
                  <span style={styles.badge(b.type === '新品' ? 'sky' : 'slate')}>{b.type}</span>
                </div>
              </div>

              {b.split_delivery ? (
                /* ---- Split Delivery ---- */
                <>
                  <StageTracker stages={BATCH_STAGES.slice(0, 3)} currentIndex={Math.min(stage, 2)} ownerOf={STAGE_OWNER.slice(0, 3)} delayed={false} />
                  <div style={{ marginTop: 8, background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: 6, padding: '8px 12px', fontSize: 12, color: '#4f46e5' }}>
                    工厂无法一次性交付，按批次陆续发货 · 订单总量 {fmt(b.qty)} 件 · 已安排 {(b.shipments || []).length} 批共 {fmt(deliveredQty)} 件 · 剩余待安排 {fmt(remain)} 件
                  </div>
                  <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {(b.shipments || []).map((s, sIdx) => {
                      const sDelayed = isShipmentDelayed(s);
                      const sDone = s.subStage >= SHIPMENT_STAGES.length - 1;
                      return (
                        <div key={s.id} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                            <div style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>第 {sIdx + 1} 批 · {s.id} · {fmt(s.qty)} 件</div>
                            <div style={{ display: 'flex', gap: 4 }}>{sDelayed && <span style={styles.badge('amber')}>延误</span>}{sDone && <span style={styles.badge('emerald')}>已完成</span>}</div>
                          </div>
                          <StageTracker stages={SHIPMENT_STAGES} currentIndex={s.subStage} ownerOf={SHIPMENT_STAGE_OWNER} delayed={sDelayed} />
                          {s.subStage >= 1 && s.confirmedQty != null && (
                            <div style={{ fontSize: 12, color: '#065f46', background: '#ecfdf5', borderRadius: 6, padding: '6px 10px', marginTop: 8, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                              <span>已确认发货 {fmt(s.confirmedQty)} 件 →</span>
                              {(s.allocations || []).filter(a => a.qty > 0).map(a => <span key={a.site} style={styles.badge('slate')}>{a.site} {fmt(a.qty)}</span>)}
                              {s.subStage >= 2 && <span style={{ color: '#6ee7b7' }}>（到仓时已自动同步至各站点库存）</span>}
                            </div>
                          )}
                          {s.subStage === 1 && (
                            <ShipmentSeaFreightPanel s={s} canAct={canActOnShipment(s)} subStageSLA={getShipmentSeaFreightSubStageSLA(s)}
                              onAdvanceSubStage={() => advanceShipmentSeaFreight(b.id, s.id)}
                              onUpdateEta={(dateStr) => updateShipmentEta(b.id, s.id, dateStr)}
                              onUpdateOrderNo={(orderNo) => updateShipmentOrderNo(b.id, s.id, orderNo)} />
                          )}
                          {s.subStage === 0 && (
                            <ShipmentConfirmPanel s={s} batchId={b.id}
                              canPropose={!siteScoped && (isAdmin || currentRole === '供应链')}
                              canConfirmSite={canConfirmSite}
                              canDispatch={!siteScoped && (isAdmin || currentRole === '供应链')}
                              onPropose={(qty, allocations) => proposeShipmentAllocation(b.id, s.id, qty, allocations)}
                              onConfirmSite={(siteName, qty) => confirmShipmentSite(b.id, s.id, siteName, qty)}
                              onDispatch={() => dispatchShipmentDelivery(b.id, s.id)} />
                          )}
                          {sDelayed && <DelayNoteBox note={s.delayNote} noteBy={s.delayNoteBy} noteAt={s.delayNoteAt}
                            canEdit={canActOnShipment(s)} onSave={(note) => updateShipmentDelayNote(b.id, s.id, note)} />}
                          {(() => {
                            const sla = getShipmentStageSLA(s);
                            if (!sla) return null;
                            return (
                              <div style={{ fontSize: 11, marginTop: 6, display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px', borderRadius: 9999,
                                background: sla.overdue ? '#fef2f2' : sla.approaching ? '#fffbeb' : '#f8fafc',
                                color: sla.overdue ? '#ef4444' : sla.approaching ? '#d97706' : '#94a3b8',
                              }}>⏱ 「{SHIPMENT_STAGES[s.subStage]}」SLA {sla.targetDays}天{sla.overdue ? `，已超时 ${Math.abs(sla.remaining)} 天` : `，剩余 ${sla.remaining} 天`}</div>
                            );
                          })()}
                          {!sDone && s.subStage !== 0 && (
                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                              {canActOnShipment(s) ? (
                                <button onClick={() => advanceShipment(b.id, s.id)} style={styles.btn('#1e293b')}>推进至「{SHIPMENT_STAGES[Math.min(s.subStage + 1, SHIPMENT_STAGES.length - 1)]}」›</button>
                              ) : <span style={{ fontSize: 12, color: '#94a3b8' }}>仅【{SHIPMENT_STAGE_OWNER[s.subStage]}】可推进此环节</span>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {remain > 0 && (isAdmin || currentRole === '工厂') && <AddShipmentForm remaining={remain} onAdd={(qty) => addShipment(b.id, qty)} />}
                  {remain > 0 && !(isAdmin || currentRole === '工厂') && <div style={{ marginTop: 12, fontSize: 12, color: '#94a3b8' }}>剩余 {fmt(remain)} 件待工厂安排下一批交付</div>}
                </>
              ) : (
                /* ---- Normal Batch ---- */
                <>
                  <StageTracker stages={BATCH_STAGES} currentIndex={stage} ownerOf={STAGE_OWNER} delayed={delayed} />
                  {(() => {
                    const sla = getStageSLA(b);
                    if (!sla) return null;
                    return (
                      <div style={{ fontSize: 11, marginTop: 6, display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px', borderRadius: 9999,
                        background: sla.overdue ? '#fef2f2' : sla.approaching ? '#fffbeb' : '#f8fafc',
                        color: sla.overdue ? '#ef4444' : sla.approaching ? '#d97706' : '#94a3b8',
                      }}>⏱ 「{BATCH_STAGES[stage]}」SLA {sla.targetDays}天{sla.overdue ? `，已超时 ${Math.abs(sla.remaining)} 天` : `，剩余 ${sla.remaining} 天`}{sla.approaching && !sla.overdue && <span style={{ fontWeight: 600 }}>⚠ 临近超时预警</span>}</div>
                    );
                  })()}

                  {/* Confirmed allocation info */}
                  {stage >= SEA_FREIGHT_STAGE_INDEX && b.confirmed_qty != null && (
                    <div style={{ fontSize: 12, color: '#065f46', background: '#ecfdf5', borderRadius: 6, padding: '6px 10px', marginTop: 8, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                      <span>已确认发货 {fmt(b.confirmed_qty)} 件{b.confirmed_qty !== b.qty ? `（原计划 ${fmt(b.qty)} 件）` : ''} →</span>
                      {(b.allocations || []).filter(a => a.qty > 0).map(a => <span key={a.site} style={styles.badge('slate')}>{a.site} {fmt(a.qty)}</span>)}
                      {stage >= WAREHOUSE_STAGE_INDEX && <span style={{ color: '#6ee7b7' }}>（到仓时已自动同步至各站点库存）</span>}
                    </div>
                  )}

                  {/* SeaFreight panel */}
                  {stage === SEA_FREIGHT_STAGE_INDEX && (
                    <SeaFreightPanel batch={b} canAct={canActOnBatch(b)} subStageSLA={getSeaFreightSubStageSLA(b)}
                      onAdvanceSubStage={() => advanceSeaFreightSubStage(b.id)}
                      onUpdateEta={(dateStr) => updateEstimatedWarehouseAt(b.id, dateStr)}
                      onUpdateOrderNo={(orderNo) => updateShippingOrderNo(b.id, orderNo)} />
                  )}

                  {/* ShipConfirm panel */}
                  {stage === SHIP_CONFIRM_STAGE_INDEX && (
                    <ShipConfirmPanel batch={b}
                      canPropose={!siteScoped && (isAdmin || currentRole === '供应链')}
                      canConfirmSite={canConfirmSite}
                      canDispatch={!siteScoped && (isAdmin || currentRole === '供应链')}
                      subStageSLA={getShipSubStageSLA(b)}
                      onPropose={(qty, allocations) => proposeAllocation(b.id, qty, allocations)}
                      onConfirmSite={(siteName, qty) => confirmSitePortion(b.id, siteName, qty)}
                      onDispatch={() => dispatchShipment(b.id)} />
                  )}

                  {/* Delay note */}
                  {delayed && <DelayNoteBox note={b.delay_note} noteBy={b.delay_note_by} noteAt={b.delay_note_at} canEdit={canActOnBatch(b)} onSave={(note) => updateDelayNote(b.id, note)} />}

                  {/* Enable split delivery (stage 2 = 工厂生产, only factory/admin) */}
                  {stage === 2 && !done && (isAdmin || currentRole === '工厂') && (
                    <button onClick={() => enableSplitDelivery(b.id)} style={{ fontSize: 12, color: '#4f46e5', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline', marginTop: 6 }}>
                      工厂本批无法一次性交付？改为分批交付
                    </button>
                  )}
                </>
              )}

              {/* Footer */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, paddingTop: 12, borderTop: '1px solid #f1f5f9' }}>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>{b.note}</div>
                {!done && !b.split_delivery && stage !== SHIP_CONFIRM_STAGE_INDEX && stage !== SEA_FREIGHT_STAGE_INDEX && (
                  canActOnBatch(b) ? (
                    <button onClick={() => advanceBatch(b.id)} style={styles.btn('#1e293b')}>推进至「{BATCH_STAGES[Math.min(stage + 1, BATCH_STAGES.length - 1)]}」›</button>
                  ) : <span style={{ fontSize: 12, color: '#94a3b8' }}>仅【{STAGE_OWNER[stage]}】可推进此环节</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
