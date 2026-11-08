'use client';

import { useAuth } from '../../context/AuthContext';
import ChangePasswordForm from './ChangePasswordForm';
import { AuthLayout } from './AuthScreen';

/** Shown when the supervisor created this account with a temporary password. */
export default function FirstPasswordScreen() {
  const { user, signOut } = useAuth();
  return (
    <AuthLayout subtitle={`Welcome, ${user.full_name.split(' ')[0]}. Before you start, choose your own password.`}>
      <section className="glass rounded-4xl p-5 sm:p-6 rise">
        <h2 className="text-[19px] font-semibold tracking-tight mb-5">Choose your password</h2>
        <ChangePasswordForm currentLabel="Password your supervisor gave you" submitLabel="Continue" />
        <button onClick={signOut} className="mt-4 w-full text-center text-[13px] text-muted">Sign out</button>
      </section>
    </AuthLayout>
  );
}
