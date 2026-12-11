// PixelForge service worker. The build (vite.config.ts) replaces the two
// placeholders below with the list of files and a version made from them.
const VERSION = '__PIXELFORGE_VERSION__';
const PRECACHE = __PIXELFORGE_PRECACHE__;
const CACHE = `pixelforge-${VERSION}`;

// Everything the app needs, cached on install so it opens without a connection.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

// Old versions are removed once this one takes over.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('pixelforge-') && k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

// The page asks the waiting version to take over when the person accepts "Actualizar".
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // Pages load the cached app shell; files come from the cache first.
      const cached =
        request.mode === 'navigate'
          ? await cache.match('./')
          : await cache.match(request, { ignoreSearch: true, ignoreVary: true });
      if (cached) return cached;
      return fetch(request);
    })(),
  );
});
