import React from 'react';
import { useAuth } from '../contexts/AuthContext';

export function OverviewPage() {
  const { role, site, channel, isAdmin, siteScoped } = useAuth();

  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', marginBottom: 20 }}>控制台总览</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 16 }}>
        <StatCard label="当前角色" value={role || ''} />
        {siteScoped && <StatCard label="所属站点" value={`${channel} · ${site}`} />}
        <StatCard label="权限范围" value={isAdmin ? '全部站点' : siteScoped ? '仅本账号' : '全部站点'} />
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

