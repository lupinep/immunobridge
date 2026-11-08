'use client';

import { useEffect } from 'react';
import { useRecorder } from '../../hooks/useRecorder';
import { formatDuration } from '../../lib/format';
import { SPEAKERS } from '../../lib/translate';
import { CheckIcon, CloseIcon, MicIcon } from '../ui/Icons';

/** Full-screen "Listening…" view. Starts recording on open. */
export default function ListeningOverlay({ speaker, onDone, onCancel, onError }) {
  const recorder = useRecorder({ maxSeconds: 60, basename: speaker });
  const { start, stop, cancel, seconds, recording, limitReached } = recorder;

  useEffect(() => {
    start().catch((err) => onError(err.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = async () => {
    const file = await stop();
    if (file) onDone(file);
    else onCancel();
  };

  useEffect(() => {
    if (limitReached) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limitReached]);

  const close = () => {
    cancel();
    onCancel();
  };

  const who = SPEAKERS[speaker];
  return (
    <div className="fixed inset-0 z-50 flex justify-center fade-in" role="dialog" aria-modal="true" aria-label="Listening">
      <div className="absolute inset-0 bg-[#E5F3EF]/80 backdrop-blur-2xl" />
      <div className="relative w-full max-w-md flex flex-col items-center px-6 safe-top pb-[calc(var(--safe-bottom)+28px)]">
        <p className="eyebrow mt-6">{who.label} · {who.langName}</p>
        <h2 className="mt-3 text-[26px] font-semibold tracking-tight">{recording ? 'Listening…' : 'Starting microphone…'}</h2>
        <p className="mt-2 text-[14px] text-muted text-center max-w-[17rem]">
          {speaker === 'worker' ? 'Speak clearly in English, then tap ✓.' : 'Ask them to speak in Hausa, then tap ✓.'}
        </p>

        <div className="flex-1 flex items-center gap-3" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="wave-bar" style={{ animationDelay: `${i * 0.13}s`, animationPlayState: recording ? 'running' : 'paused' }} />
          ))}
        </div>

        <p className="font-mono text-[15px] tabular-nums text-ink mb-6">{formatDuration(seconds)}</p>

        <div className="glass rounded-4xl w-full flex items-center justify-between px-6 py-5">
          <button onClick={close} aria-label="Cancel" className="tile press h-14 w-14 rounded-full">
            <CloseIcon />
          </button>
          <span className="relative brand-fill pulse-ring h-20 w-20 rounded-full flex items-center justify-center">
            <MicIcon size={30} />
          </span>
          <button onClick={finish} disabled={!recording} aria-label="Done, translate" className="tile press h-14 w-14 rounded-full text-brand disabled:opacity-40">
            <CheckIcon />
          </button>
        </div>
      </div>
    </div>
  );
}
