/**
 * Input helpers (K4): Pointer Events turned into abstract gestures in STAGE coordinates
 * (game pixels relative to the minigame stage; see frame.stage). The hub uses the same source
 * with `space: 'ui'` and the floating virtual stick.
 *
 * iOS hardening (docs/IOS_LESSONS.md 2.2-2.3):
 * - pointercancel handled; every active pointer is released (as a cancelled `up`) on window blur,
 *   pagehide and visibility hidden, so sticks and drags never stay stuck;
 * - a new primary pointer with a different id replaces a stale held one;
 * - only the first pointer steers; a second finger is used for pinch only;
 * - `preventDefault` on down/move (passive: false), touch-action none, gesture events blocked.
 */
import { clientToUi, getFrame } from '../frame';

export interface Pt {
  x: number;
  y: number;
}

export type GestureEvent =
  /** Raw finger down/move/up (primary pointer only). `up.cancelled` = released by the system. */
  | { type: 'down'; x: number; y: number; t: number }
  | { type: 'move'; x: number; y: number; dx: number; dy: number; t: number }
  | { type: 'up'; x: number; y: number; cancelled: boolean; t: number }
  /** Short press without movement (<= 6 px, <= 300 ms). */
  | { type: 'tap'; x: number; y: number }
  /** Press and hold in place (>= 350 ms); `end` comes on release with the held duration (s). */
  | { type: 'hold'; phase: 'start' | 'end'; x: number; y: number; duration: number }
  /** Quick flick on release. Velocity in px/s. */
  | { type: 'swipe'; dir: 'left' | 'right' | 'up' | 'down'; x: number; y: number; vx: number; vy: number }
  /** Drag after moving > 6 px. x0/y0 = where the finger went down. */
  | { type: 'drag'; phase: 'start' | 'move' | 'end'; x: number; y: number; x0: number; y0: number }
  /** Two-finger pinch; scale = current spread / starting spread (> 1 = apart). */
  | { type: 'pinch'; phase: 'start' | 'move' | 'end'; scale: number; x: number; y: number }
  /** Virtual stick (when enabled): vector -1..1, `active` false on release. */
  | { type: 'stick'; x: number; y: number; active: boolean };

export const TAP_MOVE = 6;
export const TAP_MS = 300;
export const HOLD_MS = 350;
export const SWIPE_MIN_PX = 18;
export const SWIPE_MIN_V = 260; // px/s

export interface GestureSourceOptions {
  /** 'stage' (default): coordinates relative to frame.stage. 'ui': UI-grid coordinates. */
  space?: 'stage' | 'ui';
  /** Show and emit a floating virtual stick for the primary pointer. */
  stick?: boolean;
  /** Ignore pointers that start inside these elements (e.g. kit buttons). Default: [data-ui]. */
  ignoreSelector?: string;
}

interface Active {
  id: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
  t0: number;
  lastT: number;
  vx: number;
  vy: number;
  dragging: boolean;
  holding: boolean;
}

export interface StickState {
  active: boolean;
  /** Centre and knob in UI px (for drawing). */
  cx: number;
  cy: number;
  kx: number;
  ky: number;
  /** Vector -1..1 (dead zone applied). */
  x: number;
  y: number;
}

export const STICK_RADIUS = 22;
export const STICK_DEAD = 0.12;

/**
 * Listens on `el` and emits gestures. Call `update(nowMs)` once per frame so holds fire on time;
 * call `dispose()` when done.
 */
export class GestureSource {
  readonly stick: StickState = { active: false, cx: 0, cy: 0, kx: 0, ky: 0, x: 0, y: 0 };
  private primary: Active | null = null;
  private second: { id: number; x: number; y: number } | null = null;
  private pinch0 = 0;
  private offs: (() => void)[] = [];
  enabled = true;

  constructor(
    private el: HTMLElement,
    private emit: (e: GestureEvent) => void,
    private opts: GestureSourceOptions = {},
  ) {
    const on = <K extends keyof WindowEventMap>(target: Window | Document | HTMLElement, type: K | string, fn: (e: Event) => void, o?: AddEventListenerOptions): void => {
      target.addEventListener(type, fn, o);
      this.offs.push(() => target.removeEventListener(type, fn, o));
    };
    on(el, 'pointerdown', (e) => this.down(e as PointerEvent), { passive: false });
    on(window, 'pointermove', (e) => this.move(e as PointerEvent), { passive: false });
    on(window, 'pointerup', (e) => this.up(e as PointerEvent, false));
    on(window, 'pointercancel', (e) => this.up(e as PointerEvent, true));
    on(window, 'blur', () => this.releaseAll());
    on(window, 'pagehide', () => this.releaseAll());
    on(document, 'visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    });
    for (const g of ['gesturestart', 'gesturechange', 'gestureend']) on(document, g, (e) => e.preventDefault(), { passive: false });
  }

  private pos(e: PointerEvent): Pt {
    const p = clientToUi(e.clientX, e.clientY);
    if ((this.opts.space ?? 'stage') === 'ui') return p;
    const f = getFrame();
    return { x: p.x - f.stage.x, y: p.y - f.stage.y };
  }

  private down(e: PointerEvent): void {
    if (!this.enabled) return;
    const sel = this.opts.ignoreSelector ?? '[data-ui]';
    if (e.target instanceof Element && e.target.closest(sel)) return;
    e.preventDefault();
    const p = this.pos(e);
    if (this.primary && e.isPrimary && e.pointerId !== this.primary.id) this.release(true); // stale pointer
    if (!this.primary) {
      const t = e.timeStamp || performance.now();
      this.primary = { id: e.pointerId, x0: p.x, y0: p.y, x: p.x, y: p.y, t0: t, lastT: t, vx: 0, vy: 0, dragging: false, holding: false };
      try {
        this.el.setPointerCapture?.(e.pointerId);
      } catch {
        /* ignore */
      }
      this.emit({ type: 'down', x: p.x, y: p.y, t: t / 1000 });
      if (this.opts.stick) {
        const u = clientToUi(e.clientX, e.clientY);
        Object.assign(this.stick, { active: true, cx: Math.round(u.x), cy: Math.round(u.y), kx: Math.round(u.x), ky: Math.round(u.y), x: 0, y: 0 });
        this.emit({ type: 'stick', x: 0, y: 0, active: true });
      }
    } else if (!this.second) {
      this.second = { id: e.pointerId, x: p.x, y: p.y };
      this.pinch0 = Math.hypot(p.x - this.primary.x, p.y - this.primary.y) || 1;
      this.emit({ type: 'pinch', phase: 'start', scale: 1, x: (p.x + this.primary.x) / 2, y: (p.y + this.primary.y) / 2 });
    }
  }

  private move(e: PointerEvent): void {
    const a = this.primary;
    if (this.second && e.pointerId === this.second.id && a) {
      e.preventDefault();
      const p = this.pos(e);
      this.second.x = p.x;
      this.second.y = p.y;
      const d = Math.hypot(p.x - a.x, p.y - a.y);
      this.emit({ type: 'pinch', phase: 'move', scale: d / this.pinch0, x: (p.x + a.x) / 2, y: (p.y + a.y) / 2 });
      return;
    }
    if (!a || e.pointerId !== a.id) return;
    e.preventDefault();
    const p = this.pos(e);
    const t = e.timeStamp || performance.now();
    const dt = Math.max(1, t - a.lastT) / 1000;
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    a.vx = a.vx * 0.5 + (dx / dt) * 0.5;
    a.vy = a.vy * 0.5 + (dy / dt) * 0.5;
    a.x = p.x;
    a.y = p.y;
    a.lastT = t;
    this.emit({ type: 'move', x: p.x, y: p.y, dx, dy, t: t / 1000 });
    if (!a.dragging && Math.hypot(p.x - a.x0, p.y - a.y0) > TAP_MOVE) {
      a.dragging = true;
      if (a.holding) {
        a.holding = false;
        this.emit({ type: 'hold', phase: 'end', x: p.x, y: p.y, duration: (t - a.t0) / 1000 });
      }
      this.emit({ type: 'drag', phase: 'start', x: p.x, y: p.y, x0: a.x0, y0: a.y0 });
    } else if (a.dragging) this.emit({ type: 'drag', phase: 'move', x: p.x, y: p.y, x0: a.x0, y0: a.y0 });
    if (this.opts.stick && this.stick.active) {
      const u = clientToUi(e.clientX, e.clientY);
      let vx = (u.x - this.stick.cx) / STICK_RADIUS;
      let vy = (u.y - this.stick.cy) / STICK_RADIUS;
      const m = Math.hypot(vx, vy);
      if (m > 1) {
        vx /= m;
        vy /= m;
      }
      this.stick.kx = Math.round(this.stick.cx + vx * STICK_RADIUS);
      this.stick.ky = Math.round(this.stick.cy + vy * STICK_RADIUS);
      const mm = Math.min(1, m);
      const k = mm < STICK_DEAD ? 0 : (mm - STICK_DEAD) / (1 - STICK_DEAD) / (mm || 1);
      this.stick.x = vx * k;
      this.stick.y = vy * k;
      this.emit({ type: 'stick', x: this.stick.x, y: this.stick.y, active: true });
    }
  }

  private up(e: PointerEvent, cancelled: boolean): void {
    if (this.second && e.pointerId === this.second.id) {
      this.second = null;
      this.emit({ type: 'pinch', phase: 'end', scale: 1, x: 0, y: 0 });
      return;
    }
    if (!this.primary || e.pointerId !== this.primary.id) return;
    const p = this.pos(e);
    this.primary.x = p.x;
    this.primary.y = p.y;
    this.release(cancelled, e.timeStamp || performance.now());
  }

  private release(cancelled: boolean, t = performance.now()): void {
    const a = this.primary;
    if (!a) return;
    this.primary = null;
    const dur = (t - a.t0) / 1000;
    this.emit({ type: 'up', x: a.x, y: a.y, cancelled, t: t / 1000 });
    if (!cancelled) {
      const dist = Math.hypot(a.x - a.x0, a.y - a.y0);
      if (a.holding) this.emit({ type: 'hold', phase: 'end', x: a.x, y: a.y, duration: dur });
      else if (!a.dragging && dist <= TAP_MOVE && dur * 1000 <= TAP_MS) this.emit({ type: 'tap', x: a.x, y: a.y });
      const v = Math.hypot(a.vx, a.vy);
      if (dist >= SWIPE_MIN_PX && v >= SWIPE_MIN_V && dur < 0.6) {
        const dir = Math.abs(a.vx) > Math.abs(a.vy) ? (a.vx > 0 ? 'right' : 'left') : a.vy > 0 ? 'down' : 'up';
        this.emit({ type: 'swipe', dir, x: a.x, y: a.y, vx: a.vx, vy: a.vy });
      }
    } else if (a.holding) this.emit({ type: 'hold', phase: 'end', x: a.x, y: a.y, duration: dur });
    if (a.dragging) this.emit({ type: 'drag', phase: 'end', x: a.x, y: a.y, x0: a.x0, y0: a.y0 });
    if (this.stick.active) {
      Object.assign(this.stick, { active: false, x: 0, y: 0 });
      this.emit({ type: 'stick', x: 0, y: 0, active: false });
    }
  }

  /** Release everything (system interruption). */
  releaseAll(): void {
    this.second = null;
    this.release(true);
  }

  /** Fire holds that have waited long enough. Call once per frame. */
  update(nowMs = performance.now()): void {
    const a = this.primary;
    if (a && !a.dragging && !a.holding && nowMs - a.t0 >= HOLD_MS) {
      a.holding = true;
      this.emit({ type: 'hold', phase: 'start', x: a.x, y: a.y, duration: (nowMs - a.t0) / 1000 });
    }
  }

  dispose(): void {
    this.releaseAll();
    for (const off of this.offs) off();
    this.offs = [];
  }
}

/** Collects a trace (signature, path) from drag events, at least `spacing` px apart. */
export class TraceRecorder {
  points: Pt[] = [];
  constructor(private spacing = 2) {}
  start(p: Pt): void {
    this.points = [{ x: p.x, y: p.y }];
  }
  add(p: Pt): boolean {
    const last = this.points[this.points.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < this.spacing) return false;
    this.points.push({ x: p.x, y: p.y });
    return true;
  }
  clear(): void {
    this.points = [];
  }
}
