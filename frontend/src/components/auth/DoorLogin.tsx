import { ButtonSpinner } from '../../components/LoadingSpinner';
import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { verifyDoorPassword as checkDoorPwd } from '../../lib/api';

interface DoorLoginProps {
  onUnlock: () => void;
}

export function DoorLogin({ onUnlock }: DoorLoginProps) {
  const { unlockDoor } = useAuth();
  const [pwd, setPwd] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwd.trim()) return;

    setLoading(true);
    setError('');

    try {
      const valid = await checkDoorPwd(pwd);
      if (valid) {
        unlockDoor();
        onUnlock();
      } else {
        setError('口令不正确，请向管理员确认后重试');
      }
    } catch {
      setError('验证失败，请检查网络连接后重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      height: '100%', background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    }}>
      <div style={{
        background: '#fff', borderRadius: 16, padding: '40px 36px',
        width: 380, boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
      }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>
            Loong Jump
          </h1>
          <p style={{ fontSize: 13, color: '#94a3b8', marginTop: 6 }}>
            供应链协同看板
          </p>
        </div>

        <form onSubmit={handleSubmit}>
          <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>
            团队访问口令
          </label>
          <input
            type="password"
            value={pwd}
            onChange={(e) => { setPwd(e.target.value); setError(''); }}
            placeholder="请输入团队口令"
            autoFocus
            style={{
              width: '100%', padding: '10px 14px', fontSize: 15,
              border: `1.5px solid ${error ? '#ef4444' : '#e2e8f0'}`,
              borderRadius: 10, outline: 'none',
              boxSizing: 'border-box',
              transition: 'border-color 0.2s',
            }}
          />
          {error && (
            <p style={{ color: '#ef4444', fontSize: 12, marginTop: 6 }}>{error}</p>
          )}
          <button
            type="submit"
            disabled={loading || !pwd.trim()}
            style={{
              width: '100%', marginTop: 18, padding: '10px 0',
              background: loading ? '#94a3b8' : '#6366f1',
              color: '#fff', border: 'none', borderRadius: 10,
              fontSize: 15, fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer',
              transition: 'background 0.2s',
            }}
          >
            {loading ? <ButtonSpinner text="验证中..." /> : '进入系统'}
          </button>
        </form>
      </div>
    </div>
  );
}
