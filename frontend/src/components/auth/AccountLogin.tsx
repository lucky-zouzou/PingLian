import { ButtonSpinner } from '../../components/LoadingSpinner';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { ROLES, ROLE_DESC, getChannelOwner, getAccountEmail } from '../../lib/constants';
import { supabase } from '../../lib/supabase';
import type { UserRole, Warehouse, Channel, UserProfile } from '../../types/database';

export function AccountLogin() {
  const { login, loginWithEmail } = useAuth();
  const navigate = useNavigate();

  // Dynamically fetch ALL accounts from database
  const [dbAccounts, setDbAccounts] = useState<UserProfile[]>([]);

  useEffect(() => {
    supabase.from('user_profiles').select('*').then(({ data, error }) => {
      if (error) console.error('加载账号列表失败:', error);
      else {
        setDbAccounts(data as UserProfile[] || []);
      }
    });
  }, []);

  // Separate accounts by role
  const allOpsAccounts = dbAccounts.filter((p) => p.role === '运营' && p.site && p.channel);
  const nonOpsAccounts = dbAccounts.filter((p) => p.role !== '运营');

  // Build ops account list purely from DB — each profile record is one account
  const OPS_ACCOUNTS = (() => {
    const seen = new Set<string>();
    const list: { key: string; site: Warehouse; channel: Channel; name: string; email: string }[] = [];
    for (const p of allOpsAccounts) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      const name = p.display_name || getChannelOwner(p.site as Warehouse, p.channel as Channel);
      const email = p.email || getAccountEmail('运营', p.site as Warehouse, p.channel as Channel);
      list.push({ key: p.id, site: p.site as Warehouse, channel: p.channel as Channel, name, email });
    }
    return list;
  })();

  const [step, setStep] = useState<'select-role' | 'enter-password'>('select-role');
  const [selectedRole, setSelectedRole] = useState<UserRole>('管理员');
  const [selectedOpsKey, setSelectedOpsKey] = useState('');
  const [pwd, setPwd] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const isOps = selectedRole === '运营';
  const selectedOpsAccount = isOps ? OPS_ACCOUNTS.find((a) => a.key === selectedOpsKey) : null;

  const handleRoleSelect = (role: UserRole) => {
    setSelectedRole(role);
    setError('');
    if (role === '运营' && OPS_ACCOUNTS.length > 0) {
      setSelectedOpsKey(OPS_ACCOUNTS[0].key);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwd.trim()) return;
    setLoading(true);
    setError('');

    if (isOps && selectedOpsAccount) {
      const result = await loginWithEmail(selectedOpsAccount.email, pwd);
      if (!result.success) { setError(result.error || '登录失败'); setLoading(false); return; }
    } else {
      const result = await login(selectedRole, null, null, pwd);
      if (!result.success) { setError(result.error || '登录失败'); setLoading(false); return; }
    }
    setLoading(false);
    navigate('/overview', { replace: true });
  };

  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      height: '100%', background: '#f1f5f9',
    }}>
      <div style={{
        background: '#fff', borderRadius: 16, padding: '36px 32px',
        width: 420, boxShadow: '0 4px 24px rgba(0,0,0,0.08)',
      }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#1e293b', margin: 0 }}>
            选择登录身份
          </h2>
          <p style={{ fontSize: 13, color: '#94a3b8', marginTop: 4 }}>
            请选择您的角色并输入密码
          </p>
        </div>

        {/* Step 1: Role Selection */}
        {step === 'select-role' && (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {ROLES.map((role) => {
                const roleAccounts = nonOpsAccounts.filter((p) => p.role === role);
                const count = role === '运营' ? OPS_ACCOUNTS.length : roleAccounts.length;
                return (
                <button
                  key={role}
                  onClick={() => handleRoleSelect(role)}
                  style={{
                    width: '100%', padding: '12px 16px', textAlign: 'left',
                    background: selectedRole === role ? '#eef2ff' : '#f8fafc',
                    border: `1.5px solid ${selectedRole === role ? '#6366f1' : '#e2e8f0'}`,
                    borderRadius: 10, cursor: 'pointer',
                    transition: 'all 0.15s',
                  }}
                >
                  <div style={{ fontWeight: 600, fontSize: 14, color: '#1e293b' }}>
                    {role}
                    <span style={{ fontSize: 12, color: '#6366f1', marginLeft: 8 }}>
                      （{count}个账号）
                    </span>
                  </div>
                  {roleAccounts.length > 0 && role !== '运营' && (
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                      {roleAccounts.map((p) => p.display_name).join('、')}
                    </div>
                  )}
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                    {ROLE_DESC[role] || ''}
                  </div>
                </button>
              )})}
            </div>

            {/* Operations: site + channel selector */}
            {isOps && (
              <div style={{ marginTop: 16, display: 'flex', gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>渠道</label>
                  <select
                    value={selectedOpsAccount?.channel || ''}
                    onChange={(e) => {
                      const ch = e.target.value as Channel;
                      const first = OPS_ACCOUNTS.find((a) => a.channel === ch);
                      if (first) setSelectedOpsKey(first.key);
                    }}
                    style={{
                      width: '100%', padding: '8px 10px', fontSize: 14,
                      border: '1.5px solid #e2e8f0', borderRadius: 8,
                      outline: 'none', background: '#fff',
                    }}
                  >
                    {[...new Set(OPS_ACCOUNTS.map((a) => a.channel))].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>站点 · 人员</label>
                  <select
                    value={selectedOpsKey}
                    onChange={(e) => setSelectedOpsKey(e.target.value)}
                    style={{
                      width: '100%', padding: '8px 10px', fontSize: 14,
                      border: '1.5px solid #e2e8f0', borderRadius: 8,
                      outline: 'none', background: '#fff',
                    }}
                  >
                    {OPS_ACCOUNTS.filter((a) => a.channel === (selectedOpsAccount?.channel || OPS_ACCOUNTS[0]?.channel)).map((a) => (
                      <option key={a.key} value={a.key}>{a.site} · {a.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <button
              onClick={() => setStep('enter-password')}
              style={{
                width: '100%', marginTop: 20, padding: '11px 0',
                background: '#6366f1', color: '#fff', border: 'none',
                borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: 'pointer',
              }}
            >
              下一步 · 输入密码
            </button>
          </>
        )}

        {/* Step 2: Password Entry */}
        {step === 'enter-password' && (
          <form onSubmit={handleSubmit}>
            <div style={{
              background: '#f8fafc', borderRadius: 10, padding: '12px 16px',
              marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8,
            }}>
              <span style={{ fontSize: 14, fontWeight: 600, color: '#1e293b' }}>
                {selectedRole}
              </span>
              {isOps && selectedOpsAccount && (
                <>
                  <span style={{ color: '#cbd5e1' }}>|</span>
                  <span style={{ fontSize: 13, color: '#475569' }}>
                    {selectedOpsAccount.channel} · {selectedOpsAccount.site}
                  </span>
                  <span style={{ color: '#cbd5e1' }}>|</span>
                  <span style={{ fontSize: 13, color: '#6366f1' }}>{selectedOpsAccount.name}</span>
                </>
              )}
              <button
                type="button"
                onClick={() => { setStep('select-role'); setError(''); }}
                style={{
                  marginLeft: 'auto', background: 'none', border: 'none',
                  color: '#6366f1', fontSize: 12, cursor: 'pointer',
                }}
              >
                更换
              </button>
            </div>

            <label style={{ fontSize: 13, fontWeight: 500, color: '#475569', display: 'block', marginBottom: 6 }}>
              账号密码
            </label>
            <input
              type="password"
              value={pwd}
              onChange={(e) => { setPwd(e.target.value); setError(''); }}
              placeholder="请输入密码"
              autoFocus
              style={{
                width: '100%', padding: '10px 14px', fontSize: 15,
                border: `1.5px solid ${error ? '#ef4444' : '#e2e8f0'}`,
                borderRadius: 10, outline: 'none',
                boxSizing: 'border-box',
              }}
            />
            {error && (
              <p style={{ color: '#ef4444', fontSize: 12, marginTop: 6 }}>{error}</p>
            )}

            <button
              type="submit"
              disabled={loading || !pwd.trim()}
              style={{
                width: '100%', marginTop: 18, padding: '11px 0',
                background: loading ? '#94a3b8' : '#6366f1',
                color: '#fff', border: 'none', borderRadius: 10,
                fontSize: 15, fontWeight: 600,
                cursor: loading ? 'not-allowed' : 'pointer',
              }}
            >
              {loading ? <ButtonSpinner text="登录中..." /> : '确认登录'}
            </button>

            <p style={{ fontSize: 11, color: '#94a3b8', marginTop: 12, textAlign: 'center' }}>
              默认密码是 88888888，首次登录后建议修改
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
