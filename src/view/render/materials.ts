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
/**
 * Snapped vertices SLIDE IN THEIR OWN FACE PLANE: the vertex moves to where the view ray through
 * the snapped pixel meets the plane (vertex, normal). Snapping xy alone keeps the old depth, which
 * tilts every face's depth plane by up to half a pixel of slope (several centimetres on a wall seen
 * from above), so glass, frames, sills and signs a few centimetres proud of a wall z-fought through
 * it as the camera moved. In-plane sliding leaves each face's depth exactly as unsnapped.
 * Falls back to the plain snap for instanced meshes, orthographic cameras and grazing faces.
 * `mv` names the view-space position (vec4) in the host shader.
 */
export const snapGlsl = (mv: string): string => `
  #ifdef USE_INSTANCING
    bool ncGround = false;
  #else
    bool ncGround = abs(normalize(mat3(modelMatrix) * normal).y) > 0.99 && abs((modelMatrix * vec4(position, 1.0)).y) < ${GROUND_BAND.toFixed(2)};
  #endif
  if (gl_Position.w > 0.0 && !ncGround) {
    vec2 ncS = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap;
    bool ncSlid = false;
    #ifndef USE_INSTANCING
    if (projectionMatrix[3][3] == 0.0 && dot(normal, normal) > 0.25) {
      vec3 ncN = normalize(normalMatrix * normal);
      // the view ray through the snapped pixel (off-centre projections included)
      vec3 ncR = vec3((ncS.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (ncS.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0);
      float ncD = dot(ncR, ncN);
      if (abs(ncD) > 0.2 * length(ncR)) {
        float ncK = dot(${mv}.xyz, ncN) / ncD;
        if (ncK > 0.0 && abs(ncK + ${mv}.z) < 0.6) {
          // accept only if it really lands on the snapped pixel (guards any unusual projection)
          vec4 ncP = projectionMatrix * vec4(ncR * ncK, 1.0);
          if (ncP.w > 0.0 && all(lessThan(abs(ncP.xy / ncP.w - ncS) * uSnap, vec2(0.01)))) {
            gl_Position = ncP;
            ncSlid = true;
          }
        }
      }
    }
    #endif
    if (!ncSlid) gl_Position.xy = ncS * gl_Position.w;
  }`;
/** The snap for three's built-in materials (after `project_vertex`). */
export const SNAP_GLSL = snapGlsl('mvPosition');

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

/**
 * A colour material for thin layers that sit on a wall (window frames: `layer` 1, glass on the
 * frame: 2, anything on the glass: 3). Each layer is pulled a little towards the camera in depth
 * (polygonOffset), on top of standing proud, so it can never lose the depth test to what is behind.
 */
export const proud = (c: string, layer = 1): THREE.MeshToonMaterial =>
  step({ color: parseInt(c.slice(1), 16), polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -4 * layer });
