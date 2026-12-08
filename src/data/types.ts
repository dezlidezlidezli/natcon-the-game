import type { BingoSquareId, FactionId, KitItemId, LocationId, MomentKey } from '../sim/ids';

/**
 * Shapes of the content data modules. The content itself lives in src/data/content/ (owned by
 * the content agent). Everything here is pure data: no functions, no DOM, no three.js.
 * Copy rules: Australian spelling, dry and procedural, at most 12 words per line, no real people.
 */

/** Faction text. Looks (colours, shirt, keffiyeh) live in the character builder, not here. */
export interface FactionDef {
  id: FactionId;
  /** Exact name as used in set-up and on shirts: "Student Unity". */
  name: string;
  /** Short label for tight UI (max 10 chars): "Unity". */
  short: string;
  /** Set-up tile group: a main tile, or a sub-choice under "Other". */
  group: 'main' | 'other';
  /** One-line flavour shown on the set-up tile. */
  blurb: string;
}

/**
 * Non-faction people. reporter, secretariat, guard and local are first-class NPC kinds in the
 * character builder (src/view/render/looks.ts); 'security' is an alias of 'guard'.
 */
export type NpcRole = 'reporter' | 'secretariat' | 'guard' | 'security' | 'local';
export const NPC_ROLES: readonly NpcRole[] = ['reporter', 'secretariat', 'guard', 'security', 'local'];

/** Voices with no body of their own (a person at a desk, a sign, the crowd...). */
export type VoiceRole = 'chair' | 'fedliving' | 'checkin' | 'driver' | 'crowd' | 'duck' | 'sign' | 'screen';

/** Who says a bark: any of the eight factions, an NPC role, or a voice. */
export type SpeakerGroup = FactionId | NpcRole | VoiceRole;

/** One line of the bark bank (PROPOSAL section 6). */
export interface BarkDef {
  /** Stable id, "B1".."B46" for the proposal bank; new lines continue the sequence. */
  id: string;
  speaker: SpeakerGroup;
  text: string;
  /**
   * When set, the line is only said to a player of one of these factions (reactions).
   * When absent, the line is general.
   */
  toFactions?: readonly FactionId[];
  /** Moment emitted when the player hears this line (for bingo), e.g. 'hub:unity-up'. */
  moment?: MomentKey;
}

/** One Lanyard Kit collectible (H6). Placement on the map is the hub's job. */
export interface KitItemDef {
  id: KitItemId;
  /** 1..12, order on the corkboard. */
  n: number;
  name: string;
  /** One-line caption, shown on pickup and on the corkboard. */
  caption: string;
  /** Where the hub should place it. */
  location: LocationId;
}

/** One NatCon Bingo square (H8). */
export interface BingoSquareDef {
  id: BingoSquareId;
  /** Label printed on the square: at most 3 short lines of ~9 characters. */
  label: string;
  /** Any of these moments ticks the square. */
  moments: readonly MomentKey[];
  /** The free centre square has `free: true` and no moments. */
  free?: boolean;
}

/** The shape every content module exports from src/data/content/index.ts. */
export interface ContentBundle {
  factions: readonly FactionDef[];
  barks: readonly BarkDef[];
  kit: readonly KitItemDef[];
  bingo: readonly BingoSquareDef[];
}
