/**
 * The one game clock. Normally it is the browser's (rAF timestamps, event timeStamps,
 * performance.now): nothing here runs and nothing changes. With `?step=1` (play-test harness, also
 * in production builds) the app's rAF loop is never started; all game time advances only when
 * `window.__ncStep(ms)` is called, in fixed 1/60 s frames, and `performance.now()` / `Date.now()`
 * are pinned to game time so code that reads them directly (hub, some minigame views) follows too.
 *
 * Pure apart from `installSteppedGlobals` (no DOM imports) so it can be unit-tested in node.
 */
export const FRAME_MS = 1000 / 60;
/** Date.now() in stepped mode = this + game ms (fixed, so date-seeded picks replay identically). */
export const STEPPED_EPOCH = 1_767_225_600_000; // 2026-01-01T00:00:00Z

export class GameClock {
  /** True once stepped mode is on (never turned off). */
  stepped = false;
  /** False while a stepped advance runs its intermediate (not shown) frames: skip GPU draws. */
  drawing = true;
  private t0 = 0;
  private frames = 0;
  private requested = 0;
  constructor(private readonly wall: () => number) {}

  enableStepped(startMs = 0): void {
    this.stepped = true;
    this.t0 = startMs;
    this.frames = 0;
    this.requested = 0;
  }

  /** Game time in ms: wall clock normally, frame-exact in stepped mode. */
  now(): number {
    return this.stepped ? this.t0 + this.frames * FRAME_MS : this.wall();
  }

  /** Game ms advanced since stepped mode began (frames * 1/60 s). */
  get elapsed(): number {
    return this.frames * FRAME_MS;
  }

  /** Time of an input event: its own timeStamp normally (unchanged behaviour), game time if stepped. */
  eventTime(e: { timeStamp?: number } | null | undefined): number {
    if (this.stepped) return this.now();
    return (e && e.timeStamp) || this.wall();
  }

  /**
   * Stepped mode: advance by `ms` of game time, calling `frame(now)` once per 1/60 s frame.
   * Requests are accumulated so fractions are carried, never lost (wait 10 + wait 10 = 1 frame...).
   * `yieldFn` runs between frames so promise continuations (cards, countdown) settle as they would
   * between real frames. Returns the number of frames run.
   */
  async advance(ms: number, frame: (now: number, last: boolean) => void, yieldFn?: () => Promise<void>): Promise<number> {
    if (!this.stepped) throw new Error('clock is not in stepped mode');
    if (!(ms >= 0)) ms = 0;
    this.requested += ms;
    const target = Math.floor(this.requested / FRAME_MS + 1e-6);
    const n = Math.max(0, target - this.frames);
    for (let i = 0; i < n; i++) {
      this.frames++;
      const last = i === n - 1;
      this.drawing = last;
      try {
        frame(this.now(), last);
      } finally {
        this.drawing = true;
      }
      if (yieldFn) await yieldFn();
    }
    return n;
  }
}

const wallNow: () => number = typeof performance !== 'undefined' ? performance.now.bind(performance) : () => Date.now();
export const clock = new GameClock(wallNow);
/** The real wall clock, even in stepped mode. */
export const wallClock = wallNow;

/** True when the page asked for the stepped clock (`?step=1`). */
export function steppedRequested(): boolean {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).get('step') === '1';
}

/** Stepped mode only: pin performance.now()/Date.now() to game time for code that reads them directly. */
export function installSteppedGlobals(): void {
  if (!clock.stepped) return;
  performance.now = () => clock.now();
  Date.now = () => STEPPED_EPOCH + Math.floor(clock.now());
}
