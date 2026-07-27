# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 常用命令

```bash
cd frontend
npm run dev          # 启动开发服务器 (Vite, port 5173, 监听 0.0.0.0)
npm run build        # 生产构建 (先 tsc 类型检查，再 vite build，输出到 dist/)
npm run preview      # 本地预览生产构建
```

Supabase Edge Function 部署：
```bash
supabase functions deploy advance-batch --project-ref caksmdqlmwsdnnwsaelb
```

## 项目架构

**Loong Jump（龙跃）** — 跨境东南亚电商供应链协同看板。面向五个市场的销售、库存、生产批次、物流运输全链路管理。

### 技术栈
- **前端**：React 19 + TypeScript + Vite 6 纯 SPA，无 SSR
- **后端/数据库**：Supabase 云托管（PostgreSQL + Auth + Edge Functions），无独立 API 服务器
- **UI**：完全内联样式（inline styles），不使用 Tailwind 或任何 CSS 框架；图标库 lucide-react；图表库 recharts
- **路由**：React Router v7 (BrowserRouter)

### 认证模型（双层）

1. **门禁密码**：`app_config` 表中 `door_password` 字段验证（默认 `88888888`）
2. **账号登录**：Supabase Auth `signInWithPassword`，邮箱格式为 `<role>@loongjump.internal` 或 `ops-<channel>-<siteCode>@loongjump.internal`，默认密码 `88888888`

用户角色五种：`管理员`、`运营`、`供应链`、`工厂`、`海运`。角色元数据（role/site/channel/display_name）存在 `user_metadata` 中，`AuthContext` 从 session 读取。

所有数据访问受 Supabase RLS 策略保护，按 role/site/channel 细粒度限制。

### 数据层（关键模式）

- **所有数据操作在 `src/lib/api.ts`** 中，组件直接调用 Supabase client 或 api 函数获取数据
- **Supabase client 单例**在 `src/lib/supabase.ts`，开启 `persistSession` 和 `autoRefreshToken`
- **类型定义**在 `src/types/database.ts`，与 Supabase 数据库 schema 一一对应
- **业务常量**（站点、渠道、角色、批次环节、人员配置）在 `src/lib/constants.ts`
- 支持 **Realtime 订阅**：batches、tasks、inventory 三表有变更推送

### 路由与页面

所有路由在 `src/App.tsx` 中定义，页面组件在 `src/pages/`，按需懒加载（`React.lazy()`）。

| 路径 | 页面 | 状态 |
|------|------|------|
| `/overview` | 总览 | ✅ 已完成 |
| `/sales` | 销售（含 Excel 批量导入） | ✅ |
| `/inventory` | 库存 | ✅ |
| `/production` | 生产批次管理 | ✅ |
| `/tasks` | 任务 | ✅ |
| `/accounts` | 账户管理（仅管理员） | ✅ |
| `/logistics` | 物流运输 | 🚧 占位 |
| `/newproduct` | 新品计划 | 🚧 占位 |
| `/approval` | 审批中心 | 🚧 占位 |
| `/alerts` | 预警中心 | 🚧 占位 |
| `/log` | 修改日志 | 🚧 占位 |

### 数据库

11 张表，迁移文件在 `supabase/migrations/`。核心表：`user_profiles`、`sales`、`inventory`、`batches`、`tasks`、`sku_prices`、`app_config`。管理操作（创建/删除用户、重置密码）通过 PostgreSQL RPC 函数实现（`admin_create_user`、`admin_delete_user`、`admin_reset_password_v2`）。

### 部署

- 前端：`dist/` 部署到任意静态托管（Vercel 推荐，已配 `vercel.json` 和 `public/_redirects`）
- 环境变量：`VITE_SUPABASE_URL` 和 `VITE_SUPABASE_ANON_KEY`，本地在 `frontend/.env`（已 gitignore），部署时在平台注入
- Supabase 项目地址：`https://caksmdqlmwsdnnwsaelb.supabase.co`

## 代码约定

- **样式**：全部内联 `style={{...}}`，不引入 CSS 文件（除 `index.css` 中的全局 reset）。无 Tailwind、无 CSS Modules
- **UI 文案**：全部中文
- **页面组件**：每个页面文件导出一个命名函数组件（如 `export function SalesPage()`）
- **数据获取**：优先复用 `api.ts` 中的函数，新查询直接使用 supabase client 并在 api.ts 中封装
- **认证**：通过 `useAuth()` hook 获取当前用户、角色、站点、渠道信息
- **编辑原则**：做最小化修改，不动相邻代码；匹配现有风格；不引入未要求的抽象

---

## 编码行为准则

以下准则来自 Andrej Karpathy 对 LLM 编码痛点的总结，用于减少常见错误。**权衡：偏向谨慎而非速度。对琐碎任务可灵活判断。**

### 1. 动手前先思考

**别假设、别隐藏困惑、暴露权衡。**

实现之前：
- 明确陈述假设。如果拿不准，先问。
- 如果存在多种解读，列出来——别悄悄选一个。
- 如果存在更简单的方案，指出来。必要时要反对。
- 如果有不清楚的地方，停下来，说出哪里困惑，询问。

### 2. 简单至上

**用最少代码解决问题。不多写任何推测性代码。**

- 不添加没要求的功能。
- 不为只用一次的代码建抽象。
- 不做没被要求的"灵活性"或"可配置性"。
- 不为不可能发生的场景写错误处理。
- 写了 200 行发现可以 50 行搞定时，重写。

自问："一个资深工程师会觉得这过度复杂吗？"如果是，简化。

### 3. 手术级修改

**只动必须动的。只清理自己造成的烂摊子。**

编辑已有代码时：
- 不要"顺手优化"相邻的代码、注释或格式。
- 不要重构没坏的东西。
- 匹配现有风格，即使你觉得有更好的写法。
- 发现无关的遗留死代码时，提出来——别直接删。

当你的修改产生了孤儿代码：
- 删除因你的改动而不再使用的 import / 变量 / 函数。
- 别删除预先存在的死代码，除非明确要求。

**检验标准：每一行改动都应能直接追溯到用户的要求。**

### 4. 目标驱动执行

**定义成功标准。循环直到验证通过。**

把任务转化为可验证目标：
- "加个校验" → "为非法输入写测试，全部通过后才算完成"
- "修这个 bug" → "写一个能复现的测试，通过后修完"
- "重构 X" → "确保所有测试重构前后都通过"

多步任务先列简要计划：
```
1. [步骤] → 验证: [检查项]
2. [步骤] → 验证: [检查项]
3. [步骤] → 验证: [检查项]
```

强有力的成功标准让 AI 可以自主循环推进。模糊的标准（"让它能跑"）只会导致反复索要澄清。

---

**这些准则生效的标志：** diff 中多余的改动变少了、因过度复杂而重写的次数减少了、澄清问题在实现之前就提出来而不是犯错之后再来纠正。
