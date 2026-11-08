'use client';

import { useMemo, useState } from 'react';
import { usePhrases } from '../../hooks/usePhrases';
import { normalize } from '../../lib/offlineCache';
import { TOPICS } from '../../lib/topics';
import Sheet from '../ui/Sheet';
import { SearchIcon } from '../ui/Icons';

const DIRECTION = { worker: 'en_to_ha', household: 'ha_to_en' };

/** Ready-made phrases from the local phrasebook. Works fully offline. */
export default function PhrasePicker({ open, onClose, speaker, onSpeakerChange, targetLang, onPick }) {
  const { phrases } = usePhrases();
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('all');
  const isWorker = speaker === 'worker';
  const targetColumn = isWorker ? (targetLang === 'pcm' ? 'pidgin' : 'hausa') : 'english';
  const sourceColumn = isWorker ? 'english' : 'hausa';

  const available = useMemo(
    () => phrases.filter((p) => p.direction === DIRECTION[speaker] && p[sourceColumn] && p[targetColumn]),
    [phrases, speaker, sourceColumn, targetColumn],
  );
  const topics = useMemo(() => [...new Set(available.map((p) => p.topic || 'general'))], [available]);
  const visible = useMemo(() => {
    const q = normalize(query);
    return available.filter((p) =>
      (topic === 'all' || p.topic === topic) &&
      (!q || normalize(`${p.english} ${p.hausa || ''} ${p.pidgin || ''}`).includes(q)));
  }, [available, topic, query]);

  return (
    <Sheet open={open} onClose={onClose} title="Ready-made phrases" subtitle="Saved on this phone · work offline">
      <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-white/70 mb-3">
        {[['worker', 'I say (English)'], ['household', 'They say (Hausa)']].map(([key, label]) => (
          <button
            key={key}
            onClick={() => { onSpeakerChange(key); setTopic('all'); }}
            className={`h-10 rounded-xl text-[13px] font-medium ${speaker === key ? 'brand-fill' : 'text-muted'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <label className="relative block mb-3">
        <SearchIcon className="absolute left-4 top-1/2 -translate-y-1/2 z-10 pointer-events-none text-muted" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search phrases" className="field !h-11 pl-11" type="search" />
      </label>

      <div className="scroll-x gap-2 -mx-6 px-6 pb-3">
        {['all', ...topics].map((key) => (
          <button key={key} className="chip shrink-0" aria-pressed={topic === key} onClick={() => setTopic(key)}>
            {key === 'all' ? 'All' : TOPICS[key] || key}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="text-center text-[14px] text-muted py-10">
          {phrases.length ? 'No matching phrases.' : 'Phrases appear here after the first sync.'}
        </p>
      ) : (
        <ul className="space-y-2">
          {visible.map((p) => (
            <li key={p.id}>
              <button
                onClick={() => onPick(p[sourceColumn])}
                className="press w-full text-left rounded-2xl bg-white/75 border border-white px-4 py-3"
              >
                <span className="block text-[14.5px] font-medium leading-snug">{p[sourceColumn]}</span>
                <span className="block text-[13px] text-muted leading-snug mt-1">{p[targetColumn]}</span>
                {!p.is_verified && <span className="text-[11.5px] font-medium text-ochre mt-1.5 block">Not yet checked</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
