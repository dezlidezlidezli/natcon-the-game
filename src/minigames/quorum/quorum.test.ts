import { describe, expect, it } from 'vitest';
import { contractProblems, createContext, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { NEEDED, PEOPLE, peopleIn, quorumSim, toGo } from './sim';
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

  it('an idle round lapses at the bell with score 0', () => {
    for (const seed of [1, 2, 3]) {
      const run = runHeadless(quorumSim, { seed });
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.score).toBe(0);
      expect(run.seconds).toBeCloseTo(45, 0);
      expect(run.state.exits).toBe(0);
    }
  });

  it('the win bot gets the room under half for every faction', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(quorumSim, { seed: 7, faction, bot: bots.win });
      expect(run.state.won).toBe(true);
      expect(['unanimous', 'carried']).toContain(run.result.grade);
      expect(run.result.moments).toContain('quorum:inquorate');
    }
  });

  it('the win bot reaches carried or better on many seeds', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const run = runHeadless(quorumSim, { seed, bot: bots.win });
      expect(['unanimous', 'carried'], `seed ${seed}`).toContain(run.result.grade);
      expect(PEOPLE - peopleIn(run.state)).toBeGreaterThanOrEqual(NEEDED);
    }
  });

  it('a naive player (nearest delegate, then the doors) gets the needed number out before the bell', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const run = runHeadless(quorumSim, { seed, bot: bots.naive });
      expect(run.state.won, `seed ${seed}`).toBe(true);
      expect(run.seconds, `seed ${seed}`).toBeLessThanOrEqual(45);
    }
  });

  it('no score chip in play; the counter and the card add up', () => {
    for (const bot of [bots.win, bots.naive, bots.chaos, bots.fail]) {
      for (let seed = 1; seed <= 10; seed++) {
        const run = runHeadless(quorumSim, { seed, bot });
        expect(quorumSim.hud(run.state).score).toBeNull();
        expect(toGo(run.state)).toBe(Math.max(0, NEEDED - (run.state.exits - run.state.returns)));
        if (!run.state.won) expect(run.result.score).toBe(50 * (run.state.exits - run.state.returns));
        if (!run.state.won) expect(run.result.headline).toBeUndefined();
        expect(run.state.returns).toBeLessThanOrEqual(4);
        expect(PEOPLE - peopleIn(run.state)).toBe(run.state.exits - run.state.returns);
      }
    }
  });

  it('nobody wanders back in the first 10 s', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const run = runHeadless(quorumSim, { seed, bot: bots.win });
      expect(run.fx.filter(([tick, n]) => n === 'back' && tick < 10 * 60 - 1)).toEqual([]);
    }
  });

  it('the fail bot ends lapsed', () => {
    const run = runHeadless(quorumSim, { seed: 3, bot: bots.fail });
    expect(run.result.grade).toBe('lapsed');
    expect(run.result.score).toBe(0);
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(quorumSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(67.5, 0);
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
    for (const k of ['quorum:inquorate', 'quorum:stood-outside']) expect(seen).toContain(k);
  });

  it("exactly half at the bell gives Schrodinger's quorum", () => {
    const ctx = createContext(4, 'unity');
    const st = quorumSim.init(ctx);
    st.tick = st.end - 1;
    st.nextReturn = st.end + 100;
    for (const d of st.dels.slice(0, 5)) d.st = 'out';
    quorumSim.step(st, [], ctx);
    const r = quorumSim.result(st);
    expect(r.gradeLabel).toBe("Schrodinger's quorum");
    expect(r.grade).toBe('amended');
    expect(r.moments).toContain('quorum:schrodinger');
  });
  it('a 0-star round never outscores a 1-star one', () => {
    let maxLapsed = 0;
    let minAmended = Infinity;
    for (const bot of [bots.chaos, bots.fail, bots.naive]) {
      for (let seed = 1; seed <= 20; seed++) {
        const r = runHeadless(quorumSim, { seed, bot }).result;
        if (r.grade === 'lapsed') maxLapsed = Math.max(maxLapsed, r.score);
        if (r.grade === 'amended') minAmended = Math.min(minAmended, r.score);
      }
    }
    expect(maxLapsed).toBeLessThanOrEqual(150);
    expect(minAmended).toBeGreaterThanOrEqual(200);
  });

  it('bot results by grade (tuning record)', () => {
    const out: string[] = [];
    for (const b of ['win', 'naive'] as const) {
      const r: string[] = [];
      for (let seed = 1; seed <= 20; seed++) {
        const x = runHeadless(quorumSim, { seed, bot: bots[b] });
        r.push(`${x.result.grade[0]}${Math.round(x.seconds)}:${x.result.score}`);
      }
      out.push(`${b} ${r.join(' ')}`);
    }
    if (process.env.QUORUM_TUNE) require('fs').writeFileSync(process.env.QUORUM_TUNE, out.join('\n'));
  });
});
