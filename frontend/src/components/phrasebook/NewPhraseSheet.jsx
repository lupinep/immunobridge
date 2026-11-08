'use client';

import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { syncPhrases } from '../../lib/offlineCache';
import { TOPICS } from '../../lib/topics';
import Notice from '../ui/Notice';
import Sheet from '../ui/Sheet';

const EMPTY = { english: '', hausa: '', pidgin: '', topic: 'general', direction: 'en_to_ha' };

export default function NewPhraseSheet({ open, onClose }) {
  const { canReview } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/phrases', { method: 'POST', json: { ...form, pidgin: form.pidgin || null } });
      await syncPhrases();
      setForm(EMPTY);
      onClose();
    } catch (err) {
      setError(err.offline ? 'You are offline. New phrases can be added when connected.' : err.message);
    } finally {
      setBusy(false);
    }
  };

  const topics = Object.entries(TOPICS).filter(([key]) => key !== 'learned');

  return (
    <Sheet open={open} onClose={onClose} title="New phrase" subtitle={canReview ? 'Saved as checked' : 'A Hausa reviewer will check it'}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-white/70">
          {[['en_to_ha', 'Worker says'], ['ha_to_en', 'Household says']].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setForm((f) => ({ ...f, direction: key, topic: key === 'ha_to_en' ? 'household' : f.topic }))}
              className={`h-10 rounded-xl text-[13px] font-medium ${form.direction === key ? 'brand-fill' : 'text-muted'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {[['english', 'English'], ['hausa', 'Hausa'], ['pidgin', 'Pidgin (optional)']].map(([key, label]) => (
          <label key={key} className="block">
            <span className="block text-[13px] font-medium mb-1.5">{label}</span>
            <textarea rows={2} value={form[key]} onChange={set(key)} required={key !== 'pidgin'} className="field !h-auto py-3 resize-none leading-snug" />
          </label>
        ))}
        <label className="block">
          <span className="block text-[13px] font-medium mb-1.5">Topic</span>
          <select value={form.topic} onChange={set('topic')} className="field">
            {topics.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <Notice tone="danger">{error}</Notice>
        <button
          type="submit"
          disabled={busy || !form.english.trim() || !form.hausa.trim()}
          className="brand-fill press w-full h-12 rounded-2xl text-[15px] font-semibold disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Add to phrasebook'}
        </button>
      </form>
    </Sheet>
  );
}
