/* NatCon service worker. Generated at build time by scripts/vite-sw-plugin.ts (do not edit dist/sw.js).
 * - Every build precaches the whole app into a cache named after a content hash of all files, so any
 *   change in any file changes this script's bytes and the browser sees a new worker.
 * - A new worker takes over AT ONCE (skipWaiting in install + clients.claim): workers from older
 *   builds never asked to be replaced, so waiting for a page to ask left phones on old builds.
 *   The page reloads itself when the controller changes, but never mid-minigame (sw-client.ts).
 * - Navigations are NETWORK-FIRST (2.5 s timeout, HTTP cache revalidated), falling back to the
 *   precached index.html offline: an online phone always gets the current shell. Content-hashed
 *   assets stay cache-first.
 * - Old version caches are kept for one more version (a running old page may still lazy-load from
 *   them) and deleted on the next activation.
 * - ignoreVary: dev/preview servers send `Vary: Origin`, and module scripts are requested with an
 *   Origin header the precache fetch did not have; without it, offline loads miss the cache.
 */
const VERSION = '__NC_VERSION__';
const FILES = __NC_FILES__;
const PREFIX = 'natcon-app-';
const CACHE = PREFIX + VERSION;

const scopeUrl = new URL(self.registration.scope);
const INDEX = new URL('index.html', scopeUrl).href;
const META = 'natcon-meta';
const RETIRE = new URL('__retire', scopeUrl).href;
const NAV_TIMEOUT_MS = 2500;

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
      // Take over without waiting for a page to ask (see the header).
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const meta = await caches.open(META);
      const prev = await meta.match(RETIRE);
      const retire = prev ? await prev.json() : [];
      const keys = await caches.keys();
      // Delete what the previous activation marked; mark the other old versions for next time.
      await Promise.all(retire.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      const old = keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE && !retire.includes(k));
      await meta.put(RETIRE, new Response(JSON.stringify(old)));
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
        // Network first, revalidating any HTTP-cached copy (GitHub Pages: max-age=600).
        try {
          const ctl = new AbortController();
          const timer = setTimeout(() => ctl.abort(), NAV_TIMEOUT_MS);
          const res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin', signal: ctl.signal });
          clearTimeout(timer);
          if (res.ok) return res;
        } catch {
          /* offline or slow: the precached shell */
        }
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
