'use client';

import { useEffect } from 'react';

// Production: register the offline app shell. Development: remove any worker
// left from a production run so stale cached chunks never break hot reload.
export default function ServiceWorker() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    } else {
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
    }
  }, []);
  return null;
}
