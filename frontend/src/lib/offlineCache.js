// Browser copy of the SQLite phrase cache. Saved phrases keep translating when
// the network or backend is unavailable (thesis 3.3.4). Same safety rules as
// the server: numbers and negation must agree before a fuzzy match is used.

import { api } from './api';

const PHRASES_KEY = 'immunobridge.phrases.v2';
const SYNCED_KEY = 'immunobridge.phrases.syncedAt';
const THRESHOLD = 88;

const NUMBER_WORDS = new Set([
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'twenty', 'thirty', 'forty', 'fifty', 'hundred', 'first', 'second', 'third', 'once', 'twice', 'half',
  'daya', 'biyu', 'uku', 'hudu', 'biyar', 'shida', 'bakwai', 'takwas', 'tara', 'goma', 'ashirin', 'talatin', 'dari',
]);
const NEGATION_WORDS = new Set([
  'not', 'no', 'never', 'dont', 'cannot', 'cant', 'without', 'wont', 'nobody', 'none',
  'kada', 'babu', 'ban', 'ba', 'bai', 'bata',
]);
const COLUMN = { en: 'english', ha: 'hausa', pcm: 'pidgin' };

export const normalize = (text) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();

function signature(norm) {
  const tokens = norm.split(' ');
  const numbers = tokens.filter((t) => /^\d+$/.test(t) || NUMBER_WORDS.has(t)).sort().join(',');
  return `${numbers}|${tokens.some((t) => NEGATION_WORDS.has(t))}`;
}

// 2·LCS / (|a|+|b|): the same family of ratio as difflib / thefuzz on the server.
function similarity(a, b) {
  if (!a.length && !b.length) return 100;
  let prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = [0];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    }
    prev = cur;
  }
  return Math.round((200 * prev[b.length]) / (a.length + b.length));
}

// Same rule as the server (backend/app/matching.py): a near-match is only
// reused if the sentences differ by spelling, punctuation or filler words.
const FILLER_WORDS = new Set([
  'a', 'an', 'the', 'please', 'kindly', 'and', 'so', 'now', 'just', 'very', 'really',
  'is', 'are', 'be', 'it', 'this', 'that', 'these', 'those', 'of', 'to', 'for', 'with',
  'da', 'na', 'ta', 'ne', 'ce', 'shin', 'fa', 'kuma', 'don', 'allah',
]);

const sameWord = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && similarity(a, b) >= 85);

function meaningPreserved(query, candidate) {
  if (signature(query) !== signature(candidate)) return false;
  const q = query.split(' ');
  const c = candidate.split(' ');
  for (const [words, others] of [[q, c], [c, q]]) {
    for (const word of words) {
      if (FILLER_WORDS.has(word)) continue;
      if (!others.some((other) => sameWord(word, other))) return false;
    }
  }
  return true;
}

export function loadPhrases() {
  try {
    return JSON.parse(localStorage.getItem(PHRASES_KEY) || '[]');
  } catch {
    return [];
  }
}

export function lastSyncedAt() {
  try {
    return Number(localStorage.getItem(SYNCED_KEY)) || null;
  } catch {
    return null;
  }
}

export function savePhrases(list) {
  try {
    localStorage.setItem(PHRASES_KEY, JSON.stringify(list));
    localStorage.setItem(SYNCED_KEY, String(Date.now()));
  } catch { /* storage full or blocked: offline cache is best-effort */ }
  window.dispatchEvent(new Event('immunobridge:phrases'));
}

/** Fetch the full phrasebook from the server and keep a local copy. */
export async function syncPhrases() {
  const data = await api('/phrases');
  const list = data.phrases || [];
  savePhrases(list);
  return list;
}

/** Returns a /api/translate-shaped result, or null when there is no safe match. */
export function translateOffline(text, sourceLang, targetLang) {
  const started = performance.now();
  const query = normalize(text);
  let best = null;
  let bestScore = 0;

  for (const phrase of loadPhrases()) {
    const candidate = phrase[COLUMN[sourceLang]];
    if (!candidate) continue;
    const norm = normalize(candidate);
    const score = similarity(query, norm);
    if (score < 100 && (score < THRESHOLD || !meaningPreserved(query, norm))) continue;
    if (score > bestScore) {
      best = phrase;
      bestScore = score;
    }
  }

  const output = best?.[COLUMN[targetLang]];
  if (!output || bestScore < THRESHOLD) return null;
  return {
    translated_text: output,
    audio_url: targetLang === 'ha' ? best.audio_url : null,
    source: 'Browser Offline Cache',
    cache_hit: true,
    offline: true,
    verified: Boolean(best.is_verified),
    phrase_id: best.id,
    similarity_score: bestScore,
    latency_ms: Math.max(1, Math.round(performance.now() - started)),
  };
}
