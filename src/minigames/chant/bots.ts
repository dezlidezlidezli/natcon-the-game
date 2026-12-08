/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag. A bot sees the
 * state and returns this step's inputs.
 */
import type { Bot } from '../../sim/minigame';
import type { ChantInput, ChantState } from './sim';

type B = Bot<ChantState, ChantInput>;
const TAP: ChantInput[] = [{ t: 'tap' }];

/** Chants well: taps every beat with a little human jitter (mostly perfect, now and then late). */
export const win: B = (s) => {
  const n = s.notes[s.next];
  if (!n) return [];
  // A fixed offset per note (from its tick), so the bot is deterministic: one in twenty is
  // missed, a few are early or late.
  const h = Math.imul(n.tick + s.next * 31, 2654435761) >>> 0;
  const r = h % 20;
  const off = r === 0 ? 30 : r < 5 ? -10 : r < 9 ? 6 : 0;
  return s.tick === n.tick + off ? TAP : [];
};

/** A perfect metronome: every beat dead on. */
export const perfect: B = (s) => {
  const n = s.notes[s.next];
  return n && s.tick === n.tick ? TAP : [];
};

/** Chants on the off-beat, every time: every word missed. Lapses. */
export const fail: B = (s) => {
  const n = s.notes[s.next];
  if (!n) return [];
  const bar = s.bars[n.bar];
  const half = bar ? Math.floor(bar.tpb / 2) : 18;
  return s.tick === n.tick - half ? TAP : [];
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

export const bots = { win, perfect, half, fail, idle, chaos };
