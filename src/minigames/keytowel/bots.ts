/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag.
 * A bot sees the state and returns this step's inputs. Bots only ever tap in the fetch phase.
 */
import type { Bot } from '../../sim/minigame';
import type { Rect } from '../../sim/geom';
import { LAYOUT, needed, slotOf, type KeytowelInput, type KeytowelState } from './sim';

type B = Bot<KeytowelState, KeytowelInput>;

const tapSlot = (slot: number): KeytowelInput[] => {
  const r = LAYOUT.slots[slot] as Rect;
  return [{ t: 'tap', x: r.x + r.w / 2, y: r.y + r.h / 2 }];
};
const ready = (s: Readonly<KeytowelState>, pace: number): boolean => s.phase === 'fetch' && s.phaseTick >= pace && s.phaseTick % pace === 0;
const closedWrong = (s: Readonly<KeytowelState>): number[] => s.spots.filter((p) => !p.open && p.item !== 'key' && p.item !== 'towel').map((p) => p.slot);

/** Perfect memory and tracking, at a quick human pace (0.6 s a tap). */
export const win: B = (s, _rng, tick) => {
  if (!ready(s, 36) || tick < 0) return [];
  const want = needed(s)[0];
  return want ? tapSlot(slotOf(s, want)) : [];
};

/** How likely a careful first-timer loses track, per room (more shoves, same covers later). */
const SLIP = [0.05, 0.12, 0.22, 0.32, 0.4];
/** A careful first-timer: 1.1 s a tap, and sometimes lifts a wrong cover first. */
export const careful: B = (s, rng) => {
  if (!ready(s, 66)) return [];
  const want = needed(s)[0];
  if (!want) return [];
  const wrong = closedWrong(s);
  if (wrong.length && rng.next() < (SLIP[s.room] ?? 0.4)) return tapSlot(rng.pick(wrong));
  return tapSlot(slotOf(s, want));
};

/** Pure guessing: lifts random closed covers (0.6 s a tap). */
export const guess: B = (s, rng) => {
  if (!ready(s, 36)) return [];
  const closed = s.spots.filter((p) => !p.open);
  return closed.length ? tapSlot(rng.pick(closed).slot) : [];
};
/** The old name for a fair player: kept for the autoplay harness. */
export const fair = careful;

/** Finds the key in room 1, then stands there. Lapses on the horn without the towel. */
export const fail: B = (s) => {
  if (!ready(s, 45) || s.hasKey) return [];
  return tapSlot(slotOf(s, 'key'));
};

/** Does nothing at all. */
export const idle: B = () => [];

/** Random taps anywhere. Used to check the sim never throws or hangs. */
export const chaos: B = (_s, rng, tick) => (tick % 7 === 0 ? [{ t: 'tap', x: rng.range(-10, 190), y: rng.range(-10, 298) }] : []);

export const bots = { win, careful, fair, guess, fail, idle, chaos };
