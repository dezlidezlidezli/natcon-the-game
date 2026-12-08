/**
 * Pixel name tags, door tags, speech bubbles and the "you" arrow, drawn on a world-grid
 * PixelLayer above the 3D canvas (ported from concepts/retro/scene.js drawTags). Tags never
 * overlap: later (higher on screen) tags are pushed up.
 */
import * as THREE from 'three';
import { INK, PAL } from './palette';
import { BODY, drawText, textWidth, wrapText } from './font';
import type { PixelLayer } from './layer';
import type { TagSpec } from './looks';

export interface TagItem {
  anchor: THREE.Object3D;
  tag: TagSpec;
  /** 'door' tags sit centred on a floor point and use the marker colours. */
  style?: 'name' | 'door';
  /** Blinking "!" after the text (arguing NPCs). */
  shout?: boolean;
  /** Optional speech bubble text above the tag (barks). Keep it short (<= 12 words). */
  bubble?: string;
}

type Ctx = CanvasRenderingContext2D;

/** A pixel panel with an ink border and clipped corners. */
export function pixelPanel(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string, hi?: string | null, lo?: string | null): void {
  ctx.fillStyle = INK;
  ctx.fillRect(x + 1, y, w - 2, h);
  ctx.fillRect(x, y + 1, w, h - 2);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  if (hi) {
    ctx.fillStyle = hi;
    ctx.fillRect(x + 2, y + 1, w - 4, 1);
  }
  if (lo) {
    ctx.fillStyle = lo;
    ctx.fillRect(x + 2, y + h - 2, w - 4, 1);
  }
}

export interface TagRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Find a free spot for a w x h label that wants its top-left at (x, y): clamped inside `bounds`,
 * then moved up (or down, when there is no room above) until it touches nothing in `placed`.
 * Pure. Returns null when no free spot exists, so the caller hides the label instead of
 * drawing it on top of another one.
 */
export function placeLabel(x: number, y: number, w: number, h: number, placed: readonly TagRect[], bounds: TagRect, gap = 1): TagRect | null {
  const cx = Math.max(bounds.x, Math.min(bounds.x + bounds.w - w, x));
  const lo = bounds.y;
  const hi = bounds.y + bounds.h - h;
  if (w > bounds.w || hi < lo) return null;
  const hitAt = (yy: number): TagRect | undefined => placed.find((q) => cx < q.x + q.w + gap && cx + w + gap > q.x && yy < q.y + q.h + gap && yy + h + gap > q.y);
  for (const dir of [-1, 1] as const) {
    let yy = Math.max(lo, Math.min(hi, y));
    for (let k = 0; k <= placed.length; k++) {
      const q = hitAt(yy);
      if (!q) return { x: cx, y: yy, w, h };
      yy = dir < 0 ? q.y - h - gap - 1 : q.y + q.h + gap + 1;
      if (yy < lo || yy > hi) break;
    }
  }
  return null;
}

const v3 = new THREE.Vector3();
function project(obj: THREE.Object3D, camera: THREE.Camera, W: number, H: number): [number, number] {
  obj.getWorldPosition(v3);
  v3.project(camera);
  if (Math.abs(v3.x) > 1.05 || Math.abs(v3.y) > 1.05 || v3.z > 1) return [NaN, NaN];
  return [Math.round((v3.x * 0.5 + 0.5) * W), Math.round((-v3.y * 0.5 + 0.5) * H)];
}

/** Draw a speech bubble whose tail points at (x, y). */
export function speechBubble(ctx: Ctx, text: string, x: number, y: number, maxW = 120, bounds?: { W: number }): { x: number; y: number; w: number; h: number } {
  const lines = wrapText(text, maxW - 8);
  const w = Math.max(...lines.map((l) => textWidth(l))) + 8;
  const h = lines.length * 10 + 5;
  let bx = x - (w >> 1);
  if (bounds) bx = Math.max(2, Math.min(bounds.W - w - 2, bx));
  // never off the top of the layer: the bubble drops below its anchor line instead
  const by = Math.max(bounds ? 1 : -1e6, y - h - 4);
  pixelPanel(ctx, bx, by, w, h, PAL.paper);
  // tail
  ctx.fillStyle = INK;
  ctx.fillRect(x - 2, by + h - 1, 5, 1);
  ctx.fillRect(x - 1, by + h, 3, 2);
  ctx.fillRect(x, by + h + 2, 1, 2);
  ctx.fillStyle = PAL.paper;
  ctx.fillRect(x - 1, by + h - 1, 3, 1);
  ctx.fillRect(x, by + h, 1, 2);
  lines.forEach((l, i) => drawText(ctx, l, bx + 4, by + 3 + i * 10, INK));
  return { x: bx, y: by, w, h };
}

/**
 * Draw all tags for this frame. `player` gets the bobbing cyan "you" arrow.
 * The layer must be on the world grid and already cleared.
 */
export function drawTags(layer: PixelLayer, camera: THREE.Camera, items: readonly TagItem[], t: number, player?: THREE.Object3D): void {
  const ctx = layer.ctx;
  const W = layer.W;
  const H = layer.H;
  const placed: TagRect[] = [];
  const bounds: TagRect = { x: 2, y: 1, w: W - 4, h: H - 2 };
  const list = items
    .map((it) => ({ it, p: project(it.anchor, camera, W, H) }))
    .filter((e) => !Number.isNaN(e.p[0]))
    .sort((a, b) => b.p[1] - a.p[1]);
  for (const { it, p } of list) {
    const door = it.style === 'door';
    const w = textWidth(it.tag.text, BODY) + 6 + (it.shout ? 4 : 0);
    const h = 11;
    // inside the layer and clear of every earlier tag; a tag with no free spot is hidden
    const spot = placeLabel(p[0] - (w >> 1), door ? p[1] - (h >> 1) : p[1] - h - 2, w, h, placed, bounds);
    if (!spot) continue;
    const { x, y } = spot;
    placed.push(spot);
    if (!door) {
      ctx.fillStyle = INK;
      const sx = Math.max(x + 2, Math.min(x + w - 3, p[0]));
      ctx.fillRect(sx, y + h, 1, Math.max(1, p[1] - (y + h)));
    }
    pixelPanel(ctx, x, y, w, h, it.tag.bg);
    drawText(ctx, it.tag.text, x + 3, y + 2, it.tag.fg);
    if (it.shout && Math.floor(t * 3) % 2 === 0) drawText(ctx, '!', x + w - 4, y + 2, it.tag.fg === PAL.paper ? PAL.marker[2] : PAL.flyer[0]);
    if (it.bubble) {
      const b = speechBubble(ctx, it.bubble, x + (w >> 1), y - 1, 120, { W });
      placed.push(b);
    }
  }
  if (player) {
    const [ax, ay] = project(player, camera, W, H);
    if (!Number.isNaN(ax)) {
      const bob = Math.floor(t * 3) % 2;
      const arrow = ['#######', '.#####.', '..###..', '...#...'];
      ctx.fillStyle = INK;
      for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) if (arrow[r]?.[k] === '#') ctx.fillRect(ax - 3 + k, ay - 6 + r + bob - 1, 1, 1);
      ctx.fillStyle = PAL.you[2];
      for (let r = 0; r < 3; r++) for (let k = 0; k < 7; k++) if (arrow[r]?.[k] === '#' && k > r && k < 6 - r) ctx.fillRect(ax - 3 + k, ay - 6 + r + bob, 1, 1);
    }
  }
}

/** Door tag spec: "AUDITORIUM · ENTER" in marker colours. */
export const doorTag = (name: string): TagSpec => ({ text: `${name} · ENTER`, bg: PAL.marker[2], fg: INK });
