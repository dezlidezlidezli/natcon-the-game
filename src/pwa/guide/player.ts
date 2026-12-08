// The walkthrough on the page: a looping pixel animation on a canvas. Reduced motion: still frames,
// one per step, chosen with the dots. The floating (picture-in-picture) copy of the same walkthrough
// is a separate, pre-rendered video that never sits inline: see pip.ts.

import { el } from '../ui';
import type { GuideDef } from './guides';
import { GH, GW, renderGuide, stepAt, stepStart, stillTime } from './scene';

const SCALE = 2;

export interface PlayerOptions {
  onStep?: (i: number) => void;
}

export interface Player {
  root: HTMLDivElement;
  destroy(): void;
}

export function reducedMotion(): boolean {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function createPlayer(guide: GuideDef, opts: PlayerOptions = {}): Player {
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
  stage.append(canvas);
  const g = canvas.getContext('2d');

  const still = reducedMotion();
  let raf = 0;
  let destroyed = false;
  let lastStep = -1;
  let t0 = performance.now();
  let stillStep = 0;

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
  // Dots: tap to jump (and to step through stills under reduced motion).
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
    if (destroyed) return;
    if (g && document.visibilityState === 'visible') {
      const t = (now - t0) / 1000;
      renderGuide(g, guide, t);
      report(stepAt(guide, t));
    }
    raf = requestAnimationFrame(tick);
  };

  // The animation draws its own progress dots; the tappable row is for stepping through stills.
  if (still) {
    root.append(dotRow);
    drawStill();
  } else {
    raf = requestAnimationFrame(tick);
  }

  return {
    root,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
    },
  };
}
