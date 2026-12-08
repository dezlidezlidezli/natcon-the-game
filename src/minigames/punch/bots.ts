/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag.
 * A bot sees the state and returns this step's inputs.
 */
import type { Bot } from '../../sim/minigame';
import { RATE, rateFor, targetLine, type PunchInput, type PunchState } from './sim';

type B = Bot<PunchState, PunchInput>;
const DOWN: PunchInput[] = [{ t: 'down' }];
const UP: PunchInput[] = [{ t: 'up' }];

/** Holds to pour and lets go when the level reaches `aim` px past the line. */
function pourTo(s: Readonly<PunchState>, tick: number, aim: number, pace: number): PunchInput[] {
  if (s.cup.phase !== 'pour') return s.holding ? UP : [];
  if (!s.holding) return tick % pace === 0 ? DOWN : [];
  return s.cup.level >= targetLine(s) + aim ? UP : [];
}

/** Plays well: lets go just before the line (a human-ish beat before each pour). */
export const win: B = (s, rng, tick) => pourTo(s, tick, -(0.2 + rng.next() * 0.3), 30);

/** A sloppy-but-trying player: watches the line, but lets go up to 0.6 s early or late (seconds per
 *  cup, so later, quicker cups miss by more). */
const SLOPPY_ERR = [-0.2, 0.55, 0.35, -0.45, 0.15, -0.6] as const;
export const sloppy: B = (s, _rng, tick) => pourTo(s, tick, (SLOPPY_ERR[(s.served + s.quipRoll) % 6] as number) * rateFor(s), 14);

/** Plays badly: holds the pour until the cup overflows, every cup. */
export const fail: B = (s) => {
  if (s.needRelease) return s.holding ? UP : [];
  return s.holding ? [] : DOWN;
};

/** The blind re-tester: holds about 1.5 s of pour for every cup, whatever the line. */
export const hold90: B = (s, _rng, tick) => {
  if (s.cup.phase !== 'pour') return [];
  if (!s.holding) return tick % 20 === 0 ? DOWN : [];
  return s.cup.level >= RATE * 1.5 ? UP : [];
};

/** A player whose release is off by `seconds`, early or late (the sign varies per cup and seed). */
export function offBy(seconds: number): B {
  return (s, _rng, tick) => {
    const sign = ((s.served * 7 + s.quipRoll) >> 1) % 2 ? 1 : -1;
    return pourTo(s, tick, sign * seconds * rateFor(s), 20);
  };
}

/** Does nothing at all: lapses at midnight. */
export const idle: B = () => [];

/** Random flailing: presses and lets go at random. Used to check the sim never throws or hangs. */
export const chaos: B = (_s, rng) => (rng.chance(0.06) ? (rng.chance(0.5) ? DOWN : UP) : []);

export const bots = { win, sloppy, fail, idle, chaos, hold90 };
