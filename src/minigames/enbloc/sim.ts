/**
 * X15 En Bloc Rush — pure, deterministic sim. No DOM, no three.js.
 *
 * One verb: drag. Motions (paper sheets with a short title and a coloured area tab) come down in
 * a small stack onto the desk. Drag a sheet onto another to bundle them; drag a bundle up to the
 * Chair to pass it en bloc. Bigger bundles score more. The Chair sends back a bundle with a
 * mismatched tab or a CONTESTED sheet (costs time): a contested sheet goes to the DEBATE tray on
 * its own. Two word-for-word duplicates dropped together merge into one.
 *
 * Three waves: two tabs; then two tabs and a contested sheet; then four tabs, a contested sheet
 * and a duplicate pair. Clearing wave 3 ends the round. The clock (60 s) is only a backstop.
 *
 * Content: every title is conference business (logistics, paper, catering, the floor), never the
 * substance of a policy chapter. Coordinates are stage pixels (STAGE_W x STAGE_H, origin top-left).
 */
import type { FactionId, MomentKey } from '../../sim/ids';
import { STEP_HZ, roundTicks, type Grade, type HudState, type MinigameContext, type MinigameResult, type MinigameSim } from '../../sim/minigame';
import { inRect, type Pt, type Rect } from '../../sim/geom';
import type { Rng } from '../../sim/rng';

// ---------------------------------------------------------------- inputs

export type EnblocInput =
  | { t: 'down'; x: number; y: number }
  | { t: 'move'; x: number; y: number }
  | { t: 'up'; x: number; y: number };

// ---------------------------------------------------------------- tuning

export const ROUND_SECONDS = 60;
/** A send-back costs this much time off the clock. */
export const SENDBACK_SECONDS = 3;
/** Most piles on the desk at once (the desk has this many places). */
export const DESK_SLOTS = 6;
/** Ticks between sheets coming down from the stack. */
export const DEAL_GAP = 9;
/** Pause between waves (the instruction line changes). */
export const WAVE_GAP = 54;
/** Stars for a finished round: seconds left for 3 (with at most one send-back), and for 2. */
export const STAR3_LEFT = 26;
export const STAR3_MAX_SENDBACKS = 1;
export const STAR2_LEFT = 8;
/** Out of time: one star if at least this many motions were passed, else lapsed. */
export const MIN_PASSED = 8;

/** Area tabs. Labels are at most 6 characters so they fit a sheet's tab at 320 wide. */
export const TABS = ['AGENDA', 'TRAVEL', 'FOOD', 'FLOOR', 'VENUE'] as const;
export type TabId = 0 | 1 | 2 | 3 | 4;

/**
 * Conference business only: procedural or light conference-life items, two short words.
 * Never the political substance of a cause, never a policy chapter, never a person.
 */
export const TITLES: readonly (readonly string[])[] = [
  ['More agendas', 'Double sided', 'Proxy forms', 'Page numbers', 'Bigger font', 'Fewer pages'],
  ['Later buses', 'More buses', 'Bus map', 'Bike racks', 'Late shuttle', 'Bus stop sign'],
  ['Longer lunch', 'Shorter queue', 'More kettles', 'Water jugs', 'Fruit bowl', 'Veggie option'],
  ['Fix the mic', 'Second mic', 'Bigger clock', 'Speakers list', 'Timer lights', 'Seat map'],
  ['An ATM', 'More chairs', 'Fix aircon', 'Power points', 'Towel returns', 'Lost property'],
];
/** Contested sheets: procedural squabbles that need a debate. */
export const CONTESTED_TITLES: readonly string[] = ['Rename BizComm', 'The duck', 'Earlier finish', 'Quorum daily', 'Move the vote'];

/**
 * Wave recipes: tab groups by size (mapped onto random tabs per round), whether a contested sheet
 * joins, and which group (if any) also gets a word-for-word duplicate of its first sheet.
 */
export interface WaveRecipe {
  groups: readonly number[];
  contested: boolean;
  dupGroup: number;
  line: string;
}
export const WAVES: readonly WaveRecipe[] = [
  { groups: [2, 2], contested: false, dupGroup: -1, line: 'Drop same colours together' },
  { groups: [3, 1], contested: true, dupGroup: -1, line: 'CONTESTED: drag to Debate' },
  { groups: [2, 1, 1, 1], contested: true, dupGroup: 1, line: 'Twins: drop one on the other' },
];

/** Wave 1's second instruction, once a bundle is on the desk. */
export const FIRST_SEND = 'Now drag bundles to the Chair';

/** Layout (stage px). Exported so the view draws exactly what the sim hit-tests. */
export const LAYOUT = {
  chair: { x: 30, y: 20, w: 120, h: 46 } as Rect,
  debate: { x: 6, y: 214, w: 84, h: 50 } as Rect,
  /** The stack the sheets come down from (drawn, not touchable). */
  stack: { x: 116, y: 220, w: 56, h: 40 } as Rect,
  slots: [
    { x: 2, y: 76, w: 56, h: 58 },
    { x: 62, y: 76, w: 56, h: 58 },
    { x: 122, y: 76, w: 56, h: 58 },
    { x: 2, y: 142, w: 56, h: 58 },
    { x: 62, y: 142, w: 56, h: 58 },
    { x: 122, y: 142, w: 56, h: 58 },
  ] as readonly Rect[],
  pad: 3,
};
export const SHEET_W = 56;
export const SHEET_H = 58;

// ---------------------------------------------------------------- state

export interface Sheet {
  id: number;
  tab: TabId;
  title: string;
  contested: boolean;
  /** Duplicates share a key; null for a unique sheet. */
  dup: string | null;
  /** How many motions this sheet stands for (2 after a merge). */
  weight: number;
}

export interface Pile {
  id: number;
  slot: number;
  /** Bottom first; the last sheet is on top. */
  sheets: Sheet[];
  /** When it landed in its slot (view slide-in), and where it slid from. */
  landTick: number;
  fromX: number;
  fromY: number;
}

export type Target = { kind: 'chair' } | { kind: 'debate' } | { kind: 'pile'; id: number };

export interface EnblocEvent {
  kind: 'pass' | 'debate' | 'combine' | 'merge' | 'sendback' | 'stray';
  tick: number;
  /** Drop point (top-left of the held pile). */
  x: number;
  y: number;
  /** The sheets involved (copied for the view's fly-off animation). */
  sheets: Sheet[];
  text: string;
}

export interface EnblocState {
  faction: FactionId;
  tick: number;
  limitTicks: number;
  penaltyTicks: number;
  wave: number;
  /** Tick the current wave began. */
  waveTick: number;
  /** Tick the next wave comes down, -1 while a wave is on the desk. */
  nextWaveTick: number;
  stack: Sheet[];
  nextDealTick: number;
  piles: Pile[];
  nextId: number;
  /** Held pile id, -1 if none; its top-left while held. */
  held: number;
  hx: number;
  hy: number;
  gdx: number;
  gdy: number;
  ptr: Pt;
  last: EnblocEvent | null;
  titleBag: string[][];
  contestedBag: string[];
  // scoring
  score: number;
  passed: number;
  debated: number;
  merges: number;
  sendbacks: number;
  bundlesPassed: number;
  /** First useful drop done (the ghost hand goes for good). */
  firstDone: boolean;
  touched: boolean;
  lastGoodTick: number;
  cleared: boolean;
  quipIndex: number;
  moments: MomentKey[];
  finished: boolean;
}

// ---------------------------------------------------------------- helpers

export const ticksLeft = (s: Readonly<EnblocState>): number => Math.max(0, s.limitTicks - s.penaltyTicks - s.tick);
export const centre = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
export const slotRect = (i: number): Rect => LAYOUT.slots[i] as Rect;
export const pileById = (s: Readonly<EnblocState>, id: number): Pile | undefined => s.piles.find((p) => p.id === id);
export const weightOf = (sheets: readonly Sheet[]): number => sheets.reduce((n, x) => n + x.weight, 0);

/** A pile the Chair would pass: no contested sheet and one tab only. */
export function cleanPile(p: Readonly<Pile>): boolean {
  const t = p.sheets[0]?.tab;
  return p.sheets.length > 0 && p.sheets.every((x) => !x.contested && x.tab === t);
}
export const contestedSingle = (p: Readonly<Pile>): boolean => p.sheets.length === 1 && !!p.sheets[0]?.contested;

/** The Debate tray is on the desk from wave 2 (when contested sheets start). */
export const debateOpen = (s: Readonly<EnblocState>): boolean => s.wave >= 1;

/** Where a release lands: Chair, Debate, another pile, or nowhere (finger first, then pile centre). */
export function releaseTarget(s: Readonly<EnblocState>, topLeft: Pt, finger: Pt): Target | null {
  const cc = { x: topLeft.x + SHEET_W / 2, y: topLeft.y + SHEET_H / 2 };
  for (const p of [finger, cc]) {
    if (inRect(p, LAYOUT.chair, LAYOUT.pad)) return { kind: 'chair' };
    if (debateOpen(s) && inRect(p, LAYOUT.debate, LAYOUT.pad)) return { kind: 'debate' };
    for (const q of s.piles) if (q.id !== s.held && inRect(p, slotRect(q.slot), 0)) return { kind: 'pile', id: q.id };
  }
  return null;
}

function moment(s: EnblocState, ctx: MinigameContext, slug: string): void {
  const key = `enbloc:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

function freeSlot(s: Readonly<EnblocState>): number {
  for (let i = 0; i < DESK_SLOTS; i++) if (!s.piles.some((p) => p.slot === i)) return i;
  return -1;
}

function draw(bag: string[], all: readonly string[], rng: Rng): string {
  if (bag.length === 0) bag.push(...rng.shuffle(all));
  return bag.shift() as string;
}

/** Build a wave's sheets (shuffled) from its recipe. */
export function makeWave(s: EnblocState, rng: Rng, w: number): Sheet[] {
  const r = WAVES[w] as WaveRecipe;
  const tabs = rng.shuffle([0, 1, 2, 3, 4] as TabId[]).slice(0, r.groups.length);
  const out: Sheet[] = [];
  r.groups.forEach((n, g) => {
    const tab = tabs[g] as TabId;
    const bag = s.titleBag[tab] as string[];
    const first = out.length;
    for (let k = 0; k < n; k++) out.push({ id: s.nextId++, tab, title: draw(bag, TITLES[tab] as string[], rng), contested: false, dup: null, weight: 1 });
    if (g === r.dupGroup) {
      const twin = out[first] as Sheet;
      twin.dup = `d${twin.id}`;
      out.push({ ...twin, id: s.nextId++ });
    }
  });
  if (r.contested) {
    // its tab matches the wave's biggest group: the trap is bundling it with them
    const tab = tabs[0] as TabId;
    out.push({ id: s.nextId++, tab, title: draw(s.contestedBag, CONTESTED_TITLES, rng), contested: true, dup: null, weight: 1 });
  }
  return rng.shuffle(out);
}

function startWave(s: EnblocState, rng: Rng): void {
  s.stack = makeWave(s, rng, s.wave);
  s.waveTick = s.tick;
  s.nextDealTick = s.tick + (s.wave === 0 ? 0 : 6);
}

function deal(s: EnblocState): void {
  if (s.stack.length === 0 || s.tick < s.nextDealTick) return;
  const slot = freeSlot(s);
  if (slot < 0) return;
  const sheet = s.stack.shift() as Sheet;
  s.piles.push({ id: s.nextId++, slot, sheets: [sheet], landTick: s.tick, fromX: LAYOUT.stack.x, fromY: LAYOUT.stack.y - 10 });
  s.nextDealTick = s.tick + DEAL_GAP;
}

/** Pile `p` is back on the desk at its slot, sliding from (x, y). */
function settle(s: EnblocState, p: Pile, x: number, y: number): void {
  p.landTick = s.tick;
  p.fromX = x;
  p.fromY = y;
}

function removePile(s: EnblocState, id: number): void {
  s.piles = s.piles.filter((p) => p.id !== id);
}

/**
 * Send a pile back (costs time): the biggest clean tab group stays together in the pile's place;
 * every other sheet comes back on its own (to a free place, or the top of the stack if the desk
 * is full). A lone sheet just comes back.
 */
function sendBack(s: EnblocState, p: Pile, x: number, y: number, why: string, ctx: MinigameContext, at: Pt): void {
  s.sendbacks++;
  s.penaltyTicks += SENDBACK_SECONDS * STEP_HZ;
  s.last = { kind: 'sendback', tick: s.tick, x, y, sheets: p.sheets.slice(), text: why };
  const groups = new Map<number, Sheet[]>();
  for (const sh of p.sheets) if (!sh.contested) groups.set(sh.tab, [...(groups.get(sh.tab) ?? []), sh]);
  let keep: Sheet[] = [];
  for (const g of groups.values()) if (weightOf(g) > weightOf(keep)) keep = g;
  if (keep.length === 0) keep = [p.sheets[0] as Sheet];
  const rest = p.sheets.filter((sh) => !keep.includes(sh));
  p.sheets = keep;
  settle(s, p, x, y);
  for (const sh of rest) {
    const slot = freeSlot(s);
    if (slot < 0) s.stack.unshift(sh);
    else s.piles.push({ id: s.nextId++, slot, sheets: [sh], landTick: s.tick, fromX: x, fromY: y });
  }
  ctx.fx('bad', { x: at.x, y: at.y, text: why });
}

function good(s: EnblocState): void {
  s.firstDone = true;
  s.lastGoodTick = s.tick;
}

function release(s: EnblocState, finger: Pt, ctx: MinigameContext): void {
  const p = pileById(s, s.held);
  if (!p) {
    s.held = -1;
    return;
  }
  const x = s.hx;
  const y = s.hy;
  const target = releaseTarget(s, { x, y }, finger);
  s.held = -1;
  if (!target) {
    // a stray drop: the pile slides home, no penalty
    s.last = { kind: 'stray', tick: s.tick, x, y, sheets: [], text: '' };
    settle(s, p, x, y);
    return;
  }
  const chairAt = { x: LAYOUT.chair.x + LAYOUT.chair.w / 2, y: LAYOUT.chair.y + 26 };
  if (target.kind === 'chair') {
    if (!cleanPile(p)) {
      const contested = p.sheets.some((sh) => sh.contested);
      sendBack(s, p, x, y, contested ? (p.sheets.length === 1 ? 'Debate it' : 'Contested inside') : 'Mixed colours', ctx, chairAt);
      return;
    }
    const n = weightOf(p.sheets);
    s.passed += n;
    s.bundlesPassed++;
    s.score += 10 * n * n;
    removePile(s, p.id);
    const text = n > 1 ? `+${n} en bloc` : 'Passed';
    s.last = { kind: 'pass', tick: s.tick, x, y, sheets: p.sheets.slice(), text };
    ctx.fx('gavel', chairAt);
    ctx.fx('good', { ...chairAt, text });
    if (n >= 2) moment(s, ctx, 'moved-en-bloc');
    if (n >= 3) moment(s, ctx, 'whole-chapter');
    good(s);
    return;
  }
  if (target.kind === 'debate') {
    const at = { x: LAYOUT.debate.x + LAYOUT.debate.w / 2, y: LAYOUT.debate.y + 36 };
    if (!contestedSingle(p)) {
      sendBack(s, p, x, y, p.sheets.some((sh) => sh.contested) ? 'On its own' : 'Not contested', ctx, at);
      return;
    }
    s.debated++;
    s.score += 30;
    removePile(s, p.id);
    s.last = { kind: 'debate', tick: s.tick, x, y, sheets: p.sheets.slice(), text: 'To debate' };
    ctx.fx('good', { ...at, text: 'To debate' });
    good(s);
    return;
  }
  // onto another pile: bundle them (a duplicate pair inside merges into one sheet)
  const q = pileById(s, target.id) as Pile;
  const merged: Sheet[] = [];
  let didMerge = false;
  for (const sh of [...q.sheets, ...p.sheets]) {
    const twin = sh.dup ? merged.find((m) => m.dup === sh.dup) : undefined;
    if (twin) {
      twin.weight += sh.weight;
      didMerge = true;
    } else merged.push({ ...sh });
  }
  q.sheets = merged;
  removePile(s, p.id);
  const r = slotRect(q.slot);
  const at = { x: r.x + r.w / 2, y: r.y - 2 };
  if (didMerge) {
    s.merges++;
    s.score += 20;
    s.last = { kind: 'merge', tick: s.tick, x, y, sheets: p.sheets.slice(), text: 'Merged' };
    ctx.fx('good', { ...at, text: 'Merged' });
    moment(s, ctx, 'merged-duplicate');
  } else {
    s.last = { kind: 'combine', tick: s.tick, x, y, sheets: p.sheets.slice(), text: '' };
    ctx.fx('tap', at);
  }
  if (cleanPile(q)) good(s);
}

function handle(s: EnblocState, i: EnblocInput, ctx: MinigameContext): void {
  s.ptr = { x: i.x, y: i.y };
  if (i.t === 'down') {
    s.touched = true;
    if (s.held >= 0) return;
    const p = s.piles.find((q) => inRect(s.ptr, slotRect(q.slot), LAYOUT.pad));
    if (!p) return;
    const r = slotRect(p.slot);
    s.held = p.id;
    s.hx = r.x;
    s.hy = r.y;
    s.gdx = r.x - i.x;
    s.gdy = r.y - i.y;
    ctx.fx('grab');
    return;
  }
  if (s.held < 0) return;
  // the held pile stays inside the stage
  s.hx = Math.round(Math.max(0, Math.min(180 - SHEET_W, i.x + s.gdx)));
  s.hy = Math.round(Math.max(0, Math.min(288 - SHEET_H, i.y + s.gdy)));
  if (i.t === 'up') release(s, { x: i.x, y: i.y }, ctx);
}

// ---------------------------------------------------------------- the planner (bots, hints, tests)

export interface Move {
  from: number;
  to: Target;
}

/**
 * The best next move, or null to wait (an empty desk, or the next sheet is still coming down).
 * Otherwise there is always one: any pile can go up to the Chair (a mixed one comes back sorted).
 */
export function bestMove(s: Readonly<EnblocState>): Move | null {
  const piles = s.piles;
  if (piles.length === 0) return null;
  const debate = piles.find(contestedSingle);
  if (debate && debateOpen(s)) return { from: debate.id, to: { kind: 'debate' } };
  const dirty = piles.find((p) => !cleanPile(p) && !contestedSingle(p));
  if (dirty) return { from: dirty.id, to: { kind: 'chair' } };
  const clean = piles.filter(cleanPile);
  // duplicates first (one twin onto the other), then the smaller of two same-tab piles onto the bigger
  for (const pass of [0, 1]) {
    for (const a of clean) {
      for (const b of clean) {
        if (a === b || a.sheets[0]!.tab !== b.sheets[0]!.tab) continue;
        if (pass === 0 && !a.sheets.some((x) => x.dup && b.sheets.some((y) => y.dup === x.dup))) continue;
        if (weightOf(a.sheets) > weightOf(b.sheets) || (weightOf(a.sheets) === weightOf(b.sheets) && a.slot > b.slot)) continue;
        return { from: a.id, to: { kind: 'pile', id: b.id } };
      }
    }
  }
  // pass a pile with nothing left in the stack to join it, the biggest first
  const waiting = new Set(s.stack.filter((x) => !x.contested).map((x) => x.tab));
  const ready = clean.filter((p) => !waiting.has(p.sheets[0]!.tab));
  // nothing ready yet and more sheets on the way: wait for them (they come down on their own)
  if (!ready.length && s.stack.length && freeSlot(s) >= 0) return null;
  const pool = ready.length ? ready : clean;
  const big = pool.slice().sort((a, b) => weightOf(b.sheets) - weightOf(a.sheets) || a.slot - b.slot)[0];
  return { from: (big ?? (piles[0] as Pile)).id, to: { kind: 'chair' } };
}

/** Rect of a move's target. */
export function targetRect(s: Readonly<EnblocState>, t: Target): Rect {
  if (t.kind === 'chair') return LAYOUT.chair;
  if (t.kind === 'debate') return LAYOUT.debate;
  return slotRect(pileById(s, t.id)?.slot ?? 0);
}

// ---------------------------------------------------------------- the sim

/** 0-3 stars. The outcome label follows: lapsed, on amendment, carried, unanimously. */
export function starsFor(s: Readonly<EnblocState>): number {
  if (s.cleared) {
    const left = ticksLeft(s) / STEP_HZ;
    if (left >= STAR3_LEFT && s.sendbacks <= STAR3_MAX_SENDBACKS) return 3;
    if (left >= STAR2_LEFT) return 2;
    return 1;
  }
  return s.passed >= MIN_PASSED ? 1 : 0;
}
const GRADES: readonly Grade[] = ['lapsed', 'amended', 'carried', 'unanimous'];
const QUIPS: readonly (readonly string[])[] = [
  ['Lapsed. The motions will keep till next year.', 'Out of time. The order paper wins this round.'],
  ['Carried, eventually. The Chair checked the clock twice.', 'Some passed. The rest are now a working group.'],
  ['Carried en bloc. Dinner might even be on time.', 'Tidy blocs. The Secretariat nodded, kindly.'],
  ['Carried unanimously. Nobody even called a point of order.', 'The whole order paper, en bloc. Procedure, perfected.'],
];

export const enblocSim: MinigameSim<EnblocState, EnblocInput> = {
  init(ctx) {
    const s: EnblocState = {
      faction: ctx.faction,
      tick: 0,
      limitTicks: roundTicks(ROUND_SECONDS, ctx.extraTime),
      penaltyTicks: 0,
      wave: 0,
      waveTick: 0,
      nextWaveTick: -1,
      stack: [],
      nextDealTick: 0,
      piles: [],
      nextId: 1,
      held: -1,
      hx: 0,
      hy: 0,
      gdx: 0,
      gdy: 0,
      ptr: { x: 90, y: 150 },
      last: null,
      titleBag: TITLES.map(() => []),
      contestedBag: [],
      score: 0,
      passed: 0,
      debated: 0,
      merges: 0,
      sendbacks: 0,
      bundlesPassed: 0,
      firstDone: false,
      touched: false,
      lastGoodTick: 0,
      cleared: false,
      quipIndex: ctx.rng.int(0, 5),
      moments: [],
      finished: false,
    };
    startWave(s, ctx.rng);
    return s;
  },

  step(s, inputs, ctx) {
    if (s.finished) return;
    for (const i of inputs) handle(s, i, ctx);
    s.tick++;
    deal(s);
    if (s.piles.length === 0 && s.stack.length === 0 && s.held < 0) {
      if (s.wave >= WAVES.length - 1) {
        s.cleared = true;
        s.score += Math.floor(ticksLeft(s) / STEP_HZ) * 10;
      } else if (s.nextWaveTick < 0) s.nextWaveTick = s.tick + WAVE_GAP;
      else if (s.tick >= s.nextWaveTick) {
        s.nextWaveTick = -1;
        s.wave++;
        startWave(s, ctx.rng);
      }
    }
    const left = ticksLeft(s);
    if (!s.cleared && left > 0 && left <= 5 * STEP_HZ && left % STEP_HZ === 0) ctx.fx('tick');
    if (s.cleared || left <= 0) {
      s.finished = true;
      s.held = -1;
      ctx.fx(starsFor(s) > 0 ? 'win' : 'lose');
    }
  },

  hud: (s) => ({ timeLeft: ticksLeft(s) / STEP_HZ, score: s.score }) satisfies HudState,

  done: (s) => s.finished,

  result(s): MinigameResult {
    const stars = starsFor(s);
    const quips = QUIPS[stars] as readonly string[];
    return {
      score: Math.max(0, Math.round(s.score)),
      grade: GRADES[stars] as Grade,
      quip: quips[s.quipIndex % quips.length] as string,
      stats: [
        { label: 'Motions passed', value: String(s.passed) },
        { label: 'Sent back', value: String(s.sendbacks) },
      ],
      moments: s.moments.slice(),
    };
  },
};
