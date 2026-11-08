// ImmunoBridge service worker: keeps the app shell available with no network.
// API calls are never cached here (offline translation uses the local phrasebook);
// voice clips are cached so saved audio also plays offline.
const CACHE = 'immunobridge-shell-v5';
const AUDIO_CACHE = 'immunobridge-audio-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(['/', '/manifest.json', '/icon-192.png', '/fonts/plus-jakarta-sans-latin.woff2', '/fonts/plus-jakarta-sans-latin-ext.woff2']))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== AUDIO_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Voice clips have unique, never-reused file names: keep them for offline playback.
  // Range requests (Safari media) go to the network; the app plays stored
  // clips from Cache Storage itself when offline.
  if (url.pathname.startsWith('/static/audio/') && !req.headers.has('range')) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then((cache) => cache.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      })))
    );
    return;
  }
  if (url.pathname.startsWith('/static/')) return;

  // Pages: network first, fall back to the cached shell.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/', copy));
          return res;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // Hashed build assets are immutable: cache first.
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      }))
    );
    return;
  }

  // Icons / manifest: stale-while-revalidate.
  event.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
