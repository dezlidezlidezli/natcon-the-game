/**
 * Key AND Towel 3D set: the FedLiving room (carpet, walls, the hand-in door) and one chunky prop
 * per hiding spot, in the hub's house style (stepped light, palette textures, ink outlines).
 * Every prop faces +z (the camera) and has its origin at the centre of its floor footprint.
 */
import * as THREE from 'three';
import {
  INK, LowResPipeline, OUTLINE, PAL, TEX, blobShadow, box, col, decalTex, flat, groundPlane, noticeboard, propId, px, rect, signBoard, step, worldTex,
} from '../../view/render';
import type { SpotId } from './sim';

const lazy = <T>(f: () => T): (() => T) => {
  let v: T | undefined;
  return () => (v ??= f());
};

/** Owned textures (disposed with the view). */
export const KT_TEX = {
  carpet: lazy(() =>
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.water[2]);
      for (const [x, y] of [[2, 3], [9, 1], [13, 7], [5, 10], [11, 13], [1, 14], [7, 6]] as const) px(g, x, y, PAL.water[3]);
      for (const [x, y] of [[4, 5], [12, 3], [8, 12], [14, 15], [0, 8]] as const) px(g, x, y, PAL.water[1]);
    }),
  ),
  tiles: lazy(() =>
    worldTex(8, 8, (g) => {
      rect(g, 0, 0, 8, 8, PAL.path[3]);
      rect(g, 0, 7, 8, 1, PAL.path[1]);
      rect(g, 7, 0, 1, 8, PAL.path[1]);
      px(g, 2, 2, PAL.paper);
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
  washer: lazy(() =>
    decalTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.paper);
      rect(g, 0, 0, 16, 3, PAL.concrete[2]);
      rect(g, 2, 1, 4, 1, PAL.metal[1]);
      px(g, 12, 1, PAL.flyer[4]);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const d = Math.hypot(x - 7.5, y - 9);
          if (d < 5.6 && d >= 4.4) px(g, x, y, PAL.metal[0]);
          else if (d < 4.4) px(g, x, y, d < 2 ? PAL.glass[2] : PAL.glass[1]);
        }
      }
    }),
  ),
  cover: lazy(() =>
    decalTex(16, 12, (g) => {
      rect(g, 0, 0, 16, 12, PAL.flyer[0]);
      rect(g, 2, 2, 12, 1, PAL.flyer[1]);
      rect(g, 2, 4, 9, 1, PAL.paper);
      rect(g, 2, 6, 11, 1, PAL.paper);
      rect(g, 2, 9, 12, 1, PAL.flyer[1]);
    }),
  ),
};

function finish(g: THREE.Group, shadowW: number, shadowD: number): THREE.Group {
  LowResPipeline.mark(g, propId(), OUTLINE.prop);
  g.add(blobShadow(shadowW, shadowD));
  return g;
}

/** One hiding-spot prop. */
export function spotProp(id: SpotId): THREE.Group {
  const g = new THREE.Group();
  const wood = step({ map: TEX.wood() });
  switch (id) {
    case 'bed': {
      box(2.0, 0.42, 2.7, wood, 0, 0.21, 0, g);
      box(1.9, 0.26, 2.6, col(PAL.paper), 0, 0.55, 0, g);
      box(1.96, 0.12, 1.7, col(PAL.flyer[2]), 0, 0.72, 0.45, g);
      box(1.96, 0.3, 0.3, col(PAL.flyer[2]), 0, 0.6, 1.3, g);
      box(1.2, 0.2, 0.5, col(PAL.path[3]), 0, 0.76, -0.95, g);
      box(2.1, 1.1, 0.14, wood, 0, 0.55, -1.38, g);
      return finish(g, 1.3, 1.6);
    }
    case 'wardrobe': {
      box(2.1, 2.3, 0.9, wood, 0, 1.15, 0, g);
      box(0.98, 2.1, 0.06, col(PAL.wood[3]), -0.52, 1.15, 0.47, g);
      box(0.98, 2.1, 0.06, col(PAL.wood[3]), 0.52, 1.15, 0.47, g);
      box(0.06, 0.4, 0.08, col(PAL.metal[2]), -0.1, 1.2, 0.52, g);
      box(0.06, 0.4, 0.08, col(PAL.metal[2]), 0.1, 1.2, 0.52, g);
      box(0.9, 0.36, 0.6, col(PAL.regional[2]), 0.4, 2.48, 0, g); // a suitcase on top
      return finish(g, 1.3, 0.8);
    }
    case 'desk': {
      box(2.3, 0.1, 1.1, wood, 0, 0.82, -0.1, g);
      for (const [x, z] of [[-1.05, 0.35], [1.05, 0.35], [-1.05, -0.55], [1.05, -0.55]] as const) box(0.1, 0.8, 0.1, col(PAL.wood[1]), x, 0.4, z, g);
      box(0.8, 0.5, 0.9, col(PAL.wood[3]), 0.6, 0.5, -0.1, g);
      box(0.6, 0.06, 0.06, col(PAL.metal[2]), 0.6, 0.55, 0.37, g);
      box(0.9, 0.05, 0.6, col(PAL.paper), -0.45, 0.9, -0.1, g);
      box(0.12, 0.6, 0.12, col(PAL.metal[0]), -0.95, 1.15, -0.45, g);
      box(0.4, 0.2, 0.3, col(PAL.marker[1]), -0.95, 1.45, -0.35, g);
      box(0.7, 0.5, 0.6, col(PAL.ui.accent), -0.2, 0.25, 0.55, g); // the chair
      return finish(g, 1.4, 0.9);
    }
    case 'bathroom': {
      const tiles = step({ map: KT_TEX.tiles() });
      box(2.1, 2.3, 1.3, tiles, 0, 1.15, -0.1, g);
      box(1.2, 1.9, 0.08, col(PAL.glass[2]), -0.3, 1.0, 0.58, g);
      box(0.08, 0.08, 0.9, col(PAL.metal[2]), 0.75, 1.3, 0.56, g).rotation.y = Math.PI / 2;
      box(0.6, 0.7, 0.06, col(PAL.flyer[3]), 0.75, 1.0, 0.6, g); // somebody else's towel
      box(2.2, 0.1, 1.4, col(PAL.path[1]), 0, 0.05, -0.1, g);
      return finish(g, 1.3, 0.9);
    }
    case 'couch': {
      const fab = col(PAL.leaf[2]);
      box(2.4, 0.45, 1.0, fab, 0, 0.3, 0, g);
      box(2.4, 0.7, 0.3, fab, 0, 0.75, -0.38, g);
      box(0.28, 0.6, 1.0, col(PAL.leaf[1]), -1.2, 0.5, 0, g);
      box(0.28, 0.6, 1.0, col(PAL.leaf[1]), 1.2, 0.5, 0, g);
      box(0.9, 0.16, 0.7, col(PAL.leaf[3]), -0.5, 0.6, 0.05, g);
      box(0.9, 0.16, 0.7, col(PAL.leaf[3]), 0.5, 0.6, 0.05, g);
      box(0.4, 0.04, 0.3, col(PAL.flyer[1]), 0.4, 0.7, 0.1, g); // flyers
      box(0.4, 0.04, 0.3, col(PAL.flyer[4]), -0.5, 0.7, 0.2, g);
      return finish(g, 1.5, 0.8);
    }
    case 'kitchenette': {
      box(2.4, 0.9, 0.8, col(PAL.wood[3]), 0, 0.45, 0, g);
      box(2.5, 0.08, 0.9, col(PAL.concrete[3]), 0, 0.94, 0, g);
      box(0.7, 0.04, 0.5, col(PAL.metal[1]), 0.5, 0.99, 0, g);
      box(0.03, 0.8, 0.05, INK_MAT(), 0, 0.45, 0.41, g);
      box(0.3, 0.38, 0.3, col(PAL.flyer[0]), -0.7, 1.17, 0, g); // kettle
      box(0.2, 0.25, 0.2, col(PAL.ui.cupRed), -0.25, 1.1, 0.15, g); // a red cup
      return finish(g, 1.5, 0.7);
    }
    case 'laundry': {
      const front = flat({ map: KT_TEX.washer() });
      const white = col(PAL.paper);
      for (const x of [-0.58, 0.58]) box(1.05, 1.1, 0.95, [white, white, white, white, front, white], x, 0.55, 0, g);
      box(0.7, 0.4, 0.5, col(PAL.wood[3]), 0.3, 1.3, 0, g);
      box(0.5, 0.1, 0.4, col(PAL.flyer[3]), 0.3, 1.52, 0, g);
      return finish(g, 1.4, 0.8);
    }
    case 'policy-book': {
      box(2.0, 0.45, 1.1, step({ map: TEX.wood() }), 0, 0.225, 0, g);
      const cover = flat({ map: KT_TEX.cover() });
      const red = col(PAL.flyer[0]);
      const pages = col(PAL.paper);
      box(1.3, 0.5, 0.9, [pages, red, red, red, cover, pages], 0, 0.7, 0, g);
      box(0.5, 0.06, 0.3, col(PAL.you[1]), 0.5, 0.48, 0.3, g); // a lanyard peeking out
      return finish(g, 1.3, 0.8);
    }
    case 'bin': {
      const binM = col(PAL.metal[1]);
      const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.9, 8), binM);
      b1.position.set(-0.5, 0.45, 0);
      g.add(b1);
      const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.9, 8), col(PAL.flyer[2]));
      b2.position.set(0.5, 0.45, 0);
      g.add(b2);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 8), col(PAL.metal[0]));
      lid.position.set(-0.5, 0.92, 0);
      g.add(lid);
      box(0.3, 0.2, 0.2, col(PAL.paper), 0.5, 0.95, 0, g); // a muesli bar wrapper
      return finish(g, 1.1, 0.6);
    }
    case 'tote':
    default: {
      box(1.0, 1.0, 0.45, col(PAL.grassroots[2]), -0.5, 0.5, 0, g);
      box(0.08, 0.5, 0.06, col(PAL.grassroots[2]), -0.8, 1.2, 0, g);
      box(0.08, 0.5, 0.06, col(PAL.grassroots[2]), -0.2, 1.2, 0, g);
      box(0.68, 0.08, 0.06, col(PAL.grassroots[2]), -0.5, 1.45, 0, g);
      box(1.0, 1.3, 0.6, col(PAL.unity[0]), 0.65, 0.7, 0, g); // wheelie suitcase
      box(0.5, 0.5, 0.06, col(PAL.metal[1]), 0.65, 1.6, -0.2, g);
      return finish(g, 1.3, 0.6);
    }
  }
}

const INK_MAT = lazy(() => col(INK));

export interface RoomSet {
  root: THREE.Group;
  /** Floor plane, walls and door, re-placed when the camera fit changes. */
  place(backZ: number, leftX: number, rightX: number, frontZ: number): void;
  staffSpot: THREE.Object3D;
  /** Where the queue of other delegates stands (in the reception, beyond the door). */
  queueSpots: THREE.Object3D[];
}

/** The room shell: carpet, back wall with the FedLiving door, side walls, corridor. */
export function roomShell(): RoomSet {
  const root = new THREE.Group();
  const carpet = groundPlane(40, 40, step({ map: KT_TEX.carpet() }));
  root.add(carpet);
  const corridor = groundPlane(40, 20, step({ map: TEX.concrete() }), 0.01, { id: 103, prio: OUTLINE.apron });
  root.add(corridor);
  // outside, beyond the near wall: grass
  const lawn = groundPlane(40, 30, step({ map: TEX.grass() }), 0.012);
  root.add(lawn);
  const wallM = step({ map: KT_TEX.wall() });
  const skirt = col(PAL.wood[1]);
  const back = new THREE.Group();
  const H = 2.5;
  const gap = 2.2;
  const segW = 12;
  box(segW, H, 0.3, wallM, -(gap / 2 + segW / 2), H / 2, 0, back);
  box(segW, H, 0.3, wallM, gap / 2 + segW / 2, H / 2, 0, back);
  box(gap, 0.5, 0.3, wallM, 0, H - 0.25, 0, back);
  box(segW * 2 + gap, 0.16, 0.36, skirt, 0, 0.08, 0.02, back);
  // door frame and the open door leaf
  const frameM = col(PAL.marker[1]);
  box(0.16, H - 0.5, 0.4, frameM, -gap / 2, (H - 0.5) / 2, 0, back);
  box(0.16, H - 0.5, 0.4, frameM, gap / 2, (H - 0.5) / 2, 0, back);
  box(gap + 0.32, 0.16, 0.4, frameM, 0, H - 0.5, 0, back);
  box(0.1, H - 0.6, 1.5, col(PAL.wood[2]), -gap / 2 - 0.05, (H - 0.6) / 2, -0.8, back);
  // FedLiving counter beyond the door
  box(3.4, 1.0, 0.7, col(PAL.wood[3]), 0, 0.5, -2.0, back);
  box(3.5, 0.08, 0.8, col(PAL.concrete[3]), 0, 1.04, -2.0, back);
  LowResPipeline.mark(back, propId(), OUTLINE.prop);
  root.add(back);
  // the reception beyond: a far wall with the FedLiving sign and a noticeboard
  const far = new THREE.Group();
  box(30, 3.2, 0.3, step({ map: TEX.brick() }), 0, 1.6, -6.5, far);
  box(30, 0.3, 0.4, col(PAL.concrete[3]), 0, 3.2, -6.4, far);
  const sign = signBoard('FEDLIVING', 4.6);
  sign.position.set(0, 2.3, -6.3);
  far.add(sign);
  const nb = noticeboard();
  nb.position.set(-4.6, 0, -6.0);
  far.add(nb);
  const plant = box(0.7, 0.7, 0.7, col(PAL.wood[1]), 4.4, 0.35, -5.6, far);
  LowResPipeline.mark(plant, propId(), OUTLINE.prop);
  const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 0), step({ map: TEX.leaf() }));
  bush.position.set(4.4, 1.25, -5.6);
  far.add(bush);
  LowResPipeline.mark(bush, propId(), OUTLINE.tree);
  LowResPipeline.mark(far, propId(), OUTLINE.prop);
  back.add(far);
  const queueSpots = [[-3.2, -3.4], [-2.0, -4.3], [3.1, -3.6]].map(([x, z]) => {
    const o = new THREE.Object3D();
    o.position.set(x as number, 0, z as number);
    back.add(o);
    return o;
  });
  // the near wall (camera side): a low wall with a window sill, below the stage
  const front = new THREE.Group();
  box(30, 1.0, 0.3, wallM, 0, 0.5, 0, front);
  box(30, 0.1, 0.5, col(PAL.wood[2]), 0, 1.02, 0.05, front);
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
  staffSpot.position.set(0.6, 0, -1.2);
  return {
    root,
    staffSpot,
    queueSpots,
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

