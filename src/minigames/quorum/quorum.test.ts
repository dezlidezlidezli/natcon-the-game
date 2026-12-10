import { describe, expect, it } from 'vitest';
import { contractProblems, createContext, runHeadless } from '../../sim/headless';
import { FACTION_IDS } from '../../sim/ids';
import { createRng } from '../../sim/rng';
import type { Bot } from '../../sim/minigame';
import {
  DAWDLE, RETURN_TELL, returnDial, confine, SEATS_AT, STEWARD_ROWS, STEWARD_WARN, STEWARD_WARN_FIRST, DOOR_IN, DOOR_PT, KEEP, NEEDED, PEEL_TICKS, ticksLeft, PEOPLE, RETURN_FIRST, RETURN_SPOT, ROOM, WALL_PAD, followers, nearestFree, peopleIn, quorumSim, toGo,
  type QuorumInput, type QuorumState,
} from './sim';
import { bots, makeHuman } from './bots';
import { meta } from './meta';

describe('quorum sim', () => {
  it('no wall or seat trap: diagonal pushes into walls, row ends and corners always slide; a resting thumb does not creep', () => {
    const ctx = createContext(6, 'unity');
    const st = quorumSim.init(ctx);
    for (const w of st.stewards) w.cool = 1e9;
    const dirs: [number, number][] = [[-0.7, 0.7], [-0.7, -0.7], [0.7, -0.7], [0.7, 0.7]];
    for (const [dx, dy] of dirs) {
      for (let k = 0; k < 4; k++) {
        const x0 = st.me.x;
        const y0 = st.me.y;
        for (let i = 0; i < 30; i++) quorumSim.step(st, [{ t: 'stick', x: dx, y: dy, on: true }], ctx);
        const moved = Math.hypot(st.me.x - x0, st.me.y - y0);
        const corner = (st.me.x <= ROOM.left + 0.01 || st.me.x >= ROOM.right - 0.01) && (st.me.y >= ROOM.bottom + 5.99 || st.me.y <= ROOM.wallY + WALL_PAD + 0.01 || st.me.y <= ROOM.wallY + 4.01);
        if (!corner) expect(moved, `${dx},${dy}`).toBeGreaterThan(5);
      }
    }
    const x1 = st.me.x;
    const y1 = st.me.y;
    for (let i = 0; i < 120; i++) quorumSim.step(st, [{ t: 'stick', x: 0.12, y: -0.1, on: true }], ctx);
    expect(Math.hypot(st.me.x - x1, st.me.y - y1)).toBe(0);
  });

  it('the tutorial says how people join and where to take them', () => {
    expect(meta.tutorial.body).toBe('Walk into delegates. Lead 8 outside.\nDoor dial full? One walks back in.\nStewards send your tail back.');
    expect(meta.tutorial.body).toContain(`Lead ${NEEDED} out`);
  });

  it('meets the minigame contract', () => {
    expect(contractProblems(quorumSim, bots)).toEqual([]);
  });

  it('is deterministic', () => {
    const a = runHeadless(quorumSim, { seed: 77, bot: bots.chaos });
    const b = runHeadless(quorumSim, { seed: 77, bot: bots.chaos });
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });

  it('an idle round lapses at the bell with score 0', () => {
    for (const seed of [1, 2, 3]) {
      const run = runHeadless(quorumSim, { seed });
      expect(run.result.grade).toBe('lapsed');
      expect(run.result.score).toBe(0);
      expect(run.seconds).toBeCloseTo(45, 0);
      expect(run.state.exits).toBe(0);
    }
  });

  it('the optimal-route bot gets the room under half for every faction', () => {
    for (const faction of FACTION_IDS) {
      const run = runHeadless(quorumSim, { seed: 7, faction, bot: bots.optimal });
      expect(run.state.won).toBe(true);
      expect(run.result.grade).toBe('unanimous');
      expect(run.result.moments).toContain('quorum:inquorate');
    }
  });

  it('the optimal-route bot gets three stars on 40 seeds', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const run = runHeadless(quorumSim, { seed, bot: bots.optimal });
      expect(run.result.grade, `seed ${seed}`).toBe('unanimous');
      expect(PEOPLE - peopleIn(run.state)).toBeGreaterThanOrEqual(NEEDED);
    }
  });

  it('the optimal bot always wins with at least 8 s left (never unwinnable)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const run = runHeadless(quorumSim, { seed, bot: bots.optimal });
      expect(run.state.won, `seed ${seed}`).toBe(true);
      expect(ticksLeft(run.state), `seed ${seed}`).toBeGreaterThanOrEqual(8 * 60);
    }
  });

  it('a careful human (85% stick, 0.5 s pause per turn, nearest first) gets 1-2 stars in rounds of about 28-40 s', () => {
    let mid = 0;
    let zero = 0;
    const secs: number[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      const run = runHeadless(quorumSim, { seed, bot: makeHuman() });
      const g = run.result.grade;
      secs.push(run.seconds);
      if (g === 'amended' || g === 'carried') mid++;
      if (g === 'lapsed') zero++;
    }
    expect(mid).toBeGreaterThanOrEqual(32);
    expect(zero).toBeLessThanOrEqual(4);
    secs.sort((a, b) => a - b);
    expect(secs[20]).toBeGreaterThanOrEqual(24);
    expect(secs[20]).toBeLessThanOrEqual(40);
  });

  it('it takes trips: followers more than six back drift off; standing about loses the last one', () => {
    const ctx = createContext(4, 'unity');
    const st = quorumSim.init(ctx);
    for (const [i, d] of st.dels.slice(0, 7).entries()) Object.assign(d, { st: 'follow', slot: i, x: 90, y: 160 + i * 10 });
    for (let i = 0; i < PEEL_TICKS + 2; i++) quorumSim.step(st, [{ t: 'stick', x: i % 60 < 30 ? 1 : -1, y: 0, on: true }], ctx);
    expect(followers(st)).toBe(KEEP);
    // Stand still: the last one drifts off after DAWDLE + PEEL_TICKS.
    for (let i = 0; i < DAWDLE + PEEL_TICKS + 5; i++) quorumSim.step(st, [{ t: 'stick', x: 0, y: 0, on: false }], ctx);
    expect(followers(st)).toBe(KEEP - 1);
  });

  it("a steward's zone sends the last two of your line back to their seats", () => {
    const ctx = createContext(4, 'unity');
    const st = quorumSim.init(ctx);
    const w = st.stewards[0]!;
    for (const [i, d] of st.dels.slice(0, 3).entries()) Object.assign(d, { st: 'follow', slot: i, x: w.x, y: w.y + 30 + i * 22 });
    st.me.x = w.x;
    st.me.y = w.y + 4;
    w.dir = 0 as never;
    // The round's first catch warns for 2 s (later ones 1 s): nothing lost yet, and the steward is warning.
    expect(STEWARD_WARN_FIRST).toBeGreaterThan(STEWARD_WARN);
    for (let i = 0; i < STEWARD_WARN_FIRST - 1; i++) quorumSim.step(st, [], ctx);
    expect(followers(st)).toBe(3);
    expect(w.warn).toBeGreaterThan(0);
    quorumSim.step(st, [], ctx);
    expect(followers(st)).toBe(1);
    expect(st.stewardLost).toBe(2);
    expect(quorumSim.result({ ...st, tick: st.end, phase: 'done' } as QuorumState).quip).toBe('The stewards thinned your line.');
    expect(st.dels.slice(1, 3).every((d) => d.st === 'in')).toBe(true);
  });

  it('the card says the win plainly and what the next star needs', () => {
    const won = runHeadless(quorumSim, { seed: 2, bot: makeHuman() }).result;
    if (won.grade === 'carried') {
      expect(won.gradeLabel).toBe('Quorum broken');
      expect(won.stats?.find((x) => x.label === 'Next star')?.value).toBe('Finish with 24 s to spare');
    }
    const top = runHeadless(quorumSim, { seed: 2, bot: bots.optimal }).result;
    expect(top.gradeLabel).toBe('Quorum broken');
    expect(top.stats?.find((x) => x.label === 'Next star')).toBeUndefined();
    expect(top.headline).toBeUndefined();
    expect(runHeadless(quorumSim, { seed: 2 }).result.stats?.find((x) => x.label === 'Next star')?.value).toBe('Get 4 out');
  });

  it('idle and wandering bots get no stars', () => {
    for (let seed = 1; seed <= 40; seed++) {
      expect(runHeadless(quorumSim, { seed }).result.grade).toBe('lapsed');
      expect(runHeadless(quorumSim, { seed, bot: bots.wander }).result.grade, `seed ${seed}`).toBe('lapsed');
    }
  });

  it('every follower crosses the doors within 4 s of the line reaching them (no snagging)', () => {
    // Collect everyone (the longest possible line, from the far corners), then the doors.
    const all: Bot<QuorumState, QuorumInput> = (s) => {
      const free = nearestFree(s);
      const p = free ?? DOOR_PT;
      const dx = p.x - s.me.x;
      const dy = p.y - s.me.y;
      const m = Math.hypot(dx, dy) || 1;
      return [{ t: 'stick', x: dx / m, y: dy / m, on: true }];
    };
    for (const bot of [all, bots.optimal, makeHuman(), bots.chaos]) {
      for (let seed = 1; seed <= 15; seed++) {
        const ctx = createContext(seed, 'unity');
        const st = quorumSim.init(ctx);
        st.end = 90 * 60;
        const rng = createRng(seed + 1);
        const since = new Map<number, number>();
        for (let tick = 0; tick < 60 * 60 && st.phase === 'play'; tick++) {
          quorumSim.step(st, bot(st, rng, tick), ctx);
          for (const d of st.dels) {
            if (d.st === 'leaving' && !since.has(d.id)) since.set(d.id, st.tick);
            if (d.st !== 'leaving') since.delete(d.id);
            if (d.st === 'leaving') expect(st.tick - (since.get(d.id) as number), `seed ${seed} del ${d.id}`).toBeLessThanOrEqual(4 * 60);
            // Nobody stands inside the back wall beside the doors.
            if (d.st !== 'leaving' && d.st !== 'out' && d.st !== 'back' && Math.abs(d.x - ROOM.doorX) > DOOR_IN) expect(d.y).toBeGreaterThanOrEqual(ROOM.wallY + WALL_PAD - 0.01);
          }
          if (Math.abs(st.me.x - ROOM.doorX) > DOOR_IN) expect(st.me.y).toBeGreaterThanOrEqual(ROOM.wallY + WALL_PAD - 0.01);
        }
      }
    }
  });

  it('the line trails in a conga, not a clump', () => {
    const ctx = createContext(3, 'unity');
    const st = quorumSim.init(ctx);
    for (const w of st.stewards) w.cool = 1e9;
    // Collect three, then walk straight down for a while.
    for (let tick = 0; tick < 25 * 60 && followers(st) < 3; tick++) {
      const f = nearestFree(st) as { x: number; y: number };
      const dx = f.x - st.me.x;
      const dy = f.y - st.me.y;
      const m = Math.hypot(dx, dy) || 1;
      quorumSim.step(st, [{ t: 'stick', x: dx / m, y: dy / m, on: true }], ctx);
    }
    st.me.x = 90;
    for (let i = 0; i < 90; i++) quorumSim.step(st, [{ t: 'stick', x: i < 60 ? (st.me.y > 200 ? -1 : 1) * 0.6 : 0, y: i < 60 ? 0.8 : 0, on: i < 60 }], ctx);
    const pts = [st.me, ...st.dels.filter((d) => d.st === 'follow').sort((a, b) => a.slot - b.slot)].slice(0, 4);
    expect(pts.length).toBe(4);
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) expect(Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y)).toBeGreaterThan(9);
  });

  it('a returner walks in slowly, pauses 2 s just inside, and can be collected again', () => {
    const ctx = createContext(5, 'unity');
    const st = quorumSim.init(ctx);
    st.dels[9]!.st = 'out';
    st.dels[9]!.at = 0;
    st.exits = 1;
    st.tick = RETURN_FIRST - RETURN_TELL - 1;
    st.me.y = 260;
    st.nextReturn = RETURN_FIRST;
    const tells: string[] = [];
    const ctx2 = { ...ctx, fx: (n: string) => tells.push(n) };
    quorumSim.step(st, [], ctx2);
    // Telegraphed: the doors glow for 1.5 s before they walk in; the counter says "+1 back".
    expect(tells).toContain('incoming');
    expect(st.dels[9]!.st).toBe('out');
    for (let i = 0; i < RETURN_TELL; i++) quorumSim.step(st, [], ctx2);
    const d = st.dels[9]!;
    expect(quorumSim.hud(st).status).toMatch(/\+1 back$/);
    expect(d.st).toBe('back');
    expect(st.returns).toBe(1);
    let walked = 0;
    while (d.pause === 0 && walked < 10 * 60) {
      quorumSim.step(st, [], ctx);
      walked++;
    }
    expect(walked).toBeGreaterThan(1.5 * 60);
    let paused = 0;
    while (d.st === 'back') {
      quorumSim.step(st, [], ctx);
      paused++;
    }
    expect(paused).toBeGreaterThanOrEqual(2 * 60 - 2);
    expect(d.st).toBe('in');
    // Re-collect: walk past them.
    const st2 = quorumSim.init(ctx);
    Object.assign(st2.dels[9]!, { st: 'back', pause: 10, x: RETURN_SPOT.x, y: RETURN_SPOT.y });
    st2.me.x = RETURN_SPOT.x;
    st2.me.y = RETURN_SPOT.y + 10;
    quorumSim.step(st2, [], ctx);
    expect(st2.dels[9]!.st).toBe('follow');
  });

  it('the door dial shows the real rule: it fills to full exactly when someone walks back in, and the count never falls otherwise', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const bot of [makeHuman(), bots.chaos, bots.wander, bots.optimal]) {
        const ctx = createContext(seed, 'unity');
        const st = quorumSim.init(ctx);
        const rng = createRng(seed * 7 + 1);
        let prevNet = 0;
        let prevDial = returnDial(st);
        for (let tick = 0; st.phase === 'play' && tick < 50 * 60; tick++) {
          quorumSim.step(st, bot(st, rng, tick), ctx);
          const net = st.exits - st.returns;
          const dial = returnDial(st);
          if (net < prevNet) {
            // the moment before: the dial was blinking ("tell") and all but full
            expect(prevDial.tell, `seed ${seed} t ${tick}`).toBe(true);
            expect(prevDial.fill, `seed ${seed} t ${tick}`).toBeGreaterThan(0.95);
            expect(net).toBe(prevNet - 1);
          }
          // between returns the dial only ever runs forward
          if (dial.left === prevDial.left && dial.left > 0) {
            expect(dial.fill, `seed ${seed} t ${tick}`).toBeGreaterThanOrEqual(prevDial.fill - 1e-9);
          }
          prevNet = net;
          prevDial = dial;
        }
      }
    }
  });

  it('wall slide: walking the whole wall perimeter and round every seat never snags', () => {
    const ctx = createContext(3, 'unity');
    const st = quorumSim.init(ctx);
    for (const w of st.stewards) w.cool = 1e9;
    st.dels = [];
    const go = (tx: number, ty: number, push: [number, number]): void => {
      // steer to (tx, ty) while also pushing into the wall: progress must never stall
      let stall = 0;
      for (let i = 0; i < 60 * 30 && Math.hypot(st.me.x - tx, st.me.y - ty) > 2; i++) {
        const dx = tx - st.me.x;
        const dy = ty - st.me.y;
        const l = Math.hypot(dx, dy) || 1;
        const x0 = st.me.x;
        const y0 = st.me.y;
        quorumSim.step(st, [{ t: 'stick', x: dx / l + push[0], y: dy / l + push[1], on: true }], ctx);
        stall = Math.hypot(st.me.x - x0, st.me.y - y0) < 0.05 ? stall + 1 : 0;
        expect(stall, `stalled at ${st.me.x.toFixed(1)},${st.me.y.toFixed(1)} heading ${tx},${ty}`).toBeLessThan(10);
        st.tick = Math.min(st.tick, 60);
      }
      expect(Math.hypot(st.me.x - tx, st.me.y - ty)).toBeLessThanOrEqual(2.5);
    };
    const top = ROOM.wallY + WALL_PAD;
    const bot = ROOM.bottom + 6;
    // clockwise along every wall, leaning into it, and into the doorway nook and out again
    go(ROOM.left, top, [-0.5, -0.5]);
    go(ROOM.doorX - DOOR_IN, top, [0, -0.6]);
    go(ROOM.doorX, ROOM.wallY + 5, [0, -0.6]);
    go(ROOM.doorX + DOOR_IN, top, [0.3, -0.6]);
    go(ROOM.right, top, [0, -0.6]);
    go(ROOM.right, bot, [0.6, 0]);
    go(ROOM.left, bot, [0, 0.6]);
    go(ROOM.left, top, [-0.6, 0]);
    // round every seat (nothing drawn there is solid, so a loop round each one is free)
    for (const seat of SEATS_AT) {
      for (let a = 0; a <= 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        const p = confine(seat.x, seat.y, seat.x + Math.cos(ang) * 16, seat.y + Math.sin(ang) * 16, bot);
        go(p.x, p.y, [0, 0]);
      }
    }
    expect(STEWARD_ROWS.length).toBe(2);
  });

  it('returns: none before 12 s, then 8 s apart, at most 3', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const bot of [bots.chaos, makeHuman()]) {
        const run = runHeadless(quorumSim, { seed, bot });
        const backs = run.fx.filter(([, n]) => n === 'back').map(([t]) => t);
        expect(backs.length).toBeLessThanOrEqual(3);
        if (backs[0] !== undefined) expect(backs[0]).toBeGreaterThanOrEqual(12 * 60 - 1);
        for (let i = 1; i < backs.length; i++) expect(backs[i]! - backs[i - 1]!).toBeGreaterThanOrEqual(8 * 60 - 1);
      }
    }
  });

  it('no score chip in play; the counter and the card add up', () => {
    for (const bot of [bots.optimal, makeHuman(), bots.chaos, bots.fail, bots.wander]) {
      for (let seed = 1; seed <= 10; seed++) {
        const run = runHeadless(quorumSim, { seed, bot });
        expect(quorumSim.hud(run.state).score).toBeNull();
        expect(toGo(run.state)).toBe(Math.max(0, NEEDED - (run.state.exits - run.state.returns)));
        if (!run.state.won) expect(run.result.score).toBe(50 * (run.state.exits - run.state.returns));
        if (!run.state.won) expect(run.result.headline).toBeUndefined();
        expect(run.state.returns).toBeLessThanOrEqual(3);
        expect(PEOPLE - peopleIn(run.state)).toBe(run.state.exits - run.state.returns);
      }
    }
  });

  it('the fail bot ends lapsed', () => {
    const run = runHeadless(quorumSim, { seed: 3, bot: bots.fail });
    expect(run.result.grade).toBe('lapsed');
    expect(run.result.score).toBe(0);
  });

  it('extra time stretches the clock by half', () => {
    const run = runHeadless(quorumSim, { seed: 5, extraTime: true });
    expect(run.seconds).toBeCloseTo(67.5, 0);
  });

  it('survives random input on many seeds', () => {
    for (let seed = 100; seed < 130; seed++) {
      const run = runHeadless(quorumSim, { seed, bot: bots.chaos });
      expect(run.result.score).toBeGreaterThanOrEqual(0);
      expect(run.result.quip.split(/\s+/).length).toBeLessThanOrEqual(12);
    }
  });

  it('only emits moments it declares, and every declared moment is reachable', () => {
    const declared = Object.keys(meta.moments).map((k) => `quorum:${k}`);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      for (const bot of [bots.optimal, bots.fail, bots.chaos]) {
        for (const m of runHeadless(quorumSim, { seed, bot }).result.moments ?? []) {
          expect(declared).toContain(m);
          seen.add(m);
        }
      }
    }
    for (const k of ['quorum:inquorate', 'quorum:stood-outside']) expect(seen).toContain(k);
  });

  it("exactly half at the bell gives Schrodinger's quorum", () => {
    const ctx = createContext(4, 'unity');
    const st = quorumSim.init(ctx);
    st.tick = st.end - 1;
    st.nextReturn = st.end + 100;
    for (const d of st.dels.slice(0, 5)) d.st = 'out';
    quorumSim.step(st, [], ctx);
    const r = quorumSim.result(st);
    expect(r.gradeLabel).toBe("Schrodinger's quorum");
    expect(r.grade).toBe('amended');
    expect(r.moments).toContain('quorum:schrodinger');
  });
  it('a 0-star round never outscores a 1-star one', () => {
    let maxLapsed = 0;
    let minAmended = Infinity;
    for (const bot of [bots.chaos, bots.fail, bots.wander]) {
      for (let seed = 1; seed <= 20; seed++) {
        const r = runHeadless(quorumSim, { seed, bot }).result;
        if (r.grade === 'lapsed') maxLapsed = Math.max(maxLapsed, r.score);
        if (r.grade === 'amended') minAmended = Math.min(minAmended, r.score);
      }
    }
    expect(maxLapsed).toBeLessThanOrEqual(150);
    expect(minAmended).toBeGreaterThanOrEqual(200);
  });

  it('bot results by grade (tuning record)', () => {
    const out: string[] = [];
    for (const b of ['optimal', 'human'] as const) {
      const r: string[] = [];
      for (let seed = 1; seed <= 20; seed++) {
        const x = runHeadless(quorumSim, { seed, bot: bots[b] });
        r.push(`${x.result.grade[0]}${Math.round(x.seconds)}:${x.result.score}`);
      }
      out.push(`${b} ${r.join(' ')}`);
    }
    if (process.env.QUORUM_TUNE) require('fs').writeFileSync(process.env.QUORUM_TUNE, out.join('\n'));
  });
});
