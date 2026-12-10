/**
 * M4 Avoid student media: the sim. Pure and deterministic: no DOM, no three.js.
 *
 * One verb: steer. Walk from the food court (z = 0) up the lake path, over the footbridge and on
 * to the Auditorium doors (the No Camera Zone, z = DOOR_Z). Student reporters sweep vision cones
 * and stop to scribble now and then; before a reporter looks up again there is a short tell
 * (head up, camera raised, a faint dashed cone) so a cone never flicks on unannounced. Standing
 * inside a live cone for a quarter of a second gets you spotted: a calm pause ("Spotted! Back 6 m"),
 * then a slide well back down the path while that reporter writes it up. Spotted a third time and
 * you are the front page: the round is lost. Gums and noticeboards block line of sight.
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
import { FACTIONS } from '../../data/content/factions';
import { HEADLINES, HEADLINE_NAME_RULE, MINIGAMES, REPORTER_CALLS } from '../../data/content/minigames';

// ---------------------------------------------------------------- inputs

/** The stick vector (-1..1, screen space: y down = towards the food court). */
export type MediaInput = { t: 'steer'; x: number; y: number };

// ---------------------------------------------------------------- tuning

/** The clock: a careful walk reaches the doors in 25-40 s; every sighting eats into it. */
export const ROUND_SECONDS = 45;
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
/** The vision cone. The view draws exactly this (same range, half-angle and cover shadows). */
export const CONE_RANGE = 7.5;
export const CONE_HALF = 0.5; // radians
/** Seconds inside a drawn cone before it counts as being spotted. */
export const SPOT_GRACE = 0.2;
/** Idle sweep turn-rate cap (rad/s). */
export const SWEEP_TURN = 0.9;
/** After spotting you, a reporter writes it down for this long (cone off). */
export const WRITE_UP_SECONDS = 3;
/** Being spotted: a calm pause (caption shows), then a slide back down the path. A sighting costs
 * real ground and time (a play-tester ignored every cone and still arrived). */
export const PAUSE_SECONDS = 0.8;
export const BACK_SECONDS = 0.8;
export const KNOCKBACK = 14;
/** The third sighting is the front page: the round is lost there and then. */
export const FRONT_PAGE_AT = 3;
/** Before a reporter looks up from the notepad, this long a tell (no cone flicks on unannounced). */
export const TELL_SECONDS = 0.8;
/**
 * The shortest time a reporter's cone is off (scribbling, tell included). R2-R4 can cover the whole
 * path while they look, so this is the crossing window they guarantee: 1.6 s with no live cone, the
 * last TELL_SECONDS of it under the "!" (play-test: 0.5 s gaps on the bridge). Their watch spans
 * grew with it, so the share of time each one looks is unchanged.
 */
export const MIN_GAP_SECONDS = 1.6;
/** Nobody can spot you for this long after the slide back. */
export const AFTER_GRACE_SECONDS = 1;
export const SPOT_POINTS = 150;
/** Reporters are soft obstacles: you are nudged out of this radius. */
export const REPORTER_R = 0.85;
export const ROUTE_LEN = -DOOR_Z;

// ---------------------------------------------------------------- state

export type CoverKind = 'gum' | 'board';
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
  call: string;
  /** Current heading (derived each step). */
  facing: number;
  scribbling: boolean;
  /** The player is inside this reporter's cone right now (the cone is drawn hot). */
  seeing: boolean;
  passed: boolean;
  spotted: number;
  /** Ticks left writing up a sighting (cone off). */
  writing: number;
  /** Still scribbling, but about to look up (the tell: head up, camera raised, dashed cone). */
  tell: boolean;
}

export type Phase = 'play' | 'won' | 'lapsed';

export interface MediaState {
  tick: number;
  /** Reporter clock: stands still during the spotted pause. */
  rtick: number;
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
  /** Last tick the stick was pushed (the ghost-hand demo returns after 5 s without one). */
  lastSteer: number;
  /** Consecutive ticks inside some cone (spotted once it reaches SPOT_GRACE). */
  watchTicks: number;
  /** Times spotted. */
  spots: number;
  /** Reporter who spotted you last (-1 none). */
  spotter: number;
  /** Ticks left of the spotted pause (frozen, caption up). */
  pause: number;
  /** Ticks left of the slide back. */
  back: number;
  /** Ticks of after-grace left (nobody sees you). */
  grace: number;
  /** Tick of the last sighting (the view shows the caption from here). */
  spotTick: number;
  seen: boolean;
  noComment: boolean;
  /** Lost on the third sighting: tomorrow's front page. */
  frontPage: boolean;
  reporters: Reporter[];
  covers: Cover[];
  moments: MomentKey[];
  /** Rolled name for headlines (never a typed name). */
  name: string;
  factionShort: string;
  quipWin: string;
  quipLose: string;
  headlinePick: number;
  endTick: number;
  /** Tomorrow's front page, set when the round is lost or you were quoted. */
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

/**
 * Is the player inside reporter `r`'s drawn cone? Only the cone counts: never from behind, never
 * through cover, never while scribbling.
 */
export function canSee(s: Readonly<MediaState>, r: Readonly<Reporter>): boolean {
  if (r.scribbling) return false;
  const dx = s.x - r.x;
  const dz = s.z - r.z;
  const d = Math.hypot(dx, dz);
  if (d > CONE_RANGE || d < 0.05) return false;
  const a = Math.atan2(dx, dz);
  if (Math.abs(wrapAngle(a - r.facing)) > CONE_HALF) return false;
  return rayDist(s.covers, r.x, r.z, a, d) >= d - 0.05;
}

function turnTo(from: number, to: number, max: number): number {
  const d = wrapAngle(to - from);
  return wrapAngle(from + clamp(d, -max, max));
}

/** Advance a reporter on the reporter clock: a slow sweep, with a scribble now and then. */
function updateReporter(r: Reporter, tick: number): void {
  const cyc = r.watchTicks + r.scribbleTicks;
  const c = (tick + r.offset) % cyc;
  if (r.writing > 0) r.writing--;
  r.scribbling = r.writing > 0 || c >= r.watchTicks;
  // the tell: scribbling now, live within TELL_SECONDS (watch spans are far longer than the tell)
  const k = Math.round(TELL_SECONDS * STEP_HZ);
  r.tell = r.scribbling && r.writing <= k && (tick + k + r.offset) % cyc < r.watchTicks;
  if (r.scribbling) return;
  r.facing = turnTo(r.facing, r.base + r.amp * Math.sin((r.w * tick) / STEP_HZ + r.ph), SWEEP_TURN * STEP_DT);
}

export const ticksLeft = (s: Readonly<MediaState>): number => Math.max(0, s.end - s.tick);
export const progress = (s: Readonly<MediaState>): number => clamp(-s.z / ROUTE_LEN, 0, 1);
export const metresLeft = (s: Readonly<MediaState>): number => Math.max(0, Math.ceil(s.z - DOOR_Z));
/** Frozen or sliding back after being spotted. */
export const spottedNow = (s: Readonly<MediaState>): boolean => s.pause > 0 || s.back > 0;

/** Fill a headline template. Typed player names never reach it (HEADLINE_NAME_RULE). */
export function fillHeadline(tpl: string, name: string, faction: string): string {
  return tpl.split('{NAME}').join(name).split('{FACTION}').join(faction);
}

// ---------------------------------------------------------------- init

function build(ctx: MinigameContext): MediaState {
  const rng = ctx.rng;
  const copy = MINIGAMES.media;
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
      call: ctx.faction === 'unity' && i === 0 ? 'Would you like a comment?' : (calls[i % calls.length] ?? 'Any comment?'),
      facing: base,
      scribbling: false,
      seeing: false,
      passed: false,
      spotted: 0,
      writing: 0,
      tell: false,
    });
  };
  // R1: lake path, slow and forgiving.
  add(side1 * 3.1, -17.5 + j(0.6), -side1 * 0.55, 0.45, 0.5, 3.0, 1.9);
  // R2: lakeside, before the bridge, looking across the path (a touch quicker).
  add(-3.5, -27.5 + j(0.5), 1.25, 0.6, 0.7, 2.9, MIN_GAP_SECONDS);
  // R3: the far end of the footbridge, watching the deck (quicker than the lake path).
  {
    const x = side2 * 2.9;
    const z = -45.3;
    const toBridge = Math.atan2(0 - x, -36 - z);
    add(x, z, toBridge + side2 * 0.55, 0.8, 0.9, 4.6, MIN_GAP_SECONDS);
  }
  // R4: the forecourt by the doors (the quickest sweep, the longest looks).
  add(-side3 * 3.2, -56.5 + j(0.4), side3 * 0.35, 0.8, 0.8, 5.0, MIN_GAP_SECONDS);

  const faction = ctx.faction;
  const fac = FACTIONS.find((f) => f.id === faction);
  return {
    tick: 0,
    rtick: 0,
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
    watchTicks: 0,
    spots: 0,
    spotter: -1,
    pause: 0,
    back: 0,
    grace: 0,
    spotTick: -1000,
    seen: false,
    noComment: false,
    frontPage: false,
    reporters,
    covers,
    moments: [],
    // Owner rule: no names in headlines at all, only the role word.
    name: HEADLINE_NAME_RULE.fallback,
    factionShort: (fac?.short ?? 'Delegate').toUpperCase(),
    quipWin: rng.pick(copy.win),
    quipLose: rng.pick(copy.lose),
    headlinePick: rng.int(0, HEADLINES.length - 1),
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

/** Quoted: spotted twice or more (the headline runs). */
export const QUOTED_AT = 2;

function finish(s: MediaState, ctx: MinigameContext, phase: Phase): void {
  s.phase = phase;
  s.endTick = s.tick;
  s.pause = 0;
  s.back = 0;
  if (phase === 'won') {
    ctx.fx('win');
    if (s.spots === 0) addMoment(s, ctx, 'unquoted');
    if (s.spots >= QUOTED_AT) s.headline = fillHeadline(HEADLINES[s.headlinePick] ?? HEADLINES[0], s.name, s.factionShort);
  } else {
    ctx.fx('lose');
    const tpl = s.spots > 0 ? HEADLINES[s.headlinePick] : HEADLINES.find((h) => h.startsWith('DAY FOUR'));
    s.headline = fillHeadline(tpl ?? HEADLINES[0], s.name, s.factionShort);
  }
}

/** Spotted: a calm pause with a caption, then a slide back; that reporter writes it up. */
function spotted(s: MediaState, ctx: MinigameContext, by: number): void {
  s.spots++;
  s.spotter = by;
  s.spotTick = s.tick;
  s.watchTicks = 0;
  s.pause = Math.round(PAUSE_SECONDS * STEP_HZ);
  s.back = Math.round(BACK_SECONDS * STEP_HZ);
  s.moving = 0;
  const r = s.reporters[by];
  if (r) {
    r.spotted++;
    // turn to look at you during the pause (the visible cause)
    r.facing = Math.atan2(s.x - r.x, s.z - r.z);
  }
  ctx.fx('bad', { reporter: by, n: s.spots });
  if (!s.noComment) {
    s.noComment = true;
    addMoment(s, ctx, 'no-comment');
  }
  if (s.spots >= QUOTED_AT) addMoment(s, ctx, 'quoted');
  if (s.spots >= FRONT_PAGE_AT) {
    s.frontPage = true;
    finish(s, ctx, 'lapsed');
  }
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

  if (s.pause > 0) {
    // The calm pause: everyone holds still while the caption reads.
    s.pause--;
    s.moving = 0;
    if (s.tick >= s.end) finish(s, ctx, 'lapsed');
    return;
  }
  if (s.back > 0) {
    // Slide back down the path (towards the food court), facing the way you came.
    s.back--;
    const dz = KNOCKBACK / (BACK_SECONDS * STEP_HZ);
    if (walkable(s.x, s.z + dz)) s.z += dz;
    s.moving = 1;
    if (s.back === 0) {
      s.grace = Math.round(AFTER_GRACE_SECONDS * STEP_HZ);
      const r = s.reporters[s.spotter];
      if (r) {
        r.writing = Math.round(WRITE_UP_SECONDS * STEP_HZ);
        r.seeing = false;
      }
      for (const q of s.reporters) q.seeing = false;
      s.lastSteer = s.tick;
    }
    if (s.tick >= s.end) finish(s, ctx, 'lapsed');
    return;
  }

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

  // Reporters.
  s.rtick++;
  let seenBy = -1;
  for (let i = 0; i < s.reporters.length; i++) {
    const r = s.reporters[i]!;
    updateReporter(r, s.rtick);
    const sees = s.grace <= 0 && canSee(s, r);
    r.seeing = sees;
    if (sees && seenBy < 0) seenBy = i;
    if (!r.passed && s.z < r.z - 1.5) {
      r.passed = true;
      if (r.spotted === 0) ctx.fx('good', { passed: i });
    }
  }
  if (s.grace > 0) s.grace--;
  s.seen = seenBy >= 0;
  s.watchTicks = s.seen ? s.watchTicks + 1 : 0;

  if (s.z <= DOOR_Z) return finish(s, ctx, 'won');
  if (s.seen && s.watchTicks >= Math.round(SPOT_GRACE * STEP_HZ)) spotted(s, ctx, seenBy);
  if (s.phase === 'play' && s.tick >= s.end) return finish(s, ctx, 'lapsed');
}

// ---------------------------------------------------------------- score and result

export function finalScore(s: Readonly<MediaState>): number {
  if (s.phase === 'won') {
    const secs = ticksLeft(s) / STEP_HZ;
    const clean = s.spots === 0 ? 150 : 0;
    return Math.max(300, Math.round(500 + secs * 10 + clean - s.spots * SPOT_POINTS));
  }
  return Math.round(progress(s) * 240);
}

/** Result lines, chosen by outcome so the card never contradicts what happened. */
export const QUIPS = {
  clean: ['Reached the No Camera Zone. Not one quote.'],
  glimpsed: [
    "The live-blog says 'delegate sighted, briefly'. That's all.",
    'You crossed the footbridge like a rumour.',
    'The reporters filed about the duck instead.',
    'Through the doors. One notepad has half a sentence.',
  ],
  quoted: [
    "Quoted. Tomorrow's headline is you.",
    "'No comment,' you said. They printed it in bold.",
    'Quoted anonymously. Everyone knows it was you.',
    "Your full quote: 'um'. Front page.",
    'You made the doors. The quote made the front page.',
  ],
  unseenLate: ['The gossip account had it before you reached the doors.'],
  frontPage: ["Spotted three times. You're tomorrow's front page.", 'Third sighting. The front page writes itself.'],
  late: ['The doors closed before you reached them.', 'Out of time on the way. The notepads are full.', 'Still walking when the doors closed. Noted.'],
  lateBridge: ['Out of time on the footbridge. Nowhere to go but the lake.'],
} as const;

export type QuipOutcome = keyof typeof QUIPS;

export function quipOutcome(s: Readonly<MediaState>): QuipOutcome {
  if (s.frontPage) return 'frontPage';
  if (s.phase === 'won') return s.spots === 0 ? 'clean' : s.spots < QUOTED_AT ? 'glimpsed' : 'quoted';
  if (s.spots === 0) return 'unseenLate';
  return s.z <= LAKE.near && s.z >= LAKE.far ? 'lateBridge' : 'late';
}

function quipFor(s: Readonly<MediaState>): string {
  const pool = QUIPS[quipOutcome(s)] as readonly string[];
  const roll = Math.max(0, MINIGAMES.media.win.indexOf(s.quipWin as never)) + Math.max(0, MINIGAMES.media.lose.indexOf(s.quipLose as never));
  return pool[roll % pool.length] as string;
}

/** Stars: 3 = a clean, quick walk (no sighting, doors inside about 23 s: it takes practice);
 *  2 = a clean walk; 1 = reached the doors though spotted. Spotted three times is a loss. */
export const GRADES: [number, number, number] = [300, 640, 890];

/** Walk time (s) a clean walk needs for 3 stars (from the score: 500 + 10/s left + 150 clean). */
export const STAR3_WALK = ROUND_SECONDS - (GRADES[2] - 650) / 10;

/** What the next star needs, in a few words (the card's last row). */
export function nextStar(s: Readonly<MediaState>, grade: string): string {
  if (grade === 'unanimous') return 'All earned';
  if (grade === 'carried') return `Unseen, under ${Math.floor(STAR3_WALK)} s`;
  if (grade === 'amended') return 'Reach the doors unseen';
  return s.frontPage ? `Spotted under ${FRONT_PAGE_AT} times` : 'Reach the doors';
}

function result(s: Readonly<MediaState>): MinigameResult {
  const score = finalScore(s);
  const won = s.phase === 'won';
  const grade = won ? gradeFor(score, GRADES) : 'lapsed';
  const took = Math.round((s.endTick >= 0 ? s.endTick : s.tick) / STEP_HZ);
  const walk = `${Math.floor(took / 60)}:${String(took % 60).padStart(2, '0')}`;
  const stats = [
    // The card reports the walk itself (the clock counts down, not up).
    { label: won ? 'Walk time' : 'Distance', value: won ? walk : `${Math.round(progress(s) * ROUTE_LEN)} of ${ROUTE_LEN.toFixed(0)} m` },
    { label: 'Times spotted', value: String(s.spots) },
    { label: 'Next star', value: nextStar(s, grade) },
  ];
  const quip = quipFor(s);
  const out: MinigameResult = { score, grade, quip, stats, moments: [...s.moments] };
  if (s.frontPage) out.gradeLabel = 'Front page';
  else if (!won && s.spots > 0) out.gradeLabel = 'Quoted anonymously';
  // the mock headline is labelled as one, so it never reads as a stray heading on the card
  if (s.headline) out.headline = `Front page: ${s.headline}`;
  return out;
}

export const mediaSim: MinigameSim<MediaState, MediaInput> = {
  init: build,
  step,
  hud: (s) => {
    const left = ticksLeft(s) / STEP_HZ;
    return {
      // the clock shows from the start (play-test: a clock that only appeared near the end read
      // as a surprise limit)
      timeLeft: left,
      score: null,
      // short, and gone for the last stretch (the doors' sign and glow take over up there)
      status: s.phase === 'won' ? 'No Camera Zone' : metresLeft(s) > 14 ? `Doors: ${metresLeft(s)} m` : undefined,
    } satisfies HudState;
  },
  done: (s) => s.phase !== 'play',
  result,
};
