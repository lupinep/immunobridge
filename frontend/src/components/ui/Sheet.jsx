'use client';

import { useEffect } from 'react';
import { CloseIcon } from './Icons';

/** Bottom sheet dialog. Closes on backdrop tap and on Escape. */
export default function Sheet({ open, onClose, title, subtitle, children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Close" className="absolute inset-0 bg-[#0B2A2C]/25 backdrop-blur-[2px] fade-in" onClick={onClose} />
      <div className="sheet-panel relative w-full max-w-md max-h-[88dvh] flex flex-col rounded-t-4xl bg-[#F5FBF9] shadow-[0_-20px_60px_-20px_rgba(11,92,86,0.35)]">
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-[#0B2A2C]/15" aria-hidden="true" />
        <header className="flex items-start gap-3 px-6 pt-4 pb-3">
          <div className="flex-1 min-w-0">
            <h2 className="text-[19px] font-semibold tracking-tight">{title}</h2>
            {subtitle && <p className="text-[13px] text-muted mt-0.5">{subtitle}</p>}
          </div>
          <button onClick={onClose} aria-label="Close" className="tile press h-9 w-9 rounded-full shrink-0">
            <CloseIcon size={18} />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto overscroll-contain px-6 pb-6">{children}</div>
        {footer && <div className="px-6 pt-3 pb-[calc(var(--safe-bottom)+16px)] border-t border-line/70">{footer}</div>}
      </div>
    </div>
  );
}
