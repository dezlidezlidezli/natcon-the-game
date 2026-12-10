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
import { getFrame } from '../view/frame';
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

/** Where each label was last drawn (key: kind + text), for the short hold below. */
const held = new Map<string, { r: Rect; t: number }>();
/** A label that loses its place for a moment keeps its last spot this long (s): no one-frame blinks. */
export const LABEL_HOLD = 0.35;

/** What the tag layer drew last frame, for the screen audit (tests/e2e/overlap.cjs); ?probe=1 only. */
export interface LabelProbe {
  frame: number;
  t: number;
  W: number;
  H: number;
  /** CSS px of the tag canvas on the page. */
  css: { x: number; y: number; w: number; h: number };
  labels: { kind: LabelKind; text: string; x: number; y: number; w: number; h: number; ax: number; ay: number; held: boolean }[];
  player: Rect | null;
  arrow: [number, number] | null;
  obstacles: Rect[];
}
const PROBE = typeof location !== 'undefined' && new URLSearchParams(location.search).get('probe') === '1';
let probeFrame = 0;
const hits = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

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
  // inside the VISIBLE world grid (its last column may be partial) and the safe insets, with a
  // margin: at 320 px wide a door tag at the edge was drawn into the screen edge (play-test)
  const f = getFrame();
  const visW = Math.min(W, Math.floor(f.DW / f.world.s));
  const visH = Math.min(H, Math.floor(f.DH / f.world.s));
  const bl = Math.max(3, f.world.safe.left + 2);
  const bt = Math.max(2, f.world.safe.top + 2);
  const bounds: Rect = { x: bl, y: bt, w: visW - bl - Math.max(3, f.world.safe.right + 2), h: visH - bt - Math.max(2, f.world.safe.bottom + 2) };
  let arrow: [number, number] | null = null;
  if (player && !player.hidden) {
    const f = projectTo(player.feet, camera, W, H);
    const h = projectTo(player.head, camera, W, H);
    if (f && h) {
      placed.push({ x: f[0] - 9, y: h[1] - 9, w: 18, h: f[1] - h[1] + 10 });
      arrow = h;
    }
  }
  const probe: LabelProbe['labels'] = [];
  const playerRect = player && !player.hidden ? placed[placed.length - 1] ?? null : null;
  const obstacles = [...extraObstacles];
  /** Place a label; if there is no room this frame, keep its spot from a moment ago (when still free). */
  const place = (l: Label, _p: [number, number], x: number, y: number, w: number, h: number): { r: Rect; held: boolean } | null => {
    const key = `${l.kind}|${l.text}`;
    // 2 px apart (1 px made two stacked tags read as one block: SESSION DELAYED / Business Committee)
    const r = placeLabel(x, y, w, h, placed, bounds, 2);
    if (r) {
      held.set(key, { r, t: _t });
      return { r, held: false };
    }
    const o = held.get(key);
    const cx = Math.max(bounds.x, Math.min(bounds.x + bounds.w - w, x));
    if (o && _t - o.t < LABEL_HOLD && o.r.w === w && o.r.h === h && Math.abs(o.r.x - cx) < 24 && !placed.some((q) => hits(q, o.r))) return { r: o.r, held: true };
    return null;
  };
  labels.sort((a, b) => b.prio - a.prio || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
  for (const l of labels) {
    const p = projectTo(l.anchor, camera, W, H);
    if (!p) continue;
    // off-screen cull with hysteresis: a label that is up stays up a little further out, so a
    // texel-stepped camera bobbing an anchor across the line cannot blink it every frame
    const last = held.get(`${l.kind}|${l.text}`);
    const up = LABEL_HOLD > 0 && !!last && _t - last.t < LABEL_HOLD;
    // (a label appears only once its anchor is on screen: one 16-60 px out was pinned to the
    // screen edge for a moment and culled again as the player walked on, a blink)
    const mx = up ? 90 : 0;
    const my = up ? 50 : 30;
    if (p[0] < -mx || p[0] > W + mx || p[1] < -my || p[1] > H + my) continue;
    if (l.kind === 'bubble') {
      const lines = wrapText(l.text, 116);
      const w = Math.max(...lines.map((s) => textWidth(s))) + 8;
      const h = lines.length * 10 + 5;
      const pr = place(l, p, p[0] - (w >> 1), p[1] - h - 5, w, h);
      if (!pr) continue;
      const r = pr.r;
      placed.push(r);
      probe.push({ kind: l.kind, text: l.text, ...r, ax: p[0], ay: p[1], held: pr.held });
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
    const pr = place(l, p, p[0] - (w >> 1), l.kind === 'name' ? p[1] - h - 2 : p[1] - (h >> 1), w, h);
    if (!pr) continue;
    const r = pr.r;
    placed.push(r);
    probe.push({ kind: l.kind, text: l.text, ...r, ax: p[0], ay: p[1], held: pr.held });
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
  if (PROBE) {
    const c = ctx.canvas as HTMLCanvasElement;
    // the tag layer may be composited off-DOM: then it spans the whole viewport
    const r0 = typeof c.getBoundingClientRect === 'function' && c.isConnected ? c.getBoundingClientRect() : null;
    const b = r0 && r0.width > 0 ? r0 : { x: 0, y: 0, width: innerWidth, height: innerHeight };
    (globalThis as unknown as { __natconLabels?: LabelProbe }).__natconLabels = {
      frame: ++probeFrame, t: _t, W, H, css: { x: b.x, y: b.y, w: b.width, h: b.height }, labels: probe, player: playerRect, arrow, obstacles,
    };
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
