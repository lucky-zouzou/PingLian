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
export function LogisticsPage() {
  return <PlaceholderPage title="物流运输" description="海运在途跟踪、船期管理等功能将在后续迭代中完成迁移。" />;
}

export function NewProductPage() {
  return <PlaceholderPage title="新品计划" description="新品孵化项目（选款→调研→AI测试→财务→打板→生产）将在后续迭代中完成迁移。" />;
}

export function ApprovalPage() {
  return <PlaceholderPage title="审批中心" description="紧急插单、延期申请、备货计划、新品立项等审批流转将在后续迭代中完成迁移。" />;
}

export function AlertsPage() {
  return <PlaceholderPage title="预警中心" description="库存滞销预警、环节超时预警等功能将在后续迭代中完成迁移。" />;
}

export function ChangeLogPage() {
  return <PlaceholderPage title="修改日志" description="操作审计日志查看功能将在后续迭代中完成迁移。" />;
}
