'use client';

import { useEffect, useState } from 'react';

/** Online = the browser has a network AND the backend answers /api/health. */
export function useConnectivity(intervalMs = 30000) {
  const [state, setState] = useState({ online: true, checked: false, health: null });

  useEffect(() => {
    let alive = true;
    const check = async () => {
      if (!navigator.onLine) {
        if (alive) setState((s) => ({ ...s, online: false, checked: true }));
        return;
      }
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        const health = res.ok ? await res.json() : null;
        if (alive) setState({ online: Boolean(health), checked: true, health });
      } catch {
        if (alive) setState((s) => ({ ...s, online: false, checked: true }));
      }
    };
    check();
    const id = setInterval(check, intervalMs);
    window.addEventListener('online', check);
    window.addEventListener('offline', check);
    return () => {
      alive = false;
      clearInterval(id);
      window.removeEventListener('online', check);
      window.removeEventListener('offline', check);
    };
  }, [intervalMs]);

  return state;
}
