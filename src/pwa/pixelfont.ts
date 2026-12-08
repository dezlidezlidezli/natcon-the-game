// Bitmap lettering for PWA panels, drawn pixel by pixel on a canvas (no font files).
// 5x7 capitals in the style of concepts/retro, plus lowercase with 2-row descenders for
// longer instruction text. Text is rendered at 1 canvas pixel per font pixel and integer-scaled
// with CSS `image-rendering: pixelated`.

type Glyph = string[];

/** The only drawing calls the bitmap code uses, so frames can also be rendered in Node. */
export interface Px {
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillRect(x: number, y: number, w: number, h: number): void;
}

const G: Record<string, Glyph> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  a: ['.....', '.....', '.###.', '....#', '.####', '#...#', '.####'],
  b: ['#....', '#....', '#.##.', '##..#', '#...#', '#...#', '####.'],
  c: ['.....', '.....', '.###.', '#....', '#....', '#...#', '.###.'],
  d: ['....#', '....#', '.##.#', '#..##', '#...#', '#...#', '.####'],
  e: ['.....', '.....', '.###.', '#...#', '#####', '#....', '.###.'],
  f: ['..##', '.#..', '####', '.#..', '.#..', '.#..', '.#..'],
  g: ['.....', '.....', '.####', '#...#', '#...#', '#...#', '.####', '....#', '.###.'],
  h: ['#....', '#....', '#.##.', '##..#', '#...#', '#...#', '#...#'],
  i: ['.#.', '...', '##.', '.#.', '.#.', '.#.', '###'],
  j: ['...#', '....', '..##', '...#', '...#', '...#', '...#', '#..#', '.##.'],
  k: ['#...', '#...', '#..#', '#.#.', '##..', '#.#.', '#..#'],
  l: ['##.', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  m: ['.....', '.....', '##.#.', '#.#.#', '#.#.#', '#.#.#', '#.#.#'],
  n: ['.....', '.....', '#.##.', '##..#', '#...#', '#...#', '#...#'],
  o: ['.....', '.....', '.###.', '#...#', '#...#', '#...#', '.###.'],
  p: ['.....', '.....', '####.', '#...#', '#...#', '#...#', '####.', '#....', '#....'],
  q: ['.....', '.....', '.####', '#...#', '#...#', '#...#', '.####', '....#', '....#'],
  r: ['.....', '.....', '#.##.', '##..#', '#....', '#....', '#....'],
  s: ['.....', '.....', '.####', '#....', '.###.', '....#', '####.'],
  t: ['.#..', '.#..', '####', '.#..', '.#..', '.#..', '..##'],
  u: ['.....', '.....', '#...#', '#...#', '#...#', '#..##', '.##.#'],
  v: ['.....', '.....', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  w: ['.....', '.....', '#...#', '#...#', '#.#.#', '#.#.#', '.#.#.'],
  x: ['.....', '.....', '#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
  y: ['.....', '.....', '#...#', '#...#', '#...#', '#...#', '.####', '....#', '.###.'],
  z: ['.....', '.....', '#####', '...#.', '..#..', '.#...', '#####'],
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['...', '...', '...', '...', '...', '...', '...'],
  '.': ['.', '.', '.', '.', '.', '.', '#'],
  ',': ['..', '..', '..', '..', '..', '.#', '.#', '#.'],
  ':': ['.', '.', '#', '.', '.', '#', '.'],
  ';': ['..', '..', '.#', '..', '..', '.#', '.#', '#.'],
  '!': ['#', '#', '#', '#', '#', '.', '#'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  "'": ['#', '#', '.', '.', '.', '.', '.'],
  '"': ['#.#', '#.#', '...', '...', '...', '...', '...'],
  '-': ['...', '...', '...', '###', '...', '...', '...'],
  '—': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '=': ['....', '....', '####', '....', '####', '....', '....'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '(': ['.#', '#.', '#.', '#.', '#.', '#.', '.#'],
  ')': ['#.', '.#', '.#', '.#', '.#', '.#', '#.'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  $: ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
  '%': ['##..#', '##.#.', '...#.', '..#..', '.#...', '.#.##', '#..##'],
  '>': ['#...', '.#..', '..#.', '...#', '..#.', '.#..', '#...'],
  '<': ['...#', '..#.', '.#..', '#...', '.#..', '..#.', '...#'],
  '#': ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.'],
  '*': ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#', '.....'],
  '·': ['..', '..', '..', '##', '##', '..', '..'],
  '•': ['..', '..', '..', '##', '##', '..', '..'],
  '×': ['.....', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '.....'],
  '↓': ['..#..', '..#..', '..#..', '..#..', '#.#.#', '.###.', '..#..'],
  '↑': ['..#..', '.###.', '#.#.#', '..#..', '..#..', '..#..', '..#..'],
  _: ['.....', '.....', '.....', '.....', '.....', '.....', '#####'],
};

const ALIASES: Record<string, string> = { '’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '…': '...' };

/** Font pixel metrics. */
export const CAP_H = 7;
export const CELL_H = 9; // capitals + descender rows
export const LINE_GAP = 3;

function normalise(s: string): string {
  let out = '';
  for (const ch of s) out += ALIASES[ch] ?? ch;
  return out;
}

function glyph(ch: string): Glyph {
  return G[ch] ?? G[ch.toUpperCase()] ?? G['?'];
}

export function textWidth(s: string): number {
  let w = 0;
  let n = 0;
  for (const ch of normalise(s)) {
    w += glyph(ch)[0].length + 1;
    n++;
  }
  return n ? w - 1 : 0;
}

/** Greedy word wrap to a width in font pixels. Honours explicit newlines. */
export function wrapText(s: string, maxW: number): string[] {
  const lines: string[] = [];
  for (const para of normalise(s).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (!line || textWidth(next) <= maxW) {
        line = next;
      } else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

export interface DrawOptions {
  color: string;
  shadow?: string | null;
}

export function drawText(g: Px, s: string, x: number, y: number, o: DrawOptions): void {
  const passes: Array<[string, number]> = o.shadow ? [[o.shadow, 1], [o.color, 0]] : [[o.color, 0]];
  for (const [col, off] of passes) {
    g.fillStyle = col;
    let cx = x;
    for (const ch of normalise(s)) {
      const gl = glyph(ch);
      for (let r = 0; r < gl.length; r++) {
        const row = gl[r];
        for (let c = 0; c < row.length; c++) if (row[c] === '#') g.fillRect(cx + c + off, y + r + off, 1, 1);
      }
      cx += gl[0].length + 1;
    }
  }
}

export interface PixelTextOptions {
  /** CSS pixels per font pixel (integer). */
  scale?: number;
  color?: string;
  shadow?: string | null;
  align?: 'left' | 'center';
  /** Wrap to the element's width (default true). Single-line text can pass false. */
  wrap?: boolean;
}

const observers = new WeakMap<HTMLElement, ResizeObserver>();

/**
 * A span that renders `text` in bitmap lettering. The real text stays in the DOM (visually hidden)
 * for screen readers and tests. Re-wraps when its width changes.
 */
export function pixelText(text: string, opts: PixelTextOptions = {}): HTMLSpanElement {
  const scale = opts.scale ?? 2;
  const wrap = opts.wrap ?? true;
  const el = document.createElement('span');
  el.className = 'ncp-text' + (opts.align === 'center' ? ' ncp-center' : '') + (wrap ? ' ncp-wrap' : '');
  const sr = document.createElement('span');
  sr.className = 'ncp-sr';
  sr.textContent = text;
  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  el.append(cv, sr);

  let lastW = -1;
  const render = (): void => {
    const avail = wrap ? Math.floor(el.clientWidth / scale) : Infinity;
    if (wrap && avail <= 0) return; // not laid out yet; the observer will call again
    if (avail === lastW && cv.width > 0) return;
    lastW = avail;
    const lines = wrap ? wrapText(text, avail) : normalise(text).split('\n');
    const w = Math.max(1, ...lines.map(textWidth)) + (opts.shadow === null ? 0 : 1);
    const lineH = CELL_H + LINE_GAP;
    const hasDesc = /[gjpqy,;]/.test(lines[lines.length - 1] ?? '');
    const h = (lines.length - 1) * lineH + (hasDesc ? CELL_H : CAP_H) + (opts.shadow === null ? 0 : 1);
    cv.width = w;
    cv.height = h;
    cv.style.width = w * scale + 'px';
    cv.style.height = h * scale + 'px';
    const g = cv.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, w, h);
    lines.forEach((line, i) => {
      const lw = textWidth(line);
      const x = opts.align === 'center' ? Math.floor((w - lw) / 2) : 0;
      drawText(g, line, x, i * lineH, {
        color: opts.color ?? '#f6f0dc',
        shadow: opts.shadow === undefined ? '#17120e' : opts.shadow,
      });
    });
  };

  if (wrap && typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => render());
    ro.observe(el);
    observers.set(el, ro);
    // Also try right away in case the element is already in the document.
    queueMicrotask(render);
  } else {
    render();
  }
  return el;
}
