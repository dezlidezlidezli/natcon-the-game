import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'keytowel',
  code: 'X8',
  title: 'Key AND Towel',
  location: 'L5',
  seconds: 60,
  tutorial: {
    body: 'Tap spots to find key AND towel.',
    controls: ['tap'],
  },
  moments: {
    'both-returned': 'Handed back key AND towel',
    'no-towel': 'Handed back the key without the towel',
    'bus-horn': 'The bus horn sounded',
  },
};
