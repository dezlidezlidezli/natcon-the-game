/**
 * Factions and "Other" sub-types for the set-up screen, name tags and NPC look keys.
 * Pure data. Faction is flavour only (DECISIONS.md): no perks, no balance.
 * Real faction names, no logos. The keffiyeh is plain costume, never a joke.
 */

export type ContentFactionId =
  | 'left'
  | 'unity'
  | 'salt'
  | 'grassroots'
  | 'regional'
  | 'observer'
  | 'media'
  | 'liberal';

/** Shirt colour-block keys for the character builder (palette tokens from PROPOSAL D4). */
export type ShirtKey =
  | 'navy-chest-band' // navy tee, wide pale chest band with lettering
  | 'cream-red-pocket' // cream shirt, small red pocket lettering
  | 'own-clothes' // no uniform shirt
  | 'indie-purple' // plain tee in the --indie token
  | 'flannel-check' // checked overshirt
  | 'plain-grey' // plain tee, nothing to say yet
  | 'plain-black' // plain dark tee, pen in collar
  | 'pressed-collar'; // ironed collared shirt

export type AccessoryKey =
  | 'none'
  | 'keffiyeh' // bold checked keffiyeh, drawn respectfully
  | 'badge-cluster'
  | 'tote-bag'
  | 'car-keys'
  | 'observer-lanyard'
  | 'notepad'
  | 'tie';

export interface FactionContent {
  id: ContentFactionId;
  /** Exact display name, as in set-up and on shirts. */
  name: string;
  /** Short label for tight UI, at most 10 characters. */
  short: string;
  /** Set-up tile group. */
  group: 'main' | 'other';
  /** One-line tagline on the set-up tile, at most 60 characters. */
  tagline: string;
  /** Same as tagline: kept for the core ContentBundle shape. */
  blurb: string;
  /** Pixel name tag above the head, at most 6 characters. */
  nameTag: string;
  look: {
    shirt: ShirtKey;
    accessory: AccessoryKey;
    /** Palette tokens (PROPOSAL D4) for the shirt block, main then trim. */
    tokens: readonly [string, string];
    /** Shirt lettering, if any (big and blocky so it reads at hub zoom). */
    lettering?: string;
  };
  /** Where the tagline comes from (PROPOSAL basis tags). */
  source: string;
}

export const FACTIONS = [
  {
    id: 'left',
    name: 'Student Left',
    short: 'Left',
    group: 'main',
    tagline: 'A new splinter since lunch.',
    blurb: 'A new splinter since lunch.',
    nameTag: 'LEFT',
    look: { shirt: 'cream-red-pocket', accessory: 'badge-cluster', tokens: ['left-cream', 'left-red'], lettering: 'LEFT' },
    source: 'owner look; reported 2025',
  },
  {
    id: 'unity',
    name: 'Student Unity',
    short: 'Unity',
    group: 'main',
    tagline: 'Navy tee, feet up, numbers done. Unity up!',
    blurb: 'Navy tee, feet up, numbers done. Unity up!',
    nameTag: 'UNITY',
    look: { shirt: 'navy-chest-band', accessory: 'none', tokens: ['unity-navy', 'paper'], lettering: "STUDENT UNITY '26" },
    source: 'owner look; reported 2024-2025',
  },
  {
    id: 'salt',
    name: 'Socialist Alternative',
    short: 'SAlt',
    group: 'main',
    tagline: 'Megaphone voice. A flyer for everyone. Two, actually.',
    blurb: 'Megaphone voice. A flyer for everyone. Two, actually.',
    nameTag: 'SALT',
    look: { shirt: 'own-clothes', accessory: 'keffiyeh', tokens: ['salt-keffiyeh', 'ink'] },
    source: 'owner look; reported 2026 flyers',
  },
  {
    id: 'grassroots',
    name: 'Grassroots / Independent',
    short: 'Grassroots',
    group: 'other',
    tagline: 'All three of you.',
    blurb: 'All three of you.',
    nameTag: 'GRASS',
    look: { shirt: 'indie-purple', accessory: 'tote-bag', tokens: ['indie', 'paper'] },
    source: 'reported 2026',
  },
  {
    id: 'regional',
    name: 'Small & Regional indie',
    short: 'Regional',
    group: 'other',
    tagline: "Drove six hours. Where's that, sorry?",
    blurb: "Drove six hours. Where's that, sorry?",
    nameTag: 'INDIE',
    look: { shirt: 'flannel-check', accessory: 'car-keys', tokens: ['straw', 'gum'] },
    source: 'invented',
  },
  {
    id: 'observer',
    name: 'First-year observer',
    short: 'Observer',
    group: 'other',
    tagline: 'Everyone explains things to you. Wrongly.',
    blurb: 'Everyone explains things to you. Wrongly.',
    nameTag: 'OBSRV',
    look: { shirt: 'plain-grey', accessory: 'observer-lanyard', tokens: ['asphalt', 'paper'] },
    source: 'invented',
  },
  {
    id: 'media',
    name: 'Student media',
    short: 'Media',
    group: 'other',
    tagline: 'Notepad only. The floor banned filming again.',
    blurb: 'Notepad only. The floor banned filming again.',
    nameTag: 'MEDIA',
    look: { shirt: 'plain-black', accessory: 'notepad', tokens: ['ink', 'accent'] },
    source: 'reported 2025',
  },
  {
    id: 'liberal',
    name: 'Lone Liberal',
    short: 'Liberal',
    group: 'other',
    tagline: 'Ironed shirt. Nine pages of speaking notes.',
    blurb: 'Ironed shirt. Nine pages of speaking notes.',
    nameTag: 'LIB',
    look: { shirt: 'pressed-collar', accessory: 'tie', tokens: ['sky', 'ink'] },
    source: 'reported 2025',
  },
] as const satisfies readonly FactionContent[];

/** Order of the set-up tiles: three main tiles, then "Other" with its sub-choices. */
export const SETUP_ORDER = {
  main: ['left', 'unity', 'salt'],
  other: ['grassroots', 'regional', 'observer', 'media', 'liberal'],
} as const satisfies { main: readonly ContentFactionId[]; other: readonly ContentFactionId[] };

/** Label on the "Other" tile in set-up. */
export const OTHER_TILE = {
  name: 'Other',
  nameTag: 'OTHER',
  tagline: 'Independent, regional, new, press, or brave.',
} as const;
