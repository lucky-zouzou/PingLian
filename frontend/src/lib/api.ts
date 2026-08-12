import { supabase } from './supabase';
import type {
  Batch, SalesRecord, InventoryRecord, Task, SkuPrice, SkuCatalogItem, TaskLog,
  MonthlyStockingSubmission, NewProductProject, ChangeLogEntry,
  UserProfile,
  Warehouse, Channel, UserRole,
} from '../types/database';
import {
  APPROVAL_TASK_TYPES,
  TASK_STAGES_APPROVAL,
  TASK_STAGES_NORMAL,
  NEW_PRODUCT_STAGES,
  NEW_PRODUCT_STAGE_DAYS,
  NEW_PRODUCT_GATE_STAGES,
  DEFAULT_UNIT_PRICE,
  DEFAULT_FACTORY,
  DEFAULT_BATCH_QTY,
  BATCH_PLANNED_DATE_OFFSETS,
  APPROVAL_TYPE_DUE_DAYS,
  APPROVAL_DEFAULT_DUE_DAYS,
} from './constants';
import { addDays, todaySlash } from './utils';

// ============================================
// SKU Prices
// ============================================
export async function fetchSkuPrices(): Promise<Record<string, number>> {
  const { data, error } = await supabase.from('sku_prices').select('*');
  if (error) throw error;
  const map: Record<string, number> = {};
  (data || []).forEach((r: SkuPrice) => { map[r.sku] = r.price; });
  return map;
}

export async function updateSkuPrice(sku: string, price: number): Promise<void> {
  const { error } = await supabase
    .from('sku_prices')
    .upsert({ sku, price, updated_at: new Date().toISOString() }, { onConflict: 'sku' });
  if (error) throw error;
}

// ============================================
// Sales
// ============================================
export async function fetchSales(
  site?: Warehouse | null,
  channel?: Channel | null,
): Promise<SalesRecord[]> {
  let query = supabase.from('sales').select('*');
  if (site) query = query.eq('site', site);
  if (channel) query = query.eq('channel', channel);
  const { data, error } = await query.order('date', { ascending: false });
  if (error) throw error;
  return (data || []) as SalesRecord[];
}

/** 新增单条销售记录 */
export async function insertSale(record: {
  date: string; site: string; channel: string; sku: string; qty: number; amount: number; creatorRole: string; operatorName: string;
}): Promise<void> {
  const id = `${record.date}-${record.site}-${record.channel}-${record.sku}-${Date.now()}`;
  const { error } = await supabase.from('sales').insert({
    id,
    date: record.date,
    site: record.site,
    channel: record.channel,
    sku: record.sku,
    qty: record.qty,
    amount: record.amount,
    creator_role: record.creatorRole,
    operator_name: record.operatorName,
  });
  if (error) throw error;

  // 扣减对应库存
  const invId = `${record.site}-${record.channel}-${record.sku}`;
  const { data: invRow } = await supabase.from('inventory').select('qty').eq('id', invId).single();
  if (invRow) {
    const newQty = Math.max(0, invRow.qty - record.qty);
    await supabase.from('inventory').update({ qty: newQty }).eq('id', invId);
  }
}

/** 批量导入销售并扣减库存 */
export async function importSalesBatch(
  previewRows: { sku: string; qty: number }[],
  meta: { date: string; site: string; channel: string },
  prices: Record<string, number>,
  role: string,
  operatorName: string,
  inventory: InventoryRecord[],
): Promise<{ count: number; shortfalls: string[]; unmatchedSkus: string[] }> {
  const shortfalls: string[] = [];
  const unmatchedSkus: string[] = [];
  const salesRows: Record<string, unknown>[] = [];

  for (const row of previewRows) {
    const id = `${meta.date}-${meta.site}-${meta.channel}-${row.sku}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const price = prices[row.sku] || DEFAULT_UNIT_PRICE;
    salesRows.push({
      id,
      date: meta.date,
      site: meta.site,
      channel: meta.channel,
      sku: row.sku,
      qty: row.qty,
      amount: row.qty * price,
      creator_role: role,
      operator_name: operatorName,
    });

    // Deduct inventory
    const invId = `${meta.site}-${meta.channel}-${row.sku}`;
    const invRecord = inventory.find((r) => r.id === invId);
    if (!invRecord) {
      unmatchedSkus.push(row.sku);
      continue;
    }
    if (invRecord.qty < row.qty) {
      shortfalls.push(row.sku);
    }
    const newQty = Math.max(0, invRecord.qty - row.qty);
    const { error: invErr } = await supabase.from('inventory').update({ qty: newQty }).eq('id', invId);
    if (invErr) console.error('库存扣减失败', invId, invErr);
  }

  const { error: salesErr } = await supabase.from('sales').insert(salesRows);
  if (salesErr) throw salesErr;

  return { count: previewRows.length, shortfalls, unmatchedSkus };
}

// ============================================
// SKU Catalog
// ============================================

export async function fetchSkuCatalog(): Promise<SkuCatalogItem[]> {
  const { data, error } = await supabase.from('sku_catalog').select('*').order('sku');
  if (error) throw error;
  return (data || []) as SkuCatalogItem[];
}

export async function insertSku(sku: string, name: string): Promise<void> {
  const { error } = await supabase.from('sku_catalog').insert({ sku: sku.trim(), name: name.trim() });
  if (error) throw error;
}

export async function updateSku(sku: string, name: string): Promise<void> {
  const { error } = await supabase.from('sku_catalog').update({ name: name.trim() }).eq('sku', sku);
  if (error) throw error;
}

export async function deleteSku(sku: string): Promise<void> {
  const { error } = await supabase.from('sku_catalog').delete().eq('sku', sku);
  if (error) throw error;
}

export async function importSkuBatch(rows: { sku: string; name: string }[]): Promise<number> {
  const clean = rows
    .map(r => ({ sku: r.sku.trim(), name: r.name.trim() }))
    .filter(r => r.sku && r.name);
  if (clean.length === 0) return 0;
  const { error } = await supabase.from('sku_catalog').upsert(clean, { onConflict: 'sku' });
  if (error) throw error;
  return clean.length;
}

// ============================================
// Inventory
// ============================================
export async function fetchInventory(
  site?: Warehouse | null,
  channel?: Channel | null,
): Promise<InventoryRecord[]> {
  let query = supabase.from('inventory').select('*');
  if (site) query = query.eq('warehouse', site);
  if (channel) query = query.eq('channel', channel);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as InventoryRecord[];
}

/** 批量导入库存：按 SKU 匹配 upsert，已有的更新数量，没有的新增 */
export async function importInventoryBatch(
  rows: { sku: string; name: string; qty: number; arrivedAt?: string }[],
  site: string,
  channel: string,
): Promise<{ updated: number; created: number }> {
  const today = todaySlash();

  // 先删除该站点+渠道下的所有旧库存记录，本次上传完全覆盖
  await supabase
    .from('inventory')
    .delete()
    .eq('warehouse', site)
    .eq('channel', channel);

  // 批量插入新记录
  const newRows: Record<string, unknown>[] = [];
  for (const row of rows) {
    if (!row.sku || row.qty < 0) continue;
    const arrivedAt = row.arrivedAt || today;
    newRows.push({
      id: `${site}-${channel}-${row.sku}`,
      warehouse: site,
      channel,
      sku: row.sku,
      name: row.name || '',
      qty: row.qty,
      arrived_at: arrivedAt,
    });
  }

  if (newRows.length > 0) {
    const { error: insertErr } = await supabase.from('inventory').insert(newRows);
    if (insertErr) throw insertErr;
  }

  return { updated: 0, created: newRows.length };
}

/** 直接更新单条库存数量 */
export async function updateInventoryQty(id: string, qty: number): Promise<void> {
  const { error } = await supabase
    .from('inventory')
    .update({ qty, arrived_at: todaySlash() })
    .eq('id', id);
  if (error) throw error;
}

/** 新增单条库存记录 */
export async function insertInventoryRecord(record: {
  warehouse: string; channel: string; sku: string; name: string; qty: number; arrivedAt?: string;
}): Promise<void> {
  const id = `${record.warehouse}-${record.channel}-${record.sku}`;
  const { error } = await supabase.from('inventory').upsert({
    id,
    warehouse: record.warehouse,
    channel: record.channel,
    sku: record.sku,
    name: record.name,
    qty: record.qty,
    arrived_at: record.arrivedAt || todaySlash(),
  }, { onConflict: 'id' });
  if (error) throw error;
}

// ============================================
// Batches
// ============================================
export async function fetchBatches(): Promise<Batch[]> {
  const { data, error } = await supabase
    .from('batches')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as Batch[];
}

// ============================================
// Tasks
// ============================================
export async function fetchTasks(site?: Warehouse | null): Promise<Task[]> {
  let query = supabase.from('tasks').select('*');
  if (site) query = query.eq('site', site);
  const { data, error } = await query.order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as Task[];
}

/** 推进任务到下一阶段（审批通过） */
export async function advanceTask(
  taskId: string,
  operatorRole: string,
  comment?: string,
): Promise<void> {
  // 1. 获取当前任务
  const { data: task, error: fetchErr } = await supabase
    .from('tasks')
    .select('*')
    .eq('id', taskId)
    .single();
  if (fetchErr || !task) throw fetchErr || new Error('任务不存在');
  if (task.status === '已完成' || task.status === '已驳回') throw new Error('任务已完成或已驳回，无法推进');

  const stagesArr = APPROVAL_TASK_TYPES.includes(task.type as typeof APPROVAL_TASK_TYPES[number])
    ? TASK_STAGES_APPROVAL
    : TASK_STAGES_NORMAL;
  const newStage = Math.min(task.stage + 1, stagesArr.length - 1);
  const nextStageName = stagesArr[newStage];
  const newStatus = newStage === stagesArr.length - 1 ? '已完成' : '进行中';
  const isApproval = stagesArr === TASK_STAGES_APPROVAL;
  const isFinal = newStage === stagesArr.length - 1;

  const logEntry: TaskLog = {
    at: new Date().toISOString().slice(0, 10),
    by: operatorRole,
    text: comment
      ? `${isApproval ? '通过' : '推进'}：${comment}`
      : (isApproval ? '通过审批' : `推进至「${nextStageName}」`),
  };
  const newLog = [...((task.log as TaskLog[]) || []), logEntry];

  // 2. 更新任务
  const { error: updateErr } = await supabase
    .from('tasks')
    .update({ stage: newStage, status: newStatus, log: newLog, updated_at: new Date().toISOString() })
    .eq('id', taskId);
  if (updateErr) throw updateErr;

  // 3. 写入变更日志
  await supabase.from('change_log').insert({
    at: new Date().toISOString(),
    role: operatorRole,
    operator: operatorRole,
    entity: '任务',
    entity_id: taskId,
    action: isApproval ? '审批通过' : '推进任务',
    detail: `${task.title} → ${nextStageName}${comment ? `（备注：${comment}）` : ''}`,
  });

  // 4. 审批任务推进到最终阶段 → 自动生成生产批次
  if (isFinal && isApproval) {
    const batchToday = todaySlash();
    const plannedDates = BATCH_PLANNED_DATE_OFFSETS.map(offset => addDays(batchToday, offset));

    if (task.type === '紧急插单申请' && task.sku && task.qty) {
      const batchId = `B-URGENT-${taskId}`;
      const { data: existing } = await supabase.from('batches').select('id').eq('id', batchId).single();
      if (!existing) {
        // 从库存表查找商品名称
        const { data: invRow } = await supabase.from('inventory').select('name').eq('sku', task.sku).limit(1).single();
        const name = invRow?.name || task.sku;
        await supabase.from('batches').insert({
          id: batchId, sku: task.sku, name, type: '老款', qty: task.qty,
          factory: DEFAULT_FACTORY, current_stage: 0, submitted_at: batchToday, creator_role: '供应链',
          planned_dates: plannedDates, actual_dates: plannedDates.map(() => null),
          split_delivery: false, shipments: [], delay_note: '',
          note: `紧急插单申请审批通过自动生成（关联任务：${task.title}）`, urgent: true,
        });
        await supabase.from('change_log').insert({
          at: new Date().toISOString(), role: operatorRole, operator: operatorRole,
          entity: '批次', entity_id: batchId, action: '紧急插单自动生成批次',
          detail: `${task.sku} 紧急插单审批通过，自动生成批次 ${batchId}，数量 ${task.qty} 件`,
        });
      }
    }

    if (task.type === '新品立项申请' && task.sku && task.qty) {
      const batchId = `B-NEWPROD-${taskId}`;
      const { data: existing } = await supabase.from('batches').select('id').eq('id', batchId).single();
      if (!existing) {
        const name = (task.sku_name as string) || task.sku;
        await supabase.from('batches').insert({
          id: batchId, sku: task.sku, name, type: '新品', qty: task.qty,
          factory: DEFAULT_FACTORY, current_stage: 0, submitted_at: batchToday, creator_role: '供应链',
          planned_dates: plannedDates, actual_dates: plannedDates.map(() => null),
          split_delivery: false, shipments: [], delay_note: '',
          note: `新品立项申请审批通过自动生成（关联任务：${task.title}）`, urgent: false,
        });
        await supabase.from('change_log').insert({
          at: new Date().toISOString(), role: operatorRole, operator: operatorRole,
          entity: '批次', entity_id: batchId, action: '新品立项自动生成批次',
          detail: `${task.sku}(${name}) 新品立项审批通过，自动生成新品批次 ${batchId}`,
        });
      }
    }

    if (task.type === '备货计划审批' && (task.plan_snapshot as Record<string, unknown> | null)) {
      const snapshot = task.plan_snapshot as { month: string; items: { sku: string; name: string; total: number; bySite?: Record<string, number>; adjusted?: boolean }[] };
      const month = snapshot.month;
      const items = snapshot.items;
      for (const item of items) {
        const batchId = `B-${month}-${item.sku}`;
        const { data: existing } = await supabase.from('batches').select('id').eq('id', batchId).single();
        if (existing) continue;
        const siteInfo = item.bySite ? Object.entries(item.bySite).filter(([, q]) => q > 0).map(([s, q]) => `${s} ${q}件`).join('、') : '待分配';
        await supabase.from('batches').insert({
          id: batchId, sku: item.sku, name: item.name || item.sku, type: '老款', qty: item.total,
          factory: DEFAULT_FACTORY, current_stage: 0, submitted_at: batchToday, creator_role: '供应链',
          planned_dates: plannedDates, actual_dates: plannedDates.map(() => null),
          split_delivery: false, shipments: [], delay_note: '',
          note: `${month} 备货计划审批通过自动生成，站点分配意向：${siteInfo}${item.adjusted ? '（数量经供应链调整）' : ''}`,
          urgent: false,
        });
      }
      await supabase.from('change_log').insert({
        at: new Date().toISOString(), role: operatorRole, operator: operatorRole,
        entity: '备货计划', entity_id: '-', action: '审批通过自动生成批次',
        detail: `${month} 备货计划审批通过，共 ${items.length} 个SKU自动生成生产批次`,
      });
    }
  }
}

/** 驳回任务 */
export async function rejectTaskApi(
  taskId: string,
  operatorRole: string,
  reason?: string,
): Promise<void> {
  // 1. 获取当前任务
  const { data: task, error: fetchErr } = await supabase
    .from('tasks')
    .select('*')
    .eq('id', taskId)
    .single();
  if (fetchErr || !task) throw fetchErr || new Error('任务不存在');
  if (task.status === '已完成' || task.status === '已驳回') throw new Error('任务已完成或已驳回，无法再次驳回');

  const logEntry: TaskLog = {
    at: new Date().toISOString().slice(0, 10),
    by: operatorRole,
    text: `驳回${reason ? `：${reason}` : ''}`,
  };
  const newLog = [...((task.log as TaskLog[]) || []), logEntry];

  // 2. 更新任务
  const { error: updateErr } = await supabase
    .from('tasks')
    .update({ status: '已驳回', log: newLog, updated_at: new Date().toISOString() })
    .eq('id', taskId);
  if (updateErr) throw updateErr;

  // 3. 写入变更日志
  await supabase.from('change_log').insert({
    at: new Date().toISOString(),
    role: operatorRole,
    operator: operatorRole,
    entity: '任务',
    entity_id: taskId,
    action: '驳回',
    detail: `${task.title}${reason ? `（原因：${reason}）` : ''}`,
  });
}

/** 重新提交已驳回的任务 */
export async function reopenTask(
  taskId: string,
  operatorRole: string,
  resetStage: number,
): Promise<void> {
  const { data: task, error: fetchErr } = await supabase
    .from('tasks')
    .select('*')
    .eq('id', taskId)
    .single();
  if (fetchErr || !task) throw fetchErr || new Error('任务不存在');

  const logEntry: TaskLog = {
    at: new Date().toISOString().slice(0, 10),
    by: operatorRole,
    text: '重新提交',
  };
  const newLog = [...((task.log as TaskLog[]) || []), logEntry];

  const { error: updateErr } = await supabase
    .from('tasks')
    .update({
      stage: resetStage,
      status: resetStage === 0 ? '待处理' : '进行中',
      log: newLog,
      updated_at: new Date().toISOString(),
    })
    .eq('id', taskId);
  if (updateErr) throw updateErr;

  await supabase.from('change_log').insert({
    at: new Date().toISOString(),
    role: operatorRole,
    operator: operatorRole,
    entity: '任务',
    entity_id: taskId,
    action: '重新提交',
    detail: task.title,
  });
}

/** 创建新任务/申请 */
export async function createTask(params: {
  title: string;
  department: string;
  assignee: string;
  site: Warehouse | null;
  dueDate?: string;
  type: string;
  creatorRole: string;
  sku?: string | null;
  qty?: number | null;
  skuName?: string | null;
}): Promise<string> {
  const id = `T-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const dueDays = APPROVAL_TYPE_DUE_DAYS[params.type] ?? APPROVAL_DEFAULT_DUE_DAYS;
  const d = new Date(); d.setDate(d.getDate() + dueDays);
  const defaultDue = d.toISOString().slice(0, 10);
  const { error } = await supabase.from('tasks').insert({
    id,
    title: params.title,
    department: params.department,
    assignee: params.assignee,
    site: params.site,
    due_date: params.dueDate || defaultDue,
    type: params.type,
    stage: 0,
    status: APPROVAL_TASK_TYPES.includes(params.type as typeof APPROVAL_TASK_TYPES[number]) ? '进行中' : '待处理',
    creator_role: params.creatorRole,
    sku: params.sku || null,
    qty: params.qty || null,
    sku_name: params.skuName || null,
    log: [{ at: new Date().toISOString().slice(0, 10), by: params.creatorRole, text: '提交申请' }],
  });
  if (error) throw error;

  await supabase.from('change_log').insert({
    at: new Date().toISOString(),
    role: params.creatorRole,
    operator: params.creatorRole,
    entity: '任务',
    entity_id: id,
    action: '提交',
    detail: `${params.title}（${params.type}）`,
  });

  return id;
}

// ============================================
// New Product Projects
// ============================================
export async function fetchNewProductProjects(): Promise<NewProductProject[]> {
  const { data, error } = await supabase
    .from('new_product_projects')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as NewProductProject[];
}

/** 创建新品孵化项目（仅管理员） */
export async function createNewProductProject(params: {
  sku: string;
  name: string;
  developReason: string;
  creatorRole: string;
}): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const id = `NP-${Date.now()}`;

  // 计算各阶段计划日期
  const plannedDates: string[] = [];
  let cursor = today;
  NEW_PRODUCT_STAGE_DAYS.forEach((d) => {
    plannedDates.push(cursor);
    if (d) {
      const dt = new Date(cursor);
      dt.setDate(dt.getDate() + d);
      cursor = dt.toISOString().slice(0, 10);
    }
  });

  const stageData: Record<string, unknown> = {
    0: { developReason: params.developReason.trim(), submittedBy: params.creatorRole, submittedAt: today },
  };

  const { error } = await supabase.from('new_product_projects').insert({
    id,
    sku: params.sku.trim(),
    name: params.name.trim(),
    qty: DEFAULT_BATCH_QTY,
    current_stage: 1,
    status: '进行中',
    created_at_date: today,
    creator_role: params.creatorRole,
    stage_entered_at: today,
    planned_dates: plannedDates,
    stage_data: stageData,
  });
  if (error) throw error;

  await supabase.from('change_log').insert({
    at: new Date().toISOString(),
    role: params.creatorRole,
    operator: params.creatorRole,
    entity: '新品孵化',
    entity_id: id,
    action: '选款立项',
    detail: `新增新品孵化项目：${params.sku.trim()}(${params.name.trim()})，开发理由：${params.developReason.trim()}`,
  });
}

/** 推进新品孵化项目到下一阶段 */
export async function advanceNewProductStage(
  projectId: string,
  stageData: Record<string, unknown>,
  operatorRole: string,
): Promise<void> {
  const { data: project, error: fetchErr } = await supabase
    .from('new_product_projects')
    .select('*')
    .eq('id', projectId)
    .single();
  if (fetchErr || !project) throw fetchErr || new Error('项目不存在');
  if (project.status !== '进行中') throw new Error('项目非进行中状态');
  if (project.current_stage >= NEW_PRODUCT_STAGES.length - 1) throw new Error('项目已处于最终阶段，无法继续推进');

  const today = new Date().toISOString().slice(0, 10);
  const nextStage = project.current_stage + 1;
  const isFinal = nextStage >= NEW_PRODUCT_STAGES.length - 1;

  const enrichedData = { ...stageData, submittedBy: operatorRole, submittedAt: today };
  const newStageData = { ...(project.stage_data as Record<string, unknown>), [project.current_stage]: enrichedData };

  const { error: updateErr } = await supabase
    .from('new_product_projects')
    .update({
      current_stage: nextStage,
      stage_entered_at: today,
      stage_data: newStageData,
      status: isFinal ? '已完成' : '进行中',
      updated_at: new Date().toISOString(),
    })
    .eq('id', projectId);
  if (updateErr) throw updateErr;

  const stageName = NEW_PRODUCT_STAGES[project.current_stage];
  const nextStageName = NEW_PRODUCT_STAGES[nextStage];
  await supabase.from('change_log').insert({
    at: new Date().toISOString(),
    role: operatorRole,
    operator: operatorRole,
    entity: '新品孵化',
    entity_id: projectId,
    action: '推进阶段',
    detail: `${project.sku}(${project.name}) 「${stageName}」完成，进入「${nextStageName}」`,
  });

  // 最后阶段完成后自动生成"新品"类型生产批次
  if (isFinal) {
    const batchId = `B-NPPROJECT-${projectId}`;
    const { data: existingBatch } = await supabase.from('batches').select('id').eq('id', batchId).single();
    if (!existingBatch) {
      const batchToday = today;
      const plannedDates = BATCH_PLANNED_DATE_OFFSETS.map(offset => addDays(batchToday, offset));
      await supabase.from('batches').insert({
        id: batchId,
        sku: project.sku,
        name: project.name,
        type: '新品',
        qty: project.qty || DEFAULT_BATCH_QTY,
        factory: DEFAULT_FACTORY,
        current_stage: 0,
        submitted_at: batchToday,
        creator_role: '供应链',
        planned_dates: plannedDates,
        actual_dates: plannedDates.map(() => null),
        split_delivery: false,
        shipments: [],
        delay_note: '',
        note: `新品孵化通过打板确认，自动生成首批生产批次（项目：${projectId}）`,
        urgent: false,
      });
      await supabase.from('change_log').insert({
        at: new Date().toISOString(),
        role: operatorRole,
        operator: operatorRole,
        entity: '批次',
        entity_id: batchId,
        action: '新品孵化自动生成批次',
        detail: `新品孵化项目 ${project.sku}(${project.name}) 打板通过，自动生成新品批次 ${batchId}`,
      });
    }
  }
}

/** 放弃新品孵化项目（仅关隘阶段可操作） */
export async function abandonNewProductProject(
  projectId: string,
  reason: string,
  stageData: Record<string, unknown>,
  operatorRole: string,
): Promise<void> {
  const { data: project, error: fetchErr } = await supabase
    .from('new_product_projects')
    .select('*')
    .eq('id', projectId)
    .single();
  if (fetchErr || !project) throw fetchErr || new Error('项目不存在');
  if (project.status !== '进行中') throw new Error('项目非进行中状态');
  if (!NEW_PRODUCT_GATE_STAGES.includes(project.current_stage)) throw new Error('当前阶段不允许放弃，仅关隘阶段（种草测试、财务测算）可操作');

  const today = new Date().toISOString().slice(0, 10);
  const enrichedData = { ...stageData, note: reason, submittedBy: operatorRole, submittedAt: today };
  const newStageData = { ...(project.stage_data as Record<string, unknown>), [project.current_stage]: enrichedData };

  const { error: updateErr } = await supabase
    .from('new_product_projects')
    .update({
      status: '已放弃',
      abandoned_at: today,
      abandon_reason: reason,
      stage_data: newStageData,
      updated_at: new Date().toISOString(),
    })
    .eq('id', projectId);
  if (updateErr) throw updateErr;

  const stageName = NEW_PRODUCT_STAGES[project.current_stage];
  await supabase.from('change_log').insert({
    at: new Date().toISOString(),
    role: operatorRole,
    operator: operatorRole,
    entity: '新品孵化',
    entity_id: projectId,
    action: '放弃项目',
    detail: `${project.sku}(${project.name}) 在「${stageName}」阶段决定放弃：${reason}`,
  });
}

// ============================================
// Monthly Stocking
// ============================================
export async function fetchMonthlyStockingSubmissions(): Promise<MonthlyStockingSubmission[]> {
  const { data, error } = await supabase.from('monthly_stocking_submissions').select('*');
  if (error) throw error;
  return (data || []) as MonthlyStockingSubmission[];
}

// ============================================
// Change Log
// ============================================
export async function fetchChangeLog(): Promise<ChangeLogEntry[]> {
  const { data, error } = await supabase
    .from('change_log')
    .select('*')
    .order('at', { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data || []) as ChangeLogEntry[];
}

// ============================================
// Account Management (管理员功能)
// ============================================
export async function fetchUserProfiles(): Promise<UserProfile[]> {
  const { data, error } = await supabase
    .from('user_profiles')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []) as UserProfile[];
}

/** 通过 RPC 调用 Supabase 管理 API 删除用户 */
export async function deleteAccount(userId: string): Promise<{ success: boolean; error?: string }> {
  // 先删除 user_profile，再通过 rpc 删除 auth user
  const { error: profileErr } = await supabase.from('user_profiles').delete().eq('id', userId);
  if (profileErr) return { success: false, error: profileErr.message };

  // 调用 Edge Function 或 rpc 删除 auth.users（需要 service_role）
  const { error: authErr } = await supabase.rpc('admin_delete_user', { user_id: userId });
  if (authErr) return { success: false, error: authErr.message };

  return { success: true };
}

/** 通过 RPC 创建新账号 */
export async function createAccount(params: {
  email: string;
  password: string;
  role: UserRole;
  site: Warehouse | null;
  channel: Channel | null;
  displayName: string;
}): Promise<{ success: boolean; error?: string }> {
  const { error } = await supabase.rpc('admin_create_user', {
    p_email: params.email,
    p_password: params.password,
    p_role: params.role,
    p_site: params.site,
    p_channel: params.channel,
    p_display_name: params.displayName,
  });
  if (error) return { success: false, error: error.message };
  return { success: true };
}

/** 重置账号密码 */
export async function resetAccountPassword(
  adminUserId: string,
  userId: string,
  newPassword: string,
): Promise<{ success: boolean; error?: string }> {
  const { error } = await supabase.rpc('admin_reset_password', {
    user_id: userId,
    new_password: newPassword,
  });
  if (error) return { success: false, error: error.message };
  return { success: true };
}

// ============================================
// Realtime Subscriptions
// ============================================
export function subscribeToBatches(callback: (payload: unknown) => void) {
  return supabase
    .channel('batches-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'batches' }, callback)
    .subscribe();
}

export function subscribeToTasks(callback: (payload: unknown) => void) {
  return supabase
    .channel('tasks-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, callback)
    .subscribe();
}

export function subscribeToInventory(callback: (payload: unknown) => void) {
  return supabase
    .channel('inventory-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory' }, callback)
    .subscribe();
}
