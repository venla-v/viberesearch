// Offline support for the web build: app shell and bundles are cached so the app opens without a network.
// API calls (other origin) are never cached; workout data lives in local storage.
const CACHE = 'lift-log-v2';

self.addEventListener('install', (e) => {
  e.waitUntil(
    fetch('/precache.json')
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => [])
      .then((files) => caches.open(CACHE).then((c) => c.addAll(['/', ...files.filter((f) => f !== '/index.html')])))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (e.request.mode === 'navigate') {
    // Network first for pages so deploys show up; any route falls back to the cached SPA shell.
    e.respondWith(
      fetch(e.request)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('/', copy)); return res; })
        .catch(() => caches.match('/')),
    );
    return;
  }
  // Bundles have content hashes in their names, so cache first is safe.
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    })),
  );
});
