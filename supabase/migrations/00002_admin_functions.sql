-- ============================================
-- 管理员账号管理 RPC 函数
-- 在 Supabase SQL Editor 中执行
-- ============================================

-- 函数 1: 删除用户（删除 user_profiles + auth.users）
CREATE OR REPLACE FUNCTION public.admin_delete_user(user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- 权限校验：只有管理员才能执行
  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role = '管理员'
  ) THEN
    RETURN jsonb_build_object('error', '仅管理员可操作');
  END IF;

  -- 删除 user_profiles（auth.users 级的删除由 Supabase 管理 API 处理）
  DELETE FROM public.user_profiles WHERE id = user_id;
  DELETE FROM auth.users WHERE id = user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- 函数 2: 创建用户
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
BEGIN
  -- 权限校验
  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role = '管理员'
  ) THEN
    RETURN jsonb_build_object('error', '仅管理员可操作');
  END IF;

  -- 创建 auth 用户
  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    email_change,
    email_change_token_new,
    recovery_token
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    gen_random_uuid(),
    'authenticated',
    'authenticated',
    p_email,
    crypt(p_password, gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}',
    jsonb_build_object(
      'role', p_role,
      'site', p_site,
      'channel', p_channel,
      'display_name', p_display_name
    ),
    now(),
    now(),
    '',
    '',
    '',
    ''
  )
  RETURNING id INTO v_user_id;

  -- 创建 user_profile
  INSERT INTO public.user_profiles (id, role, site, channel, display_name)
  VALUES (v_user_id, p_role::public.user_role_type, NULLIF(p_site, '')::public.warehouse_type, NULLIF(p_channel, '')::public.channel_type, p_display_name);

  RETURN jsonb_build_object('success', true, 'user_id', v_user_id);
END;
$$;

-- 函数 3: 重置密码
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
  -- 权限校验
  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role = '管理员'
  ) THEN
    RETURN jsonb_build_object('error', '仅管理员可操作');
  END IF;

  UPDATE auth.users
  SET encrypted_password = crypt(new_password, gen_salt('bf'))
  WHERE id = user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;
