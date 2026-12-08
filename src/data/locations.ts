import type { LocationId, MinigameId } from '../sim/ids';

/**
 * Structural location table (pure data). Names follow DECISIONS.md: letter plus function, no
 * names honouring real people. Placement on the map belongs to the hub (src/hub/).
 */
export interface LocationDef {
  id: LocationId;
  /** Sign text, short, as drawn on the building (bitmap font, keep under ~18 characters). */
  sign: string;
  /** Longer name for menus. */
  name: string;
  /** Minigames with a door here (zero, one or two). */
  doors: readonly { minigame: MinigameId; door: 'main' | 'side' }[];
}

export const LOCATIONS: readonly LocationDef[] = [
  { id: 'L1', sign: 'CHECK-IN', name: 'Jardine Drive bus stop and check-in', doors: [{ minigame: 'checkin', door: 'main' }] },
  { id: 'L2', sign: 'RESIDENCES W', name: 'Residences West', doors: [] },
  { id: 'L3', sign: 'RESIDENCES E', name: 'Residences East', doors: [] },
  { id: 'L4', sign: 'COMMON ROOM', name: 'Common room and BBQ', doors: [{ minigame: 'punch', door: 'main' }] },
  { id: 'L5', sign: 'FEDLIVING', name: 'FedLiving office', doors: [{ minigame: 'keytowel', door: 'main' }] },
  { id: 'L6', sign: 'PADDOCK', name: 'The paddock', doors: [{ minigame: 'chant', door: 'main' }] },
  { id: 'L7', sign: 'FOOTBRIDGE', name: 'Lakes and footbridge', doors: [{ minigame: 'media', door: 'main' }] },
  { id: 'L8', sign: 'L LIBRARY', name: 'L Building Library', doors: [{ minigame: 'cog', door: 'main' }] },
  { id: 'L9', sign: 'U FOOD COURT', name: 'U Building food court, Function Room 3', doors: [{ minigame: 'dining', door: 'main' }] },
  { id: 'L10', sign: 'U BAR', name: 'U Building bar', doors: [] },
  { id: 'L11', sign: 'C AUDITORIUM', name: 'C Building Auditorium', doors: [{ minigame: 'quorum', door: 'main' }, { minigame: 'bizcomm', door: 'side' }] },
  { id: 'L12', sign: 'THE LAWN', name: 'Central lawn', doors: [] },
  { id: 'L13', sign: 'STUDENT HQ', name: 'Student HQ and Secretariat', doors: [{ minigame: 'enbloc', door: 'main' }] },
  { id: 'L14', sign: 'B BUSINESS', name: 'B Building Business School', doors: [] },
];

export function locationById(id: LocationId): LocationDef {
  const l = LOCATIONS.find((x) => x.id === id);
  if (!l) throw new Error(`unknown location ${id}`);
  return l;
}
