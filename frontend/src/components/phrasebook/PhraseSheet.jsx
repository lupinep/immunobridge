'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useRecorder } from '../../hooks/useRecorder';
import { api } from '../../lib/api';
import { formatDuration } from '../../lib/format';
import { syncPhrases } from '../../lib/offlineCache';
import { TOPICS, topicLabel } from '../../lib/topics';
import AudioButton from '../ui/AudioButton';
import Notice from '../ui/Notice';
import Sheet from '../ui/Sheet';
import { CheckIcon, EditIcon, MicIcon, StopIcon, TrashIcon, UploadIcon } from '../ui/Icons';

function Block({ label, children, lang, text, audioUrl }) {
  return (
    <div className="rounded-3xl bg-white/75 border border-white p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="eyebrow">{label}</p>
        {text && <AudioButton size="sm" variant="soft" text={text} language={lang} audioUrl={audioUrl} label={`Play ${label}`} />}
      </div>
      <div className="mt-1.5 text-[16px] leading-snug">{children}</div>
    </div>
  );
}

const ORIGIN = { seed: 'Starter phrasebook', ai: 'Added during a conversation', manual: 'Added by a team member' };

export default function PhraseSheet({ phrase, onClose }) {
  const { canReview, isSupervisor } = useAuth();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const recorder = useRecorder({ maxSeconds: 30, basename: 'native-voice' });
  const fileInput = useRef(null);

  useEffect(() => {
    setEditing(false);
    setConfirmDelete(false);
    setMessage('');
    if (phrase) setDraft({ english: phrase.english, hausa: phrase.hausa || '', pidgin: phrase.pidgin || '', topic: phrase.topic || 'general' });
  }, [phrase?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!phrase) return null;

  const run = async (task, success) => {
    setBusy(true);
    setMessage('');
    try {
      await task();
      await syncPhrases();
      if (success) setMessage(success);
      return true;
    } catch (err) {
      setMessage(err.offline ? 'You are offline. Try again when connected.' : err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const uploadAudio = (file, endpoint) => {
    const form = new FormData();
    form.append('file', file.blob || file, file.name);
    return run(() => api(`/phrases/${phrase.id}/${endpoint}`, { method: 'POST', form }), 'Voice saved.');
  };

  const toggleRecording = async () => {
    if (recorder.recording) {
      const file = await recorder.stop();
      if (file) uploadAudio(file, 'record-audio');
      return;
    }
    try {
      await recorder.start();
    } catch (err) {
      setMessage(err.message);
    }
  };

  const save = async () => {
    const ok = await run(
      () => api(`/phrases/${phrase.id}`, { method: 'PUT', json: draft }),
      canReview ? 'Saved.' : 'Saved. A Hausa reviewer will check it.',
    );
    if (ok) setEditing(false);
  };

  const verified = Boolean(phrase.is_verified);
  const set = (key) => (e) => setDraft((d) => ({ ...d, [key]: e.target.value }));

  return (
    <Sheet open onClose={onClose} title={topicLabel(phrase.topic)} subtitle={ORIGIN[phrase.origin] || 'Phrasebook'}>
      <div className="flex flex-wrap gap-2 mb-4">
        <span className={`rounded-full px-3 py-1 text-[12px] font-semibold ${verified ? 'bg-brand-soft text-brand-deep' : 'bg-[#FDF0E1] text-ochre'}`}>
          {verified ? 'Checked' : 'Not yet checked'}
        </span>
        {phrase.audio_url && <span className="rounded-full px-3 py-1 text-[12px] font-semibold bg-brand-soft text-brand-deep">Recorded voice</span>}
        {phrase.usage_count > 0 && <span className="rounded-full px-3 py-1 text-[12px] text-muted bg-white/70">Used {phrase.usage_count}×</span>}
      </div>

      {editing ? (
        <div className="space-y-3">
          {[['english', 'English'], ['hausa', 'Hausa'], ['pidgin', 'Pidgin (optional)']].map(([key, label]) => (
            <label key={key} className="block">
              <span className="block text-[13px] font-medium mb-1.5">{label}</span>
              <textarea rows={2} value={draft[key]} onChange={set(key)} className="field !h-auto py-3 resize-none leading-snug" />
            </label>
          ))}
          <label className="block">
            <span className="block text-[13px] font-medium mb-1.5">Topic</span>
            <select value={draft.topic} onChange={set('topic')} className="field">
              {Object.entries(TOPICS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          {!canReview && <p className="text-[12.5px] text-muted">A Hausa reviewer will check your correction.</p>}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button onClick={() => setEditing(false)} className="tile press h-12 rounded-2xl text-[14px] font-medium">Cancel</button>
            <button onClick={save} disabled={busy} className="brand-fill press h-12 rounded-2xl text-[14px] font-semibold disabled:opacity-60">Save</button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <Block label="English" lang="en" text={phrase.english}>{phrase.english}</Block>
          <Block label="Hausa" lang="ha" text={phrase.hausa} audioUrl={phrase.audio_url}>
            {phrase.hausa || <span className="text-muted">Not translated yet</span>}
          </Block>
          {phrase.pidgin && <Block label="Pidgin" lang="pcm" text={phrase.pidgin}>{phrase.pidgin}</Block>}
        </div>
      )}

      {!editing && (
        <>
          <h3 className="eyebrow mt-6 mb-2">Hausa voice recording</h3>
          <div className="rounded-3xl bg-white/75 border border-white p-4">
            <p className="text-[13px] text-muted leading-snug">
              A real Hausa voice sounds best. Once recorded, it plays instead of the computer voice.
            </p>
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button
                onClick={toggleRecording}
                disabled={busy || !phrase.hausa}
                className={`press relative h-12 rounded-2xl flex items-center justify-center gap-2 text-[14px] font-semibold disabled:opacity-50 ${recorder.recording ? 'brand-fill pulse-ring' : 'tile text-brand-deep'}`}
              >
                {recorder.recording
                  ? <><StopIcon size={16} /> <span className="font-mono">{formatDuration(recorder.seconds)}</span></>
                  : <><MicIcon size={18} /> {phrase.audio_url ? 'Re-record' : 'Record'}</>}
              </button>
              <button
                onClick={() => fileInput.current?.click()}
                disabled={busy || recorder.recording}
                className="tile press h-12 rounded-2xl flex items-center justify-center gap-2 text-[14px] font-semibold text-brand-deep disabled:opacity-50"
              >
                <UploadIcon size={18} /> Upload
              </button>
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="audio/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadAudio(file, 'upload-audio');
                e.target.value = '';
              }}
            />
          </div>
        </>
      )}

      <Notice className="mt-4">{message}</Notice>

      {!editing && (
        <div className="mt-6 space-y-2">
          {canReview && !verified && (
            <button
              onClick={() => run(() => api(`/phrases/${phrase.id}`, { method: 'PUT', json: { is_verified: true } }), 'Marked as checked.')}
              disabled={busy}
              className="brand-fill press w-full h-12 rounded-2xl flex items-center justify-center gap-2 text-[14px] font-semibold"
            >
              <CheckIcon size={18} /> This translation is correct
            </button>
          )}
          <button onClick={() => setEditing(true)} className="tile press w-full h-12 rounded-2xl flex items-center justify-center gap-2 text-[14px] font-medium">
            <EditIcon size={18} /> {canReview ? 'Edit translation' : 'Suggest a correction'}
          </button>
          {isSupervisor && (confirmDelete ? (
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setConfirmDelete(false)} className="tile press h-12 rounded-2xl text-[14px] font-medium">Keep</button>
              <button
                onClick={async () => { if (await run(() => api(`/phrases/${phrase.id}`, { method: 'DELETE' }))) onClose(); }}
                className="press h-12 rounded-2xl text-[14px] font-semibold text-white bg-danger"
              >
                Delete for everyone
              </button>
            </div>
          ) : (
            <button onClick={() => setConfirmDelete(true)} className="press w-full h-12 rounded-2xl flex items-center justify-center gap-2 text-[14px] font-medium text-danger">
              <TrashIcon size={18} /> Delete phrase
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
