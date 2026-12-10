/**
 * X2 Quorum Pull: the sim. Pure and deterministic: no DOM, no three.js.
 *
 * One verb: steer (floating stick). Walk past delegates and they join your line (everyone can be
 * collected; the line trails your footsteps, conga style). Lead them to the lit main doors: when
 * you (or anyone in your line) reach the door zone, your line walks out, and counts at once. Eight
 * must leave (net), so it takes two or three trips: anyone more than six places back (or the last
 * in line while you stand about) drifts off after 3 s (their dot blinks first) and sits down, and
 * two door stewards patrol across the aisle: walking your line through a steward's zone sends the
 * last two back to their seats. From 12 s a leaver may wander back in (at most three, 8 s apart):
 * they walk in slowly, pause just inside with a "?" for 2 s, then sit; walk past to collect them.
 * Exactly five in at the bell is "Schrodinger's quorum". Score = 100 per person led out (+10 a second left on a win): the HUD
 * shows exactly the score the result card gives. When the eighth leaves the clock stops and a short
 * beat plays (phase 'won': the counter reads 8/8, the view shows "QUORUM BROKEN") before the card.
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
export const PLAYER_START = { x: 90, y: 140 };
/** Delegates this close to you join your line (stage px). Shown as your ring. */
export const FOLLOW_R = 26;
export const PEOPLE = 10;
/** No cap: everyone can join your line (no unexplained statues). */
export const MAX_FOLLOWERS = PEOPLE;
export const PLAYER_SPEED = 42; // px/s at full stick
const FOLLOW_SPEED = 90; // px/s, catching up with the line
/** Footstep distance between people in the line (conga spacing). */
export const SPACING = 22;
const TRAIL_MAX = 130;
const WALK_OUT = 60; // px/s, walking out through the doors
/** Clearance between a body and the back wall (no one stands inside the brick). */
export const WALL_PAD = 10;
/** Half-width of the walkable doorway (inside the jambs). */
export const DOOR_IN = ROOM.doorHW - 6;
export const RETURN_FIRST = 12 * STEP_HZ;
export const RETURN_EVERY = 8 * STEP_HZ;
export const RETURN_MAX = 3;
/** Followers further back than this many places drift off. */
export const KEEP = 6;
/** A drifting follower blinks this long, then sits down. */
export const PEEL_TICKS = 3 * STEP_HZ;
/** Standing about this long starts the last follower drifting. */
export const DAWDLE = 3 * STEP_HZ;
/** Someone sent back to a seat can't be collected again for this long. */
const REJOIN_COOL = 2 * STEP_HZ;
/** Door stewards: patrol rows, the half-width of their beat, speed, zone radius and rest after a catch. */
export const STEWARD_ROWS = [172, 226] as const;
export const STEWARD_BEAT = { x0: 58, x1: 122 } as const;
const STEWARD_SPEED = 9;
export const STEWARD_R = 12;
export const STEWARD_COOL = 4 * STEP_HZ;
/** Your line inside a steward's zone this long (the warning ring) sends the last two back. */
export const STEWARD_WARN = 1 * STEP_HZ;
/** The round's first catch is slower and plainer (2 s of warning), so the rule is seen before it bites. */
export const STEWARD_WARN_FIRST = 2 * STEP_HZ;
/** The warning a steward gives now (the first catch of a round is the slow one). */
export const stewardWarn = (s: Readonly<QuorumState>): number => (s.caught === 0 ? STEWARD_WARN_FIRST : STEWARD_WARN);
/** The beat between breaking quorum and the result card (clock stopped). */
export const CELEBRATE = Math.round(0.8 * STEP_HZ);
/** How long the HUD counter shows the line a steward just sent back ("-2"). */
export const CATCH_SHOW = 2 * STEP_HZ;
/** The doors glow this long before someone walks back in. */
export const RETURN_TELL = Math.round(1.5 * STEP_HZ);
/** Stick dead zone (a resting thumb must not creep you into a wall). */
const DEAD = 0.2;
/** A returner walks in this slowly, then pauses (with a "?") this long before sitting. */
const RETURN_SPEED = 16;
export const RETURN_PAUSE = 2 * STEP_HZ;
/** Where a returner pauses, just inside the doors. */
export const RETURN_SPOT = { x: ROOM.doorX, y: ROOM.wallY + 30 };
const STUCK = 5 * STEP_HZ;
export const POINTS_OUT = 100;
/** Per person led out (net) when the room is still quorate at the bell: half a win's rate. */
export const POINTS_LOSS = 50;
/** How many must leave (net) to get the room under half. */
export const NEEDED = 8;
const POINTS_SECOND = 10;
/** Unanimous needs a win with this score or more; any other win is carried. */
/** A win with at least this many seconds left is carried unanimously (three stars). */
export const FAST_LEFT = 24;
/** A lost round with at least this many led out (net) still gets one star. */
export const AMENDED_NET = 4;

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
  /** in (seated or walking to a seat), follow (in your line), leaving (walking out; counted), out,
   * back (a returner walking in / pausing just inside with a "?"; collectable). */
  st: 'in' | 'follow' | 'leaving' | 'out' | 'back';
  /** Ticks a returner has paused just inside. */
  pause: number;
  /** Ticks a follower has been drifting off (0 = not). */
  peel: number;
  /** Tick until which they can't be collected (just sent back to a seat). */
  cool: number;
  /** Place in your line (0 = right behind you). */
  slot: number;
  /** Tick of the last change of state. */
  at: number;
}

export interface QuorumState {
  tick: number;
  end: number;
  /** play; won (the short beat after quorum breaks, clock stopped); done. */
  phase: 'play' | 'won' | 'done';
  won: boolean;
  /** Tick quorum broke (the clock stops there), or -1. */
  wonAt: number;
  /** Tick of the latest steward catch and how many it sent back (the HUD shows "-2"). */
  lastCatch: number;
  lastCatchN: number;
  me: { x: number; y: number; vx: number; vy: number; dir: number };
  /** Door stewards patrolling across the aisle (dir +1 / -1; cool = tick until they can catch again). */
  stewards: { x: number; y: number; dir: number; cool: number; warn: number }[];
  /** Tick a return is announced for (the doors glow until then), or -1. */
  returnAt: number;
  /** Tick of the latest return (the counter shows "+1 back" for a moment). */
  lastBack: number;
  /** Followers sent back by stewards / drifted off (the result names the cause). */
  stewardLost: number;
  /** Steward catches this round (the first one warns longer). */
  caught: number;
  drifted: number;
  /** Ticks you have stood about with a line. */
  still: number;
  /** Ticks with no finger on the stick (the result quip names idling as the cause). */
  idle: number;
  /** Your recent footsteps (newest first, about 2 px apart): the line walks along them. */
  trail: { x: number; y: number }[];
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
export const peopleIn = (s: Readonly<QuorumState>): number => s.dels.reduce((n, d) => n + (d.st === 'in' || d.st === 'follow' || d.st === 'back' ? 1 : 0), 0);
/** Seated, sitting down or a returner: walk past to collect. */
export const collectable = (d: Readonly<Delegate>, tick = Infinity): boolean => (d.st === 'in' || d.st === 'back') && tick >= d.cool;
export const followers = (s: Readonly<QuorumState>): number => s.dels.reduce((n, d) => n + (d.st === 'follow' ? 1 : 0), 0);
export const quorate = (s: Readonly<QuorumState>): boolean => ledNet(s) < NEEDED;
export const inDoorZone = (x: number, y: number): boolean =>
  x >= DOOR_ZONE.x && x <= DOOR_ZONE.x + DOOR_ZONE.w && y <= DOOR_ZONE.y + DOOR_ZONE.h;
export const ticksLeft = (s: Readonly<QuorumState>): number => Math.max(0, s.end - (s.wonAt >= 0 ? s.wonAt : s.tick));
/** The hint (ghost hand + arrow) shows before the first input and after 5 s without progress. */
export const showDemo = (s: Readonly<QuorumState>): boolean => s.phase === 'play' && (!s.started || s.tick - s.lastProgress > STUCK);
/** Where to walk to reach the doors. */
export const DOOR_PT = { x: ROOM.doorX, y: ROOM.wallY + 10 };

/** The nearest seated delegate, or null. */
export function nearestFree(s: Readonly<QuorumState>): Delegate | null {
  let best: Delegate | null = null;
  let bestD = Infinity;
  for (const d of s.dels) {
    if (!collectable(d, s.tick)) continue;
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
  if (followers(s) >= Math.min(KEEP, toGo(s))) return null;
  return nearestFree(s);
}

function moment(s: QuorumState, ctx: MinigameContext, slug: string): void {
  const key = `quorum:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

// ---------------------------------------------------------------- init

const KINDS: readonly DelegateKind[] = ['unity', 'unity', 'left', 'left', 'salt', 'salt', 'grassroots', 'grassroots', 'observer', 'liberal'];
/** Seats: spread over the hall (clear of the stewards' rows), so one pass can't collect everyone. */
export const SEATS_AT: readonly { x: number; y: number }[] = [
  { x: 24, y: 128 },
  { x: 156, y: 128 },
  { x: 28, y: 198 },
  { x: 152, y: 198 },
  { x: 90, y: 199 },
  { x: 24, y: 256 },
  { x: 66, y: 252 },
  { x: 114, y: 252 },
  { x: 156, y: 256 },
  { x: 90, y: 276 },
];

function init(ctx: MinigameContext): QuorumState {
  const rng = ctx.rng;
  const kinds = rng.shuffle(KINDS).map((k): DelegateKind => (k === ctx.faction ? 'delegate' : k));
  const dels: Delegate[] = kinds.map((kind, i) => {
    const seat = SEATS_AT[i] as { x: number; y: number };
    const x = seat.x + Math.round(rng.range(-4, 4));
    const y = seat.y + Math.round(rng.range(-3, 3));
    return { id: i, kind, x, y, vx: 0, vy: 0, hx: x, hy: y, st: 'in', slot: 0, at: 0, pause: 0, peel: 0, cool: 0 };
  });
  return {
    tick: 0,
    end: roundTicks(ROUND_SECONDS, ctx.extraTime),
    phase: 'play',
    won: false,
    wonAt: -1,
    lastCatch: -999,
    lastCatchN: 0,
    me: { x: PLAYER_START.x, y: PLAYER_START.y, vx: 0, vy: 0, dir: Math.PI },
    trail: [{ x: PLAYER_START.x, y: PLAYER_START.y }],
    stewards: STEWARD_ROWS.map((y, i) => ({ x: i === 0 ? STEWARD_BEAT.x0 + 10 : STEWARD_BEAT.x1 - 10, y, dir: i === 0 ? 1 : -1, cool: 0, warn: 0 })),
    returnAt: -1,
    lastBack: -999,
    stewardLost: 0,
    caught: 0,
    drifted: 0,
    still: 0,
    idle: 0,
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
  if (m < DEAD) {
    s.stick.x = 0;
    s.stick.y = 0;
  }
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

/**
 * The walls are the only blockers: the side walls, the back wall (bodies keep WALL_PAD clear of
 * it) and the door jambs (inside the doorway nook you can only go up and down).
 */
export function confine(_ox: number, oy: number, nx: number, ny: number, maxY: number): { x: number; y: number } {
  let x = clamp(nx, ROOM.left, ROOM.right);
  let y = clamp(ny, ROOM.wallY + 4, maxY);
  if (y < ROOM.wallY + WALL_PAD && Math.abs(x - ROOM.doorX) > DOOR_IN) {
    if (oy < ROOM.wallY + WALL_PAD) {
      // In the doorway nook, pushing sideways slides you back out into the room (never a dead stop).
      const cx = clamp(x, ROOM.doorX - DOOR_IN, ROOM.doorX + DOOR_IN);
      y = Math.min(ROOM.wallY + WALL_PAD, Math.max(y, oy + Math.abs(x - cx)));
      x = cx;
    } else y = ROOM.wallY + WALL_PAD;
  }
  return { x, y };
}

/** The point `dist` px back along your footsteps. */
function trailPoint(s: Readonly<QuorumState>, dist: number): { x: number; y: number } {
  let px = s.me.x;
  let py = s.me.y;
  let left = dist;
  for (const p of s.trail) {
    const l = Math.hypot(p.x - px, p.y - py);
    if (l >= left && l > 0) return { x: px + ((p.x - px) / l) * left, y: py + ((p.y - py) / l) * left };
    left -= l;
    px = p.x;
    py = p.y;
  }
  return { x: px, y: py };
}

/** A leaver walks to the doorway (never through the brick), then out through it. */
function walkOut(d: Delegate): void {
  const cx = clamp(d.x, ROOM.doorX - DOOR_IN + 4, ROOM.doorX + DOOR_IN - 4);
  if (Math.abs(d.x - cx) > 3) walkTo(d, cx, Math.max(d.y - 30, ROOM.wallY + WALL_PAD + 2), WALK_OUT);
  else walkTo(d, cx, ROOM.wallY - 24, WALK_OUT);
}

function moveDelegates(s: QuorumState, ctx: MinigameContext): void {
  const me = s.me;
  const line = s.dels.filter((d) => d.st === 'follow').sort((a, b) => a.slot - b.slot);
  line.forEach((d, i) => (d.slot = i));
  // Anyone seated (or a returner) you walk past joins the back of your line.
  for (const d of s.dels) {
    if (!collectable(d, s.tick) || line.length >= MAX_FOLLOWERS) continue;
    if (Math.hypot(d.x - me.x, d.y - me.y) < FOLLOW_R) {
      d.st = 'follow';
      d.slot = line.length;
      d.at = s.tick;
      d.pause = 0;
      d.peel = 0;
      line.push(d);
      s.lastProgress = s.tick;
      ctx.fx('tap', { x: Math.round(d.x), y: Math.round(d.y) });
    }
  }
  // Drifting off: anyone more than KEEP places back, or the last in line while you stand about.
  const sendBack = (d: Delegate): void => {
    d.st = 'in';
    d.at = s.tick;
    d.peel = 0;
    d.cool = s.tick + REJOIN_COOL;
  };
  for (const d of line) {
    const drifting = d.slot >= KEEP || (d.slot === line.length - 1 && s.still >= DAWDLE);
    d.peel = drifting ? d.peel + 1 : 0;
    if (d.peel >= PEEL_TICKS) {
      sendBack(d);
      s.drifted++;
      ctx.fx('drift', { x: Math.round(d.x), y: Math.round(d.y) });
    }
  }
  // Door stewards: your line in a steward's zone sends the last two back to their seats.
  for (const w of s.stewards) {
    w.x += w.dir * STEWARD_SPEED / STEP_HZ;
    if (w.x > STEWARD_BEAT.x1) (w.x = STEWARD_BEAT.x1), (w.dir = -1);
    if (w.x < STEWARD_BEAT.x0) (w.x = STEWARD_BEAT.x0), (w.dir = 1);
    const cur = line.filter((d) => d.st === 'follow');
    const hit = cur.length > 0 && (cur.some((d) => Math.hypot(d.x - w.x, d.y - w.y) < STEWARD_R) || Math.hypot(me.x - w.x, me.y - w.y) < STEWARD_R);
    if (s.tick < w.cool || !hit) {
      // Pull the line out during the warning and nothing happens.
      w.warn = 0;
      continue;
    }
    if (++w.warn < stewardWarn(s)) continue;
    w.warn = 0;
    w.cool = s.tick + STEWARD_COOL;
    s.caught++;
    s.lastCatch = s.tick;
    s.lastCatchN = Math.min(2, cur.length);
    for (const d of cur.slice(-2)) {
      sendBack(d);
      s.stewardLost++;
      ctx.fx('steward', { x: Math.round(d.x), y: Math.round(d.y) });
    }
  }
  for (let i = line.length - 1; i >= 0; i--) if ((line[i] as Delegate).st !== 'follow') line.splice(i, 1);
  // The line: each walks to their spot on your footsteps, SPACING apart (a conga, not a clump).
  for (const d of line) {
    const p = trailPoint(s, (d.slot + 1) * SPACING);
    const ox = d.x;
    const oy = d.y;
    walkTo(d, p.x, p.y, FOLLOW_SPEED);
    const c = confine(ox, oy, d.x, d.y, ROOM.bottom);
    d.x = c.x;
    d.y = c.y;
  }
  // At the doors your whole line walks out.
  if (line.some((d) => inDoorZone(d.x, d.y)) || (line.length && inDoorZone(me.x, me.y))) for (const d of line) leave(s, d, ctx);
  for (const d of s.dels) {
    if (d.st === 'leaving') {
      walkOut(d);
      if (d.y < ROOM.wallY - 12) {
        d.st = 'out';
        d.at = s.tick;
      }
    } else if (d.st === 'back') {
      // A returner: in slowly through the doors, a 2 s pause just inside ("?"), then to their seat.
      if (Math.hypot(RETURN_SPOT.x - d.x, RETURN_SPOT.y - d.y) > 1) walkTo(d, RETURN_SPOT.x, RETURN_SPOT.y, RETURN_SPEED);
      else {
        d.vx = 0;
        d.vy = 0;
        if (++d.pause >= RETURN_PAUSE) {
          d.st = 'in';
          d.at = s.tick;
        }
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
  back.st = 'back';
  back.at = s.tick;
  back.pause = 0;
  back.x = ROOM.doorX;
  back.y = ROOM.wallY - 16;
  back.vx = 0;
  back.vy = 0;
  s.returns++;
  s.lastBack = s.tick;
  s.nextReturn = s.tick + RETURN_EVERY;
  ctx.fx('back', { x: Math.round(back.x), y: Math.round(back.y) });
}

/** The beat after quorum breaks: leavers walk on out, everyone else holds still; no input, no clock. */
function celebrate(s: QuorumState): void {
  s.me.vx = 0;
  s.me.vy = 0;
  s.stick = { x: 0, y: 0, on: false };
  for (const d of s.dels) {
    if (d.st !== 'leaving') continue;
    walkOut(d);
    if (d.y < ROOM.wallY - 12) {
      d.st = 'out';
      d.at = s.tick;
    }
  }
  s.tick++;
  if (s.tick - s.wonAt >= CELEBRATE) s.phase = 'done';
}

function step(s: QuorumState, inputs: readonly QuorumInput[], ctx: MinigameContext): void {
  if (s.phase === 'done') return;
  if (s.phase === 'won') return celebrate(s);
  for (const i of inputs) handle(s, i);
  if (!s.stick.on) s.idle++;
  const me = s.me;
  me.vx = s.stick.x * PLAYER_SPEED;
  me.vy = s.stick.y * PLAYER_SPEED;
  const c = confine(me.x, me.y, me.x + me.vx * STEP_DT, me.y + me.vy * STEP_DT, ROOM.bottom + 6);
  me.x = c.x;
  me.y = c.y;
  if (Math.hypot(me.vx, me.vy) > 4) me.dir = Math.atan2(me.vx, me.vy);
  s.still = Math.hypot(me.vx, me.vy) > 8 ? 0 : s.still + 1;
  const last = s.trail[0];
  if (!last || Math.hypot(me.x - last.x, me.y - last.y) >= 2) {
    s.trail.unshift({ x: me.x, y: me.y });
    if (s.trail.length > TRAIL_MAX) s.trail.pop();
  }
  moveDelegates(s, ctx);
  s.tick++;
  const p = peopleIn(s);
  if (ledNet(s) >= NEEDED) {
    s.won = true;
    s.wonAt = s.tick;
    s.score = POINTS_OUT * ledNet(s) + Math.floor(ticksLeft(s) / STEP_HZ) * POINTS_SECOND;
    s.phase = 'won';
    moment(s, ctx, 'inquorate');
    ctx.fx('win');
    return;
  }
  // Returns are telegraphed: the doors glow RETURN_TELL before someone walks back in (they come
  // in at the scheduled time when announced in good time, else RETURN_TELL after the announcement).
  if (s.returnAt < 0 && s.returns < RETURN_MAX && s.tick >= s.nextReturn - RETURN_TELL) {
    const at = Math.max(s.nextReturn, s.tick + RETURN_TELL);
    if (s.dels.some((d) => d.st === 'out' && at - d.at >= 3 * STEP_HZ)) {
      s.returnAt = at;
      ctx.fx('incoming', { first: s.returns === 0 });
    }
  }
  if (s.returnAt >= 0 && s.tick >= s.returnAt) {
    s.returnAt = -1;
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

// ---------------------------------------------------------------- the return dial

/**
 * The real return rule, as the door dial shows it (pure, shared by the view and the tests). A
 * return is due RETURN_FIRST into the round, then RETURN_EVERY after the last one, at most
 * RETURN_MAX; it needs someone who has been outside 3 s (so the dial waits for the first leaver).
 * `fill` runs 0..1 from the last return (or the start) to the tick the next one walks back in, and
 * reaches 1 exactly then; `left` is how many returns can still happen (0 = the dial is done).
 * `armed` says someone is outside to come back (the view greys the dial when nobody is).
 */
export function returnDial(s: Readonly<QuorumState>): { fill: number; at: number; left: number; armed: boolean; tell: boolean } {
  const left = Math.max(0, RETURN_MAX - s.returns);
  const from = s.returns > 0 ? s.lastBack : 0;
  let oldest = Infinity;
  for (const d of s.dels) if (d.st === 'out' && d.at < oldest) oldest = d.at;
  const armed = s.dels.some((d) => d.st === 'out' || d.st === 'leaving');
  // Announced: it walks in at returnAt. Otherwise the earliest it can: the schedule, or 3 s after
  // the oldest leaver went out (or after now, while the first is still walking out / nobody is).
  const at = s.returnAt >= 0 ? s.returnAt : Math.max(s.nextReturn, (oldest < Infinity ? oldest : s.tick) + 3 * STEP_HZ);
  const fill = left === 0 ? 0 : clamp((s.tick - from) / Math.max(1, at - from), 0, 1);
  return { fill, at, left, armed, tell: s.returnAt >= 0 };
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

/** The HUD counter: progress to NEEDED (never past it), with a short note when it just changed. */
export function toGoText(s: Readonly<QuorumState>): string {
  const out = `Out ${clamp(ledNet(s), 0, NEEDED)}/${NEEDED}`;
  if (s.won) return out;
  // For a moment after someone comes back, say why the number went down.
  if (s.tick - s.lastBack < 2 * STEP_HZ) return `${out} +1 back`;
  // After a steward catch, how many your line just lost.
  if (s.tick - s.lastCatch < CATCH_SHOW) return `${out} line -${s.lastCatchN}`;
  return out;
}

function hud(s: Readonly<QuorumState>): HudState {
  return { timeLeft: ticksLeft(s) / STEP_HZ, score: null, status: toGoText(s) };
}

const pick = <T>(a: readonly T[], r: number): T => a[Math.min(a.length - 1, Math.floor(r * a.length))] as T;

/** Quips by outcome: only things the round showed. */
const QUIPS = {
  fast: ['Out before the Chair found the bell.', 'Quorum broken in record time.'],
  win: ['Quorum broken. The Chair adjourns.', 'The Chair counts again. Still short.', 'Not enough left to vote. Adjourned.'],
  half: ['Exactly half. The Chair checks the rules.'],
  none: ['Nobody followed you out.'],
  back: ['Too many wandered back in.'],
  idle: ['The room waited for you. So did quorum.'],
  stewards: ['The stewards thinned your line.'],
  drift: ['Your line drifted off. Shorter trips.'],
  short: ['Still quorate at the bell.', 'Close. The motion goes ahead.'],
} as const;

function quipFor(s: Readonly<QuorumState>): string {
  if (s.won) return pick(ticksLeft(s) >= FAST_LEFT * STEP_HZ ? QUIPS.fast : QUIPS.win, s.quipPick);
  if (s.schrodinger) return QUIPS.half[0];
  // Name the cause the round showed: mostly standing about; returns only when they cost the win.
  if (s.idle >= s.tick * 0.4) return QUIPS.idle[0];
  if (s.exits === 0 && s.stewardLost + s.drifted === 0) return QUIPS.none[0];
  const short = NEEDED - ledNet(s);
  const causes: [number, string][] = [
    [s.returns >= short ? s.returns : 0, QUIPS.back[0]],
    [s.stewardLost, QUIPS.stewards[0]],
    [s.drifted, QUIPS.drift[0]],
  ];
  causes.sort((a, b) => b[0] - a[0]);
  if ((causes[0] as [number, string])[0] > 0) return (causes[0] as [number, string])[1];
  return pick(QUIPS.short, s.quipPick);
}

function gradeOf(s: Readonly<QuorumState>): Grade {
  if (s.won) return ticksLeft(s) >= FAST_LEFT * STEP_HZ ? 'unanimous' : 'carried';
  if (s.schrodinger || ledNet(s) >= AMENDED_NET) return 'amended';
  return 'lapsed';
}

/** What the next star needs, in a few words (null at three stars). */
export function nextStar(s: Readonly<QuorumState>): string | null {
  const g = gradeOf(s);
  if (g === 'unanimous') return null;
  if (g === 'carried') return `Finish with ${FAST_LEFT} s to spare`;
  if (g === 'amended') return `Get all ${NEEDED} out`;
  return `Get ${AMENDED_NET} out`;
}

function result(s: Readonly<QuorumState>): MinigameResult {
  const secs = Math.floor(ticksLeft(s) / STEP_HZ);
  const next = nextStar(s);
  return {
    score: s.score,
    grade: gradeOf(s),
    // Breaking quorum IS the win: say so plainly.
    ...(s.won ? { gradeLabel: 'Quorum broken' } : s.schrodinger ? { gradeLabel: COPY.jokeGrade as string } : {}),
    quip: quipFor(s),
    // At most three short rows (the shared card keeps its padding): who you led out (and how many
    // wandered back in), the time left on a win, and what the next star needs.
    stats: [
      { label: 'Led out', value: s.returns > 0 ? `${s.exits} (${s.returns} came back)` : String(s.exits) },
      ...(s.won ? [{ label: 'Time left', value: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` }] : []),
      ...(next ? [{ label: 'Next star', value: next }] : []),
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
