/**
 * Stepped-light materials (ported from concepts/retro/engine/materials.js): lighting quantised
 * into 4 flat bands (toon gradient map) plus PS1-style vertex snapping to the low-res grid.
 * Shading produces clean bands, never speckle. Use `step` for lit surfaces and `flat` for unlit
 * ones (signs, glows, the door marker).
 */
import * as THREE from 'three';

const ramp = new THREE.DataTexture(new Uint8Array([40, 120, 200, 255]), 4, 1, THREE.RedFormat);
ramp.magFilter = THREE.NearestFilter;
ramp.minFilter = THREE.NearestFilter;
ramp.generateMipmaps = false;
ramp.needsUpdate = true;

/** Half the world grid size; updated by the pipeline on resize. */
export const snapUniform = { value: new THREE.Vector2(130, 281) };
/**
 * Snap only vertices in front of the camera: dividing by w <= 0 (behind the eye) tore large ground
 * and merged meshes into wedges.
 *
 * Flat ground is NOT snapped. Snapping moves xy but keeps depth, so each triangle's depth plane
 * tilts by up to half a pixel. Stacked ground layers (grass, path, water, shadows, rings) sit only
 * centimetres apart and are triangulated differently, so the tilt made them z-fight in diagonal
 * wedges that came and went as the camera moved. Up-facing faces within GROUND_BAND of y = 0 keep
 * their exact position, so those layers keep their true depth order.
 */
export const GROUND_BAND = 0.25;
export const SNAP_GLSL = `
  #ifdef USE_INSTANCING
    bool ncGround = false;
  #else
    bool ncGround = abs(normalize(mat3(modelMatrix) * normal).y) > 0.99 && abs((modelMatrix * vec4(position, 1.0)).y) < ${GROUND_BAND.toFixed(2)};
  #endif
  if (gl_Position.w > 0.0 && !ncGround) gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w;`;

export function withSnap<M extends THREE.Material>(m: M): M {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnap = snapUniform;
    sh.vertexShader = 'uniform vec2 uSnap;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + SNAP_GLSL);
  };
  return m;
}

const cache = new Map<string, THREE.MeshToonMaterial>();

export type StepOptions = THREE.MeshToonMaterialParameters;

/** Banded-light material from a palette colour or a palette texture. Colour-only ones are shared. */
export function step(o: StepOptions): THREE.MeshToonMaterial {
  const key = o.map ? null : JSON.stringify(o);
  if (key) {
    const hit = cache.get(key);
    if (hit) return hit;
  }
  const m = withSnap(new THREE.MeshToonMaterial({ gradientMap: ramp, ...o }));
  if (key) cache.set(key, m);
  return m;
}

/** Unlit flat material (signs, glows, the marker). */
export function flat(o: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial {
  return withSnap(new THREE.MeshBasicMaterial(o));
}

/** Shared colour material from a palette hex string. */
export const col = (c: string): THREE.MeshToonMaterial => step({ color: parseInt(c.slice(1), 16) });
/** Lit material from a palette texture. */
export const tex = (map: THREE.Texture): THREE.MeshToonMaterial => step({ map });
