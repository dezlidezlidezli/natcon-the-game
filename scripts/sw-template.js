/* NatCon service worker. Generated at build time by scripts/vite-sw-plugin.ts (do not edit dist/sw.js).
 * - Every build precaches the whole app into a cache named after a content hash of all files, so any
 *   change in any file changes this script's bytes and the browser sees a new worker.
 * - A new worker installs in the background and WAITS. The page tells it to take over
 *   (SKIP_WAITING) only at a safe moment: at launch, after a long break, or when the player taps
 *   "Reload" on the hub or a menu. Never mid-minigame.
 * - Requests are answered cache-first from the current version; navigations get index.html.
 * - Old version caches are deleted once the new worker activates.
 * - ignoreVary: dev/preview servers send `Vary: Origin`, and module scripts are requested with an
 *   Origin header the precache fetch did not have; without it, offline loads miss the cache.
 */
const VERSION = '__NC_VERSION__';
const FILES = __NC_FILES__;
const PREFIX = 'natcon-app-';
const CACHE = PREFIX + VERSION;

const scopeUrl = new URL(self.registration.scope);
const INDEX = new URL('index.html', scopeUrl).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // cache: 'reload' bypasses the HTTP cache (GitHub Pages sends max-age=600) so we never
      // precache a stale copy of a file from the previous deployment.
      await Promise.all(
        FILES.map(async (f) => {
          const url = new URL(f, scopeUrl).href;
          const res = await fetch(new Request(url, { cache: 'reload' }));
          if (!res.ok) throw new Error('precache failed: ' + url + ' ' + res.status);
          await cache.put(url, res);
        }),
      );
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const d = event.data;
  if (d && d.type === 'SKIP_WAITING') self.skipWaiting();
  if (d && d.type === 'GET_VERSION' && event.source) event.source.postMessage({ type: 'VERSION', version: VERSION });
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== scopeUrl.origin || !url.href.startsWith(scopeUrl.href)) return;
  // Range requests (video) go straight to the network; the guide videos are not precached.
  if (req.headers.has('range')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const exact = await cache.match(url.origin + url.pathname, { ignoreSearch: true, ignoreVary: true });
        if (exact) return exact;
        const shell = await cache.match(INDEX);
        if (shell) return shell;
        return fetch(req);
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req, { ignoreSearch: true, ignoreVary: true });
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch (err) {
        const any = await caches.match(req, { ignoreSearch: true, ignoreVary: true });
        if (any) return any;
        throw err;
      }
    })(),
  );
});
