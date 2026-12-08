/**
 * M6 Mix the punch: pure deterministic sim. No DOM, no three.js.
 *
 * One verb: HOLD. Holding pours the current ingredient into the red cup; letting go on the line
 * locks that part in. Each cup is two parts (ratio from the recipe card) plus a classified sachet
 * that drops in by itself, then the cup is served and the next one slides in. 11:45 to midnight.
 * Hazards: noise (it is well past quiet time: off-line pours, clinks, spills) brings the security
 * torch; the fire alarm means hands off the jugs until it stops.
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
import { MINIGAMES, PUNCH_RECIPES } from '../../data/content/minigames';

// ---------------------------------------------------------------- inputs

/** The view forwards finger down / up; position does not matter (hold anywhere). */
export type PunchInput = { t: 'down' } | { t: 'up' };

// ---------------------------------------------------------------- tuning

export const ROUND_SECONDS = 75;
/** Cups in the tub. Serving them all ends the round early with a time bonus. */
export const CUPS = 12;
/** The cup's inside, stage px: the measured parts fill to MEASURE, the brim is at BRIM. */
export const MEASURE = 84;
export const BRIM = 100;
/** Pour speed, px per second (slower for the first EASY_SECONDS). */
export const RATE = 40;
export const EASY_RATE = 28;
export const EASY_SECONDS = 10;
/** Release within this many px of the line counts ("good"); PERFECT is a bullseye. */
export const TOL = 4;
export const EASY_TOL = 6;
export const PERFECT = 1.25;
/** Fire alarm: starts between these seconds, lasts ALARM_SECONDS. */
export const ALARM_WINDOW = [30, 44] as const;
export const ALARM_SECONDS = 4;
/** The cup is swapped over after this many ticks at each stage. */
export const T_IN = 20;
export const T_SACHET = 26;
export const T_OUT = 30;
export const T_SPILL = 44;
/** Noise added by each kind of mishap (0..1 meter; 1 brings the torch). */
export const NOISE = { clink: 0.04, off: 0.08, spill: 0.3, alarmPerSec: 0.25, decayPerSec: 0.015 } as const;
/** Torch shows at the window from this noise level. */
export const TORCH_SHOW = 0.55;
/** Points. */
const PTS = { perfect: 60, good: 40, off: 10, cupBase: 25, cupCombo: 15, comboCap: 8, timeBonusPerSec: 5 } as const;
export const GRADES: readonly [number, number, number] = [200, 900, 2000];

// ---------------------------------------------------------------- state

export type CupPhase = 'in' | 'pour' | 'sachet' | 'out' | 'spill';
export type PourMark = 'perfect' | 'good' | 'off';

export interface Recipe {
  id: string;
  name: string;
  a: number;
  b: number;
  /** Line heights in px above the cup floor: first part, then both parts. */
  lineA: number;
  lineB: number;
}

export interface PunchState {
  faction: FactionId;
  tick: number;
  end: number;
  over: 'none' | 'midnight' | 'torch' | 'empty';
  // the round
  recipes: [Recipe, Recipe];
  served: number;
  goodCups: number;
  combo: number;
  bestCombo: number;
  score: number;
  perfects: number;
  offs: number;
  spills: number;
  // the cup in front of you
  cup: {
    phase: CupPhase;
    phaseTick: number;
    /** 0 = first ingredient, 1 = second. */
    part: 0 | 1;
    /** Liquid height of each part, px (part B sits on part A). */
    level: number;
    levelA: number;
    marks: PourMark[];
    /** Last judged pour, for the view (line, error in px). */
    lastErr: number;
  };
  holding: boolean;
  /** Ticks the finger has been down (the view squashes the jug on long holds). */
  holdTicks: number;
  /** Set after a spill: lift your finger before the next pour. */
  needRelease: boolean;
  /** At least one pour has been judged good: the ghost hand stops. */
  learned: boolean;
  /** Tick of the last correct pour (the ghost hand returns 4 s after it). */
  lastGood: number;
  // hazards
  noise: number;
  alarmStart: number;
  alarmEnd: number;
  alarmHeld: number;
  /** Seeded quip index (picked into the matching pool at the end). */
  quipRoll: number;
  // feedback
  msg: string;
  msgTicks: number;
  moments: MomentKey[];
}

// ---------------------------------------------------------------- helpers

const COPY = MINIGAMES.punch;

const recipeOf = (r: { id: string; name: string; ratio: readonly [number, number] }): Recipe => {
  const [a, b] = r.ratio;
  return { id: r.id, name: r.name, a, b, lineA: Math.round((MEASURE * a) / (a + b)), lineB: MEASURE };
};

export const recipeIndex = (s: Readonly<PunchState>): 0 | 1 => (s.served < CUPS / 2 ? 0 : 1);
export const currentRecipe = (s: Readonly<PunchState>): Recipe => s.recipes[recipeIndex(s)];
/** The line the current pour is aiming for (px above the cup floor). */
export const targetLine = (s: Readonly<PunchState>): number => (s.cup.part === 0 ? currentRecipe(s).lineA : currentRecipe(s).lineB);
export const isEasy = (s: Readonly<PunchState>): boolean => s.tick < EASY_SECONDS * STEP_HZ;
export const tolerance = (s: Readonly<PunchState>): number => (isEasy(s) ? EASY_TOL : TOL);
export const alarmOn = (s: Readonly<PunchState>): boolean => s.tick >= s.alarmStart && s.tick < s.alarmEnd;
/** Ghost-hand demo: until the first correct pour, and again after GHOST_AFTER s without one. */
export const GHOST_AFTER = 4;
export const ghostDue = (s: Readonly<PunchState>): boolean =>
  (!s.learned || s.tick - s.lastGood > GHOST_AFTER * STEP_HZ) && s.cup.phase === 'pour' && !s.holding && !alarmOn(s) && s.over === 'none';
export const ticksLeft = (s: Readonly<PunchState>): number => Math.max(0, s.end - s.tick);
/** Pouring right now (finger down on a ready cup, no alarm). */
export const pouring = (s: Readonly<PunchState>): boolean => s.holding && !s.needRelease && s.cup.phase === 'pour' && !alarmOn(s) && s.over === 'none';

/** The wall clock, 11:45pm to midnight across the round. */
export function clockLabel(s: Readonly<PunchState>): string {
  const mins = Math.min(15, Math.floor((s.tick / s.end) * 15));
  return mins >= 15 ? '12:00am' : `11:${45 + mins}pm`;
}

function say(s: PunchState, msg: string, secs = 1.4): void {
  s.msg = msg;
  s.msgTicks = Math.round(secs * STEP_HZ);
}

function moment(s: PunchState, ctx: MinigameContext, slug: string): void {
  const key = `punch:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

function addNoise(s: PunchState, n: number): void {
  s.noise = Math.max(0, Math.min(1, s.noise + n));
}

function setCup(s: PunchState, phase: CupPhase): void {
  s.cup.phase = phase;
  s.cup.phaseTick = 0;
}

function newCup(s: PunchState): void {
  s.cup = { phase: 'in', phaseTick: 0, part: 0, level: 0, levelA: 0, marks: [], lastErr: 0 };
}

// ---------------------------------------------------------------- set-up

export function initPunch(ctx: MinigameContext): PunchState {
  const rng = ctx.rng;
  const pool = rng.shuffle(PUNCH_RECIPES);
  let first = pool[0] as (typeof PUNCH_RECIPES)[number];
  let second = pool.find((r) => r.ratio[0] / (r.ratio[0] + r.ratio[1]) !== first.ratio[0] / (first.ratio[0] + first.ratio[1])) ?? (pool[1] as typeof first);
  // Student Left: halfway through, a new splinter wants less sugar (PROPOSAL M6 flavour).
  if (ctx.faction === 'left') {
    const splinter = PUNCH_RECIPES.find((r) => r.id === 'splinter') as typeof first;
    if (first.id === 'splinter') first = pool.find((r) => r.id !== 'splinter' && r.ratio[0] / (r.ratio[0] + r.ratio[1]) !== 3 / 5) as typeof first;
    second = splinter;
  }
  const end = roundTicks(ROUND_SECONDS, ctx.extraTime);
  const alarmStart = Math.round((rng.int(ALARM_WINDOW[0], ALARM_WINDOW[1]) / ROUND_SECONDS) * end);
  const s: PunchState = {
    faction: ctx.faction,
    tick: 0,
    end,
    over: 'none',
    recipes: [recipeOf(first), recipeOf(second)],
    served: 0,
    goodCups: 0,
    combo: 0,
    bestCombo: 0,
    score: 0,
    perfects: 0,
    offs: 0,
    spills: 0,
    cup: { phase: 'pour', phaseTick: 0, part: 0, level: 0, levelA: 0, marks: [], lastErr: 0 },
    holding: false,
    holdTicks: 0,
    needRelease: false,
    learned: false,
    lastGood: 0,
    noise: 0,
    alarmStart,
    alarmEnd: alarmStart + roundTicks(ALARM_SECONDS, false),
    alarmHeld: 0,
    quipRoll: rng.int(0, 999),
    msg: '',
    msgTicks: 0,
    moments: [],
  };
  return s;
}

// ---------------------------------------------------------------- step

/** Lock in the current part at the current level. */
function judge(s: PunchState, ctx: MinigameContext): void {
  const target = targetLine(s);
  const err = s.cup.level - target;
  const tol = tolerance(s);
  if (err < -tol) {
    // Short: nothing locked in, keep pouring.
    say(s, 'More...', 0.8);
    ctx.fx('short');
    return;
  }
  let mark: PourMark;
  if (Math.abs(err) <= PERFECT) {
    mark = 'perfect';
    s.perfects++;
    s.score += PTS.perfect;
    if (Math.abs(err) <= 1) moment(s, ctx, 'perfect-cup');
    s.learned = true;
    s.lastGood = s.tick;
    ctx.fx('good', { mark: 'perfect', err, line: target });
  } else if (Math.abs(err) <= tol) {
    mark = 'good';
    s.score += PTS.good;
    s.learned = true;
    s.lastGood = s.tick;
    ctx.fx('good', { mark: 'good', err, line: target });
  } else {
    mark = 'off';
    s.offs++;
    s.score += PTS.off;
    addNoise(s, NOISE.off);
    say(s, 'Too much!');
    ctx.fx('bad', { mark: 'off', err, line: target });
  }
  s.cup.marks.push(mark);
  s.cup.lastErr = err;
  if (s.cup.part === 0) {
    s.cup.levelA = s.cup.level;
    s.cup.part = 1;
    // Overshot past the full line already: the second part is a no-op, judged as off.
    if (s.cup.level >= currentRecipe(s).lineB + tolerance(s)) {
      s.cup.marks.push('off');
      s.offs++;
      setCup(s, 'sachet');
      ctx.fx('sachet');
    }
  } else {
    setCup(s, 'sachet');
    ctx.fx('sachet');
  }
}

function serve(s: PunchState, ctx: MinigameContext): void {
  s.served++;
  const good = s.cup.marks.length === 2 && s.cup.marks.every((m) => m !== 'off');
  if (good) {
    s.goodCups++;
    s.combo++;
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    const bonus = PTS.cupBase + PTS.cupCombo * Math.min(PTS.comboCap, s.combo);
    s.score += bonus;
    ctx.fx('score', { bonus, combo: s.combo });
  } else {
    s.combo = 0;
    ctx.fx('tap');
  }
  addNoise(s, NOISE.clink);
  ctx.fx('clink');
  if (s.served === CUPS / 2) {
    say(s, 'New recipe!', 1.6);
    ctx.fx('recipe');
  }
}

function spill(s: PunchState, ctx: MinigameContext): void {
  s.spills++;
  s.combo = 0;
  addNoise(s, NOISE.spill);
  s.needRelease = true;
  setCup(s, 'spill');
  say(s, 'Spilled!');
  ctx.fx('bad', { mark: 'spill' });
  ctx.fx('spill');
}

function finish(s: PunchState, ctx: MinigameContext, why: PunchState['over']): void {
  if (s.over !== 'none') return;
  s.over = why;
  s.holding = false;
  if (why === 'empty') {
    s.score += Math.round((ticksLeft(s) / STEP_HZ) * PTS.timeBonusPerSec);
    ctx.fx('win');
  } else if (why === 'torch') {
    moment(s, ctx, 'torch-arrived');
    ctx.fx('lose');
  } else {
    ctx.fx(s.goodCups >= CUPS / 2 ? 'win' : 'lose');
  }
}

function handle(s: PunchState, i: PunchInput, ctx: MinigameContext): void {
  if (i.t === 'down') {
    if (s.holding) return;
    s.holding = true;
    s.holdTicks = 0;
    if (s.tick < s.end / 15) moment(s, ctx, 'punch-1145');
    if (alarmOn(s)) {
      say(s, 'Hands off!', 1);
      ctx.fx('bad', { mark: 'alarm' });
    } else if (s.cup.phase === 'pour' && !s.needRelease) ctx.fx('pour');
  } else {
    if (!s.holding) return;
    s.holding = false;
    const wasPouring = !s.needRelease && s.cup.phase === 'pour' && !alarmOn(s);
    s.needRelease = false;
    if (wasPouring && s.cup.level > (s.cup.part === 1 ? s.cup.levelA : 0)) judge(s, ctx);
  }
}

export const punchSim: MinigameSim<PunchState, PunchInput> = {
  init: initPunch,

  step(s, inputs, ctx) {
    if (s.over !== 'none') return;
    for (const i of inputs) handle(s, i, ctx);
    s.tick++;
    if (s.holding) s.holdTicks++;
    if (s.msgTicks > 0) s.msgTicks--;

    // quiet time: the noise settles a little every step
    if (s.noise < 1 && !(s.holding && alarmOn(s))) addNoise(s, -NOISE.decayPerSec / STEP_HZ);

    // fire alarm
    if (s.tick === s.alarmStart) {
      say(s, 'Fire alarm! Let go!', ALARM_SECONDS);
      ctx.fx('alarm');
    }
    if (alarmOn(s) && s.holding) {
      s.alarmHeld++;
      addNoise(s, NOISE.alarmPerSec / STEP_HZ);
    }
    if (s.tick === s.alarmEnd) {
      say(s, 'False alarm. Carry on.', 1.6);
      ctx.fx('alarm-off');
    }

    // the cup
    const c = s.cup;
    c.phaseTick++;
    if (c.phase === 'in' && c.phaseTick >= T_IN) setCup(s, 'pour');
    else if (c.phase === 'pour' && pouring(s)) {
      c.level += (isEasy(s) ? EASY_RATE : RATE) / STEP_HZ;
      if (c.level >= BRIM) spill(s, ctx);
    } else if (c.phase === 'sachet' && c.phaseTick >= T_SACHET) setCup(s, 'out');
    else if (c.phase === 'out' && c.phaseTick >= T_OUT) {
      serve(s, ctx);
      if (s.served >= CUPS) return finish(s, ctx, 'empty');
      newCup(s);
    } else if (c.phase === 'spill' && c.phaseTick >= T_SPILL) newCup(s);

    // quiet time
    if (s.noise >= 1) return finish(s, ctx, 'torch');
    if (s.tick >= s.end) finish(s, ctx, 'midnight');
  },

  hud(s): HudState {
    const status = alarmOn(s) ? 'Fire alarm!' : s.noise >= TORCH_SHOW ? 'Torch outside!' : clockLabel(s);
    return {
      timeLeft: ticksLeft(s) / STEP_HZ,
      score: s.score,
      status,
      meter: { label: 'Noise', value: s.noise, tone: s.noise >= TORCH_SHOW ? 'bad' : 'neutral' },
    };
  },

  done: (s) => s.over !== 'none',

  result(s): MinigameResult {
    const score = Math.max(0, Math.round(s.score));
    let grade: Grade = gradeFor(score, GRADES);
    let gradeLabel: string | undefined;
    if (s.over === 'torch') {
      if (grade === 'unanimous' || grade === 'carried') grade = 'amended';
      gradeLabel = 'Ruled out of order';
    }
    const docks: DepositDock[] = [];
    if (s.spills > 0) docks.push({ amount: Math.min(15, 5 * s.spills), reason: 'Punch on the carpet' });
    if (s.over === 'torch') docks.push({ amount: 10, reason: 'Noise complaint' });
    return {
      score,
      grade,
      ...(gradeLabel ? { gradeLabel } : {}),
      quip: quipFor(s, grade),
      stats: [
        { label: 'Cups served', value: `${s.served} / ${CUPS}` },
        { label: 'On the line', value: `${s.goodCups}` },
        { label: 'Spills', value: `${s.spills}` },
      ],
      moments: [...s.moments],
      ...(docks.length ? { depositDocks: docks } : {}),
    };
  },
};

// ---------------------------------------------------------------- quips

const short = (l: string): boolean => l.split(/\s+/).length <= 12;
const W = COPY.win;
const L = COPY.lose;

/** Pick a quip that is true of this round, from the content pools (<= 12 words only). */
export function quipFor(s: Readonly<PunchState>, grade: Grade): string {
  const pool: string[] = [];
  const add = (...lines: (string | undefined)[]): void => {
    for (const l of lines) if (l && short(l)) pool.push(l);
  };
  if (s.over === 'torch') add(L[0], L[2]);
  else if (grade === 'carried' || grade === 'unanimous') {
    if (s.served === CUPS && s.goodCups === CUPS) add(W[0], W[3], W[4]);
    if (s.spills === 0 && s.offs === 0) add(W[1], W[7]);
    if (s.spills === 0) add(W[6]);
    add(W[2], W[5]);
  } else if (s.spills > 0) add(L[1], L[6]);
  else if (s.served === 0) add(L[7]);
  else if (s.served === 7 && s.goodCups === 0) add(L[4]);
  else if (s.noise >= TORCH_SHOW) add(L[5]);
  if (pool.length === 0) add(L[7]);
  return pool[s.quipRoll % pool.length] as string;
}
