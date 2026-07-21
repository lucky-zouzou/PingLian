import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import { LogOut } from 'lucide-react';

export function Header() {
  const { role, site, channel, displayName, isAdmin, siteScoped, logout } = useAuth();

  return (
    <header
      style={{
        height: 52,
        background: '#fff',
        borderBottom: '1px solid #e2e8f0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 24px',
        flexShrink: 0,
        zIndex: 10,
      }}
    >
      {/* 左侧：品牌 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 17, fontWeight: 700, color: '#6366f1', letterSpacing: -0.3 }}>
          Loong Jump
        </span>
        <span
          style={{
            fontSize: 12,
            color: '#94a3b8',
            background: '#f1f5f9',
            padding: '2px 8px',
            borderRadius: 4,
          }}
        >
          供应链协同看板
        </span>
      </div>

      {/* 右侧：当前账户 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>

        {/* 用户名 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* 头像占位 */}
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {(displayName || role || '?')[0]}
          </div>
          <div style={{ lineHeight: 1.2 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b' }}>
              {displayName || role || '未登录'}
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>
              {siteScoped && site && channel ? `${channel} · ${site}` : isAdmin ? '全部站点' : '全部站点'}
            </div>
          </div>
        </div>

        {/* 退出图标 */}
        <button
          onClick={logout}
          title="退出登录"
          style={{
            width: 32,
            height: 32,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#94a3b8',
            background: 'none',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            cursor: 'pointer',
            transition: 'all 0.15s',
            flexShrink: 0,
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = '#ef4444';
            e.currentTarget.style.borderColor = '#fecaca';
            e.currentTarget.style.background = '#fef2f2';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = '#94a3b8';
            e.currentTarget.style.borderColor = '#e2e8f0';
            e.currentTarget.style.background = 'none';
          }}
        >
          <LogOut size={16} />
        </button>
      </div>
    </header>
  );
}
