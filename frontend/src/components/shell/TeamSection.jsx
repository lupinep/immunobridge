'use client';

import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { ROLE_LABELS } from '../../lib/translate';
import Avatar from '../ui/Avatar';
import Notice from '../ui/Notice';
import { PlusIcon } from '../ui/Icons';

const ROLE_HELP = {
  worker: 'Uses the translator',
  reviewer: 'Checks Hausa and records voices',
  supervisor: 'Everything, including the team',
};

function RolePicker({ value, onChange, disabled }) {
  return (
    <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-white/80 border border-white" role="radiogroup" aria-label="Role">
      {Object.entries(ROLE_LABELS).map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          disabled={disabled}
          onClick={() => onChange(key)}
          className={`h-9 rounded-xl text-[12px] font-semibold leading-tight ${value === key ? 'brand-fill' : 'text-muted'}`}
        >
          {label.replace('Hausa ', '')}
        </button>
      ))}
    </div>
  );
}

function AddMember({ onAdded, onCancel }) {
  const [form, setForm] = useState({ full_name: '', username: '', password: '', facility: '', role: 'reviewer' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (form.password.length < 8) return setError('The password must be at least 8 characters.');
    setBusy(true);
    setError('');
    try {
      const member = await api('/users', { method: 'POST', json: { ...form, facility: form.facility || null } });
      onAdded(member, form);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <form onSubmit={submit} className="glass rounded-3xl p-4 space-y-3 rise">
      <p className="text-[15px] font-semibold">Add a person</p>
      <input className="field" placeholder="Full name" value={form.full_name} onChange={set('full_name')} required />
      <input className="field" placeholder="Username" value={form.username} onChange={set('username')} autoCapitalize="none" required />
      <input className="field" placeholder="Temporary password (8+ characters)" value={form.password} onChange={set('password')} required />
      <p className="text-[12px] text-muted -mt-1">They will be asked to choose their own password at first sign-in.</p>
      <input className="field" placeholder="Facility or community (optional)" value={form.facility} onChange={set('facility')} />
      <RolePicker value={form.role} onChange={(role) => setForm((f) => ({ ...f, role }))} />
      <p className="text-[12px] text-muted">{ROLE_HELP[form.role]}</p>
      <Notice tone="danger">{error}</Notice>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onCancel} className="tile press h-11 rounded-2xl text-[14px] font-medium">Cancel</button>
        <button type="submit" disabled={busy} className="brand-fill press h-11 rounded-2xl text-[14px] font-semibold disabled:opacity-60">Add</button>
      </div>
    </form>
  );
}

/** Supervisor-only: who uses the app, their roles, and switching accounts off. */
export default function TeamSection({ me }) {
  const [members, setMembers] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [handover, setHandover] = useState(null); // credentials to give a new member
  const [error, setError] = useState('');

  useEffect(() => {
    api('/users').then(setMembers).catch((e) => setError(e.message));
  }, []);

  const update = async (member, changes) => {
    setError('');
    try {
      const saved = await api(`/users/${member.id}`, { method: 'PATCH', json: changes });
      setMembers((list) => list.map((m) => (m.id === saved.id ? saved : m)));
    } catch (e) {
      setError(e.message);
    }
  };

  // A readable temporary password; the person must replace it when they sign in.
  const temporaryPassword = () => {
    const words = ['lafiya', 'rigakafi', 'kwana', 'gida', 'yaro', 'sannu', 'ruwa', 'rana'];
    const pick = () => words[crypto.getRandomValues(new Uint32Array(1))[0] % words.length];
    return `${pick()}-${pick()}-${100 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900)}`;
  };

  const resetPassword = async (member) => {
    const password = temporaryPassword();
    setError('');
    try {
      await api(`/users/${member.id}/reset-password`, { method: 'POST', json: { password } });
      setHandover({ name: member.full_name.split(' ')[0], username: member.username, password });
      setOpenId(null);
    } catch (e) {
      setError(e.message);
    }
  };

  if (!members) return <Notice>{error || 'Loading…'}</Notice>;

  return (
    <div className="space-y-3">
      {handover && (
        <div className="rounded-3xl bg-brand-soft p-4 rise">
          <p className="text-[14px] font-semibold text-brand-deep">Give {handover.name} these details</p>
          <p className="text-[12px] text-brand-deep/80 mt-0.5">They will choose their own password when they sign in.</p>
          <p className="text-[14px] mt-2">Username: <span className="font-mono font-semibold">{handover.username}</span></p>
          <p className="text-[14px]">Password: <span className="font-mono font-semibold">{handover.password}</span></p>
          <button onClick={() => setHandover(null)} className="mt-3 text-[13px] font-medium text-brand-deep">Done</button>
        </div>
      )}

      {adding ? (
        <AddMember
          onCancel={() => setAdding(false)}
          onAdded={(member, form) => {
            setMembers((list) => [...list, member]);
            setAdding(false);
            setHandover({ name: member.full_name.split(' ')[0], username: form.username.trim().toLowerCase(), password: form.password });
          }}
        />
      ) : (
        <button onClick={() => setAdding(true)} className="tile press w-full h-12 rounded-2xl flex items-center justify-center gap-2 text-[14px] font-semibold text-brand-deep">
          <PlusIcon size={18} /> Add a person
        </button>
      )}

      <ul className="glass rounded-3xl px-4">
        {members.map((m) => {
          const isMe = m.id === me.id;
          const open = openId === m.id && !isMe;
          return (
            <li key={m.id} className="border-b border-line/70 last:border-0">
              <button onClick={() => setOpenId(open ? null : m.id)} disabled={isMe} className="w-full flex items-center gap-3 py-3 text-left">
                <Avatar name={m.full_name} size={36} className={m.is_active ? '' : 'grayscale opacity-50'} />
                <span className="flex-1 min-w-0">
                  <span className="block text-[14px] font-medium truncate">{m.full_name}{isMe ? ' (you)' : ''}</span>
                  <span className="block text-[12px] text-muted truncate">
                    {m.is_active ? ROLE_LABELS[m.role] : 'Switched off'}
                    {m.last_login_at ? ` · active ${timeAgo(m.last_login_at)}` : ' · never signed in'}
                  </span>
                </span>
              </button>
              {open && (
                <div className="pb-4 space-y-3 rise">
                  <RolePicker value={m.role} onChange={(role) => update(m, { role })} disabled={!m.is_active} />
                  <p className="text-[12px] text-muted">
                    {m.translations} translations · @{m.username}{m.facility ? ` · ${m.facility}` : ''}
                  </p>
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {m.is_active && (
                      <button onClick={() => resetPassword(m)} className="text-[13px] font-semibold text-brand-deep">
                        Reset password
                      </button>
                    )}
                    <button
                      onClick={() => update(m, { is_active: !m.is_active })}
                      className={`text-[13px] font-semibold ${m.is_active ? 'text-danger' : 'text-brand'}`}
                    >
                      {m.is_active ? 'Switch off account' : 'Switch account back on'}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <Notice tone="danger">{error}</Notice>
    </div>
  );
}
