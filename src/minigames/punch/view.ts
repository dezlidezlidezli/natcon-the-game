/**
 * M6 Mix the punch view. A 3D residence common room (late night, quiet time) behind the stage;
 * a 2D layer on top for the things you act on: one jug, the red cup with its line, the counter.
 * Reads state; never mutates it; rebuildable any time.
 */
import * as THREE from 'three';
import { STAGE_W } from '../../sim/minigame';
import {
  INK, PAL, drawSprite, drawText, fill, panel, sprite, textWidth,
  type Ctx, type MinigameView, type ViewHost,
} from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, blobShadow, youRing, placeLabel, type TagRect, box, col, groundPlane, makeCharacter, propId, rect, signBoard, tex, worldTex, px,
  type Character, type CharacterKind,
} from '../../view/render';
import { pixelPanel } from '../../view/render/tags';
import { noise as noiseSfx } from '../../audio/index';
import {
  BRIM, CUPS, RATE, T_IN, T_OUT, cupReady, isLastCup, rateFor, ghostDue, pouring, targetLine, tolerance, verdictOn,
  type PunchInput, type PunchState, type Verdict,
} from './sim';

/** The punch (contents classified). */
const LIQ = { fill: PAL.flyer[3], hi: PAL.left[1] };

// ---------------------------------------------------------------- layout (stage px)

const CX = 90;
const FLOOR = 276; // cup floor (inside)
const BRIM_Y = FLOOR - BRIM; // 176
const halfW = (h: number): number => Math.round(19 + h * 0.11);
const JUG_W = 34;
const JUG_H = 38;
const JUG_Y = 112;
const JUG_X = 26;
/** Where the stream falls (inside the cup, under the spout). */
const STREAM_X = 66;

// ---------------------------------------------------------------- small sprites

const HAND = sprite(
  [
    '....oo......',
    '...oWWo.....',
    '...oWWo.....',
    '...oWWo.....',
    '...oWWoooo..',
    '...oWWoWWoo.',
    '.oooWWoWWoWo',
    'oWWoWWWWWoWo',
    'oWWWWWWWWWWo',
    'oWWWWWWWWWWo',
    '.oWWWWWWWWo.',
    '..oWWWWWWWo.',
    '...oWWWWWo..',
    '...oooooo...',
  ],
  { o: INK, W: PAL.paper },
);

// ---------------------------------------------------------------- 3D scene

const CROWD: CharacterKind[] = ['left', 'salt', 'grassroots', 'media', 'liberal', 'observer', 'unity'];

interface Scene3D {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  me: Character;
  queue: Character[];
  tubTop: THREE.Mesh;
  props: THREE.Group;
  owned: THREE.Texture[];
}

function buildScene(host: ViewHost): Scene3D {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAL.glass[0]);
  scene.add(new THREE.AmbientLight(0xffffff, 0.62 * Math.PI));
  const lamp = new THREE.DirectionalLight(0xffffff, 0.36 * Math.PI);
  lamp.position.set(3, 10, 7);
  scene.add(lamp);
  const props = new THREE.Group();
  scene.add(props);
  const owned: THREE.Texture[] = [];
  const mark = (o: THREE.Object3D, prio: number = OUTLINE.prop): THREE.Object3D => {
    LowResPipeline.mark(o, propId(), prio);
    return o;
  };

  // A residence common-room carpet (seen it all).
  const carpet = worldTex(16, 16, (g) => {
    rect(g, 0, 0, 16, 16, PAL.mud[1]);
    for (let i = 0; i < 16; i += 4) for (let j = 0; j < 16; j += 4) px(g, i + ((j >> 2) % 2) * 2, j, PAL.mud[0]);
    px(g, 5, 9, PAL.mud[2]);
    px(g, 13, 2, PAL.mud[2]);
    px(g, 9, 14, PAL.mud[2]);
  });
  owned.push(carpet);
  props.add(groundPlane(60, 60, tex(carpet), 0));

  // Back wall (tall enough to fill the top of a tall phone), skirting, window onto the dark
  // courtyard, a shelf and a string of bunting (the end-of-conference party, quietly).
  const wall = tex(TEX.concrete());
  mark(box(40, 16, 0.4, wall, 0, 8, -5.2, props));
  box(40, 0.35, 0.12, col(PAL.wood[1]), 0, 7.4, -4.96, props);
  const bunting = new THREE.Group();
  props.add(bunting);
  const flags = [PAL.flyer[0], PAL.flyer[1], PAL.flyer[2], PAL.flyer[4], PAL.flyer[3]];
  for (let i = 0; i < 26; i++) {
    const x = -10 + i * 0.8;
    const sag = 0.55 * Math.cos(((x % 5.2) / 5.2) * Math.PI * 2);
    const y = 6.4 + sag * 0.5;
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.5, 3), col(flags[i % flags.length] as string));
    f.rotation.z = Math.PI;
    f.position.set(x, y, -4.9);
    bunting.add(f);
  }
  for (let i = 0; i < 25; i++) box(0.8, 0.04, 0.04, col(INK), -9.6 + i * 0.8, 6.62 + 0.27 * Math.cos(((-9.6 + i * 0.8) % 5.2) / 5.2 * Math.PI * 2), -4.92, bunting);
  mark(bunting);
  const shelf = new THREE.Group();
  props.add(shelf);
  box(2.4, 0.14, 0.6, col(PAL.wood[2]), -3.4, 3.3, -4.75, shelf);
  for (const [x, w, h, c] of [[-4.2, 0.36, 0.7, PAL.ui.cupRed], [-3.75, 0.36, 0.55, PAL.ui.cupRed], [-3.1, 0.7, 0.4, PAL.paper], [-2.55, 0.4, 0.8, PAL.flyer[2]]] as const) {
    box(w, h, 0.4, col(c), x, 3.37 + h / 2, -4.75, shelf);
  }
  mark(shelf);
  box(40, 0.3, 0.1, col(PAL.wood[1]), 0, 0.15, -4.96, props);
  const win = new THREE.Group();
  win.position.set(0.8, 3.0, -4.95);
  props.add(win);
  box(5, 2.2, 0.08, col(PAL.glass[0]), 0, 0, 0, win);
  for (const [x, y, w, h] of [[0, 1.15, 5.3, 0.18], [0, -1.15, 5.3, 0.18], [-2.58, 0, 0.18, 2.4], [2.58, 0, 0.18, 2.4], [0, 0, 0.1, 2.2]] as const) {
    box(w, h, 0.16, col(PAL.metal[1]), x, y, 0.06, win);
  }
  mark(win);

  // Trestle table, the tub, the stack of red cups.
  const table = new THREE.Group();
  props.add(table);
  // its front edge (a party tablecloth hem) and the carpet show along the bottom of the screen
  box(7.4, 0.14, 11.4, col(PAL.path[3]), 0, 0.95, 4.1, table);
  box(7.4, 0.36, 0.06, col(PAL.ui.cupRed), 0, 0.72, 9.83, table);
  for (let i = 0; i < 12; i++) box(0.3, 0.36, 0.07, col(PAL.paper), -3.4 + i * 0.62, 0.72, 9.84, table);
  box(7.4, 0.05, 0.08, col(INK), 0, 0.53, 9.84, table);
  for (const [x, z] of [[-3.4, -1], [3.4, -1], [-3.4, 9.2], [3.4, 9.2]] as const) box(0.12, 0.9, 0.12, col(PAL.metal[0]), x, 0.45, z, table);
  mark(table);
  const tub = new THREE.Group();
  tub.position.set(0, 1.02, -0.6);
  table.add(tub);
  const tubBody = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.9, 0.9, 14, 1, true), col(PAL.concrete[1]));
  tubBody.position.y = 0.45;
  (tubBody.material as THREE.Material).side = THREE.DoubleSide;
  tub.add(tubBody);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.07, 4, 14), col(PAL.water[2]));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.9;
  tub.add(rim);
  const tubTop = new THREE.Mesh(new THREE.CircleGeometry(1.0, 14), col(PAL.rust[2]));
  tubTop.rotation.x = -Math.PI / 2;
  tubTop.position.y = 0.8;
  tub.add(tubTop);
  const label = signBoard('PUNCH', 1.1, { bg: PAL.paper, fg: INK });
  label.position.set(0, 0.45, 1.12);
  tub.add(label);
  owned.push((label.material as THREE.MeshBasicMaterial).map as THREE.Texture);
  mark(tub);
  const stack = new THREE.Group();
  stack.position.set(2.6, 1.02, 0.2);
  table.add(stack);
  for (let i = 0; i < 3; i++) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.6 + i * 0.25, 8), col(PAL.concrete[0]));
    c.position.set(i * 0.62 - 0.6, (0.6 + i * 0.25) / 2, (i % 2) * 0.3);
    stack.add(c);
  }
  mark(stack);
  const chairs = new THREE.Group();
  props.add(chairs);
  for (const [x, z] of [[-6.4, -2.6], [6.8, -2.2]] as const) {
    box(1.4, 0.6, 1.4, col(PAL.concrete[0]), x, 0.5, z, chairs);
    box(1.4, 1.1, 0.4, col(PAL.concrete[0]), x, 1.1, z - 0.6, chairs);
  }
  mark(chairs);

  // People: you behind the tub, a queue of delegates with empty hands.
  const me = makeCharacter({ kind: host.faction, look: host.look, player: true, tag: 'YOU', seed: host.seed });
  const ring = youRing();
  ring.position.set(-1.7, 0, -2.2);
  props.add(ring);
  me.root.position.set(-1.7, 0, -2.2);
  me.root.rotation.y = 0.25;
  scene.add(me.root);
  const kinds = CROWD.filter((k) => k !== host.faction);
  const queue: Character[] = [];
  for (let i = 0; i < 4; i++) {
    const kind = kinds[(host.seed + i * 3) % kinds.length] as CharacterKind;
    const c = makeCharacter({ kind, seed: host.seed * 7 + i, pose: 'idle' });
    c.root.position.set([0.5, 1.9, 3.3, -3.1][i] as number, 0, -2.3 - (i % 2) * 0.5);
    c.root.rotation.y = -c.root.position.x * 0.1;
    scene.add(c.root);
    queue.push(c);
  }
  for (const c of [me, ...queue]) {
    const sh = blobShadow(0.55);
    sh.position.set(c.root.position.x, 0, c.root.position.z);
    props.add(sh);
  }

  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 80);
  camera.position.set(0.4, 9, 24);
  camera.lookAt(0.4, 1.2, -1.5);
  return { scene, camera, me, queue, tubTop, props, owned };
}

/**
 * Frame the 3D room to the STAGE, not the screen, so the 2D cup and jug sit on the same patch of
 * table at every size (play-test: at 320 x 568 a small cup floated over a lot of empty table). The
 * room is laid out for a 390 x 844 screen whose stage is 360 x 576 css px at (14, 156); elsewhere
 * that same view is scaled to the stage and centred on it.
 */
const REF = { w: 390, h: 844, sx: 14, sy: 156, sh: 576 };
function frameCamera(cam: THREE.PerspectiveCamera, f: ReturnType<ViewHost['frame']>): void {
  const k = (f.stage.h * f.ui.css) / REF.sh;
  const stX = f.stage.x * f.ui.css;
  const stY = f.stage.y * f.ui.css;
  const fh = REF.h * k;
  const fw = (fh * f.cssW) / f.cssH;
  const cx = stX + (REF.w / 2 - REF.sx) * k;
  cam.aspect = f.cssW / f.cssH;
  cam.setViewOffset(fw, fh, fw / 2 - cx, REF.sy * k - stY, f.cssW, f.cssH);
  cam.updateProjectionMatrix();
}

// ---------------------------------------------------------------- 2D painters

/** The big plastic jug; tipped toward the cup while pouring (sheared rows, no rotation). */
function jug(ctx: Ctx, x: number, y: number, tip: number, full: number): void {
  const w = JUG_W;
  const h = JUG_H;
  const shear = (r: number): number => Math.round(((h - r) * tip) / 4);
  const liquidFrom = Math.round(h - (h - 6) * full);
  for (let r = 0; r < h; r++) {
    const rx = x + shear(r);
    fill(ctx, rx, y + r, w, 1, INK);
    const inner = r === 0 || r === h - 1 ? null : r >= liquidFrom ? (r === liquidFrom ? LIQ.hi : LIQ.fill) : PAL.path[3];
    if (inner) fill(ctx, rx + 2, y + r, w - 4, 1, inner);
    if (r > 2 && r < h - 3 && r >= liquidFrom) fill(ctx, rx + 4, y + r, 2, 1, PAL.paper);
  }
  // spout (right, toward the cup) and handle (left)
  const sx = x + w + shear(0) - 1;
  for (let i = 0; i < 6; i++) fill(ctx, sx + i, y - 1 + Math.floor(i / 2), 2, 3, i === 0 || i === 5 ? INK : PAL.path[3]);
  fill(ctx, sx + 5, y - 1, 3, 3, INK);
  const hx = x - 7 + shear(10);
  panel(ctx, { x: hx, y: y + 6, w: 8, h: 22 }, PAL.path[1]);
  fill(ctx, hx + 3, y + 10, 4, 14, INK);
  fill(ctx, x + shear(1) + 1, y + 1, w - 2, 3, PAL.metal[2]);
  fill(ctx, x + shear(4) + 1, y + 4, w - 2, 1, INK);
}


const BAND = { empty: PAL.grassroots[2], edge: PAL.ui.good } as const;

const VERDICT: Record<Verdict, { text: string; good: boolean }> = {
  perfect: { text: 'Spot on!', good: true },
  good: { text: 'Good pour', good: true },
  much: { text: 'A bit less|next time', good: false },
  little: { text: 'A bit more|next time', good: false },
  spill: { text: 'Spilled!|Let go sooner', good: false },
};

// ---------------------------------------------------------------- the view

export function createPunchView(host: ViewHost): MinigameView<PunchState, PunchInput> {
  const s3 = buildScene(host);
  const v3 = new THREE.Vector3();
  let lastGood = 0;
  let cheerUntil = 0;

  // A finger already down when play starts (held through the 3-2-1) must pour at once. The host
  // drops gestures during the countdown, so track real pointers and re-announce a held one.
  const fingers = new Map<number, { x: number; y: number; type: string; t0: number; kicked: boolean }>();
  let cur: Readonly<PunchState> | null = null;
  const onDown = (e: PointerEvent): void => {
    if (!e.isTrusted) return;
    if (pauseMidPour(e)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType, t0: performance.now(), kicked: false });
  };
  const onUp = (e: PointerEvent): void => {
    if (!e.isTrusted) return;
    // a finger that slid onto Pause and lifted there also pauses (and is not judged as a pour)
    if (fingers.has(e.pointerId) && pauseMidPour(e)) return;
    fingers.delete(e.pointerId);
  };
  /** Pause pressed while pouring: phones send no click on the HUD button while a finger is down
   *  (a second finger lands on the canvas). Stop the pour as cancelled, so nothing is judged,
   *  and press Pause ourselves. */
  function pauseMidPour(e: PointerEvent): boolean {
    if (!cur || !cur.holding || cur.over !== 'none') return false;
    const btn = document.querySelector('[data-ui="hud-pause"]');
    if (!(btn instanceof HTMLElement)) return false;
    const r = btn.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return false;
    e.stopPropagation();
    e.preventDefault();
    for (const id of [...fingers.keys()]) window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: id, isPrimary: true, bubbles: true }));
    fingers.clear();
    btn.click();
    return true;
  }
  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onUp, true);

  function kickHeldFinger(s: PunchState): void {
    if (s.tick === 0 || s.holding || s.over !== 'none') return;
    const now = performance.now();
    for (const [id, f] of fingers) {
      if (f.kicked || now - f.t0 < 200) continue;
      f.kicked = true;
      const el = document.elementFromPoint(f.x, f.y);
      if (!el || el.closest('[data-ui]')) continue;
      el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: id, pointerType: f.type, isPrimary: true, clientX: f.x, clientY: f.y, bubbles: true, cancelable: true }));
    }
  }

  function project(o: THREE.Object3D): { x: number; y: number } | null {
    const f = host.frame();
    o.getWorldPosition(v3);
    v3.project(s3.camera);
    if (v3.z > 1) return null;
    const ux = ((v3.x * 0.5 + 0.5) * f.cssW) / f.ui.css;
    const uy = ((-v3.y * 0.5 + 0.5) * f.cssH) / f.ui.css;
    return { x: Math.round(ux - f.stage.x), y: Math.round(uy - f.stage.y) };
  }

  /** Stage rects already used by UI this frame (the YOU tag must not cover them). */
  const blocks: TagRect[] = [];

  function youTag(ctx: Ctx): void {
    const c = s3.me;
    if (!c.tag) return;
    const p = project(c.anchor);
    if (!p) return;
    const w = textWidth(c.tag.text) + 6;
    const r = placeLabel(p.x - (w >> 1), p.y - 13, w, 11, blocks, { x: 1, y: 0, w: 178, h: 170 });
    if (!r) return;
    const { x, y } = r;
    if (p.y > y + 11) fill(ctx, Math.max(x + 1, Math.min(x + w - 2, p.x)), y + 11, 1, p.y - y - 11, INK);
    pixelPanel(ctx, x, y, w, 11, c.tag.bg);
    drawText(ctx, c.tag.text, x + 3, y + 2, c.tag.fg);
  }

  /** The one counter: six pips, one per cup, filling as you go: green good, grey missed, red
   *  spilled; the cup you are on has a white ring. So both progress and "that was the last cup"
   *  read at a glance (play-test: "0/6" read as "pour six good cups"). */
  function counter(ctx: Ctx, s: PunchState): void {
    // a word, not a cup icon, before the pips: the icon read as a seventh pip (play-test)
    const PIP = 8;
    const GAP = 3;
    const lbl = 'Cups';
    const lw = textWidth(lbl);
    const w = 6 + lw + 6 + CUPS * PIP + (CUPS - 1) * GAP + 6;
    const x = 176 - w;
    blocks.push({ x, y: 19, w, h: 24 });
    panel(ctx, { x, y: 19, w, h: 24 }, PAL.ui.chip, { hi: PAL.ui.chipHi });
    drawText(ctx, lbl, x + 6, 28, PAL.paper);
    for (let i = 0; i < CUPS; i++) {
      const px = x + 6 + lw + 6 + i * (PIP + GAP);
      const py = 27;
      const o = s.outcomes[i];
      const current = !o && i === s.served;
      fill(ctx, px - 1, py - 1, PIP + 2, PIP + 2, current ? PAL.paper : INK);
      const c = o === 'good' ? PAL.ui.good : o === 'spilled' ? PAL.ui.bad : o === 'missed' ? PAL.metal[2] : PAL.ui.chipHi;
      fill(ctx, px, py, PIP, PIP, c);
    }
    // the last cup: one quiet static tag under the pips (no pulse, no sound)
    if (isLastCup(s) && s.outcomes.length < CUPS) {
      const t = 'Last cup';
      const tw = textWidth(t) + 8;
      const tx = 176 - tw;
      blocks.push({ x: tx, y: 45, w: tw, h: 12 });
      panel(ctx, { x: tx, y: 45, w: tw, h: 12 }, PAL.paper, { hi: PAL.path[3], lo: PAL.path[1] });
      drawText(ctx, t, tx + 4, 47, INK);
    }
  }

  function cupX(s: PunchState): number {
    const c = s.cup;
    if (c.phase === 'in') {
      const k = Math.min(1, c.phaseTick / T_IN);
      return Math.round(-50 + (CX + 50) * (1 - (1 - k) * (1 - k)));
    }
    if (c.phase === 'out') {
      const k = Math.max(0, (c.phaseTick - 2) / (T_OUT - 2));
      return Math.round(CX + 150 * k * k);
    }
    return CX;
  }

  function cup(ctx: Ctx, s: PunchState, t: number): void {
    const c = s.cup;
    const spilt = c.phase === 'spill';
    const wiggle = spilt && !host.settings.reduceMotion && c.phaseTick < 12 ? (Math.floor(t * 12) % 2 ? 1 : -1) : 0;
    const cx = cupX(s) + wiggle;
    const level = Math.min(BRIM, c.level);
    fill(ctx, cx - 30, FLOOR + 4, 60, 3, PAL.ui.shade);
    // the good band: exactly the heights that count, drawn on the cup and kept through the verdict
    const line = targetLine(s);
    const tol = tolerance(s);
    // the band lights once the cup is in place and ready to pour (and stays lit through the verdict)
    const lit = cupReady(s) || c.phase === 'sachet' || spilt;
    const inBand = (h: number): boolean => lit && Math.abs(h + 0.5 - line) <= tol;
    for (let h = -4; h <= BRIM + 2; h++) {
      const y = FLOOR - h;
      const hw = halfW(Math.max(0, h));
      if (h < 0) {
        fill(ctx, cx - hw - 3, y, hw * 2 + 6, 1, h === -4 ? INK : PAL.ui.cupRed);
        if (h !== -4) {
          fill(ctx, cx - hw - 4, y, 1, 1, INK);
          fill(ctx, cx + hw + 3, y, 1, 1, INK);
        }
        continue;
      }
      fill(ctx, cx - hw - 4, y, 1, 1, INK);
      fill(ctx, cx + hw + 3, y, 1, 1, INK);
      fill(ctx, cx - hw - 3, y, 3, 1, PAL.ui.cupRed);
      fill(ctx, cx + hw, y, 3, 1, PAL.ui.cupRed);
      let inside: string = inBand(h) ? BAND.empty : PAL.path[3];
      if (inBand(h)) {
        fill(ctx, cx - hw - 7, y, 3, 1, BAND.edge);
        fill(ctx, cx + hw + 4, y, 3, 1, BAND.edge);
      }
      if (h < level) {
        const top = Math.floor(level) - 1;
        inside = h === top ? LIQ.hi : LIQ.fill;
      }
      fill(ctx, cx - hw, y, hw * 2, 1, inside);
    }
    const rw = halfW(BRIM) + 5;
    panel(ctx, { x: cx - rw, y: BRIM_Y - 6, w: rw * 2, h: 7 }, PAL.ui.cupRed, { lo: PAL.ui.badDark });
    if (spilt) {
      const k = Math.min(1, c.phaseTick / 20);
      for (const sgn of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          const dx = cx + sgn * (rw + 1 + i * 3);
          fill(ctx, dx - 1, BRIM_Y - 2, 3, Math.round((24 + i * 30) * k), LIQ.fill);
        }
      }
      panel(ctx, { x: cx - 40 - Math.round(30 * k), y: FLOOR + 1, w: 80 + Math.round(60 * k), h: 8 }, LIQ.fill);
    }
    // the line: in front of the cup and the punch, wider than the cup and solid, so the fill can
    // never hide it (play-test: an overpour looked level because the cup hid the line). It stays
    // through the verdict; LINE tab on the first cup only.
    {
      const y = FLOOR - Math.round(line);
      const hw = halfW(line);
      fill(ctx, cx - hw - 10, y - 2, hw * 2 + 20, 4, INK);
      fill(ctx, cx - hw - 9, y - 1, hw * 2 + 18, 2, PAL.marker[2]);
      for (let xx = cx - hw - 7; xx < cx + hw + 8; xx += 6) fill(ctx, xx, y - 1, 3, 2, PAL.marker[1]);
      if (s.served === 0 && (c.phase === 'pour' || c.phase === 'in')) {
        const tx = cx + hw + 10;
        const tw = textWidth('LINE') + 14;
        pixelPanel(ctx, tx, y - 6, tw, 13, PAL.marker[2], PAL.marker[3], PAL.marker[1]);
        fill(ctx, tx - 3, y - 1, 3, 3, INK);
        for (let i = 0; i < 4; i++) fill(ctx, tx + 2 + i, y - i, 1, i * 2 + 1, INK);
        drawText(ctx, 'LINE', tx + 8, y - 3, INK);
      }
    }
    if (c.phase === 'sachet' || c.phase === 'out' || spilt) {
      // the cup's verdict mark (it leaves with the cup): a green tick or a red cross at the line
      const ok = c.good;
      const y = FLOOR - Math.round(line) - 8;
      const x = cx + halfW(line) + 9;
      panel(ctx, { x, y, w: 16, h: 16 }, ok ? PAL.ui.good : PAL.ui.bad, { border: INK });
      drawText(ctx, ok ? '✓' : '✗', x + 5, y + 4, PAL.paper);
    }
  }

  function theJug(ctx: Ctx, s: PunchState, t: number): void {
    const pour = pouring(s);
    jug(ctx, JUG_X, JUG_Y, pour ? 1 : 0, 0.85 - (s.served / CUPS) * 0.6);
    if (pour) {
      const top = JUG_Y + 2;
      const bottom = FLOOR - Math.floor(s.cup.level);
      // the stream's thickness and flow speed match this cup's fill rate (2 px on the gentle
      // cups, 5 then 7 px on the quicker ones), so a faster cup is visibly a stronger pour
      const rate = rateFor(s);
      const sw = 2 + Math.round((rate - RATE) * 0.5);
      const sx = STREAM_X - (sw >> 1);
      fill(ctx, sx, top, sw, bottom - top, LIQ.fill);
      fill(ctx, sx + 1, top, 1, bottom - top, LIQ.hi);
      if (!host.settings.reduceMotion) {
        // highlight dashes falling at a speed proportional to the rate
        const off = Math.floor((t * rate * 2.4) % 10);
        for (let y = top + off - 10; y < bottom; y += 10) {
          const y0 = Math.max(top, y);
          const y1 = Math.min(bottom, y + 4);
          if (y1 > y0) fill(ctx, sx + sw - 2, y0, 1, y1 - y0, LIQ.hi);
        }
      }
    }
  }

  /** One plain verdict at the cup, one at a time: a single row on the table between the bowl and
   *  the cup's rim, so it never covers the queue or the YOU tag (play-test). The verdict word is
   *  big; the hint, if any, follows it small on the same row. */
  function verdictChip(ctx: Ctx, s: PunchState): void {
    if (!verdictOn(s) || !s.verdict) return;
    const v = VERDICT[s.verdict];
    const [main, hint] = v.text.split('|') as [string, string | undefined];
    const mw = textWidth(main) * 2;
    const hw = hint ? textWidth(hint) + 6 : 0;
    const w = mw + hw + 12;
    const h = 19;
    const x = Math.max(2, Math.min(STAGE_W - 2 - w, CX - (w >> 1)));
    const y = BRIM_Y - 6 - h - 1;
    blocks.push({ x, y, w, h });
    panel(ctx, { x, y, w, h }, PAL.ui.chip, { hi: PAL.ui.chipHi, shadow: true });
    const c = v.good ? PAL.flyer[4] : PAL.marker[2];
    drawText(ctx, main, x + 6, y + 3, c, { scale: 2 });
    if (hint) drawText(ctx, hint, x + 6 + mw + 6, y + 8, PAL.paper);
  }

  /** The pinned one-line guide: always on, top of the stage, with a picture of the line. */
  function guide(ctx: Ctx): void {
    const text = 'Hold to pour. Let go on the line.';
    const w = textWidth(text) + 30;
    const x = 90 - (w >> 1);
    blocks.push({ x, y: 2, w, h: 15 });
    panel(ctx, { x, y: 2, w, h: 15 }, PAL.paper, { hi: PAL.path[3], lo: PAL.path[1] });
    const ix = x + 5;
    fill(ctx, ix, 5, 1, 9, INK);
    fill(ctx, ix + 10, 5, 1, 9, INK);
    fill(ctx, ix, 13, 11, 1, INK);
    fill(ctx, ix + 1, 10, 9, 3, LIQ.fill);
    fill(ctx, ix - 2, 8, 15, 1, INK);
    drawText(ctx, text, x + 21, 6, INK);
  }

  /** Ghost hand beside the cup: at the start, then only after 5 s without a good pour. */
  function ghostHand(ctx: Ctx, s: PunchState, t: number): void {
    if (!ghostDue(s)) return;
    const k = host.settings.reduceMotion ? 0.5 : (t % 2) / 2;
    const pressed = k > 0.25 && k < 0.85;
    const left = host.settings.leftHand;
    const hx = left ? 16 : 128;
    const hy = 232 + (pressed ? 3 : 0);
    drawSprite(ctx, HAND, hx + 6, hy - 2, { scale: 2, flipX: left });
    if (s.served > 0) return; // the HOLD tag only on the first cup
    const lbl = 'HOLD';
    const w = textWidth(lbl) * 2 + 8;
    panel(ctx, { x: hx + 18 - w / 2, y: 264, w, h: 20 }, PAL.marker[2], { hi: PAL.marker[3], lo: PAL.marker[1] });
    drawText(ctx, lbl, hx + 22 - w / 2, 267, INK, { scale: 2 });
  }

  function update3d(s: PunchState, t: number): void {
    const cam = s3.camera;
    frameCamera(cam, host.frame());
    s3.me.pose = 'idle';
    s3.me.update(0, 0); // still: no arm-waving while pouring
    if (s.goodCups !== lastGood) {
      // one small cheer from the front of the queue, only for a good cup
      if (s.goodCups > lastGood) cheerUntil = t + 0.8;
      lastGood = s.goodCups;
    }
    s3.queue.forEach((c, i) => {
      c.pose = i === 0 && t < cheerUntil ? 'cheer' : 'idle';
      c.update(c.pose === 'cheer' ? t : 0, 0);
    });
    s3.tubTop.position.y = 0.8 - (s.served / CUPS) * 0.62;
    host.gl().render(s3.scene, cam);
  }

  return {
    input(e, s) {
      if (e.type === 'down') {
        host.kit.haptic('light');
        return { t: 'down' };
      }
      // a cancelled release (pause, app hidden) stops the pour without judging the cup
      if (e.type === 'up') return e.cancelled ? { t: 'cancel' } : { t: 'up' };
      // a finger that was already down (e.g. through the countdown) pours as soon as it is seen
      if (!s.holding && (e.type === 'move' || (e.type === 'hold' && e.phase === 'start'))) return { t: 'down' };
      return null;
    },

    render(s, _alpha, t) {
      cur = s;
      kickHeldFinger(s);
      update3d(s, t);
      const ctx = host.ctx;
      blocks.length = 0;
      if (s.over !== 'none') return; // nothing of ours (cup, jug, banner) behind the result card
      theJug(ctx, s, t);
      cup(ctx, s, t);
      counter(ctx, s);
      guide(ctx);
      verdictChip(ctx, s);
      youTag(ctx);
      ghostHand(ctx, s, t);
    },

    fx(name) {
      if (name === 'pour') noiseSfx({ dur: 0.18, freq: 700, q: 1.2, gain: 0.07 });
    },

    dispose() {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      s3.me.dispose();
      s3.queue.forEach((c) => c.dispose());
      s3.props.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      s3.owned.forEach((x) => x.dispose());
    },
  };
}
