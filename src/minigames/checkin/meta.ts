import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'checkin',
  code: 'M5',
  title: 'Check-in',
  location: 'L1',
  seconds: 75,
  tutorial: {
    body: 'Keep to the shade. Dig through your bag for the $50 note. Seal your ID, hand over the cash, sign.',
    controls: ['drag', 'tap', 'trace'],
  },
  moments: {
    'warm-oj': 'Drank the warm orange juice',
    'found-fifty': 'Handed over the real $50',
    'three-twenties': 'Paid with 3 x $20',
    'fiddled-sleeve': 'Fumbled the lanyard sleeve',
    'late': 'Missed check-in',
  },
};
