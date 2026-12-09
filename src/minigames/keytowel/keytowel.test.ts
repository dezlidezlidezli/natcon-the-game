import { describe, expect, it } from 'vitest';
import { contractProblems, createContext, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { STAGE_H, STAGE_W, STEP_HZ } from '../../sim/minigame';
import { createRng } from '../../sim/rng';
import {
  LAYOUT, ROOMS, SPOTS_BY_ROOM, SWAPS_BY_ROOM, coverPos, keytowelSim, needed, slotCentre, slotOf,
  type KeytowelState,
} from './sim';
import { bots } from './bots';
import { meta } from './meta';

const words = (s: string): number => s.trim().split(/\s+/).length;
type BotFn = (s: Readonly<KeytowelState>, rng: ReturnType<typeof createRng>, tick: number) => { t: 'tap'; x: number; y: number }[];

/** Step a round by hand, calling `each` after every step. */
function walk(seed: number, bot: BotFn | undefined, each: (s: KeytowelState, prev: KeytowelState) => void): KeytowelState {
  const ctx = createContext(seed, 'unity');
  const rng = createRng(seed + 1);
  const s = keytowelSim.init(ctx);
  let tick = 0;
  while (!keytowelSim.done(s) && tick < 200 * STEP_HZ) {
    const prev = structuredClone(s);
    keytowelSim.step(s, bot ? bot(s, rng, tick) : [], ctx);
    each(s, prev);
    tick++;
  }
  return s;
}

describe('keytowel sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(keytowelSim, bots)).toEqual([]);
  });

  it('is deterministic for a seed and bot', () => {
    for (const bot of [bots.careful, bots.guess, bots.chaos]) {
      const a = runHeadless(keytowelSim, { seed: 77, bot });
      const b = runHeadless(keytowelSim, { seed: 77, bot });
      expect(JSON.stringify(a.result)).toBe(JSON.stringify(b.result));
      expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    }
  });

  it('items always sit under distinct spots; rooms ramp in spots and shoves', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const seen = new Set<number>();
      walk(seed, bots.win, (s, prev) => {
        if (s.phase === prev.phase && s.swapsDone === prev.swapsDone && s.room === prev.room) return;
        const slots = s.spots.map((p) => p.slot);
        expect(new Set(slots).size).toBe(slots.length);
        expect(s.spots.filter((p) => p.item === 'key')).toHaveLength(1);
        expect(s.spots.filter((p) => p.item === 'towel')).toHaveLength(1);
        expect(s.spots).toHaveLength(SPOTS_BY_ROOM[s.room] as number);
        expect(s.swaps).toHaveLength(SWAPS_BY_ROOM[s.room] as number);
        // identical covers from room 3, all different before
        const kinds = new Set(s.spots.map((p) => p.cover)).size;
        expect(kinds).toBe(s.room < 2 ? s.spots.length : 1);
        seen.add(s.room);
      });
      expect(seen.size).toBe(ROOMS);
    }
  });

  it('item positions follow every shove, smoothly, and the cover lands where the sim says', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let tracked: Record<string, number> = {};
      walk(seed, bots.win, (s, prev) => {
        if (s.phase === 'drop' && s.phaseTick === 1) tracked = { key: slotOf(s, 'key'), towel: slotOf(s, 'towel') };
        if (s.phase === 'swap' && prev.phase === 'swap' && s.swapsDone > prev.swapsDone) {
          for (let i = prev.swapsDone; i < s.swapsDone; i++) {
            const w = s.swaps[i]!;
            for (const k of Object.keys(tracked)) tracked[k] = tracked[k] === w.a ? w.b : tracked[k] === w.b ? w.a : tracked[k]!;
          }
        }
        if (s.phase === 'fetch' && s.phaseTick === 1) {
          expect(slotOf(s, 'key')).toBe(tracked.key);
          expect(slotOf(s, 'towel')).toBe(tracked.towel);
        }
        // the drawn cover never jumps: at most a few px a step, and it ends on the slot the sim names
        if (s.phase === 'swap' && prev.phase === 'swap') {
          for (const sp of s.spots) {
            const was = prev.spots.find((p) => p.item === sp.item)!;
            const a = coverPos(prev, was);
            const b = coverPos(s, sp);
            expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(9);
          }
        }
        if (s.phase === 'fetch' && s.phaseTick === 1) for (const sp of s.spots) expect(coverPos(s, sp)).toMatchObject(slotCentre(sp.slot));
      });
    }
  });

  it('room 1 shove moves the key or towel; rooms 1-3 never shove key against towel; room 5 overlaps two', () => {
    for (let seed = 1; seed <= 40; seed++) {
      walk(seed, bots.win, (s) => {
        if (s.phase !== 'drop' || s.phaseTick !== 1) return;
        let key = slotOf(s, 'key');
        let towel = slotOf(s, 'towel');
        s.swaps.forEach((w, i) => {
          const has = (x: number): boolean => x === w.a || x === w.b;
          if (s.room === 0) expect(has(key) || has(towel)).toBe(true);
          if (s.room <= 2) expect(has(key) && has(towel)).toBe(false);
          key = key === w.a ? w.b : key === w.b ? w.a : key;
          towel = towel === w.a ? w.b : towel === w.b ? w.a : towel;
          if (s.room === ROOMS - 1 && i === 1) expect(w.start).toBe(s.swaps[0]!.start);
        });
        if (s.room === ROOMS - 1) expect(s.spots.some((p) => p.item === 'pillow')).toBe(true);
        // slowest ~0.7 s, fastest ~0.4 s
        for (const w of s.swaps) {
          expect(w.dur / STEP_HZ).toBeGreaterThanOrEqual(0.39);
          expect(w.dur / STEP_HZ).toBeLessThanOrEqual(0.71);
        }
      });
    }
  });

  it('perfect tracking gets 3 stars on every seed and faction', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 30; seed++) {
        const run = runHeadless(keytowelSim, { seed, faction, bot: bots.win });
        expect(run.state.roomsDone).toBe(ROOMS);
        expect(run.result.grade).toBe('unanimous');
        expect(run.result.moments).toContain('keytowel:both-returned');
        expect(run.result.depositDocks ?? []).toEqual([]);
      }
    }
  });

  it('a careful first-timer finishes in 40-65 s with mostly 1-2 stars', () => {
    const grades: Record<string, number> = {};
    for (let seed = 1; seed <= 40; seed++) {
      const run = runHeadless(keytowelSim, { seed, bot: bots.careful });
      grades[run.result.grade] = (grades[run.result.grade] ?? 0) + 1;
      expect(run.seconds).toBeGreaterThanOrEqual(40);
      expect(run.seconds).toBeLessThanOrEqual(65);
    }
    expect((grades.carried ?? 0) + (grades.amended ?? 0)).toBeGreaterThanOrEqual(28);
    expect(grades.lapsed ?? 0).toBeLessThanOrEqual(4);
  });

  it('guessing gets at most 1 star on most seeds', () => {
    let low = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = runHeadless(keytowelSim, { seed, bot: bots.guess }).result.grade;
      if (g === 'amended' || g === 'lapsed') low++;
    }
    expect(low).toBeGreaterThanOrEqual(32);
  });

  it('soft-lock free: every fetch state has a closed cover hiding something you need', () => {
    for (let seed = 1; seed <= 6; seed++) {
      for (const bot of [bots.guess, bots.careful, bots.chaos, undefined]) {
        walk(seed, bot, (s) => {
          if (s.phase !== 'fetch') return;
          const want = needed(s);
          expect(want.length).toBeGreaterThan(0);
          for (const w of want) expect(s.spots.find((p) => p.item === w)!.open).toBe(false);
        });
      }
    }
  });

  it('idling lapses on the bus horn', () => {
    for (const seed of [1, 5, 9]) {
      const run = runHeadless(keytowelSim, { seed, bot: bots.idle });
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.moments).toContain('keytowel:bus-horn');
      expect(run.result.quip).toBe('The bus left. 0 of 5 rooms done.');
      expect(run.result.gradeLabel).toBeUndefined();
    }
  });

  it('key without towel at the horn: no-towel moment and Deposit docks', () => {
    const run = runHeadless(keytowelSim, { seed: 3, bot: bots.fail });
    expect(run.result.grade).toBe('lapsed');
    expect(run.result.moments).toContain('keytowel:no-towel');
    expect(run.result.depositDocks?.some((d) => d.amount === 25)).toBe(true);
  });

  it('result rows are Rooms done and Wrong spots', () => {
    const run = runHeadless(keytowelSim, { seed: 4, bot: (s, rng, tick) => (s.roomsDone >= 2 ? [] : bots.win(s, rng, tick)) });
    expect(run.result.grade).toBe('lapsed');
    expect(run.result.quip).toBe('The bus left. 2 of 5 rooms done.');
    expect(run.result.stats?.map((r) => r.label)).toEqual(['Rooms done', 'Wrong spots']);
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(keytowelSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeGreaterThan(89);
    expect(run.seconds).toBeLessThan(92);
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(keytowelSim, { seed, bot: bots.chaos });
      expect(run.result.score).toBeGreaterThanOrEqual(0);
    }
  });

  it('only emits moments it declares, and every moment is reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `keytowel:${k}`);
    const seen = new Set<string>();
    for (const bot of [bots.win, bots.careful, bots.fail, bots.idle, bots.chaos]) {
      for (const m of runHeadless(keytowelSim, { seed: 9, bot }).result.moments ?? []) {
        expect(declared).toContain(m);
        seen.add(m);
      }
    }
    expect([...seen].sort()).toEqual([...declared].sort());
  });

  it('copy stays short', () => {
    for (let seed = 1; seed <= 12; seed++) {
      for (const bot of [bots.win, bots.fail, bots.idle]) expect(words(runHeadless(keytowelSim, { seed, bot }).result.quip)).toBeLessThanOrEqual(12);
    }
    expect(words(meta.tutorial.body)).toBeLessThanOrEqual(10);
  });

  it('layout: slots are big, apart and on the stage', () => {
    const rects = LAYOUT.slots;
    for (const r of rects) {
      expect(r.w).toBeGreaterThanOrEqual(28);
      expect(r.h).toBeGreaterThanOrEqual(28);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(STAGE_W);
      expect(r.y + r.h).toBeLessThanOrEqual(STAGE_H);
    }
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!;
        const b = rects[j]!;
        expect(a.x + a.w + 6 <= b.x || b.x + b.w + 6 <= a.x || a.y + a.h + 6 <= b.y || b.y + b.h + 6 <= a.y).toBe(true);
      }
    }
  });
});
