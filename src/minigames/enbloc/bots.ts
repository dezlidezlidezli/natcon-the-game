/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag. Each drag is a
 * press on a pile, a slide over DRAG_TICKS ticks and a release, like a finger on screen.
 * Bots keep a little memory (the drag under way); it resets at tick 0 of every run.
 */
import type { Bot } from '../../sim/minigame';
import type { Pt } from '../../sim/geom';
import type { Rng } from '../../sim/rng';
import { bestMove, centre, debateOpen, pileById, slotRect, targetRect, type EnblocInput, type EnblocState, type Move, type Target } from './sim';

type B = Bot<EnblocState, EnblocInput>;
const DRAG_TICKS = 14;

/**
 * A bot that, every `gap(rng)` ticks, picks a move with `choose` and drags it out. The drag
 * targets the target's centre (or a point inside the target, for the sloppy ones).
 */
function player(choose: (s: Readonly<EnblocState>, rng: Rng) => Move | null, gap: (rng: Rng) => number): B {
  let nextAt = 0;
  let drag: { from: Pt; to: Pt; start: number } | null = null;
  return (s, rng, tick) => {
    if (tick === 0) {
      nextAt = gap(rng);
      drag = null;
    }
    if (drag) {
      const k = Math.min(1, (tick - drag.start) / DRAG_TICKS);
      const p = { x: Math.round(drag.from.x + (drag.to.x - drag.from.x) * k), y: Math.round(drag.from.y + (drag.to.y - drag.from.y) * k) };
      if (k >= 1) {
        drag = null;
        nextAt = tick + gap(rng);
        return [{ t: 'move', ...p }, { t: 'up', ...p }];
      }
      return [{ t: 'move', ...p }];
    }
    if (tick < nextAt || s.held >= 0) return [];
    const m = choose(s, rng);
    if (!m) return [];
    const p = pileById(s, m.from);
    if (!p) return [];
    const from = centre(slotRect(p.slot));
    drag = { from, to: centre(targetRect(s, m.to)), start: tick };
    return [{ t: 'down', ...from }];
  };
}

/** Plays perfectly at a brisk human pace (a drag about every 0.9 s). */
export const win: B = player((s) => bestMove(s), () => 40);

/** A wrong move: drop the pile somewhere it does not belong. */
function wrongMove(s: Readonly<EnblocState>, rng: Rng): Move | null {
  const right = bestMove(s);
  if (!right) return null;
  const options: Target[] = [{ kind: 'chair' }];
  if (debateOpen(s)) options.push({ kind: 'debate' });
  for (const q of s.piles) if (q.id !== right.from) options.push({ kind: 'pile', id: q.id });
  const wrong = options.filter((t) => JSON.stringify(t) !== JSON.stringify(right.to));
  return { from: right.from, to: rng.pick(wrong.length ? wrong : options) };
}

/** A careful first-timer: 0.9-1.5 s per action (a real first-timer in the stepped play-test moved about 1 s a drag), and one move in ten goes to the wrong place. */
export const careful: B = player((s, rng) => (rng.chance(0.1) ? wrongMove(s, rng) : bestMove(s)), (rng) => rng.int(54, 90) - DRAG_TICKS);

/**
 * A first-timer at the pace the blind play-testers really moved (about 1-1.3 s a drag, thinking
 * included) who gets one move in twenty wrong. The difficulty target: usually 1-2 stars.
 */
export const human: B = player((s, rng) => (rng.chance(0.05) ? wrongMove(s, rng) : bestMove(s)), (rng) => rng.int(58, 78) - DRAG_TICKS);

/** Random play: any pile to any target, about once a second. */
export const random: B = player((s, rng) => {
  if (s.piles.length === 0) return null;
  const from = rng.pick(s.piles).id;
  const options: Target[] = [{ kind: 'chair' }, { kind: 'debate' }];
  for (const q of s.piles) if (q.id !== from) options.push({ kind: 'pile', id: q.id });
  return { from, to: rng.pick(options) };
}, () => 60);

/** Always drops in the wrong place. Passes almost nothing; lapses. */
export const fail: B = player((s, rng) => {
  const m = wrongMove(s, rng);
  // never the Chair with a clean pile
  if (m && m.to.kind === 'chair') return { from: m.from, to: { kind: 'debate' } };
  return m;
}, () => 50);

/** Does nothing at all. */
export const idle: B = () => [];

/** Random flailing anywhere on the stage. Checks the sim never throws or hangs. */
export const chaos: B = (_s, rng, tick) => {
  if (tick % 7 !== 0) return [];
  const a = { x: rng.range(-10, 190), y: rng.range(-10, 298) };
  const b = { x: rng.range(-10, 190), y: rng.range(-10, 298) };
  return [{ t: 'down', ...a }, { t: 'move', ...b }, { t: 'up', ...b }];
};

export const bots = { win, careful, human, random, fail, idle, chaos };
