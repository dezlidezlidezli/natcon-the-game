// The walkthrough on the page: a looping pixel animation (canvas), or the matching pre-rendered
// video where picture-in-picture is available, so the guide can float over the browser while the
// player opens the Share sheet. Reduced motion: still frames, one per step, chosen with the dots.

import { button, el, relabel, toast } from '../ui';
import type { GuideDef } from './guides';
import { GH, GW, renderGuide, stepAt, stepStart, stillTime } from './scene';

const SCALE = 2;

type PipKind = 'webkit' | 'standard';
type WebkitVideo = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: string) => void;
  webkitPresentationMode?: string;
};

export interface PlayerOptions {
  /** Offer picture-in-picture if this platform supports it for a plain video (false on Android: there PiP shrinks the whole browser). */
  allowPip: boolean;
  onStep?: (i: number) => void;
}

export interface Player {
  root: HTMLDivElement;
  destroy(): void;
}

function reducedMotion(): boolean {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function pipKind(v: WebkitVideo): PipKind | null {
  try {
    if (typeof v.webkitSetPresentationMode === 'function' && v.webkitSupportsPresentationMode?.('picture-in-picture')) {
      return 'webkit';
    }
    if (document.pictureInPictureEnabled && typeof v.requestPictureInPicture === 'function' && !v.disablePictureInPicture) {
      return 'standard';
    }
  } catch {
    /* ignore */
  }
  return null;
}

function inPip(v: WebkitVideo): boolean {
  return document.pictureInPictureElement === v || v.webkitPresentationMode === 'picture-in-picture';
}

/** Video element kept alive across sheet closes while it floats. */
let floating: WebkitVideo | null = null;

export function exitFloatingGuide(): void {
  const v = floating;
  floating = null;
  if (!v) return;
  try {
    if (document.pictureInPictureElement === v) void document.exitPictureInPicture();
    else if (v.webkitPresentationMode === 'picture-in-picture') v.webkitSetPresentationMode?.('inline');
  } catch {
    /* ignore */
  }
  v.remove();
}

export function createPlayer(guide: GuideDef, opts: PlayerOptions): Player {
  const root = el('div', 'ncp-player');
  const stage = el('div', 'ncp-stage');
  stage.style.width = GW * SCALE + 'px';
  stage.style.height = GH * SCALE + 'px';
  root.append(stage);

  const canvas = document.createElement('canvas');
  canvas.width = GW;
  canvas.height = GH;
  canvas.className = 'ncp-anim';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Animation: ' + guide.steps.map((s, i) => `${i + 1}. ${s.caption}`).join(' '));
  const g = canvas.getContext('2d');

  const still = reducedMotion();
  let raf = 0;
  let destroyed = false;
  let lastStep = -1;
  let t0 = performance.now();
  let stillStep = 0;
  const report = (i: number): void => {
    if (i === lastStep) return;
    lastStep = i;
    opts.onStep?.(i);
    dots.forEach((d, k) => d.classList.toggle('ncp-on', k === i));
  };

  // Dots: tap to jump (and to step through stills under reduced motion).
  const dotRow = el('div', 'ncp-dots');
  const dots = guide.steps.map((s, i) => {
    const d = el('button', 'ncp-dot');
    d.type = 'button';
    d.setAttribute('aria-label', `Step ${i + 1}: ${s.caption}`);
    d.addEventListener('click', (e) => {
      e.stopPropagation();
      if (video && !usingCanvas) {
        video.currentTime = stepStart(guide, i) + 0.05;
      } else if (still) {
        stillStep = i;
        drawStill();
      } else {
        t0 = performance.now() - stepStart(guide, i) * 1000;
      }
    });
    return d;
  });
  dotRow.append(...dots);

  const drawStill = (): void => {
    if (!g) return;
    renderGuide(g, guide, stillTime(guide, stillStep), { still: true });
    report(stillStep);
  };
  const tick = (now: number): void => {
    if (destroyed) return;
    if (g && document.visibilityState === 'visible') {
      const t = (now - t0) / 1000;
      renderGuide(g, guide, t);
      report(stepAt(guide, t));
    }
    raf = requestAnimationFrame(tick);
  };

  let usingCanvas = true;
  const useCanvas = (): void => {
    usingCanvas = true;
    stage.replaceChildren(canvas);
    if (still) drawStill();
    else raf = requestAnimationFrame(tick);
  };

  // Picture-in-picture: only with a pre-rendered video, only where the platform supports PiP for
  // plain video, only after the video has loaded. Otherwise the button never appears.
  let video: WebkitVideo | null = null;
  let pipBtn: HTMLButtonElement | null = null;
  const tryVideo = opts.allowPip && !!guide.video && !still;
  if (tryVideo) {
    const v = document.createElement('video') as WebkitVideo;
    const kind = pipKind(v);
    if (kind) {
      video = v;
      v.className = 'ncp-anim';
      v.muted = true;
      v.defaultMuted = true;
      v.loop = true;
      v.playsInline = true;
      v.autoplay = true;
      v.preload = 'auto';
      v.setAttribute('muted', '');
      v.setAttribute('playsinline', '');
      v.setAttribute('aria-label', canvas.getAttribute('aria-label') ?? '');
      for (const [ext, type] of [
        ['mp4', 'video/mp4'],
        ['webm', 'video/webm'],
      ] as const) {
        const s = document.createElement('source');
        s.src = `./guide/${guide.video}.${ext}`;
        s.type = type;
        v.append(s);
      }
      const fail = (): void => {
        if (destroyed || !usingCanvas) return;
        pipBtn?.remove();
        pipBtn = null;
      };
      v.addEventListener('error', fail, true); // source errors do not bubble; capture them
      v.addEventListener('loadeddata', () => {
        if (destroyed || floating === v) return;
        usingCanvas = false;
        cancelAnimationFrame(raf);
        stage.replaceChildren(v);
        void v.play().catch(() => undefined);
        pipBtn = button('Keep the guide on screen', 'plain', () => startPip(kind), 'pip');
        pipBtn.classList.add('ncp-pip-btn');
        root.append(pipBtn);
      });
      v.addEventListener('timeupdate', () => report(stepAt(guide, v.currentTime)));
      const sync = (): void => {
        if (!pipBtn) return;
        relabel(pipBtn, inPip(v) ? 'Guide is floating. Go to Share.' : 'Keep the guide on screen');
      };
      v.addEventListener('enterpictureinpicture', sync);
      v.addEventListener('leavepictureinpicture', () => {
        sync();
        if (floating === v && !v.isConnected) exitFloatingGuide();
      });
      v.addEventListener('webkitpresentationmodechanged', sync);
      v.load();
    }
  }

  const startPip = (kind: PipKind): void => {
    if (!video) return;
    const v = video;
    // Must run inside the tap: no awaits before the request.
    void v.play().catch(() => undefined);
    try {
      if (kind === 'webkit') {
        v.webkitSetPresentationMode?.('picture-in-picture');
        floating = v;
      } else {
        v.requestPictureInPicture()
          .then(() => {
            floating = v;
          })
          .catch(() => {
            pipBtn?.remove();
            pipBtn = null;
            toast('pip', "Can't float the guide here. Follow the steps below.");
          });
      }
    } catch {
      pipBtn?.remove();
      pipBtn = null;
    }
  };

  // The animation draws its own progress dots; the tappable row is for stepping through stills.
  if (still) root.append(dotRow);
  useCanvas();

  return {
    root,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      // A floating guide outlives the sheet: keep its element alive (detached) until PiP closes.
      if (video && floating === video && inPip(video)) {
        const holder = el('div', 'ncp-pip-holder');
        holder.append(video);
        document.body.append(holder);
      }
    },
  };
}
