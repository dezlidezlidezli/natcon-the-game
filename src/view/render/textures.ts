/**
 * Procedural pixel-texture factory (ported from concepts/retro/engine/textures.js). Textures are
 * tiny canvases painted ONLY with palette colours as flat fills with 1-pixel grout/edge lines:
 * no noise fills, no dither. NearestFilter, no mipmaps.
 *
 * World textures use metre UVs at one shared texel density (TEXELS_PER_M) so ground, walls and
 * props share a pixel scale; use boxWorldUV / planeWorldUV on their geometry. Decal textures
 * span 0..1 over a face (faces, signs, shirt prints).
 */
import * as THREE from 'three';
import { createRng, type Rng } from '../../sim/rng';

export const TEXELS_PER_M = 8;

type G2 = CanvasRenderingContext2D;

/** Cosmetic RNG for texture details. Seeded, so textures are identical every load. */
let texRng: Rng = createRng(1977);
export const reseedTextures = (seed: number): void => {
  texRng = createRng(seed);
};
export const rnd = (): number => texRng.next();
export const pick = <T>(a: readonly T[]): T => texRng.pick(a);

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  (c.getContext('2d') as G2).imageSmoothingEnabled = false;
  return c;
}

function finish(c: HTMLCanvasElement, decal: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace;
  if (decal) {
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  } else {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(TEXELS_PER_M / c.width, TEXELS_PER_M / c.height);
  }
  return t;
}

/** World texture (UVs in metres, repeats). */
export function worldTex(w: number, h: number, draw: (g: G2, w: number, h: number) => void): THREE.CanvasTexture {
  const c = makeCanvas(w, h);
  draw(c.getContext('2d') as G2, w, h);
  return finish(c, false);
}

/** Decal texture (UVs 0..1 over the face). */
export function decalTex(w: number, h: number, draw: (g: G2, w: number, h: number) => void): THREE.CanvasTexture {
  const c = makeCanvas(w, h);
  draw(c.getContext('2d') as G2, w, h);
  return finish(c, true);
}

export const px = (g: G2, x: number, y: number, c: string): void => {
  g.fillStyle = c;
  g.fillRect(x, y, 1, 1);
};
export const rect = (g: G2, x: number, y: number, w: number, h: number, c: string): void => {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
};

/** Rewrite a BoxGeometry's UVs into metres so world textures keep TEXELS_PER_M on every face. */
export function boxWorldUV(geo: THREE.BoxGeometry, w: number, h: number, d: number): THREE.BoxGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]] as const;
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      const [a, b] = dims[f] as readonly [number, number];
      uv.setXY(i, uv.getX(i) * a, uv.getY(i) * b);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/** Rewrite a PlaneGeometry's UVs into metres. */
export function planeWorldUV(geo: THREE.PlaneGeometry, w: number, h: number): THREE.PlaneGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  uv.needsUpdate = true;
  return geo;
}
