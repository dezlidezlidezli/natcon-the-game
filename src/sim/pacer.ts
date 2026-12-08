/**
 * Frame pacing for a fixed-step sim (docs/IOS_LESSONS.md 2.1, ported from Whiteout's FramePacer).
 *
 * - The display refresh period is learned from the ~30th percentile of recent rAF deltas, so
 *   dropped frames don't inflate it (60, 120 and 30 Hz Low Power Mode are all learned).
 * - Raw deltas within 25 % of a whole number of periods are snapped to it (removes jitter).
 * - A small "debt" term repays drift (10 % per frame, clamped to 2 periods) so long-run game
 *   speed equals wall time.
 * - Deltas over MAX_DELTA are clamped; the rest is dropped, never replayed.
 * - At most MAX_STEPS fixed steps per frame; any backlog beyond that is dropped.
 * - reset() on resume so the hidden interval is never replayed.
 * Pure (no DOM): feed it timestamps in seconds.
 */
export const MAX_STEPS = 4;
export const MAX_DELTA = 0.1;

export class FramePacer {
  private last = -1;
  private hist: number[] = [];
  private period = 1 / 60;
  private debt = 0;
  private acc = 0;

  constructor(private readonly stepDt: number) {}

  reset(): void {
    this.last = -1;
    this.debt = 0;
    this.acc = 0;
  }

  /** Learned refresh period in seconds. */
  get refresh(): number {
    return this.period;
  }

  /** Interpolation factor (0..1) between the last two sim states, for rendering. */
  get alpha(): number {
    return Math.min(1, this.acc / this.stepDt);
  }

  /** Feed a frame timestamp (seconds); returns how many fixed steps to run now (0..MAX_STEPS). */
  frame(now: number): number {
    if (this.last < 0) {
      this.last = now;
      return 0;
    }
    let raw = now - this.last;
    this.last = now;
    if (!(raw > 0)) return 0;
    if (raw > MAX_DELTA) raw = MAX_DELTA;
    this.hist.push(raw);
    if (this.hist.length > 90) this.hist.shift();
    if (this.hist.length >= 10) {
      const sorted = [...this.hist].sort((a, b) => a - b);
      const p30 = sorted[Math.floor(sorted.length * 0.3)] as number;
      this.period = Math.min(1 / 24, Math.max(1 / 240, p30));
    }
    const n = Math.round(raw / this.period);
    let dt = raw;
    if (n >= 1 && Math.abs(raw - n * this.period) <= 0.25 * this.period) {
      dt = n * this.period;
      this.debt += raw - dt;
    }
    this.debt = Math.max(-2 * this.period, Math.min(2 * this.period, this.debt));
    const repay = this.debt * 0.1;
    this.debt -= repay;
    dt += repay;
    this.acc += Math.max(0, dt);
    let steps = 0;
    while (this.acc >= this.stepDt - 1e-9 && steps < MAX_STEPS) {
      this.acc -= this.stepDt;
      steps++;
    }
    if (steps === MAX_STEPS && this.acc >= this.stepDt) this.acc = 0; // drop backlog
    return steps;
  }
}
