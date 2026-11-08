'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, loadSession, onUnauthorized, saveSession } from '../lib/api';
import { syncPhrases } from '../lib/offlineCache';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ ready: false, user: null });

  const signOutLocally = useCallback(() => {
    saveSession(null);
    setState({ ready: true, user: null });
  }, []);

  useEffect(() => {
    const session = loadSession();
    setState({ ready: true, user: session?.user ?? null });
    if (session?.token) {
      // Refresh the profile; keep the cached one when offline (field use).
      api('/auth/me')
        .then((user) => {
          saveSession({ ...session, user });
          setState({ ready: true, user });
        })
        .catch(() => {});
      syncPhrases().catch(() => {});
    }
    return onUnauthorized(signOutLocally);
  }, [signOutLocally]);

  const begin = useCallback(({ token, user }) => {
    saveSession({ token, user });
    setState({ ready: true, user });
    syncPhrases().catch(() => {});
  }, []);

  const value = useMemo(() => ({
    ...state,
    role: state.user?.role,
    isSupervisor: state.user?.role === 'supervisor',
    // Reviewers check Hausa translations; supervisors can too.
    canReview: ['reviewer', 'supervisor'].includes(state.user?.role),
    signIn: async (username, password) =>
      begin(await api('/auth/login', { method: 'POST', json: { username, password } })),
    register: async (form) => begin(await api('/auth/register', { method: 'POST', json: form })),
    changePassword: async (currentPassword, newPassword) =>
      begin(await api('/auth/password', {
        method: 'POST',
        json: { current_password: currentPassword, new_password: newPassword },
      })),
    signOut: async () => {
      await api('/auth/logout', { method: 'POST' }).catch(() => {});
      signOutLocally();
    },
  }), [state, begin, signOutLocally]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
