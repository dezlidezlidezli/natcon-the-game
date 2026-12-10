/**
 * X8 Key AND Towel: check-out morning at FedLiving, as a memory and tracking game. Pure and
 * deterministic: no DOM, no three.js.
 *
 * Each of five rooms: LOOK (the tidy room shows where the key and the towel are, among other
 * things), DROP (your roommate bursts in and covers land on every spot), SWAP (the roommate shoves
 * covered spots around, shell-game style), FETCH (tap the cover hiding the key and the one hiding
 * the towel). Both found: the room is done and the next one starts. One verb: TAP.
 * Coordinates are stage pixels (STAGE_W x STAGE_H, origin top-left).
 */
import type { MomentKey } from '../../sim/ids';
import {
  STEP_HZ,
  roundTicks,
  type DepositDock,
  type Grade,
  type HudState,
  type MinigameContext,
  type MinigameResult,
  type MinigameSim,
} from '../../sim/minigame';
import { inRect, type Pt, type Rect } from '../../sim/geom';
import { DEPOSIT_REASONS, KEYTOWEL_LINES, MINIGAMES } from '../../data/content';

// ---------------------------------------------------------------- inputs

/** The one verb: a tap (finger down) at a stage point. */
export type KeytowelInput = { t: 'tap'; x: number; y: number };

// ---------------------------------------------------------------- tuning

export const ROUND_SECONDS = 75;
export const ROOMS = 5;
/** Per room (index 0..4). */
export const SPOTS_BY_ROOM: readonly number[] = [3, 4, 4, 5, 5];
/** Look time: a base plus a little per spot. */
export const LOOK_BASE_SECONDS = 1.1;
export const LOOK_PER_SPOT_SECONDS = 0.5;
export const SWAPS_BY_ROOM: readonly number[] = [1, 2, 3, 3, 4];
export const SWAP_SECONDS: readonly number[] = [0.8, 0.75, 0.7, 0.65, 0.6];
/** Look-alike covers per room: rooms 1-3 all different, room 4 one pair, room 5 two pairs. */
export const LOOKALIKE_PAIRS: readonly number[] = [0, 0, 0, 1, 2];
/** A rest between shoves. Shoves never overlap: one moving pair at a time. */
export const SWAP_GAP_SECONDS = 0.15;
/**
 * The still beat: after the last cover has landed (and the roommate has stepped back to the
 * doorway) everything holds still this long before the first shove.
 */
export const STILL_SECONDS = 0.6;
export const DROP_SECONDS = 1.0;
/** Covers fall one by one; the key and towel covers land last, a beat after the rest. */
export const DROP_STAGGER_SECONDS = 0.08;
export const DROP_BEAT_SECONDS = 0.2;
export const DROP_FALL_SECONDS = 0.3;
/** After the second find: the room is shown done, then the covers lift away. */
export const CLEAR_SECONDS = 0.8;
export const OUTRO_SECONDS = 1.2;
export const WRONG_PENALTY_SECONDS = 1.0;
export const FIND_POINTS = 50;
export const ROOM_POINTS = 100;
export const TIME_POINTS_PER_SECOND = 5;
/** 3 stars: at most this many wrong spots. */
export const STAR3_WRONG = 1;
/** 2 stars: at most this many wrong spots. Any finish is at least 1 star. */
export const STAR2_WRONG = 4;

/** Layout (stage px). Exported so the view draws exactly what the sim hit-tests. */
export const LAYOUT = {
  /** Six slots, two rows of three: 0 1 2 at the back, 3 4 5 at the front. */
  slots: [
    { x: 8, y: 92, w: 50, h: 48 },
    { x: 65, y: 92, w: 50, h: 48 },
    { x: 122, y: 92, w: 50, h: 48 },
    { x: 8, y: 162, w: 50, h: 48 },
    { x: 65, y: 162, w: 50, h: 48 },
    { x: 122, y: 162, w: 50, h: 48 },
  ] as readonly Rect[],
  /** The door in the back wall the roommate bursts through. */
  door: { x: 90, y: 76 } as Pt,
  /** Where the back wall meets the floor. */
  wallY: 72,
  start: { x: 90, y: 260 } as Pt,
  hitPad: 3,
  /** Where the roommate steps back to (the doorway) and leaves the room before the shuffle. */
  mateSwap: { x: 90, y: 70 } as Pt,
  /** Where the roommate stops just inside the door to throw the covers. */
  mateThrow: { x: 90, y: 82 } as Pt,
};

/** Generous stage-px bounds of a cover drawn at a stage point (the 3D prop is set 10 px lower). */
export const coverBounds = (p: Pt): Rect => ({ x: p.x - 26, y: p.y - 30, w: 52, h: 62 });
/** Generous stage-px bounds of a standing character whose feet are at p (the body rises above). */
export const mateBounds = (p: Pt): Rect => ({ x: p.x - 14, y: p.y - 30, w: 28, h: 34 });

/** Roommate timeline in the drop phase (seconds): in, throw, back to the doorway, then still. */
export const MATE_IN_SECONDS = 0.25;
export const MATE_BACK_FROM_SECONDS = 0.55;
export const MATE_BACK_SECONDS = 0.8;
/** Which slots a room with n spots uses. */
export const SLOTS_BY_COUNT: Record<number, readonly number[]> = {
  3: [0, 2, 4],
  4: [0, 2, 3, 5],
  5: [0, 2, 3, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
};

export const slotCentre = (slot: number): Pt => {
  const r = LAYOUT.slots[slot] as Rect;
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
};
/** Where you stand to reach under a cover: just in front of it. */
export const reachPoint = (slot: number): Pt => {
  const r = LAYOUT.slots[slot] as Rect;
  return { x: r.x + r.w / 2, y: r.y + r.h + 12 };
};

/**
 * Where the roommate's feet are (stage px), pure from the state, or null when they are not in the
 * room. Burst in on the drop, throw the covers, step back out through the door before the still
 * beat. During the shuffle they are gone: the covers slide on their own, nothing stands over them.
 */
export function matePos(s: Readonly<{ phase: Phase; phaseTick: number }>): Pt | null {
  const door = LAYOUT.door;
  const sec = s.phaseTick / STEP_HZ;
  const lerp = (a: Pt, b: Pt, k: number): Pt => {
    const e = Math.max(0, Math.min(1, k));
    const q = e * e * (3 - 2 * e);
    return { x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q };
  };
  if (s.phase === 'drop') {
    if (sec < MATE_IN_SECONDS) return lerp(door, LAYOUT.mateThrow, sec / MATE_IN_SECONDS);
    if (sec < MATE_BACK_FROM_SECONDS) return { ...LAYOUT.mateThrow };
    if (sec < MATE_BACK_SECONDS) return lerp(LAYOUT.mateThrow, LAYOUT.mateSwap, (sec - MATE_BACK_FROM_SECONDS) / (MATE_BACK_SECONDS - MATE_BACK_FROM_SECONDS));
  }
  return null;
}

/** What can sit on a spot. 'pillow' is the towel-coloured decoy (room 5 only). */
export type Item = 'key' | 'towel' | 'htv' | 'lanyards' | 'sock' | 'cup' | 'book' | 'flyers' | 'pillow';
export const GAG_ITEMS: readonly Item[] = ['htv', 'lanyards', 'sock', 'cup', 'book', 'flyers'];
/** 2-3 word popup when a cover is lifted. */
export const GAG_TEXT: Record<Item, string> = {
  key: 'Key!',
  towel: 'Towel!',
  htv: 'How-to-votes',
  lanyards: 'Lanyard pile',
  sock: 'One sock',
  cup: 'A red cup',
  book: 'Policy Book',
  flyers: 'Just flyers',
  pillow: 'A pillowcase',
};
export type Cover = 'doona' | 'bags' | 'pizza' | 'laundry';
export const COVERS: readonly Cover[] = ['doona', 'bags', 'pizza', 'laundry'];

export interface Spot {
  item: Item;
  cover: Cover;
  /** 0, or 1 for the second of a look-alike pair (same kind, a slightly different shade and trim). */
  variant: 0 | 1;
  slot: number;
  open: boolean;
  /** Tick the cover was lifted, -1 before. */
  openTick: number;
}

/** One shove: the contents of slots a and b change places over [start, start + dur) ticks of the swap phase. */
export interface Swap {
  a: number;
  b: number;
  start: number;
  dur: number;
}

export type Phase = 'look' | 'drop' | 'swap' | 'fetch' | 'clear' | 'outro' | 'done';

export interface KeytowelState {
  faction: string;
  phase: Phase;
  tick: number;
  phaseTick: number;
  limitTicks: number;
  penaltyTicks: number;
  room: number;
  roomsDone: number;
  spots: Spot[];
  swaps: Swap[];
  /** Swaps already applied this room. */
  swapsDone: number;
  hasKey: boolean;
  hasTowel: boolean;
  /** Your delegate: where they stand now, and where they came from (the view slides). */
  me: Pt;
  meFrom: Pt;
  meTick: number;
  /** Taps on covers in fetch phases (the room-1 ghost hand goes after the first). */
  taps: number;
  wasted: number;
  points: number;
  timeBonus: number;
  /** Last tap (for popups). */
  ptr: Pt;
  horn: boolean;
  allDone: boolean;
  finishTick: number;
  quipIndex: number;
  moments: MomentKey[];
  docks: DepositDock[];
}

const COPY = MINIGAMES.keytowel;

// ---------------------------------------------------------------- helpers

export const lookTicks = (room: number): number =>
  Math.round((LOOK_BASE_SECONDS + LOOK_PER_SPOT_SECONDS * (SPOTS_BY_ROOM[room] ?? 5)) * STEP_HZ);

/** Ticks into the drop before this spot's cover starts to fall: the key and towel covers go last. */
export function dropDelayTicks(s: Readonly<KeytowelState>, sp: Readonly<Spot>): number {
  const others = s.spots.filter((p) => p.item !== 'key' && p.item !== 'towel');
  const i = others.indexOf(sp as Spot);
  const sec = i >= 0 ? i * DROP_STAGGER_SECONDS : others.length * DROP_STAGGER_SECONDS + DROP_BEAT_SECONDS + (sp.item === 'towel' ? 0.1 : 0);
  return Math.round(sec * STEP_HZ);
}
export const DROP_TICKS = Math.round(DROP_SECONDS * STEP_HZ);
export const CLEAR_TICKS = Math.round(CLEAR_SECONDS * STEP_HZ);
/** Length of a room's swap phase in ticks (a short settle after the last shove). */
export const swapPhaseTicks = (s: Readonly<KeytowelState>): number => s.swaps.reduce((m, w) => Math.max(m, w.start + w.dur), 0) + Math.round(0.3 * STEP_HZ);

export const timeLeftTicks = (s: Readonly<KeytowelState>): number => Math.max(0, s.limitTicks - s.penaltyTicks - s.tick);

export const spotIn = (s: Readonly<KeytowelState>, slot: number): Spot | undefined => s.spots.find((p) => p.slot === slot);
export const slotOf = (s: Readonly<KeytowelState>, item: Item): number => s.spots.find((p) => p.item === item)?.slot ?? -1;

/** The slot under a stage point (padded) that holds a spot, or -1. */
export function slotAt(s: Readonly<KeytowelState>, p: Pt): number {
  for (const sp of s.spots) if (inRect(p, LAYOUT.slots[sp.slot] as Rect, LAYOUT.hitPad)) return sp.slot;
  return -1;
}

/** Items you still need in this room. */
export const needed = (s: Readonly<KeytowelState>): Item[] => [...(s.hasKey ? [] : ['key' as const]), ...(s.hasTowel ? [] : ['towel' as const])];

function moment(s: KeytowelState, ctx: MinigameContext, slug: string): void {
  const key = `keytowel:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

function dock(s: KeytowelState, id: string): void {
  const r = DEPOSIT_REASONS.find((d) => d.id === id);
  if (r && !s.docks.some((d) => d.reason === r.reason)) s.docks.push({ amount: r.amount, reason: r.reason });
}

function setPhase(s: KeytowelState, p: Phase): void {
  s.phase = p;
  s.phaseTick = 0;
}

// ---------------------------------------------------------------- set-up

const swapped = (x: number, w: { a: number; b: number }): number => (x === w.a ? w.b : x === w.b ? w.a : x);

/** A shove along a row over a third cover in between (it would hide the shove): never planned. */
export const passesOver = (a: number, b: number, slots: readonly number[]): boolean =>
  Math.floor(a / 3) === Math.floor(b / 3) && Math.abs(a - b) === 2 && slots.includes((a + b) / 2);

/** Plan the room's shoves on the slots in use, tracking where the key and the towel go. */
function planSwaps(room: number, slots: readonly number[], keyAt: number, towelAt: number, ctx: MinigameContext): Swap[] {
  const n = SWAPS_BY_ROOM[room] ?? 1;
  const dur = Math.round((SWAP_SECONDS[room] ?? 0.4) * STEP_HZ);
  const gap = Math.round(SWAP_GAP_SECONDS * STEP_HZ);
  const out: Swap[] = [];
  let key = keyAt;
  let towel = towelAt;
  // The still beat: nothing moves before the first shove.
  let t = Math.round(STILL_SECONDS * STEP_HZ);
  for (let i = 0; i < n; i++) {
    const prev = out[out.length - 1];
    let a = -1;
    let b = -1;
    for (let tries = 0; tries < 60; tries++) {
      const pair = ctx.rng.shuffle(slots).slice(0, 2);
      a = pair[0] as number;
      b = pair[1] as number;
      if (passesOver(a, b, slots)) continue;
      const has = (x: number): boolean => x === a || x === b;
      const tracked = has(key) || has(towel);
      // Room 1 teaches: its one shove moves the key or the towel. Rooms 1-3: never key against towel.
      if (room === 0 && !tracked) continue;
      if (room <= 2 && has(key) && has(towel)) continue;
      // Most shoves matter: from room 2, every other shove moves a tracked thing.
      if (room > 0 && i % 2 === 0 && !tracked) continue;
      // Never the same pair twice running (it reads as a jiggle, not a shove).
      if (prev && ((prev.a === a && prev.b === b) || (prev.a === b && prev.b === a)) && tries < 50) continue;
      break;
    }
    const w = { a, b, start: t, dur };
    out.push(w);
    t += dur + gap;
    key = swapped(key, w);
    towel = swapped(towel, w);
  }
  return out;
}

function buildRoom(s: KeytowelState, ctx: MinigameContext): void {
  const n = SPOTS_BY_ROOM[s.room] ?? 6;
  const slots = SLOTS_BY_COUNT[n] ?? (SLOTS_BY_COUNT[6] as readonly number[]);
  const order = ctx.rng.shuffle(slots);
  const gags = ctx.rng.shuffle(GAG_ITEMS);
  // Rooms 1-3: every cover looks different. Room 4: one look-alike pair. Room 5: two pairs.
  let kinds = ctx.rng.shuffle(COVERS);
  const pairs = LOOKALIKE_PAIRS[s.room] ?? 0;
  // Two pairs: one warm and one cool, never the two flat white-topped kinds (doona and laundry),
  // so the two pairs are plainly different from each other while each pair's twins look alike.
  if (pairs >= 2) {
    const warm: Cover = ctx.rng.chance(0.5) ? 'pizza' : 'laundry';
    const cool: Cover = warm === 'laundry' ? 'bags' : ctx.rng.chance(0.5) ? 'doona' : 'bags';
    kinds = [warm, cool, ...kinds.filter((k) => k !== warm && k !== cool)];
  }
  const covers: Cover[] = [];
  for (let i = 0; i < pairs; i++) covers.push(kinds[i] as Cover, kinds[i] as Cover);
  for (let i = pairs; covers.length < n; i++) covers.push(kinds[i % kinds.length] as Cover);
  const coverOrder = ctx.rng.shuffle(covers);
  const decoy = s.room === ROOMS - 1;
  const seen = new Set<Cover>();
  s.spots = order.map((slot, i) => {
    const cover = coverOrder[i % coverOrder.length] as Cover;
    // the second of a look-alike pair is its twin: same kind, its own shade and trim
    const variant: 0 | 1 = seen.has(cover) ? 1 : 0;
    seen.add(cover);
    return {
      slot,
      item: i === 0 ? 'key' : i === 1 ? 'towel' : decoy && i === 2 ? 'pillow' : (gags[i - 2] as Item),
      cover,
      variant,
      open: false,
      openTick: -1,
    };
  });
  s.swaps = planSwaps(s.room, slots, order[0] as number, order[1] as number, ctx);
  s.swapsDone = 0;
  s.hasKey = false;
  s.hasTowel = false;
  s.meFrom = { ...s.me };
  s.me = { ...LAYOUT.start };
  s.meTick = s.tick;
}

export function initKeytowel(ctx: MinigameContext): KeytowelState {
  const s: KeytowelState = {
    faction: ctx.faction,
    phase: 'look',
    tick: 0,
    phaseTick: 0,
    limitTicks: roundTicks(ROUND_SECONDS, ctx.extraTime),
    penaltyTicks: 0,
    room: 0,
    roomsDone: 0,
    spots: [],
    swaps: [],
    swapsDone: 0,
    hasKey: false,
    hasTowel: false,
    me: { ...LAYOUT.start },
    meFrom: { ...LAYOUT.start },
    meTick: 0,
    taps: 0,
    wasted: 0,
    points: 0,
    timeBonus: 0,
    ptr: { ...LAYOUT.start },
    horn: false,
    allDone: false,
    finishTick: 0,
    quipIndex: ctx.rng.int(0, 1000),
    moments: [],
    docks: [],
  };
  buildRoom(s, ctx);
  return s;
}

// ---------------------------------------------------------------- step

function onTap(s: KeytowelState, i: KeytowelInput, ctx: MinigameContext): void {
  const p = { x: i.x, y: i.y };
  s.ptr = p;
  const slot = slotAt(s, p);
  if (slot < 0) return; // the floor: nothing happens, nothing is lost
  const spot = spotIn(s, slot) as Spot;
  s.taps++;
  if (spot.open) {
    ctx.fx('checked', { slot });
    return;
  }
  spot.open = true;
  spot.openTick = s.tick;
  s.meFrom = { ...s.me };
  s.me = reachPoint(slot);
  s.meTick = s.tick;
  const c = slotCentre(slot);
  if (spot.item === 'key' || spot.item === 'towel') {
    if (spot.item === 'key') s.hasKey = true;
    else s.hasTowel = true;
    s.points += FIND_POINTS;
    ctx.fx('good', { x: c.x, y: c.y - 16, item: spot.item, slot });
    if (s.hasKey && s.hasTowel) roomDone(s, ctx);
    return;
  }
  s.wasted++;
  s.penaltyTicks += Math.round(WRONG_PENALTY_SECONDS * STEP_HZ);
  ctx.fx('nope', { x: c.x, y: c.y - 16, text: GAG_TEXT[spot.item], slot });
}

function roomDone(s: KeytowelState, ctx: MinigameContext): void {
  s.roomsDone++;
  s.points += ROOM_POINTS;
  moment(s, ctx, 'both-returned');
  ctx.fx('score', { pts: ROOM_POINTS, room: s.roomsDone });
  if (s.roomsDone >= ROOMS) {
    s.allDone = true;
    s.finishTick = s.tick;
    s.timeBonus = Math.round((timeLeftTicks(s) / STEP_HZ) * TIME_POINTS_PER_SECOND);
    setPhase(s, 'outro');
    ctx.fx('win');
  } else setPhase(s, 'clear');
}

function horn(s: KeytowelState, ctx: MinigameContext): void {
  s.horn = true;
  s.finishTick = s.tick;
  moment(s, ctx, 'bus-horn');
  dock(s, 'missed-bus');
  if (s.hasKey && !s.hasTowel) {
    moment(s, ctx, 'no-towel');
    dock(s, 'no-towel');
  } else if (s.hasTowel && !s.hasKey) dock(s, 'no-key');
  ctx.fx('horn', { text: KEYTOWEL_LINES.horn });
  ctx.fx('lose');
  setPhase(s, 'outro');
}

function applyDueSwaps(s: KeytowelState): void {
  while (s.swapsDone < s.swaps.length) {
    const w = s.swaps[s.swapsDone] as Swap;
    if (s.phaseTick < w.start + w.dur) break;
    const pa = spotIn(s, w.a);
    const pb = spotIn(s, w.b);
    if (pa) pa.slot = w.b;
    if (pb) pb.slot = w.a;
    s.swapsDone++;
  }
}

/** How far a shoved cover bows out from the straight line (stage px): the two pass side by side. */
export const SWAP_ARC = 16;
/**
 * Where a cover's centre may go while it is shoved (stage px): never further out than the outer
 * slots, so a bowing cover never leaves the room or the screen (keytowel.test.ts projects it).
 */
export const COVER_PLAY = { x0: 33, x1: 147, y0: 108, y1: 194 };
const smooth = (k: number): number => k * k * (3 - 2 * k);

/**
 * Where a spot's cover is on the stage right now (pure, shared by the view and the tests): at its
 * slot, or part-way along a shove's arc. `moving` is the shove's progress 0..1, or -1 when still.
 * `hop` (0..1) is how high it is lifted: of each shoved pair the cover from slot `a` hops over and
 * the other slides along the floor, so the two never merge into one shape as they pass.
 */
export function coverPos(s: Readonly<KeytowelState>, sp: Readonly<Spot>, tickOffset = 0): { x: number; y: number; moving: number; hop: number } {
  const home = slotCentre(sp.slot);
  if (s.phase !== 'swap') return { ...home, moving: -1, hop: 0 };
  const t = s.phaseTick + tickOffset;
  for (let i = s.swapsDone; i < s.swaps.length; i++) {
    const w = s.swaps[i] as Swap;
    // A shove not yet applied in the sim holds at its end, so a cover never jumps back.
    if (t < w.start) continue;
    if (sp.slot !== w.a && sp.slot !== w.b) continue;
    const from = home;
    const to = slotCentre(sp.slot === w.a ? w.b : w.a);
    const k = smooth(Math.min(1, (t - w.start) / w.dur));
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    const arc = Math.sin(Math.PI * k);
    const bow = arc * SWAP_ARC;
    // The pair bows apart side by side; if either would bow out past the outer slots, the pair
    // moves inward together (it stays the same distance apart, and stays in the room).
    const mine = { x: from.x + dx * k + (-dy / len) * bow, y: from.y + dy * k + (dx / len) * bow };
    const other = { x: to.x - dx * k + (dy / len) * bow, y: to.y - dy * k + (-dx / len) * bow };
    const shift = (a: number, b: number, lo: number, hi: number): number =>
      Math.min(a, b) < lo ? lo - Math.min(a, b) : Math.max(a, b) > hi ? hi - Math.max(a, b) : 0;
    // mid-shove the bounds draw in a little more (a hopping cover looks bigger), easing in from 0
    const inset = 4 * arc;
    const x = mine.x + shift(mine.x, other.x, COVER_PLAY.x0 + inset, COVER_PLAY.x1 - inset);
    const y = mine.y + shift(mine.y, other.y, COVER_PLAY.y0, COVER_PLAY.y1);
    return { x, y, moving: k, hop: sp.slot === w.a ? arc : 0 };
  }
  return { ...home, moving: -1, hop: 0 };
}

export function stepKeytowel(s: KeytowelState, inputs: readonly KeytowelInput[], ctx: MinigameContext): void {
  if (s.phase === 'done') return;
  for (const i of inputs) {
    if (!i || i.t !== 'tap') continue;
    if (s.phase === 'fetch') onTap(s, i, ctx);
    // While the covers drop and move: a tiny "wait" on a cover, never a penalty.
    else if ((s.phase === 'drop' || s.phase === 'swap') && slotAt(s, { x: i.x, y: i.y }) >= 0) ctx.fx('wait', { x: i.x, y: i.y });
  }

  switch (s.phase) {
    case 'look':
      if (s.phaseTick >= lookTicks(s.room)) {
        setPhase(s, 'drop');
        ctx.fx('burst', { room: s.room });
      }
      break;
    case 'drop':
      if (s.phaseTick >= DROP_TICKS) setPhase(s, 'swap');
      break;
    case 'swap':
      applyDueSwaps(s);
      if (s.swapsDone >= s.swaps.length && s.phaseTick >= swapPhaseTicks(s)) {
        setPhase(s, 'fetch');
        ctx.fx('fetch', { room: s.room });
      }
      break;
    case 'clear':
      if (s.phaseTick >= CLEAR_TICKS) {
        s.room++;
        buildRoom(s, ctx);
        setPhase(s, 'look');
      }
      break;
    case 'outro':
      if (s.phaseTick >= Math.round(OUTRO_SECONDS * STEP_HZ)) {
        setPhase(s, 'done');
        return;
      }
      break;
    default:
      break;
  }

  s.tick++;
  s.phaseTick++;
  if (s.phase !== 'outro' && !s.allDone && timeLeftTicks(s) <= 0) horn(s, ctx);
}

// ---------------------------------------------------------------- scoring

export function liveScore(s: Readonly<KeytowelState>): number {
  return Math.max(0, Math.round(s.points + s.timeBonus));
}

/**
 * Win quips by outcome (indices into the copy's win pool): a close finish, time to spare, a clean
 * run and a run with a few wrong covers each get lines that are true of them.
 */
const QUIPS = { any: [0, 1, 2], close: [7], spare: [4], clean: [3], messy: [5, 6] } as const;
export const SPARE_SECONDS = 20;
export const CLOSE_SECONDS = 8;

export function winQuip(wrong: number, secondsLeft: number, pick: number): string {
  const pool: number[] = [];
  if (secondsLeft < CLOSE_SECONDS) pool.push(...QUIPS.close);
  else if (secondsLeft >= SPARE_SECONDS) pool.push(...QUIPS.spare);
  if (wrong === 0) pool.push(...QUIPS.clean);
  else if (wrong >= 2) pool.push(...QUIPS.messy);
  if (!pool.length) pool.push(...QUIPS.any);
  return COPY.win[pool[pick % pool.length] as number] as string;
}

/** Finishing is a pass; stars come from wrong spots (and a little time to spare for 3). */
export function gradeKeytowel(wrong: number): Grade {
  if (wrong <= STAR3_WRONG) return 'unanimous';
  if (wrong <= STAR2_WRONG) return 'carried';
  return 'amended';
}

/** What the next star needs, in a few words that fit the card at 320 px (null at three stars). */
export function nextStar(s: Readonly<KeytowelState>): string | null {
  if (!s.allDone) return `Finish all ${ROOMS} rooms`;
  if (s.wasted > STAR2_WRONG) return `At most ${STAR2_WRONG} wrong covers`;
  if (s.wasted > STAR3_WRONG) return `At most ${STAR3_WRONG} wrong cover`;
  return null;
}

export function resultKeytowel(s: Readonly<KeytowelState>): MinigameResult {
  const score = liveScore(s);
  // The card's own deposit line gives the amount (one line, not two); the quip says why.
  const stats = [
    { label: 'Rooms done', value: `${s.roomsDone} of ${ROOMS}` },
    { label: 'Wrong spots', value: String(s.wasted) },
  ];
  const next = nextStar(s);
  if (next) stats.push({ label: 'Next star', value: next });
  const base = { score, stats, moments: [...s.moments], depositDocks: [...s.docks] };
  if (s.allDone) {
    const left = timeLeftTicks({ ...s, tick: s.finishTick }) / STEP_HZ;
    return { ...base, grade: gradeKeytowel(s.wasted), quip: winQuip(s.wasted, left, s.quipIndex) };
  }
  const lost = s.hasKey && !s.hasTowel ? ' without your towel' : s.hasTowel && !s.hasKey ? ' without your key' : '';
  return { ...base, grade: 'lapsed', quip: `The bus left${lost}. ${s.roomsDone} of ${ROOMS} rooms done.` };
}

export function hudKeytowel(s: Readonly<KeytowelState>): HudState {
  const left = s.allDone || s.horn ? timeLeftTicks({ ...s, tick: s.finishTick }) : timeLeftTicks(s);
  return { timeLeft: left / STEP_HZ, score: liveScore(s) };
}

export const keytowelSim: MinigameSim<KeytowelState, KeytowelInput> = {
  init: initKeytowel,
  step: stepKeytowel,
  hud: hudKeytowel,
  done: (s) => s.phase === 'done',
  result: resultKeytowel,
};
