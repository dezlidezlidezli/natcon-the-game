import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { BIZCOMM_TITLE_POOL } from '../../data/content/minigames';
import { createRng } from '../../sim/rng';
import { BIN, MAX_SLIPS, OUR_SHEETS, RED_LEAD, RED_SHEETS, SHEETS, hitRect, bizcommSim, gradeOf, nextStar, travelSeconds, type BizcommState } from './sim';
import type { Grade } from '../../sim/minigame';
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

  it('the oracle bot clears every sheet with no slips, for every faction, in 35-52 s', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const faction = FACTION_IDS[seed % FACTION_IDS.length]!;
      const run = runHeadless(bizcommSim, { seed, faction, bot: bots.win });
      expect(run.result.grade, `seed ${seed}`).toBe('unanimous');
      expect(run.state.slips).toBe(0);
      expect(run.state.over).toBe('clear');
      expect(run.state.tabled).toBe(OUR_SHEETS);
      expect(run.seconds).toBeGreaterThanOrEqual(35);
      expect(run.seconds).toBeLessThanOrEqual(52);
      expect(run.result.moments).toContain('bizcomm:tore-motion');
    }
  });

  it('difficulty over 100 seeds: no seed impossible, expert mostly 3 stars, a first try mostly 1-2 with some losses', () => {
    const stars: Record<Grade, number> = { lapsed: 0, amended: 1, carried: 2, unanimous: 3 };
    const dist = (bot: (typeof bots)[keyof typeof bots]): number[] => {
      const d = [0, 0, 0, 0];
      for (let seed = 1; seed <= 100; seed++) d[stars[runHeadless(bizcommSim, { seed, bot }).result.grade]]!++;
      return d;
    };
    expect(dist(bots.win)[3], 'oracle').toBe(100);
    expect(dist(bots.expert)[3], 'expert 3 stars').toBeGreaterThanOrEqual(80);
    const f = dist(bots.firstTry);
    expect(f[3], `first try 3 stars ${f}`).toBeLessThanOrEqual(10);
    expect(f[0], `first try losses ${f}`).toBeGreaterThanOrEqual(12);
    expect(f[0], `first try losses ${f}`).toBeLessThanOrEqual(28);
    expect(f[1]! + f[2]!, `first try 1-2 stars ${f}`).toBeGreaterThanOrEqual(55);
    // Flinging everything (not looking at the marks) loses every time.
    expect(dist(bots.fling)[0]).toBe(100);
  });

  it('each slip costs a star; three end the round', () => {
    const s = runHeadless(bizcommSim, { seed: 2, bot: bots.win }).state;
    const at = (slips: number): Partial<BizcommState> => ({ slips, seen: slips, through: 0, wrong: 0, lastSlip: slips ? 'seen' : null });
    expect(gradeOf({ ...s, ...at(0) })).toBe('unanimous');
    expect(gradeOf({ ...s, ...at(1) })).toBe('carried');
    expect(gradeOf({ ...s, ...at(2) })).toBe('amended');
    expect(gradeOf({ ...s, ...at(3), over: 'slips' })).toBe('lapsed');
    expect(nextStar({ ...s, ...at(0) })).toBe('All earned');
    expect(nextStar({ ...s, ...at(1) })).toBe('No slips');
    expect(nextStar({ ...s, ...at(2) })).toBe('At most 1 slip');
    expect(nextStar({ ...s, ...at(3), over: 'slips' })).toBe('Under 3 slips');
  });

  it('the Next star row matches the stars on every bot and seed', () => {
    const want: Record<Grade, RegExp> = { unanimous: /^All earned$/, carried: /^No slips$/, amended: /^At most 1 slip$/, lapsed: /^(Under 3 slips|Clear the table)$/ };
    for (let seed = 1; seed <= 30; seed++) {
      for (const bot of [bots.win, bots.expert, bots.firstTry, bots.careful, bots.fail, bots.idle, bots.chaos]) {
        const r = runHeadless(bizcommSim, { seed, bot }).result;
        expect(r.stats?.find((x) => x.label === 'Next star')?.value).toMatch(want[r.grade]);
      }
    }
  });

  it('the Chair: every look follows a tell of at least 0.4 s; fake-outs and double looks happen; one slip per look', () => {
    let fakes = 0;
    let doubles = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let tellTicks = 0;
      let prev = 'read';
      const run = runHeadless(bizcommSim, {
        seed,
        bot: (s, rng, tick) => {
          if (s.chair === 'tell') tellTicks++;
          if (s.chair === 'look' && prev !== 'look') {
            expect(prev, `seed ${seed}`).toBe('tell');
            expect(tellTicks, `seed ${seed} tell`).toBeGreaterThanOrEqual(0.4 * 60);
            if (s.second) doubles++;
          }
          if (s.chair === 'read') tellTicks = 0;
          prev = s.chair;
          return bots.firstTry(s, rng, tick);
        },
      });
      fakes += run.state.fakes;
    }
    expect(fakes).toBeGreaterThan(10);
    expect(doubles).toBeGreaterThan(10);
    // Grabbing five times in one look is still one slip.
    const ctx = { seed: 3, faction: 'left' as const, extraTime: false, rng: createRng(3), fx: () => {} };
    const s = bizcommSim.init(ctx);
    while (!(s.chair === 'look' && s.tick > 10 * 60 && s.sheets.length)) bizcommSim.step(s, [], ctx);
    // (Untouched, the sheets that went by are capped slips; clear them for this check.)
    Object.assign(s, { slips: 0, through: 0, seen: 0 });
    for (let i = 0; i < 5; i++) {
      const sh = s.sheets[0]!;
      bizcommSim.step(s, [{ t: 'down', x: sh.x, y: sh.y }, { t: 'up', x: sh.x, y: sh.y }], ctx);
    }
    expect(s.seen).toBe(1);
  });

  it('binning one of ours is a slip; ours reaching the Chair is tabled, not a slip', () => {
    const ctx = { seed: 8, faction: 'left' as const, extraTime: false, rng: createRng(8), fx: () => {} };
    const s = bizcommSim.init(ctx);
    s.touched = true;
    let done = false;
    for (let i = 0; i < 50 * 60 && !done; i++) {
      const ours = s.sheets.find((x) => x.kind === 'ours');
      if (ours && s.chair === 'read' && s.wrong === 0) {
        const before = s.slips;
        bizcommSim.step(s, [{ t: 'down', x: ours.x, y: ours.y }, { t: 'up', x: BIN.x + 30, y: BIN.y + 20 }], ctx);
        expect(s.wrong).toBe(1);
        expect(s.slips).toBe(before + 1);
        expect(s.lastSlip).toBe('wrong');
        done = true;
      } else bizcommSim.step(s, [], ctx);
    }
    expect(done).toBe(true);
    const run = runHeadless(bizcommSim, { seed: 8, bot: bots.win });
    expect(run.state.tabled).toBe(OUR_SHEETS);
    expect(run.state.slips).toBe(0);
  });

  it('the belt speeds up: the last third is hectic (sheets closer together and faster)', () => {
    const run = runHeadless(bizcommSim, { seed: 4, bot: bots.idle });
    const gaps = run.state.spawns.map((sp) => sp.at / 60);
    expect(gaps[0]!).toBeGreaterThan(1.9);
    expect(gaps[gaps.length - 1]!).toBeLessThan(1.4);
    const early = { ...run.state, nextSpawn: 0 };
    const late = { ...run.state, nextSpawn: run.state.spawns.length };
    expect(travelSeconds(early)).toBeGreaterThanOrEqual(5);
    expect(travelSeconds(late)).toBeLessThanOrEqual(3.6);
  });

  it('the clock never runs out on a human-paced round (the belt sets the pace)', () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (const bot of [bots.expert, bots.firstTry, bots.careful]) {
        const r = runHeadless(bizcommSim, { seed, bot });
        expect(r.state.over, `seed ${seed}`).not.toBe('time');
        if (r.state.over === 'clear') expect(r.seconds).toBeLessThanOrEqual(52);
      }
    }
  });

  it('the belt is never empty for long: a sheet within reach within 2 s of the belt clearing', () => {
    for (const bot of [bots.expert, bots.careful, bots.chaos]) {
      for (let seed = 1; seed <= 10; seed++) {
        let empty = 0;
        runHeadless(bizcommSim, {
          seed,
          bot: (s, rng, tick) => {
            if (s.start >= 0 && !s.finished && s.nextSpawn < s.spawns.length && s.sheets.length === 0) empty++;
            else empty = 0;
            expect(empty, `seed ${seed}`).toBeLessThanOrEqual(2 * 60);
            return bot(s, rng, tick);
          },
        });
      }
    }
  });

  it('the clock runs from Play and the first sheet is draggable at once; the next follows within 1 s of the first bin', () => {
    const ctx = { seed: 2, faction: 'left' as const, extraTime: false, rng: createRng(2), fx: () => {} };
    const s = bizcommSim.init(ctx);
    expect(bizcommSim.hud(s).timeLeft).toBe(56);
    const sh = s.sheets[0]!;
    bizcommSim.step(s, [{ t: 'down', x: sh.x, y: sh.y }], ctx);
    expect(s.held).not.toBeNull();
    bizcommSim.step(s, [{ t: 'up', x: BIN.x + 30, y: BIN.y + 20 }], ctx);
    expect(s.binned).toBe(1);
    let n = 0;
    while (s.sheets.length === 0 && n < 120) {
      bizcommSim.step(s, [], ctx);
      n++;
    }
    expect(n).toBeLessThanOrEqual(60);
    expect(bizcommSim.hud(s).timeLeft).toBeLessThan(56);
    expect(bizcommSim.hud(s).status).toBe('Binned 1/14');
  });

  it('hit areas: at least 56 px plus a 10 px margin; sheets hold still under a finger; grabbable on the first frame', () => {
    const ctx = { seed: 5, faction: 'left' as const, extraTime: false, rng: createRng(5), fx: () => {} };
    const s = bizcommSim.init(ctx);
    const r = hitRect(s.sheets[0]!);
    expect(Math.min(r.w, r.h)).toBeGreaterThanOrEqual(56 + 20);
    // Press inside the margin (not on the sheet) while the Chair looks: no grab, but the belt pauses.
    for (let i = 0; i < 4 * 60; i++) bizcommSim.step(s, [], ctx);
    const sh = s.sheets[0]!;
    const y0 = sh.y;
    bizcommSim.step(s, [{ t: 'down', x: sh.x + sh.w / 2 + 8, y: sh.y }], ctx);
    for (let i = 0; i < 30; i++) bizcommSim.step(s, [], ctx);
    if (!s.held) expect(sh.y).toBe(y0);
    bizcommSim.step(s, [{ t: 'up', x: sh.x, y: sh.y }], ctx);
    // A freshly spawned sheet can be grabbed on the tick it appears.
    let seenNew = false;
    for (let i = 0; i < 20 * 60 && !seenNew; i++) {
      const before = s.nextId;
      bizcommSim.step(s, [], ctx);
      if (s.nextId !== before && s.chair !== 'look') {
        const fresh = s.sheets[s.sheets.length - 1]!;
        bizcommSim.step(s, [{ t: 'down', x: fresh.x, y: fresh.y + fresh.h / 2 + 8 }], ctx);
        expect(s.held?.id).toBe(fresh.id);
        seenNew = true;
      }
    }
    expect(seenNew).toBe(true);
  });

  it('grabbing while the Chair looks (after the warm-up) is always a slip and says so', () => {
    const texts: string[] = [];
    const ctx = { seed: 3, faction: 'left' as const, extraTime: false, rng: createRng(3), fx: (n: string, d?: Record<string, unknown>) => (n === 'seen' || n === 'refuse') && texts.push(String(d?.text)) };
    const s = bizcommSim.init(ctx);
    const rng = createRng(4);
    for (let t = 0; t < 120 * 60 && !s.finished; t++) bizcommSim.step(s, bots.fail(s, rng, t), ctx);
    expect(texts).not.toContain('Careful!');
    expect(texts.filter((x) => x !== 'Seen! Slip' && x !== 'Seen!' && x !== 'Wait!')).toEqual([]);
    expect(s.seen).toBeGreaterThan(0);
  });

  it('24 sheets a round: 14 crosses and 10 ticks, the first 3 crosses, never more than 2 ticks running', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = bizcommSim.init({ seed, faction: 'left', extraTime: false, rng: createRng(seed), fx: () => {} });
      const kinds = [s.sheets[0]!.kind, ...s.spawns.map((sp) => sp.kind)];
      expect(kinds.length).toBe(SHEETS);
      expect(kinds.filter((k) => k === 'theirs').length).toBe(RED_SHEETS);
      expect(kinds.slice(0, RED_LEAD).every((k) => k === 'theirs')).toBe(true);
      expect(kinds.join(',')).not.toContain('ours,ours,ours');
      expect(s.totalTheirs).toBe(14);
    }
  });

  it('idling scores 0 and lapses (red sheets get through)', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(bizcommSim, { seed: 5, faction, bot: bots.idle });
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.score).toBe(0);
      expect(run.state.through).toBe(3);
      expect(run.result.quip).toBe('You missed 3 sheets.');
      expect(run.seconds).toBeGreaterThanOrEqual(45);
      expect(run.seconds).toBeLessThanOrEqual(75);
    }
  });

  it('three slips end the round at once: a loss, named by the Chair, with a matching headline', () => {
    for (let seed = 1; seed <= 8; seed++) {
      for (const bot of [bots.fail, bots.fling]) {
        const f = runHeadless(bizcommSim, { seed, bot });
        expect(f.state.slips).toBe(MAX_SLIPS);
        expect(f.state.over).toBe('slips');
        expect(f.result.grade).toBe('lapsed');
        expect(f.result.gradeLabel).toBe('Named by the Chair');
        expect(f.result.quip).toMatch(/^\d seen, \d missed, \d wrong\. Ended by (the Chair seeing you|a missed sheet|binning ours)\.$/);
        expect(f.state.seen + f.state.through + f.state.wrong).toBe(f.state.slips);
      }
      const c = runHeadless(bizcommSim, { seed, bot: bots.chaos });
      expect(c.state.slips).toBeLessThanOrEqual(3);
    }
  });

  it('every grab while the Chair looks up is answered; no slips in the warm-up', () => {
    const run = runHeadless(bizcommSim, { seed: 3, bot: bots.fail, maxSeconds: 180 });
    const firstSeen = run.fx.find(([, n]) => n === 'seen');
    expect(firstSeen).toBeDefined();
    expect(firstSeen![0]).toBeGreaterThanOrEqual(8 * 60 - 1);
    expect(run.state.seen + run.state.waits).toBeGreaterThan(0);
  });

  it('extra time stretches the idle round by half', () => {
    const a = runHeadless(bizcommSim, { seed: 9 });
    const b = runHeadless(bizcommSim, { seed: 9, extraTime: true });
    expect(b.seconds / a.seconds).toBeCloseTo(1.5, 1);
  });

  it('sheets never overlap in the lane', () => {
    for (const bot of [bots.idle, bots.win, bots.firstTry, bots.chaos]) {
      let two = false;
      runHeadless(bizcommSim, {
        seed: 4,
        bot: (s, rng, tick) => {
          const lane = s.sheets.filter((x) => !x.held).sort((a, b) => a.y - b.y);
          if (s.sheets.length >= 3) two = true;
          for (let i = 1; i < lane.length; i++) expect(lane[i]!.y - lane[i - 1]!.y).toBeGreaterThanOrEqual(lane[i]!.h);
          return bot(s, rng, tick);
        },
      });
      if (bot === bots.idle) expect(two).toBe(true);
    }
  });

  it('result card: at most 3 short rows', () => {
    const r = runHeadless(bizcommSim, { seed: 2, bot: bots.win }).result;
    expect((r.stats ?? []).length).toBeLessThanOrEqual(3);
    for (const row of r.stats ?? []) expect(row.label.length).toBeLessThanOrEqual(10);
  });

  it('the score counts slips and time left; quips name what cost the star', () => {
    const s = runHeadless(bizcommSim, { seed: 2, bot: bots.win }).state;
    expect(s.binned).toBe(s.totalTheirs);
    const clean = bizcommSim.result({ ...s, slips: 0, seen: 0 });
    const slipped = bizcommSim.result({ ...s, slips: 2, seen: 2, lastSlip: 'seen' });
    const wrong = bizcommSim.result({ ...s, slips: 1, wrong: 1, lastSlip: 'wrong' });
    const missed = bizcommSim.result({ ...s, slips: 1, through: 1, lastSlip: 'missed' });
    const slower = bizcommSim.result({ ...s, slips: 0, seen: 0, tick: s.tick + 5 * 60 });
    expect(slipped.score).toBeLessThan(clean.score);
    expect(slower.score).toBeLessThan(clean.score);
    expect(slipped.stats?.find((r) => r.label === 'Next star')?.value).toBe('At most 1 slip');
    expect(slipped.quip).toMatch(/Chair saw you/);
    expect(wrong.quip).toMatch(/ours/);
    expect(missed.quip).toMatch(/reached the Chair/);
    for (const r of [clean, slipped, slower, wrong, missed]) expect(r.stats?.length).toBe(3);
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
      for (const bot of [bots.win, bots.fail, bots.idle, bots.chaos, bots.firstTry, bots.careful]) {
        expect(runHeadless(bizcommSim, { seed, bot }).result.quip.split(/\s+/).length).toBeLessThanOrEqual(12);
      }
    }
  });
  it('result rows always add up to the Slips counter', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const bot of [bots.fail, bots.chaos, bots.idle, bots.win, bots.firstTry, bots.fling]) {
        const st = runHeadless(bizcommSim, { seed, bot }).state;
        expect(st.seen + st.through + st.wrong, `seed ${seed}`).toBe(st.slips);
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
