import { describe, expect, it } from 'vitest';
const inRectish = (p: { x: number; y: number }, r: { x: number; y: number; w: number; h: number }) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
import { contractProblems, createContext, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { STEP_HZ, STAGE_W } from '../../sim/minigame';
import { createRng } from '../../sim/rng';
import { CHAPTERS, POLICY_MOTIONS } from '../../data/content/minigames';
import { textWidth, wrapText } from '../../view/render/font';
import {
  CONTESTED_TITLES, DESK_SLOTS, LINES, SIMILAR, TAB_LETTERS, guideText, LAYOUT, ROUND_SECONDS, SENDBACK_SECONDS, SHEET_W, TABS, TITLES, WAVES,
  bestMove, cleanPile, releaseTarget, spawnX, contestedSingle, enblocSim, makeWave, starsFor, type EnblocInput, type EnblocState,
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
        expect(sheets.length).toBe([5, 7, 11, 12][w]);
        const similar = SIMILAR.every((t) => tabs.has(t));
        expect(similar).toBe(w >= 2);
        if (w === 0) {
          expect(tabs.size).toBe(2);
          expect(contested.length).toBe(0);
          expect(dups.length).toBe(0);
        }
        if (w === 1) {
          expect(contested.length).toBe(1);
          expect(dups.length).toBe(0);
        }
        if (w >= 2) {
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
        expect(run.state.debated).toBe(3);
        expect(run.state.merges).toBeGreaterThanOrEqual(1);
        expect(stars).toBe(3);
        expect(run.result.grade).toBe('unanimous');
        for (const m of ['enbloc:moved-en-bloc', 'enbloc:whole-chapter', 'enbloc:merged-duplicate']) expect(run.result.moments).toContain(m);
      }
    }
  });

  it('a first-timer at play-tester pace (1-1.3 s a drag, 1 in 20 wrong) earns 1-2 stars, rarely 3, rarely loses', () => {
    // Retuned after two blind testers got 3 stars first try: 3 stars now takes a practised pace.
    const counts = [0, 0, 0, 0];
    for (const seed of SEEDS) {
      for (const faction of ['unity', 'left'] as const) counts[starsOf(bots.human, seed, faction).stars]!++;
    }
    const n = SEEDS.length * 2;
    expect(counts[1]! + counts[2]!).toBeGreaterThanOrEqual(Math.ceil(n * 0.8));
    expect(counts[3]!).toBeLessThanOrEqual(Math.floor(n * 0.15));
    expect(counts[0]!).toBeLessThanOrEqual(Math.floor(n * 0.05));
  });

  it('a slow, careful player (0.9-1.5 s a drag, 1 in 10 wrong) still gets well into the round', () => {
    for (const seed of SEEDS) expect(starsOf(bots.careful, seed).run.state.wave).toBeGreaterThanOrEqual(WAVES.length - 2);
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
      expect(win).toBeLessThan(42);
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
    const n = s.piles.length;
    const mixed = s.piles.find((p) => p.sheets.length === 2)!;
    expect(cleanPile(mixed)).toBe(false);
    const before = enblocSim.hud(s).timeLeft as number;
    drag(c(LAYOUT.slots[mixed.slot]!), c(LAYOUT.chair));
    expect(s.sendbacks).toBe(1);
    expect(s.passed).toBe(0);
    expect(before - (enblocSim.hud(s).timeLeft as number)).toBeCloseTo(SENDBACK_SECONDS + 1 / STEP_HZ, 2);
    expect(s.piles.length).toBe(n + 1);
    expect(s.piles.every(cleanPile)).toBe(true);
    // The card's third row says what the next star needs.
    expect(enblocSim.result(s).stats?.slice(0, 2)).toEqual([{ label: 'Motions passed', value: '0' }, { label: 'Sent back', value: '1' }]);
    expect(enblocSim.result(s).stats?.[2]?.label).toBe('Next star');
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
          expect(sheets + s.later.length).toBeLessThanOrEqual(12);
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
    // (play-test: the -3 s send-back for a mixed bundle was found only by failing, so the card says so)
    expect(words(meta.tutorial.body)).toBeLessThanOrEqual(13);
    expect(meta.tutorial.body).toContain('Mixed bundles get sent back');
    for (const line of Object.values(LINES)) expect(textWidth(line), line).toBeLessThanOrEqual(STAGE_W - 12);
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
    for (const tab of TABS) expect(textWidth(tab)).toBeLessThanOrEqual(SHEET_W - 18);
    expect(new Set(TAB_LETTERS).size).toBe(TABS.length);
    // the CONTESTED band runs the full sheet width (over the side borders)
    expect(textWidth('CONTESTED')).toBeLessThanOrEqual(SHEET_W - 1);
  });

  it('drag targets are at least 44 css px at 390 wide (22 stage px at 2x)', () => {
    for (const r of [...LAYOUT.slots, LAYOUT.chair, LAYOUT.debate]) {
      expect(r.w).toBeGreaterThanOrEqual(22);
      expect(r.h).toBeGreaterThanOrEqual(22);
    }
  });
  it('popups have their own lane, clear of every fixed label (stage px, same at 320/375/390)', () => {
    // the host draws a popup's text from 24 px above its point (as it rises) down to 1 px above
    const texts = ['+9 en bloc', 'Passed', 'Mixed colours', 'Contested inside', 'Debate it', 'One at a time', 'Not contested', 'Not marked CONTESTED', 'To debate'];
    const labels = [LAYOUT.guideLabel, LAYOUT.chairLabel, LAYOUT.debateLabels];
    const hit = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const pt of [LAYOUT.chairPopup, LAYOUT.debatePopup]) {
      for (const t of texts) {
        const w = textWidth(t);
        const x = Math.max(2, Math.min(STAGE_W - w - 2, Math.round(pt.x - w / 2)));
        const y0 = Math.max(2, pt.y - 24);
        const y1 = Math.min(288 - 9 + 7, pt.y - 1);
        const r = { x, y: y0, w, h: y1 - y0 };
        for (const l of labels) expect(hit(r, l), `${t} @${pt.y}`).toBe(false);
      }
    }
  });

  it('teaching lines show only while their thing is on the desk, once a round', () => {
    for (const seed of SEEDS.slice(0, 8)) {
      const ctx = createContext(seed, 'unity');
      const s = enblocSim.init(ctx);
      const rng = createRng(seed + 1);
      const seen = { twins: 0 };
      for (let tick = 0; !enblocSim.done(s); tick++) {
        const line = guideText(s);
        const twins = s.piles.flatMap((p) => p.sheets.filter((x) => x.dup).map((x) => x.dup));
        if (line === LINES.twins) expect(new Set(twins).size).toBeLessThan(twins.length);
        if (line === LINES.contested) expect(s.piles.some((p) => p.sheets.some((x) => x.contested))).toBe(true);
        // once a round: never again after the thing has been done once
        if (line === LINES.twins) expect(s.merges).toBe(0);
        if (line === LINES.contested) expect(s.debated).toBe(0);
        if (line === LINES.twins) seen.twins++;
        enblocSim.step(s, bots.win(s, rng, tick), ctx);
      }
      expect(seen.twins).toBeGreaterThan(0); // and it does teach
    }
  });

  it('a send-back shows its cost by the clock', () => {
    const run = runHeadless(enblocSim, { seed: 2, bot: bots.random });
    expect(run.state.sendbacks).toBeGreaterThan(0);
    const s = { ...run.state, tick: run.state.sendbackTick + 10 };
    expect(enblocSim.hud(s).status).toBe('-3 s');
    expect(enblocSim.hud({ ...s, tick: s.tick + 200 }).status).toBeUndefined();
  });
  it('sheets never spawn or rest over the Debate tray, the wave pile or a fixed label (4 waves x 20 seeds)', () => {
    // stage px: identical at 320, 375 and 390 wide (the stage is always 180 x 288)
    const fixed = [LAYOUT.debate, LAYOUT.stack, LAYOUT.guideLabel, LAYOUT.chairLabel, LAYOUT.chair];
    const hit = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const r of LAYOUT.slots) for (const f of fixed) expect(hit(r, f)).toBe(false);
    const waves = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      const ctx = createContext(seed, 'unity');
      const s = enblocSim.init(ctx);
      const rng = createRng(seed + 1);
      for (let tick = 0; !enblocSim.done(s); tick++) {
        waves.add(s.wave);
        for (const p of s.piles) {
          if (p.landTick !== s.tick) continue;
          // where it appears (spawn, or the start of a slide home) and where it comes to rest
          const rest = LAYOUT.slots[p.slot]!;
          for (const f of fixed) expect(hit(rest, f)).toBe(false);
          // inside the stage (so inside the screen at 320, 375, 390 and 430 wide), 2 px from its edges
          for (const r of [rest, { x: p.fromX, y: p.fromY, w: SHEET_W, h: 58 }]) {
            expect(r.x).toBeGreaterThanOrEqual(2);
            expect(r.x + r.w).toBeLessThanOrEqual(178);
          }
          if (p.fromX === spawnX(p.slot)) {
            const spawn = { x: p.fromX, y: p.fromY, w: SHEET_W, h: 58 };
            for (const f of fixed) expect(hit(spawn, f)).toBe(false);
            // and its slide stays in its own row
            expect(p.fromY).toBe(rest.y);
          }
        }
        enblocSim.step(s, bots.careful(s, rng, tick), ctx);
      }
    }
    expect(waves.size).toBe(WAVES.length);
  });

  it('a drop just under the Chair zone counts; a near miss springs back with one nudge a round', () => {
    const ctx = createContext(5, 'unity');
    const nudges: string[] = [];
    ctx.fx = (name, data) => { if (name === 'nudge') nudges.push(String(data?.text)); };
    const s = enblocSim.init(ctx);
    for (let i = 0; i < 40; i++) enblocSim.step(s, [], ctx);
    const c = LAYOUT.chair;
    // the zone reaches the top edge of the upper row
    expect(c.y + c.h).toBe(LAYOUT.slots[0]!.y);
    const top = s.piles.find((p) => p.slot < 3)!;
    s.held = top.id;
    // inside the 16 px margin but over a pile: that pile wins; over a gap: the Chair
    const gap = { x: 90, y: c.y + c.h + 10 };
    const overPile = s.piles.some((p) => p.id !== top.id && inRectish(gap, LAYOUT.slots[p.slot]!));
    if (!overPile) expect(releaseTarget(s, { x: 0, y: 250 }, gap)).toEqual({ kind: 'chair' });
    s.held = -1;
    // a near miss: empty an upper place (pass its sheet), then release twice in that gap under the zone
    const up = s.piles.find((p) => p.slot === 1)!;
    const ctr = (i: number) => ({ x: LAYOUT.slots[i]!.x + 28, y: LAYOUT.slots[i]!.y + 29 });
    enblocSim.step(s, [{ t: 'down', ...ctr(1) }, { t: 'move', x: 90, y: 40 }, { t: 'up', x: 90, y: 40 }], ctx);
    expect(s.piles.some((p) => p.id === up.id)).toBe(false);
    const low = s.piles.find((p) => p.slot >= 3)!;
    for (let k = 0; k < 2; k++) {
      const to = { x: ctr(1).x, y: LAYOUT.nearMissY - 10 };
      enblocSim.step(s, [{ t: 'down', ...ctr(low.slot) }, { t: 'move', ...to }, { t: 'up', ...to }], ctx);
      expect(s.piles.find((p) => p.id === low.id)?.slot).toBe(low.slot);
    }
    expect(s.sendbacks).toBe(0);
    expect(nudges).toEqual(['Up to the Chair']);
  });
  it('every popup uses a lane (the Chair lane or the Debate lane), for every bot', () => {
    for (const bot of Object.values(bots)) {
      for (const seed of [1, 2, 3]) {
        const pts: string[] = [];
        const ctx = createContext(seed, 'unity', { onFx: (_n, d) => { if (d && typeof d.text === 'string') pts.push(`${d.x},${d.y}`); } });
        const s = enblocSim.init(ctx);
        const rng = createRng(seed + 1);
        for (let tick = 0; !enblocSim.done(s); tick++) enblocSim.step(s, bot(s, rng, tick), ctx);
        const lanes = [LAYOUT.chairPopup, LAYOUT.debatePopup].map((p) => `${p.x},${p.y}`);
        for (const p of pts) expect(lanes).toContain(p);
      }
    }
  });
});
