'use client';

import { useState } from 'react';
import { useSetting } from '../../hooks/useSetting';
import { describePlain, describeSource, SPEAKERS, TARGET_LANGUAGES } from '../../lib/translate';
import AudioButton from '../ui/AudioButton';

const VOICE = { native: 'Native voice', elevenlabs: 'ElevenLabs', 'elevenlabs-cached': 'Saved voice', browser: 'Phone voice', unavailable: 'No voice' };
const TONE = { brand: 'text-brand', ochre: 'text-ochre', muted: 'text-stone' };

// Plain explanation when no saved Hausa voice could be played.
const connectivityHint = () =>
  typeof navigator !== 'undefined' && !navigator.onLine
    ? 'Voice not saved on this phone. Download voices when online.'
    : 'Voice not ready yet. Tap play again.';

function Typing() {
  return (
    <span className="typing inline-flex gap-1 py-2" aria-label="Translating">
      {[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 rounded-full bg-brand/70" />)}
    </span>
  );
}

export default function MessageBubble({ message, autoPlay }) {
  const [voice, setVoice] = useState(null);
  const [technical] = useSetting('technical', false);
  const { speaker, source, status, result, error } = message;
  const isWorker = speaker === 'worker';
  const targetName = result?.targetLang === 'en' ? 'English' : TARGET_LANGUAGES[result?.targetLang]?.name;
  const info = technical ? describeSource(result) : describePlain(result);
  const needsReview = technical && result && !result.unavailable && result.translated_text && result.verified === false;

  return (
    <article className={`rise flex ${isWorker ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`w-[88%] max-w-[22rem] rounded-[1.6rem] p-4 ${
          isWorker ? 'glass rounded-br-lg' : 'glass-mint rounded-bl-lg'
        }`}
      >
        <p className="eyebrow">{SPEAKERS[speaker].label} · {SPEAKERS[speaker].langName}</p>
        <p className="text-[15px] text-ink/75 mt-1.5 leading-snug break-words">
          {status === 'transcribing' ? <span className="text-muted">Listening back…</span> : source}
        </p>

        <div className="h-px bg-[#0B2A2C]/10 my-3" />

        {status === 'error' ? (
          <p className="text-[14px] text-danger">{error}</p>
        ) : status !== 'done' ? (
          <Typing />
        ) : result.unavailable ? (
          <p className="text-[14px] text-muted leading-snug">
            {result.offline
              ? 'No internet, and this sentence is not saved on the phone. Pick a ready-made phrase instead.'
              : 'This sentence cannot be translated right now. Please pick a ready-made phrase.'}
          </p>
        ) : (
          <>
            <p className="eyebrow !text-brand/80">{targetName}</p>
            <p className={`mt-1 text-[20px] leading-snug font-semibold tracking-tight break-words ${isWorker ? 'text-brand-deep' : 'text-ink'}`}>
              {result.translated_text}
            </p>
            <div className="flex items-center gap-3 mt-3.5">
              <AudioButton
                size="sm"
                text={result.translated_text}
                language={result.targetLang}
                audioUrl={result.audio_url}
                autoPlay={autoPlay}
                onSource={setVoice}
                label={`Play ${targetName}`}
              />
              <div className="min-w-0 flex-1">
                {info && technical && <p className={`meta ${TONE[info.tone]}`}>{info.label}{voice ? ` · ${VOICE[voice]}` : ''}</p>}
                {info && !technical && <p className={`text-[12px] font-medium ${TONE[info.tone]}`}>{info.label}</p>}
                {voice === 'unavailable' && (
                  <p className="text-[12px] font-medium text-ochre mt-0.5">
                    {connectivityHint()}
                  </p>
                )}
                {needsReview && <p className="meta text-ochre mt-0.5">Not yet checked</p>}
                {technical && result.learned && <p className="meta text-brand mt-0.5">Saved to phrasebook · instant next time</p>}
              </div>
            </div>
          </>
        )}
      </div>
    </article>
  );
}
