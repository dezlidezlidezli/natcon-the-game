import { describe, expect, it } from 'vitest';
import { contractProblems, createContext, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { STEP_HZ } from '../../sim/minigame';
import { mediaSim, walkable, LAKE, KNOCKBACK, QUOTE_PENALTY_SECONDS, type MediaState } from './sim';
import { bots } from './bots';
import { meta } from './meta';

const declared = Object.keys(meta.moments).map((k) => `media:${k}`);

describe('media sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(mediaSim, bots)).toEqual([]);
  }, 30000);

  it('is deterministic for the same seed and inputs', () => {
    const a = runHeadless(mediaSim, { seed: 77, bot: bots.chaos });
    const b = runHeadless(mediaSim, { seed: 77, bot: bots.chaos });
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    expect(a.fx).toEqual(b.fx);
  });

  it('idling lapses on the clock with no score', () => {
    const run = runHeadless(mediaSim, { seed: 4, bot: bots.idle });
    expect(run.result.grade).toBe('lapsed');
    expect(run.state.phase).toBe('lapsed');
    expect(Math.round(run.seconds)).toBe(75);
    expect(run.result.headline).toContain('STILL WALKING');
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(mediaSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(112.5, 0);
  });

  it('the win bot reaches the doors, carried or better, for every faction', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(mediaSim, { seed: 7, faction, bot: bots.win });
      expect(run.state.phase).toBe('won');
      expect(['unanimous', 'carried']).toContain(run.result.grade);
    }
  }, 60000);

  it('the win bot reaches carried or better on many seeds', () => {
    let unquoted = 0;
    for (let seed = 200; seed < 216; seed++) {
      const run = runHeadless(mediaSim, { seed, bot: bots.win });
      expect(run.state.phase, `seed ${seed}`).toBe('won');
      expect(['unanimous', 'carried'], `seed ${seed}`).toContain(run.result.grade);
      if (run.result.moments?.includes('media:unquoted')) unquoted++;
    }
    expect(unquoted).toBeGreaterThan(0);
  }, 60000);

  it('a quote knocks you back and costs time, but never ends the round', () => {
    for (const seed of [1, 2, 3]) {
      const run = runHeadless(mediaSim, { seed, bot: bots.fail });
      expect(run.state.phase).toBe('lapsed');
      expect(run.state.quotes).toBeGreaterThan(1);
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.gradeLabel).toBe('Quoted anonymously');
      expect(run.result.headline).toBeTruthy();
      expect(run.result.headline!.length).toBeLessThanOrEqual(80);
      expect(run.result.moments).toContain('media:quoted');
      expect(run.result.moments).toContain('media:no-comment');
      // each quote takes 3 s off the clock
      expect(run.seconds).toBeLessThan(75 - 3);
    }
  });

  it('the meter takes about 3 s of continuous exposure to fill', () => {
    const run = runHeadless(mediaSim, { seed: 1, bot: bots.fail });
    const fx = run.fx.filter(([, n]) => n === 'bad' || n === 'quoted');
    const firstBad = fx.find(([, n]) => n === 'bad')?.[0] ?? 0;
    const firstQuote = fx.find(([, n]) => n === 'quoted')?.[0] ?? 0;
    expect((firstQuote - firstBad) / STEP_HZ).toBeGreaterThanOrEqual(2.9);
  });

  it('a full meter knocks you back, costs time, resets the meter and the reporter writes it up', () => {
    const snaps: { z: number; end: number; quotes: number; meter: number; writing: number[] }[] = [];
    runHeadless(mediaSim, {
      seed: 2,
      bot: (st: Readonly<MediaState>, rng, tick) => {
        snaps.push({ z: st.z, end: st.end, quotes: st.quotes, meter: st.meter, writing: st.reporters.map((r) => r.writing) });
        return bots.fail(st, rng, tick);
      },
    });
    const k = snaps.findIndex((x, i) => i > 0 && x.quotes > snaps[i - 1]!.quotes);
    expect(k).toBeGreaterThan(0);
    const before = snaps[k - 1]!;
    const after = snaps[k]!;
    expect(after.z - before.z).toBeGreaterThan(0);
    expect(after.z - before.z).toBeLessThanOrEqual(KNOCKBACK + 0.2);
    expect(before.end - after.end).toBe(QUOTE_PENALTY_SECONDS * STEP_HZ);
    expect(after.meter).toBe(0);
    expect(Math.max(...after.writing)).toBeGreaterThan(0);
  });

  it('the bridge approach funnels onto the deck instead of catching', () => {
    const ctx = createContext(3, 'unity');
    const s0 = mediaSim.init(ctx);
    s0.x = 1.8;
    s0.z = LAKE.near + 0.5;
    s0.covers.length = 0;
    s0.reporters.length = 0;
    for (let i = 0; i < 120; i++) mediaSim.step(s0, [{ t: 'steer', x: 0, y: -1 }], ctx);
    expect(s0.z).toBeLessThan(LAKE.near - 3);
    expect(Math.abs(s0.x)).toBeLessThan(LAKE.bridgeHalf);
  });

  it('never puts a typed name in a headline (rolled names only)', () => {
    const run = runHeadless(mediaSim, { seed: 9, bot: bots.fail });
    expect(run.state.name).toMatch(/^[A-Z]{3,10}$/);
  });

  it('the footbridge is the only way over the lake', () => {
    const mid = (LAKE.near + LAKE.far) / 2;
    expect(walkable(0, mid)).toBe(true);
    expect(walkable(2, mid)).toBe(false);
    expect(walkable(-2, mid)).toBe(false);
  });

  it('only emits declared moments and survives random input', () => {
    for (let seed = 100; seed < 120; seed++) {
      for (const bot of [bots.chaos, bots.dash, bots.fail]) {
        const run = runHeadless(mediaSim, { seed, bot });
        expect(run.result.score).toBeGreaterThanOrEqual(0);
        expect(run.seconds).toBeLessThanOrEqual(75 + 1 / STEP_HZ);
        for (const m of run.result.moments ?? []) expect(declared).toContain(m);
        expect(run.result.quip.split(/\s+/).length).toBeLessThanOrEqual(12);
      }
    }
  });
});
