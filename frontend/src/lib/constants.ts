import type { Warehouse, Channel, UserRole, BatchStage, TaskType } from '../types/database';

// ---- 站点 & 渠道 ----
export const WAREHOUSES: Warehouse[] = ['印尼', '菲律宾', '越南', '泰国', '马来西亚'];
export const ALL_CHANNELS: Channel[] = ['Shopee', 'TikTok', '线下分销'];

export const SITE_SHARE: Record<Warehouse, number> = {
  '印尼': 0.45, '菲律宾': 0.18, '越南': 0.13, '泰国': 0.11, '马来西亚': 0.13,
};

export const SITE_CHANNELS: Record<Warehouse, { name: Channel; share: number }[]> = {
  '印尼': [{ name: 'Shopee', share: 0.5 }, { name: 'TikTok', share: 0.35 }, { name: '线下分销', share: 0.15 }],
  '菲律宾': [{ name: 'Shopee', share: 0.6 }, { name: 'TikTok', share: 0.4 }],
  '越南': [{ name: 'Shopee', share: 0.6 }, { name: 'TikTok', share: 0.4 }],
  '泰国': [{ name: 'Shopee', share: 0.6 }, { name: 'TikTok', share: 0.4 }],
  '马来西亚': [{ name: 'Shopee', share: 0.6 }, { name: 'TikTok', share: 0.4 }],
};

// ---- 角色 ----
export const ROLES: UserRole[] = ['管理员', '运营', '供应链', '工厂', '海运'];

export const ROLE_DESC: Record<UserRole, string> = {
  '管理员': '最高权限：可查看并操作全部站点的汇总数据',
  '运营': '渠道运营角色，需选择所属站点+渠道账号：仅可查看与操作本账号对应站点/渠道的销售数据',
  '供应链': '总部职能角色，统筹全部站点：可提交任务数据，仅可修改自己提交或由供应链负责的数据',
  '工厂': '总部职能角色，统筹全部站点：可提交任务数据，仅可修改自己提交或由工厂负责的数据',
  '海运': '总部职能角色，专职海运物流跟踪：负责海运在途环节的审核、状态跟踪与异常反馈',
};

// ---- 批次环节 ----
export const BATCH_STAGES: BatchStage[] = [
  '计划提交', '供应链确认', '工厂生产', '运营确认发货',
  '海运在途', '已到仓', '上架', '正式售卖',
];

export const STAGE_OWNER: UserRole[] = ['运营', '供应链', '工厂', '运营', '海运', '海运', '海运', '海运'];

export const STAGE_TARGET_DAYS: (number | null)[] = [null, 3, 30, null, null, 3, 2, null];

// ---- 海运子阶段 ----
export const SEA_FREIGHT_SUB_STAGES = ['装船', '报关中', '运输中', '清关', '卸船'];
export const SEA_FREIGHT_SUB_STAGE_DAYS = [2, 3, 15, 3, 2];
export const SEA_FREIGHT_STAGE_INDEX = 4;

// ---- 运营确认发货子阶段 ----
export const SHIP_CONFIRM_STAGE_INDEX = 3;
export const SHIP_CONFIRM_SUB_STAGES = ['供应链分配', '运营确认', '供应链发货'];
export const SHIP_CONFIRM_SUB_STAGE_OWNER: UserRole[] = ['供应链', '运营', '供应链'];
export const SHIP_CONFIRM_SUB_STAGE_DAYS = [2, 1, 1];

// ---- 分批交付 ----
export const SHIPMENT_STAGES = ['运营确认发货', '海运在途', '已到仓', '上架', '正式售卖'];
export const SHIPMENT_STAGE_OWNER: UserRole[] = ['运营', '海运', '海运', '海运', '海运'];
export const SHIPMENT_STAGE_TARGET_DAYS: (number | null)[] = [4, null, 3, 2, null];

// ---- 任务 ----
export const TASK_STAGES_NORMAL = ['待处理', '进行中', '已完成'];
export const TASK_STAGES_APPROVAL = ['提交申请', '供应链评估', '审批确认', '执行完成'];

export const APPROVAL_TASK_TYPES: TaskType[] = ['紧急插单申请', '延期申请', '备货计划审批', '新品立项申请'];
export const isApprovalTaskType = (type: TaskType) => APPROVAL_TASK_TYPES.includes(type);

// 可通过创建模态框直接创建的审批类型（排除备货计划审批，它由月度备货流程自动生成）
export const CREATABLE_APPROVAL_TYPES = APPROVAL_TASK_TYPES.filter(t => t !== '备货计划审批');

// 审批阶段负责人
export const TASK_APPROVAL_STAGE_OWNER: UserRole[] = ['运营', '供应链', '管理员', '运营'];

// ---- 新品孵化 ----
export const NEW_PRODUCT_STAGES = ['选款立项', '运营市场调研', 'AI内容种草测试', '财务测算', '打板确认', '生产交付'];
export const NEW_PRODUCT_STAGE_DAYS: (number | null)[] = [2, 2, 7, 2, 10, null];
export const NEW_PRODUCT_STAGE_OWNER: UserRole[] = ['管理员', '运营', '运营', '管理员', '工厂', '供应链'];
export const NEW_PRODUCT_GATE_STAGES = [2, 3];

// ---- 工厂 ----
export const FACTORIES = {
  '广州奥宇': { name: '广州奥宇', location: '广东·广州', role: '主力代工厂', note: '承接老款批量生产与新品打样', owner: '蔡总' },
};
export const DEFAULT_FACTORY = '广州奥宇';

// ---- 人员配置 ----
export const SITE_OWNERS: Record<Warehouse, string> = {
  '印尼': '谭雪', '菲律宾': '张禹', '越南': '张禹', '泰国': '刘莎', '马来西亚': '谭雪',
};

export const CHANNEL_OPERATORS: Record<string, Record<Warehouse, string>> = {
  'TikTok': { '印尼': '谭雪', '马来西亚': '谭雪', '菲律宾': '张禹', '越南': '张禹', '泰国': '刘莎' },
  'Shopee': { '印尼': '刘清', '马来西亚': '刘清', '菲律宾': '陈莹', '泰国': '郑少军', '越南': '郑少军' },
};

export const CHANNEL_TEAM_LEADS: Record<string, string> = { 'TikTok': '谭雪', 'Shopee': '刘清' };

export const MANAGEMENT_ROLES = [
  { role: '运营主管', name: '陈红霞' },
  { role: '供应链主管', name: '李红平' },
  { role: '新品开发负责人', name: '李伟青' },
  { role: '工厂生产负责人', name: '蔡总（广州奥宇）' },
  { role: '海运负责人', name: '向文桃' },
  { role: '财务负责人', name: '江电' },
];

export const getChannelOwner = (site: Warehouse, channel: Channel): string =>
  (CHANNEL_OPERATORS[channel] && CHANNEL_OPERATORS[channel][site]) || SITE_OWNERS[site] || '—';

// ---- 其他 ----
export const ARCHIVE_AFTER_DAYS = 14;
export const SELLTHROUGH_ALERT_DAYS = 45;
export const DEFAULT_UNIT_PRICE = 95;
export const DEFAULT_BATCH_QTY = 3000;        // 新品孵化/批次默认生产数量
export const AGING_OVERDUE_DAYS = 60;         // 库龄超期阈值
export const AGING_WARN_DAYS = 30;            // 库龄预警阈值

// 批次计划日期偏移（从 submitted_at 起算，共 8 个阶段）
export const BATCH_PLANNED_DATE_OFFSETS = [0, 3, 33, 37, 49, 51, 53, 55];

// 审批任务类型→默认截止日偏移（天）
export const APPROVAL_TYPE_DUE_DAYS: Record<string, number> = {
  '紧急插单申请': 2,
  '新品立项申请': 5,
  '延期申请': 3,
};
export const APPROVAL_DEFAULT_DUE_DAYS = 5;   // 非审批类默认截止偏移
export const APP_PASSWORD = '88888888';
export const DEFAULT_ACCOUNT_PASSWORD = '88888888';
export const WAREHOUSE_STAGE_INDEX = 5;

// ---- 责任部门（可在任务/审批中担任负责人的角色子集） ----
export const DEPARTMENTS = ['运营', '供应链', '工厂'];

// ---- 任务预设模板 ----
export interface TaskPreset { label: string; title: string; type: string; department: string; }
export const TASK_PRESETS_APPROVAL: TaskPreset[] = [
  { label: '断货紧急插单', title: '断货预警：申请紧急插单', type: '紧急插单申请', department: '供应链' },
  { label: '新品立项申请', title: '新品首批备货立项申请', type: '新品立项申请', department: '供应链' },
  { label: '延期申请', title: '生产/发货延期申请', type: '延期申请', department: '供应链' },
];
export const TASK_PRESETS_FULL: TaskPreset[] = [
  ...TASK_PRESETS_APPROVAL,
  { label: '超期库存清仓', title: '超期库存清仓方案', type: '日常任务', department: '运营' },
  { label: '日常巡检', title: '日常库存/销售巡检', type: '日常任务', department: '运营' },
];

// ---- 站点英文缩写 ----
const SITE_CODE: Record<Warehouse, string> = {
  '印尼': 'id', '菲律宾': 'ph', '越南': 'vn', '泰国': 'th', '马来西亚': 'my',
};

// ---- 助手函数 ----
export const getAccountKey = (role: UserRole, site?: Warehouse | null, channel?: Channel | null): string =>
  role === '运营' ? `运营|${channel}|${site}` : role;

/** 根据角色+站点+渠道生成对应的 Supabase Auth 登录邮箱 */
export const getAccountEmail = (role: UserRole, site?: Warehouse | null, channel?: Channel | null): string => {
  if (role === '运营' && site && channel) {
    const ch = channel.toLowerCase();
    const sc = SITE_CODE[site] || '??';
    return `ops-${ch}-${sc}@loongjump.internal`;
  }
  const roleMap: Record<UserRole, string> = {
    '管理员': 'admin',
    '供应链': 'supply-chain',
    '工厂': 'factory',
    '海运': 'shipping',
    '运营': 'ops', // fallback
  };
  return `${roleMap[role]}@loongjump.internal`;
};
