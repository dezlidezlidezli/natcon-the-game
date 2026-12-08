/**
 * The fixed palette (ported from concepts/retro/engine/palette.js). Every texture, flat colour and
 * UI fill in the game is picked from here: never write raw hex elsewhere.
 *
 * Ramps run dark -> light. Lightness ranges are kept apart per material so surfaces never merge:
 * water < brick < grass < concrete/path. Saturated ramps (marker, you, factions) are reserved for
 * characters and interactables. The door marker is always the brightest thing on screen.
 */
export const INK = '#17120e';

export const PAL = {
  ink: INK,
  paper: '#f6f0dc',
  water: ['#1d3844', '#284b5a', '#3a6476', '#7aa8b2'],
  mud: ['#3e3424', '#54472f', '#6b5b3c'],
  brick: ['#53301f', '#6e3f28', '#874f31', '#a0643f'],
  mortar: '#5e4f42',
  leafDark: ['#26321f', '#33422a', '#465839'],
  leaf: ['#3a4a30', '#56693f', '#748a52', '#97ab6d'],
  bark: ['#7d7462', '#b3ab97', '#d9d3c1', '#efeadb'],
  grass: ['#8c7a42', '#ab9655', '#c2ad6a', '#d8c584'],
  path: ['#8f8a7c', '#cfc8b4', '#e2dcca', '#f4efe1'],
  concrete: ['#99917c', '#bdb49c', '#d3cbb4', '#e6dfca'],
  roof: ['#a39368', '#c6b88c', '#ddd1a8'],
  roofGreen: ['#6f8a74', '#93ad96', '#b6cbb5'],
  asphalt: ['#3f4246', '#55595d', '#6c7074'],
  wood: ['#4d3522', '#6f4f31', '#906c45', '#b08d5f'],
  glass: ['#1e2a31', '#2d4550', '#5f8794'],
  metal: ['#5d5c58', '#8b8a84', '#b5b3aa'],
  // ---- reserved, saturated: characters and interactables only
  marker: ['#f08a10', '#ffc83a', '#ffe98a', '#fffbe0'],
  you: ['#0f6f86', '#22b8d4', '#8beeff'],
  unity: ['#14245e', '#2342a8', '#e9e4d2'],
  left: ['#c9b98f', '#efe5c8', '#c81e28'],
  salt: ['#2a2a30', '#43434c'],
  media: ['#4a2a6e', '#7c48b0', '#b48ae0'],
  grassroots: ['#2f5e2a', '#4f8f3f', '#cfe3a8'],
  regional: ['#6e2a1e', '#a8452e', '#e0b08a'],
  observer: ['#5d5c58', '#9a9890', '#f6f0dc'],
  liberal: ['#3f6a9a', '#8fb6dc', '#e8eef4'],
  vest: ['#7d8418', '#c9d22e', '#eef27a'],
  guard: ['#1e2228', '#33383f', '#5a616b'],
  player: ['#c2550c', '#f27d1c'],
  flyer: ['#d9483b', '#e8c33c', '#4b8fc6', '#e889a8', '#7cc06a', '#f1e7c8'],
  skin: ['#f2c8a0', '#d9a176', '#a86f48', '#7d4e30'],
  hair: ['#1c1410', '#3e2618', '#b8742e', '#e0b060', '#8a8a86'],
  pants: ['#2a2a30', '#3c3a36', '#4f4436'],
  sky: '#cfd6cc',
  // ---- UI (D4 tokens)
  ui: {
    ink: INK,
    paper: '#f6f0dc',
    paperDim: '#e2dcca',
    accent: '#e2683c',
    accentDark: '#a8431f',
    good: '#3f8f5a',
    goodDark: '#285e3a',
    bad: '#c4423a',
    badDark: '#7e2620',
    cupRed: '#c8322b',
    chip: '#2a2218',
    chipHi: '#4a3d2c',
    numbers: '#1e3a2a',
    numbersHi: '#33604a',
    shade: 'rgba(23,18,14,.55)',
    note: '#9fc48a',
    noteDark: '#4f7a45',
  },
} as const;

/** '#rrggbb' -> 0xrrggbb for three.js. */
export const hex = (s: string): number => parseInt(s.slice(1), 16);
