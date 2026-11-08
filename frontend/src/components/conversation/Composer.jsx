'use client';

import { useEffect, useRef } from 'react';
import { SPEAKERS } from '../../lib/translate';
import { BookOpenIcon, MicIcon, SendIcon, SwapIcon } from '../ui/Icons';

export default function Composer({ speaker, onSpeakerChange, text, onTextChange, onSend, onListen, onOpenPhrases, busy }) {
  const input = useRef(null);
  const who = SPEAKERS[speaker];

  // Grow with the text up to ~4 lines.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    if (!el.scrollHeight) return; // tab is hidden; measure again when text changes
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
    el.style.overflowY = el.scrollHeight > 112 ? 'auto' : 'hidden';
  }, [text]);

  const submit = (e) => {
    e.preventDefault();
    if (text.trim() && !busy) onSend();
  };

  return (
    <div className="px-4 pt-2 space-y-2.5">
      <form onSubmit={submit} className="glass rounded-[1.6rem] flex items-end gap-1.5 p-1.5">
        <button
          type="button"
          onClick={() => onSpeakerChange(speaker === 'worker' ? 'household' : 'worker')}
          className="press h-10 shrink-0 rounded-full bg-brand-soft text-brand-deep pl-3 pr-2.5 flex items-center gap-1 text-[12px] font-bold"
          aria-label={`Typing as ${who.label} in ${who.langName}. Tap to switch.`}
        >
          {speaker === 'worker' ? 'EN' : 'HA'} <SwapIcon size={14} />
        </button>
        <textarea
          ref={input}
          rows={1}
          value={text}
          onChange={(e) => onTextChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) submit(e);
          }}
          placeholder={speaker === 'worker' ? 'Type in English…' : 'Type what they said in Hausa…'}
          aria-label="Message"
          className="flex-1 min-w-0 min-h-[40px] resize-none overflow-hidden bg-transparent py-2.5 px-1 text-[15px] leading-snug placeholder:text-stone outline-none"
        />
        <button
          type="submit"
          disabled={!text.trim() || busy}
          aria-label="Translate"
          className="brand-fill press h-10 w-10 shrink-0 rounded-full flex items-center justify-center disabled:opacity-35 disabled:shadow-none"
        >
          <SendIcon size={19} />
        </button>
      </form>

      <div className="grid grid-cols-[1fr_auto_1fr] gap-2.5">
        <button onClick={() => onListen('worker')} className="brand-fill press h-[58px] rounded-full flex items-center gap-2.5 pl-2 pr-4">
          <span className="h-11 w-11 rounded-full bg-white/20 flex items-center justify-center"><MicIcon size={20} /></span>
          <span className="text-left leading-tight min-w-0">
            <span className="block text-[14px] font-semibold">English</span>
            <span className="block text-[11px] opacity-80">Worker</span>
          </span>
        </button>
        <button onClick={onOpenPhrases} aria-label="Ready-made phrases" className="tile press h-[58px] w-[58px] rounded-full text-brand">
          <BookOpenIcon size={22} />
        </button>
        <button onClick={() => onListen('household')} className="glass press h-[58px] rounded-full flex items-center gap-2.5 pl-2 pr-4">
          <span className="h-11 w-11 rounded-full bg-brand-soft text-brand-deep flex items-center justify-center"><MicIcon size={20} /></span>
          <span className="text-left leading-tight min-w-0">
            <span className="block text-[14px] font-semibold">Hausa</span>
            <span className="block text-[11px] text-muted">Household</span>
          </span>
        </button>
      </div>
    </div>
  );
}
