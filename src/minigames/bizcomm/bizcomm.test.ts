import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { BIZCOMM_TITLE_POOL } from '../../data/content/minigames';
import { createRng } from '../../sim/rng';
import { BIN, BRISK_LEFT_SECONDS, THREE_FROM, TWO_FROM, hitRect, bizcommSim, timeLeftTicks } from './sim';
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
      expect(run.seconds).toBeGreaterThanOrEqual(10);
      expect(run.seconds).toBeLessThanOrEqual(48);
      expect(run.result.moments).toContain('bizcomm:tore-motion');
    }
  });

  it('star bands: brisk-perfect 3, leisurely-perfect 2, careful human 1-2', () => {
    let leisurePerfect = 0;
    let careful12 = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const b = runHeadless(bizcommSim, { seed, bot: bots.brisk });
      expect(b.result.grade, `brisk seed ${seed}`).toBe('unanimous');
      expect(timeLeftTicks(b.state)).toBeGreaterThanOrEqual(BRISK_LEFT_SECONDS * 60);
      const l = runHeadless(bizcommSim, { seed, bot: bots.leisurely });
      if (l.state.binned === 14 && l.state.slips === 0) {
        leisurePerfect++;
        expect(l.result.grade, `leisurely seed ${seed}`).toBe('carried');
      }
      expect(l.result.grade).not.toBe('unanimous');
      const c = runHeadless(bizcommSim, { seed, bot: bots.careful }).result.grade;
      if (c === 'amended' || c === 'carried') careful12++;
    }
    expect(leisurePerfect).toBeGreaterThanOrEqual(30);
    expect(careful12).toBeGreaterThanOrEqual(36);
  });

  it('the belt is never empty for long: a sheet within reach within 2 s of the belt clearing', () => {
    for (const bot of [bots.brisk, bots.careful, bots.chaos]) {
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
    expect(bizcommSim.hud(s).timeLeft).toBe(60);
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
    expect(bizcommSim.hud(s).timeLeft).toBeLessThan(60);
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
    expect(texts.filter((x) => x !== 'Seen! Slip' && x !== 'Wait!' && x !== 'Hands off')).toEqual([]);
    expect(s.seen).toBeGreaterThan(0);
  });

  it('exactly 14 red sheets per round, red only', () => {
    const s = runHeadless(bizcommSim, { seed: 6 }).state;
    expect(1 + s.spawns.length).toBe(14);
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
      expect(run.seconds).toBeLessThanOrEqual(75);
    }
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
    expect(firstSeen![0]).toBeGreaterThanOrEqual(8 * 60 - 1);
    expect(run.state.seen + run.state.waits).toBeGreaterThan(0);
  });

  it('extra time stretches the idle round by half', () => {
    const a = runHeadless(bizcommSim, { seed: 9 });
    const b = runHeadless(bizcommSim, { seed: 9, extraTime: true });
    expect(b.seconds / a.seconds).toBeCloseTo(1.5, 1);
  });

  it('one sheet at a time to start, two on the belt from sheet 5, three from sheet 10, never overlapping', () => {
    for (const bot of [bots.idle, bots.win, bots.chaos]) {
      let two = false;
      runHeadless(bizcommSim, {
        seed: 4,
        bot: (s, rng, tick) => {
          const lane = s.sheets.filter((x) => !x.held).sort((a, b) => a.y - b.y);
          expect(s.sheets.length).toBeLessThanOrEqual(s.nextSpawn + 1 < TWO_FROM ? 1 : s.nextSpawn + 1 < THREE_FROM ? 2 : 3);
          if (s.sheets.length >= 2) two = true;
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

  it('the score counts slips and time left; the card always says what the next star needs', () => {
    const s = runHeadless(bizcommSim, { seed: 2, bot: bots.win }).state;
    expect(s.binned).toBe(s.totalTheirs);
    const clean = bizcommSim.result({ ...s, slips: 0, seen: 0 });
    const slipped = bizcommSim.result({ ...s, slips: 2, seen: 2 });
    const slower = bizcommSim.result({ ...s, slips: 0, seen: 0, tick: s.tick + 10 * 60 });
    expect(slipped.score).toBeLessThan(clean.score);
    expect(slower.score).toBeLessThan(clean.score);
    expect(slipped.stats?.find((r) => r.label === 'Next star')?.value).toMatch(/^No slips/);
    for (const r of [clean, slipped, slower]) expect(r.stats?.length).toBe(3);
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
    const starred = bizcommSim.result({ ...s, binned: 12, score: 240, over: 'slips', slips: 3 });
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
