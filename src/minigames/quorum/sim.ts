/**
 * X2 Quorum Pull: the sim. Pure and deterministic: no DOM, no three.js.
 *
 * One verb: steer (floating stick). You walk around the Auditorium floor and delegates near you
 * shuffle away from you. Herd them out through the main doors at the back. The room is quorate
 * while BOTH gauges (people and votes) sit at 50% or more; proxy-holders carry five votes each,
 * so walking them out crashes the votes gauge. Get either gauge under 50% before the bell.
 * A gauge sitting exactly on 50% at the bell is "Schrodinger's quorum".
 *
 * Coordinates are stage pixels (STAGE_W x STAGE_H, origin top-left, y down).
 */
import type { FactionId, MomentKey } from '../../sim/ids';
import { STEP_DT, STEP_HZ, gradeFor, roundTicks, type HudState, type MinigameContext, type MinigameResult, type MinigameSim } from '../../sim/minigame';
import { clamp } from '../../sim/geom';
import { MINIGAMES } from '../../data/content/minigames';

// ---------------------------------------------------------------- inputs

/** The floating stick: a direction vector (-1..1, y down) while held. */
export type QuorumInput = { t: 'stick'; x: number; y: number; on: boolean };

// ---------------------------------------------------------------- tuning

export const ROUND_SECONDS = 75;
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
/** The lit door zone: touching it counts as out, at once. */
export const DOOR_ZONE = { x: ROOM.doorX - ROOM.doorHW - 4, y: ROOM.wallY - 20, w: (ROOM.doorHW + 4) * 2, h: 34 } as const;
export const PLAYER_START = { x: 90, y: 196 };
/** Herding radius around you (stage px, about 2.5 m on the floor). */
export const PUSH_R = 42;
/** Within this of the doors, a recently herded delegate finishes the walk out by themselves. */
export const MAGNET_R = 62;
const PLAYER_SPEED = 44; // px/s at full stick: slower than the crowd, so they stay ahead
const FLEE_SPEED = 52; // px/s, walking away from you
const MAGNET_SPEED = 46; // px/s, finishing the walk out
const DEL_HOME = 10; // px/s, drifting back to their seat
const DEL_R = 7; // body radius
const CALM_TICKS = 90; // unpushed this long -> drift home
const MAGNET_TICKS = 4 * STEP_HZ; // the door pulls anyone herded this recently
const COMBO_TICKS = 4 * STEP_HZ;
const RETURN_START = 12 * STEP_HZ;
const RETURN_EVERY = 8 * STEP_HZ;
const PROXY_VOTES = 2;

/** Grade thresholds [amended, carried, unanimous]. A win is always at least 400. */
export const THRESHOLDS: readonly [number, number, number] = [200, 400, 720];
const WIN_BASE = 300;

const COPY = MINIGAMES.quorum;

// ---------------------------------------------------------------- state

/** A faction, or a plain 'delegate' when it would match the player's own look. */
export type DelegateKind = Exclude<FactionId, 'media'> | 'delegate';

export interface Delegate {
  id: number;
  kind: DelegateKind;
  proxy: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Their seat: where they drift back to. */
  hx: number;
  hy: number;
  /** 'in' the room, or 'out' through the doors. */
  st: 'in' | 'out';
  /** Ticks since last pushed. */
  calm: number;
  /** Tick they last went out (or came back in). */
  at: number;
  /** Ticks left of following a bloc-mate to the door. */
  follow: number;
  /** Small wander offset around the seat. */
  wx: number;
  wy: number;
}

export interface QuorumState {
  tick: number;
  end: number;
  phase: 'play' | 'done';
  won: boolean;
  /** Which gauge crashed first ('votes' | 'people'), once won. */
  crashed: '' | 'votes' | 'people';
  me: { x: number; y: number; vx: number; vy: number; dir: number };
  stick: { x: number; y: number; on: boolean };
  /** True after the first real stick input. */
  started: boolean;
  /** Last tick of useful progress (a doorward push or a walk-out); the demo returns 4 s after it. */
  lastProgress: number;
  dels: Delegate[];
  totalPeople: number;
  totalVotes: number;
  score: number;
  combo: number;
  bestCombo: number;
  lastExit: number;
  exits: number;
  proxiesOut: number;
  returns: number;
  nextReturn: number;
  schrodinger: boolean;
  faction: FactionId;
  /** Deterministic pick for the result quip (0..1). */
  quipPick: number;
  moments: MomentKey[];
}

// ---------------------------------------------------------------- helpers

export const peopleIn = (s: Readonly<QuorumState>): number => s.dels.reduce((n, d) => n + (d.st === 'in' ? 1 : 0), 0);
export const votesIn = (s: Readonly<QuorumState>): number => s.dels.reduce((n, d) => n + (d.st === 'in' ? (d.proxy ? PROXY_VOTES : 1) : 0), 0);
/** The room is quorate while at least half its votes (proxy-holders count double) are in. */
export const quorate = (s: Readonly<QuorumState>): boolean => votesIn(s) * 2 >= s.totalVotes;
export const inDoorZone = (x: number, y: number): boolean =>
  x >= DOOR_ZONE.x && x <= DOOR_ZONE.x + DOOR_ZONE.w && y <= DOOR_ZONE.y + DOOR_ZONE.h;
export const ticksLeft = (s: Readonly<QuorumState>): number => Math.max(0, s.end - s.tick);
/** The ghost-hand demo shows until the first useful push, and again after 4 s without one. */
export const showDemo = (s: Readonly<QuorumState>): boolean => s.phase === 'play' && (!s.started || s.tick - s.lastProgress > 4 * STEP_HZ);
export const inDoorway = (x: number): boolean => Math.abs(x - ROOM.doorX) < ROOM.doorHW - 2;

/** The delegate the player should go for next: nearest proxy-holder still in, else nearest to the doors. */
export function nextTarget(s: Readonly<QuorumState>): Delegate | null {
  let best: Delegate | null = null;
  let bestD = Infinity;
  for (const d of s.dels) {
    if (d.st !== 'in') continue;
    const score = (d.proxy ? -30 : 0) + Math.hypot(d.x - ROOM.doorX, d.y - ROOM.wallY);
    if (score < bestD) {
      bestD = score;
      best = d;
    }
  }
  return best;
}

function moment(s: QuorumState, ctx: MinigameContext, slug: string): void {
  const key = `quorum:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

// ---------------------------------------------------------------- init

const KINDS: readonly DelegateKind[] = ['unity', 'left', 'salt', 'salt', 'grassroots', 'regional', 'observer', 'liberal'];

function init(ctx: MinigameContext): QuorumState {
  const rng = ctx.rng;
  const kinds = rng.shuffle(KINDS).map((k): DelegateKind => (k === ctx.faction ? 'delegate' : k));
  // Two delegates start just in front of you, near the doors (an easy first walk-out); the rest
  // sit further back.
  const seats = [
    { x: 72, y: 150 },
    { x: 108, y: 150 },
    { x: 34, y: 196 },
    { x: 146, y: 196 },
    { x: 58, y: 226 },
    { x: 122, y: 226 },
    { x: 30, y: 250 },
    { x: 150, y: 250 },
  ].map((p, i) => (i < 2 ? p : { x: p.x + rng.range(-6, 6), y: p.y + rng.range(-5, 5) }));
  // Two proxy-holders, never among the easy pair.
  const proxyIdx = new Set(rng.shuffle([2, 3, 4, 5, 6, 7]).slice(0, 2));
  const dels: Delegate[] = kinds.map((kind, i) => {
    const seat = seats[i] as { x: number; y: number };
    return {
      id: i,
      kind,
      proxy: proxyIdx.has(i),
      x: seat.x,
      y: seat.y,
      vx: 0,
      vy: 0,
      hx: seat.x,
      hy: seat.y,
      st: 'in',
      calm: MAGNET_TICKS,
      at: 0,
      follow: 0,
      wx: 0,
      wy: 0,
    };
  });
  const totalVotes = dels.reduce((n, d) => n + (d.proxy ? PROXY_VOTES : 1), 0);
  return {
    tick: 0,
    end: roundTicks(ROUND_SECONDS, ctx.extraTime),
    phase: 'play',
    won: false,
    crashed: '',
    me: { x: PLAYER_START.x, y: PLAYER_START.y, vx: 0, vy: 0, dir: Math.PI },
    stick: { x: 0, y: 0, on: false },
    started: false,
    lastProgress: 0,
    dels,
    totalPeople: dels.length,
    totalVotes,
    score: 0,
    combo: 0,
    bestCombo: 0,
    lastExit: -9999,
    exits: 0,
    proxiesOut: 0,
    returns: 0,
    nextReturn: RETURN_START,
    schrodinger: false,
    faction: ctx.faction,
    quipPick: rng.next(),
    moments: [],
  };
}

// ---------------------------------------------------------------- step

function handle(s: QuorumState, i: QuorumInput): void {
  if (i.t !== 'stick') return;
  const m = Math.hypot(i.x, i.y);
  const k = m > 1 ? 1 / m : 1;
  s.stick.x = Number.isFinite(i.x) ? i.x * k : 0;
  s.stick.y = Number.isFinite(i.y) ? i.y * k : 0;
  s.stick.on = i.on;
  if (!i.on) {
    s.stick.x = 0;
    s.stick.y = 0;
  }
  if (i.on && m > 0.25) s.started = true;
}

function exitDelegate(s: QuorumState, d: Delegate, ctx: MinigameContext): void {
  d.st = 'out';
  d.at = s.tick;
  d.vx = 0;
  d.vy = 0;
  s.exits++;
  s.lastProgress = s.tick;
  s.combo = s.tick - s.lastExit <= COMBO_TICKS ? s.combo + 1 : 1;
  s.bestCombo = Math.max(s.bestCombo, s.combo);
  s.lastExit = s.tick;
  const pts = (d.proxy ? 60 : 20) + (s.combo - 1) * 10;
  s.score += pts;
  ctx.fx(d.proxy ? 'score' : 'good', { x: Math.round(d.x), y: Math.round(d.y), pts, proxy: d.proxy, combo: s.combo, kind: d.kind });
  if (d.proxy) {
    s.proxiesOut++;
    moment(s, ctx, 'proxy-walkout');
  }
  if (d.kind === 'salt') {
    ctx.fx('chant', { x: Math.round(d.x) });
    moment(s, ctx, 'stood-outside');
  }
  // Blocs move together: bloc-mates nearby follow towards the doors for a moment.
  for (const o of s.dels) {
    if (o.st === 'in' && o.kind === d.kind && Math.hypot(o.x - d.x, o.y - d.y) < 40) o.follow = 30;
  }
}

function returnOne(s: QuorumState, ctx: MinigameContext): void {
  // The regular delegate who left longest ago wanders back in (never a proxy-holder).
  let back: Delegate | null = null;
  for (const d of s.dels) if (d.st === 'out' && !d.proxy && s.tick - d.at > 3 * STEP_HZ && (!back || d.at < back.at)) back = d;
  if (!back) return;
  back.st = 'in';
  back.at = s.tick;
  back.x = ROOM.doorX + (back.id % 2 ? 8 : -8);
  back.y = DOOR_ZONE.y + DOOR_ZONE.h + 8;
  back.vx = 0;
  back.vy = 20;
  back.calm = MAGNET_TICKS;
  back.follow = 0;
  s.returns++;
  s.combo = 0;
  ctx.fx('bad', { x: Math.round(back.x), y: Math.round(back.y), back: true });
}

function moveDelegates(s: QuorumState, ctx: MinigameContext): void {
  const me = s.me;
  const rng = ctx.rng;
  const doorPt = { x: ROOM.doorX, y: ROOM.wallY - 10 };
  for (const d of s.dels) {
    if (d.st !== 'in') continue;
    const dx = d.x - me.x;
    const dy = d.y - me.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    const tx = doorPt.x - d.x;
    const ty = doorPt.y - d.y;
    const tl = Math.hypot(tx, ty) || 0.001;
    let wantX = 0;
    let wantY = 0;
    let active = false;
    if (dist < PUSH_R) {
      // Walk steadily away from you, bent towards the doors (never scattered sideways).
      const ax = dx / dist;
      const ay = dy / dist;
      const toward = ax * (tx / tl) + ay * (ty / tl);
      const k = toward > -0.2 ? 0.6 : 0.3; // pushed doorward: lean hard into the doors
      let fx = ax * (1 - k) + (tx / tl) * k;
      let fy = ay * (1 - k) + (ty / tl) * k;
      const fl = Math.hypot(fx, fy) || 1;
      fx /= fl;
      fy /= fl;
      wantX = fx * FLEE_SPEED;
      wantY = fy * FLEE_SPEED;
      d.calm = 0;
      active = true;
      if (fy < -0.2) s.lastProgress = s.tick;
    } else {
      d.calm++;
    }
    if (d.follow > 0) {
      d.follow--;
      d.calm = Math.min(d.calm, 1);
    }
    // Near the doors, anyone herded recently finishes the walk out by themselves.
    if (tl < MAGNET_R && d.calm < MAGNET_TICKS) {
      wantX = (tx / tl) * MAGNET_SPEED;
      wantY = (ty / tl) * MAGNET_SPEED;
      active = true;
    } else if (d.follow > 0 && !active) {
      wantX = (tx / tl) * MAGNET_SPEED;
      wantY = (ty / tl) * MAGNET_SPEED;
      active = true;
    }
    if (!active && d.calm > CALM_TICKS) {
      // Drift back to the seat (the air-con is nicer there).
      if (s.tick % 90 === d.id * 9) {
        d.wx = rng.range(-5, 5);
        d.wy = rng.range(-4, 4);
      }
      const hx = d.hx + d.wx - d.x;
      const hy = d.hy + d.wy - d.y;
      const hl = Math.hypot(hx, hy);
      if (hl > 1.5) {
        const v = Math.min(DEL_HOME, hl * 2);
        wantX = (hx / hl) * v;
        wantY = (hy / hl) * v;
      }
    }
    // Personal space (light, so a crowd still moves as one).
    for (const o of s.dels) {
      if (o === d || o.st !== 'in') continue;
      const ox = d.x - o.x;
      const oy = d.y - o.y;
      const od = Math.hypot(ox, oy);
      if (od < DEL_R * 2 && od > 0.001) {
        wantX += (ox / od) * 20;
        wantY += (oy / od) * 20;
      }
    }
    const blend = active ? 0.25 : 0.1;
    d.vx += (wantX - d.vx) * blend;
    d.vy += (wantY - d.vy) * blend;
    d.x += d.vx * STEP_DT;
    d.y += d.vy * STEP_DT;
    d.x = clamp(d.x, ROOM.left, ROOM.right);
    d.y = Math.min(d.y, ROOM.bottom);
    if (inDoorZone(d.x, d.y)) {
      exitDelegate(s, d, ctx);
      continue;
    }
    if (d.y < ROOM.wallY + DEL_R) {
      // Along the back wall: slide towards the doorway.
      d.y = ROOM.wallY + DEL_R;
      if (d.vy < 0) d.vy = 0;
      if (d.calm < MAGNET_TICKS) d.x += Math.sign(ROOM.doorX - d.x) * 0.6;
    }
  }
}

function step(s: QuorumState, inputs: readonly QuorumInput[], ctx: MinigameContext): void {
  if (s.phase === 'done') return;
  for (const i of inputs) handle(s, i);
  // You.
  const me = s.me;
  me.vx = s.stick.x * PLAYER_SPEED;
  me.vy = s.stick.y * PLAYER_SPEED;
  me.x = clamp(me.x + me.vx * STEP_DT, ROOM.left, ROOM.right);
  me.y = clamp(me.y + me.vy * STEP_DT, ROOM.wallY + 8, ROOM.bottom + 6);
  if (Math.hypot(me.vx, me.vy) > 4) me.dir = Math.atan2(me.vx, me.vy);
  moveDelegates(s, ctx);
  s.tick++;
  if (s.combo > 0 && s.tick - s.lastExit > COMBO_TICKS) s.combo = 0;
  // Inquorate?
  const v = votesIn(s);
  if (v * 2 < s.totalVotes) {
    s.won = true;
    s.crashed = 'votes';
    s.score += WIN_BASE + Math.floor(ticksLeft(s) / STEP_HZ) * 6;
    s.phase = 'done';
    moment(s, ctx, 'inquorate');
    ctx.fx('win');
    return;
  }
  // Delegates wander back in for the air-con.
  if (s.tick >= s.nextReturn) {
    s.nextReturn = s.tick + RETURN_EVERY;
    returnOne(s, ctx);
  }
  if (s.tick >= s.end) {
    s.phase = 'done';
    s.schrodinger = v * 2 === s.totalVotes;
    if (s.schrodinger) moment(s, ctx, 'schrodinger');
    ctx.fx('gavel');
    ctx.fx('lose');
  }
}

// ---------------------------------------------------------------- hud and result

function hud(s: Readonly<QuorumState>): HudState {
  return { timeLeft: ticksLeft(s) / STEP_HZ, score: s.score, status: 'Get under half' };
}

const pick = <T>(a: readonly T[], r: number): T => a[Math.min(a.length - 1, Math.floor(r * a.length))] as T;

function quipFor(s: Readonly<QuorumState>): string {
  const L = COPY.lose;
  if (s.won) {
    if (s.proxiesOut >= 2) return COPY.win[2] as string;
    // Empty-the-room quips only (the fill-the-room lines are for a mode we do not run).
    return pick([COPY.win[0], COPY.win[3], COPY.win[4], COPY.win[6], COPY.win[7]] as string[], s.quipPick);
  }
  if (s.schrodinger) return pick([L[0], L[4]] as string[], s.quipPick);
  if (s.exits === 0) return L[5] as string;
  if (s.proxiesOut === 0) return L[2] as string;
  if (s.returns > 0) return pick([L[1], L[6]] as string[], s.quipPick);
  return pick([L[3], L[7]] as string[], s.quipPick);
}

function result(s: Readonly<QuorumState>): MinigameResult {
  const secs = Math.floor(ticksLeft(s) / STEP_HZ);
  let score = Math.max(0, Math.round(s.score));
  if (!s.won) score = Math.min(score, THRESHOLDS[0] - 10);
  if (s.schrodinger) score = Math.max(score, THRESHOLDS[0]);
  if (s.won) score = Math.max(score, THRESHOLDS[1]);
  const grade = s.won || s.schrodinger ? gradeFor(score, THRESHOLDS) : 'lapsed';
  const stats = [
    { label: 'Walked out', value: String(s.exits) },
    { label: 'Proxies out', value: `${s.proxiesOut} of 2` },
    s.won
      ? { label: 'Time left', value: `0:${String(secs).padStart(2, '0')}` }
      : { label: 'Back for air-con', value: String(s.returns) },
  ];
  return {
    score,
    grade,
    ...(s.schrodinger && !s.won ? { gradeLabel: COPY.jokeGrade as string } : {}),
    quip: quipFor(s),
    headline: COPY.flavour[s.faction],
    stats,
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
