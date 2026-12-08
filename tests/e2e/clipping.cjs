#!/usr/bin/env node
// Clipping guard. Loads the hub and every registered minigame (autoplay) at four phone viewports
// against a running server (default http://localhost:5173/, override with NATCON_URL) and fails on:
//   - console / page errors and WebGL errors,
//   - a blank or near single-colour frame,
//   - text drawn (partly) off the visible screen,
//   - two texts that sit on top of each other in two samples a second apart (labels covering
//     labels; a single-sample overlap such as a score popup is only a warning),
//   - a tappable UI button (.nc-hit) that is partly off screen.
// Text rects come from the `globalThis.__ncClip` hook in src/view/render/font.ts (drawText).
//
//   npm run dev -- --port 5173 &   node tests/e2e/clipping.cjs
//   CLIP_ONLY=checkin,hub CLIP_VIEWPORTS=390x844 CLIP_SHOTS=/tmp/clip node tests/e2e/clipping.cjs
//
// Playwright + Chromium are preinstalled globally: never npm install them.

const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const URL_ = process.env.NATCON_URL || 'http://localhost:5173/';
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const VIEWPORTS = (process.env.CLIP_VIEWPORTS || '375x667,390x844,430x932,360x780').split(',').map((s) => s.split('x').map(Number));
const MG_DIR = path.resolve(__dirname, '../../src/minigames');
const registered = fs.readdirSync(MG_DIR).filter((d) => fs.existsSync(path.join(MG_DIR, d, 'index.ts')));
const only = process.env.CLIP_ONLY ? process.env.CLIP_ONLY.split(',') : null;
const TARGETS = ['hub', ...registered].filter((t) => !only || only.includes(t));
const SHOTS = process.env.CLIP_SHOTS || '';
/** Sample times in ms after the first frame. Consecutive samples are 1 s apart in pairs. */
const SAMPLES = [1500, 2500, 6000, 7000, 11000, 12000];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One frame of drawText rects, plus canvas geometry and hit buttons. Runs in the page. */
async function sample(page) {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        // rAF callbacks run in registration order and the app loop re-registers first, so this
        // arms the log after one app frame and reads it after exactly one more.
        requestAnimationFrame(() => {
          globalThis.__ncClip = [];
          requestAnimationFrame(() => {
            const recs = globalThis.__ncClip || [];
            globalThis.__ncClip = null;
            const c = document.querySelector('canvas.nc-layer');
            const hits = [...document.querySelectorAll('button.nc-hit')]
              .map((b) => ({ id: b.dataset.ui, r: b.getBoundingClientRect(), shown: getComputedStyle(b).display !== 'none' }))
              .filter((h) => h.shown && h.r.width > 0)
              .map((h) => ({ id: h.id, x: h.r.left, y: h.r.top, w: h.r.width, h: h.r.height }));
            resolve({ recs, DW: c ? c.width : 0, DH: c ? c.height : 0, vw: innerWidth, vh: innerHeight, hits });
          });
        });
      }),
  );
}

/** Fraction of the most common colour and the number of distinct colours in a screenshot. */
async function frameStats(page, png) {
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(img, 0, 0, 64, 128);
    const d = g.getImageData(0, 0, 64, 128).data;
    const n = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      n.set(k, (n.get(k) || 0) + 1);
    }
    return { colours: n.size, top: Math.max(...n.values()) / (d.length / 4) };
  }, png.toString('base64'));
}

/** Integer scale s with ceil(DW/s) == cw and ceil(DH/s) == ch, or 0 (a sprite cache, not a layer). */
function gridScale(rec, DW, DH) {
  for (let s = 1; s <= 12; s++) if (Math.ceil(DW / s) === rec.cw && Math.ceil(DH / s) === rec.ch) return s;
  return 0;
}

const overlap = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 * a.s && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2 * a.s;

/** Check one sample; returns { problems, pairs } with rects converted to device pixels. */
function check(snap) {
  const problems = [];
  const rects = [];
  for (const r of snap.recs) {
    const s = gridScale(r, snap.DW, snap.DH);
    if (!s) continue;
    const visW = Math.floor(snap.DW / s);
    const visH = Math.floor(snap.DH / s);
    if (r.x < 0 || r.y < 0 || r.x + r.w > visW || r.y + r.h > visH)
      problems.push(`text off screen: "${r.text}" at ${r.x},${r.y} ${r.w}x${r.h} (visible ${visW}x${visH})`);
    rects.push({ text: r.text, s, x: r.x * s, y: r.y * s, w: r.w * s, h: r.h * s });
  }
  const pairs = [];
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      if (a.text === b.text && Math.abs(a.x - b.x) <= 2 * a.s && Math.abs(a.y - b.y) <= 2 * a.s) continue; // hand-made shadow
      if (overlap(a, b)) pairs.push(`"${a.text}" overlaps "${b.text}"`);
    }
  }
  const dpr = snap.DW / snap.vw;
  for (const h of snap.hits) {
    if (h.x < -0.5 || h.y < -0.5 || h.x + h.w > snap.vw + 0.5 || h.y + h.h > snap.vh + 0.5) problems.push(`button "${h.id}" partly off screen (${Math.round(h.x)},${Math.round(h.y)} ${Math.round(h.w)}x${Math.round(h.h)} css px, dpr ${dpr})`);
  }
  return { problems, pairs: [...new Set(pairs)] };
}

/** Thrown when the page reloaded under us (dev-server HMR) or the machine stalled: retry the job. */
class Retry extends Error {}

async function attempt(browser, target, w, h) {
  const name = `${target} ${w}x${h}`;
  const fails = new Set();
  const warns = new Set();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    const t = m.text();
    if (/GPU stall due to ReadPixels/.test(t)) return; // screenshot readback under SwiftShader
    if (m.type() === 'error' || /WebGL|GL_INVALID|GL ERROR/i.test(t)) fails.add('console: ' + t.slice(0, 160));
  });
  page.on('pageerror', (e) => fails.add('page error: ' + String(e).slice(0, 160)));
  try {
    const url = target === 'hub' ? URL_ : `${URL_}?mg=${target}&seed=7&faction=unity&skip=1&autoplay=win`;
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 15000 });
    await page.evaluate(() => (globalThis.__clipMark = 1));
    const alive = () => page.evaluate(() => globalThis.__clipMark === 1).catch(() => false);
    const t0 = Date.now();
    let prevPairs = null;
    for (let i = 0; i < SAMPLES.length; i++) {
      await sleep(Math.max(0, SAMPLES[i] - (Date.now() - t0)));
      // the hub opens on its title card: tap through it after the first pair of samples
      if (target === 'hub' && i === 2) {
        await page.mouse.click(w / 2, h * 0.855);
        await sleep(1200);
      }
      let snap;
      let png;
      try {
        snap = await sample(page);
        png = await page.screenshot({ timeout: 20000 });
      } catch (err) {
        throw new Retry(String(err).split('\n')[0]);
      }
      if (!(await alive())) throw new Retry('page reloaded');
      const res = check(snap);
      for (const p of res.problems) fails.add(p);
      const paired = i % 2 === 1;
      for (const p of res.pairs) {
        if (paired && prevPairs && prevPairs.includes(p)) fails.add('text ' + p);
        else warns.add('text ' + p + ' (one sample)');
      }
      prevPairs = res.pairs;
      if (SHOTS) {
        fs.mkdirSync(SHOTS, { recursive: true });
        fs.writeFileSync(path.join(SHOTS, `${target}-${w}x${h}-${i}.png`), png);
      }
      const st = await frameStats(page, png);
      if (st.colours < 6 || st.top > 0.9) fails.add(`blank frame at ${SAMPLES[i]} ms (${st.colours} colours, ${Math.round(st.top * 100)}% one colour)`);
    }
  } catch (err) {
    await ctx.close();
    if (err instanceof Retry) throw err;
    if (/context was destroyed|navigation|Timeout|Target closed/i.test(String(err))) throw new Retry(String(err).split('\n')[0].slice(0, 120));
    fails.add('did not run: ' + String(err).slice(0, 200));
    return { name, fails: [...fails], warns: [...warns] };
  }
  await ctx.close();
  for (const f of fails) for (const wn of [...warns]) if (wn.startsWith(f)) warns.delete(wn);
  return { name, fails: [...fails], warns: [...warns] };
}

async function runOne(browser, target, w, h) {
  let why = '';
  for (let n = 0; n < 3; n++) {
    try {
      return await attempt(browser, target, w, h);
    } catch (err) {
      if (!(err instanceof Retry)) throw err;
      why = err.message;
    }
  }
  return { name: `${target} ${w}x${h}`, fails: [`did not run after 3 tries (${why}); is something else reloading the dev server?`], warns: [] };
}

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  const jobs = [];
  for (const t of TARGETS) for (const [w, h] of VIEWPORTS) jobs.push([t, w, h]);
  const results = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(Number(process.env.CLIP_JOBS) || 3, jobs.length) }, async () => {
      while (next < jobs.length) {
        const [t, w, h] = jobs[next++];
        results.push(await runOne(browser, t, w, h));
      }
    }),
  );
  await browser.close();
  results.sort((a, b) => a.name.localeCompare(b.name));
  let failed = 0;
  for (const r of results) {
    if (!r.fails.length) console.log('ok   ' + r.name);
    for (const f of r.fails) {
      failed++;
      console.error(`FAIL ${r.name}: ${f}`);
    }
    for (const wn of r.warns) console.log(`warn ${r.name}: ${wn}`);
  }
  if (failed) {
    console.error(`\n${failed} clipping problem(s)`);
    process.exit(1);
  }
  console.log('\nclipping guard passed');
})();
