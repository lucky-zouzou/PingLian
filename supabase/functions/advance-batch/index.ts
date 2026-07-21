/**
 * Edge Function: 推进批次环节
 *
 * 调用方式: POST /functions/v1/advance-batch
 * Headers: Authorization: Bearer <jwt>
 * Body: { batchId: string }
 *
 * 功能:
 *   1. 验证用户权限（角色是否匹配当前环节的负责人）
 *   2. 推进批次到下一主环节
 *   3. 如果进入"已到仓"，自动同步库存
 *   4. 记录操作日志
 */

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const BATCH_STAGES = ['计划提交', '供应链确认', '工厂生产', '运营确认发货', '海运在途', '已到仓', '上架', '正式售卖'];
const STAGE_OWNER = ['运营', '供应链', '工厂', '运营', '海运', '海运', '海运', '海运'];

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  try {
    // 1. 认证
    const authHeader = req.headers.get('Authorization')!;
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: '未登录' }), { status: 401 });
    }

    // 2. 获取用户角色
    const { data: profile } = await supabaseClient
      .from('user_profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (!profile) {
      return new Response(JSON.stringify({ error: '用户信息不完整' }), { status: 403 });
    }

    const role = profile.role;
    const { batchId } = await req.json();

    if (!batchId) {
      return new Response(JSON.stringify({ error: '缺少 batchId' }), { status: 400 });
    }

    // 3. 获取批次
    const { data: batch, error: batchError } = await supabaseClient
      .from('batches')
      .select('*')
      .eq('id', batchId)
      .single();

    if (batchError || !batch) {
      return new Response(JSON.stringify({ error: '批次不存在' }), { status: 404 });
    }

    // 4. 权限校验
    const currentStage = batch.current_stage;
    if (currentStage >= 7) {
      return new Response(JSON.stringify({ error: '批次已完成，无法推进' }), { status: 400 });
    }

    // 运营确认发货环节（stage 3）不允许直接跳过，需通过子环节逐步推进
    if (currentStage === 3) {
      return new Response(
        JSON.stringify({ error: '该环节需通过【供应链分配→运营确认→供应链发货】子流程推进' }),
        { status: 400 }
      );
    }

    const isAdmin = role === '管理员';
    const stageOwner = STAGE_OWNER[currentStage];

    if (!isAdmin && role !== stageOwner && role !== batch.creator_role) {
      return new Response(
        JSON.stringify({ error: `只有${stageOwner}或管理员可以推进此环节，当前角色为${role}` }),
        { status: 403 }
      );
    }

    // 5. 推进到下一环节
    const newStage = currentStage + 1;
    const now = new Date().toISOString();
    const today = new Date().toISOString().slice(0, 10);
    const actualDates = Array.isArray(batch.actual_dates) ? [...batch.actual_dates] : [];
    actualDates[currentStage] = today;

    const updateData: Record<string, unknown> = {
      current_stage: newStage,
      actual_dates: actualDates,
      updated_at: now,
    };

    // 如果进入"海运在途"，记录发船日期
    if (newStage === 4) {
      updateData.ship_departed_at = today;
    }

    const { data: updated, error: updateError } = await supabaseClient
      .from('batches')
      .update(updateData)
      .eq('id', batchId)
      .select()
      .single();

    if (updateError) {
      return new Response(JSON.stringify({ error: updateError.message }), { status: 500 });
    }

    // 6. 如果进入"已到仓"，自动同步库存
    if (newStage === 5 && batch.allocations) {
      const allocations = Array.isArray(batch.allocations)
        ? batch.allocations
        : [];
      for (const alloc of allocations) {
        const { site, qty } = alloc;
        if (!site || !qty) continue;
        const tiktokQty = Math.round(qty * 0.5);
        const shopeeQty = qty - tiktokQty;

        for (const [channel, chQty] of [['TikTok', tiktokQty], ['Shopee', shopeeQty]] as const) {
          if (chQty <= 0) continue;
          const invId = `${site}-${channel}-${batch.sku}`;
          const { data: existing } = await supabaseClient
            .from('inventory')
            .select('qty')
            .eq('id', invId)
            .single();

          if (existing) {
            await supabaseClient
              .from('inventory')
              .update({ qty: existing.qty + chQty, arrived_at: today })
              .eq('id', invId);
          } else {
            await supabaseClient
              .from('inventory')
              .insert({
                id: invId,
                warehouse: site,
                channel,
                sku: batch.sku,
                name: batch.name,
                qty: chQty,
                arrived_at: today,
              });
          }
        }
      }
    }

    // 7. 记录日志
    await supabaseClient.from('change_log').insert({
      at: now,
      role,
      operator: role,
      entity: '批次',
      entity_id: batchId,
      action: '环节推进',
      detail: `批次 ${batchId} 从「${BATCH_STAGES[currentStage]}」推进到「${BATCH_STAGES[newStage]}」`,
    });

    return new Response(JSON.stringify({ data: updated }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
  }
});
