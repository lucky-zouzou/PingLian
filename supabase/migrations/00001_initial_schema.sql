-- ============================================
-- Loong Jump 供应链协同看板 · 初始化数据库
-- 在 Supabase SQL Editor 中执行此脚本
-- ============================================

-- ============================================
-- 1. 扩展
-- ============================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================
-- 2. 枚举类型
-- ============================================
CREATE TYPE user_role_type AS ENUM ('管理员', '运营', '供应链', '工厂', '海运');
CREATE TYPE warehouse_type AS ENUM ('印尼', '菲律宾', '越南', '泰国', '马来西亚');
CREATE TYPE channel_type AS ENUM ('TikTok', 'Shopee', '线下分销');

-- ============================================
-- 3. 用户配置文件表
-- ============================================
CREATE TABLE public.user_profiles (
  id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role        user_role_type NOT NULL DEFAULT '管理员',
  site        warehouse_type,
  channel     channel_type,
  display_name TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 自动为每个新注册用户创建 profile
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.user_profiles (id, role, site, channel, display_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'role', '管理员')::public.user_role_type,
    NULLIF(NEW.raw_user_meta_data->>'site', '')::public.warehouse_type,
    NULLIF(NEW.raw_user_meta_data->>'channel', '')::public.channel_type,
    COALESCE(NEW.raw_user_meta_data->>'display_name', '管理员')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================
-- 4. 门禁密码
-- ============================================
CREATE TABLE public.app_config (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================
-- 5. SKU 单价表
-- ============================================
CREATE TABLE public.sku_prices (
  sku        TEXT PRIMARY KEY,
  price      NUMERIC(10,2) NOT NULL CHECK (price > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES auth.users(id)
);

-- ============================================
-- 6. 销售记录表
-- ============================================
CREATE TABLE public.sales (
  id           TEXT PRIMARY KEY,
  date         DATE NOT NULL,
  site         warehouse_type NOT NULL,
  channel      channel_type NOT NULL,
  sku          TEXT NOT NULL,
  qty          INTEGER NOT NULL CHECK (qty >= 0),
  amount       NUMERIC(12,2) NOT NULL DEFAULT 0,
  creator_role TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_sales_date ON public.sales(date DESC);
CREATE INDEX idx_sales_site_channel ON public.sales(site, channel);
CREATE INDEX idx_sales_sku ON public.sales(sku);

-- ============================================
-- 7. 库存表
-- ============================================
CREATE TABLE public.inventory (
  id         TEXT PRIMARY KEY,  -- site-channel-sku 组合作为 ID
  warehouse  warehouse_type NOT NULL,
  channel    channel_type NOT NULL,
  sku        TEXT NOT NULL,
  name       TEXT NOT NULL DEFAULT '',
  qty        INTEGER NOT NULL DEFAULT 0 CHECK (qty >= 0),
  arrived_at DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_inventory_warehouse_channel ON public.inventory(warehouse, channel);
CREATE INDEX idx_inventory_sku ON public.inventory(sku);

-- ============================================
-- 8. 生产批次表（核心实体）
-- 嵌套结构使用 JSONB 存储
-- ============================================
CREATE TABLE public.batches (
  id                      TEXT PRIMARY KEY,
  sku                     TEXT NOT NULL,
  name                    TEXT NOT NULL DEFAULT '',
  type                    TEXT NOT NULL DEFAULT '老款' CHECK (type IN ('老款', '新品')),
  qty                     INTEGER NOT NULL CHECK (qty >= 0),
  factory                 TEXT NOT NULL DEFAULT '广州奥宇',
  current_stage           INTEGER NOT NULL DEFAULT 0 CHECK (current_stage >= 0 AND current_stage <= 7),
  submitted_at            DATE,
  creator_role            TEXT NOT NULL DEFAULT '',
  -- 海运相关
  ship_departed_at        DATE,
  eta_at                  DATE,
  sea_freight_sub_stage   INTEGER CHECK (sea_freight_sub_stage IS NULL OR (sea_freight_sub_stage >= 0 AND sea_freight_sub_stage <= 4)),
  estimated_warehouse_at  DATE,
  shipping_order_no       TEXT,
  -- 环节计划/实际日期 (8个环节)
  planned_dates           JSONB DEFAULT '[]'::jsonb,
  actual_dates            JSONB DEFAULT '[]'::jsonb,
  -- 确认数量与站点分配
  confirmed_qty           INTEGER,
  allocations             JSONB,  -- [{site, qty}]
  -- 分批交付
  split_delivery          BOOLEAN NOT NULL DEFAULT false,
  shipments               JSONB DEFAULT '[]'::jsonb,  -- 子批次数组
  -- 运营确认发货子环节
  ship_sub_stage          INTEGER,
  ship_sub_stage_entered_at DATE,
  proposed_qty            INTEGER,
  proposed_allocations    JSONB,
  proposed_by             TEXT,
  proposed_at             DATE,
  site_confirmations      JSONB,  -- {site: {qty, confirmedBy, confirmedAt}}
  -- 延误说明
  delay_note              TEXT NOT NULL DEFAULT '',
  delay_note_by           TEXT,
  delay_note_at           DATE,
  -- 备注
  note                    TEXT NOT NULL DEFAULT '',
  urgent                  BOOLEAN NOT NULL DEFAULT false,
  -- 时间戳
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_batches_current_stage ON public.batches(current_stage);
CREATE INDEX idx_batches_sku ON public.batches(sku);
CREATE INDEX idx_batches_type ON public.batches(type);

-- ============================================
-- 9. 任务表
-- ============================================
CREATE TABLE public.tasks (
  id                    TEXT PRIMARY KEY,
  title                 TEXT NOT NULL,
  department            TEXT NOT NULL DEFAULT '',
  assignee              TEXT NOT NULL DEFAULT '',
  site                  warehouse_type,
  due_date              DATE,
  type                  TEXT NOT NULL DEFAULT '日常任务',
  stage                 INTEGER NOT NULL DEFAULT 0,
  status                TEXT NOT NULL DEFAULT '待处理' CHECK (status IN ('待处理', '进行中', '已完成', '已驳回')),
  creator_role          TEXT NOT NULL DEFAULT '',
  created_at_date       DATE,
  log                   JSONB DEFAULT '[]'::jsonb,
  sku                   TEXT,
  qty                   INTEGER,
  sku_name              TEXT,
  is_stocking_plan_task BOOLEAN NOT NULL DEFAULT false,
  month                 TEXT,
  plan_snapshot         JSONB,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_tasks_status ON public.tasks(status);
CREATE INDEX idx_tasks_site ON public.tasks(site);
CREATE INDEX idx_tasks_type ON public.tasks(type);

-- ============================================
-- 10. 新品孵化项目表
-- ============================================
CREATE TABLE public.new_product_projects (
  id              TEXT PRIMARY KEY,
  sku             TEXT NOT NULL,
  name            TEXT NOT NULL DEFAULT '',
  qty             INTEGER NOT NULL DEFAULT 3000,
  current_stage   INTEGER NOT NULL DEFAULT 0 CHECK (current_stage >= 0 AND current_stage <= 5),
  status          TEXT NOT NULL DEFAULT '进行中' CHECK (status IN ('进行中', '已放弃', '已完成')),
  created_at_date DATE,
  creator_role    TEXT NOT NULL DEFAULT '',
  stage_entered_at DATE,
  planned_dates   JSONB DEFAULT '[]'::jsonb,
  stage_data      JSONB DEFAULT '{}'::jsonb,
  abandoned_at    DATE,
  abandon_reason  TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_new_product_status ON public.new_product_projects(status);

-- ============================================
-- 11. 月度备货需求提交表
-- ============================================
CREATE TABLE public.monthly_stocking_submissions (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  site         warehouse_type NOT NULL,
  channel      channel_type NOT NULL,
  month        TEXT NOT NULL,  -- YYYY-MM
  submitted_at DATE NOT NULL,
  submitted_by TEXT NOT NULL,
  items        JSONB NOT NULL DEFAULT '[]'::jsonb,  -- [{sku, name, qty}]
  UNIQUE(site, channel, month)
);

CREATE INDEX idx_stocking_month ON public.monthly_stocking_submissions(month);

-- ============================================
-- 12. 月度计划确认表
-- ============================================
CREATE TABLE public.monthly_plan_confirmations (
  month        TEXT PRIMARY KEY,
  confirmed_at DATE NOT NULL,
  confirmed_by TEXT NOT NULL
);

-- ============================================
-- 13. 月度计划调整表
-- ============================================
CREATE TABLE public.monthly_plan_adjustments (
  month       TEXT PRIMARY KEY,
  adjustments JSONB NOT NULL DEFAULT '{}'::jsonb  -- {sku: adjustedQty}
);

-- ============================================
-- 14. 修改日志表
-- ============================================
CREATE TABLE public.change_log (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  role       TEXT NOT NULL DEFAULT '',
  operator   TEXT NOT NULL DEFAULT '',
  entity     TEXT NOT NULL DEFAULT '',
  entity_id  TEXT NOT NULL DEFAULT '',
  action     TEXT NOT NULL DEFAULT '',
  detail     TEXT NOT NULL DEFAULT ''
);

CREATE INDEX idx_changelog_at ON public.change_log(at DESC);
CREATE INDEX idx_changelog_entity ON public.change_log(entity, entity_id);

-- ============================================
-- 15. updated_at 触发器
-- ============================================
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER trg_batches_updated_at
  BEFORE UPDATE ON public.batches
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER trg_tasks_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER trg_new_product_updated_at
  BEFORE UPDATE ON public.new_product_projects
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ============================================
-- 16. 修改日志自动记录触发器
-- ============================================
CREATE OR REPLACE FUNCTION public.log_batch_change()
RETURNS TRIGGER AS $$
DECLARE
  v_operator TEXT;
BEGIN
  v_operator := COALESCE(
    (SELECT display_name FROM public.user_profiles WHERE id = auth.uid()),
    auth.uid()::TEXT
  );

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.change_log (at, role, operator, entity, entity_id, action, detail)
    VALUES (now(), COALESCE(NEW.creator_role, ''), v_operator, '批次', NEW.id, '创建', '批次 ' || NEW.id || ' 已创建');
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.current_stage IS DISTINCT FROM NEW.current_stage THEN
      INSERT INTO public.change_log (at, role, operator, entity, entity_id, action, detail)
      VALUES (now(), '', v_operator, '批次', NEW.id, '环节推进',
              '批次 ' || NEW.id || ' 从环节' || OLD.current_stage || ' 推进到环节' || NEW.current_stage);
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER trg_batches_changelog
  AFTER INSERT OR UPDATE ON public.batches
  FOR EACH ROW EXECUTE FUNCTION public.log_batch_change();

-- ============================================
-- 17. RLS 行级安全策略
-- ============================================

-- 启用所有表的 RLS
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sku_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.new_product_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_stocking_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_plan_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_plan_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.change_log ENABLE ROW LEVEL SECURITY;

-- 助手函数：获取当前用户角色
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS user_role_type AS $$
  SELECT role FROM public.user_profiles WHERE id = auth.uid()
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.current_user_site()
RETURNS warehouse_type AS $$
  SELECT site FROM public.user_profiles WHERE id = auth.uid()
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.current_user_channel()
RETURNS channel_type AS $$
  SELECT channel FROM public.user_profiles WHERE id = auth.uid()
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT public.current_user_role() = '管理员'::user_role_type
$$ LANGUAGE sql STABLE;

-- ---- app_config: 所有人可读（门禁密码），管理员可写 ----
CREATE POLICY app_config_select ON public.app_config FOR SELECT USING (true);
CREATE POLICY app_config_admin ON public.app_config FOR ALL USING (public.is_admin());

-- ---- user_profiles: 登录页需要公开读取，已登录用户查看自己的，管理员全部 ----
CREATE POLICY user_profiles_public_select ON public.user_profiles FOR SELECT USING (true);
CREATE POLICY user_profiles_self ON public.user_profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

-- ---- sku_prices: 所有人可读，管理员可写 ----
CREATE POLICY sku_prices_select ON public.sku_prices FOR SELECT USING (true);
CREATE POLICY sku_prices_admin ON public.sku_prices FOR ALL USING (public.is_admin());

-- ---- sales: 管理员全部，运营只看自己站点+渠道，供应链/工厂/海运全部可读 ----
CREATE POLICY sales_admin ON public.sales FOR ALL USING (public.is_admin());

CREATE POLICY sales_operations ON public.sales FOR ALL USING (
  public.current_user_role() = '运营'
  AND site = public.current_user_site()
  AND channel = public.current_user_channel()
);

CREATE POLICY sales_select_all ON public.sales FOR SELECT USING (
  public.current_user_role() IN ('供应链', '工厂', '海运')
);

-- ---- inventory: 同 sales ----
CREATE POLICY inventory_admin ON public.inventory FOR ALL USING (public.is_admin());

CREATE POLICY inventory_operations ON public.inventory FOR ALL USING (
  public.current_user_role() = '运营'
  AND warehouse = public.current_user_site()
  AND channel = public.current_user_channel()
);

CREATE POLICY inventory_select_all ON public.inventory FOR SELECT USING (
  public.current_user_role() IN ('供应链', '工厂', '海运')
);

-- ---- batches: 管理员全部，运营仅查看（不操作），其他角色按环节 ----
CREATE POLICY batches_admin ON public.batches FOR ALL USING (public.is_admin());

CREATE POLICY batches_operations_view ON public.batches FOR SELECT USING (
  public.current_user_role() = '运营'
);

CREATE POLICY batches_select_all ON public.batches FOR SELECT USING (
  public.current_user_role() IN ('供应链', '工厂', '海运')
);

-- ---- tasks: 管理员全部，运营看本站点，其他角色全部 ----
CREATE POLICY tasks_admin ON public.tasks FOR ALL USING (public.is_admin());

CREATE POLICY tasks_operations ON public.tasks FOR ALL USING (
  public.current_user_role() = '运营'
  AND (site = public.current_user_site() OR site IS NULL)
);

CREATE POLICY tasks_select_all ON public.tasks FOR SELECT USING (
  public.current_user_role() IN ('供应链', '工厂', '海运')
);

-- ---- new_product_projects: 管理员全部，运营/供应链/工厂可读 ----
CREATE POLICY npp_admin ON public.new_product_projects FOR ALL USING (public.is_admin());

CREATE POLICY npp_select ON public.new_product_projects FOR SELECT USING (
  public.current_user_role() IN ('运营', '供应链', '工厂')
);

-- ---- monthly_stocking: 管理员全部，运营只看本站点，供应链全部可读可写 ----
CREATE POLICY stocking_admin ON public.monthly_stocking_submissions FOR ALL USING (public.is_admin());

CREATE POLICY stocking_operations ON public.monthly_stocking_submissions FOR ALL USING (
  public.current_user_role() = '运营'
  AND site = public.current_user_site()
  AND channel = public.current_user_channel()
);

CREATE POLICY stocking_supply_chain ON public.monthly_stocking_submissions FOR ALL USING (
  public.current_user_role() = '供应链'
);

CREATE POLICY stocking_factory_select ON public.monthly_stocking_submissions FOR SELECT USING (
  public.current_user_role() = '工厂'
);

-- ---- monthly_plan_confirmations: 管理员/供应链可写，运营/工厂可读 ----
CREATE POLICY plan_confirm_admin ON public.monthly_plan_confirmations FOR ALL USING (public.is_admin());
CREATE POLICY plan_confirm_supply_chain ON public.monthly_plan_confirmations FOR ALL USING (
  public.current_user_role() = '供应链'
);
CREATE POLICY plan_confirm_select ON public.monthly_plan_confirmations FOR SELECT USING (
  public.current_user_role() IN ('运营', '工厂', '海运')
);

-- ---- monthly_plan_adjustments: 同上 ----
CREATE POLICY plan_adj_admin ON public.monthly_plan_adjustments FOR ALL USING (public.is_admin());
CREATE POLICY plan_adj_supply_chain ON public.monthly_plan_adjustments FOR ALL USING (
  public.current_user_role() = '供应链'
);
CREATE POLICY plan_adj_select ON public.monthly_plan_adjustments FOR SELECT USING (
  public.current_user_role() IN ('运营', '工厂', '海运')
);

-- ---- change_log: 管理员全部，运营不可见，其他可见 ----
CREATE POLICY changelog_admin ON public.change_log FOR SELECT USING (public.is_admin());
CREATE POLICY changelog_select ON public.change_log FOR SELECT USING (
  public.current_user_role() IN ('供应链', '工厂', '海运')
);

-- ============================================
-- 18. Realtime 订阅
-- ============================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.batches;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;
ALTER PUBLICATION supabase_realtime ADD TABLE public.inventory;
ALTER PUBLICATION supabase_realtime ADD TABLE public.sales;
ALTER PUBLICATION supabase_realtime ADD TABLE public.new_product_projects;

-- ============================================
-- 19. 权限授予（anon / authenticated）
-- ============================================

-- anon: 登录页需要读取 user_profiles 展示账号列表
GRANT SELECT ON public.user_profiles TO anon;
GRANT SELECT ON public.app_config TO anon;
GRANT SELECT ON public.sku_prices TO anon;

-- authenticated: 登录后的正常读写
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_config TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sku_prices TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.batches TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tasks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.new_product_projects TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.monthly_stocking_submissions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.monthly_plan_confirmations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.monthly_plan_adjustments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.change_log TO authenticated;

-- ============================================
-- 20. 种子数据
-- ============================================

-- 默认管理员账号（admin@loongjump.internal / 88888888）
-- 触发器 handle_new_user 会自动创建对应的 user_profiles 记录
INSERT INTO auth.users (
  instance_id, id, aud, "role", email,
  encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  confirmation_token, email_change,
  email_change_token_new, recovery_token
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  gen_random_uuid(),
  'authenticated',
  'authenticated',
  'admin@loongjump.internal',
  extensions.crypt('88888888', extensions.gen_salt('bf', 10)),
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"role":"管理员","display_name":"管理员"}',
  now(), now(), '', '', '', ''
);

-- ============================================
-- 完成
-- ============================================
-- 下一步: 通过 Supabase Auth 管理 API 创建 4 个部门级用户账号（不含运营人员，运营账号由管理员在后台手动创建）
-- 或通过管理后台手动创建，每个用户设置 user_metadata 中的 role/site/channel
-- ============================================
