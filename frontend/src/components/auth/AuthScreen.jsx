'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import Orb from '../ui/Orb';
import Notice from '../ui/Notice';
import { CrossMark, EyeIcon, EyeOffIcon, ShieldIcon } from '../ui/Icons';

const EMPTY = { full_name: '', username: '', facility: '', password: '' };

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="block text-[13px] font-medium mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-[12px] text-muted mt-1.5">{hint}</span>}
    </label>
  );
}

export function PasswordInput({ value, onChange, autoComplete, placeholder = '••••••••' }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        className="field pr-12"
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute right-2 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full flex items-center justify-center text-muted"
      >
        {visible ? <EyeOffIcon /> : <EyeIcon />}
      </button>
    </div>
  );
}

export function AuthLayout({ children, subtitle }) {
  return (
    <main className="min-h-[100dvh] flex flex-col max-w-md mx-auto px-5 safe-top pb-[calc(var(--safe-bottom)+24px)]">
      <section className="flex flex-col items-center text-center pt-6 pb-8">
        <div className="relative">
          <Orb size={132} />
          <span className="absolute inset-0 flex items-center justify-center text-brand-deep/80">
            <CrossMark size={34} />
          </span>
        </div>
        <h1 className="mt-6 text-[30px] font-bold tracking-tight">ImmunoBridge</h1>
        <p className="mt-2 text-[15px] text-muted max-w-[19rem] leading-relaxed">{subtitle}</p>
      </section>
      {children}
      <p className="mt-auto pt-8 text-center text-[12px] text-muted">
        For authorised health workers · Nasarawa State immunization programme
      </p>
    </main>
  );
}

/**
 * Sign in. On a brand-new server (no accounts yet) this becomes a one-time
 * set-up that creates the supervisor; everyone else is added by the supervisor.
 */
export default function AuthScreen() {
  const { signIn, register } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [serverConfig, setServerConfig] = useState(null);

  useEffect(() => {
    api('/auth/config')
      .then(setServerConfig)
      .catch(() => setServerConfig({ offline: true }));
  }, []);

  const setup = Boolean(serverConfig?.setup_required);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const validate = () => {
    if (setup && form.full_name.trim().length < 2) return 'Please enter your full name.';
    if (form.username.trim().length < 3) return 'Username must be at least 3 characters.';
    if (setup && form.password.length < 8) return 'Password must be at least 8 characters.';
    if (!form.password) return 'Please enter your password.';
    return '';
  };

  const submit = async (e) => {
    e.preventDefault();
    const problem = validate();
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    try {
      if (setup) {
        await register({
          full_name: form.full_name,
          username: form.username,
          password: form.password,
          facility: form.facility || null,
        });
      } else {
        await signIn(form.username, form.password);
      }
    } catch (err) {
      setError(err.offline ? 'Cannot reach the server. Check your connection and try again.' : err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <AuthLayout subtitle="Speak with every household in their own language during immunization campaigns.">
      <section className="glass rounded-4xl p-5 sm:p-6 rise">
        <h2 className="text-[19px] font-semibold tracking-tight">{setup ? 'Set up ImmunoBridge' : 'Sign in'}</h2>
        {setup && (
          <p className="mt-1.5 flex items-start gap-2 text-[13px] text-muted leading-snug">
            <ShieldIcon size={16} className="mt-px shrink-0 text-brand" />
            Create the supervisor account. You will add your team from your profile afterwards.
          </p>
        )}

        <form onSubmit={submit} className="space-y-4 mt-5" noValidate>
          {setup && (
            <Field label="Full name">
              <input className="field" value={form.full_name} onChange={set('full_name')} autoComplete="name" placeholder="Amina Bello" required />
            </Field>
          )}
          <Field label="Username">
            <input
              className="field"
              value={form.username}
              onChange={set('username')}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="amina.bello"
              required
            />
          </Field>
          {setup && (
            <Field label="Health facility" hint="Optional · e.g. Keffi PHC, Lafia LGA">
              <input className="field" value={form.facility} onChange={set('facility')} autoComplete="organization" placeholder="Primary health care centre" />
            </Field>
          )}
          <Field label="Password" hint={setup ? 'At least 8 characters.' : undefined}>
            <PasswordInput value={form.password} onChange={set('password')} autoComplete={setup ? 'new-password' : 'current-password'} />
          </Field>

          <Notice tone="danger">{error}</Notice>

          <button type="submit" disabled={busy || !serverConfig} className="brand-fill press w-full h-[52px] rounded-2xl text-[15px] font-semibold disabled:opacity-60">
            {busy ? 'Please wait…' : setup ? 'Create supervisor account' : 'Sign in'}
          </button>
        </form>

        {!setup && !serverConfig?.offline && (
          <p className="mt-4 text-center text-[13px] text-muted">No account? Ask your supervisor to add you.</p>
        )}
        {serverConfig?.offline && (
          <Notice className="mt-4">The server is unreachable. You can sign in once you are back online.</Notice>
        )}
      </section>
    </AuthLayout>
  );
}
