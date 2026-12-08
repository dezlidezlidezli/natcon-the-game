/**
 * Hub labels on the world-grid tag layer: crisp 2D building signs, door tags, NPC name tags, one
 * speech bubble, guide breadcrumbs and the player's arrow. Labels never overlap and never cover
 * the player: the player's body and the HUD are placed first as obstacles, then labels in priority
 * order through the shared `placeLabel` (clamped, de-overlapped, hidden when there is no room).
 */
import * as THREE from 'three';
import { INK, PAL } from '../view/render/palette';
import { BODY, drawText, textWidth, wrapText } from '../view/render/font';
import { pixelPanel, placeLabel } from '../view/render/tags';
import type { PixelLayer } from '../view/render/layer';
import type { TagSpec } from '../view/render/looks';
import { drawIcon, type DoorLook } from './doorlook';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type LabelKind = 'bubble' | 'door' | 'name' | 'sign' | 'post';

export interface Label {
  kind: LabelKind;
  anchor: THREE.Object3D | THREE.Vector3;
  text: string;
  /** Second, smaller line (door tags: best / played). */
  sub?: string;
  tag?: TagSpec;
  /** Higher draws first and wins space. */
  prio: number;
  /** Door tags: greyed for "Opening soon" doors. */
  dim?: boolean;
  /** Door tags: the door's own colour and icon. */
  look?: DoorLook;
}

const v = new THREE.Vector3();

export function projectTo(p: THREE.Object3D | THREE.Vector3, camera: THREE.Camera, W: number, H: number): [number, number] | null {
  if (p instanceof THREE.Vector3) v.copy(p);
  else p.getWorldPosition(v);
  v.project(camera);
  if (v.z > 1 || v.z < -1) return null;
  return [Math.round((v.x * 0.5 + 0.5) * W), Math.round((-v.y * 0.5 + 0.5) * H)];
}


/**
 * Draw labels. `player` is the player's feet and head anchors (an obstacle, and the arrow).
 */
export function drawLabels(
  layer: PixelLayer,
  camera: THREE.Camera,
  labels: Label[],
  _t: number,
  player: { feet: THREE.Object3D; head: THREE.Object3D; hidden: boolean } | null,
  extraObstacles: Rect[] = [],
): void {
  const ctx = layer.ctx;
  const W = layer.W;
  const H = layer.H;
  const placed: Rect[] = [...extraObstacles];
  const bounds: Rect = { x: 2, y: 2, w: W - 4, h: H - 4 };
  let arrow: [number, number] | null = null;
  if (player && !player.hidden) {
    const f = projectTo(player.feet, camera, W, H);
    const h = projectTo(player.head, camera, W, H);
    if (f && h) {
      placed.push({ x: f[0] - 9, y: h[1] - 9, w: 18, h: f[1] - h[1] + 10 });
      arrow = h;
    }
  }
  labels.sort((a, b) => b.prio - a.prio);
  for (const l of labels) {
    const p = projectTo(l.anchor, camera, W, H);
    if (!p) continue;
    if (p[0] < -60 || p[0] > W + 60 || p[1] < -30 || p[1] > H + 30) continue;
    if (l.kind === 'bubble') {
      const lines = wrapText(l.text, 116);
      const w = Math.max(...lines.map((s) => textWidth(s))) + 8;
      const h = lines.length * 10 + 5;
      const r = placeLabel(p[0] - (w >> 1), p[1] - h - 5, w, h, placed, bounds);
      if (!r) continue;
      placed.push(r);
      pixelPanel(ctx, r.x, r.y, r.w, r.h, PAL.paper);
      // tail towards the speaker
      const tx = Math.max(r.x + 3, Math.min(r.x + r.w - 4, p[0]));
      ctx.fillStyle = INK;
      ctx.fillRect(tx - 2, r.y + r.h - 1, 5, 1);
      ctx.fillRect(tx - 1, r.y + r.h, 3, 2);
      ctx.fillRect(tx, r.y + r.h + 2, 1, 2);
      ctx.fillStyle = PAL.paper;
      ctx.fillRect(tx - 1, r.y + r.h - 1, 3, 1);
      ctx.fillRect(tx, r.y + r.h, 1, 2);
      lines.forEach((s, i) => drawText(ctx, s, r.x + 4, r.y + 3 + i * 10, INK));
      continue;
    }
    const iconW = l.kind === 'door' && l.look ? 10 : 0;
    const w = Math.max(textWidth(l.text, BODY), l.sub ? textWidth(l.sub, BODY) : 0) + 6 + iconW;
    const h = l.sub ? 21 : 11;
    const r = placeLabel(p[0] - (w >> 1), l.kind === 'name' ? p[1] - h - 2 : p[1] - (h >> 1), w, h, placed, bounds);
    if (!r) continue;
    placed.push(r);
    const x = r.x;
    const y = r.y;
    switch (l.kind) {
      case 'door':
        if (l.dim) pixelPanel(ctx, x, y, w, h, PAL.metal[1], PAL.metal[2], PAL.metal[0]);
        else if (l.look) pixelPanel(ctx, x, y, w, h, l.look.col);
        else pixelPanel(ctx, x, y, w, h, PAL.marker[2], PAL.marker[3], PAL.marker[0]);
        if (l.look) drawIcon(ctx, l.look.icon, x + 3, y + 2, l.dim ? PAL.metal[0] : INK, PAL.paper);
        drawText(ctx, l.text, x + 3 + iconW, y + 2, l.dim || !l.look ? INK : l.look.fg);
        if (l.sub) drawText(ctx, l.sub, x + 3, y + 12, l.dim ? PAL.metal[0] : PAL.ui.accentDark);
        break;
      case 'sign':
        pixelPanel(ctx, x, y, w, h, PAL.wood[0], PAL.wood[1], null);
        drawText(ctx, l.text, x + 3, y + 2, PAL.marker[2]);
        break;
      case 'post':
        pixelPanel(ctx, x, y, w, h, PAL.paper);
        drawText(ctx, l.text, x + 3, y + 2, INK);
        break;
      case 'name': {
        const tg = l.tag ?? { text: l.text, bg: PAL.ui.chip, fg: PAL.paper };
        ctx.fillStyle = INK;
        const sx = Math.max(x + 2, Math.min(x + w - 3, p[0]));
        if (p[1] > y + h) ctx.fillRect(sx, y + h, 1, Math.min(6, p[1] - (y + h)));
        pixelPanel(ctx, x, y, w, h, tg.bg);
        drawText(ctx, l.text, x + 3, y + 2, tg.fg);
        break;
      }
      default:
        break;
    }
  }
  if (arrow) {
    const [ax, ay] = arrow;
    const bob = 0; // calm: static
    const rows = ['#######', '.#####.', '..###..', '...#...'];
    ctx.fillStyle = INK;
    for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) if (rows[r]?.[k] === '#') ctx.fillRect(ax - 3 + k, ay - 8 + r + bob - 1, 1, 1);
    ctx.fillStyle = PAL.you[2];
    for (let r = 0; r < 3; r++) for (let k = 0; k < 7; k++) if (rows[r]?.[k] === '#' && k > r && k < 6 - r) ctx.fillRect(ax - 3 + k, ay - 8 + r + bob, 1, 1);
  }
}

/** Guide breadcrumbs: small marker diamonds along a ground path (world points). */
export function drawCrumbs(layer: PixelLayer, camera: THREE.Camera, pts: readonly { x: number; z: number }[], t: number): void {
  const ctx = layer.ctx;
  const phase = Math.floor(t * 4) % 3;
  const tmp = new THREE.Vector3();
  pts.forEach((q, i) => {
    tmp.set(q.x, 0.05, q.z);
    const p = projectTo(tmp, camera, layer.W, layer.H);
    if (!p) return;
    const big = true; // static, but big enough to follow
    void phase;
    void i;
    const r = big ? 2 : 1;
    ctx.fillStyle = INK;
    for (let dy = -r - 1; dy <= r + 1; dy++) {
      const span = r + 1 - Math.abs(dy);
      ctx.fillRect(p[0] - span, p[1] + dy, span * 2 + 1, 1);
    }
    ctx.fillStyle = big ? PAL.marker[2] : PAL.marker[1];
    for (let dy = -r; dy <= r; dy++) {
      const span = r - Math.abs(dy);
      ctx.fillRect(p[0] - span, p[1] + dy, span * 2 + 1, 1);
    }
  });
}
