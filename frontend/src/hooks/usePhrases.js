'use client';

import { useCallback, useEffect, useState } from 'react';
import { lastSyncedAt, loadPhrases, syncPhrases } from '../lib/offlineCache';

/** The phrasebook, served from the local copy and refreshed from the server. */
export function usePhrases() {
  const [phrases, setPhrases] = useState([]);
  const [syncedAt, setSyncedAt] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const read = () => {
      setPhrases(loadPhrases());
      setSyncedAt(lastSyncedAt());
    };
    read();
    window.addEventListener('immunobridge:phrases', read);
    return () => window.removeEventListener('immunobridge:phrases', read);
  }, []);

  const refresh = useCallback(async () => {
    setSyncing(true);
    try {
      await syncPhrases();
      setError('');
    } catch (err) {
      setError(err.offline ? 'Offline · showing saved phrases' : err.message);
    } finally {
      setSyncing(false);
    }
  }, []);

  return { phrases, syncedAt, syncing, error, refresh };
}
