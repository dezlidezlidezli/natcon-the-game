// Light-step (toon) materials: lighting is quantised into 4 flat bands, plus PS1-style vertex snapping
// to the low-res pixel grid. Shading produces clean bands, never speckle.
import * as THREE from '../../node_modules/three/build/three.module.js';

const ramp = new THREE.DataTexture(new Uint8Array([40, 120, 200, 255]), 4, 1, THREE.RedFormat);
ramp.magFilter = ramp.minFilter = THREE.NearestFilter; ramp.generateMipmaps = false; ramp.needsUpdate = true;

export const snapUniform = { value: new THREE.Vector2(130, 281) };
const SNAP = 'gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w;';
export function withSnap(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnap = snapUniform;
    sh.vertexShader = 'uniform vec2 uSnap;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + SNAP);
  };
  return m;
}
const cache = new Map();
/** Banded-light material; `color` hex or `map` texture. Reused per key. */
export function step(o) {
  const key = o.map ? null : JSON.stringify(o);
  if (key && cache.has(key)) return cache.get(key);
  const m = withSnap(new THREE.MeshToonMaterial({ gradientMap: ramp, ...o }));
  if (key) cache.set(key, m);
  return m;
}
/** Unlit flat material (signs, glows, the marker). */
export function flat(o) { return withSnap(new THREE.MeshBasicMaterial(o)); }
export const SNAP_GLSL = SNAP;
