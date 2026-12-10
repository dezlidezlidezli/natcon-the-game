import { describe, expect, it } from 'vitest';
import { contractProblems, createContext, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { STAGE_H, STAGE_W, STEP_HZ } from '../../sim/minigame';
import { createRng } from '../../sim/rng';
import {
  DROP_FALL_SECONDS, DROP_TICKS, LAYOUT, ROOMS, SPOTS_BY_ROOM, SWAPS_BY_ROOM, coverBounds, coverPos, dropDelayTicks, keytowelSim,
  matePos, mateBounds, needed, passesOver, slotCentre, slotOf,
  type KeytowelState,
} from './sim';
import { bots, makeTracker } from './bots';
import * as THREE from 'three';
import { computeFrame } from '../../view/frame';
import { HOP_METRES, coverScreenBox, fitRoomCamera } from './camera';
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
        // distinct covers in rooms 1-3, one look-alike pair in room 4, two pairs + one in room 5
        const kinds = new Set(s.spots.map((p) => p.cover)).size;
        expect(kinds).toBe(s.room < 3 ? s.spots.length : s.room === 3 ? 4 : 3);
        if (s.room === 4) {
          const counts = [...new Set(s.spots.map((p) => p.cover))].map((c) => s.spots.filter((p) => p.cover === c).length).sort();
          expect(counts).toEqual([1, 2, 2]);
        }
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

  it('room 1 shove moves the key or towel; rooms 1-3 never key against towel; shoves never overlap', () => {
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
          // never along a row over a third cover
          expect(passesOver(w.a, w.b, s.spots.map((p) => p.slot))).toBe(false);
          // never two shoves at once: a rest between each
          const prev = s.swaps[i - 1];
          if (prev) expect(w.start).toBeGreaterThanOrEqual(prev.start + prev.dur + Math.round(0.15 * STEP_HZ));
        });
        if (s.room === ROOMS - 1) expect(s.spots.some((p) => p.item === 'pillow')).toBe(true);
        // 0.8 s in room 1 down to 0.6 s in room 5
        for (const w of s.swaps) expect(w.dur / STEP_HZ).toBeCloseTo([0.8, 0.75, 0.7, 0.65, 0.6][s.room]!, 1);
        expect(s.swaps.length).toBe([1, 2, 3, 3, 4][s.room]);
        // the key and towel covers land last, a beat after the others
        const delay = (it: string): number => dropDelayTicks(s, s.spots.find((p) => p.item === it)!);
        const others = Math.max(...s.spots.filter((p) => p.item !== 'key' && p.item !== 'towel').map((p) => dropDelayTicks(s, p)));
        expect(Math.min(delay('key'), delay('towel'))).toBeGreaterThanOrEqual(others + Math.round(0.2 * STEP_HZ));
        expect(Math.max(delay('key'), delay('towel')) / STEP_HZ + 0.3).toBeLessThanOrEqual(1.0);
      });
    }
  });

  it('a still beat of at least 0.5 s after the last cover lands (and the roommate stops) before the first shove', () => {
    for (let seed = 1; seed <= 30; seed++) {
      walk(seed, bots.win, (s) => {
        if (s.phase !== 'drop' || s.phaseTick !== 1) return;
        const landed = Math.max(...s.spots.map((p) => dropDelayTicks(s, p))) + Math.round(DROP_FALL_SECONDS * STEP_HZ);
        expect(landed).toBeLessThanOrEqual(DROP_TICKS);
        // the roommate has left through the door before the covers have all landed
        let mateGone = 0;
        for (let t = DROP_TICKS; t >= 0 && matePos({ phase: 'drop', phaseTick: t }) === null; t--) mateGone = t;
        expect(mateGone).toBeGreaterThan(0);
        const firstShove = DROP_TICKS + s.swaps[0]!.start;
        expect(firstShove - Math.max(landed, mateGone)).toBeGreaterThanOrEqual(0.5 * STEP_HZ);
      });
    }
  });

  it('the roommate never stands over a cover during the shuffle (they have left; on the way out, never over a cover)', () => {
    const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a): boolean =>
      a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (let seed = 1; seed <= 20; seed++) {
      walk(seed, bots.win, (s) => {
        if (s.phase === 'swap') expect(matePos(s)).toBeNull();
        // on the way out (covers landed and still), the roommate stays clear of every cover
        const m = matePos(s);
        if (s.phase === 'drop' && m && m.y <= LAYOUT.mateThrow.y)
          for (const sp of s.spots) expect(overlap(mateBounds(m), coverBounds(coverPos(s, sp)))).toBe(false);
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

  it('a human tracker (follows each shove with p 0.9/0.9/0.9/0.85/0.8) averages at least 2 stars', () => {
    const stars = { unanimous: 3, carried: 2, amended: 1, lapsed: 0 } as const;
    let sum = 0;
    const n = 60;
    for (let seed = 1; seed <= n; seed++) {
      const run = runHeadless(keytowelSim, { seed, bot: makeTracker() });
      expect(run.result.grade).not.toBe('lapsed');
      sum += stars[run.result.grade];
    }
    expect(sum / n).toBeGreaterThanOrEqual(2);
    expect(sum / n).toBeLessThanOrEqual(2.7);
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

  it('guessing gets at most 1 star on most seeds and averages at most 1.2', () => {
    const stars = { unanimous: 3, carried: 2, amended: 1, lapsed: 0 } as const;
    let low = 0;
    let sum = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = runHeadless(keytowelSim, { seed, bot: bots.guess }).result.grade;
      if (g === 'amended' || g === 'lapsed') low++;
      sum += stars[g];
    }
    expect(low).toBeGreaterThanOrEqual(32);
    expect(sum / 40).toBeLessThanOrEqual(1.2);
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

  it('result rows are Rooms done, Wrong spots and Next star; the deposit is one line (the card\'s own)', () => {
    const run = runHeadless(keytowelSim, { seed: 4, bot: (s, rng, tick) => (s.roomsDone >= 2 ? [] : bots.win(s, rng, tick)) });
    expect(run.result.grade).toBe('lapsed');
    expect(run.result.quip).toMatch(/^The bus left.*\. 2 of 5 rooms done\.$/);
    expect(run.result.stats?.map((r) => r.label)).toEqual(['Rooms done', 'Wrong spots', 'Next star']);
    expect(run.result.stats?.[2]?.value).toBe('Finish all 5 rooms');
    expect(run.result.depositDocks?.reduce((n, d) => n + d.amount, 0)).toBe(10);
    const fail = runHeadless(keytowelSim, { seed: 3, bot: bots.fail });
    expect(fail.result.stats?.some((r) => /deposit/i.test(r.label))).toBe(false);
    expect(fail.result.quip).toBe('The bus left without your towel. 0 of 5 rooms done.');
    expect(fail.result.depositDocks?.reduce((n, d) => n + d.amount, 0)).toBe(35);
    const win = runHeadless(keytowelSim, { seed: 3, bot: bots.win }).result;
    expect(win.grade).toBe('unanimous');
    expect(win.stats).toHaveLength(2);
  });

  it('room 5 has one warm and one cool look-alike pair, never doona with laundry', () => {
    for (let seed = 1; seed <= 30; seed++) {
      walk(seed, bots.win, (s) => {
        if (s.room !== 4 || s.phase !== 'look' || s.phaseTick !== 0) return;
        const twins = [...new Set(s.spots.filter((p) => p.variant === 1).map((p) => p.cover))].sort();
        expect(twins).toHaveLength(2);
        expect(twins.some((c) => c === 'pizza' || c === 'laundry')).toBe(true);
        expect(twins.some((c) => c === 'doona' || c === 'bags')).toBe(true);
        expect(twins).not.toEqual(['doona', 'laundry']);
      });
    }
  });

  it('win quips fit the outcome: no "spare" line on a close finish, no "clean" line after wrong covers', () => {
    for (let seed = 1; seed <= 40; seed++) {
      for (const bot of [bots.win, bots.careful, makeTracker()]) {
        const run = runHeadless(keytowelSim, { seed, bot });
        if (!run.state.allDone) continue;
        const q = run.result.quip;
        if (run.state.wasted > 0) expect(q).not.toMatch(/Not one wrong/);
        if (run.state.wasted < 2) expect(q).not.toMatch(/A few wrong|Most of them/);
        if (/early/.test(q)) expect(run.result.score).toBeGreaterThan(0);
      }
    }
  });

  it('covers never overlap at rest, and never leave the room or the screen, at 390 and 320 wide (200 seeds)', () => {
    const frames = [computeFrame(390, 844, 3, { top: 47, right: 0, bottom: 34, left: 0 }), computeFrame(320, 568, 2, { top: 20, right: 0, bottom: 0, left: 0 })];
    const cams = frames.map((f) => {
      const c = new THREE.PerspectiveCamera(40, 1, 0.5, 120);
      fitRoomCamera(c, f);
      return c;
    });
    const hit = (a: { x0: number; y0: number; x1: number; y1: number }, b: typeof a): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    const rooms = new Set<number>();
    let restChecks = 0;
    let swapChecks = 0;
    for (let seed = 1; seed <= 200; seed++) {
      walk(seed, bots.win, (s) => {
        const rest = (s.phase === 'drop' && s.phaseTick === DROP_TICKS - 1) || (s.phase === 'fetch' && s.phaseTick === 1);
        const moving = s.phase === 'swap';
        if (!rest && !moving) return;
        rooms.add(s.room);
        frames.forEach((f, i) => {
          const cam = cams[i]!;
          const boxes = s.spots.map((sp) => {
            const p = coverPos(s, sp);
            return { b: coverScreenBox(cam, f, sp.cover, p, p.hop * HOP_METRES), sp };
          });
          for (const { b } of boxes) {
            // inside the room (the stage is the room between its side walls) and on screen
            expect(b.x0).toBeGreaterThanOrEqual(0);
            expect(b.x1).toBeLessThanOrEqual(STAGE_W);
            expect(b.y0).toBeGreaterThanOrEqual(36);
            expect(b.y1).toBeLessThanOrEqual(STAGE_H);
            expect((f.stage.x + b.x0) * f.ui.css).toBeGreaterThanOrEqual(0);
            expect((f.stage.x + b.x1) * f.ui.css).toBeLessThanOrEqual(f.cssW);
          }
          if (rest) {
            restChecks++;
            for (let a = 0; a < boxes.length; a++) for (let c = a + 1; c < boxes.length; c++) expect(hit(boxes[a]!.b, boxes[c]!.b), `seed ${seed} room ${s.room}`).toBe(false);
          } else swapChecks++;
        });
      });
    }
    expect(rooms.size).toBe(ROOMS);
    expect(restChecks).toBeGreaterThan(200 * ROOMS * 2 * 2 - 1);
    expect(swapChecks).toBeGreaterThan(1000);
  });

  it('a shoved pair passes side by side and one hops over: never one merged shape', () => {
    for (let seed = 1; seed <= 60; seed++) {
      walk(seed, bots.win, (s) => {
        if (s.phase !== 'swap') return;
        const moving = s.spots.map((sp) => ({ sp, p: coverPos(s, sp) })).filter((m) => m.p.moving > 0.3 && m.p.moving < 0.7);
        if (moving.length !== 2) return;
        const [a, b] = moving as [(typeof moving)[0], (typeof moving)[0]];
        expect(Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y)).toBeGreaterThan(20);
        expect(Math.max(a.p.hop, b.p.hop)).toBeGreaterThan(0.8);
        expect(Math.min(a.p.hop, b.p.hop)).toBe(0);
      });
    }
  });

  it('look-alike twins are told apart by variant', () => {
    for (let seed = 1; seed <= 30; seed++) {
      walk(seed, bots.win, (s) => {
        if (s.phase !== 'look' || s.phaseTick !== 1) return;
        for (const c of new Set(s.spots.map((p) => p.cover))) {
          const same = s.spots.filter((p) => p.cover === c);
          expect(new Set(same.map((p) => p.variant)).size).toBe(same.length);
        }
      });
    }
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
