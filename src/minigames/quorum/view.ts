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
import {
  CATCH_SHOW, DOOR_PT, FOLLOW_R, NEEDED, PEEL_TICKS, RETURN_MAX, ROOM, STEWARD_COOL, STEWARD_R, followers, nearestFree, nextTarget, returnDial, showDemo, stewardWarn,
  type Delegate, type DelegateKind, type QuorumInput, type QuorumState,
} from './sim';
import { STICK_RADIUS } from '../../view/kit/input';

/** The kit's stick reaches 1 at its full radius (22 UI px, about 44 css px); here this share of that is full speed (about 35 css px). */
const STICK_FULL = 0.78;
/** Where the Chair stands, against the back wall right of the doors (behind the walkable floor). */
const CHAIR_AT = { x: 146, y: 102 };
/** The door dial on the wall left of the doors: fills until the next leaver walks back in. */
const DIAL = { x: 29, y: 70, r: 11 };
/** The "outside" strip under the guide line: one slot per person who must leave. */
const STRIP = { x: 4, y: 20, w: 172, h: 19 };
/** Bubbles keep this far inside the stage edges. */
const EDGE = 8;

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
/** The steward's whistle (shown while they warn and when they send people back). */
const WHISTLE = ['..####.....', '.#oooo#....', '#oo##oo####', '#o#..#ooooo#', '#oo##oo####', '.#oooo#....', '..####.....'];
/** The back arrow on a steward's zone sign (two of your line, sent back to their seats). */
const BACK_ARROW = ['...o.....', '..oro....', '.orrooooo', 'orrrrrrro', '.orrooooo', '..oro....', '...o.....'];
/** The dial's centre: someone walking in (down through the doorway). */
const IN_ICON = ['.ooo.', '.owo.', '.ooo.', 'ooooo', 'o.o.o', '..o..', 'ooooo', '.ooo.', '..o..'];
/** Body colour of a delegate's mini figure in the outside strip. */
const KIND_COL: Record<DelegateKind, string> = {
  unity: PAL.unity[1], left: PAL.left[2], salt: PAL.salt[1], grassroots: PAL.grassroots[1], observer: PAL.observer[1], liberal: PAL.liberal[0], delegate: PAL.metal[2],
};
/** Seconds the steward's "Back inside!" beat stays up after a catch. */
const CATCH_BEAT = 1.6;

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
      rect(g, 0, 0, 8, 8, PAL.rust[0]);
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
  // Floor cushions in rows along the side walls: flat, so nothing you can walk over looks like
  // something you could bump into (the walls are the only blockers; play-test: "stuck on a seat").
  const seatM = col(PAL.asphalt[1]);
  const seatTop = col(PAL.asphalt[2]);
  const seats = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    for (const x of [leftX + 0.9, rightX - 0.9]) {
      const z = wallZ + 3 + i * 2.2;
      box(1.1, 0.12, 1.1, seatM, x, 0.06, z, seats);
      box(0.9, 0.06, 0.9, seatTop, x, 0.15, z, seats);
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
  const capM = col(PAL.vest[1]);
  const stewards = [0, 1].map((i) => {
    // Bigger than a delegate, in a hi-vis vest and cap: plainly not someone to collect.
    const ch = makeCharacter({ kind: 'secretariat', seed: host.seed * 13 + i * 5, tag: null, pose: 'idle', mouth: 'flat', scale: 1.3 });
    const capGroup = new THREE.Group();
    box(0.74, 0.16, 0.7, capM, 0, 0.38, 0, capGroup);
    box(0.58, 0.07, 0.34, capM, 0, 0.32, 0.46, capGroup);
    ch.head.add(capGroup);
    LowResPipeline.mark(capGroup, ch.id, OUTLINE.character);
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
  // A solid disc in your colour under your feet: you are never mistaken for a delegate.
  const discTex = own(
    decalTex(32, 32, (g) => {
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          const d = Math.hypot(x - 15.5, y - 15.5);
          if (d < 15.6) px(g, x, y, d > 13.6 ? INK : d > 11.5 ? PAL.you[2] : PAL.you[1]);
        }
      }
    }),
  );
  const meDisc = new THREE.Mesh(ringGeo, own(new THREE.MeshBasicMaterial({ map: discTex, alphaTest: 0.5, fog: false, depthWrite: false })));
  meDisc.rotation.x = -Math.PI / 2;
  meDisc.renderOrder = 4;
  meDisc.userData.noMask = true;
  scene.add(meDisc);
  // The Chair, against the back wall beside the doors: reacts when the room loses quorum.
  const chair = makeCharacter({ kind: 'guard', seed: host.seed * 17 + 3, tag: { text: 'CHAIR', bg: INK, fg: PAL.paper }, pose: 'papers', mouth: 'flat' });
  {
    const c = toWorld(CHAIR_AT.x, CHAIR_AT.y, new THREE.Vector3());
    chair.root.position.set(c.x, 0, c.z);
  }
  scene.add(chair.root);
  let chairMood: 'calm' | 'shock' = 'calm';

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
  /** The arrow over you (your colour, not the doors' yellow). */
  const arrowYou = sprite(ARROW_DOWN, { '#': INK, o: PAL.you[2] });
  const whistle = sprite(WHISTLE, { '#': INK, o: PAL.vest[1] });
  const backArrow = sprite(BACK_ARROW, { o: INK, r: PAL.ui.bad });
  const inIcon = sprite(IN_ICON, { o: INK, w: PAL.skin[0] });
  const anchorV = new THREE.Vector3();
  let now = 0;
  let lastPopup = -9;
  let lastMeX = 90;
  let lastMeY = 140;

  /**
   * A speech bubble centred on cx with its tail pointing down at (cx, y + 13), kept on the stage and
   * clear of the YOU tag (`avoid`).
   */
  function bubble(ctx: Ctx, text: string, cx: number, y: number, o: { fill?: string; fg?: string; avoid?: { x: number; y: number; w: number; h: number }; icon?: HTMLCanvasElement } = {}): void {
    const iw = o.icon ? o.icon.width + 3 : 0;
    const w = textWidth(text) + 8 + iw;
    // Inside the stage with a margin, below the guide line (and so clear of the HUD row above it).
    const x = Math.max(EDGE, Math.min(STAGE_W - w - EDGE, Math.round(cx - w / 2)));
    const top = 24;
    let by = Math.max(top, Math.min(STAGE_H - 16, y));
    const clash = (r: { x: number; y: number; w: number; h: number } | null, yy: number): boolean => !!r && x < r.x + r.w + 2 && x + w > r.x - 2 && yy < r.y + r.h + 2 && yy + 13 > r.y - 2;
    const a = o.avoid ?? null;
    if (clash(a, by) && a) by = a.y - 16 >= top ? a.y - 16 : a.y + a.h + 3;
    // Off the joystick under your thumb: above it, else below it.
    const st = stickBox();
    if (clash(st, by) && st) {
      const up = st.y - 16;
      by = up >= top && !clash(a, up) ? up : Math.min(STAGE_H - 14, st.y + st.h + 3);
    }
    const fillC = o.fill ?? PAL.paper;
    panel(ctx, { x, y: by, w, h: 13 }, fillC, { border: INK });
    if (o.icon) drawSprite(ctx, o.icon, x + 4, by + 3);
    drawText(ctx, text, x + 4 + iw, by + 3, o.fg ?? INK);
    // Tail towards the speaker (only when the bubble sits above them).
    const tx = Math.max(x + 3, Math.min(x + w - 6, Math.round(cx) - 2));
    if (by <= y) {
      ctx.fillStyle = INK;
      ctx.fillRect(tx, by + 13, 5, 1);
      ctx.fillRect(tx + 1, by + 14, 3, 1);
      ctx.fillRect(tx + 2, by + 15, 1, 1);
      ctx.fillStyle = fillC;
      ctx.fillRect(tx + 1, by + 12, 3, 1);
      ctx.fillRect(tx + 2, by + 13, 1, 1);
    }
  }
  /** The active joystick's ring in stage px (null when no finger is down). */
  let stickRect: { x: number; y: number; w: number; h: number } | null = null;
  const stickBox = (): typeof stickRect => stickRect;
  /** A hint line in a dark band low on the stage. */
  function hintLine(ctx: Ctx, text: string, y0: number): void {
    const w = textWidth(text) + 10;
    const x = Math.floor((STAGE_W - w) / 2);
    // Never under the thumb: above the active joystick, else below it.
    let y = y0;
    const st = stickRect;
    if (st && x < st.x + st.w && x + w > st.x && y < st.y + st.h && y + 14 > st.y) y = st.y - 16 >= 24 ? st.y - 16 : Math.min(STAGE_H - 15, st.y + st.h + 2);
    panel(ctx, { x, y, w, h: 14 }, PAL.ui.chip, { border: INK });
    drawText(ctx, text, x + 5, y + 4, PAL.paper);
  }

  /** The pinned guide line (the one counter, "n more to go", is the HUD status chip). */
  function drawGauge(ctx: Ctx, s: Readonly<QuorumState>, t: number): void {
    panel(ctx, { x: 2, y: 2, w: STAGE_W - 4, h: 16 }, PAL.ui.chip, { border: INK });
    const guide = `Get ${NEEDED} out the doors`;
    const gw = 12 + textWidth(guide);
    const gx = Math.floor((STAGE_W - gw) / 2);
    drawSprite(ctx, arrowUp, gx, 6);
    drawText(ctx, guide, gx + 12, 6, PAL.paper);
    drawStrip(ctx, s, t);
  }

  /** A tiny delegate (head and body in their colours) for the outside strip. */
  function mini(ctx: Ctx, x: number, y: number, body: string, hair: string): void {
    ctx.fillStyle = INK;
    ctx.fillRect(x + 2, y, 7, 6);
    ctx.fillRect(x + 1, y + 6, 9, 7);
    ctx.fillStyle = PAL.skin[0];
    ctx.fillRect(x + 3, y + 1, 5, 4);
    ctx.fillStyle = hair;
    ctx.fillRect(x + 3, y + 1, 5, 2);
    ctx.fillStyle = body;
    ctx.fillRect(x + 2, y + 7, 7, 5);
  }

  /**
   * Outside the doors: one slot per person who must leave, filled with whoever is out (in the
   * order they left). The next one the door dial will send back in is ringed in the dial's amber.
   */
  function drawStrip(ctx: Ctx, s: Readonly<QuorumState>, t: number): void {
    panel(ctx, STRIP, PAL.ui.chip, { border: INK });
    const label = 'Outside';
    drawText(ctx, label, STRIP.x + 5, STRIP.y + 6, PAL.paper);
    const out = s.dels.filter((d) => d.st === 'out' || d.st === 'leaving').sort((a, b) => (a.st === b.st ? a.at - b.at : a.st === 'out' ? -1 : 1));
    const dial = returnDial(s);
    const x0 = STRIP.x + 9 + textWidth(label);
    const SW = Math.floor((STRIP.x + STRIP.w - 3 - x0) / NEEDED);
    const flash = s.phase === 'won' && Math.floor(t * 6) % 2 === 0;
    for (let i = 0; i < NEEDED; i++) {
      const x = x0 + i * SW;
      const y = STRIP.y + 3;
      const d = out[i];
      // an empty slot: a dim doorway-shaped hole
      ctx.fillStyle = flash ? PAL.marker[1] : PAL.asphalt[0];
      ctx.fillRect(x, y, SW - 2, 14);
      if (!d) continue;
      // the one the dial sends back next (the oldest who is fully outside)
      const next = i === 0 && d.st === 'out' && dial.left > 0 && s.phase === 'play';
      if (next && (!dial.tell || Math.floor(t * 4) % 2 === 0)) {
        ctx.fillStyle = PAL.marker[1];
        ctx.fillRect(x - 1, y - 1, SW, 16);
        ctx.fillStyle = PAL.asphalt[0];
        ctx.fillRect(x, y, SW - 2, 14);
      }
      mini(ctx, x + Math.floor((SW - 2 - 11) / 2), y + 1, KIND_COL[d.kind], PAL.hair[(d.id * 3) % 4] as string);
    }
  }

  /**
   * The door dial (on the wall beside the doors): an amber wedge fills until the moment the oldest
   * leaver walks back in; when full, in they come. Grey while nobody is outside (nobody to come
   * back), and three pips under it for the returns still possible. Gone once all three are used.
   */
  function drawDial(ctx: Ctx, s: Readonly<QuorumState>, t: number): void {
    const d = returnDial(s);
    if (d.left <= 0) return;
    const { x: cx, y: cy, r } = DIAL;
    const blink = d.tell && Math.floor(t * 5) % 2 === 0;
    const wedge = d.armed ? (blink ? PAL.paper : PAL.marker[1]) : PAL.metal[1];
    const a1 = -Math.PI / 2 + d.fill * Math.PI * 2;
    for (let yy = -r - 1; yy <= r + 1; yy++) {
      for (let xx = -r - 1; xx <= r + 1; xx++) {
        const dd = Math.hypot(xx, yy);
        if (dd > r + 1.2) continue;
        let c: string = INK;
        if (dd <= r - 0.6) {
          let a = Math.atan2(yy, xx);
          if (a < -Math.PI / 2) a += Math.PI * 2;
          c = a <= a1 && d.fill > 0 ? wedge : PAL.asphalt[1];
        }
        ctx.fillStyle = c;
        ctx.fillRect(cx + xx, cy + yy, 1, 1);
      }
    }
    drawSprite(ctx, inIcon, cx - 2, cy - 4);
    // returns still possible: lit pips; used ones go dark
    for (let i = 0; i < RETURN_MAX; i++) {
      const px0 = cx - 10 + i * 7;
      ctx.fillStyle = INK;
      ctx.fillRect(px0, cy + r + 3, 6, 6);
      ctx.fillStyle = i < d.left ? PAL.marker[1] : PAL.asphalt[0];
      ctx.fillRect(px0 + 1, cy + r + 4, 4, 4);
    }
  }

  /** Before the player first moves: dim everything but a circle round you. */
  function spotlight(ctx: Ctx, x: number, y: number, r: number): void {
    ctx.fillStyle = 'rgba(20,12,8,0.55)';
    for (let yy = 0; yy < STAGE_H; yy++) {
      const dy = yy - y;
      const half = Math.abs(dy) < r ? Math.floor(Math.sqrt(r * r - dy * dy)) : -1;
      if (half < 0) ctx.fillRect(0, yy, STAGE_W, 1);
      else {
        ctx.fillRect(0, yy, Math.max(0, x - half), 1);
        ctx.fillRect(x + half, yy, Math.max(0, STAGE_W - x - half), 1);
      }
    }
  }

  return {
    input(e): QuorumInput | null {
      if (e.type === 'stick') {
        // Full speed at a short drag (about 35 css px), so small thumb moves still walk briskly.
        const m = Math.hypot(e.x, e.y);
        const k = m > 0 ? Math.min(1, m / STICK_FULL) / m : 0;
        return { t: 'stick', x: e.x * k, y: e.y * k, on: e.active };
      }
      if (e.type === 'up') return { t: 'stick', x: 0, y: 0, on: false };
      return null;
    },

    render(s, _alpha, t) {
      now = t;
      if (builtFor !== s || dels.length !== s.dels.length) {
        buildDelegates(s);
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
      meDisc.position.set(tmp.x, 0.04, tmp.z);
      const rx = toWorld(s.me.x + FOLLOW_R, s.me.y, new THREE.Vector3()).x - tmp.x;
      const rz = toWorld(s.me.x, s.me.y + FOLLOW_R, new THREE.Vector3()).z - tmp.z;
      ring.scale.set(rx, rz, 1);
      meDisc.scale.set(rx * 0.56, rz * 0.56, 1);
      // The Chair: papers in hand; on the win, both arms up and mouth open.
      const mood = s.won ? 'shock' : 'calm';
      if (mood !== chairMood) {
        chairMood = mood;
        chair.pose = mood === 'shock' ? 'cheer' : 'papers';
        chair.setMouth(mood === 'shock' ? 'o' : 'flat');
      }
      chair.root.rotation.y = 0;
      chair.update(mood === 'shock' ? t * 3 : t * 0.5, 0);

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
          let ux = od > 0.5 ? (fx - s.me.x) / od : 1;
          const uy = od > 0.5 ? (fy - s.me.y) / od : 0;
          // nudged towards the middle of the room, never past a wall (off the screen edge)
          if (s.me.x + ux * 14 > ROOM.right || s.me.x + ux * 14 < ROOM.left) ux = -ux;
          fx = Math.max(ROOM.left, Math.min(ROOM.right, s.me.x + ux * 14));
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
      marker.update(t, s.won || s.returnAt >= 0 ? 1 : 0);
      host.gl().render(scene, cam);

      // ---------------------------------------------------------------- 2D layer
      const ctx = host.ctx;
      if (s.phase === 'done') return;
      // Who you are: through the 3-2-1 and until you first move, a spotlight on you.
      if (s.phase === 'play' && (s.tick === 0 || (!s.started && s.tick < 2 * 60))) {
        const c = toStage(me.root.getWorldPosition(anchorV));
        spotlight(ctx, c.x, c.y - 12, 30);
      }
      drawGauge(ctx, s, t);
      if (s.phase === 'won') {
        // The beat: the counter is full, a banner says it, and the Chair reacts.
        const label = 'QUORUM BROKEN';
        const bw = textWidth(label) * 2 + 16;
        const bx = Math.floor((STAGE_W - bw) / 2);
        panel(ctx, { x: bx, y: 150, w: bw, h: 26 }, PAL.marker[1], { border: INK });
        drawText(ctx, label, bx + 8, 156, INK, { scale: 2 });
        chair.anchor.getWorldPosition(anchorV);
        const cp = toStage(anchorV);
        bubble(ctx, 'Inquorate! Adjourned.', cp.x, cp.y - 30);
        return;
      }
      // The active joystick (UI px -> stage px), so bubbles keep off it.
      stickRect = host.stick.active ? { x: host.stick.cx - f.stage.x - STICK_RADIUS - 6, y: host.stick.cy - f.stage.y - STICK_RADIUS - 6, w: (STICK_RADIUS + 6) * 2, h: (STICK_RADIUS + 6) * 2 } : null;
      // The 3-2-1: nothing to read yet, just who you are (a bobbing arrow and YOU over your head).
      const countdown = s.tick === 0;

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
        // In a steward's zone: the last two followers' dots turn amber, and a ring shrinks over them.
        const warn = d.slot >= nf - 2 ? Math.max(0, ...s.stewards.map((w) => w.warn)) : 0;
        if (warn > 0) {
          const r = Math.round(4 + 10 * (1 - warn / stewardWarn(s)));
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
      const bob = Math.floor(t * 3) % 2;
      // Someone is about to walk back in (the doors glow): an arrow pointing in through the doorway.
      const walkingIn = s.dels.some((d) => d.st === 'back' && d.pause === 0);
      const everCollected = s.exits > 0 || leading || s.stewardLost + s.drifted > 0;
      const teach = countdown ? null : !s.started ? 'walk' : !everCollected ? 'collect' : null;
      const hint = !countdown && (teach !== null || showDemo(s));
      // The doors are always marked while you lead a line, when stuck, and while someone walks back
      // in (drawn first, so the bubbles sit on top of it).
      if (s.returnAt >= 0 || walkingIn || leading || (hint && teach === null)) drawSprite(ctx, arrowDown, ROOM.doorX - 9, ROOM.wallY - 15 + bob * 2, { scale: 2 });
      // The door dial: the real rule (a timer), always in view while a return can still happen.
      drawDial(ctx, s, t);
      // The first time it fills: one line that says what the dial means.
      if (s.returnAt >= 0 && s.returns === 0) bubble(ctx, 'Dial full: one walks back in', DIAL.x + 40, DIAL.y - 26, { fill: PAL.marker[2], avoid: you });
      // A returner pauses just inside, unsure (walk past to collect them again).
      for (const d of s.dels) {
        if (d.st !== 'back') continue;
        dels[d.id]?.ch.anchor.getWorldPosition(anchorV);
        const p = toStage(anchorV);
        bubble(ctx, '?', p.x, Math.max(YOU_MIN_Y - 4, p.y - 18), { avoid: you });
      }

      // Stewards: while your line is close they warn ("Keep clear!"), while it is in their zone the
      // whistle blows, and a catch gets a clear beat: "Back inside!" (the two walk back to their seats).
      s.stewards.forEach((w, i) => {
        const v = stewards[i];
        if (!v) return;
        v.ch.anchor.getWorldPosition(anchorV);
        const p = toStage(anchorV);
        // The zone's sign on the floor beside it, from the start: two of your line, sent back.
        const SG = { w: 36, h: 17 };
        const zx = Math.round(w.x + (w.x > ROOM.doorX ? -STEWARD_R - SG.w - 2 : STEWARD_R + 2));
        const zy = Math.round(w.y - 10);
        if (!hitsYou(zx, zy, SG.w, SG.h)) {
          panel(ctx, { x: zx, y: zy, w: SG.w, h: SG.h }, PAL.vest[2], { border: INK });
          mini(ctx, zx + 2, zy + 2, PAL.you[1], PAL.hair[1]);
          mini(ctx, zx + 11, zy + 2, PAL.you[1], PAL.hair[2]);
          drawSprite(ctx, backArrow, zx + 25, zy + 5);
        }
        const since = (s.tick - (w.cool - STEWARD_COOL)) / 60;
        if (w.cool > s.tick && since < CATCH_BEAT) {
          bubble(ctx, 'Back inside!', p.x, p.y - 16, { fill: PAL.vest[1], icon: whistle, avoid: you });
          return;
        }
        if (w.warn > 0) {
          // The warning ring shrinks over the steward as the catch closes in.
          const k = w.warn / stewardWarn(s);
          bubble(ctx, s.caught === 0 ? 'Hey! Not past me!' : 'Hey!', p.x, p.y - 16, { fill: PAL.vest[1], icon: whistle, avoid: you });
          const r = Math.round(6 + 12 * (1 - k));
          ctx.fillStyle = PAL.marker[0];
          const sp = toStage(v.ch.root.getWorldPosition(anchorV));
          for (let a = 0; a < 64; a++) {
            const ang = (a / 64) * Math.PI * 2;
            ctx.fillRect(Math.round(sp.x + Math.cos(ang) * r), Math.round(sp.y - 4 + Math.sin(ang) * r * 0.6), 1, 1);
          }
          return;
        }
        // Before the first catch of the round: a calm label while your line comes near.
        if (s.caught === 0 && leading && w.cool <= s.tick) {
          const near = [s.me, ...s.dels.filter((d) => d.st === 'follow')].some((q) => Math.hypot(q.x - w.x, q.y - w.y) < STEWARD_R + 24);
          if (near) bubble(ctx, 'Steward: keep clear', p.x, p.y - 16, { fill: PAL.vest[1], avoid: you });
        }
      });

      // Teaching, centred low: how to walk (until you first move), then how to collect (until your
      // first pickup), with an arrow over who to fetch. Later, only when stuck (5 s, no progress).
      if (hint) {
        const target = teach === 'collect' ? nearestFree(s) : nextTarget(s);
        if (target && !leading) {
          dels[target.id]?.ch.anchor.getWorldPosition(anchorV);
          const p = toStage(anchorV);
          drawSprite(ctx, arrowDown, p.x - 9, Math.max(40, p.y - 14) - bob * 2, { scale: 2 });
        }
      }

      // Ghost hand, centred low: at the start and when stuck, hidden while a finger is down. It leans the way to go.
      if (hint && !s.stick.on && teach !== 'collect') {
        const cyc = (t % 2) / 2;
        const bx = 90;
        const by = 226;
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
      if (teach === 'walk') hintLine(ctx, 'Drag anywhere to walk', 256);
      // Above the thumb (a finger is down by now, and its stick would cover a lower line).
      else if (teach === 'collect') hintLine(ctx, 'Walk into delegates to collect them', 232);

      // A steward just sent the tail of your line back: "-2" by your tag, and on the first catch
      // a line that says the rule.
      const sinceCatch = s.tick - s.lastCatch;
      if (sinceCatch >= 0 && sinceCatch < CATCH_SHOW && s.lastCatchN > 0) {
        const lost = `-${s.lastCatchN}`;
        const ly = you.y - 2 - Math.min(8, Math.floor(sinceCatch / 8));
        const lx = you.x + you.w + 3 + textWidth(lost) <= STAGE_W - 2 ? you.x + you.w + 3 : you.x - textWidth(lost) - 3;
        drawText(ctx, lost, lx, ly, PAL.ui.bad, { outline: INK });
        // Low on the stage, or high (under the guide line) when you are down there.
        if (s.caught === 1) hintLine(ctx, 'Stewards send your tail back', you.y > 170 ? 26 : 232);
      }

      // You: the YOU tag (with your line's size) is always shown, drawn last so it is on top,
      // kept below the doors' sign. Through the 3-2-1 and until you first move, a bobbing arrow
      // points down at you as well.
      if (countdown || (!s.started && s.tick < 2 * 60)) {
        const b = Math.floor(t * 4) % 2;
        drawSprite(ctx, arrowYou, you.x + (you.w >> 1) - 9, Math.max(22, you.y - 15 - b * 3), { scale: 2 });
      }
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
      }
    },

    dispose() {
      me.dispose();
      chair.dispose();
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
