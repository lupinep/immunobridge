'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { readSetting } from '../../hooks/useSetting';
import { api } from '../../lib/api';
import { claimPlayback, speakWithBrowser } from '../../lib/audio';
import { PlayIcon, WaveIcon } from './Icons';

const SIZES = { sm: 'h-9 w-9', md: 'h-11 w-11', lg: 'h-14 w-14' };
const ICON = { sm: 15, md: 18, lg: 22 };

/**
 * Plays `text` using the best available voice:
 *   1. a native human recording (audioUrl)   2. ElevenLabs   3. the browser's own voice
 * Reports which one played through onSource('native' | 'elevenlabs' | 'browser').
 */
export default function AudioButton({
  text, language, audioUrl, size = 'md', variant = 'brand', autoPlay = false, onSource, label = 'Play audio',
}) {
  const [playing, setPlaying] = useState(false);
  const stopRef = useRef(null);
  const releaseRef = useRef(null);

  const stop = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
    releaseRef.current?.();
    setPlaying(false);
  }, []);

  useEffect(() => stop, [stop]);

  const playUrl = (url) => new Promise((resolve, reject) => {
    const audio = new Audio(url);
    audio.onended = () => { setPlaying(false); resolve(); };
    audio.onerror = reject;
    stopRef.current = () => audio.pause();
    audio.play().then(() => setPlaying(true)).catch(reject);
  });

  const play = useCallback(async () => {
    if (playing) return stop();
    if (!text) return undefined;
    releaseRef.current = claimPlayback(stop);
    setPlaying(true);

    if (audioUrl) {
      try { onSource?.('native'); return await playUrl(audioUrl); } catch { /* next tier */ }
    }
    try {
      // Read the voice choice at the moment of playing, so it is always the current one.
      const voice = readSetting('voice', 'female');
      const { audio_url: url, cached } = await api('/tts', { method: 'POST', json: { text, language, voice } });
      if (url) { onSource?.(cached ? 'elevenlabs-cached' : 'elevenlabs'); return await playUrl(url); }
    } catch { /* next tier */ }

    const cancel = speakWithBrowser(text, language, { onEnd: () => setPlaying(false) });
    if (cancel) {
      stopRef.current = cancel;
      onSource?.('browser');
    } else {
      setPlaying(false);
    }
    return undefined;
  }, [playing, stop, text, language, audioUrl, onSource]);

  useEffect(() => {
    if (autoPlay) play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const look = variant === 'brand' ? 'brand-fill' : 'tile text-brand';
  return (
    <button
      type="button"
      onClick={play}
      disabled={!text}
      aria-label={playing ? 'Stop audio' : label}
      className={`press relative shrink-0 rounded-full flex items-center justify-center disabled:opacity-35 ${SIZES[size]} ${look} ${playing ? 'pulse-ring' : ''}`}
    >
      {playing ? <WaveIcon size={ICON[size]} /> : <PlayIcon size={ICON[size]} className="translate-x-[1px]" />}
    </button>
  );
}
