/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag.
 *
 * `win` is an oracle (reads the Chair's timer, never mis-sorts): it proves every seed can be
 * cleared with no slips at a human drag speed. The `human` bots see only what a player sees, late:
 * the Chair's head (read / "!" / looking) after a reaction delay, each sheet's cross or tick after a
 * glance (sometimes misread, more often with a crowded belt), and they drag at a human speed.
 */
import type { Bot } from '../../sim/minigame';
import type { Rng } from '../../sim/rng';
import { STEP_HZ as STEP_HZ_BOT } from '../../sim/minigame';
import { BIN, END_Y, IN_FLIGHT_GRACE_SECONDS, TELL_SECOND_SECONDS, heldSheet, type BizcommInput, type BizcommState, type ChairPhase, type SheetKind } from './sim';

type B = Bot<BizcommState, BizcommInput>;
/** Learning within a round: extra wait (s) after each time seen; misread factor after each sorting slip. */
const LEARN_WAIT = 0.35;
const LEARN_LOOK = 0.5;
const BIN_C = { x: BIN.x + BIN.w / 2, y: BIN.y + BIN.h / 2 };

function dragTo(s: Readonly<BizcommState>, p: { x: number; y: number }, step: number): BizcommInput[] {
  const dx = p.x - s.ptr.x;
  const dy = p.y - s.ptr.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return [{ t: 'up', x: p.x, y: p.y }];
  if (d <= step) return [{ t: 'move', x: p.x, y: p.y }];
  return [{ t: 'move', x: s.ptr.x + (dx / d) * step, y: s.ptr.y + (dy / d) * step }];
}

/**
 * Oracle: knows every mark and the Chair's timer (and fake-outs). Bins the front red sheet whenever
 * the drag can land before the Chair looks (counting the shortest possible next tell and the grace).
 */
export const win: B = (s, _rng, tick) => {
  if (heldSheet(s)) return dragTo(s, BIN_C, 5);
  if (s.ptr.down) return [{ t: 'up', x: s.ptr.x, y: s.ptr.y }];
  if (tick % 2 !== 0 || s.chair === 'look') return [];
  const first = s.sheets.filter((x) => x.kind === 'theirs').sort((a, b) => a.y - b.y)[0];
  if (!first) return [];
  const need = Math.hypot(BIN_C.x - first.x, BIN_C.y - first.y) / 5 + 3;
  const grace = Math.round(IN_FLIGHT_GRACE_SECONDS * STEP_HZ_BOT * s.k);
  const until = s.chair === 'read' ? s.chairTicks + Math.round(TELL_SECOND_SECONDS * STEP_HZ_BOT * s.k) : s.fake ? 999 : s.chairTicks;
  return until + grace >= need ? [{ t: 'down', x: first.x, y: first.y }] : [];
};

export interface HumanOpts {
  /** Reaction to a change of the Chair's head, s (mean, +-30 %). */
  react: number;
  /** Glance needed to read a new sheet's mark, s. */
  glance: number;
  /** Chance of misreading one of ours as theirs (binning it), and theirs as ours (leaving it). */
  misOurs: number;
  misTheirs: number;
  /** Drag speed, stage px per step. */
  step: number;
  /** Pause after each drop before the next grab, s. */
  rest: number;
  /** Extra wait after the head drops before grabbing again, s. */
  caution: number;
  /** Reaction multiplier while dragging (eyes on the sheet, not the Chair). */
  busy: number;
  /** Autopilot: the misread chance for ours grows by this share per red binned in a row (to 3x). */
  habit: number;
  /** Grabs during the "!" anyway when a red is this close (px) to the Chair (0: never). */
  greed: number;
  /** If the "!" is noticed mid-drag with more than this share of the way left, drop the sheet back. */
  bail: number;
}

/** A player who sees the game late and imperfectly (see the file comment). */
export function human(o: HumanOpts): B {
  let seenPhase: ChairPhase = 'read';
  let lastPhase: ChairPhase = 'read';
  /** Changes of the head not yet noticed: [phase, tick noticed] (each noticed in order). */
  let queue: [ChairPhase, number][] = [];
  let readyAt = 0;
  let dragFrom = 0;
  let bailing = false;
  /** Grabbed during the "!" on purpose: rush it, never bail. */
  let committed = false;
  /** Reds binned since the last of ours went by (or was binned). */
  let streak = 0;
  let lastBinned = 0;
  let lastOurs = 0;
  const belief = new Map<number, { kind: SheetKind; at: number }>();
  const jit = (rng: Rng, v: number): number => Math.round(v * STEP_HZ_BOT * rng.range(0.7, 1.3));
  return (s, rng, tick) => {
    if (tick === 0) {
      seenPhase = lastPhase = 'read';
      queue = [];
      streak = lastBinned = lastOurs = 0;
      readyAt = 0;
      bailing = false;
      belief.clear();
    }
    // The head: each change is noticed after a reaction delay (slower while dragging), in order.
    if (s.chair !== lastPhase) {
      lastPhase = s.chair;
      const prev = queue.length ? (queue[queue.length - 1] as [ChairPhase, number])[1] : tick;
      queue.push([s.chair, Math.max(prev, tick + jit(rng, o.react * (s.held ? o.busy : 1)))]);
    }
    while (queue.length && (queue[0] as [ChairPhase, number])[1] <= tick) {
      const ph = (queue.shift() as [ChairPhase, number])[0];
      // Once seen, a player waits longer after the head drops (they have learnt about double looks).
      if (seenPhase !== 'read' && ph === 'read') readyAt = Math.max(readyAt, tick + jit(rng, o.caution + LEARN_WAIT * s.seen));
      seenPhase = ph;
    }
    if (s.binned > lastBinned) streak += s.binned - lastBinned;
    if (s.tabled + s.wrong > lastOurs) streak = 0;
    lastBinned = s.binned;
    lastOurs = s.tabled + s.wrong;
    // Sheets: each read once, after a glance; misreads more likely with a crowded belt.
    for (const sh of s.sheets) {
      if (belief.has(sh.id)) continue;
      const crowd = s.sheets.length >= 3 ? 1.5 : 1;
      // Each "Ours! Slip" or "Missed" makes the player look harder at the marks.
      // A run of reds puts the hand on autopilot: the next tick is easier to fling.
      const auto = sh.kind === 'ours' ? Math.min(3, 1 + o.habit * streak) : 1;
      const mis = (sh.kind === 'ours' ? o.misOurs : o.misTheirs) * auto * LEARN_LOOK ** (s.wrong + s.through);
      // A forked stream per sheet: the misread draw does not line up across seeds.
      const r = rng.fork(`sheet-${sh.id}`);
      const kind: SheetKind = r.chance(mis * crowd) ? (sh.kind === 'ours' ? 'theirs' : 'ours') : sh.kind;
      belief.set(sh.id, { kind, at: tick + jit(r, o.glance) });
    }
    const held = heldSheet(s);
    if (held) {
      if (bailing) return [{ t: 'up', x: s.ptr.x, y: s.ptr.y }];
      if (seenPhase !== 'read') {
        const left = Math.hypot(BIN_C.x - s.ptr.x, BIN_C.y - s.ptr.y) / Math.max(1, dragFrom);
        if (left > o.bail && !committed) {
          // Back to the lane: let go where it is (inside the table, so it goes back).
          bailing = true;
          return [{ t: 'up', x: s.ptr.x, y: Math.min(s.ptr.y, BIN.y - 12) }];
        }
        return dragTo(s, BIN_C, o.step * 1.3); // rush it in
      }
      const r = dragTo(s, BIN_C, o.step);
      if (r[0]?.t === 'up') readyAt = tick + jit(rng, o.rest);
      return r;
    }
    bailing = false;
    if (s.ptr.down) return [{ t: 'up', x: s.ptr.x, y: s.ptr.y }];
    if (seenPhase === 'look' || tick < readyAt) return [];
    const target = s.sheets
      .filter((x) => {
        const b = belief.get(x.id);
        return b && b.kind === 'theirs' && tick >= b.at && x.y > END_Y + 4;
      })
      .sort((a, b) => a.y - b.y)[0];
    if (!target) return [];
    // During the "!" only a greedy player grabs, and only to save a sheet about to reach the Chair.
    if (seenPhase === 'tell' && !(o.greed > 0 && target.y - END_Y < o.greed)) return [];
    committed = seenPhase === 'tell';
    const ax = target.x + rng.range(-4, 4);
    const ay = target.y + rng.range(-4, 4);
    dragFrom = Math.hypot(BIN_C.x - ax, BIN_C.y - ay);
    return [{ t: 'down', x: ax, y: ay }];
  };
}

/** Expert: quick to react, rarely misreads, fast clean drags. Three stars on most seeds. */
export const expert: B = human({ react: 0.28, glance: 0.25, misOurs: 0.005, misTheirs: 0.003, step: 6, rest: 0.15, caution: 0.05, busy: 1.2, habit: 0.05, greed: 30, bail: 0.5 });
/** A first try: human reaction, sometimes flings a ticked sheet, slower drags. Mostly one or two stars. */
export const firstTry: B = human({ react: 0.42, glance: 0.4, misOurs: 0.1, misTheirs: 0.04, step: 4, rest: 0.25, caution: 0.15, busy: 1.5, habit: 0.25, greed: 30, bail: 0.55 });
/** Careful: reads each sheet slowly, waits after every look; few wrong bins, but the belt runs away. */
export const careful: B = human({ react: 0.45, glance: 0.6, misOurs: 0.02, misTheirs: 0.01, step: 3.5, rest: 0.35, caution: 0.45, busy: 1.5, habit: 0.1, greed: 0, bail: 0.6 });

/** Plays badly: grabs at sheets only while the Chair is looking up. Seen three times; lapses. */
export const fail: B = (s, _rng, tick) => {
  if (s.ptr.down) return [{ t: 'up', x: s.ptr.x, y: s.ptr.y }];
  if (tick % 20 !== 0 || s.chair !== 'look') return [];
  const any = s.sheets[0];
  return any ? [{ t: 'down', x: any.x, y: any.y }] : [];
};

/** Bins everything it sees, looking at nothing: the fling-it-all player. */
export const fling: B = (s, _rng, tick) => {
  if (heldSheet(s)) return dragTo(s, BIN_C, 5);
  if (s.ptr.down) return [{ t: 'up', x: s.ptr.x, y: s.ptr.y }];
  if (tick % 6 !== 0 || s.chair !== 'read') return [];
  const first = [...s.sheets].sort((a, b) => a.y - b.y)[0];
  return first ? [{ t: 'down', x: first.x, y: first.y }] : [];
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

export const bots = { win, expert, firstTry, careful, fling, fail, idle, chaos };
