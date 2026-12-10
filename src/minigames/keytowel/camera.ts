/**
 * Key AND Towel camera fit: shared by the view and keytowel.test.ts (which projects every cover at
 * 390 and 320 wide). Three.js maths only, no DOM.
 */
import * as THREE from 'three';
import type { Frame } from '../../view/frame';
import type { Cover } from './sim';

export const STAGE_METRES = 10.5; // floor metres across the stage width at its centre
const ELEVATION = (58 * Math.PI) / 180;
export const FOV = 40;
/** Covers are drawn at this scale; a stage point's cover sits 10 stage px lower (its footprint). */
export const COVER_SCALE = 1.45;
export const COVER_DROP_PX = 10;
/** Unscaled extents of each cover prop (props3d.ts), rounded out a little (m). */
export const COVER_EXTENT: Record<Cover, { x0: number; x1: number; z0: number; z1: number; h: number }> = {
  doona: { x0: -0.98, x1: 0.98, z0: -0.82, z1: 0.82, h: 0.7 },
  bags: { x0: -0.88, x1: 0.88, z0: -0.62, z1: 0.72, h: 1.6 },
  pizza: { x0: -0.95, x1: 0.95, z0: -0.95, z1: 0.95, h: 0.52 },
  laundry: { x0: -0.92, x1: 0.92, z0: -0.77, z1: 0.77, h: 0.97 },
};
/** Height (m) a hopping cover reaches mid-shove (coverPos().hop = 1). */
export const HOP_METRES = 1.1;

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

/** Stage point -> floor point (y = 0). */
export function stageToFloorAt(camera: THREE.PerspectiveCamera, f: Frame, x: number, y: number, out = new THREE.Vector3()): THREE.Vector3 {
  const cssX = (f.stage.x + x) * f.ui.css;
  const cssY = (f.stage.y + y) * f.ui.css;
  ndc.set((cssX / f.cssW) * 2 - 1, -((cssY / f.cssH) * 2 - 1));
  ray.setFromCamera(ndc, camera);
  if (!ray.ray.intersectPlane(floor, out)) out.set(0, 0, 0);
  return out;
}

/** World point -> stage point. */
export function worldToStageAt(camera: THREE.PerspectiveCamera, f: Frame, v: THREE.Vector3): { x: number; y: number } {
  const p = v.clone().project(camera);
  return { x: ((p.x * 0.5 + 0.5) * f.cssW) / f.ui.css - f.stage.x, y: ((-p.y * 0.5 + 0.5) * f.cssH) / f.ui.css - f.stage.y };
}

/** Place the camera so the stage's width spans STAGE_METRES of floor, looking down at 58 degrees. */
export function fitRoomCamera(camera: THREE.PerspectiveCamera, f: Frame): void {
  camera.fov = FOV;
  camera.aspect = f.cssW / f.cssH;
  const frac = (180 * f.ui.css) / f.cssW;
  const d = STAGE_METRES / (frac * 2 * Math.tan(((FOV / 2) * Math.PI) / 180) * camera.aspect);
  camera.position.set(0, Math.sin(ELEVATION) * d, Math.cos(ELEVATION) * d);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  const c = stageToFloorAt(camera, f, 90, 150);
  camera.position.x -= c.x;
  camera.position.z -= c.z;
  camera.updateMatrixWorld(true);
}

/** Stage-px box of a cover of this kind drawn at stage point p, lifted `lift` metres. */
export function coverScreenBox(
  camera: THREE.PerspectiveCamera, f: Frame, kind: Cover, p: { x: number; y: number }, lift = 0,
): { x0: number; y0: number; x1: number; y1: number } {
  const at = stageToFloorAt(camera, f, p.x, p.y + COVER_DROP_PX);
  const e = COVER_EXTENT[kind];
  const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const v = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    v.set(at.x + (i & 1 ? e.x1 : e.x0) * COVER_SCALE, lift + (i & 2 ? e.h * COVER_SCALE : 0), at.z + (i & 4 ? e.z1 : e.z0) * COVER_SCALE);
    const s = worldToStageAt(camera, f, v);
    r.x0 = Math.min(r.x0, s.x);
    r.x1 = Math.max(r.x1, s.x);
    r.y0 = Math.min(r.y0, s.y);
    r.y1 = Math.max(r.y1, s.y);
  }
  return r;
}
