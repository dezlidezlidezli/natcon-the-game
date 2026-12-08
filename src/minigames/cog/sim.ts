/**
 * M1 Cog the motions. Pure and deterministic: no DOM, no three.js.
 *
 * One verb: drag. Three delegates sit at the Library cog table, each holding up the motion they
 * want. The photocopier spits sheets into a tray of three. Drag a wanted sheet into the cog; when
 * all three are in, everyone signs and the next cog sits down. Unwanted sheets get recycled on
 * their own. Drop a sheet on its photocopied twin to merge the duplicate.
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

export const ROUND_SECONDS = 75;
/** Cogs to sign for the top grade; the goal counter shows this. */
export const GOAL = 8;
export const EASY_SECONDS = 10;
export const SIGN_TICKS = 66;
const SHEET_LIFE = 9 * STEP_HZ;
const SHEET_LIFE_EASY = 14 * STEP_HZ;
const SPAWN_TICKS = 96;
const SPAWN_TICKS_EASY = 110;
const REFILL_TICKS = 40;
const EXIT_TICKS = 14;
const WANTED_WAIT = 50;

export const PTS = { drop: 10, combo: 5, comboMax: 4, cog: 40, merge: 20, wrong: -10 } as const;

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
    { x: 3, y: 206, w: 54, h: 54 },
    { x: 63, y: 206, w: 54, h: 54 },
    { x: 123, y: 206, w: 54, h: 54 },
  ] as Rect[],
  /** Popups land here: over the front of the table, clear of faces and tags. */
  pop: { y: 192 },
  /** Sheets appear from the copier at the right edge. */
  copier: { x: 176, y: 214 },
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
  /** Wandered off to the urn (gets forged at signing). */
  away: boolean;
  /** Tick the sheet went in (for the view's hop). */
  filledTick: number;
}

/** A sheet leaving the tray (recycled, merged or dropped in): drawn briefly by the view. */
export interface Ghost {
  sheet: Sheet;
  x: number;
  y: number;
  kind: 'recycle' | 'merge' | 'cog' | 'clear';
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
  /** Which cog (0-based) has a wanderer, or -1. */
  wanderCog: number;
  spawnIn: number;
  grab: { slot: number; x: number; y: number; dx: number; dy: number } | null;
  ptr: { x: number; y: number };
  score: number;
  combo: number;
  bestCombo: number;
  correct: number;
  wrong: number;
  merges: number;
  forged: number;
  lastActionTick: number;
  /** Tick of the last correct drop (the ghost hand returns 4 s after it). */
  lastGoodTick: number;
  /** A finger is on the glass: nothing in the tray moves, spawns or expires. */
  fingerDown: boolean;
  /** Tick since when no wanted sheet has been in the tray (-1 while one is). */
  noWantedSince: number;
  /** One colour per motion for the whole round (index = motion). */
  motionColour: number[];
  /** Last nudge (tap or stray drop): the view wiggles that card. */
  nudge: { slot: number; tick: number };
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
  const factions = shuffle(s, FACTION_IDS).slice(0, 3);
  // Faction flavour (Left): one of the signatures is always your own splinter's.
  if (s.faction === 'left' && !factions.includes('left')) factions[rint(s, 0, 2)] = 'left';
  const motions: number[] = [];
  for (const m of shuffle(s, COG_MOTIONS.map((_, i) => i))) {
    if (motions.length < 3 && !motions.some((x) => s.motionColour[x] === s.motionColour[m])) motions.push(m);
  }
  const colours = motions.map((m) => s.motionColour[m] as number);
  s.seats = factions.map((faction, i) => ({
    faction,
    motion: motions[i] as number,
    colour: colours[i] as number,
    filled: false,
    away: false,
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
    wanderCog: rng.int(1, 3),
    spawnIn: 20,
    grab: null,
    ptr: { x: 90, y: 200 },
    score: 0,
    combo: 0,
    bestCombo: 0,
    correct: 0,
    wrong: 0,
    merges: 0,
    forged: 0,
    lastActionTick: 0,
    lastGoodTick: 0,
    fingerDown: false,
    noWantedSince: -1,
    motionColour: [],
    nudge: { slot: -1, tick: -1000 },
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
const easy = (s: Readonly<CogState>): boolean => s.tick < EASY_SECONDS * STEP_HZ;

/** Seat index that still wants this motion, or -1. */
export function seatFor(s: Readonly<CogState>, motion: number): number {
  return s.seats.findIndex((st) => st.motion === motion && !st.filled);
}
export const wanted = (s: Readonly<CogState>, sh: Sheet): boolean => seatFor(s, sh.motion) >= 0;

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

function spawn(s: CogState, ctx: MinigameContext, slot = -1): void {
  const free = slot >= 0 ? slot : s.tray.findIndex((x) => x === null);
  if (free < 0) return;
  const inTray = s.tray.filter((x): x is Sheet => x !== null);
  const missing = s.seats.filter((st) => !st.filled && !inTray.some((t) => t.motion === st.motion));
  let motion: number;
  let dup = false;
  const hasDup = inTray.some((t) => t.dup);
  const r = rnd(s);
  const anyWanted = inTray.some((t) => seatFor(s, t.motion) >= 0);
  if (missing.length > 0 && (easy(s) || r < 0.55 || !anyWanted || slot >= 0)) {
    motion = (missing[rint(s, 0, missing.length - 1)] as Seat).motion;
  } else if (!easy(s) && !hasDup && inTray.length > 0 && r < 0.63) {
    // Paper jam: the copier does a second copy of something already in the tray.
    motion = (inTray[rint(s, 0, inTray.length - 1)] as Sheet).motion;
    dup = true;
  } else {
    const taken = new Set([...s.seats.map((st) => st.motion), ...inTray.map((t) => t.motion)]);
    const seatCols = new Set(s.seats.map((st) => st.colour));
    let pool = COG_MOTIONS.map((_, i) => i).filter((i) => !taken.has(i) && !seatCols.has(s.motionColour[i] as number));
    if (!pool.length) pool = COG_MOTIONS.map((_, i) => i).filter((i) => !taken.has(i));
    motion = pool[rint(s, 0, pool.length - 1)] as number;
  }
  const colour = s.motionColour[motion] as number;
  s.tray[free] = { id: s.nextId++, motion, colour, age: 0, life: easy(s) ? SHEET_LIFE_EASY : SHEET_LIFE, dup };
  ctx.fx('copier', { slot: free });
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
  // 1. onto its twin: merge the duplicate.
  const over = slotAt(s, p, g.slot);
  const overC = over < 0 ? slotAt(s, centre, g.slot) : over;
  const twin = overC >= 0 ? s.tray[overC] : null;
  if (twin && twin.motion === sh.motion) {
    s.tray[g.slot] = null;
    ghost(s, sh, g.slot, 'merge', centre);
    twin.age = 0;
    s.merges++;
    addScore(s, PTS.merge);
    ctx.fx('good', { x: Math.round(centre.x), y: Math.round(centre.y), pts: PTS.merge, merge: true });
    moment(s, ctx, 'merged-duplicate');
    if (s.merges === 1) ctx.fx('say', { text: COG_LINES.mergeBonus });
    return;
  }
  // 2. into the cog, or onto the delegate who wants it (forgiving).
  const onSeat = p.y < LAYOUT.cog.y - LAYOUT.cog.r - 4 ? Math.min(2, Math.max(0, Math.floor(p.x / 60))) : -1;
  const seatHit = onSeat >= 0 && s.seats[onSeat]?.motion === sh.motion && !s.seats[onSeat]?.filled;
  if (inCog(p) || inCog(centre) || seatHit) {
    if (s.phase !== 'play') return; // signing: the sheet just goes back
    const seat = seatFor(s, sh.motion);
    if (seat >= 0) {
      const st = s.seats[seat] as Seat;
      st.filled = true;
      st.filledTick = s.tick;
      s.tray[g.slot] = null;
      ghost(s, sh, g.slot, 'cog', centre);
      const pts = PTS.drop + PTS.combo * Math.min(s.combo, PTS.comboMax);
      s.combo++;
      s.bestCombo = Math.max(s.bestCombo, s.combo);
      s.correct++;
      s.lastGoodTick = s.tick;
      addScore(s, pts);
      ctx.fx('good', { x: LAYOUT.cog.x, y: LAYOUT.pop.y, pts, combo: s.combo, seat });
      // Faction flavour of the round: a delegate wanders off once their motion is in.
      if (s.cogs === s.wanderCog && !s.seats.some((x) => x.away) && s.seats.filter((x) => x.filled).length === 1) {
        st.away = true;
        const pr = LAYOUT.placards[seat] as Rect;
        ctx.fx('say', { text: COG_LINES.forgePrompt, away: true, x: pr.x + pr.w / 2, y: pr.y + pr.h + 30 });
      }
      if (s.seats.every((x) => x.filled)) signCog(s, ctx);
      return;
    }
    const already = s.seats.some((x) => x.motion === sh.motion);
    s.combo = 0;
    s.wrong++;
    addScore(s, PTS.wrong);
    ctx.fx('bad', { x: LAYOUT.cog.x, y: LAYOUT.pop.y, why: already ? 'Already in' : 'Nobody wants it', pts: PTS.wrong });
    return;
  }
  // 3. a tap, or a drop anywhere else: it stays in its slot and wiggles.
  s.nudge = { slot: g.slot, tick: s.tick };
  const r = LAYOUT.tray[g.slot] as Rect;
  ctx.fx('drop', { slot: g.slot, x: r.x + r.w / 2, y: r.y - 4 });
}

function signCog(s: CogState, ctx: MinigameContext): void {
  s.cogs++;
  addScore(s, PTS.cog);
  s.phase = 'signing';
  s.phaseTick = 0;
  ctx.fx('score', { cogs: s.cogs });
  moment(s, ctx, 'signed-cog');
  if (s.seats.some((x) => x.away)) {
    s.forged++;
    moment(s, ctx, 'forged-signature');
    ctx.fx('forged');
  }
  // Fresh copies for the next cog: the tray clears.
  if (s.grab) s.grab = null;
  for (let i = 0; i < 3; i++) {
    const sh = s.tray[i];
    if (sh) ghost(s, sh, i, 'clear');
    s.tray[i] = null;
  }
}

function handle(s: CogState, i: CogInput, ctx: MinigameContext): void {
  s.ptr = { x: i.x, y: i.y };
  if (i.t === 'down') {
    s.fingerDown = true;
    if (s.grab) return;
    const slot = slotAt(s, i);
    if (slot < 0) return;
    const r = LAYOUT.tray[slot] as Rect;
    s.grab = { slot, x: i.x, y: i.y, dx: r.x - i.x, dy: r.y - i.y - LAYOUT.liftY };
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
    if (s.phaseTick >= SIGN_TICKS) {
      s.phase = 'play';
      s.phaseTick = 0;
      seatCog(s);
      s.spawnIn = 10;
      ctx.fx('seat');
    }
  } else if (!s.fingerDown) {
    // Sheets age; unwanted ones go to recycling on their own.
    for (let k = 0; k < 3; k++) {
      const sh = s.tray[k];
      if (!sh || s.grab?.slot === k) continue;
      sh.age++;
      if (sh.age >= sh.life) {
        s.tray[k] = null;
        ghost(s, sh, k, 'recycle');
        ctx.fx('recycle', { slot: k });
      }
    }
    s.spawnIn--;
    if (s.spawnIn <= 0) {
      spawn(s, ctx);
      const n = s.tray.filter(Boolean).length;
      s.spawnIn = n < 2 ? REFILL_TICKS : easy(s) ? SPAWN_TICKS_EASY : SPAWN_TICKS;
    }
    // Always at least one wanted sheet: within 1 s, deal one (into a free slot, or in place of
    // the oldest unwanted sheet, which goes to recycling).
    const anyWanted = s.tray.some((sh) => sh !== null && wanted(s, sh));
    if (anyWanted) s.noWantedSince = -1;
    else if (s.noWantedSince < 0) s.noWantedSince = s.tick;
    else if (s.tick - s.noWantedSince >= WANTED_WAIT) {
      let slot = s.tray.findIndex((x) => x === null);
      if (slot < 0) {
        let oldest = 0;
        for (let k = 1; k < 3; k++) if ((s.tray[k]?.age ?? 0) > (s.tray[oldest]?.age ?? 0)) oldest = k;
        slot = oldest;
        ghost(s, s.tray[slot] as Sheet, slot, 'recycle');
        s.tray[slot] = null;
      }
      spawn(s, ctx, slot);
      s.noWantedSince = -1;
    }
  }

  s.ghosts = s.ghosts.filter((g) => s.tick - g.tick < EXIT_TICKS + 6);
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

/** Cogs for Carried on amendment / Carried / Carried unanimously. */
export const GRADE_COGS: readonly [number, number, number] = [3, 5, GOAL];

export function resultCog(s: Readonly<CogState>): MinigameResult {
  const score = Math.max(0, Math.round(s.score));
  const copy = MINIGAMES.cog;
  const stats = [
    { label: 'Cogs signed', value: String(s.cogs) },
    { label: 'Best streak', value: String(s.bestCombo) },
    { label: 'Wrong sheets', value: String(s.wrong) },
  ];
  const base = { score, stats, moments: [...s.moments] };
  if (s.cogs < GRADE_COGS[0]) {
    const quip = s.wrong > 0 ? copy.lose[2] : COG_LINES.bell;
    return { ...base, grade: 'lapsed', quip };
  }
  // The counter is honest: the grade comes from cogs signed (3 / 5 / 8), as its ticks show.
  const grade = gradeFor(s.cogs, GRADE_COGS);
  if (grade === 'amended') {
    const pool = [copy.lose[0], copy.lose[1], copy.lose[3], copy.lose[7]];
    const quip = pool[s.quipIx % pool.length] as string;
    return s.wrong >= 4 ? { ...base, grade, gradeLabel: copy.jokeGrade, quip } : { ...base, grade, quip };
  }
  let quip: string;
  if (s.merges > 0 && s.quipIx % 3 === 0) quip = copy.win[2];
  else if (s.forged > 0 && s.quipIx % 3 === 1) quip = copy.win[1];
  else {
    const pool = [copy.win[0], copy.win[3], copy.win[5], copy.win[6], copy.win[7]];
    quip = pool[s.quipIx % pool.length] as string;
  }
  return { ...base, grade, quip };
}

export function hudCog(s: Readonly<CogState>): HudState {
  const status = s.phase === 'signing' ? 'Signed!' : 'Fill the cog';
  return { timeLeft: timeLeftTicks(s) / STEP_HZ, score: Math.round(s.score), status };
}

export const cogSim: MinigameSim<CogState, CogInput> = {
  init: initCog,
  step: stepCog,
  hud: hudCog,
  done: (s) => s.phase === 'done',
  result: resultCog,
};
