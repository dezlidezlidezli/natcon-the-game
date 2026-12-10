import { describe, expect, it } from 'vitest';
import { contractProblems, createContext, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { STEP_HZ, STAGE_W } from '../../sim/minigame';
import { createRng } from '../../sim/rng';
import { CHAPTERS, POLICY_MOTIONS } from '../../data/content/minigames';
import { textWidth, wrapText } from '../../view/render/font';
import {
  CONTESTED_TITLES, DESK_SLOTS, FIRST_SEND, LAYOUT, ROUND_SECONDS, SENDBACK_SECONDS, SHEET_W, TABS, TITLES, WAVES,
  bestMove, cleanPile, contestedSingle, enblocSim, makeWave, starsFor, type EnblocInput, type EnblocState,
} from './sim';
import { bots } from './bots';
import { meta } from './meta';

const words = (s: string): number => s.trim().split(/\s+/).length;
const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);
const starsOf = (bot: (typeof bots)[keyof typeof bots], seed: number, faction: (typeof FACTION_IDS)[number] = 'unity') => {
  const r = runHeadless(enblocSim, { seed, faction, bot });
  return { stars: starsFor(r.state), run: r };
};

describe('enbloc sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(enblocSim, bots)).toEqual([]);
  });

  it('is deterministic for a seed and bot', () => {
    for (const bot of [bots.win, bots.careful, bots.random]) {
      const a = runHeadless(enblocSim, { seed: 77, faction: 'left', bot });
      const b = runHeadless(enblocSim, { seed: 77, faction: 'left', bot });
      expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
      expect(a.fx).toEqual(b.fx);
    }
  });

  it('builds the waves as specified: gentle first, then contested, then four tabs and a duplicate', () => {
    for (const seed of SEEDS) {
      const s = enblocSim.init(createContext(seed, 'unity'));
      const rng = createRng(seed * 7);
      for (let w = 0; w < WAVES.length; w++) {
        const sheets = makeWave(s, rng, w);
        const tabs = new Set(sheets.filter((x) => !x.contested).map((x) => x.tab));
        const contested = sheets.filter((x) => x.contested);
        const dups = sheets.filter((x) => x.dup);
        expect(sheets.length).toBeLessThanOrEqual(8);
        if (w === 0) {
          expect(tabs.size).toBe(2);
          expect(contested.length).toBe(0);
          expect(dups.length).toBe(0);
        }
        if (w === 1) expect(contested.length).toBe(1);
        if (w === 2) {
          expect(tabs.size).toBe(4);
          expect(contested.length).toBe(1);
          expect(dups.length).toBe(2);
          expect(dups[0]!.title).toBe(dups[1]!.title);
          expect(dups[0]!.tab).toBe(dups[1]!.tab);
        }
        // no sheet is both contested and part of a bundle the wave needs (or a duplicate)
        for (const c of contested) {
          expect(c.dup).toBeNull();
          expect(CONTESTED_TITLES).toContain(c.title);
        }
      }
    }
  });

  it('every wave is solvable: the planner clears the round with no send-backs', () => {
    for (const faction of FACTION_IDS) {
      for (const seed of SEEDS) {
        const { stars, run } = starsOf(bots.win, seed, faction);
        expect(run.state.cleared).toBe(true);
        expect(run.state.sendbacks).toBe(0);
        expect(run.state.debated).toBe(2);
        expect(run.state.merges).toBe(1);
        expect(stars).toBe(3);
        expect(run.result.grade).toBe('unanimous');
        for (const m of ['enbloc:moved-en-bloc', 'enbloc:whole-chapter', 'enbloc:merged-duplicate']) expect(run.result.moments).toContain(m);
      }
    }
  });

  it('a careful human (2-3 s an action, 1 in 10 wrong) earns 1-2 stars', () => {
    const counts = [0, 0, 0, 0];
    for (const seed of SEEDS) for (const faction of ['unity', 'left'] as const) counts[starsOf(bots.careful, seed, faction).stars]!++;
    expect(counts[0]).toBe(0);
    expect(counts[3]).toBe(0);
    expect(counts[1]! + counts[2]!).toBe(SEEDS.length * 2);
  });

  it('random play earns 0-1 stars', () => {
    for (const seed of SEEDS) expect(starsOf(bots.random, seed).stars).toBeLessThanOrEqual(1);
  });

  it('lapses only when time runs out before the minimum', () => {
    for (const seed of SEEDS.slice(0, 6)) {
      for (const bot of [bots.idle, bots.fail]) {
        const { stars, run } = starsOf(bot, seed);
        expect(run.state.cleared).toBe(false);
        expect(stars).toBe(0);
        expect(run.result.grade).toBe('lapsed');
        expect(run.result.quip.includes('✗')).toBe(false);
      }
    }
  });

  it('round length: idle 60 s, extra time 90 s, a clean round ends early, never over the clock', () => {
    expect(runHeadless(enblocSim, { seed: 4 }).seconds).toBeCloseTo(ROUND_SECONDS, 1);
    expect(runHeadless(enblocSim, { seed: 5, extraTime: true }).seconds).toBeCloseTo(ROUND_SECONDS * 1.5, 0);
    for (const seed of SEEDS) {
      const win = runHeadless(enblocSim, { seed, bot: bots.win }).seconds;
      expect(win).toBeGreaterThan(10);
      expect(win).toBeLessThan(30);
      for (const bot of [bots.careful, bots.random, bots.chaos]) expect(runHeadless(enblocSim, { seed, bot }).seconds).toBeLessThanOrEqual(ROUND_SECONDS + 0.1);
    }
  });

  it('a send-back costs time and keeps the right sheets together', () => {
    // bundle two different colours in wave 1, then send them to the Chair
    const ctx = createContext(3, 'unity');
    const s = enblocSim.init(ctx);
    for (let i = 0; i < 40; i++) enblocSim.step(s, [], ctx);
    const a = s.piles[0]!;
    const b = s.piles.find((p) => p.sheets[0]!.tab !== a.sheets[0]!.tab)!;
    const drag = (from: { x: number; y: number }, to: { x: number; y: number }): void => {
      const ins: EnblocInput[] = [{ t: 'down', ...from }, { t: 'move', ...to }, { t: 'up', ...to }];
      enblocSim.step(s, ins, ctx);
    };
    const c = (r: { x: number; y: number; w: number; h: number }) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    drag(c(LAYOUT.slots[a.slot]!), c(LAYOUT.slots[b.slot]!));
    expect(s.piles.length).toBe(3);
    const mixed = s.piles.find((p) => p.sheets.length === 2)!;
    expect(cleanPile(mixed)).toBe(false);
    const before = enblocSim.hud(s).timeLeft as number;
    drag(c(LAYOUT.slots[mixed.slot]!), c(LAYOUT.chair));
    expect(s.sendbacks).toBe(1);
    expect(s.passed).toBe(0);
    expect(before - (enblocSim.hud(s).timeLeft as number)).toBeCloseTo(SENDBACK_SECONDS + 1 / STEP_HZ, 2);
    expect(s.piles.length).toBe(4);
    expect(s.piles.every(cleanPile)).toBe(true);
    expect(enblocSim.result(s).stats).toEqual([{ label: 'Motions passed', value: '0' }, { label: 'Sent back', value: '1' }]);
  });

  it('is soft-lock free: every state with sheets on the desk has a useful move', () => {
    for (const bot of [bots.careful, bots.random, bots.chaos]) {
      for (const seed of SEEDS.slice(0, 8)) {
        const ctx = createContext(seed, 'unity');
        const s: EnblocState = enblocSim.init(ctx);
        const rng = createRng(seed + 1);
        let tick = 0;
        while (!enblocSim.done(s)) {
          if (s.piles.length > 0 && s.held < 0) {
            const m = bestMove(s);
            // waiting is only allowed while the next sheet is still coming down to a free place
            if (!m) expect(s.stack.length > 0 && s.piles.length < DESK_SLOTS).toBe(true);
            else if (m.to.kind === 'debate') expect(contestedSingle(s.piles.find((q) => q.id === m.from)!)).toBe(true);
          }
          // an empty desk is only ever a short pause before the next wave (or the end)
          if (s.piles.length === 0 && s.stack.length === 0 && tick > 0) expect(s.nextWaveTick >= 0 || s.cleared || s.held >= 0).toBe(true);
          enblocSim.step(s, bot(s, rng, tick), ctx);
          tick++;
        }
      }
    }
  });

  it('caps what can pile up: desk places, stack size, sheets per wave', () => {
    for (const bot of [bots.careful, bots.random, bots.chaos, bots.fail]) {
      for (const seed of SEEDS.slice(0, 8)) {
        const ctx = createContext(seed, 'left');
        const s = enblocSim.init(ctx);
        const rng = createRng(seed + 1);
        let tick = 0;
        while (!enblocSim.done(s)) {
          expect(s.piles.length).toBeLessThanOrEqual(DESK_SLOTS);
          expect(new Set(s.piles.map((p) => p.slot)).size).toBe(s.piles.length);
          const sheets = s.stack.length + s.piles.reduce((n, p) => n + p.sheets.length, 0);
          expect(sheets).toBeLessThanOrEqual(8);
          enblocSim.step(s, bot(s, rng, tick), ctx);
          tick++;
        }
      }
    }
  });

  it('only emits declared moments; copy fits the rules', () => {
    const declared = Object.keys(meta.moments).map((k) => `enbloc:${k}`);
    for (const bot of Object.values(bots)) {
      for (const m of runHeadless(enblocSim, { seed: 9, bot }).result.moments ?? []) expect(declared).toContain(m);
    }
    expect(words(meta.tutorial.body)).toBeLessThanOrEqual(8);
    for (const line of [...WAVES.map((w) => w.line), FIRST_SEND]) expect(textWidth(line), line).toBeLessThanOrEqual(STAGE_W - 12);
  });

  it('sheet titles are conference business: short, fit the sheet, never a policy motion or chapter', () => {
    const policy = new Set<string>(POLICY_MOTIONS.flatMap((m) => [m.short.toLowerCase(), m.title.toLowerCase()]));
    const chapters = CHAPTERS.filter((c) => c.id !== 'procedural').map((c) => c.name.toLowerCase());
    for (const t of [...TITLES.flat(), ...CONTESTED_TITLES]) {
      expect(words(t), t).toBeLessThanOrEqual(3);
      expect(policy.has(t.toLowerCase()), t).toBe(false);
      for (const c of chapters) expect(t.toLowerCase().includes(c), t).toBe(false);
      expect(/orange juice|stolen|lunch thief/i.test(t), t).toBe(false);
      const lines = wrapText(t, SHEET_W - 6);
      expect(lines.length, t).toBeLessThanOrEqual(3);
      for (const l of lines) expect(textWidth(l), t).toBeLessThanOrEqual(SHEET_W - 6);
    }
    for (const tab of TABS) expect(textWidth(tab)).toBeLessThanOrEqual(SHEET_W - 6);
    expect(textWidth('CONTESTED')).toBeLessThanOrEqual(SHEET_W - 2);
  });

  it('drag targets are at least 44 css px at 390 wide (22 stage px at 2x)', () => {
    for (const r of [...LAYOUT.slots, LAYOUT.chair, LAYOUT.debate]) {
      expect(r.w).toBeGreaterThanOrEqual(22);
      expect(r.h).toBeGreaterThanOrEqual(22);
    }
  });
});
