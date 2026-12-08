/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag.
 * A bot sees the state and returns this step's inputs.
 */
import type { Bot, MinigameContext } from '../../sim/minigame';
import { createRng } from '../../sim/rng';
import { mediaSim, type MediaInput, type MediaState } from './sim';

type B = Bot<MediaState, MediaInput>;

const steer = (x: number, y: number): MediaInput[] => [{ t: 'steer', x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }];

/** A silent context for look-ahead simulation (the sim's step never draws from the rng). */
const quiet: MinigameContext = { seed: 0, faction: 'unity', rng: createRng(0), extraTime: false, fx: () => {} };

/** Head up the route, easing back to the centre line (the bridge is in the middle). */
function toRoute(s: Readonly<MediaState>): [number, number] {
  const dx = -s.x;
  const dz = -4;
  const m = Math.hypot(dx, dz);
  return [dx / m, dz / m];
}

const DIRS: readonly [number, number][] = [
  [0, 0],
  [0, -1],
  [0.7, -0.7],
  [-0.7, -0.7],
  [1, 0],
  [-1, 0],
  [0.7, 0.7],
  [-0.7, 0.7],
  [0, 1],
];
const COMMIT = 18;
const HORIZON = 120;
const PACE = 10;

/** Score one plan: hold `d` for COMMIT steps (or `wait` steps of standing still), then follow the route. */
function rollout(s: Readonly<MediaState>, d: readonly [number, number], hold: number): number {
  const c = JSON.parse(JSON.stringify(s)) as MediaState;
  let seen = 0;
  let k = 0;
  for (; k < HORIZON && c.phase === 'play'; k++) {
    const [x, y] = k < hold ? d : toRoute(c);
    mediaSim.step(c, steer(x, y), quiet);
    if (c.seen) seen += k < 40 ? 3 : 1;
  }
  const spots = c.spots - s.spots;
  if (spots > 0) return -1e9 * spots;
  if (c.phase === 'won') return 1e6 - seen * 60 - k * 10;
  return -c.z * 10 - seen * 60 - Math.abs(c.x) * 0.5;
}

/** Plays well: looks ahead at each reporter's sweep and scribble, waits in cover, then goes. */
export const win: B = (s, _rng, tick) => {
  if (tick % PACE !== 0) return [];
  let best = -Infinity;
  let pick: [number, number] = [0, 0];
  for (const d of DIRS) {
    const v = rollout(s, d, COMMIT);
    if (v > best) {
      best = v;
      pick = [d[0], d[1]];
    }
  }
  for (const wait of [45, 80]) {
    const v = rollout(s, [0, 0], wait);
    if (v > best) {
      best = v;
      pick = [0, 0];
    }
  }
  return steer(pick[0], pick[1]);
};

/** Plays badly: keeps walking up to the first reporter for a chat. Spotted again and again; lapses. */
export const fail: B = (s, _rng, tick) => {
  if (tick % PACE !== 0) return [];
  const r = s.reporters[0];
  if (!r) return steer(0, -1);
  const dx = r.x - s.x;
  const dz = r.z + 0.8 - s.z;
  const m = Math.hypot(dx, dz);
  return m < 0.4 ? steer(0, 0) : steer(dx / m, dz / m);
};

/** Never touches the screen. Lapses on the clock. */
export const idle: B = () => [];

/** Walks straight up the middle without looking. */
export const dash: B = (s, _rng, tick) => (tick % PACE === 0 ? steer(...toRoute(s)) : []);

/**
 * Sloppy but trying: walks up the route and only reacts once a cone is already on it (steps back
 * out of it), checking a few times a second like a hurried first-timer.
 */
export const sloppy: B = (s, _rng, tick) => {
  if (tick % PACE !== 0) return [];
  if (s.seen) return steer(s.x > 0 ? 0.6 : -0.6, 0.8);
  return steer(...toRoute(s));
};

/** Careful: also stands still while a reporter just ahead is looking down the path. */
export const careful: B = (s, _rng, tick) => {
  if (tick % PACE !== 0) return [];
  if (s.seen) return steer(s.x > 0 ? 0.6 : -0.6, 0.8);
  for (const r of s.reporters) {
    const dz = s.z - r.z;
    if (r.scribbling || dz < 1 || dz > 9) continue;
    const a = Math.atan2(s.x - r.x, s.z - 1.2 - r.z);
    if (Math.abs(Math.atan2(Math.sin(a - r.facing), Math.cos(a - r.facing))) < 0.8) return steer(0, 0);
  }
  return steer(...toRoute(s));
};

/** Random steering. Used to check the sim never throws or hangs. */
export const chaos: B = (_s, rng, tick) => (tick % 7 === 0 ? steer(rng.range(-1, 1), rng.range(-1, 1)) : []);

export const bots = { win, fail, idle, dash, chaos, sloppy, careful };
