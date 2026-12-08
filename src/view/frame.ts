/**
 * THE FRAME: the one source of truth for screen geometry (docs/IOS_LESSONS.md section 3).
 *
 * - The canvases are CSS `position:absolute; inset:0; width:100%; height:100%` and are never
 *   CSS-sized from JS. We measure the app box (clientWidth/clientHeight), multiply by the real,
 *   uncapped devicePixelRatio to get device pixels (DW x DH), and set every canvas backing store
 *   to exactly DW x DH.
 * - Two pixel grids, each with an INTEGER device-pixel scale:
 *     world: the 3D scene and name tags, internal width ~234-260 (s = round(DW / 247));
 *     ui:    HUD, kit cards and minigame stages, at least STAGE_W (180) wide (s = floor(DW / 180)).
 *   Internal size is ceil(DW / s) x ceil(DH / s), drawn top-left aligned at exactly s x s device
 *   pixels per game pixel. The < 1 game pixel left over at the right/bottom is "bleed": the scene
 *   is simply rendered a little wider, and the overflow is clipped. Never blur, never letterbox.
 * - Safe-area insets come from env() via a probe element and are re-read on every trigger. The 3D
 *   scene runs edge to edge; HUD and interactive UI sit inside max(inset, margin).
 * - One idempotent `refresh()` keyed on size, driven by window resize, visualViewport resize, a
 *   ResizeObserver on the app box (iOS standalone delivers the final size late), orientationchange
 *   (one rAF later), pageshow and visibility -> visible.
 *
 * Minigames, the hub and the kit lay out from getFrame(); nothing may assume 390 x 844.
 */
import { STAGE_H, STAGE_W } from '../sim/minigame';

export const WORLD_TARGET_W = 247; // aims for 234..260 internal px across
export const UI_MIN_W = STAGE_W;
/** Minimum UI margin inside the safe area, in UI pixels. */
export const UI_MARGIN = 4;
/** Height of the top HUD bar in UI pixels (below the safe-area top). */
export const HUD_H = 22;

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Grid {
  /** Device pixels per game pixel (integer). */
  s: number;
  /** Internal size in game pixels (covers the whole screen; the last column/row may be partial). */
  W: number;
  H: number;
  /** CSS pixels per game pixel (s / dpr). */
  css: number;
  /** Safe-area insets in this grid's pixels (rounded up). */
  safe: Insets;
}

export interface Frame {
  /** App box in CSS px. */
  cssW: number;
  cssH: number;
  dpr: number;
  /** Backing-store size of every canvas, in device px. */
  DW: number;
  DH: number;
  world: Grid;
  ui: Grid;
  /** Safe-area insets in CSS px. */
  safeCss: Insets;
  /** UI-grid rect where interactive UI may go: inside max(safe, UI_MARGIN). */
  uiSafe: { x: number; y: number; w: number; h: number };
  /** Where the minigame stage (STAGE_W x STAGE_H, UI grid) sits: below the HUD, centred. */
  stage: { x: number; y: number; w: number; h: number };
  standalone: boolean;
  /** Increments whenever the frame changes. */
  rev: number;
}

let root: HTMLElement | null = null;
let probe: HTMLDivElement | null = null;
let current: Frame | null = null;
let lastKey = '';
const listeners = new Set<(f: Frame) => void>();

function readSafe(): Insets {
  if (!probe) return { top: 0, right: 0, bottom: 0, left: 0 };
  const cs = getComputedStyle(probe);
  const v = (s: string): number => Math.max(0, parseFloat(s) || 0);
  return { top: v(cs.paddingTop), right: v(cs.paddingRight), bottom: v(cs.paddingBottom), left: v(cs.paddingLeft) };
}

export function isStandalone(): boolean {
  try {
    return (
      matchMedia('(display-mode: standalone)').matches ||
      matchMedia('(display-mode: fullscreen)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

/** Pure geometry from measured inputs (exported for tests). */
export function computeFrame(cssW: number, cssH: number, dpr: number, safeCss: Insets, standalone = false, rev = 0): Frame {
  const DW = Math.max(1, Math.round(cssW * dpr));
  const DH = Math.max(1, Math.round(cssH * dpr));
  const grid = (s: number): Grid => {
    const toGp = (c: number): number => Math.ceil((c * dpr) / s - 1e-6);
    return {
      s,
      W: Math.ceil(DW / s),
      H: Math.ceil(DH / s),
      css: s / dpr,
      safe: { top: toGp(safeCss.top), right: toGp(safeCss.right), bottom: toGp(safeCss.bottom), left: toGp(safeCss.left) },
    };
  };
  const world = grid(Math.max(1, Math.round(DW / WORLD_TARGET_W)));
  const ui = grid(Math.max(1, Math.floor(DW / UI_MIN_W)));
  // Visible UI width is floor(DW / s) whole pixels (the ceil'd last column may be partial).
  const visW = Math.floor(DW / ui.s);
  const visH = Math.floor(DH / ui.s);
  const sx = Math.max(ui.safe.left, UI_MARGIN);
  const sy = Math.max(ui.safe.top, UI_MARGIN);
  const uiSafe = {
    x: sx,
    y: sy,
    w: visW - sx - Math.max(ui.safe.right, UI_MARGIN),
    h: visH - sy - Math.max(ui.safe.bottom, UI_MARGIN),
  };
  const bandTop = uiSafe.y + HUD_H;
  const bandH = uiSafe.y + uiSafe.h - bandTop;
  const stage = {
    x: Math.floor((visW - STAGE_W) / 2),
    y: bandTop + Math.max(0, Math.floor((bandH - STAGE_H) / 2)),
    w: STAGE_W,
    h: STAGE_H,
  };
  return { cssW, cssH, dpr, DW, DH, world, ui, safeCss, uiSafe, stage, standalone, rev };
}

/** Measure now; notify listeners if anything changed. Idempotent and cheap. */
export function refreshFrame(): Frame {
  const el = root ?? document.documentElement;
  const cssW = el.clientWidth || window.innerWidth || 390;
  const cssH = el.clientHeight || window.innerHeight || 844;
  const dpr = window.devicePixelRatio || 1;
  const safe = readSafe();
  const standalone = isStandalone();
  const key = `${cssW}x${cssH}@${dpr}|${safe.top},${safe.right},${safe.bottom},${safe.left}|${standalone}`;
  if (current && key === lastKey) return current;
  lastKey = key;
  current = computeFrame(cssW, cssH, dpr, safe, standalone, (current?.rev ?? 0) + 1);
  for (const fn of [...listeners]) {
    try {
      fn(current);
    } catch (err) {
      console.error('[frame] listener failed', err);
    }
  }
  return current;
}

/** The current frame (measures on first call). */
export function getFrame(): Frame {
  return current ?? refreshFrame();
}

/** Subscribe to frame changes; returns an unsubscribe function. */
export function onFrameChange(fn: (f: Frame) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Wire the triggers once at boot. `appRoot` is the full-screen app box. */
export function initFrame(appRoot: HTMLElement): Frame {
  root = appRoot;
  probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  document.body.appendChild(probe);
  const go = (): void => {
    refreshFrame();
  };
  window.addEventListener('resize', go);
  window.visualViewport?.addEventListener('resize', go);
  window.addEventListener('orientationchange', () => requestAnimationFrame(go));
  window.addEventListener('pageshow', go);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) go();
  });
  if ('ResizeObserver' in window) new ResizeObserver(go).observe(appRoot);
  return refreshFrame();
}

/** Convert a client (CSS px) point to UI-grid pixels. */
export function clientToUi(x: number, y: number, f: Frame = getFrame()): { x: number; y: number } {
  const r = root?.getBoundingClientRect();
  return { x: (x - (r?.left ?? 0)) / f.ui.css, y: (y - (r?.top ?? 0)) / f.ui.css };
}

/** Convert a client (CSS px) point to minigame stage coordinates. */
export function clientToStage(x: number, y: number, f: Frame = getFrame()): { x: number; y: number } {
  const p = clientToUi(x, y, f);
  return { x: p.x - f.stage.x, y: p.y - f.stage.y };
}
