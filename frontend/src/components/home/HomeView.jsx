'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { usePhrases } from '../../hooks/usePhrases';
import { api } from '../../lib/api';
import { greeting, round1, timeAgo } from '../../lib/format';
import Avatar from '../ui/Avatar';
import Orb from '../ui/Orb';
import { ArrowUpRight, BookOpenIcon, ChartIcon, CheckIcon, ChevronRight, MicIcon, ShieldIcon, SyncIcon, WaveIcon } from '../ui/Icons';
import HowItWorksSheet from './HowItWorksSheet';

function StatusPill({ online }) {
  return (
    <span className="glass inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[12px] font-medium">
      <span className={`h-2 w-2 rounded-full ${online ? 'bg-brand' : 'bg-ochre'}`} />
      {online ? 'Online' : 'Offline'}
    </span>
  );
}

function Tile({ icon, title, value, caption, onClick }) {
  return (
    <button onClick={onClick} className="glass press rounded-3xl p-4 text-left flex flex-col min-h-[132px]">
      <span className="flex items-start justify-between w-full">
        <span className="tile h-10 w-10 rounded-2xl text-brand">{icon}</span>
        <ArrowUpRight className="text-muted" />
      </span>
      <span className="mt-auto pt-3">
        <span className="block text-[22px] font-semibold tracking-tight leading-none">{value}</span>
        <span className="block text-[14px] font-medium mt-1.5">{title}</span>
        <span className="block text-[12px] text-muted mt-0.5 leading-snug">{caption}</span>
      </span>
    </button>
  );
}

const KIND = {
  cache_hit: { label: 'Saved phrase', cls: 'text-brand' },
  cache_miss: { label: 'New sentence', cls: 'text-ochre' },
  fallback: { label: 'Offline', cls: 'text-muted' },
};

function ReviewHero({ waiting, onStart, onVoices }) {
  return (
    <section className="glass rounded-4xl p-5 mt-6 relative overflow-hidden rise">
      <Orb size={150} className="absolute -right-8 -top-10 opacity-90" />
      <div className="relative max-w-[64%]">
        <p className="eyebrow">Your task</p>
        <h1 className="text-[24px] leading-tight font-bold tracking-tight mt-1.5">Check the Hausa</h1>
        <p className="text-[13.5px] text-muted mt-2 leading-snug">
          {waiting ? `${waiting} translations are waiting for you.` : 'Everything is checked. Thank you!'}
        </p>
      </div>
      <button onClick={onStart} className="relative brand-fill press w-full h-14 mt-5 rounded-2xl flex items-center justify-center gap-2 text-[15px] font-semibold">
        <ShieldIcon size={19} /> Start checking
      </button>
      <button onClick={onVoices} className="relative w-full mt-2.5 h-11 rounded-2xl text-[13.5px] font-medium text-brand-deep bg-white/50 border border-white/80 press">
        Record Hausa voices
      </button>
    </section>
  );
}

export default function HomeView({ active, connectivity, navigate, openProfile }) {
  const { user, isSupervisor, role } = useAuth();
  const isReviewer = role === 'reviewer';
  const { phrases } = usePhrases();
  const [history, setHistory] = useState(null);
  const [hitRate, setHitRate] = useState(null);
  const [howOpen, setHowOpen] = useState(false);

  useEffect(() => {
    if (!active) return;
    if (!isReviewer) api('/history?limit=6').then(setHistory).catch(() => setHistory((h) => h ?? []));
    if (isSupervisor) api('/metrics').then((m) => setHitRate(m.cache_hit_rate)).catch(() => {});
  }, [active, isReviewer, isSupervisor]);

  const review = phrases.filter((p) => !p.is_verified).length;
  const voiced = phrases.filter((p) => p.audio_url).length;
  const firstName = user?.full_name?.split(' ')[0] || '';

  return (
    <div className="h-full overflow-y-auto px-5 safe-top pb-6">
      <header className="flex items-center gap-3 pt-2">
        <button onClick={openProfile} className="press rounded-full" aria-label="Open profile">
          <Avatar name={user?.full_name} size={46} />
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] text-muted">{greeting()},</p>
          <p className="text-[18px] font-semibold tracking-tight truncate">{firstName}</p>
        </div>
        <StatusPill online={connectivity.online} />
      </header>

      {isReviewer ? (
        <ReviewHero
          waiting={review}
          onStart={() => navigate('review')}
          onVoices={() => navigate('phrases', { type: 'filter', filter: 'novoice' })}
        />
      ) : (
      <section className="glass rounded-4xl p-5 mt-6 relative overflow-hidden rise">
        <Orb size={150} className="absolute -right-8 -top-10 opacity-90" />
        <div className="relative max-w-[62%]">
          <p className="eyebrow">Conversation</p>
          <h1 className="text-[24px] leading-tight font-bold tracking-tight mt-1.5">Talk with a household</h1>
          <p className="text-[13.5px] text-muted mt-2 leading-snug">
            English ↔ Hausa, with Pidgin when you need it.
          </p>
        </div>
        <div className="relative grid grid-cols-2 gap-2.5 mt-5">
          <button
            onClick={() => navigate('talk', { type: 'listen', speaker: 'worker' })}
            className="brand-fill press h-14 rounded-2xl flex items-center justify-center gap-2 text-[14px] font-semibold"
          >
            <MicIcon size={19} /> I&apos;ll speak
          </button>
          <button
            onClick={() => navigate('talk', { type: 'listen', speaker: 'household' })}
            className="tile press h-14 rounded-2xl flex items-center justify-center gap-2 text-[14px] font-semibold text-brand-deep"
          >
            <WaveIcon size={19} /> Household
          </button>
        </div>
        <button
          onClick={() => navigate('talk', { type: 'phrases' })}
          className="relative w-full mt-2.5 h-11 rounded-2xl text-[13.5px] font-medium text-brand-deep bg-white/50 border border-white/80 press"
        >
          Choose a ready-made phrase
        </button>
      </section>
      )}

      <section className="grid grid-cols-2 gap-3 mt-4">
        <Tile
          icon={<BookOpenIcon />}
          value={phrases.length || '—'}
          title="Phrasebook"
          caption="Work without internet"
          onClick={() => navigate('phrases')}
        />
        <Tile
          icon={<MicIcon />}
          value={voiced}
          title="Recorded voices"
          caption="Real Hausa speakers"
          onClick={() => navigate('phrases', { type: 'filter', filter: 'voiced' })}
        />
        {(isSupervisor || isReviewer) && (
          <Tile
            icon={<ShieldIcon />}
            value={review}
            title="To be checked"
            caption="Waiting for a Hausa reviewer"
            onClick={() => navigate('review')}
          />
        )}
        {isSupervisor && (
          <Tile
            icon={<ChartIcon />}
            value={hitRate == null ? '—' : `${round1(hitRate)}%`}
            title="Answered instantly"
            caption="From the saved phrasebook"
            onClick={() => navigate('insights')}
          />
        )}
        {isReviewer && (
          <Tile
            icon={<CheckIcon />}
            value={phrases.length - review}
            title="Checked"
            caption="Ready for health workers"
            onClick={() => navigate('phrases')}
          />
        )}
      </section>

      {isSupervisor && (
      <button onClick={() => setHowOpen(true)} className="glass press w-full mt-3 rounded-3xl p-4 flex items-center gap-3 text-left">
        <span className="tile h-10 w-10 rounded-2xl text-brand shrink-0"><SyncIcon /></span>
        <span className="flex-1 min-w-0">
          <span className="block text-[14px] font-semibold">How ImmunoBridge works</span>
          <span className="block text-[12px] text-muted">The caching algorithm, step by step, with live numbers</span>
        </span>
        <ChevronRight className="text-muted shrink-0" />
      </button>
      )}

      {!isReviewer && (
      <section className="mt-7">
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-[17px] font-semibold tracking-tight">Recent</h2>
          {history?.length > 0 && (
            isSupervisor && <button onClick={() => navigate('insights')} className="text-[13px] text-brand font-medium">See insights</button>
          )}
        </div>
        {history === null ? (
          <div className="glass rounded-3xl h-24 animate-pulse" />
        ) : history.length === 0 ? (
          <div className="glass rounded-3xl p-5 text-center">
            <p className="text-[14px] font-medium">No translations yet</p>
            <p className="text-[13px] text-muted mt-1">Your last conversations will appear here.</p>
          </div>
        ) : (
          <ul className="glass rounded-3xl px-4">
            {history.map((item) => {
              const kind = KIND[item.source_type] || KIND.fallback;
              return (
                <li key={item.id} className="py-3.5 border-b border-line/70 last:border-0">
                  <p className="text-[14px] font-medium truncate">{item.source_text}</p>
                  <p className="text-[13px] text-muted truncate mt-0.5">{item.translated_text || 'No translation'}</p>
                  <p className="meta mt-1.5 text-stone">
                    <span className={kind.cls}>{kind.label}</span> · {timeAgo(item.created_at)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      )}

      <HowItWorksSheet open={howOpen} onClose={() => setHowOpen(false)} />
    </div>
  );
}
