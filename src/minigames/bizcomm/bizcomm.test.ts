import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { BIZCOMM_TITLE_POOL } from '../../data/content/minigames';
import { createRng } from '../../sim/rng';
import { BIN, bizcommSim } from './sim';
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

  it('the win bot reaches Carried or better on many seeds, for every faction, in 30-45 s', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const faction = FACTION_IDS[seed % FACTION_IDS.length]!;
      const run = runHeadless(bizcommSim, { seed, faction, bot: bots.win });
      expect(['unanimous', 'carried'], `seed ${seed} score ${run.result.score}`).toContain(run.result.grade);
      expect(run.state.slips).toBe(0);
      expect(run.state.over).toBe('clear');
      expect(run.seconds).toBeGreaterThanOrEqual(28);
      expect(run.seconds).toBeLessThanOrEqual(48);
      expect(run.result.moments).toContain('bizcomm:tore-motion');
    }
  });

  it('exactly 12 red sheets per round, red only', () => {
    const s = runHeadless(bizcommSim, { seed: 6 }).state;
    expect(1 + s.spawns.length).toBe(12);
    expect(s.spawns.every((sp) => sp.kind === 'theirs')).toBe(true);
  });

  it('idling scores 0 and lapses (red sheets get through)', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(bizcommSim, { seed: 5, faction, bot: bots.idle });
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.score).toBe(0);
      expect(run.state.through).toBe(3);
      expect(run.result.quip).toBe('You missed 3 sheets.');
      expect(run.seconds).toBeGreaterThanOrEqual(45);
      expect(run.seconds).toBeLessThanOrEqual(70);
    }
  });

  it('the clock waits for the guided first sheet (up to 8 s)', () => {
    let checked = false;
    runHeadless(bizcommSim, {
      seed: 2,
      bot: (s, _rng, tick) => {
        if (tick === 5 * 60) {
          checked = true;
          expect(s.start).toBe(-1);
          expect(s.sheets).toHaveLength(1);
          expect(s.sheets[0]!.y).toBe(s.sheets[0]!.slotY);
          expect(bizcommSim.hud(s).timeLeft).toBe(60);
        }
        return [];
      },
    });
    expect(checked).toBe(true);
  });

  it('three slips end the round with a matching headline', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const f = runHeadless(bizcommSim, { seed, bot: bots.fail });
      expect(f.state.slips).toBe(3);
      expect(f.state.over).toBe('slips');
      expect(f.result.grade).toBe('lapsed');
      expect(f.result.gradeLabel).toBeDefined();
      expect(f.result.quip).toMatch(/^\d seen, \d missed\. Ended by (the Chair seeing you|a missed sheet)\.$/);
      expect(f.state.seen + f.state.through).toBe(f.state.slips);
      expect(f.seconds - f.state.start / 60).toBeGreaterThanOrEqual(20);
      expect(f.result.moments).toContain('bizcomm:caught');
      const c = runHeadless(bizcommSim, { seed, bot: bots.chaos });
      expect(c.state.slips).toBeLessThanOrEqual(3);
    }
  });

  it('every grab while the Chair looks up is answered; no slips in the warm-up', () => {
    const run = runHeadless(bizcommSim, { seed: 3, bot: bots.fail, maxSeconds: 180 });
    const firstSeen = run.fx.find(([, n]) => n === 'seen');
    expect(firstSeen).toBeDefined();
    expect(firstSeen![0] - 8 * 60).toBeGreaterThanOrEqual(8 * 60 - 1);
    expect(run.state.seen + run.state.waits).toBeGreaterThan(0);
  });

  it('extra time stretches the idle round by half', () => {
    const a = runHeadless(bizcommSim, { seed: 9 });
    const b = runHeadless(bizcommSim, { seed: 9, extraTime: true });
    expect(b.seconds / a.seconds).toBeCloseTo(1.5, 1);
  });

  it('one sheet at a time for 12 s, never more than two, never overlapping', () => {
    for (const bot of [bots.idle, bots.win, bots.chaos]) {
      runHeadless(bizcommSim, {
        seed: 4,
        bot: (s, rng, tick) => {
          const lane = s.sheets.filter((x) => !x.held).sort((a, b) => a.y - b.y);
          const clock = s.start < 0 ? 0 : tick - s.start;
          expect(s.sheets.length).toBeLessThanOrEqual(clock < 12 * 60 ? 1 : 2);
          for (let i = 1; i < lane.length; i++) expect(lane[i]!.y - lane[i - 1]!.y).toBeGreaterThanOrEqual(lane[i]!.h);
          return bot(s, rng, tick);
        },
      });
    }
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
  it('a starred round ended by slips keeps a success label; only a starless one is ruled out of order', () => {
    const s = runHeadless(bizcommSim, { seed: 1, bot: bots.fail }).state;
    const starred = bizcommSim.result({ ...s, binned: 11, score: 220, over: 'slips', slips: 3 });
    expect(starred.grade).toBe('amended');
    expect(starred.gradeLabel).toBeUndefined();
    const starless = bizcommSim.result({ ...s, binned: 1, score: 20, over: 'slips', slips: 3 });
    expect(starless.grade).toBe('lapsed');
    expect(starless.gradeLabel).toBe('Ruled out of order');
  });
  it('result rows always add up to the Slips counter', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const bot of [bots.fail, bots.chaos, bots.idle, bots.win]) {
        const st = runHeadless(bizcommSim, { seed, bot }).state;
        expect(st.seen + st.through, `seed ${seed}`).toBe(st.slips);
      }
    }
  });

  it('a drag in flight when the Chair looks up can still land in the bin', () => {
    // Grab 2 ticks before the look-up, then land in the bin just after it.
    const run = runHeadless(bizcommSim, { seed: 3, bot: (s) => (s.held && s.chair === 'look' ? [{ t: 'up', x: BIN.x + 30, y: BIN.y + 20 }] : !s.held && s.start >= 0 && s.chair === 'tell' && s.chairTicks === 2 && s.sheets[0] ? [{ t: 'down', x: s.sheets[0].x, y: s.sheets[0].y }] : s.held ? [{ t: 'move', x: BIN.x + 30, y: BIN.y + 20 }] : []) });
    expect(run.state.seen).toBe(0);
    expect(run.state.binned).toBeGreaterThan(0);
  });
});
