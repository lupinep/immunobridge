'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSetting } from '../../hooks/useSetting';
import { api } from '../../lib/api';
import { stopAllAudio } from '../../lib/audio';
import { SPEAKERS, translate } from '../../lib/translate';
import Notice from '../ui/Notice';
import Orb from '../ui/Orb';
import { RestartIcon } from '../ui/Icons';
import Composer from './Composer';
import LanguageMenu from './LanguageMenu';
import ListeningOverlay from './ListeningOverlay';
import MessageBubble from './MessageBubble';
import PhrasePicker from './PhrasePicker';

const STARTERS = [
  'Good morning, we are health workers here for the polio and measles immunization campaign.',
  'May we vaccinate your child today?',
  'Has your child received any vaccines before today?',
];

let nextId = 1;

export default function ConversationView({ active, intent, connectivity }) {
  const [messages, setMessages] = useState([]);
  const [speaker, setSpeaker] = useState('worker');
  const [targetLang, setTargetLang] = useState('ha');
  const [text, setText] = useState('');
  const [listening, setListening] = useState(null); // speaker being recorded
  const [pickerOpen, setPickerOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [autoPlay] = useSetting('autoplay', false);
  const [technical] = useSetting('technical', false);
  const thread = useRef(null);

  const update = (id, patch) => setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)));

  const runTranslation = useCallback(async (id, source, who) => {
    try {
      const result = await translate(source, who, targetLang);
      update(id, { status: 'done', result });
    } catch (err) {
      update(id, { status: 'error', error: err.message });
    }
  }, [targetLang]);

  const send = useCallback((source, who = speaker) => {
    const clean = source.trim();
    if (!clean) return;
    const id = nextId++;
    setNotice('');
    setMessages((list) => [...list, { id, speaker: who, source: clean, status: 'translating', autoPlay: who === 'worker' }]);
    runTranslation(id, clean, who);
  }, [speaker, runTranslation]);

  const startListening = useCallback((who) => {
    setNotice('');
    if (!connectivity.online) {
      setNotice('Voice needs a connection. Type the message or pick a ready-made phrase.');
      return;
    }
    stopAllAudio();
    setSpeaker(who);
    setListening(who);
  }, [connectivity.online]);

  const onRecorded = async (file) => {
    const who = listening;
    setListening(null);
    const id = nextId++;
    setMessages((list) => [...list, { id, speaker: who, source: '', status: 'transcribing', autoPlay: who === 'worker' }]);

    const form = new FormData();
    form.append('file', file.blob, file.name);
    form.append('language', SPEAKERS[who].lang);
    try {
      const { text: heard } = await api('/transcribe', { method: 'POST', form });
      if (!heard) throw new Error('Nothing was heard. Please try again.');
      update(id, { source: heard, status: 'translating' });
      runTranslation(id, heard, who);
    } catch (err) {
      setMessages((list) => list.filter((m) => m.id !== id));
      setNotice(err.offline ? 'Lost connection while sending the recording.' : err.message);
    }
  };

  // Requests coming from the Home tab.
  useEffect(() => {
    if (!intent) return;
    if (intent.type === 'listen') startListening(intent.speaker);
    if (intent.type === 'phrases') setPickerOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intent]);

  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!active) stopAllAudio();
  }, [active]);

  const busy = messages.some((m) => m.status === 'translating' || m.status === 'transcribing');

  return (
    <div className="h-full flex flex-col">
      <header className="flex items-center justify-between gap-3 px-5 safe-top pb-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold tracking-tight truncate">Conversation</h1>
          <p className="text-[12.5px] text-muted truncate">
            {!connectivity.online ? 'Offline · saved phrases only' : technical ? (connectivity.health?.groq_configured ? 'Online · AI ready' : 'Online · phrasebook only') : 'Online'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {messages.length > 0 && (
            <button
              onClick={() => { stopAllAudio(); setMessages([]); }}
              aria-label="New conversation"
              className="tile press h-10 w-10 rounded-full"
            >
              <RestartIcon />
            </button>
          )}
          <LanguageMenu value={targetLang} onChange={setTargetLang} />
        </div>
      </header>

      <section ref={thread} className="flex-1 min-h-0 overflow-y-auto px-4 pb-3" aria-live="polite">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-6">
            <Orb size={168} />
            <h2 className="mt-7 text-[24px] font-bold tracking-tight">Start the conversation</h2>
            <p className="mt-2 text-[14px] text-muted max-w-[18rem] leading-relaxed">
              Tap a microphone and speak. You will see and hear the translation.
            </p>
            <div className="mt-6 w-full space-y-2">
              {STARTERS.map((s) => (
                <button key={s} onClick={() => send(s, 'worker')} className="glass press w-full rounded-2xl px-4 py-3 text-left text-[13.5px] leading-snug">
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} autoPlay={autoPlay && m.autoPlay && m.speaker === 'worker'} />
            ))}
          </div>
        )}
      </section>

      {notice && <Notice tone="ochre" className="px-6 pb-1">{notice}</Notice>}

      <Composer
        speaker={speaker}
        onSpeakerChange={setSpeaker}
        text={text}
        onTextChange={setText}
        busy={busy}
        onSend={() => { send(text); setText(''); }}
        onListen={startListening}
        onOpenPhrases={() => setPickerOpen(true)}
      />

      <PhrasePicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        speaker={speaker}
        onSpeakerChange={setSpeaker}
        targetLang={targetLang}
        onPick={(phrase) => { setPickerOpen(false); send(phrase); }}
      />

      {listening && (
        <ListeningOverlay
          speaker={listening}
          onDone={onRecorded}
          onCancel={() => setListening(null)}
          onError={(msg) => { setListening(null); setNotice(msg); }}
        />
      )}
    </div>
  );
}
