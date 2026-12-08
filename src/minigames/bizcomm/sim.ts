/**
 * M2 Business committee: the pure sim.
 *
 * One verb: DRAG. Motions slide up the committee table toward the Chair, one lane, never
 * overlapping, at most three at once. Drag the other side's sheets (✗) OFF THE TABLE while the
 * Chair is reading: anywhere off the table tears them up. Dropping one on yourself eats it (bonus,
 * fills the Stomach; when full it is torn instead). Your chair and the shredder are decoration:
 * a drop there is a tear with a different reaction. Your own sheets (★) can't be picked up.
 * Dropping back on the table returns the sheet to its slot. Holding a sheet is always safe.
 * Hands off while the Chair looks up or watches: a drop then is a catch; three end the round.
 * Late in the round an en bloc bundle arrives: each drag peels one page off it.
 *
 * Only Procedural motions (BIZCOMM_TITLE_POOL) are ever shown by title.
 */
import { BIZCOMM_LINES, BIZCOMM_TITLE_POOL, MINIGAMES } from '../../data/content/minigames';
import type { FactionId, MomentKey } from '../../sim/ids';
import { FACTION_IDS } from '../../sim/ids';
import { STEP_HZ, gradeFor, roundTicks, type MinigameContext, type MinigameSim } from '../../sim/minigame';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Method = 'eat' | 'sit' | 'shred' | 'tear';
export type SheetKind = 'theirs' | 'ours' | 'bloc' | 'page';

export interface Sheet {
  id: number;
  kind: SheetKind;
  /** Short procedural title (two words at most). */
  title: string;
  /** Motion number on the order paper. */
  num: number;
  faction: FactionId;
  /** Centre, stage px. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Its place in the lane (keeps moving while held, so sheets never overlap). */
  slotY: number;
  /** Bloc only: pages left (each drag peels one). */
  pages: number;
  held: boolean;
}

export interface Held {
  id: number;
  /** Pointer offset from the sheet centre. */
  dx: number;
  dy: number;
  /** Where it was picked up (put back here). */
  baseY: number;
}

export type ChairPhase = 'read' | 'warn' | 'look';

export interface BizcommInput {
  t: 'down' | 'move' | 'up';
  x: number;
  y: number;
}

export interface Spawn {
  at: number;
  kind: 'theirs' | 'ours' | 'bloc';
}

export interface BizcommState {
  tick: number;
  end: number;
  /** Time factor (1.5 with extra time): stretches every duration and slows every sheet. */
  k: number;
  faction: FactionId;
  sheets: Sheet[];
  held: Held | null;
  ptr: { x: number; y: number; down: boolean };
  spawns: Spawn[];
  nextSpawn: number;
  lastSpawnAt: number;
  nextId: number;
  titles: string[];
  titleIdx: number;
  chair: ChairPhase;
  chairTicks: number;
  /** Total ticks of the current chair phase (for the view's eye animation). */
  chairLen: number;
  stomach: number;
  stomachTicks: number;
  score: number;
  combo: number;
  bestCombo: number;
  stopped: number;
  totalTheirs: number;
  through: number;
  heard: number;
  ownLost: number;
  catches: number;
  methods: Record<Method, number>;
  bloc: { spawned: boolean; pages: number; eaten: number; cleared: boolean; lost: boolean };
  /** First correct stop happened (ends the ghost-hand demo). */
  firstStop: boolean;
  /** Tick of the last correct stop (the ghost hand returns 4 s after it). */
  lastStopTick: number;
  moments: MomentKey[];
  /** Last thing that happened, for the view's caption (ticks left to show). */
  msg: string;
  msgTone: 'good' | 'bad' | 'info';
  msgTicks: number;
  finished: boolean;
}

// ------------------------------------------------------------------ layout (stage px)

export const LANE_X = 90;
export const TABLE: Rect = { x: 50, y: 92, w: 80, h: 230 };
/** A sheet whose centre passes this line has reached the Chair. */
export const END_Y = 128;
export const SPAWN_Y = 262;
export const SHEET = { w: 62, h: 42 } as const;
export const BLOC = { w: 70, h: 50, pages: 5 } as const;
export const TARGETS: Record<Exclude<Method, 'tear'>, Rect> = {
  eat: { x: 2, y: 132, w: 46, h: 60 },
  sit: { x: 2, y: 232, w: 46, h: 48 },
  shred: { x: 132, y: 232, w: 46, h: 48 },
};

const STOMACH_MAX = 3;
const POINTS: Record<Method, number> = { eat: 30, sit: 15, shred: 15, tear: 15 };
export const MAX_ON_TABLE = 3;
export const ROUND_SECONDS = 75;
export const MAX_CATCHES = 3;

const inRect = (r: Rect, x: number, y: number, pad = 0): boolean =>
  x >= r.x - pad && x < r.x + r.w + pad && y >= r.y - pad && y < r.y + r.h + pad;

export const sheetRect = (sh: Sheet): Rect => ({ x: sh.x - sh.w / 2, y: sh.y - sh.h / 2, w: sh.w, h: sh.h });

/** Where a drop at (x, y) would go (before busy-target fallbacks). */
export function dropZone(x: number, y: number): Method | 'table' {
  for (const m of ['eat', 'sit', 'shred'] as const) if (inRect(TARGETS[m], x, y, 4)) return m;
  if (inRect(TABLE, x, y)) return 'table';
  return 'tear';
}

/** The method a drop at (x, y) resolves to right now (busy targets fall back to tearing). */
export function resolveMethod(s: Readonly<BizcommState>, zone: Method, page: boolean): { method: Method; why: string } {
  if (zone === 'eat' && !page && s.stomach >= STOMACH_MAX) return { method: 'tear', why: 'Too full! Torn' };
  return { method: zone, why: '' };
}

const sec = (s: { k: number }, n: number): number => Math.round(n * s.k * STEP_HZ);
/** Sheet speed, px per tick (8 s from spawn to the Chair, the same for every sheet). */
const speed = (s: { k: number }): number => (SPAWN_Y - END_Y) / (8 * STEP_HZ * s.k);

export function heldSheet(s: Readonly<BizcommState>): Sheet | null {
  if (!s.held) return null;
  return s.sheets.find((x) => x.id === s.held?.id) ?? null;
}

export const timeLeftTicks = (s: Readonly<BizcommState>): number => Math.max(0, s.end - s.tick);

function say(s: BizcommState, msg: string, tone: 'good' | 'bad' | 'info', secs = 1.6): void {
  s.msg = msg;
  s.msgTone = tone;
  s.msgTicks = Math.round(secs * STEP_HZ);
}

function moment(s: BizcommState, ctx: MinigameContext, slug: string): void {
  const key = `bizcomm:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

const METHOD_MOMENT: Record<Method, string> = {
  eat: 'ate-motion',
  sit: 'sat-on-motion',
  shred: 'shredded-motion',
  tear: 'tore-motion',
};

// ------------------------------------------------------------------ init

function buildSpawns(ctx: MinigameContext): Spawn[] {
  const rng = ctx.rng.fork('spawns');
  const out: Spawn[] = [];
  // Easy start: two of theirs, well apart, while the Chair reads.
  out.push({ at: 0.6, kind: 'theirs' }, { at: 5.6, kind: 'theirs' });
  let t = 5.6;
  let lastOurs = false;
  while (t < 41) {
    t += rng.range(4.6, 5.4);
    const ours: boolean = t > 10 && !lastOurs && rng.chance(0.3);
    out.push({ at: t, kind: ours ? 'ours' : 'theirs' });
    lastOurs = ours;
  }
  out.push({ at: 46.5, kind: 'bloc' });
  out.push({ at: 52, kind: 'theirs' }, { at: 57, kind: rng.chance(0.5) ? 'ours' : 'theirs' }, { at: 62, kind: 'theirs' });
  return out;
}

export const bizcommSim: MinigameSim<BizcommState, BizcommInput> = {
  init(ctx) {
    const k = ctx.extraTime ? 1.5 : 1;
    const spawns = buildSpawns(ctx).map((sp) => ({ ...sp, at: Math.round(sp.at * k * STEP_HZ) }));
    // Never show orange juice (owner note); every title is a Procedural (destructible) motion.
    const pool = BIZCOMM_TITLE_POOL.filter((m) => m.destructible && !/orange/i.test(m.title) && m.short.split(' ').length <= 2).map((m) => m.short);
    const titles = ctx.rng.fork('titles').shuffle(pool);
    const totalTheirs = spawns.reduce((n, sp) => n + (sp.kind === 'theirs' ? 1 : sp.kind === 'bloc' ? BLOC.pages : 0), 0);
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
      lastSpawnAt: spawns[spawns.length - 1]?.at ?? 0,
      nextId: 1,
      titles,
      titleIdx: 0,
      chair: 'read',
      chairTicks: Math.round(7 * k * STEP_HZ),
      chairLen: Math.round(7 * k * STEP_HZ),
      stomach: 0,
      stomachTicks: 0,
      score: 0,
      combo: 0,
      bestCombo: 0,
      stopped: 0,
      totalTheirs,
      through: 0,
      heard: 0,
      ownLost: 0,
      catches: 0,
      methods: { eat: 0, sit: 0, shred: 0, tear: 0 },
      bloc: { spawned: false, pages: 0, eaten: 0, cleared: false, lost: false },
      firstStop: false,
      lastStopTick: 0,
      moments: [],
      msg: '',
      msgTone: 'info',
      msgTicks: 0,
      finished: false,
    };
  },

  step(s, inputs, ctx) {
    if (s.finished) return;
    for (const i of inputs) handle(s, i, ctx);
    s.tick++;
    spawn(s, ctx);
    chairStep(s, ctx);
    if (s.stomach > 0 && ++s.stomachTicks >= sec(s, 7)) {
      s.stomach--;
      s.stomachTicks = 0;
    }
    if (s.msgTicks > 0) s.msgTicks--;
    // Slide everything not held up toward the Chair.
    // Every slot moves at the same speed, so sheets never overlap; a held sheet's slot waits at the end.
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
    if (s.tick >= s.end || s.catches >= MAX_CATCHES) finish(s, ctx);
  },

  hud(s) {
    return {
      timeLeft: timeLeftTicks(s) / STEP_HZ,
      score: Math.max(0, Math.round(s.score)),
      meter: { label: 'Stomach', value: s.stomach / STOMACH_MAX, tone: s.stomach >= STOMACH_MAX ? 'bad' : 'neutral' },
    };
  },

  done: (s) => s.finished,

  result(s) {
    const score = Math.max(0, Math.round(s.score));
    const outOfOrder = s.catches >= MAX_CATCHES;
    const grade = outOfOrder ? 'lapsed' : gradeFor(score, GRADES);
    const copy = MINIGAMES.bizcomm;
    let quip: string;
    if (outOfOrder) quip = copy.lose[0];
    else if (grade === 'lapsed') quip = s.ownLost > 0 ? copy.lose[2] : copy.lose[6];
    else if (s.bloc.cleared && s.bloc.eaten === BLOC.pages) quip = copy.win[2];
    else if (grade === 'unanimous' && s.catches === 0) quip = copy.win[3];
    else if (s.methods.shred > s.methods.eat && s.methods.shred >= s.methods.sit) quip = copy.win[6];
    else if (s.methods.eat >= 4) quip = copy.win[7];
    else quip = copy.win[4];
    return {
      score,
      grade,
      gradeLabel: outOfOrder ? copy.jokeGrade : undefined,
      quip,
      stats: [
        { label: 'Motions stopped', value: `${s.stopped} / ${s.totalTheirs}` },
        { label: 'Got through', value: String(s.through) },
        { label: 'Caught by Chair', value: `${s.catches} / ${MAX_CATCHES}` },
      ],
      moments: [...s.moments],
    };
  },
};

/** [amended, carried, unanimous] */
export const GRADES: readonly [number, number, number] = [220, 480, 720];

// ------------------------------------------------------------------ step helpers

function spawn(s: BizcommState, ctx: MinigameContext): void {
  while (s.nextSpawn < s.spawns.length && (s.spawns[s.nextSpawn] as Spawn).at <= s.tick) {
    // Never more than three on the table, and never on top of the last one.
    const lanes = s.sheets.filter((x) => x.kind !== 'page');
    if (lanes.length >= MAX_ON_TABLE) return;
    if (lanes.some((x) => x.slotY > SPAWN_Y - SHEET.h - BLOC.h / 2 - 8)) return;
    const sp = s.spawns[s.nextSpawn++] as Spawn;
    const others = FACTION_IDS.filter((f) => f !== s.faction);
    const title = s.titles[s.titleIdx++ % s.titles.length] as string;
    const bloc = sp.kind === 'bloc';
    s.sheets.push({
      id: s.nextId++,
      kind: sp.kind,
      title: bloc ? 'EN BLOC' : title,
      num: 100 + ((s.nextId * 97 + s.tick) % 318),
      faction: sp.kind === 'ours' ? s.faction : (others[(s.nextId * 5 + s.tick) % others.length] as FactionId),
      x: LANE_X,
      y: SPAWN_Y + (bloc ? 4 : 0),
      slotY: SPAWN_Y + (bloc ? 4 : 0),
      w: bloc ? BLOC.w : SHEET.w,
      h: bloc ? BLOC.h : SHEET.h,
      pages: bloc ? BLOC.pages : 0,
      held: false,
    });
    if (bloc) {
      s.bloc.spawned = true;
      s.bloc.pages = BLOC.pages;
      say(s, BIZCOMM_LINES.enBlocBundle, 'info', 2.2);
      ctx.fx('crowd');
    }
  }
}

function chairStep(s: BizcommState, ctx: MinigameContext): void {
  if (--s.chairTicks > 0) return;
  const rng = ctx.rng;
  if (s.chair === 'read') {
    s.chair = 'warn';
    s.chairLen = s.chairTicks = sec(s, 1.1);
    ctx.fx('warn');
  } else if (s.chair === 'warn') {
    s.chair = 'look';
    s.chairLen = s.chairTicks = sec(s, rng.range(1.8, 2.6));
    ctx.fx('look');
  } else {
    s.chair = 'read';
    s.chairLen = s.chairTicks = sec(s, rng.range(3.6, 5.4));
    ctx.fx('read');
  }
}

function reached(s: BizcommState, sh: Sheet, ctx: MinigameContext): void {
  if (sh.kind === 'ours') {
    s.heard++;
    ctx.fx('heard', { x: sh.x, y: END_Y + 26, text: 'Ours: heard!' });
    return;
  }
  const n = sh.kind === 'bloc' ? sh.pages : 1;
  if (sh.kind === 'bloc') {
    s.bloc.lost = true;
    s.bloc.pages = 0;
  }
  s.through += n;
  s.combo = 0;
  ctx.fx('through', { x: sh.x, y: END_Y + 26, text: sh.kind === 'bloc' ? 'Carried en bloc' : 'Got through' });
}

function topSheetAt(s: Readonly<BizcommState>, x: number, y: number): Sheet | null {
  // Highest on screen (closest to the Chair) wins when two overlap.
  let best: Sheet | null = null;
  for (const sh of s.sheets) {
    if (sh.held) continue;
    if (!inRect(sheetRect(sh), x, y, 6)) continue;
    if (!best || sh.y < best.y) best = sh;
  }
  return best;
}

function handle(s: BizcommState, i: BizcommInput, ctx: MinigameContext): void {
  if (!Number.isFinite(i.x) || !Number.isFinite(i.y)) return;
  s.ptr.x = i.x;
  s.ptr.y = i.y;
  if (i.t === 'down') {
    s.ptr.down = true;
    if (s.held) return;
    const sh = topSheetAt(s, i.x, i.y);
    if (!sh) return;
    if (sh.kind === 'ours') {
      ctx.fx('refuse', { x: sh.x, y: sh.y - sh.h / 2 - 4, id: sh.id, text: "That's ours" });
      return;
    }
    if (sh.kind === 'bloc') {
      // Peel one page off the bundle.
      sh.pages--;
      s.bloc.pages = sh.pages;
      const page: Sheet = { id: s.nextId++, kind: 'page', title: 'EN BLOC', num: sh.num + sh.pages, faction: sh.faction, x: sh.x, y: sh.y, slotY: sh.slotY, w: SHEET.w - 8, h: SHEET.h - 6, pages: 0, held: true };
      s.sheets.push(page);
      s.held = { id: page.id, dx: 0, dy: 0, baseY: sh.y };
      if (sh.pages <= 0) s.sheets = s.sheets.filter((x) => x !== sh);
    } else {
      sh.held = true;
      s.held = { id: sh.id, dx: i.x - sh.x, dy: i.y - sh.y, baseY: sh.y };
    }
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
  // up
  s.ptr.down = false;
  if (!sh || !s.held) {
    s.held = null;
    return;
  }
  drop(s, sh, i.x, i.y, ctx);
}

function putBack(s: BizcommState, sh: Sheet, ctx: MinigameContext): void {
  s.held = null;
  if (sh.kind === 'page') {
    const bloc = s.sheets.find((x) => x.kind === 'bloc');
    if (bloc) {
      bloc.pages++;
      s.bloc.pages = bloc.pages;
      s.sheets = s.sheets.filter((x) => x !== sh);
      ctx.fx('tap');
      return;
    }
  }
  sh.held = false;
  sh.x = LANE_X;
  sh.y = sh.slotY;
  ctx.fx('tap');
}

function remove(s: BizcommState, sh: Sheet): void {
  s.held = null;
  s.sheets = s.sheets.filter((x) => x !== sh);
}

function drop(s: BizcommState, sh: Sheet, x: number, y: number, ctx: MinigameContext): void {
  const zone = dropZone(x, y);
  if (zone === 'table') return putBack(s, sh, ctx);
  const page = sh.kind === 'page';
  const { method, why } = resolveMethod(s, zone, page);
  // The Chair notices anything while looking, and a loud tear while stirring.
  if (s.chair !== 'read') {
    s.catches++;
    s.score -= 30;
    s.combo = 0;
    const line = BIZCOMM_LINES.catches[(s.catches - 1 + (method === 'tear' ? 2 : method === 'sit' ? 1 : method === 'shred' ? 3 : 0)) % BIZCOMM_LINES.catches.length] as string;
    say(s, line, 'bad', 2.4);
    ctx.fx('caught', { x, y, catches: s.catches, line });
    ctx.fx('gavel');
    moment(s, ctx, 'caught');
    putBack(s, sh, ctx);
    return;
  }
  remove(s, sh);
  s.methods[method]++;
  moment(s, ctx, METHOD_MOMENT[method]);
  if (method === 'eat' && !page) s.stomach++;
  if (method === 'eat') s.stomachTicks = 0;
  if (sh.kind === 'ours') {
    s.ownLost++;
    s.score -= 20;
    s.combo = 0;
    say(s, 'That was our motion!', 'bad');
    ctx.fx('bad', { x, y, text: 'Ours! -20', method });
    return;
  }
  s.stopped++;
  s.combo++;
  s.bestCombo = Math.max(s.bestCombo, s.combo);
  const pts = POINTS[method] + (page ? -10 : 0) + 5 * Math.min(s.combo - 1, 6);
  s.score += pts;
  s.firstStop = true;
  s.lastStopTick = s.tick;
  if (page) {
    if (method === 'eat') s.bloc.eaten++;
    if (s.bloc.pages <= 0 && !s.sheets.some((x) => x.kind === 'bloc' || x.kind === 'page') && !s.bloc.lost) {
      s.bloc.cleared = true;
      s.score += 50;
      say(s, s.bloc.eaten === BLOC.pages ? 'Ate the whole bloc. Mm. Fibre.' : 'En bloc bundle: gone.', 'good', 2);
      if (s.bloc.eaten === BLOC.pages) moment(s, ctx, 'ate-en-bloc');
    }
  }
  if (why) say(s, why, 'info', 1.2);
  ctx.fx('good', { x, y, pts, method, combo: s.combo, text: why ? why.split('!')[0] + '!' : '' });
}

function finish(s: BizcommState, ctx: MinigameContext): void {
  s.finished = true;
  s.held = null;
  const score = Math.max(0, Math.round(s.score));
  const lapsed = s.catches >= MAX_CATCHES || gradeFor(score, GRADES) === 'lapsed';
  ctx.fx(lapsed ? 'lose' : 'win');
}
