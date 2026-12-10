import { isFactionId, isMinigameId, type BingoSquareId, type FactionId, type KitItemId, type MinigameId } from './ids';

/**
 * Versioned save (K3). Pure: (de)serialisation, migration and normalisation only. The view-side
 * store (src/view/store.ts) owns localStorage. Rule: never throw on bad input; anything
 * unreadable falls back to defaults field by field.
 *
 * To change the format: bump SAVE_VERSION, add a migration step to MIGRATIONS that converts the
 * previous version's raw object, and default the new field in normalizeSave().
 */
export const SAVE_VERSION = 2;
export const SAVE_KEY = 'natcon.save';

export interface Settings {
  sound: boolean;
  haptics: boolean;
  reduceMotion: boolean;
  /** Mirror thumb controls for left-handed play. */
  leftHand: boolean;
  /** "+50% time" in minigames. */
  extraTime: boolean;
}

/** Optional look (set-up). Indices into the character builder's option lists. */
export interface Look {
  skin: number;
  hair: number;
  hairStyle: number;
  glasses: boolean;
  tote: boolean;
}

export interface Profile {
  /** null until set-up is done or skipped ("Just play" picks one). */
  faction: FactionId | null;
  /** Optional name; '' when not set. At most 16 characters. */
  name: string;
  look: Look;
  setupDone: boolean;
}

export interface SaveData {
  version: number;
  settings: Settings;
  profile: Profile;
  /** Personal best per minigame. */
  best: Partial<Record<MinigameId, number>>;
  /** Rounds played per minigame ("played" stamp when > 0). */
  plays: Partial<Record<MinigameId, number>>;
  /** Minigames whose tutorial card has been seen. */
  tutorialSeen: Partial<Record<MinigameId, true>>;
  /** R5 Numbers tally (only goes up). */
  numbers: number;
  /** H6 Lanyard Kit: collected item ids. */
  kit: KitItemId[];
  /** H8 NatCon Bingo. */
  bingo: { seed: number; ticked: BingoSquareId[]; cards: number; pins: number };
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  haptics: true,
  reduceMotion: false,
  leftHand: false,
  extraTime: false,
};

export const DEFAULT_LOOK: Look = { skin: 1, hair: 1, hairStyle: 0, glasses: false, tote: false };

export function defaultSave(bingoSeed = 1): SaveData {
  return {
    version: SAVE_VERSION,
    settings: { ...DEFAULT_SETTINGS },
    profile: { faction: null, name: '', look: { ...DEFAULT_LOOK }, setupDone: false },
    best: {},
    plays: {},
    tutorialSeen: {},
    numbers: 0,
    kit: [],
    bingo: { seed: bingoSeed >>> 0, ticked: [], cards: 0, pins: 0 },
  };
}

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
const num = (v: unknown, d: number, lo = -Infinity, hi = Infinity): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
const int = (v: unknown, d: number, lo: number, hi: number): number => Math.round(num(v, d, lo, hi));
const strList = (v: unknown, max = 500): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length < 64))].slice(0, max) : [];

/**
 * Migrations: MIGRATIONS[n] turns a raw version-n object into a raw version-(n+1) object.
 * Version 0 means "no version field" (pre-release or foreign data).
 */
export const MIGRATIONS: Record<number, (raw: Raw) => Raw> = {
  0: (raw) => ({ ...raw, version: 1 }),
  // v2: the 'regional' faction was removed at the owner's request; those delegates become
  // Grassroots / Independent. Faction is only stored in the profile (no per-faction stats, kit or
  // bingo keys), so that is the only field to move.
  1: (raw) => {
    const p = isObj(raw.profile) ? raw.profile : null;
    const profile = p && p.faction === 'regional' ? { ...p, faction: 'grassroots' } : raw.profile;
    return { ...raw, ...(profile === undefined ? {} : { profile }), version: 2 };
  },
};

/** Saved faction ids that no longer exist, and what they became. */
const RETIRED_FACTIONS: ReadonlyMap<string, FactionId> = new Map([['regional', 'grassroots']]);
/** Any unknown saved faction string falls back to this (an independent: no bloc to belong to). */
const FALLBACK_FACTION: FactionId = 'grassroots';

/** A saved faction value as a valid FactionId: null stays null (not chosen yet). */
export function coerceFaction(v: unknown): FactionId | null {
  if (isFactionId(v)) return v;
  if (typeof v !== 'string' || v === '') return null;
  return RETIRED_FACTIONS.get(v) ?? FALLBACK_FACTION;
}

/** Run migrations up to SAVE_VERSION. Unknown future versions are kept as-is and normalised. */
export function migrate(raw: Raw): Raw {
  let cur = raw;
  let v = int(cur.version, 0, 0, 1e6);
  let guard = 0;
  while (v < SAVE_VERSION && guard++ < 100) {
    const step = MIGRATIONS[v];
    if (!step) break;
    cur = step(cur);
    v = int(cur.version, v + 1, 0, 1e6);
  }
  return cur;
}

/** Coerce any value into a valid SaveData. Never throws. */
export function normalizeSave(input: unknown, bingoSeed = 1): SaveData {
  const d = defaultSave(bingoSeed);
  if (!isObj(input)) return d;
  const raw = migrate(input);
  const s = isObj(raw.settings) ? raw.settings : {};
  const p = isObj(raw.profile) ? raw.profile : {};
  const l = isObj(p.look) ? p.look : {};
  const b = isObj(raw.bingo) ? raw.bingo : {};
  const perGame = <T>(v: unknown, f: (x: unknown) => T | undefined): Partial<Record<MinigameId, T>> => {
    const out: Partial<Record<MinigameId, T>> = {};
    if (!isObj(v)) return out;
    for (const [k, x] of Object.entries(v)) {
      if (!isMinigameId(k)) continue;
      const y = f(x);
      if (y !== undefined) out[k] = y;
    }
    return out;
  };
  return {
    version: SAVE_VERSION,
    settings: {
      sound: bool(s.sound, d.settings.sound),
      haptics: bool(s.haptics, d.settings.haptics),
      reduceMotion: bool(s.reduceMotion, d.settings.reduceMotion),
      leftHand: bool(s.leftHand, d.settings.leftHand),
      extraTime: bool(s.extraTime, d.settings.extraTime),
    },
    profile: {
      faction: coerceFaction(p.faction),
      name: typeof p.name === 'string' ? p.name.slice(0, 16) : '',
      look: {
        skin: int(l.skin, DEFAULT_LOOK.skin, 0, 15),
        hair: int(l.hair, DEFAULT_LOOK.hair, 0, 15),
        hairStyle: int(l.hairStyle, DEFAULT_LOOK.hairStyle, 0, 15),
        glasses: bool(l.glasses, DEFAULT_LOOK.glasses),
        tote: bool(l.tote, DEFAULT_LOOK.tote),
      },
      setupDone: bool(p.setupDone, false),
    },
    best: perGame(raw.best, (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.round(x) : undefined)),
    plays: perGame(raw.plays, (x) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.round(x) : undefined)),
    tutorialSeen: perGame(raw.tutorialSeen, (x) => (x === true ? (true as const) : undefined)),
    numbers: int(raw.numbers, 0, 0, Number.MAX_SAFE_INTEGER),
    kit: strList(raw.kit, 64),
    bingo: {
      seed: int(b.seed, d.bingo.seed, 0, 0xffffffff) >>> 0,
      ticked: strList(b.ticked, 64),
      cards: int(b.cards, 0, 0, 1e6),
      pins: int(b.pins, 0, 0, 1e6),
    },
  };
}

/** Parse a stored string. Never throws; corrupt data yields defaults. */
export function parseSave(text: string | null | undefined, bingoSeed = 1): SaveData {
  if (!text) return defaultSave(bingoSeed);
  try {
    return normalizeSave(JSON.parse(text), bingoSeed);
  } catch {
    return defaultSave(bingoSeed);
  }
}

export function serializeSave(save: SaveData): string {
  return JSON.stringify(save);
}

/**
 * Record a finished round into the save (pure; returns whether it was a new best).
 * Numbers only go up.
 */
export function recordRound(save: SaveData, id: MinigameId, score: number, numbers: number): { best: number; newBest: boolean } {
  const prev = save.best[id];
  const newBest = prev === undefined || score > prev;
  if (newBest) save.best[id] = score;
  save.plays[id] = (save.plays[id] ?? 0) + 1;
  save.numbers += Math.max(0, Math.round(numbers));
  return { best: save.best[id] ?? score, newBest };
}
