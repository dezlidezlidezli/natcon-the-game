#!/usr/bin/env node
// Flicker guard. Static screenshots miss anything that flashes from one frame to the next, so this
// takes over requestAnimationFrame, steps the game one frame at a time against a running server
// (default http://localhost:5173/, override with NATCON_URL) and reads back every consecutive
// frame (WebGL + tag + UI layers composited at device pixels). It fails on:
//   - BLIPS: a clump of pixels that changes and is back to exactly what it was one or two frames
//     later (z-fighting, snap popping, an outline, shadow, label or dither switching on and off);
//   - STROBES: a third of the screen or more changing and changing back within three frames
//     (blank or black flashes on a scene change);
//   - JITTER: a text label that moves and moves back within two frames (placement thrash).
// Motion would look like blips (a 1 px line crossing a pixel), so every burst is filmed in slow
// motion: the hub runs under `?hubslow=`, minigames are stepped in small time slices. Intended
// animation here is chunky (2 to 4 Hz steps, slides), which never reverts inside two frames.
//
//   npm run dev -- --port 5173 &   node tests/e2e/flicker.cjs
//   FLICKER_ONLY=hub-walk,checkin FLICKER_SHOTS=/tmp/flk node tests/e2e/flicker.cjs
//
// FLICKER_SHOTS saves a before / blip / after strip (and the full blip frame) for each failure.
// Playwright + Chromium are preinstalled globally: never npm install them.

const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const URL_ = process.env.NATCON_URL || 'http://localhost:5173/';
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const [VW, VH] = (process.env.FLICKER_VIEWPORT || '390x844').split('x').map(Number);
const SHOTS = process.env.FLICKER_SHOTS || '';
const VERBOSE = !!process.env.FLICKER_VERBOSE;
const GAMES = ['checkin', 'cog', 'bizcomm', 'media', 'quorum', 'chant'];
const only = process.env.FLICKER_ONLY ? process.env.FLICKER_ONLY.split(',') : null;
/** Blip clump size that fails, in device pixels inside one 24 px cell in one frame (a world texel is 9). */
const CELL = 24;
const HOT = Number(process.env.FLICKER_HOT) || 27;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Known, intended one-frame changes: [target prefix, reason, test(cell)]. Cells are
 * { x, y, n, frame } in device pixels. Keep this list short and specific.
 */
let PLAYER_BOX = null; // device px, set before each hub-walk judge
const WHITELIST = [
  [
    'hub-walk',
    // The hub renders the world from a texel-snapped camera and scrolls the low-res picture by
    // whole DEVICE pixels (no shimmer, no judder). A body that moves with the camera can only sit
    // at whole render texels (s device px) plus that shared scroll, so against the gliding world
    // its edges step -1, -1, +s px and repeat: a small sawtooth that this filmed-in-slow-motion
    // check reads as blips (both camera modes have it; only a separately composited actor layer
    // would remove it). Tolerated on the walking player's own body, ring and the YOU marker above it, nowhere else.
    'walking player edge sawtooth (sub-texel scroll)',
    (c) => !!PLAYER_BOX && c.x + CELL > PLAYER_BOX.x0 && c.x < PLAYER_BOX.x1 && c.y + CELL > PLAYER_BOX.y0 && c.y < PLAYER_BOX.y1,
  ],
];

/** Installed before any page script: a steppable rAF clock and a frame recorder. */
function initScript() {
  const realRAF = window.requestAnimationFrame.bind(window);
  let queue = [];
  let manual = false;
  let vnow = 0;
  let seq = 0;
  window.requestAnimationFrame = (cb) => {
    queue.push(cb);
    return ++seq;
  };
  window.cancelAnimationFrame = () => {};
  const run = (t) => {
    vnow = t;
    const q = queue;
    queue = [];
    for (const cb of q) {
      try {
        cb(t);
      } catch (err) {
        console.error(err);
      }
    }
  };
  const pump = (t) => {
    realRAF(pump);
    if (!manual) run(Math.max(t, vnow + 1));
  };
  realRAF(pump);
  let cap = null;
  let frames = [];
  let texts = [];
  const grab = () => {
    const layers = [...document.querySelectorAll('canvas.nc-layer')];
    const a = layers[0];
    if (!a) return null;
    if (!cap || cap.width !== a.width || cap.height !== a.height) {
      cap = document.createElement('canvas');
      cap.width = a.width;
      cap.height = a.height;
    }
    const g = cap.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#17120e';
    g.fillRect(0, 0, cap.width, cap.height);
    for (const c of layers) if (getComputedStyle(c).visibility !== 'hidden' && c.width) g.drawImage(c, 0, 0);
    return new Uint32Array(g.getImageData(0, 0, cap.width, cap.height).data.buffer);
  };
  window.__flk = {
    freeze() {
      manual = true;
    },
    free() {
      manual = false;
    },
    /** Advance `n` frames of `dt` ms; record them when `rec`. */
    step(n, dt, rec) {
      for (let i = 0; i < n; i++) {
        if (rec) globalThis.__ncClip = [];
        run(vnow + dt);
        if (rec) {
          const f = grab();
          if (f) {
            frames.push(f);
            texts.push((globalThis.__ncClip || []).map((r) => ({ text: r.text, x: r.x, y: r.y, cw: r.cw })));
          }
          globalThis.__ncClip = null;
        }
      }
      return frames.length;
    },
    reset() {
      frames = [];
      texts = [];
    },
    analyse(CELL) {
      const N = frames.length;
      if (N < 4) return { N, cells: [], strobes: [], jitter: [], W: 0, H: 0 };
      const W = cap.width;
      const H = cap.height;
      const cw = Math.ceil(W / CELL);
      const ch = Math.ceil(H / CELL);
      const cells = new Map();
      const changed = new Float32Array(N);
      const reverted = new Float32Array(N);
      for (let i = 1; i < N - 1; i++) {
        const p = frames[i - 1];
        const c = frames[i];
        const n1 = frames[i + 1];
        const n2 = frames[Math.min(N - 1, i + 2)];
        const n3 = frames[Math.min(N - 1, i + 3)];
        const count = new Uint16Array(cw * ch);
        let ch1 = 0;
        let rv = 0;
        for (let y = 0; y < H; y++) {
          const row = y * W;
          const cy = ((y / CELL) | 0) * cw;
          for (let x = 0; x < W; x++) {
            const k = row + x;
            if (c[k] === p[k]) continue;
            ch1++;
            if (n1[k] === p[k] || n2[k] === p[k]) count[cy + ((x / CELL) | 0)]++;
            if (n1[k] === p[k] || n2[k] === p[k] || n3[k] === p[k]) rv++;
          }
        }
        changed[i] = ch1 / (W * H);
        reverted[i] = rv / (W * H);
        for (let q = 0; q < count.length; q++) {
          if (!count[q]) continue;
          const e = cells.get(q);
          if (!e || count[q] > e.n) cells.set(q, { x: (q % cw) * CELL, y: ((q / cw) | 0) * CELL, n: count[q], frame: i, times: (e ? e.times : 0) + 1 });
          else e.times++;
        }
      }
      const strobes = [];
      for (let i = 1; i < N - 1; i++) if (reverted[i] > 0.33) strobes.push({ frame: i, changed: changed[i], reverted: reverted[i] });
      // label jitter: the same text (on the same grid) at A, then B, then A again within two frames
      const jitter = [];
      const pos = (i, t) => texts[i].filter((r) => r.text === t.text && r.cw === t.cw);
      for (let i = 1; i < N - 1; i++) {
        for (const t of texts[i]) {
          const before = pos(i - 1, t);
          if (before.length !== 1 || pos(i, t).length !== 1) continue;
          const b = before[0];
          if (b.x === t.x && b.y === t.y) continue;
          for (const j of [i + 1, i + 2]) {
            if (j >= N) continue;
            const a = pos(j, t);
            if (a.length === 1 && a[0].x === b.x && a[0].y === b.y) {
              jitter.push({ text: t.text, frame: i, from: [b.x, b.y], to: [t.x, t.y] });
              break;
            }
          }
        }
        // shown, hidden, shown
        for (const b of texts[i - 1]) {
          if (pos(i - 1, b).length !== 1 || pos(i, b).length !== 0) continue;
          const a = pos(i + 1, b);
          if (a.length === 1) jitter.push({ text: b.text, frame: i, from: [b.x, b.y], to: 'hidden' });
        }
      }
      let total = 0;
      for (const c of cells.values()) total += c.n * c.times;
      return { N, W, H, total, cells: [...cells.values()].sort((a, b) => b.n - a.n).slice(0, 40), strobes, jitter };
    },
    /** A zoomed strip (frame-1, frame, frame+1) around a cell, and optionally the whole frame. */
    strip(frame, x, y, size, whole) {
      const W = cap.width;
      const H = cap.height;
      const put = (i) => {
        const g = cap.getContext('2d');
        const id = g.createImageData(W, H);
        new Uint32Array(id.data.buffer).set(frames[Math.max(0, Math.min(frames.length - 1, i))]);
        g.putImageData(id, 0, 0);
      };
      if (whole) {
        put(frame);
        return cap.toDataURL('image/png');
      }
      const x0 = Math.max(0, Math.min(W - size, x - size / 2));
      const y0 = Math.max(0, Math.min(H - size, y - size / 2));
      const out = document.createElement('canvas');
      const Z = 2;
      out.width = size * Z * 3 + 8;
      out.height = size * Z;
      const og = out.getContext('2d');
      og.imageSmoothingEnabled = false;
      og.fillStyle = '#f0f';
      og.fillRect(0, 0, out.width, out.height);
      for (let k = 0; k < 3; k++) {
        put(frame - 1 + k);
        og.drawImage(cap, x0, y0, size, size, k * (size * Z + 4), 0, size * Z, size * Z);
      }
      return out.toDataURL('image/png');
    },
  };
}

const results = [];
let shotN = 0;

/** Analyse the recorded burst and file the result under `name`. */
async function judge(page, target, name) {
  const res = await page.evaluate((c) => window.__flk.analyse(c), CELL);
  const fails = [];
  // a clump of 6 world pixels once, or of 3 that blinks twice or more
  const hot = res.cells.filter((c) => c.n >= HOT * 2 || (c.n >= HOT && c.times >= 2));
  const kept = [];
  for (const c of hot) {
    const w = WHITELIST.find(([prefix, , test]) => name.startsWith(prefix) && test(c, res));
    if (w && VERBOSE) console.log(`     (whitelisted ${c.n}@${c.x},${c.y}: ${w[1]})`);
    if (!w) kept.push(c);
  }
  if (kept.length) {
    const top = kept[0];
    fails.push(`${kept.length} blinking region(s); worst ${top.n} px at ${top.x},${top.y} (device px) in frame ${top.frame}, ${top.times} time(s)`);
  }
  for (const s of res.strobes) fails.push(`strobe: ${Math.round(s.reverted * 100)}% of the screen changed and changed back at frame ${s.frame}`);
  const seen = new Set();
  for (const j of res.jitter) {
    const k = `label "${j.text}" ${j.to === 'hidden' ? 'hid for one frame' : `jumped ${j.from} -> ${j.to} and back`}`;
    if (!seen.has(k)) fails.push(k + ` (frame ${j.frame})`);
    seen.add(k);
  }
  if (res.N < 4) fails.push('no frames recorded');
  if (SHOTS && (kept.length || res.strobes.length || VERBOSE)) {
    fs.mkdirSync(SHOTS, { recursive: true });
    const list = kept.length ? kept.slice(0, 3) : res.strobes.length ? [{ x: res.W / 2, y: res.H / 2, frame: res.strobes[0].frame }] : res.cells.slice(0, 1);
    for (const c of list) {
      const base = path.join(SHOTS, `${String(++shotN).padStart(2, '0')}-${name.replace(/[^a-z0-9]+/gi, '-')}-f${c.frame}`);
      const strip = await page.evaluate(([f, x, y]) => window.__flk.strip(f, x, y, 200, false), [c.frame, c.x + CELL / 2, c.y + CELL / 2]);
      fs.writeFileSync(base + '-strip.png', Buffer.from(strip.split(',')[1], 'base64'));
      if (c === list[0]) {
        const whole = await page.evaluate(([f]) => window.__flk.strip(f, 0, 0, 0, true), [c.frame]);
        fs.writeFileSync(base + '-full.png', Buffer.from(whole.split(',')[1], 'base64'));
      }
    }
  }
  if (VERBOSE) console.log(`     ${name}: ${res.N} frames, blip mass ${res.total}, top cells ${res.cells.slice(0, 5).map((c) => `${c.n}@${c.x},${c.y}f${c.frame}x${c.times}`).join(' ')}`);
  results.push({ name, fails, quiet: res.cells.length ? res.cells[0].n : 0 });
  await page.evaluate(() => window.__flk.reset());
}

/** Record `n` frames of `dt` ms, yielding to the page between chunks so promises and loads settle. */
async function record(page, n, dt, rec = true) {
  const chunk = rec ? 4 : 16;
  for (let done = 0; done < n; done += chunk) {
    await page.evaluate(([k, d, r]) => window.__flk.step(k, d, r), [Math.min(chunk, n - done), dt, rec]);
  }
}

async function open(browser, query, errors) {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(initScript);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.add('page error: ' + String(e).slice(0, 160)));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/GPU stall/.test(m.text())) errors.add('console: ' + m.text().slice(0, 160));
  });
  await page.goto(URL_ + query, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 20000 });
  return { ctx, page };
}

const hubState = (page) => page.evaluate(() => window.__natconHub.state());

/** Tap through the title card and the first-visit set-up ("Just play") until the hub is walkable. */
async function hubWalkMode(page) {
  for (let i = 0; i < 12; i++) {
    const st = await hubState(page);
    if (st.mode === 'walk' && !st.screen && !st.modal) return true;
    for (const id of ['title-play', 'su-just']) {
      const box = await page.evaluate((k) => {
        const b = document.querySelector(`button.nc-hit[data-ui="${k}"]`);
        if (!b || getComputedStyle(b).display === 'none') return null;
        const r = b.getBoundingClientRect();
        return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null;
      }, id);
      if (box) {
        await page.mouse.click(box[0], box[1]);
        break;
      }
    }
    await sleep(500);
  }
  return false;
}

// ------------------------------------------------------------------ scenarios

const ALL_SPOTS = [
  ['spawn', -14, -22.6],
  ['lake', 4.5, -14.5],
  ['quad', 6, 18],
  ['residences', 10, -37],
  ['hq', 13, 22],
  ['paddock', -13, -5],
  ['carpark', 24, 21],
];
const spotFilter = process.env.FLICKER_SPOTS ? process.env.FLICKER_SPOTS.split(',') : null;
const SPOTS = ALL_SPOTS.filter(([n]) => !spotFilter || spotFilter.includes(n));
/** Walking bursts are slow to film: four areas by default, all with FLICKER_SPOTS. */
const WALK_SPOTS = spotFilter ? SPOTS : SPOTS.slice(0, 4);
const DIRS = [
  ['n', 0, -1],
  ['e', 1, 0],
  ['s', 0, 1],
  ['w', -1, 0],
];

async function hubTitle(browser) {
  const errors = new Set();
  const { ctx, page } = await open(browser, '', errors);
  await sleep(1500);
  await page.evaluate(() => window.__flk.freeze());
  // the title camera drifts slowly over the campus: static geometry must not crawl or pop
  await record(page, 60, 16.7, false);
  await record(page, 40, 16.7);
  await judge(page, 'hub', 'hub-title drift');
  await page.evaluate(() => window.__flk.free());
  await ctx.close();
  return errors;
}

async function prepHub(browser, query, errors) {
  const first = await open(browser, query, errors);
  await sleep(400);
  if (!(await hubWalkMode(first.page))) errors.add('could not reach walk mode in the hub');
  return first;
}

async function hubStill(browser) {
  const errors = new Set();
  const { ctx, page } = await prepHub(browser, '?hubslow=0.2', errors);
  for (const [name, x, z] of SPOTS) {
    await page.evaluate(([a, b]) => window.__natconHub.tp(a, b), [x, z]);
    await page.evaluate(() => window.__flk.freeze());
    await record(page, 40, 50, false);
    await record(page, 40, 16.7);
    await judge(page, 'hub', `hub-still ${name}`);
    await page.evaluate(() => window.__flk.free());
  }
  await ctx.close();
  return errors;
}

async function hubWalk(browser) {
  const errors = new Set();
  // 0.05: the player covers a world-grid pixel in about eight frames, so a pixel-wide line
  // crossing a pixel is never mistaken for a blip
  const { ctx, page } = await prepHub(browser, `?hubslow=0.05${process.env.FLICKER_QUERY || ''}`, errors);
  for (const [name, x, z] of WALK_SPOTS) {
    for (const [dn, dx, dy] of DIRS) {
      await page.evaluate(([a, b]) => window.__natconHub.tp(a, b), [x, z]);
      await page.evaluate(() => window.__flk.freeze());
      const cx = VW / 2;
      const cy = VH * 0.7;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + dx * 60, cy + dy * 60, { steps: 3 });
      await record(page, 120, 50, false); // 0.3 s of game time: up to speed, camera trailing
      await record(page, 48, 16.7);
      await page.mouse.up();
      PLAYER_BOX = await page.evaluate(() => {
        const h = window.__natconHub;
        const a = h.screen('player', 0);
        const b = h.screen('player', 2.1);
        return { x0: Math.min(a[0], b[0]) - 72, x1: Math.max(a[0], b[0]) + 72, y0: Math.min(a[1], b[1]) - 72, y1: Math.max(a[1], b[1]) + 40 };
      });
      await judge(page, 'hub', `hub-walk ${name} ${dn}`);
      PLAYER_BOX = null;
      await page.evaluate(() => window.__flk.free());
      await sleep(50);
    }
  }
  await ctx.close();
  return errors;
}

/** Walk into a door: entry cutscene, wipe, the minigame's first frames, then the walk back out. */
async function hubDoor(browser, id) {
  const errors = new Set();
  const { ctx, page } = await prepHub(browser, '?hubslow=0.25&hubautoplay=win', errors);
  const door = await page.evaluate((mg) => {
    const s = window.__natconHub;
    return s.door ? s.door(mg) : null;
  }, id);
  if (!door) {
    errors.add('window.__natconHub.door missing');
    await ctx.close();
    return errors;
  }
  // stand outside the re-arm ring, then walk at the door
  await page.evaluate(([a, b]) => window.__natconHub.tp(a, b), [door.x + door.nx * 3.6, door.z + door.nz * 3.6]);
  await page.evaluate(() => window.__flk.freeze());
  await record(page, 20, 16.7, false);
  const cx = VW / 2;
  const cy = VH * 0.7;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - door.nx * 60, cy - door.nz * 60, { steps: 3 });
  let entered = false;
  for (let i = 0; i < 60 && !entered; i++) {
    await record(page, 4, 16.7, false);
    entered = (await hubState(page)).mode === 'enter';
  }
  await page.mouse.up();
  if (!entered) errors.add(`never entered the ${id} door`);
  // the cutscene in slow motion (about 1.3 s of game time), then the hand-over to the minigame
  for (let burst = 0; burst < 8 && entered; burst++) {
    await record(page, 48, 16.7);
    await judge(page, 'door', `door-enter ${id} part ${burst + 1}`);
    await sleep(60);
    const gone = await page.evaluate(() => !window.__natconHub || window.__natconHub.state().mode === 'busy').catch(() => true);
    if (gone && burst >= 5) break;
  }
  // run the round out at speed, then film the walk back out of the door
  await page.evaluate(() => window.__flk.free());
  let back = false;
  for (let i = 0; i < 900 && !back; i++) {
    await sleep(100);
    if (i % 10 === 9) await page.mouse.click(VW / 2, VH * 0.855).catch(() => {});
    back = await page.evaluate(() => window.__natconHub.state().mode === 'exit').catch(() => false);
    if (back) await page.evaluate(() => window.__flk.freeze());
  }
  if (!back) errors.add(`never came back out of the ${id} door`);
  for (let burst = 0; burst < 7 && back; burst++) {
    await record(page, 48, 16.7);
    await judge(page, 'door', `door-exit ${id} part ${burst + 1}`);
  }
  await ctx.close();
  return errors;
}

async function minigame(browser, id) {
  const errors = new Set();
  const { ctx, page } = await open(browser, `?mg=${id}&seed=7&faction=unity&skip=1&autoplay=win`, errors);
  await page.evaluate(() => window.__flk.freeze());
  // the first frames of the round (scene change), then bursts through the round in slow motion
  await record(page, 48, 16.7);
  await judge(page, id, `${id} start`);
  for (let b = 0; b < 6; b++) {
    await record(page, 110, 16.7, false); // ~1.8 s of play at speed
    await record(page, 40, 4);
    await judge(page, id, `${id} play ${b + 1} (slow)`);
    await record(page, 24, 16.7);
    await judge(page, id, `${id} play ${b + 1}`);
  }
  await page.evaluate(() => window.__flk.free());
  await ctx.close();
  return errors;
}

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  const want = (k) => !only || only.includes(k);
  const run = async (key, fn) => {
    if (!want(key)) return;
    const t0 = Date.now();
    let errors;
    try {
      errors = await fn();
    } catch (err) {
      errors = new Set(['did not run: ' + String(err).split('\n')[0].slice(0, 200)]);
    }
    if (errors.size) results.push({ name: key, fails: [...errors], quiet: 0 });
    if (VERBOSE) console.log(`  (${key}: ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  };
  await run('hub-title', () => hubTitle(browser));
  await run('hub-still', () => hubStill(browser));
  await run('hub-walk', () => hubWalk(browser));
  for (const id of ['checkin', 'media']) await run('door', () => hubDoor(browser, id));
  for (const id of GAMES) await run(id, () => minigame(browser, id));
  await browser.close();
  let failed = 0;
  for (const r of results) {
    if (!r.fails.length) console.log(`ok   ${r.name}${VERBOSE ? ` (largest blip ${r.quiet} px)` : ''}`);
    for (const f of r.fails) {
      failed++;
      console.error(`FAIL ${r.name}: ${f}`);
    }
  }
  if (failed) {
    console.error(`\n${failed} flicker problem(s)`);
    process.exit(1);
  }
  console.log('\nflicker guard passed');
})();
