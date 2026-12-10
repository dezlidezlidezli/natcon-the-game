/**
 * Mechanical overlap audit of the campus layout (pure, deterministic; run by tests/hubaudit.test.ts).
 *
 * It enumerates everything the hub places, with a footprint, and checks every pair against the
 * rules in docs/AUDIT_OVERLAPS.md. `auditHub()` returns a typed list of problems; intentional
 * overlaps are matched against the commented `ALLOW` list and come back with `allowed` set.
 *
 * The "drawn solids" inventory below mirrors what src/hub/world.ts actually builds (sizes quoted from
 * there), independently of `namedSolids()`, so a drawn thing without a collider (or the reverse)
 * shows up as a problem instead of being true by construction.
 */
import {
  APRON_HALF_W, AUDITORIUM_SCREEN_AT as SCREEN_AT, BODY_R, BOUNDS, BRIDGE, BUILDINGS, DOORS, DUCK, GROUND_RECTS, HEDGE_T, NPCS, NPC_LANES, NPC_R, PADDOCK, PROPS, RAIL_Z0, RAIL_Z1, SPAWN, TOWER_LEGS,
  VOICES, KIT_SPOTS, LOC_SPOTS, apronOf, cellOf, distances, doorwayOf, flatSurfaces, guideRoute, isBlocked, lawnPathStrips, namedSolids,
  nearestOpen, walkGrid, type Box, type FlatShape, type FlatSurface, type PropDef,
} from './hub';
import { PAD_LEAVE_R, PAD_R } from './hubPads';

export type ProblemKind =
  | 'solid-solid' // 1
  | 'solid-walkway' | 'narrow-walkway' // 2
  | 'coplanar' | 'paving-overlap' | 'path-water' | 'path-road' | 'paving-gap' // 3
  | 'pad-pad' | 'pad-solid' | 'pad-through-path' | 'pad-unreachable' // 4
  | 'anchor-conflict' | 'sign-before-door' // 5
  | 'npc-solid' | 'npc-lane' | 'npc-npc' | 'npc-choke' // 6
  | 'spot-blocked' | 'spot-on-pad' | 'door-unreachable' | 'guide-over-pad' // 7
  | 'out-of-bounds' | 'height' | 'duplicate' // 8
  | 'drawn-no-collider' | 'collider-not-drawn'; // 9

export interface Problem {
  kind: ProblemKind;
  ids: string[];
  at: { x: number; z: number };
  /** Penetration depth or gap (m), overlap area (m²), or shortfall, depending on the kind. */
  amount: number;
  note?: string;
  /** Set when an ALLOW entry covers it: the reason. */
  allowed?: string;
}

/** Minimum clear walking width: 1.6 x the player's diameter. */
export const MIN_CLEAR = 1.6 * 2 * BODY_R;
/** Below this, a pinch on a guide route counts as a choke point (m). */
export const CHOKE_W = 3;
/** A thin dressing may stand this far proud of its collider (a body stops BODY_R away). */
export const DRAWN_TOL = 0.32;
/** Paving gaps narrower than this read as a crack, not a verge (m). */
export const SEAM_MAX = 0.35;
const EPS = 0.01;

/**
 * Intentional overlaps. Each entry: the kind, id prefixes that must all match the problem's ids,
 * and why it is fine. Keep it short and specific.
 */
export const ALLOW: readonly { kind: ProblemKind; ids: string[]; why: string }[] = [
  { kind: 'solid-walkway', ids: ['rail:', 'bridge'], why: 'the bridge rails bound its own deck' },
  { kind: 'anchor-conflict', ids: ['voice:v-sign-atm', 'post:TO ATM ->'], why: "the sign's own voice; post label and bubble never show together" },
  { kind: 'anchor-conflict', ids: ['voice:v-sign-a', 'post:SESSION DELAYED'], why: "the sign's own voice; post label and bubble never show together" },
];

// ------------------------------------------------------------------ geometry

type Shape = FlatShape | { t: 'circle'; x: number; z: number; r: number };
interface Item {
  id: string;
  group: string;
  shape: Shape;
}

function bbox(s: Shape): Box {
  switch (s.t) {
    case 'box':
      return s;
    case 'circle':
      return { x0: s.x - s.r, z0: s.z - s.r, x1: s.x + s.r, z1: s.z + s.r };
    case 'ellipse':
      return { x0: s.x - s.rx, z0: s.z - s.rz, x1: s.x + s.rx, z1: s.z + s.rz };
    case 'obox': {
      const ex = Math.abs(s.ux) * s.hl + Math.abs(s.uz) * s.hw;
      const ez = Math.abs(s.uz) * s.hl + Math.abs(s.ux) * s.hw;
      return { x0: s.cx - ex, z0: s.cz - ez, x1: s.cx + ex, z1: s.cz + ez };
    }
  }
}

/** Depth of a point inside a shape (m): > 0 inside, <= 0 outside (approximate for ellipses). */
function depth(s: Shape, x: number, z: number): number {
  switch (s.t) {
    case 'box':
      return Math.min(x - s.x0, s.x1 - x, z - s.z0, s.z1 - z);
    case 'circle':
      return s.r - Math.hypot(x - s.x, z - s.z);
    case 'ellipse': {
      const k = Math.hypot((x - s.x) / s.rx, (z - s.z) / s.rz);
      return (1 - k) * Math.min(s.rx, s.rz);
    }
    case 'obox': {
      const dx = x - s.cx;
      const dz = z - s.cz;
      return Math.min(s.hl - Math.abs(dx * s.ux + dz * s.uz), s.hw - Math.abs(-dx * s.uz + dz * s.ux));
    }
  }
}

/** Overlap of two shapes by sampling their bbox intersection: max shared depth and area. */
function overlap(a: Shape, b: Shape, step = 0.05): { depth: number; area: number; x: number; z: number } | null {
  const A = bbox(a);
  const B = bbox(b);
  const x0 = Math.max(A.x0, B.x0);
  const x1 = Math.min(A.x1, B.x1);
  const z0 = Math.max(A.z0, B.z0);
  const z1 = Math.min(A.z1, B.z1);
  if (x1 - x0 <= 1e-6 || z1 - z0 <= 1e-6) return null;
  let best = 0;
  let n = 0;
  let bx = 0;
  let bz = 0;
  for (let x = x0 + step / 2; x < x1; x += step) {
    for (let z = z0 + step / 2; z < z1; z += step) {
      const d = Math.min(depth(a, x, z), depth(b, x, z));
      if (d <= 0) continue;
      n++;
      if (d > best) {
        best = d;
        bx = x;
        bz = z;
      }
    }
  }
  if (!n) return null;
  return { depth: best, area: n * step * step, x: bx, z: bz };
}

const r2 = (v: number): number => Math.round(v * 100) / 100;
const centre = (s: Shape): { x: number; z: number } => {
  const b = bbox(s);
  return { x: r2((b.x0 + b.x1) / 2), z: r2((b.z0 + b.z1) / 2) };
};

// ------------------------------------------------------------------ inventory

const doorBuilding = new Map(DOORS.map((d) => [d.minigame as string, d.building]));

/** Which structure a collider belongs to (overlaps inside one structure are by design). */
function groupOf(id: string): string {
  const [k, rest = ''] = id.split(':');
  if (k === 'hedge') return 'hedge';
  if (k === 'fence' || k === 'paddock-gate') return 'paddock';
  if (k === 'channel' || k === 'lake') return 'water';
  if (k === 'building' || k === 'facade') return `building:${rest}`;
  if (k === 'frame' || k === 'porch-post') {
    const m = rest.split(':')[0] ?? '';
    return `building:${doorBuilding.get(m) ?? m}`;
  }
  if (k === 'gate') return `gate:${rest}`;
  if (k === 'rail') return 'bridge';
  return id;
}

export function colliders(): Item[] {
  return namedSolids().map((n) => ({ id: n.id, group: groupOf(n.id), shape: n.shape }));
}

/**
 * Everything world.ts draws as an upright solid below head height, with its drawn footprint
 * (sizes from world.ts / props.ts). Overhead parts (roofs, awnings, porch roofs, sign panels,
 * lamp heads, beacons) are left out: they cannot touch a walker.
 */
export function drawnSolids(): Item[] {
  const out: Item[] = [];
  const box = (id: string, x0: number, z0: number, x1: number, z1: number): void => {
    out.push({ id, group: groupOf(id), shape: { t: 'box', x0, z0, x1, z1 } });
  };
  const B = BOUNDS;
  const t = HEDGE_T;
  box('hedge:N', B.x0, B.z0, B.x1, B.z0 + t);
  box('hedge:S', B.x0, B.z1 - t, B.x1, B.z1);
  box('hedge:W', B.x0, B.z0, B.x0 + t, B.z1);
  box('hedge:E', B.x1 - t, B.z0, B.x1, B.z1);
  // paddock fence: rails and posts 0.16 thick along each fence line; the gate arch posts 0.22
  const P = PADDOCK;
  box('fence:0', P.x0, P.z0 - 0.08, P.x1 + 0.08, P.z0 + 0.08);
  box('fence:1', P.x0, P.z1 - 0.08, P.x1 + 0.08, P.z1 + 0.08);
  box('fence:2', P.x1 - 0.08, P.z0, P.x1 + 0.08, P.gateZ0);
  box('fence:3', P.x1 - 0.08, P.gateZ1, P.x1 + 0.08, P.z1);
  for (const [i, gz] of [P.gateZ0, P.gateZ1].entries()) box(`paddock-gate:${i}`, P.x1 - 0.11, gz - 0.11, P.x1 + 0.11, gz + 0.11);
  for (const b of BUILDINGS) {
    const fz = b.z + b.d / 2;
    box(`building:${b.id}`, b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, fz);
    if (b.id === 'auditorium') box('facade:auditorium', b.x + SCREEN_AT - 1.3, fz, b.x + SCREEN_AT + 1.3, fz + 0.31); // the big screen on the facade
    for (const d of b.doors) {
      // door group: frame 2.9 wide to +0.15, leaves at +0.3 (+-0.04), jambs to +0.38
      box(`frame:${d.minigame}`, b.x + d.at - 1.45, fz, b.x + d.at + 1.45, fz + 0.38);
      if (d.label === 'side') for (const [k, sx] of [-1.6, 1.6].entries()) box(`porch-post:${d.minigame}:${k ? 'R' : 'L'}`, b.x + d.at + sx - 0.08, fz + 1.42, b.x + d.at + sx + 0.08, fz + 1.58);
    }
  }
  // outdoor gate arches: posts at +-1.3 (0.22 square), closed leaves between them (0.08 thick)
  for (const d of DOORS) {
    if (d.building) continue;
    const w = doorwayOf(d);
    box(`gate:${d.minigame}`, w.x - 1.41, w.z - 0.11, w.x + 1.41, w.z + 0.11);
  }
  // footbridge rails and posts (0.12 square posts, 0.06 in from each deck edge)
  box('rail:W', BRIDGE.x0, RAIL_Z0, BRIDGE.x0 + 0.12, RAIL_Z1);
  box('rail:E', BRIDGE.x1 - 0.12, RAIL_Z0, BRIDGE.x1, RAIL_Z1);
  for (const p of PROPS) {
    // the water tower stands on four 0.2 m legs (the tank is overhead: walk under it)
    if (p.kind === 'tower') for (const [lx, lz] of TOWER_LEGS) out.push({ id: `prop:tower-leg@${p.x + lx},${p.z + lz}`, group: `prop:${p.kind}@${p.x},${p.z}`, shape: { t: 'box', x0: p.x + lx - 0.1, z0: p.z + lz - 0.1, x1: p.x + lx + 0.1, z1: p.z + lz + 0.1 } });
    const s = drawnProp(p);
    if (s) out.push({ id: `prop:${p.kind}@${p.x},${p.z}`, group: `prop:${p.kind}@${p.x},${p.z}`, shape: s });
  }
  return out;
}

/** Drawn footprint of a prop from world.ts / props.ts. */
function drawnProp(p: PropDef): Shape | null {
  const bx = (w: number, d: number, oz = 0): Shape => {
    const [hw, hd] = p.rot ? [d / 2, w / 2] : [w / 2, d / 2];
    const [ox, oz2] = p.rot ? [oz, 0] : [0, oz];
    return { t: 'box', x0: p.x + ox - hw, z0: p.z + oz2 - hd, x1: p.x + ox + hw, z1: p.z + oz2 + hd };
  };
  switch (p.kind) {
    case 'tree':
      return { t: 'circle', x: p.x, z: p.z, r: 0.35 };
    case 'shrub':
      return { t: 'circle', x: p.x, z: p.z, r: 0.85 };
    case 'rock':
      return { t: 'circle', x: p.x, z: p.z, r: 0.75 };
    case 'bench':
      return bx(2.3, 0.8);
    case 'bin':
      return bx(0.66, 0.66);
    case 'car':
      return bx(4.1, 1.9);
    case 'bus':
      return bx(10.04, 2.8);
    case 'shelter':
      return bx(3.22, 0.52, -0.35);
    case 'picnic':
      return bx(2, 1.6);
    case 'bbq':
      return bx(1.4, 0.8);
    case 'board':
      return bx(2.2, 0.2);
    case 'post':
      return bx(0.14, 0.14);
    case 'lamp':
      return bx(0.12, 0.12);
    default:
      return null;
  }
}

interface Walkway {
  id: string;
  shape: FlatShape;
  /** Width across the walking direction (m) and the direction (unit). */
  ux: number;
  uz: number;
  len: number;
  wid: number;
  ox: number;
  oz: number;
}

/** Paths, aprons, lawn paths and the bridge deck, as walkways with a walking axis. */
export function walkways(): Walkway[] {
  const out: Walkway[] = [];
  GROUND_RECTS.forEach((r, i) => {
    if (r.kind !== 'path' && r.kind !== 'apron') return;
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    // walked along its long side, unless the short side is too short to be a width (a crossing stub)
    const along = Math.min(w, d) < MIN_CLEAR ? w < d : w >= d;
    out.push({ id: `${r.kind}:${i}@${r.x0},${r.z0}`, shape: { t: 'box', ...r }, ux: along ? 1 : 0, uz: along ? 0 : 1, len: along ? w : d, wid: along ? d : w, ox: along ? r.x0 : (r.x0 + r.x1) / 2, oz: along ? (r.z0 + r.z1) / 2 : r.z0 });
  });
  lawnPathStrips().forEach((o, i) => out.push({ id: `lawnpath:${i}`, shape: { t: 'obox', ...o }, ux: o.ux, uz: o.uz, len: o.hl * 2, wid: o.hw * 2, ox: o.cx - o.ux * o.hl, oz: o.cz - o.uz * o.hl }));
  out.push({ id: 'bridge', shape: { t: 'box', ...BRIDGE }, ux: 0, uz: 1, len: BRIDGE.z1 - BRIDGE.z0, wid: BRIDGE.x1 - BRIDGE.x0, ox: (BRIDGE.x0 + BRIDGE.x1) / 2, oz: BRIDGE.z0 });
  return out;
}

/** Longest free run across a walkway at a station (m), sampling colliders as drawn (r = 0). */
function clearRun(x: number, z: number, nx: number, nz: number, half: number): number {
  let best = 0;
  let run = 0;
  const step = 0.05;
  for (let s = -half + step / 2; s < half; s += step) {
    if (isBlocked(x + nx * s, z + nz * s, 0.001)) run = 0;
    else run += step;
    best = Math.max(best, run);
  }
  return best;
}

// ------------------------------------------------------------------ the audit

export function auditHub(): Problem[] {
  const out: Problem[] = [];
  const add = (p: Problem): void => {
    out.push(p);
  };
  const C = colliders();
  const D = drawnSolids();
  const W = walkways();
  const F = flatSurfaces();

  // 1. solid ∩ solid (different structures)
  for (let i = 0; i < C.length; i++) {
    for (let j = i + 1; j < C.length; j++) {
      const a = C[i]!;
      const b = C[j]!;
      if (a.group === b.group) continue;
      const o = overlap(a.shape, b.shape);
      if (o && o.depth > EPS) add({ kind: 'solid-solid', ids: [a.id, b.id], at: { x: r2(o.x), z: r2(o.z) }, amount: r2(o.depth) });
    }
  }

  // 1b. facade dressing drawn through a door frame or porch (same building, so not seen above)
  for (const f of D.filter((x) => x.id.startsWith('facade:'))) {
    for (const d of D.filter((x) => /^(frame|porch-post):/.test(x.id))) {
      const o = overlap(f.shape, d.shape);
      if (o && o.depth > EPS) add({ kind: 'solid-solid', ids: [f.id, d.id], at: { x: r2(o.x), z: r2(o.z) }, amount: r2(o.area), note: 'drawn through the door' });
    }
  }

  // 2. solid ∩ walkway; clear width along every walkway and door approach
  for (const w of W) {
    for (const c of C) {
      const o = overlap(c.shape, w.shape);
      if (!o || o.depth <= EPS) continue;
      // door frames, porches and gates stand on their own door's apron; buildings only touch theirs
      if (w.id.startsWith('apron') && /^(frame|porch-post|gate):/.test(c.id)) continue;
      // street furniture on a wide plaza is fine while the clear width holds (checked below)
      if (Math.min(w.wid, w.len) >= 4 && !c.id.startsWith('building')) continue;
      add({ kind: 'solid-walkway', ids: [c.id, w.id], at: { x: r2(o.x), z: r2(o.z) }, amount: r2(o.depth) });
    }
    const nx = -w.uz;
    const nz = w.ux;
    let worst = Infinity;
    let wat = { x: 0, z: 0 };
    for (let s = 0.3; s < w.len - 0.3; s += 0.25) {
      const x = w.ox + w.ux * s;
      const z = w.oz + w.uz * s;
      const run = clearRun(x, z, nx, nz, w.wid / 2);
      if (run < worst) {
        worst = run;
        wat = { x: r2(x), z: r2(z) };
      }
    }
    if (worst < MIN_CLEAR - 1e-6) add({ kind: 'narrow-walkway', ids: [w.id], at: wat, amount: r2(MIN_CLEAR - worst), note: `clear ${worst.toFixed(2)} m` });
  }
  for (const d of DOORS) {
    const a = apronOf(d);
    let worst = Infinity;
    for (let z = a.z0 + 0.6; z < a.z1; z += 0.2) worst = Math.min(worst, clearRun((a.x0 + a.x1) / 2, z, 1, 0, APRON_HALF_W));
    if (worst < MIN_CLEAR) add({ kind: 'narrow-walkway', ids: [`approach:${d.minigame}`], at: { x: d.x, z: d.z }, amount: r2(MIN_CLEAR - worst) });
  }

  // 3. flat surfaces: coplanar overlaps, double paving, paving on water / road, seams
  const paving = (f: FlatSurface): boolean => f.kind === 'path' || f.kind === 'apron' || f.kind === 'lawnpath';
  for (let i = 0; i < F.length; i++) {
    for (let j = i + 1; j < F.length; j++) {
      const a = F[i]!;
      const b = F[j]!;
      const o = overlap(a.shape, b.shape, 0.05);
      if (!o || o.area < 0.005) continue;
      const at = { x: r2(o.x), z: r2(o.z) };
      if (Math.abs(a.y - b.y) < 0.005) add({ kind: 'coplanar', ids: [a.id, b.id], at, amount: r2(o.area), note: `both at y ${a.y}` });
      else if (paving(a) && paving(b)) add({ kind: 'paving-overlap', ids: [a.id, b.id], at, amount: r2(o.area) });
      else if ((paving(a) && b.kind === 'water') || (paving(b) && a.kind === 'water')) add({ kind: 'path-water', ids: [a.id, b.id], at, amount: r2(o.area) });
      else if ((paving(a) && (b.kind === 'road' || b.kind === 'carpark')) || (paving(b) && (a.kind === 'road' || a.kind === 'carpark'))) add({ kind: 'path-road', ids: [a.id, b.id], at, amount: r2(o.area) });
    }
  }
  // paving under the bridge deck is drawn twice (hidden inside the deck); water under it likewise
  for (const f of F) {
    if (!paving(f) && f.kind !== 'water') continue;
    const o = overlap(f.shape, { t: 'box', ...BRIDGE });
    if (o && o.area > 0.05) add({ kind: f.kind === 'water' ? 'path-water' : 'paving-overlap', ids: ['bridge', f.id], at: { x: r2(o.x), z: r2(o.z) }, amount: r2(o.area), note: 'hidden under the deck' });
  }
  const rects = F.filter((f) => (paving(f) || f.kind === 'road' || f.kind === 'carpark') && f.shape.t === 'box');
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i]!.shape as Box;
      const b = rects[j]!.shape as Box;
      const gx = Math.max(b.x0 - a.x1, a.x0 - b.x1);
      const gz = Math.max(b.z0 - a.z1, a.z0 - b.z1);
      const ovx = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const ovz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
      const g = gx > 1e-6 && ovz > 0.3 ? gx : gz > 1e-6 && ovx > 0.3 ? gz : 0;
      if (g > 1e-6 && g < SEAM_MAX) add({ kind: 'paving-gap', ids: [rects[i]!.id, rects[j]!.id], at: { x: r2((Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2), z: r2((Math.max(a.z0, b.z0) + Math.min(a.z1, b.z1)) / 2) }, amount: r2(g) });
    }
  }

  // 4. pads
  const g = walkGrid();
  const fromSpawn = distances(cellOf(SPAWN.x, SPAWN.z), g);
  DOORS.forEach((d, i) => {
    for (const e of DOORS.slice(i + 1)) {
      const dd = Math.hypot(d.x - e.x, d.z - e.z);
      if (dd < 2 * PAD_LEAVE_R) add({ kind: 'pad-pad', ids: [`pad:${d.minigame}`, `pad:${e.minigame}`], at: { x: d.x, z: d.z }, amount: r2(2 * PAD_LEAVE_R - dd) });
    }
    const pad: Shape = { t: 'circle', x: d.x, z: d.z, r: PAD_R };
    for (const c of C) {
      const o = overlap(pad, c.shape);
      if (o && o.depth > EPS) add({ kind: 'pad-solid', ids: [`pad:${d.minigame}`, c.id], at: { x: r2(o.x), z: r2(o.z) }, amount: r2(o.depth) });
    }
    GROUND_RECTS.forEach((r, k) => {
      if (r.kind !== 'path') return;
      if (!overlap(pad, { t: 'box', ...r })) return;
      // a through route: the path runs on past the pad on both sides (an approach ends at the door)
      const ew = r.x1 - r.x0 >= r.z1 - r.z0;
      const before = ew ? d.x - r.x0 : d.z - r.z0;
      const after = ew ? r.x1 - d.x : r.z1 - d.z;
      const deadEnd = !ew && r.z0 >= doorwayOf(d).z - 0.05;
      if (!deadEnd && before > PAD_R + 0.5 && after > PAD_R + 0.5) add({ kind: 'pad-through-path', ids: [`pad:${d.minigame}`, `path:${k}@${r.x0},${r.z0}`], at: { x: d.x, z: d.z }, amount: 0 });
    });
    if ((fromSpawn[nearestOpen(d.x, d.z, g)] ?? -1) < 0) add({ kind: 'pad-unreachable', ids: [`pad:${d.minigame}`], at: { x: d.x, z: d.z }, amount: 0 });
  });

  // 5. label anchors (door tags, sign posts, voices) and signs in front of doors
  const anchors: { id: string; x: number; y: number; z: number }[] = [];
  for (const d of DOORS) {
    const b = BUILDINGS.find((x) => x.id === d.building);
    const w = doorwayOf(d);
    anchors.push({ id: `door:${d.minigame}`, x: w.x, y: b ? (d.label === 'side' ? 3.95 : 3.55) : d.tagY, z: w.z + (b ? 0.4 : 0.3) });
  }
  for (const p of PROPS) if (p.kind === 'post') anchors.push({ id: `post:${p.text ?? ''}`, x: p.x, y: 2.1, z: p.z + 0.2 });
  for (const v of VOICES) anchors.push({ id: `voice:${v.id}`, x: v.x, y: v.y, z: v.z });
  for (let i = 0; i < anchors.length; i++) {
    for (let j = i + 1; j < anchors.length; j++) {
      const a = anchors[i]!;
      const b = anchors[j]!;
      const dh = Math.hypot(a.x - b.x, a.z - b.z);
      if (dh < 1.5 && Math.abs(a.y - b.y) < 1.2) add({ kind: 'anchor-conflict', ids: [a.id, b.id], at: { x: r2(a.x), z: r2(a.z) }, amount: r2(1.5 - dh) });
    }
  }
  for (const d of DOORS) {
    const a = apronOf(d);
    const inA = (x: number, z: number): boolean => x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1;
    for (const p of PROPS) if ((p.kind === 'post' || p.kind === 'board' || p.kind === 'lamp') && inA(p.x, p.z)) add({ kind: 'sign-before-door', ids: [`door:${d.minigame}`, `prop:${p.kind}@${p.x},${p.z}`], at: { x: p.x, z: p.z }, amount: 0 });
    for (const v of VOICES) if (v.speaker === 'sign' && inA(v.x, v.z)) add({ kind: 'sign-before-door', ids: [`door:${d.minigame}`, `voice:${v.id}`], at: { x: v.x, z: v.z }, amount: 0 });
  }

  // 7 (routes first: 6 uses their choke points). Spawn, exits, kit spots; every guide route.
  const spots: [string, number, number][] = [['spawn', SPAWN.x, SPAWN.z], ...DOORS.map((d) => [`exit:${d.minigame}`, d.exitX, d.exitZ] as [string, number, number])];
  for (const [id, p] of [...Object.entries(KIT_SPOTS), ...Object.entries(LOC_SPOTS)]) spots.push([`kit:${id}`, p.x, p.z]);
  for (const [id, x, z] of spots) {
    const r = id.startsWith('kit:') ? 0.3 : BODY_R;
    if (isBlocked(x, z, r)) add({ kind: 'spot-blocked', ids: [id], at: { x, z }, amount: 0 });
    if ((fromSpawn[nearestOpen(x, z, g)] ?? -1) < 0) add({ kind: 'door-unreachable', ids: [id], at: { x, z }, amount: 0 });
    if (id.startsWith('kit:')) continue;
    for (const d of DOORS) {
      const dd = Math.hypot(x - d.x, z - d.z);
      if (dd < PAD_LEAVE_R) add({ kind: 'spot-on-pad', ids: [id, `pad:${d.minigame}`], at: { x, z }, amount: r2(PAD_LEAVE_R - dd) });
    }
  }
  const chokes: { x: number; z: number; w: number }[] = [];
  const starts: [string, number, number][] = [['spawn', SPAWN.x, SPAWN.z], ...DOORS.map((d) => [`exit:${d.minigame}`, d.exitX, d.exitZ] as [string, number, number])];
  for (const [sid, sx, sz] of starts) {
    for (const d of DOORS) {
      if (sid === `exit:${d.minigame}`) continue;
      const path = guideRoute(sx, sz, d.x, d.z, 1200);
      const last = path[path.length - 1];
      if (!last || Math.hypot(last.x - d.x, last.z - d.z) > 1) {
        add({ kind: 'door-unreachable', ids: [sid, `door:${d.minigame}`], at: { x: d.x, z: d.z }, amount: 0 });
        continue;
      }
      path.forEach((p, k) => {
        for (const e of DOORS) {
          if (e === d || sid === `exit:${e.minigame}`) continue;
          const dd = Math.hypot(p.x - e.x, p.z - e.z);
          if (dd <= PAD_R) add({ kind: 'guide-over-pad', ids: [sid, `door:${d.minigame}`, `pad:${e.minigame}`], at: p, amount: r2(PAD_R - dd) });
        }
        if (k % 2) return;
        const a = path[Math.max(0, k - 2)]!;
        const b = path[Math.min(path.length - 1, k + 2)]!;
        const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const w = clearRun(p.x, p.z, -(b.z - a.z) / L, (b.x - a.x) / L, CHOKE_W);
        if (w < CHOKE_W && !chokes.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 0.5)) chokes.push({ x: p.x, z: p.z, w });
      });
    }
  }

  // 6. NPCs: homes, lanes, each other, choke points on guide routes
  NPCS.forEach((n, i) => {
    if (isBlocked(n.x, n.z, NPC_R)) add({ kind: 'npc-solid', ids: [`npc:${n.id}`], at: { x: n.x, z: n.z }, amount: 0 });
    for (const l of NPC_LANES()) {
      const dd = Math.hypot(n.x - l.x, n.z - l.z);
      if (dd < l.r) add({ kind: 'npc-lane', ids: [`npc:${n.id}`, `lane:${l.id}`], at: { x: n.x, z: n.z }, amount: r2(l.r - dd) });
    }
    for (const m of NPCS.slice(i + 1)) {
      const dd = Math.hypot(n.x - m.x, n.z - m.z);
      const min = Math.max(2 * NPC_R + 0.1, n.roam + m.roam > 0 ? 0 : 0);
      if (dd < min + 0.5) add({ kind: 'npc-npc', ids: [`npc:${n.id}`, `npc:${m.id}`], at: { x: n.x, z: n.z }, amount: r2(min + 0.5 - dd) });
    }
    for (const c of chokes) {
      const dd = Math.hypot(c.x - n.x, c.z - n.z);
      if (dd < n.roam + NPC_R + BODY_R) {
        add({ kind: 'npc-choke', ids: [`npc:${n.id}`], at: { x: r2(c.x), z: r2(c.z) }, amount: r2(n.roam + NPC_R + BODY_R - dd), note: `route ${c.w.toFixed(2)} m wide` });
        break;
      }
    }
  });

  // 8. bounds, heights, duplicates
  const inner = { x0: BOUNDS.x0 + HEDGE_T, x1: BOUNDS.x1 - HEDGE_T, z0: BOUNDS.z0 + HEDGE_T, z1: BOUNDS.z1 - HEDGE_T };
  const outside = (b: Box): number => Math.max(inner.x0 - b.x0, b.x1 - inner.x1, inner.z0 - b.z0, b.z1 - inner.z1);
  for (const c of C) {
    if (c.id.startsWith('hedge')) continue;
    const o = outside(bbox(c.shape));
    if (o > EPS) add({ kind: 'out-of-bounds', ids: [c.id], at: centre(c.shape), amount: r2(o) });
  }
  for (const f of F) {
    if (f.kind === 'under' || f.kind === 'kerb') continue;
    const o = outside(bbox(f.shape));
    if (o > EPS) add({ kind: 'out-of-bounds', ids: [f.id], at: centre(f.shape), amount: r2(o) });
  }
  for (const [id, x, z] of [...spots, ...NPCS.map((n) => [`npc:${n.id}`, n.x, n.z] as [string, number, number]), ...VOICES.map((v) => [`voice:${v.id}`, v.x, v.z] as [string, number, number])]) {
    const o = outside({ x0: x, x1: x, z0: z, z1: z });
    if (o > -BODY_R) add({ kind: 'out-of-bounds', ids: [id], at: { x, z }, amount: r2(o + BODY_R) });
  }
  for (const v of VOICES) if (v.y < 1 || v.y > 6.5) add({ kind: 'height', ids: [`voice:${v.id}`], at: { x: v.x, z: v.z }, amount: v.y, note: 'bubble anchor height' });
  {
    const onWater = namedSolids().some((s) => s.shape.t === 'ellipse' && depth(s.shape, DUCK.x, DUCK.z) > 0.3);
    if (!onWater) add({ kind: 'height', ids: ['duck'], at: DUCK, amount: 0, note: 'the duck sits on dry ground' });
  }
  const pts: [string, number, number][] = [...PROPS.map((p) => [`prop:${p.kind}@${p.x},${p.z}`, p.x, p.z] as [string, number, number]), ...NPCS.map((n) => [`npc:${n.id}`, n.x, n.z] as [string, number, number]), ...DOORS.map((d) => [`pad:${d.minigame}`, d.x, d.z] as [string, number, number])];
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const [ia, xa, za] = pts[i]!;
      const [ib, xb, zb] = pts[j]!;
      if (Math.hypot(xa - xb, za - zb) < 0.05) add({ kind: 'duplicate', ids: [ia, ib], at: { x: xa, z: za }, amount: 0 });
    }
  }

  // 9. collision truth: every drawn solid covered by colliders, every collider drawn
  const within = (items: Item[], x: number, z: number, tol: number): boolean => items.some((it) => depth(it.shape, x, z) > -tol);
  const coverage = (s: Shape, items: Item[], tol: number): { frac: number; x: number; z: number } => {
    const b = bbox(s);
    const step = Math.max(0.04, Math.min(0.25, Math.min(b.x1 - b.x0, b.z1 - b.z0) / 3));
    let n = 0;
    let ok = 0;
    let bad = { x: 0, z: 0 };
    for (let x = b.x0 + step / 2; x < b.x1; x += step) {
      for (let z = b.z0 + step / 2; z < b.z1; z += step) {
        if (depth(s, x, z) <= 0) continue;
        n++;
        if (within(items, x, z, tol)) ok++;
        else bad = { x: r2(x), z: r2(z) };
      }
    }
    return { frac: n ? ok / n : 1, ...bad };
  };
  for (const d of D) {
    const cv = coverage(d.shape, C, DRAWN_TOL);
    if (cv.frac < 0.999) add({ kind: 'drawn-no-collider', ids: [d.id], at: { x: cv.x, z: cv.z }, amount: r2(1 - cv.frac), note: 'share of the drawn footprint with no collider' });
  }
  const waterDrawn: Item[] = F.filter((f) => f.kind === 'water').map((f) => ({ id: f.id, group: 'water', shape: f.shape }));
  for (const c of C) {
    const cv = coverage(c.shape, [...D, ...waterDrawn], DRAWN_TOL);
    if (cv.frac < 0.999) add({ kind: 'collider-not-drawn', ids: [c.id], at: { x: cv.x, z: cv.z }, amount: r2(1 - cv.frac), note: 'share of the collider with nothing drawn' });
  }

  // allowlist
  for (const p of out) {
    const a = ALLOW.find((e) => e.kind === p.kind && e.ids.every((pre) => p.ids.some((id) => id.startsWith(pre))));
    if (a) p.allowed = a.why;
  }
  return out;
}

/** Counts by kind (unallowed only). */
export function countByKind(ps: readonly Problem[]): Record<string, number> {
  const c: Record<string, number> = {};
  for (const p of ps) if (!p.allowed) c[p.kind] = (c[p.kind] ?? 0) + 1;
  return c;
}
