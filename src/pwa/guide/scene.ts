// Procedural pixel-art phone that shows exactly where to tap to install. One renderer feeds the
// inline canvas, the reduced-motion still frames and the pre-rendered PiP videos
// (scripts/render-guide-videos.mjs), so all three always match.
//
// Drawing uses only fillStyle + fillRect (see Px) at 1 unit = 1 art pixel.

import { drawText, textWidth, wrapText, type Px } from '../pixelfont';

export const GW = 120; // composite width (art pixels)
export const GH = 196; // composite height

// Phone + screen rectangles.
const PX0 = 14;
const PY0 = 2;
const PW = 92;
const PH = 154;
const SX = 18;
const SY = 8;
const SW = 84;
const SH = 142;

// ---------- tiny 3x5 font for labels inside the phone ----------
const T: Record<string, string[]> = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'], B: ['##.', '#.#', '##.', '#.#', '##.'], C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'], E: ['###', '#..', '##.', '#..', '###'], F: ['###', '#..', '##.', '#..', '#..'],
  G: ['.##', '#..', '#.#', '#.#', '.##'], H: ['#.#', '#.#', '###', '#.#', '#.#'], I: ['###', '.#.', '.#.', '.#.', '###'],
  J: ['..#', '..#', '..#', '#.#', '.#.'], K: ['#.#', '#.#', '##.', '#.#', '#.#'], L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'], N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
  O: ['.#.', '#.#', '#.#', '#.#', '.#.'], P: ['##.', '#.#', '##.', '#..', '#..'], Q: ['.#.', '#.#', '#.#', '##.', '.##'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'], S: ['.##', '#..', '.#.', '..#', '##.'], T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'], V: ['#.#', '#.#', '#.#', '#.#', '.#.'], W: ['#...#', '#...#', '#.#.#', '##.##', '#...#'],
  X: ['#.#', '#.#', '.#.', '#.#', '#.#'], Y: ['#.#', '#.#', '.#.', '.#.', '.#.'], Z: ['###', '..#', '.#.', '#..', '###'],
  '0': ['###', '#.#', '#.#', '#.#', '###'], '1': ['.#.', '##.', '.#.', '.#.', '###'], '2': ['##.', '..#', '.#.', '#..', '###'],
  '3': ['##.', '..#', '.#.', '..#', '##.'], '4': ['#.#', '#.#', '###', '..#', '..#'], '5': ['###', '#..', '##.', '..#', '##.'],
  '6': ['.##', '#..', '###', '#.#', '###'], '7': ['###', '..#', '.#.', '.#.', '.#.'], '8': ['###', '#.#', '###', '#.#', '###'],
  '9': ['###', '#.#', '###', '..#', '##.'], ' ': ['..', '..', '..', '..', '..'], '.': ['.', '.', '.', '.', '#'],
  ':': ['.', '#', '.', '#', '.'], '-': ['...', '...', '###', '...', '...'], '+': ['...', '.#.', '###', '.#.', '...'],
  '/': ['..#', '..#', '.#.', '#..', '#..'], "'": ['#', '#', '.', '.', '.'], '?': ['##.', '..#', '.#.', '...', '.#.'],
};
function tw(s: string): number {
  let w = 0;
  for (const ch of s.toUpperCase()) w += (T[ch] ?? T['?'])[0].length + 1;
  return Math.max(0, w - 1);
}
function tt(g: Px, s: string, x: number, y: number, col: string): void {
  g.fillStyle = col;
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const gl = T[ch] ?? T['?'];
    for (let r = 0; r < gl.length; r++) for (let c = 0; c < gl[r].length; c++) if (gl[r][c] === '#') g.fillRect(cx + c, y + r, 1, 1);
    cx += gl[0].length + 1;
  }
}

// ---------- palette ----------
const C = {
  ink: '#17120e',
  bg: '#17120e',
  body: '#3a3833',
  bodyHi: '#57544c',
  bar: '#efece3',
  barLine: '#cfcabb',
  pill: '#dcd7c8',
  text: '#2b2620',
  grey: '#8f897a',
  blue: '#2f7fd0',
  sheet: '#e3dfd3',
  row: '#f7f5ef',
  gold: '#ffc83a',
  goldDk: '#c9a640',
  green: '#4fb25e',
  cream: '#f6f0dc',
  red: '#e05a3a',
  orange: '#e07a2a',
  yellow: '#e8c33c',
  scrim: '#00000066',
};

// ---------- scene model ----------
export type Chrome =
  | 'ios-bottom' // address bar + toolbar at the bottom (iOS 15-18 default; iOS 26 "Bottom")
  | 'ios-top' // address bar on top, toolbar at the bottom
  | 'ios-compact' // iOS 26 default: one floating bar with a ... button
  | 'ios-chrome' // Chrome for iOS: Share inside the top address bar
  | 'ios-firefox' // Firefox for iOS: menu at the bottom right
  | 'ios-edge' // Edge for iOS: ... in the middle of the bottom bar
  | 'and-chrome' // Android Chrome / Opera: top bar with a kebab menu
  | 'and-samsung' // Samsung Internet: bottom bar, menu at the far right
  | 'and-firefox' // Firefox Android: bottom bar with a kebab
  | 'and-edge'; // Edge Android: bottom bar with ... in the middle

export type Overlay =
  | { kind: 'none' }
  | { kind: 'menu'; items: string[]; hi: number; from: 'top-right' | 'bottom-right' | 'bottom-sheet' }
  | { kind: 'share'; scroll: 'start' | 'end' | 'anim'; showIcons?: boolean }
  | { kind: 'ios-add'; toggle: boolean }
  | { kind: 'dialog'; title: string; ok: string }
  | { kind: 'home' };

export interface Shot {
  chrome: Chrome;
  overlay: Overlay;
  /** Hotspot the finger goes to. */
  target?: 'share' | 'more' | 'item' | 'home-row' | 'add' | 'toggle' | 'ok' | 'icon';
  act: 'tap' | 'point' | 'scroll' | 'show';
  dur: number;
}

export interface GuideStep {
  caption: string;
  shots: Shot[];
}

export interface Guide {
  id: string;
  steps: GuideStep[];
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
type Hot = Partial<Record<NonNullable<Shot['target']>, Rect>>;

// ---------- primitives ----------
function rect(g: Px, x: number, y: number, w: number, h: number, col: string): void {
  g.fillStyle = col;
  g.fillRect(x, y, w, h);
}
function frame(g: Px, r: Rect, col: string): void {
  rect(g, r.x, r.y, r.w, 1, col);
  rect(g, r.x, r.y + r.h - 1, r.w, 1, col);
  rect(g, r.x, r.y, 1, r.h, col);
  rect(g, r.x + r.w - 1, r.y, 1, r.h, col);
}
/** Rounded-ish box (corner pixels cut). */
function pill(g: Px, x: number, y: number, w: number, h: number, col: string): void {
  rect(g, x + 1, y, w - 2, h, col);
  rect(g, x, y + 1, w, h - 2, col);
}
function bitmap(g: Px, rows: string[], x: number, y: number, pal: Record<string, string>): void {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = pal[row[i]];
      if (c) rect(g, x + i, y + j, 1, 1, c);
    }
  });
}

const ICON_SHARE = ['..#..', '.###.', '#.#.#', '..#..', '##.##', '#...#', '#...#', '#####'];
const ICON_PLUS_BOX = ['#####', '#.#.#', '#####', '#.#.#', '#####']; // filled below
const ICON_DOTS = ['#.#.#'];
const ICON_KEBAB = ['#', '.', '#', '.', '#'];
const ICON_BURGER = ['###', '...', '###', '...', '###'];
const ICON_BACK = ['..#', '.#.', '#..', '.#.', '..#'];
const ICON_FWD = ['#..', '.#.', '..#', '.#.', '#..'];
const ICON_BOOK = ['##.##', '#.#.#', '#.#.#', '#.#.#', '#####'];
const ICON_TABS = ['.####', '##..#', '#.#.#', '#..##', '####.'];
const ICON_HOME = ['..#..', '.###.', '#####', '.#.#.', '.###.'];
const ICON_PLUS = ['.#.', '###', '.#.'];
const FINGER = [
  '...kk.....',
  '..kwwk....',
  '..kwwk....',
  '..kwwkkk..',
  '..kwwkwwkk',
  'kkkwwwwwwk',
  'kwwwwwwwwk',
  '.kwwwwwwwk',
  '..kwwwwwk.',
  '...kwwwk..',
  '...kkkkk..',
];
const APP_ICON = [
  'oo......oo',
  '.oo....oo.',
  '..oo..oo..',
  '...oooo...',
  '..kkkkkk..',
  '..kwwwwk..',
  '..kwrrwk..',
  '..kwwwwk..',
  '..kkkkkk..',
];

function appIcon(g: Px, x: number, y: number, size: 10 | 14): void {
  rect(g, x, y, size, size, '#2f4a3a');
  rect(g, x, y + size - 3, size, 3, '#5d8a6c');
  const off = size === 14 ? 2 : 0;
  bitmap(g, APP_ICON, x + off, y + (size === 14 ? 3 : 1), { o: C.orange, k: C.ink, w: C.cream, r: C.red });
  if (size === 14) rect(g, x + 9, y + 1, 4, 5, C.yellow); // motion paper
}

// ---------- page underneath (a mini NatCon screen) ----------
function page(g: Px, top: number, bottom: number): void {
  rect(g, SX, top, SW, bottom - top, '#aeb6ad');
  const wallY = top + 14;
  rect(g, SX, wallY, SW, 34, '#7b4a30');
  for (let y = wallY + 3; y < wallY + 34; y += 4) rect(g, SX, y, SW, 1, '#6a3e27');
  rect(g, SX, wallY - 3, SW, 3, '#c9b98f');
  rect(g, SX + 32, wallY + 12, 20, 22, '#31424a');
  rect(g, SX + 34, wallY + 14, 16, 20, '#3f5660');
  rect(g, SX + 26, wallY + 5, 32, 6, C.ink);
  tt(g, 'NATCON', SX + 31, wallY + 5, C.gold);
  rect(g, SX, wallY + 34, SW, bottom - wallY - 34, '#b39f66');
  rect(g, SX + 34, wallY + 34, 16, bottom - wallY - 34, '#b9b3a2');
  // two little delegates
  for (const [x, shirt] of [
    [SX + 20, '#1f2c4f'],
    [SX + 60, '#4f8a62'],
  ] as const) {
    const y = wallY + 40;
    rect(g, x, y, 5, 4, '#e0b090');
    rect(g, x, y - 1, 5, 2, '#4a2e1e');
    rect(g, x - 1, y + 4, 7, 7, shirt);
    rect(g, x, y + 11, 2, 4, '#3a3632');
    rect(g, x + 3, y + 11, 2, 4, '#3a3632');
  }
  // HUD chip
  rect(g, SX + 3, top + 3, 30, 7, '#2a2218');
  tt(g, 'NATCON', SX + 5, top + 4, C.cream);
}

function statusBar(g: Px, dark = false): void {
  rect(g, SX, SY, SW, 7, dark ? '#1d2630' : C.bar);
  tt(g, '9:41', SX + 4, SY + 1, dark ? C.cream : C.text);
  rect(g, SX + 32, SY + 1, 20, 4, C.ink); // dynamic island
  rect(g, SX + SW - 12, SY + 2, 8, 3, dark ? C.cream : C.text);
}

/** Draw browser chrome + page; return hotspots for buttons. */
function chrome(g: Px, kind: Chrome): Hot {
  const hot: Hot = {};
  const bottom = SY + SH;
  const toolbar = (y: number, icons: Array<string[] | 'share'>, hotIdx: number | null, hotName: 'share' | 'more'): void => {
    rect(g, SX, y, SW, bottom - y, C.bar);
    rect(g, SX, y, SW, 1, C.barLine);
    const n = icons.length;
    icons.forEach((ic, i) => {
      const cx = SX + Math.round(((i + 0.5) * SW) / n);
      const rows = ic === 'share' ? ICON_SHARE : ic;
      const w = rows[0].length;
      const h = rows.length;
      const ix = cx - Math.floor(w / 2);
      const iy = y + 2 + Math.floor((9 - h) / 2);
      bitmap(g, rows, ix, iy, { '#': C.blue });
      if (i === hotIdx) hot[hotName] = { x: ix - 2, y: iy - 2, w: w + 4, h: h + 4 };
    });
  };
  const addressPill = (y: number, x = SX + 4, w = SW - 8): void => {
    pill(g, x, y, w, 9, C.pill);
    const label = 'NATCON.APP';
    tt(g, label, x + Math.floor((w - tw(label)) / 2), y + 2, C.text);
  };

  switch (kind) {
    case 'ios-bottom': {
      statusBar(g);
      page(g, SY + 7, bottom - 26);
      rect(g, SX, bottom - 26, SW, 13, C.bar);
      addressPill(bottom - 24);
      toolbar(bottom - 13, [ICON_BACK, ICON_FWD, 'share', ICON_BOOK, ICON_TABS], 2, 'share');
      rect(g, SX, bottom - 13, SW, 1, C.bar);
      break;
    }
    case 'ios-top': {
      statusBar(g);
      rect(g, SX, SY + 7, SW, 12, C.bar);
      addressPill(SY + 8);
      page(g, SY + 19, bottom - 13);
      toolbar(bottom - 13, [ICON_BACK, ICON_FWD, 'share', ICON_BOOK, ICON_TABS], 2, 'share');
      break;
    }
    case 'ios-compact': {
      statusBar(g);
      page(g, SY + 7, bottom);
      // floating bar: back button, address pill, ... button
      const y = bottom - 13;
      pill(g, SX + 3, y, 11, 10, C.bar);
      bitmap(g, ICON_BACK, SX + 7, y + 2, { '#': C.text });
      addressPill(y, SX + 16, SW - 32);
      pill(g, SX + SW - 14, y, 11, 10, C.bar);
      bitmap(g, ICON_DOTS, SX + SW - 11, y + 4, { '#': C.text });
      hot.more = { x: SX + SW - 15, y: y - 1, w: 13, h: 12 };
      break;
    }
    case 'ios-chrome': {
      statusBar(g);
      rect(g, SX, SY + 7, SW, 12, C.bar);
      pill(g, SX + 4, SY + 8, SW - 8, 9, C.pill);
      tt(g, 'NATCON.APP', SX + 8, SY + 10, C.text);
      bitmap(g, ICON_SHARE, SX + SW - 12, SY + 8, { '#': C.text });
      hot.share = { x: SX + SW - 14, y: SY + 6, w: 9, h: 12 };
      page(g, SY + 19, bottom - 13);
      toolbar(bottom - 13, [ICON_BACK, ICON_FWD, ICON_PLUS_BOX, ICON_TABS, ICON_DOTS], null, 'more');
      break;
    }
    case 'ios-firefox': {
      statusBar(g);
      rect(g, SX, SY + 7, SW, 12, C.bar);
      addressPill(SY + 8);
      page(g, SY + 19, bottom - 13);
      toolbar(bottom - 13, [ICON_BACK, ICON_FWD, ICON_HOME, ICON_TABS, ICON_BURGER], 4, 'more');
      break;
    }
    case 'ios-edge': {
      statusBar(g);
      rect(g, SX, SY + 7, SW, 12, C.bar);
      addressPill(SY + 8);
      page(g, SY + 19, bottom - 13);
      toolbar(bottom - 13, [ICON_BACK, ICON_FWD, ICON_DOTS, ICON_TABS, ICON_HOME], 2, 'more');
      break;
    }
    case 'and-chrome': {
      statusBar(g, true);
      rect(g, SX, SY + 7, SW, 12, C.bar);
      pill(g, SX + 3, SY + 8, SW - 16, 9, C.pill);
      tt(g, 'NATCON.APP', SX + 7, SY + 10, C.text);
      bitmap(g, ICON_KEBAB, SX + SW - 7, SY + 9, { '#': C.text });
      hot.more = { x: SX + SW - 10, y: SY + 7, w: 7, h: 9 };
      page(g, SY + 19, bottom);
      break;
    }
    case 'and-samsung': {
      statusBar(g, true);
      rect(g, SX, SY + 7, SW, 12, C.bar);
      addressPill(SY + 8);
      page(g, SY + 19, bottom - 13);
      toolbar(bottom - 13, [ICON_BACK, ICON_FWD, ICON_HOME, ICON_BOOK, ICON_TABS, ICON_BURGER], 5, 'more');
      break;
    }
    case 'and-firefox': {
      statusBar(g, true);
      page(g, SY + 7, bottom - 13);
      rect(g, SX, bottom - 13, SW, 13, C.bar);
      rect(g, SX, bottom - 13, SW, 1, C.barLine);
      addressPill(bottom - 11, SX + 3, SW - 16);
      bitmap(g, ICON_KEBAB, SX + SW - 7, bottom - 10, { '#': C.text });
      hot.more = { x: SX + SW - 10, y: bottom - 12, w: 7, h: 9 };
      break;
    }
    case 'and-edge': {
      statusBar(g, true);
      rect(g, SX, SY + 7, SW, 12, C.bar);
      addressPill(SY + 8);
      page(g, SY + 19, bottom - 13);
      toolbar(bottom - 13, [ICON_BACK, ICON_FWD, ICON_DOTS, ICON_TABS, ICON_HOME], 2, 'more');
      break;
    }
  }
  return hot;
}

// ---------- overlays ----------
const SHARE_ROWS = ['COPY', 'ADD BOOKMARK', 'ADD TO FAVORITES', 'FIND ON PAGE', 'ADD TO HOME SCREEN', 'MARKUP', 'PRINT'];
const HOME_ROW = 4;

function overlay(g: Px, o: Overlay, hot: Hot, scrollT: number): void {
  const bottom = SY + SH;
  switch (o.kind) {
    case 'none':
      return;
    case 'menu': {
      const rowH = 9;
      const w = o.from === 'bottom-sheet' ? SW : Math.min(SW - 4, Math.max(56, ...o.items.map(tw)) + 9);
      const h = o.items.length * rowH + 2;
      let x = SX + SW - w - 2;
      let y = SY + 18;
      if (o.from === 'bottom-right') y = bottom - 15 - h;
      if (o.from === 'bottom-sheet') {
        x = SX;
        y = bottom - h - 4;
        rect(g, SX, SY, SW, SH, C.scrim);
      }
      rect(g, x + 1, y + 1, w, h, '#00000040');
      pill(g, x, y, w, h, C.row);
      o.items.forEach((label, i) => {
        const ry = y + 1 + i * rowH;
        if (i > 0) rect(g, x + 3, ry, w - 6, 1, C.barLine);
        tt(g, label, x + 4, ry + 2, C.text);
        if (i === o.hi) hot.item = { x: x + 1, y: ry, w: w - 2, h: rowH };
      });
      if (o.from === 'bottom-sheet') rect(g, SX + 34, y + h, 16, 2, C.grey);
      return;
    }
    case 'share': {
      rect(g, SX, SY, SW, SH, C.scrim);
      const top = SY + 30;
      pill(g, SX, top, SW, bottom - top + 2, C.sheet);
      rect(g, SX + 36, top + 2, 12, 1, C.grey);
      appIcon(g, SX + 4, top + 5, 10);
      tt(g, 'NATCON', SX + 17, top + 5, C.text);
      tt(g, 'NATCON.APP', SX + 17, top + 11, C.grey);
      // app row
      const appsY = top + 19;
      ['#5fb56f', '#4b8fc6', '#e8c33c', '#e889a8', '#8f897a'].forEach((c, i) => pill(g, SX + 5 + i * 16, appsY, 11, 11, c));
      // list, scrollable
      const listTop = appsY + 15;
      const rowH = 10;
      const maxScroll = Math.max(0, SHARE_ROWS.length * rowH - (bottom - listTop - 4));
      const s = o.scroll === 'start' ? 0 : o.scroll === 'end' ? maxScroll : Math.round(maxScroll * scrollT);
      const clipTop = listTop;
      SHARE_ROWS.forEach((label, i) => {
        const ry = listTop + i * rowH - s;
        if (ry + rowH <= clipTop || ry >= bottom) return;
        const y0 = Math.max(ry, clipTop);
        const y1 = Math.min(ry + rowH, bottom);
        rect(g, SX + 3, y0, SW - 6, y1 - y0, C.row);
        if (ry >= clipTop && ry + rowH <= bottom) {
          if (i > 0) rect(g, SX + 5, ry, SW - 10, 1, C.barLine);
          tt(g, label, SX + 5, ry + 3, C.text);
          if (i === HOME_ROW) {
            frame(g, { x: SX + SW - 11, y: ry + 2, w: 7, h: 7 }, C.text);
            bitmap(g, ICON_PLUS, SX + SW - 9, ry + 4, { '#': C.text });
            hot['home-row'] = { x: SX + 3, y: ry, w: SW - 6, h: rowH };
          }
        }
      });
      return;
    }
    case 'ios-add': {
      rect(g, SX, SY, SW, SH, C.scrim);
      const top = SY + 12;
      pill(g, SX, top, SW, bottom - top + 2, C.sheet);
      tt(g, 'CANCEL', SX + 4, top + 4, C.blue);
      tt(g, 'ADD', SX + SW - 16, top + 4, C.blue);
      hot.add = { x: SX + SW - 19, y: top + 1, w: 17, h: 11 };
      rect(g, SX + 3, top + 13, SW - 6, 1, C.barLine);
      const cy = top + 18;
      pill(g, SX + 3, cy, SW - 6, 22, C.row);
      appIcon(g, SX + 6, cy + 4, 14);
      tt(g, 'NATCON', SX + 24, cy + 5, C.text);
      rect(g, SX + 24, cy + 11, SW - 32, 1, C.barLine);
      tt(g, 'NATCON.APP', SX + 24, cy + 14, C.grey);
      if (o.toggle) {
        const ty = cy + 26;
        pill(g, SX + 3, ty, SW - 6, 12, C.row);
        tt(g, 'OPEN AS WEB APP', SX + 5, ty + 4, C.text);
        const kx = SX + SW - 15;
        pill(g, kx, ty + 2, 11, 8, C.green);
        rect(g, kx + 6, ty + 3, 4, 6, '#ffffff');
        hot.toggle = { x: kx - 1, y: ty + 1, w: 13, h: 10 };
      }
      return;
    }
    case 'dialog': {
      rect(g, SX, SY, SW, SH, C.scrim);
      const w = SW - 4;
      const h = 44;
      const x = SX + 2;
      const y = SY + Math.floor((SH - h) / 2);
      pill(g, x, y, w, h, C.row);
      tt(g, o.title, x + 4, y + 5, C.text);
      appIcon(g, x + 4, y + 13, 10);
      tt(g, 'NATCON', x + 18, y + 15, C.text);
      const okX = x + w - 5 - tw(o.ok);
      tt(g, o.ok, okX, y + h - 10, C.blue);
      tt(g, 'CANCEL', okX - 8 - tw('CANCEL'), y + h - 10, C.blue);
      hot.ok = { x: okX - 3, y: y + h - 13, w: tw(o.ok) + 6, h: 11 };
      return;
    }
    case 'home': {
      // home screen wallpaper and icon grid
      rect(g, SX, SY, SW, SH, '#2c3a4a');
      rect(g, SX, SY + 60, SW, SH - 60, '#34465a');
      statusBar(g, true);
      const cols = ['#5fb56f', '#4b8fc6', '#e8c33c', '#e889a8', '#8f897a', '#d9483b', '#7cc06a', '#f1e7c8'];
      let k = 0;
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 4; c++) {
          const x = SX + 7 + c * 19;
          const y = SY + 14 + r * 22;
          if (r === 2 && c === 1) {
            appIcon(g, x - 2, y - 2, 14);
            tt(g, 'NATCON', x - 4, y + 13, C.cream);
            hot.icon = { x: x - 3, y: y - 3, w: 16, h: 16 };
          } else if (r < 2 || c === 0) {
            pill(g, x, y, 11, 11, cols[k++ % cols.length]);
          }
        }
      // dock
      pill(g, SX + 4, SY + SH - 18, SW - 8, 15, '#ffffff33');
      for (let c = 0; c < 4; c++) pill(g, SX + 9 + c * 18, SY + SH - 16, 11, 11, cols[(c + 3) % cols.length]);
      return;
    }
  }
}

// ---------- timeline ----------
export function guideDuration(gd: Guide): number {
  return gd.steps.reduce((t, s) => t + s.shots.reduce((u, sh) => u + sh.dur, 0), 0);
}

export function stepStart(gd: Guide, i: number): number {
  let t = 0;
  for (let k = 0; k < i; k++) t += gd.steps[k].shots.reduce((u, sh) => u + sh.dur, 0);
  return t;
}

/** A representative still for step i (finger on the target) for reduced motion. */
export function stillTime(gd: Guide, i: number): number {
  const shots = gd.steps[i].shots;
  let t = stepStart(gd, i);
  for (let k = 0; k < shots.length - 1; k++) t += shots[k].dur;
  return t + shots[shots.length - 1].dur * 0.5;
}

function locate(gd: Guide, t: number): { step: number; shot: Shot; u: number; prev: Shot | null } {
  const total = guideDuration(gd);
  let tt0 = ((t % total) + total) % total;
  let prev: Shot | null = null;
  for (let i = 0; i < gd.steps.length; i++) {
    for (const sh of gd.steps[i].shots) {
      if (tt0 < sh.dur) return { step: i, shot: sh, u: tt0 / sh.dur, prev };
      tt0 -= sh.dur;
      prev = sh;
    }
  }
  const last = gd.steps[gd.steps.length - 1];
  return { step: gd.steps.length - 1, shot: last.shots[last.shots.length - 1], u: 1, prev };
}

export function stepAt(gd: Guide, t: number): number {
  return locate(gd, t).step;
}

/** Where the fingertip lands: right part of wide rows (so the label stays readable), else the middle. */
const center = (r: Rect): [number, number] => [r.w > 30 ? r.x + r.w - 12 : r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2)];
const REST: [number, number] = [SX + SW - 18, SY + SH - 40];

// ---------- composite ----------
export interface RenderOptions {
  /** Draw caption + dots under the phone (videos and inline canvas both do). */
  caption?: boolean;
  /** Still frame (reduced motion): keep the highlight on. */
  still?: boolean;
}

export function renderGuide(g: Px, gd: Guide, t: number, opts: RenderOptions = {}): void {
  // 12 fps stepped time: chunky, like the game.
  t = Math.floor(t * 12) / 12;
  const { step, shot, u } = locate(gd, t);

  rect(g, 0, 0, GW, GH, C.bg);
  // phone body with notched corners
  pill(g, PX0 - 1, PY0 - 1, PW + 2, PH + 2, C.ink);
  pill(g, PX0, PY0, PW, PH, C.body);
  rect(g, PX0 + 1, PY0 + 1, PW - 2, 1, C.bodyHi);
  rect(g, PX0 + 1, PY0 + 1, 1, PH - 2, C.bodyHi);
  rect(g, SX - 1, SY - 1, SW + 2, SH + 2, C.ink);

  const scrollT = shot.act === 'scroll' ? Math.min(1, Math.max(0, (u - 0.15) / 0.6)) : 1;
  const hot = shot.overlay.kind === 'home' ? {} : chrome(g, shot.chrome);
  overlay(g, shot.overlay, hot, scrollT);

  // highlight + finger
  const target = shot.target ? hot[shot.target] : undefined;
  if (target) {
    // Absolute timing inside the shot: glide in (0.7 s), hover with the target blinking, then tap
    // near the end so the next screen follows the tap. Long holds stay readable when floating.
    const e = u * shot.dur;
    const tapAt = Math.max(0.9, shot.dur - 0.8);
    const blink = Math.floor(t * 4) % 2 === 0;
    if (e > 0.4 && (blink || shot.act === 'point' || opts.still)) {
      frame(g, { x: target.x - 1, y: target.y - 1, w: target.w + 2, h: target.h + 2 }, C.gold);
      frame(g, { x: target.x - 2, y: target.y - 2, w: target.w + 4, h: target.h + 4 }, C.goldDk);
    }
    const [tx, ty] = center(target);
    let fx = tx;
    let fy = ty;
    if (shot.act === 'scroll') {
      // drag upwards across the list
      fx = SX + SW - 26;
      fy = Math.round(SY + SH - 12 - 40 * scrollT);
      if (u > 0.8) {
        const k = Math.min(1, (u - 0.8) / 0.15);
        fx = Math.round(fx + (tx - fx) * k);
        fy = Math.round(fy + (ty - fy) * k);
      }
    } else {
      const k = Math.min(1, e / 0.7);
      const ease = 1 - (1 - k) * (1 - k);
      fx = Math.round(REST[0] + (tx - REST[0]) * ease);
      fy = Math.round(REST[1] + (ty - REST[1]) * ease);
    }
    const pressed = shot.act === 'tap' && e >= tapAt && e < tapAt + 0.25;
    if (shot.act === 'tap' && e >= tapAt) {
      const r = Math.floor((e - tapAt) * 20);
      ring(g, tx, ty, 2 + r, C.cream);
    }
    // fingertip is at FINGER pixel (3,0); offset so the tip sits on the target
    bitmap(g, FINGER, fx - 3, fy - 1 + (pressed ? 1 : 0), { k: C.ink, w: '#f4d7b8' });
  }

  if (opts.caption !== false) {
    const cap = gd.steps[step].caption;
    const prefix = `${step + 1}.`;
    const lines = wrapText(cap, GW - 6 - textWidth(prefix) - 4);
    const y0 = PY0 + PH + 4;
    drawText(g, prefix, 3, y0, { color: C.gold, shadow: C.ink });
    lines.slice(0, 2).forEach((line, i) => {
      drawText(g, line, 3 + textWidth(prefix) + 4, y0 + i * 12, { color: C.cream, shadow: C.ink });
    });
    // progress dots
    const n = gd.steps.length;
    const dw = 6;
    const dx0 = Math.floor((GW - (n * dw + (n - 1) * 3)) / 2);
    for (let i = 0; i < n; i++) {
      rect(g, dx0 + i * (dw + 3), GH - 6, dw, 3, i === step ? C.gold : '#4a3a2a');
    }
  }
}

function ring(g: Px, cx: number, cy: number, r: number, col: string): void {
  g.fillStyle = col;
  for (let a = 0; a < 32; a++) {
    const th = (a / 32) * Math.PI * 2;
    g.fillRect(Math.round(cx + Math.cos(th) * r), Math.round(cy + Math.sin(th) * r), 1, 1);
  }
}
