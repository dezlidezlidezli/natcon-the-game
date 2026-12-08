// Service worker registration and the update policy (docs/IOS_LESSONS.md §2.9).
//
// A new worker installs in the background and waits. It is applied (SKIP_WAITING, then reload on
// controllerchange) only at a safe moment:
//   1. at launch, before the game has drawn anything, if a worker was already waiting;
//   2. if the game has not reported ready yet (way out of a broken deploy: an installed app has
//      no reload button);
//   3. on returning after a break of 10+ minutes, if not in a minigame;
//   4. when the player taps "Reload" on the update card, which only appears on the hub or a menu.
// A sessionStorage flag stops reload loops. Updates are checked at launch, on becoming visible
// (at most once a minute), every 30 minutes while visible, and when coming back online.

import { button, card, el, text, toast } from './ui';

const RELOAD_FLAG = 'natcon.pwa.reloadAt';
const LONG_BREAK_MS = 10 * 60_000;
const VISIBLE_CHECK_MS = 60_000;
const POLL_MS = 30 * 60_000;

let registration: ServiceWorkerRegistration | null = null;
let updateReady = false;
let reloadRequested = false;
let gameReady = false;
let version: string | null = null;
let inMinigame = (): boolean => false;
let beforeReload: () => void | Promise<void> = () => undefined;

export function swStatus(): { registered: boolean; controlled: boolean; updateReady: boolean; version: string | null } {
  return {
    registered: !!registration,
    controlled: !!navigator.serviceWorker?.controller,
    updateReady,
    version,
  };
}

/** A new version is installed and waiting to take over. */
export function updateWaiting(): boolean {
  return updateReady && !!registration?.waiting && !reloadRequested;
}

export function configureUpdates(opts: { inMinigame: () => boolean; beforeReload?: () => void | Promise<void> }): void {
  inMinigame = opts.inMinigame;
  if (opts.beforeReload) beforeReload = opts.beforeReload;
}

/** The game drew its first frame / reported state. After this, updates wait for a safe moment. */
export function markGameReady(): void {
  gameReady = true;
}

function recentlyReloaded(): boolean {
  try {
    return Date.now() - Number(sessionStorage.getItem(RELOAD_FLAG) || 0) < 30_000;
  } catch {
    return false;
  }
}

export async function applyUpdate(): Promise<void> {
  const waiting = registration?.waiting;
  if (!waiting || reloadRequested) return;
  reloadRequested = true;
  try {
    sessionStorage.setItem(RELOAD_FLAG, String(Date.now()));
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new Event('natcon-before-update'));
    await beforeReload();
  } catch {
    /* saving is best effort; the game also saves on pagehide */
  }
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

function markUpdateReady(): void {
  if (updateReady) return;
  updateReady = true;
  window.dispatchEvent(new Event('natcon-update-ready'));
  if (!gameReady && !recentlyReloaded()) {
    void applyUpdate();
    return;
  }
  maybeShowUpdate();
}

/** Called on boot and whenever the game says it left a minigame. */
export function maybeShowUpdate(): void {
  if (!updateReady || reloadRequested || inMinigame()) return;
  if (document.querySelector('[data-ncp="update"]')) return;
  const c = card('update', 'top', [
    el(
      'div',
      'ncp-row',
      el('div', 'ncp-grow', text('New version. Same conference.', { scale: 2 })),
      button('Later', 'link', () => c.close(), 'update-later'),
      button('Reload', 'go', () => void applyUpdate(), 'update-reload'),
    ),
  ]);
}

/** Test hook: pretend a new version is waiting. */
export function debugShowUpdate(): void {
  updateReady = true;
  maybeShowUpdate();
}

export function hideUpdate(): void {
  document.querySelector('[data-ncp="update"]')?.remove();
}

function watchInstalling(w: ServiceWorker | null): void {
  if (!w) return;
  w.addEventListener('statechange', () => {
    if (w.state !== 'installed') return;
    // Only an update waits; the very first install activates straight away.
    if (navigator.serviceWorker.controller) markUpdateReady();
    else toast('offline', 'Ready to play offline.');
  });
}

export async function checkForUpdate(): Promise<void> {
  try {
    await registration?.update();
  } catch {
    /* offline: try later */
  }
}

async function unregisterDevWorkers(): Promise<void> {
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
  } catch {
    /* ignore */
  }
}

export async function registerServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  // No worker in dev; also remove one a preview build left on the same origin, so it cannot
  // hijack the dev server.
  if (import.meta.env.DEV) {
    void unregisterDevWorkers();
    return;
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Reload only when we asked for the swap; never yank a running session otherwise.
    if (reloadRequested) location.reload();
  });
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
    if (e.data?.type === 'VERSION') version = String(e.data.version);
  });
  try {
    // updateViaCache 'none': always revalidate sw.js with the server (GitHub Pages caches 10 min).
    registration = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
  } catch {
    return; // blocked or unsupported here; the game still runs online
  }
  navigator.serviceWorker.controller?.postMessage({ type: 'GET_VERSION' });

  if (registration.waiting && navigator.serviceWorker.controller) {
    // Downloaded during an earlier session and this is a fresh launch: swap now, before play.
    if (!recentlyReloaded()) {
      void applyUpdate();
      return;
    }
    markUpdateReady();
  }
  watchInstalling(registration.installing);
  registration.addEventListener('updatefound', () => watchInstalling(registration?.installing ?? null));

  void checkForUpdate();
  let hiddenAt = 0;
  let lastCheck = Date.now();
  // iOS Home Screen apps are resumed, not relaunched, so check when we come back to the foreground.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    if (updateReady && away >= LONG_BREAK_MS && !inMinigame()) {
      void applyUpdate(); // a long break is effectively a relaunch
      return;
    }
    if (Date.now() - lastCheck > VISIBLE_CHECK_MS) {
      lastCheck = Date.now();
      void checkForUpdate();
    }
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') void checkForUpdate();
  }, POLL_MS);
  window.addEventListener('online', () => void checkForUpdate());
}
