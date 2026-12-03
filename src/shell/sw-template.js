// Service worker template. vite.config.ts fills in VERSION and PRECACHE at build time and emits /sw.js.
/* global self, caches, fetch, URL */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const SHELL = `recdeck-shell-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          // Old shell versions, and the API cache earlier versions kept.
          keys.filter((k) => k === 'recdeck-api' || (k.startsWith('recdeck-shell-') && k !== SHELL)).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; // POSTs go straight to the network; the result queue handles failure.
  const url = new URL(req.url);

  // The Worker API (any origin) goes straight to the network, never cached: the page keeps its own snapshot.
  if (url.pathname.startsWith('/api/')) return;

  if (url.origin !== self.location.origin) return;

  // App navigations: the precached shell (hash routing means one document).
  if (req.mode === 'navigate') {
    event.respondWith(caches.match('/index.html').then((hit) => hit || fetch(req)));
    return;
  }

  // Cache-first for assets.
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
