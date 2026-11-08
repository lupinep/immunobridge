'use client';

import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import Notice from '../ui/Notice';
import { Field, PasswordInput } from './AuthScreen';

/** Used at first sign-in (temporary password) and from the profile. */
export default function ChangePasswordForm({ currentLabel = 'Current password', onDone, submitLabel = 'Save new password' }) {
  const { changePassword } = useAuth();
  const [form, setForm] = useState({ current: '', next: '', repeat: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (form.next.length < 8) return setError('The new password must be at least 8 characters.');
    if (form.next !== form.repeat) return setError('The two new passwords are not the same.');
    setBusy(true);
    setError('');
    try {
      await changePassword(form.current, form.next);
      setForm({ current: '', next: '', repeat: '' });
      onDone?.();
    } catch (err) {
      setError(err.offline ? 'You are offline. Try again when connected.' : err.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label={currentLabel}>
        <PasswordInput value={form.current} onChange={set('current')} autoComplete="current-password" />
      </Field>
      <Field label="New password" hint="At least 8 characters. Only you should know it.">
        <PasswordInput value={form.next} onChange={set('next')} autoComplete="new-password" />
      </Field>
      <Field label="Type the new password again">
        <PasswordInput value={form.repeat} onChange={set('repeat')} autoComplete="new-password" />
      </Field>
      <Notice tone="danger">{error}</Notice>
      <button type="submit" disabled={busy} className="brand-fill press w-full h-[52px] rounded-2xl text-[15px] font-semibold disabled:opacity-60">
        {busy ? 'Saving…' : submitLabel}
      </button>
    </form>
  );
}
