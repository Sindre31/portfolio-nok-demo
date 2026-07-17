// Offline app shell. Navigations are network-first with the last good copy of
// '/' as fallback; hashed build assets and static branding are cache-first.
// The two API lookup routes are never cached — they must stay live-only.
const CACHE = 'pfd-shell-v1';

const CACHEABLE = (path) =>
  path.startsWith('/_next/static/') || path === '/icon.svg' || path === '/apple-icon.png' || path === '/manifest.webmanifest';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('/', copy));
          }
          return res;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then(
      (hit) =>
        hit ||
        fetch(e.request).then((res) => {
          if (res.ok && CACHEABLE(url.pathname)) {
            const copy = res.clone();
            caches.open(CACHE).then(async (c) => {
              await c.put(e.request, copy);
              // Hashed assets from old deploys are never requested again;
              // cap them so the cache doesn't grow forever (keys() preserves
              // insertion order, so the oldest go first). Never touches the
              // cached '/' shell or the static branding files.
              const assets = (await c.keys()).filter((k) => new URL(k.url).pathname.startsWith('/_next/static/'));
              for (const k of assets.slice(0, Math.max(0, assets.length - 80))) await c.delete(k);
            });
          }
          return res;
        }),
    ),
  );
});
