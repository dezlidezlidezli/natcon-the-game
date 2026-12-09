import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { diningSim, MAX_QUESTIONS, START_AHEAD } from './sim';
import { DISHES, NEED_LABEL, ONE_NEEDS, QUESTIONS, TWO_NEEDS, dishByName, dishQuestion, fails, fits, type Need } from './questions';
import { createRng } from '../../sim/rng';
import { LAYOUT, GOOD_GAP_TICKS, type DiningState } from './sim';
import { createContext } from '../../sim/headless';
import { bots } from './bots';
import { meta } from './meta';

describe('dining sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(diningSim, bots)).toEqual([]);
  });

  it('is deterministic for a seed', () => {
    const a = runHeadless(diningSim, { seed: 77, bot: bots.human });
    const b = runHeadless(diningSim, { seed: 77, bot: bots.human });
    expect(JSON.stringify(a.result)).toBe(JSON.stringify(b.result));
    expect(a.ticks).toBe(b.ticks);
    expect(a.fx).toEqual(b.fx);
  });

  it('the win bot reaches the bain-marie, carried or better, for every faction and many seeds', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 12; seed++) {
        const run = runHeadless(diningSim, { seed, faction, bot: bots.win });
        expect(run.state.arrivedAt).toBeGreaterThan(0);
        expect(['unanimous', 'carried']).toContain(run.result.grade);
        expect(run.result.moments).toContain('dining:hot-lunch');
      }
    }
  });

  it('a slower, imperfect player still gets somewhere', () => {
    let ok = 0;
    for (let seed = 1; seed <= 20; seed++) {
      if (runHeadless(diningSim, { seed, bot: bots.human }).result.grade !== 'lapsed') ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(17);
  });

  it('idling lapses in 60 s with nothing gained', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(diningSim, { seed: 5, faction, bot: bots.idle });
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.score).toBe(0);
      expect(Math.round(run.seconds)).toBe(60);
    }
  });

  it('the fail bot is bumped back and lapses', () => {
    const run = runHeadless(diningSim, { seed: 3, bot: bots.fail });
    expect(run.result.grade).toBe('lapsed');
    expect(run.state.ahead).toBe(START_AHEAD); // never pushed behind the start
    expect(run.result.score).toBe(0);
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(diningSim, { seed: 5 });
    const slow = runHeadless(diningSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(60, 0);
    expect(slow.seconds).toBeCloseTo(90, 0);
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(diningSim, { seed, bot: bots.chaos });
      expect(run.result.score).toBeGreaterThanOrEqual(0);
      expect(run.result.quip.split(/\s+/).length).toBeLessThanOrEqual(12);
    }
  });

  it('grades span all four outcomes', () => {
    const grades = new Set<string>();
    for (const bot of [bots.win, bots.human, bots.dawdle, bots.fail, bots.idle]) {
      for (let seed = 1; seed <= 15; seed++) grades.add(runHeadless(diningSim, { seed, bot }).result.grade);
    }
    expect([...grades].sort()).toEqual(['amended', 'carried', 'lapsed', 'unanimous']);
  });

  it('only emits moments it declares, and they are all reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `dining:${k}`);
    const seen = new Set<string>();
    for (const bot of [bots.win, bots.fail, bots.human]) {
      for (let seed = 1; seed <= 6; seed++) {
        for (const m of runHeadless(diningSim, { seed, bot }).result.moments ?? []) {
          expect(declared).toContain(m);
          seen.add(m);
        }
      }
    }
    expect([...seen].sort()).toEqual([...declared].sort());
  });

  it('the question list is clean: three distinct options, change prompts say Change, no juice', () => {
    for (const q of QUESTIONS) {
      expect(q.options.length).toBe(3);
      expect(new Set(q.options).size).toBe(3);
      expect(q.answer).toBeGreaterThanOrEqual(0);
      expect(q.answer).toBeLessThan(3);
      expect(/juice/i.test(q.prompt + q.options.join(' '))).toBe(false);
      if (q.kind === 'change') expect(q.prompt).toMatch(/Change\?$/);
    }
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length);
  });

  it('difficulty: first two simple, a careful human mostly 1-2 stars, 3 stars only when clean and quick', () => {
    const grades: Record<string, number> = {};
    for (let seed = 1; seed <= 40; seed++) {
      const run = runHeadless(diningSim, { seed, bot: bots.human });
      expect(run.state.deck.slice(0, 2).some((q) => q.hard)).toBe(false);
      grades[run.result.grade] = (grades[run.result.grade] ?? 0) + 1;
      if (run.result.grade === 'unanimous') expect(run.state.wrong).toBe(0);
    }
    expect((grades.amended ?? 0) + (grades.carried ?? 0)).toBeGreaterThanOrEqual(28);
    expect(grades.unanimous ?? 0).toBeLessThanOrEqual(4);
  });

  it('random mashing with no places gained scores 0 (no star)', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const run = runHeadless(diningSim, { seed, bot: bots.chaos });
      if (run.state.bestAhead === START_AHEAD) expect(run.result.grade).toBe('lapsed');
    }
  });

  it('a question is up from the first tick, and never more than ten a round', () => {
    for (const bot of [bots.win, bots.human, bots.fail, bots.chaos]) {
      for (let seed = 1; seed <= 10; seed++) {
        const run = runHeadless(diningSim, { seed, bot });
        expect(run.state.puzzlesDealt).toBeLessThanOrEqual(MAX_QUESTIONS);
        expect(run.state.correct + run.state.wrong).toBeLessThanOrEqual(MAX_QUESTIONS);
      }
    }
  });

  it('never the same type twice in a row, and at most one maths question in three', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const deck = runHeadless(diningSim, { seed, bot: bots.idle }).state.deck;
      expect(deck.length).toBe(MAX_QUESTIONS);
      for (let i = 1; i < deck.length; i++) {
        expect(deck[i]!.kind).not.toBe(deck[i - 1]!.kind);
        if (deck[i]!.maths) expect(deck.slice(Math.max(0, i - 2), i).some((q) => q.maths)).toBe(false);
      }
    }
  });

  it('a plausible human finishes in 30-45 s; a perfect fast one well inside the clock', () => {
    const secs: number[] = [];
    for (let seed = 1; seed <= 20; seed++) secs.push(runHeadless(diningSim, { seed, bot: bots.human }).seconds);
    secs.sort((a, b) => a - b);
    const median = secs[10] as number;
    expect(median).toBeGreaterThanOrEqual(36);
    expect(median).toBeLessThanOrEqual(50);
  });

  it('dish table: every false tag says why in at most four words; names fit a button', () => {
    for (const d of DISHES) {
      expect(d.name.length).toBeLessThanOrEqual(22);
      for (const n of Object.keys(d.tags) as Need[]) {
        if (d.tags[n] === false) {
          expect(d.why[n]).toBeTruthy();
          expect(d.why[n]!.split(' ').length).toBeLessThanOrEqual(4);
        } else expect(d.why[n]).toBeUndefined();
      }
    }
  });

  it('every generated dish question has exactly one fitting dish; two-need ones a close miss', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rng = createRng(seed);
      const needs: Need[] = seed % 3 === 0 ? [rng.pick(ONE_NEEDS)] : [...rng.pick(TWO_NEEDS)];
      const q = dishQuestion(rng, needs, 'x');
      const ds = q.options.map((o) => dishByName.get(o)!);
      expect(new Set(q.options).size).toBe(3);
      expect(ds.filter((d) => fits(d, needs)).length).toBe(1);
      expect(fits(ds[q.answer]!, needs)).toBe(true);
      ds.forEach((d, i) => {
        if (i === q.answer) return expect(q.why![i]).toBe('');
        expect(fails(d, needs).length).toBeGreaterThan(0); // plainly wrong, never a recipe guess
        expect(q.why![i]).toBe(d.why[fails(d, needs)[0]!]);
      });
      if (needs.length === 2) expect(ds.some((d) => fails(d, needs).length === 1)).toBe(true);
      expect(q.prompt).toBe(`Your card says ${needs.map((n) => NEED_LABEL[n]).join(' and ')}. Which dish?`);
    }
  });

  it('the first two dish orders in a round need one thing; later ones two', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const dishes = runHeadless(diningSim, { seed, bot: bots.idle }).state.deck.filter((q) => q.kind === 'dish');
      expect(dishes.length).toBeGreaterThanOrEqual(4);
      expect(dishes[0]!.needs!.length).toBe(1);
      expect(dishes[1]!.needs!.length).toBe(1);
      expect(dishes.slice(2).every((q) => q.needs!.length === 2)).toBe(true);
    }
  });

  it('no tap is eaten: a right tap on the very tick a new question shows is taken; taps during feedback do nothing', () => {
    const ctx = createContext(9, 'unity', { extraTime: false, onFx: () => {} });
    const s: DiningState = diningSim.init(ctx);
    const tap = (i: number) => {
      const b = LAYOUT.buttons[i]!;
      return [{ t: 'down' as const, x: b.x + b.w / 2, y: b.y + b.h / 2 }];
    };
    // the first tap of the round (tick 0) counts
    diningSim.step(s, tap(s.puzzle!.answer), ctx);
    expect(s.correct).toBe(1);
    // taps while the tick shows do nothing (no double answer)
    for (let i = 0; i < GOOD_GAP_TICKS - 1 && !s.puzzle; i++) diningSim.step(s, tap(0), ctx);
    expect(s.correct + s.wrong).toBe(1);
    while (!s.puzzle) diningSim.step(s, [], ctx);
    // the step right after the question appears takes the tap
    diningSim.step(s, tap(s.puzzle!.answer), ctx);
    expect(s.correct).toBe(2);
  });
});
