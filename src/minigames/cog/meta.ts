import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'cog',
  code: 'M1',
  title: 'Cog the Motions',
  location: 'L8',
  seconds: 75,
  tutorial: {
    body: 'Drag the motions they want into the cog.',
    controls: ['drag'],
  },
  moments: {
    'signed-cog': 'Every faction signed the cog',
    'forged-signature': 'Traced a forged signature',
    'merged-duplicate': 'Merged the duplicate motions',
  },
};
