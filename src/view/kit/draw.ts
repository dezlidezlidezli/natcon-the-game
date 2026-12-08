/**
 * Pixel painters for the UI grid (and minigame stages). All coordinates are integer game pixels
 * on a PixelLayer context; every colour comes from PAL. Minigames use these for their own 2D
 * art so everything shares one look. Never restyle the kit's own widgets.
 */
import { INK, PAL } from '../render/palette';
import { BODY, LINE_H, TINY, drawText, drawTextBlock, fitText, textWidth, wrapText, type Glyphs } from '../render/font';

export type Ctx = CanvasRenderingContext2D;
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export { drawText, drawTextBlock, textWidth, wrapText, BODY, TINY, LINE_H };

export function fill(ctx: Ctx, x: number, y: number, w: number, h: number, c: string): void {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Ink-bordered panel with clipped corners, optional bevel highlight/lowlight and drop shadow. */
export function panel(ctx: Ctx, r: Rect, fillC: string, o: { hi?: string; lo?: string; shadow?: boolean; border?: string } = {}): void {
  const { x, y, w, h } = r;
  if (o.shadow) {
    ctx.fillStyle = PAL.ui.shade;
    ctx.fillRect(x + 2, y + h, w - 2, 2);
    ctx.fillRect(x + w, y + 2, 2, h - 2);
  }
  ctx.fillStyle = o.border ?? INK;
  ctx.fillRect(x + 1, y, w - 2, h);
  ctx.fillRect(x, y + 1, w, h - 2);
  ctx.fillStyle = fillC;
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  if (o.hi) {
    ctx.fillStyle = o.hi;
    ctx.fillRect(x + 2, y + 1, w - 4, 1);
    ctx.fillRect(x + 1, y + 2, 1, h - 4);
  }
  if (o.lo) {
    ctx.fillStyle = o.lo;
    ctx.fillRect(x + 2, y + h - 2, w - 4, 1);
    ctx.fillRect(x + w - 2, y + 2, 1, h - 4);
  }
}

/** Paper card (tutorial, result, pause). */
export function card(ctx: Ctx, r: Rect): void {
  panel(ctx, r, PAL.ui.paper, { hi: PAL.path[3], lo: PAL.path[1], shadow: true });
}

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

const BTN: Record<ButtonVariant, { fill: string; hi: string; lo: string; fg: string }> = {
  primary: { fill: PAL.ui.accent, hi: PAL.marker[2], lo: PAL.ui.accentDark, fg: INK },
  secondary: { fill: PAL.path[2], hi: PAL.path[3], lo: PAL.path[0], fg: INK },
  danger: { fill: PAL.ui.bad, hi: PAL.flyer[3], lo: PAL.ui.badDark, fg: PAL.paper },
  ghost: { fill: PAL.ui.chip, hi: PAL.ui.chipHi, lo: INK, fg: PAL.paper },
};

/** A button face (>= 24 UI px tall = 48 pt at the usual scale). `pressed` sinks it 1 px. */
export function button(ctx: Ctx, r: Rect, label: string, variant: ButtonVariant = 'primary', pressed = false): void {
  const s = BTN[variant];
  const y = r.y + (pressed ? 1 : 0);
  if (!pressed) fill(ctx, r.x + 1, r.y + r.h, r.w - 2, 1, INK);
  panel(ctx, { x: r.x, y, w: r.w, h: r.h }, s.fill, pressed ? { lo: s.hi } : { hi: s.hi, lo: s.lo });
  const tw = textWidth(label);
  drawText(ctx, label, r.x + Math.floor((r.w - tw) / 2), y + Math.floor((r.h - 7) / 2), s.fg);
}

/** A HUD chip: dark panel with text (and optional leading dot colour). */
export function chip(ctx: Ctx, x: number, y: number, text: string, o: { fill?: string; hi?: string; dot?: string; fg?: string; minW?: number } = {}): Rect {
  const w = Math.max(o.minW ?? 0, textWidth(text) + (o.dot ? 14 : 8));
  const r = { x, y, w, h: 13 };
  panel(ctx, r, o.fill ?? PAL.ui.chip, { hi: o.hi ?? PAL.ui.chipHi });
  if (o.dot) {
    fill(ctx, x + 4, y + 4, 4, 5, o.dot);
    fill(ctx, x + 5, y + 3, 2, 7, o.dot);
  }
  drawText(ctx, text, x + (o.dot ? 11 : 4), y + 3, o.fg ?? PAL.paper);
  return r;
}

/** A horizontal meter 0..1: label to the left, bar taking the remaining width. */
export function meter(ctx: Ctx, r: Rect, value: number, label: string, tone: 'good' | 'bad' | 'neutral' = 'neutral'): void {
  const lab = fitText(label, Math.floor(r.w / 2));
  const lw = textWidth(lab) + 4;
  drawText(ctx, lab, r.x, r.y + Math.floor((r.h - 7) / 2), PAL.paper, { outline: INK });
  const bar = { x: r.x + lw, y: r.y, w: r.w - lw, h: r.h };
  panel(ctx, bar, PAL.ui.chip);
  const v = Math.max(0, Math.min(1, value));
  const c = tone === 'good' ? PAL.ui.good : tone === 'bad' ? PAL.ui.bad : PAL.marker[1];
  const w = Math.round((bar.w - 4) * v);
  if (w > 0) fill(ctx, bar.x + 2, bar.y + 2, w, bar.h - 4, c);
  // tick marks every quarter: readable without colour
  for (let i = 1; i < 4; i++) fill(ctx, bar.x + 2 + Math.round(((bar.w - 4) * i) / 4), bar.y + bar.h - 3, 1, 1, INK);
}

/** Text with a 1 px ink outline: use over the 3D world or busy art. */
export function outlinedText(ctx: Ctx, s: string, x: number, y: number, c: string = PAL.paper, scale = 1): number {
  return drawText(ctx, s, x, y, c, { outline: INK, scale });
}

/** Centred text helper. */
export function centredText(ctx: Ctx, s: string, cx: number, y: number, c: string, o: { scale?: number; outline?: string; font?: Glyphs } = {}): void {
  const w = textWidth(s, o.font ?? BODY) * (o.scale ?? 1);
  drawText(ctx, s, cx - Math.floor(w / 2), y, c, o);
}

// ------------------------------------------------------------------ sprites

export type SpriteRows = readonly string[];
export type SpritePalette = Readonly<Record<string, string>>;
const spriteCache = new Map<string, HTMLCanvasElement>();

/**
 * Build (and cache) a sprite from character rows. '.' or ' ' is transparent; every other
 * character maps through `pal` to a palette colour. Example:
 *   sprite(['.##.', '#oo#'], { '#': INK, o: PAL.marker[1] })
 */
export function sprite(rows: SpriteRows, pal: SpritePalette): HTMLCanvasElement {
  const key = rows.join('/') + JSON.stringify(pal);
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const w = Math.max(...rows.map((r) => r.length));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = rows.length;
  const g = c.getContext('2d') as Ctx;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x] as string;
      if (ch === '.' || ch === ' ') continue;
      const colr = pal[ch];
      if (!colr) continue;
      g.fillStyle = colr;
      g.fillRect(x, y, 1, 1);
    }
  });
  spriteCache.set(key, c);
  return c;
}

/** Draw a sprite at integer pixels; integer `scale`, optional horizontal flip. */
export function drawSprite(ctx: Ctx, spr: HTMLCanvasElement, x: number, y: number, o: { scale?: number; flipX?: boolean } = {}): void {
  const k = Math.max(1, Math.round(o.scale ?? 1));
  ctx.imageSmoothingEnabled = false;
  if (o.flipX) {
    ctx.save();
    ctx.translate(Math.round(x) + spr.width * k, Math.round(y));
    ctx.scale(-1, 1);
    ctx.drawImage(spr, 0, 0, spr.width * k, spr.height * k);
    ctx.restore();
  } else ctx.drawImage(spr, Math.round(x), Math.round(y), spr.width * k, spr.height * k);
}

/** Dotted path (e.g. a signature guide): a pixel every `gap` px along the polyline. */
export function dottedPath(ctx: Ctx, pts: readonly { x: number; y: number }[], c: string, gap = 3): void {
  ctx.fillStyle = c;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i] as { x: number; y: number };
    const b = pts[i + 1] as { x: number; y: number };
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / gap));
    for (let k = 0; k < n; k++) ctx.fillRect(Math.round(a.x + ((b.x - a.x) * k) / n), Math.round(a.y + ((b.y - a.y) * k) / n), 1, 1);
  }
}

/** A 1 px pixel line (Bresenham) – for traces and strokes. */
export function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, c: string, w = 1): void {
  ctx.fillStyle = c;
  x0 = Math.round(x0);
  y0 = Math.round(y0);
  x1 = Math.round(x1);
  y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 2000; guard++) {
    ctx.fillRect(x0, y0, w, w);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}
