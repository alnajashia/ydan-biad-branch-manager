import { createContext, useCallback, useContext, useState } from 'react';
import { authApi } from '../api/endpoints';
import { tokenStore } from '../api/client';

const AuthContext = createContext(null);

// This console serves exactly two roles: branch managers and branch
// employees (they share one repo, role-gated UI). Every other role is
// refused at login with an honest message — and the backend enforces
// role + branch scoping server-side on every endpoint; the UI gating
// here is only a second layer, never the enforcement.
export const CONSOLE_ROLES = ['branch_manager', 'employee'];

const ROLE_REFUSAL = {
  admin: 'حساب مدير النظام يستخدم لوحة الأدمن (ydan-biad-web)، وليس كونسول الفرع هذا.',
  customer: 'حسابات العملاء تستخدم تطبيق «يداً بيد» للجوال، وليس هذا الكونسول.',
  courier: 'حسابات الموصلين تستخدم تطبيق التوصيل للجوال، وليس هذا الكونسول.',
  driver: 'حسابات السائقين تستخدم تطبيق السائق للجوال، وليس هذا الكونسول.',
  warehouse_keeper: 'حساب أمين المخزن يستخدم كونسول أمين المخزن (ydan-biad-warehouse-keeper)، وليس كونسول الفرع هذا.',
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => tokenStore.user);

  const login = useCallback(async (phone, password) => {
    const data = await authApi.login(phone, password);
    if (!CONSOLE_ROLES.includes(data.user?.role)) {
      // Do not persist tokens for roles this console is not built for.
      const err = new Error(
        ROLE_REFUSAL[data.user?.role] ||
          'هذا الحساب غير مصرّح له باستخدام كونسول الفرع. الكونسول مخصص لمديري الفروع وموظفي الفروع فقط.',
      );
      err.code = 'ROLE_NOT_ALLOWED';
      throw err;
    }
    tokenStore.save(data);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try { await authApi.logout(); } catch { /* session may already be gone */ }
    tokenStore.clear();
    setUser(null);
    window.location.hash = '#/login';
  }, []);

  const refreshUser = useCallback(async () => {
    const data = await authApi.me();
    const fresh = data.data || data;
    tokenStore.save({ user: fresh });
    setUser(fresh);
    return fresh;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        logout,
        refreshUser,
        isBranchManager: user?.role === 'branch_manager',
        isEmployee: user?.role === 'employee',
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
