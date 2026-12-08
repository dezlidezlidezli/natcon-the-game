import type { FactionId } from './ids';
import { STEP_HZ, type Bot, type MinigameContext, type MinigameResult, type MinigameSim } from './minigame';
import { createRng, type Rng } from './rng';

/** Build a MinigameContext (used by the host and the headless runner alike). */
export function createContext(
  seed: number,
  faction: FactionId,
  opts: { extraTime?: boolean; onFx?: (name: string, data?: Record<string, number | string | boolean>) => void } = {},
): MinigameContext {
  return {
    seed,
    faction,
    rng: createRng(seed),
    extraTime: opts.extraTime ?? false,
    fx: opts.onFx ?? (() => {}),
  };
}

export interface HeadlessOptions<S, I> {
  seed: number;
  faction?: FactionId;
  extraTime?: boolean;
  /** Scripted player; omit to idle (no input at all). */
  bot?: Bot<S, I>;
  /** Seed for the bot's own RNG (separate from the round's). Default: seed + 1. */
  botSeed?: number;
  /** Safety cap: throw if the round isn't done after this many seconds. Default 180. */
  maxSeconds?: number;
}

export interface HeadlessRun<S> {
  result: MinigameResult;
  state: S;
  ticks: number;
  seconds: number;
  /** Every fx the sim reported, in order: [tick, name]. */
  fx: [number, string][];
}

/**
 * Drive a sim to completion without any view: the bot is called once per step with the current
 * state and its actions are fed to that step. Deterministic for a given seed/bot/botSeed.
 */
export function runHeadless<S, I>(sim: MinigameSim<S, I>, opts: HeadlessOptions<S, I>): HeadlessRun<S> {
  const fx: [number, string][] = [];
  let tick = 0;
  const ctx = createContext(opts.seed, opts.faction ?? 'unity', {
    extraTime: opts.extraTime ?? false,
    onFx: (name) => fx.push([tick, name]),
  });
  const botRng: Rng = createRng(opts.botSeed ?? opts.seed + 1);
  const state = sim.init(ctx);
  const maxTicks = (opts.maxSeconds ?? 180) * STEP_HZ;
  while (!sim.done(state)) {
    if (tick >= maxTicks) throw new Error(`runHeadless: not done after ${opts.maxSeconds ?? 180} s`);
    const inputs = opts.bot ? opts.bot(state, botRng, tick) : [];
    sim.step(state, inputs, ctx);
    tick++;
  }
  return { result: sim.result(state), state, ticks: tick, seconds: tick / STEP_HZ, fx };
}

/**
 * Standard contract checks every minigame's test should run (see the guide). Returns a list of
 * problems; an empty list means pass. Pure, so it can run inside vitest.
 */
export function contractProblems<S, I>(
  sim: MinigameSim<S, I>,
  bots: { win: Bot<S, I> },
  seeds: readonly number[] = [1, 2, 3, 42, 1977],
): string[] {
  const problems: string[] = [];
  for (const seed of seeds) {
    const a = runHeadless(sim, { seed, bot: bots.win });
    const b = runHeadless(sim, { seed, bot: bots.win });
    if (JSON.stringify(a.result) !== JSON.stringify(b.result) || a.ticks !== b.ticks) {
      problems.push(`seed ${seed}: not deterministic`);
    }
    if (!(a.result.score > 0)) problems.push(`seed ${seed}: win bot scored ${a.result.score}`);
    if (!Number.isInteger(a.result.score) || a.result.score < 0) problems.push(`seed ${seed}: score must be an integer >= 0`);
    if (a.result.grade === 'lapsed') problems.push(`seed ${seed}: win bot lapsed`);
    const idle = runHeadless(sim, { seed });
    if (idle.seconds < 45 || idle.seconds > 90) problems.push(`seed ${seed}: idle round lasted ${idle.seconds.toFixed(1)} s (want 45-90)`);
    if (idle.result.grade !== 'lapsed') problems.push(`seed ${seed}: idling should lapse, got ${idle.result.grade}`);
    for (const r of [a.result, idle.result]) {
      if (!r.quip || r.quip.split(/\s+/).length > 12) problems.push(`seed ${seed}: quip missing or over 12 words`);
    }
  }
  return problems;
}
