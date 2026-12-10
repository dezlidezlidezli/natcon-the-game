import { describe, expect, it } from 'vitest';
import { contractProblems, createContext, runHeadless } from '../../sim/headless';
import { createRng } from '../../sim/rng';
import { FACTION_IDS } from '../../sim/ids';
import type { Bot } from '../../sim/minigame';
import { BEAT_TICKS, PENALTY_SECONDS, ROUND_SECONDS, SET_ASIDE_TICKS, TABLE, setAsidePos, COVERS, GOAL, LATE_FROM, LAYOUT, MAX_IN_BAG, MAX_IN_DEEP_BAG, THREE_STAR_LEFT, centre, featureRect, timeLeftTicks, liveScore, pileStats, checkinSim, isClutter, itemAt, coversOf, target, visibleItems, type CheckinInput, type CheckinState } from './sim';
import { bots, makeCareful } from './bots';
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

  it('the win bot digs out all six and finishes well for every faction and many seeds', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 12; seed++) {
        const run = runHeadless(checkinSim, { seed, faction, bot: bots.win });
        expect(run.state.finished).toBe(true);
        expect(run.state.paid).toBe('50');
        expect(run.state.progress).toBe(GOAL);
        expect(run.state.mistakes).toBe(0);
        expect(run.result.grade).toBe('unanimous');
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
            expect(coversOf(s, t!).length).toBeGreaterThanOrEqual(COVERS[s.reqIdx]!);
            checked++;
          }
          return bots.win(s, rng, tick);
        },
      });
      expect(checked).toBe(GOAL);
    }
  });

  it('keeps the bag light: at most 7 items, at most 5 clearly visible, all big', () => {
    for (let seed = 1; seed < 25; seed++) {
      runHeadless(checkinSim, {
        seed,
        bot: (s, rng, tick) => {
          const inBag = s.items.filter((i) => i.state === 'ready' || i.state === 'held');
          expect(inBag.length).toBeLessThanOrEqual(s.reqIdx === 0 ? MAX_IN_BAG : MAX_IN_DEEP_BAG);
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

  it('the first (tutorial) bag has at most 5 things, piles two deep, each at least 40% visible', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 25; seed++) {
        runHeadless(checkinSim, {
          seed,
          faction,
          bot: (s, rng, tick) => {
            if (s.reqTick === 0 && s.beat === 0 && s.phase === 'dig' && s.reqIdx === 0) {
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

  it('six different asks, the $50 first, none repeated; later bags bury deeper with look-alikes', () => {
    const lookAlikes: Record<string, string[]> = { fifty: ['n5g', 'n5'], code: ['code-blank'], ticket: ['tix25'], id: ['sleeve', 'buspass'], pass: ['id', 'sleeve'], five: ['n50'] };
    for (let seed = 1; seed <= 40; seed++) {
      runHeadless(checkinSim, {
        seed,
        bot: (s, rng, tick) => {
          if (tick === 0) {
            expect(s.requests.length).toBe(GOAL);
            expect(s.requests[0]).toBe('fifty');
            // play-test: the signed Code came up twice in one round; no ask repeats now
            expect(new Set(s.requests).size).toBe(GOAL);
          }
          if (s.reqTick === 0 && s.beat === 0 && s.phase === 'dig' && s.reqIdx >= LATE_FROM) {
            const req = s.requests[s.reqIdx]!;
            const kinds = s.items.map((i) => i.kind);
            expect(kinds.some((k) => lookAlikes[req]!.includes(k))).toBe(true);
            // a decoy is buried too, so the player has to compare
            const notes = s.items.filter((i) => !isClutter(i.kind));
            expect(notes.filter((n) => coversOf(s, n).length > 0).length).toBeGreaterThanOrEqual(2);
          }
          return bots.win(s, rng, tick);
        },
      });
    }
  });

  it('pile depth does not predict the target (digging the deepest pile is no better than chance)', () => {
    let bags = 0;
    let hits = 0;
    let chance = 0;
    for (let seed = 1; bags < 200; seed++) {
      runHeadless(checkinSim, {
        seed,
        bot: (s, rng, tick) => {
          if (s.reqTick === 0 && s.beat === 0 && s.phase === 'dig' && s.reqIdx >= 1) {
            // a pile = the things lying over a note's middle
            const pileOf = (n: { x: number; y: number; w: number; h: number; z: number }): number =>
              s.items.filter((c) => c.z > n.z && isClutter(c.kind) && c.state === 'ready' && c.x <= n.x + n.w / 2 && c.x + c.w >= n.x + n.w / 2 && c.y <= n.y + n.h / 2 && c.y + c.h >= n.y + n.h / 2).length;
            const notes = s.items.filter((i) => !isClutter(i.kind) && pileOf(i) > 0);
            expect(notes.length).toBeGreaterThanOrEqual(2);
            expect(notes).toContain(target(s));
            const depth = notes.map(pileOf);
            for (const d of depth) expect(d).toBeGreaterThanOrEqual(1);
            expect(Math.max(...depth) - Math.min(...depth)).toBeLessThanOrEqual(1);
            const max = Math.max(...depth);
            const deepest = notes.filter((_, i) => depth[i] === max);
            // a player who digs a random one of the deepest piles
            if (deepest.some((n) => n === target(s))) hits += 1 / deepest.length;
            chance += 1 / notes.length;
            bags++;
          }
          return bots.win(s, rng, tick);
        },
      });
    }
    expect(Math.abs(hits - chance) / bags).toBeLessThanOrEqual(0.12);
  });

  it('the telling mark of every note and card is fully hidden or fully in view in later bags', () => {
    const inside = (a: { x: number; y: number; w: number; h: number }, b: typeof a): boolean =>
      a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;
    const touch = (a: { x: number; y: number; w: number; h: number }, b: typeof a): boolean =>
      a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 25; seed++) {
        runHeadless(checkinSim, {
          seed,
          faction,
          bot: (s, rng, tick) => {
            if (s.reqTick === 0 && s.beat === 0 && s.phase === 'dig' && s.reqIdx > 0) {
              expect(visibleItems(s).length).toBeLessThanOrEqual(5);
              for (const n of s.items.filter((i) => !isClutter(i.kind))) {
                const f = featureRect(n);
                for (const c of s.items) if (c.z > n.z && touch(c, f)) expect(inside(c, f)).toBe(true);
              }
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
        if (hits < 8) {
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
    expect(run.state.mistakes).toBeGreaterThanOrEqual(6);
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
    expect(popups.length).toBe(GOAL);
    expect(popups[0]).toBeLessThan(150); // the floor lifted the score from below zero to 100
  });

  it('the clock binds: a human-paced first-timer gets one or two stars, a clean fast round three', () => {
    let oneTwo = 0;
    let three = 0;
    for (let seed = 1; seed <= 40; seed++) {
      expect(runHeadless(checkinSim, { seed, bot: bots.win }).result.grade).toBe('unanimous');
      const run = runHeadless(checkinSim, { seed, bot: makeCareful() });
      const g = run.result.grade;
      if (g === 'carried' || g === 'amended') oneTwo++;
      if (g === 'unanimous') {
        three++;
        expect(run.state.progress).toBe(GOAL);
        expect(run.state.mistakes).toBe(0);
        expect(timeLeftTicks(run.state)).toBeGreaterThanOrEqual(THREE_STAR_LEFT * 60);
      }
    }
    expect(oneTwo).toBeGreaterThanOrEqual(32);
    expect(three).toBeLessThanOrEqual(4);
  });

  it('stars: 3 = all six, no wrong offer, 6 s left; 2 = all six; 1 = four or more', () => {
    expect(ROUND_SECONDS).toBe(42);
    expect(runHeadless(checkinSim, { seed: 4, bot: bots.sleeve }).result.grade).toBe('carried');
    const four: B = (s, rng, tick) => (s.progress >= 4 ? [] : bots.win(s, rng, tick));
    const r4 = runHeadless(checkinSim, { seed: 4, bot: four });
    expect([r4.state.progress, r4.result.grade]).toEqual([4, 'amended']);
    const three: B = (s, rng, tick) => (s.progress >= 3 ? [] : bots.win(s, rng, tick));
    expect(runHeadless(checkinSim, { seed: 4, bot: three }).result.grade).toBe('lapsed');
  });

  it('the round ends the moment the sixth thing is accepted (no closing hand-back)', () => {
    let lastProgressTick = -1;
    const run = runHeadless(checkinSim, {
      seed: 6,
      bot: (s, rng, tick) => {
        if (s.progress < GOAL) lastProgressTick = tick;
        return bots.win(s, rng, tick);
      },
    });
    expect(run.state.finished).toBe(true);
    expect(run.state.tick - (lastProgressTick + 1)).toBeLessThanOrEqual(1);
  });

  it('moving clutter scores nothing; set-aside things stay on the table, clear of the bar', () => {
    const run = runHeadless(checkinSim, { seed: 3, bot: bots.win });
    expect(run.state.flung).toBeGreaterThan(0);
    const offers = run.state.progress;
    expect(run.state.points).toBe(offers * 150);
    for (let seed = 1; seed <= 15; seed++) {
      const r = runHeadless(checkinSim, { seed, bot: bots.chaos });
      for (const it of r.state.items.filter((i) => i.state === 'flung')) {
        for (let age = 0; age <= SET_ASIDE_TICKS; age++) {
          const p = setAsidePos(it, age);
          expect(p.x).toBeGreaterThanOrEqual(TABLE.x);
          expect(p.y).toBeGreaterThanOrEqual(TABLE.y);
          expect(p.x + it.w).toBeLessThanOrEqual(TABLE.x + TABLE.w);
          expect(p.y + it.h).toBeLessThanOrEqual(TABLE.y + TABLE.h);
        }
      }
    }
    // the table starts below the instruction bar
    expect(TABLE.y).toBeGreaterThanOrEqual(LAYOUT.banner.y + LAYOUT.banner.h);
  });

  it('hand-back beats are short and the next bag takes input as soon as it appears', () => {
    let opened = -1;
    let pressed = -1;
    runHeadless(checkinSim, {
      seed: 5,
      bot: (s, rng, tick) => {
        if (s.reqIdx === 1 && opened < 0 && s.beat === 0) opened = tick;
        if (opened >= 0 && pressed < 0) {
          const p = centre(itemAt(s, centre(target(s)!), 0)!);
          pressed = tick;
          return [{ t: 'down', ...p }];
        }
        return opened < 0 ? bots.win(s, rng, tick) : [];
      },
      maxSeconds: 90,
    });
    expect(pressed).toBe(opened);
    expect(BEAT_TICKS).toBeLessThanOrEqual(36);
  });

  it('never names a different amount than the $50 asked for', () => {
    const run = runHeadless(checkinSim, { seed: 11, bot: bots.twenties });
    expect(JSON.stringify(run.result)).not.toMatch(/\$60|sixty/i);
  });

  it('idling lapses after the full round', () => {
    const run = runHeadless(checkinSim, { seed: 4 });
    expect(run.result.grade).toBe('lapsed');
    expect(Math.round(run.seconds)).toBe(ROUND_SECONDS + 10); // the clock waits 10 s for a first touch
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

  it('every wrong offer costs the same time, and the clock shows exactly that cost', () => {
    // play-test: one wrong drop was free and silent, another showed -3s; now each is the same
    const pens: number[] = [];
    const ctx = createContext(3, 'unity', { onFx: (n, d) => { if (n === 'bad') pens.push(Number(d?.penalty)); } });
    const s = checkinSim.init(ctx);
    const rng = createRng(4);
    for (let tick = 0; !checkinSim.done(s); tick++) {
      checkinSim.step(s, bots.fail(s, rng, tick), ctx);
      if (s.penaltyTick === s.tick - 1) expect(checkinSim.hud(s).status).toBe(`-${PENALTY_SECONDS} s`);
    }
    expect(s.mistakes).toBeGreaterThan(0);
    expect(pens).toEqual(Array(s.mistakes).fill(PENALTY_SECONDS));
    expect(s.penaltyTicks).toBe(s.mistakes * PENALTY_SECONDS * 60);
    expect(s.msg.length).toBeGreaterThan(0);
  });

  it('three twenties finish with the joke grade and a Deposit dock', () => {
    const run = runHeadless(checkinSim, { seed: 11, bot: bots.twenties });
    expect(run.state.finished).toBe(true);
    expect(run.result.gradeLabel).toBe('No change given');
    expect(run.result.depositDocks?.some((d) => d.amount === 10)).toBe(true);
    expect(run.result.moments).toContain('checkin:three-twenties');
  });

  it('clutter put down on the table round the desk is just set aside, costing nothing', () => {
    const run = runHeadless(checkinSim, {
      seed: 6,
      maxSeconds: 90,
      bot: (s, _rng, tick) => {
        if (tick !== 10) return [];
        const c = s.items.filter((i) => isClutter(i.kind)).sort((a, b) => b.z - a.z)[0]!;
        const p = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
        const d = { x: LAYOUT.desk.x + LAYOUT.desk.w / 2, y: LAYOUT.desk.y - 10 };
        return [{ t: 'down', ...p }, { t: 'move', x: (p.x + d.x) / 2, y: (p.y + d.y) / 2 }, { t: 'move', ...d }, { t: 'up', ...d }];
      },
    });
    expect(run.state.mistakes).toBe(0);
    expect(run.state.flung).toBe(1);
    expect(run.state.penaltyTicks).toBe(0);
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
        faction: 'grassroots',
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
    expect(run.state.points).toBeLessThanOrEqual(win.state.points - 150);
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(checkinSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(ROUND_SECONDS * 1.5 + 10, 0);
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
    grades.add(runHeadless(checkinSim, { seed: 1, bot: bots.sleeve }).result.grade);
    // A careful first-timer, and a dawdler who starts digging 36 s in (runs out at 3-4 of 6).
    grades.add(runHeadless(checkinSim, { seed: 1, bot: makeCareful() }).result.grade);
    const slower: B = (s, rng, tick) => (tick < 36 * 60 ? [] : bots.win(s, rng, tick));
    const late = runHeadless(checkinSim, { seed: 1, bot: slower });
    expect(late.state.finished).toBe(false);
    grades.add(late.result.grade);
    expect([...grades].sort()).toEqual(['amended', 'carried', 'lapsed', 'unanimous']);
  });
});
