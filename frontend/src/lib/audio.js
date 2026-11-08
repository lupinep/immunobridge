// Audio helpers: one clip plays at a time across the whole app, and recordings
// keep the container format the browser actually produced (webm, or mp4 on iOS).

let stopCurrent = null;

// ── One shared player, unlocked by the user's tap ────────────────────────────
// Phone browsers only allow audio to start straight after a tap. A Hausa clip
// can take several seconds to be generated, so the tap "unlocks" this element
// immediately with a silent sound, and the real clip later plays through it.

const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
let sharedPlayer = null;

export function unlockPlayer() {
  if (typeof Audio === 'undefined') return null;
  if (!sharedPlayer) sharedPlayer = new Audio();
  sharedPlayer.src = SILENCE;
  sharedPlayer.play().catch(() => {});
  return sharedPlayer;
}

// ── Clips stored on the phone ─────────────────────────────────────────────────
// Kept in the browser's Cache Storage (same cache the service worker uses).
// Playing from a stored copy works offline and avoids Safari's limits on
// streaming audio through a service worker.

export const AUDIO_CACHE = 'immunobridge-audio-v1';
let lastObjectUrl = null;

async function audioCache() {
  if (typeof caches === 'undefined') return null;
  try {
    return await caches.open(AUDIO_CACHE);
  } catch {
    return null;
  }
}

/** Save a clip on the phone (no-op if it is already there). Returns true when stored. */
export async function storeClip(url) {
  const cache = await audioCache();
  if (!cache) return false;
  if (await cache.match(url)) return true;
  try {
    const res = await fetch(url);
    if (!res.ok) return false;
    await cache.put(url, res);
    return true;
  } catch {
    return false;
  }
}

async function storedObjectUrl(url) {
  const cache = await audioCache();
  const hit = cache && (await cache.match(url));
  if (!hit) return null;
  if (lastObjectUrl) URL.revokeObjectURL(lastObjectUrl);
  lastObjectUrl = URL.createObjectURL(await hit.blob());
  return lastObjectUrl;
}

/** Play a clip through the tap-unlocked player, from the phone's copy when available. */
export async function playThroughSharedPlayer(url, { onEnd } = {}) {
  const player = sharedPlayer || unlockPlayer();
  const local = await storedObjectUrl(url);
  await new Promise((resolve, reject) => {
    player.onended = () => { onEnd?.(); resolve(); };
    player.onerror = () => reject(new Error('Audio could not be played.'));
    player.src = local || url;
    player.play().catch(reject);
  });
}

/** After a clip played from the network, keep a copy on the phone for next time. */
export function keepClip(url) {
  storeClip(url).catch(() => {});
}

export function pauseSharedPlayer() {
  sharedPlayer?.pause();
}

// ── Where each generated clip lives, kept on the phone for offline playback ──

const VOICE_URLS_KEY = 'immunobridge.voiceUrls';

export function rememberVoiceUrl(key, url) {
  try {
    const map = JSON.parse(localStorage.getItem(VOICE_URLS_KEY) || '{}');
    map[key] = url;
    const keys = Object.keys(map);
    if (keys.length > 800) keys.slice(0, keys.length - 800).forEach((k) => delete map[k]);
    localStorage.setItem(VOICE_URLS_KEY, JSON.stringify(map));
  } catch { /* best effort */ }
}

export function recallVoiceUrl(key) {
  try {
    return JSON.parse(localStorage.getItem(VOICE_URLS_KEY) || '{}')[key] || null;
  } catch {
    return null;
  }
}

export function claimPlayback(stop) {
  if (stopCurrent && stopCurrent !== stop) stopCurrent();
  stopCurrent = stop;
  return () => {
    if (stopCurrent === stop) stopCurrent = null;
  };
}

export function stopAllAudio() {
  stopCurrent?.();
  stopCurrent = null;
}

export function recordingFile(recorder, chunks, basename = 'recording') {
  const type = recorder.mimeType || 'audio/webm';
  const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
  return { blob: new Blob(chunks, { type }), name: `${basename}.${ext}` };
}

const SPEECH_LANG = { ha: 'ha-NG', pcm: 'en-NG', en: 'en-GB' };

export function speakWithBrowser(text, language, { onEnd } = {}) {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = SPEECH_LANG[language] || 'en-GB';
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith(utterance.lang.slice(0, 2)));
  if (voice) utterance.voice = voice;
  utterance.rate = 0.92;
  utterance.onend = onEnd;
  utterance.onerror = onEnd;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return () => window.speechSynthesis.cancel();
}
