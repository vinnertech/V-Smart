const CACHE_VERSION = 'vsmart-v3.3.1';
const APP_SHELL_CACHE = `${CACHE_VERSION}-shell`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './css/digital-card.css',
  './css/website-builder.css',
  './js/utils.js',
  './js/db.js',
  './js/calc-engine.js',
  './js/finance-charts.js',
  './js/calculator.js',
  './js/notes.js',
  './js/links.js',
  './js/email.js',
  './js/whatsapp.js',
  './js/vcf.js',
  './js/digital-card-templates.js',
  './js/digital-card-renderer.js',
  './js/digital-card-storage.js',
  './js/digital-card-vcard.js',
  './js/digital-card-qr.js',
  './js/digital-card-export.js',
  './js/digital-card-share.js',
  './js/digital-card-editor.js',
  './js/calendar.js',
  './js/erp/erp-tax.js',
  './js/erp/erp-units.js',
  './js/erp/erp-accounting.js',
  './js/erp/erp-store.js',
  './js/erp/erp-barcode.js',
  './js/erp/erp-csv.js',
  './js/erp/erp-invoice-print.js',
  './js/erp/erp-reports.js',
  './js/erp/erp-pos.js',
  './js/erp/erp-ui.js',
  './data/aarti-data.js',
  './js/aarti.js',
  './js/studio-core.js',
  './js/converter-studio.js',
  './js/office-studio.js',
  './js/wb/wb-library.js',
  './js/wb/wb-codegen.js',
  './js/wb/wb-builder.js',
  './vendor/pdf-lib.min.js',
  './vendor/jszip.min.js',
  './vendor/mammoth.browser.min.js',
  './vendor/marked.min.js',
  './vendor/xlsx.full.min.js',
  './vendor/pdf.min.js',
  './vendor/pdf.worker.min.js',
  './vendor/codemirror/codemirror.min.css',
  './vendor/codemirror/dracula.min.css',
  './vendor/codemirror/foldgutter.min.css',
  './vendor/codemirror/codemirror.min.js',
  './vendor/codemirror/xml.min.js',
  './vendor/codemirror/javascript.min.js',
  './vendor/codemirror/css.min.js',
  './vendor/codemirror/htmlmixed.min.js',
  './vendor/codemirror/markdown.min.js',
  './vendor/codemirror/sql.min.js',
  './vendor/codemirror/clike.min.js',
  './vendor/codemirror/php.min.js',
  './vendor/codemirror/closebrackets.min.js',
  './vendor/codemirror/matchbrackets.min.js',
  './vendor/codemirror/foldcode.min.js',
  './vendor/codemirror/foldgutter.min.js',
  './js/dashboard.js',
  './js/backup.js',
  './js/pwa.js',
  './js/app.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/vinnertech-logo.png',
  './icons/vsmart-logo.svg',
  './icons/vsmart-icon.svg'
];

const CDN_ASSETS = [
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css',
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js',
  'https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css',
  'https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js',
  'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js',
  'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shellCache = await caches.open(APP_SHELL_CACHE);
      // Bypass HTTP cache ('reload') so fresh GitHub Pages files are always cached on new SW install
      await Promise.allSettled(
        APP_SHELL_ASSETS.map(async (assetUrl) => {
          const isImmutable = assetUrl.includes('/vendor/') || assetUrl.includes('/icons/');
          const req = new Request(assetUrl, { cache: isImmutable ? 'default' : 'reload' });
          const resp = await fetch(req);
          if (resp && resp.ok) {
            await shellCache.put(assetUrl, resp);
          }
        })
      );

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
      const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      allClients.forEach((client) => client.postMessage({ type: 'SW_ACTIVATED', version: CACHE_VERSION }));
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
  const url = new URL(request.url);

  // Android WebAPK Share Target (POST multipart/form-data with shared files/links)
  if (request.method === 'POST' && url.origin === self.location.origin && url.searchParams.get('share-target') === '1') {
    event.respondWith(
      (async () => {
        try {
          const formData = await request.formData();
          const files = formData.getAll('shared_files').filter((f) => f && typeof f.arrayBuffer === 'function' && f.size > 0);
          if (files.length > 0) {
            await caches.delete('vsmart-shared-files');
            const shareCache = await caches.open('vsmart-shared-files');
            const metaList = [];
            for (let i = 0; i < files.length; i++) {
              const f = files[i];
              const key = `./__vsmart_shared_${i}`;
              metaList.push({ key, name: f.name || `shared-file-${i}`, type: f.type || 'application/octet-stream' });
              await shareCache.put(key, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream' } }));
            }
            await shareCache.put('./__vsmart_shared_manifest', new Response(JSON.stringify(metaList), { headers: { 'Content-Type': 'application/json' } }));
            return Response.redirect('./index.html?shared_files=1', 303);
          }
          const qs = new URLSearchParams();
          const st = formData.get('share_title'); if (st) qs.set('share_title', String(st));
          const sx = formData.get('share_text'); if (sx) qs.set('share_text', String(sx));
          const su = formData.get('share_url'); if (su) qs.set('share_url', String(su));
          const qStr = qs.toString();
          return Response.redirect(`./index.html${qStr ? `?${qStr}` : ''}`, 303);
        } catch (_) {
          return Response.redirect('./index.html', 303);
        }
      })()
    );
    return;
  }

  if (request.method !== 'GET') return;

  // Navigation requests: Network-first so GitHub Pages deployments apply immediately, fallback to cache offline
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(APP_SHELL_CACHE);
        try {
          const networkResp = await fetch(request, { cache: 'no-cache' });
          if (networkResp && networkResp.ok) {
            cache.put('./index.html', networkResp.clone());
            return networkResp;
          }
        } catch (_) {}

        const cachedIndex = await cache.match('./index.html', { ignoreSearch: true });
        if (cachedIndex) return cachedIndex;
        return new Response(
          '<!doctype html><html><body style="font-family:sans-serif;padding:2rem;text-align:center;"><h1>Offline</h1><p>V-SmartApp by VinnerTECH is offline and the app shell is not yet cached.</p></body></html>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 503 }
        );
      })()
    );
    return;
  }

  // Same-origin static assets:
  // 1. Icons & Heavy Vendor libs (/icons/, /vendor/): Cache-First for instant offline startup
  // 2. App Code/CSS/Data/Manifest (.js, .css, .json): Network-First (no-cache, 3.5s timeout) so GitHub pushes reflect immediately!
  if (url.origin === self.location.origin) {
    const isImmutable = url.pathname.includes('/icons/') || url.pathname.includes('/vendor/');
    if (isImmutable) {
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
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
        try {
          const networkResp = await fetch(request, { cache: 'no-cache', signal: controller?.signal });
          if (timer) clearTimeout(timer);
          if (networkResp && networkResp.ok) {
            cache.put(request, networkResp.clone());
            return networkResp;
          }
        } catch (_) {
          if (timer) clearTimeout(timer);
        }

        const cached = await cache.match(request, { ignoreSearch: true });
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

// ==================== PUSH & NOTIFICATION HANDLERS ====================
self.addEventListener('push', (event) => {
  let payload = { title: 'V-SmartApp Reminder', body: 'You have a scheduled event or alarm.', eventId: '' };
  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch (_) {
      payload.body = event.data.text() || payload.body;
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      tag: payload.eventId ? `vtech-${payload.eventId}` : 'vtech-push',
      requireInteraction: true,
      data: { eventId: payload.eventId || '', url: `./index.html?view=calendar${payload.eventId ? '&event=' + encodeURIComponent(payload.eventId) : ''}` },
      actions: [
        { action: 'open', title: 'Open' },
        { action: 'snooze', title: 'Snooze 5m' },
        { action: 'complete', title: 'Mark Completed' }
      ]
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  const notif = event.notification;
  const action = event.action || 'open';
  const data = notif.data || {};
  notif.close();

  const targetUrl = data.url || './index.html?view=calendar';
  const actionParam = action && action !== 'open' ? `&notifAction=${encodeURIComponent(action)}` : '';
  const finalUrl = `${targetUrl}${actionParam}`;

  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of allClients) {
        if ('focus' in client) {
          await client.focus();
          client.postMessage({ type: 'NOTIFICATION_ACTION', action, eventId: data.eventId || '', kind: data.kind || 'event' });
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(finalUrl);
      }
    })()
  );
});
