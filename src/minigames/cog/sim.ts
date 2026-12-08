/**
 * M1 Cog the motions. Pure and deterministic: no DOM, no three.js.
 *
 * One verb: drag. Three delegates sit at the Library cog table, each holding up the motion they
 * want. The photocopier spits sheets into a tray of three. Drag a wanted sheet into the cog; when
 * all three are in, everyone signs and the next cog sits down. Unwanted sheets get recycled on
 * their own.
 *
 * Only procedural motions (COG_MOTION_POOL) are ever shown by title (DECISIONS.md).
 * Coordinates are stage pixels (STAGE_W x STAGE_H, origin top-left).
 */
import type { FactionId, MomentKey } from '../../sim/ids';
import { FACTION_IDS } from '../../sim/ids';
import {
  STEP_HZ,
  gradeFor,
  roundTicks,
  type HudState,
  type MinigameContext,
  type MinigameResult,
  type MinigameSim,
} from '../../sim/minigame';
import { inRect, type Pt, type Rect } from '../../sim/geom';
import type { Rng } from '../../sim/rng';
import { COG_LINES, COG_MOTION_POOL, MINIGAMES } from '../../data/content/minigames';

// ---------------------------------------------------------------- inputs

/** The view forwards finger down/move/up in stage coordinates. */
export type CogInput =
  | { t: 'down'; x: number; y: number }
  | { t: 'move'; x: number; y: number }
  | { t: 'up'; x: number; y: number };

// ---------------------------------------------------------------- content

/**
 * Motions that fit on a sheet: two short words at most, each short enough for a 52 px sheet.
 * Nothing about orange juice (owner feedback).
 */
export const COG_MOTIONS = COG_MOTION_POOL.filter(
  (m) => !/orange|juice/i.test(m.title) && m.short.split(' ').length <= 2 && m.short.split(' ').every((w) => w.length <= 8),
).map((m) => ({ id: m.id, short: m.short }));

/** Number of distinct tab colours the view knows (see view.ts TAB). */
export const COLOURS = 7;

// ---------------------------------------------------------------- tuning

/** Backstop only: a round normally ends when the third cog is signed (guide 0a rule 9). */
export const ROUND_SECONDS = 45;
/** Cogs to sign; the round ends the moment the last one is signed. The counter shows this. */
export const GOAL = 3;
/** The next three delegates are seated this soon after a signing. */
export const SIGN_TICKS = 48;
/** The closing beat after the last cog: everyone signs, one cheer, then the result card. */
export const FINAL_TICKS = 84;
/** A clean round: all three cogs, at most this many wrong sheets, within this many seconds. */
export const CLEAN_WRONG = 2;
export const CLEAN_SECONDS = 40;
/** Every sheet (wanted or decoy) lives the same time, so the life bar is no tell. */
const SHEET_LIFE = 7 * STEP_HZ;
const SHEET_LIFE_FIRST = 10 * STEP_HZ;
/** An emptied slot refills in place after this delay. */
const REFILL_TICKS = 24;
const EXIT_TICKS = 14;

export const PTS = { drop: 20, cog: 40, wrong: -10 } as const;

/** Layout (stage px). Exported so the view draws exactly what the sim hit-tests. */
export const LAYOUT = {
  /** The cog on the table: drop anywhere within `dropR`. */
  cog: { x: 90, y: 140, r: 30, dropR: 44 },
  /** The three delegates' placards (not interactive). */
  placards: [
    { x: 2, y: 18, w: 54, h: 28 },
    { x: 63, y: 18, w: 54, h: 28 },
    { x: 124, y: 18, w: 54, h: 28 },
  ] as Rect[],
  /** The pinned one-line guide at the top of the stage. */
  guide: { x: 0, y: 0, w: 180, h: 15 } as Rect,
  /** Delegate stand points (stage px, feet line) for the 3D scene to aim at. */
  seats: [30, 90, 150],
  /** The copier tray: three sheet slots. */
  tray: [
    { x: 3, y: 196, w: 54, h: 54 },
    { x: 63, y: 196, w: 54, h: 54 },
    { x: 123, y: 196, w: 54, h: 54 },
  ] as Rect[],
  /** Popups land here: over the front of the table, clear of faces and tags. */
  pop: { y: 188 },
  /** Lift the dragged sheet above the thumb. */
  liftY: 14,
};

// ---------------------------------------------------------------- state

export interface Sheet {
  id: number;
  /** Index into COG_MOTIONS. */
  motion: number;
  colour: number;
  /** Ticks alive. */
  age: number;
  life: number;
  /** A photocopied twin of another sheet. */
  dup: boolean;
}

export interface Seat {
  faction: FactionId;
  motion: number;
  colour: number;
  filled: boolean;
  /** Tick this delegate wandered off and came back holding a new motion (cog 3's gag), or -1. */
  flipTick: number;
  /** Tick the sheet went in (for the view's hop). */
  filledTick: number;
}

/** A sheet leaving the tray (recycled, merged or dropped in): drawn briefly by the view. */
export interface Ghost {
  sheet: Sheet;
  x: number;
  y: number;
  kind: 'recycle' | 'cog' | 'clear';
  tick: number;
}

export type Phase = 'play' | 'signing' | 'done';

export interface CogState {
  faction: FactionId;
  seed: number;
  phase: Phase;
  tick: number;
  phaseTick: number;
  limitTicks: number;
  rng: { s: number };
  nextId: number;
  tray: (Sheet | null)[];
  seats: Seat[];
  /** Cogs signed so far. */
  cogs: number;
  /** The wanderer has already changed their motion on this cog. */
  flipped: boolean;
  /** Per slot: tick at which an empty slot is dealt again (-1 = not scheduled). */
  refillAt: number[];
  grab: { slot: number; x: number; y: number; x0: number; y0: number; dx: number; dy: number } | null;
  ptr: { x: number; y: number };
  score: number;
  correct: number;
  wrong: number;
  forged: number;
  lastActionTick: number;
  /** Tick of the last correct drop (the ghost hand returns 4 s after it). */
  lastGoodTick: number;
  /** A finger is on the glass: nothing in the tray moves, spawns or expires. */
  fingerDown: boolean;
  /** One colour per motion for the whole round (index = motion). */
  motionColour: number[];
  /** Last nudge (tap, stray drop or wrong sheet): the view wiggles that card; `bad` adds a red X. */
  nudge: { slot: number; tick: number; bad: boolean };
  ghosts: Ghost[];
  moments: MomentKey[];
  quipIx: number;
}

// ---------------------------------------------------------------- rng (state-held, so the round is fully replayable)

/** mulberry32 on a number kept in state. */
function rnd(s: CogState): number {
  s.rng.s = (s.rng.s + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng.s ^ (s.rng.s >>> 15), 1 | s.rng.s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rint = (s: CogState, lo: number, hi: number): number => lo + Math.floor(rnd(s) * (hi - lo + 1));
function shuffle<T>(s: CogState, a: readonly T[]): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rint(s, 0, i);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

// ---------------------------------------------------------------- set-up

function seatCog(s: CogState): void {
  // The same three delegates stay in their seats all round; only their (completed) signs change.
  let factions = s.seats.map((st) => st.faction);
  if (factions.length !== 3) {
    factions = shuffle(s, FACTION_IDS).slice(0, 3);
    // Faction flavour (Left): one of the signatures is always your own splinter's.
    if (s.faction === 'left' && !factions.includes('left')) factions[rint(s, 0, 2)] = 'left';
  }
  // New motions: not the ones just signed, and not a sheet still waiting in the tray.
  const used = new Set([...s.seats.map((st) => st.motion), ...s.tray.filter((x): x is Sheet => x !== null).map((t) => t.motion)]);
  const motions: number[] = [];
  for (const m of shuffle(s, COG_MOTIONS.map((_, i) => i))) {
    if (used.has(m)) continue;
    if (motions.length < 3 && !motions.some((x) => s.motionColour[x] === s.motionColour[m])) motions.push(m);
  }
  const colours = motions.map((m) => s.motionColour[m] as number);
  s.seats = factions.map((faction, i) => ({
    faction,
    motion: motions[i] as number,
    colour: colours[i] as number,
    filled: false,
    flipTick: -1,
    filledTick: -1000,
  }));
}

export function initCog(ctx: MinigameContext): CogState {
  const rng: Rng = ctx.rng;
  const s: CogState = {
    faction: ctx.faction,
    seed: ctx.seed,
    phase: 'play',
    tick: 0,
    phaseTick: 0,
    limitTicks: roundTicks(ROUND_SECONDS, ctx.extraTime),
    rng: { s: rng.int(1, 0x7fffffff) },
    nextId: 1,
    tray: [null, null, null],
    seats: [],
    cogs: 0,
    flipped: false,
    refillAt: [-1, -1, -1],
    grab: null,
    ptr: { x: 90, y: 200 },
    score: 0,
    correct: 0,
    wrong: 0,
    forged: 0,
    lastActionTick: 0,
    lastGoodTick: 0,
    fingerDown: false,
    motionColour: [],
    nudge: { slot: -1, tick: -1000, bad: false },
    ghosts: [],
    moments: [],
    quipIx: rng.int(0, 999),
  };
  s.motionColour = COG_MOTIONS.map((_, i) => i % COLOURS);
  s.motionColour = shuffle(s, s.motionColour);
  seatCog(s);
  return s;
}

// ---------------------------------------------------------------- helpers

export const timeLeftTicks = (s: Readonly<CogState>): number => Math.max(0, s.limitTicks - s.tick);

/** Seat index that still wants this motion, or -1. */
export function seatFor(s: Readonly<CogState>, motion: number): number {
  return s.seats.findIndex((st) => st.motion === motion && !st.filled);
}
export const wanted = (s: Readonly<CogState>, sh: Sheet): boolean => seatFor(s, sh.motion) >= 0;

/** The words on delegate i's sign. The view draws exactly this, so sign and want can never differ. */
export function signText(s: Readonly<CogState>, i: number): string {
  const st = s.seats[i];
  return st ? (COG_MOTIONS[st.motion] as { short: string }).short : '';
}

export const inCog = (p: Pt): boolean => Math.hypot(p.x - LAYOUT.cog.x, p.y - LAYOUT.cog.y) <= LAYOUT.cog.dropR;

/** Tray slot whose sheet is under p (ignoring `except`), or -1. */
export function slotAt(s: Readonly<CogState>, p: Pt, except = -1): number {
  for (let i = 0; i < 3; i++) {
    if (i === except || !s.tray[i]) continue;
    const r = LAYOUT.tray[i] as Rect;
    if (inRect(p, { x: r.x - 3, y: r.y - 3, w: r.w + 6, h: r.h + 6 })) return i;
  }
  return -1;
}

function moment(s: CogState, ctx: MinigameContext, slug: string): void {
  const key = `cog:${slug}` as MomentKey;
  if (!s.moments.includes(key)) {
    s.moments.push(key);
    ctx.fx('moment', { key });
  }
}

function addScore(s: CogState, n: number): void {
  s.score = Math.max(0, s.score + n);
}

function ghost(s: CogState, sh: Sheet, slot: number, kind: Ghost['kind'], at?: Pt): void {
  const r = LAYOUT.tray[slot] as Rect;
  s.ghosts.push({ sheet: sh, x: at ? at.x - r.w / 2 : r.x, y: at ? at.y - r.h / 2 : r.y, kind, tick: s.tick });
}

// ---------------------------------------------------------------- the copier

/**
 * How many tray sheets should be wanted right now: two of three on the first cog (gentle start),
 * one of three after that, never more than the seats still waiting.
 */
function wantTarget(s: Readonly<CogState>): number {
  const open = s.seats.filter((st) => !st.filled).length;
  return Math.min(s.cogs === 0 ? 2 : 1, open);
}

/** A motion an unfilled seat wants that is not already in the tray, or -1. */
function pickWanted(s: CogState): number {
  const inTray = new Set(s.tray.filter((x): x is Sheet => x !== null).map((t) => t.motion));
  const open = s.seats.filter((st) => !st.filled && !inTray.has(st.motion));
  return open.length ? (open[rint(s, 0, open.length - 1)] as Seat).motion : -1;
}

/**
 * A convincing decoy: never a motion on the table. Half the time a near miss (same colour as a
 * motion someone is holding up, or the same first word); sometimes a photocopied twin of a decoy
 * already in the tray (merge it for a bonus).
 */
function pickDecoy(s: CogState): { motion: number; dup: boolean } {
  const tray = s.tray.filter((x): x is Sheet => x !== null);
  const taken = new Set([...s.seats.map((st) => st.motion), ...tray.map((t) => t.motion)]);
  const free = COG_MOTIONS.map((_, i) => i).filter((i) => !taken.has(i));
  const open = s.seats.filter((st) => !st.filled);
  const first = (m: number): string => ((COG_MOTIONS[m] as { short: string }).short.split(' ')[0] ?? '').toLowerCase();
  // Near misses are by wording only: colour is never a tell either way.
  const near = free.filter((i) => open.some((st) => first(i) === first(st.motion)));
  const pool = near.length > 0 && rnd(s) < 0.5 ? near : free;
  return { motion: pool[rint(s, 0, pool.length - 1)] as number, dup: false };
}

function deal(s: CogState, ctx: MinigameContext, slot: number, motion: number, dup: boolean): void {
  const old = s.tray[slot];
  if (old) ghost(s, old, slot, 'recycle');
  const isWanted = seatFor(s, motion) >= 0;
  s.tray[slot] = { id: s.nextId++, motion, colour: s.motionColour[motion] as number, age: 0, life: s.cogs === 0 ? SHEET_LIFE_FIRST : SHEET_LIFE, dup };
  s.refillAt[slot] = -1;
  ctx.fx('copier', { slot, wanted: isWanted });
}

/** Deal all three slots at once (new cog): the wanted sheets go to seeded-random slots. */
function dealAll(s: CogState, ctx: MinigameContext): void {
  const order = shuffle(s, [0, 1, 2]);
  const n = wantTarget(s);
  for (const k of order) s.tray[k] = null;
  order.forEach((k, i) => {
    const m = i < n ? pickWanted(s) : -1;
    if (m >= 0) deal(s, ctx, k, m, false);
    else {
      const d = pickDecoy(s);
      deal(s, ctx, k, d.motion, d.dup);
    }
  });
}

/**
 * Refill one empty slot. If the tray is short of wanted sheets, the wanted one goes to a random
 * slot among this one and the current decoys (a decoy there is swapped out), so the next sheet
 * dealt is not simply the right one.
 */
function refill(s: CogState, ctx: MinigameContext, slot: number): void {
  const have = s.tray.filter((x) => x !== null && wanted(s, x)).length;
  let need = wantTarget(s) - have;
  const candidates = [slot, ...[0, 1, 2].filter((k) => k !== slot && s.tray[k] && !wanted(s, s.tray[k] as Sheet) && s.grab?.slot !== k)];
  let empty = true;
  while (need > 0 && candidates.length > 0) {
    const m = pickWanted(s);
    if (m < 0) break;
    const k = candidates.splice(rint(s, 0, candidates.length - 1), 1)[0] as number;
    deal(s, ctx, k, m, false);
    if (k === slot) empty = false;
    need--;
  }
  if (empty) {
    const d = pickDecoy(s);
    deal(s, ctx, slot, d.motion, d.dup);
  }
}

// ---------------------------------------------------------------- input

function release(s: CogState, ctx: MinigameContext, p: Pt): void {
  const g = s.grab;
  if (!g) return;
  s.grab = null;
  const sh = s.tray[g.slot];
  if (!sh) return;
  s.lastActionTick = s.tick;
  const at = { x: p.x + g.dx, y: p.y + g.dy };
  const centre = { x: at.x + LAYOUT.tray[g.slot]!.w / 2, y: at.y + LAYOUT.tray[g.slot]!.h / 2 };
  // 2. into the cog, or onto the delegate who wants it (forgiving).
  const onSeat = p.y < LAYOUT.cog.y - LAYOUT.cog.r - 4 ? Math.min(2, Math.max(0, Math.floor(p.x / 60))) : -1;
  const seatHit = onSeat >= 0 && s.seats[onSeat]?.motion === sh.motion && !s.seats[onSeat]?.filled;
  // A quick flick counts too: a clear drag (32+ px, let go above the tray) that heads at the cog.
  // (A 20 px nudge used to count, so a card could go in without the player meaning it.)
  const fx0 = p.x - g.x0;
  const fy0 = p.y - g.y0;
  const tx = LAYOUT.cog.x - g.x0;
  const ty = LAYOUT.cog.y - g.y0;
  const flick = Math.hypot(fx0, fy0) >= 32 && p.y < (LAYOUT.tray[0] as Rect).y && (fx0 * tx + fy0 * ty) / (Math.hypot(fx0, fy0) * Math.hypot(tx, ty)) > 0.85;
  if (inCog(p) || inCog(centre) || seatHit || flick) {
    if (s.phase !== 'play') return; // signing: the sheet just goes back
    const seat = seatFor(s, sh.motion);
    if (seat >= 0) {
      const st = s.seats[seat] as Seat;
      st.filled = true;
      st.filledTick = s.tick;
      s.tray[g.slot] = null;
      ghost(s, sh, g.slot, 'cog', centre);
      const pts = PTS.drop;
      s.correct++;
      s.lastGoodTick = s.tick;
      addScore(s, pts);
      const last = s.seats.every((x) => x.filled);
      ctx.fx('good', { x: LAYOUT.cog.x, y: LAYOUT.pop.y, pts, seat, last });
      if (s.seats.every((x) => x.filled)) signCog(s, ctx);
      // Cog 3's gag: after the first sheet, one delegate wanders off and comes back with a new motion.
      else if (s.cogs === GOAL - 1 && !s.flipped) flip(s, ctx);
      return;
    }
    s.wrong++;
    addScore(s, PTS.wrong);
    s.nudge = { slot: g.slot, tick: s.tick, bad: true };
    const wr = LAYOUT.tray[g.slot] as Rect;
    ctx.fx('bad', { x: wr.x + wr.w / 2, y: wr.y - 4, why: 'Not wanted', pts: PTS.wrong });
    return;
  }
  // 3. a tap, or a drop anywhere else: it stays in its slot and wiggles.
  s.nudge = { slot: g.slot, tick: s.tick, bad: false };
  const r = LAYOUT.tray[g.slot] as Rect;
  ctx.fx('drop', { slot: g.slot, x: r.x + r.w / 2, y: r.y - 4 });
}

/** One waiting delegate changes their motion once (a new colour too), announced by one bubble. */
function flip(s: CogState, ctx: MinigameContext): void {
  s.flipped = true;
  const open = s.seats.map((st, i) => (st.filled ? -1 : i)).filter((i) => i >= 0);
  if (open.length === 0) return;
  const i = open[rint(s, 0, open.length - 1)] as number;
  const st = s.seats[i] as Seat;
  const inTray = new Set(s.tray.filter((x): x is Sheet => x !== null).map((t) => t.motion));
  const others = s.seats.filter((x) => x !== st);
  const pool = COG_MOTIONS.map((_, m) => m).filter(
    (m) => m !== st.motion && !inTray.has(m) && !others.some((x) => x.motion === m || x.colour === s.motionColour[m]),
  );
  if (pool.length === 0) return;
  st.motion = pool[rint(s, 0, pool.length - 1)] as number;
  st.colour = s.motionColour[st.motion] as number;
  st.flipTick = s.tick;
  ctx.fx('say', { text: 'New motion!', seat: i });
  // Keep one wanted sheet in reach: swap a decoy (not the one in hand) for the new motion.
  if (!s.tray.some((x) => x !== null && wanted(s, x))) {
    const decoys = [0, 1, 2].filter((k) => s.tray[k] && s.grab?.slot !== k);
    if (decoys.length) deal(s, ctx, decoys[rint(s, 0, decoys.length - 1)] as number, st.motion, false);
  }
}

function signCog(s: CogState, ctx: MinigameContext): void {
  s.cogs++;
  addScore(s, PTS.cog);
  s.phase = 'signing';
  s.phaseTick = 0;
  ctx.fx('score', { cogs: s.cogs, last: s.cogs >= GOAL });
  moment(s, ctx, 'signed-cog');
  if (s.seats.some((x) => x.flipTick >= 0)) {
    s.forged++;
    moment(s, ctx, 'forged-signature');
    ctx.fx('forged');
  }
  // The sheets still in the tray stay where they are (they read as random if reshuffled); the
  // emptied slot refills once the next cog's signs are up.
  if (s.grab) s.grab = null;
}

function handle(s: CogState, i: CogInput, ctx: MinigameContext): void {
  s.ptr = { x: i.x, y: i.y };
  if (i.t === 'down') {
    s.fingerDown = true;
    if (s.grab) return;
    const slot = slotAt(s, i);
    if (slot < 0) return;
    const r = LAYOUT.tray[slot] as Rect;
    s.grab = { slot, x: i.x, y: i.y, x0: i.x, y0: i.y, dx: r.x - i.x, dy: r.y - i.y - LAYOUT.liftY };
    s.lastActionTick = s.tick;
    ctx.fx('pickup', { slot });
  } else if (i.t === 'move') {
    if (s.grab) {
      s.grab.x = i.x;
      s.grab.y = i.y;
    }
  } else if (i.t === 'up') {
    s.fingerDown = false;
    release(s, ctx, i);
  }
}

// ---------------------------------------------------------------- step

export function stepCog(s: CogState, inputs: readonly CogInput[], ctx: MinigameContext): void {
  if (s.phase === 'done') return;
  if (s.tick === 0) ctx.fx('start');
  for (const i of inputs) handle(s, i, ctx);

  if (s.phase === 'signing') {
    if (s.cogs >= GOAL) {
      if (s.phaseTick >= FINAL_TICKS) {
        s.phase = 'done';
        ctx.fx('win');
      }
    } else if (s.phaseTick >= SIGN_TICKS) {
      s.phase = 'play';
      s.phaseTick = 0;
      seatCog(s);
      s.refillAt = [-1, -1, -1];
      for (let k = 0; k < 3; k++) if (!s.tray[k]) refill(s, ctx, k);
      ctx.fx('seat');
    }
  } else if (!s.fingerDown) {
    // Sheets age; when one runs out it goes to recycling and its slot is dealt again.
    for (let k = 0; k < 3; k++) {
      const sh = s.tray[k];
      if (!sh) continue;
      // Only decoys time out: a sheet a delegate is holding up never vanishes from under the player.
      if (wanted(s, sh)) continue;
      sh.age++;
      if (sh.age >= sh.life) {
        s.tray[k] = null;
        ghost(s, sh, k, 'recycle');
        ctx.fx('recycle', { slot: k });
      }
    }
    if (s.tray.every((x) => x === null) && s.refillAt.every((x) => x < 0)) dealAll(s, ctx);
    for (let k = 0; k < 3; k++) {
      if (s.tray[k]) continue;
      if (s.refillAt[k]! < 0) s.refillAt[k] = s.tick + REFILL_TICKS;
      else if (s.tick >= s.refillAt[k]!) refill(s, ctx, k);
    }
  }

  s.ghosts = s.ghosts.filter((g) => s.tick - g.tick < EXIT_TICKS + 6);
  if (s.phase === 'done') return;
  s.tick++;
  s.phaseTick++;
  const left = timeLeftTicks(s);
  if (left > 0 && left <= 5 * STEP_HZ && left % STEP_HZ === 0) ctx.fx('tick');
  if (left <= 0) {
    s.phase = 'done';
    s.grab = null;
    ctx.fx(s.cogs >= GRADE_COGS[0] ? 'win' : 'lose');
  }
}

// ---------------------------------------------------------------- result

/** Cogs for Carried on amendment / Carried / Carried unanimously (the last also needs a clean round). */
export const GRADE_COGS: readonly [number, number, number] = [2, GOAL, GOAL];

/** All three cogs, few mistakes and quick. */
export const cleanRound = (s: Readonly<CogState>): boolean =>
  s.cogs >= GOAL && s.wrong <= CLEAN_WRONG && s.tick <= CLEAN_SECONDS * STEP_HZ;

export function resultCog(s: Readonly<CogState>): MinigameResult {
  const score = Math.max(0, Math.round(s.score));
  const copy = MINIGAMES.cog;
  const stats = [
    { label: 'Cogs signed', value: String(s.cogs) },
    { label: 'Wrong sheets', value: String(s.wrong) },
  ];
  const base = { score, stats, moments: [...s.moments] };
  if (s.cogs < GRADE_COGS[0]) {
    const quip = s.wrong > 0 ? copy.lose[2] : COG_LINES.bell;
    return { ...base, grade: 'lapsed', quip };
  }
  // The counter is honest: 2 cogs carry on amendment, 3 carry, 3 clean and quick is unanimous.
  const g = gradeFor(s.cogs, GRADE_COGS);
  const grade = g === 'unanimous' && !cleanRound(s) ? 'carried' : g;
  if (grade === 'amended') {
    const pool = [copy.lose[0], copy.lose[1], copy.lose[3], copy.lose[7]];
    const quip = pool[s.quipIx % pool.length] as string;
    return s.wrong >= 4 ? { ...base, grade, gradeLabel: copy.jokeGrade, quip } : { ...base, grade, quip };
  }
  let quip: string;
  if (s.forged > 0 && s.quipIx % 3 === 1) quip = copy.win[1];
  else {
    const pool = [copy.win[0], copy.win[3], copy.win[5], copy.win[6], copy.win[7]];
    quip = pool[s.quipIx % pool.length] as string;
  }
  return { ...base, grade, quip };
}

export function hudCog(s: Readonly<CogState>): HudState {
  // Calm: the pinned line is the instruction and the cog's 0/3 is the one counter.
  return { timeLeft: timeLeftTicks(s) / STEP_HZ, score: null };
}

export const cogSim: MinigameSim<CogState, CogInput> = {
  init: initCog,
  step: stepCog,
  hud: hudCog,
  done: (s) => s.phase === 'done',
  result: resultCog,
};
