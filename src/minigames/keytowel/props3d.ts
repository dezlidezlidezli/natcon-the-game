/**
 * Key AND Towel 3D set: the FedLiving room (carpet, walls, the hand-in door) and one chunky prop
 * per hiding spot, in the hub's house style (stepped light, palette textures, ink outlines).
 * Every prop faces +z (the camera) and has its origin at the centre of its floor footprint.
 */
import * as THREE from 'three';
import {
  INK, LowResPipeline, OUTLINE, PAL, TEX, blobShadow, box, col, groundPlane, propId, px, rect, signBoard, step, worldTex,
} from '../../view/render';
import { mergeStatic } from '../../view/render/props';
import type { Cover } from './sim';

const lazy = <T>(f: () => T): (() => T) => {
  let v: T | undefined;
  return () => (v ??= f());
};

/** Owned textures (disposed with the view). */
export const KT_TEX = {
  carpet: lazy(() =>
    worldTex(16, 16, (g) => {
      // muted grey-green carpet, low contrast (Calm: colour is kept for the spots)
      rect(g, 0, 0, 16, 16, PAL.roofGreen[0]);
      for (const [x, y] of [[2, 3], [9, 1], [13, 7], [5, 10], [11, 13], [1, 14], [7, 6]] as const) px(g, x, y, PAL.roofGreen[1]);
    }),
  ),
  wall: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.concrete[3]);
      rect(g, 0, 15, 16, 1, PAL.concrete[2]);
      px(g, 4, 6, PAL.concrete[2]);
      px(g, 11, 10, PAL.concrete[2]);
    }),
  ),
};

function finish(g: THREE.Group, shadowW: number, shadowD: number): THREE.Group {
  mergeStatic(g); // one draw call per material
  LowResPipeline.mark(g, propId(), OUTLINE.prop);
  g.add(blobShadow(shadowW, shadowD));
  return g;
}

/**
 * One cover the roommate throws over a spot. About 1.9 m across so it hides the spot fully; each
 * kind has its own silhouette and colour. Rooms 4-5 repeat a kind (look-alike pairs): the twin
 * (variant 1) is the same kind in a slightly different shade with its own trim, so the two read as
 * two separate things that look alike, never as one shape. Extents stay inside camera.ts's
 * COVER_EXTENT.
 */
export function coverProp(kind: Cover, variant: 0 | 1 = 0): THREE.Group {
  const g = new THREE.Group();
  const twin = variant === 1;
  switch (kind) {
    case 'doona': {
      const body = col(twin ? PAL.liberal[0] : PAL.flyer[2]);
      const trim = col(twin ? PAL.marker[2] : PAL.paper);
      box(1.9, 0.32, 1.6, body, 0, 0.16, 0, g);
      box(1.7, 0.18, 1.3, body, 0.05, 0.4, -0.05, g);
      box(1.92, 0.06, 0.18, trim, 0, 0.33, 0.35, g);
      box(1.92, 0.06, 0.18, trim, 0, 0.33, -0.35, g);
      if (twin) box(0.18, 0.06, 1.3, trim, 0.55, 0.5, -0.05, g); // a cross stripe: plaid, not plain
      box(0.9, 0.24, 0.6, col(PAL.paper), -0.4, 0.55, -0.35, g); // a pillow
      return finish(g, 1.1, 0.95);
    }
    case 'bags': {
      box(1.7, 0.7, 0.9, col(twin ? PAL.unity[1] : PAL.unity[0]), 0, 0.35, 0.25, g); // duffel
      box(1.2, 0.08, 0.08, col(PAL.metal[0]), 0, 0.74, 0.25, g);
      const tote = col(twin ? PAL.grassroots[1] : PAL.grassroots[2]);
      box(1.0, 0.9, 0.5, tote, -0.2, 0.75, -0.35, g); // tote
      box(0.08, 0.4, 0.06, tote, -0.55, 1.35, -0.35, g);
      box(0.08, 0.4, 0.06, tote, 0.15, 1.35, -0.35, g);
      box(0.78, 0.08, 0.06, tote, -0.2, 1.55, -0.35, g);
      if (twin) box(0.3, 0.36, 0.06, col(PAL.marker[1]), 0.55, 0.45, 0.71, g); // a luggage tag
      return finish(g, 1.1, 0.8);
    }
    case 'pizza': {
      const card = col(twin ? PAL.wood[2] : PAL.wood[3]);
      const lid = col(PAL.path[3]);
      box(1.7, 0.16, 1.7, card, 0, 0.08, 0, g);
      box(1.6, 0.16, 1.6, card, 0.05, 0.24, 0.04, g).rotation.y = 0.12;
      box(1.6, 0.16, 1.6, card, -0.04, 0.4, -0.02, g).rotation.y = -0.1;
      box(1.0, 0.02, 1.0, lid, -0.04, 0.49, -0.02, g).rotation.y = -0.1;
      box(0.5, 0.03, 0.18, col(twin ? PAL.grassroots[1] : PAL.ui.cupRed), -0.04, 0.5, 0.25, g).rotation.y = -0.1;
      return finish(g, 1.05, 1.05);
    }
    case 'laundry':
    default: {
      box(1.8, 0.4, 1.5, col(twin ? PAL.media[2] : PAL.flyer[3]), 0, 0.2, 0, g);
      box(1.2, 0.35, 1.0, col(PAL.paper), -0.25, 0.55, -0.1, g);
      box(0.9, 0.3, 0.8, col(twin ? PAL.marker[1] : PAL.you[1]), 0.4, 0.5, 0.25, g);
      box(0.7, 0.25, 0.6, col(PAL.flyer[0]), 0.1, 0.82, -0.15, g);
      box(0.25, 0.08, 0.7, col(PAL.paper), 0.75, 0.42, -0.4, g); // a sleeve
      return finish(g, 1.1, 0.95);
    }
  }
}

export interface RoomSet {
  root: THREE.Group;
  /** Floor plane, walls and door, re-placed when the camera fit changes. */
  place(backZ: number, leftX: number, rightX: number, frontZ: number): void;
  staffSpot: THREE.Object3D;
}

/** The room shell: carpet, back wall with the FedLiving door, side walls, corridor. */
export function roomShell(): RoomSet {
  const root = new THREE.Group();
  const carpet = groundPlane(40, 40, step({ map: KT_TEX.carpet() }));
  root.add(carpet);
  const corridor = groundPlane(40, 20, step({ map: TEX.concrete() }), 0.01, { id: 103, prio: OUTLINE.apron });
  root.add(corridor);
  // outside, beyond the near wall: grass
  const lawn = groundPlane(40, 30, step({ map: TEX.grass() }), 0.02);
  root.add(lawn);
  const wallM = step({ map: KT_TEX.wall() });
  const skirt = col(PAL.wood[2]); // same material as the door frame: merged into one draw
  const back = new THREE.Group();
  const H = 2.5;
  const gap = 2.2;
  const segW = 12;
  box(segW, H, 0.3, wallM, -(gap / 2 + segW / 2), H / 2, 0, back);
  box(segW, H, 0.3, wallM, gap / 2 + segW / 2, H / 2, 0, back);
  box(gap, 0.5, 0.3, wallM, 0, H - 0.25, 0, back);
  box(segW * 2 + gap, 0.16, 0.36, skirt, 0, 0.08, 0.02, back);
  // door frame and a closed, panelled door with a handle (the hand-in target)
  const frameM = col(PAL.wood[2]);
  box(0.16, H - 0.5, 0.4, frameM, -gap / 2, (H - 0.5) / 2, 0, back);
  box(0.16, H - 0.5, 0.4, frameM, gap / 2, (H - 0.5) / 2, 0, back);
  box(gap + 0.32, 0.16, 0.4, frameM, 0, H - 0.5, 0, back);
  const doorH = H - 0.58;
  box(1.2, doorH, 0.1, col(PAL.wood[1]), 0, doorH / 2, 0.02, back);
  box(0.8, 0.7, 0.04, col(PAL.wood[3]), 0, doorH - 0.55, 0.09, back);
  box(0.8, 0.7, 0.04, col(PAL.wood[3]), 0, 0.5, 0.09, back);
  box(0.14, 0.12, 0.16, col(PAL.marker[1]), 0.42, doorH * 0.48, 0.12, back);
  box(0.06, 0.06, 0.04, col(INK), 0.42, doorH * 0.48 - 0.16, 0.1, back);
  // wall either side of the narrower door
  box(0.5, doorH, 0.3, wallM, -0.85, doorH / 2, 0, back);
  box(0.5, doorH, 0.3, wallM, 0.85, doorH / 2, 0, back);
  mergeStatic(back);
  LowResPipeline.mark(back, propId(), OUTLINE.prop);
  root.add(back);
  // the reception beyond: a far wall with the FedLiving sign and a noticeboard
  const far = new THREE.Group();
  box(30, 3.2, 0.3, step({ map: TEX.brick() }), 0, 1.6, -6.5, far);
  box(30, 0.3, 0.4, col(PAL.concrete[3]), 0, 3.2, -6.4, far);
  const sign = signBoard('FEDLIVING', 4.6, { bg: PAL.wood[1], fg: PAL.concrete[3] });
  sign.position.set(0, 2.3, -6.3);
  far.add(sign);
  mergeStatic(far);
  LowResPipeline.mark(far, propId(), OUTLINE.prop);
  back.add(far);
  // the near wall (camera side): a low wall with a window sill, below the stage
  const front = new THREE.Group();
  box(30, 1.0, 0.3, wallM, 0, 0.5, 0, front);
  box(30, 0.1, 0.5, wallM, 0, 1.02, 0.05, front);
  mergeStatic(front);
  LowResPipeline.mark(front, propId(), OUTLINE.prop);
  root.add(front);
  const sideM = wallM;
  const left = box(0.3, H, 30, sideM, 0, H / 2, 0);
  const right = box(0.3, H, 30, sideM, 0, H / 2, 0);
  LowResPipeline.mark(left, propId(), OUTLINE.prop);
  LowResPipeline.mark(right, propId(), OUTLINE.prop);
  root.add(left, right);
  const staffSpot = new THREE.Object3D();
  back.add(staffSpot);
  staffSpot.position.set(2.1, 0, 0.75); // inside the room, beside the door
  return {
    root,
    staffSpot,
    place(backZ, leftX, rightX, frontZ) {
      front.position.set(0, 0, frontZ);
      lawn.position.z = frontZ + 15;
      back.position.set(0, 0, backZ);
      corridor.position.z = backZ - 10;
      carpet.position.z = backZ + 20;
      left.position.set(leftX - 0.15, H / 2, backZ + 15);
      right.position.set(rightX + 0.15, H / 2, backZ + 15);
    },
  };
}

/** Free geometries and owned textures under `root`. Shared palette materials are left alone. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.geometry.dispose();
  });
}

