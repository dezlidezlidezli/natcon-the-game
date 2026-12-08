import { describe, expect, it } from 'vitest';
import { computeFrame, WORLD_TARGET_W } from '../src/view/frame';
import { STAGE_H, STAGE_W } from '../src/sim/minigame';

const DEVICES: [number, number, number][] = [
  [320, 568, 2], [375, 667, 2], [375, 812, 3], [390, 844, 3], [390, 844, 2], [393, 852, 3],
  [402, 874, 3], [414, 896, 2], [428, 926, 3], [430, 932, 3], [440, 956, 3], [360, 640, 3], [412, 915, 2.625],
];

describe('computeFrame', () => {
  for (const [w, h, dpr] of DEVICES) {
    it(`${w}x${h}@${dpr}`, () => {
      const f = computeFrame(w, h, dpr, { top: 47, right: 0, bottom: 34, left: 0 });
      expect(f.DW).toBe(Math.round(w * dpr));
      expect(f.DH).toBe(Math.round(h * dpr));
      for (const g of [f.world, f.ui]) {
        expect(Number.isInteger(g.s)).toBe(true);
        expect(g.W * g.s).toBeGreaterThanOrEqual(f.DW);
        expect(g.W * g.s - f.DW).toBeLessThan(g.s);
        expect(g.H * g.s - f.DH).toBeLessThan(g.s);
      }
      expect(f.world.W).toBeGreaterThanOrEqual(WORLD_TARGET_W * 0.8);
      expect(f.world.W).toBeLessThanOrEqual(WORLD_TARGET_W * 1.4);
      expect(f.ui.W).toBeGreaterThanOrEqual(STAGE_W);
      expect(f.stage.x).toBeGreaterThanOrEqual(0);
      expect(f.stage.x + STAGE_W).toBeLessThanOrEqual(f.ui.W);
      expect(f.stage.h).toBe(STAGE_H);
      expect(f.uiSafe.y).toBeGreaterThanOrEqual(f.ui.safe.top);
    });
  }
});
