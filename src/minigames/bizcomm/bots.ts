/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag. Human-paced: the
 * win bot drags at about 5 px per step.
 */
import type { Bot } from '../../sim/minigame';
import { BIN, END_Y, SPAWN_Y, heldSheet, type BizcommInput, type BizcommState } from './sim';

type B = Bot<BizcommState, BizcommInput>;
const BIN_C = { x: BIN.x + BIN.w / 2, y: BIN.y + BIN.h / 2 };
const STEP = 5;

function toward(s: Readonly<BizcommState>, p: { x: number; y: number }): BizcommInput[] {
  const dx = p.x - s.ptr.x;
  const dy = p.y - s.ptr.y;
  const d = Math.hypot(dx, dy);
  if (d <= STEP) return [{ t: 'move', x: p.x, y: p.y }];
  return [{ t: 'move', x: s.ptr.x + (dx / d) * STEP, y: s.ptr.y + (dy / d) * STEP }];
}

/** Plays well: bins red sheets while the Chair reads; never grabs late in a read. */
export const win: B = (s, _rng, tick) => {
  if (heldSheet(s)) {
    if (Math.hypot(s.ptr.x - BIN_C.x, s.ptr.y - BIN_C.y) >= 1) return toward(s, BIN_C);
    return [{ t: 'up', ...BIN_C }];
  }
  if (s.ptr.down) return [{ t: 'up', x: s.ptr.x, y: s.ptr.y }];
  if (tick % 6 !== 0 || s.chair !== 'read' || (s.start >= 0 && s.chairTicks < 30)) return [];
  const first = s.sheets.filter((x) => x.kind === 'theirs').sort((a, b) => a.y - b.y)[0];
  return first ? [{ t: 'down', x: first.x, y: first.y }] : [];
};

/** Generic careful player: drags at `step` px per step, grabs the front sheet once it has come `wait` px up the lane, never in the last `margin` ticks of a read. */
function player(step: number, wait: number, margin: number, every: number): B {
  return (s, _rng, tick) => {
    if (heldSheet(s)) {
      const d = Math.hypot(s.ptr.x - BIN_C.x, s.ptr.y - BIN_C.y);
      if (d >= 1) {
        const dx = BIN_C.x - s.ptr.x;
        const dy = BIN_C.y - s.ptr.y;
        return d <= step ? [{ t: 'move', ...BIN_C }] : [{ t: 'move', x: s.ptr.x + (dx / d) * step, y: s.ptr.y + (dy / d) * step }];
      }
      return [{ t: 'up', ...BIN_C }];
    }
    if (s.ptr.down) return [{ t: 'up', x: s.ptr.x, y: s.ptr.y }];
    if (tick % every !== 0 || s.chair !== 'read' || (s.start >= 0 && s.chairTicks < margin)) return [];
    const first = [...s.sheets].sort((a, b) => a.y - b.y)[0];
    if (!first) return [];
    const late = first.y < END_Y + 30;
    if (!late && first.y > SPAWN_Y - wait) return [];
    return [{ t: 'down', x: first.x, y: first.y }];
  };
}

/** A brisk, clean player: grabs a sheet as soon as it is safe and drags straight to the bin. Three stars. */
export const brisk: B = player(5, 0, 30, 6);
/** A leisurely, clean player: lets each sheet ride a while, drags slowly. Bins everything; two stars. */
export const leisurely: B = player(3, 22, 40, 10);
/** A careful first-timer: slower to react, cautious about the Chair. One or two stars. */
export const careful: B = player(3.5, 20, 50, 20);

/** Plays badly: grabs at sheets only while the Chair is looking up. Seen three times; lapses. */
export const fail: B = (s, _rng, tick) => {
  if (s.ptr.down) return [{ t: 'up', x: s.ptr.x, y: s.ptr.y }];
  if (tick % 20 !== 0 || s.chair !== 'look') return [];
  const any = s.sheets.find((x) => x.kind === 'theirs');
  return any ? [{ t: 'down', x: any.x, y: any.y }] : [];
};

/** Does nothing at all: the round lapses with 0. */
export const idle: B = () => [];

/** Random flailing (spam): presses, drags and releases anywhere. */
export const chaos: B = (s, rng, tick) => {
  if (tick % 3 !== 0) return [];
  const x = rng.range(-10, 190);
  const y = rng.range(-10, 300);
  const r = rng.next();
  if (r < 0.35) return [{ t: 'down', x, y }];
  if (r < 0.7) return [{ t: 'move', x, y }];
  return [{ t: 'up', x: s.ptr.x, y: s.ptr.y }];
};

export const bots = { win, brisk, leisurely, careful, fail, idle, chaos };
