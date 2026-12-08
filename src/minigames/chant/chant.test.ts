import { describe, expect, it } from 'vitest';
import { contractProblems, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { CHANT_LINES } from '../../data/content/minigames';
import { CHUNKS, GOOD_WIN, STEPS, chantSim, chantsFor, share, stars, type ChantId, type ChantState } from './sim';
import { bots } from './bots';
import { meta } from './meta';


describe('chant sim', () => {
  it('meets the minigame contract', () => {
    expect(contractProblems(chantSim, bots)).toEqual([]);
  });

  it('is deterministic for a seed', () => {
    const a = runHeadless(chantSim, { seed: 77, faction: 'left', bot: bots.win });
    const b = runHeadless(chantSim, { seed: 77, faction: 'left', bot: bots.win });
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    expect(a.fx).toEqual(b.fx);
  });

  it('words are tappable apart (>= 280 ms), windows never overlap, no gap over two beats', () => {
    for (const faction of FACTION_IDS) {
      for (const extraTime of [false, true]) {
        for (const seed of [1, 8, 15]) {
          const { state } = runHeadless(chantSim, { seed, faction, extraTime, bot: bots.idle });
          for (let i = 1; i < state.notes.length; i++) {
            const a = state.notes[i - 1]!;
            const b = state.notes[i]!;
            const gap = b.tick - a.tick;
            expect((gap * 1000) / 60).toBeGreaterThanOrEqual(280);
            expect(gap).toBeGreaterThan(2 * GOOD_WIN);
            const tpb = Math.max(state.bars[a.bar]!.tpb, state.bars[b.bar]!.tpb);
            expect(gap, `${faction} ${seed} word ${i}`).toBeLessThanOrEqual(2 * tpb);
          }
        }
      }
    }
  });

  it('doing nothing: 45 s, score 0, numbers 0, lapsed', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(chantSim, { seed: 4, faction, bot: bots.idle });
      expect(run.seconds).toBe(45);
      expect(run.result.score).toBe(0);
      expect(run.result.numbers).toBe(0);
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.gradeLabel).toBeUndefined();
    }
  });

  it('fixed-interval tappers (200-900 ms, jittered) get no stars on 20 seeds', () => {
    for (const ms of [200, 300, 450, 600, 900]) {
      const iv = Math.round((ms * 60) / 1000);
      for (let seed = 1; seed <= 20; seed++) {
        const faction = FACTION_IDS[seed % FACTION_IDS.length]!;
        let nextTap = seed % iv;
        const run = runHeadless(chantSim, {
          seed,
          faction,
          bot: (s, rng) => {
            if (s.tick < nextTap) return [];
            nextTap = s.tick + iv + rng.int(-3, 3);
            return [{ t: 'tap' }];
          },
        });
        expect(stars(run.state), `${ms} ms seed ${seed}`).toBe(0);
        expect(run.result.grade).toBe('lapsed');
        expect(run.result.gradeLabel).toBe('Drowned out');
        expect(run.result.quip.startsWith('Hoarse') || run.result.quip.startsWith('Volume share')).toBe(true);
      }
    }
  });

  it('honest players with no strays: 60% of words is two stars, 90% is three', () => {
    // hits a fixed share of words somewhere inside the window (early, late or dead on)
    const honest = (keep: (k: number) => boolean) => (s: ChantState) => {
      const n = s.notes[s.next];
      if (!n || !keep(s.next)) return [];
      const h = Math.imul(n.tick * 7 + s.next * 131, 2654435761) >>> 0;
      const off = (h % (2 * GOOD_WIN - 3)) - (GOOD_WIN - 2);
      return s.tick === n.tick + off ? [{ t: 'tap' as const }] : [];
    };
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 20; seed++) {
        const a = runHeadless(chantSim, { seed, faction, bot: honest((k) => k % 5 < 3) });
        expect(a.state.strays).toBe(0);
        expect(a.result.grade, `60% ${faction} ${seed}`).toBe('carried');
        const b = runHeadless(chantSim, { seed, faction, bot: honest((k) => k % 10 !== 9) });
        expect(b.result.grade, `90% ${faction} ${seed}`).toBe('unanimous');
      }
    }
  });

  it('score, stars, stats and the tug bar all come from the same net number', () => {
    for (const name of ['win', 'half', 'masher', 'chaos', 'fail'] as const) {
      const run = runHeadless(chantSim, { seed: 3, faction: 'left', bot: bots[name] });
      const s = run.state;
      const n = s.perfect + s.good - s.strays;
      expect(run.result.score).toBe(40 * Math.max(0, n));
      expect(run.result.stats?.find((x) => x.label === 'On the beat')?.value).toBe(`${s.perfect + s.good} of ${s.notes.length}`);
      expect(run.result.stats?.find((x) => x.label === 'Stray taps')?.value).toBe(String(s.strays));
      expect(run.result.stats?.length).toBeLessThanOrEqual(3);
      expect(share(s) > 0.5).toBe(n > 0);
      expect(s.taps).toBe(s.perfect + s.good + s.strays);
    }
  });

  it('bots land where they should', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 6; seed++) {
        expect(runHeadless(chantSim, { seed, faction, bot: bots.perfect }).result.grade).toBe('unanimous');
        expect(['carried', 'unanimous']).toContain(runHeadless(chantSim, { seed, faction, bot: bots.win }).result.grade);
        expect(runHeadless(chantSim, { seed, faction, bot: bots.half }).result.grade).toBe('amended');
        expect(runHeadless(chantSim, { seed, faction, bot: bots.fail }).result.score).toBe(0);
        expect(runHeadless(chantSim, { seed, faction, bot: bots.masher }).result.grade).toBe('lapsed');
        expect(runHeadless(chantSim, { seed, faction, bot: bots.chaos }).result.score).toBe(0);
      }
    }
    const p = runHeadless(chantSim, { seed: 9, faction: 'regional', bot: bots.perfect });
    expect(p.result.moments).toContain('chant:six-seven');
  });

  it('one opponent per round, and at least three different lines', () => {
    for (const faction of FACTION_IDS) {
      for (let seed = 1; seed <= 10; seed++) {
        const { state } = runHeadless(chantSim, { seed, faction, bot: bots.idle });
        expect(new Set(state.bars.map((b) => b.mine)).size, `${faction} ${seed}`).toBeGreaterThanOrEqual(3);
        for (let i = 1; i < state.bars.length; i++) expect(state.bars[i]!.mine).not.toBe(state.bars[i - 1]!.mine);
        for (const b of state.bars) if (!b.bonus) expect(chantsFor(state.rivalFaction)).toContain(b.rival);
      }
    }
  });

  it('extra time stretches the round by half', () => {
    const run = runHeadless(chantSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(67.5, 0);
  });

  it('chunks spell each chant verbatim, one per beat', () => {
    for (const l of CHANT_LINES) {
      const c = CHUNKS[l.id as ChantId];
      const st = STEPS[l.id as ChantId];
      expect(st.length).toBe(c.length);
      expect(st[0]).toBe(0);
      for (let i = 1; i < st.length; i++) expect(st[i]!).toBeGreaterThan(st[i - 1]!);
      expect(st[st.length - 1]!).toBeLessThan(8);
      const squash = (s: string): string => s.replace(/[\s-]/g, '');
      expect(squash(c.join(''))).toBe(squash(l.text));
    }
  });

  it('keeps chants with their factions', () => {
    for (const f of FACTION_IDS) {
      const set = chantsFor(f);
      if (f !== 'unity') expect(set).not.toContain('hecs-best');
      expect(set).not.toContain('six-seven');
      expect(new Set(set).size).toBe(set.length);
    }
    expect(chantsFor('salt')[0]).toBe('shame-3');
    // Every bar's chants belong to that bloc (or to everyone).
    for (const faction of FACTION_IDS) {
      const run = runHeadless(chantSim, { seed: 21, faction, bot: bots.idle });
      for (const b of run.state.bars) {
        if (!b.bonus) {
          expect(chantsFor(faction)).toContain(b.mine);
          expect(chantsFor(run.state.rivalFaction)).toContain(b.rival);
        }
      }
      expect(run.state.rivalFaction).not.toBe(faction);
    }
  });

  it('only emits moments it declares, and each is reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `chant:${k}`);
    const seen = new Set<string>();
    for (const faction of FACTION_IDS) {
      for (const seed of [1, 2, 3]) {
        const run = runHeadless(chantSim, { seed, faction, bot: bots.perfect });
        for (const m of run.result.moments ?? []) {
          expect(declared).toContain(m);
          seen.add(m);
        }
        // live moments match the result
        expect(run.fx.filter(([, n]) => n === 'moment').length).toBe(run.result.moments?.length);
      }
    }
    expect([...seen].sort()).toEqual([...declared].sort());
  });
});
