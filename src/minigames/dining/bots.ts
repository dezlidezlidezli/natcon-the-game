/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag. Human-paced: a
 * bot reads the puzzle for a moment before tapping.
 */
import type { Bot } from '../../sim/minigame';
import { LAYOUT, type DiningInput, type DiningState } from './sim';

type B = Bot<DiningState, DiningInput>;

const tapButton = (i: number): DiningInput[] => {
  const b = LAYOUT.buttons[i]!;
  return [{ t: 'down', x: b.x + b.w / 2, y: b.y + b.h / 2 }];
};

/** Reads each puzzle for ~1.2 s, then taps the right answer. */
export const win: B = (s) => {
  const p = s.puzzle;
  if (!p || s.tick - p.t0 < 72) return [];
  return tapButton(p.answer);
};

/** A plausible human: 4 s a question, wrong about one time in five. */
export const human: B = (s, rng) => {
  const p = s.puzzle;
  if (!p || s.tick - p.t0 < 240) return [];
  if (s.tick - p.t0 === 240) return tapButton(rng.chance(0.2) ? (p.answer + 1) % 3 : p.answer);
  return [];
};

/** Slow reader (5 s a puzzle), wrong about one time in three: gains ground, rarely reaches. */
export const dawdle: B = (s, rng) => {
  const p = s.puzzle;
  if (!p || s.tick - p.t0 !== 300) return [];
  return tapButton(rng.chance(0.3) ? (p.answer + 2) % 3 : p.answer);
};

/** Always taps a wrong answer: bumped to the back, the trays run out. Lapses. */
export const fail: B = (s) => {
  const p = s.puzzle;
  if (!p || s.tick - p.t0 < 60) return [];
  return tapButton((p.answer + 1) % 3);
};

/** Does nothing. Lapses. */
export const idle: B = () => [];

/** Random taps anywhere. */
export const chaos: B = (_s, rng, tick) => {
  if (tick % 7 !== 0) return [];
  return [{ t: 'down', x: rng.range(0, 180), y: rng.range(0, 288) }];
};

export const bots = { win, human, dawdle, fail, idle, chaos };
