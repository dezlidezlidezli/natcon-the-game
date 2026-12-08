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
  // skipped, a few are early or late (inside the window).
  const h = Math.imul(n.tick + s.next * 31, 2654435761) >>> 0;
  const r = h % 20;
  if (r === 0) return [];
  const off = r < 5 ? -10 : r < 9 ? 6 : 0;
  return s.tick === n.tick + off ? TAP : [];
};

/** A perfect metronome: every beat dead on. */
export const perfect: B = (s) => {
  const n = s.notes[s.next];
  return n && s.tick === n.tick ? TAP : [];
};

/** Taps just before every word, outside its window: all strays. */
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

/** Taps steadily every 0.6 s whatever the words are doing (the tester's masher). */
export const masher: B = (s) => (s.tick % 36 === 0 ? TAP : []);

export const bots = { win, perfect, half, fail, idle, chaos, masher };
