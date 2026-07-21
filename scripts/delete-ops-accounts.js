/**
 * 删除数据库中所有运营账号（role = '运营'）
 *
 * 使用方式:
 *   SUPABASE_URL="https://caksmdqlmwsdnnwsaelb.supabase.co" \
 *   SUPABASE_SERVICE_ROLE_KEY="your-service-role-key" \
 *   node scripts/delete-ops-accounts.js
 *
 * 注意: service_role key 在 Supabase 项目设置 > API > service_role secret 中获取
 */

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('请设置环境变量 SUPABASE_URL 和 SUPABASE_SERVICE_ROLE_KEY');
  console.error('');
  console.error('使用方法:');
  console.error('  SUPABASE_URL="<url>" SUPABASE_SERVICE_ROLE_KEY="<key>" node scripts/delete-ops-accounts.js');
  process.exit(1);
}

async function deleteOpsAccounts() {
  console.log('\n🔍 正在查询所有运营账号...\n');

  // 1. 查询所有运营账号的 profile
  const profilesResp = await fetch(
    `${SUPABASE_URL}/rest/v1/user_profiles?role=eq.%E8%BF%90%E8%90%A5&select=*`,
    {
      headers: {
        'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        'apikey': SUPABASE_SERVICE_ROLE_KEY,
      },
    }
  );

  if (!profilesResp.ok) {
    const err = await profilesResp.json();
    console.error('❌ 查询 user_profiles 失败:', JSON.stringify(err));
    process.exit(1);
  }

  const profiles = await profilesResp.json();
  console.log(`找到 ${profiles.length} 个运营账号:\n`);

  for (const p of profiles) {
    console.log(`  - ${p.display_name || '(无名称)'}  [${p.channel} · ${p.site}]  (id: ${p.id})`);
  }

  if (profiles.length === 0) {
    console.log('\n✅ 没有需要删除的运营账号。');
    process.exit(0);
  }

  // 2. 确认
  console.log(`\n⚠️  即将删除以上 ${profiles.length} 个运营账号（包括 auth.users 和 user_profiles 记录）`);
  console.log('此操作不可逆！\n');

  // 3. 逐个删除 auth.users（ON DELETE CASCADE 会自动删除 user_profiles）
  let success = 0;
  let failed = 0;

  for (const p of profiles) {
    const label = `${p.display_name || p.id} [${p.channel} · ${p.site}]`;
    try {
      const resp = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${p.id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          'apikey': SUPABASE_SERVICE_ROLE_KEY,
        },
      });

      if (resp.ok) {
        console.log(`✅ 已删除: ${label}`);
        success++;
      } else {
        const err = await resp.json();
        console.log(`❌ 删除失败: ${label} - ${JSON.stringify(err)}`);
        failed++;
      }
    } catch (e) {
      console.log(`❌ 异常: ${label} - ${e.message}`);
      failed++;
    }
  }

  console.log(`\n完成！成功: ${success}, 失败: ${failed}`);
}

deleteOpsAccounts();
