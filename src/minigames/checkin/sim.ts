/**
 * M5 Check-in — the reference sim. Pure and deterministic: no DOM, no three.js.
 *
 * Round: the wait (keep to the shade) -> the bag (find the real $50) -> hand-over (seal the ID in
 * the lanyard sleeve, hand over the cash, trace the Code of Conduct signature) -> key and towel.
 * Coordinates are stage pixels (STAGE_W x STAGE_H, origin top-left).
 */
import type { FactionId, MomentKey } from '../../sim/ids';
import {
  STEP_DT,
  STEP_HZ,
  gradeFor,
  roundTicks,
  type DepositDock,
  type HudState,
  type MinigameContext,
  type MinigameResult,
  type MinigameSim,
} from '../../sim/minigame';
import { clamp, inRect, traceScore, type Pt, type Rect } from '../../sim/geom';
import type { Rng } from '../../sim/rng';

// ---------------------------------------------------------------- inputs

/** Abstract pointer input: the view forwards finger down/move/up in stage coordinates. */
export type CheckinInput =
  | { t: 'down'; x: number; y: number }
  | { t: 'move'; x: number; y: number }
  | { t: 'up'; x: number; y: number };

// ---------------------------------------------------------------- tuning

export const ROUND_SECONDS = 75;
export const WAIT_SECONDS = 7;
export const PENALTY_SECONDS = 3;
const TAP_MAX_MOVE = 6;
const TAP_MAX_TICKS = 24;

/** Layout (stage px). Exported so the view draws exactly what the sim hit-tests. */
export const LAYOUT = {
  /** Wait phase: the queue walkway the delegate shuffles along. */
  queueY: 214,
  queueMinX: 16,
  queueMaxX: 164,
  playerSpeed: 70, // px/s
  oj: { x: 128, y: 150, w: 16, h: 18 } as Rect,
  ojWindow: [2.2, 5.6] as const, // seconds into the wait
  /** Bag phase: the open bag interior. */
  bag: { x: 8, y: 58, w: 164, h: 222 } as Rect,
  /** Hand-over phase. */
  sleeve: { x: 16, y: 70, w: 60, h: 44 } as Rect,
  idStart: { x: 104, y: 84, w: 42, h: 28 } as Rect,
  tray: { x: 96, y: 28, w: 72, h: 30 } as Rect,
  cashStart: { x: 20, y: 128, w: 44, h: 22 } as Rect,
  sheet: { x: 12, y: 160, w: 156, h: 116 } as Rect,
  signTolerance: 7,
};

export type ItemKind =
  | 'n50' | 'n20' | 'n5' | 'fake50' | 'corner'
  | 'charger' | 'snacks' | 'policy' | 'socks' | 'flavour';

export interface BagItem {
  id: number;
  kind: ItemKind;
  /** Label for flavour clutter (faction specific), e.g. 'PROXY FORMS'. */
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  /** Removed from the bag (taken into hand). */
  taken: boolean;
  /** A rejected decoy: greyed, stays in the bag. */
  rejected: boolean;
}

export type Phase = 'wait' | 'bag' | 'handover' | 'outro' | 'done';
export type HandStep = 'sleeve' | 'cash' | 'sign';

export interface CheckinState {
  faction: FactionId;
  phase: Phase;
  tick: number;
  phaseTick: number;
  limitTicks: number;
  penaltyTicks: number;
  // pointer
  ptr: { down: boolean; x: number; y: number; x0: number; y0: number; t0: number; moved: number };
  // wait
  playerX: number;
  targetX: number;
  shadeX: number;
  shadeW: number;
  shadeTicks: number;
  waitTicks: number;
  ojState: 'none' | 'offered' | 'drunk' | 'gone';
  // bag
  items: BagItem[];
  grabbed: number; // item id or -1
  grabDx: number;
  grabDy: number;
  twenties: number;
  paid: 'none' | '50' | '3x20';
  mistakes: number;
  // hand-over
  step: HandStep;
  idCard: Rect;
  sealed: boolean;
  misdrops: number;
  cash: Rect;
  cashHanded: boolean;
  signPath: Pt[];
  stroke: Pt[];
  signed: boolean;
  signScore: number;
  holding: 'none' | 'id' | 'cash' | 'pen';
  // feedback
  msg: string;
  msgTicks: number;
  moments: MomentKey[];
  docks: DepositDock[];
  finished: boolean;
  finishTick: number;
}

// ---------------------------------------------------------------- set-up

const CLUTTER: { kind: ItemKind; label: string; w: number; h: number }[] = [
  { kind: 'charger', label: 'CHARGER', w: 40, h: 26 },
  { kind: 'snacks', label: 'SNACKS', w: 48, h: 34 },
  { kind: 'policy', label: 'POLICY BOOK', w: 70, h: 50 },
  { kind: 'socks', label: 'SOCKS', w: 38, h: 30 },
];

/** Faction flavour: one extra bag item each (PROPOSAL M5). Regional instead has cash on top. */
const FLAVOUR: Record<FactionId, { label: string; w: number; h: number } | null> = {
  salt: { label: 'PAPERS', w: 62, h: 44 },
  unity: { label: 'PROXY FORMS', w: 64, h: 40 },
  left: { label: 'BADGES', w: 44, h: 34 },
  grassroots: { label: 'BANNER', w: 66, h: 28 },
  regional: null,
  observer: { label: 'OBSERVER GUIDE', w: 66, h: 40 },
  media: { label: 'NOTEPAD', w: 40, h: 46 },
  liberal: { label: 'EARPLUGS', w: 38, h: 26 },
};

const NOTE_W = 40;
const NOTE_H = 20;

function placeNotes(rng: Rng): BagItem[] {
  const kinds: ItemKind[] = ['n50', 'n20', 'n20', 'n20', 'n5', 'fake50', 'corner'];
  const bag = LAYOUT.bag;
  const items: BagItem[] = [];
  // A 3 x 3 grid of slots with jitter keeps notes from fully hiding each other.
  const slots = rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  kinds.forEach((kind, i) => {
    const slot = slots[i] as number;
    const cw = (bag.w - NOTE_W - 8) / 2;
    const ch = (bag.h - NOTE_H - 8) / 2;
    const w = kind === 'corner' ? 18 : NOTE_W;
    const h = kind === 'corner' ? 14 : NOTE_H;
    items.push({
      id: i,
      kind,
      label: '',
      x: Math.round(bag.x + 4 + (slot % 3) * cw + rng.range(-6, 6)),
      y: Math.round(bag.y + 4 + Math.floor(slot / 3) * ch + rng.range(-8, 8)),
      w,
      h,
      z: i,
      taken: false,
      rejected: false,
    });
  });
  return items;
}

function makeSignPath(rng: Rng): Pt[] {
  const s = LAYOUT.sheet;
  const pts: Pt[] = [];
  const baseY = s.y + 76;
  const n = 7;
  for (let i = 0; i < n; i++) {
    const x = s.x + 18 + (i * (s.w - 36)) / (n - 1);
    const y = baseY + (i % 2 === 0 ? -1 : 1) * rng.range(5, 11);
    pts.push({ x: Math.round(x), y: Math.round(y) });
  }
  return pts;
}

export function initCheckin(ctx: MinigameContext): CheckinState {
  const rng = ctx.rng;
  const items = placeNotes(rng);
  const flavour = FLAVOUR[ctx.faction];
  const clutter = flavour ? [...CLUTTER, { kind: 'flavour' as ItemKind, ...flavour }] : CLUTTER;
  const bag = LAYOUT.bag;
  const real = items.find((i) => i.kind === 'n50') as BagItem;
  let z = 100;
  clutter.forEach((c, i) => {
    let x: number;
    let y: number;
    if (i < 2) {
      // The first two clutter items always land over the real $50.
      x = real.x + real.w / 2 - c.w / 2 + rng.range(-10, 10);
      y = real.y + real.h / 2 - c.h / 2 + rng.range(-8, 8);
    } else {
      x = rng.range(bag.x, bag.x + bag.w - c.w);
      y = rng.range(bag.y, bag.y + bag.h - c.h);
    }
    items.push({
      id: items.length,
      kind: c.kind,
      label: c.label,
      x: Math.round(clamp(x, bag.x, bag.x + bag.w - c.w)),
      y: Math.round(clamp(y, bag.y, bag.y + bag.h - c.h)),
      w: c.w,
      h: c.h,
      z: z++,
      taken: false,
      rejected: false,
    });
  });
  // Regional flavour: exact cash right on top.
  if (ctx.faction === 'regional') real.z = 1000;

  return {
    faction: ctx.faction,
    phase: 'wait',
    tick: 0,
    phaseTick: 0,
    limitTicks: roundTicks(ROUND_SECONDS, ctx.extraTime),
    penaltyTicks: 0,
    ptr: { down: false, x: 0, y: 0, x0: 0, y0: 0, t0: 0, moved: 0 },
    playerX: 40,
    targetX: 40,
    shadeX: 130,
    shadeW: 76,
    shadeTicks: 0,
    waitTicks: 0,
    ojState: 'none',
    items,
    grabbed: -1,
    grabDx: 0,
    grabDy: 0,
    twenties: 0,
    paid: 'none',
    mistakes: 0,
    step: 'sleeve',
    idCard: { ...LAYOUT.idStart },
    sealed: false,
    misdrops: 0,
    cash: { ...LAYOUT.cashStart },
    cashHanded: false,
    signPath: makeSignPath(rng),
    stroke: [],
    signed: false,
    signScore: 0,
    holding: 'none',
    msg: 'Shuffle into the shade',
    msgTicks: 150,
    moments: [],
    docks: [],
    finished: false,
    finishTick: 0,
  };
}

// ---------------------------------------------------------------- helpers

export function timeLeftTicks(s: Readonly<CheckinState>): number {
  return Math.max(0, s.limitTicks - s.tick - s.penaltyTicks);
}

/** Shade band on the queue walkway at the current moment of the wait. */
export function shadeRect(s: Readonly<CheckinState>): Rect {
  return { x: s.shadeX - s.shadeW / 2, y: LAYOUT.queueY - 10, w: s.shadeW, h: 20 };
}

/** Topmost bag item under a point, or undefined. */
export function topItemAt(s: Readonly<CheckinState>, p: Pt): BagItem | undefined {
  let best: BagItem | undefined;
  for (const it of s.items) {
    if (it.taken || !inRect(p, it)) continue;
    if (!best || it.z > best.z) best = it;
  }
  return best;
}

export function isNote(k: ItemKind): boolean {
  return k === 'n50' || k === 'n20' || k === 'n5' || k === 'fake50' || k === 'corner';
}

function say(s: CheckinState, msg: string, seconds = 1.6): void {
  s.msg = msg;
  s.msgTicks = Math.round(seconds * STEP_HZ);
}

function moment(s: CheckinState, slug: string): void {
  const key = `checkin:${slug}` as MomentKey;
  if (!s.moments.includes(key)) s.moments.push(key);
}

function setPhase(s: CheckinState, p: Phase): void {
  s.phase = p;
  s.phaseTick = 0;
  s.grabbed = -1;
  s.holding = 'none';
}

function penalise(s: CheckinState, ctx: MinigameContext, msg: string): void {
  s.mistakes++;
  s.penaltyTicks += PENALTY_SECONDS * STEP_HZ;
  say(s, msg);
  ctx.fx('bad', { penalty: PENALTY_SECONDS });
}

// ---------------------------------------------------------------- pointer handling per phase

function onDown(s: CheckinState, p: Pt, ctx: MinigameContext): void {
  if (s.phase === 'wait') {
    s.targetX = clamp(p.x, LAYOUT.queueMinX, LAYOUT.queueMaxX);
    if (s.ojState === 'offered' && inRect(p, LAYOUT.oj, 4)) {
      s.ojState = 'drunk';
      moment(s, 'warm-oj');
      say(s, 'Warm orange juice. Hour four.');
      ctx.fx('tap');
    }
  } else if (s.phase === 'bag') {
    const it = topItemAt(s, p);
    if (it && !isNote(it.kind)) {
      s.grabbed = it.id;
      s.grabDx = p.x - it.x;
      s.grabDy = p.y - it.y;
      it.z = 100 + s.tick; // lift to top
    }
  } else if (s.phase === 'handover') {
    if (s.step === 'sleeve' && inRect(p, s.idCard, 4)) s.holding = 'id';
    else if (s.step === 'cash' && inRect(p, s.cash, 4)) s.holding = 'cash';
    else if (s.step === 'sign' && inRect(p, LAYOUT.sheet)) {
      s.holding = 'pen';
      s.stroke = [{ x: p.x, y: p.y }];
    }
    if (s.holding !== 'none') {
      s.grabDx = p.x;
      s.grabDy = p.y;
    }
  }
}

function onMove(s: CheckinState, p: Pt, last: Pt): void {
  if (s.phase === 'wait') {
    s.targetX = clamp(p.x, LAYOUT.queueMinX, LAYOUT.queueMaxX);
  } else if (s.phase === 'bag' && s.grabbed >= 0) {
    const it = s.items[s.grabbed] as BagItem;
    const bag = LAYOUT.bag;
    it.x = Math.round(clamp(p.x - s.grabDx, bag.x - it.w / 2, bag.x + bag.w - it.w / 2));
    it.y = Math.round(clamp(p.y - s.grabDy, bag.y - it.h / 2, bag.y + bag.h - it.h / 2));
  } else if (s.phase === 'handover') {
    const dx = p.x - last.x;
    const dy = p.y - last.y;
    if (s.holding === 'id') {
      s.idCard.x += dx;
      s.idCard.y += dy;
    } else if (s.holding === 'cash') {
      s.cash.x += dx;
      s.cash.y += dy;
    } else if (s.holding === 'pen' && s.stroke.length < 400) {
      s.stroke.push({ x: p.x, y: p.y });
    }
  }
}

function onUp(s: CheckinState, p: Pt, ctx: MinigameContext): void {
  const isTap = s.ptr.moved <= TAP_MAX_MOVE && s.tick - s.ptr.t0 <= TAP_MAX_TICKS;
  if (s.phase === 'bag') {
    s.grabbed = -1;
    if (isTap) tapBag(s, p, ctx);
  } else if (s.phase === 'handover') {
    if (s.holding === 'id') {
      const c = { x: s.idCard.x + s.idCard.w / 2, y: s.idCard.y + s.idCard.h / 2 };
      if (inRect(c, LAYOUT.sleeve, 6)) {
        s.sealed = true;
        s.step = 'cash';
        say(s, 'Sealed. No fiddling.');
        ctx.fx('good');
      } else {
        s.misdrops++;
        s.idCard = { ...LAYOUT.idStart };
        if (s.misdrops === 2) {
          s.docks.push({ amount: 10, reason: 'Fiddled lanyard sleeve' });
          moment(s, 'fiddled-sleeve');
          say(s, 'Security noticed the fiddling. -$10');
          ctx.fx('bad');
        } else {
          say(s, 'Into the sleeve, please');
          ctx.fx('tap');
        }
      }
    } else if (s.holding === 'cash') {
      const c = { x: s.cash.x + s.cash.w / 2, y: s.cash.y + s.cash.h / 2 };
      if (inRect(c, LAYOUT.tray, 8)) {
        s.cashHanded = true;
        s.step = 'sign';
        say(s, s.paid === '50' ? 'One $50. Lovely.' : "Three twenties? We'll hold the sixty.", 2);
        ctx.fx(s.paid === '50' ? 'good' : 'bad');
      } else {
        s.cash = { ...LAYOUT.cashStart };
      }
    } else if (s.holding === 'pen') {
      const r = traceScore(s.stroke, s.signPath, LAYOUT.signTolerance);
      if (r.coverage >= 0.6) {
        s.signed = true;
        s.signScore = r.score;
        say(s, 'Code of Conduct signed');
        ctx.fx('good');
        setPhase(s, 'outro');
      } else {
        s.stroke = [];
        say(s, 'Follow the dotted line');
        ctx.fx('bad');
      }
    }
    s.holding = 'none';
  }
}

function tapBag(s: CheckinState, p: Pt, ctx: MinigameContext): void {
  const it = topItemAt(s, p);
  if (!it || !isNote(it.kind)) return;
  if (it.rejected) return;
  switch (it.kind) {
    case 'n50':
      it.taken = true;
      s.paid = '50';
      moment(s, 'found-fifty');
      say(s, 'The $50. The real one.');
      ctx.fx('good');
      setPhase(s, 'handover');
      break;
    case 'n20':
      it.taken = true;
      s.twenties++;
      ctx.fx('tap');
      if (s.twenties >= 3) {
        s.paid = '3x20';
        moment(s, 'three-twenties');
        s.docks.push({ amount: 10, reason: 'Three twenties, held sixty' });
        say(s, 'Three twenties. That will do. Sort of.');
        setPhase(s, 'handover');
      } else {
        say(s, `$20 x ${s.twenties}. Not a fifty.`);
      }
      break;
    case 'n5':
      it.rejected = true;
      penalise(s, ctx, "That's a $5.");
      break;
    case 'fake50':
      it.rejected = true;
      penalise(s, ctx, 'Board-game money. Nice try.');
      break;
    case 'corner':
      it.rejected = true;
      penalise(s, ctx, 'Just a folded corner.');
      break;
    default:
      break;
  }
}

// ---------------------------------------------------------------- step

export function stepCheckin(s: CheckinState, inputs: readonly CheckinInput[], ctx: MinigameContext): void {
  if (s.phase === 'done') return;

  for (const inp of inputs) {
    const p = { x: inp.x, y: inp.y };
    if (inp.t === 'down') {
      s.ptr = { down: true, x: p.x, y: p.y, x0: p.x, y0: p.y, t0: s.tick, moved: 0 };
      onDown(s, p, ctx);
    } else if (inp.t === 'move') {
      if (!s.ptr.down) continue;
      const last = { x: s.ptr.x, y: s.ptr.y };
      s.ptr.moved = Math.max(s.ptr.moved, Math.hypot(p.x - s.ptr.x0, p.y - s.ptr.y0));
      s.ptr.x = p.x;
      s.ptr.y = p.y;
      onMove(s, p, last);
    } else {
      if (!s.ptr.down) continue;
      s.ptr.down = false;
      onUp(s, p, ctx);
    }
  }

  s.tick++;
  s.phaseTick++;
  if (s.msgTicks > 0) s.msgTicks--;

  if (s.phase === 'wait') {
    const t = s.phaseTick / STEP_HZ;
    const k = clamp(t / WAIT_SECONDS, 0, 1);
    // The sun moves: the shade drifts west and shrinks.
    s.shadeX = 132 - 84 * k;
    s.shadeW = 76 - 40 * k;
    const dx = s.targetX - s.playerX;
    const stepPx = LAYOUT.playerSpeed * STEP_DT;
    s.playerX += Math.abs(dx) <= stepPx ? dx : Math.sign(dx) * stepPx;
    const shade = shadeRect(s);
    if (s.playerX >= shade.x && s.playerX <= shade.x + shade.w) s.shadeTicks++;
    s.waitTicks++;
    if (s.ojState === 'none' && t >= LAYOUT.ojWindow[0]) {
      s.ojState = 'offered';
      ctx.fx('tick');
    }
    if (s.ojState === 'offered' && t >= LAYOUT.ojWindow[1]) s.ojState = 'gone';
    if (s.phaseTick % STEP_HZ === 0) ctx.fx('tick');
    if (t >= WAIT_SECONDS) {
      setPhase(s, 'bag');
      say(s, 'Find the $50. Not 3 x $20.', 2);
    }
  } else if (s.phase === 'outro') {
    if (s.phaseTick >= STEP_HZ * 1.2) finish(s, ctx);
  }

  const ph = s.phase as Phase; // finish() may have changed it above
  if (ph !== 'done' && ph !== 'outro' && timeLeftTicks(s) <= 0) {
    moment(s, 'late');
    finish(s, ctx);
  }
}

function finish(s: CheckinState, ctx: MinigameContext): void {
  s.finished = s.phase === 'outro';
  s.finishTick = s.tick;
  setPhase(s, 'done');
  ctx.fx(s.finished && s.paid === '50' ? 'win' : 'lose');
}

// ---------------------------------------------------------------- scoring

export interface ScoreParts {
  completion: number;
  time: number;
  shade: number;
  signature: number;
  oj: number;
  mistakes: number;
  twenties: number;
}

export function scoreParts(s: Readonly<CheckinState>): ScoreParts {
  const shadeShare = s.waitTicks > 0 ? s.shadeTicks / s.waitTicks : 0;
  const progress = s.finished ? 1 : s.cashHanded ? 0.6 : s.sealed ? 0.45 : s.paid !== 'none' ? 0.3 : 0;
  return {
    completion: Math.round(300 * progress),
    time: s.finished ? Math.round((timeLeftTicks(s) / STEP_HZ) * 6) : 0,
    shade: Math.round(shadeShare * 100),
    signature: Math.round(s.signScore * 200),
    oj: s.ojState === 'drunk' ? 20 : 0,
    mistakes: -25 * s.mistakes,
    twenties: s.paid === '3x20' ? -100 : 0,
  };
}

export function liveScore(s: Readonly<CheckinState>): number {
  const p = scoreParts(s);
  return Math.max(0, p.completion + p.time + p.shade + p.signature + p.oj + p.mistakes + p.twenties);
}

const fmt = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

export function resultCheckin(s: Readonly<CheckinState>): MinigameResult {
  const score = liveScore(s);
  const stats = [
    { label: 'Time left', value: s.finished ? fmt(timeLeftTicks(s) / STEP_HZ) : '0:00' },
    { label: 'In the shade', value: `${Math.round((s.waitTicks ? s.shadeTicks / s.waitTicks : 0) * 100)}%` },
    { label: 'Wrong notes', value: String(s.mistakes) },
  ];
  const base = { score, stats, moments: [...s.moments], depositDocks: [...s.docks] };
  if (!s.finished) {
    return { ...base, grade: 'lapsed', quip: 'Check-in closed. Late arrivals check in on the floor.' };
  }
  if (s.paid === '3x20') {
    return {
      ...base,
      grade: 'amended',
      gradeLabel: "We'll hold the full $60",
      quip: 'Three twenties. They will hold the sixty, thanks.',
      headline: 'Delegate discovers there is no ATM',
    };
  }
  const grade = gradeFor(score, [300, 600, 800]);
  const quip =
    grade === 'unanimous'
      ? 'Lanyard sealed, key and towel. Deposit safe, for now.'
      : grade === 'carried'
        ? 'Checked in. The orange juice was warm. So were you.'
        : 'Checked in, eventually. The bus driver remembers you.';
  return { ...base, grade, quip };
}

export function hudCheckin(s: Readonly<CheckinState>): HudState {
  const status =
    s.phase === 'wait' ? 'Stay in the shade'
      : s.phase === 'bag' ? (s.twenties > 0 ? `Find the $50 ($20 x ${s.twenties})` : 'Find the $50')
        : s.phase === 'handover'
          ? s.step === 'sleeve' ? 'Seal your ID' : s.step === 'cash' ? 'Hand over the cash' : 'Sign the Code'
          : 'Key and towel';
  return { timeLeft: timeLeftTicks(s) / STEP_HZ, score: liveScore(s), status };
}

export const checkinSim: MinigameSim<CheckinState, CheckinInput> = {
  init: initCheckin,
  step: stepCheckin,
  hud: hudCheckin,
  done: (s) => s.phase === 'done',
  result: resultCheckin,
};
