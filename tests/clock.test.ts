import { describe, expect, it } from 'vitest';
import { FRAME_MS, GameClock } from '../src/view/clock';

describe('GameClock', () => {
  it('normal mode is the wall clock and event timeStamps, unchanged', () => {
    let wall = 123.5;
    const c = new GameClock(() => wall);
    expect(c.stepped).toBe(false);
    expect(c.now()).toBe(123.5);
    wall = 500;
    expect(c.now()).toBe(500);
    expect(c.eventTime({ timeStamp: 42 })).toBe(42);
    expect(c.eventTime({ timeStamp: 0 })).toBe(500); // `e.timeStamp || performance.now()`
    expect(c.drawing).toBe(true);
    return expect(c.advance(100, () => {})).rejects.toThrow();
  });

  it('stepped mode ignores the wall clock and advances exactly N ms in 1/60 s frames', async () => {
    let wall = 0;
    const c = new GameClock(() => wall);
    c.enableStepped(1000);
    wall = 99_999;
    expect(c.now()).toBe(1000);
    const seen: number[] = [];
    const drawn: boolean[] = [];
    const n = await c.advance(1000, (now, last) => {
      seen.push(now);
      drawn.push(c.drawing === last);
    });
    expect(n).toBe(60);
    expect(c.elapsed).toBeCloseTo(1000, 9);
    expect(c.now()).toBeCloseTo(2000, 9);
    expect(seen[0]).toBeCloseTo(1000 + FRAME_MS, 9);
    expect(drawn.every(Boolean)).toBe(true); // only the last frame draws
    expect(c.eventTime({ timeStamp: 5 })).toBe(c.now());
    // fractions carry over: 3 x 10 ms = 1 frame (30 ms), then 3 more = 60 ms -> 3 frames total
    let frames = 0;
    for (let i = 0; i < 6; i++) frames += await c.advance(10, () => {});
    expect(frames).toBe(3);
    expect(c.elapsed).toBeCloseTo(1050, 9);
    // a long run has no drift
    await c.advance(60_000 - 50, () => {});
    expect(c.elapsed).toBeCloseTo(61_000, 6);
  });
});
