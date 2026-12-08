/**
 * M3 Dining hall rush: the pure sim.
 *
 * One verb: TAP one of three big answers. A micro-puzzle pops over the person ahead in the lunch
 * queue (lanyard colour, vending change, dietary tray, finish the chant). Right: you slip past
 * them. Wrong: you are bumped back one place (no per-puzzle timer; the trays are the clock). Reach the bain-marie before the trays
 * run out (the round clock). Idle rounds lapse.
 */
import { STEP_HZ, gradeFor, roundTicks, type MinigameContext, type MinigameResult, type MinigameSim, type HudState } from '../../sim/minigame';
import type { FactionId, MomentKey } from '../../sim/ids';
import { DINING_PUZZLES, MINIGAMES, type DiningPuzzleKind } from '../../data/content/minigames';

// ------------------------------------------------------------------ tuning

export const ROUND_SECONDS = 75;
/** People ahead of you at the start, and behind you (so a bump is visible). */
export const START_AHEAD = 10;
export const BEHIND = 3;
/** The first puzzles are easy lanyard colour matches. */
export const EASY_COUNT = 2;
/** Beat between an answer and the next puzzle (slip / bump animation). */
export const GAP_TICKS = 50;
export const FIRST_GAP_TICKS = 60;
/** Pause at the bain-marie before the round ends (arrival animation). */
export const ARRIVE_TICKS = 70;
/** Seconds left on arrival that still count as a hot lunch. */
export const HOT_SECONDS = 25;
export const TRAYS = 8;
/** Carried needs the bain-marie: the most you can score without reaching it is 690. */
export const THRESHOLDS: readonly [number, number, number] = [150, 700, 1050];

/** Never offered (owner ruling: nothing about juice). */
const EXCLUDED = new Set<string>(['chg-4']);

// ------------------------------------------------------------------ layout (stage px)

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const BTN_W = 164;
export const BTN_H = 28;
export const BTN_GAP = 6;
export const LAYOUT = {
  buttons: [0, 1, 2].map((i): Rect => ({ x: 8, y: 288 - 6 - BTN_H - (2 - i) * (BTN_H + BTN_GAP), w: BTN_W, h: BTN_H })),
} as const;

/** Which button (0..2) a stage point hits, with a small forgiving margin, or -1. */
export function buttonAt(x: number, y: number): number {
  const m = 3;
  return LAYOUT.buttons.findIndex((b) => x >= b.x - m && x < b.x + b.w + m && y >= b.y - m && y < b.y + b.h + m);
}

// ------------------------------------------------------------------ state

export type PersonKind = FactionId | 'delegate' | 'secretariat';

export interface Person {
  /** 0 is the player. */
  id: number;
  kind: PersonKind;
  seed: number;
}

export interface Puzzle {
  id: string;
  kind: DiningPuzzleKind;
  prompt: string;
  options: string[];
  answer: number;
  t0: number;
}

export type LastKind = 'slip' | 'bump' | 'slow';

export interface DiningState {
  tick: number;
  end: number;
  phase: 'play' | 'arrive' | 'done';
  faction: FactionId;
  /** Front first: line[0] is at the bain-marie. The player (id 0) is at index `ahead`. */
  line: Person[];
  ahead: number;
  /** Fewest people ever ahead this round (only new ground scores). */
  bestAhead: number;
  puzzle: Puzzle | null;
  /** Index of the next puzzle in `deck`. */
  deck: string[];
  deckPos: number;
  puzzlesDealt: number;
  /** Ticks until the next puzzle is dealt. */
  gap: number;
  score: number;
  combo: number;
  bestCombo: number;
  correct: number;
  wrong: number;
  slow: number;
  bumps: number;
  /** Last resolved answer (for the view's animation and popups). */
  last: { kind: LastKind; tick: number; picked: number; answer: number; passed: number; points: number; puzzle: string; options: string[] } | null;
  /** Ticks when arriving at the bain-marie, or -1. */
  arrivedAt: number;
  secondsLeftOnArrival: number;
  /** True until the first right answer: the view shows the ghost-hand demo. */
  demo: boolean;
  /** True after the first touch of any kind (the ghost hand then waits for 5 s stuck). */
  touched: boolean;
  lowWarned: boolean;
  moments: MomentKey[];
  /** Pre-rolled quip picks (result must be pure from state). */
  quipRoll: number;
}

/** A finger touching down at a stage point (answers fire on touch-down for instant feedback). */
export type DiningInput = { t: 'down'; x: number; y: number };

// ------------------------------------------------------------------ helpers

export const ticksLeft = (s: Readonly<DiningState>): number => Math.max(0, s.end - s.tick);

/** Trays left on the bain-marie: they empty as the clock runs. */
export function traysLeft(s: Readonly<DiningState>): number {
  if (s.arrivedAt >= 0) return Math.max(1, Math.ceil((TRAYS * Math.max(0, s.end - s.arrivedAt)) / s.end));
  return Math.ceil((TRAYS * ticksLeft(s)) / s.end);
}

const PUZZLES = (DINING_PUZZLES as readonly { id: string; kind: DiningPuzzleKind; prompt: string; options: readonly string[]; answer: number }[]).filter(
  (p) => !EXCLUDED.has(p.id),
);
const byId = new Map(PUZZLES.map((p) => [p.id, p]));

function addMoment(s: DiningState, ctx: MinigameContext, slug: 'hot-lunch' | 'bumped-back' | 'exact-change'): void {
  const key: MomentKey = `dining:${slug}`;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

function deal(s: DiningState, ctx: MinigameContext): void {
  if (s.deckPos >= s.deck.length) {
    s.deck = ctx.rng.shuffle(PUZZLES.map((p) => p.id));
    s.deckPos = 0;
  }
  const p = byId.get(s.deck[s.deckPos++] as string)!;
  const order = ctx.rng.shuffle([0, 1, 2]);
  s.puzzle = {
    id: p.id,
    kind: p.kind,
    prompt: p.prompt,
    options: order.map((k) => p.options[k] as string),
    answer: order.indexOf(p.answer),
    t0: s.tick,
  };
  s.puzzlesDealt++;
  ctx.fx('deal', { kind: p.kind });
}

function swap(s: DiningState, a: number, b: number): void {
  const t = s.line[a] as Person;
  s.line[a] = s.line[b] as Person;
  s.line[b] = t;
}

function answer(s: DiningState, ctx: MinigameContext, picked: number): void {
  const p = s.puzzle;
  if (!p) return;
  s.puzzle = null;
  s.gap = GAP_TICKS;
  if (picked === p.answer) {
    s.combo++;
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    s.correct++;
    s.demo = false;
    const passed = s.line[s.ahead - 1]?.id ?? -1;
    swap(s, s.ahead - 1, s.ahead);
    s.ahead--;
    // Only new ground scores: regaining a place you were bumped from earns nothing, so mashing
    // (two wrong in three) never pays.
    let points = 0;
    if (s.ahead < s.bestAhead) {
      s.bestAhead = s.ahead;
      points = 40 + 10 * Math.min(s.combo - 1, 6);
      s.score += points;
    }
    s.last = { kind: 'slip', tick: s.tick, picked, answer: p.answer, passed, points, puzzle: p.kind, options: p.options };
    ctx.fx('good', { combo: s.combo, points });
    if (p.kind === 'change') addMoment(s, ctx, 'exact-change');
    if (s.ahead === 0) arrive(s, ctx);
    return;
  }
  s.combo = 0;
  const slow = picked < 0;
  if (slow) s.slow++;
  else s.wrong++;
  let passed = -1;
  if (s.ahead < s.line.length - 1) {
    passed = (s.line[s.ahead + 1] as Person).id;
    swap(s, s.ahead, s.ahead + 1);
    s.ahead++;
    s.bumps++;
    addMoment(s, ctx, 'bumped-back');
  }
  s.last = { kind: slow ? 'slow' : 'bump', tick: s.tick, picked, answer: p.answer, passed, points: 0, puzzle: p.kind, options: p.options };
  ctx.fx('bad', { why: slow ? 'slow' : p.kind });
}

function arrive(s: DiningState, ctx: MinigameContext): void {
  s.phase = 'arrive';
  s.arrivedAt = s.tick;
  const secs = Math.floor(ticksLeft(s) / STEP_HZ);
  s.secondsLeftOnArrival = secs;
  s.score += 150 + 6 * secs;
  if (secs >= HOT_SECONDS) addMoment(s, ctx, 'hot-lunch');
  ctx.fx('win', { secs });
}

const KINDS: readonly PersonKind[] = ['left', 'unity', 'salt', 'grassroots', 'regional', 'observer', 'media', 'liberal', 'delegate', 'delegate', 'secretariat'];

// ------------------------------------------------------------------ the sim

export const diningSim: MinigameSim<DiningState, DiningInput> = {
  init(ctx) {
    const rng = ctx.rng.fork('line');
    const line: Person[] = [];
    let prev: PersonKind | null = null;
    for (let i = 0; i < START_AHEAD + BEHIND; i++) {
      let k = rng.pick(KINDS);
      if (k === prev) k = rng.pick(KINDS);
      prev = k;
      line.push({ id: i + 1, kind: k, seed: rng.int(1, 99999) });
    }
    line.splice(START_AHEAD, 0, { id: 0, kind: ctx.faction, seed: 0 });
    // Easy openers (the first 10 s): two lanyard colour matches.
    const easy = PUZZLES.filter((p) => p.kind === 'lanyard' && p.prompt.startsWith('Match')).map((p) => p.id);
    const openers = ctx.rng.shuffle(easy).slice(0, EASY_COUNT);
    const rest = ctx.rng.shuffle(PUZZLES.map((p) => p.id).filter((id) => !openers.includes(id)));
    return {
      tick: 0,
      end: roundTicks(ROUND_SECONDS, ctx.extraTime),
      phase: 'play',
      faction: ctx.faction,
      line,
      ahead: START_AHEAD,
      bestAhead: START_AHEAD,
      puzzle: null,
      deck: [...openers, ...rest],
      deckPos: 0,
      puzzlesDealt: 0,
      gap: FIRST_GAP_TICKS,
      score: 0,
      combo: 0,
      bestCombo: 0,
      correct: 0,
      wrong: 0,
      slow: 0,
      bumps: 0,
      last: null,
      arrivedAt: -1,
      secondsLeftOnArrival: 0,
      demo: true,
      touched: false,
      lowWarned: false,
      moments: [],
      quipRoll: ctx.rng.int(0, 999),
    };
  },

  step(s, inputs, ctx) {
    if (s.phase === 'done') return;
    if (s.phase === 'arrive') {
      s.tick++;
      if (s.tick - s.arrivedAt >= ARRIVE_TICKS) s.phase = 'done';
      return;
    }
    if (s.tick === 20) ctx.fx('flavour');
    for (const inp of inputs) {
      s.touched = true;
      if (!s.puzzle) {
        if (inp.t === 'down' && buttonAt(inp.x, inp.y) >= 0) ctx.fx('tap');
        continue;
      }
      const i = buttonAt(inp.x, inp.y);
      if (i >= 0 && i <= 2) answer(s, ctx, i);
      else ctx.fx('stray'); // a miss of every button: hint, no penalty
      if (s.phase !== 'play') break;
    }
    if (s.phase !== 'play') {
      s.tick++;
      return;
    }
    if (!s.puzzle) {
      if (s.gap > 0) s.gap--;
      if (s.gap <= 0) deal(s, ctx);
    }
    s.tick++;
    if (!s.lowWarned && ticksLeft(s) <= s.end / 4) {
      s.lowWarned = true;
      ctx.fx('low');
    }
    if (s.tick >= s.end) {
      s.phase = 'done';
      s.puzzle = null;
      ctx.fx('lose');
    }
  },

  hud(s): HudState {
    return {
      timeLeft: (s.arrivedAt >= 0 ? Math.max(0, s.end - s.arrivedAt) : ticksLeft(s)) / STEP_HZ,
      score: s.score,
      meter: { label: 'TRAYS', value: traysLeft(s) / TRAYS, tone: traysLeft(s) <= 2 ? 'bad' : 'neutral' },
    };
  },

  done: (s) => s.phase === 'done',

  result(s): MinigameResult {
    const score = Math.max(0, Math.round(s.score));
    const grade = gradeFor(score, THRESHOLDS);
    const copy = MINIGAMES.dining;
    const reached = s.arrivedAt >= 0;
    const hot = reached && s.secondsLeftOnArrival >= HOT_SECONDS;
    let pool: readonly string[];
    if (hot) pool = [copy.win[0], copy.win[1], copy.win[4], copy.win[5]];
    else if (reached) pool = [copy.win[3], copy.win[6], copy.lose[7]];
    else if (s.correct === 0) pool = [copy.lose[4], copy.lose[2]];
    else if (s.bumps > 0) pool = [copy.lose[0], copy.lose[1], copy.lose[6]];
    else pool = [copy.lose[0], copy.lose[2], copy.lose[4]];
    const quip = pool[s.quipRoll % pool.length] as string;
    const stats = [
      { label: 'Places gained', value: String(Math.max(0, START_AHEAD - s.bestAhead)) },
      { label: 'Right in a row', value: String(s.bestCombo) },
      { label: reached ? 'Lunch' : 'Still ahead', value: reached ? (hot ? 'Hot' : 'Lukewarm') : String(s.ahead) },
    ];
    return { score, grade, quip, stats, moments: [...s.moments] };
  },
};
