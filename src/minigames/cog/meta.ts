import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'cog',
  code: 'M1',
  title: 'Cog the Motions',
  location: 'L8',
  seconds: 60,
  tutorial: {
    body: "Match a sheet to a delegate's sign. Drag it to the cog.",
    controls: ['drag'],
  },
  moments: {
    'signed-cog': 'Every faction signed the cog',
    'forged-signature': 'Traced a forged signature',
  },
};
