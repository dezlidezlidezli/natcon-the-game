/**
 * M2 Business committee view: the committee room in the 3D retro pipeline (table, Chair, two
 * committee members, the player marked YOU with a ring) and, on top, the few 2D things the player
 * touches or reads: the sheets (red with a white cross: theirs, bin it; red with a white tick: ours,
 * let it reach the Chair), one big BIN, the one-line instruction and one "Slips" counter. The Chair
 * is the cue, big at the top: head down over its papers (safe); head lifting with an amber "!"
 * (about to look, 0.42-0.8 s; sometimes a fake-out); head up with big open eyes and a calm red rim
 * on the table and bin (looking: hands off). One caption at a time. Nothing covers a sheet.
 * Reads state; never mutates it. Rebuildable from state at any time.
 */
import * as THREE from 'three';
import { STAGE_H, STAGE_W, STEP_HZ } from '../../sim/minigame';
import type { FactionId } from '../../sim/ids';
import { INK, PAL, drawSprite, drawText, fill, fitText, panel, sprite, textWidth, type Ctx, type MinigameView, type Rect, type ViewHost } from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, blobShadow, box, col, groundPlane, makeCharacter, pixelPanel, propId, step, tex, youRing,
  type Character,
} from '../../view/render';
import { tone } from '../../audio/index';
import { BIN, MAX_SLIPS, TABLE, tellSeconds, dropZone, heldSheet, type BizcommInput, type BizcommState, type Sheet } from './sim';

// ------------------------------------------------------------------ camera (stage-locked)

/** Vertical field of view covered by the 288 px stage, so the room lines up on every screen. */
const STAGE_FOV = 34;
const PITCH = (58 * Math.PI) / 180;
const DIST = 16;
const LOOK_AT = new THREE.Vector3(0, 0.9, -2.5);
/** The room sits this many stage px lower, leaving the top strip for the pinned instruction. */
const SHIFT = 60;
const CHAIR_SCALE = 1.7;
/** Calm red for "looking" (rim and eyes badge). */
const LOOK_RED = PAL.ui.bad;

const HAND = sprite(
  ['..##......', '.#ww#.....', '.#ww#.....', '.#ww###...', '.#ww#ww##.', '##ww#ww#w#', '#w#wwwww#w#', '#wwwwwwwww#', '.#wwwwwww#.', '..#wwwww#..', '...#####...'],
  { '#': INK, w: PAL.paper },
);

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

  const chair = makeCharacter({ kind: 'delegate', seed: host.seed * 7 + 3, tag: null, pose: 'notepad' });
  chair.root.position.set(0, 0, T0 - 0.9);
  // The Chair is the cue: big, at the top of the stage.
  chair.root.scale.setScalar(CHAIR_SCALE);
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
  let chairPhase = '';
  let plusUntil = 0;
  let prevSlips = 0;
  let pipPulseUntil = 0;
  /** One-time caption explaining the first slip of the round. */
  let slipCaption = '';
  let slipCaptionUntil = 0;
  let phaseAt = 0;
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
  /** Sheets: fully red with a big white mark, a cross (theirs) or a tick (ours). Same size and weight. */
  function drawSheet(ctx: Ctx, sh: Sheet, lifted: boolean): void {
    const x = Math.round(sh.x - sh.w / 2);
    const y = Math.round(sh.y - sh.h / 2 - (lifted ? 3 : 0));
    if (lifted) fill(ctx, x + 4, y + sh.h + 2, sh.w - 4, 3, PAL.ui.shade);
    panel(ctx, { x, y, w: sh.w, h: sh.h }, PAL.ui.bad, { shadow: !lifted, lo: PAL.ui.badDark });
    const cx = x + sh.w / 2;
    const cy = y + sh.h / 2;
    if (sh.kind === 'ours') {
      // The tick: a short stroke down to the right, then a long one up to the right.
      for (let i = 0; i <= 7; i++) fill(ctx, cx - 12 + i - 2, cy + i - 2, 4, 4, PAL.paper);
      for (let i = 0; i <= 16; i++) fill(ctx, cx - 5 + i - 2, cy + 7 - i - 2, 4, 4, PAL.paper);
      return;
    }
    for (let i = -11; i <= 11; i++) {
      fill(ctx, cx + i - 2, cy + i - 2, 4, 4, PAL.paper);
      fill(ctx, cx - i - 2, cy + i - 2, 4, 4, PAL.paper);
    }
  }

  function drawBin(ctx: Ctx, hot: boolean, holding: boolean, look: boolean): void {
    const { x, y, w, h } = BIN;
    if (look) outlineRect(ctx, { x: x - 2, y: y - 2, w: w + 4, h: h + 4 }, LOOK_RED, 2);
    else if (holding) outlineRect(ctx, { x: x - 2, y: y - 2, w: w + 4, h: h + 4 }, hot ? PAL.marker[2] : PAL.you[2], 2);
    panel(ctx, { x: x + 4, y: y + 6, w: w - 8, h: h - 6 }, PAL.metal[1], { hi: PAL.metal[2], lo: PAL.metal[0] });
    for (let i = 0; i < 5; i++) fill(ctx, x + 12 + i * 11, y + 26, 2, h - 30, PAL.metal[0]);
    panel(ctx, { x, y, w, h: 9 }, PAL.metal[0], { hi: PAL.metal[1] });
    fill(ctx, x + 6, y + 3, w - 12, 3, INK);
    const label = 'BIN';
    const lw = textWidth(label) * 2 + 8;
    pixelPanel(ctx, Math.round(x + w / 2 - lw / 2), y + 11, lw, 18, PAL.marker[1], PAL.marker[2], null);
    drawText(ctx, label, Math.round(x + w / 2 - lw / 2) + 4, y + 13, INK, { scale: 2 });
  }

  /** The one counter: slips (seen by the Chair, a cross got through, or a tick binned). Three ends the round. */
  function drawCounter(ctx: Ctx, s: BizcommState): void {
    const w = 64;
    const x = STAGE_W - w - 2;
    const y = 17;
    const n = `${s.slips}/${MAX_SLIPS}`;
    panel(ctx, { x, y, w, h: 26 }, PAL.paper, { lo: PAL.path[1] });
    drawText(ctx, 'SLIPS', x + 4, y + 2, INK);
    drawText(ctx, n, x + w - textWidth(n) - 4, y + 2, INK);
    for (let i = 0; i < MAX_SLIPS; i++) {
      const on = i < s.slips;
      const px = x + 5 + i * 19;
      // The newest pip pulses briefly (one soft outline) when a slip lands.
      if (on && i === s.slips - 1 && lastT < pipPulseUntil && !host.settings.reduceMotion) outlineRect(ctx, { x: px - 1, y: y + 12, w: 17, h: 11 }, PAL.ui.bad, 1);
      panel(ctx, { x: px, y: y + 13, w: 15, h: 9 }, on ? INK : PAL.paper, { lo: on ? INK : PAL.path[1] });
      if (on) {
        for (let j = 0; j < 5; j++) {
          fill(ctx, px + 5 + j, y + 15 + j, 1, 1, PAL.paper);
          fill(ctx, px + 9 - j, y + 15 + j, 1, 1, PAL.paper);
        }
      }
    }
  }

  function drawGuide(ctx: Ctx): void {
    pixelPanel(ctx, 0, 0, STAGE_W, 14, PAL.paper, PAL.path[3], PAL.path[1]);
    const line = fitText('Bin crosses, not ticks. Chair looks: stop.', STAGE_W - 8);
    drawText(ctx, line, Math.round(STAGE_W / 2 - textWidth(line) / 2), 3, INK);
  }

  /** One small caption (the guided look-up), below the Chair. */
  function drawCaption(ctx: Ctx, text: string, y: number): void {
    const w = textWidth(text) + 10;
    const x = Math.round(STAGE_W / 2 - w / 2);
    panel(ctx, { x, y, w, h: 13 }, PAL.paper, { lo: PAL.path[1] });
    drawText(ctx, text, x + 5, y + 2, INK);
  }

  /**
   * The Chair cue, drawn on the Chair itself. About to look: the head lifts over the tell and an
   * amber "!" shows beside it. Looking: big open eyes on the face and a calm red rim on the table.
   */
  function drawChairCue(ctx: Ctx, s: BizcommState, k: number): { x: number; y: number } {
    const p = toStage(chair.head, k);
    const hx = p.x;
    const hy = p.y - 6;
    if (s.chair === 'tell') {
      // About to look: the head lifts (3D) and an amber "!" sits above it. No ring.
      // Beside the head (the instruction strip sits right above it), big enough to read.
      const bx = Math.max(2, hx - 46);
      const by = Math.max(17, hy - 12);
      panel(ctx, { x: bx, y: by, w: 24, h: 32 }, PAL.marker[1], { lo: PAL.marker[2], border: INK });
      drawText(ctx, '!', bx + 12 - Math.ceil((textWidth('!') * 3) / 2), by + 5, INK, { scale: 3 });
    } else if (s.chair === 'look') {
      for (const ex of [hx - 11, hx + 2]) {
        panel(ctx, { x: ex, y: hy + 4, w: 10, h: 10 }, PAL.paper, { lo: INK });
        fill(ctx, ex + 3, hy + 7, 4, 5, INK);
      }
      // Calm red rim along both table edges (outside the sheets' lane) and round the bin.
      const top = hy + 26;
      fill(ctx, TABLE.x - 4, top, 2, STAGE_H - top, LOOK_RED);
      fill(ctx, TABLE.x + TABLE.w + 2, top, 2, STAGE_H - top, LOOK_RED);
    }
    return { x: hx, y: hy };
  }

  /** Opening demo: a hand beside the first red sheet sliding to the BIN. Gone after the first input; back after 5 s stuck. */
  function drawGhost(ctx: Ctx, s: BizcommState, t: number): void {
    if (s.firstBin) return; // the demo stops for good after the first successful bin
    if (s.held || s.ptr.down || s.chair !== 'read') return;
    const stuck = s.tick - Math.max(s.lastBinTick, s.start) > 5 * STEP_HZ * s.k;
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
      // The Chair reads head-down; during the tell its head rises; then it looks at the room.
      if (s.chair !== chairPhase) {
        chairPhase = s.chair;
        phaseAt = t;
      }
      const look = s.chair === 'look';
      const lift = s.chair === 'tell' ? Math.min(1, (t - phaseAt) / tellSeconds(s)) : look ? 1 : 0;
      chair.pose = look ? 'idle' : 'notepad';
      mouth(chair, look ? 'flat' : 'smile');
      chair.update(t, 0);
      chair.head.rotation.x = 0.55 - 0.65 * (host.settings.reduceMotion ? Math.round(lift) : lift);
      chair.head.rotation.y = 0;
      committee.forEach((c) => c.update(t, 0));
      mouth(me, munchUntil > t ? 'o' : 'smile');
      me.update(t, 0);
      host.gl().render(scene, camera);

      const ctx = host.ctx;
      const held = heldSheet(s);
      drawBin(ctx, !!held && dropZone(s.ptr.x, s.ptr.y) === 'bin', !!held, look);
      for (const sh of s.sheets) {
        if (sh.held) continue;
        const wg = (wiggle.get(sh.id) ?? 0) > t ? (Math.floor(t * 20) % 2 ? 2 : -2) : 0;
        drawSheet(ctx, wg ? { ...sh, x: sh.x + wg } : sh, false);
      }
      if (held) drawSheet(ctx, held, true);
      const head = drawChairCue(ctx, s, k);
      // The hands-off caption shows on every one of the round's first 3 look-ups, then the rim alone.
      if (s.slips > 0 && prevSlips === 0 && !slipCaption) {
        slipCaption = s.lastSlip === 'seen' ? 'Slip: the Chair saw you' : s.lastSlip === 'wrong' ? 'Slip: that tick was ours' : 'Slip: a cross got past';
        slipCaptionUntil = t + 2.2;
      }
      const capY = Math.max(50, Math.min(150, head.y + 30));
      if (t < slipCaptionUntil && !s.finished) drawCaption(ctx, slipCaption, capY);
      else if (look && s.looks <= 3 && !s.finished) drawCaption(ctx, "Chair's looking. Hands off.", capY);
      if (s.slips > prevSlips) {
        pipPulseUntil = t + 0.4;
        tone({ freq: 196, to: 165, dur: 0.12, type: 'sine', gain: 0.07 });
      }
      prevSlips = s.slips;
      if (t < plusUntil) {
        // "+1" over the bin, at a readable size.
        const pw = textWidth('+1') * 2 + 8;
        const px = Math.round(BIN.x + BIN.w / 2 - pw / 2);
        panel(ctx, { x: px, y: BIN.y - 22, w: pw, h: 19 }, PAL.paper, { lo: PAL.path[1] });
        drawText(ctx, '+1', px + 4, BIN.y - 20, PAL.ui.good, { scale: 2 });
      }
      if (!s.finished) drawCounter(ctx, s);
      drawGhost(ctx, s, t);
      drawYou(ctx, k);
      // Hidden behind the intro card (before the first tick) and the result card.
      if (!s.finished && s.tick > 0) drawGuide(ctx);
    },

    fx(name, data, s) {
      const x = typeof data?.x === 'number' ? data.x : s.ptr.x;
      const y = typeof data?.y === 'number' ? data.y : s.ptr.y;
      if (name === 'binned') {
        plusUntil = lastT + 0.6;
        tone({ freq: 520, to: 700, dur: 0.08, type: 'triangle', gain: 0.14 });
      } else if (name === 'ate') {
        munchUntil = lastT + 1.2;
      } else if (name === 'refuse' || name === 'seen') {
        if (typeof data?.id === 'number') wiggle.set(data.id, lastT + 0.35);
        lastPopup = -9;
        if (s.chair === 'look' && s.looks <= 3 && name === 'refuse') return; // the caption already says it
        popup(x, y, typeof data?.text === 'string' ? data.text : 'Wait!', name === 'seen' ? 'bad' : 'info');
        tone({ freq: 220, to: 180, dur: 0.1, type: 'triangle', gain: 0.12 });
      } else if (name === 'through') {
        lastPopup = -9;
        popup(x, y, 'Missed', 'bad');
      } else if (name === 'wrong') {
        lastPopup = -9;
        popup(x, y - 30, 'Ours! Slip', 'bad');
        tone({ freq: 220, to: 160, dur: 0.14, type: 'triangle', gain: 0.12 });
      } else if (name === 'tabled') {
        popup(x, y, 'Tabled', 'good');
      } else if (name === 'tell') {
        tone({ freq: 330, to: 392, dur: 0.12, type: 'sine', gain: 0.08 });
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
