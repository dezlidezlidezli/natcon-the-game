/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag.
 * A bot sees the state and returns this step's inputs. Human-paced: one tap when idle.
 */
import type { Bot } from '../../sim/minigame';
import type { Rect } from '../../sim/geom';
import { LAYOUT, NONE, type KeytowelInput, type KeytowelState } from './sim';

type B = Bot<KeytowelState, KeytowelInput>;
const PACE = 10; // steps between decisions
const HUMAN_PACE = 30; // half a second to look and decide

const tapRect = (r: Rect): KeytowelInput[] => [{ t: 'tap', x: r.x + r.w / 2, y: r.y + r.h / 2 }];
const tapSlot = (slot: number): KeytowelInput[] => tapRect(LAYOUT.slots[slot] as Rect);
const busy = (s: Readonly<KeytowelState>): boolean => s.phase !== 'play' || s.target !== NONE;

/** Knows where things are (a delegate who unpacked carefully): key, towel, door. */
export const win: B = (s, _rng, tick) => {
  if (tick % PACE !== 0 || busy(s)) return [];
  if (s.hasKey && s.hasTowel) return tapRect(LAYOUT.door);
  const next = s.spots.find((sp) => !sp.searched && sp.holds !== 'none' && !(sp.holds === 'key' ? s.hasKey : s.hasTowel));
  return next ? tapSlot(next.slot) : [];
};

/** Plays fair: searches spots in a random order, hands in when it has both. */
export const fair: B = (s, rng, tick) => {
  if (tick % HUMAN_PACE !== 0 || busy(s)) return [];
  if (s.hasKey && s.hasTowel) return tapRect(LAYOUT.door);
  const left = s.spots.filter((sp) => !sp.searched);
  return left.length ? tapSlot(rng.pick(left).slot) : [];
};

/** Finds the key, then keeps pestering FedLiving without the towel. Lapses on the horn. */
export const fail: B = (s, _rng, tick) => {
  if (tick % 45 !== 0 || busy(s)) return [];
  if (!s.hasKey) {
    const k = s.spots.find((sp) => sp.holds === 'key');
    return k ? tapSlot(k.slot) : [];
  }
  return tapRect(LAYOUT.door);
};

/** Does nothing at all. */
export const idle: B = () => [];

/** Random taps anywhere. Used to check the sim never throws or hangs. */
export const chaos: B = (_s, rng, tick) => (tick % 7 === 0 ? [{ t: 'tap', x: rng.range(-10, 190), y: rng.range(-10, 298) }] : []);

export const bots = { win, fair, fail, idle, chaos };
