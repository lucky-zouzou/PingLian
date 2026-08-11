import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import type {
  SalesRecord, InventoryRecord, SkuCatalogItem, Batch, Task,
  NewProductProject, MonthlyStockingSubmission,
  ChangeLogEntry,
} from '../types/database';

// ---- Generic hook factory ----
function useSupabaseQuery<T>(tableName: string, queryBuilder?: () => Promise<{ data: T[] | null; error: Error | null }>) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 用 ref 保持最新的 queryBuilder，避免 stale closure
  const queryBuilderRef = useRef(queryBuilder);
  queryBuilderRef.current = queryBuilder;

  const fetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let result;
      if (queryBuilderRef.current) {
        result = await queryBuilderRef.current();
      } else {
        result = await supabase.from(tableName).select('*');
      }
      if (result.error) throw result.error;
      setData((result.data || []) as T[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, [tableName]);

  useEffect(() => { fetch(); }, [fetch]);

  return { data, setData, loading, error, refetch: fetch };
}

// ---- Sales ----
export function useSales(site?: string | null, channel?: string | null) {
  return useSupabaseQuery<SalesRecord>('sales', async () => {
    let query = supabase.from('sales').select('*');
    if (site) query = query.eq('site', site);
    if (channel) query = query.eq('channel', channel);
    return query.order('date', { ascending: false }).limit(500);
  });
}

// ---- Inventory ----
export function useInventory(site?: string | null, channel?: string | null) {
  return useSupabaseQuery<InventoryRecord>('inventory', async () => {
    let query = supabase.from('inventory').select('*');
    if (site) query = query.eq('warehouse', site);
    if (channel) query = query.eq('channel', channel);
    return query.order('sku');
  });
}

/** 获取全量库存（用于销售录入时的 SKU 建议和批量导入扣减） */
export function useInventoryForSales() {
  return useSupabaseQuery<InventoryRecord>('inventory', async () =>
    supabase.from('inventory').select('*').order('sku')
  );
}

// ---- SKU Catalog ----
export function useSkuCatalog() {
  return useSupabaseQuery<SkuCatalogItem>('sku_catalog', async () =>
    supabase.from('sku_catalog').select('*').order('sku')
  );
}

// ---- Batches ----
export function useBatches() {
  return useSupabaseQuery<Batch>('batches', async () =>
    supabase.from('batches').select('*').order('created_at', { ascending: false })
  );
}

// ---- Tasks ----
export function useTasks(site?: string | null) {
  return useSupabaseQuery<Task>('tasks', async () => {
    let query = supabase.from('tasks').select('*');
    if (site) query = query.eq('site', site);
    return query.order('created_at', { ascending: false });
  });
}

// ---- New Product Projects ----
export function useNewProductProjects() {
  return useSupabaseQuery<NewProductProject>('new_product_projects', async () =>
    supabase.from('new_product_projects').select('*').order('created_at', { ascending: false })
  );
}

// ---- Monthly Stocking ----
export function useMonthlyStocking() {
  return useSupabaseQuery<MonthlyStockingSubmission>('monthly_stocking_submissions');
}

// ---- Change Log ----
export function useChangeLog() {
  return useSupabaseQuery<ChangeLogEntry>('change_log', async () =>
    supabase.from('change_log').select('*').order('at', { ascending: false }).limit(500)
  );
}

// ---- SKU Prices ----
export function useSkuPrices() {
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetch = async () => {
      setLoading(true);
      const { data, error } = await supabase.from('sku_prices').select('*');
      if (!error && data) {
        const map: Record<string, number> = {};
        data.forEach((r: { sku: string; price: number }) => { map[r.sku] = r.price; });
        setPrices(map);
      }
      setLoading(false);
    };
    fetch();
  }, []);

  const updatePrice = useCallback(async (sku: string, price: number) => {
    const { error } = await supabase
      .from('sku_prices')
      .upsert({ sku, price, updated_at: new Date().toISOString() }, { onConflict: 'sku' });
    if (!error) {
      setPrices(prev => ({ ...prev, [sku]: price }));
    }
    return error;
  }, []);

  return { prices, loading, updatePrice };
}
