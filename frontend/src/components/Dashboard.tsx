import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { SalesTab } from './sales/SalesTab';
import { InventoryTab } from './inventory/InventoryTab';
import { BatchesTab } from './batches/BatchesTab';
import { TasksTab } from './tasks/TasksTab';
import type { UserRole } from '../types/database';

type Tab = 'overview' | 'sales' | 'inventory' | 'production' | 'logistics' | 'tasks' | 'newproduct' | 'approval' | 'alerts' | 'log';

const NAV_ITEMS: { id: Tab; label: string; roles: UserRole[] }[] = [
  { id: 'overview', label: '总览', roles: ['管理员', '运营', '供应链', '工厂', '海运'] },
  { id: 'sales', label: '销售', roles: ['管理员', '运营', '供应链', '工厂', '海运'] },
  { id: 'inventory', label: '库存', roles: ['管理员', '运营', '供应链', '工厂', '海运'] },
  { id: 'production', label: '生产', roles: ['管理员', '供应链', '工厂', '海运'] },
  { id: 'logistics', label: '运输', roles: ['管理员', '供应链', '海运'] },
  { id: 'tasks', label: '任务', roles: ['管理员', '运营', '供应链', '工厂', '海运'] },
  { id: 'newproduct', label: '新品计划', roles: ['管理员', '运营', '供应链', '工厂'] },
  { id: 'approval', label: '审批', roles: ['管理员', '运营', '供应链'] },
  { id: 'alerts', label: '预警中心', roles: ['管理员', '运营', '供应链', '工厂', '海运'] },
  { id: 'log', label: '修改日志', roles: ['管理员', '供应链', '工厂', '海运'] },
];

export function Dashboard() {
  const { role, site, channel, displayName, isAdmin, siteScoped, logout } = useAuth();
  const [tab, setTab] = useState<Tab>('overview');

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(role!));

  React.useEffect(() => {
    if (!visibleNav.find((n) => n.id === tab)) {
      setTab('overview');
    }
  }, [role, tab, visibleNav]);

  return (
    <div style={{ display: 'flex', height: '100%' }}>
      {/* Sidebar */}
      <div style={{
        width: 200, background: '#fff', borderRight: '1px solid #e2e8f0',
        display: 'flex', flexDirection: 'column', flexShrink: 0,
      }}>
        <div style={{ padding: '20px 16px', borderBottom: '1px solid #f1f5f9' }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#6366f1' }}>Loong Jump</div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>供应链协同看板</div>
        </div>

        <div style={{ padding: '12px 16px', borderBottom: '1px solid #f1f5f9' }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b' }}>{displayName || role}</div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
            {role}
            {siteScoped && site && channel && ` · ${channel} · ${site}`}
          </div>
        </div>

        <nav style={{ flex: 1, padding: '8px 8px', overflowY: 'auto' }}>
          {visibleNav.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              style={{
                width: '100%', padding: '9px 14px', textAlign: 'left',
                background: tab === item.id ? '#eef2ff' : 'transparent',
                color: tab === item.id ? '#6366f1' : '#475569',
                border: 'none', borderRadius: 8, cursor: 'pointer',
                fontSize: 14, fontWeight: tab === item.id ? 600 : 400,
                marginBottom: 2, transition: 'all 0.15s',
              }}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div style={{ padding: '12px 16px', borderTop: '1px solid #f1f5f9' }}>
          <button onClick={logout} style={{
            width: '100%', padding: '8px 0', background: 'none',
            border: '1.5px solid #e2e8f0', borderRadius: 8,
            color: '#94a3b8', fontSize: 13, cursor: 'pointer',
          }}>退出登录</button>
        </div>
      </div>

      {/* Main content */}
      <div style={{ flex: 1, overflow: 'auto', padding: '24px 32px' }}>
        {tab === 'overview' && <OverviewTab />}
        {tab === 'sales' && <SalesTab />}
        {tab === 'inventory' && <InventoryTab />}
        {tab === 'production' && <BatchesTab />}
        {tab === 'tasks' && <TasksTab />}
        {tab === 'logistics' && <PlaceholderTab title="物流运输" />}
        {tab === 'newproduct' && <PlaceholderTab title="新品计划" />}
        {tab === 'approval' && <PlaceholderTab title="审批中心" />}
        {tab === 'alerts' && <PlaceholderTab title="预警中心" />}
        {tab === 'log' && <PlaceholderTab title="修改日志" />}
      </div>
    </div>
  );
}

// ---- Overview Tab ----
function OverviewTab() {
  const { role, site, channel, isAdmin, siteScoped } = useAuth();
  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', marginBottom: 20 }}>控制台总览</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 16 }}>
        <StatCard label="当前角色" value={role || ''} />
        {siteScoped && <StatCard label="所属站点" value={`${channel} · ${site}`} />}
        <StatCard label="权限范围" value={isAdmin ? '全部站点' : siteScoped ? '仅本账号' : '全部站点'} />
      </div>
      <div style={{ marginTop: 24, padding: '20px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600, color: '#1e293b', marginBottom: 12 }}>系统状态</h2>
        <div style={{ fontSize: 14, color: '#475569', lineHeight: 1.8 }}>
          <StatusRow label="Supabase 连接" status="pending" detail="请在 .env 中配置 VITE_SUPABASE_URL" />
          <StatusRow label="数据库迁移" status="pending" detail="需在 Supabase SQL Editor 中执行建表脚本" />
          <StatusRow label="用户账号" status="pending" detail="需创建 14 个用户账号" />
        </div>
        <div style={{ marginTop: 16, padding: '12px 16px', background: '#fefce8', borderRadius: 8, fontSize: 13, color: '#a16207', lineHeight: 1.6 }}>
          <strong>📋 上线前待办事项：</strong><br />
          1. 在 <a href="https://supabase.com" style={{ color: '#6366f1' }}>supabase.com</a> 创建项目<br />
          2. 在 SQL Editor 执行 supabase/migrations/00001_initial_schema.sql<br />
          3. 运行 node scripts/create-accounts.js 创建用户<br />
          4. 复制 .env.example 为 .env 并填入 Supabase 项目 URL 和 anon key<br />
          5. 部署到 Vercel
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ padding: '20px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12 }}>
      <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: '#1e293b' }}>{value}</div>
    </div>
  );
}

function StatusRow({ label, status, detail }: { label: string; status: 'ok' | 'pending' | 'error'; detail: string }) {
  const colors = { ok: '#22c55e', pending: '#f59e0b', error: '#ef4444' };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: colors[status], display: 'inline-block', flexShrink: 0 }} />
      <span style={{ fontWeight: 500 }}>{label}</span>
      <span style={{ color: '#94a3b8' }}>— {detail}</span>
    </div>
  );
}

function PlaceholderTab({ title }: { title: string }) {
  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', marginBottom: 8 }}>{title}</h1>
      <p style={{ color: '#94a3b8', fontSize: 14 }}>此模块将在后续迭代中完成迁移。</p>
    </div>
  );
}
