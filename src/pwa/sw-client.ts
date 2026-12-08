// Service worker registration and the update policy (docs/IOS_LESSONS.md §2.9).
//
// A new version applies itself, with no button:
//   - The worker takes over as soon as it has installed (skipWaiting in scripts/sw-template.js);
//     a worker left waiting by an older build is told to SKIP_WAITING.
//   - When the controller changes, the page reloads at once, unless the player is inside a
//     minigame round: then it reloads the moment they are back on the campus or title
//     (setInteractive(false) -> maybeShowUpdate()).
//   - Navigations are network-first in the worker, so even an old worker serves the current shell.
// Updates are checked at launch, whenever the page becomes visible (also bfcache restores), every
// 30 minutes while visible, and when coming back online. A sessionStorage flag stops reload loops.

const RELOAD_FLAG = 'natcon.pwa.reloadAt';
const LOOP_GUARD_MS = 10_000;
const VISIBLE_CHECK_MS = 5_000;
const POLL_MS = 30 * 60_000;

let registration: ServiceWorkerRegistration | null = null;
let updateReady = false;
let reloadPending = false;
let reloading = false;
let version: string | null = null;
let inMinigame = (): boolean => false;
let beforeReload: () => void | Promise<void> = () => undefined;
let guardTimer = 0;

export function swStatus(): { registered: boolean; controlled: boolean; updateReady: boolean; version: string | null } {
  return {
    registered: !!registration,
    controlled: !!navigator.serviceWorker?.controller,
    updateReady: updateReady || reloadPending,
    version,
  };
}

/** A new version is installed and about to take over. */
export function updateWaiting(): boolean {
  return (updateReady || reloadPending) && !reloading;
}

export function configureUpdates(opts: { inMinigame: () => boolean; beforeReload?: () => void | Promise<void> }): void {
  inMinigame = opts.inMinigame;
  if (opts.beforeReload) beforeReload = opts.beforeReload;
}

/** Kept for the public API; updates no longer wait for the first frame. */
export function markGameReady(): void {
  /* nothing */
}

function lastReloadAge(): number {
  try {
    return Date.now() - Number(sessionStorage.getItem(RELOAD_FLAG) || 0);
  } catch {
    return Infinity;
  }
}

async function reloadNow(): Promise<void> {
  if (reloading) return;
  reloading = true;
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
  location.reload();
}

/**
 * Apply whatever is pending, if it is safe now: tell a waiting worker to take over, or reload for a
 * worker that already has. Never inside a minigame round; never twice within the loop guard.
 */
export function applyUpdate(): void {
  if (reloading || inMinigame()) return;
  const waiting = registration?.waiting;
  if (waiting && navigator.serviceWorker.controller) waiting.postMessage({ type: 'SKIP_WAITING' });
  if (!reloadPending) return;
  const age = lastReloadAge();
  if (age < LOOP_GUARD_MS) {
    clearTimeout(guardTimer);
    guardTimer = window.setTimeout(applyUpdate, LOOP_GUARD_MS - age + 50);
    return;
  }
  void reloadNow();
}

/** Called on boot and whenever the game says it left a minigame: apply a pending update now. */
export function maybeShowUpdate(): void {
  applyUpdate();
}

/** Test hook (kept for the debug API): there is no update card any more. */
export function debugShowUpdate(): void {
  applyUpdate();
}

export function hideUpdate(): void {
  /* no update card */
}

function watchInstalling(w: ServiceWorker | null): void {
  if (!w) return;
  w.addEventListener('statechange', () => {
    if (w.state === 'installed' && navigator.serviceWorker.controller) {
      updateReady = true;
      applyUpdate();
    }
  });
}

export async function checkForUpdate(): Promise<void> {
  try {
    await registration?.update();
  } catch {
    /* offline: try later */
  }
  applyUpdate();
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
  // First install (no controller yet): claiming the page is not an update, so no reload.
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    navigator.serviceWorker.controller?.postMessage({ type: 'GET_VERSION' });
    if (!hadController) {
      hadController = true;
      return;
    }
    reloadPending = true;
    applyUpdate();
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
    updateReady = true; // left waiting by an older build: take it now
    applyUpdate();
  }
  watchInstalling(registration.installing);
  registration.addEventListener('updatefound', () => watchInstalling(registration?.installing ?? null));

  void checkForUpdate();
  let lastCheck = Date.now();
  const onVisible = (): void => {
    if (document.visibilityState !== 'visible') return;
    applyUpdate();
    if (Date.now() - lastCheck > VISIBLE_CHECK_MS) {
      lastCheck = Date.now();
      void checkForUpdate();
    }
  };
  // iOS restores Safari tabs and Home Screen apps instead of relaunching them: check on return.
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      lastCheck = 0;
      onVisible();
    }
  });
  window.addEventListener('focus', onVisible);
  setInterval(() => {
    if (document.visibilityState === 'visible') void checkForUpdate();
  }, POLL_MS);
  window.addEventListener('online', () => void checkForUpdate());
}
