/**
 * The Lanyard Kit (H6): twelve odd little things lying around campus. Pure data.
 * Names at most 18 characters, captions at most 80. Locations are suggestions for the hub;
 * several sit in the scenery-only locations (L2, L3, L10, L12, L14) so wandering pays off.
 */

import type { HubLocationId, SourceTag } from './barks';

export interface KitItem {
  id: string;
  /** 1..12, order on the corkboard. */
  n: number;
  name: string;
  caption: string;
  /** Suggested hub location. */
  location: HubLocationId;
  source: SourceTag;
}

export const KIT_ITEMS = [
  { id: 'towel', n: 1, name: 'Spare towel', caption: 'Not yours. Hand it in anyway.', location: 'L3', source: 'owner' },
  { id: 'key-tag', n: 2, name: 'Room key tag', caption: 'Swapping is a fire-safety matter.', location: 'L4', source: 'owner' },
  { id: 'fifty', n: 3, name: 'A $50 note', caption: 'There is no ATM. This is it.', location: 'L5', source: 'owner' },
  { id: 'lanyard-sleeve', n: 4, name: 'Lanyard sleeve', caption: 'Sealed at check-in. Fiddling is a security matter.', location: 'L1', source: 'owner' },
  { id: 'policy-book', n: 5, name: 'The Policy Book', caption: '523 pages. Weighs about the same as a kettle.', location: 'L8', source: 'reported 2026' },
  { id: 'red-cup', n: 6, name: 'Red cup', caption: 'Smells like 11:45.', location: 'L10', source: 'reported 2025' },
  { id: 'flyer', n: 7, name: 'A flyer', caption: 'You have this one. Have another.', location: 'L12', source: 'reported 2026' },
  { id: 'notepad', n: 8, name: "Reporter's notepad", caption: "Filming's banned. Spelling isn't.", location: 'L7', source: 'reported 2025' },
  { id: 'hecs-badge', n: 9, name: 'HECS is best badge', caption: 'Pinned on by someone in navy. Very cheerfully.', location: 'L6', source: 'reported 2025' },
  { id: 'cog-leg', n: 10, name: 'Cog-table leg', caption: 'The cog is stable, ish.', location: 'L14', source: 'reported 2025' },
  { id: 'nameplate', n: 11, name: 'BizComm nameplate', caption: 'Renamed after a meme rabbit by procedural. Twice.', location: 'L11', source: 'reported 2025' },
  { id: 'atm-sign', n: 12, name: 'The To ATM sign', caption: 'Points at bush.', location: 'L2', source: 'owner' },
] as const satisfies readonly KitItem[];

export const KIT_COPY = {
  boardTitle: 'Lanyard Kit',
  progress: '{n} of 12 clipped on',
  pickupToast: 'Clipped on: {name}',
  emptySlot: '?',
  /** One-off bark from every NPC you pass after the twelfth item. */
  fullSetBark: 'Nice lanyard.',
  fullSetToast: 'Lanyard Kit complete. Nothing else changes.',
} as const;
