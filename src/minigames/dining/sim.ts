/**
 * M3 Dining hall rush: the pure sim.
 *
 * One verb: TAP one of three big answers. A question shows above the buttons: every other one is a
 * dish order (pick the one dish that fits the needs on your card), between them change, queue and
 * vote questions. Right: you slip past the person ahead. Wrong: the right answer and the reason
 * are shown and you are bumped back one place (never behind the start). At most MAX_QUESTIONS
 * questions; reach the bain-marie to finish. The clock is only a backstop.
 */
import { STEP_HZ, gradeFor, roundTicks, type MinigameContext, type MinigameResult, type MinigameSim, type HudState } from '../../sim/minigame';
import type { FactionId, MomentKey } from '../../sim/ids';
import { MINIGAMES } from '../../data/content/minigames';
import { ONE_NEEDS, QUESTIONS, TWO_NEEDS, dishQuestion, type DiningKind, type DiningQuestion, type Need } from './questions';

// ------------------------------------------------------------------ tuning

/** Backstop clock only: a typical round ends at the bain-marie in 30-45 s. */
export const ROUND_SECONDS = 60;
/** People ahead of you at the start, and behind you (so a bump is visible). */
export const START_AHEAD = 6;
export const BEHIND = 3;
/** Never more than this many questions in a round. */
export const MAX_QUESTIONS = 10;
/** After a right answer: the tick shows briefly, then the next question is up (0.25 s). */
export const GOOD_GAP_TICKS = 15;
/** After a wrong answer: the red X, the green right answer and "It was ..." show for 1 s. */
export const BAD_GAP_TICKS = 60;
/** Pause at the bain-marie before the round ends (arrival animation). */
export const ARRIVE_TICKS = 70;
/** Pause after the last question when the bain-marie was not reached. */
export const OUT_TICKS = 40;
/** Seconds left on arrival that still count as a hot lunch. */
export const HOT_SECONDS = 20;
export const TRAYS = 8;
/** Points for reaching the bain-marie (plus 5 a second left). */
export const ARRIVE_BONUS = 300;
/**
 * Points come only from places gained (0 places = 0 = lapsed, so mashing earns nothing). Carried
 * needs the bain-marie: the most without it is 350 (five places), the least with it is 600.
 * Unanimous needs a clean, quick round: six right in a row (740) and 35+ s left on the clock.
 */
export const THRESHOLDS: readonly [number, number, number] = [50, 600, 915];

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
  kind: DiningKind;
  prompt: string;
  options: string[];
  answer: number;
  t0: number;
  /** Dish questions: the needs on the card, and why each option fails ('' for the right one). */
  needs?: Need[];
  why?: string[];
}

export type LastKind = 'slip' | 'bump';

export interface DiningState {
  tick: number;
  end: number;
  /** play -> arrive (reached the bain-marie) or out (questions used up) -> done. */
  phase: 'play' | 'arrive' | 'out' | 'done';
  faction: FactionId;
  /** Front first: line[0] is at the bain-marie. The player (id 0) is at index `ahead`. */
  line: Person[];
  ahead: number;
  /** Fewest people ever ahead this round (only new ground scores). */
  bestAhead: number;
  puzzle: Puzzle | null;
  /** The round's questions in order (dish questions are generated per round). */
  deck: DiningQuestion[];
  deckPos: number;
  puzzlesDealt: number;
  /** Ticks until the next puzzle is dealt. */
  gap: number;
  score: number;
  combo: number;
  bestCombo: number;
  correct: number;
  wrong: number;
  bumps: number;
  /** Tick the out phase started, or -1. */
  outAt: number;
  /** Last resolved answer (for the view's animation and popups). */
  last: { kind: LastKind; tick: number; picked: number; answer: number; passed: number; points: number; puzzle: string; options: string[]; why: string } | null;
  /** Ticks when arriving at the bain-marie, or -1. */
  arrivedAt: number;
  secondsLeftOnArrival: number;
  /** True until the first touch of any kind: the view shows the ghost hand on question one only. */
  demo: boolean;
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

/** Trays left on the bain-marie: one question's worth goes with every answer. */
export function traysLeft(s: Readonly<DiningState>): number {
  const left = Math.ceil((TRAYS * Math.max(0, MAX_QUESTIONS - s.correct - s.wrong)) / MAX_QUESTIONS);
  return s.arrivedAt >= 0 ? Math.max(1, left) : left;
}

const PUZZLES = QUESTIONS;

function addMoment(s: DiningState, ctx: MinigameContext, slug: 'hot-lunch' | 'bumped-back' | 'exact-change'): void {
  const key: MomentKey = `dining:${slug}`;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

function deal(s: DiningState, ctx: MinigameContext): void {
  const p = s.deck[s.deckPos++ % s.deck.length] as DiningQuestion;
  const order = ctx.rng.shuffle([0, 1, 2]);
  s.puzzle = {
    id: p.id,
    kind: p.kind,
    prompt: p.prompt,
    options: order.map((k) => p.options[k] as string),
    answer: order.indexOf(p.answer),
    t0: s.tick,
  };
  if (p.needs && p.why) {
    s.puzzle.needs = [...p.needs];
    s.puzzle.why = order.map((k) => p.why![k] as string);
  }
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
  if (picked === p.answer) {
    s.gap = GOOD_GAP_TICKS;
    s.combo++;
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    s.correct++;
    const passed = s.line[s.ahead - 1]?.id ?? -1;
    swap(s, s.ahead - 1, s.ahead);
    s.ahead--;
    // Only new ground scores, and it scores at once.
    let points = 0;
    if (s.ahead < s.bestAhead) {
      s.bestAhead = s.ahead;
      points = 50 + 10 * Math.min(s.combo - 1, 4);
      s.score += points;
    }
    s.last = { kind: 'slip', tick: s.tick, picked, answer: p.answer, passed, points, puzzle: p.kind, options: p.options, why: '' };
    ctx.fx('good', { combo: s.combo, points });
    if (p.kind === 'change') addMoment(s, ctx, 'exact-change');
    if (s.ahead === 0) arrive(s, ctx);
    return;
  }
  s.gap = BAD_GAP_TICKS;
  s.combo = 0;
  s.wrong++;
  let passed = -1;
  // Bumped back one place, but never behind where you started: the queue always reads 5 at most.
  if (s.ahead < START_AHEAD && s.ahead < s.line.length - 1) {
    passed = (s.line[s.ahead + 1] as Person).id;
    swap(s, s.ahead, s.ahead + 1);
    s.ahead++;
    s.bumps++;
    addMoment(s, ctx, 'bumped-back');
  }
  s.last = { kind: 'bump', tick: s.tick, picked, answer: p.answer, passed, points: 0, puzzle: p.kind, options: p.options, why: p.why?.[picked] ?? '' };
  ctx.fx('bad', { why: p.kind });
}

function arrive(s: DiningState, ctx: MinigameContext): void {
  s.phase = 'arrive';
  s.arrivedAt = s.tick;
  const secs = Math.floor(ticksLeft(s) / STEP_HZ);
  s.secondsLeftOnArrival = secs;
  s.score += ARRIVE_BONUS + 5 * secs;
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
    // Every other delegate is a dish order: the first ones need one thing (obvious misses), later
    // ones two things (one close miss). Between them: change, queue and vote questions, never two
    // of a kind in a row, at most one maths question in any three, nothing hard in the first two.
    const pool = ctx.rng.shuffle([...PUZZLES]);
    const deck: DiningQuestion[] = [];
    while (deck.length < MAX_QUESTIONS) {
      const prev = deck.slice(-2);
      if (deck[deck.length - 1]?.kind !== 'dish') {
        const needs: Need[] = deck.length < 3 ? [ctx.rng.pick(ONE_NEEDS)] : [...ctx.rng.pick(TWO_NEEDS)];
        deck.push(dishQuestion(ctx.rng, needs, `dish-${deck.length}`));
        continue;
      }
      const simple = (q: DiningQuestion): boolean => !(q.hard && deck.length < 2);
      let i = pool.findIndex((q) => simple(q) && !(q.maths && prev.some((r) => r.maths)));
      if (i < 0) i = pool.findIndex(simple);
      deck.push(pool.splice(i, 1)[0] as DiningQuestion);
    }
    const s: DiningState = {
      tick: 0,
      end: roundTicks(ROUND_SECONDS, ctx.extraTime),
      phase: 'play',
      faction: ctx.faction,
      line,
      ahead: START_AHEAD,
      bestAhead: START_AHEAD,
      puzzle: null,
      deck,
      deckPos: 0,
      puzzlesDealt: 0,
      gap: 0,
      score: 0,
      combo: 0,
      bestCombo: 0,
      correct: 0,
      wrong: 0,
      bumps: 0,
      outAt: -1,
      last: null,
      arrivedAt: -1,
      secondsLeftOnArrival: 0,
      demo: true,
      touched: false,
      lowWarned: false,
      moments: [],
      quipRoll: ctx.rng.int(0, 999),
    };
    // The first question is up the moment the round starts: never a blank button.
    deal(s, ctx);
    return s;
  },

  step(s, inputs, ctx) {
    if (s.phase === 'done') return;
    if (s.phase === 'arrive' || s.phase === 'out') {
      s.tick++;
      if (s.phase === 'arrive' && s.tick - s.arrivedAt >= ARRIVE_TICKS) s.phase = 'done';
      if (s.phase === 'out' && s.tick - s.outAt >= OUT_TICKS) s.phase = 'done';
      return;
    }
    if (s.tick === 20) ctx.fx('flavour');
    for (const inp of inputs) {
      s.touched = true;
      s.demo = false;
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
      if (s.gap <= 0) {
        if (s.puzzlesDealt >= MAX_QUESTIONS) {
          s.phase = 'out';
          s.outAt = s.tick;
          ctx.fx('lose', { why: 'trays' });
          s.tick++;
          return;
        }
        deal(s, ctx);
      }
    }
    s.tick++;
    if (!s.lowWarned && traysLeft(s) <= 2) {
      s.lowWarned = true;
      ctx.fx('low');
    }
    if (s.tick >= s.end) {
      s.phase = 'done';
      s.puzzle = null;
      ctx.fx('lose', { why: 'clock' });
    }
  },

  hud(): HudState {
    return {
      // No clock and no meter on screen: the only counter is "N people ahead" in the stage.
      timeLeft: null,
      score: null,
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
    else if (reached) pool = [copy.win[3], copy.win[6]];
    else if (s.correct === 0 || s.outAt < 0) pool = [copy.lose[4], copy.lose[2]];
    else if (s.bumps > 0) pool = [copy.lose[0], copy.lose[1], copy.lose[6]];
    else pool = [copy.lose[0], copy.lose[2], copy.lose[4]];
    const quip = pool[s.quipRoll % pool.length] as string;
    const stats = [
      { label: 'Places gained', value: String(Math.max(0, START_AHEAD - s.bestAhead)) },
      { label: 'Right answers', value: `${s.correct} / ${s.correct + s.wrong}` },
      { label: reached ? 'Lunch' : 'Still ahead', value: reached ? (hot ? 'Hot' : 'Lukewarm') : String(s.ahead) },
    ];
    return { score, grade, quip, stats, moments: [...s.moments] };
  },
};
