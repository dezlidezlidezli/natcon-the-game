// Small pixel-art icons drawn purely with CSS (one box-shadow per pixel), so the install
// instructions can show the browser's buttons without image files or fixed screen positions.

const PAL: Record<string, string> = {
  k: '#17120e', // outline
  w: '#f6f0dc', // cream
  b: '#4b8fc6', // iOS-ish blue
  B: '#2f6a9c',
  g: '#5fb56f', // switch on
  G: '#2f4a3a',
  r: '#e05a3a',
  y: '#e8c33c',
  o: '#e07a2a',
  s: '#8f897a', // grey
  d: '#2a2218',
  l: '#6a5a48',
};

export function pixelIcon(rows: string[], unit = 3, label?: string): HTMLSpanElement {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const shadows: string[] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = PAL[row[x]];
      if (col) shadows.push(`${(x + 1) * unit}px ${(y + 1) * unit}px 0 0 ${col}`);
    }
  });
  const wrap = document.createElement('span');
  wrap.className = 'ncp-icon';
  wrap.style.width = w * unit + 'px';
  wrap.style.height = h * unit + 'px';
  if (label) {
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-label', label);
  } else {
    wrap.setAttribute('aria-hidden', 'true');
  }
  const dot = document.createElement('span');
  dot.style.cssText = `position:absolute;left:${-unit}px;top:${-unit}px;width:${unit}px;height:${unit}px;box-shadow:${shadows.join(',')}`;
  wrap.appendChild(dot);
  return wrap;
}

/** iOS Share: a tray with an arrow coming out of the top. */
export const ICON_SHARE = [
  '.....bb.....',
  '....bbbb....',
  '...bbbbbb...',
  '..bb.bb.bb..',
  '.....bb.....',
  '.....bb.....',
  '.bbb.bb.bbb.',
  '.b...bb...b.',
  '.b...bb...b.',
  '.b........b.',
  '.b........b.',
  '.b........b.',
  '.bbbbbbbbbb.',
];

/** Safari's "..." more button (iOS 26 compact layout keeps Share behind it). */
export const ICON_MORE = [
  '.ssssssssssss.',
  'ssssssssssssss',
  'sswwsswwsswwss',
  'sswwsswwsswwss',
  'ssssssssssssss',
  '.ssssssssssss.',
];

/** Add to Home Screen: a rounded square with a plus. */
export const ICON_ADD = [
  '.wwwwwwwwww.',
  'w..........w',
  'w....ww....w',
  'w....ww....w',
  'w....ww....w',
  'w.wwwwwwww.w',
  'w.wwwwwwww.w',
  'w....ww....w',
  'w....ww....w',
  'w....ww....w',
  'w..........w',
  '.wwwwwwwwww.',
];

/** "Open as Web App" switch, on. */
export const ICON_TOGGLE = [
  '..gggggggggg....',
  '.gggggggggwwww..',
  'gggggggggwwwwww.',
  'gggggggggwwwwww.',
  'gggggggggwwwwww.',
  'gggggggggwwwwww.',
  '.gggggggggwwww..',
  '..gggggggggg....',
];

/** Android browser menu (three vertical dots). */
export const ICON_KEBAB = ['ww', 'ww', '..', '..', 'ww', 'ww', '..', '..', 'ww', 'ww'];

/** Copy (two stacked sheets). */
export const ICON_COPY = [
  '..wwwwwww',
  '..w.....w',
  'wwwwwww.w',
  'w.....w.w',
  'w.....w.w',
  'w.....w.w',
  'w.....www',
  'w.....w..',
  'wwwwwww..',
];

/** Phone lying on its side with a turn arrow, for the rotate overlay. */
export const ICON_ROTATE = [
  '......yyyyy.........',
  '....yy.....yy.......',
  '...y.........y......',
  '..yyy........y......',
  '...y................',
  '....................',
  '..kkkkkkkkkkkkkkkkk.',
  '..kwwwwwwwwwwwwwwwk.',
  '..kwdddddddddddddwk.',
  '..kwdddddddddddddwk.',
  '..kwdddddddddddddwk.',
  '..kwdddddddddddddwk.',
  '..kwwwwwwwwwwwwwwwk.',
  '..kkkkkkkkkkkkkkkkk.',
];

/** Badge with lanyard, the app motif, for cards. */
export const ICON_BADGE = [
  '.oo......oo.',
  '..oo....oo..',
  '...oo..oo...',
  '....oooo....',
  '.....ss.....',
  '..kkkkkkkk..',
  '..kwwwwwwk..',
  '..kwrrrrwk..',
  '..kwwwwwwk..',
  '..kwkkkkwk..',
  '..kwwwwwwk..',
  '..kkkkkkkk..',
];
