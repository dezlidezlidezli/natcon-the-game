/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag. Human-paced: a
 * bot reads the puzzle for a moment before tapping.
 */
import type { Bot } from '../../sim/minigame';
import { buttonsFor, type DiningInput, type DiningState, type Puzzle } from './sim';
import { dishByName, fits } from './questions';

type B = Bot<DiningState, DiningInput>;

const tapButton = (i: number, n = 3): DiningInput[] => {
  const b = buttonsFor(n)[i]!;
  return [{ t: 'down', x: b.x + b.w / 2, y: b.y + b.h / 2 }];
};

/**
 * The right button, worked out the way a player would: for a dish order, the one dish whose tags
 * fit every need on the card (from the tag table, not the sim's answer key).
 */
export function solve(p: Readonly<Puzzle>): number {
  if (!p.needs) return p.answer;
  return p.options.findIndex((o) => fits(dishByName.get(o)!, p.needs!));
}

/** A quick, clean player: reads each puzzle for ~1.2 s, then taps the right answer. */
export const win: B = (s) => {
  const p = s.puzzle;
  if (!p || s.tick - p.t0 < 72) return [];
  return tapButton(solve(p), p.options.length);
};

/** A per-question number in 0..n-1 that stays fixed while the question is up. */
const roll = (s: Readonly<DiningState>, salt: number, n: number): number => {
  let h = (s.puzzlesDealt * 2654435761 + s.quipRoll * 40503 + salt * 97) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) % n;
};

/** A careful first-timer: thinks 1.2-2.2 s a question; wrong 6% of the time on three options,
 *  14% on the four-option near-miss orders. */
export const human: B = (s) => {
  const p = s.puzzle;
  if (!p || s.tick - p.t0 !== 72 + roll(s, 1, 61)) return [];
  const right = solve(p);
  const n = p.options.length;
  return tapButton(roll(s, 2, 100) < (n === 4 ? 14 : 6) ? (right + 1) % n : right, n);
};

/** Always right, but waits 6 s on every question: the queue moves on and it never gets served. */
export const wait6: B = (s) => {
  const p = s.puzzle;
  if (!p || s.tick - p.t0 !== 360) return [];
  return tapButton(solve(p), p.options.length);
};

/** Slow reader (5 s a puzzle), wrong about one time in three: gains a little, never reaches. */
export const dawdle: B = (s, rng) => {
  const p = s.puzzle;
  if (!p || s.tick - p.t0 !== 300) return [];
  return tapButton(rng.chance(0.3) ? (p.answer + 2) % p.options.length : p.answer, p.options.length);
};

/** Always taps a wrong answer: bumped to the back of the queue. Lapses. */
export const fail: B = (s) => {
  const p = s.puzzle;
  if (!p || s.tick - p.t0 < 60) return [];
  return tapButton((p.answer + 1) % p.options.length, p.options.length);
};

/** Does nothing. Lapses. */
export const idle: B = () => [];

/** Random taps anywhere. */
export const chaos: B = (_s, rng, tick) => {
  if (tick % 7 !== 0) return [];
  return [{ t: 'down', x: rng.range(0, 180), y: rng.range(0, 288) }];
};

export const bots = { win, human, wait6, dawdle, fail, idle, chaos };
