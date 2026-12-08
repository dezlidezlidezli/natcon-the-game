import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { checkinSim } from './sim';
import { bots } from './bots';
import { meta } from './meta';

describe('checkin sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(checkinSim, bots)).toEqual([]);
  });

  it('the win bot finishes well for every faction', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(checkinSim, { seed: 7, faction, bot: bots.win });
      expect(run.state.finished).toBe(true);
      expect(run.state.paid).toBe('50');
      expect(['unanimous', 'carried']).toContain(run.result.grade);
      expect(run.result.moments).toContain('checkin:found-fifty');
      expect(run.seconds).toBeLessThan(60);
    }
  });

  it('the fail bot lapses when the clock runs out', () => {
    const run = runHeadless(checkinSim, { seed: 3, bot: bots.fail });
    expect(run.result.grade).toBe('lapsed');
    expect(run.state.mistakes).toBe(3);
    expect(run.result.moments).toContain('checkin:late');
    // Penalties shorten the round: 75 s minus 3 x 3 s.
    expect(Math.round(run.seconds)).toBe(66);
  });

  it('three twenties finish with the joke grade and a Deposit dock', () => {
    const run = runHeadless(checkinSim, { seed: 11, bot: bots.twenties });
    expect(run.state.finished).toBe(true);
    expect(run.result.gradeLabel).toBe("We'll hold the full $60");
    expect(run.result.depositDocks?.some((d) => d.amount === 10)).toBe(true);
    expect(run.result.moments).toContain('checkin:three-twenties');
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(checkinSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(112.5, 0);
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(checkinSim, { seed, bot: bots.chaos });
      expect(run.result.score).toBeGreaterThanOrEqual(0);
    }
  });

  it('only emits moments it declares', () => {
    const declared = Object.keys(meta.moments).map((k) => `checkin:${k}`);
    for (const bot of [bots.win, bots.fail, bots.twenties]) {
      for (const m of runHeadless(checkinSim, { seed: 9, bot }).result.moments ?? []) expect(declared).toContain(m);
    }
  });
});
