import type { MinigameMeta } from '../../sim/minigame';

/** Eager metadata (loaded at boot for door signs). Keep this file tiny. */
export const meta: MinigameMeta = {
  id: 'quorum',
  code: 'X2',
  title: 'Quorum Pull',
  location: 'L11',
  seconds: 75,
  tutorial: {
    body: 'Drag to herd delegates out the doors.',
    controls: ['stick'],
  },
  moments: {
    schrodinger: "Gauges level at the bell: Schrodinger's quorum",
    inquorate: 'Emptied the room below quorum',
    'proxy-walkout': 'A proxy-holder walked out',
    'stood-outside': 'A bloc stopped just outside the doors',
  },
};
