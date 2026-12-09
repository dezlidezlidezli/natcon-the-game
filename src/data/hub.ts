/**
 * Miniature Mt Helen: the hub's campus layout as pure data, plus the collision and walk-grid
 * helpers the hub and tests share. No three.js, no DOM.
 *
 * Coordinates are metres. +x is east, +z is SOUTH (towards the camera), so north is -z.
 * Everything drawn solid is listed in `solids()`; nothing else blocks. The campus is closed by a
 * hedge (drawn) on all four sides, backed by bush. Buildings face south (+z), doors on the front
 * face unless stated.
 */
import type { LocationId, MinigameId } from '../sim/ids';

export const HUB_REV = 4;

/** Player and NPC collision radius (m). */
export const BODY_R = 0.45;
/** Door ring radius for entry (m). */
export const DOOR_R = 1.25;

export const BOUNDS = { x0: -32, x1: 32, z0: -46, z1: 40 } as const;
/** Inner edge of the hedge (the walkable limit). */
export const HEDGE_T = 0.8;

export interface Box {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}
export interface Circle {
  x: number;
  z: number;
  r: number;
}
export interface Ellipse {
  x: number;
  z: number;
  rx: number;
  rz: number;
}

export type Wall = 'brick' | 'concrete' | 'tan';
export type Roof = 'tan' | 'green' | 'white';

export interface DoorSpec {
  minigame: MinigameId;
  face: 'front' | 'east';
  /** Offset along the face from the building centre (x for front, z for east). */
  at: number;
  label: 'main' | 'side';
}

export interface BuildingDef {
  id: string;
  loc: LocationId;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  wall: Wall;
  roof: Roof;
  storeys: number;
  sign: string;
  doors: DoorSpec[];
}

export const BUILDINGS: readonly BuildingDef[] = [
  { id: 'res-w1', loc: 'L2', x: -23, z: -40, w: 8, d: 6, h: 5.5, wall: 'tan', roof: 'tan', storeys: 2, sign: 'RESIDENCES W', doors: [] },
  { id: 'res-w2', loc: 'L2', x: -10, z: -41, w: 9, d: 5, h: 5.5, wall: 'tan', roof: 'tan', storeys: 2, sign: '', doors: [] },
  { id: 'checkin', loc: 'L1', x: -11, z: -31, w: 8, d: 5, h: 4, wall: 'brick', roof: 'tan', storeys: 1, sign: 'CHECK-IN', doors: [{ minigame: 'checkin', face: 'front', at: 0, label: 'main' }] },
  { id: 'common', loc: 'L4', x: 4, z: -35, w: 10, d: 6, h: 4.2, wall: 'brick', roof: 'tan', storeys: 1, sign: 'COMMON ROOM', doors: [{ minigame: 'punch', face: 'front', at: 0, label: 'main' }] },
  { id: 'res-e1', loc: 'L3', x: 17, z: -41, w: 9, d: 5, h: 5.5, wall: 'tan', roof: 'green', storeys: 2, sign: 'RESIDENCES E', doors: [] },
  { id: 'res-e2', loc: 'L3', x: 27, z: -38.5, w: 7, d: 7, h: 5.5, wall: 'tan', roof: 'green', storeys: 2, sign: '', doors: [] },
  { id: 'fedliving', loc: 'L5', x: 17, z: -29, w: 8, d: 5, h: 3.8, wall: 'concrete', roof: 'white', storeys: 1, sign: 'FEDLIVING', doors: [{ minigame: 'keytowel', face: 'front', at: 0, label: 'main' }] },
  {
    id: 'auditorium', loc: 'L11', x: -20, z: 9, w: 14, d: 10, h: 6.5, wall: 'brick', roof: 'tan', storeys: 2, sign: 'C AUDITORIUM',
    doors: [
      { minigame: 'quorum', face: 'front', at: -3.5, label: 'main' },
      // the committee's own side door: a separate porch on the same camera-facing front
      { minigame: 'bizcomm', face: 'front', at: 4, label: 'side' },
    ],
  },
  { id: 'library', loc: 'L8', x: -1, z: 8, w: 9, d: 8, h: 8.3, wall: 'brick', roof: 'tan', storeys: 3, sign: 'L LIBRARY', doors: [{ minigame: 'cog', face: 'front', at: 0, label: 'main' }] },
  { id: 'coates', loc: 'L9', x: 14, z: 7, w: 13, d: 9, h: 5, wall: 'tan', roof: 'tan', storeys: 2, sign: 'COATES · FN ROOM 3', doors: [{ minigame: 'dining', face: 'front', at: -1, label: 'main' }] },
  { id: 'bar', loc: 'L10', x: 27, z: 7, w: 7, d: 8, h: 4.5, wall: 'tan', roof: 'tan', storeys: 1, sign: 'U BAR', doors: [] },
  { id: 'business', loc: 'L14', x: -24, z: 28, w: 10, d: 7, h: 5, wall: 'concrete', roof: 'tan', storeys: 2, sign: 'B BUSINESS', doors: [] },
  { id: 'hq', loc: 'L13', x: 13, z: 27, w: 10, d: 6, h: 4.5, wall: 'concrete', roof: 'green', storeys: 1, sign: 'STUDENT HQ', doors: [{ minigame: 'enbloc', face: 'front', at: 0, label: 'main' }] },
];

/** Paddock fence (post and rail), open on the east side between gateZ0..gateZ1. */
export const PADDOCK = { x0: -31.2, x1: -15, z0: -14, z1: -2, gateZ0: -10, gateZ1: -6 } as const;

export const LAKES: readonly Ellipse[] = [
  { x: -1.9, z: -9.5, rx: 5.0, rz: 4.2 },
  { x: 13.5, z: -9.5, rx: 6.8, rz: 4.2 },
];
/** The channel joining the lakes, split by the footbridge deck. */
export const CHANNEL: readonly Box[] = [
  { x0: 2.4, z0: -11, x1: 3.7, z1: -8 },
  { x0: 6.3, z0: -11, x1: 7.6, z1: -8 },
];
export const BRIDGE: Box = { x0: 3.7, z0: -12.6, x1: 6.3, z1: -6.6 };

export interface DoorDef {
  minigame: MinigameId;
  loc: LocationId;
  /** Marker centre. */
  x: number;
  z: number;
  /** Where the player is put back after the door (outside the ring). */
  exitX: number;
  exitZ: number;
  /** Direction the door faces (unit vector), and the facing angle for the player on exit. */
  nx: number;
  nz: number;
  /** Building id, or '' for outdoor doors. */
  building: string;
  label: 'main' | 'side' | 'gate';
  /** Height of the door tag anchor (m). */
  tagY: number;
}

const MARK_OUT = 1.7;
/** Exit point distance from the marker: beyond the walk-in trigger (TRIGGER_R). */
export const EXIT_OUT = 3.4;
/** The walk-in cutscene fires inside this distance of a marker when heading at it. */
export const TRIGGER_R = 2.3;
/** A door re-arms once the player is this far from its marker. */
export const REARM_R = 2.9;

function buildDoors(): DoorDef[] {
  const out: DoorDef[] = [];
  for (const b of BUILDINGS) {
    for (const d of b.doors) {
      const front = d.face === 'front';
      const x = front ? b.x + d.at : b.x + b.w / 2 + MARK_OUT;
      const z = front ? b.z + b.d / 2 + MARK_OUT : b.z + d.at;
      const nx = front ? 0 : 1;
      const nz = front ? 1 : 0;
      out.push({ minigame: d.minigame, loc: b.loc, x, z, exitX: x + nx * EXIT_OUT, exitZ: z + nz * EXIT_OUT, nx, nz, building: b.id, label: d.label, tagY: 4.3 });
    }
  }
  // Outdoor, both facing the camera: the Chant-off arch beside the paddock and the footbridge gate.
  out.push({ minigame: 'chant', loc: 'L6', x: -9.2, z: -8.7, exitX: -9.2, exitZ: -8.7 + EXIT_OUT, nx: 0, nz: 1, building: '', label: 'gate', tagY: 3.75 });
  // beside the footbridge, never on its deck or its approach (a pad on the path trapped walkers)
  out.push({ minigame: 'media', loc: 'L7', x: 9.6, z: -3.3, exitX: 9.6, exitZ: -3.3 + EXIT_OUT, nx: 0, nz: 1, building: '', label: 'gate', tagY: 3.75 });
  return out;
}
export const DOORS: readonly DoorDef[] = buildDoors();

/** The doorway itself (the wall plane, or the gate line for outdoor doors). */
export function doorwayOf(d: DoorDef): { x: number; z: number } {
  return { x: d.x - d.nx * MARK_OUT, z: d.z - d.nz * MARK_OUT };
}

/**
 * The paved approach in front of a door: from the doorway out past the marker, kept clear of
 * props, solids and NPC idle spots.
 */
export const APRON_HALF_W = 1.8;
export const APRON_OUT = 2.6;
export function apronOf(d: DoorDef): Box {
  const w = doorwayOf(d);
  const ex = d.x + d.nx * APRON_OUT;
  const ez = d.z + d.nz * APRON_OUT;
  const hx = d.nz !== 0 ? APRON_HALF_W : 0;
  const hz = d.nx !== 0 ? APRON_HALF_W : 0;
  return { x0: Math.min(w.x, ex) - hx, x1: Math.max(w.x, ex) + hx, z0: Math.min(w.z, ez) - hz, z1: Math.max(w.z, ez) + hz };
}

/** Rough visual height of a prop (m), for the door sight-line check. */
export function propHeight(p: PropDef): number {
  const H: Record<PropKind, number> = { tree: 7.5, tower: 9.4, bus: 3, shelter: 2.7, car: 1.7, lamp: 4, post: 2.4, board: 2.3, shrub: 1.1, bbq: 1.4, picnic: 0.9, bench: 0.9, bin: 1, rock: 0.7 };
  return H[p.kind];
}
/** Footprint used for the sight-line check (tree crowns are much wider than trunks). */
export function propSightShape(p: PropDef): Box | Circle | null {
  if (p.kind === 'tree') return { x: p.x, z: p.z, r: 2.2 * (0.9 + ((p.seed ?? 1) % 5) * 0.06) };
  if (p.kind === 'tower') return { x: p.x, z: p.z, r: 2.1 };
  return propSolid(p);
}

/** Ground areas (drawn only; never block). */
export interface GroundRect extends Box {
  kind: 'road' | 'carpark' | 'path' | 'lawn' | 'paddock' | 'apron';
}
export const GROUND_RECTS: readonly GroundRect[] = [
  // Roads and car parks (asphalt)
  { kind: 'road', x0: -32, z0: -21, x1: 32, z1: -17 }, // North Terrace
  { kind: 'carpark', x0: -31.2, z0: -33, x1: -16, z1: -21 }, // Jardine Drive car park
  { kind: 'carpark', x0: 22.5, z0: -33, x1: 31.2, z1: -21 }, // FedLiving car park
  { kind: 'carpark', x0: 20.5, z0: 20, x1: 31.2, z1: 39.2 }, // main public car park
  { kind: 'road', x0: -31.2, z0: 19, x1: -21, z1: 22.5 }, // bus bay
  // Promenades and paths
  { kind: 'path', x0: -31.2, z0: 0, x1: 31.2, z1: 2.2 },
  { kind: 'path', x0: -31.2, z0: 15.6, x1: 31.2, z1: 18 },
  { kind: 'path', x0: 4, z0: -17, x1: 6, z1: 0 },
  { kind: 'path', x0: -13, z0: -17, x1: -10.6, z1: 0 },
  { kind: 'path', x0: 22, z0: -17, x1: 24, z1: 0 },
  { kind: 'path', x0: -12, z0: -28.5, x1: -10, z1: -21 },
  { kind: 'path', x0: 3, z0: -32, x1: 5, z1: -21 },
  { kind: 'path', x0: 16, z0: -26.5, x1: 18, z1: -21 },
  { kind: 'path', x0: -12.6, z0: 2, x1: -6, z1: 15.6 },
  { kind: 'path', x0: 4, z0: 2, x1: 7, z1: 15.6 },
  { kind: 'path', x0: 21, z0: 2, x1: 23, z1: 15.6 },
  { kind: 'path', x0: 6, z0: 18, x1: 8, z1: 39.2 },
  { kind: 'path', x0: 8, z0: 31, x1: 20.5, z1: 33.6 },
  { kind: 'path', x0: -25, z0: 18, x1: -23, z1: 24.5 },
  { kind: 'path', x0: -31.2, z0: 34, x1: 6, z1: 36 },
  { kind: 'path', x0: -6, z0: -24, x1: 3, z1: -22.5 },
  // Lawns and the paddock
  { kind: 'lawn', x0: -8, z0: 19.5, x1: 5, z1: 32.5 },
  { kind: 'paddock', x0: -31.2, z0: -14, x1: -15, z1: -2 },
  // Concrete aprons in front of doors
  { kind: 'apron', x0: -15, z0: -28.5, x1: -7, z1: -26 },
  { kind: 'apron', x0: -1, z0: -32, x1: 9, z1: -29.6 },
  { kind: 'apron', x0: 13, z0: -26.5, x1: 21, z1: -24 },
  { kind: 'apron', x0: -27, z0: 14, x1: -13, z1: 15.6 },
  { kind: 'apron', x0: -5.5, z0: 12, x1: 3.5, z1: 15.6 },
  { kind: 'apron', x0: 7.5, z0: 11.5, x1: 20.5, z1: 15.6 },
  { kind: 'apron', x0: 8, z0: 30, x1: 18, z1: 31 },
  { kind: 'apron', x0: -11, z0: -10.4, x1: -7.4, z1: -6 }, // Chant-off arch
  { kind: 'apron', x0: 7.8, z0: -5.0, x1: 11.4, z1: -1.4 }, // Avoid Student Media gate, beside the bridge
  { kind: 'path', x0: 6.3, z0: -3.2, x1: 7.8, z1: -2.2 },
];

/** Diagonal lawn paths (drawn as strips). */
export const LAWN_PATHS: readonly (readonly [number, number])[][] = [
  [[-8, 19.5], [5, 32.5]],
  [[5, 19.5], [-8, 32.5]],
];

export type PropKind =
  | 'tree' | 'bench' | 'bin' | 'car' | 'bus' | 'shelter' | 'picnic' | 'bbq' | 'board' | 'tower' | 'post' | 'lamp' | 'shrub' | 'rock';

export interface PropDef {
  kind: PropKind;
  x: number;
  z: number;
  /** Rotated a quarter turn (long axis along z). */
  rot?: boolean;
  /** Variant seed (colours, tree shape). */
  seed?: number;
  /** For signs on posts: text. */
  text?: string;
}

const T = (x: number, z: number, seed = 1): PropDef => ({ kind: 'tree', x, z, seed });

export const PROPS: readonly PropDef[] = [
  // gum trees (interior; halved for the frame budget)
  // (none within 6 m of the boundary hedge: canopies there swallowed the player at the edge)
  T(10.5, -36.5, 11), T(-7, -36.5, 2),
  T(-5.5, -1.8, 15), T(19.5, -3, 19), T(-1, -15.5, 27),
  T(-10, 21, 35),
  // shrubs (low, solid)
  { kind: 'shrub', x: -9, z: 18.8 }, { kind: 'shrub', x: 9.5, z: 18.8 }, { kind: 'shrub', x: -29, z: 14.5 },
  // vehicles
  { kind: 'bus', x: -24, z: -27 },
  { kind: 'car', x: 25, z: -28, rot: true, seed: 1 }, { kind: 'car', x: 28.4, z: -23.4, rot: true, seed: 3 },
  { kind: 'car', x: 23, z: 25, rot: true, seed: 4 }, { kind: 'car', x: -28.5, z: -22.4, rot: true, seed: 8 },
  // furniture
  { kind: 'shelter', x: -17.5, z: -24.6 },
  { kind: 'bbq', x: 10, z: -31.5 },
  { kind: 'picnic', x: -2, z: -27 },
  { kind: 'bench', x: -8.6, z: 3.2 }, { kind: 'bench', x: -12, z: 19.4 },
  { kind: 'bin', x: -7.6, z: 14.6 }, { kind: 'bin', x: 8.6, z: -21.9 },
  { kind: 'board', x: 19.3, z: 33.4 },
  { kind: 'board', x: -3.5, z: -25.2 },
  { kind: 'tower', x: 28, z: 35.5 },
  { kind: 'post', x: -30.4, z: -34.6, text: 'TO ATM ->' },
  { kind: 'post', x: -13.8, z: 15, text: 'SESSION DELAYED' },
  { kind: 'lamp', x: -14.4, z: 2.8 }, { kind: 'lamp', x: 3.9, z: -1 }, 
  { kind: 'rock', x: -21, z: -6 },
];

/** Solid footprint of a prop (m), or null when it does not block. */
export function propSolid(p: PropDef): Box | Circle | null {
  const bx = (w: number, d: number): Box => {
    const [hw, hd] = p.rot ? [d / 2, w / 2] : [w / 2, d / 2];
    return { x0: p.x - hw, z0: p.z - hd, x1: p.x + hw, z1: p.z + hd };
  };
  switch (p.kind) {
    case 'tree':
      return { x: p.x, z: p.z, r: 0.42 };
    case 'shrub':
      return { x: p.x, z: p.z, r: 0.9 };
    case 'rock':
      return { x: p.x, z: p.z, r: 0.8 };
    case 'bench':
      return bx(2.4, 0.9);
    case 'bin':
      return { x: p.x, z: p.z, r: 0.35 };
    case 'car':
      return bx(4.2, 1.9);
    case 'bus':
      return bx(10, 2.6);
    case 'shelter':
      return bx(3.2, 1.2);
    case 'picnic':
      return bx(2, 1.6);
    case 'bbq':
      return bx(1.4, 0.8);
    case 'board':
      return bx(2.3, 0.3);
    case 'tower':
      return { x: p.x, z: p.z, r: 1.7 };
    case 'post':
    case 'lamp':
      return { x: p.x, z: p.z, r: 0.18 };
    default:
      return null;
  }
}

/** Fence segments of the paddock (thin boxes). */
export function paddockFence(): Box[] {
  const P = PADDOCK;
  const t = 0.12;
  return [
    { x0: P.x0, z0: P.z0 - t, x1: P.x1, z1: P.z0 + t },
    { x0: P.x0, z0: P.z1 - t, x1: P.x1, z1: P.z1 + t },
    { x0: P.x1 - t, z0: P.z0, x1: P.x1 + t, z1: P.gateZ0 },
    { x0: P.x1 - t, z0: P.gateZ1, x1: P.x1 + t, z1: P.z1 },
  ];
}

/** The hedge around the campus (drawn solid). */
export function hedges(): Box[] {
  const B = BOUNDS;
  const t = HEDGE_T;
  return [
    { x0: B.x0, z0: B.z0, x1: B.x1, z1: B.z0 + t },
    { x0: B.x0, z0: B.z1 - t, x1: B.x1, z1: B.z1 },
    { x0: B.x0, z0: B.z0, x1: B.x0 + t, z1: B.z1 },
    { x0: B.x1 - t, z0: B.z0, x1: B.x1, z1: B.z1 },
  ];
}

export interface Solids {
  boxes: Box[];
  circles: Circle[];
  ellipses: Ellipse[];
}

let solidCache: Solids | null = null;
/** Everything that blocks movement. */
export function solids(): Solids {
  if (solidCache) return solidCache;
  const boxes: Box[] = [...hedges(), ...paddockFence(), ...CHANNEL];
  for (const b of BUILDINGS) {
    boxes.push({ x0: b.x - b.w / 2, z0: b.z - b.d / 2, x1: b.x + b.w / 2, z1: b.z + b.d / 2 });
    // door frames, porches and sliding leaves stand proud of the wall: solid too
    for (const d of b.doors) {
      if (d.face === 'front') {
        const out = d.label === 'side' ? 0.5 : 0.45;
        boxes.push({ x0: b.x + d.at - 1.5, z0: b.z + b.d / 2, x1: b.x + d.at + 1.5, z1: b.z + b.d / 2 + out });
      } else boxes.push({ x0: b.x + b.w / 2, z0: b.z + d.at - 1.5, x1: b.x + b.w / 2 + 0.45, z1: b.z + d.at + 1.5 });
    }
  }
  const circles: Circle[] = [];
  for (const p of PROPS) {
    const s = propSolid(p);
    if (!s) continue;
    if ('r' in s) circles.push(s);
    else boxes.push(s);
  }
  solidCache = { boxes, circles, ellipses: [...LAKES] };
  return solidCache;
}

/** True when a body of radius r centred at (x, z) overlaps anything solid. */
export function isBlocked(x: number, z: number, r = BODY_R, S: Solids = solids()): boolean {
  for (const b of S.boxes) {
    const cx = Math.max(b.x0, Math.min(b.x1, x));
    const cz = Math.max(b.z0, Math.min(b.z1, z));
    if ((cx - x) ** 2 + (cz - z) ** 2 < r * r) return true;
  }
  for (const c of S.circles) if ((c.x - x) ** 2 + (c.z - z) ** 2 < (c.r + r) ** 2) return true;
  for (const e of S.ellipses) {
    const u = (x - e.x) / (e.rx + r);
    const v = (z - e.z) / (e.rz + r);
    if (u * u + v * v < 1) return true;
  }
  return false;
}

/**
 * Push a body out of every solid it overlaps (a few relaxation passes), then clamp to the
 * campus. Always returns a position; the hub uses it after every move so nothing can trap the
 * player. Pure.
 */
export function resolve(x: number, z: number, r = BODY_R, S: Solids = solids()): { x: number; z: number } {
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const b of S.boxes) {
      const cx = Math.max(b.x0, Math.min(b.x1, x));
      const cz = Math.max(b.z0, Math.min(b.z1, z));
      const dx = x - cx;
      const dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      moved = true;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        x = cx + (dx / d) * (r + 1e-3);
        z = cz + (dz / d) * (r + 1e-3);
      } else {
        // Centre inside the box: leave by the nearest face.
        const opts = [
          [x - b.x0, b.x0 - r - 1e-3, z],
          [b.x1 - x, b.x1 + r + 1e-3, z],
          [z - b.z0, x, b.z0 - r - 1e-3],
          [b.z1 - z, x, b.z1 + r + 1e-3],
        ] as const;
        let best = opts[0];
        for (const o of opts) if (o[0] < best[0]) best = o;
        if (best === opts[0] || best === opts[1]) x = best[1];
        else z = best[2];
      }
    }
    for (const c of S.circles) {
      const dx = x - c.x;
      const dz = z - c.z;
      const d = Math.hypot(dx, dz);
      const R = c.r + r;
      if (d >= R) continue;
      moved = true;
      if (d < 1e-6) x = c.x + R;
      else {
        x = c.x + (dx / d) * (R + 1e-3);
        z = c.z + (dz / d) * (R + 1e-3);
      }
    }
    for (const e of S.ellipses) {
      const ax = e.rx + r;
      const az = e.rz + r;
      const u = (x - e.x) / ax;
      const v = (z - e.z) / az;
      const k = Math.hypot(u, v);
      if (k >= 1) continue;
      moved = true;
      if (k < 1e-6) z = e.z + az + 0.01;
      else {
        x = e.x + (u / k) * ax * 1.001;
        z = e.z + (v / k) * az * 1.001;
      }
    }
    if (!moved) break;
  }
  if (isBlocked(x, z, r - 0.02, S) && S === solidCache && r <= BODY_R) {
    // Wedged between solids: jump to the nearest open walk-grid cell.
    const g = walkGrid();
    const i = nearestOpen(x, z, g);
    const p = cellCentre(i % g.cols, Math.floor(i / g.cols));
    x = p.x;
    z = p.z;
  }
  const B = BOUNDS;
  x = Math.max(B.x0 + HEDGE_T + r, Math.min(B.x1 - HEDGE_T - r, x));
  z = Math.max(B.z0 + HEDGE_T + r, Math.min(B.z1 - HEDGE_T - r, z));
  return { x, z };
}

/** Move with sliding: try the full step, else each axis on its own; always resolved. */
export function moveBody(x: number, z: number, dx: number, dz: number, r = BODY_R, S: Solids = solids()): { x: number; z: number } {
  if (!isBlocked(x + dx, z + dz, r, S)) return resolve(x + dx, z + dz, r, S);
  // slide: push the target out of whatever it hit (follows round trunks and lake shores)
  const step = Math.hypot(dx, dz);
  const p = resolve(x + dx, z + dz, r, S);
  if (!isBlocked(p.x, p.z, r, S) && Math.hypot(p.x - x, p.z - z) <= step * 1.5 + 1e-6) return p;
  if (!isBlocked(x + dx, z, r, S)) return resolve(x + dx, z, r, S);
  if (!isBlocked(x, z + dz, r, S)) return resolve(x, z + dz, r, S);
  return resolve(x, z, r, S);
}

// ------------------------------------------------------------------ walk grid

export const CELL = 0.5;

export interface WalkGrid {
  cols: number;
  rows: number;
  /** 1 = walkable for a body of BODY_R. */
  open: Uint8Array;
}

let gridCache: WalkGrid | null = null;
export function walkGrid(): WalkGrid {
  if (gridCache) return gridCache;
  const cols = Math.round((BOUNDS.x1 - BOUNDS.x0) / CELL);
  const rows = Math.round((BOUNDS.z1 - BOUNDS.z0) / CELL);
  const open = new Uint8Array(cols * rows);
  const S = solids();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const { x, z } = cellCentre(c, r);
      const inside = x > BOUNDS.x0 + HEDGE_T + BODY_R && x < BOUNDS.x1 - HEDGE_T - BODY_R && z > BOUNDS.z0 + HEDGE_T + BODY_R && z < BOUNDS.z1 - HEDGE_T - BODY_R;
      open[r * cols + c] = inside && !isBlocked(x, z, BODY_R, S) ? 1 : 0;
    }
  }
  gridCache = { cols, rows, open };
  return gridCache;
}

export function cellCentre(c: number, r: number): { x: number; z: number } {
  return { x: BOUNDS.x0 + (c + 0.5) * CELL, z: BOUNDS.z0 + (r + 0.5) * CELL };
}
export function cellOf(x: number, z: number, g: WalkGrid = walkGrid()): number {
  const c = Math.max(0, Math.min(g.cols - 1, Math.floor((x - BOUNDS.x0) / CELL)));
  const r = Math.max(0, Math.min(g.rows - 1, Math.floor((z - BOUNDS.z0) / CELL)));
  return r * g.cols + c;
}

/** Nearest open cell to a point (spiral search). */
export function nearestOpen(x: number, z: number, g: WalkGrid = walkGrid()): number {
  const i0 = cellOf(x, z, g);
  if (g.open[i0]) return i0;
  const c0 = i0 % g.cols;
  const r0 = Math.floor(i0 / g.cols);
  for (let k = 1; k < 40; k++) {
    let best = -1;
    let bd = Infinity;
    for (let dr = -k; dr <= k; dr++) {
      for (let dc = -k; dc <= k; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== k) continue;
        const c = c0 + dc;
        const r = r0 + dr;
        if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) continue;
        const i = r * g.cols + c;
        if (!g.open[i]) continue;
        const d = dr * dr + dc * dc;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
    }
    if (best >= 0) return best;
  }
  return i0;
}

/** BFS distances (in cells, 8-connected, no corner cutting) from a start cell. -1 = unreachable. */
export function distances(start: number, g: WalkGrid = walkGrid()): Int32Array {
  const dist = new Int32Array(g.cols * g.rows).fill(-1);
  const q = new Int32Array(g.cols * g.rows);
  let h = 0;
  let t = 0;
  dist[start] = 0;
  q[t++] = start;
  while (h < t) {
    const i = q[h++] as number;
    const c = i % g.cols;
    const r = (i - c) / g.cols;
    const d = (dist[i] as number) + 1;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const cc = c + dc;
        const rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= g.cols || rr >= g.rows) continue;
        const j = rr * g.cols + cc;
        if (!g.open[j] || dist[j] !== -1) continue;
        if (dr && dc && (!g.open[r * g.cols + cc] || !g.open[rr * g.cols + c])) continue;
        dist[j] = d;
        q[t++] = j;
      }
    }
  }
  return dist;
}

/**
 * Path of cell-centre points from (x0, z0) towards (x1, z1) over the walk grid (BFS from the
 * target, then descend). Empty when unreachable. Points are spaced one cell apart.
 */
export function findPath(x0: number, z0: number, x1: number, z1: number, maxPts = 400, g: WalkGrid = walkGrid()): { x: number; z: number }[] {
  const goal = nearestOpen(x1, z1, g);
  const dist = distances(goal, g);
  let i = nearestOpen(x0, z0, g);
  if (dist[i] === -1) return [];
  const out: { x: number; z: number }[] = [];
  for (let n = 0; n < maxPts && dist[i] !== 0; n++) {
    const c = i % g.cols;
    const r = (i - c) / g.cols;
    let best = i;
    let bd = dist[i] as number;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const cc = c + dc;
        const rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= g.cols || rr >= g.rows) continue;
        const j = rr * g.cols + cc;
        const dj = dist[j] as number;
        if (dj >= 0 && dj < bd) {
          bd = dj;
          best = j;
        }
      }
    }
    if (best === i) break;
    i = best;
    const p = cellCentre(i % g.cols, Math.floor(i / g.cols));
    out.push(p);
  }
  return out;
}

const padGrids = new Map<string, WalkGrid>();
/**
 * The guide's route to a door: like findPath, but it walks around every other door's pad (a
 * route over a pad would pass right where standing still opens a game).
 */
export function guideRoute(x0: number, z0: number, x1: number, z1: number, maxPts = 400): { x: number; z: number }[] {
  const key = `${x1.toFixed(2)},${z1.toFixed(2)}`;
  let g = padGrids.get(key);
  if (!g) {
    const base = walkGrid();
    const open = base.open.slice();
    const R = DOOR_R + 0.25;
    for (const d of DOORS) {
      if (Math.hypot(d.x - x1, d.z - z1) < 0.5) continue;
      for (let r = 0; r < base.rows; r++) {
        for (let c = 0; c < base.cols; c++) {
          const p = cellCentre(c, r);
          if (Math.hypot(p.x - d.x, p.z - d.z) < R) open[r * base.cols + c] = 0;
        }
      }
    }
    g = { cols: base.cols, rows: base.rows, open };
    padGrids.set(key, g);
  }
  const path = findPath(x0, z0, x1, z1, maxPts, g);
  return path.length ? path : findPath(x0, z0, x1, z1, maxPts);
}

// ------------------------------------------------------------------ collectibles, NPCs, voices

/** Lanyard Kit item placements (ids from content collectibles). Items not listed are not placed. */
export const KIT_SPOTS: Readonly<Record<string, { x: number; z: number }>> = {
  towel: { x: 14.5, z: -36 },
  'key-tag': { x: 8.6, z: -29.5 },
  fifty: { x: 30, z: -31.5 },
  'policy-book': { x: -6.6, z: 13.4 },
  'red-cup': { x: 27, z: 13.6 },
  flyer: { x: -1.5, z: 22 },
  notepad: { x: 11.5, z: -3.6 },
  'hecs-badge': { x: -24, z: -8 },
  'cog-leg': { x: -18.5, z: 31.6 },
  nameplate: { x: -28.5, z: 16.8 },
  'atm-sign': { x: -29.5, z: -36.4 },
  'lanyard-sleeve': { x: -15.2, z: -25.4 },
};

/** Fallback spot per location, for kit items the content adds later. */
export const LOC_SPOTS: Readonly<Record<LocationId, { x: number; z: number }>> = {
  L1: { x: -7.5, z: -22.8 }, L2: { x: -17, z: -34 }, L3: { x: 21.5, z: -35 }, L4: { x: 0, z: -26 },
  L5: { x: 21, z: -22.6 }, L6: { x: -20, z: -12.5 }, L7: { x: 1, z: -3.4 }, L8: { x: 3.4, z: 14.2 },
  L9: { x: 18.8, z: 13.4 }, L10: { x: 24.6, z: 12.8 }, L11: { x: -26.5, z: 14.8 }, L12: { x: 3, z: 30.6 },
  L13: { x: 9.5, z: 30.4 }, L14: { x: -20.6, z: 33 },
};

/** Where a kit item lies: its own spot, else its location's fallback spot. */
export function kitSpot(id: string, loc: LocationId): { x: number; z: number } {
  return KIT_SPOTS[id] ?? LOC_SPOTS[loc];
}

export type NpcKind =
  | 'left' | 'unity' | 'salt' | 'grassroots' | 'regional' | 'observer' | 'media' | 'liberal'
  | 'secretariat' | 'guard' | 'reporter' | 'local' | 'delegate';

export interface NpcDef {
  id: string;
  kind: NpcKind;
  x: number;
  z: number;
  loc: LocationId;
  /** Wander radius (0 = stays put). */
  roam: number;
  /** Bark speaker override (e.g. 'checkin', 'driver', 'fedliving'). */
  speaker?: string;
  /** Name tag override. */
  tag?: string;
  pose?: 'idle' | 'argue' | 'placard' | 'notepad' | 'papers' | 'wave' | 'cheer';
  seed: number;
}

export const NPCS: readonly NpcDef[] = [
  { id: 'n-checkin', kind: 'secretariat', x: -7.8, z: -27, loc: 'L1', roam: 0, speaker: 'checkin', pose: 'papers', seed: 3 },
  { id: 'n-driver', kind: 'delegate', x: -20.5, z: -24.6, loc: 'L1', roam: 1.5, speaker: 'driver', tag: 'DRIVER', seed: 5 },
  { id: 'n-security', kind: 'guard', x: 8, z: -27.5, loc: 'L4', roam: 3, seed: 9 },
  { id: 'n-fed', kind: 'delegate', x: 14, z: -24.2, loc: 'L5', roam: 1, speaker: 'fedliving', tag: 'FEDLIVING', seed: 13 },
  { id: 'n-chant-u', kind: 'unity', x: -21, z: -10, loc: 'L6', roam: 2, pose: 'cheer', seed: 17 },
  { id: 'n-chant-s', kind: 'salt', x: -25, z: -5.5, loc: 'L6', roam: 2, pose: 'placard', seed: 19 },
  { id: 'n-local-p', kind: 'local', x: -11.5, z: -3.5, loc: 'L6', roam: 3, seed: 21 },
  { id: 'n-reporter', kind: 'reporter', x: 1.5, z: -2.6, loc: 'L7', roam: 3, seed: 23 },
  { id: 'n-unity-a', kind: 'unity', x: -28, z: 17.8, loc: 'L11', roam: 2.5, seed: 27 },
  { id: 'n-salt-a', kind: 'salt', x: -19.8, z: 17.6, loc: 'L11', roam: 2.5, pose: 'argue', seed: 29 },
  { id: 'n-left-1', kind: 'left', x: -4, z: 16.8, loc: 'L8', roam: 2.5, seed: 33 },
  { id: 'n-media', kind: 'media', x: 17.5, z: 16.6, loc: 'L9', roam: 3, seed: 37 },
  { id: 'n-grass', kind: 'grassroots', x: -4, z: 30, loc: 'L12', roam: 3, seed: 41 },
  { id: 'n-sec-hq', kind: 'secretariat', x: 10, z: 33, loc: 'L13', roam: 2, seed: 45 },
  { id: 'n-local-b', kind: 'local', x: -24, z: 34.8, loc: 'L14', roam: 3, seed: 49 },
  { id: 'n-regional-bar', kind: 'regional', x: 26.5, z: 17, loc: 'L10', roam: 2.5, seed: 51 },
];

/** Bodiless voices: signs, the Chair, the crowd, the duck, the big screen. */
export interface VoiceDef {
  id: string;
  speaker: 'chair' | 'sign' | 'crowd' | 'duck' | 'screen';
  x: number;
  z: number;
  /** Height of the bubble anchor. */
  y: number;
  loc: LocationId;
  /** Player must be this close (m). */
  near: number;
}

export const VOICES: readonly VoiceDef[] = [
  { id: 'v-chair', speaker: 'chair', x: -17, z: 14.2, y: 5.4, loc: 'L11', near: 4 },
  { id: 'v-screen', speaker: 'screen', x: -24.5, z: 14.2, y: 3.6, loc: 'L11', near: 3.2 },
  { id: 'v-crowd-a', speaker: 'crowd', x: -20, z: 19, y: 3, loc: 'L11', near: 4.5 },
  { id: 'v-sign-a', speaker: 'sign', x: -13.8, z: 15, y: 2.6, loc: 'L11', near: 3 },
  { id: 'v-sign-atm', speaker: 'sign', x: -30.4, z: -34.6, y: 2.6, loc: 'L2', near: 3.5 },
  { id: 'v-sign-fr3', speaker: 'sign', x: 8.4, z: 12, y: 3, loc: 'L9', near: 3 },
  { id: 'v-sign-cr', speaker: 'sign', x: 0, z: -31.8, y: 3, loc: 'L4', near: 3 },
  { id: 'v-crowd-cr', speaker: 'crowd', x: 6.5, z: -30, y: 3, loc: 'L4', near: 3.5 },
  { id: 'v-sign-hq', speaker: 'sign', x: 19.3, z: 33.4, y: 2.8, loc: 'L13', near: 3 },
  { id: 'v-sign-bar', speaker: 'sign', x: 27, z: 11.2, y: 3, loc: 'L10', near: 3.5 },
  { id: 'v-sign-b', speaker: 'sign', x: -24, z: 31.6, y: 3, loc: 'L14', near: 3.5 },
  { id: 'v-crowd-p', speaker: 'crowd', x: -23, z: -8, y: 3, loc: 'L6', near: 5 },
  { id: 'v-duck', speaker: 'duck', x: 0, z: -8.5, y: 1.2, loc: 'L7', near: 6.5 },
];

/** Places that tick a `hub:visit-*` moment when the player comes close. */
export const VISITS: readonly { key: string; x: number; z: number; r: number }[] = [
  { key: 'hub:visit-atm-sign', x: -30.4, z: -34.6, r: 3.2 },
  { key: 'hub:visit-session-delayed', x: -13.8, z: 15, r: 3 },
  { key: 'hub:visit-big-screen', x: -24.5, z: 14.6, r: 2.6 },
  { key: 'hub:visit-water-tower', x: 28, z: 35.5, r: 4.2 },
  { key: 'hub:visit-footbridge', x: 5, z: -9.6, r: 1.6 },
];

/** First arrival: off the bus at Jardine Drive. */
export const SPAWN = { x: -14, z: -22.6 } as const;

/** Every minigame id with a door here (in map-list order). */
export const DOOR_ORDER: readonly MinigameId[] = ['checkin', 'punch', 'keytowel', 'chant', 'media', 'cog', 'quorum', 'bizcomm', 'dining', 'enbloc'];
