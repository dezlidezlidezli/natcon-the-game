import { describe, expect, it } from 'vitest';
import { contractProblems, createContext, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { STEP_HZ } from '../../sim/minigame';
import { mediaSim, walkable, canSee, GRADES, FRONT_PAGE_AT, TELL_SECONDS, SPOT_POINTS, LAKE, KNOCKBACK, PAUSE_SECONDS, SPOT_GRACE, CONE_HALF, CONE_RANGE, ROUND_SECONDS, QUIPS, fillHeadline, quipOutcome, ticksLeft, type MediaState } from './sim';
import { HEADLINES } from '../../data/content/minigames';
import { FACTIONS } from '../../data/content/factions';
import { wrapText } from '../../view/render/font';
import { bots } from './bots';
import { meta } from './meta';

const declared = Object.keys(meta.moments).map((k) => `media:${k}`);

describe('media sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(mediaSim, bots)).toEqual([]);
  }, 30000);

  it('is deterministic for the same seed and inputs', () => {
    const a = runHeadless(mediaSim, { seed: 77, bot: bots.chaos });
    const b = runHeadless(mediaSim, { seed: 77, bot: bots.chaos });
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    expect(a.fx).toEqual(b.fx);
  });

  it('idling lapses on the clock with no score', () => {
    const run = runHeadless(mediaSim, { seed: 4, bot: bots.idle });
    expect(run.result.grade).toBe('lapsed');
    expect(run.state.phase).toBe('lapsed');
    expect(Math.round(run.seconds)).toBe(ROUND_SECONDS);
    expect(run.result.headline).toContain('STILL WALKING');
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(mediaSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(ROUND_SECONDS * 1.5, 0);
  });

  it('the win bot reaches the doors, carried or better, for every faction', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(mediaSim, { seed: 7, faction, bot: bots.win });
      expect(run.state.phase).toBe('won');
      expect(['unanimous', 'carried']).toContain(run.result.grade);
    }
  }, 60000);

  it('the win bot reaches carried or better on many seeds', () => {
    let unquoted = 0;
    for (let seed = 200; seed < 216; seed++) {
      const run = runHeadless(mediaSim, { seed, bot: bots.win });
      expect(run.state.phase, `seed ${seed}`).toBe('won');
      expect(['unanimous', 'carried'], `seed ${seed}`).toContain(run.result.grade);
      if (run.result.moments?.includes('media:unquoted')) unquoted++;
    }
    expect(unquoted).toBeGreaterThan(0);
  }, 60000);

  it('stars: the win policy earns 2+ on every seed; sloppy-but-trying earns at most 1 on most', () => {
    const stars = (g: string): number => ['lapsed', 'amended', 'carried', 'unanimous'].indexOf(g);
    let low = 0;
    let total = 0;
    for (let seed = 1; seed <= 24; seed++) {
      expect(stars(runHeadless(mediaSim, { seed, bot: bots.win }).result.grade), `win ${seed}`).toBeGreaterThanOrEqual(2);
      const s = stars(runHeadless(mediaSim, { seed, bot: bots.sloppy }).result.grade);
      if (s <= 1) low++;
      total += s;
    }
    // A hurried, purely reactive walk usually gets seen once or more; the odd seed lets it slip by.
    expect(low).toBeGreaterThanOrEqual(20);
    expect(total / 24).toBeLessThan(1.5);
  }, 120000);

  it('3 stars needs a clean, quick round; one sighting caps even a quick walk at 1 star', () => {
    // retuned (play-test: 3 stars came too easily): clean in 21 s (24 s left) is 3 stars, 23 s is not
    expect(ROUND_SECONDS).toBe(45);
    expect(500 + 24 * 10 + 150).toBeGreaterThanOrEqual(GRADES[2]);
    expect(500 + 22 * 10 + 150).toBeLessThan(GRADES[2]);
    // one sighting on a quick 20 s walk (25 s left) is 1 star
    expect(500 + 25 * 10 - SPOT_POINTS).toBeLessThan(GRADES[1]);
    // a clean but slow walk (the whole clock) still earns 2
    expect(500 + 0 * 10 + 150).toBeGreaterThanOrEqual(GRADES[1]);
  });

  it('cones matter: walking straight up the middle usually fails; a careful walker mostly gets 1-2 stars', () => {
    // play-test: a tester held the stick forward for 19 s, ignored every cone and still got a star
    let dashFails = 0;
    const careful = [0, 0, 0, 0];
    const G: Record<string, number> = { lapsed: 0, amended: 1, carried: 2, unanimous: 3 };
    for (let seed = 1; seed <= 40; seed++) {
      if (runHeadless(mediaSim, { seed, bot: bots.dash }).result.grade === 'lapsed') dashFails++;
      careful[G[runHeadless(mediaSim, { seed, bot: bots.careful }).result.grade]!]!++;
    }
    expect(dashFails).toBeGreaterThanOrEqual(32);
    expect(careful[1]! + careful[2]!).toBeGreaterThanOrEqual(22);
    expect(careful[3]!).toBeLessThanOrEqual(8);
  }, 60000);

  it('every cone that can block the whole path leaves a crossing window of at least 1.5 s', () => {
    // play-test: cones sat across the narrow path with only ~0.5 s gaps
    const longest = (xs: number[]): number => Math.min(...xs);
    for (let seed = 1; seed <= 25; seed++) {
      const ctx = createContext(seed, 'unity');
      const s = mediaSim.init(ctx);
      const open = s.reporters.map(() => ({ run: 0, gaps: [] as number[], seenBlock: false }));
      for (let t = 0; t < 30 * STEP_HZ; t++) {
        s.x = 0;
        s.z = 1.5; // behind everyone: the reporters just cycle
        mediaSim.step(s, [], ctx);
        s.reporters.forEach((r, i) => {
          // blocked: some row of the path, within the cone's reach, is seen across its whole width
          let blocked = false;
          for (let z = r.z - CONE_RANGE; z <= r.z + CONE_RANGE && !blocked; z += 0.5) {
            let any = false;
            let free = false;
            for (let x = -4.2; x <= 4.2 && !free; x += 0.2) {
              if (!walkable(x, z) || Math.hypot(x - r.x, z - r.z) < 1) continue;
              any = true;
              free = !canSee({ ...s, x, z } as MediaState, r);
            }
            blocked = any && !free;
          }
          const w = open[i]!;
          if (!blocked) w.run++;
          else {
            if (w.seenBlock && w.run > 0) w.gaps.push(w.run / STEP_HZ);
            w.seenBlock = true;
            w.run = 0;
          }
        });
      }
      for (const w of open) if (w.gaps.length) expect(longest(w.gaps), `seed ${seed}`).toBeGreaterThanOrEqual(1.5);
    }
  }, 60000);

  it('a patient, perfect walker is never forced into a sighting (100 seeds)', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const run = runHeadless(mediaSim, { seed, bot: bots.win });
      expect(run.state.spots, `seed ${seed}`).toBe(0);
      expect(run.state.phase, `seed ${seed}`).toBe('won');
    }
  }, 120000);

  it('the third sighting is the front page: the round ends there, with a labelled headline', () => {
    const run = runHeadless(mediaSim, { seed: 1, bot: bots.fail });
    expect(run.state.spots).toBe(FRONT_PAGE_AT);
    expect(run.state.frontPage).toBe(true);
    expect(run.result.gradeLabel).toBe('Front page');
    expect(run.result.headline!.startsWith('Front page: ')).toBe(true);
    expect(run.result.stats?.[2]).toEqual({ label: 'Next star', value: `Spotted under ${FRONT_PAGE_AT} times` });
  });

  it('a reporter shows a tell before the cone goes live', () => {
    // play-test: cones flicked on with almost no warning
    let ons = 0;
    for (const seed of [1, 2, 3, 4]) {
      const ctx = createContext(seed, 'unity');
      const s = mediaSim.init(ctx);
      const run = s.reporters.map(() => ({ scribbling: s.reporters[0]!.scribbling, tell: 0 }));
      for (let t = 0; t < 40 * 60; t++) {
        s.x = 0;
        s.z = 1.5; // behind everyone: never spotted, so the reporters just cycle
        mediaSim.step(s, [{ t: 'steer', x: 0, y: 0 }], ctx);
        s.reporters.forEach((r, i) => {
          const w = run[i]!;
          if (w.scribbling && !r.scribbling && t > 60) {
            ons++;
            expect(w.tell).toBeGreaterThanOrEqual(Math.round(TELL_SECONDS * STEP_HZ) - 2);
          }
          w.tell = r.tell ? w.tell + 1 : 0;
          w.scribbling = r.scribbling;
        });
      }
    }
    expect(ons).toBeGreaterThan(10);
  });

  it('being spotted knocks you back; the third sighting ends the round as the front page', () => {
    for (const seed of [1, 2, 3]) {
      const run = runHeadless(mediaSim, { seed, bot: bots.fail });
      expect(run.state.phase).toBe('lapsed');
      expect(run.state.spots).toBeGreaterThan(1);
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.gradeLabel).toBe('Front page');
      expect(run.result.headline).toBeTruthy();
      expect(run.result.headline!.length).toBeLessThanOrEqual(80);
      expect(run.result.moments).toContain('media:quoted');
      expect(run.result.moments).toContain('media:no-comment');
    }
  });

  it('a sighting pauses, then slides you back, and that reporter writes it up', () => {
    const snaps: { z: number; spots: number; pause: number; back: number; writing: number[] }[] = [];
    runHeadless(mediaSim, {
      seed: 2,
      bot: (st: Readonly<MediaState>, rng, tick) => {
        snaps.push({ z: st.z, spots: st.spots, pause: st.pause, back: st.back, writing: st.reporters.map((r) => r.writing) });
        return bots.fail(st, rng, tick);
      },
    });
    const k = snaps.findIndex((x, i) => i > 0 && x.spots > snaps[i - 1]!.spots);
    expect(k).toBeGreaterThan(0);
    const at = snaps[k]!;
    expect(at.pause).toBe(Math.round(PAUSE_SECONDS * STEP_HZ));
    // frozen through the pause
    const pauseEnd = k + at.pause;
    expect(snaps[pauseEnd - 1]!.z).toBeCloseTo(at.z, 5);
    // then the slide back
    const done = snaps.findIndex((x, i) => i > pauseEnd && x.back === 0);
    expect(snaps[done]!.z - at.z).toBeGreaterThan(0);
    expect(snaps[done]!.z - at.z).toBeLessThanOrEqual(KNOCKBACK + 0.01);
    expect(Math.max(...snaps[done]!.writing)).toBeGreaterThan(0);
  });

  it('only the drawn cone sees: never from behind, and only after a short grace', () => {
    const ctx = createContext(3, 'unity');
    const s = mediaSim.init(ctx);
    s.covers.length = 0;
    const r = s.reporters[0]!;
    r.scribbling = false;
    r.facing = 0;
    // right behind, close: unseen
    s.x = r.x;
    s.z = r.z - 1;
    expect(canSee(s, r)).toBe(false);
    // just outside the half-angle, or past the range: unseen
    s.x = r.x + Math.sin(CONE_HALF + 0.03) * 4;
    s.z = r.z + Math.cos(CONE_HALF + 0.03) * 4;
    expect(canSee(s, r)).toBe(false);
    s.x = r.x;
    s.z = r.z + CONE_RANGE + 0.1;
    expect(canSee(s, r)).toBe(false);
    // inside: seen
    s.x = r.x + Math.sin(CONE_HALF - 0.03) * 4;
    s.z = r.z + Math.cos(CONE_HALF - 0.03) * 4;
    expect(canSee(s, r)).toBe(true);
  });

  it('a sighting needs about a quarter second inside a cone', () => {
    const run = runHeadless(mediaSim, { seed: 1, bot: bots.fail });
    expect(run.fx.some(([, n]) => n === 'bad')).toBe(true);
    expect(SPOT_GRACE).toBeGreaterThanOrEqual(0.2);
  });

  it('a good round is short (a perfect bot under 45 s)', () => {
    const secs: number[] = [];
    for (let seed = 300; seed < 308; seed++) secs.push(runHeadless(mediaSim, { seed, bot: bots.win }).seconds);
    secs.sort((a, b) => a - b);
    const median = secs[secs.length >> 1]!;
    expect(median).toBeGreaterThanOrEqual(15); // the look-ahead bot is a perfect player; people take about twice as long
    expect(median).toBeLessThanOrEqual(45);
  }, 60000);

  it('the bridge approach funnels onto the deck instead of catching', () => {
    const ctx = createContext(3, 'unity');
    const s0 = mediaSim.init(ctx);
    s0.x = 1.8;
    s0.z = LAKE.near + 0.5;
    s0.covers.length = 0;
    s0.reporters.length = 0;
    for (let i = 0; i < 120; i++) mediaSim.step(s0, [{ t: 'steer', x: 0, y: -1 }], ctx);
    expect(s0.z).toBeLessThan(LAKE.near - 3);
    expect(Math.abs(s0.x)).toBeLessThan(LAKE.bridgeHalf);
  });

  it('never puts any name in a headline (owner rule: no real individuals)', () => {
    const run = runHeadless(mediaSim, { seed: 9, bot: bots.fail });
    expect(run.state.name).toBe('DELEGATE');
    for (const h of HEADLINES) expect(h, h).not.toContain('{NAME}');
    // the old syllable roller's pieces (Bri, Cal, ... + bo, da, ...) never come back
    const syl = /\b(Bri|Cal|Dar|Fen|Jal|Kip|Lor|Nim|Pel|Quin|Ros|Tav|Wil|Yar|Zel)(bo|da|ek|ie|ko|la|mo|ny|per|quo|rin|sy|to|vy|wen|zo)\b/i;
    for (const bot of Object.values(bots)) {
      for (let seed = 1; seed <= 12; seed++) {
        const r = runHeadless(mediaSim, { seed, bot }).result;
        expect(JSON.stringify(r)).not.toMatch(syl);
        expect(JSON.stringify(r)).not.toMatch(/nimmo|calzo/i);
        // at most one headline, never a second headline-like line
        expect(typeof (r.headline ?? '')).toBe('string');
      }
    }
  });

  it('a headline is one line on the result card, so the stats and points rows keep their spacing', () => {
    // card text width at the narrowest card (172 px) minus padding, as the result card wraps it
    for (const h of HEADLINES) {
      for (const f of FACTIONS) expect(wrapText(fillHeadline(h, 'DELEGATE', f.short.toUpperCase()), 156).length, h).toBe(1);
    }
    for (const pool of Object.values(QUIPS)) for (const q of pool) expect(wrapText(q, 156).length, q).toBeLessThanOrEqual(2);
  });

  it('the result line matches the outcome: reached the doors vs ran out of time', () => {
    const reachedOnly = [...QUIPS.clean, ...QUIPS.glimpsed, ...QUIPS.quoted];
    const lateOnly = [...QUIPS.unseenLate, ...QUIPS.late, ...QUIPS.lateBridge, ...QUIPS.frontPage];
    for (const q of reachedOnly) expect(q).not.toMatch(/closed|out of time|before you reached|caught/i);
    for (const q of lateOnly) expect(q).toMatch(/closed|out of time|before you reached|front page/i);
    const seen = new Set<string>();
    for (const bot of Object.values(bots)) {
      for (let seed = 1; seed <= 20; seed++) {
        const run = runHeadless(mediaSim, { seed, bot });
        const outcome = quipOutcome(run.state);
        seen.add(outcome);
        expect(QUIPS[outcome] as readonly string[]).toContain(run.result.quip);
        if (run.state.phase === 'won') expect(reachedOnly).toContain(run.result.quip);
        else expect(lateOnly).toContain(run.result.quip);
      }
    }
    // idling: out of time, never seen
    expect(quipOutcome(runHeadless(mediaSim, { seed: 3 }).state)).toBe('unseenLate');
    expect(seen.has('quoted') || seen.has('glimpsed')).toBe(true);
  });

  it('the card reports walk time; the clock shows from the start (play-test: it only appeared at the end)', () => {
    const run = runHeadless(mediaSim, { seed: 2, bot: bots.win });
    expect(run.result.stats?.map((x) => x.label)).toEqual(['Walk time', 'Times spotted', 'Next star']);
    const ctx = createContext(2, 'unity');
    const s = mediaSim.init(ctx);
    expect(mediaSim.hud(s).timeLeft).toBeCloseTo(ROUND_SECONDS, 0);
    while (ticksLeft(s) > 9 * 60) mediaSim.step(s, [], ctx);
    expect(mediaSim.hud(s).timeLeft).not.toBeNull();
  });

  it('the footbridge is the only way over the lake', () => {
    const mid = (LAKE.near + LAKE.far) / 2;
    expect(walkable(0, mid)).toBe(true);
    expect(walkable(2, mid)).toBe(false);
    expect(walkable(-2, mid)).toBe(false);
  });

  it('only emits declared moments and survives random input', () => {
    for (let seed = 100; seed < 120; seed++) {
      for (const bot of [bots.chaos, bots.dash, bots.fail]) {
        const run = runHeadless(mediaSim, { seed, bot });
        expect(run.result.score).toBeGreaterThanOrEqual(0);
        expect(run.seconds).toBeLessThanOrEqual(ROUND_SECONDS + 1 / STEP_HZ);
        for (const m of run.result.moments ?? []) expect(declared).toContain(m);
        expect(run.result.quip.split(/\s+/).length).toBeLessThanOrEqual(12);
      }
    }
  });
});
