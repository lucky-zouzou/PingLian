import React, { useState, useEffect, useCallback } from 'react';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Trash2, UserPlus, RefreshCw, Key } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { fetchUserProfiles, deleteAccount, createAccount, resetAccountPassword } from '../lib/api';
import { ROLES, WAREHOUSES, ALL_CHANNELS, getAccountEmail } from '../lib/constants';
import type { UserProfile, UserRole, Warehouse, Channel } from '../types/database';

const ROLE_COLORS: Record<UserRole, string> = {
  '管理员': '#ef4444', '运营': '#6366f1', '供应链': '#f59e0b', '工厂': '#22c55e', '海运': '#06b6d4',
};

export function AccountManagePage() {
  const { isAdmin, user } = useAuth();
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  // --- New account form ---
  const [showAdd, setShowAdd] = useState(false);
  const [newRole, setNewRole] = useState<UserRole>('运营');
  const [newSite, setNewSite] = useState<Warehouse | ''>(WAREHOUSES[0]);
  const [newChannel, setNewChannel] = useState<Channel>('TikTok');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPwd, setNewPwd] = useState('88888888');

  // --- Reset password ---
  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null);
  const [resetPwd, setResetPwd] = useState('');

  const isOps = newRole === '运营';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchUserProfiles();
      setProfiles(data);
    } catch (e) {
      setError('加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const flash = (text: string) => { setMsg(text); setTimeout(() => setMsg(''), 3000); };

  // --- Delete ---
  const handleDelete = async (p: UserProfile) => {
    if (!window.confirm(`确定要删除账号「${p.display_name || p.role}」吗？此操作不可撤销。`)) return;
    const res = await deleteAccount(p.id);
    if (res.success) { flash('已删除'); load(); }
    else setError(res.error || '删除失败');
  };

  // --- Add ---
  const handleAdd = async () => {
    if (isOps && (!newSite || !newName.trim())) { setError('运营账号必须选择站点并填写姓名'); return; }
    if (!newPwd.trim() || newPwd.length < 4) { setError('密码至少 4 位'); return; }

    const res = await createAccount({
      email: newEmail.trim(), password: newPwd, role: newRole,
      site: isOps ? newSite as Warehouse : null,
      channel: isOps ? newChannel : null,
      displayName: isOps ? `${newChannel} · ${newSite} · ${newName.trim()}` : `${newRole}${newName.trim() ? '-' + newName.trim() : ''}`,
    });
    if (res.success) { flash('创建成功'); setShowAdd(false); load(); }
    else setError(res.error || '创建失败');
  };

  // --- Reset password ---
  const handleResetPwd = async () => {
    if (!resetTarget || !user) return;
    const res = await resetAccountPassword(user.id, resetTarget.id, resetPwd);
    if (res.success) { flash('密码已重置'); setResetTarget(null); }
    else setError(res.error || '重置失败');
  };

  if (!isAdmin) return <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>仅管理员可访问此页面</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>账户管理</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={load} style={outlineBtnStyle}><RefreshCw size={14} /> 刷新</button>
          <button onClick={() => {
            setError('');
            setNewEmail('');
            setNewRole('运营'); setNewSite(WAREHOUSES[0]); setNewChannel('TikTok'); setNewName(''); setNewPwd('88888888');
            setShowAdd(true);
          }} style={primaryBtnStyle}><UserPlus size={14} /> 新增账号</button>
        </div>
      </div>

      {/* Messages */}
      {msg && <div style={{ padding: '8px 14px', background: '#f0fdf4', color: '#166534', borderRadius: 8, fontSize: 13 }}>{msg}</div>}
      {error && <div style={{ padding: '8px 14px', background: '#fef2f2', color: '#dc2626', borderRadius: 8, fontSize: 13 }}>{error}</div>}

      {/* Table */}
      {loading ? (
        <div style={{ color: '#94a3b8' }}><LoadingSpinner /></div>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={thStyle}>角色</th>
                <th style={thStyle}>站点</th>
                <th style={thStyle}>渠道</th>
                <th style={thStyle}>显示名称</th>
                <th style={{ ...thStyle, textAlign: 'center' }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {profiles.map((p) => (
                <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={tdStyle}>
                    <span style={{
                      background: ROLE_COLORS[p.role] + '18', color: ROLE_COLORS[p.role],
                      padding: '2px 10px', borderRadius: 4, fontWeight: 600, fontSize: 12,
                    }}>{p.role}</span>
                  </td>
                  <td style={tdStyle}>{p.site || '—'}</td>
                  <td style={tdStyle}>{p.channel || '—'}</td>
                  <td style={tdStyle}>{p.display_name}</td>
                  <td style={{ ...tdStyle, textAlign: 'center' }}>
                    <button onClick={() => { setResetTarget(p); setResetPwd(''); }} style={miniBtnStyle} title="重置密码">
                      <Key size={13} /> 重置密码
                    </button>
                    <button onClick={() => handleDelete(p)} style={{ ...miniBtnStyle, color: '#ef4444', marginLeft: 6 }} title="删除账号">
                      <Trash2 size={13} /> 删除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ===== 新增账号弹窗 ===== */}
      {showAdd && (
        <div style={overlayStyle}>
          <div style={modalStyle}>
            <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 16 }}>新增账号</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={labelStyle}>角色</label>
                <select value={newRole} onChange={(e) => {
                  setNewRole(e.target.value as UserRole);
                }} style={inputStyle}>
                  {ROLES.map((r) => <option key={r}>{r}</option>)}
                </select>
              </div>
              {isOps && (
                <>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <div style={{ flex: 1 }}>
                      <label style={labelStyle}>站点</label>
                      <select value={newSite} onChange={(e) => {
                        setNewSite(e.target.value as Warehouse);
                      }} style={inputStyle}>
                        {WAREHOUSES.map((w) => <option key={w}>{w}</option>)}
                      </select>
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={labelStyle}>渠道</label>
                      <select value={newChannel} onChange={(e) => {
                        setNewChannel(e.target.value as Channel);
                      }} style={inputStyle}>
                        {ALL_CHANNELS.filter((c) => c !== '线下分销').map((c) => <option key={c}>{c}</option>)}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>负责人姓名</label>
                    <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="如：谭雪" style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>邮箱（可选）</label>
                    <input value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="xxx@loongjump.internal" style={inputStyle} />
                  </div>
                </>
              )}
              {!isOps && (
                <div>
                  <label style={labelStyle}>姓名（可选）</label>
                  <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="如：李红平" style={inputStyle} />
                </div>
              )}
              <div>
                <label style={labelStyle}>初始密码</label>
                <input value={newPwd} disabled style={{ ...inputStyle, background: '#f1f5f9', color: '#94a3b8', cursor: 'not-allowed' }} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 18, justifyContent: 'flex-end' }}>
              <button onClick={() => setShowAdd(false)} style={outlineBtnStyle}>取消</button>
              <button onClick={handleAdd} style={primaryBtnStyle}>确认创建</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== 重置密码弹窗 ===== */}
      {resetTarget && (
        <div style={overlayStyle}>
          <div style={modalStyle}>
            <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 16 }}>
              重置密码 · {resetTarget.display_name || resetTarget.role}
            </h3>
            <div>
              <label style={labelStyle}>新密码</label>
              <input value={resetPwd} onChange={(e) => setResetPwd(e.target.value)} style={inputStyle} />
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 18, justifyContent: 'flex-end' }}>
              <button onClick={() => setResetTarget(null)} style={outlineBtnStyle}>取消</button>
              <button onClick={handleResetPwd} style={primaryBtnStyle}>确认重置</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- Shared styles ----
const thStyle: React.CSSProperties = { textAlign: 'left', padding: '10px 14px', fontWeight: 600, color: '#64748b', fontSize: 12 };
const tdStyle: React.CSSProperties = { padding: '9px 14px', color: '#334155' };

const primaryBtnStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6,
  padding: '8px 16px', background: '#6366f1', color: '#fff',
  border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer',
};
const outlineBtnStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6,
  padding: '8px 16px', background: '#fff', color: '#475569',
  border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, cursor: 'pointer',
};
const miniBtnStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 3,
  padding: '4px 10px', background: 'transparent', color: '#6366f1',
  border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 12, cursor: 'pointer',
};
const labelStyle: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 500, color: '#475569', marginBottom: 4 };
const inputStyle: React.CSSProperties = {
  width: '100%', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8,
  fontSize: 13, outline: 'none', boxSizing: 'border-box',
};
const overlayStyle: React.CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.3)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
};
const modalStyle: React.CSSProperties = {
  background: '#fff', borderRadius: 14, padding: '24px', width: 400,
  boxShadow: '0 12px 40px rgba(0,0,0,0.15)',
};
