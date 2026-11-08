'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import Notice from '../ui/Notice';

const VOICES = [['female', 'Female'], ['male', 'Male']];

/**
 * Create ElevenLabs audio for every checked phrase ahead of a demo, so nobody
 * waits for a voice to be generated. Each clip is made once and stored.
 */
export default function VoicePrepPanel() {
  const [status, setStatus] = useState({});
  const [running, setRunning] = useState(null);
  const [message, setMessage] = useState('');

  const load = useCallback(() => {
    VOICES.forEach(([voice]) => {
      api(`/voices/status?voice=${voice}`)
        .then((s) => setStatus((all) => ({ ...all, [voice]: s })))
        .catch(() => {});
    });
  }, []);

  useEffect(load, [load]);

  const prepare = async (voice) => {
    setRunning(voice);
    setMessage('');
    try {
      let remaining = Infinity;
      while (remaining > 0) {
        // Small batches keep each request short and show progress as it goes.
        const r = await api(`/voices/prepare?voice=${voice}&limit=3`, { method: 'POST' });
        setStatus((all) => ({ ...all, [voice]: { ...all[voice], ready: r.ready, total: r.total } }));
        remaining = r.remaining;
      }
      setMessage('Every phrase now has a saved voice. Health workers can download them in Profile.');
    } catch (err) {
      setMessage(err.message);
    } finally {
      setRunning(null);
    }
  };

  const available = Object.values(status)[0]?.available;

  return (
    <section className="glass rounded-4xl p-5">
      <h2 className="text-[17px] font-semibold tracking-tight">Prepare voices</h2>
      <p className="text-[12.5px] text-muted mt-0.5 leading-snug">
        Creates the Hausa audio for every phrase health workers say, so it never has to load during a visit and
        phones can download it for offline use. Each clip is made once; phrases recorded by a Hausa speaker are skipped.
      </p>
      {available === false && <Notice tone="ochre" className="mt-3">Add ELEVENLABS_API_KEY to backend/.env first.</Notice>}
      <div className="mt-4 space-y-3">
        {VOICES.map(([voice, label]) => {
          const s = status[voice];
          const done = s && s.total > 0 && s.ready >= s.total;
          return (
            <div key={voice} className="rounded-3xl bg-white/70 border border-white p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[14px] font-medium">{label} voice</span>
                <span className="font-mono text-[12px] text-muted tabular-nums">{s ? `${s.ready} / ${s.total}` : '…'}</span>
              </div>
              <div className="h-2 rounded-full bg-white border border-white mt-2 overflow-hidden">
                <div className="brand-fill h-full rounded-full transition-all" style={{ width: `${s?.total ? (s.ready / s.total) * 100 : 0}%` }} />
              </div>
              <button
                onClick={() => prepare(voice)}
                disabled={Boolean(running) || done || available === false}
                className="tile press mt-3 h-10 px-4 rounded-full text-[13px] font-semibold text-brand-deep disabled:opacity-50"
              >
                {running === voice ? 'Preparing…' : done ? 'Ready' : 'Prepare'}
              </button>
            </div>
          );
        })}
      </div>
      <Notice className="mt-3">{message}</Notice>
    </section>
  );
}
