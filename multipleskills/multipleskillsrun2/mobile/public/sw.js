/* GymLog service worker: lets the static web build open and reload without a network.
 * Navigations: network first, falling back to the cached app shell.
 * Static assets (JS, CSS, fonts, images): cache first, filled on first use.
 * API calls to the backend are never cached. */
const CACHE = 'gymlog-web-v1';

async function precache() {
  const cache = await caches.open(CACHE);
  await cache.addAll(['/', '/index.html']);
  // precache.json is written by scripts/precache-manifest.mjs after "expo export".
  const res = await fetch('/precache.json', { cache: 'no-store' }).catch(() => null);
  if (res && res.ok) await cache.addAll(await res.json());
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/index.html', copy));
          return res;
        })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    })),
  );
});
