import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { STAGE_H, STAGE_W } from '../../sim/minigame';
import { LAYOUT, ROOMS, keytowelSim, standPoint } from './sim';
import { bots } from './bots';
import { meta } from './meta';

const words = (s: string): number => s.trim().split(/\s+/).length;

describe('keytowel sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(keytowelSim, bots)).toEqual([]);
  });

  it('is deterministic for a seed and bot', () => {
    const a = runHeadless(keytowelSim, { seed: 77, bot: bots.fair });
    const b = runHeadless(keytowelSim, { seed: 77, bot: bots.fair });
    expect(JSON.stringify(a.result)).toBe(JSON.stringify(b.result));
    expect(a.ticks).toBe(b.ticks);
  });

  it('idling lapses on the bus horn', () => {
    for (const seed of [1, 5, 9]) {
      const run = runHeadless(keytowelSim, { seed, bot: bots.idle });
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.moments).toContain('keytowel:bus-horn');
      expect(run.seconds).toBeGreaterThanOrEqual(45);
      expect(run.seconds).toBeLessThanOrEqual(90);
    }
  });

  it('the win bot hands in every room, carried or better, for every faction and many seeds', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 25; seed++) {
        const run = runHeadless(keytowelSim, { seed, faction, bot: bots.win });
        expect(run.state.roomsDone).toBe(ROOMS);
        expect(['unanimous', 'carried']).toContain(run.result.grade);
        expect(run.result.moments).toContain('keytowel:both-returned');
        expect(run.result.depositDocks ?? []).toEqual([]);
      }
    }
  });

  it('a fair searcher usually finishes, carried or better', () => {
    let good = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const run = runHeadless(keytowelSim, { seed, bot: bots.fair });
      expect(run.state.roomsDone).toBe(ROOMS);
      if (run.result.grade === 'carried' || run.result.grade === 'unanimous') good++;
    }
    expect(good).toBeGreaterThanOrEqual(36);
  });

  it('the fail bot lapses on the horn with one plain line and Deposit docks', () => {
    const run = runHeadless(keytowelSim, { seed: 3, bot: bots.fail });
    expect(run.result.grade).toBe('lapsed');
    expect(run.result.gradeLabel).toBeUndefined();
    expect(run.result.quip).toBe('The bus left. 0 of 5 rooms done.');
    expect(run.result.moments).toContain('keytowel:no-towel');
    expect(run.result.moments).toContain('keytowel:bus-horn');
    expect(run.result.depositDocks?.some((d) => d.amount === 25)).toBe(true);
    expect(run.state.refusals).toBeGreaterThan(0);
    // Refusals cost nothing: the round still runs to the horn.
    expect(Math.round(run.seconds)).toBe(61);
  });

  it('not finishing every room always lapses, without a time row', () => {
    const run = runHeadless(keytowelSim, { seed: 4, bot: (s, rng, tick) => (s.roomsDone >= 2 ? [] : bots.win(s, rng, tick)) });
    expect(run.result.grade).toBe('lapsed');
    expect(run.result.quip).toBe('The bus left. 2 of 5 rooms done.');
    expect(run.result.stats?.map((r) => r.label)).toEqual(['Rooms done', 'Wrong spots']);
  });

  it('finishing grades by time to spare and spans all four outcomes', () => {
    const grades = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      grades.add(runHeadless(keytowelSim, { seed, bot: bots.win }).result.grade);
      grades.add(runHeadless(keytowelSim, { seed, bot: bots.fair }).result.grade);
      grades.add(runHeadless(keytowelSim, { seed, bot: bots.idle }).result.grade);
      // A very slow but thorough player: finishes with little time to spare.
      for (let pace = 120; pace <= 220; pace += 10) {
        const slow = runHeadless(keytowelSim, { seed, bot: (s, rng, tick) => (tick % pace === 0 ? bots.fair(s, rng, 0) : []) });
        grades.add(slow.result.grade);
        if (slow.state.allDone) expect(slow.result.grade).not.toBe('lapsed');
      }
    }
    expect([...grades].sort()).toEqual(['amended', 'carried', 'lapsed', 'unanimous']);
  });

  it('a careful first-timer gets 1-2 stars; 3 stars needs efficient searching', () => {
    const careful: Record<string, number> = {};
    let quick3 = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const g = runHeadless(keytowelSim, { seed, bot: (s, rng, tick) => (tick % 90 === 0 ? bots.fair(s, rng, 0) : []) }).result.grade;
      careful[g] = (careful[g] ?? 0) + 1;
      if (runHeadless(keytowelSim, { seed, bot: bots.fair }).result.grade === 'unanimous') quick3++;
    }
    expect((careful.amended ?? 0) + (careful.carried ?? 0)).toBeGreaterThanOrEqual(27);
    expect(quick3).toBeGreaterThanOrEqual(20);
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(keytowelSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeGreaterThan(89);
    expect(run.seconds).toBeLessThan(92);
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(keytowelSim, { seed, bot: bots.chaos });
      expect(run.result.score).toBeGreaterThanOrEqual(0);
    }
  });

  it('only emits moments it declares, and every moment is reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `keytowel:${k}`);
    const seen = new Set<string>();
    for (const bot of [bots.win, bots.fair, bots.fail, bots.idle, bots.chaos]) {
      for (const m of runHeadless(keytowelSim, { seed: 9, bot }).result.moments ?? []) {
        expect(declared).toContain(m);
        seen.add(m);
      }
    }
    expect([...seen].sort()).toEqual([...declared].sort());
  });

  it('copy stays within 12 words', () => {
    for (let seed = 1; seed <= 12; seed++) {
      for (const bot of [bots.win, bots.fail, bots.idle]) {
        const r = runHeadless(keytowelSim, { seed, bot }).result;
        expect(words(r.quip)).toBeLessThanOrEqual(12);
      }
    }
    expect(words(meta.tutorial.body)).toBeLessThanOrEqual(8);
  });

  it('layout: targets are big, apart and on the stage', () => {
    const rects = [...LAYOUT.slots, LAYOUT.door];
    for (const r of rects) {
      expect(r.w).toBeGreaterThanOrEqual(28);
      expect(r.h).toBeGreaterThanOrEqual(28);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(STAGE_W);
      expect(r.y + r.h).toBeLessThanOrEqual(STAGE_H);
    }
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!;
        const b = rects[j]!;
        const apart = a.x + a.w + 6 <= b.x || b.x + b.w + 6 <= a.x || a.y + a.h + 6 <= b.y || b.y + b.h + 6 <= a.y;
        expect(apart).toBe(true);
      }
    }
    for (let i = 0; i < 5; i++) {
      const p = standPoint(i);
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(STAGE_W);
    }
  });
});
