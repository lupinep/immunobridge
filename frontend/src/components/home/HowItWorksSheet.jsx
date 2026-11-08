'use client';

import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { round1 } from '../../lib/format';
import { modelName } from '../../lib/translate';
import Sheet from '../ui/Sheet';

function Step({ n, title, children, figure }) {
  return (
    <li className="relative pl-12 pb-6 last:pb-0">
      <span className="brand-fill absolute left-0 top-0 h-8 w-8 rounded-full flex items-center justify-center text-[13px] font-bold">{n}</span>
      <span className="absolute left-[15px] top-9 bottom-1 w-0.5 bg-brand/15" aria-hidden="true" />
      <p className="text-[15px] font-semibold leading-tight">{title}</p>
      <p className="text-[13px] text-muted leading-snug mt-1">{children}</p>
      {figure && <p className="meta text-brand mt-2">{figure}</p>}
    </li>
  );
}

/**
 * The thesis algorithm (section 3.3.3) explained with this server's live numbers.
 * Meant to be opened during a demo or defence.
 */
export default function HowItWorksSheet({ open, onClose }) {
  const [m, setM] = useState(null);

  useEffect(() => {
    if (open) api('/metrics').then(setM).catch(() => setM(null));
  }, [open]);

  const ms = (v) => (v == null ? '—' : `${round1(v)} ms`);

  return (
    <Sheet open={open} onClose={onClose} title="How ImmunoBridge works" subtitle="Dynamic memoization and caching · thesis 3.3.3">
      <ol className="mt-1">
        <Step n="1" title="Listen and transcribe" figure="Groq Whisper · told to expect English or Hausa">
          The worker or caregiver speaks. The recording becomes text; typing or a ready-made phrase skips this step.
        </Step>
        <Step
          n="2"
          title="Look it up in the phrasebook"
          figure={m ? `${m.cache_hits} hits · average ${ms(m.avg_cache_hit_latency_ms)} · ${m.total_phrases} phrases` : null}
        >
          The sentence is matched against saved phrases in SQLite. Numbers and negations must agree, so “two weeks” never matches
          “four weeks” and “do not” never matches “do”.
        </Step>
        <Step
          n="3"
          title="Ask the AI only when needed"
          figure={m ? `${modelName(m.translation_model)} · ${m.cache_misses} misses · average ${ms(m.avg_cache_miss_latency_ms)}` : null}
        >
          A new sentence goes to the cloud model with the approved clinical terms it contains and the most similar reviewed
          translations, so the phrasebook guides the AI.
          {m?.bleu_score != null && m?.bleu_plain_score != null
            ? ` Measured: BLEU ${round1(m.bleu_plain_score)}% on its own vs ${round1(m.bleu_score)}% with the phrasebook.`
            : ''}
        </Step>
        <Step n="4" title="Remember the answer" figure={m ? `${m.learned_phrases} learned · ${m.unverified_phrases} waiting for review` : null}>
          The AI translation is saved, so the next time anyone says it the answer is instant and works offline. It is marked
          “Needs review” until a reviewer checks it.
        </Step>
        <Step
          n="5"
          title="Speak it aloud"
          figure={m ? `${m.native_audio_phrases} native recordings · ${m.tts_cached_clips} saved clips · ${m.tts_cache_hits} ElevenLabs calls saved` : null}
        >
          A recording by a Hausa speaker plays first. Otherwise ElevenLabs generates the voice once and the clip is stored, so the
          same sentence never costs a second API call. The phone’s own voice is the last resort.
        </Step>
      </ol>

      <div className="mt-6 rounded-3xl bg-white/75 border border-white p-4">
        <p className="text-[14px] font-semibold">When there is no network</p>
        <p className="text-[13px] text-muted leading-snug mt-1">
          The phone keeps its own copy of the phrasebook and saved voice clips. Saved sentences still translate in milliseconds; a
          sentence that is not saved is reported as unavailable. The app never guesses.
        </p>
      </div>
    </Sheet>
  );
}
