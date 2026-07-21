import React, { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import type { User } from '@supabase/supabase-js';
import type { UserRole, Warehouse, Channel } from '../types/database';
import { ROLE_DESC, getAccountKey, getAccountEmail, getChannelOwner } from '../lib/constants';

// ---- Types ----
export interface AuthState {
  user: User | null;
  role: UserRole | null;
  site: Warehouse | null;
  channel: Channel | null;
  displayName: string | null;
  isDoorUnlocked: boolean;
  isLoading: boolean;
  isAdmin: boolean;
  siteScoped: boolean;
}

interface AuthContextValue extends AuthState {
  unlockDoor: () => void;
  login: (role: UserRole, site: Warehouse | null, channel: Channel | null, password: string) => Promise<{ success: boolean; error?: string }>;
  loginWithEmail: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  changePassword: (newPassword: string) => Promise<{ success: boolean; error?: string }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// ---- Door password verification ----
async function verifyDoorPassword(password: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('app_config')
      .select('value')
      .eq('key', 'door_password')
      .single();

    if (error || !data) return false;
    // Simple comparison for door password (can be upgraded to bcrypt)
    return data.value === password;
  } catch {
    return false;
  }
}

// ---- Provider ----
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    role: null,
    site: null,
    channel: null,
    displayName: null,
    isDoorUnlocked: true,
    isLoading: true,
    isAdmin: false,
    siteScoped: false,
  });

  // Check existing session on mount
  useEffect(() => {
    const initAuth = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          const metadata = session.user.user_metadata;
          const role = (metadata?.role as UserRole) || null;
          const site = (metadata?.site as Warehouse) || null;
          const channel = (metadata?.channel as Channel) || null;
          setState({
            user: session.user,
            role,
            site,
            channel,
            displayName: (metadata?.display_name as string) || null,
            isDoorUnlocked: true,
            isLoading: false,
            isAdmin: role === '管理员',
            siteScoped: role === '运营',
          });
        } else {
          setState(s => ({ ...s, isLoading: false }));
        }
      } catch {
        setState(s => ({ ...s, isLoading: false }));
      }
    };
    initAuth();

    // Listen for auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        const metadata = session.user.user_metadata;
        const role = (metadata?.role as UserRole) || null;
        const site = (metadata?.site as Warehouse) || null;
        const channel = (metadata?.channel as Channel) || null;
        setState({
          user: session.user,
          role,
          site,
          channel,
          displayName: (metadata?.display_name as string) || null,
          isDoorUnlocked: true,
          isLoading: false,
          isAdmin: role === '管理员',
          siteScoped: role === '运营',
        });
      } else {
        setState({
          user: null, role: null, site: null, channel: null,
          displayName: null, isDoorUnlocked: true, isLoading: false,
          isAdmin: false, siteScoped: false,
        });
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const unlockDoor = useCallback(() => {
    setState(s => ({ ...s, isDoorUnlocked: true }));
  }, []);

  const login = useCallback(async (
    role: UserRole,
    site: Warehouse | null,
    channel: Channel | null,
    password: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      // Build email using the same format as create-accounts.js
      const email = getAccountEmail(role, site, channel);

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        return { success: false, error: '密码不正确，请重新输入' };
      }

      if (!data.user) {
        return { success: false, error: '登录失败，请重试' };
      }

      // Update last login
      await supabase.from('user_profiles').upsert({
        id: data.user.id,
        role,
        site,
        channel,
        display_name: role === '运营' && site && channel
          ? `${channel} · ${site} · ${getChannelOwner(site, channel)}`
          : role,
      }, { onConflict: 'id' });

      return { success: true };
    } catch (e) {
      return { success: false, error: '登录异常，请重试' };
    }
  }, []);

  const logout = useCallback(async () => {
    await supabase.auth.signOut();
    setState({
      user: null, role: null, site: null, channel: null,
      displayName: null, isDoorUnlocked: true, isLoading: false,
      isAdmin: false, siteScoped: false,
    });
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { success: false, error: '密码不正确，请重新输入' };
      if (!data.user) return { success: false, error: '登录失败，请重试' };
      return { success: true };
    } catch {
      return { success: false, error: '登录异常，请重试' };
    }
  }, []);

  const changePassword = useCallback(async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { success: false, error: error.message };
    return { success: true };
  }, []);

  const value: AuthContextValue = {
    ...state,
    unlockDoor,
    login,
    loginWithEmail,
    logout,
    changePassword,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ---- Hook ----
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
