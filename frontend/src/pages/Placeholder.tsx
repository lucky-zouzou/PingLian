import React from 'react';

interface PlaceholderPageProps {
  title: string;
  description?: string;
}

export function PlaceholderPage({ title, description }: PlaceholderPageProps) {
  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', marginBottom: 8 }}>{title}</h1>
      <p style={{ color: '#94a3b8', fontSize: 14 }}>
        {description || '此模块将在后续迭代中完成迁移。'}
      </p>
    </div>
  );
}

// 预定义占位页
// 物流运输使用实际组件（从原型迁移完成）
export { LogisticsTab as LogisticsPage } from '../components/logistics/LogisticsTab';

// 预警中心使用实际组件
export { AlertsPage } from './AlertsPage';

// Placeholder 文件：所有模块已完成迁移，此文件保留为向后兼容
