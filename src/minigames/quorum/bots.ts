/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag.
 * A bot sees the state and returns this step's stick input.
 */
import type { Bot } from '../../sim/minigame';
import { DOOR_PT, KEEP, STEWARD_BEAT, STEWARD_R, STEWARD_ROWS, followers, nearestFree, toGo, type QuorumInput, type QuorumState } from './sim';

type B = Bot<QuorumState, QuorumInput>;

/** Aim at (x, y), steering round the stewards' zones by `care` (0 = ignores them). */
const toward = (s: Readonly<QuorumState>, x: number, y: number, mag = 1, wobble = 0, care = 0): QuorumInput[] => {
  let dx = x - s.me.x + wobble;
  let dy = y - s.me.y;
  const l0 = Math.hypot(dx, dy) || 1;
  dx /= l0;
  dy /= l0;
  if (care > 0 && followers(s) > 0) {
    for (const w of s.stewards) {
      // Where the steward will be in a moment; keep the line's path clear of it.
      const wx = w.x + w.dir * 8;
      const rx = s.me.x - wx;
      const ry = s.me.y - w.y;
      const r = Math.hypot(rx, ry) || 1;
      const reach = STEWARD_R + 22;
      if (r < reach) {
        dx += (rx / r) * care * (reach - r) / 10;
        dy += (ry / r) * care * (reach - r) / 10;
      }
    }
  }
  const m = Math.hypot(dx, dy);
  return m < 0.001 ? [{ t: 'stick', x: 0, y: -mag, on: true }] : [{ t: 'stick', x: (dx / m) * mag, y: (dy / m) * mag, on: true }];
};

/** Who to walk to: the nearest uncollected delegate until the line is enough, then the doors. */
function goal(s: Readonly<QuorumState>): { id: number; x: number; y: number } | null {
  const n = followers(s);
  const free = nearestFree(s);
  if (free && n < Math.min(KEEP, toGo(s))) return { id: free.id, x: free.x, y: free.y };
  if (n > 0) return { id: -1, x: DOOR_PT.x, y: DOOR_PT.y };
  return null;
}

/** The efficient route: full stick, re-aimed every step, greedy nearest; to the doors up a side lane, clear of the stewards' beat. */
export const optimal: B = (s) => {
  const g = goal(s);
  if (!g) return [];
  if (g.id === -1 && s.me.y > STEWARD_ROWS[0] - STEWARD_R - 10) {
    const lane = s.me.x < 90 ? STEWARD_BEAT.x0 - STEWARD_R - 16 : STEWARD_BEAT.x1 + STEWARD_R + 16;
    if (Math.abs(s.me.x - lane) > 3) return toward(s, lane, s.me.y - 6, 1, 0, 4);
    return toward(s, lane, STEWARD_ROWS[0] - STEWARD_R - 20, 1, 0, 4);
  }
  return toward(s, g.x, g.y, 1, 0, 4);
};

/**
 * A careful first-timer: 85% stick, re-aims every 0.2 s with a little wobble, and stops for
 * 0.5 s whenever the target changes (a turn).
 */
export function makeHuman(): B {
  let target = -2;
  let pauseUntil = -1;
  return (s, rng, tick) => {
    if (tick === 0) {
      target = -2;
      pauseUntil = -1;
    }
    const g = goal(s);
    if (!g) return tick % 12 === 0 ? [{ t: 'stick', x: 0, y: 0, on: false }] : [];
    if (g.id !== target) {
      target = g.id;
      pauseUntil = tick + 30;
      return [{ t: 'stick', x: 0, y: 0, on: false }];
    }
    if (tick < pauseUntil) return [];
    if (tick % 12 !== 0 && tick !== pauseUntil) return [];
    return toward(s, g.x, g.y, 0.85, rng.range(-6, 6), 1.5);
  };
}
export const human: B = makeHuman();

/** Wanders the lower floor at random, collecting people but never heading for the doors. */
export const wander: B = (s, rng, tick) => {
  if (tick % 60 !== 0) return [];
  return toward(s, rng.range(20, 160), rng.range(180, 270), 0.8);
};

/** Plays badly: hides in the front corner. Lapses. */
export const fail: B = (s, _rng, tick) => {
  if (tick % 4 !== 0) return [];
  return s.me.x > 14 || s.me.y < 282 ? toward(s, 0, 300) : [{ t: 'stick', x: 0, y: 0, on: false }];
};

/** Random flailing: checks the sim never throws or hangs. */
export const chaos: B = (_s, rng, tick) => {
  if (tick % 10 !== 0) return [];
  return rng.chance(0.15) ? [{ t: 'stick', x: 0, y: 0, on: false }] : [{ t: 'stick', x: rng.range(-1.5, 1.5), y: rng.range(-1.5, 1.5), on: true }];
};

/** `win` and `naive` keep their old harness names. */
export const bots = { win: optimal, optimal, naive: human, human, wander, fail, chaos };
