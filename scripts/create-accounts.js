/**
 * 创建 4 个 Supabase Auth 部门级用户账号（不含运营人员）
 *
 * 使用方式:
 *   1. 在 Supabase 项目设置 > API 中获取 service_role key
 *   2. 运行: SUPABASE_URL="xxx" SUPABASE_SERVICE_ROLE_KEY="xxx" node scripts/create-accounts.js
 */

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('请设置环境变量 SUPABASE_URL 和 SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const DEFAULT_PASSWORD = '88888888';

const ACCOUNTS = [
  // 部门级角色（4个，不含运营人员）
  { email: 'admin@loongjump.internal', password: DEFAULT_PASSWORD, metadata: { role: '管理员', site: null, channel: null, display_name: '管理员' } },
  { email: 'supply-chain@loongjump.internal', password: DEFAULT_PASSWORD, metadata: { role: '供应链', site: null, channel: null, display_name: '供应链-李红平' } },
  { email: 'factory@loongjump.internal', password: DEFAULT_PASSWORD, metadata: { role: '工厂', site: null, channel: null, display_name: '工厂-蔡总' } },
  { email: 'shipping@loongjump.internal', password: DEFAULT_PASSWORD, metadata: { role: '海运', site: null, channel: null, display_name: '海运-向文桃' } },
];

async function createAccounts() {
  console.log(`\n准备创建 ${ACCOUNTS.length} 个账号...\n`);

  for (const account of ACCOUNTS) {
    try {
      const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          'apikey': SUPABASE_SERVICE_ROLE_KEY,
        },
        body: JSON.stringify({
          email: account.email,
          password: account.password,
          email_confirm: true,
          user_metadata: account.metadata,
        }),
      });

      let userId = null;

      if (!response.ok) {
        const error = await response.json();
        if (error.message?.includes('already been registered') || error.message?.includes('already exists')) {
          console.log(`⏭  已存在: ${account.email}，跳过创建`);
          // Try to get the existing user ID
          const listResp = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?filter=${encodeURIComponent(account.email)}`, {
            headers: { 'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`, 'apikey': SUPABASE_SERVICE_ROLE_KEY },
          });
          if (listResp.ok) {
            const listData = await listResp.json();
            if (listData.users && listData.users.length > 0) {
              userId = listData.users[0].id;
            }
          }
        } else {
          console.log(`❌ 失败: ${account.email} - ${JSON.stringify(error)}`);
          continue;
        }
      } else {
        const data = await response.json();
        userId = data.id;
        console.log(`✅ 创建成功: ${account.email} (${account.metadata.role}${account.metadata.site ? ' · ' + account.metadata.channel + ' · ' + account.metadata.site : ''})`);
      }

      // Manually create user_profile (avoid trigger RLS issues)
      if (userId) {
        const profileResp = await fetch(`${SUPABASE_URL}/rest/v1/user_profiles`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
            'apikey': SUPABASE_SERVICE_ROLE_KEY,
            'Prefer': 'resolution=merge-duplicates',
          },
          body: JSON.stringify({
            id: userId,
            role: account.metadata.role,
            site: account.metadata.site,
            channel: account.metadata.channel,
            display_name: account.metadata.display_name,
          }),
        });
        if (profileResp.ok) {
          console.log(`   ✅ profile 已同步`);
        } else {
          const pErr = await profileResp.json();
          console.log(`   ⚠ profile 同步失败: ${JSON.stringify(pErr)}`);
        }
      }
    } catch (e) {
      console.log(`❌ 异常: ${account.email} - ${e.message}`);
    }
  }

  console.log(`\n完成！共处理 ${ACCOUNTS.length} 个账号。`);
  console.log('所有账号默认密码: ' + DEFAULT_PASSWORD);
  console.log('首次登录后建议各用户修改密码。\n');
}

createAccounts();
