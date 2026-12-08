import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'bizcomm',
  code: 'M2',
  title: 'Business Committee',
  location: 'L11',
  seconds: 75,
  tutorial: {
    body: 'Drag ✗ motions off while the Chair reads.',
    controls: ['drag'],
  },
  moments: {
    'ate-motion': 'Ate a motion',
    'tore-motion': 'Tore up a motion',
    'sat-on-motion': 'Sat on a motion',
    'shredded-motion': 'Shredded a motion under the table',
    'ate-en-bloc': 'Ate the whole en bloc bundle',
    caught: 'Caught by the Chair (point of order)',
  },
};
