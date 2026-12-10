/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag. A bot sees the
 * state and returns this step's inputs. Timing errors are drawn from a hash of the word, so every
 * bot is deterministic without keeping memory between steps.
 */
import { STEP_HZ, type Bot } from '../../sim/minigame';
import type { ChantInput, ChantState } from './sim';

type B = Bot<ChantState, ChantInput>;
const TAP: ChantInput[] = [{ t: 'tap' }];

/** A uniform 0..1 from a few integers (murmur3-style mixing). */
function u(a: number, b: number, c: number): number {
  let h = 0x811c9dc5;
  for (const v of [a, b, c]) {
    h = Math.imul(h ^ (v | 0), 0x01000193);
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4294967296;
}

/**
 * A player whose tap for each word is off by a normal error of `sigmaMs` and who simply forgets a
 * word now and then (`lapse`). Every word gets its one tap whatever happened before (a late tap
 * after the word expired is absorbed), exactly as a person would tap.
 */
export function timing(sigmaMs: number, lapse: number, salt: number): B {
  const target = (s: Readonly<ChantState>, i: number): number | null => {
    const n = s.notes[i];
    if (!n) return null;
    const k = s.quipSeed * 64 + i;
    if (u(k, salt, 1) < lapse) return null;
    const g = Math.sqrt(-2 * Math.log(Math.max(1e-9, u(k, salt, 2)))) * Math.cos(2 * Math.PI * u(k, salt, 3));
    return n.tick + Math.round((g * sigmaMs * STEP_HZ) / 1000);
  };
  return (s) => {
    // Fast pairs (183 ms apart) can swap order with errors this size, so look a few words around
    // the pending one. A person taps once per word whatever happened to it.
    const out: ChantInput[] = [];
    for (let i = Math.max(0, s.next - 3); i <= s.next + 3 && i < s.notes.length; i++) {
      if (target(s, i) === s.tick) out.push({ t: 'tap' });
    }
    return out;
  };
}

/** A careful person: sigma 70 ms, 3% lapses. */
export const human = timing(70, 0.03, 1);
/** A loose person: sigma 160 ms. */
export const sloppy = timing(160, 0, 2);
/** The contract's "plays well" bot. */
export const win = human;

/** A perfect metronome: every beat dead on. */
export const perfect: B = (s) => {
  const n = s.notes[s.next];
  return n && s.tick === n.tick ? TAP : [];
};

/** Taps 300 ms before every word: too early every time (no hits, no strays). */
export const fail: B = (s) => {
  const n = s.notes[s.next];
  return n && s.tick === n.tick - 18 ? TAP : [];
};

/** Hits every other word, dead on: a patchy bloc (about half the beats). */
export const half: B = (s) => {
  const n = s.notes[s.next];
  return n && s.next % 2 === 0 && s.tick === n.tick ? TAP : [];
};

/** Does nothing at all (the idle round). */
export const idle: B = () => [];

/** Random mashing. Used to check the sim never throws and spamming does not pay. */
export const chaos: B = (_s, rng) => (rng.chance(0.25) ? TAP : []);

/** Taps steadily every 250 ms whatever the words are doing. */
export const masher: B = (s) => (s.tick % 15 === 0 ? TAP : []);

export const bots = { win, human, sloppy, perfect, half, fail, idle, chaos, masher };
