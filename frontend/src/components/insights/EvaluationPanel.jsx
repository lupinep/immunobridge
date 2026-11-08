'use client';

import { useState } from 'react';
import { useRecorder } from '../../hooks/useRecorder';
import { api } from '../../lib/api';
import { formatDuration } from '../../lib/format';
import Notice from '../ui/Notice';
import { MicIcon, StopIcon } from '../ui/Icons';

/** Reviewer tools for the thesis metrics (section 3.5): BLEU and WER. */
export default function EvaluationPanel({ onMeasured, aiReady }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [reference, setReference] = useState('');
  const [language, setLanguage] = useState('ha');
  const recorder = useRecorder({ maxSeconds: 45, basename: 'wer-sample' });

  const runBleu = async () => {
    setBusy(true);
    setMessage('Translating reviewed phrases with the AI…');
    try {
      const r = await api('/metrics/bleu', { method: 'POST' });
      setMessage(`BLEU ${r.bleu}% with the phrasebook vs ${r.bleu_plain}% without, across ${r.sentences} reviewed sentences.`);
      onMeasured();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  const toggleWer = async () => {
    if (!recorder.recording) {
      if (!reference.trim()) return setMessage('First type exactly what you are going to say.');
      try {
        await recorder.start();
        setMessage('');
      } catch (err) {
        setMessage(err.message);
      }
      return undefined;
    }
    const file = await recorder.stop();
    if (!file) return undefined;
    const form = new FormData();
    form.append('file', file.blob, file.name);
    form.append('reference', reference.trim());
    form.append('language', language);
    setBusy(true);
    setMessage('Transcribing…');
    try {
      const r = await api('/metrics/wer', { method: 'POST', form });
      setMessage(`WER ${r.wer}% · ${r.errors} of ${r.words} words wrong. Heard: “${r.hypothesis}”`);
      setReference('');
      onMeasured();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  return (
    <section className="glass rounded-4xl p-5">
      <h2 className="text-[17px] font-semibold tracking-tight">Run an evaluation</h2>
      <p className="text-[12.5px] text-muted mt-0.5">Supervisor tools · results feed the figures above</p>
      {aiReady === false && (
        <Notice tone="ochre" className="mt-3">Both tests use Groq. Add GROQ_API_KEY to backend/.env and restart the server.</Notice>
      )}

      <div className="mt-4 rounded-3xl bg-white/70 border border-white p-4">
        <p className="text-[14px] font-medium">Translation accuracy (BLEU)</p>
        <p className="text-[12.5px] text-muted mt-1 leading-snug">
          The AI translates every reviewed English phrase twice (on its own, and guided by the phrasebook) and both are compared with the reviewed Hausa.
        </p>
        <button onClick={runBleu} disabled={busy || recorder.recording || aiReady === false} className="brand-fill press mt-3 h-11 px-5 rounded-full text-[14px] font-semibold disabled:opacity-50">
          Run BLEU test
        </button>
      </div>

      <div className="mt-3 rounded-3xl bg-white/70 border border-white p-4">
        <p className="text-[14px] font-medium">Speech recognition (WER)</p>
        <p className="text-[12.5px] text-muted mt-1 leading-snug">Type a sentence, record yourself saying it, and compare word by word.</p>
        <input
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          disabled={recorder.recording || busy}
          placeholder="Sentence you will say"
          className="field mt-3"
        />
        <div className="flex items-center gap-2 mt-3">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-white/80 border border-white">
            {[['ha', 'Hausa'], ['en', 'English']].map(([key, label]) => (
              <button
                key={key}
                onClick={() => setLanguage(key)}
                disabled={recorder.recording || busy}
                className={`h-9 px-3.5 rounded-full text-[13px] font-medium ${language === key ? 'brand-fill' : 'text-muted'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            onClick={toggleWer}
            disabled={busy || aiReady === false}
            className={`press relative ml-auto h-11 px-4 rounded-full flex items-center gap-2 text-[14px] font-semibold disabled:opacity-50 ${recorder.recording ? 'brand-fill pulse-ring' : 'tile text-brand-deep'}`}
          >
            {recorder.recording
              ? <><StopIcon size={15} /> <span className="font-mono">{formatDuration(recorder.seconds)}</span></>
              : <><MicIcon size={18} /> Record</>}
          </button>
        </div>
      </div>

      <Notice className="mt-4">{message}</Notice>
    </section>
  );
}
