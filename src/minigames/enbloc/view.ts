/**
 * X15 En Bloc Rush view. 3D: the Secretariat at Student HQ (the Chair with the gavel behind the
 * top table, two volunteers holding paper, piles of paper) through the shared low-res pipeline.
 * 2D on top: the things you act on (the motion sheets on the desk, the Chair's drop zone and the
 * Debate tray), the pinned instruction line, one wave counter and the first-drag ghost hand.
 * Reads state; never mutates it.
 */
import * as THREE from 'three';
import { STAGE_H, STAGE_W, STEP_HZ } from '../../sim/minigame';
import {
  INK, PAL, drawSprite, drawText, fill, fitText, panel, sprite, textWidth, wrapText, dottedPath,
  type Ctx, type MinigameView, type Rect, type ViewHost,
} from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, box, col, groundPlane, hex, makeCharacter, propId, rect, signBoard, step, tex, worldTex,
  noticeboard, type Character,
} from '../../view/render';
import {
  LAYOUT, SHEET_H, SHEET_W, TAB_LETTERS, TABS, WAVES, guideText, weightOf, bestMove, centre, debateOpen, pileById, releaseTarget, slotRect, targetRect,
  type EnblocInput, type EnblocState, type Pile, type Sheet,
} from './sim';

// ------------------------------------------------------------------ tab colours (red is CONTESTED only)

interface Swatch {
  fill: string;
  dark: string;
  fg: string;
}
export const SWATCHES: readonly Swatch[] = [
  { fill: PAL.flyer[2], dark: PAL.unity[0], fg: PAL.paper },
  // PRINT: charcoal (like toner), apart from AGENDA's blue, the other four tabs, red (CONTESTED),
  // the paper and the wooden desk
  { fill: PAL.salt[1], dark: PAL.salt[0], fg: PAL.paper },
  { fill: PAL.flyer[1], dark: PAL.marker[0], fg: INK },
  { fill: PAL.flyer[4], dark: PAL.grassroots[0], fg: INK },
  { fill: PAL.flyer[3], dark: PAL.rust[1], fg: INK },
  { fill: PAL.media[1], dark: PAL.media[0], fg: PAL.paper },
];
const sw = (i: number): Swatch => SWATCHES[i] as Swatch;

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

// ------------------------------------------------------------------ 2D painters

function outline(ctx: Ctx, r: Rect, c: string, th = 2): void {
  fill(ctx, r.x - th, r.y - th, r.w + th * 2, th, c);
  fill(ctx, r.x - th, r.y + r.h, r.w + th * 2, th, c);
  fill(ctx, r.x - th, r.y, th, r.h, c);
  fill(ctx, r.x + r.w, r.y, th, r.h, c);
}

function dashed(ctx: Ctx, r: Rect, c: string): void {
  for (let x = r.x; x < r.x + r.w; x += 6) {
    fill(ctx, x, r.y, Math.min(3, r.x + r.w - x), 2, c);
    fill(ctx, x, r.y + r.h - 2, Math.min(3, r.x + r.w - x), 2, c);
  }
  for (let y = r.y; y < r.y + r.h; y += 6) {
    fill(ctx, r.x, y, 2, Math.min(3, r.y + r.h - y), c);
    fill(ctx, r.x + r.w - 2, y, 2, Math.min(3, r.y + r.h - y), c);
  }
}

function centred(ctx: Ctx, s: string, cx: number, y: number, c: string, scale = 1): void {
  drawText(ctx, s, Math.round(cx - (textWidth(s) * scale) / 2), y, c, { scale });
}

/** Title lines for a sheet: wrapped, at most 3 lines, each fitted (never overflows at any width). */
export function titleLines(title: string): string[] {
  const max = SHEET_W - 6;
  return wrapText(title, max).slice(0, 3).map((l) => fitText(l, max));
}

/** One motion sheet: paper, coloured area tab with letter and word, the title, the CONTESTED band. */
export function drawSheet(ctx: Ctx, sh: Sheet, x: number, y: number): void {
  const w = SHEET_W;
  const h = SHEET_H;
  panel(ctx, { x, y, w, h }, PAL.paper, { border: INK, lo: PAL.path[1] });
  const c = sw(sh.tab);
  // the tab: a 15 px band with a big letter box. PRINT puts
  // its letter on the right and has a folded corner, so the pair differs by shape and letter first.
  const right = sh.tab === 1;
  fill(ctx, x + 1, y + 1, w - 2, 15, c.fill);
  fill(ctx, x + 1, y + 16, w - 2, 1, c.dark);
  const lx = right ? x + w - 16 : x + 1;
  fill(ctx, lx, y + 1, 15, 15, c.dark);
  drawText(ctx, TAB_LETTERS[sh.tab], lx + 3, y + 2, PAL.paper, { scale: 2 });
  centred(ctx, TABS[sh.tab], right ? x + 1 + (w - 17) / 2 : x + 16 + (w - 17) / 2, y + 5, c.fg);
  if (right) {
    // folded top-left corner
    for (let k = 0; k < 7; k++) {
      fill(ctx, x + 1, y + 1 + k, 7 - k, 1, PAL.path[1]);
      fill(ctx, x + 7 - k, y + 1 + k, 1, 1, INK);
    }
  }
  const band = sh.contested;
  const lines = titleLines(sh.title);
  const ty = y + (band ? 19 : 22) + (3 - lines.length) * 4;
  lines.forEach((l, i) => centred(ctx, l, x + w / 2, ty + i * 9, INK));
  if (band) {
    // the one contested mark, every wave: a full-width red band (it runs over the side borders)
    fill(ctx, x, y + h - 15, w, 15, PAL.ui.badDark);
    fill(ctx, x, y + h - 14, w, 13, PAL.ui.bad);
    centred(ctx, 'CONTESTED', x + w / 2, y + h - 11, PAL.paper);
  }
  // merged twins: a staple (the motion count shows on the pile's badge)
  if (sh.weight > 1) fill(ctx, x + 4, y + 16, 7, 2, PAL.metal[0]);
}

/** A pile: the sheets beneath peek out above the top one, so a stranger's tab colour shows. */
function drawPile(ctx: Ctx, sheets: readonly Sheet[], x: number, y: number, lift: number): void {
  x = Math.round(x);
  y = Math.round(y);
  fill(ctx, x + 2 + lift, y + 3 + lift, SHEET_W, SHEET_H, 'rgba(23,18,14,.4)');
  const n = sheets.length;
  const under = sheets.slice(0, -1).slice(-3);
  under.forEach((sh, i) => {
    const off = (under.length - i) * 5;
    const c = sw(sh.tab);
    panel(ctx, { x, y: y - off, w: SHEET_W, h: 8 }, sh.contested ? PAL.ui.bad : c.fill, { border: INK });
  });
  const top = sheets[n - 1];
  // a pile of mixed tabs shows it at once: the top sheet sits skewed and the badge shows two letters
  const tabs = [...new Set(sheets.map((sh) => sh.tab))];
  const mixed = tabs.length > 1;
  if (top) drawSheet(ctx, top, mixed ? x + 3 : x, mixed ? y - 1 : y);
  // one count style: the badge shows how many motions the pile holds (merged twins count twice)
  const motions = weightOf(sheets);
  if (mixed || motions > 1) {
    const t = mixed ? tabs.slice(0, 2).map((k) => TAB_LETTERS[k]).join('') : String(motions);
    const bw = textWidth(t) * 2 + 6;
    // the count sits in the empty bottom-right corner, clear of the title
    panel(ctx, { x: x + SHEET_W - bw + 2, y: y + SHEET_H - 16, w: bw, h: 18 }, PAL.ui.chip, { border: INK });
    drawText(ctx, t, x + SHEET_W - bw + 5, y + SHEET_H - 14, PAL.paper, { scale: 2 });
  }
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
  const wall = step({ map: TEX.concrete() });
  const wallG = new THREE.Group();
  box(30, 12, 0.5, wall, 0, 6, -8.2, wallG);
  box(30, 0.5, 0.7, step({ map: TEX.concrete() }), 0, 0.25, -7.9, wallG);
  LowResPipeline.mark(wallG, propId(), OUTLINE.prop);
  scene.add(wallG);
  const sign = signBoard('SECRETARIAT', 5.6, { bg: PAL.wood[1], fg: PAL.concrete[2] });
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
  box(7, 0.86, 0.08, col(PAL.concrete[1]), 0, 0.5, -4.52, table);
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
  /** A pass's "+n en bloc" waits for the bundle to finish flying off (it starts where the popup sits). */
  const pending: { at: number; x: number; y: number; text: string }[] = [];

  /** Fit the camera so the design view maps exactly onto the stage on any screen. */
  function fitCamera(): void {
    const f = host.frame();
    const r = f.ui.s / f.world.s;
    const SW = f.world.W;
    const SH = f.world.H;
    const sw0 = STAGE_W * r;
    const sh0 = 288 * r;
    const sx = f.stage.x * r;
    const sy = f.stage.y * r;
    const cam = g3.camera;
    cam.fov = (2 * Math.atan((SH / sh0) * Math.tan((F_DEG * Math.PI) / 360)) * 180) / Math.PI;
    cam.aspect = SW / SH;
    cam.setViewOffset(SW, SH, SW / 2 - (sx + sw0 / 2), SH / 2 - (sy + sh0 / 2), SW, SH);
    cam.updateProjectionMatrix();
  }

  function draw3D(s: Readonly<EnblocState>, t: number): void {
    fitCamera();
    const { chair, vols, stacks } = g3;
    chair.update(t * 0.4, 0);
    vols.forEach((v) => v.update(t * 0.4, 0));
    const age = t - gavelT;
    if (age < 0.12) chair.armR.rotation.x = -2.5;
    else if (age < 0.45) chair.armR.rotation.x = -1.15;
    else chair.armR.rotation.x = -0.9 + Math.sin(t * 1.3) * 0.05;
    chair.head.rotation.x = age > 0 && age < 0.6 ? 0.08 : 0;
    const shown = Math.min(stacks.length, s.bundlesPassed * 2);
    stacks.forEach((m, i) => (m.visible = i < shown));
    host.gl().render(g3.scene, g3.camera);
  }

  /** The Chair's drop zone: a dashed frame round the top table and one label. */
  function drawChair(ctx: Ctx, hover: boolean, want: boolean): void {
    const r = LAYOUT.chair;
    dashed(ctx, r, hover ? PAL.marker[2] : want ? PAL.marker[1] : PAL.paper);
    // while a bundle is in the hand the whole zone is outlined (static, no pulse)
    if (hover || want) outline(ctx, { x: r.x + 2, y: r.y + 2, w: r.w - 4, h: r.h - 4 }, hover ? PAL.marker[2] : PAL.marker[1], 1);
    const label = 'TO THE CHAIR';
    const lr = LAYOUT.chairLabel;
    panel(ctx, lr, hover ? PAL.marker[1] : PAL.ui.chip, { border: INK });
    centred(ctx, label, lr.x + lr.w / 2, lr.y + 2, hover ? INK : PAL.paper);
  }

  function drawDebate(ctx: Ctx, s: Readonly<EnblocState>, hover: boolean, t: number): void {
    if (!debateOpen(s)) return;
    const r = LAYOUT.debate;
    fill(ctx, r.x + 3, r.y + 4, r.w, r.h, 'rgba(23,18,14,.4)');
    panel(ctx, r, PAL.metal[1], { border: INK, hi: PAL.metal[2], lo: PAL.metal[0] });
    fill(ctx, r.x + 1, r.y + 1, r.w - 2, 17, PAL.ui.bad);
    fill(ctx, r.x + 1, r.y + 18, r.w - 2, 1, PAL.ui.badDark);
    centred(ctx, 'DEBATE', r.x + r.w / 2, r.y + 3, PAL.paper, 2);
    fill(ctx, r.x + 6, r.y + 23, r.w - 12, r.h - 29, PAL.metal[0]);
    // sheets waiting for debate
    centred(ctx, 'one at a time', r.x + r.w / 2, r.y + 25, PAL.paper);
    for (let k = 0; k < s.debated; k++) panel(ctx, { x: r.x + 10 + k * 3, y: r.y + r.h - 13 + k * 2, w: r.w - 26, h: 7 }, PAL.paper, { border: INK });
    if (hover) outline(ctx, r, PAL.marker[2], 2);
    // the round's first contested sheet: a steady outline on the tray until it is placed (no flicker)
    else if (s.debated === 0 && s.piles.some((p) => p.sheets.some((x) => x.contested))) outline(ctx, r, PAL.marker[1], 2);
    void t;
  }

  /** The stack the sheets come down from, and the one progress counter (the wave). */
  function drawStack(ctx: Ctx, s: Readonly<EnblocState>): void {
    const r = LAYOUT.stack;
    const label = `WAVE ${s.wave + 1}/${WAVES.length}`;
    const lw = textWidth(label) + 8;
    panel(ctx, { x: r.x + r.w - lw, y: r.y + r.h - 13, w: lw, h: 13 }, PAL.ui.chip, { border: INK, hi: PAL.ui.chipHi });
    drawText(ctx, label, r.x + r.w - lw + 4, r.y + r.h - 10, PAL.paper);
    const n = Math.min(4, s.stack.length + s.later.length);
    for (let k = 0; k < n; k++) panel(ctx, { x: r.x + 6 + k, y: r.y + 14 - k * 3, w: 40, h: 9 }, PAL.paper, { border: INK });
  }

  /** The one pinned instruction line, per wave. */
  function guideLine(ctx: Ctx, s: Readonly<EnblocState>): void {
    const text = fitText(guideText(s), STAGE_W - 12);
    const w = textWidth(text) + 10;
    const x = Math.round((STAGE_W - w) / 2);
    panel(ctx, { x, y: 1, w, h: 15 }, PAL.ui.chip, { border: INK, hi: PAL.ui.chipHi });
    drawText(ctx, text, x + 5, 5, PAL.paper);
  }

  /** Where a pile is drawn this frame (sliding into its place after a deal or a send-back). */
  function pilePos(p: Readonly<Pile>, tk: number): { x: number; y: number } {
    const r = slotRect(p.slot);
    const k = Math.min(1, (tk - p.landTick) / 10);
    const e = 1 - (1 - k) * (1 - k);
    return { x: p.fromX + (r.x - p.fromX) * e, y: p.fromY + (r.y - p.fromY) * e };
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
      for (let i = pending.length - 1; i >= 0; i--) {
        const p = pending[i]!;
        if (t < p.at) continue;
        // on the far side from where the bundle flew (and from where it was dropped), so the
        // next card dragged up to the Chair never sits under the rising text (play-test)
        const ev = s.last;
        const right = ev && ev.kind === 'pass' ? ev.x + SHEET_W / 2 >= STAGE_W / 2 : p.x >= STAGE_W / 2;
        host.kit.popup(right ? 38 : STAGE_W - 38, p.y, p.text, 'good');
        pending.splice(i, 1);
      }
      draw3D(s, t);
      const ctx = host.ctx;
      const tk = s.tick + alpha;
      const held = pileById(s, s.held);
      const hover = held ? releaseTarget(s, { x: s.hx, y: s.hy }, s.ptr) : null;
      const reduce = host.settings.reduceMotion;
      // Calm: one cue at most. The ghost hand plays the first move until the first useful drop;
      // after 6 s with no useful drop, a slow outline marks the pile to move next (static under
      // reduce motion).
      const move = !held && !s.finished && s.piles.length ? bestMove(s) : null;
      const settled = s.piles.every((p) => tk - p.landTick >= 10);
      const stuck = s.firstDone && tk - s.lastGoodTick > 6 * STEP_HZ;
      drawChair(ctx, hover?.kind === 'chair', !!held);
      drawDebate(ctx, s, hover?.kind === 'debate', t);
      drawStack(ctx, s);
      // Settled piles first, then any still sliding into place (a send-back or a new sheet), so a
      // pile on the move is never hidden under a settled one.
      const sliding = (p: Readonly<Pile>): boolean => tk - p.landTick < 10;
      for (const p of [...s.piles.filter((q) => !sliding(q)), ...s.piles.filter(sliding)]) {
        if (p.id === s.held) continue;
        const at = pilePos(p, tk);
        drawPile(ctx, p.sheets, at.x, at.y, 0);
        if (hover?.kind === 'pile' && hover.id === p.id) outline(ctx, slotRect(p.slot), PAL.marker[2], 2);
      }
      if (held) drawPile(ctx, held.sheets, s.hx, s.hy, 3);
      // A passed bundle flies to the paper stack on the nearer side of the Chair's table (out of the
      // popup's centre lane and clear of the guide line and the Chair's label), shrinking as it goes,
      // drawn over the labels so it never slides under them. A debated sheet joins the tray's pile.
      const ev = s.last;
      if (ev && ev.kind === 'pass' && tk - ev.tick < 12) {
        const k = (tk - ev.tick) / 12;
        const right = ev.x + SHEET_W / 2 >= STAGE_W / 2;
        const to = { x: right ? STAGE_W - 28 : 28, y: LAYOUT.chair.y + LAYOUT.chair.h - 22 };
        const sc = 1 - 0.65 * k;
        const cx = ev.x + SHEET_W / 2 + (to.x - ev.x - SHEET_W / 2) * k;
        const cy = ev.y + SHEET_H / 2 + (to.y - ev.y - SHEET_H / 2) * k;
        ctx.save();
        ctx.translate(Math.round(cx), Math.round(cy));
        ctx.scale(sc, sc);
        drawPile(ctx, ev.sheets, -SHEET_W / 2, -SHEET_H / 2, 0);
        ctx.restore();
      }
      // The guide line last of the fixed labels: a bundle flying to the Chair passes under it
      // (play-test: the hint was briefly covered).
      guideLine(ctx, s);
      if (move && settled && (!s.firstDone || stuck)) {
        const from = pileById(s, move.from);
        if (from) {
          const fr = slotRect(from.slot);
          const tr = targetRect(s, move.to);
          if (!s.firstDone) {
            // ghost hand: a dotted path and a hand that slides a ghost outline from one to the other
            const a = centre(fr);
            const b = centre(tr);
            const p = reduce ? 0.5 : (t % 2.4) / 2.4;
            const m = p < 0.25 ? 0 : p > 0.75 ? 1 : (p - 0.25) / 0.5;
            dottedPath(ctx, [a, b], PAL.marker[2], 3);
            const gx = Math.round(fr.x + (b.x - a.x) * m);
            const gy = Math.round(fr.y + (b.y - a.y) * m);
            if (m > 0) outline(ctx, { x: gx, y: gy, w: SHEET_W, h: SHEET_H }, PAL.marker[2], 1);
            drawSprite(ctx, HAND, Math.min(STAGE_W - 21, gx + SHEET_W - 14), gy + SHEET_H - 16, { scale: 2 });
          } else if (reduce || Math.floor(t) % 2 === 0) outline(ctx, fr, PAL.marker[1], 2);
        }
      }
    },

    fx(name, data) {
      const x = typeof data?.x === 'number' ? data.x : 90;
      const y = typeof data?.y === 'number' ? data.y : 140;
      const text = typeof data?.text === 'string' ? data.text : '';
      if (name === 'good' && text) {
        if (/en bloc|Passed/.test(text)) pending.push({ at: lastT + 0.2, x, y, text });
        else host.kit.popup(x, y, text, 'good');
        host.kit.haptic('light');
      } else if (name === 'bad' && text) host.kit.popup(x, y, text, 'bad');
      else if (name === 'nudge' && text) host.kit.popup(x, y, text, 'info');
      else if (name === 'gavel') gavelT = lastT;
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
