// Texture factory: tiny canvases painted only with palette colours, NearestFilter, no mipmaps.
// World textures use metre UVs and one shared texel density (TEXELS_PER_M) so ground, walls and props share a pixel scale.
import * as THREE from '../../node_modules/three/build/three.module.js';
export const TEXELS_PER_M = 8;

let s = 1977;
export const rnd = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const pick = (a) => a[Math.floor(rnd() * a.length)];
export const reseed = (v) => { s = v; };

function finish(c, decal) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace;
  if (decal) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
  else { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(TEXELS_PER_M / c.width, TEXELS_PER_M / c.height); }
  return t;
}
/** World texture (UVs in metres). */
export function worldTex(w, h, draw) { const c = canvas(w, h); draw(c.getContext('2d'), w, h); return finish(c, false); }
/** Decal texture (UVs 0..1 over the face): faces, signs, shirt prints. */
export function decalTex(w, h, draw) { const c = canvas(w, h); draw(c.getContext('2d'), w, h); return finish(c, true); }
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return c; }

export const px = (g, x, y, col) => { g.fillStyle = col; g.fillRect(x, y, 1, 1); };
export const rect = (g, x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };

/** Rewrite a BoxGeometry's UVs into metres so world textures keep TEXELS_PER_M on every face. */
export function boxWorldUV(geo, w, h, d) {
  const uv = geo.attributes.uv; const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]); }
  uv.needsUpdate = true; return geo;
}
/** Rewrite a PlaneGeometry's UVs into metres. */
export function planeWorldUV(geo, w, h) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h); uv.needsUpdate = true; return geo; }
