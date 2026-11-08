'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { round1, timeAgo } from '../../lib/format';
import { modelName } from '../../lib/translate';
import Notice from '../ui/Notice';
import EvaluationPanel from './EvaluationPanel';
import VoicePrepPanel from './VoicePrepPanel';

function Stat({ value, unit, label, note }) {
  return (
    <div className="glass rounded-3xl p-4">
      <p className="text-[28px] leading-none font-semibold tracking-tight tabular-nums">
        {value ?? '—'}
        {value != null && <span className="text-[14px] font-medium text-muted ml-1">{unit}</span>}
      </p>
      <p className="text-[13.5px] font-medium mt-2.5">{label}</p>
      <p className="text-[11.5px] text-muted mt-0.5">{note}</p>
    </div>
  );
}

function Bar({ label, value, max, fill }) {
  return (
    <div>
      <div className="flex justify-between text-[13px] mb-1.5">
        <span>{label}</span>
        <span className="font-mono text-muted tabular-nums">{value} ms</span>
      </div>
      <div className="h-3 rounded-full bg-white/80 border border-white overflow-hidden" role="img" aria-label={`${label}: ${value} milliseconds`}>
        <div className={`h-full rounded-full ${fill}`} style={{ width: `${Math.max((value / max) * 100, 2)}%` }} />
      </div>
    </div>
  );
}

const KIND = {
  cache_hit: ['Hit', 'text-brand'],
  cache_miss: ['AI', 'text-ochre'],
  fallback: ['Offline', 'text-muted'],
};

export default function InsightsView({ active, connectivity }) {
  const { isSupervisor } = useAuth();
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api('/metrics')
      .then((m) => { setMetrics(m); setError(''); })
      .catch((err) => setError(err.offline ? 'Insights need a connection to the server.' : err.message));
  }, []);

  useEffect(() => {
    if (active) load();
  }, [active, load]);

  const m = metrics;
  const hit = round1(m?.avg_cache_hit_latency_ms);
  const miss = round1(m?.avg_cache_miss_latency_ms);
  const max = Math.max(hit ?? 0, miss ?? 0, 1);

  return (
    <div className="h-full overflow-y-auto px-5 safe-top pb-6">
      <header>
        <h1 className="text-[22px] font-bold tracking-tight">Insights</h1>
        <p className="text-[12.5px] text-muted">Measured performance · thesis section 3.5</p>
      </header>

      <Notice className="mt-4">{error}</Notice>

      {!m ? (
        !error && <div className="grid grid-cols-2 gap-3 mt-5">{[0, 1, 2, 3].map((i) => <div key={i} className="glass rounded-3xl h-[118px] animate-pulse" />)}</div>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 mt-5">
            <Stat value={hit} unit="ms" label="Phrasebook answer" note={`${m.cache_hits} cache ${m.cache_hits === 1 ? 'hit' : 'hits'}`} />
            <Stat value={miss} unit="ms" label="AI answer" note={`${m.cache_misses} cache ${m.cache_misses === 1 ? 'miss' : 'misses'}`} />
            <Stat
              value={round1(m.bleu_score)}
              unit="%"
              label="BLEU score"
              note={m.bleu_score == null ? 'Not measured yet' : `${m.bleu_sentences} sentences${m.bleu_plain_score != null ? ` · ${round1(m.bleu_plain_score)}% without phrasebook` : ''}`}
            />
            <Stat value={round1(m.word_error_rate)} unit="%" label="Word error rate" note={m.word_error_rate == null ? 'Not measured yet' : `${m.wer_words} words · ${m.wer_samples} clips`} />
          </section>

          <section className="glass rounded-4xl p-5 mt-4">
            <h2 className="text-[17px] font-semibold tracking-tight">Response time</h2>
            <p className="text-[12.5px] text-muted mt-0.5 mb-4">Average time to answer · lower is better</p>
            {hit == null && miss == null ? (
              <p className="text-[13px] text-muted">No translations yet.</p>
            ) : (
              <div className="space-y-4">
                {hit != null && <Bar label="SQLite phrasebook" value={hit} max={max} fill="brand-fill" />}
                {miss != null && <Bar label={`${modelName(m.translation_model)} (cloud)`} value={miss} max={max} fill="bg-[#A8C3C3]" />}
              </div>
            )}
          </section>

          <section className="glass rounded-4xl p-5 mt-4">
            <h2 className="text-[17px] font-semibold tracking-tight mb-2">Phrasebook health</h2>
            {[
              ['Translations served', m.total_translations],
              ['Answered from phrasebook', m.cache_hit_rate == null ? '—' : `${round1(m.cache_hit_rate)}%`],
              ['Offline term lookups', m.fallbacks],
              ['Learned from AI', m.learned_phrases],
              ['Voice clips saved', m.tts_cached_clips],
              ['ElevenLabs calls saved', m.tts_cache_hits],
              ['Reviewed phrases', m.verified_phrases],
              ['Waiting for review', m.unverified_phrases],
              ['With native Hausa voice', m.native_audio_phrases],
              ['Health workers active', m.active_users],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between py-2.5 border-b border-line/70 last:border-0 text-[14px]">
                <span className="text-muted">{label}</span>
                <span className="font-semibold tabular-nums">{value}</span>
              </div>
            ))}
          </section>

          {isSupervisor && <div className="mt-4"><VoicePrepPanel /></div>}
          {isSupervisor && <div className="mt-4"><EvaluationPanel onMeasured={load} aiReady={connectivity.health?.groq_configured} /></div>}

          <section className="glass rounded-4xl p-5 mt-4">
            <h2 className="text-[17px] font-semibold tracking-tight mb-1">Latest activity</h2>
            {m.recent_logs.length === 0 ? (
              <p className="text-[13px] text-muted py-3">No translations yet.</p>
            ) : (
              <ul>
                {m.recent_logs.map((log) => {
                  const [label, cls] = KIND[log.source_type] || KIND.fallback;
                  return (
                    <li key={log.id} className="py-3 border-b border-line/70 last:border-0">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="text-[14px] truncate">{log.source_text}</p>
                        <span className="font-mono text-[12px] text-muted tabular-nums shrink-0">{Math.round(log.latency_ms)} ms</span>
                      </div>
                      <p className="meta mt-1 text-stone">
                        <span className={cls}>{label}</span> · {log.user_name || 'Unknown'} · {timeAgo(log.created_at)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
