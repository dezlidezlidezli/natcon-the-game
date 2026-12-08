// Fixed palette. Every texture and flat colour in the game is picked from here.
// Ramps run dark -> light. Value (lightness) ranges are kept apart per material so surfaces never merge:
// water < brick < grass < concrete/path.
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
  wood: ['#4d3522', '#6f4f31', '#906c45', '#b08d5f'],
  glass: ['#1e2a31', '#2d4550', '#5f8794'],
  metal: ['#5d5c58', '#8b8a84', '#b5b3aa'],
  // reserved, saturated: characters and interactables only
  marker: ['#f08a10', '#ffc83a', '#ffe98a', '#fffbe0'],
  you: ['#0f6f86', '#22b8d4', '#8beeff'],
  unity: ['#14245e', '#2342a8', '#e9e4d2'],
  left: ['#c9b98f', '#efe5c8', '#c81e28'],
  salt: ['#2a2a30', '#43434c'],
  media: ['#4a2a6e', '#7c48b0', '#b48ae0'],
  player: ['#c2550c', '#f27d1c'],
  flyer: ['#d9483b', '#e8c33c', '#4b8fc6', '#e889a8', '#7cc06a', '#f1e7c8'],
  skin: ['#f2c8a0', '#d9a176', '#a86f48', '#7d4e30'],
  hair: ['#1c1410', '#3e2618', '#b8742e', '#e0b060'],
  pants: ['#2a2a30', '#3c3a36', '#4f4436'],
  sky: '#cfd6cc',
};
export const hex = (s) => parseInt(s.slice(1), 16);
