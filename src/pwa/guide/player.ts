// The walkthrough on the page. On iPhone browsers it is the pre-rendered video, INLINE, visible and
// already playing (muted autoplay), so a tap can float it in picture-in-picture: the path proven on
// a real iPhone. Elsewhere, or when the video cannot play, a looping pixel animation on a canvas.
// Reduced motion: still frames, one per step, chosen with the dots.

import { button, el } from '../ui';
import type { GuideDef } from './guides';
import { exitPip, inPip, pipSupported, requestPip, type WebkitVideo } from './pip';
import { GH, GW, renderGuide, stepAt, stepStart, stillTime } from './scene';

const SCALE = 2;
/** Automatic float attempts (one per tap) before the explicit button appears. */
const AUTO_TRIES = 3;

export interface PlayerOptions {
  onStep?: (i: number) => void;
  /** Use the inline video + picture-in-picture (iPhone browsers; never Android). */
  video?: boolean;
  /** Floating state changed (confirmed by the browser's own events). byUser: closed from outside. */
  onFloat?: (floating: boolean, byUser: boolean) => void;
}

export interface Player {
  root: HTMLDivElement;
  /** Try to float. Call synchronously inside click / touchend / pointerup. */
  float(trigger: string): void;
  floating(): boolean;
  /** An inline video is showing (so floating is possible). */
  hasVideo(): boolean;
  destroy(): void;
}

export function reducedMotion(): boolean {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** The video currently floating; it survives the sheet re-rendering on a layout change. */
let floatV: WebkitVideo | null = null;
let autoFails = 0;
let lastFailAt = 0;
/** A float requested in this tap, not confirmed yet (a layout tap re-renders before it lands). */
let pendingV: WebkitVideo | null = null;
let pendingAt = 0;
let swapAt = 0;

/** Automatic attempts left before only the explicit button is offered. */
export function autoFloatAllowed(): boolean {
  return autoFails < AUTO_TRIES;
}

export function exitFloatingGuide(): void {
  const v = floatV;
  floatV = null;
  if (v) {
    exitPip(v);
    if (!v.isConnected) v.pause();
  }
}

interface Owner {
  sync(f: boolean): void;
  time(t: number): void;
  error(): void;
}
/** Which player currently shows a video element (a floating element moves to the next player). */
const owners = new WeakMap<HTMLVideoElement, Owner>();

function setSources(v: WebkitVideo, key: string): void {
  v.dataset.key = key;
  v.replaceChildren();
  for (const [ext, type] of [
    ['mp4', 'video/mp4'],
    ['webm', 'video/webm'],
  ] as const) {
    const s = document.createElement('source');
    s.src = `./guide/${key}.${ext}`;
    s.type = type;
    v.append(s);
  }
}

function makeVideo(key: string, label: string): WebkitVideo {
  const v = document.createElement('video') as WebkitVideo;
  v.className = 'ncp-anim';
  v.muted = true;
  v.defaultMuted = true;
  v.loop = true;
  v.playsInline = true;
  v.autoplay = true;
  v.preload = 'auto';
  v.disableRemotePlayback = true;
  v.setAttribute('muted', '');
  v.setAttribute('playsinline', '');
  v.setAttribute('webkit-playsinline', '');
  v.setAttribute('autoplay', '');
  v.setAttribute('x-webkit-airplay', 'deny');
  v.setAttribute('aria-label', label);
  setSources(v, key);
  const sync = (): void => {
    const f = inPip(v);
    if (f) floatV = v;
    else if (floatV === v) floatV = null;
    if (!f && !v.isConnected) v.pause();
    owners.get(v)?.sync(f);
  };
  v.addEventListener('enterpictureinpicture', sync);
  v.addEventListener('leavepictureinpicture', sync);
  v.addEventListener('webkitpresentationmodechanged', sync);
  v.addEventListener('timeupdate', () => owners.get(v)?.time(v.currentTime));
  v.addEventListener('error', () => owners.get(v)?.error(), true); // source errors do not bubble
  return v;
}

export function createPlayer(guide: GuideDef, opts: PlayerOptions = {}): Player {
  const root = el('div', 'ncp-player');
  const stage = el('div', 'ncp-stage');
  stage.style.width = GW * SCALE + 'px';
  stage.style.height = GH * SCALE + 'px';
  root.append(stage);

  const label = 'Animation: ' + guide.steps.map((s, i) => `${i + 1}. ${s.caption}`).join(' ');
  const canvas = document.createElement('canvas');
  canvas.width = GW;
  canvas.height = GH;
  canvas.className = 'ncp-anim';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  stage.append(canvas);
  const g = canvas.getContext('2d');

  const still = reducedMotion();
  let raf = 0;
  let destroyed = false;
  let lastStep = -1;
  let t0 = performance.now();
  let stillStep = 0;
  let usingVideo = false;
  let video: WebkitVideo | null = null;
  let pipBtn: HTMLButtonElement | null = null;

  const dotRow = el('div', 'ncp-dots');
  const report = (i: number): void => {
    if (i === lastStep) return;
    lastStep = i;
    opts.onStep?.(i);
    dots.forEach((d, k) => d.classList.toggle('ncp-on', k === i));
  };
  const drawStill = (): void => {
    if (!g) return;
    renderGuide(g, guide, stillTime(guide, stillStep), { still: true });
    report(stillStep);
  };
  const dots = guide.steps.map((s, i) => {
    const d = el('button', 'ncp-dot');
    d.type = 'button';
    d.setAttribute('aria-label', `Step ${i + 1}: ${s.caption}`);
    d.addEventListener('click', (e) => {
      e.stopPropagation();
      if (still) {
        stillStep = i;
        drawStill();
      } else {
        t0 = performance.now() - stepStart(guide, i) * 1000;
      }
    });
    return d;
  });
  dotRow.append(...dots);

  const tick = (now: number): void => {
    if (destroyed || usingVideo) return;
    if (g && document.visibilityState === 'visible') {
      const t = (now - t0) / 1000;
      renderGuide(g, guide, t);
      report(stepAt(guide, t));
    }
    raf = requestAnimationFrame(tick);
  };

  // ---- the inline video (iPhone) ----
  const showVideo = (v: WebkitVideo): void => {
    if (destroyed || video !== v) return;
    usingVideo = true;
    cancelAnimationFrame(raf);
    if (v.parentElement !== stage) stage.replaceChildren(v);
    void v.play().catch(() => undefined);
  };
  const backToCanvas = (): void => {
    if (destroyed || !usingVideo) return;
    usingVideo = false;
    stage.replaceChildren(canvas);
    pipBtn?.remove();
    pipBtn = null;
    raf = requestAnimationFrame(tick);
  };
  const syncBtn = (): void => {
    if (pipBtn) pipBtn.hidden = !!video && inPip(video);
  };
  const addPipButton = (): void => {
    if (pipBtn || !video || destroyed) return;
    // The explicit button of the build that worked on a real iPhone: same call, inside its tap.
    pipBtn = button('Keep the guide on screen', 'plain', () => {
      if (video && usingVideo && !inPip(video)) requestPip(video, 'button', () => undefined);
    }, 'pip');
    pipBtn.classList.add('ncp-pip-btn');
    root.append(pipBtn);
    syncBtn();
  };
  const own = (v: WebkitVideo): void => {
    owners.set(v, {
      sync: (f) => {
        if (destroyed) return;
        syncBtn();
        opts.onFloat?.(f, !f && Date.now() - swapAt > 1500);
      },
      time: (t) => !destroyed && report(stepAt(guide, t)),
      error: () => !inPip(v) && backToCanvas(),
    });
  };

  const float = (trigger: string): void => {
    const v = video;
    if (!v || !usingVideo || inPip(v)) return;
    // The opening tap only counts if the video is already playing (a fresh sheet's video is not).
    if (trigger === 'open' && (v.readyState < 2 || v.paused)) return;
    if (v.paused) void v.play().catch(() => undefined);
    pendingV = v;
    pendingAt = Date.now();
    requestPip(v, trigger, (ok) => {
      if (pendingV === v) pendingV = null;
      if (ok || inPip(v)) return;
      const now = Date.now();
      if (now - lastFailAt > 350) autoFails++; // touchend + click of one tap count once
      lastFailAt = now;
      if (autoFails >= AUTO_TRIES && video === v) addPipButton();
    });
  };

  const wantVideo = !!opts.video && !!guide.video && !still && pipSupported();
  if (wantVideo && guide.video) {
    const key = guide.video;
    const carry = floatV && inPip(floatV) ? floatV : pendingV && Date.now() - pendingAt < 450 ? pendingV : null;
    if (carry) {
      // Layout changed while floating (or in the tap that floats it): keep the same element, swap
      // its source and re-request in this same tap. Never exit PiP for it.
      const v = carry;
      swapAt = Date.now();
      video = v;
      own(v);
      showVideo(v);
      if (v.dataset.key !== key) {
        setSources(v, key);
        v.load();
        void v.play().catch(() => undefined);
        requestPip(v, 'layout', () => undefined);
      }
      queueMicrotask(() => !destroyed && inPip(v) && opts.onFloat?.(true, false));
    } else {
      // As in the build that worked on the iPhone: load detached, then show it inline and play
      // (muted autoplay) once it has a frame. The canvas runs until then, and if it never loads.
      const v = makeVideo(key, label);
      video = v;
      own(v);
      v.addEventListener('loadeddata', () => showVideo(v), { once: true });
      v.load();
    }
  }

  // The animation draws its own progress dots; the tappable row is for stepping through stills.
  if (still) {
    root.append(dotRow);
    drawStill();
  } else if (!usingVideo) {
    raf = requestAnimationFrame(tick);
  }

  if (autoFails >= AUTO_TRIES && video) {
    const v = video;
    v.addEventListener('loadeddata', () => video === v && addPipButton(), { once: true });
  }

  return {
    root,
    float,
    floating: () => !!video && inPip(video),
    hasVideo: () => usingVideo,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      // A floating video is adopted by the next player (layout change) or exited by the sheet.
      if (video && !inPip(video) && video !== pendingV) {
        video.pause();
        video.remove();
      }
    },
  };
}
