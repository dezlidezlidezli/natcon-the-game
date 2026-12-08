/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag.
 * A bot sees the state and returns this step's inputs.
 */
import type { Bot } from '../../sim/minigame';
import { alarmOn, targetLine, type PunchInput, type PunchState } from './sim';

type B = Bot<PunchState, PunchInput>;
const DOWN: PunchInput[] = [{ t: 'down' }];
const UP: PunchInput[] = [{ t: 'up' }];

/** Plays well: pours to the line (a human-ish beat before each pour), lets go for the alarm. */
export const win: B = (s, rng, tick) => {
  const c = s.cup;
  if (alarmOn(s)) return s.holding ? UP : [];
  if (c.phase !== 'pour') return s.holding ? UP : [];
  if (!s.holding) return tick % 9 === 0 ? DOWN : [];
  // Let go just before the line: the pour adds one more step after the release is read.
  const lead = 0.25 + rng.next() * 0.3;
  return c.level >= targetLine(s) - lead ? UP : [];
};

/** A middling player: lets go a little late or early, sometimes off the line. */
export const sloppy: B = (s, rng, tick) => {
  const c = s.cup;
  if (alarmOn(s)) return s.holding ? UP : [];
  if (c.phase !== 'pour') return s.holding ? UP : [];
  if (!s.holding) return tick % 14 === 0 ? DOWN : [];
  // One aim per pour (from the cup count, so it is stable while the finger is down).
  const k = (s.served * 2 + c.part + s.spills * 5 + s.quipRoll) % 7;
  const aim = [-1, 2, 5, 0, 7, 3, -2][k] as number;
  void rng;
  return c.level >= targetLine(s) + aim ? UP : [];
};

/** Plays badly: holds the pour down until the cup overflows, every cup. The torch comes. */
export const fail: B = (s) => {
  if (s.needRelease) return s.holding ? UP : [];
  return s.holding ? [] : DOWN;
};

/** Does nothing at all: lapses at midnight. */
export const idle: B = () => [];

/** Random flailing: presses and lets go at random. Used to check the sim never throws or hangs. */
export const chaos: B = (_s, rng) => (rng.chance(0.06) ? (rng.chance(0.5) ? DOWN : UP) : []);

export const bots = { win, sloppy, fail, idle, chaos };
