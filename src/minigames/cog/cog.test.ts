import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { COG_MOTION_POOL } from '../../data/content/minigames';
import { COG_MOTIONS, GOAL, GRADE_COGS, cogSim, wanted } from './sim';
import { createContext } from '../../sim/headless';
import { createRng } from '../../sim/rng';
import { bots } from './bots';
import { meta } from './meta';

describe('cog sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(cogSim, bots)).toEqual([]);
  });

  it('is deterministic for a seed and a bot', () => {
    const a = runHeadless(cogSim, { seed: 77, faction: 'salt', bot: bots.chaos });
    const b = runHeadless(cogSim, { seed: 77, faction: 'salt', bot: bots.chaos });
    expect(JSON.stringify(a.result)).toBe(JSON.stringify(b.result));
    expect(a.fx).toEqual(b.fx);
  });

  it('idling lapses at 75 s with no score', () => {
    const run = runHeadless(cogSim, { seed: 4, bot: bots.idle });
    expect(run.result.grade).toBe('lapsed');
    expect(run.result.score).toBe(0);
    expect(run.seconds).toBeCloseTo(75, 0);
  });

  it('the win bot reaches carried or better on many seeds and every faction', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const faction = FACTION_IDS[seed % FACTION_IDS.length]!;
      const run = runHeadless(cogSim, { seed, faction, bot: bots.win });
      expect(['carried', 'unanimous'], `seed ${seed}: ${run.result.score}`).toContain(run.result.grade);
      expect(run.state.cogs).toBeGreaterThanOrEqual(3);
      expect(run.result.moments).toContain('cog:signed-cog');
    }
  });

  it('a strong round reaches the goal counter', () => {
    const best = Math.max(...[1, 2, 3, 4, 5].map((seed) => runHeadless(cogSim, { seed, bot: bots.win }).state.cogs));
    expect(best).toBeGreaterThanOrEqual(GOAL);
  });

  it('the fail bot ends, lapsed, with wrong sheets counted', () => {
    const run = runHeadless(cogSim, { seed: 3, bot: bots.fail });
    expect(run.result.grade).toBe('lapsed');
    expect(run.state.wrong).toBeGreaterThan(0);
    expect(run.seconds).toBeCloseTo(75, 0);
  });

  it('extra time stretches the clock by half', () => {
    expect(runHeadless(cogSim, { seed: 5, extraTime: true }).seconds).toBeCloseTo(112.5, 0);
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(cogSim, { seed, bot: bots.chaos });
      expect(Number.isInteger(run.result.score)).toBe(true);
      expect(run.result.score).toBeGreaterThanOrEqual(0);
    }
  });

  it('emits only declared moments, and all of them are reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `cog:${k}`);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      for (const bot of [bots.win, bots.fail, bots.chaos]) {
        for (const m of runHeadless(cogSim, { seed, bot }).result.moments ?? []) {
          expect(declared).toContain(m);
          seen.add(m);
        }
      }
    }
    expect([...seen].sort()).toEqual([...declared].sort());
  });

  it('grades span all four outcomes', () => {
    const grades = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      for (const bot of [bots.win, bots.fail, bots.idle, bots.chaos]) grades.add(runHeadless(cogSim, { seed, bot }).result.grade);
    }
    // A clumsy-but-trying player: every third drag is right.
    let n = 0;
    const clumsy: typeof bots.win = (s, rng, tick) => {
      if (tick % 40 !== 0) return [];
      n++;
      return n % 3 === 0 ? bots.win(s, rng, 0) : bots.fail(s, rng, 0);
    };
    grades.add(runHeadless(cogSim, { seed: 9, bot: clumsy }).result.grade);
    expect([...grades].sort()).toEqual(['amended', 'carried', 'lapsed', 'unanimous']);
  });

  it('shows only procedural motions, never orange juice, and quips stay short', () => {
    const ids = new Set<string>(COG_MOTION_POOL.map((m) => m.id));
    expect(COG_MOTIONS.length).toBeGreaterThanOrEqual(10);
    for (const m of COG_MOTIONS) {
      expect(ids.has(m.id)).toBe(true);
      expect(m.short.toLowerCase()).not.toMatch(/orange|juice/);
    }
    for (let seed = 1; seed <= 20; seed++) {
      for (const bot of [bots.win, bots.fail, bots.idle]) {
        const r = runHeadless(cogSim, { seed, bot }).result;
        expect(r.quip.split(/\s+/).length).toBeLessThanOrEqual(12);
        expect(r.quip.toLowerCase()).not.toMatch(/orange|juice/);
      }
    }
  });

  it('a wanted sheet is never missing for more than about 1 s, and each motion keeps one colour', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const ctx = createContext(seed, 'unity');
      const s = cogSim.init(ctx);
      let gap = 0;
      const colours = new Map<number, number>();
      while (!cogSim.done(s)) {
        cogSim.step(s, [], ctx);
        if (s.phase !== 'play' || s.phaseTick < 30) { gap = 0; continue; }
        gap = s.tray.some((sh) => sh !== null && wanted(s, sh)) ? 0 : gap + 1;
        expect(gap).toBeLessThanOrEqual(60);
        for (const sh of s.tray) if (sh) {
          expect(colours.get(sh.motion) ?? sh.colour).toBe(sh.colour);
          colours.set(sh.motion, sh.colour);
        }
      }
    }
  });

  it('carried grades need at least 3 cogs', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(cogSim, { seed, bot: bots.chaos });
      if (run.state.cogs < GRADE_COGS[0]) expect(run.result.grade).toBe('lapsed');
      else expect(run.result.grade).not.toBe('lapsed');
    }
  });

  it('deals the wanted sheet to a random slot, not simply first or next', () => {
    const perSlot = [0, 0, 0];
    let deals = 0;
    let wantedDeals = 0;
    for (let seed = 1; deals < 300 || seed <= 5; seed++) {
      const ctx = createContext(seed, 'unity', {
        onFx: (name, data) => {
          if (name !== 'copier' || !data) return;
          deals++;
          if (data.wanted) {
            wantedDeals++;
            perSlot[Number(data.slot)]!++;
          }
        },
      });
      const s = cogSim.init(ctx);
      const rng = createRng(seed + 1);
      let tick = 0;
      while (!cogSim.done(s)) cogSim.step(s, bots.win(s, rng, tick++), ctx);
    }
    expect(deals).toBeGreaterThanOrEqual(300);
    for (const n of perSlot) {
      expect(n / wantedDeals).toBeGreaterThanOrEqual(0.25);
      expect(n / wantedDeals).toBeLessThanOrEqual(0.42);
    }
    expect(wantedDeals / deals).toBeLessThan(0.6);
  });

  it('keeps three sheets in the tray with one or two wanted', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const ctx = createContext(seed, 'left');
      const s = cogSim.init(ctx);
      const rng = createRng(seed + 1);
      let tick = 0;
      while (!cogSim.done(s)) {
        cogSim.step(s, bots.win(s, rng, tick++), ctx);
        if (s.phase !== 'play') continue;
        const n = s.tray.filter((sh) => sh !== null && wanted(s, sh)).length;
        expect(n).toBeLessThanOrEqual(s.cogs === 0 ? 2 : 1);
        if (s.tray.every((sh) => sh !== null)) expect(n).toBeGreaterThanOrEqual(1);
      }
    }
  });
});
