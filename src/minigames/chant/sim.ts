/**
 * X4 Chant-off: one verb, tap on the beat.
 *
 * Call and response. A steady beat runs the whole round (the ring pulses on every beat, and the
 * procedural "beat" cue ticks on the empty ones). Each of the four chants: the rival bloc chants
 * its line (2-3 beats; their words pop above them, your lane is tinted THEM, nothing travels in it
 * and taps do nothing), then the lane hands over to YOU and your line arrives as one word tile per
 * syllable chunk, always ON the beat grid, after its full approach. The first three chants are
 * quarter notes only; the last uses each chant's half-beat rhythm (never under 0.45 s).
 * Exception: a chant with its OWN tempo (OWN_TEMPO: "Student Unity Forever", as the owner tapped
 * it) always plays its own real rhythm at its own pulse, call and answer, wherever it falls, and is
 * never the first chant of a round. Its fast pairs are 183 ms apart.
 *
 * Fairness: each tap is judged against the nearest unjudged word. A word's Good window is GOOD_MS,
 * capped at half the gap to each neighbour (so windows never overlap); the first tap within
 * CLAIM_MS before a pending word claims it (a hit inside its window, else "Too early" and that word
 * is spent: one tap never serves two words, so mashing cannot pay). A tap just after a missed word
 * is absorbed ("Too late", no extra cost), and so is a re-tap better timed than the tap that took
 * the word before it (fast pairs: a late tap took the next word, then its own tap comes). Only a
 * tap with nothing near it is a stray, and the first FREE_STRAYS of a round only earn a gentle hint.
 *
 * net = clean hits - charged strays; score = 40 x max(0, net); stars from net / words; the tug bar
 * is drawn from net. So bar, score and stars always agree, and doing nothing scores 0.
 *
 * Chants come verbatim from CHANT_LINES (content). "HECS is best" stays a Unity chant. The seed
 * picks the rival bloc, which of your bloc's lines you answer with and in what order, and where the
 * chair's "Motion 4.67." / "Six seven!" bonus chant falls (third or fourth).
 */
import { CHANT_LEAD, CHANT_LINES, MINIGAMES } from '../../data/content/minigames';
import { FACTIONS } from '../../data/content/factions';
import { FACTION_IDS, type FactionId, type MomentKey } from '../../sim/ids';
import { STEP_HZ, type Grade, type MinigameContext, type MinigameResult, type MinigameSim } from '../../sim/minigame';
import type { Rng } from '../../sim/rng';

/** Nominal round length (the meta). The real round is the chant schedule: about 49 s. */
export const ROUND_SECONDS = 45;
/** Ticks of the opening ghost demo before the first chant. */
export const LEAD_IN = 130;
/** Tick the ghost demo word meets the ring (view only; never scored). */
export const DEMO_TICK = 100;
/** Chants per round. */
export const CHANTS = 4;
/** A line repeats every this many half-beats in your answer. */
export const RESP_BEATS = 8;
/** The count-in: beats from the hand-over (lane turns YOU) to your first word, which lands on the
 * beat right after it, every chant. Three beats are always at least LEAD_TICKS. */
export const COUNT_IN = 3;
/** Ticks per beat for each chant (1.13 s, 1.03 s, 0.93 s, 0.9 s). */
export const TEMPO = [68, 62, 56, 54] as const;
/** Chants before this index are quarter notes only; the last uses half-beat chunks (>= 0.45 s). */
export const QUARTER_CHANTS = 3;
/**
 * Chants that keep their own real rhythm and pulse (ticks per beat; with extra time). Never
 * simplified to quarter notes, never slowed to pad the round, and never the round's first chant.
 * "Student Unity Forever" as the owner tapped it: half-beat units of 60/164/2 = 182.9 ms; here a
 * beat is 44 ticks (81.8 bpm, half the tapped 164), so one unit (a quarter beat) is 11 ticks =
 * 183.3 ms (+0.2%). Extra time: 48 ticks, a unit of 200 ms (+9%).
 */
export const OWN_TEMPO: Partial<Record<string, { tpb: number; extra: number }>> = {
  'unity-forever': { tpb: 44, extra: 48 },
};
/** The round is at least this long (the shared contract). */
export const MIN_SECONDS = 45;
/** Lead time a word is visible on the track before it meets the ring. */
export const LEAD_MS = 1700;
/** Windows (ms) around a word. */
export const PERFECT_MS = 60;
export const GOOD_MS = 140;
/** A tap this soon before a pending word claims it. */
export const CLAIM_MS = 400;
/** A tap this soon after a missed word is absorbed (no stray). */
export const ABSORB_MS = 400;
/** Free strays per round (gentle hint only). */
export const FREE_STRAYS = 2;
/** Ticks after the last chant before the round ends. */
const TAIL = 30;
/** Points per net word. */
export const POINTS = 40;
/** Star bands on net / words (a Perfect is 1, a Good 3/4). */
export const STAR_1 = 0.25;
export const STAR_2 = 0.7;
export const STAR_3 = 0.82;
/** Three stars also needs this share of the words on the beat. */
export const HIT_3 = 0.85;
const BAR_FULL = STAR_3;

const msToTicks = (ms: number): number => (ms * STEP_HZ) / 1000;
export const LEAD_TICKS = Math.round(msToTicks(LEAD_MS));
/** Ticks a missed tile stays on the track (greyed, dropping) after it expires (view). */
export const TILE_EXIT = 12;
export const GOOD_T = msToTicks(GOOD_MS);
const PERFECT_T = msToTicks(PERFECT_MS);
const CLAIM_T = msToTicks(CLAIM_MS);
const ABSORB_T = msToTicks(ABSORB_MS);

export type ChantId = (typeof CHANT_LINES)[number]['id'];

/**
 * One tile per tap, and each chant's spoken rhythm in half-beats from its first word (strictly
 * increasing, first 0). Joined without hyphens the chunks spell the chant.
 */
export const CHUNKS: Record<ChantId, readonly string[]> = {
  'unity-forever': ['Stu-', '-dent', 'U-', '-ni-', '-ty', 'For-', '-ev-', '-er!'],
  'hecs-best': ['HECS', 'is', 'best!'],
  'unity-up': ['U-ni-ty', 'up!'],
  shame: ['SHAME!'],
  'shame-3': ['SHAME!', 'SHAME!', 'SHAME!'],
  'six-seven': ['Six', 'seven!'],
  'left-up': ['Left', 'up!'],
  'grassroots-up': ['Grass-', '-roots', 'up!'],
  'observers-up': ['Ob-', '-ser-', '-vers...', 'up?'],
  'no-comment': ['No', 'com-', '-ment!'],
  'libs-up': ['Libs', 'up!'],
};

/** Half-beats at the chant's pulse. "Student Unity Forever" is at its OWN_TEMPO: the tapped code's
 * offsets [0,4,5,7,8,10,11,16] in quarter beats (STU on beat 1, U 2, TY 3, a rest on 4, ER on 5). */
export const STEPS: Record<ChantId, readonly number[]> = {
  'unity-forever': [0, 2, 2.5, 3.5, 4, 5, 5.5, 8],
  'hecs-best': [0, 1, 2],
  'unity-up': [0, 3],
  shame: [0],
  'shame-3': [0, 2, 4],
  'six-seven': [0, 2],
  'left-up': [0, 3],
  'grassroots-up': [0, 1, 3],
  'observers-up': [0, 1, 2, 5],
  'no-comment': [0, 2, 3],
  'libs-up': [0, 3],
};

/** The chair's call before the bonus chant. */
export const CHAIR_CALL = ['Motion', '4.67.'] as const;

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

/** One spoken chunk of a call (the rival's, or the chair's), for the view. */
export interface Call {
  tick: number;
  text: string;
}

export interface Chant {
  /** First beat of the call. */
  tick: number;
  /** Ticks per beat (your answer and its count-in). */
  tpb: number;
  /** Ticks per beat of the call (the rival's line's own pulse if it has one, else tpb). */
  callTpb: number;
  /** End of the call: the lane is yours from here (the hand-over). */
  hand: number;
  /** Beat of your first word. */
  resp: number;
  /** First tick after this chant. */
  endTick: number;
  mine: ChantId;
  /** The rival bloc's line, or null for the chair's "Motion 4.67." call. */
  rival: ChantId | null;
  bonus: boolean;
  calls: Call[];
  /** Index of this chant's first note in `notes`. */
  first: number;
  count: number;
  hits: number;
}

export interface Note {
  tick: number;
  chant: number;
  text: string;
  bonus: boolean;
  /** 0 pending, 1 perfect, 2 good, 3 missed. */
  res: 0 | 1 | 2 | 3;
  /** Tick it was judged. */
  at: number;
  /** Good window before / after the beat (ticks): GOOD_MS, capped at half the gap to a neighbour. */
  early: number;
  late: number;
}

/**
 * Last verdict. perfect / good: a hit (good carries dir -1 early, +1 late); early: tapped too
 * soon, word spent; late: tapped just after a missed word (absorbed); miss: no tap; free: a free
 * stray (hint); stray: a charged stray.
 */
export type Judge = 'perfect' | 'good' | 'early' | 'late' | 'miss' | 'free' | 'stray';

export interface ChantState {
  tick: number;
  end: number;
  faction: FactionId;
  /** The one opponent bloc for the whole round. */
  rivalFaction: FactionId;
  chants: Chant[];
  notes: Note[];
  /** Every beat of the round (ticks), for the metronome. */
  beats: number[];
  /** Index of the first unjudged note. */
  next: number;
  taps: number;
  perfect: number;
  good: number;
  missed: number;
  /** Every stray tap (free ones included). */
  strays: number;
  absorbed: number;
  combo: number;
  bestCombo: number;
  judge: Judge | null;
  /** -1 early, +1 late, 0 none. */
  judgeDir: -1 | 0 | 1;
  judgeTick: number;
  lastHitTick: number;
  lastStrayTick: number;
  lastTap: number;
  /** Last tap while listening (does nothing; the view wobbles the ring). */
  lastInert: number;
  /** Taps while listening (they do nothing, but the card counts them as off the beat). */
  inert: number;
  bonusHits: number;
  moments: MomentKey[];
  quipSeed: number;
  finished: boolean;
}

export interface ChantInput {
  t: 'tap';
}

/** Taps that did not land a word (strays, too early, too late, taps during their call). */
export const offBeat = (s: Readonly<ChantState>): number => s.taps + s.inert - s.perfect - s.good;
/** Clean hits so far. */
export const hits = (s: Readonly<ChantState>): number => s.perfect + s.good;
/** Strays that cost (after the free ones). */
export const charged = (s: Readonly<ChantState>): number => Math.max(0, s.strays - FREE_STRAYS);
/**
 * The one number: a Perfect counts 1, a Good 3/4, minus charged strays. "Perfect" is what the
 * ring and the verdicts teach, so a steady player beats a loose one even at the same hit count.
 */
export const net = (s: Readonly<ChantState>): number => s.perfect + (3 * s.good) / 4 - charged(s);
export const scoreOf = (s: Readonly<ChantState>): number => POINTS * Math.max(0, net(s));

/** The tug bar (your side, 0..1): half at net 0, full at three stars, empty at minus that. */
export function share(s: Readonly<ChantState>): number {
  const words = Math.max(1, s.notes.length);
  const k = Math.max(-1, Math.min(1, net(s) / (BAR_FULL * words)));
  return 0.5 + 0.5 * k;
}

/** Stars 0..3 from net / words; three also needs HIT_3 of the words on the beat and few strays. */
export function stars(s: Readonly<ChantState>): 0 | 1 | 2 | 3 {
  const words = Math.max(1, s.notes.length);
  const r = net(s) / words;
  if (r >= STAR_3 && hits(s) / words >= HIT_3 && charged(s) <= 1) return 3;
  return r >= STAR_2 ? 2 : r >= STAR_1 ? 1 : 0;
}

const GRADE_BY_STARS: readonly Grade[] = ['lapsed', 'amended', 'carried', 'unanimous'];

/** The chant containing tick t (the first before the round starts, the last after it). */
export function chantAt(s: Readonly<ChantState>, t: number): number {
  let i = 0;
  while (i + 1 < s.chants.length && (s.chants[i + 1] as Chant).tick <= t) i++;
  return i;
}

/** Half-beat positions of a line in your 8-beat answer: twice if it fits in 4 beats. */
export function placements(id: ChantId, quarter: boolean): number[] {
  const steps = quarter ? CHUNKS[id].map((_, k) => 2 * k) : [...STEPS[id]];
  const span = (steps[steps.length - 1] as number) + 2;
  const reps = span <= RESP_BEATS ? 2 : 1;
  const out: number[] = [];
  for (let r = 0; r < reps; r++) for (const st of steps) out.push(st + r * RESP_BEATS);
  return out;
}

/** Pick `n` lines from a pool, never the same line twice running, never an own-tempo line first. */
function pickLines(rng: Rng, pool: readonly ChantId[], n: number): ChantId[] {
  const out: ChantId[] = [];
  for (let i = 0; i < n; i++) {
    const prev = out[out.length - 1];
    const options = pool.filter((x) => x !== prev && (i > 0 || !OWN_TEMPO[x]));
    out.push(rng.pick(options.length ? options : pool));
  }
  return out;
}

/** Beats of a call: just long enough for the rival's line (or the chair's two words). */
export function callBeats(rv: ChantId | null): number {
  if (!rv) return 2;
  const st = STEPS[rv];
  return Math.max(1, Math.ceil(((st[st.length - 1] as number) + 1) / 2));
}

/** A line's own pulse (ticks per beat), or null if it follows the round's tempo. */
export function ownTpb(id: ChantId | null, extraTime: boolean): number | null {
  const o = id ? OWN_TEMPO[id] : undefined;
  return o ? (extraTime ? o.extra : o.tpb) : null;
}

function layout(s: ChantState, picks: { id: ChantId; rv: ChantId | null; bonus: boolean }[], slow: number, extraTime: boolean): void {
  s.chants = [];
  s.notes = [];
  s.beats = [];
  let t = LEAD_IN;
  picks.forEach(({ id, rv, bonus }, c) => {
    const own = ownTpb(id, extraTime);
    const tpb = own ?? Math.round((TEMPO[c] as number) * slow);
    const callTpb = ownTpb(rv, extraTime) ?? tpb;
    const hand = t + callBeats(rv) * callTpb;
    // The hand-over: the lane turns YOURS and the ring counts in three beats; your first word lands
    // on the next beat, after sliding the whole visible track (3 beats >= LEAD_TICKS).
    const resp = hand + COUNT_IN * tpb;
    const quarter = c < QUARTER_CHANTS && own === null;
    const places = placements(id, quarter);
    const respBeats = Math.floor((places[places.length - 1] as number) / 2) + 1;
    const ch: Chant = {
      tick: t, tpb, callTpb, hand, resp, endTick: resp + respBeats * tpb, mine: id, rival: rv, bonus, calls: [],
      first: s.notes.length, count: 0, hits: 0,
    };
    if (rv) {
      const st = STEPS[rv];
      CHUNKS[rv].forEach((text, j) => ch.calls.push({ tick: t + Math.round(((st[j] as number) * callTpb) / 2), text }));
    } else {
      CHAIR_CALL.forEach((text, j) => ch.calls.push({ tick: t + j * tpb, text }));
    }
    const chunks = CHUNKS[id];
    places.forEach((p, i) => {
      s.notes.push({
        tick: resp + Math.round((p * tpb) / 2), chant: c, text: chunks[i % chunks.length] as string, bonus, res: 0, at: 0,
        early: GOOD_T, late: GOOD_T,
      });
      ch.count++;
    });
    for (let bt = t; bt < hand; bt += callTpb) s.beats.push(bt);
    for (let bt = hand; bt < ch.endTick; bt += tpb) s.beats.push(bt);
    s.chants.push(ch);
    t = ch.endTick;
  });
  // Windows never overlap: each side is capped at half the gap to that neighbour.
  s.notes.forEach((n, i) => {
    const a = s.notes[i - 1];
    const b = s.notes[i + 1];
    if (a) n.early = Math.min(GOOD_T, (n.tick - a.tick) / 2);
    if (b) n.late = Math.min(GOOD_T, (b.tick - n.tick) / 2);
  });
  s.end = t + TAIL;
}

function build(s: ChantState, rng: Rng, extraTime: boolean): void {
  const bonusAt = rng.int(2, 3);
  const mine = pickLines(rng, chantsFor(s.faction), CHANTS - 1);
  const rival = pickLines(rng, chantsFor(s.rivalFaction), CHANTS - 1);
  let k = 0;
  const picks = [];
  for (let c = 0; c < CHANTS; c++) {
    const bonus = c === bonusAt;
    picks.push({ id: bonus ? ('six-seven' as ChantId) : (mine[k] as ChantId), rv: bonus ? null : (rival[k] as ChantId), bonus });
    if (!bonus) k++;
  }
  // Short lines make a short round: ease the tempo a touch until it is at least MIN_SECONDS.
  let slow = extraTime ? 1.25 : 1;
  layout(s, picks, slow, extraTime);
  while (s.end < MIN_SECONDS * STEP_HZ * (extraTime ? 1.25 : 1)) layout(s, picks, (slow += 0.02), extraTime);
}

/** The chant whose call (rival's turn) covers tick t, or -1: taps then do nothing. */
export function listening(s: Readonly<ChantState>, t: number): boolean {
  if (t < LEAD_IN) return true;
  const ch = s.chants[chantAt(s, t)];
  return !!ch && t >= ch.tick && t < ch.hand;
}

function addMoment(s: ChantState, ctx: MinigameContext, slug: string): void {
  const key = `chant:${slug}` as MomentKey;
  if (s.moments.includes(key)) return;
  s.moments.push(key);
  ctx.fx('moment', { key });
}

function settle(s: ChantState, n: Note, ctx: MinigameContext): void {
  const ch = s.chants[n.chant] as Chant;
  if (n.res === 1 || n.res === 2) ch.hits++;
  const last = s.notes.indexOf(n) === ch.first + ch.count - 1;
  if (last && ch.hits === ch.count && ch.count > 0) {
    const m = CHANT_MOMENTS[ch.mine];
    if (m) addMoment(s, ctx, m);
    if (ch.bonus) ctx.fx('sixseven', { chant: n.chant });
  }
}

function verdict(s: ChantState, j: Judge, dir: -1 | 0 | 1): void {
  s.judge = j;
  s.judgeDir = dir;
  s.judgeTick = s.tick;
}

/** Words whose Good window has fully passed are missed. */
function expire(s: ChantState, ctx: MinigameContext): void {
  for (let n = s.notes[s.next]; n && n.tick + n.late < s.tick; n = s.notes[s.next]) {
    n.res = 3;
    n.at = s.tick;
    s.next++;
    s.missed++;
    s.combo = 0;
    verdict(s, 'miss', 0);
    ctx.fx('miss');
    settle(s, n, ctx);
  }
}

function tap(s: ChantState, ctx: MinigameContext): void {
  // During the demo and the rival's call your lane is empty: a tap only wobbles the ring.
  if (listening(s, s.tick)) {
    s.lastInert = s.tick;
    s.inert++;
    return;
  }
  s.taps++;
  s.lastTap = s.tick;
  const n = s.notes[s.next];
  const prev = s.notes[s.next - 1];
  const ahead = n ? n.tick - s.tick : Infinity;
  const behind = prev ? s.tick - prev.tick : Infinity;
  // Just after a missed word (and nearer to it than to the next one): absorbed, no cost.
  if (prev && prev.res === 3 && behind <= prev.late + ABSORB_T && behind < ahead) {
    s.absorbed++;
    verdict(s, 'late', 1);
    return;
  }
  // A re-tap nearer the word just taken, and better timed than the tap that took it: that earlier
  // tap was late for the word before (fast pairs), so this is this word's own tap. No cost.
  if (prev && prev.res !== 3 && prev.at < s.tick && behind < ahead && Math.abs(behind) < Math.abs(prev.at - prev.tick)) {
    s.absorbed++;
    return;
  }
  // (The pending word is always the nearest unjudged one: words expire at half the gap.)
  if (n && ahead <= CLAIM_T) {
    const off = s.tick - n.tick;
    n.at = s.tick;
    s.next++;
    if (off >= -n.early && off <= n.late) {
      const perfect = Math.abs(off) <= PERFECT_T;
      n.res = perfect ? 1 : 2;
      s.combo++;
      s.bestCombo = Math.max(s.bestCombo, s.combo);
      if (perfect) s.perfect++;
      else s.good++;
      if (n.bonus) s.bonusHits++;
      s.lastHitTick = s.tick;
      verdict(s, perfect ? 'perfect' : 'good', perfect ? 0 : off < 0 ? -1 : 1);
      ctx.fx('hit', { bonus: n.bonus, perfect });
    } else {
      // Too early: this word is spent (one tap, one word).
      n.res = 3;
      s.missed++;
      s.combo = 0;
      verdict(s, 'early', -1);
    }
    settle(s, n, ctx);
    return;
  }
  s.strays++;
  s.combo = 0;
  s.lastStrayTick = s.tick;
  verdict(s, s.strays <= FREE_STRAYS ? 'free' : 'stray', 0);
  ctx.fx('stray', { free: s.strays <= FREE_STRAYS });
}

export const chantSim: MinigameSim<ChantState, ChantInput> = {
  init(ctx) {
    const rng = ctx.rng;
    const others = FACTION_IDS.filter((f) => f !== ctx.faction);
    const s: ChantState = {
      tick: 0,
      end: 0,
      faction: ctx.faction,
      rivalFaction: rng.pick(others),
      chants: [],
      notes: [],
      beats: [],
      next: 0,
      taps: 0,
      perfect: 0,
      good: 0,
      missed: 0,
      strays: 0,
      absorbed: 0,
      combo: 0,
      bestCombo: 0,
      judge: null,
      judgeDir: 0,
      judgeTick: -999,
      lastHitTick: -999,
      lastStrayTick: -999,
      lastTap: -999,
      lastInert: -999,
      inert: 0,
      bonusHits: 0,
      moments: [],
      quipSeed: rng.int(0, 1 << 20),
      finished: false,
    };
    build(s, rng.fork('chants'), ctx.extraTime);
    return s;
  },

  step(s, inputs, ctx) {
    if (s.finished) return;
    expire(s, ctx);
    for (const i of inputs) if (i.t === 'tap') tap(s, ctx);
    // The metronome: a soft tick on every beat that has no word of yours on it (your hit is the
    // sound on the others), so cues never stack.
    if (s.beats.includes(s.tick) && !s.notes.some((n) => n.tick === s.tick)) ctx.fx('beat');
    s.tick++;
    if (s.tick >= s.end) {
      expire(s, ctx);
      s.finished = true;
      ctx.fx(stars(s) >= 2 ? 'win' : 'lose');
    }
  },

  // No clock and no score chip: the "Chant 2 of 4" pips and the tug bar are the progress.
  hud: () => ({ timeLeft: null, score: null }),

  done: (s) => s.finished,

  result(s): MinigameResult {
    const score = scoreOf(s);
    const st = stars(s);
    const idle = s.taps === 0;
    const copy = MINIGAMES.chant;
    const missedBonus = s.notes.some((n) => n.bonus && n.res === 3);
    const hoarse = (q: string): boolean => q.startsWith('Hoarse') || q.startsWith('Volume share: rounding');
    let pool: string[];
    if (idle) pool = copy.lose.filter((q) => q.includes('lunch'));
    else if (st === 0) pool = copy.lose.filter(hoarse);
    else if (st === 1) pool = copy.lose.filter((q) => !hoarse(q) && !q.includes('lunch') && (missedBonus || !q.includes('4.67')));
    else {
      const sixSeven = s.moments.includes('chant:six-seven');
      pool = copy.win.filter(
        (q) => (sixSeven || !q.startsWith('Six seven')) && (st === 3 || !(q.includes('Unanimously') || q.startsWith('Perfect'))),
      );
    }
    // Tapping over the words: say so, and list the strays first.
    const selfDrowned = !idle && s.strays > hits(s);
    const quip = selfDrowned ? 'Drowned out by your own tapping.' : pool[s.quipSeed % Math.max(1, pool.length)] ?? 'Volume share: rounding error.';
    const beat = { label: 'On the beat', value: `${hits(s)} of ${s.notes.length}` };
    // Every tap that did not land a word: strays (free ones too), too early, too late and taps
    // during their call. The card counts what the player did, not what it cost.
    const stray = { label: 'Off-beat taps', value: String(offBeat(s)) };
    return {
      score,
      grade: GRADE_BY_STARS[st] as Grade,
      gradeLabel: st === 0 && !idle ? 'Drowned out' : undefined,
      quip,
      stats: selfDrowned ? [stray, beat] : [beat, stray],
      moments: [...s.moments],
      numbers: Math.round(score / 10),
    };
  },
};
