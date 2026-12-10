/**
 * M2 Business committee: the pure sim (clarity pass).
 *
 * One verb: drag the red sheets into the BIN. Stop when the Chair looks up.
 * The clock runs from Play. The first red sheet sits still for 2.5 s with a ghost hand, then the
 * belt moves. Sheets come up one lane toward the Chair, never overlapping: the next arrives 0.5 s
 * after the belt empties; from sheet 5 two ride the belt, from sheet 10 three (each 1 s after the
 * last, once there is room). Grab areas are at least 56 px plus a 10 px margin, and the belt holds
 * still while a finger is down within that margin. (The old guided look-up is gone: the first
 * look-up falls in the 8 s warm-up, where a grab just says "Wait!".)
 * The Chair reads (head down, safe), lifts its head for 1 s (the tell, still safe), then looks
 * at the room for ~2.5 s. Dragging while it looks always answers: in the 8 s warm-up the sheet
 * just goes back ("Wait!", free); after that it is always one slip ("Seen!") and the sheet goes back.
 * A red sheet reaching the Chair is also one slip ("Missed"). Three slips end the round
 * (never before 20 s of clock, and only once the player has touched anything).
 * The round ends when every sheet is dealt with (about 30-45 s); 60 s is only a backstop.
 *
 * Only Procedural motions (BIZCOMM_TITLE_POOL) are ever shown by title.
 */
import { BIZCOMM_TITLE_POOL, MINIGAMES } from '../../data/content/minigames';
import type { FactionId, MomentKey } from '../../sim/ids';
import { FACTION_IDS } from '../../sim/ids';
import { STEP_HZ, gradeFor, roundTicks, type Grade, type MinigameContext, type MinigameSim } from '../../sim/minigame';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Only red sheets exist (the other side's). */
export type SheetKind = 'theirs';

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

/** read: head down (safe). tell: starting to look up (0.7 s, still safe). look: watching the room. */
export type ChairPhase = 'read' | 'tell' | 'look';

export interface BizcommInput {
  t: 'down' | 'move' | 'up';
  x: number;
  y: number;
}

export interface Spawn {
  /** Least ticks after the previous spawn (used while a second sheet may join the belt). */
  at: number;
  kind: SheetKind;
}

export interface BizcommState {
  tick: number;
  /** Tick the clock started (-1 during the guided first sheet and the guided look-up). */
  start: number;
  /** The guided second step: the Chair looks up once, no penalty. */
  lesson: boolean;
  /** Clock tick of the latest spawn (or of the clock start). */
  lastSpawn: number;
  /** Clock tick the belt last became empty (-1 while a sheet is on it). */
  emptySince: number;
  /** What made the latest slip (the result says which ended the round). */
  lastSlip: 'seen' | 'missed' | null;
  /** Ticks left for an in-flight drag after the Chair looks up. */
  grace: number;
  /** Look-ups so far this round (the hands-off caption shows for the first 3). */
  looks: number;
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
  score: number;
  binned: number;
  totalTheirs: number;
  /** Red sheets that reached the Chair. */
  through: number;
  /** Times the Chair saw you dragging. */
  seen: number;
  /** One shared counter: seen + got through. Three ends the round. */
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
/** Where the guided first sheet waits, still, before the clock starts. */
export const INTRO_Y = 176;
export const SHEET = { w: 60, h: 36 } as const;
/** The one destination: a big bin at the bottom centre, in the thumb zone. */
export const BIN: Rect = { x: 56, y: 236, w: 68, h: 50 };
/** Backstop only: a typical round ends in 30-45 s when the last red sheet is dealt with. */
export const ROUND_SECONDS = 60;
/** The guided first sheet waits this long for the player before the clock starts anyway. */
export const INTRO_SECONDS = 8;
export const MAX_SLIPS = 3;
/** Seconds after the clock starts with no slips for being seen (warm-up). */
export const WARMUP_SECONDS = 8;
export const TELL_SECONDS = 1.0;
/** After this much clock the warning shortens and the Chair reads for less time (a bit harder). */
export const LATE_SECONDS = 20;
export const TELL_LATE_SECONDS = 1.0;
/** A drag already in flight when the Chair looks up gets this long to land in the bin. */
export const IN_FLIGHT_GRACE_SECONDS = 0.3;
/** The round cannot be lost before this many seconds of clock. */
export const NO_LOSS_SECONDS = 20;
export const LESSON_LOOK_SECONDS = 2.5;
export const RED_SHEETS = 14;
/** From this many sheets dealt, two may ride the belt at once (the last third). */
export const TWO_FROM = 5;
/** From this sheet on, three may ride the belt at once. */
export const THREE_FROM = 10;
/** The next sheet arrives this long after the belt empties. */
export const EMPTY_GAP_SECONDS = 0.5;
/** A sheet joining others on the belt follows the last one by about this long. */
export const FOLLOW_GAP_SECONDS = 1.0;
const BIN_POINTS = 20;
/** On a starred finish the card's score also counts the clock and the slips, so a careful round and a
 * slip-heavy dash differ visibly (stars still come from sheets binned, slips and time as below). */
export const POINTS_PER_SECOND_LEFT = 3;
export const POINTS_PER_SLIP = 40;
/** [amended, carried, unanimous]: 6, 11 and all 14 red sheets binned. */
export const GRADES: readonly [number, number, number] = [120, 220, 280];
/** Most slips allowed for three stars. */
export const TOP_MAX_SLIPS = 0;
/** Three stars also need this much clock left (clean AND brisk; a leisurely perfect round is two). */
export const BRISK_LEFT_SECONDS = 30;

/** Stars: 1 for 6+ binned, 2 for 11+, 3 for all 14 with no slips and BRISK_LEFT_SECONDS left; a round ended by slips keeps at most 1. */
export function gradeOf(s: Readonly<BizcommState>): Grade {
  let g = gradeFor(Math.max(0, Math.round(s.score)), GRADES);
  if (g === 'unanimous' && (s.slips > TOP_MAX_SLIPS || timeLeftTicks(s) < sec(s, BRISK_LEFT_SECONDS))) g = 'carried';
  if (s.over === 'slips' && g !== 'lapsed') g = 'amended';
  return g;
}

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
/** px per tick: 7 s from spawn to the Chair for the first 15 s, then 6 s. */
const speed = (s: BizcommState): number => (SPAWN_Y - END_Y) / ((clockTicks(s) < sec(s, 15) ? 7 : 6) * STEP_HZ * s.k);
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
/** Sheets pause while a finger is down this close to one (and holding nothing). */
export const PAUSE_R = 40;

export function heldSheet(s: Readonly<BizcommState>): Sheet | null {
  if (!s.held) return null;
  return s.sheets.find((x) => x.id === s.held?.id) ?? null;
}

export const inIntro = (s: Readonly<BizcommState>): boolean => s.start < 0;
/** Ticks since the clock started (0 during the intro). */
export const clockTicks = (s: Readonly<BizcommState>): number => (s.start < 0 ? 0 : s.tick - s.start);
export const timeLeftTicks = (s: Readonly<BizcommState>): number => (s.start < 0 ? s.end : Math.max(0, s.end - clockTicks(s)));
/** The warning before a look-up: 1 s, shortening to 0.8 s after 20 s of clock (always shown). */
export const tellSeconds = (s: Readonly<BizcommState>): number => (inIntro(s) || clockTicks(s) < sec(s, LATE_SECONDS) ? TELL_SECONDS : TELL_LATE_SECONDS);
export const inWarmup = (s: Readonly<BizcommState>): boolean => clockTicks(s) < sec(s, WARMUP_SECONDS);
/** Safe to drag: the Chair's head is down (the 0.7 s tell still counts as safe). */
export const safe = (s: Readonly<BizcommState>): boolean => s.chair !== 'look';
/** Most sheets allowed on the table right now. */
export const maxOnTable = (s: Readonly<BizcommState>): number => (1 + s.nextSpawn >= THREE_FROM - 1 ? 3 : 1 + s.nextSpawn >= TWO_FROM - 1 ? 2 : 1);
/** Gap kept between sheets in the lane (px). */
export const LANE_GAP = 4;

function moment(s: BizcommState, ctx: MinigameContext, slug: string): void {
  const key = `bizcomm:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

// ------------------------------------------------------------------ init

/** The red sheets after the guided first one (13); `at` is the least gap after the previous one, in s. */
function buildSpawns(ctx: MinigameContext): Spawn[] {
  const rng = ctx.rng.fork('spawns');
  const out: Spawn[] = [];
  for (let i = 0; i < RED_SHEETS - 1; i++) out.push({ at: rng.range(FOLLOW_GAP_SECONDS - 0.2, FOLLOW_GAP_SECONDS + 0.2), kind: 'theirs' });
  return out;
}

export const bizcommSim: MinigameSim<BizcommState, BizcommInput> = {
  init(ctx) {
    const k = ctx.extraTime ? 1.5 : 1;
    const spawns = buildSpawns(ctx).map((sp) => ({ ...sp, at: Math.round(sp.at * k * STEP_HZ) }));
    // Never orange juice (owner note); every title is a Procedural (destructible) motion.
    const pool = BIZCOMM_TITLE_POOL.filter((m) => m.destructible && !/orange/i.test(m.title) && m.short.split(' ').length <= 2).map((m) => m.short);
    const titles = ctx.rng.fork('titles').shuffle(pool);
    const s: BizcommState = {
      tick: 0,
      // The clock runs from Play: the first sheet is draggable at once (no held intro).
      start: 0,
      lesson: false,
      lastSpawn: 0,
      emptySince: -1,
      looks: 0,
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
      // First look-up lands inside the warm-up (free "Wait!"), as startClock used to set.
      chairTicks: Math.round(5 * k * STEP_HZ),
      score: 0,
      binned: 0,
      totalTheirs: RED_SHEETS,
      through: 0,
      seen: 0,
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
    addSheet(s, 'theirs', INTRO_Y);
    return s;
  },

  step(s, inputs, ctx) {
    if (s.finished) return;
    for (const i of inputs) handle(s, i, ctx);
    if (s.finished) return;
    s.tick++;
    if (inIntro(s)) {
      // Step 1: the guided first sheet sits still with the Chair reading until binned (or 8 s pass).
      // Step 2: the Chair looks up once while a sheet waits (no penalty); then the clock starts.
      if (!s.lesson) {
        if (s.tick >= sec(s, INTRO_SECONDS)) beginLesson(s);
      } else lessonStep(s, ctx);
      return;
    }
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
    // Sheets hold still while a finger is down on (or within the margin of) one.
    const pause = s.ptr.down && !s.held && s.sheets.some((sh) => inRect(hitRect(sh), s.ptr.x, s.ptr.y));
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
    if (s.slips >= MAX_SLIPS && s.touched && clockTicks(s) >= sec(s, NO_LOSS_SECONDS)) finish(s, ctx, 'slips');
    else if (s.nextSpawn >= s.spawns.length && s.sheets.length === 0) finish(s, ctx, 'clear');
    else if (clockTicks(s) >= s.end) finish(s, ctx, 'time');
  },

  hud(s) {
    // The clock is hidden until it starts (after the guided first sheet and look-up).
    return { timeLeft: inIntro(s) ? null : timeLeftTicks(s) / STEP_HZ, score: null, status: `Binned ${s.binned}/${s.totalTheirs}` };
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
    else if (grade === 'unanimous' && s.slips === 0) quip = copy.win[3];
    else if (s.binned === s.totalTheirs && s.slips === 0) quip = 'All binned with no slips. Now be brisker for three.';
    else if (grade === 'amended') quip = copy.win[4];
    // Two lines like every other card quip, so the card keeps one height.
    else quip = copy.win[7];
    return {
      score,
      grade,
      // "Ruled out of order" only for a starless loss; any starred result keeps the normal success label.
      gradeLabel: outBySlips && grade === 'lapsed' ? copy.jokeGrade : undefined,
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
 * The card's score: 20 a sheet binned; on a starred round not ended by slips, +3 a second left and
 * -40 a slip (never below 0).
 */
export function finalScore(s: Readonly<BizcommState>): number {
  const base = Math.max(0, Math.round(s.score));
  if (s.over === 'slips' || gradeOf(s) === 'lapsed') return base;
  const secs = Math.floor(timeLeftTicks(s) / STEP_HZ);
  return Math.max(0, base + secs * POINTS_PER_SECOND_LEFT - s.slips * POINTS_PER_SLIP);
}

/** What the next star needs, in a few words ("All earned" at three stars, so the card never changes height). */
export function nextStar(s: Readonly<BizcommState>): string {
  const g = gradeOf(s);
  if (g === 'unanimous') return 'All earned';
  if (s.over === 'slips') return `Under ${MAX_SLIPS} slips`;
  const binPts = (n: number): number => Math.ceil(n / BIN_POINTS);
  if (g === 'lapsed') return `Bin ${binPts(GRADES[0])}`;
  if (g === 'amended') return `Bin ${binPts(GRADES[1])}`;
  if (s.binned < s.totalTheirs) return `All ${s.totalTheirs} binned`;
  const need: string[] = [];
  if (s.slips > TOP_MAX_SLIPS) need.push('no slips');
  if (timeLeftTicks(s) < sec(s, BRISK_LEFT_SECONDS)) need.push(`${Math.round(BRISK_LEFT_SECONDS * s.k)} s left`);
  const t = need.join(', ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const clockText = (secs: number): string => {
  const n = Math.floor(secs);
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
};

/** Slips loss in plain words, adding up to the HUD: "2 seen, 1 missed. Ended by a missed sheet." */
export function endedBy(s: Readonly<BizcommState>): string {
  return `${s.seen} seen, ${s.through} missed. Ended by ${s.lastSlip === 'seen' ? 'the Chair seeing you' : 'a missed sheet'}.`;
}

/** Plain words for a loss: "The Chair saw you 2 times. 1 sheet got through." */
export function whyLost(s: Readonly<BizcommState>): string {
  const parts: string[] = [];
  if (s.seen > 0) parts.push(`The Chair saw you ${s.seen} ${s.seen === 1 ? 'time' : 'times'}.`);
  if (s.through > 0) parts.push(`You missed ${s.through} ${s.through === 1 ? 'sheet' : 'sheets'}.`);
  return parts.join(' ');
}

function beginLesson(s: BizcommState): void {
  if (s.lesson || s.start >= 0) return;
  s.lesson = true;
  if (s.sheets.length === 0 && s.nextSpawn < s.spawns.length) {
    s.nextSpawn++;
    addSheet(s, 'theirs', INTRO_Y);
  }
  s.chair = 'read';
  s.chairTicks = sec(s, 1.2);
}

/** The guided look-up: read, 1 s tell, look 2.5 s (grabs just bounce: "Hands off"), then play. */
function lessonStep(s: BizcommState, ctx: MinigameContext): void {
  if (--s.chairTicks > 0) return;
  if (s.chair === 'read') {
    s.chair = 'tell';
    s.chairTicks = sec(s, TELL_SECONDS);
    ctx.fx('tell');
  } else if (s.chair === 'tell') {
    s.chair = 'look';
    s.chairTicks = sec(s, LESSON_LOOK_SECONDS);
    s.looks++;
    ctx.fx('look');
    const sh = heldSheet(s);
    if (sh) {
      returnSheet(s, sh);
      s.waits++;
      ctx.fx('refuse', { x: sh.x, y: sh.y - sh.h / 2 - 2, id: sh.id, text: 'Hands off' });
    }
  } else {
    ctx.fx('read');
    startClock(s);
  }
}

function addSheet(s: BizcommState, kind: SheetKind, y: number): void {
  const others = FACTION_IDS.filter((f) => f !== s.faction);
  s.sheets.push({
    id: s.nextId++,
    kind,
    title: s.titles[s.titleIdx++ % s.titles.length] as string,
    num: 100 + ((s.nextId * 97 + s.tick) % 318),
    faction: others[(s.nextId * 5 + s.tick) % others.length] as FactionId,
    x: LANE_X,
    y,
    slotY: y,
    w: SHEET.w,
    h: SHEET.h,
    held: false,
  });
}

function startClock(s: BizcommState): void {
  if (s.start >= 0) return;
  s.start = s.tick;
  s.lesson = false;
  s.lastSpawn = 0;
  s.emptySince = s.sheets.length ? -1 : 0;
  s.chair = 'read';
  // First look-up lands inside the warm-up, so it is free and teaches the rule.
  s.chairTicks = sec(s, 5); // first look-up (6-8.8 s) is mostly in the warm-up
}

/**
 * The next sheet: 0.5 s after the belt empties; while fewer than the belt's target (1, then 2 from
 * sheet 5, 3 from sheet 10) are on it, the next follows 1 s after the last, once the lane has room.
 */
function spawn(s: BizcommState): void {
  const c = clockTicks(s);
  if (s.sheets.length === 0) {
    if (s.emptySince < 0) s.emptySince = c;
  } else s.emptySince = -1;
  if (s.nextSpawn >= s.spawns.length) return;
  const sp = s.spawns[s.nextSpawn] as Spawn;
  if (s.sheets.length >= maxOnTable(s)) return;
  if (s.sheets.some((x) => x.slotY > SPAWN_Y - SHEET.h - LANE_GAP)) return;
  const ok = s.sheets.length === 0 ? c - s.emptySince >= sec(s, EMPTY_GAP_SECONDS) : c - s.lastSpawn >= sp.at;
  if (!ok) return;
  s.nextSpawn++;
  s.lastSpawn = c;
  s.emptySince = -1;
  addSheet(s, sp.kind, SPAWN_Y);
}

function chairStep(s: BizcommState, ctx: MinigameContext): void {
  if (--s.chairTicks > 0) return;
  if (s.chair === 'read') {
    s.chair = 'tell';
    s.chairTicks = sec(s, tellSeconds(s));
    ctx.fx('tell');
  } else if (s.chair === 'tell') {
    s.chair = 'look';
    s.chairTicks = sec(s, ctx.rng.range(2.0, 2.4)); // short looks: less hands-off waiting
    s.looks++;
    ctx.fx('look');
    // A drag in flight as the Chair looks up gets a short grace to land in the bin.
    if (heldSheet(s)) s.grace = sec(s, IN_FLIGHT_GRACE_SECONDS);
  } else {
    s.chair = 'read';
    // Gentle for the first 15 s, then the Chair reads for less time between look-ups.
    s.chairTicks = sec(s, clockTicks(s) < sec(s, 15) ? ctx.rng.range(4.5, 6) : ctx.rng.range(3.2, 4.5));
    ctx.fx('read');
  }
}

/** One slip on the shared counter (capped at 3; the round ends in step, never before 20 s). */
function slip(s: BizcommState): void {
  s.slips = Math.min(MAX_SLIPS, s.slips + 1);
}

/** Dragging while the Chair looks up: always answered. Free "Wait!" in the warm-up, else one slip. */
function seenSlip(s: BizcommState, sh: Sheet, ctx: MinigameContext): void {
  const at = { x: sh.x, y: sh.y - sh.h / 2 - 2, id: sh.id };
  if (s.lesson) {
    s.waits++;
    ctx.fx('refuse', { ...at, text: 'Hands off' });
    return;
  }
  if (inIntro(s) || inWarmup(s)) {
    s.waits++;
    ctx.fx('refuse', { ...at, text: 'Wait!' });
    return;
  }
  moment(s, ctx, 'caught');
  if (s.slips < MAX_SLIPS) {
    s.seen++;
    s.lastSlip = 'seen';
  }
  ctx.fx('seen', { ...at, text: 'Seen! Slip' });
  slip(s);
}

function returnSheet(s: BizcommState, sh: Sheet): void {
  sh.held = false;
  sh.x = LANE_X;
  sh.y = sh.slotY;
  s.held = null;
}

function reached(s: BizcommState, sh: Sheet, ctx: MinigameContext): void {
  // Counts stop at the third slip, so the result card adds up to the Slips counter.
  if (s.slips < MAX_SLIPS) {
    s.through++;
    s.lastSlip = 'missed';
  }
  ctx.fx('through', { x: sh.x, y: END_Y + 22 });
  slip(s);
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
  s.binned++;
  s.score += BIN_POINTS;
  s.firstBin = true;
  s.lastBinTick = s.tick;
  moment(s, ctx, 'tore-motion');
  ctx.fx('binned', { x: i.x, y: i.y });
  if (s.binned % 5 === 0) {
    s.eaten++;
    moment(s, ctx, 'ate-motion');
    ctx.fx('ate');
  }
  if (inIntro(s) && !s.lesson) beginLesson(s);
}

function finish(s: BizcommState, ctx: MinigameContext, why: 'clear' | 'slips' | 'time'): void {
  if (s.finished) return;
  s.finished = true;
  s.over = why;
  s.held = null;
  const lapsed = why === 'slips' || gradeOf(s) === 'lapsed';
  ctx.fx(lapsed ? 'lose' : 'win');
}
