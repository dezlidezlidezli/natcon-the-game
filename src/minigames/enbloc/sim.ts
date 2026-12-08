/**
 * X15 En Bloc Rush — pure, deterministic sim. No DOM, no three.js.
 *
 * One verb: drag. Motion cards arrive one at a time on the desk. Drag each into the chapter tray
 * whose label (and colour) matches. A duplicate (always a Conference Business motion, from
 * ENBLOC_DUPLICATE_POOL) goes into MERGE instead. A full tray is moved en bloc with the gavel and
 * a fresh chapter tray takes its place. Once a round, a WHOLE CHAPTER bundle fills a tray in one
 * drop. Score is motions passed, with a streak multiplier. Policy cards show only their chapter
 * name and a motion number: the comedy is the paper, never the policy.
 *
 * Coordinates are stage pixels (STAGE_W x STAGE_H, origin top-left).
 */
import type { FactionId, MomentKey } from '../../sim/ids';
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
import { CHAPTERS, ENBLOC_DUPLICATE_POOL, ENBLOC_LINES, MINIGAMES, type ChapterId } from '../../data/content/minigames';

// ---------------------------------------------------------------- inputs

/** Finger down/move/up in stage coordinates. A drag anywhere moves the card. */
export type EnblocInput =
  | { t: 'down'; x: number; y: number }
  | { t: 'move'; x: number; y: number }
  | { t: 'up'; x: number; y: number };

// ---------------------------------------------------------------- tuning

export const ROUND_SECONDS = 60;
/** Cards per tray before the gavel moves it en bloc. */
export const TRAY_CAP = 5;
/** The big goal counter ("12 / 40"). */
export const GOAL = 40;
/** Grade bands [amended, carried, unanimous]. */
export const GRADES: readonly [number, number, number] = [150, 700, 1600];
const SPAWN_DELAY = 8; // ticks between a drop and the next card
const EASY_TICKS = 10 * STEP_HZ; // no duplicates, no bundle in the first 10 s
const BUNDLE_AT = 30 * STEP_HZ;
const FLICK_MIN = 22; // px from home to count as a flick when released off-target
const FLICK_ANGLE = 0.75; // rad
const WRONG_POINTS = 5;

/** Chapter colours (two live trays never share one). */
export const CHAPTER_COLOURS = 6;

/** Layout (stage px). Exported so the view draws exactly what the sim hit-tests. */
export const LAYOUT = {
  trays: [
    { x: 3, y: 98, w: 84, h: 66 },
    { x: 93, y: 98, w: 84, h: 66 },
  ] as readonly Rect[],
  merge: { x: 48, y: 242, w: 84, h: 42 } as Rect,
  /** The card's home on the desk. */
  card: { x: 48, y: 176, w: 84, h: 48 } as Rect,
  /** Extra hit margin around targets. */
  pad: 6,
};

export type Target = 0 | 1 | 2; // tray 0, tray 1, merge

export interface Card {
  id: number;
  kind: 'motion' | 'dup' | 'bundle';
  chapter: ChapterId;
  /** Motion number on the order paper (policy cards show only this and the chapter). */
  num: number;
  /** Duplicates only: the Conference Business short title (destructible, may be shown). */
  title: string;
  spawnTick: number;
}

export interface Tray {
  chapter: ChapterId;
  colour: number;
  count: number;
  /** Last en bloc on this slot (view animation), -1 if never. */
  enblocTick: number;
  prevChapter: ChapterId;
  prevColour: number;
}

export interface Drop {
  card: Card;
  /** Where the card was released (top-left). */
  x: number;
  y: number;
  target: Target | -1;
  ok: boolean;
  tick: number;
}

export interface EnblocState {
  faction: FactionId;
  tick: number;
  limitTicks: number;
  trays: Tray[];
  card: Card | null;
  nextCardTick: number;
  nextId: number;
  /** Card top-left while held (or at home). */
  cx: number;
  cy: number;
  held: boolean;
  grabDx: number;
  grabDy: number;
  /** The finger, for popups. */
  ptr: Pt;
  /** Last drop (view animation). */
  drop: Drop | null;
  chapterQueue: ChapterId[];
  colourNext: number;
  dupRate: number;
  bundleDone: boolean;
  lastWasDup: boolean;
  // scoring
  score: number;
  passed: number;
  streak: number;
  bestStreak: number;
  enblocs: number;
  merges: number;
  mistakes: number;
  firstCorrect: boolean;
  /** Tick of the last correct drop (the ghost hand returns 4 s after it). */
  lastGoodTick: number;
  /** Ticks of the "hint" flash after a mistake (view). */
  hintTicks: number;
  flavour: string;
  quipIndex: number;
  moments: MomentKey[];
  finished: boolean;
}

// ---------------------------------------------------------------- helpers

const ALL_CHAPTERS: readonly ChapterId[] = CHAPTERS.map((c) => c.id);
/** Never the orange juice motion (owner: not funny, not accurate). */
const DUP_POOL = ENBLOC_DUPLICATE_POOL.filter((m) => !/orange/i.test(m.title));

export const trayLabel = (id: ChapterId): string => CHAPTERS.find((c) => c.id === id)?.tray ?? 'TRAY';
export const multiplier = (streak: number): number => 1 + Math.min(3, Math.floor(streak / 4));
export const targetRect = (t: Target): Rect => (t === 2 ? LAYOUT.merge : (LAYOUT.trays[t] as Rect));
export const centre = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
export const ticksLeft = (s: Readonly<EnblocState>): number => Math.max(0, s.limitTicks - s.tick);

/** Where the current card belongs. */
export function correctTarget(s: Readonly<EnblocState>, c: Card): Target {
  if (c.kind === 'dup') return 2;
  return s.trays[1]?.chapter === c.chapter ? 1 : 0;
}

function nextChapter(s: EnblocState, rng: Rng): ChapterId {
  const live = new Set(s.trays.map((t) => t.chapter));
  for (let guard = 0; guard < 40; guard++) {
    if (s.chapterQueue.length === 0) s.chapterQueue = rng.shuffle(ALL_CHAPTERS);
    const c = s.chapterQueue.shift() as ChapterId;
    if (!live.has(c)) return c;
  }
  return ALL_CHAPTERS.find((c) => !live.has(c)) ?? 'procedural';
}

function nextColour(s: EnblocState): number {
  const used = new Set(s.trays.map((t) => t.colour));
  let c = s.colourNext % CHAPTER_COLOURS;
  while (used.has(c)) c = (c + 1) % CHAPTER_COLOURS;
  s.colourNext = c + 1;
  return c;
}

function spawn(s: EnblocState, rng: Rng): void {
  const easy = s.tick < EASY_TICKS;
  let card: Card;
  const base = { id: s.nextId++, num: rng.int(1, 418), title: '', spawnTick: s.tick };
  if (!easy && !s.bundleDone && s.tick >= BUNDLE_AT) {
    s.bundleDone = true;
    const t = s.trays[rng.int(0, 1)] as Tray;
    card = { ...base, kind: 'bundle', chapter: t.chapter };
  } else if (!easy && !s.lastWasDup && rng.chance(s.dupRate)) {
    const m = rng.pick(DUP_POOL);
    card = { ...base, kind: 'dup', chapter: 'procedural', title: m.short };
  } else {
    const t = s.trays[rng.int(0, 1)] as Tray;
    card = { ...base, kind: 'motion', chapter: t.chapter };
  }
  s.lastWasDup = card.kind === 'dup';
  s.card = card;
  s.cx = LAYOUT.card.x;
  s.cy = LAYOUT.card.y;
  s.held = false;
}

function moment(s: EnblocState, ctx: MinigameContext, slug: string): void {
  const key = `enbloc:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

/** Which target a release lands on: under the finger, under the card, or by flick direction. */
export function releaseTarget(cardTopLeft: Pt, finger: Pt): Target | null {
  const cc = { x: cardTopLeft.x + LAYOUT.card.w / 2, y: cardTopLeft.y + LAYOUT.card.h / 2 };
  const targets: Target[] = [0, 1, 2];
  for (const p of [finger, cc]) for (const t of targets) if (inRect(p, targetRect(t), LAYOUT.pad)) return t;
  const home = centre(LAYOUT.card);
  const vx = cc.x - home.x;
  const vy = cc.y - home.y;
  const len = Math.hypot(vx, vy);
  if (len < FLICK_MIN) return null;
  let best: Target | null = null;
  let bestA = FLICK_ANGLE;
  for (const t of targets) {
    const c = centre(targetRect(t));
    const a = Math.abs(Math.atan2(vx * (c.y - home.y) - vy * (c.x - home.x), vx * (c.x - home.x) + vy * (c.y - home.y)));
    if (a < bestA) {
      bestA = a;
      best = t;
    }
  }
  return best;
}

function enBloc(s: EnblocState, i: 0 | 1, ctx: MinigameContext): void {
  const t = s.trays[i] as Tray;
  s.enblocs++;
  s.score += 50;
  t.prevChapter = t.chapter;
  t.prevColour = t.colour;
  t.count = 0;
  t.enblocTick = s.tick;
  t.chapter = nextChapter(s, ctx.rng);
  t.colour = nextColour(s);
  const calls = ENBLOC_LINES.gavelCalls;
  ctx.fx('gavel', { tray: i, text: calls[(s.enblocs - 1) % calls.length] as string });
  moment(s, ctx, 'moved-en-bloc');
}

function release(s: EnblocState, p: Pt, ctx: MinigameContext): void {
  const card = s.card;
  s.held = false;
  if (!card) return;
  const target = releaseTarget({ x: s.cx, y: s.cy }, p);
  if (target === null) {
    // Not far enough: slide home, no penalty.
    s.cx = LAYOUT.card.x;
    s.cy = LAYOUT.card.y;
    return;
  }
  const want = correctTarget(s, card);
  const ok = target === want;
  s.drop = { card, x: s.cx, y: s.cy, target, ok, tick: s.tick };
  const tr = targetRect(target);
  const at = { x: tr.x + tr.w / 2, y: tr.y + 4 };
  if (ok) {
    s.firstCorrect = true;
    s.lastGoodTick = s.tick;
    s.streak++;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    const mult = multiplier(s.streak);
    if (card.kind === 'dup') {
      s.merges++;
      s.score += 15 * mult;
      ctx.fx('good', { x: at.x, y: at.y, text: 'Merged!' });
      moment(s, ctx, 'merged-duplicate');
    } else {
      const tray = s.trays[target] as Tray;
      if (card.kind === 'bundle') {
        const n = TRAY_CAP - tray.count;
        s.passed += n;
        s.score += 10 * mult * n + 100;
        tray.count = TRAY_CAP;
        ctx.fx('good', { x: at.x, y: at.y, text: `+${n} motions` });
        moment(s, ctx, 'whole-chapter');
      } else {
        s.passed++;
        s.score += 10 * mult;
        tray.count++;
        ctx.fx('good', { x: at.x, y: at.y, text: `+${10 * mult}` });
      }
      if (tray.count >= TRAY_CAP) enBloc(s, target as 0 | 1, ctx);
    }
    s.card = null;
    s.nextCardTick = s.tick + SPAWN_DELAY;
  } else {
    s.mistakes++;
    s.streak = 0;
    s.score = Math.max(0, s.score - WRONG_POINTS);
    s.hintTicks = 50;
    const why = card.kind === 'dup' ? ENBLOC_LINES.duplicate : target === 2 ? 'Not a duplicate!' : 'Wrong tray!';
    ctx.fx('bad', { x: at.x, y: at.y, text: why });
    // The card goes back to the desk (view animates it from the drop point).
    s.cx = LAYOUT.card.x;
    s.cy = LAYOUT.card.y;
  }
}

function handle(s: EnblocState, i: EnblocInput, ctx: MinigameContext): void {
  s.ptr = { x: i.x, y: i.y };
  if (i.t === 'down') {
    if (!s.card || s.held) return;
    // Grab anywhere: the card keeps its offset from the finger (one-handed friendly).
    s.held = true;
    s.grabDx = s.cx - i.x;
    s.grabDy = s.cy - i.y;
    ctx.fx('pickup');
    return;
  }
  if (!s.held) return;
  s.cx = Math.round(i.x + s.grabDx);
  s.cy = Math.round(i.y + s.grabDy);
  if (i.t === 'up') release(s, { x: i.x, y: i.y }, ctx);
}

// ---------------------------------------------------------------- the sim

export const enblocSim: MinigameSim<EnblocState, EnblocInput> = {
  init(ctx) {
    const rng = ctx.rng;
    const s: EnblocState = {
      faction: ctx.faction,
      tick: 0,
      limitTicks: roundTicks(ROUND_SECONDS, ctx.extraTime),
      trays: [],
      card: null,
      nextCardTick: 0,
      nextId: 1,
      cx: LAYOUT.card.x,
      cy: LAYOUT.card.y,
      held: false,
      grabDx: 0,
      grabDy: 0,
      ptr: { x: 90, y: 200 },
      drop: null,
      chapterQueue: rng.shuffle(ALL_CHAPTERS),
      colourNext: rng.int(0, CHAPTER_COLOURS - 1),
      // Student Left gets duplicate cards from rival splinters (PROPOSAL X15 flavour).
      dupRate: ctx.faction === 'left' ? 0.24 : 0.14,
      bundleDone: false,
      lastWasDup: false,
      score: 0,
      passed: 0,
      streak: 0,
      bestStreak: 0,
      enblocs: 0,
      merges: 0,
      mistakes: 0,
      firstCorrect: false,
      lastGoodTick: 0,
      hintTicks: 0,
      flavour: MINIGAMES.enbloc.flavour[ctx.faction],
      quipIndex: 0,
      moments: [],
      finished: false,
    };
    for (let i = 0; i < 2; i++) {
      const chapter = nextChapter(s, rng);
      s.trays.push({ chapter, colour: 0, count: 0, enblocTick: -1, prevChapter: chapter, prevColour: 0 });
      const tray = s.trays[i] as Tray;
      tray.colour = -1;
      tray.colour = nextColour(s);
      tray.prevColour = tray.colour;
    }
    s.quipIndex = rng.int(0, 7);
    spawn(s, rng);
    return s;
  },

  step(s, inputs, ctx) {
    if (s.finished) return;
    for (const i of inputs) handle(s, i, ctx);
    s.tick++;
    if (s.hintTicks > 0) s.hintTicks--;
    if (!s.card && s.tick >= s.nextCardTick) spawn(s, ctx.rng);
    const left = ticksLeft(s);
    if (left > 0 && left <= 5 * STEP_HZ && left % STEP_HZ === 0) ctx.fx('tick');
    if (left <= 0) {
      s.finished = true;
      s.held = false;
      const grade = gradeFor(s.score, GRADES);
      ctx.fx(grade === 'lapsed' ? 'lose' : 'win');
    }
  },

  hud: (s) => ({ timeLeft: ticksLeft(s) / STEP_HZ, score: s.score }) satisfies HudState,

  done: (s) => s.finished,

  result(s): MinigameResult {
    const score = Math.max(0, Math.round(s.score));
    const grade = gradeFor(score, GRADES);
    const copy = MINIGAMES.enbloc;
    let quip: string;
    if (grade === 'lapsed') quip = s.passed === 0 ? 'Lapsed. The gavel is having a lie down.' : (copy.lose[s.quipIndex % copy.lose.length] as string);
    else quip = copy.win[s.quipIndex % copy.win.length] as string;
    return {
      score,
      grade,
      quip,
      stats: [
        { label: 'Motions passed', value: String(s.passed) },
        { label: 'Moved en bloc', value: String(s.enblocs) },
        { label: 'Wrong trays', value: String(s.mistakes) },
      ],
      moments: s.moments.slice(),
    };
  },
};
