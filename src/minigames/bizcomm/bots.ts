/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag. Human-paced: the
 * win bot drags at about 5 px per step.
 */
import type { Bot } from '../../sim/minigame';
import { BIN, heldSheet, type BizcommInput, type BizcommState } from './sim';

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

export const bots = { win, fail, idle, chaos };
