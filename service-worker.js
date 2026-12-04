const CACHE_VERSION = 'spt-v1.5.0';
const APP_SHELL_CACHE = `${CACHE_VERSION}-shell`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './js/utils.js',
  './js/db.js',
  './js/calc-engine.js',
  './js/calculator.js',
  './js/notes.js',
  './js/links.js',
  './js/email.js',
  './js/whatsapp.js',
  './js/vcf.js',
  './js/calendar.js',
  './js/dashboard.js',
  './js/backup.js',
  './js/pwa.js',
  './js/app.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/vinnertech-logo.png'
];

const CDN_ASSETS = [
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css',
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js',
  'https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shellCache = await caches.open(APP_SHELL_CACHE);
      await shellCache.addAll(APP_SHELL_ASSETS);

      const runtimeCache = await caches.open(RUNTIME_CACHE);
      await Promise.allSettled(
        CDN_ASSETS.map(async (url) => {
          try {
            const response = await fetch(url, { mode: 'cors' });
            if (response && response.ok) {
              await runtimeCache.put(url, response);
            }
          } catch (_) {
            // CDN may be unreachable during offline install; app has built-in CSS fallbacks
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => !key.startsWith(CACHE_VERSION))
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Navigation requests (including PWA Share Target & App Shortcuts with query params)
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const networkResp = await fetch(request, { cache: 'no-cache' });
          if (networkResp && networkResp.ok) {
            const cache = await caches.open(APP_SHELL_CACHE);
            cache.put('./index.html', networkResp.clone());
            return networkResp;
          }
        } catch (_) {
          // Offline: serve cached index.html while preserving query params in browser URL
        }
        const cachedIndex = await caches.match('./index.html', { ignoreSearch: true });
        if (cachedIndex) return cachedIndex;
        return new Response(
          '<!doctype html><html><body style="font-family:sans-serif;padding:2rem;text-align:center;"><h1>Offline</h1><p>VinnerTECH is offline and the app shell is not yet cached.</p></body></html>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 503 }
        );
      })()
    );
    return;
  }

  // Same-origin static assets:
  // Icons: Cache-first (rarely change). Code/CSS/Manifest: Network-first (no-cache) so GitHub Pages updates apply immediately.
  if (url.origin === self.location.origin) {
    const isIcon = url.pathname.includes('/icons/');
    if (isIcon) {
      event.respondWith(
        (async () => {
          const cached = await caches.match(request, { ignoreSearch: true });
          if (cached) return cached;
          try {
            const networkResp = await fetch(request);
            if (networkResp && networkResp.ok) {
              const cache = await caches.open(APP_SHELL_CACHE);
              cache.put(request, networkResp.clone());
            }
            return networkResp;
          } catch (_) {
            return new Response('', { status: 504, statusText: 'Offline' });
          }
        })()
      );
      return;
    }

    event.respondWith(
      (async () => {
        const cache = await caches.open(APP_SHELL_CACHE);
        try {
          const networkResp = await fetch(request, { cache: 'no-cache' });
          if (networkResp && networkResp.ok) {
            cache.put(request, networkResp.clone());
            return networkResp;
          }
        } catch (_) {
          // Offline: fallback to cached version
        }
        const cached = await caches.match(request, { ignoreSearch: true });
        return cached || new Response('', { status: 504, statusText: 'Offline' });
      })()
    );
    return;
  }

  // Cross-origin CDN assets (Bootstrap, Icons, Fonts, SheetJS): Stale-while-revalidate
  event.respondWith(
    (async () => {
      const runtimeCache = await caches.open(RUNTIME_CACHE);
      const cached = await runtimeCache.match(request);
      const fetchPromise = fetch(request)
        .then((networkResp) => {
          if (networkResp && networkResp.ok) {
            runtimeCache.put(request, networkResp.clone());
          }
          return networkResp;
        })
        .catch(() => null);

      return cached || (await fetchPromise) || new Response('', { status: 504, statusText: 'Offline' });
    })()
  );
});
