import { describe, expect, it } from 'vitest';
import { contractProblems, createContext, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { STAGE_H, STAGE_W, STEP_HZ } from '../../sim/minigame';
import { createRng } from '../../sim/rng';
import {
  LAYOUT, ROOMS, SPOTS_BY_ROOM, SWAPS_BY_ROOM, coverPos, dropDelayTicks, keytowelSim, needed, slotCentre, slotOf,
  type KeytowelState,
} from './sim';
import { bots, makeTracker } from './bots';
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
        // distinct covers in rooms 1-3, two look-alike pairs in room 4, all alike in room 5
        const kinds = new Set(s.spots.map((p) => p.cover)).size;
        expect(kinds).toBe(s.room < 3 ? s.spots.length : s.room === 3 ? 3 : 1);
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

  it('room 1 shove moves the key or towel; rooms 1-3 never key against towel; one overlap, in room 5 only', () => {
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
          // no overlaps except one pair in room 5; otherwise a rest between shoves
          const prev = s.swaps[i - 1];
          if (prev) {
            if (s.room === ROOMS - 1 && i === 1) expect(w.start).toBe(prev.start);
            else expect(w.start).toBeGreaterThanOrEqual(prev.start + prev.dur + Math.round(0.15 * STEP_HZ));
          }
        });
        if (s.room === ROOMS - 1) expect(s.spots.some((p) => p.item === 'pillow')).toBe(true);
        // 0.8 s in room 1 down to 0.6 s in room 5
        for (const w of s.swaps) expect(w.dur / STEP_HZ).toBeCloseTo([0.8, 0.75, 0.7, 0.65, 0.6][s.room]!, 1);
        // the key and towel covers land last, a beat after the others
        const delay = (it: string): number => dropDelayTicks(s, s.spots.find((p) => p.item === it)!);
        const others = Math.max(...s.spots.filter((p) => p.item !== 'key' && p.item !== 'towel').map((p) => dropDelayTicks(s, p)));
        expect(Math.min(delay('key'), delay('towel'))).toBeGreaterThanOrEqual(others + Math.round(0.2 * STEP_HZ));
        expect(Math.max(delay('key'), delay('towel')) / STEP_HZ + 0.3).toBeLessThanOrEqual(1.0);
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

  it('a careful first-timer finishes in 40-60 s with mostly 1-2 stars', () => {
    const grades: Record<string, number> = {};
    for (let seed = 1; seed <= 40; seed++) {
      const run = runHeadless(keytowelSim, { seed, bot: bots.careful });
      grades[run.result.grade] = (grades[run.result.grade] ?? 0) + 1;
      expect(run.seconds).toBeGreaterThanOrEqual(40);
      expect(run.seconds).toBeLessThanOrEqual(60);
    }
    expect((grades.carried ?? 0) + (grades.amended ?? 0)).toBeGreaterThanOrEqual(28);
    expect(grades.lapsed ?? 0).toBeLessThanOrEqual(4);
  });

  it('a human tracker (follows each shove with p 0.9/0.9/0.9/0.8/0.7) averages about 2 stars', () => {
    const stars = { unanimous: 3, carried: 2, amended: 1, lapsed: 0 } as const;
    let sum = 0;
    const n = 60;
    for (let seed = 1; seed <= n; seed++) {
      const run = runHeadless(keytowelSim, { seed, bot: makeTracker() });
      expect(run.result.grade).not.toBe('lapsed');
      sum += stars[run.result.grade];
    }
    expect(sum / n).toBeGreaterThanOrEqual(1.6);
    expect(sum / n).toBeLessThanOrEqual(2.5);
  });

  it('a slow finisher with 6 wrong spots gets 1 star inside the clock, not a lapse', () => {
    let done = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let wrongLeft = 6;
      const bot: BotFn = (s, rng) => {
        if (s.phase !== 'fetch' || s.phaseTick < 66 || s.phaseTick % 66 !== 0) return [];
        const wrong = s.spots.filter((p) => !p.open && p.item !== 'key' && p.item !== 'towel');
        if (wrongLeft > 0 && wrong.length) {
          wrongLeft--;
          const r = LAYOUT.slots[rng.pick(wrong).slot]!;
          return [{ t: 'tap', x: r.x + r.w / 2, y: r.y + r.h / 2 }];
        }
        const r = LAYOUT.slots[slotOf(s, needed(s)[0]!)]!;
        return [{ t: 'tap', x: r.x + r.w / 2, y: r.y + r.h / 2 }];
      };
      const run = runHeadless(keytowelSim, { seed, bot });
      expect(run.state.wasted).toBe(6);
      expect(run.result.grade).toBe('amended');
      done++;
    }
    expect(done).toBe(20);
  });

  it('taps while the covers move only say wait: no penalty, no reveal', () => {
    const fx: string[] = [];
    const ctx = createContext(5, 'unity', { onFx: (n) => fx.push(n) });
    const s = keytowelSim.init(ctx);
    while (s.phase !== 'swap') keytowelSim.step(s, [], ctx);
    const c = slotCentre(s.spots[0]!.slot);
    keytowelSim.step(s, [{ t: 'tap', x: c.x, y: c.y }], ctx);
    expect(fx).toContain('wait');
    expect(s.penaltyTicks).toBe(0);
    expect(s.spots.every((p) => !p.open)).toBe(true);
  });

  it('a wrong cover stays open, and tapping it again costs nothing', () => {
    const ctx = createContext(6, 'unity');
    const s = keytowelSim.init(ctx);
    while (s.phase !== 'fetch') keytowelSim.step(s, [], ctx);
    const w = s.spots.find((p) => p.item !== 'key' && p.item !== 'towel')!;
    const c = slotCentre(w.slot);
    keytowelSim.step(s, [{ t: 'tap', x: c.x, y: c.y }], ctx);
    const pen = s.penaltyTicks;
    expect(pen).toBe(STEP_HZ);
    keytowelSim.step(s, [{ t: 'tap', x: c.x, y: c.y }], ctx);
    expect(w.open).toBe(true);
    expect(s.penaltyTicks).toBe(pen);
    expect(s.wasted).toBe(1);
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
    expect(run.seconds).toBeGreaterThan(75 * 1.5 - 1);
    expect(run.seconds).toBeLessThan(75 * 1.5 + 2);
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
    expect(words(meta.tutorial.body)).toBeLessThanOrEqual(12);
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
