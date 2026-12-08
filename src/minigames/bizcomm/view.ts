/**
 * M2 Business committee view (calm redesign): the committee room in the 3D retro pipeline (table,
 * Chair, two committee members, the player marked YOU with a ring) and, on top, the few 2D things
 * the player touches or reads: the sheets, one big BIN, the pinned instruction, one counter and
 * three strike lights, and a WAIT sign while the Chair looks up.
 * Reads state; never mutates it. Rebuildable from state at any time.
 */
import * as THREE from 'three';
import { STAGE_H, STAGE_W, STEP_HZ } from '../../sim/minigame';
import type { FactionId } from '../../sim/ids';
import { INK, LOOKS, PAL, centredText, drawSprite, drawText, fill, panel, sprite, textWidth, wrapText, type Ctx, type MinigameView, type Rect, type ViewHost } from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, blobShadow, box, col, groundPlane, makeCharacter, pixelPanel, propId, signBoard, step, tex, youRing,
  type Character,
} from '../../view/render';
import { tone } from '../../audio/index';
import { BIZCOMM_LINES } from '../../data/content/minigames';
import { BIN, MAX_STRIKES, dropZone, heldSheet, type BizcommInput, type BizcommState, type Sheet } from './sim';

// ------------------------------------------------------------------ camera (stage-locked)

/** Vertical field of view covered by the 288 px stage, so the room lines up on every screen. */
const STAGE_FOV = 34;
const PITCH = (58 * Math.PI) / 180;
const DIST = 16;
const LOOK_AT = new THREE.Vector3(0, 0.9, -2.5);
/** The room sits this many stage px lower, leaving the top strip for the pinned instruction. */
const SHIFT = 26;

const HAND = sprite(
  ['..##......', '.#ww#.....', '.#ww#.....', '.#ww###...', '.#ww#ww##.', '##ww#ww#w#', '#w#wwwww#w#', '#wwwwwwwww#', '.#wwwwwww#.', '..#wwwww#..', '...#####...'],
  { '#': INK, w: PAL.paper },
);

/** Faction colour for a sheet's band (never the title: the title is Procedural only). */
const band = (f: FactionId): { bg: string; fg: string } => ({ bg: LOOKS[f].shirt, fg: LOOKS[f].tag?.fg ?? PAL.paper });

function outlineRect(ctx: Ctx, r: Rect, c: string, th = 1): void {
  fill(ctx, r.x - th, r.y - th, r.w + th * 2, th, c);
  fill(ctx, r.x - th, r.y + r.h, r.w + th * 2, th, c);
  fill(ctx, r.x - th, r.y, th, r.h, c);
  fill(ctx, r.x + r.w, r.y, th, r.h, c);
}

export function createBizcommView(host: ViewHost): MinigameView<BizcommState, BizcommInput> {
  // ---------------------------------------------------------------- 3D room (muted)
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAL.brick[0]);
  scene.add(new THREE.AmbientLight(0xffffff, 0.68 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.34 * Math.PI);
  sun.position.set(-6, 12, 8);
  scene.add(sun);
  const owned: THREE.Object3D[] = [];
  const add = <T extends THREE.Object3D>(o: T): T => {
    scene.add(o);
    owned.push(o);
    return o;
  };

  add(groundPlane(40, 40, tex(TEX.concrete())));
  const wall = step({ map: TEX.brick() });
  add(box(30, 6, 0.6, wall, 0, 3, -10.4));
  add(box(0.6, 6, 30, wall, -7.6, 3, 0));
  add(box(0.6, 6, 30, wall, 7.6, 3, 0));
  const table = new THREE.Group();
  const T0 = -6.7;
  const T1 = 6;
  box(2.7, 0.14, T1 - T0, tex(TEX.wood()), 0, 0.86, (T0 + T1) / 2, table);
  box(2.5, 0.7, T1 - T0 - 0.4, col(PAL.wood[0]), 0, 0.45, (T0 + T1) / 2, table);
  LowResPipeline.mark(table, propId(), OUTLINE.prop);
  add(table);
  const lectern = new THREE.Group();
  box(1.6, 0.5, 0.7, col(PAL.wood[1]), 0, 1.1, T0 + 0.35, lectern);
  for (let i = 0; i < 4; i++) box(0.55, 0.05, 0.4, col(i % 2 ? PAL.paper : PAL.concrete[3]), 0.5, 1.38 + i * 0.05, T0 + 0.35, lectern);
  LowResPipeline.mark(lectern, propId(), OUTLINE.prop);
  add(lectern);
  // Nameplate tilted back toward the camera, clear of the desk lip.
  const plate = add(signBoard(BIZCOMM_LINES.nameplates[1], 1.5));
  plate.position.set(0, 1.2, T0 + 0.78);
  plate.rotation.x = -0.7;

  const chair = makeCharacter({ kind: 'delegate', seed: host.seed * 7 + 3, tag: null, pose: 'notepad' });
  chair.root.position.set(0, 0, T0 - 0.8);
  add(chair.root);
  const committee: Character[] = [];
  const seats: [number, number, number][] = [[2.15, -5.1, -0.7], [2.15, -2.2, -0.5]];
  const kinds: FactionId[] = (['unity', 'left', 'salt', 'grassroots', 'regional', 'liberal', 'media', 'observer'] as FactionId[]).filter((k) => k !== host.faction);
  seats.forEach(([x, z, r], i) => {
    const c = makeCharacter({ kind: kinds[(i + host.seed) % kinds.length] as FactionId, seed: host.seed + i * 13, tag: null, pose: 'idle' });
    c.root.position.set(x, 0, z);
    c.root.rotation.y = r;
    add(c.root);
    committee.push(c);
  });
  const ME = new THREE.Vector3(-2.1, 0, -2.0);
  const me = makeCharacter({ kind: host.faction, look: host.look, player: true, tag: null });
  me.root.position.copy(ME);
  me.root.rotation.y = 0.45;
  add(me.root);
  const ring = add(youRing());
  ring.position.set(ME.x, ring.position.y, ME.z);
  const shadow = add(blobShadow(0.7));
  shadow.position.set(ME.x, 0, ME.z);

  const camera = new THREE.PerspectiveCamera(STAGE_FOV, 1, 0.5, 120);
  camera.position.set(LOOK_AT.x, LOOK_AT.y + DIST * Math.sin(PITCH), LOOK_AT.z + DIST * Math.cos(PITCH));
  camera.lookAt(LOOK_AT);
  camera.updateMatrixWorld();

  /** Re-fit the camera so the stage always shows the same slice of the room. */
  function fitCamera(): number {
    const f = host.frame();
    const W = f.world.W;
    const H = f.world.H;
    const k = f.ui.css / f.world.css; // world px per ui px
    camera.fov = (2 * Math.atan(Math.tan((STAGE_FOV * Math.PI) / 360) * (H / (STAGE_H * k))) * 180) / Math.PI;
    camera.aspect = W / H;
    const scx = (f.stage.x + STAGE_W / 2) * k;
    const scy = (f.stage.y + STAGE_H / 2 + SHIFT) * k;
    camera.setViewOffset(W, H, W / 2 - scx, H / 2 - scy, W, H);
    camera.updateProjectionMatrix();
    return k;
  }

  const v3 = new THREE.Vector3();
  function toStage(o: THREE.Object3D, k: number): { x: number; y: number } {
    const f = host.frame();
    o.getWorldPosition(v3);
    v3.project(camera);
    return { x: Math.round(((v3.x * 0.5 + 0.5) * f.world.W) / k - f.stage.x), y: Math.round(((-v3.y * 0.5 + 0.5) * f.world.H) / k - f.stage.y) };
  }

  // ---------------------------------------------------------------- presentational state
  let lastT = 0;
  let munchUntil = 0;
  let lastPopup = -9;
  const wiggle = new Map<number, number>();
  const mouths = new Map<Character, string>();
  const mouth = (c: Character, m: 'smile' | 'flat' | 'shout' | 'o'): void => {
    if (mouths.get(c) === m) return;
    mouths.set(c, m);
    c.setMouth(m);
  };
  /** One small popup at a time. */
  const popup = (x: number, y: number, text: string, tone2: 'good' | 'bad' | 'info'): void => {
    if (lastT - lastPopup < 0.7) return;
    lastPopup = lastT;
    host.kit.popup(x, y, text, tone2);
  };

  // ---------------------------------------------------------------- 2D painters
  function drawSheet(ctx: Ctx, sh: Sheet, lifted: boolean, grey: boolean): void {
    const x = Math.round(sh.x - sh.w / 2);
    const y = Math.round(sh.y - sh.h / 2 - (lifted ? 3 : 0));
    const ours = sh.kind === 'ours';
    if (lifted) fill(ctx, x + 4, y + sh.h + 2, sh.w - 4, 3, PAL.ui.shade);
    panel(ctx, { x, y, w: sh.w, h: sh.h }, grey ? PAL.concrete[2] : ours ? PAL.ui.note : PAL.paper, { shadow: !lifted, lo: grey ? PAL.concrete[1] : ours ? PAL.ui.noteDark : PAL.path[1] });
    const b = band(sh.faction);
    fill(ctx, x + 1, y + 1, sh.w - 2, 10, grey ? PAL.metal[1] : b.bg);
    fill(ctx, x + 1, y + 11, sh.w - 2, 1, INK);
    // badge: ✗ theirs or ★ ours (shape, not colour alone)
    panel(ctx, { x: x - 4, y: y - 5, w: 15, h: 15 }, grey ? PAL.metal[0] : ours ? PAL.ui.good : PAL.ui.bad);
    drawText(ctx, ours ? '★' : '✗', x, y - 1, PAL.paper);
    const tag = ours ? 'OURS' : `#${sh.num}`;
    drawText(ctx, tag, x + sh.w - textWidth(tag) - 3, y + 2, grey ? PAL.paper : b.fg);
    const lines = wrapText(sh.title, sh.w - 6).slice(0, 2);
    const ty = y + 14 + (lines.length === 1 ? 5 : 0);
    lines.forEach((l, i) => centredText(ctx, l, x + sh.w / 2, ty + i * 10, grey ? PAL.metal[0] : INK));
  }

  function drawBin(ctx: Ctx, hot: boolean, holding: boolean): void {
    const { x, y, w, h } = BIN;
    if (holding) outlineRect(ctx, { x: x - 2, y: y - 2, w: w + 4, h: h + 4 }, hot ? PAL.marker[2] : PAL.you[2], 2);
    panel(ctx, { x: x + 4, y: y + 6, w: w - 8, h: h - 6 }, PAL.metal[1], { hi: PAL.metal[2], lo: PAL.metal[0] });
    for (let i = 0; i < 5; i++) fill(ctx, x + 12 + i * 11, y + 26, 2, h - 30, PAL.metal[0]);
    panel(ctx, { x, y, w, h: 9 }, PAL.metal[0], { hi: PAL.metal[1] });
    fill(ctx, x + 6, y + 3, w - 12, 3, INK);
    const label = 'BIN';
    const lw = textWidth(label) * 2 + 8;
    pixelPanel(ctx, Math.round(x + w / 2 - lw / 2), y + 11, lw, 18, PAL.marker[1], PAL.marker[2], null);
    drawText(ctx, label, Math.round(x + w / 2 - lw / 2) + 4, y + 13, INK, { scale: 2 });
  }

  function drawCounter(ctx: Ctx, s: BizcommState): void {
    const txt = `${s.binned}/${s.totalTheirs}`;
    panel(ctx, { x: 2, y: 27, w: 66, h: 32 }, PAL.ui.chip, { hi: PAL.ui.chipHi });
    drawText(ctx, 'BINNED', 6, 30, PAL.path[3]);
    drawText(ctx, txt, 6, 41, PAL.paper, { scale: 2 });
    // three strike lights, shown from the start
    panel(ctx, { x: STAGE_W - 58, y: 27, w: 56, h: 24 }, PAL.ui.chip, { hi: PAL.ui.chipHi });
    centredText(ctx, 'STRIKES', STAGE_W - 30, 30, PAL.path[3]);
    for (let i = 0; i < MAX_STRIKES; i++) {
      const on = i < s.strikes;
      panel(ctx, { x: STAGE_W - 50 + i * 15, y: 39, w: 10, h: 9 }, on ? PAL.ui.bad : PAL.metal[0]);
    }
  }

  function drawGuide(ctx: Ctx): void {
    pixelPanel(ctx, 0, 0, STAGE_W, 24, PAL.paper, PAL.path[3], PAL.path[1]);
    panel(ctx, { x: 4, y: 4, w: 18, h: 15 }, PAL.paper);
    fill(ctx, 5, 5, 16, 4, PAL.ui.bad);
    fill(ctx, 7, 11, 12, 1, PAL.metal[1]);
    fill(ctx, 7, 14, 9, 1, PAL.metal[1]);
    drawText(ctx, 'Drag ✗ sheets to the BIN', 26, 3, INK);
    drawText(ctx, 'while the Chair reads.', 26, 13, PAL.ui.accentDark);
  }

  function drawWait(ctx: Ctx): void {
    const w = 96;
    const x = Math.round(STAGE_W / 2 - w / 2);
    const y = 140;
    pixelPanel(ctx, x, y, w, 36, PAL.ui.bad, PAL.flyer[3], PAL.ui.badDark);
    centredText(ctx, 'WAIT', STAGE_W / 2, y + 4, PAL.paper, { scale: 3 });
    centredText(ctx, 'Chair looking', STAGE_W / 2, y + 26, PAL.paper);
  }

  /** Opening demo: a hand beside the first ✗ sheet sliding to the BIN. Gone after the first input; back after 5 s stuck. */
  function drawGhost(ctx: Ctx, s: BizcommState, t: number): void {
    if (s.held || s.ptr.down || s.chair !== 'read') return;
    const stuck = s.tick > 5 * STEP_HZ * s.k && s.tick - s.lastBinTick > 5 * STEP_HZ * s.k;
    if (s.touched && !stuck) return;
    const first = s.sheets.filter((x) => x.kind === 'theirs').sort((a, b) => a.y - b.y)[0];
    if (!first) return;
    const from = { x: first.x - first.w / 2 - 4, y: first.y + 6 };
    const to = { x: BIN.x + 6, y: BIN.y + 20 };
    for (let i = 1; i < 6; i++) {
      const q = i / 6;
      fill(ctx, Math.round(from.x + (to.x - from.x) * q) - 1, Math.round(from.y + (to.y - from.y) * q) - 1, 3, 3, PAL.marker[1]);
    }
    const p = host.settings.reduceMotion ? 0 : Math.min(1, (t % 2) / 1.6);
    drawSprite(ctx, HAND, Math.round(from.x + (to.x - from.x) * p) - 20, Math.round(from.y + (to.y - from.y) * p) - 4, { scale: 2 });
  }

  function drawYou(ctx: Ctx, k: number): void {
    const p = toStage(me.anchor, k);
    const w = textWidth('YOU') + 6;
    pixelPanel(ctx, p.x - (w >> 1), p.y - 4, w, 11, PAL.you[1], null, null);
    drawText(ctx, 'YOU', p.x - (w >> 1) + 3, p.y - 2, INK);
  }

  // ---------------------------------------------------------------- the view
  return {
    input(e) {
      if (e.type === 'down') return { t: 'down', x: e.x, y: e.y };
      if (e.type === 'move') return { t: 'move', x: e.x, y: e.y };
      if (e.type === 'up') return { t: 'up', x: e.x, y: e.y };
      return null;
    },

    render(s, _alpha, t) {
      lastT = t;
      const k = fitCamera();
      const look = s.chair === 'look';
      // The Chair reads head-down; looks up straight at the room.
      chair.pose = look ? 'idle' : 'notepad';
      mouth(chair, look ? 'flat' : 'smile');
      chair.update(t, 0);
      chair.head.rotation.x = look ? -0.1 : 0.55;
      chair.head.rotation.y = 0;
      committee.forEach((c) => c.update(t, 0));
      mouth(me, munchUntil > t ? 'o' : 'smile');
      me.update(t, 0);
      host.gl().render(scene, camera);

      const ctx = host.ctx;
      const held = heldSheet(s);
      drawBin(ctx, !!held && dropZone(s.ptr.x, s.ptr.y) === 'bin', !!held);
      for (const sh of s.sheets) {
        if (sh.held) continue;
        const wg = (wiggle.get(sh.id) ?? 0) > t ? (Math.floor(t * 20) % 2 ? 2 : -2) : 0;
        drawSheet(ctx, wg ? { ...sh, x: sh.x + wg } : sh, false, look);
      }
      if (look) drawWait(ctx);
      if (held) drawSheet(ctx, held, true, false);
      drawCounter(ctx, s);
      drawGhost(ctx, s, t);
      drawYou(ctx, k);
      drawGuide(ctx);
    },

    fx(name, data, s) {
      const x = typeof data?.x === 'number' ? data.x : s.ptr.x;
      const y = typeof data?.y === 'number' ? data.y : s.ptr.y;
      if (name === 'binned') {
        popup(x, y - 4, 'Binned', 'good');
        tone({ freq: 520, to: 700, dur: 0.08, type: 'triangle', gain: 0.14 });
      } else if (name === 'ate') {
        munchUntil = lastT + 1.2;
        const p = toStage(me.anchor, fitCamera());
        lastPopup = -9;
        popup(p.x, p.y + 10, 'Mm. Fibre.', 'info');
      } else if (name === 'refuse' || name === 'strike') {
        if (typeof data?.id === 'number') wiggle.set(data.id, lastT + 0.35);
        lastPopup = -9;
        popup(x, y, typeof data?.text === 'string' ? data.text : 'Wait...', name === 'strike' ? 'bad' : 'info');
        tone({ freq: 220, to: 180, dur: 0.1, type: 'triangle', gain: 0.12 });
      } else if (name === 'through') {
        popup(x, y, 'Got through', 'bad');
      } else if (name === 'heard') {
        popup(x, y, 'Ours: heard', 'good');
      } else if (name === 'pickup') {
        host.kit.haptic('light');
      }
    },

    dispose() {
      chair.dispose();
      committee.forEach((c) => c.dispose());
      me.dispose();
      for (const o of owned) {
        o.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) mesh.geometry.dispose();
        });
        o.removeFromParent();
      }
    },
  };
}
