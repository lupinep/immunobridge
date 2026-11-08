'use client';

import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { usePhrases } from '../../hooks/usePhrases';
import { useSetting } from '../../hooks/useSetting';
import { timeAgo } from '../../lib/format';
import { modelName, ROLE_LABELS } from '../../lib/translate';
import TeamSection from './TeamSection';
import VoiceDownload from './VoiceDownload';
import ChangePasswordForm from '../auth/ChangePasswordForm';
import Avatar from '../ui/Avatar';
import Sheet from '../ui/Sheet';
import { LogOutIcon, SyncIcon } from '../ui/Icons';

function Row({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-line/70 last:border-0">
      <span className="text-[14px]">{label}</span>
      <span className="text-[13px] text-muted text-right">{children}</span>
    </div>
  );
}

function Status({ ok, on = 'Ready', off = 'Unavailable' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${ok ? 'text-brand' : 'text-muted'}`}>
      <span className={`h-2 w-2 rounded-full ${ok ? 'bg-brand' : 'bg-stone'}`} />
      {ok ? on : off}
    </span>
  );
}

export default function ProfileSheet({ open, onClose, connectivity }) {
  const { user, isSupervisor, signOut } = useAuth();
  const { phrases, syncedAt, syncing, error, refresh } = usePhrases();
  const [autoPlay, setAutoPlay] = useSetting('autoplay', false);
  const [voice, setVoice] = useSetting('voice', 'female');
  const [technical, setTechnical] = useSetting('technical', false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const health = connectivity.health;

  if (!user) return null;
  return (
    <Sheet open={open} onClose={onClose} title="Profile">
      <div className="flex items-center gap-4 mb-6">
        <Avatar name={user.full_name} size={60} />
        <div className="min-w-0">
          <p className="text-[18px] font-semibold truncate">{user.full_name}</p>
          <p className="text-[13px] text-muted truncate">@{user.username}{user.facility ? ` · ${user.facility}` : ''}</p>
          <span className="inline-block mt-1.5 rounded-full bg-brand-soft text-brand-deep text-[11.5px] font-semibold px-2.5 py-0.5">
            {ROLE_LABELS[user.role] || 'Health worker'}
          </span>
        </div>
      </div>

      <h3 className="eyebrow mb-2">Preferences</h3>
      <div className="glass rounded-3xl px-4 mb-6">
        <label className="flex items-center justify-between gap-4 py-3.5 cursor-pointer">
          <span>
            <span className="block text-[14px]">Speak translations aloud</span>
            <span className="block text-[12px] text-muted">Off: tap play when the household is ready</span>
          </span>
          <input type="checkbox" className="sr-only peer" checked={autoPlay} onChange={(e) => setAutoPlay(e.target.checked)} />
          <span className="relative h-7 w-12 shrink-0 rounded-full bg-stone/50 peer-checked:bg-brand transition after:absolute after:top-0.5 after:left-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5" />
        </label>
        <div className="flex items-center justify-between gap-4 py-3.5 border-t border-line/70">
          <span>
            <span className="block text-[14px]">Voice</span>
            <span className="block text-[12px] text-muted">
              {health?.voices && !health.voices[voice]
                ? `${voice === 'female' ? 'Female' : 'Male'} voice not set up yet · the other voice is used`
                : 'Used when no recorded voice exists'}
            </span>
          </span>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-white/80 border border-white shrink-0" role="radiogroup" aria-label="Voice">
            {[['female', 'Female'], ['male', 'Male']].map(([key, label]) => (
              <button
                key={key}
                role="radio"
                aria-checked={voice === key}
                onClick={() => setVoice(key)}
                className={`h-8 px-3.5 rounded-full text-[13px] font-medium ${voice === key ? 'brand-fill' : 'text-muted'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {isSupervisor && (
          <label className="flex items-center justify-between gap-4 py-3.5 border-t border-line/70 cursor-pointer">
            <span>
              <span className="block text-[14px]">Show technical details</span>
              <span className="block text-[12px] text-muted">Timings, AI model and sources · for demos</span>
            </span>
            <input type="checkbox" className="sr-only peer" checked={technical} onChange={(e) => setTechnical(e.target.checked)} />
            <span className="relative h-7 w-12 shrink-0 rounded-full bg-stone/50 peer-checked:bg-brand transition after:absolute after:top-0.5 after:left-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5" />
          </label>
        )}
      </div>

      <h3 className="eyebrow mb-2">Saved on this phone</h3>
      <div className="glass rounded-3xl px-4 mb-6">
        <Row label="Phrases">{phrases.length}</Row>
        <Row label="Last updated">{syncedAt ? timeAgo(new Date(syncedAt)) : 'never'}</Row>
        <button onClick={refresh} disabled={syncing} className="w-full flex items-center justify-center gap-2 py-3 text-[14px] font-medium text-brand disabled:opacity-50">
          <SyncIcon size={18} className={syncing ? 'animate-spin' : ''} /> {syncing ? 'Updating…' : 'Update now'}
        </button>
        {error && <p className="pb-3 text-[12px] text-muted text-center">{error}</p>}
        <VoiceDownload online={connectivity.online} />
      </div>

      {!isSupervisor && (
        <div className="glass rounded-3xl px-4 mb-6">
          <Row label="Connection"><Status ok={connectivity.online} on="Online" off="Offline" /></Row>
        </div>
      )}

      {isSupervisor && (
      <>
      <h3 className="eyebrow mb-2">Services</h3>
      <div className="glass rounded-3xl px-4 mb-6">
        <Row label="Server"><Status ok={connectivity.online} on="Online" off="Offline" /></Row>
        <Row label={`AI translation (${modelName(health?.translation_model)})`}><Status ok={health?.groq_configured} /></Row>
        <Row label="Voice input (Whisper)"><Status ok={health?.groq_configured} /></Row>
        <Row label="Natural voice (ElevenLabs)"><Status ok={health?.elevenlabs_configured} off="Phone voice" /></Row>
      </div>

      <h3 className="eyebrow mb-2">Team</h3>
      <div className="mb-6"><TeamSection me={user} /></div>
      </>
      )}

      <h3 className="eyebrow mb-2">Security</h3>
      <div className="glass rounded-3xl p-4 mb-6">
        {changingPassword ? (
          <ChangePasswordForm onDone={() => { setChangingPassword(false); setPasswordSaved(true); }} />
        ) : (
          <button onClick={() => { setChangingPassword(true); setPasswordSaved(false); }} className="w-full text-left text-[14px] font-medium text-brand-deep">
            {passwordSaved ? 'Password changed ✓ · change again' : 'Change password'}
          </button>
        )}
      </div>

      <button onClick={signOut} className="press w-full h-12 rounded-2xl flex items-center justify-center gap-2 text-[14px] font-medium text-danger bg-white/70 border border-white">
        <LogOutIcon size={18} /> Sign out
      </button>
    </Sheet>
  );
}
