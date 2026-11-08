'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { readSetting } from '../../hooks/useSetting';
import { api } from '../../lib/api';
import {
  claimPlayback,
  keepClip,
  pauseSharedPlayer,
  playThroughSharedPlayer,
  recallVoiceUrl,
  rememberVoiceUrl,
  speakWithBrowser,
  unlockPlayer,
} from '../../lib/audio';
import { voiceKey } from '../../lib/voiceDownload';
import { AlertIcon, PlayIcon, WaveIcon } from './Icons';

const SIZES = { sm: 'h-9 w-9', md: 'h-11 w-11', lg: 'h-14 w-14' };
const ICON = { sm: 15, md: 18, lg: 22 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Ask the server for a Hausa clip. A first-time clip can take longer than the
 * hosting proxy waits; the server keeps generating and saves it, so a short
 * retry picks up the finished clip.
 */
async function fetchVoice(text, language, voice, isCancelled) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await api('/tts', { method: 'POST', json: { text, language, voice } });
    } catch (err) {
      const retryable = !err.offline && err.status >= 500;
      if (!retryable || attempt === 3 || isCancelled()) throw err;
      await wait(3000);
    }
  }
}

/**
 * Plays `text` aloud.
 *
 * Hausa (what the household hears) only ever uses a real voice:
 *   1. a recording by a Hausa speaker
 *   2. the saved ElevenLabs clip (from the phone if stored, otherwise the server)
 *   3. a new ElevenLabs clip, created once on the server and saved
 * If none is available (e.g. offline and never downloaded) it says so instead
 * of reading Hausa with the phone's robotic voice.
 *
 * English / Pidgin (read by the health worker) use the phone's own voice.
 *
 * onSource('native' | 'elevenlabs' | 'elevenlabs-cached' | 'browser' | 'unavailable')
 */
export default function AudioButton({
  text, language, audioUrl, size = 'md', variant = 'brand', autoPlay = false, onSource, label = 'Play audio',
}) {
  const [state, setState] = useState('idle'); // idle | loading | playing | failed
  const [problem, setProblem] = useState('');
  const run = useRef(0); // incremented to cancel an in-flight play
  const releaseRef = useRef(null);
  const browserStopRef = useRef(null);

  const stop = useCallback(() => {
    run.current += 1;
    pauseSharedPlayer();
    browserStopRef.current?.();
    browserStopRef.current = null;
    releaseRef.current?.();
    setState('idle');
  }, []);

  useEffect(() => () => {
    run.current += 1;
    browserStopRef.current?.();
    releaseRef.current?.();
  }, []);

  const play = useCallback(async () => {
    if (state === 'loading' || state === 'playing') return stop();
    if (!text) return undefined;

    unlockPlayer(); // must happen during the tap itself (phone browsers)
    const myRun = ++run.current;
    const cancelled = () => run.current !== myRun;
    releaseRef.current = claimPlayback(stop);
    setProblem('');

    const playClip = async (url, source) => {
      setState('playing');
      onSource?.(source);
      await playThroughSharedPlayer(url, { onEnd: () => !cancelled() && setState('idle') });
      keepClip(url);
    };
    const fail = (message) => {
      if (cancelled()) return;
      setProblem(message);
      setState('failed');
      onSource?.('unavailable');
      setTimeout(() => !cancelled() && setState((s) => (s === 'failed' ? 'idle' : s)), 6000);
    };

    // 1. Recording by a Hausa speaker
    if (audioUrl) {
      try { return await playClip(audioUrl, 'native'); } catch { /* next */ }
    }
    if (cancelled()) return undefined;

    // English / Pidgin: the phone's own voice reads these well enough.
    if (language !== 'ha') {
      const cancel = speakWithBrowser(text, language, { onEnd: () => !cancelled() && setState('idle') });
      if (!cancel) return setState('idle');
      browserStopRef.current = cancel;
      setState('playing');
      onSource?.('browser');
      return undefined;
    }

    // 2. Saved clip this phone already knows about (works offline)
    const voice = readSetting('voice', 'female');
    const key = voiceKey('ha', voice, text);
    const known = recallVoiceUrl(key);
    if (known) {
      try { return await playClip(known, 'elevenlabs-cached'); } catch { /* ask the server */ }
    }
    if (cancelled()) return undefined;

    // 3. Ask the server (creates the clip once if needed, then reuses it)
    setState('loading');
    let reply;
    try {
      reply = await fetchVoice(text, 'ha', voice, cancelled);
    } catch (err) {
      return fail(err.offline
        ? 'This voice is not saved on the phone yet. Use "Download voices" when online.'
        : 'The voice is not ready yet. Tap again in a moment.');
    }
    if (cancelled()) return undefined;
    if (!reply?.audio_url) return fail('No Hausa voice is set up on the server yet.');

    rememberVoiceUrl(key, reply.audio_url);
    try {
      return await playClip(reply.audio_url, reply.cached ? 'elevenlabs-cached' : 'elevenlabs');
    } catch {
      return fail('The voice could not be played. Tap again.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, stop, text, language, audioUrl, onSource]);

  useEffect(() => {
    if (autoPlay) play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const look = state === 'failed'
    ? 'bg-[#FDF0E1] text-ochre border border-ochre/30'
    : variant === 'brand' ? 'brand-fill' : 'tile text-brand';
  const aria = {
    idle: label,
    loading: 'Preparing the voice… tap to cancel',
    playing: 'Stop audio',
    failed: problem || 'Voice not available. Tap to try again',
  }[state];

  return (
    <button
      type="button"
      onClick={play}
      disabled={!text}
      aria-label={aria}
      title={state === 'failed' ? problem : undefined}
      className={`press relative shrink-0 rounded-full flex items-center justify-center disabled:opacity-35 ${SIZES[size]} ${look} ${state === 'playing' ? 'pulse-ring' : ''}`}
    >
      {state === 'loading' && (
        <span className="h-[45%] w-[45%] rounded-full border-2 border-current border-t-transparent animate-spin" aria-hidden="true" />
      )}
      {state === 'playing' && <WaveIcon size={ICON[size]} />}
      {state === 'failed' && <AlertIcon size={ICON[size]} />}
      {state === 'idle' && <PlayIcon size={ICON[size]} className="translate-x-[1px]" />}
    </button>
  );
}
