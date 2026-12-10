/**
 * M5 Check-in — the reference sim. Pure and deterministic: no DOM, no three.js.
 *
 * One verb: DRAG. Your open bag is a pile: a few big notes and cards at the bottom, chunky
 * clutter on top. Drag clutter aside (out of the bag, or onto the table round the desk: free) to
 * dig, then drag the asked-for thing onto the check-in desk. Six digs, six different asks, each in
 * a re-shuffled bag: the first is gentle (it teaches), later ones are buried under 2-5 things with
 * look-alikes (a $5 by the $50, unsigned Codes, last year's ticket) told apart by one named mark.
 * Notes differ by colour and by a big numeral: a $5 is never in the $50's gold.
 *
 * Coordinates are stage pixels (STAGE_W x STAGE_H, origin top-left).
 */
import type { FactionId, MomentKey } from '../../sim/ids';
import {
  STEP_HZ,
  roundTicks,
  type DepositDock,
  type HudState,
  type MinigameContext,
  type MinigameResult,
  type MinigameSim,
} from '../../sim/minigame';
import { inRect, type Pt, type Rect } from '../../sim/geom';
import { MINIGAMES } from '../../data/content/minigames';

// ---------------------------------------------------------------- inputs

/** Abstract pointer input: the view forwards finger down/move/up in stage coordinates. */
export type CheckinInput =
  | { t: 'down'; x: number; y: number }
  | { t: 'move'; x: number; y: number }
  | { t: 'up'; x: number; y: number };

// ---------------------------------------------------------------- tuning

export const ROUND_SECONDS = 42;
/** Three stars: all six handed over, no wrong offer, and this much clock left. */
export const THREE_STAR_LEFT = 6;
/** Every wrong offer costs this, always (a play-tester saw one free and one charged: confusing). */
export const PENALTY_SECONDS = 3;
/** Ticks the wrong-offer cost shows by the clock. */
export const PENALTY_SHOW_TICKS = 70;
/** Pause after a correct hand-over before the next dig. */
export const BEAT_TICKS = 30;
/** Where things set aside slide to and fade: the stage below the instruction bar (the HUD sits
 * above the stage on every screen, so this is clear of it at any width). */
export const TABLE: Rect = { x: 0, y: 22, w: 180, h: 266 };
/** Ticks a set-aside thing takes to slide to the table edge and fade. */
export const SET_ASIDE_TICKS = 24;
/** Seconds into a dig before the buried target gets a hint outline. */
export const HINT_SECONDS = 6;
export const GOAL = 6;
/** How many things lie on top of the wanted one when each bag opens (the first bag teaches). */
export const COVERS = [1, 1, 1, 2, 2, 2] as const;
/** From bag 2 on the wanted note and a look-alike (in the last bag every note) have own piles, each COVERS[i]
 * or COVERS[i] + 1 deep, drawn independently: pile depth says nothing about where the thing is. */
export const PILE_SPREAD = 1;
/** From this bag on, the decoys are close look-alikes and one decoy is buried too. */
export const LATE_FROM = 3;
/** Release speed (stage px/s) that flicks clutter out of the bag. */
export const FLICK_SPEED = 240;

/** Layout (stage px). Exported so the view draws exactly what the sim hit-tests. */
export const LAYOUT = {
  /** The instruction banner across the top of the stage. */
  banner: { x: 0, y: 0, w: 180, h: 20 } as Rect,
  /** The tray on the check-in desk (the 3D desk is pinned under it by the view). */
  desk: { x: 6, y: 64, w: 120, h: 46 } as Rect,
  /** The generous drop zone around the tray: a release anywhere in here is an offer. */
  drop: { x: 0, y: 30, w: 150, h: 88 } as Rect,
  /** The open bag's interior: items live here; dropping outside it flings clutter away. */
  bag: { x: 6, y: 120, w: 168, h: 166 } as Rect,
  /** Four bottom slots (2 x 2) for the notes and cards. */
  slots: [
    { x: 12, y: 136 },
    { x: 94, y: 136 },
    { x: 12, y: 222 },
    { x: 94, y: 222 },
  ] as Pt[],
};

export const NOTE_W = 72;
export const NOTE_H = 42;
export const CLUTTER_W = 80;
export const CLUTTER_H = 56;

export type Request = 'fifty' | 'id' | 'code' | 'ticket' | 'pass' | 'five';

export type ItemKind =
  // notes and cards (the bottom layer)
  | 'n50' | 'n20x3' | 'n5' | 'n5g'
  | 'id' | 'sleeve' | 'buspass'
  | 'code' | 'code-blank'
  | 'tix26' | 'tix25'
  // clutter (the top layer, drawn as pictures)
  | 'socks' | 'charger' | 'snack' | 'bottle' | 'sunnies' | 'policy' | 'phone' | 'flavour';

export const CLUTTER_KINDS: readonly ItemKind[] = ['socks', 'charger', 'snack', 'bottle', 'sunnies', 'policy', 'phone'];

export const isClutter = (k: ItemKind): boolean => CLUTTER_KINDS.includes(k) || k === 'flavour';

export type ItemState = 'ready' | 'held' | 'given' | 'flung';

export interface Item {
  id: number;
  kind: ItemKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where it springs back to (its last resting place in the bag). */
  hx: number;
  hy: number;
  z: number;
  state: ItemState;
  /** Offered and refused once (drawn with a small cross). */
  rejected: boolean;
  /** Tick of the last state change (pop-in, settle bounce, fling, hand-over animations). */
  t: number;
  /** Fling velocity (stage px per tick) for the fly-away animation. */
  vx: number;
  vy: number;
}

export type Phase = 'dig' | 'outro' | 'done';

export interface CheckinState {
  faction: FactionId;
  phase: Phase;
  tick: number;
  limitTicks: number;
  penaltyTicks: number;
  ptr: { down: boolean; x: number; y: number; x0: number; y0: number; t0: number; moved: number };
  /** Recent pointer samples [tick, x, y] for the release speed. */
  trail: [number, number, number][];
  requests: Request[];
  reqIdx: number;
  reqTick: number;
  /** Ticks until the next dig loads (0 = none pending). */
  beat: number;
  items: Item[];
  nextId: number;
  nextZ: number;
  held: number;
  grabDx: number;
  grabDy: number;
  progress: number;
  points: number;
  mistakes: number;
  flung: number;
  /** Moves made (any drag that did something). */
  actions: number;
  /** Finger presses so far: the ghost hand shows only before the first one. */
  touches: number;
  /** Tick of the first press (-1 = none yet). */
  firstTouch: number;
  /** Tick of the last useful move: the hint returns 5 s after it. */
  lastProgress: number;
  /** What lay on top of the $50 when the bag opened (for the result line). */
  fiftyUnder: ItemKind | null;
  paid: 'none' | '50' | '3x20';
  /** Last volunteer reaction for the view. */
  react: { kind: 'none' | 'good' | 'bad' | 'joke'; tick: number };
  msg: string;
  msgTicks: number;
  msgTone: 'good' | 'bad' | 'info';
  /** Tick of the last wrong offer (its cost shows by the clock). */
  penaltyTick: number;
  phaseTick: number;
  quip: number;
  moments: MomentKey[];
  docks: DepositDock[];
  finished: boolean;
}

// ---------------------------------------------------------------- copy

/** The instruction, always at the top: a small lead-in and the big key words. */
export const INSTRUCTION: Record<Request, { lead: string; big: string }> = {
  fifty: { lead: 'Dig out the', big: '$50 NOTE' },
  id: { lead: 'Dig out your', big: 'PHOTO ID' },
  code: { lead: 'Dig out the', big: 'SIGNED CODE' },
  ticket: { lead: 'Dig out the', big: '2026 TICKET' },
  pass: { lead: 'Dig out your', big: 'BUS PASS' },
  five: { lead: 'Key deposit: a', big: '$5 NOTE' },
};

/** The one mark that tells the wanted thing from its look-alikes ($50, the tick, 2026) is drawn
 * inside this part of every note and card. Bags are packed so that nothing ever lies across it
 * part-way: it is either fully hidden or fully in view. */
export const FEATURE = { dx: 4, dy: 8, w: 60, h: 26 } as const;
export const featureRect = (it: Readonly<Rect>): Rect => ({ x: it.x + FEATURE.dx, y: it.y + FEATURE.dy, w: FEATURE.w, h: FEATURE.h });


/** Why the volunteer slid it back (three words at most). */
export const REJECT: Partial<Record<ItemKind, string>> = {
  n5: "That's a $5.",
  n5g: "That's a $5.",
  n50: "That's a $50.",
  n20x3: 'Twenties? No.',
  id: "That's your ID.",
  tix25: "That's last year's.",
  sleeve: "Sleeve's empty.",
  buspass: "That's a bus pass.",
  'code-blank': 'Not signed.',
  socks: 'Socks? No.',
  charger: 'A charger? No.',
  snack: 'A muesli bar?',
  bottle: 'Water? No.',
  sunnies: 'Sunnies? No.',
  policy: '523 pages. No.',
  phone: 'Phone? No.',
  flavour: 'Not that.',
};

const CORRECT: Record<Request, ItemKind> = { fifty: 'n50', id: 'id', code: 'code', ticket: 'tix26', pass: 'buspass', five: 'n5' };
export const targetKind = (r: Request): ItemKind => CORRECT[r];

// ---------------------------------------------------------------- set-up

function makeItem(s: CheckinState, kind: ItemKind, x: number, y: number): Item {
  const clutter = isClutter(kind);
  return {
    id: s.nextId++,
    kind,
    x,
    y,
    w: clutter ? CLUTTER_W : NOTE_W,
    h: clutter ? CLUTTER_H : NOTE_H,
    hx: x,
    hy: y,
    z: s.nextZ++,
    state: 'ready',
    rejected: false,
    t: s.tick,
    vx: 0,
    vy: 0,
  };
}

/** Bag rules (play-test on a small phone): at most 5 things, piles two deep, each one at least
 * 40% visible. Checked on a 3 px grid. */
export const MAX_IN_BAG = 5;
/** Later bags: three notes, each under a pile of up to three. */
export const MAX_IN_DEEP_BAG = 12;
export const MIN_VISIBLE = 0.4;

/** Visible share of each item and the deepest pile (items stacked at one point). */
export function pileStats(items: readonly Item[]): { visible: Map<number, number>; depth: number } {
  const live = items.filter((i) => i.state === 'ready');
  const visible = new Map<number, number>();
  let depth = 0;
  for (const it of live) {
    let seen = 0;
    let all = 0;
    for (let y = it.y + 1; y < it.y + it.h; y += 3) {
      for (let x = it.x + 1; x < it.x + it.w; x += 3) {
        all++;
        let over = 0;
        let here = 0;
        for (const o of live) {
          if (x < o.x || x >= o.x + o.w || y < o.y || y >= o.y + o.h) continue;
          here++;
          if (o.z > it.z) over++;
        }
        depth = Math.max(depth, here);
        if (over === 0) seen++;
      }
    }
    visible.set(it.id, seen / all);
  }
  return { visible, depth };
}

function pileOk(items: readonly Item[]): boolean {
  const { visible, depth } = pileStats(items);
  return depth <= 2 && [...visible.values()].every((v) => v >= MIN_VISIBLE);
}

/** Fill the bag for the current dig: notes in the bottom slots, a little clutter on top. The
 * wanted thing always has something lying over its middle, but shows at least 40% of itself. */
function loadDig(s: CheckinState, ctx: MinigameContext): void {
  if (s.reqIdx > 0) loadDeep(s, ctx);
  else loadFirst(s, ctx);
  const req = s.requests[s.reqIdx] as Request;
  if (req === 'fifty') s.fiftyUnder = itemAt(s, centre(s.items[0] as Item), 0)?.kind ?? null;
  s.reqTick = 0;
  s.held = -1;
}

function bottomsFor(req: Request, late: boolean): ItemKind[] {
  switch (req) {
    case 'fifty':
      return late ? ['n50', 'n5g', 'n5'] : ['n50', 'n20x3', 'n5'];
    case 'id':
      return ['id', 'sleeve', 'buspass'];
    case 'code':
      return late ? ['code', 'code-blank', 'code-blank'] : ['code', 'code-blank'];
    case 'ticket':
      return late ? ['tix26', 'tix25', 'tix25'] : ['tix26', 'tix25'];
    case 'pass':
      return ['buspass', 'id', 'sleeve'];
    case 'five':
      return late ? ['n5', 'n50', 'n20x3'] : ['n5', 'n50'];
  }
}

/** A resting place for clutter over the note slot `at`: it covers that slot's whole mark and
 * stays clear of every other slot's mark (the slots are far enough apart for that). */
function coverPos(rng: MinigameContext['rng'], at: Pt): Pt {
  const b = LAYOUT.bag;
  const fx = at.x + FEATURE.dx;
  const fy = at.y + FEATURE.dy;
  const x0 = Math.max(b.x + 2, fx + FEATURE.w - CLUTTER_W);
  const x1 = Math.min(b.x + b.w - CLUTTER_W - 2, fx);
  const y0 = Math.max(b.y + 4, fy + FEATURE.h - CLUTTER_H);
  const y1 = Math.min(b.y + b.h - CLUTTER_H - 2, fy);
  return { x: rng.int(x0, x1), y: rng.int(y0, y1) };
}

/** Later bags: the wanted thing lies under a pile of 2-5 things; from LATE_FROM on the decoys
 * are close look-alikes and one of them is buried too. */
function loadDeep(s: CheckinState, ctx: MinigameContext): void {
  const rng = ctx.rng;
  const idx = s.reqIdx;
  const late = idx >= LATE_FROM;
  const req = s.requests[idx] as Request;
  s.items = [];
  s.nextZ = 0;
  const order = rng.shuffle([0, 1, 2, 3]);
  const notes = bottomsFor(req, late).map((k, i) => {
    const slot = LAYOUT.slots[order[i] as number] as Pt;
    return makeItem(s, k, slot.x, slot.y);
  });
  s.items.push(...notes);
  s.nextZ = 10;
  const pool = rng.shuffle([...CLUTTER_KINDS, 'flavour'] as ItemKind[]);
  let p = 0;
  const base = COVERS[Math.min(idx, COVERS.length - 1)] as number;
  // one pile per note, in slot order (not target first), so the z order gives nothing away
  // two piles (the wanted thing and one look-alike); the last bag buries every note
  const piled = idx >= GOAL - 1 ? notes : [notes[0] as Item, notes[1 + rng.int(0, notes.length - 2)] as Item];
  for (const n of [...piled].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const depth = base + rng.int(0, PILE_SPREAD);
    for (let k = 0; k < depth; k++) {
      const at = coverPos(rng, n);
      s.items.push(makeItem(s, pool[p++ % pool.length] as ItemKind, at.x, at.y));
    }
  }
  void late;
}

/** The first bag (the tutorial): a few things, piles two deep, the $50 peeking out. */
function loadFirst(s: CheckinState, ctx: MinigameContext): void {
  const rng = ctx.rng;
  const req = s.requests[s.reqIdx] as Request;
  const bottom = bottomsFor(req, false);
  const pool = rng.shuffle(CLUTTER_KINDS);
  // The first bag stays gentle (it teaches); the Code bag has one more thing on top.
  const tops: ItemKind[] = req === 'id' ? ['flavour', pool[0] as ItemKind] : pool.slice(0, req === 'code' ? 3 : 2);
  const b = LAYOUT.bag;
  const firstId = s.nextId;
  for (let attempt = 0; ; attempt++) {
    s.nextId = firstId;
    s.items = [];
    s.nextZ = 0;
    const order = rng.shuffle([0, 1, 2, 3]);
    const notes = bottom.map((k, i) => {
      const slot = LAYOUT.slots[order[i] as number] as Pt;
      return makeItem(s, k, slot.x + rng.int(-2, 2), slot.y + rng.int(-2, 2));
    });
    s.items.push(...notes);
    s.nextZ = 10;
    const free = order.slice(bottom.length).map((j) => LAYOUT.slots[j] as Pt);
    tops.forEach((k, i) => {
      // The first lies over the wanted note's middle, from one side; the second over another
      // note the same way, or in a free slot.
      const under = i === 0 ? notes[0] : rng.chance(0.5) ? notes[1 + rng.int(0, notes.length - 2)] : undefined;
      let x: number;
      let y: number;
      if (under) {
        const fromRight = under.x < 60;
        // 30-34 px of the 72 px note stays in view; the cover still reaches past its middle.
        x = fromRight ? under.x + rng.int(30, 34) : under.x + NOTE_W - CLUTTER_W - rng.int(30, 34);
        y = under.y - rng.int(4, 10);
      } else {
        const at = free[0] ?? { x: 50, y: 180 };
        x = at.x + rng.int(-4, 4);
        y = at.y + rng.int(-8, 0);
      }
      x = Math.max(b.x + 2, Math.min(b.x + b.w - CLUTTER_W - 2, x));
      y = Math.max(b.y + 4, Math.min(b.y + b.h - CLUTTER_H - 2, y));
      s.items.push(makeItem(s, k, x, y));
    });
    const t = notes[0] as Item;
    const coverOk = itemAt(s, centre(t), 0) !== t;
    if ((coverOk && pileOk(s.items)) || attempt >= 40) break;
  }
}

/** Six asks, all different: the $50 first (it teaches), then the other five in some order (a
 * play-tester got the signed Code twice in one round; no ask repeats now). */
function makeRequests(rng: MinigameContext['rng']): Request[] {
  return (['fifty', ...rng.shuffle(['id', 'code', 'ticket', 'pass', 'five'] as Request[])] as Request[]).slice(0, GOAL);
}

export function initCheckin(ctx: MinigameContext): CheckinState {
  const rng = ctx.rng;
  const s: CheckinState = {
    faction: ctx.faction,
    phase: 'dig',
    tick: 0,
    limitTicks: roundTicks(ROUND_SECONDS, ctx.extraTime),
    penaltyTicks: 0,
    ptr: { down: false, x: 0, y: 0, x0: 0, y0: 0, t0: 0, moved: 0 },
    trail: [],
    requests: makeRequests(rng),
    reqIdx: 0,
    reqTick: 0,
    beat: 0,
    items: [],
    nextId: 0,
    nextZ: 0,
    held: -1,
    grabDx: 0,
    grabDy: 0,
    progress: 0,
    points: 0,
    mistakes: 0,
    flung: 0,
    actions: 0,
    touches: 0,
    firstTouch: -1,
    lastProgress: 0,
    fiftyUnder: null,
    paid: 'none',
    react: { kind: 'none', tick: 0 },
    msg: '',
    msgTicks: 0,
    msgTone: 'info',
    penaltyTick: -999,
    phaseTick: 0,
    quip: rng.int(0, MINIGAMES.checkin.win.length - 1),
    moments: [],
    docks: [],
    finished: false,
  };
  loadDig(s, ctx);
  return s;
}

// ---------------------------------------------------------------- helpers

/** The clock starts at the first touch (or after CLOCK_WAIT_SECONDS untouched): a first-timer
 * can read the bag before it runs. */
export const CLOCK_WAIT_SECONDS = 10;

export function clockStart(s: Readonly<CheckinState>): number {
  return s.firstTouch >= 0 ? Math.min(s.firstTouch, CLOCK_WAIT_SECONDS * STEP_HZ) : CLOCK_WAIT_SECONDS * STEP_HZ;
}

export function timeLeftTicks(s: Readonly<CheckinState>): number {
  return Math.max(0, s.limitTicks - Math.max(0, s.tick - clockStart(s)) - s.penaltyTicks);
}

export const centre = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export function currentRequest(s: Readonly<CheckinState>): Request | null {
  return s.phase === 'dig' ? (s.requests[s.reqIdx] ?? null) : null;
}

/** Topmost touchable item under a point. */
export function itemAt(s: Readonly<CheckinState>, p: Pt, pad = 2): Item | undefined {
  let best: Item | undefined;
  for (const it of s.items) {
    if (it.state !== 'ready' || !inRect(p, it, pad)) continue;
    if (!best || it.z > best.z) best = it;
  }
  return best;
}

/** The thing the player is digging for (undefined between digs). */
export function target(s: Readonly<CheckinState>): Item | undefined {
  const req = currentRequest(s);
  if (!req || s.beat > 0) return undefined;
  return s.items.find((i) => i.kind === CORRECT[req] && (i.state === 'ready' || i.state === 'held'));
}

/** Items lying on top of `it` (overlapping and higher). */
export function coversOf(s: Readonly<CheckinState>, it: Item): Item[] {
  return s.items.filter(
    (o) => o !== it && o.state === 'ready' && o.z > it.z && o.x < it.x + it.w && o.x + o.w > it.x && o.y < it.y + it.h && o.y + o.h > it.y,
  );
}

/** Items whose centre is not covered: what the player can clearly see and grab. */
export function visibleItems(s: Readonly<CheckinState>): Item[] {
  return s.items.filter((i) => i.state === 'ready' && itemAt(s, centre(i), 0) === i);
}

/** A point where `it` itself is on top (so pressing there grabs it), or undefined. */
export function grabPoint(s: Readonly<CheckinState>, it: Item): Pt | undefined {
  const c = centre(it);
  if (itemAt(s, c, 0) === it) return c;
  for (let fy = 0.15; fy < 1; fy += 0.17) {
    for (let fx = 0.1; fx < 1; fx += 0.2) {
      const p = { x: it.x + it.w * fx, y: it.y + it.h * fy };
      if (itemAt(s, p, 0) === it) return p;
    }
  }
  return undefined;
}

/** Dig towards `want`: the thing to touch next is `want` if it can be grabbed, else its top cover. */
export function digFor(s: Readonly<CheckinState>, want: Item | undefined): Item | undefined {
  if (!want) return undefined;
  // Whatever is on top at the wanted thing's centre: the thing itself once uncovered, otherwise
  // an item that really covers it.
  return itemAt(s, centre(want), 0);
}

/** The next thing to touch on the way to the target (the guide arrow and ghost hand point here). */
export function nextTouch(s: Readonly<CheckinState>): Item | undefined {
  return digFor(s, target(s));
}

/** Seconds without a useful move before the hint comes back (Calm rule 1). */
export const STUCK_SECONDS = 5;

const stuck = (s: Readonly<CheckinState>): boolean => s.tick - s.lastProgress > STUCK_SECONDS * STEP_HZ;

/** The ghost-hand demo: once, before the first touch; back only after 5 s stuck. */
export function showDemo(s: Readonly<CheckinState>): boolean {
  return s.phase === 'dig' && s.beat === 0 && s.held < 0 && !s.ptr.down && (s.touches === 0 || stuck(s));
}

/** The slow outline on the next thing to touch: until the first hand-over, then only when stuck.
 * Never at the same time as the ghost hand (one cue at a time). */
export function showHint(s: Readonly<CheckinState>): boolean {
  return s.phase === 'dig' && s.beat === 0 && s.held < 0 && !showDemo(s) && (s.progress === 0 || stuck(s));
}

export function isCorrect(s: Readonly<CheckinState>, it: Item): boolean {
  const req = currentRequest(s);
  return req !== null && it.kind === CORRECT[req];
}

function say(s: CheckinState, msg: string, tone: 'good' | 'bad' | 'info', seconds = 1.3): void {
  s.msg = msg;
  s.msgTone = tone;
  s.msgTicks = Math.round(seconds * STEP_HZ);
}

function moment(s: CheckinState, ctx: MinigameContext, slug: string): void {
  const key = `checkin:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

/** Back to where it was picked up from, with a settle bounce. */
function springBack(s: CheckinState, it: Item): void {
  it.x = it.hx;
  it.y = it.hy;
  it.state = 'ready';
  it.t = s.tick;
}

// ---------------------------------------------------------------- offers and drops

function offer(s: CheckinState, it: Item, ctx: MinigameContext): void {
  const req = currentRequest(s) as Request;
  const d = LAYOUT.desk;
  const accept = (): void => {
    it.state = 'given';
    it.t = s.tick;
    it.x = Math.round(d.x + (d.w - it.w) / 2);
    it.y = Math.round(d.y + (d.h - it.h) / 2);
    s.progress++;
    // The sixth hand-over ends the round there and then (no closing hand-back).
    s.beat = s.progress >= GOAL ? 0 : BEAT_TICKS;
    s.actions++;
    s.lastProgress = s.tick;
  };
  if (it.kind === CORRECT[req]) {
    const before = liveScore(s);
    const pts = 150;
    s.points += pts;
    if (req === 'fifty') {
      if (s.paid === 'none') s.paid = '50';
      moment(s, ctx, 'found-fifty');
      say(s, 'One $50. Lovely.', 'good');
    } else if (req === 'code') {
      moment(s, ctx, 'signed-code');
      say(s, 'Signed. Thank you.', 'good');
    } else if (req === 'ticket') say(s, 'This year. Thanks.', 'good');
    else if (req === 'pass') say(s, 'Bus pass. Ta.', 'good');
    else if (req === 'five') say(s, 'Key deposit. Ta.', 'good');
    else say(s, 'ID checked. Sealed.', 'good');
    s.react = { kind: 'good', tick: s.tick };
    accept();
    if (s.progress >= GOAL) {
      s.phase = 'outro';
      finish(s, ctx);
    }
    // The popup shows what the score really rose by (the 100-per-hand-over floor included).
    ctx.fx('good', { points: liveScore(s) - before });
    return;
  }
  if (it.kind === 'n20x3' && req === 'fifty') {
    // Still accepted, as a joke: no score, a $10 dock and the joke grade (PROPOSAL M5).
    s.paid = '3x20';
    s.docks.push({ amount: 10, reason: 'Paid in twenties, no change' });
    moment(s, ctx, 'three-twenties');
    say(s, 'Twenties. No change.', 'bad', 2.2);
    s.react = { kind: 'joke', tick: s.tick };
    ctx.fx('gavel', { joke: true });
    accept();
    if (s.progress >= GOAL) {
      s.phase = 'outro';
      finish(s, ctx);
    }
    return;
  }
  // Refused: it bounces back into the bag with a reason.
  springBack(s, it);
  s.react = { kind: 'bad', tick: s.tick };
  say(s, REJECT[it.kind] ?? 'Not that one.', 'bad');
  if (it.kind === 'sleeve') moment(s, ctx, 'fiddled-sleeve');
  it.rejected = true;
  s.mistakes++;
  s.points -= 30;
  s.penaltyTicks += PENALTY_SECONDS * STEP_HZ;
  s.penaltyTick = s.tick;
  ctx.fx('bad', { penalty: PENALTY_SECONDS });
}

function releaseSpeed(s: CheckinState): number {
  const tr = s.trail;
  const last = tr[tr.length - 1];
  if (!last) return 0;
  let first = last;
  for (let i = tr.length - 1; i >= 0; i--) {
    const e = tr[i] as [number, number, number];
    if (last[0] - e[0] > 6) break;
    first = e;
  }
  const dt = Math.max(1, last[0] - first[0]) / STEP_HZ;
  return Math.hypot(last[1] - first[1], last[2] - first[2]) / dt;
}

/** A fast release heading mostly up, toward the desk. */
function flickedUp(s: CheckinState): boolean {
  const tr = s.trail;
  const last = tr[tr.length - 1];
  const first = tr[Math.max(0, tr.length - 4)];
  if (!last || !first || releaseSpeed(s) < FLICK_SPEED) return false;
  const vx = last[1] - first[1];
  const vy = last[2] - first[2];
  return vy < 0 && -vy > Math.abs(vx);
}

function fling(s: CheckinState, it: Item, ctx: MinigameContext): void {
  const tr = s.trail;
  const last = tr[tr.length - 1];
  const first = tr[Math.max(0, tr.length - 4)];
  let vx = last && first ? last[1] - first[1] : 0;
  let vy = last && first ? last[2] - first[2] : 0;
  if (Math.hypot(vx, vy) < 1) {
    vx = centre(it).x < 90 ? -1 : 1;
    vy = -0.4;
  }
  const k = 5 / Math.max(1, Math.hypot(vx, vy));
  it.vx = vx * k;
  it.vy = vy * k;
  it.state = 'flung';
  it.t = s.tick;
  s.flung++;
  s.actions++;
  s.lastProgress = s.tick;
  // moving clutter scores nothing (only hand-overs score)
  ctx.fx('whoosh');
}

// ---------------------------------------------------------------- pointer

/** Where a set-aside thing is drawn `age` ticks after release: it slides a little way along the
 * throw and stops, always wholly inside TABLE (never over the instruction bar or off the
 * screen). */
export function setAsidePos(it: Readonly<Item>, age: number): Pt {
  const f = Math.min(1, age / SET_ASIDE_TICKS);
  const k = (1 - (1 - f) * (1 - f)) * 6;
  const x = it.x + it.vx * k;
  const y = it.y + it.vy * k;
  return {
    x: Math.round(Math.max(TABLE.x, Math.min(TABLE.x + TABLE.w - it.w, x))),
    y: Math.round(Math.max(TABLE.y, Math.min(TABLE.y + TABLE.h - it.h, y))),
  };
}

function heldItem(s: CheckinState): Item | undefined {
  return s.held >= 0 ? s.items.find((i) => i.id === s.held) : undefined;
}

function onDown(s: CheckinState, p: Pt, ctx: MinigameContext): void {
  if (s.phase !== 'dig' || s.beat > 0) return;
  // An exact hit wins; the 2 px slop only helps a near miss.
  const it = itemAt(s, p, 0) ?? itemAt(s, p);
  if (!it) return;
  s.held = it.id;
  // A press counts as trying: the stuck hint waits at least a second more before it returns.
  s.lastProgress = Math.max(s.lastProgress, s.tick - (STUCK_SECONDS - 1) * STEP_HZ);
  it.state = 'held';
  it.hx = it.x;
  it.hy = it.y;
  it.z = s.nextZ++;
  it.t = s.tick;
  s.grabDx = p.x - it.x;
  s.grabDy = p.y - it.y;
  ctx.fx('pickup');
}

function onMove(s: CheckinState, p: Pt): void {
  const it = heldItem(s);
  if (!it) return;
  // 1:1 under the finger.
  it.x = Math.round(p.x - s.grabDx);
  it.y = Math.round(p.y - s.grabDy);
}

function onUp(s: CheckinState, p: Pt, ctx: MinigameContext): void {
  const it = heldItem(s);
  s.held = -1;
  if (!it) return;
  const c = centre(it);
  const bag = LAYOUT.bag;
  if (s.ptr.moved <= 6) {
    springBack(s, it);
    say(s, isCorrect(s, it) ? 'Drag it to the desk!' : 'Drag it aside.', 'info');
    return;
  }
  // A note or card released in the generous zone round the desk tray, or flicked up toward it,
  // is an offer.
  const drop = LAYOUT.drop;
  const nearDesk = inRect(p, drop, 0) || inRect(c, drop, 0);
  // A note or card let go anywhere above the bag is meant for the desk: it is an offer too (a
  // play-tester's drop beside the tray used to vanish silently as "set aside").
  const aboveBag = p.y < LAYOUT.bag.y - 6;
  if (!isClutter(it.kind) && (nearDesk || aboveBag || flickedUp(s))) {
    offer(s, it, ctx);
    return;
  }
  // Clutter put down on the table round the desk is just set aside: it costs nothing.
  if (nearDesk) {
    fling(s, it, ctx);
    return;
  }
  // Clutter dragged out of any other edge, or flicked, is just tossed aside.
  const outside = !inRect(p, bag, -4) || !inRect(c, bag, 0);
  if (outside || (releaseSpeed(s) >= FLICK_SPEED && isClutter(it.kind))) {
    if (isCorrect(s, it)) {
      springBack(s, it);
      say(s, 'Keep that one!', 'info');
      ctx.fx('tap');
    } else {
      fling(s, it, ctx);
      // a note or card never just vanishes: say where it went (no cost)
      if (!isClutter(it.kind)) say(s, 'Set aside. No cost.', 'info');
    }
    return;
  }
  // Dropped inside the bag: it stays where it lands (kept inside), with a settle bounce.
  it.x = Math.round(Math.max(bag.x, Math.min(bag.x + bag.w - it.w, it.x)));
  it.y = Math.round(Math.max(bag.y + 2, Math.min(bag.y + bag.h - it.h, it.y)));
  it.hx = it.x;
  it.hy = it.y;
  it.state = 'ready';
  it.t = s.tick;
  s.actions++;
  if (!isCorrect(s, it)) s.lastProgress = s.tick;
  ctx.fx('tap');
}

// ---------------------------------------------------------------- step

export function stepCheckin(s: CheckinState, inputs: readonly CheckinInput[], ctx: MinigameContext): void {
  if (s.phase === 'done') return;

  for (const inp of inputs) {
    const p = { x: inp.x, y: inp.y };
    if (inp.t === 'down') {
      s.ptr = { down: true, x: p.x, y: p.y, x0: p.x, y0: p.y, t0: s.tick, moved: 0 };
      s.touches++;
      if (s.firstTouch < 0) s.firstTouch = s.tick;
      s.trail = [[s.tick, p.x, p.y]];
      onDown(s, p, ctx);
    } else if (inp.t === 'move') {
      if (!s.ptr.down) continue;
      s.ptr.moved = Math.max(s.ptr.moved, Math.hypot(p.x - s.ptr.x0, p.y - s.ptr.y0));
      s.ptr.x = p.x;
      s.ptr.y = p.y;
      s.trail.push([s.tick, p.x, p.y]);
      if (s.trail.length > 12) s.trail.shift();
      onMove(s, p);
    } else {
      if (!s.ptr.down) continue;
      s.ptr.down = false;
      s.ptr.x = p.x;
      s.ptr.y = p.y;
      s.trail.push([s.tick, p.x, p.y]);
      onUp(s, p, ctx);
    }
  }

  s.tick++;
  s.phaseTick++;
  s.reqTick++;
  if (s.msgTicks > 0) s.msgTicks--;

  if (s.beat > 0) {
    s.beat--;
    if (s.beat === 0 && s.phase === 'dig') {
      s.reqIdx++;
      loadDig(s, ctx);
      ctx.fx('whoosh');
    }
  }

  if ((s.phase as Phase) === 'done') return; // the sixth hand-over may have ended it
  const left = timeLeftTicks(s);
  if (left <= 0) {
    moment(s, ctx, 'late');
    finish(s, ctx);
  } else if (left <= 10 * STEP_HZ && left % STEP_HZ === 0) ctx.fx('tick');
}

function finish(s: CheckinState, ctx: MinigameContext): void {
  s.finished = s.phase === 'outro';
  s.held = -1;
  s.phase = 'done';
  s.phaseTick = 0;
  ctx.fx(s.finished && s.paid === '50' ? 'win' : 'lose');
}

// ---------------------------------------------------------------- scoring

export function timeBonus(s: Readonly<CheckinState>): number {
  return s.finished ? Math.round((timeLeftTicks(s) / STEP_HZ) * 5) : 0;
}

/** Correct hand-overs (three twenties are accepted as a joke, not as a correct one). */
export const correctHandovers = (s: Readonly<CheckinState>): number => s.progress - (s.paid === '3x20' ? 1 : 0);

/** Each correct hand-over is worth at least 100 whatever else happened: wrong offers only eat
 * into the bonus, so the score never contradicts the "Handed over" line. */
export function liveScore(s: Readonly<CheckinState>): number {
  return Math.max(100 * correctHandovers(s), s.points + timeBonus(s));
}

const fmt = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** Win lines from the content pool (the shade wait is gone, so lines about it are skipped). */
const WIN_QUIPS = MINIGAMES.checkin.win.filter((q) => !/shade/i.test(q));

/** What each piece of clutter is called in the result line. */
const CLUTTER_NAME: Partial<Record<ItemKind, string>> = {
  socks: 'socks', charger: 'charger', snack: 'muesli bar', bottle: 'water bottle', sunnies: 'sunnies', policy: 'Policy Book', phone: 'phone',
};

/** A win line; the one about where the fifty hid names what really lay on top of it. */
function winQuip(s: Readonly<CheckinState>): string {
  const q = WIN_QUIPS[s.quip % WIN_QUIPS.length] as string;
  if (!/under the Policy Book/.test(q)) return q;
  const name = s.fiftyUnder ? CLUTTER_NAME[s.fiftyUnder] : undefined;
  return name ? `Found the fifty under the ${name}. Classic hiding spot.` : 'Handed over the fifty. It was even a real one.';
}

/** Stars: three need all six, no wrong offer and THREE_STAR_LEFT seconds to spare; two, all six;
 * one, at least four before the clock runs out. */
export function gradeCheckin(s: Readonly<CheckinState>): 'unanimous' | 'carried' | 'amended' | 'lapsed' {
  if (!s.finished) return s.progress >= 4 ? 'amended' : 'lapsed';
  if (s.mistakes === 0 && timeLeftTicks(s) >= THREE_STAR_LEFT * STEP_HZ) return 'unanimous';
  return 'carried';
}

export function resultCheckin(s: Readonly<CheckinState>): MinigameResult {
  const score = liveScore(s);
  const stats = [
    { label: 'Handed over', value: `${s.progress} / ${GOAL}` },
    { label: 'Wrong offers', value: String(s.mistakes) },
    { label: 'Time left', value: s.finished ? fmt(timeLeftTicks(s) / STEP_HZ) : '0:00' },
  ];
  const base = { score, stats, moments: [...s.moments], depositDocks: [...s.docks] };
  if (!s.finished) {
    const grade = gradeCheckin(s);
    if (grade === 'lapsed') return { ...base, grade, quip: 'Still in the queue. Hour five.' };
    return { ...base, grade, quip: `Out of time at ${s.progress} of ${GOAL}. The volunteer waves you through.` };
  }
  if (s.paid === '3x20') {
    return {
      ...base,
      grade: 'amended',
      gradeLabel: 'No change given',
      quip: 'Paid in twenties. The cash tin keeps the change.',
      headline: 'Delegate discovers there is no ATM',
    };
  }
  const grade = gradeCheckin(s);
  const quip =
    grade === 'amended'
      ? 'Checked in, eventually. The queue remembers your face.'
      : winQuip(s);
  return { ...base, grade, quip };
}

export function hudCheckin(s: Readonly<CheckinState>): HudState {
  // No status line: the pinned instruction already says it (Calm rule 2: no duplicates).
  // The one exception: a wrong offer's cost shows by the clock for a moment, the same every time.
  const pen = s.phase === 'dig' && s.tick - s.penaltyTick < PENALTY_SHOW_TICKS ? { status: `-${PENALTY_SECONDS} s` } : {};
  return { timeLeft: timeLeftTicks(s) / STEP_HZ, score: liveScore(s), ...pen };
}

export const checkinSim: MinigameSim<CheckinState, CheckinInput> = {
  init: initCheckin,
  step: stepCheckin,
  hud: hudCheckin,
  done: (s) => s.phase === 'done',
  result: resultCheckin,
};
