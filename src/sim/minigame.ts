import type { FactionId, LocationId, MinigameId, MomentKey } from './ids';
import type { Rng } from './rng';

/**
 * THE MINIGAME CONTRACT (sim half). Pure TypeScript: no DOM, no three.js, no Math.random, no Date.
 * See docs/MINIGAME_GUIDE.md for the full contract and a worked example (src/minigames/checkin/).
 */

/** Sims step at a fixed 60 Hz. */
export const STEP_HZ = 60;
export const STEP_DT = 1 / STEP_HZ;

/**
 * The stage: every minigame's logical play field, in game pixels. Sims use stage coordinates
 * (x right, y down, origin top-left). The host guarantees the stage fits on screen at 1:1 game
 * pixels below the HUD, centred; extra space around it is "margin" the view may paint.
 */
export const STAGE_W = 180;
export const STAGE_H = 288;

/** Time multiplier for the "+50% time" accessibility setting. */
export const EXTRA_TIME_FACTOR = 1.5;

export interface MinigameContext {
  /** Round seed. Same seed + same inputs => same round. */
  readonly seed: number;
  /** Player faction: cosmetic and comic only, never balance. */
  readonly faction: FactionId;
  /** Seeded RNG for this round (already created from `seed`). The only randomness allowed. */
  readonly rng: Rng;
  /** "+50% time" accessibility setting: multiply round time limits by EXTRA_TIME_FACTOR. */
  readonly extraTime: boolean;
  /**
   * Report a presentational effect (sound, shake, popup) that happened during this step. Never
   * affects state. The host forwards it to `view.fx`; a name that is a standard cue ('tap',
   * 'good', 'bad', 'tick', 'win', 'lose', ...) also plays that sound automatically.
   */
  fx(name: string, data?: Record<string, number | string | boolean>): void;
}

/** Standard grade bands (D3). */
export type Grade = 'unanimous' | 'carried' | 'amended' | 'lapsed';

export const GRADE_LABELS: Record<Grade, string> = {
  unanimous: 'Carried unanimously',
  carried: 'Carried',
  amended: 'Carried on amendment',
  lapsed: 'Lapsed',
};

export interface DepositDock {
  /** Whole dollars, positive. The visit's Deposit never goes below $0. */
  amount: number;
  /** Short reason for the toast and result card, e.g. "Fiddled lanyard sleeve". */
  reason: string;
}

export interface MinigameResult {
  /** Integer >= 0. Scale your game so a good round lands roughly 500-1000. */
  score: number;
  /** Standard band; decides the stamp colour. */
  grade: Grade;
  /** Optional joke grade replacing the band's label, e.g. "We'll hold the full $60". */
  gradeLabel?: string;
  /** One dry line for the result card (<= 12 words). */
  quip: string;
  /** Up to three short stat lines, e.g. { label: 'Time left', value: '0:21' }. */
  stats?: readonly { label: string; value: string }[];
  /** Optional share/headline line (N1). */
  headline?: string;
  /** Moments from this round (bingo listens). Use your own `<id>:<slug>` keys from meta.moments. */
  moments?: readonly MomentKey[];
  /** Numbers added to the tally. Default: numbersForScore(score). */
  numbers?: number;
  /** Comic Deposit docks this round (R6). */
  depositDocks?: readonly DepositDock[];
}

/** What the shared HUD shows each frame. */
export interface HudState {
  /** Seconds left on the round clock, or null to hide the timer. */
  timeLeft: number | null;
  /** Current score, or null to hide the score readout. */
  score: number | null;
  /** Optional single meter (0..1) under the HUD, e.g. "Quote meter". */
  meter?: { label: string; value: number; tone?: 'good' | 'bad' | 'neutral' };
  /** Optional short status line (<= 24 chars), e.g. "Find the $50". */
  status?: string;
}

/**
 * The pure simulation. State is a plain mutable object owned by the sim; `step` mutates it.
 * Inputs (I) are your own small serialisable action objects produced by your view (or a bot).
 */
export interface MinigameSim<S, I> {
  init(ctx: MinigameContext): S;
  /** Advance exactly one fixed step (STEP_DT). `inputs` are the actions since the last step. */
  step(state: S, inputs: readonly I[], ctx: MinigameContext): void;
  hud(state: Readonly<S>): HudState;
  done(state: Readonly<S>): boolean;
  /** Only called once `done` is true. */
  result(state: Readonly<S>): MinigameResult;
}

/** A scripted player for headless tests and the `&autoplay=` harness flag. */
export type Bot<S, I> = (state: Readonly<S>, rng: Rng, tick: number) => I[];

/** Input hints shown on the tutorial card. */
export type ControlHint = 'tap' | 'drag' | 'trace' | 'hold' | 'swipe' | 'pinch' | 'stick' | 'mash';

/** Small eager metadata: loaded at boot for door signs; keep it tiny (no imports but types). */
export interface MinigameMeta {
  id: MinigameId;
  /** Proposal code, e.g. 'M5', 'X15'. */
  code: string;
  /** Title on the tutorial card, result card and door sign. */
  title: string;
  location: LocationId;
  /** Nominal round length in seconds (45-90). */
  seconds: number;
  /** The one tutorial card. */
  tutorial: {
    /** At most ~30 words, 3 short sentences. */
    body: string;
    controls: readonly ControlHint[];
  };
  /** Moments this game can emit: slug -> description. Keys become `${id}:${slug}`. */
  moments: Readonly<Record<string, string>>;
}

/** Numbers added for a score when the result doesn't override it. */
export function numbersForScore(score: number): number {
  return Math.max(1, Math.round(Math.max(0, score) / 10));
}

/** Map a score to a standard grade with ascending thresholds [amended, carried, unanimous]. */
export function gradeFor(score: number, thresholds: readonly [number, number, number]): Grade {
  if (score >= thresholds[2]) return 'unanimous';
  if (score >= thresholds[1]) return 'carried';
  if (score >= thresholds[0]) return 'amended';
  return 'lapsed';
}

/** Seconds -> ticks, honouring the extra-time setting. */
export function roundTicks(seconds: number, extraTime: boolean): number {
  return Math.round(seconds * (extraTime ? EXTRA_TIME_FACTOR : 1) * STEP_HZ);
}
