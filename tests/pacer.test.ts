import { describe, expect, it } from 'vitest';
import { FramePacer, MAX_STEPS } from '../src/sim/pacer';
import { STEP_DT } from '../src/sim/minigame';

function simulate(hz: number, seconds: number, jitter = 0, dropEvery = 0): number {
  const p = new FramePacer(STEP_DT);
  let t = 0;
  let steps = 0;
  let i = 0;
  while (t < seconds) {
    t += (1 / hz) * (dropEvery && ++i % dropEvery === 0 ? 2 : 1) + (jitter ? (Math.sin(i * 12.9898) * jitter) / hz : 0);
    steps += p.frame(t);
  }
  return steps;
}

describe('FramePacer', () => {
  it('keeps game time equal to wall time at 30, 60 and 120 Hz', () => {
    for (const hz of [30, 60, 120]) {
      const steps = simulate(hz, 20, 0.1, 17);
      expect(Math.abs(steps / 60 - 20)).toBeLessThan(0.3);
    }
  });

  it('caps steps after a stall and resets cleanly', () => {
    const p = new FramePacer(STEP_DT);
    for (let i = 0; i < 30; i++) p.frame(i / 60);
    expect(p.frame(8)).toBeLessThanOrEqual(MAX_STEPS);
    p.reset();
    expect(p.frame(100)).toBe(0);
    expect(p.frame(100 + 1 / 60)).toBe(1);
  });

  it('learns a 120 Hz refresh', () => {
    const p = new FramePacer(STEP_DT);
    for (let i = 0; i < 60; i++) p.frame(i / 120);
    expect(p.refresh).toBeCloseTo(1 / 120, 3);
  });
});
