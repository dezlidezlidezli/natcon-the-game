/**
 * Builds the miniature Mt Helen scene from src/data/hub.ts: ground, lakes, hedge and bush edge,
 * buildings with sliding doors, props, door markers and Lanyard Kit pickups. Returns handles the
 * hub animates (doors, markers, faders, 2D sign anchors). Draw calls are kept low by merging
 * static scenery (lines, fences, bush) and by frustum culling of small props.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  AUDITORIUM_SCREEN_AT, BANK_Y, BOUNDS, BRIDGE, BUILDINGS, CHANNEL_Y, DOORS, DUCK, GROUND_RECTS, GROUND_Y, HEDGE_T, KERB_Y, LAKES, LINE_Y,
  PADDOCK, PORCH_POST_X, PORCH_POST_Z, PROPS, RAIL_Z0, RAIL_Z1, TOWER_LEGS, WATER_Y, channelWater, kerbStrips, laneLines, lawnPathStrips, paddockFence,
  type BuildingDef, type DoorDef, type PropDef,
} from '../data/hub';
import type { MinigameId } from '../sim/ids';
import { INK, PAL, hex } from '../view/render/palette';
import { LowResPipeline, OUTLINE } from '../view/render/pipeline';
import { TEX, GROUND, bench, blobShadow as baseShadow, doorMarker, noticeboard, propId, type DoorMarker } from '../view/render/props';
import { col, flat, proud, step } from '../view/render/materials';
import { boxWorldUV, decalTex, px, rect, worldTex } from '../view/render/textures';
import { FadeBoxes, bakeLocal, bakeStatic } from './bake';
import { DOOR_LOOK } from './doorlook';

export interface DoorHandle {
  def: DoorDef;
  marker: DoorMarker;
  /** 0 closed .. 1 open. */
  setOpen(k: number): void;
  /** Tag anchor on the door's name board. */
  tagAnchor: THREE.Object3D;
  /**
   * Beacon, board and padlock look: open (unplayed), played, or soon (closed, grey). Only the
   * guide target is bright, and only it pulses (slowly, never with reduce-motion).
   */
  setState(state: DoorState, t: number, target: boolean, still: boolean): void;
  /** Show or hide the tall beacon (hidden for doors behind the player, near the camera). */
  setBeacon(on: boolean): void;
}

export type DoorState = 'open' | 'played' | 'soon';

export interface Fader {
  /** World AABB of the occluding volume. */
  x0: number;
  x1: number;
  y1: number;
  z0: number;
  z1: number;
  set(faded: boolean, dt?: number): void;
  faded: boolean;
}

export interface SignLabel {
  anchor: THREE.Object3D;
  text: string;
  /** 'building' = wood board with marker letters; 'post' = small paper sign. */
  style: 'building' | 'post';
}

export interface KitPickup {
  id: string;
  root: THREE.Group;
  x: number;
  z: number;
}

export interface World {
  scene: THREE.Scene;
  doors: Map<MinigameId, DoorHandle>;
  faders: Fader[];
  /** The shared fade boxes (the pipeline's outline mask leaves faded regions out). */
  fade: FadeBoxes;
  signs: SignLabel[];
  addKit(id: string, x: number, z: number): KitPickup;
  update(t: number): void;
  dispose(): void;
}

// ------------------------------------------------------------------ textures (lazy, shared)

const lazy = <T>(f: () => T): (() => T) => {
  let v: T | undefined;
  return () => (v ??= f());
};

const TX = {
  tanBrick: lazy(() =>
    worldTex(16, 12, (g) => {
      rect(g, 0, 0, 16, 12, PAL.concrete[0]);
      for (let row = 0; row < 4; row++) {
        const off = row % 2 ? 2 : 0;
        for (let b = -1; b < 4; b++) {
          const x0 = b * 4 + off;
          const c = [PAL.roof[1], PAL.roof[0], PAL.roof[1], PAL.concrete[1]][(row + b + 4) % 4] as string;
          for (let x = 0; x < 3; x++) if (x0 + x >= 0 && x0 + x < 16) rect(g, x0 + x, row * 3, 1, 2, c);
        }
      }
    }),
  ),
  lawn: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.leaf[3]);
      for (const [x, y] of [[2, 3], [9, 1], [5, 9], [12, 12], [1, 13], [14, 6]] as const) {
        px(g, x, y, PAL.leaf[2]);
        px(g, x, y + 1, PAL.leaf[2]);
      }
      px(g, 7, 5, PAL.grass[3]);
      px(g, 11, 9, PAL.grass[3]);
    }),
  ),
  paddock: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.grass[1]);
      for (const [x, y] of [[1, 2], [6, 5], [11, 1], [3, 11], [13, 9], [8, 13]] as const) {
        px(g, x, y, PAL.grass[3]);
        px(g, x, y + 1, PAL.grass[2]);
        px(g, x + 1, y + 1, PAL.grass[0]);
      }
    }),
  ),
  white: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.path[3]);
      for (let x = 0; x < 16; x += 4) rect(g, x, 0, 1, 16, PAL.path[1]);
    }),
  ),
  hedge: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.leafDark[2]);
      for (const [x, y] of [[1, 1], [7, 3], [12, 2], [3, 8], [10, 9], [5, 13], [13, 13]] as const) {
        rect(g, x, y, 2, 2, PAL.leafDark[1]);
        px(g, x + 1, y - 1 < 0 ? 0 : y - 1, PAL.leaf[1]);
      }
    }),
  ),
  ring: lazy(() =>
    decalTex(16, 16, (g) => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x - 7.5, y - 7.5);
        if (d > 5.6 && d < 7.6) px(g, x, y, d < 6.6 ? PAL.marker[3] : PAL.marker[1]);
      }
    }),
  ),
};

// ------------------------------------------------------------------ helpers

const ground = (mat: THREE.Material, x0: number, z0: number, x1: number, z1: number, y: number, tag?: { id: number; prio: number }): THREE.Mesh => {
  const w = x1 - x0;
  const d = z1 - z0;
  const geo = new THREE.PlaneGeometry(w, d, Math.max(1, Math.ceil(w / 12)), Math.max(1, Math.ceil(d / 12)));
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) + x0 + w / 2, pos.getY(i) - (z0 + d / 2));
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x0 + w / 2, y, z0 + d / 2);
  if (tag) LowResPipeline.mark(m, tag.id, tag.prio);
  else m.userData.noMask = true;
  return m;
};

function ellipseMesh(cx: number, cz: number, rx: number, rz: number, mat: THREE.Material, y: number): THREE.Mesh {
  const geo = new THREE.CircleGeometry(1, 28);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * rx;
    const yy = pos.getY(i) * rz;
    pos.setXY(i, x, yy);
    uv.setXY(i, x + cx, yy - cz);
  }
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(cx, y, cz);
  return m;
}

/** Bake a list of positioned geometries into one mesh (one draw call). */
function merged(parts: THREE.BufferGeometry[], mat: THREE.Material | THREE.Material[], useGroups = false): THREE.Mesh {
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)), useGroups) ?? new THREE.BufferGeometry();
  for (const p of parts) p.dispose();
  return new THREE.Mesh(g, mat);
}

const boxGeo = (w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, worldUv = false): THREE.BufferGeometry => {
  const g = new THREE.BoxGeometry(w, h, d);
  if (worldUv) boxWorldUV(g, w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
};

function addBox(parent: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x: number, y: number, z: number): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mats = Array.isArray(m) ? m : [m];
  if (mats.some((mm) => (mm as THREE.MeshToonMaterial).map?.wrapS === THREE.RepeatWrapping)) boxWorldUV(geo, w, h, d);
  const b = new THREE.Mesh(geo, m);
  b.position.set(x, y, z);
  parent.add(b);
  return b;
}

/** A fader: switches a world-space fade box (see bake.ts) with hysteresis. */
function makeFader(fade: FadeBoxes, box: { x0: number; x1: number; y1: number; z0: number; z1: number }): Fader {
  let streak = 0;
  const f: Fader = {
    ...box,
    faded: false,
    set(on, dt = 1 / 60) {
      // hysteresis in GAME time (frames were not enough: at 120 Hz or in slow motion a building on
      // the edge of the test faded and came back over and over, a whole facade of windows
      // blinking): fade after 0.07 s of agreeing, restore after 0.35 s (play-test: 0.7 s left
      // pale ghosts lingering after the player had walked on)
      if (on === f.faded) {
        streak = 0;
        return;
      }
      streak += Math.max(0, Math.min(0.1, dt));
      if (streak < (on ? 0.07 : 0.35)) return;
      streak = 0;
      if (fade.set(f, on, box)) f.faded = on;
    },
  };
  return f;
}

// ------------------------------------------------------------------ trees

function tree(seed: number, scale: number, out: Fader[] | null): THREE.Group {
  const g = new THREE.Group();
  let s = seed * 7919 + 13;
  const r = (): number => {
    s = (s * 16807) % 2147483647;
    return (s % 10000) / 10000;
  };
  const bark = step({ map: TEX.bark() });
  const leaf = step({ map: TEX.leaf() });
  const leafDark = step({ map: TEX.leafDark() });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.3, 4.2, 5), bark);
  trunk.position.y = 2.1;
  g.add(trunk);
  const parts: THREE.BufferGeometry[] = [];
  const darks: THREE.BufferGeometry[] = [];
  const n = 4 + ((r() * 2) | 0);
  for (let i = 0; i < n; i++) {
    const geo = new THREE.IcosahedronGeometry(1.0 + r() * 0.6, 0);
    geo.scale(1, 0.62, 1);
    geo.rotateY(r() * 3);
    const a = r() * Math.PI * 2;
    const d = r() * 1.3;
    geo.translate(Math.cos(a) * d, 4.6 + r() * 1.5, Math.sin(a) * d * 0.8);
    (r() < 0.3 ? darks : parts).push(geo);
  }
  const crown = merged([...parts, ...darks], [leaf, leafDark], true);
  // groups: first `parts.length` pieces leaf, rest dark
  const geo = crown.geometry;
  const per = geo.groups.length ? (geo.groups[0] as THREE.GeometryGroup).count : 0;
  geo.clearGroups();
  geo.addGroup(0, per * parts.length, 0);
  geo.addGroup(per * parts.length, per * darks.length, 1);
  g.add(crown);
  for (const sx of [-1, 1]) {
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 1.8, 4), bark);
    br.position.set(sx * 0.5, 4.3, 0);
    br.rotation.z = -sx * 0.6;
    g.add(br);
  }
  g.scale.setScalar(scale);
  LowResPipeline.mark(g, propId(), OUTLINE.tree);
  g.add(blobShadow(1.9, 1.5));
  if (out) {
    // registered by caller after positioning
  }
  return g;
}

// ------------------------------------------------------------------ buildings

function wallMat(b: BuildingDef): THREE.Material {
  return step({ map: b.wall === 'brick' ? TEX.brick() : b.wall === 'tan' ? TX.tanBrick() : TEX.concrete() });
}
function roofMat(b: BuildingDef): THREE.Material {
  return step({ map: b.roof === 'green' ? TEX.roofGreen() : b.roof === 'white' ? TX.white() : TEX.roof() });
}

interface BuiltBuilding {
  root: THREE.Group;
  doors: { spec: BuildingDef['doors'][number]; setOpen(k: number): void; tagAnchor: THREE.Object3D }[];
  signAnchor: THREE.Object3D | null;
}

function buildBuilding(b: BuildingDef, fade: FadeBoxes): BuiltBuilding {
  const g = new THREE.Group();
  g.position.set(b.x, 0, b.z);
  const wall = wallMat(b);
  const roof = roofMat(b);
  const conc = step({ map: TEX.concrete() });
  addBox(g, b.w, b.h, b.d, [wall, wall, roof, wall, wall, wall], 0, b.h / 2, 0);
  addBox(g, b.w + 0.4, 0.55, b.d + 0.4, conc, 0, b.h + 0.02, 0);
  addBox(g, b.w - 0.6, 0.1, b.d - 0.6, roof, 0, b.h + 0.32, 0);
  const glass = proud(PAL.glass[1], 2);
  const frame = proud(PAL.concrete[3], 1);
  // window bands, front and east/west faces; skip where a door is
  const doorXs = b.doors.filter((d) => d.face === 'front').map((d) => d.at);
  for (let i = 0; i < b.storeys; i++) {
    const y = (i === 0 ? 1.6 : 1.9) + i * 2.6;
    if (y > b.h - 0.9) break;
    const segs: [number, number][] = [];
    if (i === 0 && doorXs.length) {
      let x = -b.w / 2 + 0.6;
      for (const dx of [...doorXs].sort((p, q) => p - q)) {
        if (dx - 1.6 - x > 0.8) segs.push([x, dx - 1.6]);
        x = dx + 1.6;
      }
      if (b.w / 2 - 0.6 - x > 0.8) segs.push([x, b.w / 2 - 0.6]);
    } else segs.push([-b.w / 2 + 0.6, b.w / 2 - 0.6]);
    for (const [a, c] of segs) {
      const w = c - a;
      addBox(g, w, 1.05, 0.16, frame, (a + c) / 2, y, b.d / 2 + 0.02);
      // each layer stands at least 0.06 m proud of the one behind it (clipping rule 7)
      addBox(g, w - 0.3, 0.75, 0.2, glass, (a + c) / 2, y, b.d / 2 + 0.07);
    }
    for (const sx of [-1, 1]) {
      if (sx === 1 && b.doors.some((d) => d.face === 'east') && i === 0) continue;
      addBox(g, 0.16, 1.05, b.d - 1.2, frame, sx * (b.w / 2 + 0.02), y, 0);
      addBox(g, 0.2, 0.75, b.d - 1.5, glass, sx * (b.w / 2 + 0.07), y, 0);
    }
  }
  const doors: BuiltBuilding['doors'] = [];
  const leaves: THREE.Group[] = [];
  for (const d of b.doors) {
    const dg = new THREE.Group();
    if (d.face === 'front') dg.position.set(d.at, 0, b.d / 2);
    else {
      dg.position.set(b.w / 2, 0, d.at);
      dg.rotation.y = Math.PI / 2;
    }
    g.add(dg);
    // frame, dark interior, two sliding glass leaves, a marker-yellow lintel
    addBox(dg, 2.9, 3.1, 0.18, frame, 0, 1.55, 0.06);
    addBox(dg, 2.3, 2.6, 0.2, col(INK), 0, 1.3, 0.1);
    // the awning over each door wears that door's own colour
    addBox(dg, 3.3, 0.32, 0.7, flat({ color: hex(DOOR_LOOK[d.minigame].col) }), 0, 3.0, 0.36);
    const leafM = col(PAL.glass[2]);
    // each sliding leaf (glass + edge bar) is baked into one mesh after the building is marked
    const lf = new THREE.Group();
    const rt = new THREE.Group();
    lf.position.set(-0.575, 1.28, 0.3);
    rt.position.set(0.575, 1.28, 0.3);
    dg.add(lf, rt);
    addBox(lf, 1.15, 2.55, 0.08, leafM, 0, 0, 0);
    addBox(rt, 1.15, 2.55, 0.08, leafM, 0, 0, 0);
    addBox(lf, 0.08, 2.5, 0.12, col(PAL.concrete[3]), 0.53, 0, 0.02);
    addBox(rt, 0.08, 2.5, 0.12, col(PAL.concrete[3]), -0.53, 0, 0.02);
    // closed leaves are baked with the building; moving copies appear only while the door opens
    // (a full-hide box blanks the baked ones meanwhile), so a closed door costs no draw calls
    const lfM = lf.clone();
    const rtM = rt.clone();
    for (const m of [lfM, rtM]) {
      m.userData.dynamic = true;
      m.visible = false;
      dg.add(m);
      leaves.push(m);
    }
    g.updateMatrixWorld(true);
    const hb = new THREE.Box3().setFromObject(lf).union(new THREE.Box3().setFromObject(rt));
    const hideBox = { x0: hb.min.x - 0.02, z0: hb.min.z - 0.02, x1: hb.max.x + 0.02, z1: hb.max.z + 0.02, y1: hb.max.y + 0.02 };
    const hideTag = {};
    if (d.label === 'side') {
      // a separate little porch so the side door reads as its own entrance
      addBox(dg, 3.6, 0.18, 1.6, col(PAL.flyer[2]), 0, 3.35, 0.8);
      for (const sx of [-PORCH_POST_X, PORCH_POST_X]) addBox(dg, 0.16, 3.35, 0.16, frame, sx, 1.68, PORCH_POST_Z);
    }
    const tagAnchor = new THREE.Object3D();
    tagAnchor.position.set(0, d.label === 'side' ? 3.95 : 3.55, 0.4);
    dg.add(tagAnchor);
    doors.push({
      spec: d,
      tagAnchor,
      setOpen(k) {
        const e = Math.max(0, Math.min(1, k));
        lfM.position.x = -0.575 - e * 1.05;
        rtM.position.x = 0.575 + e * 1.05;
        const moving = e > 0.001;
        if (moving !== lfM.visible) {
          lfM.visible = rtM.visible = moving;
          fade.set(hideTag, moving, hideBox, true);
        }
      },
    });
  }
  let signAnchor: THREE.Object3D | null = null;
  if (b.sign) {
    // the building's own name sits on the roof fascia; the wall above each door carries the
    // minigame's name board instead (see doorDressing)
    signAnchor = new THREE.Object3D();
    signAnchor.position.set(b.doors.length ? -b.w / 2 + Math.min(b.w / 2, 0.8 + b.sign.length * 0.2) : 0, b.h + 0.3, b.d / 2 + 0.3);
    g.add(signAnchor);
  }
  // A big screen through the auditorium window (H10).
  if (b.id === 'auditorium') {
    addBox(g, 2.6, 1.2, 0.22, flat({ color: hex(PAL.you[1]) }), AUDITORIUM_SCREEN_AT, 1.6, b.d / 2 + 0.13);
    addBox(g, 1.2, 0.5, 0.24, flat({ color: hex(PAL.marker[1]) }), AUDITORIUM_SCREEN_AT - 0.4, 1.7, b.d / 2 + 0.19);
  }
  LowResPipeline.mark(g, propId(), OUTLINE.prop);
  for (const l of leaves) bakeLocal(l);
  return { root: g, doors, signAnchor };
}

// ------------------------------------------------------------------ door beacons and boards

const grey = (st: DoorState): boolean => st === 'soon';

/**
 * What makes a door unmistakable from anywhere on screen: a name board on the wall above the
 * doorway, a glowing column rising from the lintel to well above the roof with a floating arrow
 * on top, and (for "Opening soon" doors) grey everything and a padlock.
 */
function doorDressing(d: DoorDef, roofH: number, marker: DoorMarker): { root: THREE.Group; setState(s: DoorState, t: number, target: boolean, still: boolean): void; setBeacon(on: boolean): void } {
  const root = new THREE.Group();
  const wx = d.x - d.nx * 1.7;
  const wz = d.z - d.nz * 1.7;
  root.position.set(wx, 0, wz);
  const boardM = flat({ color: hex(PAL.marker[2]) });
  const glowM = flat({ color: hex(PAL.marker[2]) });
  const boardY = d.label === 'side' ? 3.95 : d.building ? 3.55 : 3.75;
  // name board (the 2D tag with the name is drawn on it)
  // (one box: the outline pass draws its edge)
  // (no 3D board: the 2D sign is the one name board; the awning carries the door's colour)
  // beacon column: from just above the board to well above the roof
  const top = Math.max(roofH, 4) + 3.2;
  // the pole starts above the roof (it never draws over its own facade); gates start above the beam
  const colY0 = d.building ? roofH + 0.7 : boardY + 0.6;
  const colH = top - colY0;
  // beacon column and the arrow on top of it: one mesh, one draw call
  const s = new THREE.Shape();
  s.moveTo(-0.6, 0.35);
  s.lineTo(-0.22, 0.35);
  s.lineTo(-0.22, 0.9);
  s.lineTo(0.22, 0.9);
  s.lineTo(0.22, 0.35);
  s.lineTo(0.6, 0.35);
  s.lineTo(0, -0.35);
  s.lineTo(-0.6, 0.35);
  const arrowGeo = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false });
  arrowGeo.translate(0, top + 0.6, 0.4);
  const colGeo = new THREE.BoxGeometry(0.16, colH, 0.16);
  colGeo.translate(0, colY0 + colH / 2, 0.5);
  arrowGeo.deleteAttribute('uv');
  colGeo.deleteAttribute('uv');
  const column = merged([colGeo, arrowGeo], glowM);
  column.userData.noMask = true;
  root.add(column);
  const arrow = column;
  // padlock over the doorway (soon only)
  const lock = new THREE.Group();
  lock.position.set(0, 1.5, 0.45);
  addBox(lock, 0.9, 0.75, 0.2, col(PAL.metal[0]), 0, 0, 0);
  addBox(lock, 0.14, 0.55, 0.14, col(PAL.metal[2]), -0.3, 0.6, 0);
  addBox(lock, 0.14, 0.55, 0.14, col(PAL.metal[2]), 0.3, 0.6, 0);
  addBox(lock, 0.74, 0.14, 0.14, col(PAL.metal[2]), 0, 0.85, 0);
  addBox(lock, 0.14, 0.26, 0.22, col(INK), 0, -0.05, 0.02);
  LowResPipeline.mark(lock, propId(), OUTLINE.prop);
  bakeLocal(lock);
  root.add(lock);
  // colours change at run time: kept out of the static bake and its fade
  root.userData.dynamic = true;
  root.userData.noFade = true;
  // calm colours: doors are found by their tall static markers; only the guide target is bright
  const BRIGHT = [hex(PAL.marker[2]), hex(PAL.marker[3])];
  const SOFT = hex(PAL.path[3]);
  const GREY = hex(PAL.metal[1]);
  let key = '';
  let beaconOn = true;
  return {
    root,
    setBeacon(on) {
      beaconOn = on;
      // the beacon stands only over the guide target
      column.visible = on && key === `${key.split('|')[0]}|true` && key.split('|')[0] !== 'soon';
      arrow.visible = column.visible;
    },
    setState(st, t, target, still) {
      const k = `${st}|${target}`;
      if (k !== key) {
        key = k;
        const grey = st === 'soon';
        boardM.color.setHex(grey ? GREY : hex(DOOR_LOOK[d.minigame].col));
        glowM.color.setHex(grey ? GREY : target ? BRIGHT[0]! : SOFT);
        lock.visible = grey;
        marker.root.visible = !grey;
        // closed doors: no glow at all, just the grey board with SOON and a padlock
        column.visible = !grey && beaconOn && target;
        arrow.visible = column.visible;
      }
      // the one slow pulse on screen (about once a second)
      if (target && !grey(st) && !still) glowM.color.setHex(Math.floor(t * 2) % 2 ? BRIGHT[1]! : BRIGHT[0]!);
    },
  };
}

// ------------------------------------------------------------------ props

/** Blob shadows sit above every ground layer (the tallest is the 0.07 m apron). */
function blobShadow(rx: number, rz?: number): THREE.Mesh {
  const m = baseShadow(rx, rz);
  m.position.y = 0.08;
  return m;
}

const CAR_COLS = [PAL.flyer[0], PAL.flyer[2], PAL.paper, PAL.asphalt[0], PAL.flyer[1], PAL.leaf[1], PAL.metal[2], PAL.rust[1]];

function buildProp(p: PropDef, signs: SignLabel[]): THREE.Object3D | null {
  const g = new THREE.Group();
  g.position.set(p.x, 0, p.z);
  if (p.rot) g.rotation.y = Math.PI / 2;
  switch (p.kind) {
    case 'bench':
      {
      const o = bench();
      o.position.set(p.x, 0, p.z);
      if (p.rot) o.rotation.y = Math.PI / 2;
      return o;
    }
    case 'bin':
      addBox(g, 0.6, 0.95, 0.6, col(PAL.leaf[1]), 0, 0.48, 0);
      addBox(g, 0.66, 0.08, 0.66, col(PAL.leafDark[0]), 0, 0.98, 0);
      g.add(blobShadow(0.45));
      break;
    case 'car': {
      const c = CAR_COLS[(p.seed ?? 0) % CAR_COLS.length] as string;
      addBox(g, 4.1, 0.8, 1.8, col(c), 0, 0.62, 0);
      addBox(g, 2.2, 0.62, 1.6, col(PAL.glass[1]), -0.2, 1.3, 0);
      addBox(g, 2.0, 0.08, 1.5, col(c), -0.2, 1.64, 0);
      for (const [wx, wz] of [[-1.3, 0.85], [1.3, 0.85], [-1.3, -0.85], [1.3, -0.85]] as const) addBox(g, 0.7, 0.6, 0.2, col(INK), wx, 0.3, wz);
      g.add(blobShadow(2.3, 1.2));
      break;
    }
    case 'bus': {
      addBox(g, 10, 2.6, 2.6, col(PAL.paper), 0, 1.6, 0);
      addBox(g, 9.4, 0.8, 2.66, col(PAL.glass[1]), 0.2, 2.2, 0);
      addBox(g, 10.04, 0.4, 2.64, col(PAL.flyer[2]), 0, 0.95, 0);
      addBox(g, 0.1, 1.9, 1.2, col(PAL.glass[2]), 5.0, 1.6, 0.6);
      for (const wx of [-3.4, 3.2]) for (const wz of [1.3, -1.3]) addBox(g, 1.0, 0.9, 0.2, col(INK), wx, 0.45, wz);
      g.add(blobShadow(5.4, 1.6));
      break;
    }
    case 'shelter':
      addBox(g, 3.4, 0.14, 1.5, col(PAL.flyer[2]), 0, 2.5, 0);
      addBox(g, 3.2, 1.8, 0.08, col(PAL.glass[2]), 0, 1.4, -0.55);
      for (const sx of [-1.55, 1.55]) addBox(g, 0.12, 2.5, 0.12, col(PAL.metal[0]), sx, 1.25, -0.55);
      addBox(g, 2.4, 0.1, 0.4, col(PAL.wood[2]), 0, 0.5, -0.3);
      addBox(g, 0.9, 0.6, 0.1, flat({ color: hex(PAL.marker[1]) }), 1.1, 2.15, 0.2);
      g.add(blobShadow(1.8, 0.9));
      break;
    case 'picnic': {
      const w = col(PAL.wood[2]);
      addBox(g, 2, 0.1, 0.8, w, 0, 0.78, 0);
      for (const sz of [-0.7, 0.7]) addBox(g, 2, 0.08, 0.3, w, 0, 0.45, sz);
      for (const sx of [-0.8, 0.8]) addBox(g, 0.1, 0.75, 1.5, col(PAL.wood[0]), sx, 0.38, 0);
      g.add(blobShadow(1.2, 1));
      break;
    }
    case 'bbq':
      addBox(g, 1.4, 0.9, 0.8, col(PAL.brick[1]), 0, 0.45, 0);
      addBox(g, 1.2, 0.08, 0.6, col(INK), 0, 0.92, 0);
      addBox(g, 1.2, 0.08, 0.1, col(PAL.metal[1]), 0, 1.4, -0.3);
      g.add(blobShadow(0.9, 0.6));
      break;
    case 'board':
      {
      const o = noticeboard();
      o.position.set(p.x, 0, p.z);
      if (p.rot) o.rotation.y = Math.PI / 2;
      return o;
    }
    case 'tower': {
      const m = col(PAL.metal[1]);
      for (const [lx, lz] of TOWER_LEGS) addBox(g, 0.2, 6, 0.2, m, lx, 3, lz);
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 2.6, 10), col(PAL.concrete[2]));
      tank.position.y = 7.2;
      g.add(tank);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(2.1, 0.9, 10), col(PAL.metal[0]));
      cap.position.y = 8.9;
      g.add(cap);
      g.add(blobShadow(2.2));
      break;
    }
    case 'post': {
      addBox(g, 0.14, 2.1, 0.14, col(PAL.wood[1]), 0, 1.05, 0);
      addBox(g, 1.7, 0.6, 0.1, col(PAL.paper), 0, 2.1, 0.08);
      const a = new THREE.Object3D();
      a.position.set(0, 2.1, 0.2);
      g.add(a);
      if (p.text) signs.push({ anchor: a, text: p.text, style: 'post' });
      g.add(blobShadow(0.4));
      break;
    }
    case 'lamp':
      addBox(g, 0.12, 3.6, 0.12, col(PAL.metal[0]), 0, 1.8, 0);
      addBox(g, 0.5, 0.18, 0.3, col(PAL.metal[0]), 0.15, 3.6, 0);
      addBox(g, 0.36, 0.06, 0.22, flat({ color: hex(PAL.marker[3]) }), 0.15, 3.5, 0);
      break;
    case 'shrub': {
      const geo = new THREE.IcosahedronGeometry(1, 0);
      geo.scale(1.1, 0.7, 1.1);
      const m = new THREE.Mesh(geo, step({ map: TEX.leafDark() }));
      m.position.y = 0.6;
      g.add(m);
      g.add(blobShadow(1.1, 0.9));
      break;
    }
    case 'rock': {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 0), col(PAL.metal[1]));
      m.position.y = 0.4;
      m.scale.y = 0.6;
      g.add(m);
      break;
    }
    default:
      return null;
  }
  LowResPipeline.mark(g, propId(), OUTLINE.prop);
  return g;
}

// ------------------------------------------------------------------ kit pickups

const KIT_LOOK: Record<string, [string, string]> = {
  towel: [PAL.paper, PAL.flyer[2]],
  'key-tag': [PAL.marker[1], PAL.metal[2]],
  fifty: [PAL.flyer[1], PAL.marker[0]],
  'lanyard-sleeve': [PAL.you[2], PAL.you[1]],
  'policy-book': [PAL.ui.bad, PAL.paper],
  'red-cup': [PAL.ui.cupRed, PAL.paper],
  flyer: [PAL.flyer[3], PAL.flyer[5]],
  notepad: [PAL.paper, PAL.media[1]],
  'hecs-badge': [PAL.unity[0], PAL.unity[2]],
  'cog-leg': [PAL.wood[2], PAL.wood[0]],
  nameplate: [PAL.wood[3], INK],
  'atm-sign': [PAL.paper, PAL.flyer[0]],
};

function kitMesh(id: string): THREE.Group {
  const g = new THREE.Group();
  const [a, b] = KIT_LOOK[id] ?? [PAL.paper, PAL.marker[1]];
  const A = col(a);
  const B = col(b);
  const item = new THREE.Group();
  item.position.y = 0.9;
  g.add(item);
  switch (id) {
    case 'red-cup': {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.55, 8), A);
      item.add(c);
      addBox(item, 0.5, 0.06, 0.5, B, 0, 0.28, 0).scale.set(0.9, 1, 0.9);
      break;
    }
    case 'hecs-badge': {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.1, 10), A);
      c.rotation.x = Math.PI / 2;
      item.add(c);
      addBox(item, 0.4, 0.14, 0.12, B, 0, 0, 0.04);
      break;
    }
    case 'cog-leg':
      addBox(item, 0.18, 0.9, 0.18, A, 0, 0, 0).rotation.z = 0.4;
      addBox(item, 0.3, 0.12, 0.3, B, 0.17, 0.4, 0);
      break;
    case 'policy-book':
      addBox(item, 0.7, 0.32, 0.5, A, 0, 0, 0);
      addBox(item, 0.64, 0.26, 0.52, B, 0.04, 0, 0);
      break;
    case 'atm-sign':
      addBox(item, 0.08, 0.7, 0.08, col(PAL.wood[1]), 0, -0.2, 0);
      addBox(item, 0.7, 0.3, 0.06, A, 0.1, 0.2, 0);
      addBox(item, 0.3, 0.08, 0.08, B, 0.2, 0.2, 0.04);
      break;
    default:
      addBox(item, 0.62, 0.4, 0.14, A, 0, 0, 0);
      addBox(item, 0.62, 0.1, 0.16, B, 0, 0.12, 0);
  }
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), new THREE.MeshBasicMaterial({ map: TX.ring(), alphaTest: 0.5, fog: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.09;
  ring.userData.noMask = true;
  g.add(ring);
  LowResPipeline.mark(item, propId(), OUTLINE.prop);
  bakeLocal(item);
  g.userData.item = item;
  g.userData.ring = ring;
  return g;
}

// ------------------------------------------------------------------ the world

export function buildWorld(): World {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(hex(PAL.sky));
  scene.fog = new THREE.Fog(hex(PAL.sky), 46, 96);
  scene.add(new THREE.AmbientLight(0xffffff, 0.68 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.34 * Math.PI);
  sun.position.set(-6, 12, 8);
  scene.add(sun);
  const faders: Fader[] = [];
  const fade = new FadeBoxes();
  const signs: SignLabel[] = [];
  const animated: ((t: number) => void)[] = [];
  const B = BOUNDS;

  // ---- ground layers (y order: grass < lawn/paddock < road/carpark < path < apron < lines)
  const grass = step({ map: TEX.grass() });
  scene.add(ground(grass, B.x0 - 50, B.z0 - 50, B.x1 + 50, B.z1 + 40, 0));
  const mats = {
    road: step({ map: TEX.asphalt() }),
    carpark: step({ map: TEX.asphalt() }),
    path: step({ map: TEX.path() }),
    lawn: step({ map: TX.lawn() }),
    paddock: step({ map: TX.paddock() }),
    apron: step({ map: TEX.concrete() }),
  };
  /** Stacked ground layers, each at least 0.01 m above whatever it can overlap (no depth fighting). */
  const Y = GROUND_Y;
  const TAG = {
    road: { id: GROUND.road, prio: OUTLINE.apron },
    carpark: { id: GROUND.road, prio: OUTLINE.apron },
    path: { id: GROUND.path, prio: OUTLINE.path },
    apron: { id: GROUND.apron, prio: OUTLINE.path },
    lawn: undefined,
    paddock: undefined,
  } as const;
  const kerbs: THREE.BufferGeometry[] = [];
  const lines: THREE.BufferGeometry[] = [];
  for (const r of GROUND_RECTS) {
    scene.add(ground(mats[r.kind], r.x0, r.z0, r.x1, r.z1, Y[r.kind], TAG[r.kind]));
  }
  // kerbs and lane lines come from the layout data (the audit checks the same strips)
  const flatStrip = (b: { x0: number; z0: number; x1: number; z1: number }, y: number): THREE.BufferGeometry => {
    const geo = new THREE.PlaneGeometry(b.x1 - b.x0, b.z1 - b.z0);
    geo.rotateX(-Math.PI / 2);
    geo.translate((b.x0 + b.x1) / 2, y, (b.z0 + b.z1) / 2);
    return geo;
  };
  for (const b of kerbStrips()) kerbs.push(flatStrip(b, KERB_Y));
  for (const b of laneLines()) lines.push(flatStrip(b, LINE_Y));
  const kerbMesh = merged(kerbs, step({ color: hex(PAL.concrete[3]) }));
  kerbMesh.userData.noMask = true;
  scene.add(kerbMesh);
  const lineMesh = merged(lines, flat({ color: hex(PAL.path[3]) }));
  lineMesh.userData.noMask = true;
  scene.add(lineMesh);
  // diagonal lawn paths (split where they cross, so no two strips overlap)
  for (const o of lawnPathStrips()) {
    const len = o.hl * 2;
    const geo = new THREE.PlaneGeometry(o.hw * 2, len, 1, Math.max(1, Math.ceil(len / 4)));
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i));
    const m = new THREE.Mesh(geo, mats.path);
    m.rotation.order = 'YXZ';
    m.rotation.y = -Math.atan2(o.ux, o.uz);
    m.rotation.x = -Math.PI / 2;
    m.position.set(o.cx, Y.path, o.cz);
    LowResPipeline.mark(m, GROUND.path, OUTLINE.path);
    scene.add(m);
  }

  // ---- lakes, channel, footbridge
  const waterM = step({ map: TEX.water() });
  const bankM = step({ map: TEX.mud() });
  for (const l of LAKES) {
    const bank = ellipseMesh(l.x, l.z, l.rx + 0.7, l.rz + 0.6, bankM, BANK_Y);
    LowResPipeline.mark(bank, GROUND.bank, OUTLINE.bank);
    scene.add(bank);
    const w = ellipseMesh(l.x, l.z, l.rx, l.rz, waterM, WATER_Y);
    LowResPipeline.mark(w, GROUND.water, OUTLINE.water);
    scene.add(w);
  }
  for (const c of channelWater()) scene.add(ground(waterM, c.x0, c.z0, c.x1, c.z1, CHANNEL_Y, { id: GROUND.water, prio: OUTLINE.water }));
  {
    const br = new THREE.Group();
    const wood = step({ map: TEX.wood() });
    const bw = BRIDGE.x1 - BRIDGE.x0;
    const bd = BRIDGE.z1 - BRIDGE.z0;
    const cx = (BRIDGE.x0 + BRIDGE.x1) / 2;
    const cz = (BRIDGE.z0 + BRIDGE.z1) / 2;
    addBox(br, bw, 0.22, bd, wood, cx, 0.12, cz);
    const rail = col(PAL.wood[1]);
    // rails only over the water (RAIL_Z0..RAIL_Z1, as solid): the deck ends are open
    for (const sx of [BRIDGE.x0 + 0.06, BRIDGE.x1 - 0.06]) {
      addBox(br, 0.1, 0.1, RAIL_Z1 - RAIL_Z0, rail, sx, 1.0, (RAIL_Z0 + RAIL_Z1) / 2);
      const n = Math.max(1, Math.round((RAIL_Z1 - RAIL_Z0 - 0.12) / 1.2));
      for (let i = 0; i <= n; i++) addBox(br, 0.12, 1.0, 0.12, rail, sx, 0.55, RAIL_Z0 + 0.06 + ((RAIL_Z1 - RAIL_Z0 - 0.12) * i) / n);
    }
    LowResPipeline.mark(br, propId(), OUTLINE.prop);
    scene.add(br);
  }

  // ---- hedge on all four sides, bush beyond
  const hedgeM = step({ map: TX.hedge() });
  const hedgeTop = col(PAL.leaf[1]);
  {
    // dense undergrowth beyond the hedge (north, east, west): outside reads as bush, never as ground
    const under = step({ color: hex(PAL.leafDark[1]) });
    for (const [x0, z0, x1, z1] of [
      [B.x0 - 50, B.z0 - 50, B.x1 + 50, B.z0],
      [B.x0 - 50, B.z0, B.x0, B.z1],
      [B.x1, B.z0, B.x1 + 50, B.z1],
    ] as const) scene.add(ground(under, x0, z0, x1, z1, 0.01));
  }
  for (const [x0, z0, x1, z1] of [
    [B.x0, B.z0, B.x1, B.z0 + HEDGE_T],
    [B.x0, B.z1 - HEDGE_T, B.x1, B.z1],
    [B.x0, B.z0, B.x0 + HEDGE_T, B.z1],
    [B.x1 - HEDGE_T, B.z0, B.x1, B.z1],
  ] as const) {
    // a hedge with real height and a lighter clipped top, so every edge reads as a wall, not ground
    // (low on the camera side so it never hides the player)
    const h = z1 === B.z1 ? 1.1 : z0 === B.z0 && z1 === B.z0 + HEDGE_T ? 3.2 : 2.6;
    const m = addBox(scene, x1 - x0, h, z1 - z0, [hedgeM, hedgeM, hedgeTop, hedgeM, hedgeM, hedgeM], (x0 + x1) / 2, h / 2, (z0 + z1) / 2);
    LowResPipeline.mark(m, propId(), OUTLINE.prop);
  }
  {
    // Bush: merged clumps per side, tall in the north/east/west, low in the south (camera side).
    let s = 99;
    const r = (): number => {
      s = (s * 16807) % 2147483647;
      return (s % 10000) / 10000;
    };
    const sides: [number, number, number, number, number][] = [
      // bush stands back 3 m from the hedge, so its canopy never hangs over the edge paths
      [B.x0 - 30, B.z0 - 16, B.x1 + 30, B.z0 - 3, 1],
      [B.x0 - 16, B.z0, B.x0 - 3, B.z1 + 6, 0.8],
      [B.x1 + 3, B.z0, B.x1 + 16, B.z1 + 6, 0.8],
      [B.x0 - 16, B.z1 + 1.2, B.x1 + 16, B.z1 + 6, 0.12], // camera side: low scrub, never a wall of dark blobs
    ];
    for (const [x0, z0, x1, z1, tall] of sides) {
      const leaves: THREE.BufferGeometry[] = [];
      const trunks: THREE.BufferGeometry[] = [];
      const area = (x1 - x0) * (z1 - z0);
      // sparse, big clumps: reads as bush, costs few triangles
      const n = Math.min(32, Math.round(area / 36));
      for (let i = 0; i < n; i++) {
        const x = x0 + r() * (x1 - x0);
        const z = z0 + r() * (z1 - z0);
        const h = tall * (3.5 + r() * 3.5);
        const geo = new THREE.IcosahedronGeometry(2.2 + r() * 1.6, 0);
        geo.scale(1, Math.max(0.45, 0.62 * tall + 0.1), 1);
        geo.rotateY(r() * 3);
        geo.translate(x, Math.max(1, h), z);
        leaves.push(geo);
        if (tall > 0.5 && i % 2 === 0) {
          const tg = new THREE.CylinderGeometry(0.15, 0.25, h, 4, 1, true);
          tg.translate(x, h / 2, z);
          trunks.push(tg);
        }
      }
      const lm = merged(leaves, step({ map: TEX.leafDark() }));
      LowResPipeline.mark(lm, propId(), OUTLINE.tree);
      scene.add(lm);
      if (trunks.length) {
        const tm = merged(trunks, step({ map: TEX.bark() }));
        LowResPipeline.mark(tm, propId(), OUTLINE.tree);
        scene.add(tm);
      }
    }
  }

  // ---- paddock fence and gate arch
  {
    const posts: THREE.BufferGeometry[] = [];
    const rails: THREE.BufferGeometry[] = [];
    for (const f of paddockFence()) {
      const horiz = f.x1 - f.x0 > f.z1 - f.z0;
      const L = horiz ? f.x1 - f.x0 : f.z1 - f.z0;
      const cx = (f.x0 + f.x1) / 2;
      const cz = (f.z0 + f.z1) / 2;
      for (const y of [0.55, 1.0]) rails.push(boxGeo(horiz ? L : 0.08, 0.1, horiz ? 0.08 : L, cx, y, cz));
      const n = Math.max(1, Math.round(L / 2));
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        posts.push(boxGeo(0.16, 1.25, 0.16, horiz ? f.x0 + k * L : cx, 0.62, horiz ? cz : f.z0 + k * L));
      }
    }
    // gate arch
    const gx = PADDOCK.x1;
    for (const gz of [PADDOCK.gateZ0, PADDOCK.gateZ1]) posts.push(boxGeo(0.22, 3.2, 0.22, gx, 1.6, gz));
    rails.push(boxGeo(0.2, 0.2, PADDOCK.gateZ1 - PADDOCK.gateZ0 + 0.4, gx, 3.1, (PADDOCK.gateZ0 + PADDOCK.gateZ1) / 2));
    const fm = merged([...posts, ...rails], col(PAL.wood[2]));
    LowResPipeline.mark(fm, propId(), OUTLINE.prop);
    scene.add(fm);
  }

  // ---- buildings and their doors
  const doors = new Map<MinigameId, DoorHandle>();
  const built = new Map<string, BuiltBuilding>();
  for (const b of BUILDINGS) {
    const bb = buildBuilding(b, fade);
    scene.add(bb.root);
    built.set(b.id, bb);
    faders.push(makeFader(fade, { x0: b.x - b.w / 2 - 0.3, x1: b.x + b.w / 2 + 0.3, y1: b.h + 0.6, z0: b.z - b.d / 2 - 0.3, z1: b.z + b.d / 2 + 0.3 }));
    if (bb.signAnchor) signs.push({ anchor: bb.signAnchor, text: b.sign, style: 'building' });
  }
  // outdoor door frames (paddock gate leaves, footbridge gate)
  const outdoorGate = (d: DoorDef): { setOpen(k: number): void; tagAnchor: THREE.Object3D } => {
    const g = new THREE.Group();
    // the gate sits 1.7 m behind the marker, across the approach
    g.position.set(d.x - d.nx * 1.7, 0, d.z - d.nz * 1.7);
    g.rotation.y = Math.atan2(d.nx, d.nz);
    scene.add(g);
    const wood = col(PAL.wood[2]);
    {
      // an arch facing the camera: two posts and a beam with the place's name
      for (const sx of [-1.3, 1.3]) addBox(g, 0.22, 3.0, 0.22, wood, sx, 1.5, 0);
      addBox(g, 3.0, 0.5, 0.2, col(DOOR_LOOK[d.minigame].col), 0, 2.9, 0);
      const a = new THREE.Object3D();
      a.position.set(0, 2.9, 0.2);
      g.add(a);
      signs.push({ anchor: a, text: d.minigame === 'media' ? 'FOOTBRIDGE' : 'PADDOCK', style: 'building' });
    }
    const lM = col(PAL.wood[3]);
    const pivotL = new THREE.Group();
    pivotL.position.set(-1.15, 0, 0);
    g.add(pivotL);
    const pivotR = new THREE.Group();
    pivotR.position.set(1.15, 0, 0);
    g.add(pivotR);
    pivotL.userData.dynamic = true;
    pivotR.userData.dynamic = true;
    for (const [pv, sx] of [[pivotL, 1], [pivotR, -1]] as const) {
      for (const y of [0.4, 0.95]) addBox(pv, 1.1, 0.12, 0.08, lM, sx * 0.55, y, 0);
      addBox(pv, 0.1, 1.1, 0.08, lM, sx * 1.05, 0.65, 0);
    }
    LowResPipeline.mark(g, propId(), OUTLINE.prop);
    bakeLocal(pivotL);
    bakeLocal(pivotR);
    const tagAnchor = new THREE.Object3D();
    tagAnchor.position.set(0, d.tagY, 0.3);
    g.add(tagAnchor);
    return {
      tagAnchor,
      setOpen(k) {
        const e = Math.max(0, Math.min(1, k));
        pivotL.rotation.y = e * 1.4;
        pivotR.rotation.y = -e * 1.4;
      },
    };
  };
  for (const d of DOORS) {
    const marker = doorMarker();
    marker.root.userData.dynamic = true;
    marker.root.userData.noFade = true;
    marker.root.position.set(d.x, 0, d.z);
    marker.root.rotation.y = Math.atan2(d.nx, d.nz);
    scene.add(marker.root);
    let h: { setOpen(k: number): void; tagAnchor: THREE.Object3D };
    if (d.building) {
      const bb = built.get(d.building)!;
      h = bb.doors.find((x) => x.spec.minigame === d.minigame)!;
    } else h = outdoorGate(d);
    const roofH = d.building ? BUILDINGS.find((b) => b.id === d.building)!.h : 3.2;
    const dress = doorDressing(d, roofH, marker);
    scene.add(dress.root);
    doors.set(d.minigame, { def: d, marker, setOpen: h.setOpen, tagAnchor: h.tagAnchor, setState: dress.setState, setBeacon: dress.setBeacon });
  }

  // ---- props and trees
  for (const p of PROPS) {
    if (p.kind === 'tree') {
      const tr = tree(p.seed ?? 1, 0.9 + ((p.seed ?? 1) % 5) * 0.06, null);
      tr.position.set(p.x, 0, p.z);
      tr.rotation.y = (p.seed ?? 0) * 0.7;
      scene.add(tr);
      const s = tr.scale.x;
      faders.push(makeFader(fade, { x0: p.x - 2.2 * s, x1: p.x + 2.2 * s, y1: 7 * s, z0: p.z - 2 * s, z1: p.z + 2 * s }));
      continue;
    }
    const o = buildProp(p, signs);
    if (!o) continue;
    scene.add(o);
    if (p.kind === 'tower') faders.push(makeFader(fade, { x0: p.x - 2.1, x1: p.x + 2.1, y1: 9.4, z0: p.z - 2.1, z1: p.z + 2.1 }));
    // a sign post's board stands at head height: it fades like a tree when it hides the player
    if (p.kind === 'post') faders.push(makeFader(fade, { x0: p.x - 0.9, x1: p.x + 0.9, y1: 2.45, z0: p.z - 0.15, z1: p.z + 0.2 }));
    if (p.kind === 'bus') faders.push(makeFader(fade, { x0: p.x - 5, x1: p.x + 5, y1: 3, z0: p.z - 1.3, z1: p.z + 1.3 }));
  }

  // ---- the duck (heckles from the west lake)
  const duck = new THREE.Group();
  addBox(duck, 0.6, 0.35, 0.4, col(PAL.paper), 0, 0.2, 0);
  addBox(duck, 0.26, 0.3, 0.26, col(PAL.leaf[1]), 0.28, 0.5, 0);
  addBox(duck, 0.18, 0.08, 0.12, col(PAL.marker[0]), 0.48, 0.47, 0);
  LowResPipeline.mark(duck, propId(), OUTLINE.prop);
  scene.add(duck);
  // calm and cheap: the duck sits still on the water (nothing animates but walkers and the guide)
  duck.position.set(DUCK.x, 0.02, DUCK.z);
  duck.rotation.y = Math.PI / 2;

  // everything that never moves becomes a handful of merged meshes (one per look and cell)
  bakeStatic(scene, fade, 1000);

  const kits: KitPickup[] = [];
  return {
    scene,
    doors,
    faders,
    fade,
    signs,
    addKit(id, x, z) {
      const root = kitMesh(id);
      root.position.set(x, 0, z);
      scene.add(root);
      const k = { id, root, x, z };
      kits.push(k);
      return k;
    },
    update(t) {
      // static water and pickups: nothing in the world animates on its own
      for (const f of animated) f(t);
      fade.tick(t);
    },
    dispose() {
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
    },
  };
}
