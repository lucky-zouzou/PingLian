// ============================================
// Database type definitions matching Supabase schema
// ============================================

export type UserRole = '管理员' | '运营' | '供应链' | '工厂' | '海运';
export type Warehouse = '印尼' | '菲律宾' | '越南' | '泰国' | '马来西亚';
export type Channel = 'TikTok' | 'Shopee' | '线下分销';
export type BatchStage = '计划提交' | '供应链确认' | '工厂生产' | '运营确认发货' | '海运在途' | '已到仓' | '上架' | '正式售卖';
export type ShipmentStage = '运营确认发货' | '海运在途' | '已到仓' | '上架' | '正式售卖';
export type SeaFreightSubStage = '装船' | '报关中' | '运输中' | '清关' | '卸船';
export type ShipConfirmSubStage = '供应链分配' | '运营确认' | '供应链发货';
export type TaskStatus = '待处理' | '进行中' | '已完成' | '已驳回';
export type TaskType = '日常任务' | '紧急插单申请' | '延期申请' | '备货计划审批' | '新品立项申请';
export type NewProductStage = '选款立项' | '运营市场调研' | 'AI内容种草测试' | '财务测算' | '打板确认' | '生产交付';
export type NewProductStatus = '进行中' | '已放弃' | '已完成';

// ============================================
// Table row types
// ============================================

export interface UserProfile {
  id: string; // matches auth.users.id
  role: UserRole;
  site: Warehouse | null;
  channel: Channel | null;
  display_name: string;
  email: string | null;
  created_at: string;
}

export interface AppConfig {
  key: string;
  value: string;
  updated_at: string;
}

export interface SkuPrice {
  sku: string;
  price: number;
  updated_at?: string;
  updated_by?: string;
}

export interface SalesRecord {
  id: string;
  date: string;
  site: Warehouse;
  channel: Channel;
  sku: string;
  qty: number;
  amount: number;
  creator_role: string;
  operator_name: string;
  created_at: string;
}

export interface InventoryRecord {
  id: string;
  warehouse: Warehouse;
  channel: Channel;
  sku: string;
  name: string;
  qty: number;
  arrived_at: string;
  updated_at: string;
}

export interface SkuCatalogItem {
  sku: string;
  name: string;
  created_at: string;
}

export interface BatchAllocation {
  site: Warehouse;
  qty: number;
}

export interface SiteConfirmation {
  [site: string]: {
    qty: number;
    confirmedBy: string;
    confirmedAt: string;
  };
}

export interface Shipment {
  id: string;
  qty: number;
  subStage: number;
  confirmedQty: number | null;
  allocations: BatchAllocation[] | null;
  shipSubStage: number | null;
  shipSubStageEnteredAt: string | null;
  proposedQty: number | null;
  proposedAllocations: BatchAllocation[] | null;
  proposedBy: string | null;
  proposedAt: string | null;
  siteConfirmations: SiteConfirmation | null;
  shipDepartedAt: string | null;
  etaAt: string | null;
  seaFreightSubStage: number | null;
  estimatedWarehouseAt: string | null;
  shippingOrderNo: string | null;
  delayNote: string;
  delayNoteBy: string | null;
  delayNoteAt: string | null;
  plannedDates: (string | null)[];
  actualDates: (string | null)[];
  createdAt: string;
}

export interface Batch {
  id: string;
  sku: string;
  name: string;
  type: '老款' | '新品';
  qty: number;
  factory: string;
  // Database uses snake_case column names
  current_stage: number;
  currentStage?: number; // alias for convenience
  submitted_at: string | null;
  submittedAt?: string | null;
  creator_role: string;
  creatorRole?: string;
  ship_departed_at: string | null;
  eta_at: string | null;
  sea_freight_sub_stage: number | null;
  estimated_warehouse_at: string | null;
  shipping_order_no: string | null;
  planned_dates: (string | null)[];
  actual_dates: (string | null)[];
  confirmed_qty: number | null;
  allocations: BatchAllocation[] | null;
  split_delivery: boolean;
  shipments: Shipment[];
  ship_sub_stage: number | null;
  ship_sub_stage_entered_at: string | null;
  proposed_qty: number | null;
  proposed_allocations: BatchAllocation[] | null;
  proposed_by: string | null;
  proposed_at: string | null;
  site_confirmations: SiteConfirmation | null;
  delay_note: string;
  delay_note_by: string | null;
  delay_note_at: string | null;
  note: string;
  urgent: boolean;
  created_at: string;
  updated_at: string;
}

export interface TaskLog {
  at: string;
  by: string;
  text: string;
}

export interface PlanSnapshot {
  month: string;
  items: {
    sku: string;
    name: string;
    total: number;
    bySite: { site: Warehouse; qty: number }[];
  }[];
}

export interface Task {
  id: string;
  title: string;
  department: string;
  assignee: string;
  site: Warehouse | null;
  // DB columns (snake_case — primary, matches Supabase return)
  due_date: string;
  type: TaskType;
  stage: number;
  status: TaskStatus;
  creator_role: string;
  created_at_date: string;
  log: TaskLog[];
  sku: string | null;
  qty: number | null;
  sku_name: string | null;
  is_stocking_plan_task: boolean;
  month: string | null;
  plan_snapshot: PlanSnapshot | null;
  created_at: string;
  updated_at: string;
  // camelCase aliases for backward compatibility
  dueDate?: string;
  creatorRole?: string;
  createdAt?: string;
  skuName?: string | null;
  isStockingPlanTask?: boolean;
  planSnapshot?: PlanSnapshot | null;
}

export interface NewProductStageData {
  [stageIndex: number]: {
    submittedBy: string;
    submittedAt: string;
    [key: string]: unknown;
  };
}

export interface NewProductProject {
  id: string;
  sku: string;
  name: string;
  qty: number;
  // DB columns (snake_case — primary, matches Supabase return)
  current_stage: number;
  status: NewProductStatus;
  created_at_date: string;
  creator_role: string;
  stage_entered_at: string;
  planned_dates: string[];
  stage_data: NewProductStageData;
  abandoned_at: string | null;
  abandon_reason: string | null;
  created_at: string;
  updated_at: string;
  // camelCase aliases for backward compatibility
  currentStage?: number;
  createdAt?: string;
  creatorRole?: string;
  stageEnteredAt?: string;
  plannedDates?: string[];
  stageData?: NewProductStageData;
  abandonedAt?: string | null;
  abandonReason?: string | null;
}

export interface MonthlyStockingSubmission {
  site: Warehouse;
  channel: Channel;
  month: string;
  submittedAt: string;
  submittedBy: string;
  items: { sku: string; name: string; qty: number }[];
}

export interface MonthlyPlanConfirmation {
  month: string;
  confirmedAt: string;
  confirmedBy: string;
}

export interface MonthlyPlanAdjustments {
  [month: string]: {
    [sku: string]: number;
  };
}

export interface ChangeLogEntry {
  id: string;
  at: string;
  role: string;
  operator: string;
  entity: string;
  entityId: string;
  action: string;
  detail: string;
}

export interface UndoEntry {
  key: string;
  prevValue: unknown;
  at: string;
}

// ============================================
// Database schema type (for Supabase client)
// ============================================

export interface Database {
  public: {
    Tables: {
      user_profiles: {
        Row: UserProfile;
        Insert: Omit<UserProfile, 'created_at'>;
        Update: Partial<Omit<UserProfile, 'id' | 'created_at'>>;
      };
      app_config: {
        Row: AppConfig;
        Insert: AppConfig;
        Update: Partial<AppConfig>;
      };
      sku_prices: {
        Row: SkuPrice;
        Insert: SkuPrice;
        Update: Partial<SkuPrice>;
      };
      sku_catalog: {
        Row: SkuCatalogItem;
        Insert: Omit<SkuCatalogItem, 'created_at'>;
        Update: Partial<Omit<SkuCatalogItem, 'sku' | 'created_at'>>;
      };
      sales: {
        Row: SalesRecord;
        Insert: Omit<SalesRecord, 'created_at'>;
        Update: Partial<Omit<SalesRecord, 'id' | 'created_at'>>;
      };
      inventory: {
        Row: InventoryRecord;
        Insert: Omit<InventoryRecord, 'updated_at'>;
        Update: Partial<Omit<InventoryRecord, 'id' | 'updated_at'>>;
      };
      batches: {
        Row: Batch;
        Insert: Omit<Batch, 'created_at' | 'updated_at'>;
        Update: Partial<Omit<Batch, 'id' | 'created_at' | 'updated_at'>>;
      };
      tasks: {
        Row: Task;
        Insert: Omit<Task, 'updated_at'>;
        Update: Partial<Omit<Task, 'id' | 'updated_at'>>;
      };
      new_product_projects: {
        Row: NewProductProject;
        Insert: Omit<NewProductProject, 'updated_at'>;
        Update: Partial<Omit<NewProductProject, 'id' | 'updated_at'>>;
      };
      monthly_stocking_submissions: {
        Row: MonthlyStockingSubmission;
        Insert: MonthlyStockingSubmission;
        Update: Partial<MonthlyStockingSubmission>;
      };
      monthly_plan_confirmations: {
        Row: MonthlyPlanConfirmation;
        Insert: MonthlyPlanConfirmation;
        Update: Partial<MonthlyPlanConfirmation>;
      };
      monthly_plan_adjustments: {
        Row: { month: string; adjustments: Record<string, number> };
        Insert: { month: string; adjustments: Record<string, number> };
        Update: Partial<{ adjustments: Record<string, number> }>;
      };
      change_log: {
        Row: ChangeLogEntry;
        Insert: Omit<ChangeLogEntry, 'id'>;
        Update: Partial<Omit<ChangeLogEntry, 'id'>>;
      };
    };
  };
}
