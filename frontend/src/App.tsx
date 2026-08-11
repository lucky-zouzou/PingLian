import React, { Suspense, lazy } from 'react';
import { LoadingSpinner } from './components/LoadingSpinner';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AccountLogin } from './components/auth/AccountLogin';
import { Layout } from './components/Layout';

// ============================================
// 路由级代码分割（Lazy Loading）
// 每个页面独立 chunk，按需加载，减少首屏体积
// ============================================
const OverviewPage = lazy(() =>
  import('./pages/Overview').then(m => ({ default: m.OverviewPage }))
);
const SalesPage = lazy(() =>
  import('./pages/Sales').then(m => ({ default: m.SalesPage }))
);
const InventoryPage = lazy(() =>
  import('./pages/Inventory').then(m => ({ default: m.InventoryPage }))
);
const ProductionPage = lazy(() =>
  import('./pages/Production').then(m => ({ default: m.ProductionPage }))
);
const TasksPage = lazy(() =>
  import('./pages/Tasks').then(m => ({ default: m.TasksPage }))
);
const AccountManagePage = lazy(() =>
  import('./pages/AccountManage').then(m => ({ default: m.AccountManagePage }))
);
const SkuPage = lazy(() =>
  import('./pages/Sku').then(m => ({ default: m.SkuPage }))
);

// Placeholder 页面（桶文件多个导出，需要 .then 映射）
const LogisticsPage = lazy(() =>
  import('./pages/Placeholder').then(m => ({ default: m.LogisticsPage }))
);
const NewProductPage = lazy(() =>
  import('./pages/NewProductPage').then(m => ({ default: m.NewProductPage }))
);
const ApprovalPage = lazy(() =>
  import('./pages/ApprovalPage').then(m => ({ default: m.ApprovalPage }))
);
const AlertsPage = lazy(() =>
  import('./pages/Placeholder').then(m => ({ default: m.AlertsPage }))
);
const ChangeLogPage = lazy(() =>
  import('./pages/ChangeLogPage').then(m => ({ default: m.ChangeLogPage }))
);

function AppContent() {
  const { user, role, isLoading } = useAuth();

  // ---- 加载中 ----
  if (isLoading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#1e293b', marginBottom: 20 }}>Loong Jump</div>
          <LoadingSpinner text="" />
        </div>
      </div>
    );
  }

  // ---- 账号登录 ----
  if (!user || !role) {
    return <AccountLogin />;
  }

  // ---- 已认证：路由 + 布局 ----
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/overview" replace />} />
        <Route path="overview" element={<LazyPage><OverviewPage /></LazyPage>} />
        <Route path="sales" element={<LazyPage><SalesPage /></LazyPage>} />
        <Route path="inventory" element={<LazyPage><InventoryPage /></LazyPage>} />
        <Route path="sku" element={<LazyPage><SkuPage /></LazyPage>} />
        <Route path="production" element={<LazyPage><ProductionPage /></LazyPage>} />
        <Route path="logistics" element={<LazyPage><LogisticsPage /></LazyPage>} />
        <Route path="tasks" element={<LazyPage><TasksPage /></LazyPage>} />
        <Route path="newproduct" element={<LazyPage><NewProductPage /></LazyPage>} />
        <Route path="approval" element={<LazyPage><ApprovalPage /></LazyPage>} />
        <Route path="alerts" element={<LazyPage><AlertsPage /></LazyPage>} />
        <Route path="log" element={<LazyPage><ChangeLogPage /></LazyPage>} />
        <Route path="accounts" element={<LazyPage><AccountManagePage /></LazyPage>} />
        <Route path="*" element={<Navigate to="/overview" replace />} />
      </Route>
    </Routes>
  );
}

// ---- Lazy Page 包装器：为每个懒加载页面提供独立 Suspense 边界 ----
function LazyPage({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 64 }}>
        <div style={{ textAlign: 'center' }}>
          <LoadingSpinner text="加载页面..." />
        </div>
      </div>
    }>
      {children}
    </Suspense>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
