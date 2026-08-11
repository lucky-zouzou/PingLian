-- ============================================
-- 迁移 00003: 修复账号创建与登录
-- 在 Supabase SQL Editor 中执行
-- ============================================

-- 1. 给 user_profiles 添加 email 字段（用于登录时获取真实邮箱）
ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS email TEXT;

-- 2. 重建 admin_create_user，修复密码哈希兼容性
--    pgcrypto 的 gen_salt('bf') 生成 $2a$ 前缀，但 Supabase Auth 需要 $2b$
--    函数调用加 extensions. 前缀，解决 SET search_path = '' 找不到函数的问题
CREATE OR REPLACE FUNCTION public.admin_create_user(
  p_email TEXT,
  p_password TEXT,
  p_role TEXT,
  p_site TEXT,
  p_channel TEXT,
  p_display_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_email TEXT;
BEGIN
  -- 邮箱为空时自动按角色生成（与前端 getAccountEmail 规则一致）
  IF p_email IS NULL OR p_email = '' THEN
    IF p_role = '运营' AND p_site IS NOT NULL AND p_channel IS NOT NULL THEN
      v_email := 'ops-'
        || lower(p_channel) || '-'
        || CASE p_site
             WHEN '印尼' THEN 'id'
             WHEN '菲律宾' THEN 'ph'
             WHEN '越南' THEN 'vn'
             WHEN '泰国' THEN 'th'
             WHEN '马来西亚' THEN 'my'
             ELSE '??'
           END
        || '-' || substring(replace(gen_random_uuid()::text, '-', ''), 1, 6)
        || '@loongjump.internal';
    ELSIF p_role = '运营' THEN
      RETURN jsonb_build_object('error', '运营账号必须指定站点和渠道');
    ELSE
      v_email := CASE p_role
        WHEN '管理员' THEN 'admin@loongjump.internal'
        WHEN '供应链' THEN 'supply-chain@loongjump.internal'
        WHEN '工厂' THEN 'factory@loongjump.internal'
        WHEN '海运' THEN 'shipping@loongjump.internal'
        ELSE p_role || '@loongjump.internal'
      END;
    END IF;
  ELSE
    v_email := p_email;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND "role" = '管理员'
  ) THEN
    RETURN jsonb_build_object('error', '仅管理员可操作');
  END IF;

  -- 检查邮箱是否已存在
  IF EXISTS (SELECT 1 FROM auth.users WHERE email = v_email) THEN
    RETURN jsonb_build_object('error', '该邮箱对应的账号已存在：' || v_email || '，请更换站点/渠道或手动输入邮箱');
  END IF;

  INSERT INTO auth.users (
    instance_id, id, aud, role, email,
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
    v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
    now(),
    '{"provider":"email","providers":["email"]}',
    jsonb_build_object(
      'role', p_role,
      'site', p_site,
      'channel', p_channel,
      'display_name', p_display_name
    ),
    now(), now(), '', '', '', ''
  )
  RETURNING id INTO v_user_id;

  -- 使用 UPSERT：触发器 handle_new_user 可能已自动创建了 profile
  INSERT INTO public.user_profiles (id, role, site, channel, display_name, email)
  VALUES (
    v_user_id,
    p_role::public.user_role_type,
    NULLIF(p_site, '')::public.warehouse_type,
    NULLIF(p_channel, '')::public.channel_type,
    p_display_name,
    v_email
  )
  ON CONFLICT (id) DO UPDATE SET
    "role" = EXCLUDED."role",
    site = EXCLUDED.site,
    channel = EXCLUDED.channel,
    display_name = EXCLUDED.display_name,
    email = EXCLUDED.email;

  RETURN jsonb_build_object('success', true, 'user_id', v_user_id);
END;
$$;

-- 3. 修复 admin_reset_password，同样修复 $2a$ → $2b$
CREATE OR REPLACE FUNCTION public.admin_reset_password(
  user_id UUID,
  new_password TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role = '管理员'
  ) THEN
    RETURN jsonb_build_object('error', '仅管理员可操作');
  END IF;

  UPDATE auth.users
  SET encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf', 10))
  WHERE id = user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- 4. 同步已有 user_profiles 的 email 字段（从 auth.users 回填）
UPDATE public.user_profiles p
SET email = u.email
FROM auth.users u
WHERE p.id = u.id AND p.email IS NULL;
