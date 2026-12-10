import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'cog',
  code: 'M1',
  title: 'Cog the Motions',
  location: 'L8',
  seconds: 60,
  tutorial: {
    body: "Match 3 sheets to each cog's signs.\nDrag each to the cog. Sign 3 cogs.",
    controls: ['drag'],
  },
  moments: {
    'signed-cog': 'Every faction signed the cog',
    'forged-signature': 'Traced a forged signature',
  },
};
