import { supabase } from './supabase';
import type {
  Batch, SalesRecord, InventoryRecord, Task, SkuPrice,
  MonthlyStockingSubmission, NewProductProject, ChangeLogEntry,
  UserProfile,
  Warehouse, Channel, UserRole,
} from '../types/database';

// ============================================
// Door Password
// ============================================
export async function verifyDoorPassword(password: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('app_config')
    .select('value')
    .eq('key', 'door_password')
    .single();
  if (error || !data) return false;
  return data.value === password;
}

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
  date: string; site: string; channel: string; sku: string; qty: number; amount: number; creatorRole: string;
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
  });
  if (error) throw error;
}

/** 批量导入销售并扣减库存 */
export async function importSalesBatch(
  previewRows: { sku: string; qty: number }[],
  meta: { date: string; site: string; channel: string },
  prices: Record<string, number>,
  role: string,
  inventory: InventoryRecord[],
): Promise<{ count: number; shortfalls: string[]; unmatchedSkus: string[] }> {
  const shortfalls: string[] = [];
  const unmatchedSkus: string[] = [];
  const salesRows: Record<string, unknown>[] = [];

  for (const row of previewRows) {
    const id = `${meta.date}-${meta.site}-${meta.channel}-${row.sku}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const price = prices[row.sku] || 95;
    salesRows.push({
      id,
      date: meta.date,
      site: meta.site,
      channel: meta.channel,
      sku: row.sku,
      qty: row.qty,
      amount: row.qty * price,
      creator_role: role,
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
  const { error } = await supabase.rpc('admin_reset_password_v2', {
    p_admin_id: adminUserId,
    p_user_id: userId,
    p_new_password: newPassword,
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
