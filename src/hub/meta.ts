/**
 * Hub-owned meta systems that live across scenes: NatCon Bingo (listens to every moment, also
 * during minigames), Lanyard Kit progress, best grades and the last round's outcome.
 * Installed once (`installMeta`) the first time the hub starts.
 */
import { events } from '../sim/events';
import type { MinigameId, MomentKey } from '../sim/ids';
import type { Grade } from '../sim/minigame';
import { KIT_ITEMS } from '../data/content/collectibles';
import { KIT_EXCLUDED } from '../data/hub';
import { loadSave, updateSave, flushSave } from '../view/store';
import { applyMoment, dealCard, type Square } from './bingo';

export interface HubNotice {
  kind: 'line' | 'full' | 'tick';
  text: string;
}

/** Kit items that are on the map (content order). */
export const KIT_ON_MAP = KIT_ITEMS.filter((k) => !KIT_EXCLUDED.includes(k.id) && !/orange juice/i.test(k.name + k.caption));

let installed = false;
let card: Square[] = [];
const noticeListeners = new Set<(n: HubNotice) => void>();

/** Outcome of the last finished round this visit (for afterWin / afterLose barks). */
export const lastRound: { id: MinigameId | null; won: boolean; at: number } = { id: null, won: false, at: -1 };

const GRADE_KEY = 'natcon.hubGrades';
const GRADE_RANK: Record<Grade, number> = { lapsed: 0, amended: 1, carried: 2, unanimous: 3 };
let grades: Partial<Record<MinigameId, Grade>> = {};

function readGrades(): void {
  try {
    const raw = JSON.parse(localStorage.getItem(GRADE_KEY) ?? '{}') as Record<string, unknown>;
    grades = {};
    for (const [k, v] of Object.entries(raw)) if (typeof v === 'string' && v in GRADE_RANK) grades[k as MinigameId] = v as Grade;
  } catch {
    grades = {};
  }
}
function writeGrades(): void {
  try {
    localStorage.setItem(GRADE_KEY, JSON.stringify(grades));
  } catch {
    /* storage full or blocked: grades are cosmetic */
  }
}

export function bestGrade(id: MinigameId): Grade | null {
  return grades[id] ?? null;
}

export function currentCard(): Square[] {
  if (!card.length) {
    const s = loadSave();
    card = dealCard(s.bingo.seed, s.bingo.cards);
  }
  return card;
}

export function onNotice(fn: (n: HubNotice) => void): () => void {
  noticeListeners.add(fn);
  return () => noticeListeners.delete(fn);
}
const notice = (n: HubNotice): void => {
  for (const f of [...noticeListeners]) f(n);
};

function onMoment(key: MomentKey): void {
  const c = currentCard();
  let out: ReturnType<typeof applyMoment> = { ticked: [], lines: [], full: false };
  updateSave((s) => {
    out = applyMoment(c, s.bingo.ticked, key);
  });
  if (!out.ticked.length) return;
  for (const sq of out.ticked) events.emit('bingo:tick', { square: sq });
  const label = c.find((s) => s.id === out.ticked[0])?.label ?? '';
  if (out.lines.length) {
    for (const l of out.lines) events.emit('bingo:line', { squares: l.map((i) => (c[i] as Square).id) });
  }
  if (out.full) {
    const s = updateSave((sv) => {
      sv.bingo.cards += 1;
      sv.bingo.pins += 1;
      sv.bingo.ticked = [];
    });
    card = dealCard(s.bingo.seed, s.bingo.cards);
    events.emit('bingo:full', { cards: s.bingo.cards });
    notice({ kind: 'full', text: 'Bingo! Bingo! Fresh card dealt.' });
  } else if (out.lines.length) notice({ kind: 'line', text: 'Carried! A bingo line.' });
  else notice({ kind: 'tick', text: `Bingo: ${label}` });
  flushSave();
}

/** Clip a kit item on. Returns false if it was already on the lanyard. */
export function collectKit(id: string): boolean {
  const s = loadSave();
  if (s.kit.includes(id)) return false;
  const first = s.kit.length === 0;
  updateSave((sv) => {
    sv.kit.push(id);
  });
  const count = loadSave().kit.length;
  events.emit('kit:collect', { item: id, count });
  if (first) events.emit('moment', { key: 'hub:kit-first' });
  if (kitComplete()) {
    events.emit('kit:complete', {});
    events.emit('moment', { key: 'hub:kit-full' });
  }
  flushSave();
  return true;
}

export function kitComplete(): boolean {
  const have = loadSave().kit;
  return KIT_ON_MAP.every((k) => have.includes(k.id));
}

export function installMeta(): void {
  if (installed) return;
  installed = true;
  readGrades();
  events.on('moment', ({ key }) => onMoment(key));
  events.on('minigame:finish', ({ id, result, newBest }) => {
    lastRound.id = id;
    lastRound.won = result.grade !== 'lapsed';
    lastRound.at = performance.now() / 1000;
    const prev = grades[id];
    if (newBest || !prev || GRADE_RANK[result.grade] > GRADE_RANK[prev]) {
      grades[id] = !prev || GRADE_RANK[result.grade] > GRADE_RANK[prev] || newBest ? result.grade : prev;
      writeGrades();
    }
  });
}
