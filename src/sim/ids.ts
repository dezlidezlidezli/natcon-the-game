/**
 * Shared identifiers. Pure TypeScript: safe to import from sims, data and views.
 * These unions are part of the fixed contract; extend only by appending.
 */

/** Player factions (DECISIONS.md "Shape"). Faction is flavour only. */
export type FactionId =
  | 'left' // Student Left
  | 'unity' // Student Unity
  | 'salt' // Socialist Alternative
  | 'grassroots' // Other: Grassroots / Independent
  | 'regional' // Other: Small & Regional indie
  | 'observer' // Other: First-year observer
  | 'media' // Other: Student media
  | 'liberal'; // Other: Lone Liberal

export const FACTION_IDS: readonly FactionId[] = [
  'left', 'unity', 'salt', 'grassroots', 'regional', 'observer', 'media', 'liberal',
];
export const MAIN_FACTIONS: readonly FactionId[] = ['left', 'unity', 'salt'];
export const OTHER_FACTIONS: readonly FactionId[] = ['grassroots', 'regional', 'observer', 'media', 'liberal'];

export function isFactionId(v: unknown): v is FactionId {
  return typeof v === 'string' && (FACTION_IDS as readonly string[]).includes(v);
}

/** Hub locations L1..L14 (PROPOSAL section 3). */
export type LocationId =
  | 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'L6' | 'L7'
  | 'L8' | 'L9' | 'L10' | 'L11' | 'L12' | 'L13' | 'L14';

/** First-release minigames: the folder name under src/minigames/ (DECISIONS.md table). */
export type MinigameId =
  | 'checkin' | 'cog' | 'bizcomm' | 'dining' | 'media'
  | 'punch' | 'quorum' | 'enbloc' | 'chant' | 'keytowel';

export const MINIGAME_IDS: readonly MinigameId[] = [
  'checkin', 'cog', 'bizcomm', 'dining', 'media', 'punch', 'quorum', 'enbloc', 'chant', 'keytowel',
];

export function isMinigameId(v: unknown): v is MinigameId {
  return typeof v === 'string' && (MINIGAME_IDS as readonly string[]).includes(v);
}

/**
 * A "moment": something that happened, which bingo squares (and anything else) can react to.
 * Minigames emit `<minigameId>:<slug>`; the hub emits `hub:<slug>`. Slugs are kebab-case.
 * Each minigame lists its slugs in its meta (`moments`), so content can reference them.
 */
export type MomentKey = `${MinigameId}:${string}` | `hub:${string}`;

/** Lanyard Kit item ids are content-defined strings (see src/data/types.ts). */
export type KitItemId = string;
/** Bingo square ids are content-defined strings (see src/data/types.ts). */
export type BingoSquareId = string;
