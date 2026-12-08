import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { DINING_PUZZLES } from '../../data/content/minigames';
import { diningSim, START_AHEAD } from './sim';
import { bots } from './bots';
import { meta } from './meta';

describe('dining sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(diningSim, bots)).toEqual([]);
  });

  it('is deterministic for a seed', () => {
    const a = runHeadless(diningSim, { seed: 77, bot: bots.human });
    const b = runHeadless(diningSim, { seed: 77, bot: bots.human });
    expect(JSON.stringify(a.result)).toBe(JSON.stringify(b.result));
    expect(a.ticks).toBe(b.ticks);
    expect(a.fx).toEqual(b.fx);
  });

  it('the win bot reaches the bain-marie, carried or better, for every faction and many seeds', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 12; seed++) {
        const run = runHeadless(diningSim, { seed, faction, bot: bots.win });
        expect(run.state.arrivedAt).toBeGreaterThan(0);
        expect(['unanimous', 'carried']).toContain(run.result.grade);
        expect(run.result.moments).toContain('dining:hot-lunch');
      }
    }
  });

  it('a slower, imperfect player still gets somewhere', () => {
    let ok = 0;
    for (let seed = 1; seed <= 20; seed++) {
      if (runHeadless(diningSim, { seed, bot: bots.human }).result.grade !== 'lapsed') ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(17);
  });

  it('idling lapses in 75 s with nothing gained', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(diningSim, { seed: 5, faction, bot: bots.idle });
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.score).toBe(0);
      expect(Math.round(run.seconds)).toBe(75);
    }
  });

  it('the fail bot is bumped back and lapses', () => {
    const run = runHeadless(diningSim, { seed: 3, bot: bots.fail });
    expect(run.result.grade).toBe('lapsed');
    expect(run.state.ahead).toBeGreaterThan(START_AHEAD);
    expect(run.result.moments).toContain('dining:bumped-back');
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(diningSim, { seed: 5 });
    const slow = runHeadless(diningSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(75, 0);
    expect(slow.seconds).toBeCloseTo(112.5, 0);
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(diningSim, { seed, bot: bots.chaos });
      expect(run.result.score).toBeGreaterThanOrEqual(0);
      expect(run.result.quip.split(/\s+/).length).toBeLessThanOrEqual(12);
    }
  });

  it('grades span all four outcomes', () => {
    const grades = new Set<string>();
    for (const bot of [bots.win, bots.human, bots.dawdle, bots.fail, bots.idle]) {
      for (let seed = 1; seed <= 15; seed++) grades.add(runHeadless(diningSim, { seed, bot }).result.grade);
    }
    expect([...grades].sort()).toEqual(['amended', 'carried', 'lapsed', 'unanimous']);
  });

  it('only emits moments it declares, and they are all reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `dining:${k}`);
    const seen = new Set<string>();
    for (const bot of [bots.win, bots.fail, bots.human]) {
      for (let seed = 1; seed <= 6; seed++) {
        for (const m of runHeadless(diningSim, { seed, bot }).result.moments ?? []) {
          expect(declared).toContain(m);
          seen.add(m);
        }
      }
    }
    expect([...seen].sort()).toEqual([...declared].sort());
  });

  it('never deals a juice puzzle', () => {
    const juice = DINING_PUZZLES.filter((p) => /juice/i.test(p.prompt)).map((p) => p.id);
    for (let seed = 1; seed <= 20; seed++) {
      const run = runHeadless(diningSim, { seed, bot: bots.fail });
      expect(run.state.deck.filter((id) => juice.includes(id as never))).toEqual([]);
    }
  });
});
