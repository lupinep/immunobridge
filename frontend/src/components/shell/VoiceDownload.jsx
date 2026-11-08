'use client';

import { useState } from 'react';
import { useSetting } from '../../hooks/useSetting';
import { timeAgo } from '../../lib/format';
import { downloadVoices, lastVoiceDownload } from '../../lib/voiceDownload';
import { UploadIcon } from '../ui/Icons';

/** Save every Hausa voice clip on this phone so they play with no network. */
export default function VoiceDownload({ online }) {
  const [voice] = useSetting('voice', 'female');
  const [summary, setSummary] = useState(() => lastVoiceDownload());
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');

  const start = async () => {
    setError('');
    setProgress({ done: 0, total: 0 });
    try {
      const result = await downloadVoices(voice, (done, total) => setProgress({ done, total }));
      setSummary(result);
    } catch (err) {
      setError(err.offline ? 'Connect to the internet to download voices.' : err.message);
    } finally {
      setProgress(null);
    }
  };

  const current = summary && summary.voice === voice ? summary : null;
  const busy = Boolean(progress);

  return (
    <div className="py-3 border-t border-line/70">
      <div className="flex items-center justify-between gap-4">
        <span>
          <span className="block text-[14px]">Hausa voices</span>
          <span className="block text-[12px] text-muted">
            {busy
              ? `Downloading ${progress.done} of ${progress.total || '…'}`
              : current
                ? `${current.saved} saved · ${timeAgo(new Date(current.at))}`
                : 'Not downloaded yet'}
          </span>
        </span>
        <button
          onClick={start}
          disabled={busy || !online}
          className="tile press h-9 px-3.5 rounded-full flex items-center gap-1.5 text-[13px] font-semibold text-brand-deep disabled:opacity-50 shrink-0"
        >
          <UploadIcon size={15} className="rotate-180" /> {current ? 'Update' : 'Download'}
        </button>
      </div>
      {busy && progress.total > 0 && (
        <div className="h-2 rounded-full bg-white border border-white mt-2.5 overflow-hidden">
          <div className="brand-fill h-full rounded-full transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
        </div>
      )}
      {current?.missing > 0 && !busy && (
        <p className="text-[12px] text-ochre mt-1.5">
          {current.missing} phrases have no voice yet. Ask your supervisor to prepare voices.
        </p>
      )}
      {error && <p className="text-[12px] text-danger mt-1.5">{error}</p>}
    </div>
  );
}
