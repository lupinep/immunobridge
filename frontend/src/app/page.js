'use client';

import { AuthProvider, useAuth } from '../context/AuthContext';
import AuthScreen from '../components/auth/AuthScreen';
import FirstPasswordScreen from '../components/auth/FirstPasswordScreen';
import AppShell from '../components/shell/AppShell';
import Orb from '../components/ui/Orb';

function Root() {
  const { ready, user } = useAuth();
  if (!ready) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center">
        <Orb size={96} active />
      </div>
    );
  }
  if (!user) return <AuthScreen />;
  if (user.must_change_password) return <FirstPasswordScreen />;
  return <AppShell />;
}

export default function Page() {
  return (
    <AuthProvider>
      <Root />
    </AuthProvider>
  );
}
