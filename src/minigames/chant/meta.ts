import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'chant',
  code: 'X4',
  title: 'Chant-off',
  location: 'L6',
  seconds: 60,
  tutorial: {
    body: 'Tap when each word hits the ring.',
    controls: ['tap'],
  },
  moments: {
    'six-seven': 'Hit the "Six seven!" bonus beat',
    'unity-forever': 'Chanted "Student Unity Forever"',
    'hecs-best': 'Chanted "HECS is best"',
    shame: 'Chanted "SHAME!"',
    'unity-up': 'Chanted "Unity up!"',
    'do-you-fight': 'Chanted "Do. You. Fight?"',
  },
};
