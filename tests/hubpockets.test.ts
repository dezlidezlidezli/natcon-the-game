import { describe, expect, it } from 'vitest';
import { DOORS, PROPS, SPAWN, TOWER_LEGS, isBlocked } from '../src/data/hub';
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
});
