import { describe, expect, it } from 'vitest';
import { BODY_R, DOORS, GATE_HALF_W, PROPS, SPAWN, TOWER_LEGS, doorwayOf, isBlocked } from '../src/data/hub';
import { walkStep } from '../src/data/hubPads';
import { createRng } from '../src/sim/rng';

// Pocket detector (play-test: wedge spots where most stick directions did nothing). From spots a
// player can actually reach (random walks from the spawn and every door's exit point, the hub's
// own walking step), at least 3 of 8 stick directions must carry the player 0.6 m in 0.3 s.
const DT = 1 / 60;
function openDirs(x: number, z: number): number {
  let ok = 0;
  for (let a = 0; a < 8; a++) {
    let p = { x, z };
    for (let f = 0; f < 18; f++) p = walkStep(p.x, p.z, Math.sin((a * Math.PI) / 4), Math.cos((a * Math.PI) / 4), DT, 6.9);
    if (Math.hypot(p.x - x, p.z - z) > 0.6) ok++;
  }
  return ok;
}

describe('campus pockets', () => {
  it('no reachable spot where fewer than 3 of 8 directions move', () => {
    const rng = createRng(3);
    const seen = new Set<string>();
    const bad: string[] = [];
    let n = 0;
    for (const s of [SPAWN, ...DOORS.map((d) => ({ x: d.exitX, z: d.exitZ }))]) {
      let p = { x: s.x, z: s.z };
      let a = 0;
      let mag = 1;
      for (let f = 0; f < 60 * 150; f++) {
        if (f % 20 === 0) {
          a = rng.range(0, Math.PI * 2);
          mag = rng.range(0.3, 1);
        }
        p = walkStep(p.x, p.z, Math.sin(a) * mag, Math.cos(a) * mag, DT, 6.9);
        if (f % 9) continue;
        const k = `${Math.round(p.x * 4)},${Math.round(p.z * 4)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        n++;
        const o = openDirs(p.x, p.z);
        if (o < 3) bad.push(`${p.x.toFixed(2)},${p.z.toFixed(2)}: ${o}/8`);
      }
    }
    expect(n).toBeGreaterThan(3000);
    expect(bad).toEqual([]);
  });

  it('the footbridge has no dead-end nooks beside its rails at either end', () => {
    for (const [x, z] of [[3.1, -11.6], [2.8, -11.9], [6.9, -11.6], [7.2, -11.9], [3.1, -7.4], [6.9, -7.4]] as const) {
      if (isBlocked(x, z)) continue;
      expect(openDirs(x, z), `${x},${z}`).toBeGreaterThanOrEqual(4);
    }
  });

  it('the water tower: its legs are solid, the ground under the tank is not', () => {
    const t = PROPS.find((p) => p.kind === 'tower')!;
    for (const [lx, lz] of TOWER_LEGS) expect(isBlocked(t.x + lx, t.z + lz, 0.05)).toBe(true);
    expect(isBlocked(t.x, t.z)).toBe(false);
    expect(openDirs(t.x, t.z)).toBeGreaterThanOrEqual(4);
  });

  it('outdoor gates: a body passes round either end, no notch beside it (play-test: Chant-off gate by the pond)', () => {
    // The Chant-off gate's east end stood 0.89 m from the pond, just under a body's width (0.9 m):
    // a notch the player slid into from the pad and wedged in. From each end, along the gate's
    // line (its centre and both faces), the clear run to the next solid must either be closed
    // (touching) or take a body with room to spare.
    const need = 2 * BODY_R + 0.25;
    const bad: string[] = [];
    for (const d of DOORS.filter((x) => !x.building)) {
      const w = doorwayOf(d);
      const ax = Math.abs(d.nz); // gate runs across the door normal
      const az = Math.abs(d.nx);
      for (const side of [-1, 1]) {
        for (const face of [-0.12, 0, 0.12]) {
          const x0 = w.x + side * GATE_HALF_W * ax + d.nx * face;
          const z0 = w.z + side * GATE_HALF_W * az + d.nz * face;
          let run = 0;
          while (run < need && !isBlocked(x0 + side * ax * (run + 0.02), z0 + side * az * (run + 0.02), 0.001)) run += 0.02;
          if (run > 0.06 && run < need) bad.push(`${d.minigame} ${side < 0 ? 'west' : 'east'} end, face ${face}: ${run.toFixed(2)} m clear`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
