import React, { useMemo } from 'react';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useBatches, useInventory, useSales, useTasks, useNewProductProjects } from '../hooks/useData';
import {
  BATCH_STAGES, STAGE_OWNER,
  SEA_FREIGHT_STAGE_INDEX, SHIP_CONFIRM_STAGE_INDEX, WAREHOUSE_STAGE_INDEX,
  NEW_PRODUCT_STAGES, NEW_PRODUCT_STAGE_OWNER, NEW_PRODUCT_STAGE_DAYS,
  SELLTHROUGH_ALERT_DAYS, AGING_OVERDUE_DAYS, AGING_WARN_DAYS,
} from '../lib/constants';
import type { Batch, Shipment } from '../types/database';
import {
  fmt, todayStr,
  isDelayed, isShipmentDelayed,
  getStageSLA, getSeaFreightSubStageSLA, getShipSubStageSLA,
  styles,
} from '../components/batches/BatchComponents';

// ---- 新品孵化 SLA ----
function getNewProductStageSLA(project: any): { targetDays: number; remaining: number; overdue: boolean; approaching: boolean } | null {
  const idx = project.current_stage ?? 0;
  const targetDays = NEW_PRODUCT_STAGE_DAYS[idx];
  if (targetDays == null || idx >= NEW_PRODUCT_STAGES.length - 1) return null;
  const enteredAt = project.stage_entered_at || project.created_at_date;
  if (!enteredAt) return null;
  const elapsedDays = Math.floor((new Date(todayStr()).getTime() - new Date(enteredAt).getTime()) / 86400000);
  const remaining = targetDays - elapsedDays;
  return {
    targetDays,
    remaining,
    overdue: remaining < 0,
    approaching: !(remaining < 0) && targetDays > 0 && elapsedDays / targetDays >= 0.8,
  };
}

// ---- 批次临近超时判断 ----
function isApproaching(b: Batch): boolean {
  if (b.split_delivery) {
    return (b.shipments || []).some((s: Shipment) => {
      const sla = s.subStage === 1 ? getSeaFreightSubStageSLA(b) : null; // simplified
      return sla?.approaching;
    });
  }
  if ((b.current_stage ?? 0) === SEA_FREIGHT_STAGE_INDEX && getSeaFreightSubStageSLA(b)?.approaching) return true;
  if ((b.current_stage ?? 0) === SHIP_CONFIRM_STAGE_INDEX && getShipSubStageSLA(b)?.approaching) return true;
  return getStageSLA(b)?.approaching ?? false;
}

// ============================================
// AlertsPage - 预警中心
// ============================================
export function AlertsPage() {
  const { isAdmin, role: currentRole, site, siteScoped } = useAuth();
  const { data: batches, loading: bloading } = useBatches();
  const { data: inventory } = useInventory();
  const { data: sales } = useSales();
  const { data: tasks } = useTasks();
  const { data: newProductProjects } = useNewProductProjects();

  // ---- 1. 延误批次 ----
  const delayedBatches = useMemo(() => batches.filter(b => isDelayed(b)), [batches]);

  // ---- 2. 临近超时批次 ----
  const approachingBatches = useMemo(() => batches.filter(b => {
    if (delayedBatches.some(d => d.id === b.id)) return false;
    return isApproaching(b);
  }), [batches, delayedBatches]);

  // ---- 3. 逾期任务 ----
  const overdueTasks = useMemo(() => {
    const t = tasks.filter(t => {
      if (t.status === '已完成' || t.status === '已驳回') return false;
      if (!t.due_date) return false;
      return new Date(t.due_date) < new Date(todayStr());
    });
    return siteScoped ? t.filter(t => t.site === site) : t;
  }, [tasks, siteScoped, site]);

  // ---- 4. 可售天数 ----
  const salesWindowDays = useMemo(() => new Set(sales.map(r => r.date)).size || 21, [sales]);

  const skuDailyAvgSales = useMemo(() => {
    const map = new Map<string, number>();
    const totals = new Map<string, number>();
    sales.forEach(r => { totals.set(r.sku, (totals.get(r.sku) || 0) + r.qty); });
    totals.forEach((total, sku) => map.set(sku, total / salesWindowDays));
    return map;
  }, [sales, salesWindowDays]);

  const skuInventoryTotals = useMemo(() => {
    const map = new Map<string, { qty: number; name: string | null }>();
    inventory.forEach(r => {
      const cur = map.get(r.sku);
      map.set(r.sku, { qty: (cur?.qty || 0) + r.qty, name: r.name || cur?.name || null });
    });
    return map;
  }, [inventory]);

  const skuInTransitTotals = useMemo(() => {
    const map = new Map<string, number>();
    batches.forEach(b => {
      if (b.split_delivery) {
        (b.shipments || []).forEach(s => {
          if (s.subStage >= 2) return;
          map.set(b.sku, (map.get(b.sku) || 0) + (s.confirmedQty ?? s.qty));
        });
        return;
      }
      if ((b.current_stage ?? 0) >= WAREHOUSE_STAGE_INDEX) return;
      map.set(b.sku, (map.get(b.sku) || 0) + (b.confirmed_qty ?? b.qty));
    });
    return map;
  }, [batches]);

  const stockDaysRows = useMemo(() => {
    const skus = new Set([...skuInventoryTotals.keys(), ...skuDailyAvgSales.keys(), ...skuInTransitTotals.keys()]);
    return Array.from(skus).map(sku => {
      const inv = skuInventoryTotals.get(sku);
      const qty = inv ? inv.qty : 0;
      const name = inv ? inv.name : null;
      const avgDaily = skuDailyAvgSales.get(sku) || 0;
      const inTransit = skuInTransitTotals.get(sku) || 0;
      const days = avgDaily > 0 ? qty / avgDaily : null;
      return { sku, name, qty, inTransit, avgDaily, days };
    }).sort((a, b) => {
      const aAlert = a.days != null && a.days < SELLTHROUGH_ALERT_DAYS;
      const bAlert = b.days != null && b.days < SELLTHROUGH_ALERT_DAYS;
      if (aAlert !== bAlert) return aAlert ? -1 : 1;
      if (a.days == null && b.days == null) return 0;
      if (a.days == null) return 1;
      if (b.days == null) return -1;
      return a.days - b.days;
    });
  }, [skuInventoryTotals, skuDailyAvgSales, skuInTransitTotals]);

  // ---- 5. 超期库存 ----
  const agingRows = useMemo(() => {
    const rows: { id: string; warehouse: string; channel: string; sku: string; name: string | null; qty: number; age: number; status: string }[] = [];
    inventory.forEach(r => {
      if (!r.arrived_at) return;
      const age = Math.floor((new Date(todayStr()).getTime() - new Date(r.arrived_at).getTime()) / 86400000);
      const status = age >= AGING_OVERDUE_DAYS ? '超期' : age >= AGING_WARN_DAYS ? '预警' : '正常';
      rows.push({ id: r.id, warehouse: r.warehouse, channel: r.channel, sku: r.sku, name: r.name, qty: r.qty, age, status });
    });
    return rows;
  }, [inventory]);

  const scopedAgingRows = useMemo(
    () => siteScoped ? agingRows.filter(r => r.warehouse === site) : agingRows,
    [agingRows, siteScoped, site]
  );

  // ---- 6. 数据一致性 ----
  const dataConsistencyIssues = useMemo(() => {
    const issues: { level: string; type: string; detail: string }[] = [];

    batches.forEach(b => {
      if (b.confirmed_qty != null && b.allocations && b.allocations.length) {
        const allocTotal = b.allocations.reduce((a, al) => a + (al.qty || 0), 0);
        if (allocTotal !== b.confirmed_qty) {
          issues.push({ level: 'warning', type: '批次分配不一致', detail: `${b.name}(${b.sku}) 确认发货${fmt(b.confirmed_qty)}件，但分配明细合计${fmt(allocTotal)}件，相差${fmt(b.confirmed_qty - allocTotal)}件` });
        }
      }
      (b.shipments || []).forEach(s => {
        if (s.confirmedQty != null && s.allocations && s.allocations.length) {
          const allocTotal = s.allocations.reduce((a, al) => a + (al.qty || 0), 0);
          if (allocTotal !== s.confirmedQty) {
            issues.push({ level: 'warning', type: '分批交付分配不一致', detail: `${b.name}(${b.sku}) ${s.id} 确认发货${fmt(s.confirmedQty)}件，但分配明细合计${fmt(allocTotal)}件，相差${fmt(s.confirmedQty - allocTotal)}件` });
          }
        }
      });
      if (!b.split_delivery && (b.current_stage ?? 0) >= WAREHOUSE_STAGE_INDEX && (!b.allocations || b.allocations.length === 0)) {
        issues.push({ level: 'critical', type: '批次缺少分配明细', detail: `${b.name}(${b.sku}) 已到「${BATCH_STAGES[b.current_stage ?? 0]}」环节，但没有站点分配明细，库存可能未自动同步，请核实` });
      }
    });

    inventory.forEach(r => {
      if (r.qty < 0) {
        issues.push({ level: 'critical', type: '库存数据异常', detail: `${r.warehouse} · ${r.sku} 库存出现负数(${r.qty})，请检查` });
      }
    });

    return issues;
  }, [batches, inventory]);

  // ---- 7. 新品孵化预警 ----
  const overdueNewProductProjects = useMemo(
    () => newProductProjects.filter(p => getNewProductStageSLA(p)?.overdue),
    [newProductProjects]
  );
  const approachingNewProductProjects = useMemo(
    () => newProductProjects.filter(p => getNewProductStageSLA(p)?.approaching),
    [newProductProjects]
  );

  // ---- Loading state ----
  if (bloading) return <div style={{ padding: 20, color: '#94a3b8' }}><LoadingSpinner /></div>;

  // ---- Render ----
  return (
    <div>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>预警中心{siteScoped ? ` · ${site}` : ''}</h1>
        <p style={{ fontSize: 14, color: '#94a3b8', marginTop: 4 }}>
          {siteScoped ? '本账号关注的预警信息' : '自动扫描延误、超时、库存不足、数据异常等问题，主动暴露风险，减少人工排查'}
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* ======== 板块 1: 生产/物流延误批次 ======== */}
        {!siteScoped && (
          <div style={styles.card}>
            <div style={{ padding: '16px 20px' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>🚚</span> 生产/物流延误批次 · 全部站点
              </div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 12 }}>
                环节 SLA 已超期的批次，需尽快协调推进。包含延误说明的标注了异常原因。
              </div>
              {delayedBatches.length === 0 ? (
                <div style={{ fontSize: 13, color: '#10b981' }}>暂无延误批次</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {delayedBatches.map(b => (
                    <div key={b.id} style={{ borderBottom: '1px solid #f1f5f9', paddingBottom: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
                        <span style={{ color: '#1e293b' }}>{b.name} · {b.sku} · 卡在「{BATCH_STAGES[b.current_stage ?? 0]}」环节 · 责任方 {STAGE_OWNER[b.current_stage ?? 0]}</span>
                        <span style={styles.badge('amber')}>延误</span>
                      </div>
                      <div style={{ fontSize: 12, marginTop: 4 }}>
                        {b.delay_note ? (
                          <span style={{ color: '#ef4444' }}>异常说明：{b.delay_note}</span>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>尚未填写异常说明，可到"生产"或"运输"页补充</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ======== 板块 2: 临近超时预警 ======== */}
        {!siteScoped && (
          <div style={styles.card}>
            <div style={{ padding: '16px 20px' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>⏱</span> 临近超时预警 · 全部站点
              </div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 12 }}>
                SLA 用到 80% 但还没真正超时的批次，提前给责任人一个反应窗口，避免等真正延误了才发现
              </div>
              {approachingBatches.length === 0 ? (
                <div style={{ fontSize: 13, color: '#94a3b8' }}>暂无临近超时的批次</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {approachingBatches.map(b => {
                    const sla = getStageSLA(b);
                    return (
                      <div key={b.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13, borderBottom: '1px solid #f1f5f9', paddingBottom: 8 }}>
                        <span style={{ color: '#1e293b' }}>{b.name} · {b.sku} · 卡在「{BATCH_STAGES[b.current_stage ?? 0]}」环节 · 责任方 {STAGE_OWNER[b.current_stage ?? 0]}</span>
                        <span style={styles.badge('amber')}>{sla ? `剩余${sla.remaining}天` : '临近超时'}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ======== 板块 3: 逾期任务/申请 ======== */}
        <div style={styles.card}>
          <div style={{ padding: '16px 20px' }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>📋</span> 逾期任务/申请
            </div>
            {overdueTasks.length === 0 ? (
              <div style={{ fontSize: 13, color: '#94a3b8' }}>暂无逾期任务</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {overdueTasks.map(t => (
                  <div key={t.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13, borderBottom: '1px solid #f1f5f9', paddingBottom: 8 }}>
                    <span style={{ color: '#1e293b' }}>{t.title} · 责任人 {t.assignee} · 截止 {t.due_date}</span>
                    <span style={styles.badge('red')}>已逾期</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ======== 板块 4: 可售天数预警 ======== */}
        {!siteScoped && (
          <div style={styles.card}>
            <div style={{ padding: '16px 20px' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>📊</span> 可售天数预警 · 全部站点合计（供应链/工厂/管理员视角）
              </div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 12 }}>
                可售天数 = 全站点在库合计 ÷ 近{salesWindowDays}天日均销量，低于 {SELLTHROUGH_ALERT_DAYS} 天视为需关注（可能需要紧急插单或跨站点调拨）
              </div>
              <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ color: '#94a3b8', fontSize: 12 }}>
                    <th style={{ textAlign: 'left', fontWeight: 500, paddingBottom: 8 }}>SKU</th>
                    <th style={{ textAlign: 'left', fontWeight: 500, paddingBottom: 8 }}>商品名称</th>
                    <th style={{ textAlign: 'right', fontWeight: 500, paddingBottom: 8 }}>在库(件)</th>
                    <th style={{ textAlign: 'right', fontWeight: 500, paddingBottom: 8 }}>在途(件)</th>
                    <th style={{ textAlign: 'right', fontWeight: 500, paddingBottom: 8 }}>日均销量</th>
                    <th style={{ textAlign: 'right', fontWeight: 500, paddingBottom: 8 }}>预计可售天数</th>
                    <th style={{ textAlign: 'right', fontWeight: 500, paddingBottom: 8 }}>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {stockDaysRows.slice(0, 50).map(r => {
                    const alert = r.days != null && r.days < SELLTHROUGH_ALERT_DAYS;
                    return (
                      <tr key={r.sku} style={{ borderTop: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '6px 0', fontWeight: 500 }}>{r.sku}</td>
                        <td style={{ padding: '6px 0', color: '#64748b' }}>{r.name || '—'}</td>
                        <td style={{ padding: '6px 0', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmt(r.qty)}</td>
                        <td style={{ padding: '6px 0', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.inTransit > 0 ? fmt(r.inTransit) : '—'}</td>
                        <td style={{ padding: '6px 0', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.avgDaily > 0 ? r.avgDaily.toFixed(1) : '—'}</td>
                        <td style={{ padding: '6px 0', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.days != null ? Math.round(r.days) : '—'}</td>
                        <td style={{ padding: '6px 0', textAlign: 'right' }}>
                          {r.days == null ? <span style={styles.badge('slate')}>无近期销量</span> : alert ? <span style={styles.badge('red')}>需关注</span> : <span style={styles.badge('emerald')}>正常</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {stockDaysRows.length === 0 && <div style={{ fontSize: 13, color: '#94a3b8' }}>暂无数据</div>}
            </div>
          </div>
        )}

        {/* ======== 板块 5: 超期库存 ======== */}
        <div style={styles.card}>
          <div style={{ padding: '16px 20px' }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>📦</span> 超期库存（库龄{AGING_OVERDUE_DAYS}天以上，产生仓储费）
            </div>
            {scopedAgingRows.filter(r => r.status === '超期' || r.status === '预警').length === 0 ? (
              <div style={{ fontSize: 13, color: '#94a3b8' }}>暂无超期或预警库存</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {scopedAgingRows.filter(r => r.status === '超期' || r.status === '预警').map(r => (
                  <div key={r.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13, borderBottom: '1px solid #f1f5f9', paddingBottom: 8 }}>
                    <span style={{ color: '#1e293b' }}>{r.warehouse} · {r.sku}{r.name ? `（${r.name}）` : ''} · 库龄 {r.age} 天</span>
                    <span style={styles.badge(r.status === '超期' ? 'red' : 'amber')}>{r.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ======== 板块 6: 数据一致性检查 ======== */}
        {!siteScoped && (
          <div style={styles.card}>
            <div style={{ padding: '16px 20px' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>🔍</span> 数据一致性检查 · 全部站点
              </div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 12 }}>
                自动扫描分配数量是否对得上、库存是否异常等，主动发现数据问题，不用等人肉眼查出来
              </div>
              {dataConsistencyIssues.length === 0 ? (
                <div style={{ fontSize: 13, color: '#10b981' }}>暂无发现数据一致性问题</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {dataConsistencyIssues.map((issue, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, fontSize: 13, borderBottom: '1px solid #f1f5f9', paddingBottom: 8 }}>
                      <span style={{ flex: 1, color: '#1e293b' }}>
                        <span style={{ color: '#94a3b8' }}>[{issue.type}] </span>
                        {issue.detail}
                      </span>
                      <span style={styles.badge(issue.level === 'critical' ? 'red' : issue.level === 'warning' ? 'amber' : 'slate')}>
                        {issue.level === 'critical' ? '需处理' : issue.level === 'warning' ? '请核实' : '提示'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ======== 板块 7: 新品孵化预警 ======== */}
        {(overdueNewProductProjects.length > 0 || approachingNewProductProjects.length > 0) && (
          <div style={styles.card}>
            <div style={{ padding: '16px 20px' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>🚀</span> 新品孵化预警 · 全员可见
              </div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 12 }}>
                新品孵化每个阶段都有时限，卡在某一步超时了会在这里亮出来，管理员看到预警直接去找对应阶段的责任人跟进即可
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {overdueNewProductProjects.map(p => {
                  const sla = getNewProductStageSLA(p);
                  return (
                    <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13, borderBottom: '1px solid #f1f5f9', paddingBottom: 8 }}>
                      <span style={{ color: '#1e293b' }}>{p.name} · {p.sku} · 卡在「{NEW_PRODUCT_STAGES[p.current_stage ?? 0]}」环节 · 责任人 {NEW_PRODUCT_STAGE_OWNER[p.current_stage ?? 0]}</span>
                      <span style={styles.badge('red')}>已超时{Math.abs(sla?.remaining ?? 0)}天</span>
                    </div>
                  );
                })}
                {approachingNewProductProjects.map(p => {
                  const sla = getNewProductStageSLA(p);
                  return (
                    <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13, borderBottom: '1px solid #f1f5f9', paddingBottom: 8 }}>
                      <span style={{ color: '#1e293b' }}>{p.name} · {p.sku} · 卡在「{NEW_PRODUCT_STAGES[p.current_stage ?? 0]}」环节 · 责任人 {NEW_PRODUCT_STAGE_OWNER[p.current_stage ?? 0]}</span>
                      <span style={styles.badge('amber')}>临近超时，剩余{sla?.remaining ?? 0}天</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ======== 板块 8: 运营数据提交预警 ======== */}
        {!siteScoped && (
          <div style={styles.card}>
            <div style={{ padding: '16px 20px' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>📝</span> 运营数据提交预警 · 反向催促提醒
              </div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 12 }}>
                月度备货需求：每月5日前运营需提交；每日销售数据：需在次日17:00前完成。此板块将在运营人员正式使用系统后启用。
              </div>
              <div style={{ fontSize: 13, color: '#94a3b8' }}>暂无活跃的运营账号需要跟踪。</div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
