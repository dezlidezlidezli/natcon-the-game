import { describe, expect, it } from 'vitest';
import { follow, texelSnap } from '../src/hub/camfollow';
import { stickSpeed, STICK_FULL, PAD_SLOW } from '../src/hub/camfollow';

/** Device px per texel at 390x844@3 (world grid scale 5) and the hub's metres per texel. */
const S = 5;
const QX = 0.0545;
const QZ = (QX * 27.95) / 17.5;

/** Walk at a steady 6.9 m/s (with a turn) and follow it; returns the shown focal-plane point per frame. */
function run(hz: number, secs = 3): { cam: number[]; shown: [number, number][]; ideal: [number, number][] } {
  const dt = 1 / hz;
  let px = 0;
  let pz = 0;
  let cx = 0;
  let cz = 0;
  const L = { x: 3.1, z: -2.3 }; // a static point on the focal plane
  const shown: [number, number][] = [];
  const ideal: [number, number][] = [];
  const n = Math.round(secs * hz);
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    const [vx, vz] = t < 1.5 ? [6.9, 0] : [4.88, -4.88];
    px += vx * dt;
    pz += vz * dt;
    cx = follow(cx, px, dt, 3);
    cz = follow(cz, pz - 1.2, dt, 3);
    const sn = texelSnap(cx, cz, QX, QZ);
    // a vertex-snapped point: whole texels from the rendered camera, plus the picture shift,
    // in whole device px (as LowResPipeline.setShift rounds it)
    const tx = Math.round((L.x - sn.x) / QX) * S + Math.round(sn.sx * S);
    const ty = Math.round((L.z - sn.z) / QZ) * S + Math.round(sn.sy * S);
    shown.push([tx, ty]);
    ideal.push([((L.x - cx) / QX) * S, ((L.z - cz) / QZ) * S]);
  }
  return { cam: [cx, cz], shown, ideal };
}

describe('hub camera follow', () => {
  it('is dt-independent: the same walk ends in the same place at 30, 60 and 120 Hz', () => {
    const ends = [30, 60, 120].map((hz) => run(hz).cam);
    for (const e of ends) {
      expect(Math.abs(e[0]! - ends[1]![0]!)).toBeLessThan(0.08);
      expect(Math.abs(e[1]! - ends[1]![1]!)).toBeLessThan(0.08);
    }
  });

  for (const hz of [30, 60, 120]) {
    it(`shows the focal plane within a device px of the true glide, with no back-steps (${hz} Hz)`, () => {
      const { shown, ideal } = run(hz);
      const off = [0, 0];
      for (let i = 0; i < shown.length; i++) for (let k = 0; k < 2; k++) off[k]! += (shown[i]![k]! - ideal[i]![k]!) / shown.length;
      let back = 0;
      for (let i = 0; i < shown.length; i++) {
        for (let k = 0; k < 2; k++) {
          expect(Math.abs(shown[i]![k]! - ideal[i]![k]! - off[k]!)).toBeLessThan(1.6);
          if (i < 1) continue;
          const d = shown[i]![k]! - shown[i - 1]![k]!;
          const t = ideal[i]![k]! - ideal[i - 1]![k]!;
          if (Math.abs(t) > 0.5 && d !== 0 && Math.sign(d) !== Math.sign(t)) back++;
        }
      }
      expect(back).toBe(0);
    });
  }

  it('the old whole-texel camera fails the same check (the measured judder)', () => {
    const dt = 1 / 60;
    let cx = 0;
    let worst = 0;
    for (let i = 0; i < 180; i++) {
      cx = follow(cx, (i + 1) * dt * 6.9, dt, 3);
      const shownX = -Math.round(cx / QX) * S;
      worst = Math.max(worst, Math.abs(shownX - (-cx / QX) * S));
    }
    expect(worst).toBeGreaterThan(2);
  });
});

describe('analogue stick', () => {
  const DEAD = 0.12;
  it('is zero in the dead zone, proportional up to STICK_FULL, full beyond', () => {
    expect(stickSpeed(0.05, DEAD)).toBe(0);
    expect(stickSpeed(DEAD, DEAD)).toBe(0);
    const a = stickSpeed(DEAD + 0.06, DEAD);
    const b = stickSpeed(DEAD + 0.12, DEAD);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(0.2); // a small deflection is a small speed
    expect(b / a).toBeCloseTo(2, 6); // proportional
    expect(stickSpeed(STICK_FULL, DEAD)).toBe(1);
    expect(stickSpeed(0.9, DEAD)).toBe(1);
  });
  it('covers the same ground at 30, 60 and 120 Hz', () => {
    const dist = (hz: number): number => {
      let x = 0;
      const dt = 1 / hz;
      for (let i = 0; i < hz; i++) x += stickSpeed(0.3, DEAD) * PAD_SLOW * dt;
      return x;
    };
    expect(dist(30)).toBeCloseTo(dist(60), 9);
    expect(dist(120)).toBeCloseTo(dist(60), 9);
    expect(dist(60)).toBeCloseTo(((0.3 - DEAD) / (STICK_FULL - DEAD)) * PAD_SLOW, 9);
  });
});

describe('texelSnap hysteresis', () => {
  it('does not flip the rendered camera back and forth on a half-texel boundary', () => {
    const out = texelSnap(0.49, 0, 1, 1, undefined, 0.15);
    expect(out.x).toBe(0);
    for (const x of [0.51, 0.49, 0.52, 0.6, 0.48]) expect(texelSnap(x, 0, 1, 1, out, 0.15).x).toBe(0);
    expect(texelSnap(0.66, 0, 1, 1, out, 0.15).x).toBe(1);
    expect(texelSnap(0.4, 0, 1, 1, out, 0.15).x).toBe(1);
    expect(Math.abs(out.sx)).toBeLessThanOrEqual(0.65 + 1e-9);
  });
});
