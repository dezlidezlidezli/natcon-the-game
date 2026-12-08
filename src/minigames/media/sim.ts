/**
 * M4 Avoid student media: the sim. Pure and deterministic: no DOM, no three.js.
 *
 * One verb: steer. Walk from the food court (z = 0) up the lake path, over the footbridge and on
 * to the Auditorium doors (the No Camera Zone, z = DOOR_Z). Student reporters sweep vision cones
 * and stop to scribble now and then. Being seen fills the Quote meter; a full meter is a quote
 * (the round ends with a headline). Gums, noticeboards and a passing bloc block line of sight.
 *
 * Coordinates are world metres on the ground plane: x across (right +), z along the route
 * (the doors are at negative z, "up" the screen). Headings use (sin a, cos a) so a = 0 faces +z
 * (back towards the food court) and a = PI faces the doors, matching three.js rotation.y.
 */
import type { FactionId, MomentKey } from '../../sim/ids';
import {
  STEP_DT,
  STEP_HZ,
  gradeFor,
  roundTicks,
  type HudState,
  type MinigameContext,
  type MinigameResult,
  type MinigameSim,
} from '../../sim/minigame';
import { clamp } from '../../sim/geom';
import type { Rng } from '../../sim/rng';
import { FACTIONS } from '../../data/content/factions';
import { HEADLINES, HEADLINE_NAME_RULE, MASTHEADS, MEDIA_LINES, MINIGAMES, REPORTER_CALLS } from '../../data/content/minigames';
import { NAME_SYLLABLES } from '../../data/content/ui';

// ---------------------------------------------------------------- inputs

/** The stick vector (-1..1, screen space: y down = towards the food court). */
export type MediaInput = { t: 'steer'; x: number; y: number };

// ---------------------------------------------------------------- tuning

export const ROUND_SECONDS = 75;
export const SPEED = 4.0; // m/s at full stick
export const PLAYER_R = 0.35;
export const START = { x: 0, z: 0 };
/** Reaching this z wins (the door ring). */
export const DOOR_Z = -61.6;
/** Walk limits. */
export const LIMIT = { back: 2, front: -62.6, half: 4.2 } as const;
/** The lake band crossed by the footbridge. */
export const LAKE = { near: -30, far: -42, bridgeHalf: 0.95 } as const;
/** The side lake along the path (left), before the bridge. */
export const SIDE_LAKE = { from: -6, to: -30, edge: -4.2 } as const;
export const CONE_RANGE = 7.5;
export const CONE_HALF = 0.5; // radians
/** Walking right into a reporter always counts as seen. */
export const NEAR_R = 1.2;
/** Seconds of exposure that fill the Quote meter. */
export const EXPOSE_SECONDS = 3;
/** Turn rates (rad/s): idle sweep and tracking a delegate they have spotted. */
export const SWEEP_TURN = 0.9;
/** After quoting you, a reporter writes it down for this long (cone off). */
export const WRITE_UP_SECONDS = 3;
export const TRACK_TURN = 2.6;
/** Meter drain per second once hidden for HIDE_GRACE seconds. */
export const DECAY = 0.25;
export const HIDE_GRACE = 0.3;
/** A full meter is a quote: knocked back this far, this many seconds lost, then a short grace. */
export const KNOCKBACK = 4;
export const QUOTE_PENALTY_SECONDS = 3;
export const QUOTE_GRACE_SECONDS = 1.5;
export const QUOTE_POINTS = 150;
/** Reporters are soft obstacles: you are nudged out of this radius. */
export const REPORTER_R = 0.85;
export const ROUTE_LEN = -DOOR_Z;

// ---------------------------------------------------------------- state

export type CoverKind = 'gum' | 'board' | 'bloc';
export interface Cover {
  kind: CoverKind;
  x: number;
  z: number;
  r: number;
  /** Noticeboard facing (rotation.y) for the view. */
  rot: number;
}

export interface Reporter {
  x: number;
  z: number;
  base: number;
  amp: number;
  /** Sweep speed, rad/s. */
  w: number;
  ph: number;
  watchTicks: number;
  scribbleTicks: number;
  offset: number;
  masthead: string;
  call: string;
  /** Current heading (derived each step). */
  facing: number;
  scribbling: boolean;
  seeing: boolean;
  passed: boolean;
  spotted: number;
  /** Ticks left writing up a quote (cone off). */
  writing: number;
  /** Turns to follow a delegate once spotted (the first reporter does not: a gentle start). */
  tracks: boolean;
}

export interface Bloc {
  x: number;
  z: number;
  from: number;
  to: number;
  speed: number;
  kind: FactionId;
  /** Index into covers. */
  cover: number;
}

export type Phase = 'play' | 'won' | 'lapsed';

export interface MediaState {
  tick: number;
  end: number;
  phase: Phase;
  faction: FactionId;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  heading: number;
  moving: number;
  stick: { x: number; y: number };
  firstInput: number;
  /** Last tick the stick was pushed (the ghost-hand demo returns after 4 s without one). */
  lastSteer: number;
  meter: number;
  /** Meter last step (the SEEN badge shows whenever it rises). */
  prevMeter: number;
  /** Times the meter filled (each one a quote). */
  quotes: number;
  /** Ticks of post-quote grace left (nobody sees you). */
  grace: number;
  seen: boolean;
  seenBy: number;
  hiddenTicks: number;
  seenTicks: number;
  spots: number;
  noComment: boolean;
  reporters: Reporter[];
  covers: Cover[];
  bloc: Bloc;
  duck: { x: number; z: number };
  moments: MomentKey[];
  /** Rolled name for headlines (never a typed name). */
  name: string;
  factionShort: string;
  quipWin: string;
  quipLose: string;
  headlinePick: number;
  /** Caption at the start of the round (faction flavour). */
  flavour: string;
  endTick: number;
  /** Tomorrow's front page, set when the round is lost. */
  headline: string;
}

// ---------------------------------------------------------------- helpers

const wrapAngle = (a: number): number => {
  let v = a;
  while (v > Math.PI) v -= Math.PI * 2;
  while (v < -Math.PI) v += Math.PI * 2;
  return v;
};

/** Is (x, z) walkable for the player? Water and the walk limits are the only blockers. */
export function walkable(x: number, z: number): boolean {
  if (z > LIMIT.back || z < LIMIT.front) return false;
  if (Math.abs(x) > LIMIT.half) return false;
  // Over the lake only the footbridge deck is walkable (rails at +-bridgeHalf).
  if (z < LAKE.near + 0.2 && z > LAKE.far - 0.2 && Math.abs(x) > LAKE.bridgeHalf - 0.25) return false;
  if (z < SIDE_LAKE.from && z > SIDE_LAKE.to && x < SIDE_LAKE.edge + PLAYER_R) return false;
  return true;
}

/**
 * Distance a sight ray from (ox, oz) at heading `a` travels before a cover blocks it (capped at
 * `range`). Shared by the sim (line of sight) and the view (the drawn cone and its shadows).
 */
export function rayDist(covers: readonly Cover[], ox: number, oz: number, a: number, range: number): number {
  const dx = Math.sin(a);
  const dz = Math.cos(a);
  let best = range;
  for (const c of covers) {
    const fx = ox - c.x;
    const fz = oz - c.z;
    const b = fx * dx + fz * dz;
    const cc = fx * fx + fz * fz - c.r * c.r;
    if (cc <= 0) return 0;
    const disc = b * b - cc;
    if (disc < 0) continue;
    const t = -b - Math.sqrt(disc);
    if (t > 0 && t < best) best = t;
  }
  return best;
}

/** Does reporter `r` see the player right now? */
export function canSee(s: Readonly<MediaState>, r: Readonly<Reporter>): boolean {
  const dx = s.x - r.x;
  const dz = s.z - r.z;
  const d = Math.hypot(dx, dz);
  if (d < NEAR_R) return true;
  if (r.scribbling || d > CONE_RANGE) return false;
  const a = Math.atan2(dx, dz);
  if (Math.abs(wrapAngle(a - r.facing)) > CONE_HALF) return false;
  return rayDist(s.covers, r.x, r.z, a, d) >= d - 0.05;
}

function turnTo(from: number, to: number, max: number): number {
  const d = wrapAngle(to - from);
  return wrapAngle(from + clamp(d, -max, max));
}

/** Advance a reporter: sweep and scribble, or track the player while they can see them. */
function updateReporter(s: Readonly<MediaState>, r: Reporter, tick: number): void {
  const cyc = r.watchTicks + r.scribbleTicks;
  const c = (tick + r.offset) % cyc;
  // A reporter who has spotted you keeps watching; they only scribble once you are gone.
  if (r.writing > 0) r.writing--;
  r.scribbling = r.writing > 0 || (c >= r.watchTicks && !r.seeing);
  if (r.scribbling) return;
  if (r.seeing && r.tracks) {
    r.facing = turnTo(r.facing, Math.atan2(s.x - r.x, s.z - r.z), TRACK_TURN * STEP_DT);
    return;
  }
  r.facing = turnTo(r.facing, r.base + r.amp * Math.sin((r.w * tick) / STEP_HZ + r.ph), SWEEP_TURN * STEP_DT);
}

export const ticksLeft = (s: Readonly<MediaState>): number => Math.max(0, s.end - s.tick);
export const progress = (s: Readonly<MediaState>): number => clamp(-s.z / ROUTE_LEN, 0, 1);
export const metresLeft = (s: Readonly<MediaState>): number => Math.max(0, Math.ceil(s.z - DOOR_Z));

function rollName(rng: Rng): string {
  const n = `${rng.pick(NAME_SYLLABLES.start)}${rng.pick(NAME_SYLLABLES.end)}`.toUpperCase();
  return n.length <= HEADLINE_NAME_RULE.maxLength ? n : HEADLINE_NAME_RULE.fallback;
}

/** Fill a headline template. Typed player names never reach it (HEADLINE_NAME_RULE). */
export function fillHeadline(tpl: string, name: string, faction: string): string {
  return tpl.split('{NAME}').join(name).split('{FACTION}').join(faction);
}

const shortMasthead = (m: string): string => m.replace(/^The /, '');

// ---------------------------------------------------------------- init

function build(ctx: MinigameContext): MediaState {
  const rng = ctx.rng;
  const copy = MINIGAMES.media;
  const mastheads = rng.shuffle([...MASTHEADS].map(shortMasthead).filter((m) => m.split(' ').length <= 2));
  const calls = rng.shuffle([...REPORTER_CALLS]);
  const side1 = rng.chance(0.5) ? 1 : -1;
  const side2 = rng.chance(0.5) ? 1 : -1;
  const side3 = rng.chance(0.5) ? 1 : -1;
  const j = (k: number): number => rng.range(-k, k);
  const sec = (v: number): number => Math.round(v * STEP_HZ);

  const covers: Cover[] = [];
  const gum = (x: number, z: number): void => void covers.push({ kind: 'gum', x, z, r: 0.95, rot: 0 });
  const board = (x: number, z: number, rot = 0): void => void covers.push({ kind: 'board', x, z, r: 1.15, rot });

  // Section A: the lake path (easy: wide cover, slow sweep).
  gum(side1 * 1.1 + j(0.2), -11.5 + j(0.5));
  board(-side1 * 1.9, -15 + j(0.5), side1 * 0.3);
  gum(-side1 * 2.4 + j(0.3), -20 + j(0.5));
  // Before the bridge.
  gum(-2.4 + j(0.2), -25.5 + j(0.4));
  board(2.3, -27.2 + j(0.3), -0.2);
  // After the bridge, the forecourt.
  board(side3 * 0.9, -49.5 + j(0.5), 0);
  gum(-side3 * 1.6 + j(0.3), -53.5 + j(0.5));
  gum(side3 * 2.2 + j(0.3), -57.8 + j(0.3));

  const blocKinds: FactionId[] = ['unity', 'left', 'salt', 'grassroots', 'regional', 'liberal'];
  const blocFrom = -22;
  const blocTo = -60;
  covers.push({ kind: 'bloc', x: -0.1, z: blocFrom, r: 1.35, rot: 0 });
  const bloc: Bloc = {
    x: -0.1,
    z: blocFrom - rng.range(0, 14),
    from: blocFrom,
    to: blocTo,
    speed: 1.9,
    kind: rng.pick(blocKinds),
    cover: covers.length - 1,
  };

  const reporters: Reporter[] = [];
  const add = (x: number, z: number, base: number, amp: number, w: number, watch: number, scribble: number): void => {
    const i = reporters.length;
    reporters.push({
      x,
      z,
      base,
      amp,
      w,
      ph: rng.range(0, Math.PI * 2),
      watchTicks: sec(watch),
      scribbleTicks: sec(scribble),
      offset: rng.int(0, sec(watch + scribble) - 1),
      masthead: (mastheads[i % mastheads.length] ?? 'Inquorate').toUpperCase(),
      call: ctx.faction === 'unity' && i === 0 ? 'Would you like a comment?' : (calls[i % calls.length] ?? 'Any comment?'),
      facing: base,
      scribbling: false,
      seeing: false,
      passed: false,
      spotted: 0,
      writing: 0,
      tracks: i > 0,
    });
  };
  // R1: lake path, slow and forgiving.
  add(side1 * 3.1, -17.5 + j(0.6), -side1 * 0.55, 0.45, 0.5, 3.0, 1.9);
  // R2: lakeside, before the bridge, looking across the path.
  add(-3.5, -27.5 + j(0.5), 1.25, 0.55, 0.6, 2.8, 1.8);
  // R3: the far end of the footbridge, watching the deck.
  {
    const x = side2 * 2.9;
    const z = -45.3;
    const toBridge = Math.atan2(0 - x, -36 - z);
    add(x, z, toBridge + side2 * 0.55, 0.7, 0.65, 2.7, 2.0);
  }
  // R4: the forecourt by the doors.
  add(-side3 * 3.2, -56.5 + j(0.4), side3 * 0.35, 0.6, 0.55, 3.0, 1.7);

  const faction = ctx.faction;
  const fac = FACTIONS.find((f) => f.id === faction);
  return {
    tick: 0,
    end: roundTicks(ROUND_SECONDS, ctx.extraTime),
    phase: 'play',
    faction,
    x: START.x,
    z: START.z,
    prevX: START.x,
    prevZ: START.z,
    heading: Math.PI,
    moving: 0,
    stick: { x: 0, y: 0 },
    firstInput: -1,
    lastSteer: -1,
    meter: 0,
    prevMeter: 0,
    quotes: 0,
    grace: 0,
    seen: false,
    seenBy: -1,
    hiddenTicks: 0,
    seenTicks: 0,
    spots: 0,
    noComment: false,
    reporters,
    covers,
    bloc,
    duck: { x: -9, z: -18 },
    moments: [],
    name: rollName(rng),
    factionShort: (fac?.short ?? 'Delegate').toUpperCase(),
    quipWin: rng.pick(copy.win),
    quipLose: rng.pick(copy.lose),
    headlinePick: rng.int(0, HEADLINES.length - 1),
    flavour: copy.flavour[faction] ?? '',
    endTick: -1,
    headline: '',
  };
}

// ---------------------------------------------------------------- step

function addMoment(s: MediaState, ctx: MinigameContext, slug: string): void {
  const key = `media:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

function finish(s: MediaState, ctx: MinigameContext, phase: Phase): void {
  s.phase = phase;
  s.endTick = s.tick;
  if (phase === 'won') {
    ctx.fx('win');
    if (s.quotes === 0 && s.meter <= 0.001) addMoment(s, ctx, 'unquoted');
    if (s.quotes > 0) s.headline = fillHeadline(HEADLINES[s.headlinePick] ?? HEADLINES[0], s.name, s.factionShort);
  } else {
    ctx.fx('lose');
    const tpl = s.quotes > 0 ? HEADLINES[s.headlinePick] : HEADLINES.find((h) => h.startsWith('DAY FOUR'));
    s.headline = fillHeadline(tpl ?? HEADLINES[0], s.name, s.factionShort);
  }
}

/** A full meter: you are quoted, say 'No comment!', lose a little time and step back. */
function quoted(s: MediaState, ctx: MinigameContext): void {
  s.quotes++;
  s.meter = 0;
  s.grace = Math.round(QUOTE_GRACE_SECONDS * STEP_HZ);
  s.end = Math.max(s.tick + 1, s.end - QUOTE_PENALTY_SECONDS * STEP_HZ);
  for (let d = KNOCKBACK; d > 0; d -= 0.5) {
    if (walkable(s.x, s.z + d)) {
      s.z += d;
      break;
    }
  }
  s.prevX = s.x;
  s.prevZ = s.z;
  for (const r of s.reporters) {
    if (r.seeing) r.writing = Math.round(WRITE_UP_SECONDS * STEP_HZ);
    r.seeing = false;
  }
  addMoment(s, ctx, 'quoted');
  ctx.fx('quoted', { n: s.quotes });
  ctx.fx('whoosh');
}

function step(s: MediaState, inputs: readonly MediaInput[], ctx: MinigameContext): void {
  if (s.phase !== 'play') return;
  for (const i of inputs) {
    if (i.t !== 'steer') continue;
    s.stick.x = clamp(Number.isFinite(i.x) ? i.x : 0, -1, 1);
    s.stick.y = clamp(Number.isFinite(i.y) ? i.y : 0, -1, 1);
    if (s.firstInput < 0 && Math.hypot(s.stick.x, s.stick.y) > 0.2) s.firstInput = s.tick;
  }
  s.tick++;
  s.prevX = s.x;
  s.prevZ = s.z;

  // Move (axis-separated so the player slides along water edges).
  let vx = s.stick.x;
  let vz = s.stick.y;
  const m = Math.hypot(vx, vz);
  if (m > 1) {
    vx /= m;
    vz /= m;
  }
  s.moving = Math.min(1, m);
  if (m > 0.2) s.lastSteer = s.tick;
  if (m > 0.01) {
    const nx = s.x + vx * SPEED * STEP_DT;
    if (walkable(nx, s.z)) s.x = nx;
    const nz = s.z + vz * SPEED * STEP_DT;
    if (walkable(s.x, nz)) s.z = nz;
    else if (Math.abs(s.x) < 3 && nz < LAKE.near + 0.2 && s.z > LAKE.far) {
      // The bridge approach funnels: pushing into the rail slides you onto the deck.
      const nx2 = s.x - Math.sign(s.x) * Math.min(Math.abs(s.x), Math.abs(vz) * SPEED * STEP_DT);
      if (walkable(nx2, s.z)) s.x = nx2;
    }
    s.heading = Math.atan2(vx, vz);
  }
  // Reporters are soft obstacles: nudge the player out of their personal space.
  for (const r of s.reporters) {
    const dx = s.x - r.x;
    const dz = s.z - r.z;
    const d = Math.hypot(dx, dz);
    if (d >= REPORTER_R) continue;
    const ux = d > 1e-4 ? dx / d : 0;
    const uz = d > 1e-4 ? dz / d : 1;
    const nx = r.x + ux * REPORTER_R;
    const nz = r.z + uz * REPORTER_R;
    if (walkable(nx, s.z)) s.x = nx;
    if (walkable(s.x, nz)) s.z = nz;
  }

  // The bloc strolls towards the Auditorium, then loops back to the bridge.
  const b = s.bloc;
  b.z -= b.speed * STEP_DT;
  if (b.z < b.to) b.z = b.from;
  const bc = s.covers[b.cover];
  if (bc) {
    bc.x = b.x;
    bc.z = b.z;
  }
  // The duck paddles about (it sees nothing; it is a duck).
  s.duck.x = -9 + Math.sin(s.tick / 140) * 2.5;
  s.duck.z = -18 + Math.sin(s.tick / 95) * 5;

  // Reporters.
  let seenBy = -1;
  s.reporters.forEach((r, i) => {
    updateReporter(s, r, s.tick);
    const sees = s.grace <= 0 && canSee(s, r);
    if (sees && !r.seeing) {
      r.spotted++;
      s.spots++;
      ctx.fx('bad', { reporter: i });
      if (!s.noComment) {
        s.noComment = true;
        ctx.fx('nocomment', { reporter: i });
        addMoment(s, ctx, 'no-comment');
      }
    }
    r.seeing = sees;
    if (sees && seenBy < 0) seenBy = i;
    if (!r.passed && s.z < r.z - 1.5) {
      r.passed = true;
      if (r.spotted === 0) ctx.fx('good', { passed: i });
    }
  });
  if (s.grace > 0) s.grace--;
  s.prevMeter = s.meter;
  s.seen = seenBy >= 0;
  s.seenBy = seenBy;
  if (s.seen) {
    s.meter = Math.min(1, s.meter + STEP_DT / EXPOSE_SECONDS);
    s.hiddenTicks = 0;
    s.seenTicks++;
  } else {
    s.hiddenTicks++;
    if (s.hiddenTicks > HIDE_GRACE * STEP_HZ) s.meter = Math.max(0, s.meter - DECAY * STEP_DT);
  }

  if (s.meter >= 1) quoted(s, ctx);
  if (s.z <= DOOR_Z) return finish(s, ctx, 'won');
  if (s.tick >= s.end) return finish(s, ctx, 'lapsed');
}

// ---------------------------------------------------------------- score and result

export function finalScore(s: Readonly<MediaState>): number {
  if (s.phase === 'won') {
    const secs = ticksLeft(s) / STEP_HZ;
    return Math.max(50, Math.round(250 + secs * 6 + (1 - s.meter) * 500 - s.quotes * QUOTE_POINTS));
  }
  return Math.round(progress(s) * 240);
}

export const GRADES: [number, number, number] = [250, 600, 900];

function result(s: Readonly<MediaState>): MinigameResult {
  const score = finalScore(s);
  const won = s.phase === 'won';
  const grade = won ? gradeFor(score, GRADES) : 'lapsed';
  const secs = Math.ceil(ticksLeft(s) / STEP_HZ);
  const stats = [
    { label: won ? 'Time left' : 'Distance', value: won ? `0:${String(secs).padStart(2, '0')}` : `${Math.round(progress(s) * ROUTE_LEN)} of ${ROUTE_LEN.toFixed(0)} m` },
    { label: 'Times spotted', value: String(s.spots) },
    { label: 'Knock-backs', value: String(s.quotes) },
  ];
  let quip = won && s.quotes === 0 ? s.quipWin : s.quipLose;
  if (won && s.quotes === 0 && s.meter <= 0.001) quip = 'Reached the No Camera Zone. Quote meter: pristine.';
  if (!won && s.quotes === 0) quip = 'The gossip account had it before you reached the doors.';
  const out: MinigameResult = { score, grade, quip, stats, moments: [...s.moments] };
  if (!won && s.quotes > 0) out.gradeLabel = 'Quoted anonymously';
  if (s.headline) out.headline = s.headline;
  return out;
}

export const mediaSim: MinigameSim<MediaState, MediaInput> = {
  init: build,
  step,
  hud: (s) => ({
    timeLeft: ticksLeft(s) / STEP_HZ,
    score: null,
    meter: { label: MEDIA_LINES.meterLabel, value: s.meter, tone: s.meter > 0.6 ? 'bad' : 'neutral' },
    status: s.phase === 'won' ? 'No Camera Zone' : s.meter > s.prevMeter ? 'Seen!' : 'Stay out of sight',
  } satisfies HudState),
  done: (s) => s.phase !== 'play',
  result,
};
