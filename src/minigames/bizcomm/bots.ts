/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag. Human-paced: the
 * win bot drags at about 6 px per step and waits (holding the sheet) while the Chair is looking.
 */
import type { Bot } from '../../sim/minigame';
import { END_Y, LANE_X, TARGETS, heldSheet, resolveMethod, type BizcommInput, type BizcommState, type Rect } from './sim';

type B = Bot<BizcommState, BizcommInput>;
const centre = (r: Rect): { x: number; y: number } => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
/** A tear spot: off the table, away from every target. */
export const TEAR_SPOT = { x: 160, y: 150 };
const STEP = 6;

/** Best place to drop right now. */
function bestTarget(s: Readonly<BizcommState>, page: boolean): { x: number; y: number } {
  return resolveMethod(s, 'eat', page).method === 'eat' ? centre(TARGETS.eat) : TEAR_SPOT;
}

function toward(s: Readonly<BizcommState>, p: { x: number; y: number }): BizcommInput[] {
  const dx = p.x - s.ptr.x;
  const dy = p.y - s.ptr.y;
  const d = Math.hypot(dx, dy);
  if (d <= STEP) return [{ t: 'move', x: p.x, y: p.y }];
  return [{ t: 'move', x: s.ptr.x + (dx / d) * STEP, y: s.ptr.y + (dy / d) * STEP }];
}

/** Plays well: eats first, then sits, then shreds; never acts while watched; lets ours through. */
export const win: B = (s, _rng, tick) => {
  const sh = heldSheet(s);
  if (sh) {
    if (sh.kind === 'ours') {
      const back = { x: LANE_X, y: 200 };
      return Math.hypot(s.ptr.x - back.x, s.ptr.y - back.y) < 2 ? [{ t: 'up', ...back }] : toward(s, back);
    }
    const p = bestTarget(s, sh.kind === 'page');
    const at = Math.hypot(s.ptr.x - p.x, s.ptr.y - p.y) < 1;
    if (!at) return toward(s, p);
    const safe = s.chair === 'read' && s.chairTicks > 4;
    return safe ? [{ t: 'up', x: p.x, y: p.y }] : [];
  }
  if (tick % 4 !== 0) return [];
  const hostile = s.sheets.filter((x) => (x.kind === 'theirs' || x.kind === 'bloc' || x.kind === 'page') && !x.held).sort((a, b) => a.y - b.y);
  const first = hostile[0];
  if (!first) return [];
  const urgent = first.y < END_Y + 45;
  if (!urgent && !(s.chair === 'read' && s.chairTicks > 30)) return [];
  return [{ t: 'down', x: first.x, y: first.y }];
};

/** Plays badly: grabs whatever is nearest and eats it right when the Chair looks. Ruled out of order. */
export const fail: B = (s) => {
  const sh = heldSheet(s);
  const eat = centre(TARGETS.eat);
  if (sh) return [{ t: 'up', x: eat.x, y: eat.y }];
  if (s.chair !== 'look') return [];
  const any = s.sheets.find((x) => x.kind !== 'ours');
  return any ? [{ t: 'down', x: any.x, y: any.y }] : [];
};

/** Does nothing at all: the round lapses. */
export const idle: B = () => [];

/** Random flailing: presses, drags and releases anywhere. Checks the sim never throws or hangs. */
export const chaos: B = (s, rng, tick) => {
  if (tick % 3 !== 0) return [];
  const x = rng.range(-10, 190);
  const y = rng.range(-10, 300);
  const r = rng.next();
  if (r < 0.35) return [{ t: 'down', x, y }];
  if (r < 0.7) return [{ t: 'move', x, y }];
  return [{ t: 'up', x: s.ptr.x, y: s.ptr.y }];
};

export const bots = { win, fail, idle, chaos };
