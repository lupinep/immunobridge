// Audio helpers: one clip plays at a time across the whole app, and recordings
// keep the container format the browser actually produced (webm, or mp4 on iOS).

let stopCurrent = null;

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
