import React from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { Header } from './Header';
import { useAuth } from '../contexts/AuthContext';
import { ROLES } from '../lib/constants';
import type { UserRole } from '../types/database';

type RouteId =
  | 'overview'
  | 'sales'
  | 'inventory'
  | 'sku'
  | 'production'
  | 'logistics'
  | 'tasks'
  | 'newproduct'
  | 'approval'
  | 'alerts'
  | 'log'
  | 'accounts';

interface NavItem {
  id: RouteId;
  label: string;
  path: string;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: '总览', path: '/overview', roles: ROLES },
  { id: 'sales', label: '销售', path: '/sales', roles: ROLES },
  { id: 'inventory', label: '库存', path: '/inventory', roles: ROLES },
  { id: 'production', label: '生产', path: '/production', roles: ROLES.filter(r => r !== '运营') },
  { id: 'logistics', label: '运输', path: '/logistics', roles: ['管理员', '供应链', '海运'] },
  { id: 'tasks', label: '任务', path: '/tasks', roles: ROLES },
  { id: 'newproduct', label: '新品计划', path: '/newproduct', roles: ROLES.filter(r => r !== '海运') },
  { id: 'approval', label: '审批', path: '/approval', roles: ['管理员', '运营', '供应链'] },
  { id: 'alerts', label: '预警中心', path: '/alerts', roles: ROLES },
  { id: 'log', label: '修改日志', path: '/log', roles: ROLES.filter(r => r !== '运营') },
  { id: 'accounts', label: '账户管理', path: '/accounts', roles: ['管理员'] },
  { id: 'sku', label: 'SKU 管理', path: '/sku', roles: ROLES },
];

export function Layout() {
  const { role } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(role!));

  // 如果当前路径不在可见导航中，保持在当前页（由路由守卫处理重定向）
  const isActive = (path: string) => {
    if (path === '/overview') return location.pathname === '/overview' || location.pathname === '/';
    return location.pathname === path || location.pathname.startsWith(path + '/');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* ===== 顶部 Header ===== */}
      <Header />

      {/* ===== 下方主体：侧边栏 + 内容区 ===== */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        {/* 侧边栏 */}
        <div
          style={{
            width: 200,
            background: '#fff',
            borderRight: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
          }}
        >
          {/* 导航菜单 */}
          <nav style={{ flex: 1, padding: '8px 8px', overflowY: 'auto' }}>
            {visibleNav.map((item) => (
              <button
                key={item.id}
                onClick={() => navigate(item.path)}
                style={{
                  width: '100%',
                  padding: '9px 14px',
                  textAlign: 'left',
                  background: isActive(item.path) ? '#eef2ff' : 'transparent',
                  color: isActive(item.path) ? '#6366f1' : '#475569',
                  border: 'none',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: isActive(item.path) ? 600 : 400,
                  marginBottom: 2,
                  transition: 'all 0.15s',
                }}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        {/* 内容区 */}
        <main
          style={{
            flex: 1,
            overflow: 'auto',
            padding: '24px 32px',
            background: '#f8fafc',
          }}
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
