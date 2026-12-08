/**
 * Character builder (ported from concepts/retro/scene.js `person`). Blocky delegates with big
 * heads, flat pixel faces, per-faction colour blocks readable by silhouette at hub zoom, a blob
 * shadow and an outline id. Name tags are drawn separately (tags.ts) from `character.tag`.
 *
 * Faction looks (DECISIONS.md "Look"):
 *   unity      navy tee with a wide pale chest band (UNITY '26)
 *   left       cream shirt with a red pocket square (enlarged so it reads at hub zoom)
 *   salt       charcoal top with a bold black-and-white check keffiyeh (drawn plainly)
 *   grassroots green tee and a canvas tote
 *   regional   red-brown check flannel
 *   observer   grey tee with a big OBSERVER card on the lanyard
 *   media      purple jacket, press pass, cap, notepad (filming is banned)
 *   liberal    pale blue button shirt
 * Non-faction NPCs: secretariat (hi-vis "please be kind" vest), security (dark uniform, cap),
 * delegate (plain tee, no tag).
 */
import * as THREE from 'three';
import type { FactionId } from '../../sim/ids';
import type { Look } from '../../sim/save';
import { createRng } from '../../sim/rng';
import { INK, PAL } from './palette';
import { BODY, TINY, drawText, textWidth } from './font';
import { px, rect } from './textures';
import { step } from './materials';
import { LowResPipeline, OUTLINE } from './pipeline';
import { blobShadow } from './props';
import { KIND_TAGS, LOOKS, type CharacterKind, type TagSpec } from './looks';

export { KIND_TAGS, LOOKS, type CharacterKind, type TagSpec };

export type Pose = 'idle' | 'walk' | 'argue' | 'placard' | 'notepad' | 'papers' | 'wave' | 'cheer';
export type Mouth = 'smile' | 'flat' | 'shout' | 'o';

export interface CharacterOptions {
  kind: CharacterKind;
  /** Optional look; anything missing is rolled from `seed`. */
  look?: Partial<Look>;
  /** Seed for rolled looks (skin, hair) and idle phase. */
  seed?: number;
  /** Tag override: a TagSpec, a text (kind colours), or null for none. */
  tag?: TagSpec | string | null;
  pose?: Pose;
  mouth?: Mouth;
  /** Adds the cyan lanyard (the player). */
  player?: boolean;
  /** Overall scale (default 1.15 as in the reference scene). */
  scale?: number;
  /** Height of the blob shadow (default 0.035): raise it above the tallest ground layer of the scene. */
  shadowY?: number;
}

export interface Character {
  readonly kind: CharacterKind;
  readonly id: number;
  readonly root: THREE.Group;
  readonly body: THREE.Group;
  readonly head: THREE.Group;
  readonly armL: THREE.Group;
  readonly armR: THREE.Group;
  readonly legL: THREE.Group;
  readonly legR: THREE.Group;
  /** Name-tag anchor above the head (world position via getWorldPosition). */
  readonly anchor: THREE.Object3D;
  tag: TagSpec | null;
  pose: Pose;
  /** Advance idle/walk animation. `t` in seconds; `speed` 0..1 blends in the walk cycle. */
  update(t: number, speed?: number): void;
  /** Swap the face expression. */
  setMouth(m: Mouth): void;
  dispose(): void;
}

let nextCharacterId = 1;
/** Outline ids 1..999 are reserved for characters. */
const allocId = (): number => {
  const id = nextCharacterId;
  nextCharacterId = (nextCharacterId % 999) + 1;
  return id;
};

const SHIRT = (k: CharacterKind): { base: string; dark: string } => ({ base: LOOKS[k].shirt, dark: LOOKS[k].dark });

interface FaceSpec {
  skin: string;
  hair: string;
  style: number;
  glasses: boolean;
  mouth: Mouth;
}

// ------------------------------------------------------------------ the shared character atlas
//
// Every character is ONE skinned mesh (one draw call per pass) with ONE shared material: all of
// its boxes are merged into a geometry whose faces sample either a 4x4 colour swatch or a decal
// (face, shirt print, keffiyeh, placard) packed into a shared atlas page. The six animated parts
// (body, head, arms, legs) stay Groups and drive the mesh as skinning bones, so poses, attached
// props (`armR.add(gavel)`) and the exported Character shape work exactly as before.

type G2 = CanvasRenderingContext2D;
interface Decal {
  key: string;
  w: number;
  h: number;
  draw: (g: G2) => void;
}
/** A box face paint: a palette colour ('#rrggbb') or a decal spanning the face. */
type Paint = string | Decal;
interface Slot {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

const decal = (key: string, w: number, h: number, draw: (g: G2) => void): Decal => ({ key, w, h, draw });

const PAGE = 512;
class AtlasPage {
  readonly canvas = document.createElement('canvas');
  private readonly g: G2;
  readonly tex: THREE.CanvasTexture;
  readonly mat: THREE.MeshToonMaterial;
  private slots = new Map<string, Slot>();
  private x = 0;
  private y = 0;
  private rowH = 0;
  constructor(readonly index: number) {
    this.canvas.width = this.canvas.height = PAGE;
    this.g = this.canvas.getContext('2d') as G2;
    this.g.imageSmoothingEnabled = false;
    const t = new THREE.CanvasTexture(this.canvas);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    this.tex = t;
    this.mat = step({ map: t });
  }
  private static size(p: Paint): [number, number] {
    return typeof p === 'string' ? [4, 4] : [p.w + 2, p.h + 2];
  }
  private static key(p: Paint): string {
    return typeof p === 'string' ? p : p.key;
  }
  /** Shelf placement; `commit` false only tests. */
  private place(w: number, h: number, commit: boolean, cur = { x: this.x, y: this.y, rowH: this.rowH }): [number, number] | null {
    if (cur.x + w > PAGE) {
      cur.y += cur.rowH;
      cur.x = 0;
      cur.rowH = 0;
    }
    if (cur.y + h > PAGE || w > PAGE) return null;
    const at: [number, number] = [cur.x, cur.y];
    cur.x += w;
    cur.rowH = Math.max(cur.rowH, h);
    if (commit) {
      this.x = cur.x;
      this.y = cur.y;
      this.rowH = cur.rowH;
    }
    return at;
  }
  /** True if every paint is already here or still fits. */
  fits(paints: readonly Paint[]): boolean {
    const cur = { x: this.x, y: this.y, rowH: this.rowH };
    const seen = new Set<string>();
    for (const p of paints) {
      const k = AtlasPage.key(p);
      if (this.slots.has(k) || seen.has(k)) continue;
      seen.add(k);
      const [w, h] = AtlasPage.size(p);
      if (!this.place(w, h, false, cur)) return false;
    }
    return true;
  }
  slot(p: Paint): Slot {
    const k = AtlasPage.key(p);
    let s = this.slots.get(k);
    if (s) return s;
    const [w, h] = AtlasPage.size(p);
    const at = this.place(w, h, true);
    if (!at) throw new Error('character atlas page full');
    const [x, y] = at;
    if (typeof p === 'string') {
      rect(this.g, x, y, 4, 4, p);
      // sample the swatch centre (u0 == u1): the face is one flat colour
      const u = (x + 2) / PAGE;
      const v = 1 - (y + 2) / PAGE;
      s = { u0: u, v0: v, u1: u, v1: v };
    } else {
      const c = document.createElement('canvas');
      c.width = p.w;
      c.height = p.h;
      const cg = c.getContext('2d') as G2;
      cg.imageSmoothingEnabled = false;
      p.draw(cg);
      // 1 px gutter repeating the edge texels, so nearest sampling at a face edge never bleeds
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) this.g.drawImage(c, x + 1 + ox, y + 1 + oy);
      s = { u0: (x + 1) / PAGE, v0: 1 - (y + 1 + p.h) / PAGE, u1: (x + 1 + p.w) / PAGE, v1: 1 - (y + 1) / PAGE };
    }
    this.slots.set(k, s);
    this.tex.needsUpdate = true;
    return s;
  }
}
const pages: AtlasPage[] = [];
/** The page all of `paints` fit on (the newest page, or a fresh one). */
function pageFor(paints: readonly Paint[], current?: AtlasPage): AtlasPage {
  if (current && current.fits(paints)) return current;
  let p = pages[pages.length - 1];
  if (!p || !p.fits(paints)) {
    p = new AtlasPage(pages.length);
    pages.push(p);
  }
  return p;
}

function faceTex(f: FaceSpec): Decal {
  return decal(`face:${f.skin}${f.hair}${f.style}${f.glasses ? 1 : 0}${f.mouth}`, 8, 8, (g) => {
      rect(g, 0, 0, 8, 8, f.skin);
      rect(g, 0, 0, 8, f.style === 1 ? 3 : f.style === 2 ? 1 : 2, f.hair);
      if (f.glasses) {
        rect(g, 1, 3, 6, 2, INK);
        px(g, 2, 3, PAL.glass[2]);
        px(g, 5, 3, PAL.glass[2]);
      } else {
        px(g, 2, 3, PAL.paper);
        px(g, 5, 3, PAL.paper);
        px(g, 2, 4, INK);
        px(g, 5, 4, INK);
      }
      const lip = '#5a1418';
      if (f.mouth === 'shout') {
        rect(g, 3, 5, 2, 2, lip);
        px(g, 3, 5, PAL.paper);
      } else if (f.mouth === 'smile') {
        px(g, 2, 5, lip);
        rect(g, 3, 6, 2, 1, lip);
        px(g, 5, 5, lip);
      } else if (f.mouth === 'o') {
        rect(g, 3, 5, 2, 2, lip);
      } else rect(g, 3, 6, 2, 1, lip);
  });
}
const sideTex = (f: FaceSpec): Decal =>
  decal(`side:${f.skin}${f.hair}${f.style}`, 8, 8, (g) => {
      rect(g, 0, 0, 8, 8, f.skin);
      rect(g, 0, 0, 8, f.style === 2 ? 1 : 3, f.hair);
      if (f.style !== 2) rect(g, 0, 0, 4, 5, f.hair);
      if (f.style === 1) rect(g, 0, 0, 3, 8, f.hair);
  });
const backTex = (f: FaceSpec): Decal =>
  decal(`back:${f.skin}${f.hair}${f.style}`, 8, 8, (g) => {
      rect(g, 0, 0, 8, f.style === 1 ? 8 : f.style === 2 ? 2 : 6, f.hair);
      if (f.style !== 1) rect(g, 0, f.style === 2 ? 2 : 6, 8, f.style === 2 ? 6 : 2, f.skin);
  });

const tinyFont = TINY;

/** Shirt front decal: where each faction's colour block lives. */
function shirtFront(kind: CharacterKind): Decal {
  return decal(`shirt:${kind}`, 24, 24, (g) => {
      const { base, dark } = SHIRT(kind);
      rect(g, 0, 0, 24, 24, base);
      rect(g, 9, 0, 6, 2, dark);
      rect(g, 10, 2, 4, 1, dark);
      switch (kind) {
        case 'unity':
          // wide pale chest band carrying the big lettering
          rect(g, 0, 6, 24, 13, PAL.unity[2]);
          drawText(g, 'UNITY', (24 - textWidth('UNITY', tinyFont)) >> 1, 7, PAL.unity[0], { font: tinyFont });
          drawText(g, "'26", (24 - textWidth("'26", tinyFont)) >> 1, 13, PAL.unity[0], { font: tinyFont });
          break;
        case 'left':
          // button placket and a bigger red pocket square (reads at hub zoom)
          rect(g, 11, 3, 1, 21, dark);
          for (let y = 5; y < 24; y += 5) px(g, 12, y, dark);
          rect(g, 13, 5, 10, 10, PAL.left[2]);
          rect(g, 13, 5, 10, 1, '#8e1219');
          drawText(g, 'SL', 15, 8, PAL.left[1], { font: tinyFont });
          break;
        case 'regional':
          for (let i = 0; i < 24; i += 4) {
            rect(g, i, 0, 2, 24, PAL.regional[0]);
            rect(g, 0, i, 24, 2, PAL.regional[0]);
          }
          rect(g, 11, 3, 2, 21, PAL.regional[2]);
          break;
        case 'observer':
          rect(g, 9, 0, 1, 8, PAL.you[0]);
          rect(g, 14, 0, 1, 8, PAL.you[0]);
          rect(g, 5, 8, 14, 11, PAL.paper);
          rect(g, 5, 8, 14, 2, PAL.flyer[2]);
          drawText(g, 'OBS', 7, 12, INK, { font: tinyFont });
          break;
        case 'media':
        case 'reporter':
          rect(g, 3, 7, 8, 9, PAL.paper);
          rect(g, 3, 7, 8, 2, PAL.flyer[0]);
          rect(g, 4, 11, 6, 1, INK);
          rect(g, 4, 13, 4, 1, INK);
          rect(g, 6, 0, 1, 7, PAL.paper);
          rect(g, 13, 0, 1, 24, dark);
          break;
        case 'liberal':
          rect(g, 11, 3, 1, 21, PAL.liberal[0]);
          for (let y = 5; y < 24; y += 5) px(g, 12, y, PAL.liberal[0]);
          rect(g, 0, 0, 24, 1, PAL.liberal[2]);
          rect(g, 8, 0, 8, 3, PAL.liberal[2]);
          break;
        case 'secretariat':
          rect(g, 0, 10, 24, 3, PAL.paper);
          drawText(g, 'BE KIND', 0, 16, INK, { font: tinyFont });
          break;
        case 'security':
        case 'guard':
          rect(g, 3, 6, 6, 4, PAL.marker[1]);
          rect(g, 0, 20, 24, 2, INK);
          break;
        case 'grassroots':
          rect(g, 4, 7, 16, 9, PAL.grassroots[2]);
          drawText(g, 'GRASS', 3, 9, PAL.grassroots[0], { font: tinyFont });
          break;
        default:
          break;
      }
  });
}

const keffiyehTex = (): Decal =>
  decal('keffiyeh', 9, 9, (g) => {
      rect(g, 0, 0, 9, 9, PAL.paper);
      for (let i = 0; i < 9; i += 3) {
        rect(g, i, 0, 1, 9, INK);
        rect(g, 0, i, 9, 1, INK);
      }
      rect(g, 0, 8, 9, 1, INK);
  });

const placardTex = (): Decal =>
  decal('placard', 40, 24, (g) => {
    rect(g, 0, 0, 40, 24, PAL.paper);
    rect(g, 0, 0, 40, 3, PAL.flyer[0]);
    rect(g, 0, 21, 40, 3, PAL.flyer[0]);
    ['FREE', 'EDUCATION'].forEach((t, i) => drawText(g, t, (40 - textWidth(t, TINY)) >> 1, 6 + i * 7, INK, { font: TINY }));
  });

/** A box to merge: a placeholder node carries its transform in the part hierarchy. */
interface BoxSpec {
  w: number;
  h: number;
  d: number;
  /** Paint per BoxGeometry face: +x, -x, +y, -y, +z (front), -z. */
  faces: Paint[];
  node: THREE.Object3D;
  /** Filled at bake time: transform relative to the character root, and the bone it rides on. */
  rel?: THREE.Matrix4;
  bone?: number;
}

function box(w: number, h: number, d: number, m: Paint | Paint[], x: number, y: number, z: number, parent: THREE.Object3D, specs: BoxSpec[]): THREE.Object3D {
  const node = new THREE.Object3D();
  node.position.set(x, y, z);
  parent.add(node);
  specs.push({ w, h, d, faces: Array.isArray(m) ? m : [m, m, m, m, m, m], node });
  return node;
}

/** Unit box template (positions, normals, uvs, index) shared by every bake. */
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const _s = new THREE.Matrix4();

function bakeGeometry(specs: readonly BoxSpec[], page: AtlasPage): THREE.BufferGeometry {
  const P = unitBox.attributes.position as THREE.BufferAttribute;
  const N = unitBox.attributes.normal as THREE.BufferAttribute;
  const U = unitBox.attributes.uv as THREE.BufferAttribute;
  const I = unitBox.index as THREE.BufferAttribute;
  const nv = P.count;
  const pos = new Float32Array(specs.length * nv * 3);
  const nor = new Float32Array(specs.length * nv * 3);
  const uv = new Float32Array(specs.length * nv * 2);
  const si = new Uint16Array(specs.length * nv * 4);
  const sw = new Float32Array(specs.length * nv * 4);
  const idx = new Uint16Array(specs.length * I.count);
  specs.forEach((b, k) => {
    const m = _s.makeScale(b.w, b.h, b.d).premultiply(b.rel as THREE.Matrix4);
    _nm.getNormalMatrix(b.rel as THREE.Matrix4);
    const slots = b.faces.map((f) => page.slot(f));
    for (let i = 0; i < nv; i++) {
      const o = k * nv + i;
      _v.fromBufferAttribute(P, i).applyMatrix4(m).toArray(pos, o * 3);
      _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize().toArray(nor, o * 3);
      const sl = slots[Math.floor(i / 4)] as Slot;
      uv[o * 2] = sl.u0 + U.getX(i) * (sl.u1 - sl.u0);
      uv[o * 2 + 1] = sl.v0 + U.getY(i) * (sl.v1 - sl.v0);
      si[o * 4] = b.bone ?? 0;
      sw[o * 4] = 1;
    }
    for (let j = 0; j < I.count; j++) idx[k * I.count + j] = I.getX(j) + k * nv;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** Baked geometries shared by identical characters (same kind, look, face, pose), ref-counted. */
const geoCache = new Map<string, { geo: THREE.BufferGeometry; refs: number }>();
function acquireGeometry(key: string, specs: readonly BoxSpec[], page: AtlasPage): THREE.BufferGeometry {
  const k = `${page.index}|${key}`;
  let e = geoCache.get(k);
  if (!e) {
    e = { geo: bakeGeometry(specs, page), refs: 0 };
    e.geo.userData.ncShared = k;
    geoCache.set(k, e);
  }
  e.refs++;
  return e.geo;
}
function releaseGeometry(geo: THREE.BufferGeometry): void {
  const k = geo.userData.ncShared as string | undefined;
  const e = k ? geoCache.get(k) : undefined;
  if (!e || e.geo !== geo) return;
  if (--e.refs <= 0) {
    geoCache.delete(k as string);
    geo.dispose();
  }
}

/** Build a character. Add `character.root` to your scene; call `update(t)` every frame. */
export function makeCharacter(o: CharacterOptions): Character {
  const kind = o.kind;
  const rng = createRng(o.seed ?? 1);
  const look: Look = {
    skin: o.look?.skin ?? rng.int(0, PAL.skin.length - 1),
    hair: o.look?.hair ?? rng.int(0, 3),
    hairStyle: o.look?.hairStyle ?? rng.int(0, 2),
    glasses: o.look?.glasses ?? rng.chance(0.25),
    tote: o.look?.tote ?? (kind === 'grassroots' || rng.chance(0.15)),
  };
  const skinC = PAL.skin[look.skin % PAL.skin.length] as string;
  const hairC = PAL.hair[look.hair % PAL.hair.length] as string;
  const face: FaceSpec = { skin: skinC, hair: hairC, style: look.hairStyle % 4, glasses: look.glasses, mouth: o.mouth ?? 'smile' };

  const root = new THREE.Group();
  root.scale.setScalar(o.scale ?? 1.15);
  const body = new THREE.Group();
  root.add(body);
  const specs: BoxSpec[] = [];
  const skin = skinC;
  const pants = LOOKS[kind].pants;
  const shoe = INK;
  const leg = (sx: number): THREE.Group => {
    const p = new THREE.Group();
    p.position.set(sx * 0.15, 0.8, 0);
    body.add(p);
    box(0.26, 0.72, 0.28, pants, 0, -0.36, 0, p, specs);
    box(0.3, 0.12, 0.38, shoe, 0, -0.74, 0.04, p, specs);
    return p;
  };
  const legL = leg(-1);
  const legR = leg(1);
  const { base } = SHIRT(kind);
  const shirt = base;
  const front = shirtFront(kind);
  box(0.72, 0.72, 0.4, [shirt, shirt, shirt, shirt, front, shirt], 0, 1.16, 0, body, specs);
  const arm = (sx: number): THREE.Group => {
    const p = new THREE.Group();
    p.position.set(sx * 0.46, 1.46, 0);
    body.add(p);
    box(0.22, 0.36, 0.24, kind === 'secretariat' ? PAL.flyer[2] : shirt, 0, -0.16, 0, p, specs);
    box(0.19, 0.36, 0.21, skin, 0, -0.5, 0, p, specs);
    return p;
  };
  const armL = arm(-1);
  const armR = arm(1);
  box(0.24, 0.1, 0.24, skin, 0, 1.55, 0, body, specs);
  const head = new THREE.Group();
  head.position.y = 1.9;
  body.add(head);
  const hairM = hairC;
  const headFaces: Paint[] = [sideTex(face), sideTex(face), hairM, skin, faceTex(face), backTex(face)];
  const headBox = specs.length;
  box(0.66, 0.62, 0.6, headFaces, 0, 0, 0, head, specs);
  if (face.style !== 2) box(0.7, 0.14, 0.64, hairM, 0, 0.34, -0.02, head, specs);
  if (face.style === 1) box(0.7, 0.56, 0.12, hairM, 0, -0.08, -0.29, head, specs);
  if (face.style === 3) box(0.28, 0.24, 0.24, hairM, 0, 0.5, -0.12, head, specs);

  // ---- faction props
  if (kind === 'salt') {
    const kM = keffiyehTex();
    box(0.9, 0.26, 0.52, kM, 0, 1.53, 0, body, specs);
    box(0.42, 0.5, 0.08, kM, -0.14, 1.22, 0.22, body, specs).rotation.z = 0.16;
    box(0.34, 0.4, 0.08, kM, 0.18, 1.28, -0.22, body, specs);
    for (let i = 0; i < 4; i++) box(0.04, 0.1, 0.04, INK, -0.28 + i * 0.08, 0.93, 0.25, body, specs);
  }
  if (kind === 'media' || kind === 'reporter' || kind === 'security' || kind === 'guard') {
    const capM = kind === 'media' ? PAL.media[0] : PAL.guard[0];
    box(0.72, 0.14, 0.68, capM, 0, 0.36, 0, head, specs);
    box(0.56, 0.06, 0.32, capM, 0, 0.3, 0.44, head, specs);
  }
  if (kind === 'media' || kind === 'reporter') {
    armL.rotation.x = -0.8;
    box(0.28, 0.36, 0.05, PAL.paper, 0, -0.64, 0.14, armL, specs).rotation.x = 0.6;
    box(0.28, 0.07, 0.06, PAL.media[0], 0, -0.49, 0.2, armL, specs).rotation.x = 0.6;
  }
  if (look.tote) {
    const tote = box(0.36, 0.42, 0.1, PAL.concrete[3], 0.5, 0.95, 0.02, body, specs);
    box(0.05, 0.4, 0.05, PAL.concrete[1], 0.48, 1.3, 0.02, body, specs);
    tote.rotation.z = 0.05;
  }
  if (o.player) {
    const ly = PAL.you[1];
    box(0.07, 0.44, 0.05, ly, -0.13, 1.33, 0.21, body, specs).rotation.z = -0.35;
    box(0.07, 0.44, 0.05, ly, 0.13, 1.33, 0.21, body, specs).rotation.z = 0.35;
    box(0.22, 0.28, 0.05, PAL.paper, 0, 1.05, 0.22, body, specs);
    box(0.22, 0.08, 0.06, ly, 0, 1.16, 0.225, body, specs);
  }
  if (o.pose === 'placard') {
    armR.rotation.x = -0.35;
    armR.rotation.z = 0.12;
    const pl = new THREE.Group();
    pl.position.set(0, -0.62, 0.05);
    armR.add(pl);
    box(0.07, 1.7, 0.07, PAL.wood[2], 0, 0.7, 0, pl, specs);
    const bm = PAL.concrete[3];
    box(1.05, 0.63, 0.05, [bm, bm, bm, bm, placardTex(), bm], 0, 1.55, 0.05, pl, specs);
    armL.rotation.x = -0.6;
    const bundle = new THREE.Group();
    bundle.position.set(0, -0.58, 0.14);
    armL.add(bundle);
    for (let i = 0; i < 4; i++) box(0.3, 0.07, 0.4, i === 3 ? PAL.flyer[0] : PAL.paper, 0, i * 0.07, 0, bundle, specs);
  }
  if (o.pose === 'papers') {
    armL.rotation.x = -1.0;
    armR.rotation.x = -1.0;
    const papers = new THREE.Group();
    papers.position.set(0, 0.98, 0.45);
    body.add(papers);
    for (let i = 0; i < 4; i++) box(0.5, 0.06, 0.38, i % 2 ? PAL.paper : PAL.concrete[3], 0, i * 0.065, 0, papers, specs).rotation.y = (i - 1.5) * 0.06;
    box(0.5, 0.06, 0.38, PAL.flyer[1], 0.03, 0.27, 0, papers, specs).rotation.y = 0.2;
  }

  // ---- bake: every box into one skinned mesh on the six part bones
  const bones: THREE.Object3D[] = [body, head, armL, armR, legL, legR];
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  for (const b of specs) {
    b.rel = new THREE.Matrix4().multiplyMatrices(rootInv, b.node.matrixWorld);
    let n: THREE.Object3D | null = b.node.parent;
    while (n && !bones.includes(n)) n = n.parent;
    b.bone = n ? bones.indexOf(n) : 0;
    b.node.removeFromParent();
  }
  const geoKey = `${kind}|${skinC}${hairC}${face.style}${face.glasses ? 1 : 0}|${look.tote ? 1 : 0}${o.player ? 1 : 0}|${o.pose ?? 'idle'}`;
  const allPaints = (): Paint[] => specs.flatMap((b) => b.faces);
  let page = pageFor(allPaints());
  const mesh = new THREE.SkinnedMesh(acquireGeometry(`${geoKey}|${face.mouth}`, specs, page), page.mat);
  root.add(mesh);
  mesh.bind(new THREE.Skeleton(bones as unknown as THREE.Bone[]));
  // A posed limb can poke past the bind-pose bounds: cull on a generous sphere.
  mesh.geometry.computeBoundingSphere();
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.4, 0), 2.6);

  const anchor = new THREE.Object3D();
  anchor.position.y = 2.55;
  root.add(anchor);
  const shadow = blobShadow(0.55, 0.45);
  if (o.shadowY !== undefined) shadow.position.y = o.shadowY;
  root.add(shadow);

  const id = allocId();
  LowResPipeline.mark(root, id, OUTLINE.character);

  const tagIn = o.tag;
  const kindTag = KIND_TAGS[kind];
  const tag: TagSpec | null =
    tagIn === null ? null : typeof tagIn === 'string' ? { text: tagIn, bg: kindTag?.bg ?? PAL.ui.chip, fg: kindTag?.fg ?? PAL.paper } : tagIn ?? kindTag;
  const ph = rng.range(0, 6);
  const swap = rng.chance(0.5);

  const c: Character = {
    kind,
    id,
    root,
    body,
    head,
    armL,
    armR,
    legL,
    legR,
    anchor,
    tag,
    pose: o.pose ?? 'idle',
    update(t, speed = 0) {
      const s = t * 2.4 + ph;
      body.position.y = Math.abs(Math.sin(s)) * 0.06 * (1 - speed);
      head.rotation.z = Math.sin(s * 0.5) * 0.05;
      if (speed > 0.05) {
        const w = Math.sin(t * 11) * 0.7 * speed;
        legL.rotation.x = w;
        legR.rotation.x = -w;
        if (c.pose !== 'papers' && c.pose !== 'placard') {
          armL.rotation.x = -w * 0.8;
          armR.rotation.x = w * 0.8;
        }
        body.position.y = Math.abs(Math.sin(t * 11)) * 0.08 * speed;
        return;
      }
      legL.rotation.x = 0;
      legR.rotation.x = 0;
      switch (c.pose) {
        case 'argue': {
          const A = swap ? armL : armR;
          const B = swap ? armR : armL;
          A.rotation.x = -1.9 + Math.sin(t * 5 + ph) * 0.55;
          A.rotation.z = swap ? -0.2 : 0.2;
          B.rotation.x = -0.5 + Math.sin(t * 3.3 + ph) * 0.35;
          B.rotation.z = swap ? 0.25 : -0.25;
          body.rotation.x = 0.08 + Math.sin(t * 5 + ph) * 0.04;
          head.rotation.y = Math.sin(t * 3 + ph) * 0.12;
          break;
        }
        case 'placard':
          armR.rotation.x = -0.35 + Math.sin(t * 1.8 + ph) * 0.12;
          head.rotation.y = Math.sin(t * 0.9) * 0.2;
          break;
        case 'notepad':
          armR.rotation.x = -1.2 + Math.sin(t * 6 + ph) * 0.1;
          head.rotation.y = Math.sin(t * 0.8) * 0.25;
          break;
        case 'wave':
          armR.rotation.z = 2.6 + Math.sin(t * 8 + ph) * 0.35;
          break;
        case 'cheer':
          armL.rotation.z = -2.7 + Math.sin(t * 7 + ph) * 0.2;
          armR.rotation.z = 2.7 - Math.sin(t * 7 + ph) * 0.2;
          body.position.y = Math.abs(Math.sin(t * 7 + ph)) * 0.12;
          break;
        case 'papers':
          break;
        default:
          if (kind !== 'media' && kind !== 'reporter') {
            armL.rotation.x = 0;
            armR.rotation.x = 0;
          }
          head.rotation.y = Math.sin(t * 0.7 + ph) * 0.15;
      }
    },
    setMouth(m) {
      if (m === face.mouth) return;
      face.mouth = m;
      (specs[headBox] as BoxSpec).faces[4] = faceTex(face);
      page = pageFor(allPaints(), page);
      const old = mesh.geometry;
      mesh.geometry = acquireGeometry(`${geoKey}|${face.mouth}`, specs, page);
      mesh.material = page.mat;
      releaseGeometry(old);
    },
    dispose() {
      root.traverse((obj) => {
        const ms = obj as THREE.Mesh;
        if (ms.isMesh && ms !== mesh) ms.geometry.dispose();
      });
      releaseGeometry(mesh.geometry);
      mesh.skeleton.dispose();
      root.removeFromParent();
    },
  };
  return c;
}

/** The character kind for a player faction (identity today, kept as a seam). */
export const kindForFaction = (f: FactionId): CharacterKind => f;

/** Pixel width of a name tag for layout (tags.ts draws it). */
export const tagWidth = (t: TagSpec): number => textWidth(t.text, BODY) + 6;
