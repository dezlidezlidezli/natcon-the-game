/**
 * M3 Dining hall rush: the pure sim.
 *
 * One verb: TAP one of three big answers. A question shows above the buttons: two in three are dish
 * orders (pick the one dish that fits the needs on your card), between them a generated change,
 * speakers-list or vote question. Right: you slip past the person ahead. Wrong: the right answer
 * and the reason are shown and you are bumped back one place.
 *
 * The queue moves on its own: while a question is up a quiet bar on the card drains, and when it
 * runs out someone from behind slips past you (one place back). It refills when you move forward
 * or are passed. It starts at 7 s and tightens to 5 s. Reach the bain-marie before the clock.
 */
import { STEP_HZ, roundTicks, type Grade, type MinigameContext, type MinigameResult, type MinigameSim, type HudState } from '../../sim/minigame';
import type { FactionId, MomentKey } from '../../sim/ids';
import { MINIGAMES } from '../../data/content/minigames';
import { EASY_PROC, ONE_NEEDS, PROC_KINDS, THREE_NEEDS, TWO_NEEDS, dishQuestion, procQuestion, type DiningKind, type DiningQuestion, type Need, type ProcKind } from './questions';

// ------------------------------------------------------------------ tuning

/** The clock: a careful round ends at the bain-marie in 35-45 s, a slow one runs out. */
export const ROUND_SECONDS = 60;
/** Someone slips past you after this long on one question: 4 s at first, shrinking to 2.8 s
 *  by 20 s in. The bar is full whenever a new question shows (and only then). */
export const SLIP_START = 4;
export const SLIP_END = 2.8;
export const SLIP_TIGHTEN_SECONDS = 20;
/** People ahead of you at the start, and behind you (so a bump is visible). */
export const START_AHEAD = 12;
export const BEHIND = 3;
/** At most this many people push in past you beyond your best place: then the queue behind holds
 * (play-test: idling let the count climb from 8 to 15 with no visible cause). */
export const PUSH_CAP = 3;
/** Never more than this many questions in a round. */
export const MAX_QUESTIONS = 20;
/** After a right answer: the tick shows briefly, then the next question is up (0.4 s). */
export const GOOD_GAP_TICKS = 24;
/** After a wrong answer: the red X, the green right answer and "It was ..." show for 1 s. */
export const BAD_GAP_TICKS = 60;
/** Pause at the bain-marie before the round ends (arrival animation). */
export const ARRIVE_TICKS = 70;
/** Pause after the last question when the bain-marie was not reached. */
export const OUT_TICKS = 40;
/** Seconds left on arrival that still count as a hot lunch. */
export const HOT_SECONDS = 15;
export const TRAYS = 8;
/** Points for reaching the bain-marie (plus 5 a second left). */
export const ARRIVE_BONUS = 300;
/**
 * Points come only from new places gained (0 places = 0 = lapsed, so mashing earns nothing).
 * Carried needs the bain-marie: the most without it is 440, the least with it is 600. Unanimous
 * needs a clean, quick round: six right in a row (740) and 32+ s left on the clock.
 */
export const THRESHOLDS: readonly [number, number, number] = [50, 600, 900];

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
/** Four stacked answers (later dish orders): 26 px tall = 46 CSS px even on a 320 px screen. */
export const BTN4_H = 26;
export const BTN4_GAP = 5;
export const LAYOUT = {
  buttons: [0, 1, 2].map((i): Rect => ({ x: 8, y: 288 - 6 - BTN_H - (2 - i) * (BTN_H + BTN_GAP), w: BTN_W, h: BTN_H })),
  buttons4: [0, 1, 2, 3].map((i): Rect => ({ x: 8, y: 288 - 6 - BTN4_H - (3 - i) * (BTN4_H + BTN4_GAP), w: BTN_W, h: BTN4_H })),
} as const;

/** The answer buttons for a question with `n` options (3 or 4). */
export const buttonsFor = (n: number): readonly Rect[] => (n === 4 ? LAYOUT.buttons4 : LAYOUT.buttons);

/** Which button a stage point hits (for `n` options), with a small forgiving margin, or -1. */
export function buttonAt(x: number, y: number, n = 3): number {
  const m = 2;
  return buttonsFor(n).findIndex((b) => x >= b.x - m && x < b.x + b.w + m && y >= b.y - m && y < b.y + b.h + m);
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

/** slip: you passed someone; bump: a wrong answer; passed: the queue moved on and someone passed you. */
export type LastKind = 'slip' | 'bump' | 'passed';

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
  /** Ticks a question has been up since you last moved (forward, or were passed). */
  wait: number;
  /** Times someone slipped past you because the bar ran out. */
  slips: number;
  /** Clock stretch (1, or more with extra time): the slip interval stretches with it. */
  pace: number;
  /** Tick the out phase started, or -1. */
  outAt: number;
  /** Last resolved answer (for the view's animation and popups). */
  last: { kind: LastKind; tick: number; picked: number; answer: number; passed: number; points: number; puzzle: string; prompt: string; options: string[]; why: string } | null;
  /** People who pushed in past you since you last moved forward (the view's "2 pushed in"). */
  pushed: number;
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

/** Ticks without progress before someone slips past you (7 s tightening to 5 s). */
export function slipTicks(s: Readonly<DiningState>): number {
  const k = Math.min(1, s.tick / (SLIP_TIGHTEN_SECONDS * STEP_HZ * s.pace));
  return Math.round((SLIP_START + (SLIP_END - SLIP_START) * k) * STEP_HZ * s.pace);
}

/** Mistakes that cost stars: wrong answers plus people who slipped past while you dithered. */
export const mistakes = (s: Readonly<DiningState>): number => s.wrong + s.slips;

/**
 * Stars come from the outcome, not points: 3 = reached the front with no wrong answer and nobody
 * slipping past; 2 = reached it with at most 2 mistakes; 1 = reached it; 0 = did not.
 */
export function starGrade(s: Readonly<DiningState>): Grade {
  if (s.arrivedAt < 0) return 'lapsed';
  const m = mistakes(s);
  return m === 0 ? 'unanimous' : m <= 2 ? 'carried' : 'amended';
}

/**
 * What the next star needs, in a few words that fit the result card at 320 px ("Next star" row):
 * the front for 1, at most two mistakes for 2, none for 3. Slow = the bar ran out on a question.
 */
export function nextStar(s: Readonly<DiningState>): string {
  if (s.arrivedAt < 0) return 'Reach the front';
  if (mistakes(s) > 2) return 'At most 2 wrong or slow';
  if (s.wrong > 0 && s.slips > 0) return 'No wrong or slow answers';
  return s.wrong > 0 ? 'No wrong answers' : 'Nobody slipping past';
}

/** Nobody more pushes in: PUSH_CAP places behind your best, or nobody left behind you. */
export const queueHolds = (s: Readonly<DiningState>): boolean => s.ahead >= Math.min(s.line.length - 1, s.bestAhead + PUSH_CAP);

/** How full the queue bar on the card is (1 = just refilled, 0 = someone slips past). */
export const slipBar = (s: Readonly<DiningState>): number => (queueHolds(s) ? 1 : Math.max(0, 1 - s.wait / slipTicks(s)));

/** Trays left on the bain-marie: they empty as the clock runs. */
export function traysLeft(s: Readonly<DiningState>): number {
  const left = Math.ceil((TRAYS * ticksLeft(s)) / Math.max(1, s.end));
  return s.arrivedAt >= 0 ? Math.max(1, left) : left;
}


function addMoment(s: DiningState, ctx: MinigameContext, slug: 'hot-lunch' | 'bumped-back' | 'exact-change'): void {
  const key: MomentKey = `dining:${slug}`;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

function deal(s: DiningState, ctx: MinigameContext): void {
  const p = s.deck[s.deckPos++ % s.deck.length] as DiningQuestion;
  const order = ctx.rng.shuffle(p.options.map((_o, k) => k));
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
  // a new question always starts with a full bar (play-test: one looked nearly drained at once,
  // because the wait carried over from the question before)
  s.wait = 0;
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
    s.pushed = 0;
    s.last = { kind: 'slip', tick: s.tick, picked, answer: p.answer, passed, points, puzzle: p.kind, prompt: p.prompt, options: p.options, why: '' };
    ctx.fx('good', { combo: s.combo, points });
    if (p.kind === 'change') addMoment(s, ctx, 'exact-change');
    if (s.ahead === 0) arrive(s, ctx);
    return;
  }
  s.gap = BAD_GAP_TICKS;
  s.combo = 0;
  s.wrong++;
  // A wrong answer costs the feedback second and the third star, not a place (forgiving: the
  // queue pressure is the bar; the person behind slips past only when it runs out).
  const passed = -1;
  s.last = { kind: 'bump', tick: s.tick, picked, answer: p.answer, passed, points: 0, puzzle: p.kind, prompt: p.prompt, options: p.options, why: p.why?.[picked] ?? '' };
  ctx.fx('bad', { why: p.kind });
}

/** The bar ran out: the next person behind slips past you. */
function slipPast(s: DiningState, ctx: MinigameContext): void {
  s.wait = 0;
  const p = s.puzzle;
  if (!p || queueHolds(s)) return;
  const passed = (s.line[s.ahead + 1] as Person).id;
  swap(s, s.ahead, s.ahead + 1);
  s.ahead++;
  s.slips++;
  s.bumps++;
  addMoment(s, ctx, 'bumped-back');
  s.combo = 0;
  s.pushed++;
  s.last = { kind: 'passed', tick: s.tick, picked: -1, answer: p.answer, passed, points: 0, puzzle: p.kind, prompt: p.prompt, options: p.options, why: '' };
  ctx.fx('passed', { n: s.pushed });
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

const KINDS: readonly PersonKind[] = ['left', 'unity', 'salt', 'grassroots', 'observer', 'media', 'liberal', 'delegate', 'delegate', 'secretariat'];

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
    // Two in three are dish orders (positions 0, 2, 3, 5, 6, ...): the first two need one thing
    // (obvious misses), later ones two things (one close miss), never the same card twice running.
    // Between them a generated procedure question, never the same type twice in a round where
    // avoidable; the first one (question two) is a gentle one.
    const deck: DiningQuestion[] = [];
    let procs: ProcKind[] = [];
    let lastNeeds = '';
    while (deck.length < MAX_QUESTIONS) {
      const i = deck.length;
      if (i % 3 !== 1) {
        let needs: Need[] = [];
        for (let k = 0; k < 4; k++) {
          // only the round's first question may need one thing; every later order needs two
          // from the sixth question, about half the cards state three needs
          needs = i < 2 ? [ctx.rng.pick(ONE_NEEDS)] : i >= 5 && ctx.rng.chance(0.5) ? [...ctx.rng.pick(THREE_NEEDS)] : [...ctx.rng.pick(TWO_NEEDS)];
          if (needs.join() !== lastNeeds) break;
        }
        lastNeeds = needs.join();
        // from the third question on, four options with two near misses
        deck.push(dishQuestion(ctx.rng, needs, `dish-${i}`, i >= 2));
        continue;
      }
      if (!procs.length) procs = ctx.rng.shuffle([...PROC_KINDS]);
      const j = i === 1 ? procs.findIndex((k) => EASY_PROC.includes(k)) : 0;
      const kind = procs.splice(Math.max(0, j), 1)[0] as ProcKind;
      deck.push(procQuestion(ctx.rng, kind, `${kind}-${i}`, i >= 2));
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
      wait: 0,
      slips: 0,
      pace: 1,
      outAt: -1,
      last: null,
      pushed: 0,
      arrivedAt: -1,
      secondsLeftOnArrival: 0,
      demo: true,
      touched: false,
      lowWarned: false,
      moments: [],
      quipRoll: ctx.rng.int(0, 999),
    };
    s.pace = s.end / roundTicks(ROUND_SECONDS, false);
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
        if (inp.t === 'down' && buttonAt(inp.x, inp.y, s.last?.options.length ?? 3) >= 0) ctx.fx('tap');
        continue;
      }
      const i = buttonAt(inp.x, inp.y, s.puzzle.options.length);
      if (i >= 0) answer(s, ctx, i);
      else ctx.fx('stray'); // a miss of every button: hint, no penalty
      if (s.phase !== 'play') break;
    }
    if (s.phase !== 'play') {
      s.tick++;
      return;
    }
    if (s.puzzle && s.tick > 0 && !queueHolds(s)) {
      s.wait++;
      if (s.wait >= slipTicks(s)) slipPast(s, ctx);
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
    const grade = starGrade(s);
    const copy = MINIGAMES.dining;
    const reached = s.arrivedAt >= 0;
    const hot = reached && s.secondsLeftOnArrival >= HOT_SECONDS;
    let pool: readonly string[];
    if (hot) pool = [copy.win[0], copy.win[1], copy.win[4], copy.win[5]];
    else if (reached) pool = [copy.win[3], copy.win[6]];
    else if (s.correct === 0 || s.outAt < 0) pool = [copy.lose[4], copy.lose[2]];
    else if (s.bumps + s.slips > 0) pool = [copy.lose[0], copy.lose[1], copy.lose[6]];
    else pool = [copy.lose[0], copy.lose[2], copy.lose[4]];
    const quip = pool[s.quipRoll % pool.length] as string;
    // A question the bar ran out on (someone slipped past) counts as a missed answer.
    const stats = [
      { label: 'Places gained', value: `${Math.max(0, START_AHEAD - s.bestAhead)} of ${START_AHEAD}` },
      { label: 'Right answers', value: `${s.correct} / ${s.correct + s.wrong + s.slips}` },
      grade === 'unanimous'
        ? { label: 'Reached the front', value: `${s.secondsLeftOnArrival} s left` }
        : { label: 'Next star', value: nextStar(s) },
    ];
    return { score, grade, quip, stats, moments: [...s.moments] };
  },
};
