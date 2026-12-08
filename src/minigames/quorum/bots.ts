/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag.
 * A bot sees the state and returns this step's stick input (human-paced: a new vector every few steps).
 */
import type { Bot } from '../../sim/minigame';
import { DOOR_PT, MAX_FOLLOWERS, followers, nearestFree, type QuorumInput, type QuorumState } from './sim';

type B = Bot<QuorumState, QuorumInput>;
const PACE = 4;

const toward = (s: Readonly<QuorumState>, x: number, y: number, wobble = 0): QuorumInput[] => {
  const dx = x - s.me.x + wobble;
  const dy = y - s.me.y;
  const m = Math.hypot(dx, dy);
  return m < 0.001 ? [{ t: 'stick', x: 0, y: -1, on: true }] : [{ t: 'stick', x: dx / m, y: dy / m, on: true }];
};

/** Collects a full line of three (or whoever is left), then leads them to the doors. */
export const win: B = (s, _rng, tick) => {
  if (tick % PACE !== 0) return [];
  const n = followers(s);
  const free = nearestFree(s);
  if (free && n < MAX_FOLLOWERS) return toward(s, free.x, free.y);
  if (n > 0) return toward(s, DOOR_PT.x, DOOR_PT.y);
  return [];
};

/** A clumsy first-timer: walks to the nearest delegate, then to the doors, one at a time. */
export const naive: B = (s, rng, tick) => {
  if (tick % 12 !== 0) return [];
  const wob = rng.range(-12, 12);
  if (followers(s) > 0) return toward(s, DOOR_PT.x, DOOR_PT.y, wob);
  const free = nearestFree(s);
  return free ? toward(s, free.x, free.y, wob) : [];
};

/** Plays badly: hides in the front corner. Lapses. */
export const fail: B = (s, _rng, tick) => {
  if (tick % PACE !== 0) return [];
  return s.me.x > 14 || s.me.y < 282 ? toward(s, 0, 300) : [{ t: 'stick', x: 0, y: 0, on: false }];
};

/** Random flailing: checks the sim never throws or hangs. */
export const chaos: B = (_s, rng, tick) => {
  if (tick % 10 !== 0) return [];
  return rng.chance(0.15) ? [{ t: 'stick', x: 0, y: 0, on: false }] : [{ t: 'stick', x: rng.range(-1.5, 1.5), y: rng.range(-1.5, 1.5), on: true }];
};

export const bots = { win, naive, fail, chaos };
