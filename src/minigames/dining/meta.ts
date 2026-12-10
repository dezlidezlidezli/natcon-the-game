import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'dining',
  code: 'M3',
  title: 'Dining Hall Rush',
  location: 'L9',
  seconds: 48,
  tutorial: {
    body: 'Match the dish to the dietary need.\nRight answers jump the queue.',
    controls: ['tap'],
  },
  moments: {
    'hot-lunch': 'Reached the bain-marie while it was still hot',
    'bumped-back': 'Got bumped back a place',
    'exact-change': 'Made change for the vending machine',
  },
};
