const required = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] as const

const missing: string[] = []

for (const key of required) {
  if (!import.meta.env[key]) {
    missing.push(key)
  }
}

if (missing.length > 0) {
  throw new Error(
    `缺少必需的环境变量: ${missing.join(', ')}
请检查项目根目录的 .env 文件，确保包含以下变量:
VITE_SUPABASE_URL=https://你的项目.supabase.co
VITE_SUPABASE_ANON_KEY=你的supabase匿名密钥

这些值可以在 Supabase 项目后台 → Settings → API 页面找到。`
  )
}
