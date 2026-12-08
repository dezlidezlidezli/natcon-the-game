import { describe, expect, it } from 'vitest';
import { contractProblems, createContext, runHeadless } from '../../sim/headless';
import { createRng } from '../../sim/rng';
import { FACTION_IDS } from '../../sim/ids';
import type { Bot } from '../../sim/minigame';
import { GOAL, LAYOUT, MAX_IN_BAG, centre, liveScore, pileStats, checkinSim, isClutter, itemAt, coversOf, target, visibleItems, type CheckinInput, type CheckinState } from './sim';
import { bots } from './bots';
import { meta } from './meta';

type B = Bot<CheckinState, CheckinInput>;

describe('checkin sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(checkinSim, bots)).toEqual([]);
  });

  it('is one verb: one short sentence and one control', () => {
    expect(meta.tutorial.controls).toEqual(['drag']);
    expect(meta.tutorial.body.split(/\s+/).length).toBeLessThanOrEqual(8);
  });

  it('the win bot digs out all three and finishes well for every faction and many seeds', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 12; seed++) {
        const run = runHeadless(checkinSim, { seed, faction, bot: bots.win });
        expect(run.state.finished).toBe(true);
        expect(run.state.paid).toBe('50');
        expect(run.state.progress).toBe(GOAL);
        expect(run.state.mistakes).toBe(0);
        expect(['unanimous', 'carried']).toContain(run.result.grade);
        expect(run.result.moments).toContain('checkin:found-fifty');
        expect(run.result.moments).toContain('checkin:signed-code');
        expect(run.seconds).toBeLessThan(45);
      }
    }
  });

  it('buries the target: every dig starts with something on top of it', () => {
    for (let seed = 1; seed <= 30; seed++) {
      let checked = 0;
      runHeadless(checkinSim, {
        seed,
        bot: (s, rng, tick) => {
          if (s.reqTick === 0 && s.beat === 0 && s.phase === 'dig') {
            const t = target(s);
            expect(t).toBeDefined();
            expect(coversOf(s, t!).length).toBeGreaterThan(0);
            checked++;
          }
          return bots.win(s, rng, tick);
        },
      });
      expect(checked).toBe(3);
    }
  });

  it('keeps the bag light: at most 7 items, at most 5 clearly visible, all big', () => {
    for (let seed = 1; seed < 25; seed++) {
      runHeadless(checkinSim, {
        seed,
        bot: (s, rng, tick) => {
          const inBag = s.items.filter((i) => i.state === 'ready' || i.state === 'held');
          expect(inBag.length).toBeLessThanOrEqual(MAX_IN_BAG);
          expect(visibleItems(s).length).toBeLessThanOrEqual(5);
          for (const i of inBag) expect(Math.min(i.w, i.h)).toBeGreaterThanOrEqual(28);
          // At rest, everything lies inside the bag.
          for (const i of inBag) {
            if (i.state !== 'ready') continue;
            expect(i.x).toBeGreaterThanOrEqual(LAYOUT.bag.x);
            expect(i.x + i.w).toBeLessThanOrEqual(LAYOUT.bag.x + LAYOUT.bag.w);
            expect(i.y + i.h).toBeLessThanOrEqual(LAYOUT.bag.y + LAYOUT.bag.h);
          }
          return bots.win(s, rng, tick);
        },
      });
    }
  });

  it('every dig starts with at most 5 things, piles two deep, each at least 40% visible', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 25; seed++) {
        runHeadless(checkinSim, {
          seed,
          faction,
          bot: (s, rng, tick) => {
            if (s.reqTick === 0 && s.beat === 0 && s.phase === 'dig') {
              expect(s.items.filter((i) => i.state === 'ready').length).toBeLessThanOrEqual(MAX_IN_BAG);
              const { visible, depth } = pileStats(s.items);
              expect(depth).toBeLessThanOrEqual(2);
              for (const v of visible.values()) expect(v).toBeGreaterThanOrEqual(0.4);
            }
            return bots.win(s, rng, tick);
          },
        });
      }
    }
  });

  it('a correct hand-over is worth at least 100, however many wrong offers', () => {
    // offer the $5 again and again, then hand over the $50 once and idle out
    let hits = 0;
    const run = runHeadless(checkinSim, {
      seed: 2,
      bot: (s, rng, tick) => {
        if (s.progress > 0) return [];
        if (hits < 14) {
          const n5 = s.items.find((i) => i.kind === 'n5' && i.state === 'ready');
          if (tick % 20 === 0 && n5) {
            hits++;
            const p = centre(n5);
            const d = centre(LAYOUT.desk);
            return [{ t: 'down', ...p }, { t: 'move', x: p.x, y: (p.y + d.y) / 2 }, { t: 'move', x: p.x, y: d.y }, { t: 'up', x: p.x, y: d.y }];
          }
          return [];
        }
        return bots.win(s, rng, tick);
      },
    });
    expect(run.state.mistakes).toBeGreaterThanOrEqual(10);
    expect(run.state.progress).toBe(1);
    expect(run.result.grade).toBe('lapsed');
    expect(run.result.score).toBeGreaterThanOrEqual(100);
    expect(run.result.quip).toBe('Still in the queue. Hour five.');
  });

  it('the hand-over popup shows what the score really rose by, even after wrong offers', () => {
    // offer the $5 three times (the score goes below zero), then play well
    const popups: number[] = [];
    const ctx = createContext(2, 'unity', { onFx: (name, data) => { if (name === 'good') popups.push(Number(data?.points)); } });
    const s = checkinSim.init(ctx);
    const botRng = createRng(99);
    let tries = 0;
    for (let tick = 0; tick < 60 * 60 && !checkinSim.done(s); tick++) {
      let inputs: CheckinInput[] = [];
      const n5 = s.items.find((i) => i.kind === 'n5' && i.state === 'ready');
      if (tries < 3 && tick % 20 === 0 && n5 && s.held < 0) {
        tries++;
        const p = centre(n5);
        const d = centre(LAYOUT.desk);
        inputs = [{ t: 'down', ...p }, { t: 'move', x: p.x, y: (p.y + d.y) / 2 }, { t: 'move', x: p.x, y: d.y }, { t: 'up', x: p.x, y: d.y }];
      } else if (tries >= 3) inputs = bots.win(s, botRng, tick);
      const before = liveScore(s);
      const count = popups.length;
      checkinSim.step(s, inputs, ctx);
      if (popups.length > count) expect(popups[popups.length - 1]).toBe(liveScore(s) - before);
    }
    expect(popups.length).toBe(3);
    expect(popups[0]).toBeLessThan(150); // the floor lifted the score from below zero to 100
  });

  it('three stars need a clean, quick round; a careful first round gets one or two', () => {
    const fast = runHeadless(checkinSim, { seed: 3, bot: bots.win });
    expect(fast.result.grade).toBe('unanimous');
    // the same play, starting 15 s late (a careful first-timer)
    const careful: B = (s, rng, tick) => (tick < 15 * 60 ? [] : bots.win(s, rng, tick));
    const run = runHeadless(checkinSim, { seed: 3, bot: careful });
    expect(['carried', 'amended']).toContain(run.result.grade);
  });

  it('never names a different amount than the $50 asked for', () => {
    const run = runHeadless(checkinSim, { seed: 11, bot: bots.twenties });
    expect(JSON.stringify(run.result)).not.toMatch(/\$60|sixty/i);
  });

  it('idling lapses after the full round', () => {
    const run = runHeadless(checkinSim, { seed: 4 });
    expect(run.result.grade).toBe('lapsed');
    expect(Math.round(run.seconds)).toBe(50);
    expect(run.result.moments).toContain('checkin:late');
  });

  it('the fail bot offers wrong notes, gets them bounced, and lapses', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const run = runHeadless(checkinSim, { seed, bot: bots.fail });
      expect(run.result.grade).toBe('lapsed');
      expect(run.state.mistakes).toBe(1); // the $5
      expect(run.state.progress).toBe(0);
    }
  });

  it('wrong notes cost no time in the first ten seconds', () => {
    const run = runHeadless(checkinSim, { seed: 3, bot: bots.fail });
    expect(run.state.penaltyTicks).toBe(0);
  });

  it('three twenties finish with the joke grade and a Deposit dock', () => {
    const run = runHeadless(checkinSim, { seed: 11, bot: bots.twenties });
    expect(run.state.finished).toBe(true);
    expect(run.result.gradeLabel).toBe('No change given');
    expect(run.result.depositDocks?.some((d) => d.amount === 10)).toBe(true);
    expect(run.result.moments).toContain('checkin:three-twenties');
  });

  it('clutter dropped on the desk is refused with a word and counts as a wrong offer', () => {
    const run = runHeadless(checkinSim, {
      seed: 6,
      maxSeconds: 90,
      bot: (s, _rng, tick) => {
        if (tick !== 10) return [];
        const c = s.items.filter((i) => isClutter(i.kind)).sort((a, b) => b.z - a.z)[0]!;
        const p = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
        // released just above the tray, inside the generous drop zone
        const d = { x: LAYOUT.desk.x + LAYOUT.desk.w / 2, y: LAYOUT.desk.y - 10 };
        return [{ t: 'down', ...p }, { t: 'move', x: (p.x + d.x) / 2, y: (p.y + d.y) / 2 }, { t: 'move', ...d }, { t: 'up', ...d }];
      },
    });
    expect(run.state.mistakes).toBe(1);
    expect(run.state.flung).toBe(0);
    expect(run.state.react.kind).toBe('bad');
    expect(run.state.penaltyTicks).toBe(0); // inside the first ten seconds
    expect(run.result.stats?.find((x) => x.label === 'Wrong offers')?.value).toBe('1');
  });

  it('clutter dragged out of a side of the bag is tossed with no penalty', () => {
    const run = runHeadless(checkinSim, {
      seed: 6,
      maxSeconds: 90,
      bot: (s, _rng, tick) => {
        if (tick !== 10) return [];
        const c = s.items.filter((i) => isClutter(i.kind)).sort((a, b) => b.z - a.z)[0]!;
        const p = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
        const d = { x: 196, y: p.y };
        return [{ t: 'down', ...p }, { t: 'move', x: (p.x + d.x) / 2, y: p.y }, { t: 'move', ...d }, { t: 'up', ...d }];
      },
    });
    expect(run.state.mistakes).toBe(0);
    expect(run.state.flung).toBe(1);
  });

  it('a note released near the tray, or flicked up toward it, is an offer', () => {
    for (const flick of [false, true]) {
      const run = runHeadless(checkinSim, {
        seed: 8,
        faction: 'regional',
        maxSeconds: 90,
        bot: (s, _rng, tick) => {
          const t = target(s)!;
          if (s.progress > 0) return [];
          if (tick % 10 !== 5) return [];
          const top = itemAt(s, centre(t), 0)!;
          if (top !== t) {
            // clear each cover off the side first
            const p = centre(top);
            return [{ t: 'down', ...p }, { t: 'move', x: 100, y: p.y }, { t: 'move', x: 200, y: p.y }, { t: 'up', x: 200, y: p.y }];
          }
          const p = centre(t);
          if (flick) return [{ t: 'down', ...p }, { t: 'move', x: p.x, y: p.y - 8 }, { t: 'move', x: p.x + 2, y: p.y - 20 }, { t: 'up', x: p.x + 2, y: p.y - 22 }];
          // a sloppy release: right of the tray and just below its edge
          const d = { x: LAYOUT.desk.x + LAYOUT.desk.w + 10, y: LAYOUT.desk.y + LAYOUT.desk.h + 4 };
          return [{ t: 'down', ...p }, { t: 'move', x: (p.x + d.x) / 2, y: (p.y + d.y) / 2 }, { t: 'move', ...d }, { t: 'up', ...d }];
        },
      });
      expect([flick, run.state.progress, run.state.mistakes]).toEqual([flick, 1, 0]);
    }
  });

  it('names what really covered the fifty in the result line', () => {
    let seen = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const run = runHeadless(checkinSim, { seed, bot: bots.win });
      const q = run.result.quip ?? '';
      if (/under the/.test(q)) {
        seen++;
        if (run.state.fiftyUnder !== 'policy') expect(q).not.toMatch(/Policy Book/);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('three twenties are a joke, not progress points', () => {
    const run = runHeadless(checkinSim, { seed: 11, bot: bots.twenties });
    const win = runHeadless(checkinSim, { seed: 11, bot: bots.win });
    expect(run.result.score).toBeLessThanOrEqual(win.result.score - 150);
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(checkinSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(75, 0);
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(checkinSim, { seed, bot: bots.chaos });
      expect(run.result.score).toBeGreaterThanOrEqual(0);
    }
  });

  it('only emits moments it declares, and every declared moment is reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `checkin:${k}`);
    const seen = new Set<string>();
    for (const bot of Object.values(bots)) {
      for (let seed = 1; seed < 20; seed++) {
        for (const m of runHeadless(checkinSim, { seed, bot }).result.moments ?? []) {
          expect(declared).toContain(m);
          seen.add(m);
        }
      }
    }
    expect([...seen].sort()).toEqual([...declared].sort());
  });

  it('never mentions the cut drink gag (owner ruling)', () => {
    const run = runHeadless(checkinSim, { seed: 1, bot: bots.win });
    expect(JSON.stringify([meta, run.result])).not.toMatch(new RegExp(['ora', 'nge|\\bo', 'j\\b'].join(''), 'i'));
  });

  it('grades span all four outcomes', () => {
    const grades = new Set<string>();
    for (const bot of [bots.win, bots.twenties, bots.fail]) grades.add(runHeadless(checkinSim, { seed: 1, bot }).result.grade);
    // A dawdler: waits, offers the wrong notes, then digs properly.
    const slow: B = (s, rng, tick) => (tick < 12 * 60 ? (s.mistakes < 1 ? bots.fail(s, rng, tick) : []) : bots.win(s, rng, tick));
    grades.add(runHeadless(checkinSim, { seed: 1, bot: slow }).result.grade);
    const slower: B = (s, rng, tick) => (tick < 22 * 60 ? (s.mistakes < 1 ? bots.fail(s, rng, tick) : []) : bots.win(s, rng, tick));
    grades.add(runHeadless(checkinSim, { seed: 1, bot: slower }).result.grade);
    expect([...grades].sort()).toEqual(['amended', 'carried', 'lapsed', 'unanimous']);
  });
});
