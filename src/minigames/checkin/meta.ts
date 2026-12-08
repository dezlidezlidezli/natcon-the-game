import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'checkin',
  code: 'M5',
  title: 'Check-in',
  location: 'L1',
  seconds: 75,
  tutorial: {
    body: 'Dig out the $50. Drag to the desk.',
    controls: ['drag'],
  },
  moments: {
    'found-fifty': 'Handed over the real $50',
    'three-twenties': 'Paid with 3 x $20',
    'signed-code': 'Handed over the signed Code of Conduct',
    'fiddled-sleeve': 'Fumbled the lanyard sleeve',
    late: 'Missed check-in',
  },
};
