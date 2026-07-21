import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AccountLogin } from './components/auth/AccountLogin';
import { Layout } from './components/Layout';
import { OverviewPage } from './pages/Overview';
import { SalesPage } from './pages/Sales';
import { InventoryPage } from './pages/Inventory';
import { ProductionPage } from './pages/Production';
import { TasksPage } from './pages/Tasks';
import {
  LogisticsPage,
  NewProductPage,
  ApprovalPage,
  AlertsPage,
  ChangeLogPage,
} from './pages/Placeholder';
import { AccountManagePage } from './pages/AccountManage';

function AppContent() {
  const { isDoorUnlocked, user, role, isLoading } = useAuth();

  // ---- 加载中 ----
  if (isLoading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#1e293b', marginBottom: 8 }}>Loong Jump</div>
          <div style={{ fontSize: 13, color: '#94a3b8' }}>加载中...</div>
        </div>
      </div>
    );
  }

  // ---- 账号登录 ----
  if (!isDoorUnlocked || !user || !role) {
    return <AccountLogin />;
  }

  // ---- 已认证：路由 + 布局 ----
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/overview" replace />} />
        <Route path="overview" element={<OverviewPage />} />
        <Route path="sales" element={<SalesPage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="production" element={<ProductionPage />} />
        <Route path="logistics" element={<LogisticsPage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="newproduct" element={<NewProductPage />} />
        <Route path="approval" element={<ApprovalPage />} />
        <Route path="alerts" element={<AlertsPage />} />
        <Route path="log" element={<ChangeLogPage />} />
        <Route path="accounts" element={<AccountManagePage />} />
        <Route path="*" element={<Navigate to="/overview" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </BrowserRouter>
  );
}
