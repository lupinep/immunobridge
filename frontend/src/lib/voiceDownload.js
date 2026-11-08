// "Download voices for offline": save every Hausa clip onto the phone so the
// household always hears a real voice, even with no network.

import { api } from './api';
import { rememberVoiceUrl, storeClip } from './audio';

const SUMMARY_KEY = 'immunobridge.voiceDownload';

export const voiceKey = (language, voice, text) => `${language}|${voice}|${text}`;

export function lastVoiceDownload() {
  try {
    return JSON.parse(localStorage.getItem(SUMMARY_KEY) || 'null');
  } catch {
    return null;
  }
}

/**
 * Download all saved clips for `voice`. onProgress(done, total) is called as it goes.
 * Returns { saved, failed, missing } where `missing` are phrases the server has
 * not created a voice for yet (the supervisor's "Prepare voices" fixes that).
 */
export async function downloadVoices(voice, onProgress) {
  const { items, missing } = await api(`/voices/manifest?voice=${voice}`);
  let saved = 0;
  let failed = 0;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    // eslint-disable-next-line no-await-in-loop
    const ok = await storeClip(item.url);
    if (ok) {
      saved += 1;
      if (item.kind === 'voice') rememberVoiceUrl(voiceKey('ha', voice, item.text), item.url);
    } else {
      failed += 1;
    }
    onProgress?.(i + 1, items.length);
  }
  const summary = { voice, saved, failed, missing, at: Date.now() };
  try {
    localStorage.setItem(SUMMARY_KEY, JSON.stringify(summary));
  } catch { /* ignore */ }
  return summary;
}
