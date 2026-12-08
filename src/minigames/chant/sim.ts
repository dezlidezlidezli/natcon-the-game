/**
 * X4 Chant-off: one verb, tap on the beat.
 *
 * Your bloc's chant scrolls along a lane as one word bubble per beat. Tap as a bubble crosses the
 * ring. Hits add volume (more on a combo); every beat of yours that passes also adds the rival
 * bloc's steady volume, so the score is your volume share and never depends on how many words
 * your faction's chants have. Taps between beats cost a little volume. Now and then the chair
 * reads "Motion 4.67." and the next bar is a gold "Six seven!" worth triple.
 *
 * Chants come verbatim from CHANT_LINES (content). Your faction's line leads; "HECS is best" stays
 * a Unity chant and "Do. You. Fight?" a SAlt chant, both only ever shown here.
 */
import { CHANT_LEAD, CHANT_LINES, CHANT_LINES_UI, MINIGAMES } from '../../data/content/minigames';
import { FACTIONS } from '../../data/content/factions';
import { FACTION_IDS, type FactionId, type MomentKey } from '../../sim/ids';
import { gradeFor, roundTicks, type MinigameContext, type MinigameResult, type MinigameSim } from '../../sim/minigame';
import type { Rng } from '../../sim/rng';

export const ROUND_SECONDS = 60;
/** Ticks before the first beat. */
export const LEAD_IN = 100;
/** Beats per bar. */
export const BAR_BEATS = 4;
/** Timing windows in ticks either side of the beat (generous). */
export const PERFECT_WIN = 8;
export const GOOD_WIN = 18;
/** A tap only counts if the previous tap was at least this long before (mashing does nothing). */
export const MASH_GAP = 12;
/** Warm-up: misses cost nothing and the rival does not pull. */
export const WARMUP = 6 * 60;
/**
 * The tug: the bar (your share) eases toward a target on each word. A perfect hit pulls toward
 * 95%, a good one toward 85%, a miss toward 15%; the rival pulls slowly and steadily. Floored at
 * 15% and capped at 95%, so a few hits always recover visibly.
 */
export const BAR_MIN = 0.15;
export const BAR_MAX = 0.95;
export const EASE = 0.12;
export const BONUS_EASE = 0.3;
export const T_PERFECT = 0.95;
export const T_GOOD = 0.85;
export const T_MISS = 0.15;
export const RIVAL_PULL = 0.00009; // per tick
/** Grade bands on score (bar share x 1000, half the round average and half the final). */
export const GRADES: readonly [number, number, number] = [380, 600, 780];

export type ChantId = (typeof CHANT_LINES)[number]['id'];

/**
 * One bubble per beat. The banner always shows the chant verbatim; these chunks only split the
 * words across beats (joined without hyphens they spell the chant).
 */
export const CHUNKS: Record<ChantId, readonly string[]> = {
  'unity-forever': ['Student', 'Unity', 'For-', '-ever!'],
  'hecs-best': ['HECS', 'is', 'best!'],
  'unity-up': ['U-', '-nity', 'up!'],
  shame: ['SHAME!'],
  'shame-3': ['SHAME!', 'SHAME!', 'SHAME!'],
  'why-though': ['Why', 'is', 'that', 'though?'],
  'six-seven': ['Six', 'seven!'],
  'left-up': ['Left', 'up!'],
  'grassroots-up': ['Grass-', '-roots', 'up!'],
  'indies-up': ['In-', '-dies', 'up!'],
  'observers-up': ['Obser-', '-vers...', 'up?'],
  'no-comment': ['No', 'com-', '-ment!'],
  'libs-up': ['Libs', 'up!'],
  'do-you-fight': ['Do.', 'You.', 'Fight?'],
};

const LINE = new Map(CHANT_LINES.map((l) => [l.id as ChantId, l]));
export const chantText = (id: ChantId): string => LINE.get(id)?.text ?? '';
export const chantBeats = (id: ChantId): number => LINE.get(id)?.beats ?? 1;

/** Moments for chants you complete cleanly (every beat of the bar hit). */
const CHANT_MOMENTS: Partial<Record<ChantId, string>> = {
  'unity-forever': 'unity-forever',
  'hecs-best': 'hecs-best',
  'unity-up': 'unity-up',
  shame: 'shame',
  'shame-3': 'shame',
  'do-you-fight': 'do-you-fight',
  'six-seven': 'six-seven',
};

/** A faction's rotation: its lead line, its other lines, then the shared "SHAME!" lines. */
export function chantsFor(f: FactionId): ChantId[] {
  const lead = CHANT_LEAD[f] as ChantId;
  const own = CHANT_LINES.filter((l) => 'faction' in l && l.faction === f && l.id !== lead).map((l) => l.id as ChantId);
  return [lead, ...own, 'shame-3', 'shame'];
}

export const factionTag = (f: FactionId): string => FACTIONS.find((x) => x.id === f)?.nameTag ?? f.toUpperCase();

export interface Bar {
  tick: number;
  /** Ticks per beat in this bar. */
  tpb: number;
  mine: ChantId;
  rival: ChantId;
  bonus: boolean;
  /** Index of this bar's first note in `notes`. */
  first: number;
  count: number;
  hits: number;
}

export interface Note {
  tick: number;
  bar: number;
  text: string;
  bonus: boolean;
  /** 0 pending, 1 perfect, 2 good, 3 missed. */
  res: 0 | 1 | 2 | 3;
  /** Tick it was judged (for the burst). */
  at: number;
}

export type Judge = 'perfect' | 'good' | 'miss' | 'stray';

export interface ChantState {
  tick: number;
  end: number;
  faction: FactionId;
  rivalFaction: FactionId;
  bars: Bar[];
  notes: Note[];
  /** Index of the first unjudged note. */
  next: number;
  /** Your share of the noise, BAR_MIN..BAR_MAX. */
  pos: number;
  posSum: number;
  posN: number;
  lastTap: number;
  combo: number;
  bestCombo: number;
  perfect: number;
  good: number;
  missed: number;
  strays: number;
  /** Last judgement (for the view). */
  judge: Judge | null;
  judgeTick: number;
  lastGain: number;
  lastHitTick: number;
  bonusHits: number;
  moments: MomentKey[];
  quipSeed: number;
  finished: boolean;
}

export interface ChantInput {
  t: 'tap';
}

export const share = (s: Readonly<ChantState>): number => s.pos;

/** The live bar as a score (HUD). */
export const liveScore = (s: Readonly<ChantState>): number => Math.round(1000 * s.pos);

/** Final score: half the round's average share, half where it ends. */
export function finalScore(s: Readonly<ChantState>): number {
  const avg = s.posN > 0 ? s.posSum / s.posN : s.pos;
  return Math.round(1000 * (0.5 * avg + 0.5 * s.pos));
}

function ease(s: ChantState, target: number, k: number): void {
  s.pos = Math.min(BAR_MAX, Math.max(BAR_MIN, s.pos + k * (target - s.pos)));
}

/** The bar containing tick t (or the last one). */
export function barAt(s: Readonly<ChantState>, t: number): number {
  let i = 0;
  while (i + 1 < s.bars.length && (s.bars[i + 1] as Bar).tick <= t) i++;
  return i;
}

function nextRotation(rng: Rng, set: readonly ChantId[], first: boolean): ChantId[] {
  if (first) return [set[0] as ChantId, ...rng.shuffle(set.slice(1))];
  return rng.shuffle(set);
}

function build(s: ChantState, rng: Rng, extraTime: boolean): void {
  const mineSet = chantsFor(s.faction);
  const rivalSet = chantsFor(s.rivalFaction);
  let mineQ = nextRotation(rng, mineSet, true);
  let rivalQ = nextRotation(rng, rivalSet, true);
  const slow = extraTime ? 1.25 : 1;
  // Six seven: two or three bonus bars, well apart, never in the easy opening.
  const bonusBars = new Set<number>();
  let b = rng.int(4, 5);
  for (let k = 0; k < 2; k++) {
    bonusBars.add(b);
    b += rng.int(3, 4);
  }
  let t = LEAD_IN;
  let pair = 0;
  let mine: ChantId = mineQ.shift() as ChantId;
  let rival: ChantId = rivalQ.shift() as ChantId;
  for (let i = 0; t < s.end; i++) {
    const tpb = Math.round((i < 3 ? 84 : 72) * slow);
    const bonus = bonusBars.has(i);
    if (!bonus) {
      if (pair === 2) {
        pair = 0;
        if (!mineQ.length) mineQ = nextRotation(rng, mineSet, false);
        if (!rivalQ.length) rivalQ = nextRotation(rng, rivalSet, false);
        const m = mineQ.shift() as ChantId;
        mine = m === mine && mineQ.length ? (mineQ.push(m), mineQ.shift() as ChantId) : m;
        rival = rivalQ.shift() as ChantId;
      }
      pair++;
    }
    const bar: Bar = { tick: t, tpb, mine: bonus ? 'six-seven' : mine, rival: bonus ? 'six-seven' : rival, bonus, first: s.notes.length, count: 0, hits: 0 };
    const chunks = CHUNKS[bar.mine];
    chunks.forEach((text, k) => {
      const nt = t + k * tpb;
      if (nt > s.end - GOOD_WIN - 2) return;
      s.notes.push({ tick: nt, bar: s.bars.length, text, bonus, res: 0, at: 0 });
      bar.count++;
    });
    s.bars.push(bar);
    t += BAR_BEATS * tpb;
  }
}

function addMoment(s: ChantState, ctx: MinigameContext, slug: string): void {
  const key = `chant:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

function settle(s: ChantState, n: Note, ctx: MinigameContext): void {
  const bar = s.bars[n.bar] as Bar;
  if (n.res === 1 || n.res === 2) bar.hits++;
  const lastOfBar = s.notes.indexOf(n) === bar.first + bar.count - 1;
  if (lastOfBar && bar.hits === bar.count && bar.count > 0) {
    const m = CHANT_MOMENTS[bar.mine];
    if (m) addMoment(s, ctx, m);
    if (bar.bonus) ctx.fx('sixseven', { bar: n.bar });
  }
}

function tap(s: ChantState, ctx: MinigameContext): void {
  const mashing = s.tick - s.lastTap < MASH_GAP;
  s.lastTap = s.tick;
  const n = s.notes[s.next];
  const dt = n ? Math.abs(n.tick - s.tick) : Infinity;
  // Taps away from a word (or mashing) simply do nothing.
  if (!n || dt > GOOD_WIN || mashing) {
    s.strays++;
    return;
  }
  const perfect = dt <= PERFECT_WIN;
  n.res = perfect ? 1 : 2;
  n.at = s.tick;
  s.next++;
  s.combo++;
  s.bestCombo = Math.max(s.bestCombo, s.combo);
  if (perfect) s.perfect++;
  else s.good++;
  if (n.bonus) s.bonusHits++;
  const before = s.pos;
  ease(s, perfect ? T_PERFECT : T_GOOD, n.bonus ? BONUS_EASE : EASE);
  const gain = Math.max(0, Math.round((s.pos - before) * 100));
  s.lastGain = gain;
  s.lastHitTick = s.tick;
  s.judge = perfect ? 'perfect' : 'good';
  s.judgeTick = s.tick;
  ctx.fx(perfect ? 'good' : 'tap', { gain, bonus: n.bonus });
  settle(s, n, ctx);
}

export const chantSim: MinigameSim<ChantState, ChantInput> = {
  init(ctx) {
    const rng = ctx.rng;
    const others = FACTION_IDS.filter((f) => f !== ctx.faction);
    const s: ChantState = {
      tick: 0,
      end: roundTicks(ROUND_SECONDS, ctx.extraTime),
      faction: ctx.faction,
      rivalFaction: rng.pick(others),
      bars: [],
      notes: [],
      next: 0,
      pos: 0.5,
      posSum: 0,
      posN: 0,
      lastTap: -999,
      combo: 0,
      bestCombo: 0,
      perfect: 0,
      good: 0,
      missed: 0,
      strays: 0,
      judge: null,
      judgeTick: -999,
      lastGain: 0,
      lastHitTick: -999,
      bonusHits: 0,
      moments: [],
      quipSeed: rng.int(0, 1 << 20),
      finished: false,
    };
    build(s, rng.fork('bars'), ctx.extraTime);
    return s;
  },

  step(s, inputs, ctx) {
    if (s.finished) return;
    for (const i of inputs) if (i.t === 'tap') tap(s, ctx);
    // Missed beats: a bubble that has passed the ring.
    for (let n = s.notes[s.next]; n && n.tick + GOOD_WIN < s.tick; n = s.notes[s.next]) {
      n.res = 3;
      n.at = s.tick;
      s.next++;
      s.missed++;
      s.combo = 0;
      if (s.tick >= WARMUP) ease(s, T_MISS, EASE);
      s.judge = 'miss';
      s.judgeTick = s.tick;
      ctx.fx('miss');
      settle(s, n, ctx);
    }
    if (s.tick >= WARMUP) {
      s.pos = Math.max(BAR_MIN, s.pos - RIVAL_PULL);
      s.posSum += s.pos;
      s.posN++;
    }
    // The beat itself: a thump on every beat (rests included), so the rhythm is audible.
    const bar = s.bars[barAt(s, s.tick)];
    if (bar && s.tick >= bar.tick && (s.tick - bar.tick) % bar.tpb === 0 && s.tick < s.end) {
      const beat = (s.tick - bar.tick) / bar.tpb;
      ctx.fx('beat', { beat });
      const next = s.bars[barAt(s, s.tick) + 1];
      if (beat === 0 && next?.bonus) ctx.fx('call');
    }
    s.tick++;
    if (s.tick >= s.end) {
      s.finished = true;
      ctx.fx(finalScore(s) >= GRADES[1] ? 'win' : 'lose');
    }
  },

  hud: (s) => ({
    timeLeft: Math.max(0, s.end - s.tick) / 60,
    score: liveScore(s),
    status: `vs ${factionTag(s.rivalFaction)}`,
  }),

  done: (s) => s.finished,

  result(s): MinigameResult {
    const score = finalScore(s);
    const grade = gradeFor(score, GRADES);
    const copy = MINIGAMES.chant;
    const short = (q: string): boolean => q.split(/\s+/).length <= 12;
    const won = grade === 'carried' || grade === 'unanimous';
    let pool: string[];
    if (won) {
      const sixSeven = s.moments.includes('chant:six-seven');
      pool = copy.win.filter((q) => short(q) && (sixSeven || !q.startsWith('Six seven')));
    } else {
      const missedBonus = s.notes.some((n) => n.bonus && n.res === 3);
      pool = copy.lose.filter((q) => short(q) && (missedBonus || !q.includes('4.66')));
    }
    const quip = pool[s.quipSeed % pool.length] ?? 'Volume share: rounding error.';
    const total = s.notes.filter((n) => n.res !== 0).length;
    return {
      score,
      grade,
      quip,
      stats: [
        { label: CHANT_LINES_UI.volumeLabel, value: `${Math.round(s.pos * 100)}%` },
        { label: 'On the beat', value: `${s.perfect + s.good} / ${total}` },
        { label: 'Best run', value: String(s.bestCombo) },
      ],
      moments: [...s.moments],
    };
  },
};
