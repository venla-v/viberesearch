// Offline support for the web version: network first, falling back to the last cached copy.
// The app's data lives in localStorage, so with this cache the whole app works without a network.
const CACHE = 'gym-workout-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // Skip dev-server sockets and hot-reload endpoints.
  if (url.pathname.startsWith('/_expo/') || url.pathname.includes('hot') || url.pathname.startsWith('/message')) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req.mode === 'navigate' ? '/' : req, copy));
        }
        return res;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(req.mode === 'navigate' ? '/' : req)) || (await cache.match(req, { ignoreSearch: true })) || Response.error();
      }),
  );
});
