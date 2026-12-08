/**
 * X2 Quorum Pull: the sim. Pure and deterministic: no DOM, no three.js.
 *
 * One verb: steer (floating stick). Walk up to delegates and they follow you in a short line (up
 * to three at a time). Lead them to the lit main doors: when you (or anyone in your line) reach
 * the door zone, your line walks out, and counts at once. The room is quorate while at least half
 * of its ten delegates are in; get it under five before the bell. Exactly five at the bell is
 * "Schrodinger's quorum". Score = 100 per person led out (+10 a second left on a win): the HUD
 * shows exactly the score the result card gives.
 *
 * Coordinates are stage pixels (STAGE_W x STAGE_H, origin top-left, y down).
 */
import type { FactionId, MomentKey } from '../../sim/ids';
import { STEP_DT, STEP_HZ, roundTicks, type Grade, type HudState, type MinigameContext, type MinigameResult, type MinigameSim } from '../../sim/minigame';
import { clamp } from '../../sim/geom';
import { MINIGAMES } from '../../data/content/minigames';

// ---------------------------------------------------------------- inputs

/** The floating stick: a direction vector (-1..1, y down) while held. */
export type QuorumInput = { t: 'stick'; x: number; y: number; on: boolean };

// ---------------------------------------------------------------- tuning

export const ROUND_SECONDS = 45;
/** Layout in stage px. Exported so the view draws exactly what the sim uses. */
export const ROOM = {
  /** Floor line of the back wall (the doors are in it). */
  wallY: 100,
  left: 12,
  right: 168,
  bottom: 278,
  doorX: 90,
  /** Half-width of the open doorway. */
  doorHW: 28,
} as const;
/** The lit door zone in front of the doors. */
export const DOOR_ZONE = { x: ROOM.doorX - ROOM.doorHW - 4, y: ROOM.wallY - 20, w: (ROOM.doorHW + 4) * 2, h: 44 } as const;
export const PLAYER_START = { x: 90, y: 200 };
/** Delegates this close to you join your line (stage px). Shown as your ring. */
export const FOLLOW_R = 26;
export const MAX_FOLLOWERS = 2;
export const PEOPLE = 10;
const PLAYER_SPEED = 50; // px/s at full stick
const FOLLOW_SPEED = 70; // px/s, catching up with the line
const SPACING = 14; // px between people in the line
const WALK_OUT = 50; // px/s, walking out through the doors
const RETURN_FIRST = 12 * STEP_HZ;
const RETURN_EVERY = 8 * STEP_HZ;
export const RETURN_MAX = 3;
const STUCK = 5 * STEP_HZ;
export const POINTS_OUT = 100;
/** Per person led out (net) when the room is still quorate at the bell: half a win's rate. */
export const POINTS_LOSS = 50;
/** How many must leave (net) to get the room under half. */
export const NEEDED = PEOPLE - Math.ceil(PEOPLE / 2) + 1;
const POINTS_SECOND = 10;
/** Unanimous needs a win with this score or more; any other win is carried. */
/** A win with at least this many seconds left is carried unanimously (three stars). */
export const FAST_LEFT = 20;

const COPY = MINIGAMES.quorum;

// ---------------------------------------------------------------- state

/** A faction, or a plain 'delegate' when it would match the player's own look. */
export type DelegateKind = Exclude<FactionId, 'media'> | 'delegate';

export interface Delegate {
  id: number;
  kind: DelegateKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Their seat. */
  hx: number;
  hy: number;
  /** in (seated or walking back), follow (in your line), leaving (walking out; counted), out. */
  st: 'in' | 'follow' | 'leaving' | 'out';
  /** Place in your line (0 = right behind you). */
  slot: number;
  /** Tick of the last change of state. */
  at: number;
}

export interface QuorumState {
  tick: number;
  end: number;
  phase: 'play' | 'done';
  won: boolean;
  me: { x: number; y: number; vx: number; vy: number; dir: number };
  stick: { x: number; y: number; on: boolean };
  /** True after the first stick input (ends the opening demo). */
  started: boolean;
  /** Last tick of progress (someone joined your line or walked out). */
  lastProgress: number;
  dels: Delegate[];
  score: number;
  exits: number;
  returns: number;
  nextReturn: number;
  schrodinger: boolean;
  faction: FactionId;
  /** Deterministic pick for the result quip (0..1). */
  quipPick: number;
  moments: MomentKey[];
}

// ---------------------------------------------------------------- helpers

/** People still counted in the room (seated or in your line). */
export const peopleIn = (s: Readonly<QuorumState>): number => s.dels.reduce((n, d) => n + (d.st === 'in' || d.st === 'follow' ? 1 : 0), 0);
export const followers = (s: Readonly<QuorumState>): number => s.dels.reduce((n, d) => n + (d.st === 'follow' ? 1 : 0), 0);
export const quorate = (s: Readonly<QuorumState>): boolean => peopleIn(s) * 2 >= PEOPLE;
export const inDoorZone = (x: number, y: number): boolean =>
  x >= DOOR_ZONE.x && x <= DOOR_ZONE.x + DOOR_ZONE.w && y <= DOOR_ZONE.y + DOOR_ZONE.h;
export const ticksLeft = (s: Readonly<QuorumState>): number => Math.max(0, s.end - s.tick);
/** The hint (ghost hand + arrow) shows before the first input and after 5 s without progress. */
export const showDemo = (s: Readonly<QuorumState>): boolean => s.phase === 'play' && (!s.started || s.tick - s.lastProgress > STUCK);
/** Where to walk to reach the doors. */
export const DOOR_PT = { x: ROOM.doorX, y: ROOM.wallY + 10 };

/** The nearest seated delegate, or null. */
export function nearestFree(s: Readonly<QuorumState>): Delegate | null {
  let best: Delegate | null = null;
  let bestD = Infinity;
  for (const d of s.dels) {
    if (d.st !== 'in') continue;
    const dd = Math.hypot(d.x - s.me.x, d.y - s.me.y);
    if (dd < bestD) {
      bestD = dd;
      best = d;
    }
  }
  return best;
}

/** Who to collect next, or null when it is time to head for the doors. */
export function nextTarget(s: Readonly<QuorumState>): Delegate | null {
  if (followers(s) >= MAX_FOLLOWERS) return null;
  return nearestFree(s);
}

function moment(s: QuorumState, ctx: MinigameContext, slug: string): void {
  const key = `quorum:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

// ---------------------------------------------------------------- init

const KINDS: readonly DelegateKind[] = ['unity', 'unity', 'left', 'left', 'salt', 'salt', 'grassroots', 'regional', 'observer', 'liberal'];
/** Seats: spread out, two close to the doors for an easy start. */
const SEATS = [
  { x: 72, y: 150 },
  { x: 108, y: 150 },
  { x: 30, y: 186 },
  { x: 150, y: 186 },
  { x: 44, y: 222 },
  { x: 90, y: 238 },
  { x: 136, y: 222 },
  { x: 28, y: 258 },
  { x: 90, y: 272 },
  { x: 152, y: 258 },
];

function init(ctx: MinigameContext): QuorumState {
  const rng = ctx.rng;
  const kinds = rng.shuffle(KINDS).map((k): DelegateKind => (k === ctx.faction ? 'delegate' : k));
  const dels: Delegate[] = kinds.map((kind, i) => {
    const seat = SEATS[i] as { x: number; y: number };
    const x = seat.x + (i < 2 ? 0 : Math.round(rng.range(-5, 5)));
    const y = seat.y + (i < 2 ? 0 : Math.round(rng.range(-4, 4)));
    return { id: i, kind, x, y, vx: 0, vy: 0, hx: x, hy: y, st: 'in', slot: 0, at: 0 };
  });
  return {
    tick: 0,
    end: roundTicks(ROUND_SECONDS, ctx.extraTime),
    phase: 'play',
    won: false,
    me: { x: PLAYER_START.x, y: PLAYER_START.y, vx: 0, vy: 0, dir: Math.PI },
    stick: { x: 0, y: 0, on: false },
    started: false,
    lastProgress: 0,
    dels,
    score: 0,
    exits: 0,
    returns: 0,
    nextReturn: RETURN_FIRST,
    schrodinger: false,
    faction: ctx.faction,
    quipPick: rng.next(),
    moments: [],
  };
}

// ---------------------------------------------------------------- step

function handle(s: QuorumState, i: QuorumInput): void {
  if (i.t !== 'stick') return;
  const x = Number.isFinite(i.x) ? i.x : 0;
  const y = Number.isFinite(i.y) ? i.y : 0;
  const m = Math.hypot(x, y);
  const k = m > 1 ? 1 / m : 1;
  s.stick.on = i.on;
  s.stick.x = i.on ? x * k : 0;
  s.stick.y = i.on ? y * k : 0;
  if (i.on && m > 0.25) s.started = true;
}

/** Move `d` towards (tx, ty) at up to `speed`, easing in over the last few px. */
function walkTo(d: Delegate, tx: number, ty: number, speed: number): void {
  const dx = tx - d.x;
  const dy = ty - d.y;
  const l = Math.hypot(dx, dy);
  const v = l < 0.5 ? 0 : Math.min(speed, l * 6);
  const wx = l > 0 ? (dx / l) * v : 0;
  const wy = l > 0 ? (dy / l) * v : 0;
  d.vx += (wx - d.vx) * 0.3;
  d.vy += (wy - d.vy) * 0.3;
  d.x += d.vx * STEP_DT;
  d.y += d.vy * STEP_DT;
}

/** A follower reaches the doors: counted out now, then walks on through them. */
function leave(s: QuorumState, d: Delegate, ctx: MinigameContext): void {
  d.st = 'leaving';
  d.at = s.tick;
  s.exits++;
  // The score is settled when the round ends (see finish): led out net of those who came back.
  s.lastProgress = s.tick;
  ctx.fx('good', { x: Math.round(d.x), y: Math.round(d.y) });
  if (d.kind === 'salt') moment(s, ctx, 'stood-outside');
}

function moveDelegates(s: QuorumState, ctx: MinigameContext): void {
  const me = s.me;
  const line = s.dels.filter((d) => d.st === 'follow').sort((a, b) => a.slot - b.slot);
  line.forEach((d, i) => (d.slot = i));
  // Anyone seated within reach joins the back of your line.
  for (const d of s.dels) {
    if (d.st !== 'in' || line.length >= MAX_FOLLOWERS) continue;
    if (Math.hypot(d.x - me.x, d.y - me.y) < FOLLOW_R) {
      d.st = 'follow';
      d.slot = line.length;
      d.at = s.tick;
      line.push(d);
      s.lastProgress = s.tick;
      ctx.fx('tap', { x: Math.round(d.x), y: Math.round(d.y) });
    }
  }
  // The line: each walks behind the one in front at a fixed spacing.
  let lx = me.x;
  let ly = me.y;
  for (const d of line) {
    const dx = d.x - lx;
    const dy = d.y - ly;
    const l = Math.hypot(dx, dy) || 1;
    if (l > SPACING) walkTo(d, lx + (dx / l) * SPACING, ly + (dy / l) * SPACING, FOLLOW_SPEED);
    else {
      d.vx *= 0.7;
      d.vy *= 0.7;
    }
    d.x = clamp(d.x, ROOM.left, ROOM.right);
    d.y = clamp(d.y, ROOM.wallY + 4, ROOM.bottom);
    lx = d.x;
    ly = d.y;
  }
  // At the doors your whole line walks out.
  if (line.some((d) => inDoorZone(d.x, d.y)) || (line.length && inDoorZone(me.x, me.y))) for (const d of line) leave(s, d, ctx);
  for (const d of s.dels) {
    if (d.st === 'leaving') {
      walkTo(d, ROOM.doorX, DOOR_ZONE.y - 10, WALK_OUT);
      if (d.y < DOOR_ZONE.y || s.tick - d.at > 2 * STEP_HZ) {
        d.st = 'out';
        d.at = s.tick;
      }
    } else if (d.st === 'in') {
      // Seated people sit still; a returner walks back to their seat.
      if (Math.hypot(d.hx - d.x, d.hy - d.y) > 1) walkTo(d, d.hx, d.hy, 30);
      else {
        d.vx = 0;
        d.vy = 0;
      }
    }
  }
}

function returnOne(s: QuorumState, ctx: MinigameContext): void {
  if (s.returns >= RETURN_MAX) return;
  let back: Delegate | null = null;
  for (const d of s.dels) if (d.st === 'out' && (!back || d.at < back.at)) back = d;
  if (!back) return;
  back.st = 'in';
  back.at = s.tick;
  back.x = ROOM.doorX;
  back.y = DOOR_ZONE.y + DOOR_ZONE.h + 4;
  back.vx = 0;
  back.vy = 0;
  s.returns++;
  ctx.fx('back', { x: Math.round(back.x), y: Math.round(back.y) });
}

function step(s: QuorumState, inputs: readonly QuorumInput[], ctx: MinigameContext): void {
  if (s.phase === 'done') return;
  for (const i of inputs) handle(s, i);
  const me = s.me;
  me.vx = s.stick.x * PLAYER_SPEED;
  me.vy = s.stick.y * PLAYER_SPEED;
  me.x = clamp(me.x + me.vx * STEP_DT, ROOM.left, ROOM.right);
  me.y = clamp(me.y + me.vy * STEP_DT, ROOM.wallY + 4, ROOM.bottom + 6);
  if (Math.hypot(me.vx, me.vy) > 4) me.dir = Math.atan2(me.vx, me.vy);
  moveDelegates(s, ctx);
  s.tick++;
  const p = peopleIn(s);
  if (p * 2 < PEOPLE) {
    s.won = true;
    s.score = POINTS_OUT * ledNet(s) + Math.floor(ticksLeft(s) / STEP_HZ) * POINTS_SECOND;
    s.phase = 'done';
    moment(s, ctx, 'inquorate');
    ctx.fx('win');
    return;
  }
  if (s.tick >= s.nextReturn) {
    s.nextReturn = s.tick + RETURN_EVERY;
    returnOne(s, ctx);
  }
  if (s.tick >= s.end) {
    s.phase = 'done';
    s.schrodinger = p * 2 === PEOPLE;
    s.score = POINTS_LOSS * ledNet(s);
    if (s.schrodinger) moment(s, ctx, 'schrodinger');
    ctx.fx('lose');
  }
}

// ---------------------------------------------------------------- hud and result

/** How many more must leave before the room is under half, in words. */
export function toGo(s: Readonly<QuorumState>): number {
  return Math.max(0, NEEDED - ledNet(s));
}

/** Led out, net of those who came back (always PEOPLE - peopleIn). */
export function ledNet(s: Readonly<QuorumState>): number {
  return s.exits - s.returns;
}

export function toGoText(s: Readonly<QuorumState>): string {
  const n = toGo(s);
  return n === 0 ? 'Done!' : `${n} more to go`;
}

function hud(s: Readonly<QuorumState>): HudState {
  return { timeLeft: ticksLeft(s) / STEP_HZ, score: null, status: toGoText(s) };
}

const pick = <T>(a: readonly T[], r: number): T => a[Math.min(a.length - 1, Math.floor(r * a.length))] as T;

function quipFor(s: Readonly<QuorumState>): string {
  const L = COPY.lose;
  if (s.won) return pick([COPY.win[0], COPY.win[3], COPY.win[4], COPY.win[6], COPY.win[7]] as string[], s.quipPick);
  if (s.schrodinger) return pick([L[0], L[4]] as string[], s.quipPick);
  if (s.exits === 0) return L[5] as string;
  if (s.returns > 0) return pick([L[1], L[6]] as string[], s.quipPick);
  return pick([L[3], L[7]] as string[], s.quipPick);
}

function gradeOf(s: Readonly<QuorumState>): Grade {
  if (s.won) return ticksLeft(s) >= FAST_LEFT * STEP_HZ ? 'unanimous' : 'carried';
  if (s.schrodinger || PEOPLE - peopleIn(s) >= 3) return 'amended';
  return 'lapsed';
}

function result(s: Readonly<QuorumState>): MinigameResult {
  const secs = Math.floor(ticksLeft(s) / STEP_HZ);
  return {
    score: s.score,
    grade: gradeOf(s),
    ...(s.schrodinger && !s.won ? { gradeLabel: COPY.jokeGrade as string } : {}),
    quip: quipFor(s),
    ...(s.won ? { headline: COPY.flavour[s.faction] } : {}),
    stats: [
      { label: 'Led out', value: String(s.exits) },
      { label: 'Needed', value: String(NEEDED) },
      s.won ? { label: 'Time left', value: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` } : { label: 'Came back', value: String(s.returns) },
    ],
    moments: [...s.moments],
  };
}

export const quorumSim: MinigameSim<QuorumState, QuorumInput> = {
  init,
  step,
  hud,
  done: (s) => s.phase === 'done',
  result,
};
