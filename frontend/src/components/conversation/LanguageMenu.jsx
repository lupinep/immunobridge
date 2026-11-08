'use client';

import { useState } from 'react';
import { TARGET_LANGUAGES } from '../../lib/translate';
import { ChevronDown } from '../ui/Icons';

export default function LanguageMenu({ value, onChange }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="glass press h-10 pl-4 pr-3 rounded-full flex items-center gap-1.5 text-[13.5px] font-medium whitespace-nowrap"
      >
        <span className="hidden min-[430px]:inline">{TARGET_LANGUAGES[value].pair}</span>
        <span className="min-[430px]:hidden">EN ↔ {value === 'ha' ? 'HA' : 'PCM'}</span>
        <ChevronDown className="text-muted" />
      </button>
      {open && (
        <>
          <button aria-label="Close menu" className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
          <ul role="listbox" className="absolute right-0 top-12 z-40 w-60 rounded-3xl bg-[#F5FBF9] shadow-[0_20px_50px_-20px_rgba(11,92,86,0.45)] border border-white p-1.5 fade-in">
            {Object.entries(TARGET_LANGUAGES).map(([code, lang]) => (
              <li key={code}>
                <button
                  role="option"
                  aria-selected={code === value}
                  onClick={() => { onChange(code); setOpen(false); }}
                  className={`w-full text-left px-4 py-3 rounded-2xl text-[14px] ${code === value ? 'bg-brand-soft text-brand-deep font-semibold' : ''}`}
                >
                  {lang.pair}
                </button>
              </li>
            ))}
            <li>
              <div className="px-4 py-3 text-[14px] text-stone flex items-center justify-between" aria-disabled="true">
                Mada · Eggon <span className="text-[11px] font-semibold uppercase tracking-wider">v2.0</span>
              </div>
            </li>
          </ul>
        </>
      )}
    </div>
  );
}
