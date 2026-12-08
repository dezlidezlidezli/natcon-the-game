/**
 * X8 Key AND Towel: check-out morning at FedLiving. Pure and deterministic: no DOM, no three.js.
 *
 * One verb: TAP. Each room has five hiding spots; the key and the towel are in two of them. Tap a
 * spot and your delegate runs over and searches it. With both in hand, tap the FedLiving door to
 * hand them in. Three rooms before the 12:30 bus horn. Tapping the door with only the key gets
 * "Key's great. Where's the towel?" and costs two seconds.
 * Coordinates are stage pixels (STAGE_W x STAGE_H, origin top-left).
 */
import type { MomentKey } from '../../sim/ids';
import {
  STEP_HZ,
  gradeFor,
  roundTicks,
  type DepositDock,
  type HudState,
  type MinigameContext,
  type MinigameResult,
  type MinigameSim,
} from '../../sim/minigame';
import { inRect, type Pt, type Rect } from '../../sim/geom';
import { DEPOSIT_REASONS, KEYTOWEL_LINES, KEYTOWEL_SPOTS, MINIGAMES } from '../../data/content';

// ---------------------------------------------------------------- inputs

/** The one verb: a tap (finger down) at a stage point. */
export type KeytowelInput = { t: 'tap'; x: number; y: number };

// ---------------------------------------------------------------- tuning

export const ROUND_SECONDS = 60;
export const ROOMS = 4;
/** Calm start: the first two rooms have three spots, the last two five. */
export const SPOTS_BY_ROOM: readonly number[] = [3, 3, 5, 5];
const SLOTS_SMALL = [2, 3, 4];
export const WALK_SPEED = 170; // stage px per second
export const RUMMAGE_SECONDS = 0.45;
export const SWAP_SECONDS = 1.1;
export const OUTRO_SECONDS = 1.2;
export const FIND_POINTS = 75;
export const HANDIN_POINTS = 150;
export const TIME_POINTS_PER_SECOND = 8;
/** [amended, carried, unanimous]. All three rooms handed in is always at least amended. */
export const GRADE_BANDS: readonly [number, number, number] = [1, 1000, 1500];

export type SpotId = (typeof KEYTOWEL_SPOTS)[number]['id'];
/** 'door' is the hand-in door here and 'window' needs a wall, so neither is a hiding spot. */
export const HIDING_SPOTS: readonly SpotId[] = KEYTOWEL_SPOTS.map((s) => s.id).filter((id) => id !== 'door' && id !== 'window');

/** Layout (stage px). Exported so the view draws exactly what the sim hit-tests. */
export const LAYOUT = {
  /** Five slots: back left, back right, middle left, middle right, front centre. */
  slots: [
    { x: 6, y: 84, w: 54, h: 46 },
    { x: 120, y: 84, w: 54, h: 46 },
    { x: 6, y: 150, w: 54, h: 46 },
    { x: 120, y: 150, w: 54, h: 46 },
    { x: 63, y: 202, w: 54, h: 46 },
  ] as readonly Rect[],
  /** The FedLiving door in the back wall (tap target, includes the floor marker in front). */
  door: { x: 66, y: 44, w: 48, h: 50 } as Rect,
  /** Where the back wall meets the floor. */
  wallY: 72,
  doorStand: { x: 90, y: 84 } as Pt,
  start: { x: 90, y: 124 } as Pt,
  hitPad: 4,
};

/** Where the delegate stands to search a slot. */
export function standPoint(slot: number): Pt {
  const r = LAYOUT.slots[slot] as Rect;
  if (slot === 4) return { x: r.x + r.w + 8, y: r.y + r.h - 6 };
  // side slots: stand on the inner side, by the front corner
  const left = slot % 2 === 0;
  return { x: left ? r.x + r.w + 6 : r.x - 6, y: r.y + r.h - 6 };
}

export type Holds = 'key' | 'towel' | 'none';

export interface Spot {
  id: SpotId;
  slot: number;
  holds: Holds;
  searched: boolean;
  /** Tick the search finished (for the reveal animation), -1 before. */
  searchedTick: number;
}

export type Phase = 'play' | 'swap' | 'outro' | 'done';
/** Walk target: a slot index, DOOR, or NONE. */
export const DOOR = 99;
export const NONE = -1;

export interface KeytowelState {
  faction: string;
  phase: Phase;
  tick: number;
  phaseTick: number;
  limitTicks: number;
  penaltyTicks: number;
  room: number;
  roomsDone: number;
  roomStartTick: number;
  spots: Spot[];
  hasKey: boolean;
  hasTowel: boolean;
  me: Pt;
  target: number;
  rummage: number;
  /** Searches finished (the ghost-hand demo runs until the first one). */
  searches: number;
  /** Taps of any kind (the opening ghost hand goes after the first). */
  taps: number;
  /** Tick of the last correct input (the ghost hand returns 4 s after it). */
  lastGoodTick: number;
  wasted: number;
  refusals: number;
  points: number;
  timeBonus: number;
  /** Last tap (for popups and the speech bubble). */
  ptr: Pt;
  msg: string;
  msgTicks: number;
  /** FedLiving speech bubble. */
  say: string;
  sayTicks: number;
  horn: boolean;
  keyOnlyAtHorn: boolean;
  allDone: boolean;
  finishTick: number;
  quipIndex: number;
  moments: MomentKey[];
  docks: DepositDock[];
}

const COPY = MINIGAMES.keytowel;
/** Decoy finds that could read as a success are reworded so they are clearly not the key or towel. */
const JUNK_OVERRIDE: Partial<Record<SpotId, string>> = {
  bed: 'A lanyard. Not a key.',
  'policy-book': 'Your lanyard, under the Policy Book. Still no key.',
};
/** FedLiving's line when you bring only the key (bark B41, owner; also a lose quip). */
const KEYTOWEL_LINES_KEY_ONLY = COPY.lose[2] as string;

// ---------------------------------------------------------------- set-up

function buildRoom(s: KeytowelState, ctx: MinigameContext): void {
  const n = SPOTS_BY_ROOM[s.room] ?? 5;
  const slots = n === 3 ? SLOTS_SMALL : [0, 1, 2, 3, 4];
  const ids = ctx.rng.shuffle(HIDING_SPOTS).slice(0, n);
  const order = ctx.rng.shuffle(slots);
  const keyAt = order[0] as number;
  const towelAt = order[1] as number;
  s.spots = ids.map((id, i) => ({ slot: slots[i] as number, id })).map(({ id, slot }) => ({
    id,
    slot,
    holds: slot === keyAt ? 'key' : slot === towelAt ? 'towel' : 'none',
    searched: false,
    searchedTick: -1,
  }));
  s.hasKey = false;
  s.hasTowel = false;
  s.target = NONE;
  s.rummage = 0;
  s.roomStartTick = s.tick;
}

export function initKeytowel(ctx: MinigameContext): KeytowelState {
  const s: KeytowelState = {
    faction: ctx.faction,
    phase: 'play',
    tick: 0,
    phaseTick: 0,
    limitTicks: roundTicks(ROUND_SECONDS, ctx.extraTime),
    penaltyTicks: 0,
    room: 0,
    roomsDone: 0,
    roomStartTick: 0,
    spots: [],
    hasKey: false,
    hasTowel: false,
    me: { ...LAYOUT.start },
    target: NONE,
    rummage: 0,
    searches: 0,
    taps: 0,
    lastGoodTick: 0,
    wasted: 0,
    refusals: 0,
    points: 0,
    timeBonus: 0,
    ptr: { ...LAYOUT.start },
    msg: '',
    msgTicks: 0,
    say: '',
    sayTicks: 0,
    horn: false,
    keyOnlyAtHorn: false,
    allDone: false,
    finishTick: 0,
    quipIndex: ctx.rng.int(0, 1000),
    moments: [],
    docks: [],
  };
  buildRoom(s, ctx);
  return s;
}

// ---------------------------------------------------------------- helpers

export const timeLeftTicks = (s: Readonly<KeytowelState>): number => Math.max(0, s.limitTicks - s.penaltyTicks - s.tick);

function moment(s: KeytowelState, ctx: MinigameContext, slug: string): void {
  const key = `keytowel:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

function caption(s: KeytowelState, text: string, seconds = 2.2): void {
  s.msg = text;
  s.msgTicks = Math.round(seconds * STEP_HZ);
}

function dock(s: KeytowelState, id: string): void {
  const r = DEPOSIT_REASONS.find((d) => d.id === id);
  if (r && !s.docks.some((d) => d.reason === r.reason)) s.docks.push({ amount: r.amount, reason: r.reason });
}

/** The spot in a slot (rooms with three spots leave two slots empty). */
export const spotIn = (s: Readonly<KeytowelState>, slot: number): Spot | undefined => s.spots.find((p) => p.slot === slot);

/** The slot under a stage point (padded), or NONE. */
export function slotAt(p: Pt): number {
  for (let i = 0; i < LAYOUT.slots.length; i++) if (inRect(p, LAYOUT.slots[i] as Rect, LAYOUT.hitPad)) return i;
  return NONE;
}

export const doorHit = (p: Pt): boolean => inRect(p, LAYOUT.door, LAYOUT.hitPad);

function setPhase(s: KeytowelState, p: Phase): void {
  s.phase = p;
  s.phaseTick = 0;
}

// ---------------------------------------------------------------- step

function onTap(s: KeytowelState, i: KeytowelInput, ctx: MinigameContext): void {
  const p = { x: i.x, y: i.y };
  s.taps++;
  const slot = slotAt(p);
  if (slot !== NONE) {
    s.ptr = p;
    const spot = spotIn(s, slot);
    if (!spot) {
      s.ptr = p;
      ctx.fx('stray', { x: p.x, y: p.y });
      return;
    }
    if (spot.searched) {
      ctx.fx('checked', { slot });
      return;
    }
    if (s.target === slot) return;
    s.lastGoodTick = s.tick;
    // A new target cancels a rummage in progress (no penalty: you just walk off).
    s.target = slot;
    s.rummage = 0;
    ctx.fx('tap', { slot });
    return;
  }
  if (doorHit(p)) {
    s.ptr = p;
    if (s.hasKey && s.hasTowel) {
      if (s.target !== DOOR) {
        s.lastGoodTick = s.tick;
        s.target = DOOR;
        s.rummage = 0;
        ctx.fx('tap', { door: true });
      }
      return;
    }
    // Refused at the counter: a joke and a hint, never a penalty (stray taps are free).
    s.refusals++;
    if (s.hasKey) {
      s.say = KEYTOWEL_LINES_KEY_ONLY;
      moment(s, ctx, 'no-towel');
    } else s.say = s.hasTowel ? 'Towel AND key, please.' : 'Key AND towel, please.';
    s.sayTicks = Math.round(2.2 * STEP_HZ);
    ctx.fx('bad', { door: true, why: s.hasKey ? 'No towel!' : s.hasTowel ? 'No key!' : 'Need both!' });
  }
  // A stray floor tap: a wiggle and a hint, nothing else.
  s.ptr = p;
  ctx.fx('stray', { x: p.x, y: p.y });
}

function reveal(s: KeytowelState, spot: Spot, ctx: MinigameContext): void {
  spot.searched = true;
  spot.searchedTick = s.tick;
  s.searches++;
  s.target = NONE;
  s.rummage = 0;
  const r = LAYOUT.slots[spot.slot] as Rect;
  const at = { x: r.x + r.w / 2, y: r.y + 8, slot: spot.slot };
  if (spot.holds === 'none') {
    s.wasted++;
    const junk = JUNK_OVERRIDE[spot.id] ?? KEYTOWEL_SPOTS.find((k) => k.id === spot.id)?.junk ?? '';
    caption(s, junk, 1.8);
    ctx.fx('nope', at);
    return;
  }
  const pts = FIND_POINTS;
  s.points += pts;
  if (spot.holds === 'key') s.hasKey = true;
  else s.hasTowel = true;
  ctx.fx('good', { ...at, pts, item: spot.holds });
}

function handIn(s: KeytowelState, ctx: MinigameContext): void {
  s.roomsDone++;
  s.points += HANDIN_POINTS;
  s.target = NONE;
  s.hasKey = false;
  s.hasTowel = false;
  moment(s, ctx, 'both-returned');
  s.say = s.roomsDone >= ROOMS ? 'Every room. Deposit returned.' : 'Lovely. Next room.';
  s.sayTicks = Math.round(1.6 * STEP_HZ);
  ctx.fx('score', { pts: HANDIN_POINTS, room: s.roomsDone });
  if (s.roomsDone >= ROOMS) {
    s.allDone = true;
    s.timeBonus = Math.round((timeLeftTicks(s) / STEP_HZ) * TIME_POINTS_PER_SECOND);
    s.finishTick = s.tick;
    caption(s, 'Key AND towel. Every room. On the bus.', 3);
    setPhase(s, 'outro');
    ctx.fx('win');
  } else {
    // Swap the room now, so the "Room N" title only ever shows over the new room.
    s.room++;
    buildRoom(s, ctx);
    s.me = { ...LAYOUT.doorStand };
    s.lastGoodTick = s.tick;
    setPhase(s, 'swap');
  }
}

function horn(s: KeytowelState, ctx: MinigameContext): void {
  s.horn = true;
  s.keyOnlyAtHorn = s.hasKey && !s.hasTowel;
  s.finishTick = s.tick;
  s.target = NONE;
  moment(s, ctx, 'bus-horn');
  dock(s, 'missed-bus');
  if (s.keyOnlyAtHorn) {
    moment(s, ctx, 'no-towel');
    dock(s, 'no-towel');
  }
  caption(s, KEYTOWEL_LINES.horn, 3);
  ctx.fx('horn');
  ctx.fx('lose');
  setPhase(s, 'outro');
}

function walk(s: KeytowelState, to: Pt): boolean {
  const dx = to.x - s.me.x;
  const dy = to.y - s.me.y;
  const d = Math.hypot(dx, dy);
  const stepPx = WALK_SPEED / STEP_HZ;
  if (d <= stepPx) {
    s.me.x = to.x;
    s.me.y = to.y;
    return true;
  }
  s.me.x += (dx / d) * stepPx;
  s.me.y += (dy / d) * stepPx;
  return false;
}

export function stepKeytowel(s: KeytowelState, inputs: readonly KeytowelInput[], ctx: MinigameContext): void {
  if (s.phase === 'done') return;
  if (s.phase === 'play') for (const i of inputs) if (i && i.t === 'tap') onTap(s, i, ctx);

  if (s.phase === 'play') {
    if (s.target === DOOR) {
      if (walk(s, LAYOUT.doorStand)) handIn(s, ctx);
    } else if (s.target !== NONE) {
      const spot = spotIn(s, s.target) as Spot;
      if (walk(s, standPoint(s.target))) {
        if (s.rummage === 0) ctx.fx('rummage', { slot: s.target });
        s.rummage++;
        if (s.rummage >= Math.round(RUMMAGE_SECONDS * STEP_HZ)) reveal(s, spot, ctx);
      }
    }
  } else if (s.phase === 'swap') {
    if (s.phaseTick >= Math.round(SWAP_SECONDS * STEP_HZ)) {
      setPhase(s, 'play');
    }
  } else if (s.phase === 'outro') {
    if (s.phaseTick >= Math.round(OUTRO_SECONDS * STEP_HZ)) {
      setPhase(s, 'done');
      return;
    }
  }

  s.tick++;
  s.phaseTick++;
  if (s.msgTicks > 0) s.msgTicks--;
  if (s.sayTicks > 0) s.sayTicks--;
  if ((s.phase === 'play' || s.phase === 'swap') && timeLeftTicks(s) <= 0) horn(s, ctx);
}

// ---------------------------------------------------------------- scoring

export function liveScore(s: Readonly<KeytowelState>): number {
  return Math.max(0, Math.round(s.points + s.timeBonus));
}

const fmt = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** Win quips that are always true (some pool lines name a specific spot or a second towel). */
const WIN_QUIPS = [0, 1, 2, 4, 5, 7].map((i) => COPY.win[i] as string);

export function resultKeytowel(s: Readonly<KeytowelState>): MinigameResult {
  const score = liveScore(s);
  const stats = [
    { label: 'Rooms handed in', value: `${s.roomsDone} / ${ROOMS}` },
    { label: 'Time to spare', value: s.allDone ? fmt(timeLeftTicks({ ...s, tick: s.finishTick }) / STEP_HZ) : '0:00' },
    { label: 'Spots searched', value: String(s.searches) },
  ];
  const base = { score, stats, moments: [...s.moments], depositDocks: [...s.docks] };
  if (s.allDone) {
    const grade = gradeFor(score, GRADE_BANDS);
    return { ...base, grade, quip: WIN_QUIPS[s.quipIndex % WIN_QUIPS.length] as string, headline: 'Delegate returns towel. Staff stunned.' };
  }
  const grade = s.roomsDone > 0 ? 'amended' : 'lapsed';
  if (s.keyOnlyAtHorn) {
    return { ...base, grade, gradeLabel: COPY.jokeGrade, quip: s.quipIndex % 2 ? (COPY.lose[0] as string) : (COPY.lose[2] as string) };
  }
  const lose = [COPY.lose[1], COPY.lose[7]] as string[];
  return { ...base, grade, quip: lose[s.quipIndex % lose.length] as string };
}

export function hudKeytowel(s: Readonly<KeytowelState>): HudState {
  return { timeLeft: (s.allDone ? timeLeftTicks({ ...s, tick: s.finishTick }) : timeLeftTicks(s)) / STEP_HZ, score: liveScore(s), status: KEYTOWEL_LINES.clock };
}

export const keytowelSim: MinigameSim<KeytowelState, KeytowelInput> = {
  init: initKeytowel,
  step: stepKeytowel,
  hud: hudKeytowel,
  done: (s) => s.phase === 'done',
  result: resultKeytowel,
};
