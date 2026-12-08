import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'media',
  code: 'M4',
  title: 'Avoid Student Media',
  location: 'L7',
  seconds: 60,
  tutorial: {
    body: 'Sneak to the doors, out of the cones.',
    controls: ['stick'],
  },
  moments: {
    'no-comment': 'Spotted by student media (no comment)',
    quoted: 'Got quoted (spotted twice)',
    unquoted: 'Reached the doors without being spotted',
  },
};
