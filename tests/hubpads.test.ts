import { describe, expect, it } from 'vitest';
import { BODY_R, DOORS, guideRoute, isBlocked } from '../src/data/hub';
import { PAD_DWELL, PAD_LEAVE_R, PAD_ON_R, PAD_R, PAD_RING_R, PAD_STILL, disarmPad, newPad, stepPads, walkStep, type PadState } from '../src/data/hubPads';
import { stickSpeed } from '../src/hub/camfollow';
import { STICK_DEAD } from '../src/view/kit/input';
import type { MinigameId } from '../src/sim/ids';

// The hub's walking frame, pure: walkStep moves the player (slower on pads), stepPads reads the
// speed it actually covered. A card or panel up (modal) skips the pads, as in the hub.
const DT = 1 / 60;
const SPEED = 6.9;
const pads = (): Map<MinigameId, PadState> => new Map(DOORS.map((d) => [d.minigame, newPad()]));

interface Run {
  x: number;
  z: number;
  st: Map<MinigameId, PadState>;
}
/** Walk with the stick at (sx, sy) (raw deflection 0..1, shaped like the hub) for `secs`. */
function walk(r: Run, secs: number, stick: (r: Run) => [number, number], until?: (r: Run) => boolean, modal = false): MinigameId | null {
  for (let t = 0; t < secs; t += DT) {
    if (until?.(r)) return null;
    const [ax, ay] = stick(r);
    const m = Math.hypot(ax, ay);
    const k = m > 0 ? stickSpeed(Math.min(1, m), STICK_DEAD) / m : 0;
    const w = walkStep(r.x, r.z, ax * k, ay * k, DT, SPEED);
    r.x = w.x;
    r.z = w.z;
    if (modal) continue;
    const d = stepPads(r.st, r.x, r.z, w.speed, DT);
    if (d) return d.minigame;
  }
  return null;
}
const toward = (x: number, z: number, defl = 1) => (r: Run): [number, number] => {
  const d = Math.hypot(x - r.x, z - r.z) || 1;
  return [((x - r.x) / d) * defl, ((z - r.z) / d) * defl];
};
const still = (): [number, number] => [0, 0];
/** Open approach directions to a pad (from 4 m out). */
function approaches(d: (typeof DOORS)[number]): { x: number; z: number; a: number }[] {
  const out: { x: number; z: number; a: number }[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const x = d.x + Math.cos(a) * 4;
    const z = d.z + Math.sin(a) * 4;
    // the straight walk in must be open ground (not through the building or a hedge)
    let open = true;
    for (let k = 0; k <= 20; k++) if (isBlocked(d.x + Math.cos(a) * (PAD_ON_R + (4 - PAD_ON_R) * (k / 20)), d.z + Math.sin(a) * (PAD_ON_R + (4 - PAD_ON_R) * (k / 20)))) open = false;
    if (open) out.push({ x, z, a });
  }
  return out;
}

describe('door pads (play-test: stood on Check-in for 4.5 s, nothing opened)', () => {
  it('the on-pad radius covers the drawn ring under the feet, and re-arming needs a real step off', () => {
    expect(PAD_ON_R).toBeGreaterThan(PAD_RING_R + BODY_R * 0.5);
    expect(PAD_ON_R).toBeGreaterThan(PAD_R);
    expect(PAD_LEAVE_R - PAD_ON_R).toBeGreaterThanOrEqual(0.4);
    for (const d of DOORS) for (const e of DOORS) if (d !== e) expect(Math.hypot(d.x - e.x, d.z - e.z), `${d.minigame}/${e.minigame}`).toBeGreaterThan(2 * PAD_LEAVE_R);
  });

  for (const d of DOORS) {
    describe(d.minigame, () => {
      const dirs = approaches(d);
      it('has at least three open approaches', () => expect(dirs.length).toBeGreaterThanOrEqual(3));

      it('opens after about 0.4 s standing still, wherever the feet stop on the ring', () => {
        for (const a of dirs) {
          // stop with the feet on the ring's outer edge, half way in, and in the middle
          for (const stopAt of [PAD_RING_R + BODY_R * 0.5, PAD_R, 0.5]) {
            const r: Run = { x: a.x, z: a.z, st: pads() };
            expect(walk(r, 3, toward(d.x, d.z), (q) => Math.hypot(q.x - d.x, q.z - d.z) < stopAt), `${d.minigame} crossed early`).toBe(null);
            let t = 0;
            let got: MinigameId | null = null;
            for (; t < 1 && !got; t += DT) got = walk(r, DT, still);
            expect(got, `${d.minigame} from ${a.a.toFixed(2)} stop ${stopAt}`).toBe(d.minigame);
            expect(t).toBeGreaterThanOrEqual(PAD_DWELL - DT);
            expect(t).toBeLessThan(PAD_DWELL + 0.1);
          }
        }
      });

      it('opens with the stick still slightly deflected (a thumb resting on it)', () => {
        for (const a of dirs) {
          for (const defl of [0.15, 0.2, 0.23]) {
            const r: Run = { x: a.x, z: a.z, st: pads() };
            walk(r, 3, toward(d.x, d.z), (q) => Math.hypot(q.x - d.x, q.z - d.z) < PAD_R);
            // keeps creeping on in the same direction, pad-slowed: effectively still
            const dir: [number, number] = [((d.x - a.x) / 4) * defl, ((d.z - a.z) / 4) * defl];
            expect(walk(r, 1, () => dir), `${d.minigame} from ${a.a.toFixed(2)} defl ${defl}`).toBe(d.minigame);
          }
        }
      });

      it('opens when the stick is held into the door (pressed against the wall behind the pad)', () => {
        const r: Run = { x: d.x + d.nx * 3, z: d.z + d.nz * 3, st: pads() };
        expect(walk(r, 3, () => [-d.nx, -d.nz])).toBe(d.minigame);
      });

      it('walking across it at a walk never opens it', () => {
        // straight through (both sides open), and along the front of the door, 0 to 1.5 m out
        const lines: { from: { x: number; z: number }; to: { x: number; z: number } }[] = [];
        for (const a of dirs) if (dirs.some((b) => Math.abs(Math.cos(b.a - a.a) + 1) < 1e-6)) lines.push({ from: a, to: { x: 2 * d.x - a.x, z: 2 * d.z - a.z } });
        for (const off of [0, 0.5, 1, 1.5]) {
          const cx = d.x + d.nx * off;
          const cz = d.z + d.nz * off;
          const from = { x: cx + d.nz * 2.6, z: cz - d.nx * 2.6 };
          const to = { x: cx - d.nz * 2.6, z: cz + d.nx * 2.6 };
          let open = true;
          for (let k = 0; k <= 40; k++) if (isBlocked(from.x + ((to.x - from.x) * k) / 40, from.z + ((to.z - from.z) * k) / 40)) open = false;
          if (open) lines.push({ from, to });
        }
        if (d.minigame !== 'chant') expect(lines.length, d.minigame).toBeGreaterThanOrEqual(1); // chant: a dead end, wall east
        for (const { from, to } of lines) {
          for (const defl of [0.4, 0.7, 1]) {
            const r: Run = { x: from.x, z: from.z, st: pads() };
            expect(walk(r, 4, toward(to.x, to.z, defl), (q) => Math.hypot(q.x - to.x, q.z - to.z) < 0.3), `${d.minigame} ${from.x},${from.z} at ${defl}`).toBe(null);
          }
        }
        // in to the middle and straight back out without stopping, from every open side
        for (const a of dirs) {
          for (const defl of [0.4, 1]) {
            const r: Run = { x: a.x, z: a.z, st: pads() };
            expect(walk(r, 3, toward(d.x, d.z, defl), (q) => Math.hypot(q.x - d.x, q.z - d.z) < 0.2)).toBe(null);
            expect(walk(r, 3, toward(a.x, a.z, defl), (q) => Math.hypot(q.x - a.x, q.z - a.z) < 0.3), `${d.minigame} in and out ${a.a.toFixed(2)} at ${defl}`).toBe(null);
          }
        }
      });

      it('after "Not now" it stays quiet on the pad, and re-arms once the player steps off', () => {
        const a = dirs[0]!;
        const r: Run = { x: d.x, z: d.z, st: pads() };
        disarmPad(r.st.get(d.minigame)!); // declined: the hub puts the player at the exit point...
        // ... but even standing right on it after declining never re-prompts
        expect(walk(r, 2, still)).toBe(null);
        // step off (just past PAD_LEAVE_R) and back on
        const off = { x: d.x + Math.cos(a.a) * (PAD_LEAVE_R + 0.15), z: d.z + Math.sin(a.a) * (PAD_LEAVE_R + 0.15) };
        walk(r, 2, toward(off.x, off.z, 0.5), (q) => Math.hypot(q.x - off.x, q.z - off.z) < 0.05);
        walk(r, 2, toward(d.x, d.z), (q) => Math.hypot(q.x - d.x, q.z - d.z) < PAD_R);
        expect(walk(r, 1, still)).toBe(d.minigame);
      });

      it('arriving just after a card from another pad was dismissed', () => {
        // the player stood on the nearest other pad, its card was up (modal: pads paused), they
        // declined it (disarmed) and walked straight here
        const o = DOORS.filter((e) => e !== d).reduce((p, e) => (Math.hypot(e.x - d.x, e.z - d.z) < Math.hypot(p.x - d.x, p.z - d.z) ? e : p));
        const r: Run = { x: o.exitX, z: o.exitZ, st: pads() };
        disarmPad(r.st.get(o.minigame)!);
        walk(r, 0.5, still, undefined, true); // the card
        // follow the guide route here at full stick, then stop on the pad
        const path = guideRoute(r.x, r.z, d.x, d.z, 1200);
        for (const p of path) expect(walk(r, 6, toward(p.x, p.z), (q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.35 || Math.hypot(q.x - d.x, q.z - d.z) < PAD_R)).toBe(null);
        expect(Math.hypot(r.x - d.x, r.z - d.z)).toBeLessThan(PAD_ON_R);
        expect(walk(r, 1, still), `${d.minigame} after ${o.minigame}`).toBe(d.minigame);
      });

      it('a panel or card up while standing on it pauses it (no game opens under a card)', () => {
        const r: Run = { x: d.x, z: d.z, st: pads() };
        expect(walk(r, 2, still, undefined, true)).toBe(null);
        expect(walk(r, PAD_DWELL + 0.05, still)).toBe(d.minigame);
      });
    });
  }

  it('the stillness threshold is small but not zero', () => {
    expect(PAD_STILL).toBeGreaterThan(0.05);
    expect(PAD_STILL * SPEED).toBeLessThan(1.2); // m/s
  });
});
