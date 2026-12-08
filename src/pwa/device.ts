// Device plumbing: viewport height, gesture blocking, rotate overlay, wake lock, persistent
// storage, audio unlock. Every API here is feature-detected and fails silently.

import { ICON_ROTATE, pixelIcon } from './icons';
import { el, getLayer, text } from './ui';

// ---------- viewport + gestures ----------
// Lessons from Whiteout (docs/IOS_LESSONS.md §1.5, §2.3, §2.4): Safari ignores user-scalable=no, so
// pinch is blocked in JS; iOS can leave a fixed page scrolled after the keyboard closes; final sizes
// arrive late in standalone, so sizes are re-read on several triggers.

function updateAppHeight(): void {
  const h = window.visualViewport?.height ?? window.innerHeight;
  document.documentElement.style.setProperty('--app-h', `${Math.round(h)}px`);
}

function isEditable(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
}

/** Scroll a fixed page back to 0,0 once no text field has focus (iOS keyboard leftovers). */
function unshift(): void {
  if (isEditable(document.activeElement)) return;
  const se = document.scrollingElement;
  if (window.scrollX !== 0 || window.scrollY !== 0 || (se && (se.scrollTop !== 0 || se.scrollLeft !== 0))) {
    window.scrollTo(0, 0);
  }
}

declare global {
  interface Window {
    __natconGestureGuards?: boolean;
  }
}

/**
 * Page-level gesture hardening: Safari pinch events, two-finger moves, double-tap/drag/callout/
 * selection outside text fields, and the keyboard scroll-back. Idempotent: safe to call from both
 * initPwa() and the game's input code; it registers once per page (window.__natconGestureGuards).
 */
export function installGestureGuards(): void {
  if (window.__natconGestureGuards) return;
  window.__natconGestureGuards = true;
  const stop = (e: Event): void => e.preventDefault();
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, stop, { passive: false });
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1) e.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener('dblclick', stop, { passive: false });
  document.addEventListener('dragstart', stop);
  document.addEventListener('contextmenu', (e) => {
    if (!isEditable(e.target)) e.preventDefault();
  });
  document.addEventListener('selectstart', (e) => {
    if (!isEditable(e.target) && !(e.target instanceof Element && e.target.closest('.ncp-selectable'))) e.preventDefault();
  });
  document.addEventListener('focusout', (e) => {
    if (isEditable(e.target)) {
      setTimeout(unshift, 50);
      setTimeout(unshift, 400); // after the keyboard's closing animation
    }
  });
  window.visualViewport?.addEventListener('resize', unshift);
}

/** CSS hooks (--app-h, html.ncp-device) plus the gesture guards. */
export function installDeviceGuards(): void {
  document.documentElement.classList.add('ncp-device');
  updateAppHeight();
  let raf = 0;
  const onResize = (): void => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(updateAppHeight); // iOS reports sizes late; wait a frame
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  window.addEventListener('pageshow', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onResize);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(onResize).observe(document.documentElement);
  installGestureGuards();
}

// ---------- rotate overlay ----------

const rotateListeners = new Set<(blocked: boolean) => void>();
let rotateBlocked = false;

export function onRotateBlocked(cb: (blocked: boolean) => void): () => void {
  rotateListeners.add(cb);
  return () => rotateListeners.delete(cb);
}

export function isRotateBlocked(): boolean {
  return rotateBlocked;
}

export function installRotateOverlay(): void {
  const overlay = el(
    'div',
    'ncp-rotate',
    pixelIcon(ICON_ROTATE, 6),
    text('Turn your phone upright', { scale: 3, align: 'center', wrap: false }),
    text('Natcon plays in portrait.', { scale: 2, align: 'center', wrap: false, color: '#d8c584' }),
  );
  overlay.dataset.ncp = 'rotate';
  overlay.setAttribute('role', 'alert');
  getLayer().append(overlay);
  // Same condition as the CSS media query, so the game can pause exactly while it shows.
  const mq = matchMedia('(orientation: landscape) and (max-height: 540px) and (pointer: coarse)');
  const sync = (): void => {
    const now = mq.matches || document.documentElement.classList.contains('ncp-force-rotate');
    if (now === rotateBlocked) return;
    rotateBlocked = now;
    for (const cb of rotateListeners) cb(now);
  };
  mq.addEventListener?.('change', sync);
  window.addEventListener('resize', sync);
  sync();
}

// ---------- wake lock ----------

type WakeLockSentinelLike = { release(): Promise<void>; released?: boolean };
let wakeWanted = false;
let sentinel: WakeLockSentinelLike | null = null;

async function acquire(): Promise<void> {
  const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<WakeLockSentinelLike> } }).wakeLock;
  if (!wl || sentinel || document.visibilityState !== 'visible') return;
  try {
    sentinel = await wl.request('screen');
    if (!wakeWanted) void releaseWake(); // turned off while we waited
  } catch {
    sentinel = null; // not allowed (no gesture yet, low battery, unsupported in this mode)
  }
}

async function releaseWake(): Promise<void> {
  const s = sentinel;
  sentinel = null;
  try {
    await s?.release();
  } catch {
    /* ignore */
  }
}

export function setWakeLock(on: boolean): void {
  wakeWanted = on;
  if (on) void acquire();
  else void releaseWake();
}

export function installWakeLockHandlers(): void {
  // The OS drops the lock when the page hides; take it back when we return mid-minigame.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wakeWanted) void acquire();
    else if (document.visibilityState !== 'visible') void releaseWake();
  });
  window.addEventListener('blur', () => void releaseWake());
  window.addEventListener('focus', () => {
    if (wakeWanted) void acquire();
  });
}

export function wakeLockHeld(): boolean {
  return !!sentinel;
}

// ---------- storage ----------

/** Ask the browser to keep our storage. Result is a hint only (docs/PWA_ONBOARDING.md §5). */
export async function requestPersistentStorage(): Promise<boolean | null> {
  try {
    const st = navigator.storage;
    if (!st?.persist) return null;
    if (await st.persisted?.()) return true;
    return await st.persist();
  } catch {
    return null;
  }
}

// ---------- audio unlock ----------

/**
 * Resume a Web Audio context on the first user gesture (iOS starts it suspended), play one silent
 * sample to fully unlock, and resume again after interruptions (calls, lock, app switch).
 * Returns a function that removes the listeners.
 */
export function unlockAudioContext(ctx: AudioContext, onUnlocked?: () => void): () => void {
  let done = false;
  const tryUnlock = (): void => {
    if (ctx.state === 'closed') return;
    void ctx
      .resume()
      .then(() => {
        try {
          const b = ctx.createBuffer(1, 1, 22050);
          const s = ctx.createBufferSource();
          s.buffer = b;
          s.connect(ctx.destination);
          s.start(0);
        } catch {
          /* ignore */
        }
        if (!done && ctx.state === 'running') {
          done = true;
          onUnlocked?.();
        }
      })
      .catch(() => undefined);
  };
  const gestures = ['pointerup', 'touchend', 'keydown', 'click'] as const;
  for (const g of gestures) window.addEventListener(g, tryUnlock, { capture: true, passive: true });
  const onVis = (): void => {
    if (document.visibilityState === 'visible' && ctx.state !== 'running') tryUnlock();
  };
  document.addEventListener('visibilitychange', onVis);
  // iOS reports 'interrupted' after a phone call; resume on the next gesture.
  const onState = (): void => {
    if (ctx.state !== 'running' && document.visibilityState === 'visible') tryUnlock();
  };
  ctx.addEventListener?.('statechange', onState);
  return () => {
    for (const g of gestures) window.removeEventListener(g, tryUnlock, { capture: true });
    document.removeEventListener('visibilitychange', onVis);
    ctx.removeEventListener?.('statechange', onState);
  };
}
