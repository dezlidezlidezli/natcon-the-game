import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { BIZCOMM_TITLE_POOL } from '../../data/content/minigames';
import { createRng } from '../../sim/rng';
import { bizcommSim } from './sim';
import { bots } from './bots';
import { meta } from './meta';

describe('bizcomm sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(bizcommSim, bots)).toEqual([]);
  });

  it('is deterministic for the same seed and inputs', () => {
    const a = runHeadless(bizcommSim, { seed: 77, bot: bots.chaos });
    const b = runHeadless(bizcommSim, { seed: 77, bot: bots.chaos });
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    expect(a.fx).toEqual(b.fx);
  });

  it('the win bot reaches Carried or better on many seeds, for every faction', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const faction = FACTION_IDS[seed % FACTION_IDS.length]!;
      const run = runHeadless(bizcommSim, { seed, faction, bot: bots.win });
      expect(['unanimous', 'carried'], `seed ${seed} score ${run.result.score}`).toContain(run.result.grade);
      expect(run.state.catches).toBe(0);
      expect(run.state.ownLost).toBe(0);
      expect(run.result.moments).toContain('bizcomm:ate-motion');
    }
  });

  it('idling lapses within 45-90 s', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(bizcommSim, { seed: 5, faction, bot: bots.idle });
      expect(run.result.grade).toBe('lapsed');
      expect(run.seconds).toBeGreaterThanOrEqual(45);
      expect(run.seconds).toBeLessThanOrEqual(90);
      expect(run.state.stopped).toBe(0);
      expect(run.result.score).toBe(0);
      expect(run.seconds).toBe(75);
    }
  });

  it('the fail bot is ruled out of order and the round ends early', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const run = runHeadless(bizcommSim, { seed, bot: bots.fail });
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.gradeLabel).toBe('Ruled out of order');
      expect(run.state.catches).toBe(3);
      expect(run.result.moments).toContain('bizcomm:caught');
      expect(run.seconds).toBeLessThan(75);
    }
  });

  it('extra time stretches the idle round by half', () => {
    const a = runHeadless(bizcommSim, { seed: 9 });
    const b = runHeadless(bizcommSim, { seed: 9, extraTime: true });
    expect(b.seconds / a.seconds).toBeCloseTo(1.5, 1);
  });

  it('never shows more than three sheets, and they never overlap', () => {
    for (const bot of [bots.idle, bots.win, bots.chaos]) {
      let worst = 0;
      runHeadless(bizcommSim, {
        seed: 4,
        bot: (s, rng, tick) => {
          const lane = s.sheets.filter((x) => !x.held && x.kind !== 'page').sort((a, b) => a.y - b.y);
          worst = Math.max(worst, lane.length);
          for (let i = 1; i < lane.length; i++) expect(lane[i]!.y - lane[i - 1]!.y).toBeGreaterThanOrEqual((lane[i]!.h + lane[i - 1]!.h) / 2);
          return bot(s, rng, tick);
        },
      });
      expect(worst).toBeLessThanOrEqual(3);
    }
  });

  it('the first 10 s bring only their sheets, and ours cannot be picked up', () => {
    const s = runHeadless(bizcommSim, { seed: 6 }).state;
    expect(s.spawns.filter((sp) => sp.at < 10 * 60).every((sp) => sp.kind === 'theirs')).toBe(true);
    expect(s.ownLost).toBe(0);
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(bizcommSim, { seed, bot: bots.chaos });
      expect(run.result.score).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(run.result.score)).toBe(true);
    }
  });

  it('only shows destructible Procedural titles, never orange juice', () => {
    const allowed = BIZCOMM_TITLE_POOL.filter((m) => m.destructible).map((m) => m.short);
    for (let seed = 1; seed <= 10; seed++) {
      const s = bizcommSim.init({ seed, faction: 'left', extraTime: false, rng: createRng(seed), fx: () => {} });
      for (const t of s.titles) {
        expect(allowed).toContain(t);
        expect(t.toLowerCase()).not.toContain('orange');
        expect(t.split(' ').length).toBeLessThanOrEqual(2);
      }
    }
  });

  it('all moments are declared and reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `bizcomm:${k}`);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      for (const bot of [bots.win, bots.fail, bots.chaos]) {
        for (const m of runHeadless(bizcommSim, { seed, bot }).result.moments ?? []) {
          expect(declared).toContain(m);
          seen.add(m);
        }
      }
    }
    for (const d of declared) expect(seen, d).toContain(d);
  });

  it('quips stay within 12 words', () => {
    for (let seed = 1; seed <= 10; seed++) {
      for (const bot of [bots.win, bots.fail, bots.idle, bots.chaos]) {
        const r = runHeadless(bizcommSim, { seed, bot }).result;
        expect(r.quip.split(/\s+/).length).toBeLessThanOrEqual(12);
      }
    }
  });
});
