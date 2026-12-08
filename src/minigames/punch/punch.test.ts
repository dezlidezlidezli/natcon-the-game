import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { CUPS, punchSim, type PunchInput, type PunchState } from './sim';
import { bots } from './bots';
import { meta } from './meta';
import { MINIGAME_MOMENTS } from '../../data/content/bingo';
import { createRng } from '../../sim/rng';

describe('punch sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(punchSim, bots)).toEqual([]);
  });

  it('is deterministic for the same seed and inputs', () => {
    for (const bot of [bots.win, bots.sloppy, bots.chaos]) {
      const a = runHeadless(punchSim, { seed: 77, bot });
      const b = runHeadless(punchSim, { seed: 77, bot });
      expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
      expect(a.fx).toEqual(b.fx);
    }
  });

  it('the win bot carries or better on many seeds, for every faction', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 25; seed++) {
        const run = runHeadless(punchSim, { seed, faction, bot: bots.win });
        expect(['carried', 'unanimous']).toContain(run.result.grade);
        expect(run.state.over).toBe('empty');
        expect(run.state.served).toBe(CUPS);
        expect(run.state.spills).toBe(0);
        expect(run.seconds).toBeGreaterThan(40);
        expect(run.seconds).toBeLessThan(75);
      }
    }
  });

  it('a sloppy player lands in the middle bands', () => {
    const grades = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) grades.add(runHeadless(punchSim, { seed, bot: bots.sloppy }).result.grade);
    expect([...grades].some((g) => g === 'amended' || g === 'carried')).toBe(true);
  });

  it('idling lapses at midnight with no moments', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(punchSim, { seed: 4, faction, bot: bots.idle });
      expect(run.result.grade).toBe('lapsed');
      expect(run.state.over).toBe('midnight');
      expect(Math.round(run.seconds)).toBe(75);
      expect(run.result.moments).toEqual([]);
    }
  });

  it('the fail bot spills until the torch arrives', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const run = runHeadless(punchSim, { seed, bot: bots.fail });
      expect(run.state.over).toBe('torch');
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.gradeLabel).toBe('Ruled out of order');
      expect(run.result.moments).toContain('punch:torch-arrived');
      expect(run.result.depositDocks?.length).toBeGreaterThan(0);
      expect(run.seconds).toBeLessThan(45);
    }
  });

  it('holding through the fire alarm makes noise and pours nothing', () => {
    const bot = (s: Readonly<PunchState>): PunchInput[] => (s.tick === s.alarmStart ? [{ t: 'down' }] : []);
    const run = runHeadless(punchSim, { seed: 3, bot });
    expect(run.state.alarmHeld).toBeGreaterThan(0);
    expect(run.fx.some(([, n]) => n === 'alarm')).toBe(true);
    expect(run.state.spills).toBe(1); // after the alarm the held pour carries on and overflows
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(punchSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(112.5, 0);
  });

  it('Student Left gets the splinter recipe for the second half', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = punchSim.init({ seed, faction: 'left', rng: createRng(seed), extraTime: false, fx: () => {} });
      expect(s.recipes[1].id).toBe('splinter');
      expect(s.recipes[0].id).not.toBe('splinter');
    }
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(punchSim, { seed, bot: bots.chaos });
      expect(Number.isInteger(run.result.score)).toBe(true);
      expect(run.result.score).toBeGreaterThanOrEqual(0);
    }
  });

  it('only emits moments it declares, and they match bingo', () => {
    const declared = Object.keys(meta.moments).map((k) => `punch:${k}`);
    const seen = new Set<string>();
    for (const bot of [bots.win, bots.fail, bots.sloppy, bots.chaos]) {
      for (let seed = 1; seed <= 6; seed++) {
        for (const m of runHeadless(punchSim, { seed, bot }).result.moments ?? []) {
          expect(declared).toContain(m);
          seen.add(m);
        }
      }
    }
    expect([...seen].sort()).toEqual([...declared].sort());
    expect(Object.keys(MINIGAME_MOMENTS.punch).sort()).toEqual(Object.keys(meta.moments).sort());
  });

  it('every quip and stat is short', () => {
    for (const bot of [bots.win, bots.fail, bots.sloppy, bots.idle]) {
      for (let seed = 1; seed <= 8; seed++) {
        const r = runHeadless(punchSim, { seed, bot }).result;
        expect(r.quip.split(/\s+/).length).toBeLessThanOrEqual(12);
        expect(r.stats?.length).toBeLessThanOrEqual(3);
        expect(r.quip).not.toMatch(/orange/i);
      }
    }
  });
});
