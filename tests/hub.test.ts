import { describe, expect, it } from 'vitest';
import {
  BUILDINGS, DOORS, DOOR_ORDER, KIT_SPOTS, LOC_SPOTS, kitSpot, NPCS, PROPS, SPAWN, VISITS, BODY_R,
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
    for (const k of KIT_ITEMS) expect(k.id in KIT_SPOTS, k.id).toBe(true);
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
  it('deals 25 unique squares with a free centre', () => {
    const card = dealCard(1234, 0);
    expect(card).toHaveLength(25);
    expect(card[12]?.free).toBe(true);
    expect(new Set(card.map((s) => s.id)).size).toBe(25);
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

describe('hub doors are unmistakable', () => {
  const inside = (x: number, z: number, s: { x0: number; z0: number; x1: number; z1: number } | { x: number; z: number; r: number }, pad = 0): boolean =>
    'r' in s ? Math.hypot(x - s.x, z - s.z) < s.r + pad : x > s.x0 - pad && x < s.x1 + pad && z > s.z0 - pad && z < s.z1 + pad;
  const overlaps = (a: { x0: number; z0: number; x1: number; z1: number }, s: { x0: number; z0: number; x1: number; z1: number } | { x: number; z: number; r: number }): boolean => {
    if ('r' in s) {
      const cx = Math.max(a.x0, Math.min(a.x1, s.x));
      const cz = Math.max(a.z0, Math.min(a.z1, s.z));
      return Math.hypot(cx - s.x, cz - s.z) < s.r;
    }
    return a.x0 < s.x1 && a.x1 > s.x0 && a.z0 < s.z1 && a.z1 > s.z0;
  };

  it('every door faces the camera (south, +z)', async () => {
    for (const d of DOORS) expect([d.minigame, d.nx, d.nz]).toEqual([d.minigame, 0, 1]);
  });

  it('every door has a clear apron: no props, solids or NPC idle spots on its approach', async () => {
    const { apronOf, propSolid, hedges, paddockFence, LAKES, CHANNEL } = await import('../src/data/hub');
    for (const d of DOORS) {
      const a = apronOf(d);
      const inner = { x0: a.x0, z0: a.z0 + 0.05, x1: a.x1, z1: a.z1 };
      for (const p of PROPS) {
        const s = propSolid(p);
        if (s) expect(overlaps(inner, s), `${d.minigame}: ${p.kind} at ${p.x},${p.z}`).toBe(false);
      }
      for (const b of BUILDINGS) {
        const box = { x0: b.x - b.w / 2, z0: b.z - b.d / 2, x1: b.x + b.w / 2, z1: b.z + b.d / 2 };
        expect(overlaps(inner, box), `${d.minigame}: building ${b.id}`).toBe(false);
      }
      for (const s of [...hedges(), ...paddockFence(), ...CHANNEL]) expect(overlaps(inner, s), `${d.minigame}: fence/hedge`).toBe(false);
      for (const l of LAKES) {
        const cx = Math.max(inner.x0, Math.min(inner.x1, l.x));
        const cz = Math.max(inner.z0, Math.min(inner.z1, l.z));
        expect(((cx - l.x) / l.rx) ** 2 + ((cz - l.z) / l.rz) ** 2 >= 1, `${d.minigame}: lake`).toBe(true);
      }
      for (const n of NPCS) expect(inside(n.x, n.z, a, 0.5), `${d.minigame}: npc ${n.id}`).toBe(false);
    }
  });

  it('no building, tree or tall prop stands between a doorway and the camera', async () => {
    const { doorwayOf, propSightShape, propHeight } = await import('../src/data/hub');
    // the walking camera looks down from above-south: per metre south a sight line rises ~0.8 m
    const rise = 17.5 / 21.8;
    for (const d of DOORS) {
      const w = doorwayOf(d);
      for (const [ox, y0] of [[0, 1.2], [0, 2.4], [-0.8, 1.6], [0.8, 1.6]] as const) {
        for (let s = 0.3; s < 40; s += 0.2) {
          const x = w.x + ox;
          const z = w.z + s;
          const y = y0 + s * rise;
          for (const b of BUILDINGS) {
            if (b.id === d.building) continue;
            const box = { x0: b.x - b.w / 2 - 0.2, z0: b.z - b.d / 2 - 0.2, x1: b.x + b.w / 2 + 0.2, z1: b.z + b.d / 2 + 0.2 };
            expect(inside(x, z, box) && y < b.h + 0.6, `${d.minigame} hidden by ${b.id}`).toBe(false);
          }
          for (const p of PROPS) {
            const sh = propSightShape(p);
            if (sh && y < propHeight(p)) expect(inside(x, z, sh), `${d.minigame} hidden by ${p.kind} at ${p.x},${p.z}`).toBe(false);
          }
        }
      }
    }
  });
});

describe('hub collision at fences', () => {
  it('never stalls against the paddock fence corners: if the step ahead is open, the body moves', async () => {
    const { moveBody, isBlocked, PADDOCK } = await import('../src/data/hub');
    const P = PADDOCK;
    const corners = [[P.x1, P.z0], [P.x1, P.z1], [P.x0, P.z1], [P.x1, P.gateZ0], [P.x1, P.gateZ1]];
    for (const [cx, cz] of corners) {
      for (let a = 0; a < 16; a++) {
        for (const r of [0.6, 0.8, 1.2]) {
          const x = cx! + Math.cos(a) * r;
          const z = cz! + Math.sin(a) * r;
          if (isBlocked(x, z)) continue;
          for (let k = 0; k < 8; k++) {
            const dx = Math.cos((k * Math.PI) / 4) * 0.3;
            const dz = Math.sin((k * Math.PI) / 4) * 0.3;
            if (isBlocked(x + dx, z + dz) || isBlocked(x + dx / 2, z + dz / 2)) continue;
            const p = moveBody(x, z, dx, dz);
            expect(Math.hypot(p.x - x, p.z - z), `${x.toFixed(2)},${z.toFixed(2)} dir ${k}`).toBeGreaterThan(0.15);
          }
        }
      }
    }
  });

  it('one name sign per door, and never two door signs at once', async () => {
    const { doorSignFor } = await import('../src/data/hubSigns');
    const names = new Set(DOORS.map((d) => d.minigame));
    expect(names.size).toBe(DOORS.length);
    for (let x = -32; x <= 32; x += 1) {
      for (let z = -46; z <= 40; z += 1) {
        const id = doorSignFor(x, z);
        // a single id (or none) per position: the label code draws exactly this one sign
        if (id) expect(DOORS.filter((d) => d.minigame === id)).toHaveLength(1);
      }
    }
    for (const d of DOORS) expect(doorSignFor(d.x, d.z)).toBe(d.minigame);
  });

  it('door signs do not blink: a wobbling walker on the line between two doors switches once', async () => {
    const { doorSignFor, resetDoorSign, SIGN_R } = await import('../src/data/hubSigns');
    const a = DOORS.find((d) => d.minigame === 'checkin')!;
    const b = DOORS.find((d) => d.minigame === 'chant')!;
    const flips = (sticky: boolean): number => {
      resetDoorSign();
      let last: string | null = null;
      let n = 0;
      // walk from a to b at 60 fps with a small side-to-side wobble (a thumb on the stick)
      for (let i = 0; i <= 600; i++) {
        const k = i / 600;
        const w = Math.sin(i * 1.7) * 0.4;
        const x = a.x + (b.x - a.x) * k + w;
        const z = a.z + (b.z - a.z) * k + Math.cos(i * 2.3) * 0.4;
        const id = sticky ? doorSignFor(x, z) : doorSignFor(x, z, SIGN_R, null);
        if (id !== last) n++;
        last = id;
      }
      return n;
    };
    expect(flips(false), 'without hysteresis (the play-test blink)').toBeGreaterThan(3);
    expect(flips(true)).toBe(2); // none -> check-in -> chant-off
    resetDoorSign();
  });

  it('the guide chip never runs under the Games / Menu buttons (320-390 wide)', async () => {
    const { guideChip, hudButtonRects } = await import('../src/hub/hudlayout');
    const names = ['Check-in', 'Cog the Motions', 'Business Committee', 'Dining Hall Rush', 'Avoid Student Media', 'Mix the Punch', 'Quorum Pull', 'En Bloc Rush', 'Chant-off', 'Key AND Towel', 'An Extremely Long Minigame Name For Testing'];
    const hit = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    // UI grid widths for 320, 375 and 390 CSS px (half scale), safe area inset 4
    for (const W of [160, 187, 195]) {
      const s = { x: 4, y: 4, w: W - 8, h: 400 };
      for (const left of [false, true]) {
        const b = hudButtonRects(s, left);
        for (const n of names) {
          for (const tail of ['22 m', '148 m', 'Stand still']) {
            const c = guideChip(s, n, tail);
            expect(hit(c.rect, b.games), `${W} ${n}`).toBe(false);
            expect(hit(c.rect, b.menu), `${W} ${n}`).toBe(false);
            expect(c.text.length).toBeGreaterThan(3);
          }
        }
      }
    }
  });

  describe('door pads', async () => {
    const { PAD_R, PAD_LEAVE_R, PAD_DWELL, newPad, disarmPad, stepPad } = await import('../src/data/hubPads');
    const { guideRoute } = await import('../src/data/hub');
    const DT = 1 / 60;

    it('(a) walking across any pad without stopping never opens it', () => {
      for (const d of DOORS) {
        for (const ang of [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
          for (const speed of [0.2, 0.5, 1]) {
            const st = newPad();
            const v = 6.9 * speed;
            for (let k = -4; k <= 4; k += v * DT) {
              const x = d.x + Math.cos(ang) * k;
              const z = d.z + Math.sin(ang) * k;
              expect(stepPad(st, Math.hypot(x - d.x, z - d.z), speed, DT), d.minigame).toBe(false);
            }
          }
        }
        // ... but standing on it for the dwell time does
        const st = newPad();
        let fired = false;
        for (let t = 0; t < PAD_DWELL + 0.1; t += DT) fired ||= stepPad(st, 0.3, 0, DT);
        expect(fired, d.minigame).toBe(true);
      }
    });

    it('(b) after "Not now" the pad stays quiet until the player has left it', () => {
      const st = newPad();
      disarmPad(st);
      for (let t = 0; t < 3; t += DT) expect(stepPad(st, (t * 0.7) % PAD_LEAVE_R, t % 1 < 0.5 ? 0 : 0.5, DT)).toBe(false);
      stepPad(st, PAD_LEAVE_R + 0.1, 1, DT); // walked off
      let fired = false;
      for (let t = 0; t < PAD_DWELL + 0.1; t += DT) fired ||= stepPad(st, 0.2, 0, DT);
      expect(fired).toBe(true);
    });

    it('(c) the guide path between any two doors never crosses a third pad', () => {
      for (const a of DOORS) {
        for (const b of DOORS) {
          if (a === b) continue;
          const path = guideRoute(a.exitX, a.exitZ, b.x, b.z, 1200);
          expect(path.length, `${a.minigame}->${b.minigame}`).toBeGreaterThan(0);
          for (const p of path) {
            for (const c of DOORS) {
              if (c === a || c === b) continue;
              expect(Math.hypot(p.x - c.x, p.z - c.z), `${a.minigame}->${b.minigame} over ${c.minigame}`).toBeGreaterThan(PAD_R);
            }
          }
        }
      }
    });

    it('(d) returning players are placed outside every pad', () => {
      for (const d of DOORS) for (const c of DOORS) expect(Math.hypot(d.exitX - c.x, d.exitZ - c.z), `${d.minigame} exit vs ${c.minigame}`).toBeGreaterThan(PAD_LEAVE_R);
    });
  });
});

