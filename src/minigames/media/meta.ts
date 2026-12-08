import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'media',
  code: 'M4',
  title: 'Avoid Student Media',
  location: 'L7',
  seconds: 75,
  tutorial: {
    body: 'Sneak to the Auditorium doors, out of sight.',
    controls: ['stick'],
  },
  moments: {
    'no-comment': 'Used the No comment chip',
    quoted: 'Got quoted (anonymously, per the procedural)',
    unquoted: 'Reached the doors with an empty Quote meter',
  },
};
