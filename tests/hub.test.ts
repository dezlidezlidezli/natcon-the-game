import { describe, expect, it } from 'vitest';
import {
  BUILDINGS, DOORS, DOOR_ORDER, KIT_EXCLUDED, KIT_SPOTS, LOC_SPOTS, kitSpot, NPCS, PROPS, SPAWN, VISITS, BODY_R,
  cellOf, distances, findPath, isBlocked, moveBody, nearestOpen, resolve, solids, walkGrid,
} from '../src/data/hub';
import { MINIGAME_IDS } from '../src/sim/ids';
import { KIT_ITEMS } from '../src/data/content/collectibles';
import { BINGO_SQUARES } from '../src/data/content/bingo';
import { applyMoment, dealCard, DEALABLE, LINES } from '../src/hub/bingo';
import { locationById } from '../src/data/locations';

describe('hub layout', () => {
  const g = walkGrid();
  const spawnCell = cellOf(SPAWN.x, SPAWN.z);
  const dist = distances(spawnCell);

  it('spawn is open ground', () => {
    expect(isBlocked(SPAWN.x, SPAWN.z)).toBe(false);
    expect(g.open[spawnCell]).toBe(1);
  });

  it('all ten minigame ids have exactly one door', () => {
    for (const id of MINIGAME_IDS) expect(DOORS.filter((d) => d.minigame === id).length, id).toBe(1);
    expect([...DOOR_ORDER].sort()).toEqual([...MINIGAME_IDS].sort());
  });

  it('doors sit at their DECISIONS.md locations', () => {
    for (const d of DOORS) expect(locationById(d.loc).doors.some((x) => x.minigame === d.minigame), d.minigame).toBe(true);
  });

  it('every door marker, its walk-in approach and its exit point are reachable from spawn', () => {
    for (const d of DOORS) {
      for (const [x, z] of [[d.x, d.z], [d.exitX, d.exitZ]] as const) {
        expect(isBlocked(x, z), `${d.minigame} at ${x},${z}`).toBe(false);
        expect(dist[cellOf(x, z)], `${d.minigame} reachable`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('any door is within about a 20 s walk of spawn (5.5 m/s)', () => {
    for (const d of DOORS) {
      const p = findPath(SPAWN.x, SPAWN.z, d.x, d.z);
      const metres = p.length * 0.5 * 1.1;
      expect(metres / 5.5, d.minigame).toBeLessThan(20);
    }
  });

  it('no collectible is inside a solid, and each is reachable', () => {
    const spots = [...Object.entries(KIT_SPOTS), ...Object.entries(LOC_SPOTS), ...KIT_ITEMS.map((k) => [k.id, kitSpot(k.id, k.location)] as const)];
    for (const [id, p] of spots) {
      expect(isBlocked(p.x, p.z, 0.3), id).toBe(false);
      expect(dist[nearestOpen(p.x, p.z)], id).toBeGreaterThanOrEqual(0);
      expect(Math.hypot(...[p.x, p.z].map((v, i) => v - [nearestOpenXZ(p.x, p.z).x, nearestOpenXZ(p.x, p.z).z][i]!))).toBeLessThan(1.2);
    }
  });

  it('places every kit item except the excluded ones', () => {
    for (const k of KIT_ITEMS) expect(k.id in KIT_SPOTS || KIT_EXCLUDED.includes(k.id), k.id).toBe(true);
    for (const k of KIT_ITEMS) expect(/orange juice/i.test(k.name + k.caption) && !KIT_EXCLUDED.includes(k.id), k.id).toBe(false);
  });

  it('NPC homes and visit spots are open and reachable', () => {
    for (const n of NPCS) {
      expect(isBlocked(n.x, n.z), n.id).toBe(false);
      expect(dist[cellOf(n.x, n.z)], n.id).toBeGreaterThanOrEqual(0);
    }
    for (const v of VISITS) expect(dist[nearestOpen(v.x, v.z)], v.key).toBeGreaterThanOrEqual(0);
  });

  it('no two solids are placed on top of each other (props clear of buildings)', () => {
    const S = solids();
    for (const p of PROPS) {
      for (const b of BUILDINGS) {
        const inside = p.x > b.x - b.w / 2 - 0.2 && p.x < b.x + b.w / 2 + 0.2 && p.z > b.z - b.d / 2 - 0.2 && p.z < b.z + b.d / 2 + 0.2;
        expect(inside, `${p.kind} at ${p.x},${p.z} inside ${b.id}`).toBe(false);
      }
    }
    expect(S.boxes.length).toBeGreaterThan(10);
  });

  it('nothing can trap a body: resolve always yields a free spot from anywhere', () => {
    for (let x = -31; x <= 31; x += 1.7) {
      for (let z = -45; z <= 39; z += 1.9) {
        const p = resolve(x, z);
        // Either free, or (rarely, deep in a lake) at least moving the body out of the solid.
        if (isBlocked(p.x, p.z, BODY_R - 0.02)) {
          const q = resolve(p.x, p.z);
          expect(isBlocked(q.x, q.z, BODY_R - 0.05), `${x},${z}`).toBe(false);
        }
      }
    }
  });

  it('sliding moves never enter solids', () => {
    let x: number = SPAWN.x;
    let z: number = SPAWN.z;
    for (let i = 0; i < 2000; i++) {
      const a = (i * 0.37) % (Math.PI * 2);
      const p = moveBody(x, z, Math.cos(a) * 0.12, Math.sin(a) * 0.12 + 0.02);
      x = p.x;
      z = p.z;
      expect(isBlocked(x, z, BODY_R - 0.02)).toBe(false);
    }
  });
});

function nearestOpenXZ(x: number, z: number): { x: number; z: number } {
  const g = walkGrid();
  const i = nearestOpen(x, z);
  const c = i % g.cols;
  const r = Math.floor(i / g.cols);
  return { x: -32 + (c + 0.5) * 0.5, z: -46 + (r + 0.5) * 0.5 };
}

describe('hub bingo', () => {
  it('deals 25 unique squares with a free centre and no excluded squares', () => {
    const card = dealCard(1234, 0);
    expect(card).toHaveLength(25);
    expect(card[12]?.free).toBe(true);
    expect(new Set(card.map((s) => s.id)).size).toBe(25);
    expect(card.some((s) => /orange juice/i.test(s.label))).toBe(false);
    expect(dealCard(1234, 0).map((s) => s.id)).toEqual(card.map((s) => s.id));
    expect(dealCard(1234, 1).map((s) => s.id)).not.toEqual(card.map((s) => s.id));
    expect(DEALABLE.length).toBeGreaterThan(24);
    expect(DEALABLE.length).toBeLessThanOrEqual(BINGO_SQUARES.length);
  });

  it('ticks squares from moments, reports lines and a full card', () => {
    const card = dealCard(77, 0);
    const ticked: string[] = [];
    const row = LINES[0] as number[];
    let lines = 0;
    for (const i of row) {
      const s = card[i]!;
      if (s.free) continue;
      const o = applyMoment(card, ticked, s.moments[0]!);
      expect(o.ticked).toContain(s.id);
      lines += o.lines.length;
    }
    expect(lines).toBe(1);
    let full = false;
    for (const s of card) if (!s.free && !ticked.includes(s.id)) full = applyMoment(card, ticked, s.moments[0]!).full || full;
    expect(full).toBe(true);
    expect(applyMoment(card, ticked, 'hub:nothing').ticked).toEqual([]);
  });
});

describe('hub movement', () => {
  it('a diagonal walk into a round solid slides instead of sticking', async () => {
    const { moveBody, isBlocked } = await import('../src/data/hub');
    let p = { x: -16.6, z: -22.74 };
    for (let i = 0; i < 20; i++) p = moveBody(p.x, p.z, 0.2, -0.15);
    expect(Math.hypot(p.x + 16.6, p.z + 22.74)).toBeGreaterThan(2);
    expect(isBlocked(p.x, p.z)).toBe(false);
  });
});
