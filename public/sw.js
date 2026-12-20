const CACHE_NAME = '24buyseven-v45';
const ASSETS = [
  '/',
  '/index.html',
  '/styles.css?v=43',
  '/data.js?v=43',
  '/modules.js?v=43',
  '/backup.js?v=43',
  '/sheets-sync.js?v=43',
  '/security-2fa.js?v=43',
  '/shop.js?v=43',
  '/ai-assistant.js?v=43',
  '/app.js?v=43',
  '/firebase-sync.js?v=43',
  '/manifest.webmanifest',
  '/assets/app_icon_512x512.png'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first so updates deploy immediately, falling back to cache when offline
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const req = e.request.mode === 'navigate' ? new Request(e.request, { cache: 'no-store' }) : e.request;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
