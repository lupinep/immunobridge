'use client';

import { useCallback, useEffect, useState } from 'react';

const storageKeyFor = (key) => `immunobridge.setting.${key}`;

/** Read a saved preference right now (e.g. at the moment audio starts). */
export function readSetting(key, fallback) {
  if (typeof window === 'undefined') return fallback;
  try {
    const stored = localStorage.getItem(storageKeyFor(key));
    return stored === null ? fallback : JSON.parse(stored);
  } catch {
    return fallback;
  }
}

/** A small boolean/string preference persisted in localStorage. */
export function useSetting(key, initial) {
  const storageKey = storageKeyFor(key);
  // Read the saved value immediately, not after the first render; otherwise
  // anything that runs on mount (like auto-play) sees the default instead.
  const [value, setValue] = useState(() => readSetting(key, initial));

  useEffect(() => {
    const read = () => {
      try {
        const stored = localStorage.getItem(storageKey);
        if (stored !== null) setValue(JSON.parse(stored));
      } catch { /* ignore */ }
    };
    read();
    // Keep every component using this setting in step.
    const onChange = (e) => e.detail === storageKey && read();
    window.addEventListener('immunobridge:setting', onChange);
    return () => window.removeEventListener('immunobridge:setting', onChange);
  }, [storageKey]);

  const update = useCallback((next) => {
    setValue(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent('immunobridge:setting', { detail: storageKey }));
  }, [storageKey]);

  return [value, update];
}
