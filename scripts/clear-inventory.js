/**
 * 清空 inventory 表所有数据
 *
 * 使用方式:
 *   1. 在 Supabase 项目设置 > API 中获取 service_role key
 *   2. 运行: SUPABASE_URL="xxx" SUPABASE_SERVICE_ROLE_KEY="xxx" node scripts/clear-inventory.js
 */

const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('请设置环境变量 SUPABASE_URL 和 SUPABASE_SERVICE_ROLE_KEY');
  console.error('示例: SUPABASE_URL="https://xxx.supabase.co" SUPABASE_SERVICE_ROLE_KEY="xxx" node scripts/clear-inventory.js');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

async function main() {
  console.log('正在清空 inventory 表...');
  const { error, count } = await supabase
    .from('inventory')
    .delete({ count: 'exact' })
    .neq('id', ''); // 删除所有行

  if (error) {
    console.error('删除失败:', error.message);
    process.exit(1);
  }

  console.log(`已删除 ${count} 条库存记录`);
}

main();
