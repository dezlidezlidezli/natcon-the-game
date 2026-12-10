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

export const HUB_REV = 7;

/** Player and NPC collision radius (m). */
export const BODY_R = 0.45;
/** Door ring radius for entry (m). */
export const DOOR_R = 1.25;
/** Outer radius of the drawn marker ring (props.ts doorMarker: 15.5 of 16 texels of 1.4 m). */
export const PAD_RING_R = 1.36;
/** NPC bodies keep at least this clear of the drawn pad ring (m). */
export const NPC_PAD_CLEAR = 1.0;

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
    id: 'auditorium', loc: 'L11', x: -20, z: 7.5, w: 14, d: 10, h: 6.5, wall: 'brick', roof: 'tan', storeys: 2, sign: 'C AUDITORIUM',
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
/**
 * The bridge rails run only over the water (the channel, 0.3 m past each bank). Rails running on
 * over dry land made a body-wide dead-end nook between rail and lake shore at each corner
 * (play-test: stuck "between the ponds just north of the bridge", only one direction worked).
 */
export const RAIL_Z0 = -11.3;
export const RAIL_Z1 = -7.7;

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
  out.push({ minigame: 'chant', loc: 'L6', x: -9.8, z: -8.7, exitX: -9.8, exitZ: -8.7 + EXIT_OUT, nx: 0, nz: 1, building: '', label: 'gate', tagY: 3.75 });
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
  { kind: 'road', x0: -31.2, z0: -21, x1: 31.2, z1: -17 }, // North Terrace (meets the hedge)
  { kind: 'carpark', x0: -31.2, z0: -33, x1: -16, z1: -21 }, // Jardine Drive car park
  { kind: 'carpark', x0: 22.5, z0: -33, x1: 31.2, z1: -21 }, // FedLiving car park
  { kind: 'carpark', x0: 20.5, z0: 20, x1: 31.2, z1: 39.2 }, // main public car park
  { kind: 'road', x0: -31.2, z0: 19, x1: -21, z1: 22.5 }, // bus bay
  // Promenades and paths
  { kind: 'path', x0: -31.2, z0: 0, x1: 31.2, z1: 2.2 },
  { kind: 'path', x0: -31.2, z0: 15.6, x1: 31.2, z1: 18 },
  // the footbridge path stops at the deck and starts again past it (never under it)
  { kind: 'path', x0: 4, z0: -17, x1: 6, z1: -12.6 },
  { kind: 'path', x0: 4, z0: -6.6, x1: 6, z1: 0 },
  { kind: 'path', x0: -13.7, z0: -17, x1: -11.3, z1: 0 },
  { kind: 'path', x0: 22, z0: -17, x1: 24, z1: 0 },
  // approach paths start where the door's apron ends (no double paving)
  { kind: 'path', x0: -12, z0: -26, x1: -10, z1: -21 },
  { kind: 'path', x0: 3, z0: -29.6, x1: 5, z1: -21 },
  { kind: 'path', x0: 16, z0: -24, x1: 18, z1: -21 },
  // the south paths start at the promenade's edge (z 2.2), not under it
  { kind: 'path', x0: -12.6, z0: 2.2, x1: -6, z1: 15.6 },
  { kind: 'path', x0: 4, z0: 2.2, x1: 7, z1: 15.6 },
  { kind: 'path', x0: 21, z0: 2.2, x1: 23, z1: 15.6 },
  { kind: 'path', x0: 6, z0: 18, x1: 8, z1: 39.2 },
  // HQ walk: south of the HQ door pad (it ran straight across it), in line with the west walk
  { kind: 'path', x0: 8, z0: 34, x1: 20.5, z1: 36 },
  // the Business path crosses the bus bay as a crossing: path, road, path (never paved over the road)
  { kind: 'path', x0: -25, z0: 18, x1: -23, z1: 19 },
  { kind: 'path', x0: -25, z0: 22.5, x1: -23, z1: 24.5 },
  { kind: 'path', x0: -31.2, z0: 34, x1: 6, z1: 36 },
  { kind: 'path', x0: -6, z0: -24, x1: 3, z1: -22.5 },
  // Lawns and the paddock
  { kind: 'lawn', x0: -8, z0: 19.5, x1: 5, z1: 32.5 },
  { kind: 'paddock', x0: -31.2, z0: -14, x1: -15, z1: -2 },
  // Concrete aprons in front of doors
  { kind: 'apron', x0: -15, z0: -28.5, x1: -7, z1: -26 },
  { kind: 'apron', x0: -1, z0: -32, x1: 9, z1: -29.6 },
  { kind: 'apron', x0: 13, z0: -26.5, x1: 21, z1: -24 },
  { kind: 'apron', x0: -27, z0: 12.5, x1: -13, z1: 15.6 },
  { kind: 'apron', x0: -5.5, z0: 12, x1: 3.5, z1: 15.6 },
  { kind: 'apron', x0: 7.5, z0: 11.5, x1: 20.5, z1: 15.6 },
  { kind: 'apron', x0: 8, z0: 30, x1: 18, z1: 34 }, // HQ forecourt, out to the HQ walk
  { kind: 'apron', x0: -11.3, z0: -10.4, x1: -8, z1: -6 }, // Chant-off arch (meets the paddock path; its east post stays 1.6 m clear of the pond: no wedge notch)
  { kind: 'apron', x0: 7.8, z0: -5.0, x1: 11.4, z1: -1.4 }, // Avoid Student Media gate, beside the bridge
  { kind: 'path', x0: 6, z0: -3.5, x1: 7.8, z1: -1.9 }, // bridge path to the media gate (no gap, full width)
];

/** Diagonal lawn paths (drawn as strips). */
export const LAWN_PATHS: readonly (readonly [number, number])[][] = [
  [[-8, 19.5], [5, 32.5]],
  [[5, 19.5], [-8, 32.5]],
];


// ------------------------------------------------------------------ flat ground surfaces

/** Height of each ground layer (m): each at least 0.01 m above whatever it can overlap. */
export const GROUND_Y = { lawn: 0.01, paddock: 0.01, road: 0.03, carpark: 0.03, path: 0.06, apron: 0.07 } as const;
export const KERB_Y = 0.04;
export const LINE_Y = 0.05;
export const BANK_Y = 0.02;
export const WATER_Y = 0.04;
/** The channel sits a layer under the lake surface where they meet (no coplanar water). */
export const CHANNEL_Y = 0.03;

/** An oriented strip: centre, unit long axis, half length, half width. */
export interface OBox {
  cx: number;
  cz: number;
  ux: number;
  uz: number;
  hl: number;
  hw: number;
}
export type FlatShape = ({ t: 'box' } & Box) | ({ t: 'ellipse' } & Ellipse) | ({ t: 'obox' } & OBox);
export interface FlatSurface {
  id: string;
  kind: GroundRect['kind'] | 'kerb' | 'line' | 'lawnpath' | 'bank' | 'water' | 'under';
  y: number;
  shape: FlatShape;
}

/** Kerb strips round the asphalt (0.3 m wide, centred on each edge). */
export function kerbStrips(): Box[] {
  const out: Box[] = [];
  const asphalt = GROUND_RECTS.filter((r) => r.kind === 'road' || r.kind === 'carpark');
  const K = 0.15;
  const edgeX = BOUNDS.x1 - HEDGE_T;
  /** Parts of [a, b] not shared with a neighbouring asphalt rect on that edge (road meets car park: no kerb). */
  const open = (a: number, b: number, shared: [number, number][]): [number, number][] => {
    let segs: [number, number][] = [[a, b]];
    for (const [s0, s1] of shared) segs = segs.flatMap(([u, v]) => (s1 <= u || s0 >= v ? [[u, v]] : [[u, Math.max(u, s0)], [Math.min(v, s1), v]]).filter(([p, q]) => q - p > 0.01) as [number, number][]);
    return segs;
  };
  for (const r of asphalt) {
    // north and south kerbs run full length (they own the corners)
    for (const z of [r.z0, r.z1]) {
      const shared = asphalt.filter((o) => o !== r && (o.z1 === z || o.z0 === z) && (z === r.z0 ? o.z1 === z : o.z0 === z)).map((o) => [o.x0, o.x1] as [number, number]);
      for (const [a, b] of open(r.x0, r.x1, shared)) out.push({ x0: a, z0: z - K, x1: b, z1: z + K });
    }
    // east and west kerbs stop short of the corners, and none along the hedge
    for (const x of [r.x0, r.x1]) {
      if (Math.abs(Math.abs(x) - edgeX) < 0.01) continue;
      out.push({ x0: x - K, z0: r.z0 + K, x1: x + K, z1: r.z1 - K });
    }
  }
  return out;
}

/** Road dashes and car-park bay lines. */
export function laneLines(): Box[] {
  const out: Box[] = [];
  for (const r of GROUND_RECTS) {
    if (r.kind === 'road' && r.x1 - r.x0 > 20) {
      const zc = (r.z0 + r.z1) / 2;
      for (let x = r.x0 + 1; x < r.x1 - 1; x += 3) out.push({ x0: x - 0.75, z0: zc - 0.09, x1: x + 0.75, z1: zc + 0.09 });
    }
    if (r.kind === 'carpark') {
      for (let x = r.x0 + 1.2; x < r.x1 - 1; x += 3.4) for (const z of [r.z0 + 2.6, r.z1 - 2.6]) out.push({ x0: x - 0.07, z0: z - 2.3, x1: x + 0.07, z1: z + 2.3 });
    }
  }
  return out;
}

/** The diagonal lawn paths as strips (1.6 m wide). */
export function lawnPathStrips(): OBox[] {
  const full = LAWN_PATHS.map(([a, b]) => {
    const [ax, az] = a as readonly [number, number];
    const [bx2, bz] = b as readonly [number, number];
    const len = Math.hypot(bx2 - ax, bz - az);
    return { cx: (ax + bx2) / 2, cz: (az + bz) / 2, ux: (bx2 - ax) / len, uz: (bz - az) / len, hl: len / 2, hw: 0.8 };
  });
  // where two strips cross, the later one stops at the first one's edges (no coplanar overlap)
  const out: OBox[] = [];
  for (const s of full) {
    let pieces: [number, number][] = [[-s.hl, s.hl]];
    for (const o of full.slice(0, full.indexOf(s))) {
      const sin = Math.abs(s.ux * o.uz - s.uz * o.ux);
      if (sin < 0.2) continue;
      // crossing point along s
      const t = ((o.cx - s.cx) * o.uz - (o.cz - s.cz) * o.ux) / (s.ux * o.uz - s.uz * o.ux);
      const cut = o.hw / sin;
      pieces = pieces.flatMap(([u, v]) => [[u, Math.min(v, t - cut)], [Math.max(u, t + cut), v]].filter(([p, q]) => q! - p! > 0.05) as [number, number][]);
    }
    for (const [u, v] of pieces) out.push({ ...s, cx: s.cx + s.ux * (u + v) / 2, cz: s.cz + s.uz * (u + v) / 2, hl: (v - u) / 2 });
  }
  return out;
}

/** Water strips of the channel (drawn; the colliders are CHANNEL). */
export function channelWater(): Box[] {
  // (nothing under the bridge deck: it was hidden there, drawn twice)
  return [...CHANNEL];
}

/** Every flat surface the hub draws above the grass, with its height (the audit's inventory). */
export function flatSurfaces(): FlatSurface[] {
  const out: FlatSurface[] = [];
  const B = BOUNDS;
  ([
    [B.x0 - 50, B.z0 - 50, B.x1 + 50, B.z0],
    [B.x0 - 50, B.z0, B.x0, B.z1],
    [B.x1, B.z0, B.x1 + 50, B.z1],
  ] as const).forEach(([x0, z0, x1, z1], i) => out.push({ id: `under:${i}`, kind: 'under', y: 0.01, shape: { t: 'box', x0, z0, x1, z1 } }));
  GROUND_RECTS.forEach((r, i) => out.push({ id: `${r.kind}:${i}@${r.x0},${r.z0}`, kind: r.kind, y: GROUND_Y[r.kind], shape: { t: 'box', x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1 } }));
  kerbStrips().forEach((b, i) => out.push({ id: `kerb:${i}`, kind: 'kerb', y: KERB_Y, shape: { t: 'box', ...b } }));
  laneLines().forEach((b, i) => out.push({ id: `line:${i}`, kind: 'line', y: LINE_Y, shape: { t: 'box', ...b } }));
  lawnPathStrips().forEach((o, i) => out.push({ id: `lawnpath:${i}`, kind: 'lawnpath', y: GROUND_Y.path, shape: { t: 'obox', ...o } }));
  LAKES.forEach((l, i) => {
    out.push({ id: `bank:${i}`, kind: 'bank', y: BANK_Y, shape: { t: 'ellipse', x: l.x, z: l.z, rx: l.rx + 0.7, rz: l.rz + 0.6 } });
    out.push({ id: `lake:${i}`, kind: 'water', y: WATER_Y, shape: { t: 'ellipse', ...l } });
  });
  channelWater().forEach((b, i) => out.push({ id: `channel-water:${i}`, kind: 'water', y: CHANNEL_Y, shape: { t: 'box', ...b } }));
  return out;
}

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
  { kind: 'shrub', x: -9, z: 19 }, { kind: 'shrub', x: 9.5, z: 19 }, // clear of the promenade edge { kind: 'shrub', x: -29, z: 14.5 },
  // vehicles
  { kind: 'bus', x: -24, z: -27 },
  { kind: 'car', x: 25, z: -28, rot: true, seed: 1 }, { kind: 'car', x: 28.4, z: -23.4, rot: true, seed: 3 },
  { kind: 'car', x: 23, z: 25, rot: true, seed: 4 }, { kind: 'car', x: -28.5, z: -23.3, rot: true, seed: 8 } /* inside its bay, off the road */,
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
  { kind: 'post', x: -12.8, z: 15, text: 'SESSION DELAYED' }, // in the verge, off the auditorium apron
  // lamps beside the walks, never on them (and clear of the auditorium)
  { kind: 'lamp', x: -14.4, z: -0.4 }, { kind: 'lamp', x: 3.7, z: -1 },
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
    case 'shelter': {
      // the glass back wall, posts and seat stand at the back; the front is open under the roof
      const s = bx(3.2, 0.6);
      return p.rot ? { ...s, x0: s.x0 - 0.35, x1: s.x1 - 0.35 } : { ...s, z0: s.z0 - 0.35, z1: s.z1 - 0.35 };
    }
    case 'picnic':
      return bx(2, 1.6);
    case 'bbq':
      return bx(1.4, 0.8);
    case 'board':
      return bx(2.3, 0.3);
    case 'tower':
      return null; // only its four legs are solid (solids()): you can walk under the tank
    case 'post':
    case 'lamp':
      return { x: p.x, z: p.z, r: 0.18 };
    default:
      return null;
  }
}

/** Water tower leg offsets from its centre (world.ts draws them). */
export const TOWER_LEGS: readonly (readonly [number, number])[] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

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

export type SolidShape = ({ t: 'box' } & Box) | ({ t: 'circle' } & Circle) | ({ t: 'ellipse' } & Ellipse);
/** One collider with a stable id (for the audit: what it is and which drawn thing it stands for). */
export interface NamedSolid {
  id: string;
  shape: SolidShape;
}

const bx = (b: Box): SolidShape => ({ t: 'box', ...b });
/** Side-door porch posts: offset along the face and out from the wall (drawn in world.ts). */
export const PORCH_POST_X = 1.6;
export const PORCH_POST_Z = 1.5;
/** Outdoor arch: posts at +-1.3 (0.22 square), so +-1.41 overall. */
export const GATE_HALF_W = 1.42;
/** Bridge rail band inside each deck edge (rail 0.1 at 0.06 in, posts 0.12). */
export const RAIL_W = 0.13;
/** The auditorium's big screen: offset along its front from the centre (between its two doors). */
export const AUDITORIUM_SCREEN_AT = -0.25;

/** Every collider, named. `solids()` is exactly these. */
export function namedSolids(): NamedSolid[] {
  const out: NamedSolid[] = [];
  const H = ['N', 'S', 'W', 'E'];
  hedges().forEach((b, i) => out.push({ id: `hedge:${H[i]}`, shape: bx(b) }));
  paddockFence().forEach((b, i) => out.push({ id: `fence:${i}`, shape: bx(b) }));
  CHANNEL.forEach((b, i) => out.push({ id: `channel:${i ? 'E' : 'W'}`, shape: bx(b) }));
  for (const b of BUILDINGS) {
    out.push({ id: `building:${b.id}`, shape: bx({ x0: b.x - b.w / 2, z0: b.z - b.d / 2, x1: b.x + b.w / 2, z1: b.z + b.d / 2 }) });
    // door frames, porches and sliding leaves stand proud of the wall: solid too
    for (const d of b.doors) {
      if (d.face === 'front') {
        const out2 = 0.45; // as deep as the drawn frame and jambs; a pad edge just touches it
        out.push({ id: `frame:${d.minigame}`, shape: bx({ x0: b.x + d.at - 1.5, z0: b.z + b.d / 2, x1: b.x + d.at + 1.5, z1: b.z + b.d / 2 + out2 }) });
      } else out.push({ id: `frame:${d.minigame}`, shape: bx({ x0: b.x + b.w / 2, z0: b.z + d.at - 1.5, x1: b.x + b.w / 2 + 0.45, z1: b.z + d.at + 1.5 }) });
      // the side door's porch stands on two posts
      if (d.label === 'side' && d.face === 'front') for (const [k, sx] of [-PORCH_POST_X, PORCH_POST_X].entries()) out.push({ id: `porch-post:${d.minigame}:${k ? 'R' : 'L'}`, shape: bx({ x0: b.x + d.at + sx - 0.1, z0: b.z + b.d / 2 + PORCH_POST_Z - 0.1, x1: b.x + d.at + sx + 0.1, z1: b.z + b.d / 2 + PORCH_POST_Z + 0.1 }) });
    }
  }
  // the paddock gate arch posts
  [PADDOCK.gateZ0, PADDOCK.gateZ1].forEach((gz, i) => out.push({ id: `paddock-gate:${i}`, shape: bx({ x0: PADDOCK.x1 - 0.12, z0: gz - 0.12, x1: PADDOCK.x1 + 0.12, z1: gz + 0.12 }) }));
  // outdoor door arches: posts and the closed gate leaves between them (a wall you walk round)
  for (const d of DOORS) {
    if (d.building) continue;
    const w = doorwayOf(d);
    out.push({ id: `gate:${d.minigame}`, shape: bx({ x0: w.x - GATE_HALF_W, z0: w.z - 0.12, x1: w.x + GATE_HALF_W, z1: w.z + 0.12 }) });
  }
  // the footbridge rails (posts and top rail) along both deck edges
  out.push({ id: 'rail:W', shape: bx({ x0: BRIDGE.x0, z0: RAIL_Z0, x1: BRIDGE.x0 + RAIL_W, z1: RAIL_Z1 }) });
  out.push({ id: 'rail:E', shape: bx({ x0: BRIDGE.x1 - RAIL_W, z0: RAIL_Z0, x1: BRIDGE.x1, z1: RAIL_Z1 }) });
  for (const p of PROPS) {
    // the water tower's legs (drawn 0.2 m square at +-1 m); the tank is overhead
    if (p.kind === 'tower') for (const [lx, lz] of TOWER_LEGS) out.push({ id: `tower-leg:${lx},${lz}`, shape: { t: 'circle', x: p.x + lx, z: p.z + lz, r: 0.15 } });
    const s = propSolid(p);
    if (!s) continue;
    out.push({ id: `prop:${p.kind}@${p.x},${p.z}`, shape: 'r' in s ? { t: 'circle', ...s } : bx(s) });
  }
  LAKES.forEach((e, i) => out.push({ id: `lake:${i ? 'E' : 'W'}`, shape: { t: 'ellipse', ...e } }));
  return out;
}

let solidCache: Solids | null = null;
/** Everything that blocks movement. */
export function solids(): Solids {
  if (solidCache) return solidCache;
  const boxes: Box[] = [];
  const circles: Circle[] = [];
  const ellipses: Ellipse[] = [];
  for (const { shape: s } of namedSolids()) {
    if (s.t === 'box') boxes.push({ x0: s.x0, z0: s.z0, x1: s.x1, z1: s.z1 });
    else if (s.t === 'circle') circles.push({ x: s.x, z: s.z, r: s.r });
    else ellipses.push({ x: s.x, z: s.z, rx: s.rx, rz: s.rz });
  }
  solidCache = { boxes, circles, ellipses };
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
  | 'left' | 'unity' | 'salt' | 'grassroots' | 'observer' | 'media' | 'liberal'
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
  { id: 'n-liberal-bar', kind: 'liberal', x: 26.5, z: 17, loc: 'L10', roam: 2.5, seed: 51 },
];

/** NPC body radius (m). */
export const NPC_R = 0.42;
/** Lanes in front of doors where NPCs may not stand: the marker, the walk out, the exit point. */
export function NPC_LANES(): { id: string; x: number; z: number; r: number }[] {
  return DOORS.flatMap((d) => [
    // an NPC's body stays NPC_PAD_CLEAR (about 1 m) clear of the drawn pad ring
    { id: `${d.minigame}:marker`, x: d.x, z: d.z, r: PAD_RING_R + NPC_PAD_CLEAR + NPC_R },
    { id: `${d.minigame}:out`, x: (d.x + d.exitX) / 2, z: (d.z + d.exitZ) / 2, r: 1.8 },
    { id: `${d.minigame}:exit`, x: d.exitX, z: d.exitZ, r: 1.4 },
  ]);
}

/** The duck on the west lake (drawn in world.ts). */
export const DUCK = { x: 0.9, z: -9.5 } as const;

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
  { id: 'v-chair', speaker: 'chair', x: -17, z: 12.7, y: 5.4, loc: 'L11', near: 4 },
  { id: 'v-screen', speaker: 'screen', x: -20.25, z: 12.7, y: 3.6, loc: 'L11', near: 3.2 },
  { id: 'v-crowd-a', speaker: 'crowd', x: -20, z: 19, y: 3, loc: 'L11', near: 4.5 },
  { id: 'v-sign-a', speaker: 'sign', x: -12.8, z: 15, y: 2.6, loc: 'L11', near: 3 },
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
  { key: 'hub:visit-session-delayed', x: -12.8, z: 15, r: 3 },
  { key: 'hub:visit-big-screen', x: -20.25, z: 13.1, r: 2.6 },
  { key: 'hub:visit-water-tower', x: 28, z: 35.5, r: 4.2 },
  { key: 'hub:visit-footbridge', x: 5, z: -9.6, r: 1.6 },
];

/** First arrival: off the bus at Jardine Drive. */
export const SPAWN = { x: -14, z: -22.6 } as const;

/** Every minigame id with a door here (in map-list order). */
export const DOOR_ORDER: readonly MinigameId[] = ['checkin', 'punch', 'keytowel', 'chant', 'media', 'cog', 'quorum', 'bizcomm', 'dining', 'enbloc'];
