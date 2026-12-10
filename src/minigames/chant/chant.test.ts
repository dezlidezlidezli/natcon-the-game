import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { CHANT_LINES } from '../../data/content/minigames';
import {
  CHANTS, CHUNKS, COUNT_IN, TILE_EXIT, listening, FREE_STRAYS, GOOD_MS, LEAD_TICKS, OWN_TEMPO, QUARTER_CHANTS, STEPS, chantSim, chantsFor, net, offBeat, share, stars,
  type ChantId, type ChantState,
} from './sim';
import { parseCustomChant } from './custom';
import { bots } from './bots';
import { meta } from './meta';

const TAP = [{ t: 'tap' as const }];
const ms = (ticks: number): number => (ticks * 1000) / 60;
/** Own-tempo chants ("Student Unity Forever") keep the owner's real rhythm: exempt from the
 * quarter-note, >= 0.45 s gap, falling-tempo and two-tiles-at-once rules (see their own test). */
const own = (s: ChantState, c: number): boolean => !!OWN_TEMPO[s.chants[c]!.mine];
const starsOf = (bot: keyof typeof bots, seeds: number) => {
  const out: number[] = [];
  for (const faction of FACTION_IDS) for (let seed = 1; seed <= seeds; seed++) out.push(stars(runHeadless(chantSim, { seed, faction, bot: bots[bot] }).state));
  return out;
};

describe('chant sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(chantSim, bots)).toEqual([]);
  });

  it('is deterministic for a seed', () => {
    const a = runHeadless(chantSim, { seed: 77, faction: 'left', bot: bots.human });
    const b = runHeadless(chantSim, { seed: 77, faction: 'left', bot: bots.human });
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    expect(a.fx).toEqual(b.fx);
  });

  it('words sit on the beat grid, never closer than the minimum gap for their phase', () => {
    for (const faction of FACTION_IDS) {
      for (const extraTime of [false, true]) {
        for (const seed of [1, 8, 15]) {
          const { state } = runHeadless(chantSim, { seed, faction, extraTime, bot: bots.idle });
          expect(state.chants.length).toBe(CHANTS);
          const round = state.chants.filter((_, c) => !own(state, c));
          for (let c = 1; c < round.length; c++) expect(round[c]!.tpb).toBeLessThan(round[c - 1]!.tpb);
          for (let i = 0; i < state.notes.length; i++) {
            const n = state.notes[i]!;
            const ch = state.chants[n.chant]!;
            const nx0 = state.notes[i + 1];
            // windows never overlap, for any chart
            if (nx0) expect(n.late + nx0.early).toBeLessThanOrEqual(nx0.tick - n.tick);
            if (own(state, n.chant) || (nx0 && own(state, nx0.chant))) continue;
            const quarter = n.chant < QUARTER_CHANTS;
            const grid = quarter ? ch.tpb : ch.tpb / 2;
            expect(Math.abs(((n.tick - ch.resp) / grid) % 1 - 0) < 0.05 || Math.abs((((n.tick - ch.resp) / grid) % 1) - 1) < 0.05).toBe(true);
            expect(n.tick).toBeGreaterThanOrEqual(ch.resp);
            expect(n.tick).toBeLessThan(ch.endTick);
            const nx = state.notes[i + 1];
            if (!nx) continue;
            const gap = nx.tick - n.tick;
            const minGap = Math.floor(Math.min(grid, nx.chant < QUARTER_CHANTS ? state.chants[nx.chant]!.tpb : state.chants[nx.chant]!.tpb / 2));
            expect(gap, `${faction} ${seed} word ${i}`).toBeGreaterThanOrEqual(minGap);
            expect(ms(gap)).toBeGreaterThan(2 * GOOD_MS + 100); // windows never touch
            if (n.chant === 0) expect(ms(gap)).toBeGreaterThanOrEqual(1100);
            expect(ms(gap)).toBeGreaterThanOrEqual(445);
          }
        }
      }
    }
  });

  it('first half of the round: at most two words on the track at once, each visible >= 1.6 s', () => {
    expect(ms(LEAD_TICKS)).toBeGreaterThanOrEqual(1600);
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 10; seed++) {
        const { state } = runHeadless(chantSim, { seed, faction, bot: bots.idle });
        // a tile is on the track from LEAD_TICKS before its beat until it has dropped out after
        const exit = TILE_EXIT + Math.ceil((GOOD_MS * 60) / 1000);
        for (let t = 0; t < state.end / 2; t++) {
          // (own-tempo chants are staggered into two rows on the track: exempt)
          const on = state.notes.filter((n) => !own(state, n.chant) && t >= n.tick - LEAD_TICKS && t <= n.tick + exit).length;
          expect(on, `${faction} ${seed} t=${t}`).toBeLessThanOrEqual(2);
        }
      }
    }
  });

  it('round length: 45-55 s, longer with extra time but within 90 s', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 5; seed++) {
        const run = runHeadless(chantSim, { seed, faction, bot: bots.idle });
        expect(run.seconds).toBeGreaterThanOrEqual(45);
        expect(run.seconds).toBeLessThanOrEqual(55);
        const ex = runHeadless(chantSim, { seed, faction, extraTime: true, bot: bots.idle });
        expect(ex.seconds).toBeGreaterThan(run.seconds + 8);
        expect(ex.seconds).toBeLessThanOrEqual(90);
      }
    }
  });

  it('a tap just after a missed word is absorbed, not a stray', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(chantSim, {
        seed: 3,
        faction,
        // 183 ms late, every word (except own-tempo chants: 183 ms late there IS the next word)
        bot: (s) => (s.notes.some((n) => s.tick === n.tick + 11 && !own(s, n.chant)) ? TAP : []),
      });
      expect(run.state.strays).toBe(0);
      expect(run.state.absorbed).toBe(run.state.notes.filter((n) => !own(run.state, n.chant)).length);
      // absorbed taps cost nothing, but the card still counts them as off the beat
      expect(run.result.stats?.find((x) => x.label === 'Off-beat taps')?.value).toBe(String(run.state.absorbed));
    }
  });

  it('strays: only taps with nothing near; the first two are free', () => {
    const run = runHeadless(chantSim, {
      seed: 2,
      faction: 'unity',
      // three taps in the first hand-over beat (lane is yours, no word near), then perfect play
      bot: (s) => {
        const h = s.chants[0]!.hand;
        return [h + 4, h + 12, h + 20].includes(s.tick) ? TAP : bots.perfect(s, undefined as never, s.tick);
      },
    });
    expect(run.state.strays).toBe(3);
    expect(net(run.state)).toBe(run.state.notes.length - (3 - FREE_STRAYS));
    expect(stars(run.state)).toBe(3);
  });

  it('taps during the demo and the rival call do nothing at all', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(chantSim, { seed: 6, faction, bot: (s) => (listening(s, s.tick) ? TAP : []) });
      expect(run.state.taps).toBe(0);
      expect(run.state.strays).toBe(0);
      expect(run.result.score).toBe(0);
      expect(run.state.lastInert).toBeGreaterThan(0);
    }
  });

  it('hand-over: an empty beat after each call, then the first word slides the whole track', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 8; seed++) {
        const { state } = runHeadless(chantSim, { seed, faction, bot: bots.idle });
        for (const ch of state.chants) {
          const first = state.notes[ch.first]!;
          // count-in: three beats from the hand-over, first word exactly on the next beat
          expect(first.tick - ch.hand).toBe(COUNT_IN * ch.tpb);
          for (let k = 0; k <= COUNT_IN; k++) expect(state.beats).toContain(ch.hand + k * ch.tpb);
          expect(first.tick - ch.hand).toBeGreaterThanOrEqual(LEAD_TICKS);
          expect(ms(first.tick - ch.hand)).toBeGreaterThanOrEqual(1600);
          for (const n of state.notes) expect(n.tick < ch.tick || n.tick >= ch.hand + ch.tpb).toBe(true);
          // nothing still for over 2 s in a call: a word pops at least every 2 s, or the call ends
          const pops = [...ch.calls.map((c) => c.tick), ch.hand];
          for (let i = 1; i < pops.length; i++) expect(ms(pops[i]! - pops[i - 1]!)).toBeLessThanOrEqual(2000);
        }
        // half-beat chunks only in the last chant
        for (const n of state.notes) if (n.chant < CHANTS - 1 && !own(state, n.chant)) expect((n.tick - state.chants[n.chant]!.resp) % state.chants[n.chant]!.tpb).toBe(0);
        // chants 1-3: words evenly spaced, one per beat inside each time through the line
        for (let i = 1; i < state.notes.length; i++) {
          const a = state.notes[i - 1]!;
          const b = state.notes[i]!;
          if (a.chant === b.chant && a.chant < CHANTS - 1 && !own(state, a.chant)) expect([1, 2, 3, 4]).toContain((b.tick - a.tick) / state.chants[a.chant]!.tpb);
        }
      }
    }
  });

  it('the "On the beat" count equals the Perfect/Good popups shown; mashers see strays first', () => {
    for (const name of ['human', 'sloppy', 'masher', 'half'] as const) {
      const run = runHeadless(chantSim, { seed: 5, faction: 'left', bot: bots[name] });
      const popups = run.fx.filter(([, n]) => n === 'hit').length;
      expect(run.result.stats?.find((x) => x.label === 'On the beat')?.value).toBe(`${popups} of ${run.state.notes.length}`);
      expect(run.result.stats!.length).toBeLessThanOrEqual(3);
      if (run.state.strays > popups) {
        expect(run.result.stats![0]!.label).toBe('Off-beat taps');
        expect(run.result.quip).toBe('Drowned out by your own tapping.');
      }
    }
  });

  it('doing nothing scores 0 and lapses', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(chantSim, { seed: 4, faction, bot: bots.idle });
      expect(run.result.score).toBe(0);
      expect(run.result.numbers).toBe(0);
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.gradeLabel).toBeUndefined();
    }
  });

  it('bots: perfect 3 stars, human 2-3, sloppy 1, masher 0', () => {
    expect(starsOf('perfect', 6).every((x) => x === 3)).toBe(true);
    // ~18 words a round, so a timing bot's round is a small sample: judge the bands over 200
    // rounds (8 blocs x 25 seeds) and require nearly all of them to land.
    const h = starsOf('human', 25);
    expect(h.filter((x) => x >= 2).length / h.length, h.join('')).toBeGreaterThanOrEqual(0.95);
    const sl = starsOf('sloppy', 25);
    expect(sl.filter((x) => x === 1).length / sl.length, sl.join('')).toBeGreaterThanOrEqual(0.9);
    expect(sl.includes(3)).toBe(false);
    expect(starsOf('masher', 6).every((x) => x === 0)).toBe(true);
    expect(starsOf('chaos', 3).every((x) => x === 0)).toBe(true);
    expect(starsOf('fail', 3).every((x) => x === 0)).toBe(true);
    expect(starsOf('half', 3).every((x) => x === 1)).toBe(true);
    expect(sl.includes(3)).toBe(false);
  });

  it('score, stars, stats and the tug bar all come from the same net number', () => {
    for (const name of ['human', 'half', 'masher', 'chaos', 'fail', 'sloppy'] as const) {
      const run = runHeadless(chantSim, { seed: 3, faction: 'left', bot: bots[name] });
      const s = run.state;
      const n = s.perfect + (3 * s.good) / 4 - Math.max(0, s.strays - FREE_STRAYS);
      expect(run.result.score).toBe(Math.round(40 * Math.max(0, n)));
      expect(Number.isInteger(run.result.score)).toBe(true);
      expect(run.result.stats?.find((x) => x.label === 'On the beat')?.value).toBe(`${s.perfect + s.good} of ${s.notes.length}`);
      // the card shows every tap that missed (free strays, too early, too late), never fewer than the strays
      expect(run.result.stats?.find((x) => x.label === 'Off-beat taps')?.value).toBe(String(offBeat(s)));
      expect(offBeat(s)).toBeGreaterThanOrEqual(s.strays);
      expect(share(s) > 0.5).toBe(n > 0);
      expect(['lapsed', 'amended', 'carried', 'unanimous'][stars(s)]).toBe(run.result.grade);
    }
  });

  it('seeds vary the round: at least 6 distinct chant orders per bloc', () => {
    for (const faction of FACTION_IDS) {
      const orders = new Set<string>();
      for (let seed = 1; seed <= 30; seed++) {
        const { state } = runHeadless(chantSim, { seed, faction, bot: bots.idle });
        orders.add(state.chants.map((c) => `${c.rival ?? 'chair'}>${c.mine}`).join(' '));
        for (let i = 1; i < state.chants.length; i++) expect(state.chants[i]!.mine).not.toBe(state.chants[i - 1]!.mine);
      }
      expect(orders.size, faction).toBeGreaterThanOrEqual(6);
    }
  });

  it('chunks spell each chant verbatim', () => {
    for (const l of CHANT_LINES) {
      const c = CHUNKS[l.id as ChantId];
      const st = STEPS[l.id as ChantId];
      expect(st.length).toBe(c.length);
      expect(st[0]).toBe(0);
      for (let i = 1; i < st.length; i++) expect(st[i]!).toBeGreaterThan(st[i - 1]!);
      const squash = (s: string): string => s.replace(/[\s-]/g, '');
      expect(squash(c.join(''))).toBe(squash(l.text));
    }
  });

  it('keeps chants with their factions; one bonus chant from the chair', () => {
    for (const f of FACTION_IDS) {
      const set = chantsFor(f);
      if (f !== 'unity') expect(set).not.toContain('hecs-best');
      expect(set).not.toContain('six-seven');
    }
    for (const faction of FACTION_IDS) {
      for (const seed of [21, 22]) {
        const run = runHeadless(chantSim, { seed, faction, bot: bots.idle });
        expect(run.state.rivalFaction).not.toBe(faction);
        expect(run.state.chants.filter((c) => c.bonus).length).toBe(1);
        for (const c of run.state.chants) {
          if (c.bonus) expect(c.mine).toBe('six-seven');
          else {
            expect(chantsFor(faction)).toContain(c.mine);
            expect(chantsFor(run.state.rivalFaction)).toContain(c.rival);
          }
        }
      }
    }
  });

  it('only emits moments it declares, and each is reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `chant:${k}`);
    const seen = new Set<string>();
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 6; seed++) {
        const run = runHeadless(chantSim, { seed, faction, bot: bots.perfect });
        for (const m of run.result.moments ?? []) {
          expect(declared).toContain(m);
          seen.add(m);
        }
        expect(run.fx.filter(([, n]) => n === 'moment').length).toBe(run.result.moments?.length);
      }
    }
    expect([...seen].sort()).toEqual([...declared].sort());
  });

  it('"Student Unity Forever" plays the owner\'s tapped rhythm in real time, call and answer', () => {
    // The owner's Chant Tapper code: half-beat offsets at 164 bpm (one unit 182.9 ms).
    const code = parseCustomChant(UNITY_CODE)!;
    expect(code.steps).toEqual([0, 4, 5, 7, 8, 10, 11, 16]);
    expect(STEPS['unity-forever'].map((x) => x * 2)).toEqual(code.steps);
    expect(CHUNKS['unity-forever'].join('').replace(/-/g, '')).toBe('StudentUnityForever!');
    expect(CHUNKS['unity-forever'].length).toBe(8);
    let seenMine = 0;
    let seenCall = 0;
    for (const faction of FACTION_IDS) {
      for (const extraTime of [false, true]) {
        for (let seed = 1; seed <= 40; seed++) {
          const { state } = runHeadless(chantSim, { seed, faction, extraTime, bot: bots.idle });
          const unit = extraTime ? 12 : 11; // ticks: 200 ms (+9%) / 183.3 ms (+0.2%)
          // never the first chant a player meets (neither as their line nor as the call)
          expect(state.chants[0]!.mine).not.toBe('unity-forever');
          expect(state.chants[0]!.rival).not.toBe('unity-forever');
          state.chants.forEach((ch) => {
            if (ch.mine === 'unity-forever') {
              seenMine++;
              expect(ch.tpb).toBe(unit * 4);
              const offs = state.notes.slice(ch.first, ch.first + ch.count).map((n) => n.tick - ch.resp);
              expect(offs).toEqual(code.steps.map((x) => x * unit));
              expect(ch.endTick - ch.resp).toBe(5 * ch.tpb);
            }
            if (ch.rival === 'unity-forever') {
              seenCall++;
              expect(ch.callTpb).toBe(unit * 4);
              expect(ch.calls.map((c) => c.tick - ch.tick)).toEqual(code.steps.map((x) => x * unit));
              expect(ch.hand - ch.tick).toBe(5 * ch.callTpb);
            }
          });
        }
      }
    }
    expect(seenMine).toBeGreaterThan(20);
    expect(seenCall).toBeGreaterThan(20);
  });

  it('fast pairs: each tap goes to the nearest unjudged word; a late tap that took the next word does not cascade', () => {
    const find = (): { seed: number; state: ChantState; c: number } => {
      for (let seed = 1; ; seed++) {
        const { state } = runHeadless(chantSim, { seed, faction: 'unity', bot: bots.idle });
        const c = state.chants.findIndex((ch) => ch.mine === 'unity-forever');
        if (c >= 0) return { seed, state, c };
      }
    };
    const { seed, state, c } = find();
    const ch = state.chants[c]!;
    const t = (k: number): number => state.notes[ch.first + k]!.tick;
    // windows on the 183 ms pairs are capped at half the gap (91.7 ms)
    expect(ms(state.notes[ch.first + 1]!.late)).toBeCloseTo(91.7, 0);
    expect(ms(state.notes[ch.first + 2]!.early)).toBeCloseTo(91.7, 0);
    // perfect play but "-dent" 100 ms late (6 ticks): that tap takes "U-" (early Good); then
    // "U-"'s own tap, dead on, is absorbed (no stray, "-ni-" not spent); "-dent" is the only miss.
    const taps = new Set(state.notes.map((n) => n.tick));
    taps.delete(t(1));
    taps.add(t(1) + 6);
    const run = runHeadless(chantSim, { seed, faction: 'unity', bot: (s) => (taps.has(s.tick) ? TAP : []) });
    const r = run.state.notes.slice(ch.first, ch.first + ch.count).map((n) => n.res);
    expect(r).toEqual([1, 3, 2, 1, 1, 1, 1, 1]);
    expect(run.state.strays).toBe(0);
    expect(run.state.absorbed).toBe(1);
    // a tap exactly between two fast words goes to the earlier one; one tick later, the later one
    for (const [dt, want] of [[5, [1, 2, 3]], [6, [1, 3, 2]]] as const) {
      const tp = new Set([t(0), t(1) + dt]);
      const r2 = runHeadless(chantSim, { seed, faction: 'unity', bot: (s) => (tp.has(s.tick) ? TAP : []) });
      expect(r2.state.notes.slice(ch.first, ch.first + 3).map((n) => n.res)).toEqual(want);
    }
  });

  it('the intro is short', () => {
    expect(meta.tutorial.body.split(/(?<=\.)\s+/).length).toBeLessThanOrEqual(2);
    expect(meta.tutorial.body.split(/\s+/).length).toBeLessThanOrEqual(14);
  });
});

const UNITY_CODE =
  'NCC1.eyJ2IjoxLCJ0Ijoic3R1ZGVudCB1bml0eSBmb3JldmVyIiwiYyI6WyJzdHUtIiwiLWRlbnQiLCJ1LSIsIi1uaS0iLCItdHkiLCJmb3ItIiwiLWV2LSIsIi1lciJdLCJzIjpbMCw0LDUsNyw4LDEwLDExLDE2XSwiYiI6MTY0fQ';

export type { ChantState };
