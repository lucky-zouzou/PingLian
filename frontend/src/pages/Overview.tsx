import React, { useMemo } from 'react';
import { TrendingUp, Package, AlertTriangle, ChevronRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSales, useInventory, useBatches, useTasks } from '../hooks/useData';
import { BATCH_STAGES, SELLTHROUGH_ALERT_DAYS, AGING_OVERDUE_DAYS, AGING_WARN_DAYS } from '../lib/constants';
import { todayStr } from '../lib/utils';
import { Badge } from '../components/Badge';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { isDelayed, getStageSLA } from '../components/batches/BatchComponents';
import type { Batch } from '../types/database';

const fmt = (n: number) => n.toLocaleString();

// ---- 管线阶段分组 ----
const PIPELINE_BUCKETS = [
  { key: 'submitted', label: '已提交待处理', desc: '计划已提交，等待供应链确认',
    match: (b: Batch) => (b.current_stage ?? 0) === 0,
    bg: '#f8fafc', border: '#e2e8f0', text: '#334155' },
  { key: 'confirmed', label: '工厂待生产', desc: '供应链已确认，等待工厂排产',
    match: (b: Batch) => (b.current_stage ?? 0) === 1,
    bg: '#fffbeb', border: '#fcd34d', text: '#92400e' },
  { key: 'producing', label: '工厂生产中', desc: '工厂正在生产制作',
    match: (b: Batch) => (b.current_stage ?? 0) === 2,
    bg: '#f0f9ff', border: '#bae6fd', text: '#075985' },
  { key: 'handoff', label: '交付确认', desc: '运营核实发货数量与站点分配',
    match: (b: Batch) => (b.current_stage ?? 0) === 3,
    bg: '#f5f3ff', border: '#c4b5fd', text: '#5b21b6' },
  { key: 'shipping', label: '海运运输', desc: '货物海运在途',
    match: (b: Batch) => (b.current_stage ?? 0) === 4,
    bg: '#ecfeff', border: '#67e8f9', text: '#155e75' },
  { key: 'warehouse', label: '已入库/上架', desc: '已到仓或已上架',
    match: (b: Batch) => (b.current_stage ?? 0) >= 5 && (b.current_stage ?? 0) < 7,
    bg: '#f0fdf4', border: '#86efac', text: '#166534' },
  { key: 'selling', label: '正式售卖', desc: '已上架正在销售',
    match: (b: Batch) => (b.current_stage ?? 0) >= 7,
    bg: '#f0fdf4', border: '#22c55e', text: '#166534' },
];

// ---- 销售异常检测 ----
interface SalesAnomaly {
  site: string; todayQty: number; recentAvg: number; anomaly: 'drop' | 'surge' | null;
}
function detectSalesAnomalies(sales: { site: string; date: string; qty: number }[]): SalesAnomaly[] {
  const today = todayStr();
  const sites = [...new Set(sales.map(r => r.site))];
  return sites.map(site => {
    const siteSales = sales.filter(r => r.site === site);
    const todayQty = siteSales.filter(r => r.date === today).reduce((a, r) => a + r.qty, 0);
    const pastSales = siteSales.filter(r => r.date !== today);
    const dates = [...new Set(pastSales.map(r => r.date))].sort().slice(-7);
    if (dates.length === 0) return { site, todayQty, recentAvg: 0, anomaly: null };
    const totalRecent = pastSales.filter(r => dates.includes(r.date)).reduce((a, r) => a + r.qty, 0);
    const recentAvg = totalRecent / dates.length;
    if (recentAvg === 0) return { site, todayQty, recentAvg, anomaly: null };
    const ratio = todayQty / recentAvg;
    const anomaly = ratio < 0.3 ? 'drop' as const : ratio > 2.5 ? 'surge' as const : null;
    return { site, todayQty, recentAvg, anomaly };
  });
}

// ---- StatCard ----
function StatCard({ label, value, sub, tone, icon: Icon }: {
  label: string; value: string; sub?: string; tone?: 'red' | 'emerald';
  icon: React.ComponentType<{ size?: number; color?: string }>;
}) {
  const bg = tone === 'red' ? '#fef2f2' : tone === 'emerald' ? '#f0fdf4' : '#fff';
  const border = tone === 'red' ? '#fecaca' : tone === 'emerald' ? '#86efac' : '#e2e8f0';
  const color = tone === 'red' ? '#dc2626' : tone === 'emerald' ? '#166534' : '#1e293b';
  return (
    <div style={{ padding: '20px', background: bg, border: `1px solid ${border}`, borderRadius: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <div style={{ fontSize: 12, color: '#94a3b8' }}>{label}</div>
        <Icon size={18} color={tone === 'red' ? '#ef4444' : tone === 'emerald' ? '#22c55e' : '#94a3b8'} />
      </div>
      <div style={{ fontSize: 26, fontWeight: 800, color, lineHeight: 1.2 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

// ============================================
export function OverviewPage() {
  const { isAdmin, role, site, channel, siteScoped } = useAuth();
  const { data: sales, loading: sLoading } = useSales(siteScoped ? site : null, siteScoped ? channel : null);
  const { data: inventory } = useInventory(siteScoped ? site : null, siteScoped ? channel : null);
  const { data: batches } = useBatches();
  const { data: tasks } = useTasks();

  const today = todayStr();

  // ---- 今日销售 ----
  const todaySales = useMemo(() => sales.filter(r => r.date === today), [sales, today]);
  const todayQty = todaySales.reduce((a, r) => a + r.qty, 0);
  const todayAmount = todaySales.reduce((a, r) => a + r.amount, 0);

  // ---- 库存总量 ----
  const totalInventory = useMemo(() => inventory.reduce((a, r) => a + r.qty, 0), [inventory]);

  // ---- 库龄分析 ----
  const agingRows = useMemo(() => inventory.map(r => {
    if (!r.arrived_at) return { ...r, age: 0, status: '健康' as const };
    const age = Math.floor((new Date(today).getTime() - new Date(r.arrived_at).getTime()) / 86400000);
    const status = age >= AGING_OVERDUE_DAYS ? '超期' as const : age >= AGING_WARN_DAYS ? '预警' as const : '健康' as const;
    return { ...r, age, status };
  }), [inventory, today]);

  const overdueCount = agingRows.filter(r => r.status === '超期').length;
  const warnCount = agingRows.filter(r => r.status === '预警').length;

  // ---- 可售天数 ----
  const salesWindowDays = useMemo(() => new Set(sales.map(r => r.date)).size || 21, [sales]);
  const skuDailyAvgSales = useMemo(() => {
    const map = new Map<string, number>();
    const totals = new Map<string, number>();
    sales.forEach(r => { totals.set(r.sku, (totals.get(r.sku) || 0) + r.qty); });
    totals.forEach((total, sku) => map.set(sku, total / salesWindowDays));
    return map;
  }, [sales, salesWindowDays]);

  const lowStockDaysCount = useMemo(() => {
    const skuQty = new Map<string, number>();
    inventory.forEach(r => { skuQty.set(r.sku, (skuQty.get(r.sku) || 0) + r.qty); });
    let count = 0;
    skuQty.forEach((qty, sku) => {
      const avgDaily = skuDailyAvgSales.get(sku) || 0;
      if (avgDaily > 0 && qty / avgDaily < SELLTHROUGH_ALERT_DAYS) count++;
    });
    return count;
  }, [inventory, skuDailyAvgSales]);

  // ---- 批次延误 ----
  const delayedBatches = useMemo(() => batches.filter(b => isDelayed(b)), [batches]);
  const approachingBatches = useMemo(() => batches.filter(b => {
    if (delayedBatches.some(d => d.id === b.id)) return false;
    return getStageSLA(b)?.approaching ?? false;
  }), [batches, delayedBatches]);

  const seriousDelayed = useMemo(() => delayedBatches.filter(b => {
    const sla = getStageSLA(b);
    return sla && sla.remaining < -sla.targetDays;
  }), [delayedBatches]);

  // ---- 逾期任务 ----
  const overdueTasks = useMemo(() => tasks.filter(t => {
    if (t.status === '已完成' || t.status === '已驳回') return false;
    if (!t.due_date) return false;
    return new Date(t.due_date) < new Date(today);
  }), [tasks, today]);

  // ---- 销售异常 ----
  const salesAnomalies = useMemo(() => {
    if (siteScoped) return [];
    return detectSalesAnomalies(sales).filter(r => r.anomaly);
  }, [sales, siteScoped]);

  // ---- 管线概览 ----
  const pipelineOverview = useMemo(() => {
    return PIPELINE_BUCKETS.map(bucket => {
      const rows = batches.filter(bucket.match);
      const qty = rows.reduce((a, b) => a + b.qty, 0);
      const overdue = rows.filter(b => delayedBatches.some(d => d.id === b.id)).length;
      return { ...bucket, count: rows.length, qty, overdue };
    });
  }, [batches, delayedBatches]);

  const incompleteCount = useMemo(() =>
    batches.filter(b => (b.current_stage ?? 0) < BATCH_STAGES.length - 1).length,
  [batches]);

  // ---- 预警汇总 ----
  const alertTotal = overdueCount + delayedBatches.length + overdueTasks.length + lowStockDaysCount;

  if (sLoading) return <LoadingSpinner />;

  return (
    <div>
      {/* 标题 */}
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>
          控制台总览 · {today}{siteScoped ? ` · ${site}站` : ''}
        </h1>
        <p style={{ fontSize: 13, color: '#64748b', margin: '4px 0 0' }}>
          {siteScoped
            ? `当前查看【${site}】站点数据，其他站点数据不可见`
            : '运营 · 供应链 · 工厂 三方同步的实时经营状况（全部站点汇总）'}
        </p>
      </div>

      {/* KPI 统计卡片 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 14, marginBottom: 20 }}>
        <StatCard label="今日销量" value={`${fmt(todayQty)}`} sub="件" icon={TrendingUp} />
        <StatCard label="今日销售额" value={`¥${fmt(todayAmount)}`} icon={TrendingUp} />
        <StatCard label="全渠道库存" value={fmt(totalInventory)}
          sub={siteScoped ? `件，${site}站` : '件，五个海外仓合计'} icon={Package} />
        <StatCard label="待关注预警" value={fmt(alertTotal)}
          tone={alertTotal > 0 ? 'red' : 'emerald'} icon={AlertTriangle} />
      </div>

      {/* 核心监测 3 列面板 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14, marginBottom: 20 }}>
        {/* 销售监测 */}
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#475569', marginBottom: 12 }}>销售监测</div>
          <div style={{ fontSize: 13, color: '#475569', lineHeight: 1.8 }}>
            <div>今日销量 <span style={{ fontWeight: 700 }}>{fmt(todayQty)}</span> 件</div>
            <div style={{ color: '#94a3b8' }}>今日销售额 ¥{fmt(todayAmount)}</div>
          </div>
          {salesAnomalies.length === 0 ? (
            <div style={{ fontSize: 12, color: '#16a34a', marginTop: 8 }}>近期销量波动正常</div>
          ) : (
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {salesAnomalies.map(r => (
                <div key={r.site} style={{
                  fontSize: 12, padding: '4px 8px', borderRadius: 4,
                  background: r.anomaly === 'drop' ? '#fef2f2' : '#fffbeb',
                  color: r.anomaly === 'drop' ? '#dc2626' : '#b45309',
                }}>
                  {r.site}：今日 {fmt(r.todayQty)} 件 vs 近7天日均 {r.recentAvg.toFixed(0)} 件，{r.anomaly === 'drop' ? '骤降' : '骤增'}异常
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 库存监测 */}
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#475569', marginBottom: 12 }}>库存监测</div>
          <div style={{ fontSize: 13, color: '#475569', lineHeight: 1.8 }}>
            <div>全渠道库存 <span style={{ fontWeight: 700 }}>{fmt(totalInventory)}</span> 件</div>
            <div style={{ color: '#94a3b8' }}>超期 <span style={{ color: '#dc2626', fontWeight: 600 }}>{overdueCount}</span> 项 · 预警 <span style={{ color: '#b45309', fontWeight: 600 }}>{warnCount}</span> 项</div>
          </div>
          {!siteScoped && (
            <div style={{
              marginTop: 8, fontSize: 12, padding: '4px 8px', borderRadius: 4,
              background: lowStockDaysCount > 0 ? '#fef2f2' : '#f0fdf4',
              color: lowStockDaysCount > 0 ? '#dc2626' : '#16a34a',
            }}>
              可售天数不足 {SELLTHROUGH_ALERT_DAYS} 天的 SKU：{lowStockDaysCount} 个
            </div>
          )}
        </div>

        {/* 生产监测 */}
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#475569', marginBottom: 12 }}>生产监测</div>
          <div style={{ fontSize: 13, color: '#475569', lineHeight: 1.8 }}>
            <div>延误批次 <span style={{ fontWeight: 700, color: '#dc2626' }}>{delayedBatches.length}</span> · 临近超时 <span style={{ fontWeight: 700, color: '#b45309' }}>{approachingBatches.length}</span></div>
            <div style={{ color: '#94a3b8' }}>未完成订单 {incompleteCount} 笔</div>
          </div>
          {seriousDelayed.length > 0 && (
            <div style={{
              marginTop: 8, fontSize: 12, padding: '4px 8px', borderRadius: 4,
              background: '#fef2f2', color: '#dc2626',
            }}>
              其中 {seriousDelayed.length} 笔已严重延误，请优先处理
            </div>
          )}
        </div>
      </div>

      {/* 生产管线概览 */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#1e293b' }}>生产交付全局看板 <span style={{ fontWeight: 400, color: '#94a3b8', fontSize: 13 }}>· 全部订单状态一览</span></div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 12, padding: '6px 12px', borderRadius: 8, background: '#eef2ff', border: '1px solid #c7d2fe', color: '#4338ca' }}>
              未完成订单 <span style={{ fontWeight: 800, fontSize: 15 }}>{incompleteCount}</span> 笔
            </div>
            <div style={{ fontSize: 12, padding: '6px 12px', borderRadius: 8,
              background: delayedBatches.length > 0 ? '#fef2f2' : '#f0fdf4',
              border: delayedBatches.length > 0 ? '1px solid #fecaca' : '1px solid #86efac',
              color: delayedBatches.length > 0 ? '#dc2626' : '#16a34a',
            }}>
              逾期 <span style={{ fontWeight: 800, fontSize: 15 }}>{delayedBatches.length}</span> 笔
            </div>
          </div>
        </div>

        {/* 管线流程条 */}
        <div style={{ display: 'flex', alignItems: 'stretch', overflowX: 'auto', gap: 4, paddingBottom: 4 }}>
          {pipelineOverview.map((bucket, i) => (
            <React.Fragment key={bucket.key}>
              <div style={{
                flexShrink: 0, width: 148, borderRadius: 12, border: `2px solid ${bucket.overdue > 0 ? '#fca5a5' : bucket.border}`,
                padding: '12px 14px', background: bucket.overdue > 0 ? '#fef2f2' : bucket.bg,
              }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: bucket.overdue > 0 ? '#dc2626' : bucket.text, lineHeight: 1.3 }}>
                  {bucket.label}
                </div>
                <div style={{ fontSize: 28, fontWeight: 800, color: bucket.overdue > 0 ? '#dc2626' : bucket.text, marginTop: 6 }}>
                  {bucket.count}<span style={{ fontSize: 12, fontWeight: 400, color: '#94a3b8', marginLeft: 2 }}>笔</span>
                </div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{fmt(bucket.qty)} 件</div>
                {bucket.overdue > 0 && (
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#dc2626', marginTop: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <AlertTriangle size={12} /> {bucket.overdue} 笔延误
                  </div>
                )}
              </div>
              {i < pipelineOverview.length - 1 && (
                <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0, padding: '0 2px' }}>
                  <ChevronRight size={20} color="#cbd5e1" />
                </div>
              )}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}
