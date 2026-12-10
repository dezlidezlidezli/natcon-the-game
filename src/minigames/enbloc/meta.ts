import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'enbloc',
  code: 'X15',
  title: 'En Bloc Rush',
  location: 'L13',
  seconds: 55,
  tutorial: {
    body: 'Stack same colours, drag them to the Chair. Mixed bundles get sent back.',
    controls: ['drag'],
  },
  moments: {
    'moved-en-bloc': 'Passed a bundle en bloc',
    'whole-chapter': 'Passed three motions in one bloc',
    'merged-duplicate': 'Merged a duplicate motion',
  },
};
