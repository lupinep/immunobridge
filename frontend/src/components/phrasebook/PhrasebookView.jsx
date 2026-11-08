'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePhrases } from '../../hooks/usePhrases';
import { normalize } from '../../lib/offlineCache';
import { TOPICS, topicLabel } from '../../lib/topics';
import AudioButton from '../ui/AudioButton';
import Notice from '../ui/Notice';
import { PlusIcon, SearchIcon } from '../ui/Icons';
import NewPhraseSheet from './NewPhraseSheet';
import PhraseSheet from './PhraseSheet';

const FILTERS = [
  ['all', 'All'],
  ['review', 'Not yet checked'],
  ['novoice', 'No recorded voice'],
  ['voiced', 'Recorded voice'],
];

const TOPIC_ORDER = Object.keys(TOPICS);

function PhraseRow({ phrase, onOpen }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3.5 border-b border-line/70 last:border-0">
      <button onClick={onOpen} className="flex-1 min-w-0 text-left">
        <p className="text-[14.5px] font-medium leading-snug">{phrase.english}</p>
        <p className="text-[13.5px] text-muted leading-snug mt-0.5">{phrase.hausa || '—'}</p>
        {(phrase.audio_url || !phrase.is_verified) && (
          <p className="meta mt-1.5 flex gap-3">
            {phrase.audio_url && <span className="text-brand">● Recorded voice</span>}
            {!phrase.is_verified && <span className="text-ochre">Not yet checked</span>}
          </p>
        )}
      </button>
      {phrase.hausa && (
        <AudioButton size="sm" variant="soft" text={phrase.hausa} language="ha" audioUrl={phrase.audio_url} label="Play Hausa" />
      )}
    </li>
  );
}

export default function PhrasebookView({ active, intent }) {
  const { phrases, error, refresh } = usePhrases();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (active) refresh();
  }, [active, refresh]);

  useEffect(() => {
    if (intent?.type === 'filter') setFilter(intent.filter);
  }, [intent]);

  const groups = useMemo(() => {
    const q = normalize(query);
    const visible = phrases.filter((p) => {
      if (filter === 'review' && p.is_verified) return false;
      if (filter === 'novoice' && (p.audio_url || !p.hausa)) return false;
      if (filter === 'voiced' && !p.audio_url) return false;
      return !q || normalize(`${p.english} ${p.hausa || ''} ${p.pidgin || ''}`).includes(q);
    });
    const byTopic = new Map();
    visible.forEach((p) => {
      const key = p.topic || 'general';
      if (!byTopic.has(key)) byTopic.set(key, []);
      byTopic.get(key).push(p);
    });
    return [...byTopic.entries()].sort(([a], [b]) => TOPIC_ORDER.indexOf(a) - TOPIC_ORDER.indexOf(b));
  }, [phrases, query, filter]);

  const total = groups.reduce((n, [, list]) => n + list.length, 0);
  const openPhrase = phrases.find((p) => p.id === openId) || null;

  return (
    <div className="h-full overflow-y-auto px-5 safe-top pb-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">Phrasebook</h1>
          <p className="text-[12.5px] text-muted">{phrases.length} phrases · work without internet</p>
        </div>
        <button onClick={() => setCreating(true)} aria-label="Add phrase" className="brand-fill press h-10 w-10 rounded-full flex items-center justify-center">
          <PlusIcon size={20} />
        </button>
      </header>

      <div className="sticky top-0 z-10 -mx-5 px-5 pt-4 pb-3 bg-gradient-to-b from-[#E5F3EF] via-[#E5F3EF]/90 to-transparent">
        <label className="relative block">
          <SearchIcon className="absolute left-4 top-1/2 -translate-y-1/2 z-10 pointer-events-none text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search English, Hausa or Pidgin"
            className="field pl-11 glass !bg-white/70"
          />
        </label>
        <div className="scroll-x gap-2 mt-3 -mx-5 px-5">
          {FILTERS.map(([key, label]) => (
            <button key={key} className="chip shrink-0" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <Notice className="mb-3">{error}</Notice>

      {total === 0 ? (
        <div className="glass rounded-3xl p-6 text-center mt-2">
          <p className="text-[15px] font-medium">Nothing here</p>
          <p className="text-[13px] text-muted mt-1">
            {phrases.length ? 'Try another search or filter.' : 'Connect once to download the phrasebook.'}
          </p>
        </div>
      ) : (
        groups.map(([topic, list]) => (
          <section key={topic} className="mb-5">
            <h2 className="eyebrow mb-2 px-1 flex justify-between">
              <span>{topicLabel(topic)}</span>
              <span className="text-stone">{list.length}</span>
            </h2>
            <ul className="glass rounded-3xl">
              {list.map((p) => <PhraseRow key={p.id} phrase={p} onOpen={() => setOpenId(p.id)} />)}
            </ul>
          </section>
        ))
      )}

      <PhraseSheet phrase={openPhrase} onClose={() => setOpenId(null)} />
      <NewPhraseSheet open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
