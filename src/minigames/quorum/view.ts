/**
 * X2 Quorum Pull view: the Auditorium floor in the 3D retro pipeline (big-head delegates, brick
 * walls, wooden floor, the glowing main doors) with a thin 2D layer on top for the two quorum
 * gauges, the PROXY x5 chips, the target arrow and the ghost-hand demo. Reads state only.
 *
 * Stage <-> world: a fixed "map camera" with the stage's aspect (180 x 288) defines where every
 * stage point sits on the floor (raycast to y = 0). The render camera is the same camera with a
 * view offset that widens it to the whole screen, so the stage always shows the same floor on
 * every device and the 3D bleeds past it on all sides.
 */
import * as THREE from 'three';
import { STAGE_H, STAGE_W, STEP_HZ } from '../../sim/minigame';
import { INK, PAL, centredText, chip, drawSprite, drawText, fill, panel, sprite, textWidth, type Ctx, type MinigameView, type ViewHost } from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, blobShadow, box, col, decalTex, doorMarker, flat, groundPlane, hex, makeCharacter, propId, px, signBoard,
  step, worldTex, rect, type Character,
} from '../../view/render';
import { PUSH_R, ROOM, nextTarget, showDemo, votesIn, type Delegate, type QuorumInput, type QuorumState } from './sim';

// ---------------------------------------------------------------- camera and mapping

const FOV = 38;
const CAM_POS = new THREE.Vector3(0, 19.5, 15.5);
const CAM_LOOK = new THREE.Vector3(0, 0, -1.2);

function makeCam(): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(FOV, STAGE_W / STAGE_H, 0.5, 200);
  c.position.copy(CAM_POS);
  c.lookAt(CAM_LOOK);
  c.updateMatrixWorld(true);
  c.updateProjectionMatrix();
  return c;
}

const ray = new THREE.Raycaster();
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ndc = new THREE.Vector2();
const tmp = new THREE.Vector3();

/** Concatenate indexed geometries with position/normal/uv (boxes and planes). */
function mergeGeometries(geos: readonly THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!geos.length) return null;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const g of geos) {
    const base = pos.length / 3;
    const P = g.getAttribute('position');
    const N = g.getAttribute('normal');
    const U = g.getAttribute('uv');
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      nor.push(N ? N.getX(i) : 0, N ? N.getY(i) : 1, N ? N.getZ(i) : 0);
      uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
    }
    const I = g.getIndex();
    if (I) for (let i = 0; i < I.count; i++) idx.push(base + I.getX(i));
    else for (let i = 0; i < P.count; i++) idx.push(base + i);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

// ---------------------------------------------------------------- 2D sprites

const HAND = [
  '....##.....',
  '...#ww#....',
  '...#ww#....',
  '...#ww###..',
  '...#ww#ww##',
  '.###ww#ww#w#',
  '#ww#wwwwww#w#',
  '#wwwwwwwwwww#',
  '.#wwwwwwwwww#',
  '..#wwwwwwww#.',
  '...#wwwwww#..',
  '...########..',
];
const ARROW_DOWN = ['#########', '#ooooooo#', '.#ooooo#.', '..#ooo#..', '...#o#...', '....#....'];
const ARROW_UP = ['....#....', '...#o#...', '..#ooo#..', '.#ooooo#.', '#ooooooo#', '#########'];

export function createQuorumView(host: ViewHost): MinigameView<QuorumState, QuorumInput> {
  const mapCam = makeCam();
  const cam = makeCam();
  const toWorld = (x: number, y: number, out: THREE.Vector3): THREE.Vector3 => {
    ndc.set((x / STAGE_W) * 2 - 1, -((y / STAGE_H) * 2 - 1));
    ray.setFromCamera(ndc, mapCam);
    if (!ray.ray.intersectPlane(floor, out)) out.set(0, 0, 0);
    return out;
  };
  const toStage = (v: THREE.Vector3): { x: number; y: number } => {
    tmp.copy(v).project(mapCam);
    return { x: Math.round((tmp.x * 0.5 + 0.5) * STAGE_W), y: Math.round((-tmp.y * 0.5 + 0.5) * STAGE_H) };
  };

  // ---------------------------------------------------------------- scene
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(hex(PAL.brick[0]));
  scene.add(new THREE.AmbientLight(0xffffff, 0.7 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.32 * Math.PI);
  sun.position.set(-6, 12, 8);
  scene.add(sun);
  const disposables: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  const wallZ = toWorld(ROOM.doorX, ROOM.wallY, new THREE.Vector3()).z;
  const leftX = toWorld(ROOM.left - 7, 200, new THREE.Vector3()).x;
  const rightX = toWorld(ROOM.right + 7, 200, new THREE.Vector3()).x;
  const doorL = toWorld(ROOM.doorX - ROOM.doorHW, ROOM.wallY, new THREE.Vector3()).x;
  const doorR = toWorld(ROOM.doorX + ROOM.doorHW, ROOM.wallY, new THREE.Vector3()).x;
  const doorW = doorR - doorL;

  // Floor: polished boards; a runner carpet leading to the doors.
  const boards = own(
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.wood[2]);
      for (let y = 0; y < 16; y += 4) rect(g, 0, y + 3, 16, 1, PAL.wood[1]);
      for (const [x, y] of [[5, 0], [13, 4], [2, 8], [9, 12]] as const) rect(g, x, y, 1, 3, PAL.wood[1]);
      for (const [x, y] of [[1, 1], [8, 5], [12, 9], [4, 13]] as const) rect(g, x, y, 3, 1, PAL.wood[3]);
    }),
  );
  scene.add(groundPlane(80, 80, step({ map: boards })));
  const carpetTex = own(
    worldTex(8, 8, (g) => {
      rect(g, 0, 0, 8, 8, PAL.regional[0]);
      px(g, 2, 2, PAL.brick[1]);
      px(g, 6, 6, PAL.brick[1]);
    }),
  );
  const runner = groundPlane(doorW * 0.9, 40, step({ map: carpetTex }), 0.01, { id: 103, prio: OUTLINE.apron });
  runner.position.set((doorL + doorR) / 2, 0.01, wallZ + 20);
  scene.add(runner);

  // Static scenery is built from boxes, then merged per material so it costs a few draw calls.
  const merge = (g: THREE.Group, prio: number): void => {
    g.updateMatrixWorld(true);
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
      m.geometry.dispose();
      const list = byMat.get(m.material) ?? [];
      list.push(geo);
      byMat.set(m.material, list);
    });
    const id = propId();
    for (const [mat, geos] of byMat) {
      const merged = mergeGeometries(geos);
      geos.forEach((x) => x.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      LowResPipeline.mark(mesh, id, prio);
      scene.add(mesh);
    }
  };

  // Walls: brick; the back wall has the main doorway and a band of high windows above.
  const brick = step({ map: TEX.brick() });
  const conc = step({ map: TEX.concrete() });
  const H = 4.2;
  const TALL = 12;
  const walls = new THREE.Group();
  box(doorL - (leftX - 30), TALL, 1, brick, (doorL + leftX - 30) / 2, TALL / 2, wallZ - 0.5, walls);
  box(rightX + 30 - doorR, TALL, 1, brick, (doorR + rightX + 30) / 2, TALL / 2, wallZ - 0.5, walls);
  box(doorW + 0.2, TALL - H + 1.1, 1, brick, (doorL + doorR) / 2, (TALL + H - 1.1) / 2, wallZ - 0.5, walls);
  for (const x of [leftX, rightX]) box(1, H, 60, brick, x + (x < 0 ? -0.5 : 0.5), H / 2, wallZ + 29.5, walls);
  merge(walls, OUTLINE.prop);
  const trim = new THREE.Group();
  box(80, 0.5, 0.3, conc, 0, 5.6, wallZ + 0.1, trim);
  box(80, 0.3, 0.15, conc, 0, 0.15, wallZ + 0.05, trim);
  merge(trim, OUTLINE.prop);
  const glassHi = col(PAL.glass[1]);
  const mullion = col(PAL.concrete[3]);
  const wins = new THREE.Group();
  for (let i = -6; i <= 6; i++) {
    const x = i * 3.2;
    box(2.6, 2.6, 0.25, mullion, x, 7.6, wallZ + 0.05, wins);
    box(2.2, 2.2, 0.3, glassHi, x, 7.6, wallZ + 0.07, wins);
    box(0.12, 2.2, 0.35, mullion, x, 7.6, wallZ + 0.09, wins);
  }
  merge(wins, OUTLINE.prop);
  // Outside, through the doorway: bright path and a gum-green hedge.
  const outside = groundPlane(doorW + 4, 8, step({ map: TEX.path() }), 0.005);
  outside.position.set((doorL + doorR) / 2, 0.005, wallZ - 4.5);
  scene.add(outside);
  const hedge = new THREE.Group();
  box(doorW + 4, 1.4, 0.8, step({ map: TEX.leaf() }), (doorL + doorR) / 2, 0.7, wallZ - 6, hedge);
  merge(hedge, OUTLINE.tree);
  // Doors swung open (glass leaves in concrete frames).
  const glass = col(PAL.glass[2]);
  const doors = new THREE.Group();
  for (const sgn of [-1, 1]) {
    const leaf = new THREE.Group();
    leaf.position.set(sgn < 0 ? doorL : doorR, 0, wallZ - 1);
    box(0.12, 3, doorW / 2 - 0.1, mullion, 0, 1.5, -(doorW / 4), leaf);
    box(0.14, 2.6, doorW / 2 - 0.5, glass, 0, 1.5, -(doorW / 4), leaf);
    leaf.rotation.y = sgn * -0.5;
    doors.add(leaf);
  }
  merge(doors, OUTLINE.prop);
  const sign = signBoard('MAIN DOORS', Math.min(6, doorW + 2.4));
  sign.position.set((doorL + doorR) / 2, H - 0.6, wallZ + 0.05);
  scene.add(sign);
  // An EXIT box sign, green, above the doors.
  const exitTex = own(
    decalTex(24, 9, (g) => {
      rect(g, 0, 0, 24, 9, PAL.ui.good);
      drawText(g, 'EXIT', 2, 1, PAL.paper);
    }),
  );
  const exitDark = col(PAL.ui.goodDark);
  const exitSign = box(1.6, 0.6, 0.3, [exitDark, exitDark, exitDark, exitDark, flat({ map: exitTex }), exitDark], (doorL + doorR) / 2, H + 0.45, wallZ + 0.15);
  scene.add(exitSign);
  LowResPipeline.mark(exitSign, propId(), OUTLINE.prop);
  // Rows of auditorium seats along the side walls (outside the play area).
  const seatM = col(PAL.asphalt[1]);
  const seatBack = col(PAL.asphalt[2]);
  const seats = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    for (const x of [leftX + 0.9, rightX - 0.9]) {
      const z = wallZ + 3 + i * 2.2;
      box(1.1, 0.5, 1.1, seatM, x, 0.4, z, seats);
      box(1.1, 0.9, 0.25, seatBack, x, 0.85, z + 0.5, seats);
    }
  }
  merge(seats, OUTLINE.prop);

  // The door marker on the floor just inside the doorway.
  const marker = doorMarker();
  const mk = toWorld(ROOM.doorX, ROOM.wallY + 14, new THREE.Vector3());
  marker.root.position.set(mk.x, 0, mk.z);
  // Turned round so its chevrons tuck under the wall; the 2D arrows point the way out instead.
  marker.root.rotation.y = Math.PI;
  marker.root.scale.setScalar(Math.min(1.25, doorW / 2.8));
  scene.add(marker.root);

  // ---------------------------------------------------------------- people
  const me: Character = makeCharacter({ kind: host.faction, look: host.look, player: true, tag: null, seed: host.seed });
  scene.add(me.root);
  const ringTex = own(
    decalTex(64, 64, (g) => {
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const d = Math.hypot(x - 31.5, y - 31.5);
          if (d > 29.5 && d < 31.6) px(g, x, y, d < 30.5 ? PAL.you[2] : PAL.you[1]);
          else if (d > 25 && d < 26.2 && Math.floor(Math.atan2(y - 31.5, x - 31.5) * 8) % 2 === 0) px(g, x, y, PAL.you[1]);
        }
      }
    }),
  );
  const ringHotTex = own(
    decalTex(64, 64, (g) => {
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const d = Math.hypot(x - 31.5, y - 31.5);
          if (d > 28.5 && d < 31.6) px(g, x, y, d < 30 ? PAL.marker[3] : PAL.marker[1]);
          else if (d > 25 && d < 26.2) px(g, x, y, PAL.marker[2]);
        }
      }
    }),
  );
  // The ring is drawn over everyone (no depth test), so you can always see your reach.
  const ringGeo = own(new THREE.PlaneGeometry(2, 2));
  const mkRing = (map: THREE.Texture): THREE.Mesh => {
    const m = new THREE.Mesh(ringGeo, own(new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, fog: false, depthTest: false, depthWrite: false })));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.05;
    m.renderOrder = 10;
    m.userData.noMask = true;
    scene.add(m);
    return m;
  };
  const ringCool = mkRing(ringTex);
  const ringHot = mkRing(ringHotTex);
  const meShadow = blobShadow(0.6);
  scene.add(meShadow);

  interface DelView {
    ch: Character;
    mouth: 'flat' | 'o' | 'smile';
    pos: THREE.Vector3;
  }
  let dels: DelView[] = [];
  let builtFor: QuorumState | null = null;
  const buildDelegates = (s: Readonly<QuorumState>): void => {
    for (const d of dels) d.ch.dispose();
    dels = s.dels.map((d) => {
      const ch = makeCharacter({ kind: d.kind, seed: host.seed * 31 + d.id * 7, tag: null, pose: d.proxy ? 'papers' : 'idle', mouth: 'flat' });
      scene.add(ch.root);
      return { ch, mouth: 'flat' as const, pos: new THREE.Vector3() };
    });
    builtFor = s as QuorumState;
  };

  // ---------------------------------------------------------------- 2D bits
  const hand = sprite(HAND, { '#': INK, w: PAL.paper });
  const arrowDown = sprite(ARROW_DOWN, { '#': INK, o: PAL.marker[2] });
  const arrowUp = sprite(ARROW_UP, { '#': INK, o: PAL.marker[2] });
  const arrowYou = sprite(ARROW_DOWN, { '#': INK, o: PAL.you[1] });
  const anchorV = new THREE.Vector3();

  function drawGauge(ctx: Ctx, s: Readonly<QuorumState>): void {
    panel(ctx, { x: 2, y: 2, w: STAGE_W - 4, h: 34 }, PAL.ui.chip, { hi: PAL.ui.chipHi, border: INK });
    // The pinned one-line guide, with a tiny "up and out" arrow as the picture of the target.
    const guide = 'Herd them out the doors';
    const gw = textWidth(guide) + 12;
    const gx = Math.floor((STAGE_W - gw) / 2);
    drawSprite(ctx, arrowUp, gx, 6);
    drawText(ctx, guide, gx + 12, 6, PAL.marker[2]);
    // ROOM [bar with a red half line] n/10
    const n = votesIn(s);
    const total = s.totalVotes;
    const ok = n * 2 >= total;
    const y = 20;
    drawText(ctx, 'ROOM', 8, y + 2, PAL.paper);
    const barX = 38;
    const barW = 96;
    panel(ctx, { x: barX, y, w: barW, h: 11 }, PAL.ui.chip, { border: INK });
    const inner = barW - 4;
    const w = Math.round((inner * n) / total);
    if (w > 0) fill(ctx, barX + 2, y + 2, w, 7, ok ? PAL.marker[1] : PAL.ui.good);
    for (let i = 1; i < total; i++) {
      const xx = barX + 2 + Math.round((inner * i) / total);
      if (xx < barX + 2 + w) fill(ctx, xx, y + 2, 1, 7, ok ? PAL.marker[0] : PAL.ui.goodDark);
    }
    const lx = barX + 2 + Math.round(inner / 2);
    fill(ctx, lx - 1, y - 2, 3, 15, INK);
    fill(ctx, lx, y - 1, 1, 13, PAL.ui.bad);
    drawText(ctx, `${n}/${total}`, barX + barW + 6, y + 2, ok ? PAL.paper : PAL.ui.note);
  }

  return {
    input(e): QuorumInput | null {
      if (e.type === 'stick') return { t: 'stick', x: e.x, y: e.y, on: e.active };
      if (e.type === 'up') return { t: 'stick', x: 0, y: 0, on: false };
      return null;
    },

    render(s, _alpha, t) {
      if (builtFor !== s || dels.length !== s.dels.length) buildDelegates(s);
      const f = host.frame();
      const ui = f.ui.css;
      cam.setViewOffset(STAGE_W * ui, STAGE_H * ui, -f.stage.x * ui, -f.stage.y * ui, f.cssW, f.cssH);
      cam.updateProjectionMatrix();
      const reduce = host.settings.reduceMotion;

      // You.
      toWorld(s.me.x, s.me.y, tmp);
      me.root.position.set(tmp.x, 0, tmp.z);
      me.root.rotation.y = s.me.dir;
      const mySpeed = Math.min(1, Math.hypot(s.me.vx, s.me.vy) / 60);
      me.update(t, mySpeed);
      let holding = 0;
      for (const d of s.dels) if (d.st === 'in' && Math.hypot(d.x - s.me.x, d.y - s.me.y) < PUSH_R) holding++;
      const ring = holding > 0 ? ringHot : ringCool;
      ringHot.visible = holding > 0;
      ringCool.visible = holding === 0;
      ring.position.set(tmp.x, 0.05, tmp.z);
      meShadow.position.set(tmp.x, 0.035, tmp.z);
      const rx = toWorld(s.me.x + PUSH_R, s.me.y, new THREE.Vector3()).x - tmp.x;
      const rz = toWorld(s.me.x, s.me.y + PUSH_R, new THREE.Vector3()).z - tmp.z;
      const pulse = reduce ? 0 : (Math.floor(t * 3) % 2) * 0.03;
      ring.scale.set(rx * (1 + pulse), rz * (1 + pulse), 1);

      // Delegates.
      s.dels.forEach((d: Delegate, i) => {
        const v = dels[i] as DelView;
        const ch = v.ch;
        if (d.st === 'out') {
          const age = (s.tick - d.at) / STEP_HZ;
          if (age > 0.9) {
            ch.root.visible = false;
            return;
          }
          // Walk on out through the doorway.
          toWorld(d.x, ROOM.wallY - 4, v.pos);
          ch.root.visible = true;
          ch.root.position.set(v.pos.x, 0, v.pos.z - age * 4);
          ch.root.rotation.y = Math.PI;
          ch.update(t, 1);
          return;
        }
        ch.root.visible = true;
        toWorld(d.x, d.y, v.pos);
        const sp = Math.hypot(d.vx, d.vy);
        ch.root.position.set(v.pos.x, 0, v.pos.z);
        if (d.calm < 30) ch.root.rotation.y = Math.atan2(ROOM.doorX - d.x, ROOM.wallY - d.y);
        else if (sp > 3) ch.root.rotation.y = Math.atan2(d.vx, d.vy);
        else ch.root.rotation.y = 0;
        ch.update(t, Math.min(1, sp / 30));
        const mouth = d.calm < 20 ? 'o' : 'flat';
        if (mouth !== v.mouth) {
          v.mouth = mouth;
          ch.setMouth(mouth);
        }
      });

      const won = s.phase === 'done' && s.won;
      marker.update(t, won ? 1 : 0);
      host.gl().render(scene, cam);

      // ---------------------------------------------------------------- 2D layer
      const ctx = host.ctx;
      drawGauge(ctx, s);

      // Small badges over heads: "!" when being herded, "x2" on proxy-holders, never overlapping.
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      const target = nextTarget(s);
      const bob = reduce ? 0 : Math.floor(t * 4) % 2;
      // You: a bright YOU tag and arrow, always on top.
      me.anchor.getWorldPosition(anchorV);
      const mp = toStage(anchorV);
      {
        const w = textWidth('YOU') + 8;
        const x = Math.max(2, Math.min(STAGE_W - w - 2, mp.x - (w >> 1)));
        const y = Math.max(58, mp.y - 22 - bob);
        chip(ctx, x, y, 'YOU', { fill: PAL.you[1], hi: PAL.you[2], fg: INK });
        drawSprite(ctx, arrowYou, mp.x - 4, y + 13);
        placed.push({ x, y, w, h: 20 });
      }
      const order = s.dels.map((d, i) => ({ d, v: dels[i] as DelView })).filter((e) => e.d.st === 'in');
      order.sort((a, b) => b.d.y - a.d.y);
      for (const { d, v } of order) {
        const pushed = d.calm < 20;
        if (!d.proxy && !pushed && target !== d) continue;
        v.ch.anchor.getWorldPosition(anchorV);
        const p = toStage(anchorV);
        const label = (d.proxy ? 'x2' : '') + (pushed ? (d.proxy ? ' !' : '!') : '');
        const w = label ? textWidth(label) + 6 : 0;
        const x = Math.max(2, Math.min(STAGE_W - w - 2, p.x - (w >> 1)));
        let y = p.y - 6;
        for (let k = 0; k < 4 && label; k++) {
          const hit = placed.find((q) => x < q.x + q.w + 1 && x + w + 1 > q.x && y < q.y + q.h + 1 && y + 12 > q.y);
          if (!hit) break;
          y = hit.y - 13;
        }
        y = Math.max(58, y);
        if (label) {
          placed.push({ x, y, w, h: 11 });
          panel(ctx, { x, y, w, h: 11 }, pushed ? PAL.marker[2] : PAL.paper, { border: INK });
          drawText(ctx, label, x + 3, y + 2, INK);
        }
        if (target === d && !pushed) drawSprite(ctx, arrowDown, p.x - 9, Math.max(58, (label ? y : p.y) - 13) + bob, { scale: 2 });
      }

      // Combo.
      if (s.combo >= 2 && s.phase === 'play') {
        const txt = `COMBO x${s.combo}`;
        centredText(ctx, txt, STAGE_W / 2, 40, PAL.marker[2], { outline: INK, scale: 2 });
      }

      // Ghost-hand demo: shown until the first useful push, and again after 4 s without one.
      // The ghost stick leans the way to walk: behind the target, then towards the doors.
      if (showDemo(s) && !s.stick.on) {
        const cyc = (t % 1.5) / 1.5;
        const pref = host.settings.leftHand ? 38 : 142;
        const bx = Math.abs(s.me.x - pref) < 44 && s.me.y > 200 ? 180 - pref : pref;
        const by = 244;
        let gx = 0;
        let gy = -1;
        if (target) {
          const tx = ROOM.doorX - target.x;
          const ty = ROOM.wallY - target.y;
          const tl = Math.hypot(tx, ty) || 1;
          const ax = target.x - (tx / tl) * 16 - s.me.x;
          const ay = target.y - (ty / tl) * 16 - s.me.y;
          const al = Math.hypot(ax, ay);
          if (al > 10) {
            gx = ax / al;
            gy = ay / al;
          } else {
            gx = tx / tl;
            gy = ty / tl;
          }
        }
        const reach = Math.round(Math.min(1, cyc * 1.6) * 15);
        const kx = bx + Math.round(gx * reach);
        const ky = by + Math.round(gy * reach);
        ctx.fillStyle = 'rgba(23,18,14,.35)';
        for (let yy = -22; yy <= 22; yy++) for (let xx = -22; xx <= 22; xx++) if (xx * xx + yy * yy <= 22 * 22) ctx.fillRect(bx + xx, by + yy, 1, 1);
        ctx.fillStyle = PAL.paper;
        for (let a = 0; a < 64; a++) {
          const ang = (a / 64) * Math.PI * 2;
          ctx.fillRect(Math.round(bx + Math.cos(ang) * 22), Math.round(by + Math.sin(ang) * 22), 1, 1);
        }
        ctx.fillStyle = PAL.concrete[2];
        for (let yy = -7; yy <= 7; yy++) for (let xx = -7; xx <= 7; xx++) if (xx * xx + yy * yy <= 49) ctx.fillRect(kx + xx, ky + yy, 1, 1);
        drawSprite(ctx, hand, kx - 4, ky + 2);
        const lbl = 'DRAG TO WALK';
        const lw = textWidth(lbl) + 8;
        chip(ctx, Math.max(2, Math.min(STAGE_W - lw - 2, bx - (lw >> 1))), by + 26, lbl, { fill: PAL.ui.chip, fg: PAL.paper });
      }
    },

    fx(name, data) {
      const k = host.kit;
      const dx = ROOM.doorX;
      const dy = ROOM.wallY + 2;
      if (name === 'good' || name === 'score') {
        const proxy = data?.proxy === true;
        k.popup(dx, dy, proxy ? '+2 OUT' : '+1 OUT', 'good');
        k.haptic(proxy ? 'medium' : 'light');
        if (proxy) k.shake(1);
      } else if (name === 'chant') {
        k.popup(dx, dy + 14, 'Chanting outside', 'info');
      } else if (name === 'bad' && data?.back) {
        k.popup(dx, dy + 24, 'Back for air-con', 'bad');
        k.shake(1);
      } else if (name === 'win') {
        k.toast('Inquorate!', 'good');
      }
    },

    dispose() {
      me.dispose();
      for (const d of dels) d.ch.dispose();
      dels = [];
      for (const x of disposables) x.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      scene.clear();
    },
  };
}
