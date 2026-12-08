/**
 * M2 Business committee view: the committee room in the 3D retro pipeline (table, Chair,
 * committee, the player as a big-head character) with chunky 2D sheets and drop targets on top.
 * Reads state; never mutates it. Rebuildable from state at any time.
 */
import * as THREE from 'three';
import { STAGE_H, STAGE_W, STEP_HZ } from '../../sim/minigame';
import type { FactionId } from '../../sim/ids';
import { INK, LOOKS, PAL, centredText, drawSprite, drawText, fill, panel, sprite, textWidth, wrapText, type Ctx, type MinigameView, type Rect, type ViewHost } from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, blobShadow, box, col, groundPlane, makeCharacter, pixelPanel, propId, signBoard, speechBubble, step, tex,
  type Character,
} from '../../view/render';
import { noise, tone } from '../../audio/index';
import { BIZCOMM_LINES } from '../../data/content/minigames';
import {
  LANE_X, TARGETS, dropZone, heldSheet, resolveMethod, timeLeftTicks,
  type BizcommInput, type BizcommState, type Method, type Sheet,
} from './sim';

// ------------------------------------------------------------------ camera (stage-locked)

/** Vertical field of view covered by the 288 px stage, so the room lines up on every screen. */
const STAGE_FOV = 34;
const PITCH = (58 * Math.PI) / 180;
const DIST = 16;
const LOOK_AT = new THREE.Vector3(0, 0.9, -2.5);
/** The room sits this many stage px lower, leaving the top strip for the pinned guide. */
const SHIFT = 40;

const ICON = {
  hand: sprite(
    ['..##......', '.#ww#.....', '.#ww#.....', '.#ww###...', '.#ww#ww##.', '##ww#ww#w#', '#w#wwwww#w#', '#wwwwwwwww#', '.#wwwwwww#.', '..#wwwww#..', '...#####...'],
    { '#': INK, w: PAL.paper },
  ),
};

const METHOD_WORD: Record<Method, string> = { eat: 'Eaten!', sit: 'Sat on!', shred: 'Shredded!', tear: 'Torn!' };

/** Faction colour for a sheet's band (never the title: the title is Procedural only). */
const band = (f: FactionId): { bg: string; fg: string } => ({ bg: LOOKS[f].shirt, fg: LOOKS[f].tag?.fg ?? PAL.paper });

const centre = (r: Rect): { x: number; y: number } => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

function outlineRect(ctx: Ctx, r: Rect, c: string, th = 1): void {
  fill(ctx, r.x - th, r.y - th, r.w + th * 2, th, c);
  fill(ctx, r.x - th, r.y + r.h, r.w + th * 2, th, c);
  fill(ctx, r.x - th, r.y, th, r.h, c);
  fill(ctx, r.x + r.w, r.y, th, r.h, c);
}

export function createBizcommView(host: ViewHost): MinigameView<BizcommState, BizcommInput> {
  // ---------------------------------------------------------------- 3D room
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

  // carpet and walls
  add(groundPlane(40, 40, tex(TEX.concrete())));
  const wall = step({ map: TEX.brick() });
  add(box(30, 6, 0.6, wall, 0, 3, -10.4));
  add(box(0.6, 6, 30, wall, -7.6, 3, 0));
  add(box(0.6, 6, 30, wall, 7.6, 3, 0));
  // the long committee table (wood top, dark legs), running from the Chair toward us
  const table = new THREE.Group();
  const T0 = -6.7;
  const T1 = 6;
  box(2.7, 0.14, T1 - T0, tex(TEX.wood()), 0, 0.86, (T0 + T1) / 2, table);
  box(2.5, 0.7, T1 - T0 - 0.4, col(PAL.wood[0]), 0, 0.45, (T0 + T1) / 2, table);
  LowResPipeline.mark(table, propId(), OUTLINE.prop);
  add(table);
  // the Chair's raised end: a lectern and an in-tray of motions already heard
  const lectern = new THREE.Group();
  box(1.6, 0.5, 0.7, col(PAL.wood[1]), 0, 1.1, T0 + 0.35, lectern);
  for (let i = 0; i < 4; i++) box(0.55, 0.05, 0.4, col(i % 2 ? PAL.paper : PAL.concrete[3]), 0.5, 1.38 + i * 0.05, T0 + 0.35, lectern);
  LowResPipeline.mark(lectern, propId(), OUTLINE.prop);
  add(lectern);
  const plate = add(signBoard(BIZCOMM_LINES.nameplates[1], 1.5));
  plate.position.set(0, 1.12, T0 + 0.71);

  const chair = makeCharacter({ kind: 'delegate', seed: host.seed * 7 + 3, tag: null, pose: 'notepad' });
  chair.root.position.set(0, 0, T0 - 0.8);
  add(chair.root);
  const committee: Character[] = [];
  const seats: [number, number, number][] = [[2.15, -5.6, -0.7], [2.15, -2.7, -0.5]];
  const kinds: FactionId[] = (['unity', 'left', 'salt', 'grassroots', 'regional', 'liberal', 'media', 'observer'] as FactionId[]).filter((k) => k !== host.faction);
  seats.forEach(([x, z, r], i) => {
    const c = makeCharacter({ kind: kinds[(i + host.seed) % kinds.length] as FactionId, seed: host.seed + i * 13, tag: null, pose: i === 1 ? 'argue' : 'idle' });
    c.root.position.set(x, 0, z);
    c.root.rotation.y = r;
    add(c.root);
    committee.push(c);
  });
  const me = makeCharacter({ kind: host.faction, look: host.look, player: true, tag: null });
  me.root.position.set(-2.1, 0, -2.47);
  me.root.rotation.y = 0.45;
  add(me.root);
  const shadow = add(blobShadow(0.7));
  shadow.position.set(-2.1, 0, -2.47);

  const camera = new THREE.PerspectiveCamera(STAGE_FOV, 1, 0.5, 120);
  camera.position.set(LOOK_AT.x, LOOK_AT.y + DIST * Math.sin(PITCH), LOOK_AT.z + DIST * Math.cos(PITCH));
  camera.lookAt(LOOK_AT);
  camera.updateMatrixWorld();

  /** Re-fit the camera so the stage always shows the same slice of the room. */
  function fitCamera(): { k: number } {
    const f = host.frame();
    const W = f.world.W;
    const H = f.world.H;
    const k = f.ui.css / f.world.css; // world px per ui px
    const stageH = STAGE_H * k;
    camera.fov = (2 * Math.atan(Math.tan((STAGE_FOV * Math.PI) / 360) * (H / stageH)) * 180) / Math.PI;
    camera.aspect = W / H;
    const scx = (f.stage.x + STAGE_W / 2) * k;
    const scy = (f.stage.y + STAGE_H / 2 + SHIFT) * k;
    camera.setViewOffset(W, H, W / 2 - scx, H / 2 - scy, W, H);
    camera.updateProjectionMatrix();
    return { k };
  }

  const v3 = new THREE.Vector3();
  /** World object -> stage px. */
  function toStage(o: THREE.Object3D, k: number): { x: number; y: number } {
    const f = host.frame();
    o.getWorldPosition(v3);
    v3.project(camera);
    const wx = (v3.x * 0.5 + 0.5) * f.world.W;
    const wy = (-v3.y * 0.5 + 0.5) * f.world.H;
    return { x: Math.round(wx / k - f.stage.x), y: Math.round(wy / k - f.stage.y) };
  }

  // ---------------------------------------------------------------- presentational timers
  let lastT = 0;
  let chompUntil = 0;
  let caughtUntil = 0;
  const flash: Partial<Record<'eat' | 'sit' | 'shred', number>> = {};
  const wiggle = new Map<number, number>();
  const mouths = new Map<Character, string>();
  const mouth = (c: Character, m: 'smile' | 'flat' | 'shout' | 'o'): void => {
    if (mouths.get(c) === m) return;
    mouths.set(c, m);
    c.setMouth(m);
  };
  const blink = (t: number, hz: number): boolean => Math.floor(t * (host.settings.reduceMotion ? hz / 2 : hz)) % 2 === 0;

  // ---------------------------------------------------------------- 2D painters
  function drawSheet(ctx: Ctx, sh: Sheet, t: number, lifted: boolean, highlight: boolean): void {
    const x = Math.round(sh.x - sh.w / 2);
    const y = Math.round(sh.y - sh.h / 2 - (lifted ? 3 : 0));
    const r = { x, y, w: sh.w, h: sh.h };
    if (sh.kind === 'bloc') {
      // a fat stack: page edges underneath
      for (let i = Math.min(sh.pages, 5) - 1; i > 0; i--) panel(ctx, { x: x + i * 2, y: y + i * 2, w: sh.w, h: sh.h }, i % 2 ? PAL.paper : PAL.path[2]);
      panel(ctx, r, PAL.paper, { shadow: true, lo: PAL.path[1] });
      fill(ctx, x + 1, y + 1, sh.w - 2, 11, PAL.ui.bad);
      fill(ctx, x + 1, y + 12, sh.w - 2, 1, INK);
      drawText(ctx, '✗', x + 4, y + 3, PAL.paper);
      drawText(ctx, 'EN BLOC', x + sh.w - textWidth('EN BLOC') - 4, y + 3, PAL.paper);
      centredText(ctx, `${sh.pages}`, x + sh.w / 2 - 12, y + 19, INK, { scale: 3 });
      drawText(ctx, 'pages', x + sh.w / 2 + 2, y + 27, INK);
    } else {
      const ours = sh.kind === 'ours';
      if (lifted) {
        fill(ctx, x + 4, y + sh.h + 2, sh.w - 4, 3, PAL.ui.shade);
        fill(ctx, x + sh.w, y + 5, 3, sh.h - 3, PAL.ui.shade);
      }
      panel(ctx, r, ours ? PAL.ui.note : PAL.paper, { shadow: !lifted, lo: ours ? PAL.ui.noteDark : PAL.path[1] });
      const b = band(sh.faction);
      fill(ctx, x + 1, y + 1, sh.w - 2, 10, b.bg);
      fill(ctx, x + 1, y + 11, sh.w - 2, 1, INK);
      // badge: ✗ theirs (red) or ★ ours (green); never colour alone
      panel(ctx, { x: x - 4, y: y - 5, w: 15, h: 15 }, ours ? PAL.ui.good : PAL.ui.bad, { hi: ours ? PAL.flyer[4] : PAL.flyer[3] });
      drawText(ctx, ours ? '★' : '✗', x, y - 1, PAL.paper);
      drawText(ctx, ours ? 'OURS' : `#${sh.num}`, x + sh.w - textWidth(ours ? 'OURS' : `#${sh.num}`) - 3, y + 2, b.fg);
      const lines = wrapText(sh.title, sh.w - 6).slice(0, 2);
      const ty = y + 14 + (lines.length === 1 ? 7 : 1);
      lines.forEach((l, i) => centredText(ctx, l, x + sh.w / 2, ty + i * 11, INK));
      if (sh.kind === 'page') drawText(ctx, 'page', x + 3, y + sh.h - 9, PAL.metal[0]);
    }
    // the next thing to touch always pulses (two colours, never off)
    if (highlight) outlineRect(ctx, { x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }, blink(t, 3) ? PAL.marker[2] : PAL.marker[0], 2);
  }

  function targetLabel(ctx: Ctx, cx: number, y: number, text: string, bg: string, fg: string = INK): void {
    const w = textWidth(text, undefined) * 2 + 8;
    cx = Math.max(w / 2 + 1, Math.min(STAGE_W - w / 2 - 1, cx));
    pixelPanel(ctx, Math.round(cx - w / 2), y, w, 19, bg, PAL.marker[3], null);
    drawText(ctx, text, Math.round(cx - w / 2) + 4, y + 3, fg, { scale: 2 });
  }

  function drawTargets(ctx: Ctx, s: BizcommState, t: number, hot: Method | null, best: Method | null, holding: boolean): void {
    // EAT: your own mouth (the player's head), with a stomach gauge
    const e = TARGETS.eat;
    const ec = centre(e);
    const full = s.stomach >= 3;
    if (holding) outlineRect(ctx, e, hot === 'eat' ? PAL.marker[2] : best === 'eat' && blink(t, 3) ? PAL.you[2] : PAL.you[1], hot === 'eat' ? 2 : 1);
    targetLabel(ctx, ec.x, e.y - 20, full ? 'FULL' : 'EAT', full ? PAL.ui.bad : PAL.you[2], full ? PAL.paper : INK);
    if ((flash.eat ?? 0) > t) centredText(ctx, 'CHOMP', ec.x, e.y + 22, PAL.marker[2], { outline: INK });

    // Decoration only (no rules): your chair and the shredder react when a sheet lands on them.
    const si = TARGETS.sit;
    panel(ctx, { x: si.x + 6, y: si.y + 4, w: si.w - 12, h: 16 }, PAL.unity[0], { hi: PAL.unity[1] });
    panel(ctx, { x: si.x + 2, y: si.y + 18, w: si.w - 4, h: 16 }, PAL.flyer[2], { hi: PAL.liberal[1], lo: PAL.unity[1] });
    fill(ctx, si.x + 6, si.y + 34, 4, 12, PAL.metal[0]);
    fill(ctx, si.x + si.w - 10, si.y + 34, 4, 12, PAL.metal[0]);
    if ((flash.sit ?? 0) > t) panel(ctx, { x: si.x + 8, y: si.y + 15, w: 24, h: 6 }, PAL.paper);
    const sh = TARGETS.shred;
    const jx = (flash.shred ?? 0) > t && blink(t, 10) ? 1 : 0;
    panel(ctx, { x: sh.x + 3 + jx, y: sh.y + 8, w: sh.w - 6, h: sh.h - 10 }, PAL.metal[1], { hi: PAL.metal[2], lo: PAL.metal[0] });
    fill(ctx, sh.x + 8 + jx, sh.y + 6, sh.w - 16, 4, INK);
    for (let i = 0; i < 6; i++) fill(ctx, sh.x + 10 + jx + i * 5, sh.y + 16, 2, sh.h - 22, PAL.metal[0]);
    if ((flash.shred ?? 0) > t) for (let i = 0; i < 5; i++) fill(ctx, sh.x + 10 + i * 6, sh.y + sh.h - 2 + ((i * 3) % 4), 2, 6, PAL.paper);
    void hot;
    void best;
  }

  function drawEye(ctx: Ctx, s: BizcommState, t: number): void {
    // A big readable cue, top right: closed (reading), half (looking up), wide open (watching).
    const look = s.chair === 'look';
    const warn = s.chair === 'warn';
    const bg = look ? PAL.ui.bad : warn ? PAL.marker[1] : PAL.ui.good;
    const x = STAGE_W - 56;
    const y = 26;
    pixelPanel(ctx, x, y, 54, 44, bg, look ? PAL.flyer[3] : warn ? PAL.marker[2] : PAL.flyer[4], null);
    centredText(ctx, 'CHAIR', x + 27, y + 3, look || !warn ? PAL.paper : INK);
    const cx = x + 27;
    const cy = y + 19;
    if (look || (warn && blink(t, 4))) {
      // open eye: white almond, ink pupil
      fill(ctx, cx - 11, cy - 3, 22, 6, INK);
      fill(ctx, cx - 9, cy - 5, 18, 10, INK);
      fill(ctx, cx - 9, cy - 2, 18, 4, PAL.paper);
      fill(ctx, cx - 7, cy - 4, 14, 8, PAL.paper);
      fill(ctx, cx - 3, cy - (warn ? 2 : 4), 6, warn ? 5 : 8, INK);
    } else {
      // closed: a lid line with lashes
      fill(ctx, cx - 10, cy - 1, 20, 2, INK);
      for (let i = 0; i < 4; i++) fill(ctx, cx - 8 + i * 5, cy + 1, 1, 3, INK);
    }
    const word = look ? 'WATCHING' : warn ? 'LOOKS UP' : 'READING';
    pixelPanel(ctx, x + 2, y + 29, 50, 13, PAL.ui.chip, null, null);
    centredText(ctx, word, cx, y + 32, look ? PAL.flyer[0] : warn ? PAL.marker[1] : PAL.flyer[4]);
  }

  function drawCounter(ctx: Ctx, s: BizcommState): void {
    const txt = `${s.stopped}/${s.totalTheirs}`;
    const w = Math.max(textWidth('✗ STOPPED') + 10, textWidth(txt) * 2 + 10);
    panel(ctx, { x: 2, y: 26, w, h: 32 }, PAL.ui.chip, { hi: PAL.ui.chipHi });
    drawText(ctx, '✗ STOPPED', 6, 29, PAL.flyer[0]);
    drawText(ctx, txt, 6, 40, PAL.paper, { scale: 2 });
    if (s.combo >= 2) {
      const c = `x${s.combo} COMBO`;
      pixelPanel(ctx, 2, 60, textWidth(c) + 8, 12, PAL.marker[1], PAL.marker[2], null);
      drawText(ctx, c, 6, 62, INK);
    }
  }

  /** The guide, pinned at the top of the stage for the whole round (owner rule 8a). */
  function drawGuide(ctx: Ctx): void {
    pixelPanel(ctx, 0, 0, STAGE_W, 24, PAL.paper, PAL.path[3], PAL.path[1]);
    // a small picture of the thing to drag: a ✗ sheet
    panel(ctx, { x: 4, y: 4, w: 18, h: 15 }, PAL.paper);
    fill(ctx, 5, 5, 16, 4, PAL.ui.bad);
    fill(ctx, 7, 11, 12, 1, PAL.metal[1]);
    fill(ctx, 7, 14, 9, 1, PAL.metal[1]);
    drawText(ctx, 'Drag ✗ motions off', 26, 3, INK);
    drawText(ctx, 'while the Chair reads.', 26, 13, PAL.ui.accentDark);
  }

  function drawGhost(ctx: Ctx, s: BizcommState, t: number): void {
    // Demo until the first stop, and again after 4 s without one (owner rule 8a).
    if (s.held || s.ptr.down) return;
    if (s.firstStop && s.tick - s.lastStopTick < 4 * STEP_HZ * s.k) return;
    const first = s.sheets.filter((x) => x.kind === 'theirs').sort((a, b) => a.y - b.y)[0];
    if (!first || first.y > 250) return;
    const to = centre(TARGETS.eat);
    // Start beside the sheet (never over its text) and sweep to your mouth.
    const from = { x: first.x - first.w / 2 - 2, y: first.y + 4 };
    const p = Math.min(1, (t % 1.5) / 1.1);
    const x = from.x + (to.x - from.x) * p;
    const y = from.y + (to.y - from.y) * p;
    for (let i = 1; i < 8; i++) {
      const q = i / 8;
      fill(ctx, Math.round(from.x + (to.x - from.x) * q) - 1, Math.round(from.y + (to.y - from.y) * q) - 1, 3, 3, PAL.marker[2]);
    }
    drawSprite(ctx, ICON.hand, Math.round(x) - 20, Math.round(y) - 4, { scale: 2 });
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
      // ---- 3D
      const { k } = fitCamera();
      const look = s.chair === 'look';
      chair.pose = look || caughtUntil > t ? 'argue' : s.chair === 'warn' ? 'idle' : 'notepad';
      mouth(chair, caughtUntil > t ? 'shout' : look ? 'flat' : 'smile');
      chair.root.rotation.y = s.chair === 'read' ? Math.PI * 0.08 : 0;
      chair.update(t, 0);
      chair.head.rotation.x = s.chair === 'read' && caughtUntil <= t ? 0.5 : s.chair === 'warn' ? 0.15 : 0;
      committee.forEach((c) => c.update(t, 0));
      mouth(me, chompUntil > t ? 'o' : look ? 'flat' : 'smile');
      me.update(t, 0);
      host.gl().render(scene, camera);

      // ---- 2D
      const ctx = host.ctx;
      const held = heldSheet(s);
      const holding = !!held && held.kind !== 'ours';
      const zone = held ? dropZone(s.ptr.x, s.ptr.y) : null;
      const hot: Method | null = zone && zone !== 'table' ? resolveMethod(s, zone, held?.kind === 'page').method : null;
      const best: Method | null = holding && resolveMethod(s, 'eat', held?.kind === 'page').method === 'eat' ? 'eat' : null;
      drawTargets(ctx, s, t, hot, best, holding);


      // sheets on the table (held one last, on top)
      const next = s.sheets.filter((x) => !x.held && (x.kind === 'theirs' || x.kind === 'bloc')).sort((a, b) => a.y - b.y)[0];
      for (const sh of s.sheets) {
        if (sh.held) continue;
        const wg = (wiggle.get(sh.id) ?? 0) > t ? (Math.floor(t * 30) % 2 ? 2 : -2) : 0;
        drawSheet(ctx, wg ? { ...sh, x: sh.x + wg } : sh, t, false, !held && sh === next);
      }

      // the Chair: tag, eye cue and speech
      const cp = toStage(chair.anchor, k);
      drawEye(ctx, s, t);
      drawCounter(ctx, s);
      // In the scene, right above the Chair's head: an eye when it looks up, "Order!" when caught.
      if (caughtUntil > t) speechBubble(ctx, 'Order!', cp.x, cp.y + 4, 60, { W: STAGE_W });
      else if (s.chair !== 'read') {
        const ex = cp.x - 12;
        const ey = cp.y - 8;
        pixelPanel(ctx, ex, ey, 24, 14, look ? PAL.ui.bad : PAL.marker[1], null, null);
        fill(ctx, ex + 4, ey + 5, 16, 4, PAL.paper);
        fill(ctx, ex + 6, ey + 3, 12, 8, PAL.paper);
        fill(ctx, ex + 10, ey + 4, 4, 6, INK);
      }

      if (held) {
        drawSheet(ctx, held, t, true, false);
        if (look || s.chair === 'warn') {
          const w = textWidth('Hold it...') + 8;
          pixelPanel(ctx, Math.round(held.x - w / 2), Math.round(held.y + held.h / 2 + 2), w, 12, look ? PAL.ui.bad : PAL.marker[1], null, null);
          drawText(ctx, 'Hold it...', Math.round(held.x - w / 2) + 4, Math.round(held.y + held.h / 2 + 4), look ? PAL.paper : INK);
        } else if (hot) {
          const word = hot === 'eat' ? 'EAT' : 'TEAR';
          const w = textWidth(word) + 8;
          pixelPanel(ctx, Math.round(held.x - w / 2), Math.round(held.y - held.h / 2 - 16), w, 12, PAL.marker[2], null, null);
          drawText(ctx, word, Math.round(held.x - w / 2) + 4, Math.round(held.y - held.h / 2 - 14), INK);
        }
      }
      drawGhost(ctx, s, t);
      drawGuide(ctx);
      if (timeLeftTicks(s) < 10 * STEP_HZ && !s.finished && blink(t, 2)) drawText(ctx, 'LAST CALL', LANE_X - 26, 274, PAL.flyer[0], { outline: INK });
    },

    fx(name, data, s) {
      const x = typeof data?.x === 'number' ? data.x : s.ptr.x;
      const y = typeof data?.y === 'number' ? data.y : s.ptr.y;
      const now = lastT;
      if (name === 'good') {
        const m = data?.method as Method | undefined;
        host.kit.popup(x, y - 6, `+${data?.pts ?? 0}`, 'good');
        if (m) host.kit.popup(x, y + 6, typeof data?.text === 'string' && data.text ? data.text : METHOD_WORD[m], m === 'tear' ? 'info' : 'good');
        if (m === 'eat') {
          chompUntil = now + 0.5;
          flash.eat = now + 0.4;
          tone({ freq: 190, to: 90, dur: 0.07, type: 'square', gain: 0.22 });
          tone({ freq: 170, to: 80, dur: 0.07, type: 'square', gain: 0.22, at: 0.12 });
        } else if (m === 'tear') {
          noise({ dur: 0.22, freq: 3200, q: 0.8, gain: 0.4 });
          host.kit.shake(1);
        } else if (m === 'sit') {
          flash.sit = now + 0.8;
          noise({ dur: 0.22, freq: 3200, q: 0.8, gain: 0.25 });
        } else if (m === 'shred') {
          flash.shred = now + 0.6;
          noise({ dur: 0.5, freq: 520, q: 3, gain: 0.32 });
        }
        host.kit.haptic('light');
      } else if (name === 'bad') {
        host.kit.popup(x, y, typeof data?.text === 'string' ? data.text : 'No!', 'bad');
        host.kit.shake(1);
      } else if (name === 'caught') {
        caughtUntil = now + 1.4;
        host.kit.popup(x, y, 'Caught!', 'bad');
        host.kit.shake(2);
      } else if (name === 'refuse') {
        if (typeof data?.id === 'number') wiggle.set(data.id, now + 0.4);
        host.kit.popup(x, y, "That's ours", 'info');
      } else if (name === 'heard') {
        host.kit.popup(x, y, 'Ours: heard', 'good');
      } else if (name === 'through') {
        host.kit.popup(x, y, typeof data?.text === 'string' ? data.text : 'Got through', 'bad');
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
