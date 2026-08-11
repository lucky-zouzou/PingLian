-- 销售表增加操作人姓名字段
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS operator_name TEXT NOT NULL DEFAULT '';
