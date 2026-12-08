/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag. Human-paced: one
 * drag every PACE steps, spread over a few ticks so autoplay looks like a finger on screen.
 */
import type { Bot } from '../../sim/minigame';
import type { Pt } from '../../sim/geom';
import { LAYOUT, centre, correctTarget, targetRect, type EnblocInput, type EnblocState, type Target } from './sim';

type B = Bot<EnblocState, EnblocInput>;
const PACE = 54; // steps between drags (~0.9 s)
const DRAG_TICKS = 12;

/** Drag the card from its home to the chosen target over DRAG_TICKS ticks (pure in state + tick). */
function play(pick: (s: Readonly<EnblocState>) => Target): B {
  return (s, _rng, tick) => {
    const phase = tick % PACE;
    const from = centre(LAYOUT.card);
    if (phase === 0) return s.card && !s.held ? [{ t: 'down', x: from.x, y: from.y }] : [];
    if (!s.card || !s.held || phase >= DRAG_TICKS) return [];
    const to: Pt = centre(targetRect(pick(s)));
    const k = phase / (DRAG_TICKS - 1);
    const p = { x: Math.round(from.x + (to.x - from.x) * k), y: Math.round(from.y + (to.y - from.y) * k) };
    return phase === DRAG_TICKS - 1 ? [{ t: 'move', ...p }, { t: 'up', ...p }] : [{ t: 'move', ...p }];
  };
}

/** Plays well: every card into its own tray, duplicates into MERGE. */
export const win: B = play((s) => correctTarget(s, s.card!));

/** Plays badly: always the wrong place. Scores nothing, lapses. */
export const fail: B = play((s) => {
  const want = correctTarget(s, s.card!);
  return want === 0 ? 1 : 0;
});

/** Does nothing at all. */
export const idle: B = () => [];

/** Random flailing: drags anywhere. Checks the sim never throws or hangs. */
export const chaos: B = (_s, rng, tick) => {
  if (tick % 7 !== 0) return [];
  const a = { x: rng.range(0, 180), y: rng.range(0, 288) };
  const b = { x: rng.range(0, 180), y: rng.range(0, 288) };
  return [{ t: 'down', ...a }, { t: 'move', ...b }, { t: 'up', ...b }];
};

export const bots = { win, fail, idle, chaos };
