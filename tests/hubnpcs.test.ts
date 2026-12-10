import { describe, expect, it } from 'vitest';
import { BODY_R, DOORS, NPCS, NPC_R, NPC_PAD_CLEAR, PAD_RING_R, isBlocked, resolve } from '../src/data/hub';
import { createRng } from '../src/sim/rng';
import { stepNpcs, type Npc } from '../src/hub/npcs';

// NPCs without their 3D bodies (stepNpcs only moves and turns ch.root).
const stubCh = (): Npc['ch'] => ({ root: { position: { set() {} }, rotation: { y: 0 } } }) as unknown as Npc['ch'];
const makeStubNpcs = (): Npc[] =>
  NPCS.map((def) => ({ def, ch: stubCh(), x: def.x, z: def.z, tx: def.x, tz: def.z, wait: 0, speed: 0, heading: 0, saidLanyard: false }));

const PAD_KEEP = PAD_RING_R + NPC_PAD_CLEAR + NPC_R - 1e-6; // NPC centre to marker centre
const TOUCH = NPC_R + BODY_R; // bodies may touch, never overlap

function nearestPad(x: number, z: number): number {
  return Math.min(...DOORS.map((d) => Math.hypot(d.x - x, d.z - z)));
}

describe('hub NPCs', () => {
  it('never stand on a door pad or within about 1 m of its ring (long wander, many seeds)', () => {
    for (const seed of [1, 2, 3, 7]) {
      const npcs = makeStubNpcs();
      const rng = createRng(seed);
      const far = { x: 31, z: 39 }; // player out of the way: free wandering
      for (let f = 0; f < 60 * 120; f++) {
        stepNpcs(npcs, 1 / 60, rng, far, false);
        if (f < 3) continue; // the first steps move NPCs out of any lane they were placed in
        for (const n of npcs) {
          expect(nearestPad(n.x, n.z), `${n.def.id} seed ${seed} frame ${f}`).toBeGreaterThanOrEqual(PAD_KEEP);
          expect(isBlocked(n.x, n.z, NPC_R - 0.03), `${n.def.id} in a wall`).toBe(false);
        }
      }
    }
  });

  it('stay off pads while the player walks through them and shoves them about', () => {
    const npcs = makeStubNpcs();
    const rng = createRng(5);
    for (const n of npcs) {
      // the player walks from each NPC's home straight to the nearest door marker and back
      const d = DOORS.reduce((a, b) => (Math.hypot(b.x - n.def.x, b.z - n.def.z) < Math.hypot(a.x - n.def.x, a.z - n.def.z) ? b : a));
      const P = { x: n.x + 1.5, z: n.z };
      for (let f = 0; f < 360; f++) {
        const k = f < 180 ? f / 180 : 2 - f / 180;
        const r = resolve(n.def.x + (d.x - n.def.x) * k, n.def.z + (d.z - n.def.z) * k);
        P.x = r.x;
        P.z = r.z;
        const push = stepNpcs(npcs, 1 / 60, rng, P, false);
        const q = resolve(P.x + push.x, P.z + push.z);
        P.x = q.x;
        P.z = q.z;
        for (const m of npcs) expect(nearestPad(m.x, m.z), `${m.def.id} near ${d.minigame}`).toBeGreaterThanOrEqual(PAD_KEEP);
      }
    }
  });

  it('are never drawn inside the player, even when the player walks straight into them', () => {
    for (const fixed of [false, true]) {
      const npcs = makeStubNpcs();
      const rng = createRng(11);
      for (const target of npcs) {
        // walk at full speed into the NPC from four sides (sub-stepped like the hub)
        for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          // walking: start 3 m off; scripted (cutscene / setup, the player cannot give way): start
          // right on top of the NPC, which must step aside within a couple of frames
          const s = resolve(target.x - ax * (fixed ? 0.3 : 3), target.z - az * (fixed ? 0.3 : 3));
          const P = { x: s.x, z: s.z };
          for (let f = 0; f < 90; f++) {
            if (!fixed) {
              const r = resolve(P.x + ax * 6.9 / 60, P.z + az * 6.9 / 60);
              P.x = r.x;
              P.z = r.z;
            }
            const push = stepNpcs(npcs, 1 / 60, rng, P, false, fixed);
            if (!fixed) {
              const q = resolve(P.x + push.x, P.z + push.z);
              P.x = q.x;
              P.z = q.z;
            }
            if (fixed && f < 2) continue;
            for (const m of npcs) expect(Math.hypot(m.x - P.x, m.z - P.z), `${m.def.id} inside the player (${fixed ? 'scripted' : 'walking'})`).toBeGreaterThanOrEqual(TOUCH);
          }
        }
      }
    }
  });
});
