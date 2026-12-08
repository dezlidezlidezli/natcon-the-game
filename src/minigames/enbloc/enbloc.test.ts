import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { MINIGAMES } from '../../data/content/minigames';
import { POLICY_MOTIONS } from '../../data/content/minigames';
import { enblocSim, releaseTarget, LAYOUT } from './sim';
import { bots } from './bots';
import { meta } from './meta';

const words = (s: string): number => s.trim().split(/\s+/).length;

describe('enbloc sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(enblocSim, bots)).toEqual([]);
  });

  it('is deterministic for a seed and bot', () => {
    const a = runHeadless(enblocSim, { seed: 77, faction: 'left', bot: bots.win });
    const b = runHeadless(enblocSim, { seed: 77, faction: 'left', bot: bots.win });
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    expect(a.fx).toEqual(b.fx);
  });

  it('the idle round lapses at 60 s with no input', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(enblocSim, { seed: 4, faction, bot: bots.idle });
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.score).toBe(0);
      expect(run.seconds).toBeCloseTo(60, 1);
    }
  });

  it('the win bot reaches carried or better on many seeds, every faction', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 12; seed++) {
        const run = runHeadless(enblocSim, { seed, faction, bot: bots.win });
        expect(['carried', 'unanimous']).toContain(run.result.grade);
        expect(run.state.mistakes).toBe(0);
        expect(run.state.enblocs).toBeGreaterThan(3);
        expect(run.result.moments).toContain('enbloc:moved-en-bloc');
        expect(run.result.moments).toContain('enbloc:whole-chapter');
      }
    }
  });

  it('duplicates are merged on most seeds and Student Left sees more of them', () => {
    let left = 0;
    let unity = 0;
    for (let seed = 1; seed <= 20; seed++) {
      left += runHeadless(enblocSim, { seed, faction: 'left', bot: bots.win }).state.merges;
      const u = runHeadless(enblocSim, { seed, faction: 'unity', bot: bots.win });
      unity += u.state.merges;
      if (u.state.merges > 0) expect(u.result.moments).toContain('enbloc:merged-duplicate');
    }
    expect(unity).toBeGreaterThan(0);
    expect(left).toBeGreaterThan(unity);
  });

  it('the fail bot ends, lapsed, with only mistakes', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const run = runHeadless(enblocSim, { seed, bot: bots.fail });
      expect(run.state.finished).toBe(true);
      expect(run.result.grade).toBe('lapsed');
      expect(run.state.passed).toBe(0);
      expect(run.state.mistakes).toBeGreaterThan(20);
    }
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(enblocSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(90, 0);
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(enblocSim, { seed, bot: bots.chaos });
      expect(run.result.score).toBeGreaterThanOrEqual(0);
    }
  });

  it('a short drag slides home; a drop on a tray or a flick picks a target', () => {
    const home = { x: LAYOUT.card.x, y: LAYOUT.card.y };
    expect(releaseTarget(home, { x: 90, y: 200 })).toBeNull();
    expect(releaseTarget({ x: home.x - 40, y: home.y - 50 }, { x: 40, y: 150 })).toBe(0);
    expect(releaseTarget({ x: home.x + 30, y: home.y - 30 }, { x: 120, y: 170 })).toBe(1);
    expect(releaseTarget({ x: home.x, y: home.y + 30 }, { x: 90, y: 230 })).toBe(2);
  });

  it('only shows Conference Business titles; policy cards carry a number and chapter only', () => {
    const policyTitles = new Set<string>(POLICY_MOTIONS.map((m) => m.short));
    for (let seed = 1; seed <= 10; seed++) {
      const run = runHeadless(enblocSim, { seed, faction: 'left', bot: bots.win });
      const drop = run.state.drop;
      if (drop?.card.kind === 'dup') expect(policyTitles.has(drop.card.title)).toBe(false);
      if (drop && drop.card.kind !== 'dup') expect(drop.card.title).toBe('');
      expect(JSON.stringify(run.state).toLowerCase()).not.toContain('orange');
    }
  });

  it('only emits moments it declares, and every quip fits', () => {
    const declared = Object.keys(meta.moments).map((k) => `enbloc:${k}`);
    for (const bot of [bots.win, bots.fail, bots.idle, bots.chaos]) {
      for (const m of runHeadless(enblocSim, { seed: 9, bot }).result.moments ?? []) expect(declared).toContain(m);
    }
    for (const q of [...MINIGAMES.enbloc.win, ...MINIGAMES.enbloc.lose]) expect(words(q)).toBeLessThanOrEqual(12);
    expect(words(meta.tutorial.body)).toBeLessThanOrEqual(8);
  });
});
