import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { createRng } from '../../sim/rng';
import { MINIGAME_MOMENTS } from '../../data/content/bingo';
import { BRIM, CUPS, EASY_CUPS, GOALS, PER_CUP, RATE, RATES, SWAP_TICKS, T_SACHET, TOL, cupReady, isLastCup, pouring, starsFor, isGoodVerdict, outcomeLine, punchSim, tolerance } from './sim';
import { gradeFor } from '../../sim/minigame';
import { bots, offBy } from './bots';
import { meta } from './meta';

const ctxFor = (seed: number) => ({ seed, faction: 'unity' as const, rng: createRng(seed), extraTime: false, fx: () => {} });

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

  it('the win bot pours every cup well inside 45 s, for every faction', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 25; seed++) {
        const run = runHeadless(punchSim, { seed, faction, bot: bots.win });
        expect(run.result.grade).toBe('unanimous');
        expect(run.state.goodCups).toBe(CUPS);
        expect(run.seconds).toBeGreaterThan(12);
        expect(run.seconds).toBeLessThan(45);
      }
    }
  });

  it('a sloppy player lands in the middle bands', () => {
    const grades = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) grades.add(runHeadless(punchSim, { seed, bot: bots.sloppy }).result.grade);
    expect([...grades].some((g) => g === 'amended' || g === 'carried')).toBe(true);
  });

  it('stars: the win policy earns 2+ on every seed; sloppy-but-trying earns at most 1', () => {
    for (let seed = 1; seed <= 30; seed++) {
      expect(starsFor(runHeadless(punchSim, { seed, bot: bots.win }).state.goodCups), `win ${seed}`).toBeGreaterThanOrEqual(2);
      expect(starsFor(runHeadless(punchSim, { seed, bot: bots.sloppy }).state.goodCups), `sloppy ${seed}`).toBeLessThanOrEqual(1);
    }
  });

  it('the first cups stay gentle and the later ones get a little quicker', () => {
    expect(RATES[0]).toBe(RATE);
    expect(RATES[EASY_CUPS - 1]).toBe(RATE);
    expect(RATES.length).toBe(CUPS);
    for (let i = 1; i < CUPS; i++) expect(RATES[i]!).toBeGreaterThanOrEqual(RATES[i - 1]!);
    // even the quickest cup gives a band over a quarter second wide either side
    expect(TOL / RATES[CUPS - 1]!).toBeGreaterThan(0.25);
  });

  it('idling lapses at midnight (60 s) with no moments', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(punchSim, { seed: 4, faction, bot: bots.idle });
      expect(run.result.grade).toBe('lapsed');
      expect(run.state.over).toBe('midnight');
      expect(Math.round(run.seconds)).toBe(60);
      expect(run.result.moments).toEqual([]);
    }
  });

  it('the fail bot spills every cup; the round still finishes', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const run = runHeadless(punchSim, { seed, bot: bots.fail });
      expect(run.state.goodCups).toBe(0);
      expect(run.state.spills).toBeGreaterThan(3);
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.gradeLabel).toBe('No good cups this time.');
    }
  });

  it('the pour stops on the step the finger lifts (no overshoot)', () => {
    const s = punchSim.init(ctxFor(1));
    const ctx = ctxFor(1);
    punchSim.step(s, [{ t: 'down' }], ctx);
    for (let i = 0; i < 60; i++) punchSim.step(s, [], ctx);
    const level = s.cup.level;
    punchSim.step(s, [{ t: 'up' }], ctx);
    expect(s.cup.level).toBe(level);
  });

  it('judges each release plainly: too little, good, too much', () => {
    const run = (stopAt: number): string | null => {
      const ctx = ctxFor(2);
      const s = punchSim.init(ctx);
      punchSim.step(s, [{ t: 'down' }], ctx);
      while (s.cup.level < stopAt && s.cup.level < BRIM) punchSim.step(s, [], ctx);
      punchSim.step(s, [{ t: 'up' }], ctx);
      return s.verdict;
    };
    expect(run(30)).toBe('little');
    expect(['good', 'perfect']).toContain(run(59));
    expect(run(90)).toBe('much');
    expect(run(200)).toBe('spill');
  });

  it('the counter ticks the instant a good verdict shows, and never on a bad one', () => {
    for (const bot of [bots.win, bots.sloppy, bots.hold90, bots.chaos]) {
      for (let seed = 1; seed <= 8; seed++) {
        const ctx = { ...ctxFor(seed), rng: createRng(seed) };
        const s = punchSim.init(ctx);
        const botRng = createRng(seed + 1000);
        let prevGood = 0;
        let prevVerdictTick = -1;
        for (let t = 0; t < 4000 && !punchSim.done(s); t++) {
          punchSim.step(s, bot(s, botRng, t), ctx);
          const fresh = s.verdict !== null && s.verdictTick !== prevVerdictTick;
          if (fresh) {
            expect(s.goodCups - prevGood).toBe(isGoodVerdict(s.verdict) ? 1 : 0);
            prevVerdictTick = s.verdictTick;
          } else expect(s.goodCups).toBe(prevGood);
          expect(s.score).toBe(s.goodCups * PER_CUP);
          prevGood = s.goodCups;
        }
      }
    }
  });

  it('the good band is double width on the first cups', () => {
    const s = punchSim.init(ctxFor(1));
    expect(tolerance(s)).toBe(TOL * 2);
    s.served = EASY_CUPS;
    expect(tolerance(s)).toBe(TOL);
  });

  it('extra time stretches the clock by half', () => {
    expect(runHeadless(punchSim, { seed: 5, extraTime: true }).seconds).toBeCloseTo(90, 0);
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
    // torch-arrived stays declared to match bingo, but the torch is gone (Calm): see report
    expect(seen.has('punch:perfect-cup') && seen.has('punch:punch-1145')).toBe(true);
    expect(Object.keys(MINIGAME_MOMENTS.punch).sort()).toEqual(Object.keys(meta.moments).sort());
  });

  it('quips are short and stats are plain', () => {
    for (const bot of [bots.win, bots.fail, bots.sloppy, bots.idle]) {
      for (let seed = 1; seed <= 8; seed++) {
        const r = runHeadless(punchSim, { seed, bot }).result;
        expect(r.quip.split(/\s+/).length).toBeLessThanOrEqual(12);
        expect(r.stats?.[0]?.value).toMatch(new RegExp(`^\\d of ${CUPS}$`));
      }
    }
  });

  it('score, good cups, stars and grade all come from good cups', () => {
    const stars = (n: number): number => (n >= 6 ? 3 : n >= 5 ? 2 : n >= 3 ? 1 : 0);
    for (const bot of [bots.win, bots.fail, bots.sloppy, bots.idle, bots.chaos, bots.hold90]) {
      for (let seed = 1; seed <= 10; seed++) {
        const run = runHeadless(punchSim, { seed, bot });
        const r = run.result;
        const g = run.state.goodCups;
        expect(r.score).toBe(g * PER_CUP);
        expect(r.stats?.[0]?.value).toBe(`${g} of ${CUPS}`);
        expect(r.grade).toBe(gradeFor(g, [GOALS.amended, GOALS.carried, GOALS.unanimous]));
        expect(['lapsed', 'amended', 'carried', 'unanimous'].indexOf(r.grade)).toBe(stars(g));
        // "Lapsed" (and "It's 12:01") only when the clock ran out
        expect(r.gradeLabel).toBe(outcomeLine(g));
        if (run.state.over === 'done') expect(r.quip).not.toMatch(/12:01/);
        if (g < CUPS) expect(r.quip).not.toMatch(/One cup clinked/);
        const next = r.stats?.find((x) => x.label === 'Next star');
        if (stars(g) < 3) expect(next?.value).toBe(`${[3, 5, 6][stars(g)]} good cups`);
        else expect(next?.value).toBe('All earned');
        // play-test: a 1-star "A start" card said "Served before midnight. Off to your room, quietly."
        if (stars(g) < 3) expect(r.quip).not.toMatch(/Served before midnight|Every cup|Six cups|zero spills/);
      }
    }
  });

  it('holding 1.5 s per cup (the blind re-test) finishes with matching numbers', () => {
    for (const seed of [1, 2]) {
      const run = runHeadless(punchSim, { seed, bot: bots.hold90 });
      expect(run.state.over).toBe('done');
      expect(run.result.score).toBe(run.state.goodCups * PER_CUP);
      expect(run.result.gradeLabel).toBe(outcomeLine(run.state.goodCups));
    }
  });

  it('a stray tap does not burn a cup', () => {
    const ctx = ctxFor(1);
    const s = punchSim.init(ctx);
    punchSim.step(s, [{ t: 'down' }], ctx);
    for (let i = 0; i < 8; i++) punchSim.step(s, [], ctx);
    punchSim.step(s, [{ t: 'up' }], ctx);
    for (let i = 0; i < 120; i++) punchSim.step(s, [], ctx);
    expect(s.served).toBe(0);
    expect(s.verdict).toBeNull();
    expect(s.cup.phase).toBe('pour');
  });

  it('the fill is linear in ticks and slow: the first full cup takes 4 s', () => {
    const ctx = ctxFor(1);
    const s = punchSim.init(ctx);
    punchSim.step(s, [{ t: 'down' }], ctx);
    for (let i = 1; i < 120; i++) punchSim.step(s, [], ctx);
    expect(s.cup.level).toBeCloseTo((RATE * 120) / 60, 6);
    expect(BRIM / RATE).toBe(4);
    expect(TOL / BRIM).toBeGreaterThanOrEqual(0.1);
  });

  it('after a release the cup stays still briefly, and the next cup is ready within 0.6 s', () => {
    expect(SWAP_TICKS).toBeLessThanOrEqual(0.6 * 60);
    const ctx = ctxFor(1);
    const s = punchSim.init(ctx);
    punchSim.step(s, [{ t: 'down' }], ctx);
    for (let i = 0; i < 140; i++) punchSim.step(s, [], ctx);
    punchSim.step(s, [{ t: 'up' }], ctx);
    const level = s.cup.level;
    for (let i = 0; i < T_SACHET - 2; i++) {
      punchSim.step(s, [], ctx);
      expect(s.cup.phase).toBe('sachet');
      expect(s.cup.level).toBe(level);
    }
    for (let i = 0; i < SWAP_TICKS && !cupReady(s); i++) punchSim.step(s, [], ctx);
    expect(cupReady(s)).toBe(true);
    expect(s.served).toBe(1);
  });

  it('a press made during the swap is kept: it pours from the moment the cup is ready', () => {
    const ctx = ctxFor(4);
    const s = punchSim.init(ctx);
    punchSim.step(s, [{ t: 'down' }], ctx);
    for (let i = 0; i < 140; i++) punchSim.step(s, [], ctx);
    punchSim.step(s, [{ t: 'up' }], ctx);
    // the tester's case: press 0.2 s after the verdict and hold 1.5 s
    for (let i = 0; i < 12; i++) punchSim.step(s, [], ctx);
    punchSim.step(s, [{ t: 'down' }], ctx);
    let poured = 0;
    for (let i = 1; i < 90; i++) {
      punchSim.step(s, [], ctx);
      if (pouring(s)) poured++;
    }
    // ready by 0.6 s after the verdict, so at least 1.1 s of the 1.5 s hold pours
    expect(poured).toBeGreaterThanOrEqual(66);
    // a press and release both inside the swap does nothing (the cup is not used up)
    const t = punchSim.init(ctx);
    punchSim.step(t, [{ t: 'down' }], ctx);
    for (let i = 0; i < 140; i++) punchSim.step(t, [], ctx);
    punchSim.step(t, [{ t: 'up' }], ctx);
    punchSim.step(t, [{ t: 'down' }], ctx);
    punchSim.step(t, [{ t: 'up' }], ctx);
    for (let i = 0; i < SWAP_TICKS + 5; i++) punchSim.step(t, [], ctx);
    expect(t.served).toBe(1);
    expect(t.cup.level).toBe(0);
    expect(t.goodCups + t.spills).toBeLessThanOrEqual(1);
  });

  it('a spill costs that cup only: the round goes on to six cups', () => {
    const ctx = ctxFor(5);
    const s = punchSim.init(ctx);
    punchSim.step(s, [{ t: 'down' }], ctx);
    while (s.spills === 0) punchSim.step(s, [], ctx);
    punchSim.step(s, [{ t: 'up' }], ctx);
    while (!cupReady(s)) punchSim.step(s, [], ctx);
    expect(s.over).toBe('none');
    expect(s.served).toBe(1);
    const run = runHeadless(punchSim, { seed: 5, bot: bots.fail });
    expect(run.state.served).toBe(CUPS);
    expect(run.state.spills).toBe(CUPS);
    expect(run.state.over).toBe('done');
  });

  it('a cancelled hold (pause) stops the pour without judging the cup', () => {
    const ctx = ctxFor(6);
    const s = punchSim.init(ctx);
    punchSim.step(s, [{ t: 'down' }], ctx);
    for (let i = 0; i < 30; i++) punchSim.step(s, [], ctx);
    punchSim.step(s, [{ t: 'cancel' }], ctx);
    const level = s.cup.level;
    for (let i = 0; i < 60; i++) punchSim.step(s, [], ctx);
    expect(s.cup.level).toBe(level);
    expect(s.verdict).toBe(null);
    expect(cupReady(s)).toBe(true);
    // the next press carries on pouring the same cup
    punchSim.step(s, [{ t: 'down' }], ctx);
    expect(s.cup.level).toBeGreaterThan(level);
  });

  it('the clock is a backstop: hidden until the last 10 s', () => {
    const ctx = ctxFor(7);
    const s = punchSim.init(ctx);
    expect(punchSim.hud(s).timeLeft).toBe(null);
    s.tick = s.end - 9 * 60;
    expect(punchSim.hud(s).timeLeft).toBeCloseTo(9, 5);
  });

  it('a hold begun during the cup swap pours the moment the new cup is ready', () => {
    const ctx = ctxFor(2);
    const s = punchSim.init(ctx);
    punchSim.step(s, [{ t: 'down' }], ctx);
    for (let i = 0; i < 140; i++) punchSim.step(s, [], ctx);
    punchSim.step(s, [{ t: 'up' }], ctx);
    while (s.cup.phase !== 'in') punchSim.step(s, [], ctx);
    punchSim.step(s, [{ t: 'down' }], ctx);
    while (s.cup.phase === 'in') punchSim.step(s, [], ctx);
    punchSim.step(s, [], ctx);
    expect(s.cup.level).toBeGreaterThan(0);
  });

  it('releasing 0.2 s off the line gets every cup; 0.5 s off only the two gentle ones', () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(runHeadless(punchSim, { seed, bot: offBy(0.2) }).state.goodCups).toBe(CUPS);
      const loose = runHeadless(punchSim, { seed, bot: offBy(0.5) });
      expect(loose.state.goodCups).toBeLessThanOrEqual(EASY_CUPS);
      expect(loose.state.over).toBe('done');
    }
  });

  it('a normal round finishes well inside the clock', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const run = runHeadless(punchSim, { seed, bot: bots.sloppy });
      expect(run.state.over).toBe('done');
      expect(run.seconds).toBeLessThan(45);
    }
  });
  it('the six pips record every cup in order (good / missed / spilled), and the last cup is flagged', () => {
    for (const bot of [bots.win, bots.sloppy, bots.fail, bots.chaos]) {
      for (let seed = 1; seed <= 8; seed++) {
        const run = runHeadless(punchSim, { seed, bot });
        const st = run.state;
        if (st.over !== 'done') continue;
        expect(st.outcomes).toHaveLength(CUPS);
        expect(st.outcomes.filter((o) => o === 'good')).toHaveLength(st.goodCups);
        expect(st.outcomes.filter((o) => o === 'spilled')).toHaveLength(st.spills);
        expect(isLastCup(st)).toBe(false); // the round is over: no "Last cup" on the result
      }
    }
    const s = punchSim.init(ctxFor(4));
    expect(isLastCup(s)).toBe(false);
    s.served = CUPS - 1;
    expect(isLastCup(s)).toBe(true);
  });
  it('fill rate is learnable: identical within a tier, steps up only at cup 3 and cup 5', () => {
    // measured, not read from the table: px poured in 1 s of holding, per cup
    const ctx = ctxFor(9);
    const s = punchSim.init(ctx);
    const perCup: number[] = [];
    while (perCup.length < CUPS && !punchSim.done(s)) {
      if (!cupReady(s) || s.cup.level > 0) {
        punchSim.step(s, [], ctx);
        continue;
      }
      punchSim.step(s, [{ t: 'down' }], ctx);
      const l0 = s.cup.level;
      for (let k = 0; k < 60; k++) punchSim.step(s, [], ctx);
      perCup.push(Math.round((s.cup.level - l0) * 1000) / 1000);
      punchSim.step(s, [{ t: 'up' }], ctx);
    }
    expect(perCup).toHaveLength(CUPS);
    expect(perCup[0]).toBe(perCup[1]);
    expect(perCup[2]).toBe(perCup[3]);
    expect(perCup[4]).toBe(perCup[5]);
    expect(perCup[2]!).toBeGreaterThan(perCup[1]!);
    expect(perCup[4]!).toBeGreaterThan(perCup[3]!);
  });
});
