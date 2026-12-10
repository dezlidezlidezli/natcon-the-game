import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { diningSim, MAX_QUESTIONS, ROUND_SECONDS, START_AHEAD, mistakes, slipBar, slipTicks, starGrade, nextStar } from './sim';
import { DISHES, nearMiss, hasPork, NAME_CONTRADICTS, REVIEWED_DISHES, fairDishOptions, hasMeat, NEED_LABEL, ONE_NEEDS, PROC_KINDS, TWO_NEEDS, dishByName, dishQuestion, fails, fits, procQuestion, type DiningQuestion, type Need } from './questions';
import { createRng } from '../../sim/rng';
import { LAYOUT, GOOD_GAP_TICKS, type DiningState } from './sim';
import { createContext } from '../../sim/headless';
import { bots } from './bots';
import { meta } from './meta';
import { textWidth, wrapText } from '../../view/render/font';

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

  it('idling lapses at the clock with nothing gained', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(diningSim, { seed: 5, faction, bot: bots.idle });
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.score).toBe(0);
      expect(Math.round(run.seconds)).toBe(ROUND_SECONDS);
    }
  });

  it('the fail bot gains nothing and lapses (a wrong answer costs time, not a place)', () => {
    const run = runHeadless(diningSim, { seed: 3, bot: bots.fail });
    expect(run.result.grade).toBe('lapsed');
    expect(run.state.ahead).toBeGreaterThanOrEqual(START_AHEAD);
    expect(run.result.score).toBe(0);
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(diningSim, { seed: 5 });
    const slow = runHeadless(diningSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(ROUND_SECONDS, 0);
    expect(slow.seconds).toBeCloseTo(ROUND_SECONDS * 1.5, 0);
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
      for (let seed = 1; seed <= 30; seed++) grades.add(runHeadless(diningSim, { seed, bot }).result.grade);
    }
    expect([...grades].sort()).toEqual(['amended', 'carried', 'lapsed', 'unanimous']);
  });

  it('only emits moments it declares, and they are all reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `dining:${k}`);
    const seen = new Set<string>();
    for (const bot of [bots.win, bots.fail, bots.human, bots.wait6]) {
      for (let seed = 1; seed <= 6; seed++) {
        for (const m of runHeadless(diningSim, { seed, bot }).result.moments ?? []) {
          expect(declared).toContain(m);
          seen.add(m);
        }
      }
    }
    expect([...seen].sort()).toEqual([...declared].sort());
  });

  it('every generated non-dish question has exactly one right option and close distractors', () => {
    const num = (o: string): number => Number(o.replace('$', ''));
    const words: Record<string, number> = { One: 1, Two: 2, Three: 3 };
    for (let seed = 1; seed <= 400; seed++) {
      const rng = createRng(seed);
      for (const kind of PROC_KINDS) {
        const four = seed % 2 === 0;
        const q: DiningQuestion = procQuestion(rng, kind, 'x', four);
        expect(new Set(q.options).size).toBe(four ? 4 : 3);
        expect(q.prompt.length).toBeLessThanOrEqual(80);
        expect(wrapText(q.prompt, 160).length).toBeLessThanOrEqual(2); // at most 2 short lines (same at 320 px: the stage scales)
        // Worked out from the words on screen, not from the answer key.
        const ns = (q.prompt.match(/\$?\d+(\.\d+)?/g) ?? []).map(num);
        let ans: number;
        if (kind === 'thirds') {
          expect(ns[0]! % 3).not.toBe(0); // "at least two-thirds" has one clear answer
          expect(q.prompt).toMatch(/Two-thirds or more/);
          ans = Math.ceil((2 * ns[0]!) / 3);
        }
        else if (kind === 'quorum') {
          expect(ns[0]! % 2).toBe(1); // odd membership: "more than half" needs a step, no tie
          expect(q.prompt).toMatch(/more than half/);
          ans = (ns[0]! + 1) / 2;
        } else if (kind === 'abstain') {
          expect((ns[0]! - ns[1]!) % 2).toBe(0); // even voters: "more than half" has no tie
          expect(q.prompt).toMatch(/Over half of votes cast\. Fewest yes to pass\?$/);
          ans = (ns[0]! - ns[1]!) / 2 + 1;
        } else if (kind === 'change2') {
          expect(q.prompt).toMatch(/^[A-Z][a-z ]+ \$\d+ \+ [a-z ]+ \$\d+\. Paid \$\d+\. Change\?$/); // both fees, plainly summed
          ans = Math.round((ns[2]! - ns[0]! - ns[1]!) * 100) / 100;
        } else ans = ns[0]! - 1 - words[q.prompt.match(/(One|Two|Three) ahead/)![1]!]!;
        const vals = q.options.map(num);
        expect(vals.filter((v) => Math.abs(v - ans) < 1e-9).length).toBe(1);
        expect(vals[q.answer]).toBeCloseTo(ans, 9);
        for (const v of vals) {
          expect(v).toBeGreaterThan(0);
          // Close together: within two steps, or (abstentions) the count-everyone trap.
          expect(Math.abs(v - ans), `${q.prompt} ${q.options} ${four}`).toBeLessThanOrEqual(kind === 'abstain' ? Math.max(2, 0.35 * ans) : four ? 3 : 2);
        }
      }
    }
  });

  it('difficulty: a careful first-timer (1.2-2.2 s; 6% / 14% wrong) gets 1-2 stars on 75%+ of seeds, 3 on at most 20%', () => {
    const grades: Record<string, number> = {};
    for (let seed = 1; seed <= 100; seed++) {
      const run = runHeadless(diningSim, { seed, bot: bots.human });
      expect(run.state.deck.slice(0, 2).some((q) => q.options.length === 4)).toBe(false);
      grades[run.result.grade] = (grades[run.result.grade] ?? 0) + 1;
      if (run.result.grade === 'unanimous') expect(mistakes(run.state)).toBe(0);
    }
    expect((grades.amended ?? 0) + (grades.carried ?? 0)).toBeGreaterThanOrEqual(75);
    expect(grades.unanimous ?? 0).toBeLessThanOrEqual(20);
  });

  it('from the third question every order has four options with two near misses; three needs only from the sixth', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const deck = runHeadless(diningSim, { seed, bot: bots.idle }).state.deck;
      deck.forEach((q, i) => {
        expect(q.options.length).toBe(i >= 2 ? 4 : 3);
        if (q.kind !== 'dish') return;
        if ((q.needs?.length ?? 0) === 3) expect(i).toBeGreaterThanOrEqual(5);
        const ds = q.options.map((o) => dishByName.get(o)!);
        expect(fairDishOptions(ds, q.needs!)).toBe(true);
        if (i >= 2) expect(ds.filter((d) => nearMiss(d, q.needs!)).length).toBeGreaterThanOrEqual(2);
      });
    }
  });

  it('four answers fit: at least 44 CSS px tall at 320 px wide, labels fit at scale 1', () => {
    const k = Math.min(320 / 180, 568 / 288);
    for (const b of LAYOUT.buttons4) expect(b.h * k).toBeGreaterThanOrEqual(44);
    expect(LAYOUT.buttons4[3]!.y + LAYOUT.buttons4[3]!.h).toBeLessThanOrEqual(288);
    for (const d of DISHES) expect(textWidth(d.name)).toBeLessThanOrEqual(LAYOUT.buttons4[0]!.w - 24);
  });

  it('stars come from the outcome: 3 clean, 2 at most two mistakes, 1 reached, 0 not reached', () => {
    const s = { arrivedAt: 100, wrong: 0, slips: 0 } as DiningState;
    expect(starGrade(s)).toBe('unanimous');
    expect(starGrade({ ...s, wrong: 1 })).toBe('carried');
    expect(starGrade({ ...s, slips: 1 })).toBe('carried');
    expect(starGrade({ ...s, wrong: 1, slips: 1 })).toBe('carried');
    expect(starGrade({ ...s, wrong: 2, slips: 1 })).toBe('amended');
    expect(starGrade({ ...s, arrivedAt: -1 })).toBe('lapsed');
  });

  it('a quick clean player gets 3 stars; one deliberate miss costs the third star', () => {
    for (let seed = 1; seed <= 20; seed++) expect(runHeadless(diningSim, { seed, bot: bots.win }).result.grade).toBe('unanimous');
    const missOnce: typeof bots.win = (s, rng, tick) => {
      const p = s.puzzle;
      if (p && s.puzzlesDealt === 3) return s.tick - p.t0 === 72 ? bots.fail(s, rng, tick) : [];
      return bots.win(s, rng, tick);
    };
    for (let seed = 1; seed <= 20; seed++) expect(runHeadless(diningSim, { seed, bot: missOnce }).result.grade).toBe('carried');
    // one 4 s dawdle (someone slips past) also costs the third star
    const dawdleOnce: typeof bots.win = (s, rng, tick) => {
      const p = s.puzzle;
      if (p && s.puzzlesDealt === 3) return s.tick - p.t0 === 290 ? bots.win({ ...s, puzzle: { ...p, t0: s.tick - 72 } }, rng, tick) : [];
      return bots.win(s, rng, tick);
    };
    for (let seed = 1; seed <= 20; seed++) {
      const run = runHeadless(diningSim, { seed, bot: dawdleOnce });
      expect(run.state.slips).toBe(1);
      expect(run.result.grade).toBe('carried');
    }
  });

  it('the queue moves on: waiting 6 s a question never reaches the front; quick answers are never passed', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const slow = runHeadless(diningSim, { seed, bot: bots.wait6 });
      expect(slow.state.arrivedAt).toBe(-1);
      expect(slow.state.slips).toBeGreaterThanOrEqual(3);
      expect(runHeadless(diningSim, { seed, bot: bots.win }).state.slips).toBe(0);
    }
    // Doing nothing: the first person slips past at about 4 s, and the gap tightens to 2.8 s.
    const ctx = createContext(4, 'unity', { extraTime: false, onFx: () => {} });
    const s: DiningState = diningSim.init(ctx);
    const at: number[] = [];
    while (!diningSim.done(s)) {
      const before = s.slips;
      diningSim.step(s, [], ctx);
      if (s.slips > before) at.push(s.tick);
    }
    expect(at[0]!).toBeGreaterThanOrEqual(3.6 * 60); // 4 s at the start, already tightening
    expect(at[0]!).toBeLessThanOrEqual(4 * 60);
    expect(slipTicks(s)).toBe(Math.round(2.8 * 60));
    expect(s.ahead).toBe(s.line.length - 1); // never past the back of the line
  });

  it('random mashing with no places gained scores 0 (no star)', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const run = runHeadless(diningSim, { seed, bot: bots.chaos });
      if (run.state.bestAhead === START_AHEAD) expect(run.result.grade).toBe('lapsed');
    }
  });

  it('a question is up from the first tick, and never more than MAX_QUESTIONS a round', () => {
    for (const bot of [bots.win, bots.human, bots.fail, bots.chaos]) {
      for (let seed = 1; seed <= 10; seed++) {
        const run = runHeadless(diningSim, { seed, bot });
        expect(run.state.puzzlesDealt).toBeLessThanOrEqual(MAX_QUESTIONS);
        expect(run.state.correct + run.state.wrong).toBeLessThanOrEqual(MAX_QUESTIONS);
      }
    }
  });

  it('two in three are dish orders; never two other questions in a row or the same kind twice', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const deck = runHeadless(diningSim, { seed, bot: bots.idle }).state.deck;
      expect(deck.length).toBe(MAX_QUESTIONS);
      for (const n of [9, 10, MAX_QUESTIONS]) expect(deck.slice(0, n).filter((q) => q.kind === 'dish').length / n).toBeGreaterThanOrEqual(0.6);
      const others = deck.filter((q) => q.kind !== 'dish').map((q) => q.id.split('-')[0]);
      expect(new Set(others.slice(0, 5)).size).toBe(Math.min(5, others.length)); // all five kinds before any repeat
      for (let i = 1; i < deck.length; i++) if (deck[i]!.kind !== 'dish') expect(deck[i - 1]!.kind).toBe('dish');
    }
  });

  it('a careful first-timer takes 25-45 s; a quick clean one well inside the clock', () => {
    const secs: number[] = [];
    for (let seed = 1; seed <= 40; seed++) secs.push(runHeadless(diningSim, { seed, bot: bots.human }).seconds);
    secs.sort((a, b) => a - b);
    expect(secs[20]!).toBeGreaterThanOrEqual(25);
    expect(secs[20]!).toBeLessThanOrEqual(45);
    const mean = secs.reduce((a, b) => a + b, 0) / secs.length;
    expect(mean).toBeGreaterThanOrEqual(25);
    expect(mean).toBeLessThanOrEqual(45);
    expect(secs.filter((x) => x >= 22).length).toBeGreaterThanOrEqual(24); // only clean runs are quicker
    expect(runHeadless(diningSim, { seed: 3, bot: bots.win }).seconds).toBeLessThan(25);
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
      const needs: Need[] = seed % 3 === 0 ? [ONE_NEEDS[seed % ONE_NEEDS.length]!] : [...TWO_NEEDS[seed % TWO_NEEDS.length]!];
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
      if (needs.length === 2) expect(ds.some((d) => fails(d, needs).length === 1 && needs.some((n) => d.tags[n] === true))).toBe(true);
      expect(fairDishOptions(ds, needs)).toBe(true);
      if (needs.some((n) => n === 'vegan' || n === 'vegetarian')) expect(ds.filter((d, i) => i !== q.answer && hasMeat(d)).length).toBeLessThanOrEqual(1);
      expect(q.prompt).toBe(`Your card says ${needs.map((n) => NEED_LABEL[n]).join(' and ')}. Which dish?`);
    }
  });

  it('only the first question of a round needs one thing; every later dish order two; HALAL only in a pair', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const deck = runHeadless(diningSim, { seed, bot: bots.idle }).state.deck;
      expect(deck[0]!.needs!.length).toBe(1);
      expect(deck.slice(2).filter((q) => q.kind === 'dish').every((q) => q.needs!.length >= 2)).toBe(true);
      expect(deck.filter((q) => q.needs?.length === 1).every((q) => q.needs![0] !== 'halalOk')).toBe(true);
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
  it('play-test giveaway: VEGAN and GLUTEN-FREE against two meat dishes is never fair', () => {
    const by = (n: string) => dishByName.get(n)!;
    expect(fairDishOptions([by('Garden salad'), by('Beef lasagne'), by('Grilled chicken + rice')], ['vegan', 'glutenFree'])).toBe(false);
    expect(fairDishOptions([by('Garden salad'), by('Yoghurt + berries'), by('Beef lasagne')], ['vegan', 'glutenFree'])).toBe(true);
  });

  it('dish names: every tag a right answer relies on is not contradicted by a common reading of its name', () => {
    expect([...DISHES.map((d) => d.name)].sort()).toEqual([...REVIEWED_DISHES].sort());
    for (const d of DISHES) {
      for (const rule of NAME_CONTRADICTS) {
        if (!rule.word.test(d.name) || rule.unless?.test(d.name)) continue;
        for (const n of rule.needs) expect({ dish: d.name, need: n, tag: d.tags[n] }).not.toEqual({ dish: d.name, need: n, tag: true });
      }
    }
    // the play-test case: DAIRY-FREE curry must say why in its name
    expect(DISHES.filter((d) => /curry/i.test(d.name) && d.tags.dairyFree === true).every((d) => /coconut/i.test(d.name))).toBe(true);
  });
  it('the bar is full whenever a new question shows, even after a wrong answer or a slow one', () => {
    const ctx = createContext(7, 'unity', { extraTime: false, onFx: () => {} });
    const s: DiningState = diningSim.init(ctx);
    let deals = 0;
    let prev = s.puzzle;
    for (let t = 0; t < 40 * 60 && !diningSim.done(s); t++) {
      const p = s.puzzle;
      // wait 3 s, then answer wrong every other question
      const inp = p && s.tick - p.t0 === 180 ? [{ t: 'down' as const, x: LAYOUT.buttons[(p.answer + (deals % 2)) % 3]!.x + 20, y: LAYOUT.buttons[(p.answer + (deals % 2)) % 3]!.y + 10 }] : [];
      diningSim.step(s, inp, ctx);
      if (s.puzzle && s.puzzle !== prev) {
        deals++;
        expect(s.wait).toBeLessThanOrEqual(1);
        expect(slipBar(s)).toBeGreaterThan(0.99);
      }
      prev = s.puzzle;
    }
    expect(deals).toBeGreaterThan(4);
  });

  it('every prompt fits two lines on the question card (three-need cards use the short form)', () => {
    for (let seed = 1; seed <= 200; seed++) {
      for (const q of runHeadless(diningSim, { seed, bot: bots.idle }).state.deck) {
        expect(wrapText(q.prompt, 160).length, q.prompt).toBeLessThanOrEqual(2);
        if ((q.needs?.length ?? 0) > 2) expect(q.prompt.startsWith('Card: ')).toBe(true);
      }
    }
  });

  it('result: timed-out questions count against right answers; a Next star row says what was missing', () => {
    const idle = runHeadless(diningSim, { seed: 3, bot: bots.idle });
    const right = idle.result.stats!.find((r) => r.label === 'Right answers')!;
    expect(right.value).toBe(`0 / ${idle.state.slips}`);
    expect(idle.state.slips).toBeGreaterThan(0);
    expect(idle.result.stats!.find((r) => r.label === 'Next star')?.value).toBe('Reach the front');
    for (let seed = 1; seed <= 30; seed++) {
      for (const bot of [bots.win, bots.human, bots.dawdle, bots.idle]) {
        const run = runHeadless(diningSim, { seed, bot });
        const rows = run.result.stats!;
        expect(rows.length).toBeLessThanOrEqual(3);
        for (const r of rows) expect(textWidth(r.label) + 6 + textWidth(r.value), `${r.label} ${r.value}`).toBeLessThanOrEqual(156);
        const next = rows.find((r) => r.label === 'Next star');
        if (run.result.grade === 'unanimous') expect(next).toBeUndefined();
        else expect(next?.value).toBe(nextStar(run.state));
        if (run.result.grade === 'carried' && run.state.slips === 0) expect(next?.value).toBe('No wrong answers');
      }
    }
  });

  it('every two-need HALAL question has a non-pork distractor that fails the other need', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const q = dishQuestion(createRng(seed), ['halalOk', 'glutenFree'], 'x', seed % 2 === 0);
      const ds = q.options.map((o) => dishByName.get(o)!);
      expect(ds.some((d, i) => i !== q.answer && !hasPork(d) && d.tags.glutenFree === false)).toBe(true);
      expect(ds.filter(hasPork).length).toBeLessThanOrEqual(1);
    }
  });
});
