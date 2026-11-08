'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePhrases } from '../../hooks/usePhrases';
import { useRecorder } from '../../hooks/useRecorder';
import { api } from '../../lib/api';
import { formatDuration } from '../../lib/format';
import { syncPhrases } from '../../lib/offlineCache';
import AudioButton from '../ui/AudioButton';
import Notice from '../ui/Notice';
import Orb from '../ui/Orb';
import { CheckIcon, EditIcon, MicIcon, StopIcon } from '../ui/Icons';

/**
 * One phrase at a time, in plain language, for a Hausa speaker who may never
 * have used an app like this: "Do these mean the same thing?"
 */
export default function ReviewView({ active }) {
  const { phrases, refresh } = usePhrases();
  const [skipped, setSkipped] = useState([]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ hausa: '', pidgin: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const recorder = useRecorder({ maxSeconds: 30, basename: 'native-voice' });

  useEffect(() => {
    if (active) refresh();
  }, [active, refresh]);

  // Sentences used in real conversations first, then the starter phrasebook.
  const queue = useMemo(() => {
    const waiting = phrases
      .filter((p) => !p.is_verified && p.english && p.hausa)
      .sort((a, b) => (b.origin === 'ai') - (a.origin === 'ai') || (b.usage_count || 0) - (a.usage_count || 0) || a.id - b.id);
    return [...waiting.filter((p) => !skipped.includes(p.id)), ...waiting.filter((p) => skipped.includes(p.id))];
  }, [phrases, skipped]);

  const checked = phrases.filter((p) => p.is_verified).length;
  const total = phrases.length;
  const current = queue[0];
  const householdSays = current?.direction === 'ha_to_en';

  useEffect(() => {
    setEditing(false);
    if (current) setDraft({ hausa: current.hausa || '', pidgin: current.pidgin || '' });
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (body, thanks) => {
    setBusy(true);
    setMessage('');
    try {
      await api(`/phrases/${current.id}`, { method: 'PUT', json: body });
      await syncPhrases();
      setMessage(thanks);
    } catch (err) {
      setMessage(err.offline ? 'No internet. Please try again when you are connected.' : err.message);
    } finally {
      setBusy(false);
    }
  };

  const toggleRecording = async () => {
    if (!recorder.recording) {
      try {
        await recorder.start();
        setMessage('');
      } catch (err) {
        setMessage(err.message);
      }
      return;
    }
    const file = await recorder.stop();
    if (!file) return;
    const form = new FormData();
    form.append('file', file.blob, file.name);
    setBusy(true);
    try {
      await api(`/phrases/${current.id}/record-audio`, { method: 'POST', form });
      await syncPhrases();
      setMessage('Your voice was saved. Thank you!');
    } catch (err) {
      setMessage(err.offline ? 'No internet. Your recording was not saved.' : err.message);
    } finally {
      setBusy(false);
    }
  };

  const percent = total ? Math.round((checked / total) * 100) : 0;

  return (
    <div className="h-full overflow-y-auto px-5 safe-top pb-6">
      <header>
        <h1 className="text-[22px] font-bold tracking-tight">Check translations</h1>
        <p className="text-[13px] text-muted">Read both sentences. Do they mean the same thing?</p>
      </header>

      <div className="glass rounded-3xl p-4 mt-4">
        <div className="flex justify-between text-[13px]">
          <span className="font-semibold">{checked} of {total} checked</span>
          <span className="text-muted">{queue.length} left</span>
        </div>
        <div className="h-2.5 rounded-full bg-white/80 border border-white mt-2 overflow-hidden">
          <div className="brand-fill h-full rounded-full transition-all duration-500" style={{ width: `${percent}%` }} />
        </div>
      </div>

      {!current ? (
        <div className="flex flex-col items-center text-center pt-12">
          <Orb size={140} />
          <h2 className="mt-6 text-[22px] font-bold">All done. Thank you!</h2>
          <p className="mt-2 text-[14px] text-muted max-w-[17rem]">Every translation has been checked. New ones will appear here.</p>
        </div>
      ) : (
        <section key={current.id} className="glass rounded-4xl p-5 mt-4 rise">
          {[
            { label: householdSays ? 'The household says (Hausa)' : 'The health worker says (English)', text: householdSays ? current.hausa : current.english, lang: householdSays ? 'ha' : 'en', big: false },
            { label: householdSays ? 'Meaning in English' : 'In Hausa', text: householdSays ? current.english : current.hausa, lang: householdSays ? 'en' : 'ha', big: true },
          ].map((block, i) => (
            <div key={block.label} className={i ? 'mt-4 pt-4 border-t border-[#0B2A2C]/10' : ''}>
              <div className="flex items-center justify-between gap-3">
                <p className="eyebrow">{block.label}</p>
                <AudioButton size="sm" variant="soft" text={block.text} language={block.lang} audioUrl={block.lang === 'ha' ? current.audio_url : null} label={`Listen: ${block.label}`} />
              </div>
              {editing && block.lang === 'ha' ? (
                <textarea
                  rows={3}
                  value={draft.hausa}
                  onChange={(e) => setDraft((d) => ({ ...d, hausa: e.target.value }))}
                  className="field !h-auto py-3 mt-2 resize-none text-[18px] leading-snug"
                  aria-label="Correct Hausa"
                  autoFocus
                />
              ) : (
                <p className={`mt-1.5 leading-snug ${block.big ? 'text-[22px] font-semibold text-brand-deep' : 'text-[17px]'}`}>{block.text}</p>
              )}
            </div>
          ))}

          <Notice className="mt-4">{message}</Notice>

          {editing ? (
            <div className="grid grid-cols-2 gap-2 mt-5">
              <button onClick={() => setEditing(false)} className="tile press h-14 rounded-2xl text-[15px] font-medium">Cancel</button>
              <button
                onClick={() => save({ hausa: draft.hausa.trim(), is_verified: true }, 'Saved. Thank you!')}
                disabled={busy || !draft.hausa.trim()}
                className="brand-fill press h-14 rounded-2xl text-[15px] font-semibold disabled:opacity-50"
              >
                Save
              </button>
            </div>
          ) : (
            <div className="space-y-2 mt-5">
              <button
                onClick={() => save({ is_verified: true }, 'Thank you! Here is the next one.')}
                disabled={busy || recorder.recording}
                className="brand-fill press w-full h-14 rounded-2xl flex items-center justify-center gap-2 text-[16px] font-semibold disabled:opacity-50"
              >
                <CheckIcon /> Yes, this is correct
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setEditing(true)} disabled={busy || recorder.recording} className="tile press h-14 rounded-2xl flex items-center justify-center gap-2 text-[15px] font-semibold">
                  <EditIcon size={18} /> Fix the Hausa
                </button>
                <button
                  onClick={() => { setSkipped((s) => [...s.filter((id) => id !== current.id), current.id]); setMessage(''); }}
                  disabled={busy || recorder.recording || queue.length < 2}
                  className="tile press h-14 rounded-2xl text-[15px] font-semibold text-muted disabled:opacity-40"
                >
                  Skip for now
                </button>
              </div>
              {!householdSays && (
                <button
                  onClick={toggleRecording}
                  disabled={busy}
                  className={`press relative w-full h-14 rounded-2xl flex items-center justify-center gap-2 text-[15px] font-semibold ${recorder.recording ? 'brand-fill pulse-ring' : 'tile text-brand-deep'}`}
                >
                  {recorder.recording
                    ? <><StopIcon size={16} /> Stop · <span className="font-mono">{formatDuration(recorder.seconds)}</span></>
                    : <><MicIcon size={18} /> {current.audio_url ? 'Record my voice again' : 'Record my voice saying it'}</>}
                </button>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
