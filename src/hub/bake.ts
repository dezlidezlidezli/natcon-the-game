/**
 * Static batching for the campus: every mesh that never moves is baked into a handful of merged
 * meshes, one per (material look, outline tag, spatial cell). Colour-only materials collapse into
 * one vertex-coloured material, so a whole cell of boxes is a single draw call.
 *
 * Fading (a building or tree between the camera and the player) no longer needs one material per
 * object: every baked material carries a world-space screen-door test against a few shared fade
 * boxes (`FadeBoxes`), so any region can fade inside a merged mesh.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LowResPipeline } from '../view/render/pipeline';
import { GROUND, propId } from '../view/render/props';
import { flat, step } from '../view/render/materials';

// ------------------------------------------------------------------ world-space fade boxes

export const FADE_SLOTS = 6;

/**
 * Shared uniforms: up to FADE_SLOTS boxes (x0, z0, x1, z1), a top height and an opacity each.
 * A fading box eases to FADE_ALPHA (smooth see-through, no dither) and back; a "full" box hides
 * what is inside it outright (a closed door leaf while its moving copy slides).
 */
export const FADE_ALPHA = 0.25;
/** Opacity steps per unit while a box eases (FADE_ALPHA is a whole step: 3 of 12). */
const FADE_STEPS = 12;
export class FadeBoxes {
  readonly boxes = { value: Array.from({ length: FADE_SLOTS }, () => new THREE.Vector4(1, 1, -1, -1)) };
  readonly tops = { value: new Array<number>(FADE_SLOTS).fill(-1) };
  readonly alphas = { value: new Array<number>(FADE_SLOTS).fill(1) };
  /**
   * The player's ellipse in render-target pixels (centre x, y, radius x, y; gl_FragCoord space).
   * Faded (see-through) fragments inside it are dropped, so a faded roof or wall never washes the
   * player out: the player shows solid through any faded occluder. Solid scenery is untouched.
   */
  readonly hole = { value: new THREE.Vector4(-1e4, -1e4, 1, 1) };
  private owner: (object | null)[] = new Array<object | null>(FADE_SLOTS).fill(null);
  private want = new Array<number>(FADE_SLOTS).fill(1);
  /** The eased opacity; `alphas` publishes it in FADE_STEPS steps (see tick). */
  private eased = new Array<number>(FADE_SLOTS).fill(1);
  private last = 0;

  /** Turn a box on or off for `who`; returns false when every slot is taken. */
  set(who: object, on: boolean, b: { x0: number; z0: number; x1: number; z1: number; y1: number }, full = false): boolean {
    const i = this.owner.indexOf(who);
    if (!on) {
      if (i >= 0) {
        if (full) this.free(i);
        else this.want[i] = 1; // eases back, then frees the slot
      }
      return true;
    }
    if (i >= 0) {
      this.want[i] = FADE_ALPHA;
      return true;
    }
    const j = this.owner.indexOf(null);
    if (j < 0) return false;
    this.owner[j] = who;
    this.boxes.value[j]!.set(b.x0, b.z0, b.x1, b.z1);
    this.tops.value[j] = b.y1 + (full ? 1000 : 0);
    this.want[j] = full ? 1 : FADE_ALPHA;
    this.alphas.value[j] = 1;
    this.eased[j] = 1;
    return true;
  }

  private free(i: number): void {
    this.owner[i] = null;
    this.boxes.value[i]!.set(1, 1, -1, -1);
    this.tops.value[i] = -1;
    this.alphas.value[i] = 1;
    this.eased[i] = 1;
    this.want[i] = 1;
  }

  /** Ease the opacities (about a quarter of a second each way). */
  tick(t: number): void {
    const dt = this.last ? Math.min(0.1, Math.max(0, t - this.last)) : 0;
    this.last = t;
    for (let i = 0; i < FADE_SLOTS; i++) {
      if (!this.owner[i] || this.tops.value[i]! > 500) continue;
      const a = this.eased[i]!;
      const w = this.want[i]!;
      const n = w < a ? Math.max(w, a - dt * 3) : Math.min(w, a + dt * 3);
      this.eased[i] = n;
      // Published in whole steps (9 over the quarter second), not every frame: a continuously
      // easing see-through blend wobbled single colour channels by 1/255 up and down from frame
      // to frame (the flicker guard's hub-walk blips inside a fading building). Steps also keep
      // the colour pass (ncA < 0.999) and the outline clip (< 0.98) switching on the same frame.
      this.alphas.value[i] = n === w ? w : Math.round(n * FADE_STEPS) / FADE_STEPS;
      if (w === 1 && n >= 1) this.free(i);
    }
  }
}

const FADE_VERT_HEAD = 'varying vec3 vFadeW;\n';
const FADE_VERT = '\nvFadeW = (modelMatrix * vec4(transformed, 1.0)).xyz;';
const FADE_FRAG_HEAD = `uniform vec4 uFadeB[${FADE_SLOTS}]; uniform float uFadeY[${FADE_SLOTS}]; uniform float uFadeA[${FADE_SLOTS}]; uniform vec4 uFadeHole; varying vec3 vFadeW;\n`;
// a top above 500 means "hide fully" (top - 1000); otherwise the box's opacity applies
const FADE_FRAG = `
  float ncA = 1.0;
  for (int i = 0; i < ${FADE_SLOTS}; i++) {
    vec4 b = uFadeB[i];
    float top = uFadeY[i];
    bool full = top > 500.0;
    if (full) top -= 1000.0;
    if (vFadeW.x > b.x && vFadeW.x < b.z && vFadeW.z > b.y && vFadeW.z < b.w && vFadeW.y < top) {
      if (full) { if (vFadeW.y > 0.1) discard; }
      else if (vFadeW.y > 0.15) ncA = min(ncA, uFadeA[i]);
    }
  }
  // (ground layers never fade: a faded path or apron showed as a pale ghost rectangle)
  if (ncA < 0.999) {
    vec2 hq = (gl_FragCoord.xy - uFadeHole.xy) / uFadeHole.zw;
    if (dot(hq, hq) < 1.0) discard;
  }`;

/** A clone of `m` that also screen-doors wherever a fade box is on (and, given an atlas, samples it). */
export function fadeable<M extends THREE.Material>(m: M, fade: FadeBoxes, atlas: Atlas | null = null): M {
  const c = m.clone() as M;
  // drawn in the blended pass (after characters) so a faded region shows what it covers
  c.transparent = true;
  const base = m.onBeforeCompile.bind(m);
  c.onBeforeCompile = (sh, r) => {
    base(sh, r);
    sh.uniforms.uFadeB = fade.boxes;
    sh.uniforms.uFadeY = fade.tops;
    sh.uniforms.uFadeA = fade.alphas;
    sh.uniforms.uFadeHole = fade.hole;
    let vs = FADE_VERT_HEAD + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>' + FADE_VERT + (atlas ? ATLAS_VERT : ''));
    let fs = FADE_FRAG_HEAD + sh.fragmentShader.replace('void main() {', 'void main() {' + FADE_FRAG).replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.a *= ncA;');
    if (atlas) {
      sh.uniforms.uAtlas = atlas.uniform;
      sh.uniforms.uAtlasSize = atlas.size;
      vs = ATLAS_VERT_HEAD + vs;
      fs = ATLAS_FRAG_HEAD + fs.replace('#include <map_fragment>', ATLAS_FRAG);
    }
    sh.vertexShader = vs;
    sh.fragmentShader = fs;
  };
  c.customProgramCacheKey = () => (atlas ? 'hubfade4a' : 'hubfade4');
  return c;
}

// ------------------------------------------------------------------ texture atlas

const ATLAS_VERT_HEAD = 'attribute vec4 aTile; varying vec4 vTile; varying vec2 vAUv;\n';
const ATLAS_VERT = '\nvTile = aTile; vAUv = uv;';
const ATLAS_FRAG_HEAD = 'uniform sampler2D uAtlas; uniform vec2 uAtlasSize; varying vec4 vTile; varying vec2 vAUv;\n';
// tile = (x, y, w, h) in atlas pixels from the top-left; a negative w means clamp (a decal), else repeat.
// The source textures were flipY'd, so rows are read bottom-up.
const ATLAS_FRAG = `
  {
    vec2 sz = abs(vTile.zw);
    vec2 f = vTile.z < 0.0 ? clamp(vAUv, 0.0, 0.9999) : fract(vAUv);
    vec2 q = floor(f * sz);
    vec2 p = vec2(vTile.x + q.x, vTile.y + sz.y - 1.0 - q.y) + 0.5;
    diffuseColor *= texture2D(uAtlas, p / uAtlasSize);
  }`;

/**
 * All the small world textures in one canvas, so textured and colour-only scenery share one
 * material (vertex colour x atlas tile). Tiles are packed on shelves; a white tile serves the
 * colour-only parts.
 */
export class Atlas {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;
  readonly uniform: { value: THREE.Texture };
  readonly size: { value: THREE.Vector2 };
  private tiles = new Map<THREE.Texture, [number, number, number, number] | null>();
  private x = 0;
  private y = 0;
  private rowH = 0;
  readonly white: [number, number, number, number];

  constructor(readonly W = 256, readonly H = 256) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d') as CanvasRenderingContext2D;
    this.ctx.imageSmoothingEnabled = false;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.flipY = false;
    this.texture.magFilter = this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = THREE.NoColorSpace;
    this.uniform = { value: this.texture };
    this.size = { value: new THREE.Vector2(W, H) };
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillRect(0, 0, 2, 2);
    this.white = [0, 0, 2, 2];
    this.x = 4;
    this.rowH = 2;
  }

  /** The tile for a texture (null if it cannot go in: too big, not a canvas, atlas full). */
  tile(t: THREE.Texture): [number, number, number, number] | null {
    if (this.tiles.has(t)) return this.tiles.get(t)!;
    const img = t.image as HTMLCanvasElement | undefined;
    let out: [number, number, number, number] | null = null;
    if (img && img.width && img.width <= 64 && img.height <= 64 && t.flipY && img instanceof HTMLCanvasElement) {
      if (this.x + img.width > this.W) {
        this.x = 0;
        this.y += this.rowH + 1;
        this.rowH = 0;
      }
      if (this.y + img.height <= this.H) {
        this.ctx.drawImage(img, this.x, this.y);
        const clamp = t.wrapS !== THREE.RepeatWrapping;
        out = [this.x, this.y, clamp ? -img.width : img.width, img.height];
        this.x += img.width + 1;
        this.rowH = Math.max(this.rowH, img.height);
        this.texture.needsUpdate = true;
      }
    }
    this.tiles.set(t, out);
    return out;
  }
}

// ------------------------------------------------------------------ baking

interface Part {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  mask: { id: number; prio: number } | null;
}

const GROUND_IDS = new Set<number>(Object.values(GROUND));

/** Is `o` or any ancestor (below `root`) marked dynamic? */
function hasFlag(o: THREE.Object3D, root: THREE.Object3D, flag: string): boolean {
  for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent) if (p.userData[flag]) return true;
  return false;
}
const isDynamic = (o: THREE.Object3D, root: THREE.Object3D): boolean => hasFlag(o, root, 'dynamic');

/** Material "look" key and the shared material that draws it. */
interface Look {
  key: string;
  mat: THREE.Material;
  vc: THREE.Color | null;
  tile?: [number, number, number, number];
  uvm?: THREE.Matrix3;
}

function lookOf(m: THREE.Material, fade: FadeBoxes | null, cache: Map<string, THREE.Material>, atlas: Atlas | null = null): Look {
  const anyM = m as THREE.MeshToonMaterial & THREE.MeshBasicMaterial;
  const po = m.polygonOffset ? `${m.polygonOffsetFactor},${m.polygonOffsetUnits}` : '-';
  if (atlas && fade && m.type === 'MeshToonMaterial' && !m.transparent && !m.alphaTest && m.side === THREE.FrontSide) {
    const tile = anyM.map ? atlas.tile(anyM.map) : atlas.white;
    if (tile) {
      const key = `atlas|${po}`;
      let mat = cache.get(key);
      if (!mat) {
        mat = fadeable(step({ color: 0xffffff, vertexColors: true, ...(m.polygonOffset ? { polygonOffset: true, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits } : {}) }), fade, atlas);
        cache.set(key, mat);
      }
      let uvm: THREE.Matrix3 | undefined;
      if (anyM.map) {
        anyM.map.updateMatrix();
        uvm = anyM.map.matrix.clone();
      }
      return { key, mat, vc: anyM.color ?? new THREE.Color(1, 1, 1), tile, uvm };
    }
  }
  const common = `${m.type}|${po}|${m.side}|${m.transparent ? m.opacity : 1}|${m.alphaTest}|${m.depthWrite}|${anyM.fog}`;
  let key: string;
  let vc: THREE.Color | null = null;
  if (!anyM.map) {
    key = `vc|${common}`;
    vc = anyM.color ?? new THREE.Color(1, 1, 1);
  } else key = `map|${anyM.map.uuid}|${anyM.color?.getHex() ?? ''}|${common}`;
  let mat = cache.get(key);
  if (!mat) {
    if (vc) {
      const o = {
        color: 0xffffff,
        vertexColors: true,
        side: m.side,
        transparent: m.transparent,
        opacity: m.opacity,
        alphaTest: m.alphaTest,
        depthWrite: m.depthWrite,
        ...(m.polygonOffset ? { polygonOffset: true, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits } : {}),
      };
      const base = m.type === 'MeshBasicMaterial' ? flat(o) : step(o);
      mat = fade ? fadeable(base, fade) : base;
    } else mat = fade ? fadeable(m, fade) : m;
    cache.set(key, mat);
  }
  return { key, mat, vc };
}

/** Same attribute set on every part (position, normal, uv, color, aTile), non-indexed. */
function normalise(g: THREE.BufferGeometry, color: THREE.Color | null, look?: Look): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') n.deleteAttribute(k);
  const count = n.attributes.position!.count;
  if (!n.attributes.normal) n.computeVertexNormals();
  if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  const c = new Float32Array(count * 3);
  const col = color ?? new THREE.Color(1, 1, 1);
  for (let i = 0; i < count; i++) {
    c[i * 3] = col.r;
    c[i * 3 + 1] = col.g;
    c[i * 3 + 2] = col.b;
  }
  n.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const tl = new Float32Array(count * 4);
  if (look?.tile) for (let i = 0; i < count; i++) tl.set(look.tile, i * 4);
  n.setAttribute('aTile', new THREE.BufferAttribute(tl, 4));
  if (look?.uvm) {
    const uv = n.attributes.uv as THREE.BufferAttribute;
    const v = new THREE.Vector2();
    for (let i = 0; i < uv.count; i++) {
      v.fromBufferAttribute(uv, i).applyMatrix3(look.uvm);
      uv.setXY(i, v.x, v.y);
    }
  }
  n.morphAttributes = {};
  n.clearGroups();
  return n;
}

/**
 * Bake every static mesh under `scene` (anything not under a `userData.dynamic` object) into
 * merged meshes per look, outline tag and `cell`-metre square. Non-ground outline ids are pooled
 * per cell and outline priority (outlines between merged neighbours of one cell are dropped;
 * outlines against ground, characters and moving things stay).
 * Materials left on dynamic meshes are swapped for fadeable clones too.
 */
export function bakeStatic(scene: THREE.Scene, fade: FadeBoxes, cell = 24): { meshes: number; parts: number } {
  scene.updateMatrixWorld(true);
  const atlas = new Atlas();
  const cache = new Map<string, THREE.Material>();
  const clones = new Map<THREE.Material, THREE.Material>();
  const buckets = new Map<string, Part[]>();
  const ids = new Map<string, number>();
  const victims: THREE.Mesh[] = [];
  const tmp = new THREE.Box3();
  const ctr = new THREE.Vector3();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (o as THREE.SkinnedMesh).isSkinnedMesh || (o as THREE.InstancedMesh).isInstancedMesh) return;
    if (isDynamic(o, scene)) {
      // moving parts stay separate but still fade with the box they sit in
      // (`noFade` parts keep their own materials: their colours are changed at run time)
      if (hasFlag(o, scene, 'noFade')) return;
      const sw = (m: THREE.Material): THREE.Material => {
        let c = clones.get(m);
        if (!c) clones.set(m, (c = fadeable(m, fade)));
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(sw) : sw(mesh.material);
      return;
    }
    victims.push(mesh);
    const g0 = mesh.geometry;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = Array.isArray(mesh.material) && g0.groups.length ? g0.groups : [{ start: 0, count: g0.index ? g0.index.count : g0.attributes.position!.count, materialIndex: 0 }];
    const md = o.userData.mask as { id: number; prio: number } | undefined;
    const noMask = !!o.userData.noMask;
    tmp.setFromObject(mesh);
    tmp.getCenter(ctr);
    const cellKey = `${Math.floor((ctr.x + 500) / cell)},${Math.floor((ctr.z + 500) / cell)}`;
    let mask: { id: number; prio: number } | null = null;
    if (!noMask && md) {
      if (GROUND_IDS.has(md.id)) mask = md;
      else {
        const k = `${cellKey}|${md.prio}`;
        let id = ids.get(k);
        if (id === undefined) ids.set(k, (id = propId()));
        mask = { id, prio: md.prio };
      }
    }
    for (const gr of groups) {
      const m = mats[gr.materialIndex ?? 0];
      if (!m || !m.visible) continue;
      let g = g0;
      if (groups.length > 1 || gr.start !== 0) {
        // one material group of a multi-material geometry
        const src = g0.index ? g0.toNonIndexed() : g0;
        g = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(src.attributes)) {
          const at = a as THREE.BufferAttribute;
          g.setAttribute(k, new THREE.BufferAttribute((at.array as Float32Array).slice(gr.start * at.itemSize, (gr.start + gr.count) * at.itemSize), at.itemSize));
        }
      }
      const look = lookOf(m, fade, cache, atlas);
      const part = normalise(g, look.vc, look);
      if (g !== g0) g.dispose();
      part.applyMatrix4(mesh.matrixWorld);
      const key = `${look.key}|${mask ? `${mask.id}:${mask.prio}` : 'n'}|${cellKey}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = []));
      b.push({ geo: part, mat: look.mat, mask });
    }
  });
  for (const v of victims) {
    v.parent?.remove(v);
    v.geometry.dispose();
  }
  let meshes = 0;
  let parts = 0;
  for (const list of buckets.values()) {
    const g = mergeGeometries(list.map((p) => p.geo), false);
    for (const p of list) p.geo.dispose();
    if (!g) continue;
    g.computeBoundingSphere();
    const first = list[0]!;
    const m = new THREE.Mesh(g, first.mat);
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    if (first.mask) LowResPipeline.mark(m, first.mask.id, first.mask.prio);
    else m.userData.noMask = true;
    // ground first in the blended pass, so a faded building shows the ground behind it
    m.renderOrder = !first.mask || GROUND_IDS.has(first.mask.id) ? -1 : 0;
    scene.add(m);
    meshes++;
    parts += list.length;
  }
  return { meshes, parts };
}

/**
 * Merge a small moving group (a padlock, a gate leaf, a pickup) into one mesh per look, in the
 * group's own space, so it costs one or two draw calls instead of one per box. Outline tags of the
 * first mesh carry over.
 */
export function bakeLocal(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const cache = new Map<string, THREE.Material>();
  const buckets = new Map<string, { geos: THREE.BufferGeometry[]; mat: THREE.Material; src: THREE.Mesh }>();
  const victims: THREE.Mesh[] = [];
  const rel = new THREE.Matrix4();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || o === root || Array.isArray(mesh.material)) return;
    const look = lookOf(mesh.material, null, cache);
    const key = `${look.key}|${o.userData.noMask ? 'n' : 'm'}`;
    const part = normalise(mesh.geometry, look.vc);
    rel.multiplyMatrices(inv, mesh.matrixWorld);
    part.applyMatrix4(rel);
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { geos: [], mat: look.mat, src: mesh }));
    b.geos.push(part);
    victims.push(mesh);
  });
  for (const v of victims) {
    v.parent?.remove(v);
    v.geometry.dispose();
  }
  for (const b of buckets.values()) {
    const g = mergeGeometries(b.geos, false);
    for (const p of b.geos) p.dispose();
    if (!g) continue;
    const m = new THREE.Mesh(g, b.mat);
    m.userData = { ...b.src.userData };
    root.add(m);
  }
}
