/**
 * X4 Chant-off: one verb, tap on the word.
 *
 * Your bloc's chant scrolls along a lane as one word tile per spoken chunk, in the chant's own
 * rhythm. Tap as a tile crosses the ring.
 *
 * Scoring cannot be gamed by tapping steadily: every tap either lands as the FIRST tap inside a
 * word's window (a clean hit; one tap satisfies at most one word, and adjacent windows never
 * overlap) or it is a stray. The one number that matters is net = clean hits - stray taps. The
 * score is 40 x max(0, net); the stars come from net / words; the tug bar is drawn from net. So
 * bar, score and stars always agree, and doing nothing scores 0.
 *
 * Chants come verbatim from CHANT_LINES (content). Your faction's line leads; "HECS is best" stays
 * a Unity chant. One opponent bloc per round. Once per round the chair reads "Motion 4.67." and
 * the next bar is a gold "Six seven!".
 */
import { CHANT_LEAD, CHANT_LINES, MINIGAMES } from '../../data/content/minigames';
import { FACTIONS } from '../../data/content/factions';
import { FACTION_IDS, type FactionId, type MomentKey } from '../../sim/ids';
import { roundTicks, type Grade, type MinigameContext, type MinigameResult, type MinigameSim } from '../../sim/minigame';
import type { Rng } from '../../sim/rng';

/** The shared contract's minimum (45-90 s). */
export const ROUND_SECONDS = 45;
/** Ticks before the first word. */
export const LEAD_IN = 100;
/** Timing window in ticks either side of a word (+-250 ms); "Nice" inside PERFECT_WIN. */
export const PERFECT_WIN = 7;
export const GOOD_WIN = 15;
/** Half-beats from a chant's last word to the next chant's first (1.5 beats: no dead air). */
export const BAR_TAIL = 3;
/** Points per net word. */
export const POINTS = 40;
/** Star bands on net / words. */
export const STAR_1 = 0.25;
export const STAR_2 = 0.6;
export const STAR_3 = 0.85;
/** The tug bar is full when net reaches this share of the words (three stars). */
const BAR_FULL = STAR_3;

export type ChantId = (typeof CHANT_LINES)[number]['id'];

/**
 * One tile per tap, and each chant's spoken rhythm in half-beats from its first word (strictly
 * increasing, first 0). Joined without hyphens the chunks spell the chant.
 */
export const CHUNKS: Record<ChantId, readonly string[]> = {
  'unity-forever': ['Stu-', '-dent', 'U-ni-ty', 'For-', '-ever!'],
  'hecs-best': ['HECS', 'is', 'best!'],
  'unity-up': ['U-ni-ty', 'up!'],
  shame: ['SHAME!'],
  'shame-3': ['SHAME!', 'SHAME!', 'SHAME!'],
  'six-seven': ['Six', 'seven!'],
  'left-up': ['Left', 'up!'],
  'grassroots-up': ['Grass-', '-roots', 'up!'],
  'indies-up': ['In-', '-dies', 'up!'],
  'observers-up': ['Ob-', '-ser-', '-vers...', 'up?'],
  'no-comment': ['No', 'com-', '-ment!'],
  'libs-up': ['Libs', 'up!'],
};

export const STEPS: Record<ChantId, readonly number[]> = {
  'unity-forever': [0, 1, 2, 4, 5],
  'hecs-best': [0, 1, 2],
  'unity-up': [0, 3],
  shame: [0],
  'shame-3': [0, 2, 4],
  'six-seven': [0, 2],
  'left-up': [0, 3],
  'grassroots-up': [0, 1, 3],
  'indies-up': [0, 1, 3],
  'observers-up': [0, 1, 2, 5],
  'no-comment': [0, 2, 3],
  'libs-up': [0, 3],
};

const LINE = new Map(CHANT_LINES.map((l) => [l.id as ChantId, l]));
export const chantText = (id: ChantId): string => LINE.get(id)?.text ?? '';

/** Moments for chants you complete cleanly (every word of the bar hit). */
const CHANT_MOMENTS: Partial<Record<ChantId, string>> = {
  'unity-forever': 'unity-forever',
  'hecs-best': 'hecs-best',
  'unity-up': 'unity-up',
  shame: 'shame',
  'shame-3': 'shame',
  'six-seven': 'six-seven',
};

/** A faction's rotation: its lead line, its other lines, then the shared "SHAME!" lines. */
export function chantsFor(f: FactionId): ChantId[] {
  const lead = CHANT_LEAD[f] as ChantId;
  const own = CHANT_LINES.filter((l) => 'faction' in l && l.faction === f && l.id !== lead).map((l) => l.id as ChantId);
  return [...new Set<ChantId>([lead, ...own, 'shame-3', 'shame'])];
}

export const factionTag = (f: FactionId): string => FACTIONS.find((x) => x.id === f)?.nameTag ?? f.toUpperCase();

export interface Bar {
  tick: number;
  /** Ticks per beat in this bar. */
  tpb: number;
  /** Length of this bar in ticks (the chant plus a short tail). */
  len: number;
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
  /** Tick it was judged. */
  at: number;
}

export type Judge = 'perfect' | 'early' | 'late' | 'miss' | 'stray';

export interface ChantState {
  tick: number;
  end: number;
  faction: FactionId;
  /** The one opponent bloc for the whole round. */
  rivalFaction: FactionId;
  bars: Bar[];
  notes: Note[];
  /** Index of the first unjudged note. */
  next: number;
  taps: number;
  perfect: number;
  good: number;
  missed: number;
  strays: number;
  combo: number;
  bestCombo: number;
  /** Last verdict (for the view). */
  judge: Judge | null;
  judgeTick: number;
  lastHitTick: number;
  lastStrayTick: number;
  lastTap: number;
  bonusHits: number;
  moments: MomentKey[];
  quipSeed: number;
  finished: boolean;
}

export interface ChantInput {
  t: 'tap';
}

/** Clean hits so far. */
export const hits = (s: Readonly<ChantState>): number => s.perfect + s.good;
/** The one number: clean hits minus stray taps. */
export const net = (s: Readonly<ChantState>): number => hits(s) - s.strays;
export const scoreOf = (s: Readonly<ChantState>): number => POINTS * Math.max(0, net(s));

/** The tug bar (your side, 0..1): half at net 0, full at three stars, empty at minus that. */
export function share(s: Readonly<ChantState>): number {
  const words = Math.max(1, s.notes.length);
  const k = Math.max(-1, Math.min(1, net(s) / (BAR_FULL * words)));
  return 0.5 + 0.5 * k;
}

/** Stars 0..3 from net / words. */
export function stars(s: Readonly<ChantState>): 0 | 1 | 2 | 3 {
  const r = net(s) / Math.max(1, s.notes.length);
  return r >= STAR_3 ? 3 : r >= STAR_2 ? 2 : r >= STAR_1 ? 1 : 0;
}

const GRADE_BY_STARS: readonly Grade[] = ['lapsed', 'amended', 'carried', 'unanimous'];

/** The bar containing tick t (or the last one). */
export function barAt(s: Readonly<ChantState>, t: number): number {
  let i = 0;
  while (i + 1 < s.bars.length && (s.bars[i + 1] as Bar).tick <= t) i++;
  return i;
}

function nextRotation<T>(rng: Rng, set: readonly T[], first: boolean): T[] {
  if (first) return [set[0] as T, ...rng.shuffle(set.slice(1))];
  return rng.shuffle(set);
}

function build(s: ChantState, rng: Rng, extraTime: boolean): void {
  const mineSet = chantsFor(s.faction);
  const rivalSet = chantsFor(s.rivalFaction);
  let mineQ = nextRotation(rng, mineSet, true);
  let rivalQ = nextRotation(rng, rivalSet, true);
  const slow = extraTime ? 1.25 : 1;
  // Six seven: one bonus bar, never in the easy opening.
  const bonusBar = rng.int(3, 4);
  let t = LEAD_IN;
  let mine: ChantId = mineQ.shift() as ChantId;
  let rival: ChantId = rivalQ.shift() as ChantId;
  for (let i = 0; t < s.end; i++) {
    const tpb = Math.round((i < 2 ? 84 : 72) * slow);
    const bonus = i === bonusBar;
    // A new line every bar (never the same one twice running), so the round rotates.
    if (!bonus && i > 0) {
      if (!mineQ.length) mineQ = nextRotation(rng, mineSet, false);
      if (!rivalQ.length) rivalQ = nextRotation(rng, rivalSet, false);
      let m = mineQ.shift() as ChantId;
      if (m === mine) {
        if (!mineQ.length) mineQ = nextRotation(rng, mineSet, false);
        const k = mineQ.findIndex((x) => x !== m);
        if (k >= 0) [m] = mineQ.splice(k, 1, m) as [ChantId];
      }
      mine = m;
      rival = rivalQ.shift() as ChantId;
    }
    const id = bonus ? 'six-seven' : mine;
    const steps = STEPS[id];
    const len = Math.round((((steps[steps.length - 1] as number) + BAR_TAIL) * tpb) / 2);
    const bar: Bar = { tick: t, tpb, len, mine: id, rival: bonus ? 'six-seven' : rival, bonus, first: s.notes.length, count: 0, hits: 0 };
    // The chant's own spoken rhythm: half-beat steps at this bar's tempo.
    CHUNKS[id].forEach((text, k) => {
      const nt = t + Math.round(((steps[k] as number) * tpb) / 2);
      if (nt > s.end - GOOD_WIN - 2) return;
      s.notes.push({ tick: nt, bar: s.bars.length, text, bonus, res: 0, at: 0 });
      bar.count++;
    });
    s.bars.push(bar);
    t += len;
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

/** Words whose window has fully passed are missed. */
function expire(s: ChantState, ctx: MinigameContext): void {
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
}

function tap(s: ChantState, ctx: MinigameContext): void {
  s.taps++;
  s.lastTap = s.tick;
  const n = s.notes[s.next];
  const signed = n ? s.tick - n.tick : Infinity;
  // The first tap inside the pending word's window takes it; anything else is a stray.
  if (!n || Math.abs(signed) > GOOD_WIN) {
    s.strays++;
    s.combo = 0;
    s.judge = 'stray';
    s.judgeTick = s.tick;
    s.lastStrayTick = s.tick;
    ctx.fx('stray');
    return;
  }
  const perfect = Math.abs(signed) <= PERFECT_WIN;
  n.res = perfect ? 1 : 2;
  n.at = s.tick;
  s.next++;
  s.combo++;
  s.bestCombo = Math.max(s.bestCombo, s.combo);
  if (perfect) s.perfect++;
  else s.good++;
  if (n.bonus) s.bonusHits++;
  s.lastHitTick = s.tick;
  s.judge = perfect ? 'perfect' : signed < 0 ? 'early' : 'late';
  s.judgeTick = s.tick;
  ctx.fx('good', { bonus: n.bonus });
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
      taps: 0,
      perfect: 0,
      good: 0,
      missed: 0,
      strays: 0,
      combo: 0,
      bestCombo: 0,
      judge: null,
      judgeTick: -999,
      lastHitTick: -999,
      lastStrayTick: -999,
      lastTap: -999,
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
    expire(s, ctx);
    for (const i of inputs) if (i.t === 'tap') tap(s, ctx);
    // The pulse follows the chant's own rhythm: a soft thump on each word.
    const bi = barAt(s, s.tick);
    const bar = s.bars[bi];
    if (bar && s.tick < s.end) {
      for (let k = bar.first; k < bar.first + bar.count; k++) if ((s.notes[k] as Note).tick === s.tick) ctx.fx('beat', { k });
      if (s.tick === bar.tick && s.bars[bi + 1]?.bonus) ctx.fx('call');
    }
    s.tick++;
    if (s.tick >= s.end) {
      expire(s, ctx);
      s.finished = true;
      ctx.fx(stars(s) >= 2 ? 'win' : 'lose');
    }
  },

  hud: (s) => ({
    // No score chip (the tug bar is the counter); the clock shows only in the last 10 s.
    timeLeft: s.end - s.tick <= 600 ? Math.max(0, s.end - s.tick) / 60 : null,
    score: null,
  }),

  done: (s) => s.finished,

  result(s): MinigameResult {
    const score = scoreOf(s);
    const st = stars(s);
    const idle = s.taps === 0;
    const copy = MINIGAMES.chant;
    const missedBonus = s.notes.some((n) => n.bonus && n.res === 3);
    // The line matches the outcome.
    const hoarse = (q: string): boolean => q.startsWith('Hoarse') || q.startsWith('Volume share: rounding');
    let pool: string[];
    if (idle) pool = copy.lose.filter((q) => q.includes('lunch'));
    else if (st === 0) pool = copy.lose.filter(hoarse);
    else if (st === 1) pool = copy.lose.filter((q) => !hoarse(q) && !q.includes('lunch') && (missedBonus || !q.includes('4.66')));
    else {
      const sixSeven = s.moments.includes('chant:six-seven');
      pool = copy.win.filter(
        (q) => (sixSeven || !q.startsWith('Six seven')) && (st === 3 || !(q.includes('Unanimously') || q.startsWith('Perfect'))),
      );
    }
    const quip = pool[s.quipSeed % Math.max(1, pool.length)] ?? 'Volume share: rounding error.';
    return {
      score,
      grade: GRADE_BY_STARS[st] as Grade,
      // A finished weak round is not a lapse: only doing nothing is.
      gradeLabel: st === 0 && !idle ? 'Drowned out' : undefined,
      quip,
      stats: [
        { label: 'On the beat', value: `${hits(s)} of ${s.notes.length}` },
        { label: 'Stray taps', value: String(s.strays) },
        { label: 'Best run', value: String(s.bestCombo) },
      ],
      moments: [...s.moments],
      numbers: Math.round(score / 10),
    };
  },
};
