import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'quorum',
  code: 'X2',
  title: 'Quorum Pull',
  location: 'L11',
  seconds: 45,
  tutorial: {
    body: 'Walk past delegates to collect them. Lead them out the doors.\nGet 8 out to break quorum.\nStewards send your tail back.',
    controls: ['stick'],
  },
  moments: {
    schrodinger: "Gauges level at the bell: Schrodinger's quorum",
    inquorate: 'Emptied the room below quorum',
    'stood-outside': 'A bloc stopped just outside the doors',
  },
};
