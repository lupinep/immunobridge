import { api } from './api';
import { syncPhrases, translateOffline } from './offlineCache';

export const SPEAKERS = {
  worker: { label: 'Health worker', lang: 'en', langName: 'English', mode: 'worker_to_household' },
  household: { label: 'Household', lang: 'ha', langName: 'Hausa', mode: 'household_to_worker' },
};

export const TARGET_LANGUAGES = {
  ha: { name: 'Hausa', pair: 'English ↔ Hausa' },
  pcm: { name: 'Pidgin', pair: 'English ↔ Pidgin' },
};

/**
 * Cache-first translation: server (SQLite → Llama 3.3 → term list), and when the
 * server is unreachable, the browser copy of the phrasebook.
 */
export async function translate(text, speaker, targetLang) {
  const { lang: source, mode } = SPEAKERS[speaker];
  const target = speaker === 'worker' ? targetLang : 'en';

  try {
    const result = await api('/translate', {
      method: 'POST',
      json: { text, source_lang: source, target_lang: target, mode },
    });
    if (result.cache_hit === false && !result.unavailable) syncPhrases().catch(() => {});
    return { ...result, targetLang: target };
  } catch (err) {
    if (!err.offline) throw err;
    const local = translateOffline(text, source, target);
    return local
      ? { ...local, targetLang: target }
      : { translated_text: '', unavailable: true, offline: true, latency_ms: 0, targetLang: target };
  }
}

/** "openai/gpt-oss-120b" -> "gpt-oss-120b" */
export const modelName = (id) => (id ? id.split('/').pop() : 'Cloud AI');

export const ROLE_LABELS = {
  worker: 'Health worker',
  reviewer: 'Hausa reviewer',
  supervisor: 'Supervisor',
};

/** Technical wording (model, timings) for the supervisor's demo view. */
export function describeSource(result) {
  if (!result) return null;
  const ms = `${Math.round(result.latency_ms ?? 0)} ms`;
  if (result.unavailable) return { label: result.offline ? 'Offline · no saved match' : 'No translation available', tone: 'muted' };
  if (result.offline) return { label: `Saved offline · ${ms}`, tone: 'muted' };
  if (result.cache_hit) return { label: `Phrasebook · ${ms}`, tone: 'brand' };
  if (result.source?.includes('Fallback')) return { label: `Term list · ${ms}`, tone: 'muted' };
  return { label: `${modelName(result.model)} · ${ms}`, tone: 'ochre' };
}

/** Plain wording for health workers: is this translation checked or not? */
export function describePlain(result) {
  if (!result || result.unavailable || !result.translated_text) return null;
  if (result.verified) return { label: 'Checked translation', tone: 'brand' };
  return { label: 'Not yet checked by a Hausa speaker', tone: 'ochre' };
}
