import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'bizcomm',
  code: 'M2',
  title: 'Business Committee',
  location: 'L11',
  seconds: 75,
  tutorial: {
    body: 'Bin ✗ sheets while the Chair reads.',
    controls: ['drag'],
  },
  moments: {
    'tore-motion': 'Tore up a motion',
    'ate-motion': 'Ate a motion',
    caught: 'Caught by the Chair (point of order)',
  },
};
