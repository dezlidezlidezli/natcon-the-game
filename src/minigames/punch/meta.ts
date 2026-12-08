import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'punch',
  code: 'M6',
  title: 'Mix the Punch',
  location: 'L4',
  seconds: 75,
  tutorial: {
    body: 'Hold to pour. Let go on the line.',
    controls: ['hold'],
  },
  moments: {
    'punch-1145': 'Someone yelled "Punch!" at 11:45',
    'torch-arrived': 'The security torch reached the window',
    'perfect-cup': 'Poured a cup exactly on the line',
  },
};
