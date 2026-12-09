import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { COG_MOTION_POOL } from '../../data/content/minigames';
import { COG_MOTIONS, GOAL, GRADE_COGS, LAYOUT, cogSim, signText, wanted } from './sim';
import { createContext } from '../../sim/headless';
import { createRng } from '../../sim/rng';
import { bots } from './bots';
import { meta } from './meta';

describe('cog sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(cogSim, bots)).toEqual([]);
  });

  it('is deterministic for a seed and a bot', () => {
    const a = runHeadless(cogSim, { seed: 77, faction: 'salt', bot: bots.chaos });
    const b = runHeadless(cogSim, { seed: 77, faction: 'salt', bot: bots.chaos });
    expect(JSON.stringify(a.result)).toBe(JSON.stringify(b.result));
    expect(a.fx).toEqual(b.fx);
  });

  it('idling lapses at the 45 s backstop with no score', () => {
    const run = runHeadless(cogSim, { seed: 4, bot: bots.idle });
    expect(run.result.grade).toBe('lapsed');
    expect(run.result.score).toBe(0);
    expect(run.seconds).toBeCloseTo(45, 0);
  });

  it('the win bot reaches carried or better on many seeds and every faction', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const faction = FACTION_IDS[seed % FACTION_IDS.length]!;
      const run = runHeadless(cogSim, { seed, faction, bot: bots.win });
      expect(['carried', 'unanimous'], `seed ${seed}: ${run.result.score}`).toContain(run.result.grade);
      expect(run.state.cogs).toBe(GOAL);
      expect(run.result.moments).toContain('cog:signed-cog');
      // The round ends on the goal, not the clock: short, finishable (guide 0a rule 9).
      expect(run.seconds, `seed ${seed}`).toBeLessThan(35);
    }
  });

  it('a quick clean round is unanimous, and the round has at most 12 correct drags', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const run = runHeadless(cogSim, { seed, bot: bots.win });
      expect(run.result.grade).toBe('unanimous');
      expect(run.state.correct).toBeLessThanOrEqual(12);
    }
  });

  it('a sign never changes its want until it is ticked or the cog is signed', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const bot of [bots.win, bots.fail, bots.chaos]) {
        const ctx = createContext(seed, FACTION_IDS[seed % FACTION_IDS.length]!);
        const s = cogSim.init(ctx);
        const rng = createRng(seed);
        let tick = 0;
        let prev = s.seats.map((st) => ({ ...st }));
        let cogs = s.cogs;
        let phase = s.phase;
        while (!cogSim.done(s)) {
          cogSim.step(s, bot(s, rng, tick++), ctx);
          // a new cog only begins when the previous one was signed (signing -> play)
          const reseated = phase === 'signing' && s.phase === 'play';
          if (!reseated) prev.forEach((p, i) => { if (!p.filled) expect(s.seats[i]!.motion, `seed ${seed} t${tick}`).toBe(p.motion); });
          if (reseated) expect(s.cogs).toBe(cogs);
          prev = s.seats.map((st) => ({ ...st }));
          cogs = s.cogs;
          phase = s.phase;
        }
      }
    }
  });

  it('the fail bot ends, lapsed, with wrong sheets counted', () => {
    const run = runHeadless(cogSim, { seed: 3, bot: bots.fail });
    expect(run.result.grade).toBe('lapsed');
    expect(run.state.wrong).toBeGreaterThan(0);
    expect(run.seconds).toBeCloseTo(45, 0);
  });

  it('extra time stretches the clock by half', () => {
    expect(runHeadless(cogSim, { seed: 5, extraTime: true }).seconds).toBeCloseTo(67.5, 0);
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(cogSim, { seed, bot: bots.chaos });
      expect(Number.isInteger(run.result.score)).toBe(true);
      expect(run.result.score).toBeGreaterThanOrEqual(0);
    }
  });

  it('emits only declared moments, and all of them are reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `cog:${k}`);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      for (const bot of [bots.win, bots.fail, bots.chaos]) {
        for (const m of runHeadless(cogSim, { seed, bot }).result.moments ?? []) {
          expect(declared).toContain(m);
          seen.add(m);
        }
      }
    }
    expect([...seen].sort()).toEqual([...declared].sort());
  });

  it('grades span all four outcomes', () => {
    const grades = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      for (const bot of [bots.win, bots.fail, bots.idle, bots.chaos]) grades.add(runHeadless(cogSim, { seed, bot }).result.grade);
    }
    // A clumsy-but-trying player: every third drag is right.
    let n = 0;
    const clumsy: typeof bots.win = (s, rng, tick) => {
      if (tick % 40 !== 0) return [];
      n++;
      return n % 3 === 0 ? bots.win(s, rng, 0) : bots.fail(s, rng, 0);
    };
    grades.add(runHeadless(cogSim, { seed: 9, bot: clumsy }).result.grade);
    // A slow player: one right sheet every 7 s signs two cogs before the backstop.
    const slow: typeof bots.win = (s, rng, tick) => (tick % 420 === 419 ? bots.win(s, rng, 0) : []);
    grades.add(runHeadless(cogSim, { seed: 9, bot: slow }).result.grade);
    expect([...grades].sort()).toEqual(['amended', 'carried', 'lapsed', 'unanimous']);
  });

  it('shows only procedural motions, never orange juice, and quips stay short', () => {
    const ids = new Set<string>(COG_MOTION_POOL.map((m) => m.id));
    expect(COG_MOTIONS.length).toBeGreaterThanOrEqual(10);
    for (const m of COG_MOTIONS) {
      expect(ids.has(m.id)).toBe(true);
      expect(m.short.toLowerCase()).not.toMatch(/orange|juice/);
    }
    for (let seed = 1; seed <= 20; seed++) {
      for (const bot of [bots.win, bots.fail, bots.idle]) {
        const r = runHeadless(cogSim, { seed, bot }).result;
        expect(r.quip.split(/\s+/).length).toBeLessThanOrEqual(12);
        expect(r.quip.toLowerCase()).not.toMatch(/orange|juice/);
      }
    }
  });

  it('a wanted sheet is never missing for more than about 1 s, and each motion keeps one colour', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const ctx = createContext(seed, 'unity');
      const s = cogSim.init(ctx);
      let gap = 0;
      const colours = new Map<number, number>();
      while (!cogSim.done(s)) {
        cogSim.step(s, [], ctx);
        if (s.phase !== 'play' || s.phaseTick < 30) { gap = 0; continue; }
        gap = s.tray.some((sh) => sh !== null && wanted(s, sh)) ? 0 : gap + 1;
        expect(gap).toBeLessThanOrEqual(60);
        for (const sh of s.tray) if (sh) {
          expect(colours.get(sh.motion) ?? sh.colour).toBe(sh.colour);
          colours.set(sh.motion, sh.colour);
        }
      }
    }
  });

  it('a passing grade needs at least 2 cogs', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(cogSim, { seed, bot: bots.chaos });
      if (run.state.cogs < GRADE_COGS[0]) expect(run.result.grade).toBe('lapsed');
      else expect(run.result.grade).not.toBe('lapsed');
    }
  });

  it('deals the wanted sheet to a random slot, not simply first or next', () => {
    const perSlot = [0, 0, 0];
    let deals = 0;
    let wantedDeals = 0;
    for (let seed = 1; deals < 300 || seed <= 5; seed++) {
      const ctx = createContext(seed, 'unity', {
        onFx: (name, data) => {
          if (name !== 'copier' || !data) return;
          deals++;
          if (data.wanted) {
            wantedDeals++;
            perSlot[Number(data.slot)]!++;
          }
        },
      });
      const s = cogSim.init(ctx);
      const rng = createRng(seed + 1);
      let tick = 0;
      while (!cogSim.done(s)) cogSim.step(s, bots.win(s, rng, tick++), ctx);
    }
    expect(deals).toBeGreaterThanOrEqual(300);
    for (const n of perSlot) {
      expect(n / wantedDeals).toBeGreaterThanOrEqual(0.25);
      expect(n / wantedDeals).toBeLessThanOrEqual(0.42);
    }
    expect(wantedDeals / deals).toBeLessThan(0.6);
  });

  it('keeps three sheets in the tray with one or two wanted', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const ctx = createContext(seed, 'left');
      const s = cogSim.init(ctx);
      const rng = createRng(seed + 1);
      let tick = 0;
      while (!cogSim.done(s)) {
        cogSim.step(s, bots.win(s, rng, tick++), ctx);
        if (s.phase !== 'play') continue;
        const n = s.tray.filter((sh) => sh !== null && wanted(s, sh)).length;
        expect(n).toBeLessThanOrEqual(s.cogs === 0 ? 2 : 1);
        if (s.tray.every((sh) => sh !== null)) expect(n).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('on every cog, each visible sign is a current want, and its matching sheet is accepted and ticks it', () => {
    const cog = { x: LAYOUT.cog.x, y: LAYOUT.cog.y };
    const text = (m: number): string => (COG_MOTIONS[m] as { short: string }).short;
    for (let seed = 1; seed <= 20; seed++) {
      const ctx = createContext(seed, FACTION_IDS[seed % FACTION_IDS.length]!);
      const s = cogSim.init(ctx);
      const perCog = [0, 0, 0];
      let tick = 0;
      while (!cogSim.done(s)) {
        let inputs: Parameters<typeof cogSim.step>[1] = [];
        if (s.phase === 'play') {
          // what the player reads: the sign words (the view draws signText) and the sheet words
          for (let i = 0; i < 3; i++) {
            const st = s.seats[i]!;
            if (st.filled) continue;
            expect(signText(s, i), `seed ${seed}`).toBe(text(st.motion));
          }
          if (tick % 45 === 0) {
            const i = [0, 1, 2].find((k) => !s.seats[k]!.filled && s.tray.some((sh) => sh && text(sh.motion) === signText(s, k)));
            if (i !== undefined) {
              const slot = s.tray.findIndex((sh) => sh && text(sh.motion) === signText(s, i));
              const r = LAYOUT.tray[slot]!;
              const before = { correct: s.correct, wrong: s.wrong, cogs: s.cogs };
              const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
              cogSim.step(s, [{ t: 'down', ...c }, { t: 'move', ...cog }, { t: 'up', ...cog }], ctx);
              tick++;
              expect(s.wrong, `seed ${seed}`).toBe(before.wrong);
              expect(s.correct, `seed ${seed}`).toBe(before.correct + 1);
              expect(s.cogs > before.cogs || s.seats[i]!.filled, `seed ${seed}`).toBe(true);
              perCog[before.cogs]!++;
              continue;
            }
          }
        }
        cogSim.step(s, inputs, ctx);
        inputs = [];
        tick++;
      }
      expect(s.cogs, `seed ${seed}`).toBe(GOAL);
      expect(perCog, `seed ${seed}`).toEqual([3, 3, 3]);
    }
  });
});
