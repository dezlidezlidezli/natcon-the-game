/**
 * X15 En Bloc Rush view. 3D: the Secretariat at Student HQ (the Chair with the gavel behind the
 * top table, two volunteers holding paper, piles of paper everywhere) through the shared low-res
 * pipeline. 2D on top: the big chunky things you act on (two chapter trays, the MERGE tray and the
 * motion card), the goal counter and the ghost-hand demo. Reads state; never mutates it.
 */
import * as THREE from 'three';
import { STAGE_H, STAGE_W, STEP_HZ } from '../../sim/minigame';
import {
  INK, PAL, drawSprite, drawText, fill, panel, sprite, textWidth, wrapText, dottedPath,
  type Ctx, type MinigameView, type Rect, type ViewHost,
} from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, box, col, groundPlane, hex, makeCharacter, propId, rect, signBoard, speechBubble, step, tex, worldTex,
  noticeboard, type Character,
} from '../../view/render';
import {
  LAYOUT, TRAY_CAP, GOAL, centre, correctTarget, multiplier, releaseTarget, targetRect, trayLabel,
  type Card, type EnblocInput, type EnblocState, type Target,
} from './sim';
import { ENBLOC_LINES } from '../../data/content/minigames';

// ------------------------------------------------------------------ palette for chapters

interface Swatch {
  fill: string;
  dark: string;
  fg: string;
}
const SWATCHES: readonly Swatch[] = [
  { fill: PAL.flyer[2], dark: PAL.unity[0], fg: PAL.paper },
  { fill: PAL.flyer[0], dark: PAL.ui.badDark, fg: PAL.paper },
  { fill: PAL.flyer[4], dark: PAL.grassroots[0], fg: INK },
  { fill: PAL.flyer[1], dark: PAL.marker[0], fg: INK },
  { fill: PAL.flyer[3], dark: PAL.ui.accentDark, fg: INK },
  { fill: PAL.media[1], dark: PAL.media[0], fg: PAL.paper },
];
const sw = (i: number): Swatch => SWATCHES[((i % SWATCHES.length) + SWATCHES.length) % SWATCHES.length] as Swatch;

// ------------------------------------------------------------------ sprites

const HAND = sprite(
  [
    '...oo.....',
    '..owwo....',
    '..owwo....',
    '..owwoooo.',
    '..owwowwoo',
    'ooowwwwwwo',
    'owowwwwwwo',
    'owwwwwwwwo',
    '.owwwwwwwo',
    '..owwwwwo.',
    '...oooooo.',
  ],
  { o: INK, w: PAL.paper },
);
const ARROW_DOWN = sprite(
  ['..ooooo..', '..oyyyo..', '..oyyyo..', 'oooyyyooo', '.oyyyyyo.', '..oyyyo..', '...oyo...', '....o....'],
  { o: INK, y: PAL.marker[1] },
);

// ------------------------------------------------------------------ 2D painters

function blinkOn(t: number, slow: boolean): boolean {
  return Math.floor(t * (slow ? 1.5 : 4)) % 2 === 0;
}

function outline(ctx: Ctx, r: Rect, c: string, th = 2): void {
  fill(ctx, r.x - th, r.y - th, r.w + th * 2, th, c);
  fill(ctx, r.x - th, r.y + r.h, r.w + th * 2, th, c);
  fill(ctx, r.x - th, r.y, th, r.h, c);
  fill(ctx, r.x + r.w, r.y, th, r.h, c);
}

function centred(ctx: Ctx, s: string, cx: number, y: number, c: string, scale = 1, out?: string): void {
  drawText(ctx, s, Math.round(cx - (textWidth(s) * scale) / 2), y, c, { scale, outline: out ?? null });
}

/** A motion card: paper, chapter band, motion number, ruled lines. */
function drawCard(ctx: Ctx, s: Readonly<EnblocState>, c: Card, x: number, y: number, lift: number): void {
  const w = LAYOUT.card.w;
  const h = LAYOUT.card.h;
  x = Math.round(x);
  y = Math.round(y);
  fill(ctx, x + 2 + lift, y + 3 + lift, w, h, 'rgba(23,18,14,.45)');
  if (c.kind === 'bundle') {
    // a thick wad: offset sheets underneath
    for (let k = 4; k >= 1; k--) panel(ctx, { x: x + k * 2, y: y + k * 2, w, h }, PAL.path[3 - (k % 2)], { border: INK });
  }
  panel(ctx, { x, y, w, h }, PAL.paper, { border: INK, lo: PAL.path[1] });
  if (c.kind === 'dup') {
    // two copies of the same sheet, stapled: red DUPLICATE band, the Conference Business title
    panel(ctx, { x: x + 4, y: y - 4, w, h }, PAL.path[2], { border: INK });
    panel(ctx, { x, y, w, h }, PAL.paper, { border: INK, lo: PAL.path[1] });
    fill(ctx, x + 1, y + 1, w - 2, 14, PAL.ui.bad);
    fill(ctx, x + 1, y + 15, w - 2, 1, PAL.ui.badDark);
    centred(ctx, 'DUPLICATE', x + w / 2, y + 4, PAL.paper);
    const t = wrapText(c.title, w - 10);
    t.slice(0, 2).forEach((l, i) => centred(ctx, l, x + w / 2, y + 21 + i * 10, INK));
    fill(ctx, x + 4, y + 3, 6, 2, PAL.metal[2]);
    return;
  }
  const tray = s.trays.find((t) => t.chapter === c.chapter);
  const swc = sw(tray ? tray.colour : 0);
  fill(ctx, x + 1, y + 1, w - 2, 14, swc.fill);
  fill(ctx, x + 1, y + 15, w - 2, 1, swc.dark);
  const label = trayLabel(c.chapter);
  drawText(ctx, label, x + Math.round((w - textWidth(label)) / 2), y + 4, swc.fg);
  if (c.kind === 'bundle') {
    centred(ctx, 'WHOLE', x + w / 2, y + 19, INK);
    centred(ctx, 'CHAPTER', x + w / 2, y + 29, INK);
    fill(ctx, x + 6, y + h - 8, w - 12, 3, swc.fill);
    return;
  }
  drawText(ctx, `No. ${c.num}`, x + 6, y + 20, INK);
  for (let i = 0; i < 3; i++) fill(ctx, x + 6, y + 32 + i * 5, w - 12 - ((c.num * (i + 3)) % 23), 1, PAL.metal[2]);
}

// ------------------------------------------------------------------ 3D scene

const F_DEG = 38;
/** Design camera (stage-space framing; fitCamera maps it onto any screen). */
const CAM = { y: 10, z: 14, ly: 0.25, lz: -1 };

function carpetTex(): THREE.CanvasTexture {
  return worldTex(16, 16, (g) => {
    rect(g, 0, 0, 16, 16, PAL.asphalt[1]);
    rect(g, 0, 0, 16, 1, PAL.asphalt[0]);
    rect(g, 0, 0, 1, 16, PAL.asphalt[0]);
    for (const [x, y] of [[4, 5], [11, 3], [7, 11], [13, 12], [2, 13]] as const) rect(g, x, y, 1, 1, PAL.asphalt[2]);
  });
}

interface Scene3D {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  chair: Character;
  vols: Character[];
  stacks: THREE.Mesh[];
  own: THREE.Texture[];
}

function buildScene(host: ViewHost): Scene3D {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(hex(PAL.concrete[1]));
  scene.add(new THREE.AmbientLight(0xffffff, 0.68 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.34 * Math.PI);
  sun.position.set(-6, 12, 8);
  scene.add(sun);
  const own: THREE.Texture[] = [];
  const carpet = carpetTex();
  own.push(carpet);
  scene.add(groundPlane(60, 60, tex(carpet)));

  // back wall with the sign and noticeboards
  const wall = step({ map: TEX.brick() });
  const wallG = new THREE.Group();
  box(30, 12, 0.5, wall, 0, 6, -8.2, wallG);
  box(30, 0.5, 0.7, step({ map: TEX.concrete() }), 0, 0.25, -7.9, wallG);
  LowResPipeline.mark(wallG, propId(), OUTLINE.prop);
  scene.add(wallG);
  const sign = signBoard('SECRETARIAT', 5.6);
  sign.position.set(0, 5.6, -7.9);
  scene.add(sign);
  for (const x of [-5.4, 5.4]) {
    const nb = noticeboard();
    nb.position.set(x, 0, -7.6);
    scene.add(nb);
  }

  // the top table, the Chair and the volunteers
  const table = new THREE.Group();
  box(7, 0.12, 1.4, step({ map: TEX.wood() }), 0, 1.0, -5.2, table);
  box(7, 0.86, 0.08, col(PAL.unity[1]), 0, 0.5, -4.52, table);
  LowResPipeline.mark(table, propId(), OUTLINE.prop);
  scene.add(table);
  const chair = makeCharacter({ kind: 'delegate', seed: 11, tag: { text: 'CHAIR', bg: PAL.ui.chip, fg: PAL.paper }, mouth: 'flat' });
  chair.root.position.set(0, 0, -6.1);
  scene.add(chair.root);
  const gavel = new THREE.Group();
  gavel.position.set(0, -0.66, 0);
  box(0.08, 0.08, 0.62, col(PAL.wood[1]), 0, 0, 0.26, gavel);
  box(0.4, 0.2, 0.2, col(PAL.wood[0]), 0, 0, 0.6, gavel);
  LowResPipeline.mark(gavel, chair.id, OUTLINE.character);
  chair.armR.add(gavel);
  const block = box(0.5, 0.1, 0.4, col(PAL.wood[0]), 0.62, 1.11, -4.9);
  LowResPipeline.mark(block, propId(), OUTLINE.prop);
  scene.add(block);
  const vols = [-1, 1].map((sx, i) => {
    const v = makeCharacter({ kind: 'secretariat', seed: 20 + i, look: i ? { skin: 3, hair: 0, hairStyle: 1 } : { skin: 0, hair: 2, hairStyle: 0, glasses: false }, pose: 'papers', tag: null });
    v.root.position.set(sx * 3.0, 0, -5.9);
    v.root.rotation.y = -sx * 0.45;
    scene.add(v.root);
    return v;
  });

  // paper: stacks on the top table (they grow as trays are moved en bloc) and piles on the floor
  const paperA = col(PAL.paper);
  const paperB = col(PAL.path[2]);
  const stacks: THREE.Mesh[] = [];
  const stackG = new THREE.Group();
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1;
    const k = Math.floor(i / 2);
    const m = box(0.62, 0.14, 0.46, k % 2 ? paperB : paperA, side * (1.7 + (k % 2) * 0.04), 1.13 + k * 0.14, -5.2, stackG);
    m.visible = false;
    stacks.push(m);
  }
  LowResPipeline.mark(stackG, propId(), OUTLINE.prop);
  scene.add(stackG);
  const piles: [number, number, number][] = [[-4.4, -7.2, 5], [-5.6, -6.2, 3], [4.4, -7.2, 6], [5.6, -6.0, 4], [-6.6, -4.4, 4], [6.8, -4.2, 3], [-3.9, -6.3, 2], [3.9, -6.2, 2]];
  for (const [x, z, n] of piles) {
    const g = new THREE.Group();
    for (let k = 0; k < n; k++) box(0.9, 0.42, 0.62, k % 2 ? col(PAL.concrete[3]) : col(PAL.concrete[2]), (k % 2) * 0.06, 0.21 + k * 0.42, 0, g);
    g.position.set(x, 0, z);
    g.rotation.y = (x * 13 + z) % 0.5;
    LowResPipeline.mark(g, propId(), OUTLINE.prop);
    scene.add(g);
  }

  // the front desk the trays sit on (fills the lower stage)
  const desk = new THREE.Group();
  box(18, 0.2, 18, step({ map: TEX.wood() }), 0, 0.9, 5.9, desk);
  box(16, 0.8, 0.1, col(PAL.wood[0]), 0, 0.4, -3.05, desk);
  LowResPipeline.mark(desk, propId(), OUTLINE.prop);
  scene.add(desk);
  // the agenda: tall wads of paper on the desk, below and beside the play area
  const wads: [number, number, number][] = [[-4.6, 5.2, 7], [4.5, 5.6, 6], [-5.2, 2.0, 4], [5.3, 2.4, 5], [-2.8, 7.0, 3], [2.6, 7.4, 4]];
  for (const [x, z, n] of wads) {
    const g = new THREE.Group();
    for (let k = 0; k < n; k++) box(1.3, 0.12, 0.95, k % 3 === 2 ? col(PAL.path[2]) : col(PAL.paper), (k % 2) * 0.05, 1.06 + k * 0.12, (k % 3) * 0.03, g);
    g.position.set(x, 0, z);
    g.rotation.y = ((x * 7 + z * 3) % 1) * 0.4;
    LowResPipeline.mark(g, propId(), OUTLINE.prop);
    scene.add(g);
  }

  const camera = new THREE.PerspectiveCamera(F_DEG, STAGE_W / STAGE_H, 0.5, 120);
  camera.position.set(0, CAM.y, CAM.z);
  camera.lookAt(0, CAM.ly, CAM.lz);
  void host;
  return { scene, camera, chair, vols, stacks, own };
}

// ------------------------------------------------------------------ the view

export function createEnblocView(host: ViewHost): MinigameView<EnblocState, EnblocInput> {
  const g3 = buildScene(host);
  let gavelT = -10;
  let lastT = 0;
  let chairTag: { x: number; y: number } | null = null;
  const v3 = new THREE.Vector3();

  /** Fit the camera so the design view maps exactly onto the stage on any screen. */
  function fitCamera(): { r: number; f: ReturnType<ViewHost['frame']> } {
    const f = host.frame();
    const r = f.ui.s / f.world.s;
    const SW = f.world.W;
    const SH = f.world.H;
    const sw0 = STAGE_W * r;
    const sh0 = STAGE_H * r;
    const sx = f.stage.x * r;
    const sy = f.stage.y * r;
    const cam = g3.camera;
    cam.fov = (2 * Math.atan((SH / sh0) * Math.tan((F_DEG * Math.PI) / 360)) * 180) / Math.PI;
    cam.aspect = SW / SH;
    cam.setViewOffset(SW, SH, SW / 2 - (sx + sw0 / 2), SH / 2 - (sy + sh0 / 2), SW, SH);
    cam.updateProjectionMatrix();
    return { r, f };
  }

  /** World point -> stage coordinates. */
  function toStage(obj: THREE.Object3D, k: { r: number; f: ReturnType<ViewHost['frame']> }): [number, number] {
    obj.getWorldPosition(v3);
    v3.project(g3.camera);
    const wx = (v3.x * 0.5 + 0.5) * k.f.world.W;
    const wy = (-v3.y * 0.5 + 0.5) * k.f.world.H;
    return [Math.round(wx / k.r - k.f.stage.x), Math.round(wy / k.r - k.f.stage.y)];
  }

  function draw3D(s: Readonly<EnblocState>, t: number): void {
    const k = fitCamera();
    const { chair, vols, stacks } = g3;
    chair.update(t, 0);
    vols.forEach((v) => v.update(t, 0));
    // gavel: raised, then down on the block
    const age = t - gavelT;
    if (age < 0.12) chair.armR.rotation.x = -2.5;
    else if (age < 0.45) chair.armR.rotation.x = -1.15;
    else chair.armR.rotation.x = -0.9 + Math.sin(t * 1.3) * 0.05;
    chair.head.rotation.x = age > 0 && age < 0.6 ? 0.08 : 0;
    const shown = Math.min(stacks.length, s.enblocs * 2);
    stacks.forEach((m, i) => (m.visible = i < shown));
    host.gl().render(g3.scene, g3.camera);
    // the Chair's name tag (stage coords, UI grid)
    const ctx = host.ctx;
    const [ax, ay] = toStage(chair.anchor, k);
    const tag = chair.tag;
    if (tag) {
      const w = textWidth(tag.text) + 6;
      const x = ax - (w >> 1);
      const y = ay - 13;
      chairTag = { x: ax, y };
      fill(ctx, ax, y + 11, 1, Math.max(1, ay - y - 11), INK);
      panel(ctx, { x, y, w, h: 11 }, tag.bg, { border: INK });
      drawText(ctx, tag.text, x + 3, y + 2, tag.fg);
    }
  }

  function drawTray(ctx: Ctx, s: Readonly<EnblocState>, i: 0 | 1, _t: number, hover: Target | null): void {
    const r = LAYOUT.trays[i] as Rect;
    const tray = s.trays[i];
    if (!tray) return;
    const age = tray.enblocTick >= 0 ? s.tick - tray.enblocTick : 999;
    const swc = sw(tray.colour);
    fill(ctx, r.x + 3, r.y + 4, r.w, r.h, 'rgba(23,18,14,.45)');
    panel(ctx, r, PAL.metal[1], { border: INK, hi: PAL.metal[2], lo: PAL.metal[0] });
    // the well
    fill(ctx, r.x + 5, r.y + 18, r.w - 10, r.h - 30, PAL.metal[0]);
    fill(ctx, r.x + 5, r.y + 18, r.w - 10, 1, INK);
    // paper stacked in the tray
    for (let k = 0; k < tray.count; k++) {
      const py = r.y + r.h - 18 - k * 5;
      panel(ctx, { x: r.x + 9 + (k % 2), y: py, w: r.w - 18, h: 7 }, PAL.paper, { border: INK });
      fill(ctx, r.x + 10 + (k % 2), py + 1, r.w - 20, 2, swc.fill);
    }
    // label plate (drops in after an en bloc)
    const drop = age < 10 ? (10 - age) * -3 : 0;
    fill(ctx, r.x + 1, r.y + 1 + drop, r.w - 2, 15, swc.fill);
    fill(ctx, r.x + 1, r.y + 16 + drop, r.w - 2, 1, swc.dark);
    const label = trayLabel(tray.chapter);
    drawText(ctx, label, r.x + Math.round((r.w - textWidth(label)) / 2), r.y + 5 + drop, swc.fg);
    // fill pips
    const pw = 10;
    const px0 = r.x + Math.round((r.w - (TRAY_CAP * (pw + 3) - 3)) / 2);
    for (let k = 0; k < TRAY_CAP; k++) {
      const on = k < tray.count;
      fill(ctx, px0 + k * (pw + 3), r.y + r.h - 9, pw, 5, INK);
      fill(ctx, px0 + k * (pw + 3) + 1, r.y + r.h - 8, pw - 2, 3, on ? swc.fill : PAL.metal[2]);
    }
    // en bloc: the old stack goes up to the Chair, a stamp lands
    if (age < 40) {
      const old = sw(tray.prevColour);
      const up = age * 5;
      for (let k = 0; k < TRAY_CAP; k++) {
        const py = r.y + r.h - 18 - k * 5 - up;
        if (py < -40) continue;
        panel(ctx, { x: r.x + 9, y: py, w: r.w - 18, h: 7 }, PAL.paper, { border: INK });
        fill(ctx, r.x + 10, py + 1, r.w - 20, 2, old.fill);
      }
      if (age < 34) {
        const sy = r.y + 24;
        fill(ctx, r.x + 4, sy, r.w - 8, 22, PAL.ui.bad);
        fill(ctx, r.x + 6, sy + 2, r.w - 12, 18, PAL.paper);
        centred(ctx, 'EN BLOC', r.x + r.w / 2, sy + 4, PAL.ui.bad, 2);
      }
    }
    if (hover === i) outline(ctx, r, PAL.marker[2], 2);
  }

  function drawMerge(ctx: Ctx, s: Readonly<EnblocState>, t: number, hover: Target | null): void {
    const r = LAYOUT.merge;
    const dupNow = s.card?.kind === 'dup';
    fill(ctx, r.x + 3, r.y + 4, r.w, r.h, 'rgba(23,18,14,.45)');
    panel(ctx, r, PAL.concrete[2], { border: INK, hi: PAL.concrete[3], lo: PAL.concrete[0] });
    fill(ctx, r.x + 5, r.y + 24, r.w - 10, r.h - 29, PAL.concrete[0]);
    // a stapler, merging
    fill(ctx, r.x + r.w - 26, r.y + 28, 18, 5, INK);
    fill(ctx, r.x + r.w - 25, r.y + 29, 16, 3, PAL.ui.bad);
    fill(ctx, r.x + 8, r.y + 29, 20, 7, PAL.paper);
    fill(ctx, r.x + 8, r.y + 29, 20, 1, INK);
    centred(ctx, 'MERGE', r.x + r.w / 2, r.y + 5, dupNow ? PAL.ui.bad : INK, 2);
    if (dupNow) {
      if (blinkOn(t, host.settings.reduceMotion)) outline(ctx, r, PAL.marker[2], 2);
      const bob = host.settings.reduceMotion ? 0 : Math.floor(t * 4) % 2 * 3;
      drawSprite(ctx, ARROW_DOWN, r.x + r.w + 4, r.y + 2 + bob, { scale: 2 });
      drawSprite(ctx, ARROW_DOWN, r.x - 22, r.y + 2 + bob, { scale: 2 });
    }
    if (hover === 2) outline(ctx, r, PAL.marker[2], 2);
  }

  function drawCounter(ctx: Ctx, s: Readonly<EnblocState>): void {
    const big = `${s.passed}/${GOAL}`;
    const w = Math.max(56, textWidth(big) * 2 + 10);
    panel(ctx, { x: 3, y: 19, w, h: 28 }, PAL.ui.chip, { border: INK, hi: PAL.ui.chipHi });
    drawText(ctx, big, 8, 22, s.passed >= GOAL ? PAL.flyer[4] : PAL.paper, { scale: 2 });
    drawText(ctx, 'PASSED', 8, 37, PAL.marker[1]);
    const m = multiplier(s.streak);
    if (m > 1) {
      // the streak sits beside the card, where the eye already is
      const r = { x: LAYOUT.card.x + LAYOUT.card.w + 6, y: LAYOUT.card.y + 4, w: 40, h: 34 };
      panel(ctx, r, PAL.ui.good, { border: INK, hi: PAL.flyer[4] });
      centred(ctx, `x${m}`, r.x + r.w / 2, r.y + 4, PAL.paper, 2);
      centred(ctx, 'STREAK', r.x + r.w / 2, r.y + 22, PAL.paper);
    }
  }

  /** Rule 8a: the one-line instruction, pinned at the top of the stage all round, with a mini target. */
  const y4 = 4;
  function guideLine(ctx: Ctx, s: Readonly<EnblocState>): void {
    const c = s.card;
    const dup = c?.kind === 'dup';
    const text = dup ? 'Duplicate: drag to MERGE' : c?.kind === 'bundle' ? 'Drag the bundle to its tray' : 'Drag each card to its tray';
    const tw = textWidth(text);
    const w = tw + 22;
    const x = Math.round((STAGE_W - w) / 2);
    panel(ctx, { x, y: 1, w, h: 15 }, PAL.ui.chip, { border: INK, hi: PAL.ui.chipHi });
    // the mini target: a tiny tray in the right colour (or the MERGE grey)
    const tray = c && !dup ? s.trays.find((t) => t.chapter === c.chapter) : undefined;
    const mc = dup ? PAL.ui.bad : sw(tray ? tray.colour : 0).fill;
    fill(ctx, x + 4, y4, 12, 9, INK);
    fill(ctx, x + 5, y4 + 1, 10, 3, mc);
    fill(ctx, x + 5, y4 + 4, 10, 4, dup ? PAL.concrete[2] : PAL.metal[1]);
    drawText(ctx, text, x + 18, 5, PAL.paper);
  }

  /** Narration caption over the (still unused) MERGE tray at the start of the round. */
  function caption(ctx: Ctx, text: string): void {
    const lines = wrapText(text, 160);
    const h = lines.length * 10 + 6;
    const y = STAGE_H - 2 - h;
    panel(ctx, { x: 6, y, w: 168, h }, PAL.ui.chip, { border: INK, hi: PAL.ui.chipHi });
    lines.forEach((l, i) => centred(ctx, l, 90, y + 4 + i * 10, PAL.paper));
  }

  return {
    input(e) {
      if (e.type === 'down') return { t: 'down', x: e.x, y: e.y };
      if (e.type === 'move') return { t: 'move', x: e.x, y: e.y };
      if (e.type === 'up') return { t: 'up', x: e.x, y: e.y };
      return null;
    },

    render(s, alpha, t) {
      lastT = t;
      draw3D(s, t);
      const ctx = host.ctx;
      const card = s.card;
      const hover = s.held && card ? releaseTarget({ x: s.cx, y: s.cy }, s.ptr) : null;
      drawCounter(ctx, s);
      guideLine(ctx, s);
      drawTray(ctx, s, 0, t, hover);
      drawTray(ctx, s, 1, t, hover);
      drawMerge(ctx, s, t, hover);
      const tk = s.tick + alpha;
      // a card just dropped correctly flies into its target
      const d = s.drop;
      if (d && d.ok && tk - d.tick < 8) {
        const k = (tk - d.tick) / 8;
        const c = centre(targetRect(d.target as Target));
        const x = d.x + (c.x - LAYOUT.card.w / 2 - d.x) * k;
        const y = d.y + (c.y - LAYOUT.card.h / 2 - d.y) * k;
        drawCard(ctx, s, d.card, x, y, 0);
      }
      if (card) {
        let x = s.cx;
        let y = s.cy;
        const born = tk - card.spawnTick;
        if (!s.held) {
          if (d && !d.ok && d.card.id === card.id && tk - d.tick < 10) {
            const k = (tk - d.tick) / 10;
            x = d.x + (LAYOUT.card.x - d.x) * k;
            y = d.y + (LAYOUT.card.y - d.y) * k;
          } else if (born < 8 && card.spawnTick > 0) x += Math.round((8 - born) * 14);
        }
        const homeR = { x: LAYOUT.card.x, y: LAYOUT.card.y, w: LAYOUT.card.w, h: LAYOUT.card.h };
        if (!s.held && (born >= 8 || card.spawnTick === 0) && (s.hintTicks > 0 || blinkOn(t, host.settings.reduceMotion))) outline(ctx, homeR, s.hintTicks > 0 ? PAL.ui.bad : PAL.marker[2], 2);
        drawCard(ctx, s, card, x, y, s.held ? 3 : 0);
        // ghost-hand demo until the first correct drop (and after a mistake)
        const waited = tk - Math.max(s.lastGoodTick, card.spawnTick) > 4 * STEP_HZ;
        if (!s.held && born >= 8 && (!s.firstCorrect || s.hintTicks > 0 || waited)) {
          const from = centre(LAYOUT.card);
          const to = centre(targetRect(correctTarget(s, card)));
          const p = (t % 1.5) / 1.5;
          const m = p < 0.2 ? 0 : p > 0.8 ? 1 : (p - 0.2) / 0.6;
          dottedPath(ctx, [from, to], PAL.marker[2], 3);
          const hx = from.x + (to.x - from.x) * m;
          const hy = from.y + (to.y - from.y) * m;
          drawSprite(ctx, HAND, Math.round(hx - 7), Math.round(hy - 1), { scale: 2 });
        }
      }
      // captions: faction flavour at the start, dinner at the end
      const left = s.limitTicks - s.tick;
      if (s.tick < 4 * STEP_HZ && s.flavour) caption(ctx, s.flavour);
      else if (left < 10 * STEP_HZ && !s.finished && chairTag) speechBubble(ctx, ENBLOC_LINES.dinner, chairTag.x + 30, chairTag.y + 8, 120, { W: STAGE_W });
    },

    fx(name, data) {
      const x = typeof data?.x === 'number' ? data.x : 90;
      const y = typeof data?.y === 'number' ? data.y : 140;
      const text = typeof data?.text === 'string' ? data.text : '';
      if (name === 'good' && text) {
        host.kit.popup(x, y, text, 'good');
        host.kit.haptic('light');
      } else if (name === 'bad' && text) {
        host.kit.popup(x, y, text, 'bad');
        host.kit.shake(1);
      } else if (name === 'gavel') {
        gavelT = lastT;
        host.kit.shake(2);
        if (text) host.kit.popup(90, 60, text, 'info');
      }
    },

    dispose() {
      g3.chair.dispose();
      g3.vols.forEach((v) => v.dispose());
      g3.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mm) => mm.dispose());
        }
      });
      g3.own.forEach((tx) => tx.dispose());
    },
  };
}
