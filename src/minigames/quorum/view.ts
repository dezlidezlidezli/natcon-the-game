/**
 * X2 Quorum Pull view: the Auditorium floor in the 3D retro pipeline (big-head delegates, brick
 * walls, wooden floor, the glowing main doors) with a thin 2D layer on top: the pinned guide
 * line, a short-lived, a small YOU tag, your line's footstep dots, and (only when stuck) one
 * still arrow and the ghost hand. Calm by design (guide section 0a). Reads state only.
 *
 * Stage <-> world: a fixed "map camera" with the stage's aspect (180 x 288) defines where every
 * stage point sits on the floor (raycast to y = 0). The render camera is the same camera with a
 * view offset that widens it to the whole screen, so the stage always shows the same floor on
 * every device and the 3D bleeds past it on all sides.
 */
import * as THREE from 'three';
import { STAGE_H, STAGE_W } from '../../sim/minigame';

/** The YOU tag never rises above this (stage y), so it stays clear of the MAIN DOORS sign. */
const YOU_MIN_Y = 86;
import { INK, PAL, chip, drawSprite, drawText, panel, sprite, textWidth, type Ctx, type MinigameView, type ViewHost } from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, blobShadow, box, col, decalTex, doorMarker, groundPlane, hex, makeCharacter, propId, proud, px, signBoard,
  step, worldTex, rect, type Character,
} from '../../view/render';
import { DOOR_PT, FOLLOW_R, PEEL_TICKS, ROOM, STEWARD_R, STEWARD_WARN, followers, nextTarget, showDemo, type Delegate, type QuorumInput, type QuorumState } from './sim';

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
  const glassHi = proud(PAL.glass[1], 2);
  const mullion = proud(PAL.concrete[3], 1);
  const wins = new THREE.Group();
  for (let i = -6; i <= 6; i++) {
    const x = i * 3.2;
    box(2.6, 2.6, 0.25, mullion, x, 7.6, wallZ + 0.05, wins);
    // each layer at least 0.06 m proud of the one behind (clipping rule 7)
    box(2.2, 2.2, 0.3, glassHi, x, 7.6, wallZ + 0.09, wins);
    box(0.12, 2.2, 0.35, proud(PAL.concrete[3], 3), x, 7.6, wallZ + 0.13, wins);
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
    box(0.24, 2.6, doorW / 2 - 0.5, glass, 0, 1.5, -(doorW / 4), leaf);
    leaf.rotation.y = sgn * -0.5;
    doors.add(leaf);
  }
  merge(doors, OUTLINE.prop);
  const sign = signBoard('MAIN DOORS', Math.min(6, doorW + 2.4));
  sign.position.set((doorL + doorR) / 2, H - 0.6, wallZ + 0.05);
  scene.add(sign);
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
          if (d > 28 && d < 31.6) px(g, x, y, d < 28.9 ? INK : d < 30.5 ? PAL.you[2] : PAL.you[1]);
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
          if (d > 27.5 && d < 31.6) px(g, x, y, d < 28.4 ? INK : d < 30 ? PAL.marker[3] : PAL.marker[1]);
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
  // Door stewards (hi-vis vests) with their zone drawn calmly on the floor (dashed, muted, no pulse).
  const zoneTex = own(
    decalTex(64, 64, (g) => {
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const d = Math.hypot(x - 31.5, y - 31.5);
          const a = Math.atan2(y - 31.5, x - 31.5);
          void a;
          // Hi-vis hazard floor: yellow and ink diagonal stripes inside an ink rim.
          if (d > 29.5 && d < 31.6) px(g, x, y, INK);
          else if (d <= 29.5) px(g, x, y, Math.floor((x + y) / 6) % 2 === 0 ? PAL.marker[2] : INK);
        }
      }
    }),
  );
  const zoneMat = own(new THREE.MeshBasicMaterial({ map: zoneTex, alphaTest: 0.5, fog: false, depthWrite: false }));
  const stewards = [0, 1].map((i) => {
    const ch = makeCharacter({ kind: 'secretariat', seed: host.seed * 13 + i * 5, tag: null, pose: 'idle', mouth: 'flat' });
    scene.add(ch.root);
    const zone = new THREE.Mesh(ringGeo, zoneMat);
    zone.rotation.x = -Math.PI / 2;
    zone.position.y = 0.045;
    zone.renderOrder = 5;
    scene.add(zone);
    return { ch, zone };
  });
  const meShadow = blobShadow(0.6);
  scene.add(meShadow);

  interface DelView {
    ch: Character;
    pos: THREE.Vector3;
  }
  let dels: DelView[] = [];
  let builtFor: QuorumState | null = null;
  const buildDelegates = (s: Readonly<QuorumState>): void => {
    for (const d of dels) d.ch.dispose();
    dels = s.dels.map((d) => {
      const ch = makeCharacter({ kind: d.kind, seed: host.seed * 31 + d.id * 7, tag: null, pose: 'idle', mouth: 'flat' });
      scene.add(ch.root);
      return { ch, pos: new THREE.Vector3() };
    });
    builtFor = s as QuorumState;
  };

  // ---------------------------------------------------------------- 2D bits
  const hand = sprite(HAND, { '#': INK, w: PAL.paper });
  const seatIcon = sprite(['.#######.', '.#ooooo#.', '.#ooooo#.', '.#ooooo#.', '#########', '#ooooooo#', '#########', '.#.....#.', '.#.....#.'], { '#': INK, o: PAL.paper });
  const arrowDown = sprite(ARROW_DOWN, { '#': INK, o: PAL.marker[2] });
  const arrowUp = sprite(ARROW_UP, { '#': INK, o: PAL.marker[2] });
  const anchorV = new THREE.Vector3();
  let now = 0;
  let lastPopup = -9;
  let lastMeX = 90;
  let lastMeY = 140;
  let shownBack = false;

  /** The pinned guide line (the one counter, "n more to go", is the HUD status chip). */
  function drawGauge(ctx: Ctx): void {
    panel(ctx, { x: 2, y: 2, w: STAGE_W - 4, h: 16 }, PAL.ui.chip, { border: INK });
    const guide = 'Lead people out the doors';
    const gw = textWidth(guide) + 12;
    const gx = Math.floor((STAGE_W - gw) / 2);
    drawSprite(ctx, arrowUp, gx, 6);
    drawText(ctx, guide, gx + 12, 6, PAL.paper);
  }

  return {
    input(e): QuorumInput | null {
      if (e.type === 'stick') return { t: 'stick', x: e.x, y: e.y, on: e.active };
      if (e.type === 'up') return { t: 'stick', x: 0, y: 0, on: false };
      return null;
    },

    render(s, _alpha, t) {
      now = t;
      if (builtFor !== s || dels.length !== s.dels.length) {
        buildDelegates(s);
        shownBack = s.returns > 0;
      }
      lastMeX = s.me.x;
      lastMeY = s.me.y;
      const f = host.frame();
      const ui = f.ui.css;
      // The pipeline forces camera.aspect to the screen's; fold the stage aspect into the view
      // offset so the stage still shows exactly the map camera's floor.
      const pipe = host.gl().pipeline;
      const aspect = pipe.W / pipe.H;
      const a0 = STAGE_W / STAGE_H;
      const sw = STAGE_W * ui;
      cam.aspect = aspect;
      cam.setViewOffset((sw * aspect) / a0, STAGE_H * ui, (sw * (aspect - a0)) / (2 * a0) - f.stage.x * ui, -f.stage.y * ui, f.cssW, f.cssH);
      cam.updateProjectionMatrix();

      // You, with your reach ring (gold while someone is following you).
      toWorld(s.me.x, s.me.y, tmp);
      me.root.position.set(tmp.x, 0, tmp.z);
      me.root.rotation.y = s.me.dir;
      const mySpeed = Math.min(1, Math.hypot(s.me.vx, s.me.vy) / 50);
      me.update(mySpeed > 0.05 ? t : 0, mySpeed);
      const leading = followers(s) > 0;
      const ring = leading ? ringHot : ringCool;
      ringHot.visible = leading;
      ringCool.visible = !leading;
      ring.position.set(tmp.x, 0.05, tmp.z);
      meShadow.position.set(tmp.x, 0.035, tmp.z);
      const rx = toWorld(s.me.x + FOLLOW_R, s.me.y, new THREE.Vector3()).x - tmp.x;
      const rz = toWorld(s.me.x, s.me.y + FOLLOW_R, new THREE.Vector3()).z - tmp.z;
      ring.scale.set(rx, rz, 1);

      // Delegates: seated ones sit still; followers walk behind you, facing where they go.
      s.dels.forEach((d: Delegate, i) => {
        const v = dels[i] as DelView;
        const ch = v.ch;
        if (d.st === 'out') {
          ch.root.visible = false;
          return;
        }
        ch.root.visible = true;
        // Never drawn on top of you: a follower right on you is shown nudged to the side.
        let fx = d.x;
        let fy = d.y;
        const od = Math.hypot(fx - s.me.x, fy - s.me.y);
        if (d.st === 'follow' && od < 14) {
          const ux = od > 0.5 ? (fx - s.me.x) / od : 1;
          const uy = od > 0.5 ? (fy - s.me.y) / od : 0;
          fx = s.me.x + ux * 14;
          fy = s.me.y + Math.max(-0.2, uy) * 14;
        }
        toWorld(fx, fy, v.pos);
        ch.root.position.set(v.pos.x, 0, v.pos.z);
        const sp = Math.hypot(d.vx, d.vy);
        if (sp > 3) ch.root.rotation.y = Math.atan2(d.vx, d.vy);
        else if (d.st === 'follow') ch.root.rotation.y = Math.atan2(s.me.x - d.x, s.me.y - d.y);
        else ch.root.rotation.y = 0;
        if (sp > 3) ch.update(t, Math.min(1, sp / 40));
        else ch.update(0, 0);
      });

      s.stewards.forEach((w, i) => {
        const v = stewards[i];
        if (!v) return;
        toWorld(w.x, w.y, tmp);
        v.ch.root.position.set(tmp.x, 0, tmp.z);
        // Facing the line with a raised hand while it is near or in the zone.
        let near: { x: number; y: number } | null = null;
        let nd = STEWARD_R + 18;
        for (const p of [s.me, ...s.dels.filter((d) => d.st === 'follow')]) {
          const dd = Math.hypot(p.x - w.x, p.y - w.y);
          if (dd < nd && followers(s) > 0) (nd = dd), (near = p);
        }
        if (near) {
          v.ch.root.rotation.y = Math.atan2(near.x - w.x, near.y - w.y);
          v.ch.pose = 'wave';
          v.ch.update(t, 0);
        } else {
          v.ch.root.rotation.y = w.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
          v.ch.pose = 'idle';
          v.ch.update(t * 0.6, 0.3);
        }
        v.zone.position.set(tmp.x, 0.045, tmp.z);
        const zx = toWorld(w.x + STEWARD_R, w.y, new THREE.Vector3()).x - tmp.x;
        const zz = toWorld(w.x, w.y + STEWARD_R, new THREE.Vector3()).z - tmp.z;
        v.zone.scale.set(zx, zz, 1);
      });
      // The doors glow while someone is about to walk back in (the telegraph).
      marker.update(t, (s.phase === 'done' && s.won) || s.returnAt >= 0 ? 1 : 0);
      host.gl().render(scene, cam);

      // ---------------------------------------------------------------- 2D layer
      const ctx = host.ctx;
      if (s.phase !== 'play') return;
      drawGauge(ctx);

      // Where the YOU tag goes (drawn last, on top); other small marks keep clear of it.
      me.anchor.getWorldPosition(anchorV);
      const mp = toStage(anchorV);
      const nf = followers(s);
      const youLabel = nf > 0 ? `YOU +${nf}` : 'YOU';
      const yw = textWidth(youLabel) + 8;
      // Always on-screen inside the stage, below the HUD and the guide line.
      const you = { x: Math.max(4, Math.min(STAGE_W - yw - 4, mp.x - (yw >> 1))), y: Math.min(STAGE_H - 16, Math.max(YOU_MIN_Y, mp.y - 16)), w: yw, h: 13 };
      const hitsYou = (x: number, y: number, w: number, h: number): boolean => x < you.x + you.w + 2 && x + w > you.x - 2 && y < you.y + you.h + 2 && y + h > you.y - 2;

      // Your line: one small dot in your colour over each follower's head.
      for (const d of s.dels) {
        if (d.st !== 'follow') continue;
        // Drifting off: the dot blinks slowly (about once a second) before they sit down.
        if (d.peel > 0 && Math.floor((d.peel / PEEL_TICKS) * 6) % 2 === 1) continue;
        dels[d.id]?.ch.anchor.getWorldPosition(anchorV);
        const p = toStage(anchorV);
        const dy = Math.max(YOU_MIN_Y - 6, p.y - 6);
        // In a steward's zone: the last follower's dot turns amber, and a ring shrinks over 1 s.
        const warn = d.slot === nf - 1 ? Math.max(0, ...s.stewards.map((w) => w.warn)) : 0;
        if (warn > 0) {
          const r = Math.round(4 + 10 * (1 - warn / STEWARD_WARN));
          ctx.fillStyle = PAL.marker[2];
          for (let a = 0; a < 48; a++) {
            const ang = (a / 48) * Math.PI * 2;
            ctx.fillRect(Math.round(p.x + Math.cos(ang) * r), Math.round(dy + Math.sin(ang) * r), 1, 1);
          }
        }
        ctx.fillStyle = INK;
        ctx.fillRect(p.x - 3, dy - 2, 6, 5);
        ctx.fillRect(p.x - 2, dy - 3, 4, 7);
        ctx.fillStyle = warn > 0 ? PAL.marker[2] : PAL.you[1];
        ctx.fillRect(p.x - 2, dy - 2, 4, 5);
        ctx.fillRect(p.x - 1, dy - 2, 2, 1);
      }
      // Sent back to a seat (steward or drifting): a small chair icon over them while they walk back.
      for (const d of s.dels) {
        if (d.st !== 'in' || s.tick >= d.cool || Math.hypot(d.hx - d.x, d.hy - d.y) < 2) continue;
        dels[d.id]?.ch.anchor.getWorldPosition(anchorV);
        const p = toStage(anchorV);
        const iy = Math.max(YOU_MIN_Y - 6, p.y - 10);
        if (hitsYou(p.x - 4, iy, 9, 10)) continue;
        drawSprite(ctx, seatIcon, p.x - 4, iy);
      }
      // A returner pausing just inside the doors: a small "?" (walk past to collect them again).
      for (const d of s.dels) {
        if (d.st !== 'back') continue;
        dels[d.id]?.ch.anchor.getWorldPosition(anchorV);
        const p = toStage(anchorV);
        const qw = textWidth('?') + 8;
        // Beside the head (clear of the hint arrow, which sits above heads).
        const qy = Math.max(YOU_MIN_Y - 4, p.y - 8);
        let qx = p.x + 7;
        if (hitsYou(qx, qy, qw, 13)) qx = you.x + you.w + 3 + qw <= STAGE_W - 2 ? you.x + you.w + 3 : you.x - qw - 3;
        chip(ctx, qx, qy, '?', { fill: PAL.paper, fg: INK });
      }

      // The hint (only when stuck): a still arrow over who to fetch, or over the doors.
      const hint = showDemo(s);
      if (hint) {
        const target = nextTarget(s);
        if (target && !leading) {
          dels[target.id]?.ch.anchor.getWorldPosition(anchorV);
          const p = toStage(anchorV);
          drawSprite(ctx, arrowDown, p.x - 9, Math.max(40, p.y - 14), { scale: 2 });
        } else {
          drawSprite(ctx, arrowDown, ROOM.doorX - 9, ROOM.wallY - 12, { scale: 2 });
        }
      }

      // Ghost hand: at the start and when stuck, hidden while a finger is down. It leans the way to go.
      if (hint && !s.stick.on) {
        const cyc = (t % 2) / 2;
        const pref = host.settings.leftHand ? 38 : 142;
        const bx = Math.abs(s.me.x - pref) < 44 && s.me.y > 200 ? 180 - pref : pref;
        const by = 244;
        const target = nextTarget(s);
        const goal = target && !leading ? { x: target.x, y: target.y } : DOOR_PT;
        const gl = Math.hypot(goal.x - s.me.x, goal.y - s.me.y) || 1;
        const reach = Math.round(Math.min(1, cyc * 1.6) * 15);
        const kx = bx + Math.round(((goal.x - s.me.x) / gl) * reach);
        const ky = by + Math.round(((goal.y - s.me.y) / gl) * reach);
        ctx.fillStyle = PAL.paper;
        for (let a = 0; a < 64; a++) {
          const ang = (a / 64) * Math.PI * 2;
          ctx.fillRect(Math.round(bx + Math.cos(ang) * 22), Math.round(by + Math.sin(ang) * 22), 1, 1);
        }
        ctx.fillStyle = PAL.concrete[2];
        for (let yy = -7; yy <= 7; yy++) for (let xx = -7; xx <= 7; xx++) if (xx * xx + yy * yy <= 49) ctx.fillRect(kx + xx, ky + yy, 1, 1);
        drawSprite(ctx, hand, kx - 4, ky + 2);
      }

      // You: the YOU tag (with your line's size) is always shown, drawn last so it is on top,
      // kept below the doors' sign.
      chip(ctx, you.x, you.y, youLabel, { fill: PAL.you[1], hi: PAL.you[2], fg: INK });
    },

    fx(name, data) {
      const k = host.kit;
      // One small popup at a time, beside the doors on the side away from you (clear of the YOU tag).
      const pop = (text: string, tone: 'good' | 'info'): void => {
        if (now - lastPopup < 0.8) return;
        // One floating label near you at a time: the YOU tag wins.
        if (Math.abs(lastMeY - (ROOM.wallY + 14)) < 30 && Math.abs(lastMeX - ROOM.doorX) < 50 && tone === 'good') return;
        lastPopup = now;
        const side = lastMeX < ROOM.doorX ? 1 : -1;
        k.popup(ROOM.doorX + side * 58, ROOM.wallY + 14, text, tone);
      };
      if (name === 'good') {
        pop('+1 OUT', 'good');
        k.haptic('light');
      } else if (name === 'steward') {
        // No text: the chair icon over the two walking back says it.
        k.haptic('light');
        void data;
      } else if (name === 'incoming' && !shownBack) {
        // Once per round: after that the returner's walk and "?" say it.
        shownBack = true;
        lastPopup = -9;
        pop('Some come back.', 'info');
      }
    },

    dispose() {
      me.dispose();
      for (const v of stewards) v.ch.dispose();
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
