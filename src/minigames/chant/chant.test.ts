import { describe, expect, it } from 'vitest';
import { contractProblems, createContext, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { CHANT_LINES } from '../../data/content/minigames';
import { BAR_MIN, CHUNKS, WARMUP, chantSim, chantsFor, type ChantId } from './sim';
import { bots } from './bots';
import { meta } from './meta';

const words = (s: string): number => s.split(/\s+/).filter(Boolean).length;

describe('chant sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(chantSim, bots)).toEqual([]);
  });

  it('is deterministic for a seed', () => {
    const a = runHeadless(chantSim, { seed: 77, faction: 'left', bot: bots.win });
    const b = runHeadless(chantSim, { seed: 77, faction: 'left', bot: bots.win });
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    expect(a.fx).toEqual(b.fx);
  });

  it('idling lapses after 60 s', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(chantSim, { seed: 4, faction, bot: bots.idle });
      expect(run.seconds).toBe(60);
      expect(run.result.grade).toBe('lapsed');
    }
  });

  it('a 50% bot ends between 35% and 65% and never sits on the floor for 5 s', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 6; seed++) {
        let floorRun = 0;
        let worst = 0;
        const run = runHeadless(chantSim, {
          seed,
          faction,
          bot: (s, rng, tick) => {
            floorRun = s.pos <= BAR_MIN + 1e-9 ? floorRun + 1 : 0;
            worst = Math.max(worst, floorRun);
            return bots.half(s, rng, tick);
          },
        });
        expect(run.state.pos).toBeGreaterThan(0.35);
        expect(run.state.pos).toBeLessThan(0.65);
        expect(worst).toBeLessThan(5 * 60);
        expect(run.result.grade).toBe('amended');
      }
    }
  });

  it('warm-up misses cost nothing, and three hits always recover from the floor', () => {
    const run = runHeadless(chantSim, { seed: 3, bot: bots.idle, maxSeconds: 180 });
    expect(run.state.pos).toBeGreaterThanOrEqual(BAR_MIN);
    // fresh state at the floor, late in the round
    const s = chantSim.init(createContext(3, 'unity'));
    const ctx = createContext(3, 'unity');
    while (s.tick < WARMUP + 10) chantSim.step(s, [], ctx);
    expect(s.pos).toBeLessThanOrEqual(0.5);
    const early = chantSim.init(createContext(3, 'unity'));
    while (early.tick < WARMUP - 5) chantSim.step(early, [], ctx);
    expect(early.pos).toBe(0.5);
    s.pos = BAR_MIN;
    let hits = 0;
    while (hits < 3 && !s.finished) {
      const n = s.notes[s.next];
      const tap = n && s.tick === n.tick;
      chantSim.step(s, tap ? [{ t: 'tap' }] : [], ctx);
      if (tap) hits++;
    }
    expect(s.pos).toBeGreaterThan(BAR_MIN + 0.2);
  });

  it('the win bot carries or better on many seeds, for every faction', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 12; seed++) {
        const run = runHeadless(chantSim, { seed, faction, bot: bots.win });
        expect(['carried', 'unanimous']).toContain(run.result.grade);
        expect(run.result.quip.length).toBeGreaterThan(0);
        expect(words(run.result.quip)).toBeLessThanOrEqual(12);
      }
    }
  });

  it('a perfect metronome carries unanimously; the fail bot lapses', () => {
    const p = runHeadless(chantSim, { seed: 9, faction: 'regional', bot: bots.perfect });
    expect(p.result.grade).toBe('unanimous');
    expect(p.result.moments).toContain('chant:six-seven');
    const f = runHeadless(chantSim, { seed: 9, faction: 'regional', bot: bots.fail });
    expect(f.state.finished).toBe(true);
    expect(f.result.grade).toBe('lapsed');
    expect(f.state.perfect + f.state.good).toBe(0);
  });

  it('mashing does not pay', () => {
    for (let seed = 100; seed < 115; seed++) {
      const run = runHeadless(chantSim, { seed, faction: 'unity', bot: bots.chaos });
      expect(run.result.score).toBeGreaterThanOrEqual(0);
      expect(run.result.grade).not.toBe('unanimous');
    }
  });

  it('grades span all four outcomes', () => {
    const grades = new Set<string>();
    const seeds = [1, 2, 3];
    for (const seed of seeds) {
      grades.add(runHeadless(chantSim, { seed, bot: bots.perfect }).result.grade);
      grades.add(runHeadless(chantSim, { seed, bot: bots.win }).result.grade);
      grades.add(runHeadless(chantSim, { seed, bot: bots.idle }).result.grade);
      grades.add(runHeadless(chantSim, { seed, bot: bots.half }).result.grade);
    }
    expect([...grades].sort()).toEqual(['amended', 'carried', 'lapsed', 'unanimous']);
  });

  it('extra time stretches the round by half', () => {
    const run = runHeadless(chantSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(90, 0);
  });

  it('chunks spell each chant verbatim, one per beat', () => {
    for (const l of CHANT_LINES) {
      const c = CHUNKS[l.id as ChantId];
      expect(c.length).toBe(l.beats);
      const squash = (s: string): string => s.replace(/[\s-]/g, '');
      expect(squash(c.join(''))).toBe(squash(l.text));
    }
  });

  it('keeps chants with their factions', () => {
    for (const f of FACTION_IDS) {
      const set = chantsFor(f);
      if (f !== 'unity') expect(set).not.toContain('hecs-best');
      if (f !== 'salt') expect(set).not.toContain('do-you-fight');
      expect(set).not.toContain('six-seven');
    }
    // Every bar's chants belong to that bloc (or to everyone).
    for (const faction of FACTION_IDS) {
      const run = runHeadless(chantSim, { seed: 21, faction, bot: bots.idle });
      for (const b of run.state.bars) {
        if (!b.bonus) {
          expect(chantsFor(faction)).toContain(b.mine);
          expect(chantsFor(run.state.rivalFaction)).toContain(b.rival);
        }
      }
      expect(run.state.rivalFaction).not.toBe(faction);
    }
  });

  it('only emits moments it declares, and each is reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `chant:${k}`);
    const seen = new Set<string>();
    for (const faction of FACTION_IDS) {
      for (const seed of [1, 2, 3]) {
        const run = runHeadless(chantSim, { seed, faction, bot: bots.perfect });
        for (const m of run.result.moments ?? []) {
          expect(declared).toContain(m);
          seen.add(m);
        }
        // live moments match the result
        expect(run.fx.filter(([, n]) => n === 'moment').length).toBe(run.result.moments?.length);
      }
    }
    expect([...seen].sort()).toEqual([...declared].sort());
  });
});
