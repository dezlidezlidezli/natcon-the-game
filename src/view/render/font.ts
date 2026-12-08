/**
 * Bitmap fonts drawn pixel by pixel onto canvases (no font files). Ported from
 * concepts/retro/engine/font.js and completed (lower case, punctuation, digits, a few symbols).
 *
 * BODY: proportional 5x7 (cap height 7, descenders 2 more rows). Line height LINE_H.
 * TINY: 3x5 capitals and digits, for shirt prints, placards and tiny labels.
 * Text is always drawn on the integer pixel grid of the canvas it lands on.
 */

export type Glyphs = Record<string, readonly string[]>;

const g = (s: string): readonly string[] => s.split('|');

/** Body font. Every glyph is 7 rows (or 9 with a descender). */
export const BODY: Glyphs = {
  A: g('.###.|#...#|#...#|#####|#...#|#...#|#...#'), B: g('####.|#...#|#...#|####.|#...#|#...#|####.'),
  C: g('.###.|#...#|#....|#....|#....|#...#|.###.'), D: g('####.|#...#|#...#|#...#|#...#|#...#|####.'),
  E: g('#####|#....|#....|####.|#....|#....|#####'), F: g('#####|#....|#....|####.|#....|#....|#....'),
  G: g('.###.|#...#|#....|#.###|#...#|#...#|.####'), H: g('#...#|#...#|#...#|#####|#...#|#...#|#...#'),
  I: g('###|.#.|.#.|.#.|.#.|.#.|###'), J: g('..###|...#.|...#.|...#.|...#.|#..#.|.##..'),
  K: g('#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#'), L: g('#....|#....|#....|#....|#....|#....|#####'),
  M: g('#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#'), N: g('#...#|##..#|##..#|#.#.#|#..##|#..##|#...#'),
  O: g('.###.|#...#|#...#|#...#|#...#|#...#|.###.'), P: g('####.|#...#|#...#|####.|#....|#....|#....'),
  Q: g('.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#'), R: g('####.|#...#|#...#|####.|#.#..|#..#.|#...#'),
  S: g('.####|#....|#....|.###.|....#|....#|####.'), T: g('#####|..#..|..#..|..#..|..#..|..#..|..#..'),
  U: g('#...#|#...#|#...#|#...#|#...#|#...#|.###.'), V: g('#...#|#...#|#...#|#...#|#...#|.#.#.|..#..'),
  W: g('#...#|#...#|#...#|#.#.#|#.#.#|#.#.#|.#.#.'), X: g('#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#'),
  Y: g('#...#|#...#|.#.#.|..#..|..#..|..#..|..#..'), Z: g('#####|....#|...#.|..#..|.#...|#....|#####'),
  a: g('....|....|.###|...#|.###|#..#|.###'), b: g('#...|#...|###.|#..#|#..#|#..#|###.'),
  c: g('...|...|.##|#..|#..|#..|.##'), d: g('...#|...#|.###|#..#|#..#|#..#|.###'),
  e: g('....|....|.##.|#..#|####|#...|.###'), f: g('..#|.#.|###|.#.|.#.|.#.|.#.'),
  g: g('....|....|.###|#..#|#..#|#..#|.###|...#|.##.'), h: g('#...|#...|###.|#..#|#..#|#..#|#..#'),
  i: g('#|.|#|#|#|#|#'), j: g('..#|...|..#|..#|..#|..#|..#|..#|##.'),
  k: g('#...|#...|#..#|#.#.|##..|#.#.|#..#'), l: g('#.|#.|#.|#.|#.|#.|.#'),
  m: g('.....|.....|##.#.|#.#.#|#.#.#|#.#.#|#.#.#'), n: g('....|....|###.|#..#|#..#|#..#|#..#'),
  o: g('....|....|.##.|#..#|#..#|#..#|.##.'), p: g('....|....|###.|#..#|#..#|#..#|###.|#...|#...'),
  q: g('....|....|.###|#..#|#..#|#..#|.###|...#|...#'), r: g('...|...|#.#|##.|#..|#..|#..'),
  s: g('....|....|.###|#...|.##.|...#|###.'), t: g('.#.|.#.|###|.#.|.#.|.#.|..#'),
  u: g('....|....|#..#|#..#|#..#|#..#|.###'), v: g('.....|.....|#...#|#...#|#...#|.#.#.|..#..'),
  w: g('.....|.....|#...#|#...#|#.#.#|#.#.#|.#.#.'), x: g('....|....|#..#|#..#|.##.|#..#|#..#'),
  y: g('....|....|#..#|#..#|#..#|#..#|.###|...#|.##.'), z: g('....|....|####|...#|.##.|#...|####'),
  'ö': g('#..#|....|.##.|#..#|#..#|#..#|.##.'), 'é': g('..#.|.#..|.##.|#..#|####|#...|.###'),
  '0': g('.###.|#...#|#..##|#.#.#|##..#|#...#|.###.'), '1': g('.#.|##.|.#.|.#.|.#.|.#.|###'),
  '2': g('.###.|#...#|....#|...#.|..#..|.#...|#####'), '3': g('####.|....#|....#|.###.|....#|....#|####.'),
  '4': g('...#.|..##.|.#.#.|#..#.|#####|...#.|...#.'), '5': g('#####|#....|####.|....#|....#|#...#|.###.'),
  '6': g('.###.|#....|#....|####.|#...#|#...#|.###.'), '7': g('#####|....#|...#.|..#..|.#...|.#...|.#...'),
  '8': g('.###.|#...#|#...#|.###.|#...#|#...#|.###.'), '9': g('.###.|#...#|#...#|.####|....#|....#|.###.'),
  ' ': g('..|..|..|..|..|..|..'),
  '.': g('.|.|.|.|.|.|#'), ',': g('..|..|..|..|..|..|.#|#.'), ':': g('.|.|#|.|.|.|#'), ';': g('..|..|.#|..|..|.#|#.'),
  '!': g('#|#|#|#|#|.|#'), '?': g('.###.|#...#|....#|...#.|..#..|.....|..#..'),
  "'": g('#|#|.|.|.|.|.'), '"': g('#.#|#.#|...|...|...|...|...'), '’': g('#|#|.|.|.|.|.'),
  '-': g('....|....|....|####|....|....|....'), '–': g('.....|.....|.....|#####|.....|.....|.....'),
  '+': g('.....|..#..|..#..|#####|..#..|..#..|.....'), '=': g('....|....|####|....|####|....|....'),
  '/': g('....#|....#|...#.|..#..|.#...|#....|#....'), '(': g('..#|.#.|#..|#..|#..|.#.|..#'),
  ')': g('#..|.#.|..#|..#|..#|.#.|#..'), '$': g('..#..|.####|#.#..|.###.|..#.#|####.|..#..'),
  '%': g('##..#|##..#|...#.|..#..|.#...|#..##|#..##'), '&': g('.##..|#..#.|.##..|.#...|#.#.#|#..#.|.##.#'),
  '#': g('.#.#.|#####|.#.#.|.#.#.|.#.#.|#####|.#.#.'), '*': g('.....|#.#.#|.###.|#####|.###.|#.#.#|.....'),
  '×': g('.....|.....|#...#|.#.#.|..#..|.#.#.|#...#'),
  '·': g('..|..|..|##|##|..|..'), '<': g('...#|..#.|.#..|#...|.#..|..#.|...#'), '>': g('#...|.#..|..#.|...#|..#.|.#..|#...'),
  '_': g('....|....|....|....|....|....|####'), '@': g('.###.|#...#|#.###|#.#.#|#.###|#....|.###.'),
  '…': g('.....|.....|.....|.....|.....|.....|#.#.#'),
  // UI symbols (private use): ▶ play, ❚❚ pause, ✓ tick, ✗ cross, ♪ sound, ↻ again, ♥, ★
  '▶': g('#....|##...|###..|####.|###..|##...|#....'), '⏸': g('##.##|##.##|##.##|##.##|##.##|##.##|##.##'),
  '✓': g('.....|....#|...##|#.##.|###..|.#...|.....'), '✗': g('.....|#...#|.#.#.|..#..|.#.#.|#...#|.....'),
  '♪': g('..##.|..#.#|..#..|..#..|.##..|###..|.#...'), '★': g('..#..|..#..|#####|.###.|.###.|##.##|#...#'),
  '♥': g('.....|##.##|#####|#####|.###.|..#..|.....'), '←': g('..#..|.#...|#####|.#...|..#..|.....|.....'),
};

/** Tiny 3x5 capitals and digits (shirt prints, placards, tiny labels). */
export const TINY: Glyphs = {
  A: g('.#.|#.#|###|#.#|#.#'), B: g('##.|#.#|##.|#.#|##.'), C: g('###|#..|#..|#..|###'), D: g('##.|#.#|#.#|#.#|##.'),
  E: g('###|#..|##.|#..|###'), F: g('###|#..|##.|#..|#..'), G: g('###|#..|#.#|#.#|###'), H: g('#.#|#.#|###|#.#|#.#'),
  I: g('###|.#.|.#.|.#.|###'), J: g('..#|..#|..#|#.#|###'), K: g('#.#|#.#|##.|#.#|#.#'), L: g('#..|#..|#..|#..|###'),
  M: g('#...#|##.##|#.#.#|#...#|#...#'), N: g('#..#|##.#|#.##|#..#|#..#'), O: g('###|#.#|#.#|#.#|###'),
  P: g('###|#.#|###|#..|#..'), Q: g('###|#.#|#.#|###|..#'), R: g('##.|#.#|##.|#.#|#.#'), S: g('###|#..|###|..#|###'),
  T: g('###|.#.|.#.|.#.|.#.'), U: g('#.#|#.#|#.#|#.#|###'), V: g('#.#|#.#|#.#|#.#|.#.'), W: g('#...#|#...#|#.#.#|##.##|#...#'),
  X: g('#.#|#.#|.#.|#.#|#.#'), Y: g('#.#|#.#|.#.|.#.|.#.'), Z: g('###|..#|.#.|#..|###'),
  '0': g('###|#.#|#.#|#.#|###'), '1': g('.#.|##.|.#.|.#.|###'), '2': g('###|..#|###|#..|###'), '3': g('###|..#|.##|..#|###'),
  '4': g('#.#|#.#|###|..#|..#'), '5': g('###|#..|###|..#|###'), '6': g('###|#..|###|#.#|###'), '7': g('###|..#|..#|.#.|.#.'),
  '8': g('###|#.#|###|#.#|###'), '9': g('###|#.#|###|..#|###'), ' ': g('.|.|.|.|.'), "'": g('#|#|.|.|.'),
  '.': g('.|.|.|.|#'), '!': g('#|#|#|.|#'), '-': g('...|...|###|...|...'), '$': g('.#.|###|##.|.##|###'),
  '/': g('..#|..#|.#.|#..|#..'), ':': g('.|#|.|#|.'), '&': g('.#.|#.#|.#.|#.#|.##'), '?': g('###|..#|.##|...|.#.'),
};

/** Body font metrics. */
export const CAP_H = 7;
export const LINE_H = 11;
export const TINY_H = 5;

function glyph(font: Glyphs, ch: string): readonly string[] {
  return font[ch] ?? font[ch.toUpperCase()] ?? font['?'] ?? (font[' '] as readonly string[]);
}

/** Width in pixels of a single line (glyphs plus 1 px spacing). */
export function textWidth(s: string, font: Glyphs = BODY): number {
  let w = 0;
  for (const ch of s) w += (glyph(font, ch)[0] as string).length + 1;
  return Math.max(0, w - 1);
}

export interface DrawTextOptions {
  font?: Glyphs;
  /** 1 px drop shadow colour (down-right). */
  shadow?: string | null;
  /** 1 px outline colour all round (8-connected). Use for text over the 3D world. */
  outline?: string | null;
  /** Integer scale (each font pixel becomes scale x scale). */
  scale?: number;
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Draw one line of text with its top-left at (x, y). Returns the drawn width. */
export function drawText(ctx: Ctx2D, s: string, x: number, y: number, col: string, o: DrawTextOptions = {}): number {
  const font = o.font ?? BODY;
  const k = Math.max(1, Math.round(o.scale ?? 1));
  x = Math.round(x);
  y = Math.round(y);
  const tw = textWidth(s, font) * k;
  // Pixel text is hundreds of 1x1 fillRects (9x that with an outline): a line drawn again (HUD,
  // tags, labels, popups) is blitted from a cached sprite instead. Identical pixels: plain
  // source-over compositing is associative, so sprite-then-blit equals plotting in place (at
  // globalAlpha 1; translucent draws plot directly).
  const spr = s && ctx.globalAlpha === 1 && ctx.globalCompositeOperation === 'source-over' ? textSprite(s, font, k, col, o.outline ?? null, o.shadow ?? null, tw) : null;
  if (spr) {
    const pad = o.outline ? k : 0;
    if (ctx.imageSmoothingEnabled) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(spr, x - pad, y - pad);
    clipLog(ctx, s, x, y, tw, k, font, o);
    return tw;
  }
  drawTextPlain(ctx, s, x, y, col, font, k, o.outline ?? null, o.shadow ?? null);
  clipLog(ctx, s, x, y, tw, k, font, o);
  return tw;
}

function clipLog(ctx: Ctx2D, s: string, x: number, y: number, tw: number, k: number, font: Glyphs, o: DrawTextOptions): void {
  const log = (globalThis as { __ncClip?: ClipRecord[] | null }).__ncClip;
  if (log && s.trim() && 'getTransform' in ctx) {
    const m = ctx.getTransform();
    const pad = o.outline ? k : 0;
    log.push({
      text: s,
      x: Math.round(m.e + x * m.a) - pad,
      y: Math.round(m.f + y * m.d) - pad,
      w: tw * m.a + pad * 2 + (o.shadow ? k : 0),
      h: (glyph(font, 'A').length * k) * m.d + pad * 2 + (o.shadow ? k : 0),
      cw: ctx.canvas.width,
      ch: ctx.canvas.height,
      tiny: font === TINY,
    });
  }
}

// ------------------------------------------------------------------ text sprite cache
type SpriteCanvas = HTMLCanvasElement | OffscreenCanvas;
const SPRITE_MAX = 400;
const sprites = new Map<string, SpriteCanvas>();
/** Lines seen once: a sprite is made on the second draw, so one-off strings (a number counting up
 * every frame) never pay for a canvas. */
const seenOnce = new Set<string>();
const fontIds = new Map<Glyphs, number>();
const canMakeCanvas = (): boolean => typeof OffscreenCanvas !== 'undefined' || typeof document !== 'undefined';

function textSprite(s: string, font: Glyphs, k: number, col: string, outline: string | null, shadow: string | null, tw: number): SpriteCanvas | null {
  let fid = fontIds.get(font);
  if (fid === undefined) {
    fid = fontIds.size;
    fontIds.set(font, fid);
  }
  const key = `${fid}|${k}|${col}|${outline ?? ''}|${shadow ?? ''}|${s}`;
  const hit = sprites.get(key);
  if (hit) {
    // keep recently used lines at the young end (Map order = age)
    sprites.delete(key);
    sprites.set(key, hit);
    return hit;
  }
  if (!seenOnce.has(key)) {
    if (seenOnce.size > 2000) seenOnce.clear();
    seenOnce.add(key);
    return null;
  }
  if (!canMakeCanvas()) return null;
  seenOnce.delete(key);
  let rows = 0;
  for (const ch of s) rows = Math.max(rows, glyph(font, ch).length);
  const pad = outline ? k : 0;
  const w = tw + pad * 2 + (shadow ? k : 0);
  const h = rows * k + pad * 2 + (shadow ? k : 0);
  if (w <= 0 || h <= 0) return null;
  const c: SpriteCanvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d') as Ctx2D | null;
  if (!g) return null;
  drawTextPlain(g, s, pad, pad, col, font, k, outline, shadow);
  sprites.set(key, c);
  if (sprites.size > SPRITE_MAX) sprites.delete(sprites.keys().next().value as string);
  return c;
}

function drawTextPlain(ctx: Ctx2D, s: string, x: number, y: number, col: string, font: Glyphs, k: number, outline: string | null, shadow: string | null): void {
  const plot = (ox: number, oy: number, c: string): void => {
    ctx.fillStyle = c;
    let cx = x;
    for (const ch of s) {
      const gl = glyph(font, ch);
      for (let r = 0; r < gl.length; r++) {
        const row = gl[r] as string;
        for (let c2 = 0; c2 < row.length; c2++) if (row[c2] === '#') ctx.fillRect(cx + c2 * k + ox, y + r * k + oy, k, k);
      }
      cx += ((gl[0] as string).length + 1) * k;
    }
  };
  if (outline) for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) plot(ox * k, oy * k, outline);
  if (shadow) plot(k, k, shadow);
  plot(0, 0, col);
}

/**
 * Clipping audit hook (tests/e2e/clipping.cjs): while `globalThis.__ncClip` is an array, every
 * drawText call appends the rect it covered, in pixels of the canvas it drew to.
 */
export interface ClipRecord {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Size of the target canvas (tells the UI grid, the world grid and sprite caches apart). */
  cw: number;
  ch: number;
  tiny: boolean;
}

/** True when `s` fits in `maxW` pixels on one line. */
export function textFits(s: string, maxW: number, font: Glyphs = BODY, scale = 1): boolean {
  return textWidth(s, font) * scale <= maxW;
}

/** `s` cut to fit `maxW` pixels on one line, ending in an ellipsis when cut. Never overflows. */
export function fitText(s: string, maxW: number, font: Glyphs = BODY, scale = 1): string {
  if (textFits(s, maxW, font, scale)) return s;
  const dots = '…' in font ? '…' : '.';
  let cut = [...s];
  while (cut.length && !textFits(cut.join('').trimEnd() + dots, maxW, font, scale)) cut = cut.slice(0, -1);
  return cut.length ? cut.join('').trimEnd() + dots : '';
}

/** Greedy word wrap into lines no wider than maxW pixels. Honours '\n'. */
export function wrapText(s: string, maxW: number, font: Glyphs = BODY, scale = 1): string[] {
  const lines: string[] = [];
  for (const para of s.split('\n')) {
    let cur = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${word}` : word;
      if (textWidth(next, font) * scale <= maxW || !cur) cur = next;
      else {
        lines.push(cur);
        cur = word;
      }
    }
    lines.push(cur);
  }
  return lines;
}

/** Draw wrapped, aligned text. Returns the height used. */
export function drawTextBlock(
  ctx: Ctx2D,
  s: string,
  x: number,
  y: number,
  maxW: number,
  col: string,
  o: DrawTextOptions & { align?: 'left' | 'center' | 'right'; lineH?: number } = {},
): number {
  const k = Math.max(1, Math.round(o.scale ?? 1));
  const lines = wrapText(s, maxW, o.font ?? BODY, k);
  const lh = (o.lineH ?? (o.font === TINY ? TINY_H + 2 : LINE_H)) * k;
  lines.forEach((line, i) => {
    const w = textWidth(line, o.font ?? BODY) * k;
    const lx = o.align === 'center' ? x + Math.floor((maxW - w) / 2) : o.align === 'right' ? x + maxW - w : x;
    drawText(ctx, line, lx, y + i * lh, col, o);
  });
  return lines.length * lh;
}
