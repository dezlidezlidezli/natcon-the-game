import { describe, expect, it } from 'vitest';
import { contractProblems, createContext, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { quorumSim, votesIn } from './sim';
import { bots } from './bots';
import { meta } from './meta';

describe('quorum sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(quorumSim, bots)).toEqual([]);
  });

  it('is deterministic', () => {
    const a = runHeadless(quorumSim, { seed: 77, bot: bots.chaos });
    const b = runHeadless(quorumSim, { seed: 77, bot: bots.chaos });
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });

  it('an idle round lapses at the bell', () => {
    for (const seed of [1, 2, 3]) {
      const run = runHeadless(quorumSim, { seed });
      expect(run.result.grade).toBe('lapsed');
      expect(run.seconds).toBeCloseTo(75, 0);
      expect(run.state.exits).toBe(0);
    }
  });

  it('the win bot pulls quorum for every faction', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(quorumSim, { seed: 7, faction, bot: bots.win });
      expect(run.state.won).toBe(true);
      expect(['unanimous', 'carried']).toContain(run.result.grade);
      expect(run.result.moments).toContain('quorum:inquorate');
    }
  });

  it('the win bot reaches carried or better on many seeds', () => {
    const grades: Record<string, number> = {};
    const secs: number[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      const run = runHeadless(quorumSim, { seed, bot: bots.win });
      grades[run.result.grade] = (grades[run.result.grade] ?? 0) + 1;
      secs.push(run.seconds);
      expect(['unanimous', 'carried'], `seed ${seed}`).toContain(run.result.grade);
      expect(votesIn(run.state) * 2 < run.state.totalVotes).toBe(true);
    }
    // eslint-disable-next-line no-console
    console.log('win grades', grades, 'avg s', (secs.reduce((a, b) => a + b, 0) / secs.length).toFixed(1), 'max', Math.max(...secs).toFixed(1));
  });

  it('a naive player (stick held up) gets delegates out within 10 s', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const ctx = createContext(seed, 'unity');
      const st = quorumSim.init(ctx);
      const rng = createContext(seed + 1, 'unity').rng;
      const before = votesIn(st);
      for (let tick = 0; tick < 600 && !quorumSim.done(st); tick++) quorumSim.step(st, bots.naive(st, rng, tick), ctx);
      expect(st.exits, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      expect(votesIn(st)).toBeLessThan(before);
    }
  });

  it('the fail bot ends lapsed', () => {
    const run = runHeadless(quorumSim, { seed: 3, bot: bots.fail });
    expect(run.result.grade).toBe('lapsed');
    expect(run.state.won).toBe(false);
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(quorumSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(112.5, 0);
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(quorumSim, { seed, bot: bots.chaos });
      expect(run.result.score).toBeGreaterThanOrEqual(0);
      expect(run.result.quip.split(/\s+/).length).toBeLessThanOrEqual(12);
    }
  });

  it('only emits moments it declares, and every declared moment is reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `quorum:${k}`);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      for (const bot of [bots.win, bots.fail, bots.chaos]) {
        for (const m of runHeadless(quorumSim, { seed, bot }).result.moments ?? []) {
          expect(declared).toContain(m);
          seen.add(m);
        }
      }
    }
    for (const k of ['quorum:inquorate', 'quorum:proxy-walkout', 'quorum:stood-outside']) expect(seen).toContain(k);
  });

  it("a gauge level at the bell gives Schrodinger's quorum", () => {
    const ctx = createContext(4, 'unity');
    const st = quorumSim.init(ctx);
    st.tick = st.end - 1;
    // Exactly enough out to sit on the line: 5 of 10 votes in (no proxies out).
    let n = 0;
    for (const d of st.dels) {
      if (!d.proxy && n < 5) {
        d.st = 'out';
        n++;
      }
    }
    quorumSim.step(st, [], ctx);
    const r = quorumSim.result(st);
    expect(r.gradeLabel).toBe("Schrodinger's quorum");
    expect(r.grade).toBe('amended');
    expect(r.moments).toContain('quorum:schrodinger');
  });
});
