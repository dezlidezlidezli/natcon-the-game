/**
 * CONTENT DATA, owned by the content agent. Re-exports every content module, and builds the
 * core `CONTENT` bundle (src/data/types.ts ContentBundle) from them.
 *
 * The modules themselves import nothing from outside this folder. This file takes one type-only
 * import of the core bundle shape so the hub keeps a single entry point.
 */
import type { BarkDef, BingoSquareDef, ContentBundle } from '../types';
import { BARKS, type Bark } from './barks';
import { BINGO_SQUARES, FREE_SQUARE } from './bingo';
import { KIT_ITEMS } from './collectibles';
import { FACTIONS, type ContentFactionId } from './factions';

export * from './factions';
export * from './barks';
export * from './bingo';
export * from './collectibles';
export * from './minigames';
export * from './ui';

const FACTION_LIST: readonly ContentFactionId[] = FACTIONS.map((f) => f.id);

function isFaction(s: string): s is ContentFactionId {
  return (FACTION_LIST as readonly string[]).includes(s);
}

/** Which player factions a bark is said to, from its context (undefined = anyone). */
function audience(b: Bark): readonly ContentFactionId[] | undefined {
  if (b.toFactions) return b.toFactions;
  switch (b.context) {
    case 'sameFaction':
      return isFaction(b.speaker) ? [b.speaker] : undefined;
    case 'rivalFaction':
      return isFaction(b.speaker) ? FACTION_LIST.filter((f) => f !== b.speaker) : undefined;
    case 'toMedia':
      return ['media'];
    case 'toObserver':
      return ['observer'];
    default:
      return undefined;
  }
}

/** Core-shaped barks. Extra fields (context, location, near, source) ride along for the hub. */
const CORE_BARKS: readonly BarkDef[] = (BARKS as readonly Bark[]).map((b): BarkDef => {
  const to = audience(b);
  return { ...b, ...(to ? { toFactions: to } : {}) };
});

const CORE_BINGO: readonly BingoSquareDef[] = [
  { id: FREE_SQUARE.id, label: FREE_SQUARE.label, moments: [], free: true },
  ...BINGO_SQUARES.map((s) => ({
    id: s.id,
    label: s.label,
    moments: s.moments as readonly BingoSquareDef['moments'][number][],
  })),
];

export const CONTENT: ContentBundle = {
  factions: FACTIONS.map(({ id, name, short, group, blurb }) => ({ id, name, short, group, blurb })),
  barks: CORE_BARKS,
  kit: KIT_ITEMS.map(({ id, n, name, caption, location }) => ({ id, n, name, caption, location })),
  bingo: CORE_BINGO,
};
