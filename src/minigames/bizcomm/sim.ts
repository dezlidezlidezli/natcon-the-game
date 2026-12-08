/**
 * M2 Business committee: the pure sim (calm redesign).
 *
 * One action, one place: drag the other side's sheets (✗) into the BIN while the Chair reads.
 * Dropping a sheet sideways off the table also bins it (forgiving). Your own sheets (★) can't be
 * picked up. Sheets come up one lane toward the Chair and never overlap: one at a time for the
 * first 15 s, at most two after that.
 * When the Chair looks up, everything waits: grabbing then is refused ("Wait..."). For the first
 * 15 s that is free; after that it costs one of three strikes (points only; the round always runs
 * to time). A sheet dropped while the Chair looks up just goes back to its place.
 * After every fifth binned sheet the player eats one as a reaction (no input).
 *
 * Only Procedural motions (BIZCOMM_TITLE_POOL) are ever shown by title.
 */
import { BIZCOMM_TITLE_POOL, MINIGAMES } from '../../data/content/minigames';
import type { FactionId, MomentKey } from '../../sim/ids';
import { FACTION_IDS } from '../../sim/ids';
import { STEP_HZ, gradeFor, roundTicks, type MinigameContext, type MinigameSim } from '../../sim/minigame';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type SheetKind = 'theirs' | 'ours';

export interface Sheet {
  id: number;
  kind: SheetKind;
  /** Short procedural title (two words at most). */
  title: string;
  num: number;
  faction: FactionId;
  /** Centre, stage px (the drag position while held). */
  x: number;
  y: number;
  /** Its place in the lane (keeps moving while held, so sheets never overlap). */
  slotY: number;
  w: number;
  h: number;
  held: boolean;
}

export interface Held {
  id: number;
  dx: number;
  dy: number;
}

export type ChairPhase = 'read' | 'look';

export interface BizcommInput {
  t: 'down' | 'move' | 'up';
  x: number;
  y: number;
}

export interface Spawn {
  at: number;
  kind: SheetKind;
}

export interface BizcommState {
  tick: number;
  end: number;
  /** Time factor (1.5 with extra time). */
  k: number;
  faction: FactionId;
  sheets: Sheet[];
  held: Held | null;
  ptr: { x: number; y: number; down: boolean };
  spawns: Spawn[];
  nextSpawn: number;
  nextId: number;
  titles: string[];
  titleIdx: number;
  chair: ChairPhase;
  chairTicks: number;
  score: number;
  binned: number;
  totalTheirs: number;
  through: number;
  heard: number;
  strikes: number;
  /** Free "Wait..." refusals in the grace period. */
  waits: number;
  eaten: number;
  /** Tick of the last bin (the demo returns after 5 s stuck). */
  lastBinTick: number;
  firstBin: boolean;
  /** Any input yet (the opening demo hides after the first input). */
  touched: boolean;
  moments: MomentKey[];
  finished: boolean;
}

// ------------------------------------------------------------------ layout (stage px)

export const LANE_X = 90;
export const TABLE: Rect = { x: 50, y: 78, w: 80, h: 240 };
/** A sheet whose centre passes this line has reached the Chair. */
export const END_Y = 114;
export const SPAWN_Y = 212;
export const SHEET = { w: 60, h: 36 } as const;
/** The one destination: a big bin at the bottom centre, in the thumb zone. */
export const BIN: Rect = { x: 56, y: 236, w: 68, h: 50 };
export const ROUND_SECONDS = 75;
export const MAX_STRIKES = 3;
export const GRACE_SECONDS = 15;
const BIN_POINTS = 20;
const STRIKE_POINTS = 20;
/** [amended, carried, unanimous] */
export const GRADES: readonly [number, number, number] = [60, 140, 200];

const inRect = (r: Rect, x: number, y: number, pad = 0): boolean =>
  x >= r.x - pad && x < r.x + r.w + pad && y >= r.y - pad && y < r.y + r.h + pad;

export const sheetRect = (sh: Sheet): Rect => ({ x: sh.x - sh.w / 2, y: sh.y - sh.h / 2, w: sh.w, h: sh.h });

/** Where a drop at (x, y) goes: the bin (or sideways off the table), or back to its place. */
export function dropZone(x: number, y: number): 'bin' | 'back' {
  if (inRect(BIN, x, y, 6)) return 'bin';
  if (x < TABLE.x - 2 || x > TABLE.x + TABLE.w + 2) return 'bin';
  return 'back';
}

const sec = (s: { k: number }, n: number): number => Math.round(n * s.k * STEP_HZ);
/** px per tick: 8 s from spawn to the Chair. */
const speed = (s: { k: number }): number => (SPAWN_Y - END_Y) / (8 * STEP_HZ * s.k);

export function heldSheet(s: Readonly<BizcommState>): Sheet | null {
  if (!s.held) return null;
  return s.sheets.find((x) => x.id === s.held?.id) ?? null;
}

export const timeLeftTicks = (s: Readonly<BizcommState>): number => Math.max(0, s.end - s.tick);
export const inGrace = (s: Readonly<BizcommState>): boolean => s.tick < sec(s, GRACE_SECONDS);
/** Most sheets allowed on the table right now. */
export const maxOnTable = (s: Readonly<BizcommState>): number => (inGrace(s) ? 1 : 2);

function moment(s: BizcommState, ctx: MinigameContext, slug: string): void {
  const key = `bizcomm:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

// ------------------------------------------------------------------ init

function buildSpawns(ctx: MinigameContext): Spawn[] {
  const rng = ctx.rng.fork('spawns');
  const out: Spawn[] = [{ at: 0.6, kind: 'theirs' }];
  let t = 0.6;
  let lastOurs = false;
  while (t < 56) {
    t += rng.range(4.4, 5.4);
    const ours: boolean = t > GRACE_SECONDS && !lastOurs && rng.chance(0.25);
    out.push({ at: t, kind: ours ? 'ours' : 'theirs' });
    lastOurs = ours;
  }
  return out;
}

export const bizcommSim: MinigameSim<BizcommState, BizcommInput> = {
  init(ctx) {
    const k = ctx.extraTime ? 1.5 : 1;
    const spawns = buildSpawns(ctx).map((sp) => ({ ...sp, at: Math.round(sp.at * k * STEP_HZ) }));
    // Never orange juice (owner note); every title is a Procedural (destructible) motion.
    const pool = BIZCOMM_TITLE_POOL.filter((m) => m.destructible && !/orange/i.test(m.title) && m.short.split(' ').length <= 2).map((m) => m.short);
    const titles = ctx.rng.fork('titles').shuffle(pool);
    return {
      tick: 0,
      end: roundTicks(ROUND_SECONDS, ctx.extraTime),
      k,
      faction: ctx.faction,
      sheets: [],
      held: null,
      ptr: { x: 90, y: 200, down: false },
      spawns,
      nextSpawn: 0,
      nextId: 1,
      titles,
      titleIdx: 0,
      chair: 'read',
      chairTicks: Math.round(8 * k * STEP_HZ),
      score: 0,
      binned: 0,
      totalTheirs: spawns.filter((sp) => sp.kind === 'theirs').length,
      through: 0,
      heard: 0,
      strikes: 0,
      waits: 0,
      eaten: 0,
      lastBinTick: 0,
      firstBin: false,
      touched: false,
      moments: [],
      finished: false,
    };
  },

  step(s, inputs, ctx) {
    if (s.finished) return;
    for (const i of inputs) handle(s, i, ctx);
    s.tick++;
    spawn(s);
    chairStep(s, ctx);
    for (const sh of s.sheets) {
      sh.slotY -= speed(s);
      if (sh.held) {
        sh.slotY = Math.max(END_Y + 1, sh.slotY);
        continue;
      }
      sh.y = sh.slotY;
      if (sh.y <= END_Y) reached(s, sh, ctx);
    }
    s.sheets = s.sheets.filter((sh) => sh.y > END_Y || sh.held);
    if (s.tick >= s.end) finish(s, ctx);
  },

  hud(s) {
    return { timeLeft: timeLeftTicks(s) / STEP_HZ, score: Math.max(0, Math.round(s.score)) };
  },

  done: (s) => s.finished,

  result(s) {
    const score = Math.max(0, Math.round(s.score));
    const grade = gradeFor(score, GRADES);
    const copy = MINIGAMES.bizcomm;
    let quip: string;
    if (grade === 'lapsed') quip = s.strikes >= MAX_STRIKES ? copy.lose[3] : copy.lose[6];
    else if (grade === 'unanimous' && s.strikes === 0) quip = copy.win[3];
    else if (grade === 'amended') quip = copy.win[4];
    else quip = copy.win[1];
    return {
      score,
      grade,
      gradeLabel: s.strikes >= MAX_STRIKES && grade === 'lapsed' ? copy.jokeGrade : undefined,
      quip,
      stats: [
        { label: 'Motions binned', value: `${s.binned} / ${s.totalTheirs}` },
        { label: 'Got through', value: String(s.through) },
        { label: 'Strikes', value: `${s.strikes} / ${MAX_STRIKES}` },
      ],
      moments: [...s.moments],
    };
  },
};

// ------------------------------------------------------------------ step helpers

function spawn(s: BizcommState): void {
  if (s.nextSpawn >= s.spawns.length) return;
  const sp = s.spawns[s.nextSpawn] as Spawn;
  if (sp.at > s.tick) return;
  if (s.sheets.length >= maxOnTable(s)) return;
  if (s.sheets.some((x) => x.slotY > SPAWN_Y - SHEET.h - 10)) return;
  s.nextSpawn++;
  const others = FACTION_IDS.filter((f) => f !== s.faction);
  s.sheets.push({
    id: s.nextId++,
    kind: sp.kind,
    title: s.titles[s.titleIdx++ % s.titles.length] as string,
    num: 100 + ((s.nextId * 97 + s.tick) % 318),
    faction: sp.kind === 'ours' ? s.faction : (others[(s.nextId * 5 + s.tick) % others.length] as FactionId),
    x: LANE_X,
    y: SPAWN_Y,
    slotY: SPAWN_Y,
    w: SHEET.w,
    h: SHEET.h,
    held: false,
  });
}

function chairStep(s: BizcommState, ctx: MinigameContext): void {
  if (--s.chairTicks > 0) return;
  if (s.chair === 'read') {
    s.chair = 'look';
    s.chairTicks = sec(s, ctx.rng.range(2.4, 3.2));
    ctx.fx('look');
  } else {
    s.chair = 'read';
    s.chairTicks = sec(s, ctx.rng.range(4.5, 6.5));
    ctx.fx('read');
  }
}

function reached(s: BizcommState, sh: Sheet, ctx: MinigameContext): void {
  if (sh.kind === 'ours') {
    s.heard++;
    ctx.fx('heard', { x: sh.x, y: END_Y + 20 });
    return;
  }
  s.through++;
  ctx.fx('through', { x: sh.x, y: END_Y + 20 });
}

function topSheetAt(s: Readonly<BizcommState>, x: number, y: number): Sheet | null {
  for (const sh of s.sheets) if (!sh.held && inRect(sheetRect(sh), x, y, 6)) return sh;
  return null;
}

function handle(s: BizcommState, i: BizcommInput, ctx: MinigameContext): void {
  if (!Number.isFinite(i.x) || !Number.isFinite(i.y)) return;
  s.ptr.x = i.x;
  s.ptr.y = i.y;
  if (i.t === 'down') {
    s.ptr.down = true;
    s.touched = true;
    if (s.held) return;
    const sh = topSheetAt(s, i.x, i.y);
    if (!sh) return;
    if (sh.kind === 'ours') {
      ctx.fx('refuse', { x: sh.x, y: sh.y - sh.h / 2 - 2, id: sh.id, text: "That's ours" });
      return;
    }
    if (s.chair !== 'read') {
      // Hands off while the Chair looks up: free in the first 15 s, then a strike (points only).
      if (inGrace(s) || s.strikes >= MAX_STRIKES) {
        s.waits++;
        ctx.fx('refuse', { x: sh.x, y: sh.y - sh.h / 2 - 2, id: sh.id, text: 'Wait...' });
      } else {
        s.strikes++;
        s.score -= STRIKE_POINTS;
        moment(s, ctx, 'caught');
        ctx.fx('strike', { x: sh.x, y: sh.y - sh.h / 2 - 2, id: sh.id, strikes: s.strikes, text: 'Wait! Strike' });
      }
      return;
    }
    sh.held = true;
    s.held = { id: sh.id, dx: i.x - sh.x, dy: i.y - sh.y };
    ctx.fx('pickup');
    return;
  }
  const sh = heldSheet(s);
  if (i.t === 'move') {
    if (sh && s.held) {
      sh.x = i.x - s.held.dx;
      sh.y = i.y - s.held.dy;
    }
    return;
  }
  s.ptr.down = false;
  if (!sh || !s.held) {
    s.held = null;
    return;
  }
  s.held = null;
  if (dropZone(i.x, i.y) === 'back' || s.chair !== 'read') {
    // Back to its place in the lane (no penalty).
    sh.held = false;
    sh.x = LANE_X;
    sh.y = sh.slotY;
    if (s.chair !== 'read') ctx.fx('refuse', { x: sh.x, y: sh.y - sh.h / 2 - 2, id: sh.id, text: 'Wait...' });
    return;
  }
  s.sheets = s.sheets.filter((x) => x !== sh);
  s.binned++;
  s.score += BIN_POINTS;
  s.firstBin = true;
  s.lastBinTick = s.tick;
  moment(s, ctx, 'tore-motion');
  ctx.fx('binned', { x: i.x, y: i.y });
  if (s.binned % 5 === 0) {
    s.eaten++;
    moment(s, ctx, 'ate-motion');
    ctx.fx('ate');
  }
}

function finish(s: BizcommState, ctx: MinigameContext): void {
  s.finished = true;
  s.held = null;
  ctx.fx(gradeFor(Math.max(0, Math.round(s.score)), GRADES) === 'lapsed' ? 'lose' : 'win');
}
