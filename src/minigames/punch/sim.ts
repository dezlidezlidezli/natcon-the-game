/**
 * M6 Mix the punch: pure deterministic sim. No DOM, no three.js.
 *
 * One verb, one stage per cup: HOLD to pour, LET GO in the shaded band around the line. Each
 * release is judged at once ("Spot on!" / "Good pour" / "A bit more next time" / "A bit less next
 * time") and a good one ticks the counter on that same step. The next cup is ready 0.6 s later
 * (a press made during the swap is kept and pours the moment it is ready). A spill costs that cup
 * only; the round always runs to six cups (or the backstop clock). Six
 * cups. The fill is strictly linear in sim ticks and slow (a full cup takes 4 s on the first cups,
 * a little quicker later), so a phone that stutters still pours the same. No hazards: calm, one verb.
 * Coordinates are stage pixels (STAGE_W x STAGE_H, origin top-left).
 */
import type { FactionId, MomentKey } from '../../sim/ids';
import {
  STEP_HZ,
  gradeFor,
  roundTicks,
  type DepositDock,
  type Grade,
  type HudState,
  type MinigameContext,
  type MinigameResult,
  type MinigameSim,
} from '../../sim/minigame';
import { MINIGAMES } from '../../data/content/minigames';

// ---------------------------------------------------------------- inputs

/** The view forwards finger down / up; position does not matter (hold anywhere). */
export type PunchInput = { t: 'down' } | { t: 'up' } | { t: 'cancel' };

// ---------------------------------------------------------------- tuning

export const ROUND_SECONDS = 60;
/** Cups to pour. The counter, the grade and the result all use this one number. */
export const CUPS = 6;
/** The cup's inside, stage px; the brim is at BRIM. */
export const BRIM = 100;
/** Line heights (px above the cup floor, 45%..80% of the cup) for cups 2..6; cup 1 is the demo cup. */
const LINES = [48, 55, 62, 70, 78, 52, 66] as const;
export const FIRST_LINE = 60;
/** Pour speed on the first cups, px per tick-second: a full cup takes 4 s. Strictly linear. */
export const RATE = BRIM / 4;
/** Pour speed per cup (index = cups served): the first two stay gentle, then a little quicker
 *  (3.3 s, then 2.9 s for a full cup). */
export const RATES = [RATE, RATE, 30, 30, 35, 35] as const;
/** Half-width of the good band (px either side of the line, 10% of the cup: 0.33 s of pour on
 *  cups 3-4, 0.29 s on cups 5-6); double on the first EASY_CUPS cups (0.96 s). */
export const TOL = 10;
export const EASY_CUPS = 2;
/** A release with less than this poured is a stray tap: ignored (the cup is not used up). */
export const MIN_POUR = 6;
/** The inner third of the band is "Spot on!" (still just one good cup). */
export const SPOT_ON = 1 / 3;
/** Cup stages, ticks. The whole swap (sachet + out + in) is 36 ticks = 0.6 s. */
export const T_IN = 10;
/** After a release the cup stays still this long (verdict, line and band visible). */
export const T_SACHET = 16;
export const T_OUT = 10;
export const SWAP_TICKS = T_SACHET + T_OUT + T_IN;
export const T_SPILL = 72;
/** How long the verdict chip stays up (1 s: it carries on to the new cup until you pour). */
export const VERDICT_TICKS = 60;
/** The score is good cups times this: score, counter, stars and grade all come from good cups. */
export const PER_CUP = 100;
/** Stars from good cups: 0-2 none, 3-4 one, 5 two, all 6 three. */
export const GOALS = { amended: 3, carried: 5, unanimous: CUPS } as const;
/** Ghost-hand demo: until the first touch, and again after GHOST_AFTER s without a good pour. */
export const GHOST_AFTER = 5;

// ---------------------------------------------------------------- state

export type CupPhase = 'in' | 'pour' | 'sachet' | 'out' | 'spill';
export type Verdict = 'good' | 'perfect' | 'much' | 'little' | 'spill';
/** How each poured cup went, in order (the view's six pips). */
export type CupOutcome = 'good' | 'missed' | 'spilled';
export const isGoodVerdict = (v: Verdict | null): boolean => v === 'good' || v === 'perfect';

export interface PunchState {
  faction: FactionId;
  tick: number;
  end: number;
  over: 'none' | 'midnight' | 'done';
  lines: number[];
  served: number;
  goodCups: number;
  score: number;
  perfects: number;
  spills: number;
  /** One entry per judged cup, in order: the counter's pips fill from this. */
  outcomes: CupOutcome[];
  /** `line` is frozen where it was when the cup was judged, so the line stays put through the verdict. */
  cup: { phase: CupPhase; phaseTick: number; level: number; good: boolean; line: number | null };
  holding: boolean;
  /** Set after a spill: lift your finger before the next pour. */
  needRelease: boolean;
  touched: boolean;
  lastGood: number;
  /** Last verdict and when it was given (the view shows one big chip at the cup). */
  verdict: Verdict | null;
  verdictTick: number;
  quipRoll: number;
  moments: MomentKey[];
}

// ---------------------------------------------------------------- helpers

const COPY = MINIGAMES.punch;

export const isFirstCup = (s: Readonly<PunchState>): boolean => s.served === 0;
/** The cup in front of you is the last of the round (the view says "Last cup" quietly). */
export const isLastCup = (s: Readonly<PunchState>): boolean => s.served === CUPS - 1 && s.over === 'none';
/** The line to stop on, px above the cup floor. It never moves. */
export function targetLine(s: Readonly<PunchState>): number {
  return s.cup.line ?? (s.lines[Math.min(s.served, CUPS - 1)] as number);
}
/** Half-width of the good band for this cup: exactly what counts. */
export const tolerance = (s: Readonly<PunchState>): number => (s.served < EASY_CUPS ? TOL * 2 : TOL);
/** Pour speed for this cup, px per second. */
export const rateFor = (s: Readonly<PunchState>): number => RATES[Math.min(s.served, CUPS - 1)] as number;
export const ticksLeft = (s: Readonly<PunchState>): number => Math.max(0, s.end - s.tick);
export const pouring = (s: Readonly<PunchState>): boolean => s.holding && !s.needRelease && s.cup.phase === 'pour' && s.over === 'none';
export const ghostDue = (s: Readonly<PunchState>): boolean =>
  (!s.touched || s.tick - s.lastGood > GHOST_AFTER * STEP_HZ) && s.cup.phase === 'pour' && !s.holding && s.over === 'none';
/** The verdict chip is showing. */
export const verdictOn = (s: Readonly<PunchState>): boolean =>
  s.verdict !== null && s.tick - s.verdictTick < VERDICT_TICKS && !(s.cup.phase === 'pour' && s.cup.level > 0);
/** The cup is in place and pours on a press (the view lights its band). */
export const cupReady = (s: Readonly<PunchState>): boolean => s.cup.phase === 'pour' && !s.needRelease;
/** Stars from good cups (0..3), the same bands as the grade. */
export const starsFor = (good: number): number => (good >= GOALS.unanimous ? 3 : good >= GOALS.carried ? 2 : good >= GOALS.amended ? 1 : 0);

/** The wall clock, 11:45pm to midnight across the round. */
export function clockLabel(s: Readonly<PunchState>): string {
  const mins = Math.min(15, Math.floor((s.tick / s.end) * 15));
  return mins >= 15 ? '12:00am' : `11:${45 + mins}pm`;
}

function moment(s: PunchState, ctx: MinigameContext, slug: string): void {
  const key = `punch:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

function setCup(s: PunchState, phase: CupPhase): void {
  s.cup.phase = phase;
  s.cup.phaseTick = 0;
}

function verdict(s: PunchState, v: Verdict): void {
  s.verdict = v;
  s.verdictTick = s.tick;
}

// ---------------------------------------------------------------- set-up

export function initPunch(ctx: MinigameContext): PunchState {
  const rng = ctx.rng;
  const lines = [FIRST_LINE, ...rng.shuffle(LINES).slice(0, CUPS - 1)];
  return {
    faction: ctx.faction,
    tick: 0,
    end: roundTicks(ROUND_SECONDS, ctx.extraTime),
    over: 'none',
    lines,
    served: 0,
    goodCups: 0,
    score: 0,
    perfects: 0,
    spills: 0,
    outcomes: [],
    cup: { phase: 'pour', phaseTick: 0, level: 0, good: false, line: null },
    holding: false,
    needRelease: false,
    touched: false,
    lastGood: 0,
    verdict: null,
    verdictTick: 0,
    quipRoll: rng.int(0, 999),
    moments: [],
  };
}

// ---------------------------------------------------------------- step

/** Judge the pour the moment the finger lifts; a good one counts right now. */
function judge(s: PunchState, ctx: MinigameContext): void {
  const target = targetLine(s);
  s.cup.line = target;
  const err = s.cup.level - target;
  if (Math.abs(err) <= tolerance(s)) {
    const perfect = Math.abs(err) <= tolerance(s) * SPOT_ON;
    s.cup.good = true;
    s.goodCups++;
    s.score = s.goodCups * PER_CUP;
    if (perfect) s.perfects++;
    if (Math.abs(err) <= 1) moment(s, ctx, 'perfect-cup');
    s.lastGood = s.tick;
    verdict(s, perfect ? 'perfect' : 'good');
    s.outcomes.push('good');
    ctx.fx('good', { err, line: target });
    ctx.fx('score', { good: s.goodCups });
  } else {
    verdict(s, err > 0 ? 'much' : 'little');
    s.outcomes.push('missed');
    ctx.fx('bad', { mark: err > 0 ? 'much' : 'little' });
  }
  setCup(s, 'sachet');
}

function spill(s: PunchState, ctx: MinigameContext): void {
  s.spills++;
  s.cup.line = targetLine(s);
  s.needRelease = true;
  s.cup.level = BRIM;
  setCup(s, 'spill');
  verdict(s, 'spill');
  s.outcomes.push('spilled');
  ctx.fx('bad', { mark: 'spill' });
}

function finish(s: PunchState, ctx: MinigameContext, why: PunchState['over']): void {
  if (s.over !== 'none') return;
  s.over = why;
  s.holding = false;
  ctx.fx(s.goodCups >= GOALS.carried ? 'win' : 'lose');
}

function handle(s: PunchState, i: PunchInput, ctx: MinigameContext): void {
  if (i.t === 'cancel') {
    // Pause (or the app going away) mid-hold: stop pouring, judge nothing, keep the cup as it is.
    s.holding = false;
    s.needRelease = false;
    return;
  }
  if (i.t === 'down') {
    if (s.holding) return;
    s.holding = true;
    s.touched = true;
    if (s.tick < s.end / 15) moment(s, ctx, 'punch-1145');
    if (s.cup.phase === 'pour' && !s.needRelease) ctx.fx('pour');
    return;
  }
  if (!s.holding) return;
  s.holding = false;
  const wasPouring = !s.needRelease && s.cup.phase === 'pour';
  s.needRelease = false;
  // Lifting during the cup swap, or after a stray tap, is silently ignored.
  if (wasPouring && s.cup.level >= MIN_POUR) judge(s, ctx);
}

export const punchSim: MinigameSim<PunchState, PunchInput> = {
  init: initPunch,

  step(s, inputs, ctx) {
    if (s.over !== 'none') return;
    // Inputs first: a release stops the pour on this very step (no overshoot).
    for (const i of inputs) handle(s, i, ctx);
    s.tick++;

    const c = s.cup;
    c.phaseTick++;
    if (c.phase === 'in' && c.phaseTick >= T_IN) setCup(s, 'pour');
    else if (c.phase === 'pour' && pouring(s)) {
      c.level += rateFor(s) / STEP_HZ;
      if (c.level >= BRIM) spill(s, ctx);
    } else if (c.phase === 'sachet' && c.phaseTick >= T_SACHET) setCup(s, 'out');
    else if ((c.phase === 'out' && c.phaseTick >= T_OUT) || (c.phase === 'spill' && c.phaseTick >= T_SPILL)) {
      // A spilled cup still counts as poured (not good): the round always moves on.
      s.served++;
      if (s.served >= CUPS) return finish(s, ctx, 'done');
      s.cup = { phase: 'in', phaseTick: 0, level: 0, good: false, line: null };
    }
    if (s.tick >= s.end) finish(s, ctx, 'midnight');
  },

  hud(s): HudState {
    // The x/6 counter on the stage is the one number during play; the clock is only a backstop
    // (a round ends at six cups in about 30 s) and shows for the last 10 s only.
    const left = ticksLeft(s) / STEP_HZ;
    return { timeLeft: left <= 10 ? left : null, score: null };
  },

  done: (s) => s.over !== 'none',

  result(s): MinigameResult {
    const g = s.goodCups;
    const grade: Grade = gradeFor(g, [GOALS.amended, GOALS.carried, GOALS.unanimous]);
    const stats = [{ label: 'Good cups', value: `${g} of ${CUPS}` }];
    const next = g < GOALS.amended ? GOALS.amended : g < GOALS.carried ? GOALS.carried : g < GOALS.unanimous ? GOALS.unanimous : 0;
    // always a Next star row (a steady card): what the next star needs, or that all are earned
    stats.push({ label: 'Next star', value: next ? `${next} good cups` : 'All earned' });
    stats.push({ label: 'Spills', value: `${s.spills}` });
    const docks: DepositDock[] = [];
    if (s.spills > 0) docks.push({ amount: Math.min(10, 5 * s.spills), reason: 'Punch on the carpet' });
    return {
      score: g * PER_CUP,
      grade,
      gradeLabel: outcomeLine(g),
      quip: quipFor(s),
      stats,
      moments: [...s.moments],
      ...(docks.length ? { depositDocks: docks } : {}),
    };
  },
};

/** The plain outcome line on the result card (replaces the band label). */
export function outcomeLine(good: number): string {
  if (good === 0) return 'No good cups this time.';
  const n = `${good} good cup${good === 1 ? '' : 's'}.`;
  return `${n} ${['Getting there.', 'A start.', 'Well poured.', 'Top marks.'][starsFor(good)]}`;
}

// ---------------------------------------------------------------- quips

const short = (l: string): boolean => l.split(/\s+/).length <= 12 && !/twelve|seven|torch|noise|loud/i.test(l);
const W = COPY.win;
const L = COPY.lose;
const ONE_ON_LINE = 'One good cup. The band is wider than it looks.';
const NONE_ON_LINE = 'Not one cup on the line. Watch the shaded band.';
/** One star ("A start"): never a line that sounds like a finished, tidy job. */
const ONE_STAR = ['Half the cups on the line. The queue is patient.', 'Some cups on the line. The rest were close.'];
const TWO_STAR = 'Five on the line. One cup got away.';

/** Pick a flavour line that is true of this round and fits its outcome (<= 12 words only): the
 *  finished-job lines ("Served before midnight...") only for three stars. */
export function quipFor(s: Readonly<PunchState>): string {
  const pool: string[] = [];
  const add = (...lines: (string | undefined)[]): void => {
    for (const l of lines) if (l && short(l)) pool.push(l);
  };
  const stars = starsFor(s.goodCups);
  if (stars === 3) {
    add(W[0], W[4], W[5]);
    if (s.spills === 0) add(W[1], W[6]);
  } else if (stars === 2) add(s.spills === 0 ? TWO_STAR : L[6]);
  else if (s.over === 'midnight') add(L[7]);
  else if (s.spills > 0) add(L[1], L[6]);
  else if (stars === 1) add(...ONE_STAR);
  if (pool.length === 0) pool.push(s.goodCups === 1 ? ONE_ON_LINE : NONE_ON_LINE);
  return pool[s.quipRoll % pool.length] as string;
}
