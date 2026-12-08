/**
 * Common props in the house style (ported from concepts/retro/scene.js): palette textures, stepped
 * light, outline ids. Every factory returns an Object3D the caller adds to its scene; positions are
 * in metres (1 unit = 1 m; characters are ~2.2 m tall at the default scale).
 *
 * Outline ids: characters use 1..999; props should use ids >= 1000 (`propId()` hands them out);
 * ground layers use the fixed GROUND ids so seams appear where materials meet.
 */
import * as THREE from 'three';
import { INK, PAL, hex } from './palette';
import { BODY, drawText, textWidth } from './font';
import { boxWorldUV, decalTex, planeWorldUV, pick, px, rect, rnd, worldTex } from './textures';
import { col, flat, proud, step } from './materials';
import { LowResPipeline, OUTLINE } from './pipeline';

let nextProp = 1000;
/** A fresh outline id for a prop (>= 1000). */
export const propId = (): number => nextProp++;

/** Fixed outline ids for ground layers (soft seams between them). */
export const GROUND = { path: 100, water: 101, bank: 102, apron: 103, road: 104 } as const;

// ------------------------------------------------------------------ shared textures (lazy)

const lazy = <T>(f: () => T): (() => T) => {
  let v: T | undefined;
  return () => (v ??= f());
};

export const TEX = {
  grass: lazy(() =>
    worldTex(32, 32, (g) => {
      rect(g, 0, 0, 32, 32, PAL.grass[2]);
      for (let i = 0; i < 9; i++) rect(g, (rnd() * 30) | 0, (rnd() * 30) | 0, 3, 2, PAL.grass[1]);
      for (let i = 0; i < 16; i++) {
        const x = (rnd() * 31) | 0;
        const y = (rnd() * 30) | 0;
        px(g, x, y, PAL.grass[3]);
        px(g, x, y + 1, PAL.grass[1]);
      }
      for (let i = 0; i < 5; i++) px(g, (rnd() * 31) | 0, (rnd() * 31) | 0, PAL.grass[0]);
    }),
  ),
  path: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.path[2]);
      rect(g, 0, 7, 16, 1, PAL.path[0]);
      rect(g, 0, 15, 16, 1, PAL.path[0]);
      rect(g, 7, 0, 1, 7, PAL.path[0]);
      rect(g, 15, 0, 1, 7, PAL.path[0]);
      rect(g, 3, 8, 1, 7, PAL.path[0]);
      rect(g, 11, 8, 1, 7, PAL.path[0]);
      for (const [x, y] of [[0, 0], [8, 0], [4, 8], [12, 8]] as const) {
        rect(g, x, y, 3, 1, PAL.path[3]);
        px(g, x, y + 1, PAL.path[3]);
      }
      px(g, 5, 4, PAL.path[1]);
      px(g, 13, 3, PAL.path[1]);
      px(g, 9, 12, PAL.path[1]);
    }),
  ),
  concrete: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.concrete[2]);
      rect(g, 0, 15, 16, 1, PAL.concrete[0]);
      rect(g, 15, 0, 1, 16, PAL.concrete[1]);
      px(g, 3, 4, PAL.concrete[3]);
      px(g, 10, 9, PAL.concrete[1]);
    }),
  ),
  asphalt: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.asphalt[1]);
      px(g, 3, 5, PAL.asphalt[0]);
      px(g, 11, 12, PAL.asphalt[2]);
      px(g, 8, 2, PAL.asphalt[0]);
    }),
  ),
  brick: lazy(() =>
    worldTex(16, 12, (g) => {
      rect(g, 0, 0, 16, 12, PAL.mortar);
      for (let row = 0; row < 4; row++) {
        const off = row % 2 ? 2 : 0;
        for (let b = -1; b < 4; b++) {
          const x0 = b * 4 + off;
          const c = pick([PAL.brick[1], PAL.brick[2], PAL.brick[2], PAL.brick[1], PAL.brick[3]]);
          for (let x = 0; x < 3; x++) {
            const xx = x0 + x;
            if (xx >= 0 && xx < 16) rect(g, xx, row * 3, 1, 2, c);
          }
        }
      }
    }),
  ),
  roof: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.roof[1]);
      for (let x = 0; x < 16; x += 4) {
        rect(g, x, 0, 1, 16, PAL.roof[0]);
        rect(g, x + 1, 0, 1, 16, PAL.roof[2]);
      }
    }),
  ),
  roofGreen: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.roofGreen[1]);
      for (let x = 0; x < 16; x += 4) {
        rect(g, x, 0, 1, 16, PAL.roofGreen[0]);
        rect(g, x + 1, 0, 1, 16, PAL.roofGreen[2]);
      }
    }),
  ),
  bark: lazy(() => {
    const t = worldTex(8, 16, (g) => {
      rect(g, 0, 0, 8, 16, PAL.bark[2]);
      rect(g, 2, 0, 1, 16, PAL.bark[1]);
      rect(g, 6, 3, 1, 9, PAL.bark[1]);
      px(g, 4, 6, PAL.bark[0]);
      px(g, 1, 12, PAL.bark[0]);
      rect(g, 4, 0, 1, 4, PAL.bark[3]);
    });
    t.repeat.set(1, 2);
    return t;
  }),
  leaf: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.leaf[2]);
      for (let i = 0; i < 7; i++) rect(g, (rnd() * 15) | 0, (rnd() * 15) | 0, 2, 2, PAL.leaf[1]);
      for (let i = 0; i < 7; i++) rect(g, (rnd() * 15) | 0, (rnd() * 16) | 0, 2, 1, PAL.leaf[3]);
    }),
  ),
  leafDark: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.leafDark[1]);
      for (let i = 0; i < 7; i++) rect(g, (rnd() * 15) | 0, (rnd() * 15) | 0, 2, 2, PAL.leafDark[0]);
      for (let i = 0; i < 5; i++) rect(g, (rnd() * 15) | 0, (rnd() * 16) | 0, 2, 1, PAL.leafDark[2]);
    }),
  ),
  water: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.water[1]);
      for (const [x, y, w] of [[1, 2, 4], [9, 4, 3], [4, 8, 5], [12, 11, 3], [0, 14, 3]] as const) {
        rect(g, x, y, w, 1, PAL.water[2]);
        rect(g, x + 1, y + 1, w - 1, 1, PAL.water[0]);
      }
      px(g, 13, 1, PAL.water[3]);
      px(g, 6, 12, PAL.water[3]);
    }),
  ),
  mud: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.mud[1]);
      for (let i = 0; i < 6; i++) px(g, (rnd() * 16) | 0, (rnd() * 16) | 0, PAL.mud[0]);
      px(g, 4, 9, PAL.mud[2]);
    }),
  ),
  wood: lazy(() =>
    worldTex(16, 8, (g) => {
      rect(g, 0, 0, 16, 8, PAL.wood[2]);
      rect(g, 0, 3, 16, 1, PAL.wood[1]);
      rect(g, 0, 7, 16, 1, PAL.wood[1]);
      rect(g, 3, 1, 4, 1, PAL.wood[3]);
      rect(g, 10, 5, 3, 1, PAL.wood[3]);
    }),
  ),
};

/** Animate the shared water texture (stepped, call once per frame). */
export function animateWater(t: number): void {
  TEX.water().offset.set(Math.floor(t * 2) / 16, Math.floor(t * 1.3) / 16);
}

// ------------------------------------------------------------------ primitives

/** A box; world-UV'd automatically when any material has a repeating map. */
export function box(
  w: number,
  h: number,
  d: number,
  m: THREE.Material | THREE.Material[],
  x = 0,
  y = 0,
  z = 0,
  parent?: THREE.Object3D,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mats = Array.isArray(m) ? m : [m];
  if (mats.some((mm) => (mm as THREE.MeshToonMaterial).map?.wrapS === THREE.RepeatWrapping)) boxWorldUV(geo, w, h, d);
  const b = new THREE.Mesh(geo, m);
  b.position.set(x, y, z);
  parent?.add(b);
  return b;
}

/**
 * Merge the static child meshes of `parent` that share a material into one mesh per material
 * (fewer draw calls; identical pixels). Only leaf meshes with a single material are merged; the
 * merged mesh sits at identity under `parent`, so `parent` itself may still move or sway.
 */
export function mergeStatic(parent: THREE.Object3D): void {
  parent.updateMatrix();
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  for (const c of parent.children) {
    const m = c as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material) || m.children.length || m.userData.noMask || (m.material as THREE.Material).transparent) continue;
    const list = byMat.get(m.material as THREE.Material) ?? [];
    list.push(m);
    byMat.set(m.material as THREE.Material, list);
  }
  for (const [mat, list] of byMat) {
    if (list.length < 2) continue;
    const parts = list.map((m) => {
      m.updateMatrix();
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      m.geometry.dispose();
      m.removeFromParent();
      return g;
    });
    const n = parts.reduce((a, g) => a + (g.attributes.position as THREE.BufferAttribute).count, 0);
    const out = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
      if (!parts.every((g) => g.attributes[name])) continue;
      const arr = new Float32Array(n * size);
      let o = 0;
      for (const g of parts) {
        const a = g.attributes[name] as THREE.BufferAttribute;
        for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) arr[o++] = a.getComponent(i, k);
      }
      out.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    for (const g of parts) g.dispose();
    parent.add(new THREE.Mesh(out, mat));
  }
}

/** A flat ground plane (world UVs), optionally tagged for seams. */
export function groundPlane(w: number, d: number, mat: THREE.Material, y = 0, tag?: { id: number; prio: number }): THREE.Mesh {
  const m = new THREE.Mesh(planeWorldUV(new THREE.PlaneGeometry(w, d), w, d), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  if (tag) LowResPipeline.mark(m, tag.id, tag.prio);
  return m;
}

/** A ribbon along points on the ground (paths, roads). UVs in metres. */
export function groundStrip(points: readonly THREE.Vector3[], width: number, mat: THREE.Material, y = 0.02, tag: { id: number; prio: number } = { id: GROUND.path, prio: OUTLINE.path }): THREE.Mesh {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let v = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i] as THREE.Vector3;
    const q = points[Math.min(i + 1, points.length - 1)] as THREE.Vector3;
    const o = points[Math.max(i - 1, 0)] as THREE.Vector3;
    const dx = q.x - o.x;
    const dz = q.z - o.z;
    const L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L;
    const nz = dx / L;
    if (i > 0) v += p.distanceTo(points[i - 1] as THREE.Vector3);
    pos.push(p.x + (nx * width) / 2, y, p.z + (nz * width) / 2, p.x - (nx * width) / 2, y, p.z - (nz * width) / 2);
    uv.push(0, v, width, v);
    if (i < points.length - 1) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  LowResPipeline.mark(m, tag.id, tag.prio);
  return m;
}

/** A flat polygon on the ground from [x, z] points (lakes, banks, lawns). */
export function groundShape(pts: readonly (readonly [number, number])[], mat: THREE.Material, y: number, tag?: { id: number; prio: number }): THREE.Mesh {
  const s = new THREE.Shape();
  pts.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
  const geo = new THREE.ShapeGeometry(s);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i));
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  if (tag) LowResPipeline.mark(m, tag.id, tag.prio);
  return m;
}

// ------------------------------------------------------------------ shadows, markers

const shadowTex = lazy(() =>
  decalTex(16, 16, (g) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const dx = (x - 7.5) / 7.5;
        const dy = (y - 7.5) / 7.5;
        if (dx * dx + dy * dy < 1) px(g, x, y, INK);
      }
    }
  }),
);
const shadowMat = lazy(() => new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, opacity: 0.28, depthWrite: false }));

/** A flat blob shadow (one shade), centred on the parent's origin. */
export function blobShadow(rx: number, rz = rx): THREE.Mesh {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2), shadowMat());
  p.rotation.x = -Math.PI / 2;
  p.position.y = 0.035;
  p.userData.noMask = true;
  return p;
}

/** The player's cyan ring. Animate with `ring.scale.setScalar(...)` (stepped). */
export function youRing(): THREE.Mesh {
  const t = decalTex(24, 24, (g) => {
    for (let y = 0; y < 24; y++) {
      for (let x = 0; x < 24; x++) {
        const d = Math.hypot(x - 11.5, y - 11.5);
        if (d > 9 && d < 11.6) px(g, x, y, d < 10.3 ? PAL.you[2] : PAL.you[1]);
      }
    }
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5, fog: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.045;
  m.userData.noMask = true;
  return m;
}

export interface DoorMarker {
  root: THREE.Group;
  /** Floor point for the door tag ("AUDITORIUM · ENTER"). */
  tagAnchor: THREE.Object3D;
  /** Stepped pulse; `progress` 0..1 fills the ring while the player stands in it. */
  update(t: number, progress?: number): void;
  setVisible(v: boolean): void;
}

/** The glowing door ring, beam, gem and chevrons: always the brightest thing on screen. */
export function doorMarker(): DoorMarker {
  const root = new THREE.Group();
  const ringTex = decalTex(32, 32, (g) => {
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const d = Math.hypot(x - 15.5, y - 15.5);
        if (d > 11.5 && d < 15.5) px(g, x, y, d < 12.8 ? PAL.marker[3] : d < 14.2 ? PAL.marker[2] : PAL.marker[1]);
        else if (d < 9.5 && d > 8.2) px(g, x, y, PAL.marker[2]);
      }
    }
  });
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), new THREE.MeshBasicMaterial({ map: ringTex, alphaTest: 0.5, fog: false }));
  // above every ground layer a scene may stack (the hub's apron is at 0.07, its shadows at 0.08):
  // at 0.06 the ring was coplanar with the hub's paths and flashed through them
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.11;
  ring.userData.noMask = true;
  root.add(ring);
  const fill = new THREE.Mesh(new THREE.CircleGeometry(1.1, 16), new THREE.MeshBasicMaterial({ color: hex(PAL.marker[2]), fog: false }));
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.1;
  fill.userData.noMask = true;
  fill.visible = false;
  root.add(fill);
  const beamMat = new THREE.MeshBasicMaterial({ color: hex(PAL.marker[1]), transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.2, 2.6, 8, 1, true), beamMat);
  beam.position.y = 1.3;
  root.add(beam);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), flat({ color: hex(PAL.marker[2]) }));
  gem.position.y = 2.6;
  root.add(gem);
  LowResPipeline.mark(gem, propId(), OUTLINE.prop);
  const chev: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Shape();
    s.moveTo(-0.4, 0);
    s.lineTo(0, -0.34);
    s.lineTo(0.4, 0);
    s.lineTo(0.4, 0.16);
    s.lineTo(0, -0.18);
    s.lineTo(-0.4, 0.16);
    s.lineTo(-0.4, 0);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: hex(PAL.marker[2]), fog: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0.09, 2.35 - i * 0.55);
    m.userData.noMask = true;
    root.add(m);
    chev.push(m);
  }
  const tagAnchor = new THREE.Object3D();
  tagAnchor.position.set(0, 0, 2.05);
  root.add(tagAnchor);
  return {
    root,
    tagAnchor,
    update(t, progress = 0) {
      const pulse = Math.floor(t * 4) % 4; // stepped pulse, no smooth blend
      ring.scale.setScalar(1 + pulse * 0.04);
      beamMat.opacity = 0.14 + pulse * 0.04 + progress * 0.25;
      gem.position.y = 2.6 + Math.round(Math.sin(t * 2) * 3) * 0.05;
      gem.rotation.y = Math.floor(t * 6) * (Math.PI / 12);
      chev.forEach((m, i) => (m.visible = Math.floor(t * 4) % 4 !== 2 - i));
      fill.visible = progress > 0;
      // fill grows in 4 steps
      fill.scale.setScalar(Math.max(0.05, Math.ceil(progress * 4) / 4));
    },
    setVisible(v) {
      root.visible = v;
    },
  };
}

// ------------------------------------------------------------------ scenery

export interface GumTree {
  root: THREE.Group;
  update(t: number): void;
}

/** A gum tree. `dark` for background bush (no shadow, darker leaves). */
const treeMats = lazy(() => ({ bark: step({ map: TEX.bark() }), leaf: step({ map: TEX.leaf() }), leafDark: step({ map: TEX.leafDark() }) }));
const benchMat = lazy(() => step({ map: TEX.wood() }));

export function gumTree(seed = 1, scale = 1, dark = false, outline = true): GumTree {
  const t = new THREE.Group();
  t.scale.setScalar(scale);
  const { bark, leaf, leafDark } = treeMats();
  let s = seed;
  const r = (): number => {
    s = (s * 16807) % 2147483647;
    return (s % 10000) / 10000;
  };
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 4.2, 5), bark);
  trunk.position.y = 2.1;
  trunk.rotation.z = (r() - 0.5) * 0.15;
  t.add(trunk);
  const crown = new THREE.Group();
  crown.position.y = 3.8;
  t.add(crown);
  for (let i = 0; i < 2; i++) {
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.13, 2, 4), bark);
    const a = (i ? 1 : -1) * (0.55 + r() * 0.3);
    br.position.set(Math.sin(a) * 0.6, 0.6, 0);
    br.rotation.z = -a;
    crown.add(br);
  }
  const n = 5 + ((r() * 3) | 0);
  for (let i = 0; i < n; i++) {
    const geo = new THREE.IcosahedronGeometry(0.8 + r() * 0.7, 0);
    geo.computeVertexNormals();
    const c = new THREE.Mesh(geo, dark ? leafDark : r() < 0.3 ? leafDark : leaf);
    const a = r() * Math.PI * 2;
    const d = r() * 1.5;
    c.position.set(Math.cos(a) * d, 1 + r() * 1.6, Math.sin(a) * d * 0.8);
    c.scale.y = 0.62;
    c.rotation.set(r() * 3, r() * 3, r() * 3);
    crown.add(c);
  }
  mergeStatic(crown); // branches + 5-7 leaf clumps -> at most 3 meshes; the crown still sways
  if (outline) LowResPipeline.mark(t, propId(), OUTLINE.tree);
  if (!dark) t.add(blobShadow(2.2, 1.8));
  const ph = r() * 6;
  return {
    root: t,
    update(time) {
      crown.rotation.z = Math.sin(time * 0.9 + ph) * 0.035;
      crown.rotation.x = Math.sin(time * 0.7 + ph * 1.3) * 0.025;
    },
  };
}

/** A park bench (2.2 m long, along x). */
export function bench(): THREE.Group {
  const g = new THREE.Group();
  const plank = benchMat();
  for (let i = 0; i < 3; i++) box(2.2, 0.08, 0.18, plank, 0, 0.62, -0.2 + i * 0.2, g);
  for (let i = 0; i < 2; i++) box(2.2, 0.18, 0.06, plank, 0, 0.95 + i * 0.24, -0.36, g);
  for (const sx of [-0.9, 0.9]) {
    box(0.1, 0.62, 0.5, col(PAL.metal[0]), sx, 0.31, 0, g);
    box(0.1, 0.7, 0.08, col(PAL.metal[0]), sx, 0.95, -0.38, g);
  }
  mergeStatic(g); // 9 boxes -> 2 meshes
  LowResPipeline.mark(g, propId(), OUTLINE.prop);
  g.add(blobShadow(1.2, 0.8));
  return g;
}

/** A noticeboard plastered with flyers. */
export function noticeboard(): THREE.Group {
  const g = new THREE.Group();
  const cork = decalTex(32, 24, (c) => {
    rect(c, 0, 0, 32, 24, PAL.wood[2]);
    const fly = [[PAL.flyer[0], 1, 1, 9, 11], [PAL.flyer[5], 11, 2, 8, 10], [PAL.flyer[1], 20, 1, 10, 8], [PAL.flyer[2], 2, 13, 8, 10], [PAL.flyer[3], 11, 13, 9, 9], [PAL.flyer[4], 21, 10, 9, 12]] as const;
    for (const [cc, x, y, w, h] of fly) {
      rect(c, x, y, w, h, cc);
      for (let ly = y + 2; ly < y + h - 1; ly += 3) rect(c, x + 1, ly, w - 3, 1, INK);
      px(c, x + (w >> 1), y, PAL.metal[2]);
    }
  });
  const post = col(PAL.wood[1]);
  box(0.16, 2.6, 0.16, post, -1.05, 1.3, 0, g);
  box(0.16, 2.6, 0.16, post, 1.05, 1.3, 0, g);
  box(2.3, 1.5, 0.12, col(PAL.wood[0]), 0, 1.65, 0, g);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.3), step({ map: cork }));
  face.position.set(0, 1.62, 0.1);
  g.add(face);
  box(2.6, 0.12, 0.5, col(PAL.wood[1]), 0, 2.62, 0.05, g).rotation.x = -0.25;
  mergeStatic(g);
  LowResPipeline.mark(g, propId(), OUTLINE.prop);
  g.add(blobShadow(1.3, 0.7));
  return g;
}

/**
 * A building sign: bitmap lettering on a dark board, one texel per game pixel at hub zoom.
 * Returns a plane `width` metres wide; height follows the texture aspect.
 */
export function signBoard(text: string, width = 6.4, colours: { bg?: string; fg?: string } = {}): THREE.Mesh {
  const tw = textWidth(text, BODY) + 8;
  const tex = decalTex(tw, 11, (g, w, h) => {
    rect(g, 0, 0, w, h, colours.bg ?? PAL.wood[0]);
    rect(g, 0, 0, w, 1, PAL.wood[1]);
    rect(g, 0, h - 1, w, 1, INK);
    drawText(g, text, (w - textWidth(text, BODY)) >> 1, 2, colours.fg ?? PAL.marker[2]);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, (width * 11) / tw), flat({ map: tex }));
  return m;
}

export interface BuildingOptions {
  w: number;
  h: number;
  d: number;
  /** Wall finish. */
  wall?: 'brick' | 'concrete';
  roof?: 'tan' | 'green';
  /** Strip windows per storey on the front (+z) face. */
  storeys?: number;
  /** Door on the front face at this x offset (m), or null. */
  doorX?: number | null;
  sign?: string;
}

/**
 * A simple campus block (flat roof, fascia, window bands, glazed door). The front faces +z.
 * Use as a starting point: the hub agent composes the real map from these.
 */
export function building(o: BuildingOptions): THREE.Group {
  const g = new THREE.Group();
  const wall = step({ map: o.wall === 'concrete' ? TEX.concrete() : TEX.brick() });
  const roof = step({ map: o.roof === 'green' ? TEX.roofGreen() : TEX.roof() });
  const conc = step({ map: TEX.concrete() });
  box(o.w, o.h, o.d, [wall, wall, roof, wall, wall, wall], 0, o.h / 2, 0, g);
  box(o.w + 0.4, 0.6, o.d + 0.4, conc, 0, o.h + 0.05, 0, g);
  box(o.w + 0.2, 0.12, o.d + 0.2, roof, 0, o.h + 0.4, 0, g);
  const glass = proud(PAL.glass[1], 2);
  const frame = proud(PAL.concrete[3], 1);
  const storeys = o.storeys ?? Math.max(1, Math.round(o.h / 2.8));
  for (let i = 0; i < storeys; i++) {
    const y = 1.9 + i * 2.6;
    if (y > o.h - 0.8) break;
    box(o.w - 1.2, 1.1, 0.2, frame, 0, y, o.d / 2 + 0.02, g);
    box(o.w - 1.5, 0.8, 0.25, glass, 0, y, o.d / 2 + 0.06, g); // 0.065 m proud of the frame
  }
  if (o.doorX !== null && o.doorX !== undefined) {
    box(2.4, 2.8, 0.15, frame, o.doorX, 1.4, o.d / 2 + 0.05, g);
    box(2.0, 2.55, 0.2, proud(PAL.glass[2], 2), o.doorX, 1.3, o.d / 2 + 0.11, g);
    box(2.0, 0.2, 0.22, flat({ color: hex(PAL.marker[2]) }), o.doorX, 2.3, o.d / 2 + 0.17, g);
  }
  if (o.sign) {
    const s = signBoard(o.sign, Math.min(o.w - 1, 6.4));
    s.position.set(o.doorX ?? 0, Math.min(o.h - 0.6, 3.6), o.d / 2 + 0.3);
    g.add(s);
  }
  return g;
}
