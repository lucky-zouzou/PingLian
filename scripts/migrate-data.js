/**
 * 数据迁移脚本：从 localhost localStorage 导出的 JSON → Supabase
 *
 * 使用方式:
 *   1. 打开原 HTML 文件，点击侧边栏「修改日志」→「导出全量数据备份」，下载 JSON
 *   2. 将 JSON 文件放到 scripts/backup.json
 *   3. 设置环境变量 SUPABASE_URL 和 SUPABASE_SERVICE_ROLE_KEY
 *   4. 运行: node scripts/migrate-data.js
 */

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://xxxxxxxxxxxx.supabase.co';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'your-service-role-key';
const BACKUP_FILE = process.env.BACKUP_FILE || './scripts/backup.json';

async function main() {
  // 读取备份文件
  const fs = await import('fs');
  let backup;

  try {
    const raw = fs.readFileSync(BACKUP_FILE, 'utf-8');
    backup = JSON.parse(raw);
    console.log(`✅ 读取备份文件成功，包含 ${Object.keys(backup).length} 个数据键\n`);
  } catch (e) {
    console.log(`❌ 无法读取备份文件: ${BACKUP_FILE}`);
    console.log('请先通过原应用的「导出全量数据备份」功能导出 JSON 文件\n');
    process.exit(1);
  }

  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    'apikey': SUPABASE_SERVICE_ROLE_KEY,
    'Prefer': 'resolution=merge-duplicates',
  };

  let totalInserted = 0;

  // ---- SKU 价格 ----
  if (backup.skuPrices && Object.keys(backup.skuPrices).length > 0) {
    const rows = Object.entries(backup.skuPrices).map(([sku, price]) => ({ sku, price }));
    await postBatch('/rest/v1/sku_prices', rows, headers);
    console.log(`  sku_prices: ${rows.length} 条`);
    totalInserted += rows.length;
  }

  // ---- 销售数据 ----
  if (backup.sales && backup.sales.length > 0) {
    await postBatch('/rest/v1/sales', backup.sales, headers);
    console.log(`  sales: ${backup.sales.length} 条`);
    totalInserted += backup.sales.length;
  }

  // ---- 库存 ----
  if (backup.inventory && backup.inventory.length > 0) {
    await postBatch('/rest/v1/inventory', backup.inventory, headers);
    console.log(`  inventory: ${backup.inventory.length} 条`);
    totalInserted += backup.inventory.length;
  }

  // ---- 生产批次 ----
  if (backup.batches && backup.batches.length > 0) {
    const mapped = backup.batches.map((b: Record<string, unknown>) => ({
      ...b,
      current_stage: b.currentStage,
      ship_departed_at: b.shipDepartedAt,
      eta_at: b.etaAt,
      sea_freight_sub_stage: b.seaFreightSubStage,
      estimated_warehouse_at: b.estimatedWarehouseAt,
      shipping_order_no: b.shippingOrderNo,
      planned_dates: b.plannedDates,
      actual_dates: b.actualDates,
      confirmed_qty: b.confirmedQty,
      split_delivery: b.splitDelivery,
      ship_sub_stage: b.shipSubStage,
      ship_sub_stage_entered_at: b.shipSubStageEnteredAt,
      proposed_qty: b.proposedQty,
      proposed_allocations: b.proposedAllocations,
      proposed_by: b.proposedBy,
      proposed_at: b.proposedAt,
      site_confirmations: b.siteConfirmations,
      delay_note: b.delayNote || '',
      delay_note_by: b.delayNoteBy,
      delay_note_at: b.delayNoteAt,
    }));
    await postBatch('/rest/v1/batches', mapped, headers);
    console.log(`  batches: ${mapped.length} 条`);
    totalInserted += mapped.length;
  }

  // ---- 任务 ----
  if (backup.tasks && backup.tasks.length > 0) {
    const mapped = backup.tasks.map((t: Record<string, unknown>) => ({
      ...t,
      due_date: t.dueDate,
      creator_role: t.creatorRole,
      created_at_date: t.createdAt,
      is_stocking_plan_task: t.isStockingPlanTask,
      plan_snapshot: t.planSnapshot,
    }));
    await postBatch('/rest/v1/tasks', mapped, headers);
    console.log(`  tasks: ${mapped.length} 条`);
    totalInserted += mapped.length;
  }

  // ---- 新品孵化项目 ----
  if (backup.newProductProjects && backup.newProductProjects.length > 0) {
    const mapped = backup.newProductProjects.map((p: Record<string, unknown>) => ({
      ...p,
      current_stage: p.currentStage,
      created_at_date: p.createdAt,
      creator_role: p.creatorRole,
      stage_entered_at: p.stageEnteredAt,
      planned_dates: p.plannedDates,
      stage_data: p.stageData,
      abandoned_at: p.abandonedAt,
      abandon_reason: p.abandonReason,
    }));
    await postBatch('/rest/v1/new_product_projects', mapped, headers);
    console.log(`  new_product_projects: ${mapped.length} 条`);
    totalInserted += mapped.length;
  }

  // ---- 月度备货 ----
  if (backup.monthlyStockingSubmissions && backup.monthlyStockingSubmissions.length > 0) {
    await postBatch('/rest/v1/monthly_stocking_submissions', backup.monthlyStockingSubmissions, headers);
    console.log(`  monthly_stocking_submissions: ${backup.monthlyStockingSubmissions.length} 条`);
    totalInserted += backup.monthlyStockingSubmissions.length;
  }

  // ---- 修改日志 ----
  if (backup.changeLog && backup.changeLog.length > 0) {
    await postBatch('/rest/v1/change_log', backup.changeLog, headers);
    console.log(`  change_log: ${backup.changeLog.length} 条`);
    totalInserted += backup.changeLog.length;
  }

  console.log(`\n🎉 迁移完成！共导入 ${totalInserted} 条数据。`);
}

async function postBatch(url: string, rows: Record<string, unknown>[], headers: Record<string, string>) {
  // Split into chunks of 100 to avoid request size limits
  const chunkSize = 100;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const response = await fetch(`${SUPABASE_URL}${url}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(chunk),
    });
    if (!response.ok) {
      const error = await response.text();
      console.log(`  ⚠ 导入 ${url} 第 ${i}-${i + chunk.length} 行失败: ${error}`);
    }
  }
}

main().catch(console.error);
