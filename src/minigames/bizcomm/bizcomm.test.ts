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
      expect(run.state.strikes).toBe(0);
      expect(run.result.moments).toContain('bizcomm:tore-motion');
    }
  });

  it('idling scores 0, lapses and runs to time', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(bizcommSim, { seed: 5, faction, bot: bots.idle });
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.score).toBe(0);
      expect(run.seconds).toBe(75);
    }
  });

  it('strikes cost points but never end the round early', () => {
    for (let seed = 1; seed <= 8; seed++) {
      for (const bot of [bots.fail, bots.chaos]) {
        const run = runHeadless(bizcommSim, { seed, bot });
        expect(run.seconds).toBe(75);
        expect(run.state.strikes).toBeLessThanOrEqual(3);
      }
      const f = runHeadless(bizcommSim, { seed, bot: bots.fail });
      expect(f.result.grade).toBe('lapsed');
      expect(f.state.strikes).toBe(3);
      expect(f.result.moments).toContain('bizcomm:caught');
    }
  });

  it('no strikes in the first 15 s (just "Wait...")', () => {
    const run = runHeadless(bizcommSim, { seed: 3, bot: bots.fail, maxSeconds: 180 });
    const firstStrike = run.fx.find(([, n]) => n === 'strike');
    if (firstStrike) expect(firstStrike[0]).toBeGreaterThanOrEqual(15 * 60);
  });

  it('extra time stretches the idle round by half', () => {
    const a = runHeadless(bizcommSim, { seed: 9 });
    const b = runHeadless(bizcommSim, { seed: 9, extraTime: true });
    expect(b.seconds / a.seconds).toBeCloseTo(1.5, 1);
  });

  it('one sheet at a time for 15 s, never more than two, never overlapping', () => {
    for (const bot of [bots.idle, bots.win, bots.chaos]) {
      runHeadless(bizcommSim, {
        seed: 4,
        bot: (s, rng, tick) => {
          const lane = s.sheets.filter((x) => !x.held).sort((a, b) => a.y - b.y);
          expect(s.sheets.length).toBeLessThanOrEqual(tick < 15 * 60 ? 1 : 2);
          for (let i = 1; i < lane.length; i++) expect(lane[i]!.y - lane[i - 1]!.y).toBeGreaterThanOrEqual(lane[i]!.h);
          return bot(s, rng, tick);
        },
      });
    }
  });

  it('the first 15 s bring only their sheets', () => {
    const s = runHeadless(bizcommSim, { seed: 6 }).state;
    expect(s.spawns.filter((sp) => sp.at < 15 * 60).every((sp) => sp.kind === 'theirs')).toBe(true);
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(bizcommSim, { seed, bot: bots.chaos });
      expect(run.result.score).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(run.result.score)).toBe(true);
    }
  });

  it('only shows destructible Procedural titles, never orange juice', () => {
    const allowed = BIZCOMM_TITLE_POOL.filter((m) => m.destructible).map((m) => m.short as string);
    for (let seed = 1; seed <= 10; seed++) {
      const s = bizcommSim.init({ seed, faction: 'left', extraTime: false, rng: createRng(seed), fx: () => {} });
      for (const t of s.titles) {
        expect(allowed).toContain(t);
        expect(t.toLowerCase()).not.toContain('orange');
      }
    }
  });

  it('all moments are declared and reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `bizcomm:${k}`);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 10; seed++) {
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
        expect(runHeadless(bizcommSim, { seed, bot }).result.quip.split(/\s+/).length).toBeLessThanOrEqual(12);
      }
    }
  });
});
