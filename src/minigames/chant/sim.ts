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
/** Timing windows in ticks either side of the beat. */
export const PERFECT_WIN = 5;
export const GOOD_WIN = 11;
/** Volume per hit (before combo and bonus). */
export const VOL_PERFECT = 10;
export const VOL_GOOD = 6;
/** The rival bloc's volume for each of your beats that passes (hit or not). */
export const VOL_RIVAL = 9;
export const VOL_STRAY = 3;
export const BONUS_MULT = 3;
/** Grade bands on score (= volume share x 1000): majority carries. */
export const GRADES: readonly [number, number, number] = [300, 500, 660];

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
  mine: number;
  rival: number;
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

export const comboMult = (combo: number): number => (combo >= 16 ? 2 : combo >= 8 ? 1.5 : 1);

export function share(s: Readonly<ChantState>): number {
  const total = s.mine + s.rival;
  return total > 0 ? s.mine / total : 0;
}

export const liveScore = (s: Readonly<ChantState>): number => Math.round(1000 * share(s));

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
  let b = rng.int(6, 8);
  for (let k = 0; k < 3; k++) {
    bonusBars.add(b);
    b += rng.int(5, 7);
  }
  let t = LEAD_IN;
  let pair = 0;
  let mine: ChantId = mineQ.shift() as ChantId;
  let rival: ChantId = rivalQ.shift() as ChantId;
  for (let i = 0; t < s.end; i++) {
    const secs = t / 60 / slow;
    const tpb = Math.round((i < 4 ? 40 : secs < 38 ? 36 : 32) * slow);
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
  s.rival += VOL_RIVAL;
  if (n.res === 1 || n.res === 2) bar.hits++;
  const lastOfBar = s.notes.indexOf(n) === bar.first + bar.count - 1;
  if (lastOfBar && bar.hits === bar.count && bar.count > 0) {
    const m = CHANT_MOMENTS[bar.mine];
    if (m) addMoment(s, ctx, m);
    if (bar.bonus) ctx.fx('sixseven', { bar: n.bar });
  }
}

function tap(s: ChantState, ctx: MinigameContext): void {
  const n = s.notes[s.next];
  const dt = n ? Math.abs(n.tick - s.tick) : Infinity;
  if (!n || dt > GOOD_WIN) {
    s.strays++;
    s.mine = Math.max(0, s.mine - VOL_STRAY);
    s.combo = Math.floor(s.combo / 2);
    s.judge = 'stray';
    s.judgeTick = s.tick;
    ctx.fx('bad', { stray: 1 });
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
  const gain = Math.round((perfect ? VOL_PERFECT : VOL_GOOD) * comboMult(s.combo) * (n.bonus ? BONUS_MULT : 1));
  s.mine += gain;
  s.lastGain = gain;
  s.lastHitTick = s.tick;
  s.judge = perfect ? 'perfect' : 'good';
  s.judgeTick = s.tick;
  ctx.fx(perfect ? 'good' : 'tap', { gain, bonus: n.bonus });
  if (s.combo === 8 || s.combo === 16) ctx.fx('score', { combo: s.combo });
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
      mine: 0,
      rival: 0,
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
      s.judge = 'miss';
      s.judgeTick = s.tick;
      ctx.fx('miss');
      settle(s, n, ctx);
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
      ctx.fx(liveScore(s) >= GRADES[1] ? 'win' : 'lose');
    }
  },

  hud: (s) => ({
    timeLeft: Math.max(0, s.end - s.tick) / 60,
    score: liveScore(s),
    status: `vs ${factionTag(s.rivalFaction)}`,
  }),

  done: (s) => s.finished,

  result(s): MinigameResult {
    const score = liveScore(s);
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
        { label: CHANT_LINES_UI.volumeLabel, value: `${score === 0 ? 0 : Math.round(score / 10)}%` },
        { label: 'On the beat', value: `${s.perfect + s.good} / ${total}` },
        { label: 'Best combo', value: String(s.bestCombo) },
      ],
      moments: [...s.moments],
    };
  },
};
