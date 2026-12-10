/**
 * M2 Business committee: the pure sim (hard pass).
 *
 * One verb: drag sheets into the BIN. 24 sheets ride one lane up the table to the Chair: 14 of
 * theirs (red, a big white cross) must be binned; 10 of ours (red too, a big white tick) must be
 * left to reach the Chair ("Tabled"). Hands off while the Chair looks up.
 *
 * The belt sets the pace: sheets arrive on a schedule that tightens over the round (about 2.2 s
 * apart at the start, 1.2 s by the end) and the belt speeds up (5 s from the end of the table to
 * the Chair, 3.2 s from two thirds of the sheets on). When the belt is empty the next sheet comes
 * 0.5 s later. While the Chair looks the belt creeps at about a third of its speed (so a look never
 * makes a sheet unreachable; the oracle bot clears every seed). A round lasts about 40-50 s; the
 * 56 s clock is a backstop the human-paced bots never reach.
 *
 * The Chair reads (head down, safe), lifts its head with an amber "!" (the tell: 0.8 s, 0.6 s from
 * 20 s, 0.5 s from 28 s, never under 0.42 s), then looks at the room for 2.0-2.4 s. From 12 s the
 * tells come from a shuffled bag: a plain look, a fake-out (the head goes back down) and, from
 * 20 s, a double look (a 1 s look, head down for 0.3-0.5 s, a fresh 0.42 s tell, a second look).
 * It reads for less time as the round goes.
 *
 * Slips (one shared counter): grabbing while the Chair looks (free "Wait!" in the 8 s warm-up; one
 * slip per look however many grabs), a cross reaching the Chair, or binning one of ours. Three end
 * the round at once: a loss, "Named by the Chair". Stars come from slips: none 3, one 2, two 1.
 *
 * Only Procedural motions (BIZCOMM_TITLE_POOL) are ever shown by title.
 */
import { BIZCOMM_TITLE_POOL, MINIGAMES } from '../../data/content/minigames';
import type { FactionId, MomentKey } from '../../sim/ids';
import { FACTION_IDS } from '../../sim/ids';
import { STEP_HZ, roundTicks, type Grade, type MinigameContext, type MinigameSim } from '../../sim/minigame';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** theirs: bin it (cross). ours: let it reach the Chair (tick). */
export type SheetKind = 'theirs' | 'ours';

export interface Sheet {
  id: number;
  kind: SheetKind;
  /** Short procedural title (two words at most). */
  title: string;
  num: number;
  faction: FactionId;
  /** Centre, stage px (the drag position while held). */
  x: number;
  y: number;
  /** Its place in the lane (keeps moving while held, so sheets never overlap). */
  slotY: number;
  w: number;
  h: number;
  held: boolean;
}

export interface Held {
  id: number;
  dx: number;
  dy: number;
}

/** read: head down (safe). tell: head lifting with a "!" (still safe). look: watching the room. */
export type ChairPhase = 'read' | 'tell' | 'look';
/** What a tell leads to: a plain look, a fake-out (no look) or a double look. */
export type ChairMove = 'look' | 'fake' | 'double';
/** One bag of tells: a plain look, a fake-out and a double look, shuffled. */
export const CHAIR_BAG: readonly ChairMove[] = ['look', 'fake', 'double'];

export interface BizcommInput {
  t: 'down' | 'move' | 'up';
  x: number;
  y: number;
}

export interface Spawn {
  /** Least ticks after the previous spawn. */
  at: number;
  kind: SheetKind;
}

export interface BizcommState {
  tick: number;
  /** Tick the clock started (always 0: the clock runs from Play). */
  start: number;
  /** Clock tick of the latest spawn. */
  lastSpawn: number;
  /** Clock tick the belt last became empty (-1 while a sheet is on it). */
  emptySince: number;
  /** What made the latest slip (the result says which ended the round). */
  lastSlip: 'seen' | 'missed' | 'wrong' | null;
  /** Ticks left for an in-flight drag after the Chair looks up. */
  grace: number;
  /** Look-ups so far this round (the hands-off caption shows for the first 3). */
  looks: number;
  /** Fake-outs so far (a tell with no look). */
  fakes: number;
  /** The look (by count) the Chair last saw you in: one slip per look, however many grabs. */
  seenLook: number;
  end: number;
  /** Time factor (1.5 with extra time). */
  k: number;
  faction: FactionId;
  sheets: Sheet[];
  held: Held | null;
  ptr: { x: number; y: number; down: boolean };
  spawns: Spawn[];
  nextSpawn: number;
  nextId: number;
  titles: string[];
  titleIdx: number;
  chair: ChairPhase;
  chairTicks: number;
  /** This tell is a fake-out: the head goes back down with no look. */
  fake: boolean;
  /** This look is the first, short half of a double look. */
  double: boolean;
  /** The tell/look now running is the second half of a double look. */
  second: boolean;
  /** What the next few tells do (refilled and shuffled when empty), so every round gets its fake-outs and double looks. */
  bag: ChairMove[];
  score: number;
  /** Their (red-cross) sheets binned. */
  binned: number;
  totalTheirs: number;
  totalOurs: number;
  /** Our (tick) sheets that reached the Chair. */
  tabled: number;
  /** Their sheets that reached the Chair. */
  through: number;
  /** Times the Chair saw you dragging. */
  seen: number;
  /** Our sheets binned. */
  wrong: number;
  /** One shared counter: seen + missed + wrong. Three ends the round. */
  slips: number;
  /** Free "Wait!" returns during the warm-up. */
  waits: number;
  eaten: number;
  /** Tick of the last bin (the demo returns after 5 s stuck). */
  lastBinTick: number;
  firstBin: boolean;
  /** Any input yet (the opening demo hides after the first input). */
  touched: boolean;
  /** Why the round ended. */
  over: 'clear' | 'slips' | 'time' | null;
  moments: MomentKey[];
  finished: boolean;
}

// ------------------------------------------------------------------ layout (stage px)

export const LANE_X = 90;
export const TABLE: Rect = { x: 50, y: 78, w: 80, h: 240 };
/** A sheet whose centre passes this line has reached the Chair. */
export const END_Y = 114;
export const SPAWN_Y = 212;
/** Where the first sheet waits, still, at the start. */
export const FIRST_Y = 176;
export const SHEET = { w: 60, h: 36 } as const;
/** The one destination: a big bin at the bottom centre, in the thumb zone. */
export const BIN: Rect = { x: 56, y: 236, w: 68, h: 50 };
/** The clock. A passive round is dealt in about 40-44 s; a brisk one sooner. */
export const ROUND_SECONDS = 56;
export const MAX_SLIPS = 3;
/** Seconds after the clock starts with no slips for being seen (warm-up). */
export const WARMUP_SECONDS = 8;
export const TELL_SECONDS = 0.8;
/** After this much clock the tell shortens. */
export const LATE_SECONDS = 20;
export const TELL_LATE_SECONDS = 0.6;
/** In the last stretch (from LAST_SECONDS of clock) the tell is shorter again. */
export const LAST_SECONDS = 28;
export const TELL_LAST_SECONDS = 0.5;
/** The tell before the second half of a double look (the shortest tell there is). */
export const TELL_SECOND_SECONDS = 0.42;
/** From this much clock some tells are fake-outs. */
export const FAKE_FROM_SECONDS = 12;
/** From this much clock some looks are double looks. */
export const DOUBLE_FROM_SECONDS = 20;
/** A drag already in flight when the Chair looks up gets this long to land in the bin. */
export const IN_FLIGHT_GRACE_SECONDS = 0.15;
export const SHEETS = 24;
export const OUR_SHEETS = 10;
export const RED_SHEETS = SHEETS - OUR_SHEETS;
/** The first this many sheets are always theirs (learn the bin first). */
export const RED_LEAD = 3;
/** The next sheet arrives this long after the belt empties. */
export const EMPTY_GAP_SECONDS = 0.5;
/** Scheduled gap between arrivals: from the first to the last sheet. */
export const GAP_START_SECONDS = 2.2;
export const GAP_END_SECONDS = 1.2;
/** Belt travel time from SPAWN_Y to the Chair: at the start, and from two thirds of the sheets on. */
export const TRAVEL_START_SECONDS = 5;
export const TRAVEL_END_SECONDS = 3.2;
/** Belt speed while the Chair looks (a creep). */
export const LOOK_CREEP = 0.35;
const BIN_POINTS = 20;
/** On a starred finish the card's score also counts the clock and the slips. */
export const POINTS_PER_SECOND_LEFT = 3;
export const POINTS_PER_SLIP = 40;

/** Stars from slips: 0 slips 3, 1 slip 2, 2 slips 1; three slips (the round ends) or a timed-out round 0. */
export function gradeOf(s: Readonly<BizcommState>): Grade {
  if (s.over === 'slips' || s.slips >= MAX_SLIPS) return 'lapsed';
  if (s.over === 'time' && undealt(s) > 0) return 'lapsed';
  return s.slips === 0 ? 'unanimous' : s.slips === 1 ? 'carried' : 'amended';
}

/** Their sheets not yet binned or through, still to come or on the belt. */
const undealt = (s: Readonly<BizcommState>): number => s.totalTheirs - s.binned - s.through;

const inRect = (r: Rect, x: number, y: number, pad = 0): boolean =>
  x >= r.x - pad && x < r.x + r.w + pad && y >= r.y - pad && y < r.y + r.h + pad;

export const sheetRect = (sh: Sheet): Rect => ({ x: sh.x - sh.w / 2, y: sh.y - sh.h / 2, w: sh.w, h: sh.h });

/** Where a drop at (x, y) goes: the bin (or sideways off the table), or back to its place. */
export function dropZone(x: number, y: number): 'bin' | 'back' {
  if (inRect(BIN, x, y, 6)) return 'bin';
  if (x < TABLE.x - 2 || x > TABLE.x + TABLE.w + 2) return 'bin';
  return 'back';
}

const sec = (s: { k: number }, n: number): number => Math.round(n * s.k * STEP_HZ);
/** How far through the round's sheets we are (0..1, full from two thirds of the way). */
export const pace = (s: Readonly<BizcommState>): number => Math.min(1, s.nextSpawn / ((s.spawns.length * 2) / 3));
/** Belt travel time now, in seconds. */
export const travelSeconds = (s: Readonly<BizcommState>): number => TRAVEL_START_SECONDS + (TRAVEL_END_SECONDS - TRAVEL_START_SECONDS) * pace(s);
/** px per tick (a creep while the Chair looks). */
const speed = (s: BizcommState): number => ((SPAWN_Y - END_Y) / (travelSeconds(s) * STEP_HZ * s.k)) * (s.chair === 'look' ? LOOK_CREEP : 1);
/** Grab area: the sheet grown to at least HIT_MIN square, plus a GRAB_PAD forgiveness margin (80x76). */
export const HIT_MIN = 56;
export const GRAB_PAD = 10;
export const hitRect = (sh: Sheet): Rect => {
  const w = Math.max(HIT_MIN, sh.w) + GRAB_PAD * 2;
  const h = Math.max(HIT_MIN, sh.h) + GRAB_PAD * 2;
  return { x: sh.x - w / 2, y: sh.y - h / 2, w, h };
};
/** The first sheet holds still this long at the start (unless binned sooner). */
export const FIRST_STILL_SECONDS = 2.5;

export function heldSheet(s: Readonly<BizcommState>): Sheet | null {
  if (!s.held) return null;
  return s.sheets.find((x) => x.id === s.held?.id) ?? null;
}

/** Ticks since the clock started. */
export const clockTicks = (s: Readonly<BizcommState>): number => s.tick - s.start;
export const timeLeftTicks = (s: Readonly<BizcommState>): number => Math.max(0, s.end - clockTicks(s));
/** The tell now running (or the next one): 0.8 s, 0.6 s after 20 s, 0.45 s before a double look's second look. */
export const tellSeconds = (s: Readonly<BizcommState>): number => (s.second ? TELL_SECOND_SECONDS : clockTicks(s) < sec(s, LATE_SECONDS) ? TELL_SECONDS : clockTicks(s) < sec(s, LAST_SECONDS) ? TELL_LATE_SECONDS : TELL_LAST_SECONDS);
export const inWarmup = (s: Readonly<BizcommState>): boolean => clockTicks(s) < sec(s, WARMUP_SECONDS);
/** Safe to drag: the Chair's head is down (the tell still counts as safe). */
export const safe = (s: Readonly<BizcommState>): boolean => s.chair !== 'look';
/** Gap kept between sheets in the lane (px). */
export const LANE_GAP = 4;

function moment(s: BizcommState, ctx: MinigameContext, slug: string): void {
  const key = `bizcomm:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

// ------------------------------------------------------------------ init

/**
 * Kinds for every sheet: the first RED_LEAD theirs, then the rest of theirs with OUR_SHEETS ours
 * dropped into the gaps between them (at most two ours in a row, so it never settles into a pattern).
 */
export function sheetKinds(ctx: MinigameContext): SheetKind[] {
  const rng = ctx.rng.fork('kinds');
  const reds = RED_SHEETS - RED_LEAD;
  const gaps = Array.from({ length: reds + 1 }, () => 0);
  for (let i = 0; i < OUR_SHEETS; i++) {
    const open = gaps.map((n, g) => (n < 2 ? g : -1)).filter((g) => g >= 0);
    const g = rng.pick(open);
    gaps[g] = (gaps[g] as number) + 1;
  }
  const kinds: SheetKind[] = Array.from({ length: RED_LEAD }, () => 'theirs' as SheetKind);
  gaps.forEach((n, g) => {
    for (let i = 0; i < n; i++) kinds.push('ours');
    if (g < reds) kinds.push('theirs');
  });
  return kinds;
}

/** The sheets after the first one; `at` is the scheduled gap after the previous one, in s. */
function buildSpawns(ctx: MinigameContext, kinds: SheetKind[]): Spawn[] {
  const rng = ctx.rng.fork('spawns');
  const out: Spawn[] = [];
  const n = SHEETS - 1;
  for (let i = 0; i < n; i++) {
    const q = i / (n - 1);
    const gap = GAP_START_SECONDS + (GAP_END_SECONDS - GAP_START_SECONDS) * q;
    out.push({ at: rng.range(gap - 0.15, gap + 0.15), kind: kinds[i + 1] as SheetKind });
  }
  return out;
}

export const bizcommSim: MinigameSim<BizcommState, BizcommInput> = {
  init(ctx) {
    const k = ctx.extraTime ? 1.5 : 1;
    const kinds = sheetKinds(ctx);
    const spawns = buildSpawns(ctx, kinds).map((sp) => ({ ...sp, at: Math.round(sp.at * k * STEP_HZ) }));
    // Never orange juice (owner note); every title is a Procedural (destructible) motion.
    const pool = BIZCOMM_TITLE_POOL.filter((m) => m.destructible && !/orange/i.test(m.title) && m.short.split(' ').length <= 2).map((m) => m.short);
    const titles = ctx.rng.fork('titles').shuffle(pool);
    const s: BizcommState = {
      tick: 0,
      start: 0,
      lastSpawn: 0,
      emptySince: -1,
      looks: 0,
      fakes: 0,
      seenLook: 0,
      lastSlip: null,
      grace: 0,
      end: roundTicks(ROUND_SECONDS, ctx.extraTime),
      k,
      faction: ctx.faction,
      sheets: [],
      held: null,
      ptr: { x: 90, y: 200, down: false },
      spawns,
      nextSpawn: 0,
      nextId: 1,
      titles,
      titleIdx: 0,
      chair: 'read',
      // First look-up lands inside the warm-up (free "Wait!").
      chairTicks: Math.round(5 * k * STEP_HZ),
      fake: false,
      double: false,
      second: false,
      bag: [],
      score: 0,
      binned: 0,
      totalTheirs: RED_SHEETS,
      totalOurs: OUR_SHEETS,
      tabled: 0,
      through: 0,
      seen: 0,
      wrong: 0,
      slips: 0,
      waits: 0,
      eaten: 0,
      lastBinTick: 0,
      firstBin: false,
      touched: false,
      over: null,
      moments: [],
      finished: false,
    };
    addSheet(s, kinds[0] as SheetKind, FIRST_Y);
    return s;
  },

  step(s, inputs, ctx) {
    if (s.finished) return;
    for (const i of inputs) handle(s, i, ctx);
    if (s.finished) return;
    s.tick++;
    spawn(s);
    chairStep(s, ctx);
    if (s.grace > 0 && --s.grace === 0) {
      // Still holding once the grace is over: seen. The sheet goes back.
      const sh = heldSheet(s);
      if (sh && s.chair === 'look') {
        returnSheet(s, sh);
        seenSlip(s, sh, ctx);
      }
    }
    // Sheets hold still while a finger is down on (or within the margin of) one, holding nothing,
    // while the Chair reads (never during a look: that would be a free pause).
    const pause = s.ptr.down && !s.held && s.chair !== 'look' && s.sheets.some((sh) => inRect(hitRect(sh), s.ptr.x, s.ptr.y));
    for (const sh of s.sheets) {
      if (pause) continue;
      // The first sheet waits a moment where it starts (the opening demo shows it).
      if (sh.id === 1 && clockTicks(s) < sec(s, FIRST_STILL_SECONDS)) continue;
      sh.slotY -= speed(s);
      if (sh.held) {
        sh.slotY = Math.max(END_Y + 1, sh.slotY);
        continue;
      }
      sh.y = sh.slotY;
      if (sh.y <= END_Y) reached(s, sh, ctx);
    }
    s.sheets = s.sheets.filter((sh) => sh.y > END_Y || sh.held);
    if (s.finished) return;
    if (s.slips >= MAX_SLIPS && s.touched) finish(s, ctx, 'slips');
    else if (s.touched && s.nextSpawn >= s.spawns.length && s.sheets.length === 0) finish(s, ctx, 'clear');
    else if (clockTicks(s) >= s.end) finish(s, ctx, 'time');
  },

  hud(s) {
    return { timeLeft: timeLeftTicks(s) / STEP_HZ, score: null, status: `Binned ${s.binned}/${s.totalTheirs}` };
  },

  done: (s) => s.finished,

  result(s) {
    const score = finalScore(s);
    const outBySlips = s.over === 'slips';
    const grade = gradeOf(s);
    const copy = MINIGAMES.bizcomm;
    let quip: string;
    if (outBySlips) quip = endedBy(s);
    else if (grade === 'lapsed') quip = whyLost(s) || copy.lose[6];
    else if (grade === 'unanimous') quip = copy.win[3];
    // Starred with slips: name what actually cost the star (the latest kind of slip).
    else if (s.lastSlip === 'wrong') quip = 'One of ours went in the bin. Look, then fling.';
    else if (s.lastSlip === 'seen') quip = 'The Chair saw you reach. Wait for the head to drop.';
    else quip = 'A red one reached the Chair. Bin it sooner.';
    return {
      score,
      grade,
      gradeLabel: outBySlips ? copy.jokeGrade : undefined,
      quip,
      // Always three rows (a steady card): what you binned and slipped, the clock, the next star.
      stats: [
        { label: 'Binned', value: `${s.binned}/${s.totalTheirs}, ${s.slips === 0 ? 'no slips' : s.slips === 1 ? '1 slip' : `${s.slips} slips`}` },
        { label: 'Time left', value: clockText(timeLeftTicks(s) / STEP_HZ) },
        { label: 'Next star', value: nextStar(s) },
      ],
      moments: [...s.moments],
    };
  },
};

// ------------------------------------------------------------------ step helpers

/**
 * The card's score: 20 a red sheet binned; on a starred round, +3 a second
 * left and -40 a slip (never below 0).
 */
export function finalScore(s: Readonly<BizcommState>): number {
  const base = Math.max(0, Math.round(s.score));
  if (gradeOf(s) === 'lapsed') return base;
  const secs = Math.floor(timeLeftTicks(s) / STEP_HZ);
  return Math.max(0, base + secs * POINTS_PER_SECOND_LEFT - s.slips * POINTS_PER_SLIP);
}

/** What the next star needs, in a few words ("All earned" at three stars, so the card never changes height). */
export function nextStar(s: Readonly<BizcommState>): string {
  const g = gradeOf(s);
  if (g === 'unanimous') return 'All earned';
  if (g === 'carried') return 'No slips';
  if (g === 'amended') return 'At most 1 slip';
  if (s.over === 'time' && s.slips < MAX_SLIPS) return 'Clear the table';
  return `Under ${MAX_SLIPS} slips`;
}

const clockText = (secs: number): string => {
  const n = Math.floor(secs);
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
};

/** Slips loss in plain words, adding up to the HUD: "2 seen, 1 missed, 0 wrong. Ended by a missed sheet." */
export function endedBy(s: Readonly<BizcommState>): string {
  const by = s.lastSlip === 'seen' ? 'the Chair seeing you' : s.lastSlip === 'wrong' ? 'binning ours' : 'a missed sheet';
  return `${s.seen} seen, ${s.through} missed, ${s.wrong} wrong. Ended by ${by}.`;
}

/** Plain words for a loss: "The Chair saw you 2 times. You missed 1 sheet." */
export function whyLost(s: Readonly<BizcommState>): string {
  const parts: string[] = [];
  if (s.seen > 0) parts.push(`The Chair saw you ${s.seen} ${s.seen === 1 ? 'time' : 'times'}.`);
  if (s.through > 0) parts.push(`You missed ${s.through} ${s.through === 1 ? 'sheet' : 'sheets'}.`);
  if (s.wrong > 0) parts.push(`You binned ${s.wrong} of ours.`);
  return parts.join(' ');
}

function addSheet(s: BizcommState, kind: SheetKind, y: number): void {
  const others = FACTION_IDS.filter((f) => f !== s.faction);
  s.sheets.push({
    id: s.nextId++,
    kind,
    title: s.titles[s.titleIdx++ % s.titles.length] as string,
    num: 100 + ((s.nextId * 97 + s.tick) % 318),
    faction: kind === 'ours' ? s.faction : (others[(s.nextId * 5 + s.tick) % others.length] as FactionId),
    x: LANE_X,
    y,
    slotY: y,
    w: SHEET.w,
    h: SHEET.h,
    held: false,
  });
}

/**
 * The next sheet: on schedule (the gap tightens over the round), or 0.5 s after the belt empties,
 * once the lane has room. Nothing arrives while the Chair looks.
 */
function spawn(s: BizcommState): void {
  const c = clockTicks(s);
  if (s.sheets.length === 0) {
    if (s.emptySince < 0) s.emptySince = c;
  } else s.emptySince = -1;
  if (s.nextSpawn >= s.spawns.length) return;

  const sp = s.spawns[s.nextSpawn] as Spawn;
  if (s.sheets.some((x) => x.slotY > SPAWN_Y - SHEET.h - LANE_GAP)) return;
  const early = s.sheets.length === 0 && c - s.emptySince >= sec(s, EMPTY_GAP_SECONDS);
  if (!early && c - s.lastSpawn < sp.at) return;
  s.nextSpawn++;
  s.lastSpawn = c;
  s.emptySince = -1;
  addSheet(s, sp.kind, SPAWN_Y);
}

/** Seconds the Chair reads before the next tell: shorter as the round goes. */
function readSeconds(s: BizcommState, ctx: MinigameContext): number {
  const c = clockTicks(s);
  if (c < sec(s, 15)) return ctx.rng.range(4.5, 6);
  if (c < sec(s, 28)) return ctx.rng.range(2.8, 3.8);
  return ctx.rng.range(1.9, 2.8);
}

function chairStep(s: BizcommState, ctx: MinigameContext): void {
  if (--s.chairTicks > 0) return;
  const c = clockTicks(s);
  if (s.chair === 'read') {
    s.chair = 'tell';
    s.chairTicks = sec(s, tellSeconds(s));
    // The second half of a double look is always real. Otherwise, from 12 s, draw from the bag.
    s.fake = false;
    s.double = false;
    if (!s.second && c >= sec(s, FAKE_FROM_SECONDS)) {
      if (s.bag.length === 0) s.bag = ctx.rng.shuffle(CHAIR_BAG);
      let move = s.bag.pop() as ChairMove;
      if (move === 'double' && c < sec(s, DOUBLE_FROM_SECONDS)) {
        // Too early for a double look: keep it for later, look plainly now.
        s.bag.unshift(move);
        move = 'look';
      }
      s.fake = move === 'fake';
      s.double = move === 'double';
    }
    ctx.fx('tell');
  } else if (s.chair === 'tell') {
    if (s.fake) {
      // Head back down: no look this time. The real one comes soon.
      s.chair = 'read';
      s.fake = false;
      s.fakes++;
      s.chairTicks = sec(s, ctx.rng.range(1.0, 1.8));
      ctx.fx('read');
      return;
    }
    s.chair = 'look';
    s.chairTicks = sec(s, s.double ? ctx.rng.range(0.9, 1.1) : s.second ? ctx.rng.range(1.6, 2.0) : ctx.rng.range(2.0, 2.4));
    s.looks++;
    ctx.fx('look');
    // A drag in flight as the Chair looks up gets a short grace to land in the bin.
    if (heldSheet(s)) s.grace = sec(s, IN_FLIGHT_GRACE_SECONDS);
  } else {
    s.chair = 'read';
    if (s.double) {
      // Head down for a moment, then a quick second look (with its own, shorter tell).
      s.double = false;
      s.second = true;
      s.chairTicks = sec(s, ctx.rng.range(0.3, 0.5));
    } else {
      s.second = false;
      s.chairTicks = sec(s, readSeconds(s, ctx));
    }
    ctx.fx('read');
  }
}

/** One slip on the shared counter (capped at 3; the round ends in step). */
function slip(s: BizcommState, why: 'seen' | 'missed' | 'wrong'): void {
  if (s.slips >= MAX_SLIPS) return;
  s.slips++;
  s.lastSlip = why;
  if (why === 'seen') s.seen++;
  else if (why === 'missed') s.through++;
  else s.wrong++;
}

/** Dragging while the Chair looks up: always answered. Free "Wait!" in the warm-up, else one slip. */
function seenSlip(s: BizcommState, sh: Sheet, ctx: MinigameContext): void {
  const at = { x: sh.x, y: sh.y - sh.h / 2 - 2, id: sh.id };
  if (inWarmup(s)) {
    s.waits++;
    ctx.fx('refuse', { ...at, text: 'Wait!' });
    return;
  }
  if (s.seenLook === s.looks) {
    // Already seen in this look: the sheet goes back, no second slip.
    ctx.fx('refuse', { ...at, text: 'Seen!' });
    return;
  }
  s.seenLook = s.looks;
  moment(s, ctx, 'caught');
  ctx.fx('seen', { ...at, text: 'Seen! Slip' });
  slip(s, 'seen');
}

function returnSheet(s: BizcommState, sh: Sheet): void {
  sh.held = false;
  sh.x = LANE_X;
  sh.y = sh.slotY;
  s.held = null;
}

function reached(s: BizcommState, sh: Sheet, ctx: MinigameContext): void {
  if (sh.kind === 'ours') {
    s.tabled++;
    ctx.fx('tabled', { x: sh.x, y: END_Y + 22 });
    return;
  }
  ctx.fx('through', { x: sh.x, y: END_Y + 22 });
  slip(s, 'missed');
}

function topSheetAt(s: Readonly<BizcommState>, x: number, y: number): Sheet | null {
  let best: Sheet | null = null;
  let bd = Infinity;
  for (const sh of s.sheets) {
    if (sh.held || !inRect(hitRect(sh), x, y)) continue;
    const d = Math.hypot(sh.x - x, sh.y - y);
    if (d < bd) {
      bd = d;
      best = sh;
    }
  }
  return best;
}

function handle(s: BizcommState, i: BizcommInput, ctx: MinigameContext): void {
  if (s.finished) return;
  if (!Number.isFinite(i.x) || !Number.isFinite(i.y)) return;
  s.ptr.x = i.x;
  s.ptr.y = i.y;
  if (i.t === 'down') {
    s.ptr.down = true;
    s.touched = true;
    if (s.held) return;
    const sh = topSheetAt(s, i.x, i.y);
    if (!sh) return;
    if (!safe(s)) {
      seenSlip(s, sh, ctx);
      return;
    }
    sh.held = true;
    s.held = { id: sh.id, dx: i.x - sh.x, dy: i.y - sh.y };
    ctx.fx('pickup');
    return;
  }
  const sh = heldSheet(s);
  if (i.t === 'move') {
    if (sh && s.held) {
      sh.x = i.x - s.held.dx;
      sh.y = i.y - s.held.dy;
    }
    return;
  }
  s.ptr.down = false;
  if (!sh || !s.held) {
    s.held = null;
    return;
  }
  if (dropZone(i.x, i.y) === 'back') {
    // Back to its place in the lane (no penalty).
    returnSheet(s, sh);
    ctx.fx('back', { id: sh.id });
    return;
  }
  s.held = null;
  s.sheets = s.sheets.filter((x) => x !== sh);
  s.lastBinTick = s.tick;
  if (sh.kind === 'ours') {
    // One of ours: binning it is a slip.
    ctx.fx('wrong', { x: i.x, y: i.y, text: 'Ours! Slip' });
    slip(s, 'wrong');
    return;
  }
  s.binned++;
  s.score += BIN_POINTS;
  s.firstBin = true;
  moment(s, ctx, 'tore-motion');
  ctx.fx('binned', { x: i.x, y: i.y });
  if (s.binned % 5 === 0) {
    s.eaten++;
    moment(s, ctx, 'ate-motion');
    ctx.fx('ate');
  }
}

function finish(s: BizcommState, ctx: MinigameContext, why: 'clear' | 'slips' | 'time'): void {
  if (s.finished) return;
  s.finished = true;
  s.over = why;
  s.held = null;
  ctx.fx(gradeOf(s) === 'lapsed' ? 'lose' : 'win');
}
