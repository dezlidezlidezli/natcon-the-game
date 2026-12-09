import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'keytowel',
  code: 'X8',
  title: 'Key AND Towel',
  location: 'L5',
  seconds: 60,
  tutorial: {
    body: 'Remember where the key and towel are.\nThe covers move. Keep track.',
    controls: ['tap'],
  },
  moments: {
    'both-returned': 'Found key AND towel in a room',
    'no-towel': 'Had the key but not the towel when the bus left',
    'bus-horn': 'The bus horn sounded',
  },
};
