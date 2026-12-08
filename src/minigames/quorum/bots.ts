/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag.
 * A bot sees the state and returns this step's stick input (human-paced: a new vector every few steps).
 */
import type { Bot } from '../../sim/minigame';
import { ROOM, PUSH_R, nextTarget, type QuorumInput, type QuorumState } from './sim';

type B = Bot<QuorumState, QuorumInput>;
const PACE = 4;

const stick = (x: number, y: number): QuorumInput[] => {
  const m = Math.hypot(x, y);
  if (m < 0.001) return [{ t: 'stick', x: 0, y: 0, on: true }];
  return [{ t: 'stick', x: x / m, y: y / m, on: true }];
};

/** Plays well: gets behind the nearest proxy-holder and walks them to the doors. */
export const win: B = (s, _rng, tick) => {
  if (tick % PACE !== 0) return [];
  const d = nextTarget(s);
  if (!d) return [];
  // Aim point: through the doorway, a little beyond the wall.
  const gx = ROOM.doorX - d.x;
  const gy = ROOM.wallY - 20 - d.y;
  const gl = Math.hypot(gx, gy) || 1;
  // Stand behind the target, on the far side from the doors.
  const px = d.x - (gx / gl) * (PUSH_R * 0.45);
  const py = d.y - (gy / gl) * (PUSH_R * 0.45);
  let vx = px - s.me.x;
  let vy = py - s.me.y;
  const toTarget = Math.hypot(d.x - s.me.x, d.y - s.me.y);
  // Ahead of the target (between it and the doors)? Walk round it rather than through it.
  const ahead = (s.me.x - d.x) * gx + (s.me.y - d.y) * gy > 0;
  if (ahead && toTarget < PUSH_R + 14) {
    const side = (s.me.x - d.x) * -gy + (s.me.y - d.y) * gx > 0 ? 1 : -1;
    vx = -gy * side - gx * 0.6;
    vy = gx * side - gy * 0.6;
  } else if (Math.hypot(vx, vy) < 6) {
    vx = gx;
    vy = gy;
  }
  return stick(vx, vy);
};

/** A clumsy first-timer: just holds the stick up towards the doors, wobbling a bit. */
export const naive: B = (_s, rng, tick) => {
  if (tick % 15 !== 0) return [];
  return [{ t: 'stick', x: rng.range(-0.5, 0.5), y: -1, on: true }];
};

/** Plays badly: hides in the front corner. Lapses. */
export const fail: B = (s, _rng, tick) => {
  if (tick % PACE !== 0) return [];
  return s.me.x > 20 || s.me.y < 270 ? stick(-1, 1) : [{ t: 'stick', x: 0, y: 0, on: false }];
};

/** Random flailing: checks the sim never throws or hangs. */
export const chaos: B = (_s, rng, tick) => {
  if (tick % 10 !== 0) return [];
  return rng.chance(0.15) ? [{ t: 'stick', x: 0, y: 0, on: false }] : [{ t: 'stick', x: rng.range(-1.5, 1.5), y: rng.range(-1.5, 1.5), on: true }];
};

export const bots = { win, naive, fail, chaos };
