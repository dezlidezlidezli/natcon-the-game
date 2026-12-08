import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'enbloc',
  code: 'X15',
  title: 'En Bloc Rush',
  location: 'L13',
  seconds: 60,
  tutorial: {
    body: 'Drag each motion to its matching tray.',
    controls: ['drag'],
  },
  moments: {
    'moved-en-bloc': 'Moved a full tray en bloc',
    'whole-chapter': 'Moved a whole chapter in one bloc',
    'merged-duplicate': 'Merged a duplicate motion',
  },
};
