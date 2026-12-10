#!/usr/bin/env node
// Host cards (tutorial / result) against a running server (NATCON_URL, default http://localhost:5173/).
// Playwright + Chromium are preinstalled globally: never npm install them.
//
//   npx vite --port 5173 &   node tests/e2e/cards.cjs [mg,mg,...]
//
// Checks, per minigame:
// - the tutorial card's Play button never moves after it appears, and a tap 0.4 s after the card
//   appears starts the round (play-test: a tap at ~1.5 s used to do nothing);
// - behind the tutorial and result cards nothing of the minigame's own 2D layer is drawn: every
//   UI-layer pixel outside the card is the plain modal dim, and the world-tag layer is empty;
// - screenshots of both states (docs/screens/cards-<mg>-intro.png / -result.png, 390x844 @3x);
// - the press guard (src/view/kit/ui.ts PressGuard), on the first game listed: a finger held from
//   gameplay through the result card blocks every press until it lifts, and rapid tapping at the
//   Replay position from before the card appears never replays within 0.8 s of the card; a tap
//   right after a quick drag still presses (buttons fire on pointer-up, not on click).

const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const URL_ = process.env.NATCON_URL || 'http://localhost:5173/';
const OUT = process.env.NATCON_SHOTS || path.resolve(__dirname, '../../docs/screens');
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const GAMES = (process.argv[2] || 'checkin,cog,bizcomm,keytowel,dining,quorum,media').split(',');

let failures = 0;
const fail = (m) => {
  failures++;
  console.error('FAIL ' + m);
};
const ok = (m) => console.log('ok   ' + m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Records when the result card's Replay button first exists (performance.now ms). */
function recordResult() {
  window.__resAt = 0;
  window.__lastDown = 0;
  window.__firedBy = 0;
  addEventListener('pointerdown', () => {
    window.__lastDown = performance.now();
    // Replay may reload the page: keep when the last press began, relative to the card
    if (window.__resAt) sessionStorage.setItem('cardsLastPress', String(window.__lastDown - window.__resAt));
  }, true);
  const tick = () => {
    const up = !!document.querySelector('[data-ui="res-again"]');
    if (!window.__resAt && up) window.__resAt = performance.now();
    // the card went away: remember when the press that closed it began
    if (window.__resAt && !up && !window.__firedBy) window.__firedBy = window.__lastDown;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Records the Play button's position on every frame from the moment it exists. */
function recordPlay() {
  window.__playGeo = [];
  let t0 = 0;
  const tick = () => {
    const b = document.querySelector('[data-ui="tut-play"]');
    if (b) {
      if (!t0) t0 = performance.now();
      window.__playGeo.push(`${b.style.left},${b.style.top},${b.style.width},${b.style.height}`);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Pixels of the UI layer that are not the modal dim, as a bounding box plus how full it is. */
function layerReport() {
  const ui = document.getElementById('nc-ui');
  const tags = document.getElementById('nc-tags');
  const read = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height);
  const d = read(ui);
  // the dim is rgba(23,18,14,0.55) over transparent: find it as the most common pixel
  const count = new Map();
  for (let i = 0; i < d.data.length; i += 4 * 7) {
    const k = (d.data[i] << 24) | (d.data[i + 1] << 16) | (d.data[i + 2] << 8) | d.data[i + 3];
    count.set(k, (count.get(k) || 0) + 1);
  }
  const dim = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0;
  const W = d.width;
  for (let y = 0; y < d.height; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const k = (d.data[i] << 24) | (d.data[i + 1] << 16) | (d.data[i + 2] << 8) | d.data[i + 3];
      if (k === dim) continue;
      n++;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  }
  const area = n ? (x1 - x0 + 1) * (y1 - y0 + 1) : 1;
  const t = read(tags);
  let tagPx = 0;
  for (let i = 3; i < t.data.length; i += 4) if (t.data[i]) tagPx++;
  return { dimAlpha: dim & 255, fill: n / area, box: [x0, y0, x1, y1], tagPx };
}

async function checkCard(page, mg, which) {
  const r = await page.evaluate(layerReport);
  // the card is one solid block (a little shadow/corner slack); anything else (a pinned
  // instruction, a counter, a ghost hand) widens the box and leaves it mostly dim.
  if (r.dimAlpha < 100) fail(`${mg} ${which}: no modal dim found (${r.dimAlpha})`);
  else if (r.fill < 0.95 || r.tagPx > 0) fail(`${mg} ${which}: minigame 2D drawn behind the card (fill ${r.fill.toFixed(3)} box ${r.box} tags ${r.tagPx})`);
  else ok(`${mg} ${which}: only the card over the scene`);
}

async function runGame(browser, mg) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(recordPlay);
  try {
    // 1) intro: Play works 0.4 s after the card appears, and never moves
    await page.goto(`${URL_}?mg=${mg}&seed=3`);
    await page.waitForSelector('[data-ui="tut-play"]', { state: 'attached', timeout: 30000 });
    const t0 = Date.now();
    // the guard accepts presses that begin 0.4 s after the card is shown: tap just after that
    await sleep(Math.max(0, 550 - (Date.now() - t0)));
    const box = await page.$eval('[data-ui="tut-play"]', (e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.touchscreen.tap(box.x, box.y);
    try {
      await page.waitForSelector('[data-ui="tut-play"]', { state: 'detached', timeout: 1500 });
      ok(`${mg}: Play responds 0.55 s after the card appears`);
    } catch {
      fail(`${mg}: Play tapped 0.55 s after the card appeared did nothing`);
    }
    const geo = [...new Set(await page.evaluate(() => window.__playGeo))];
    if (geo.length !== 1) fail(`${mg}: Play button moved while the card was up (${geo.join(' -> ')})`);
    else ok(`${mg}: Play button still from its first frame`);

    // 2) intro screenshot + layer check (fresh load, card left up)
    await page.goto(`${URL_}?mg=${mg}&seed=3`);
    await page.waitForSelector('[data-ui="tut-play"]', { state: 'attached', timeout: 30000 });
    await sleep(1200);
    await page.screenshot({ path: path.join(OUT, `cards-${mg}-intro.png`) });
    await checkCard(page, mg, 'intro');

    // 3) result: a bot plays to the end
    await page.goto(`${URL_}?mg=${mg}&seed=3&skip=1&autoplay=win`);
    await page.waitForSelector('[data-ui="res-campus"]', { state: 'attached', timeout: 240000 });
    await sleep(1200);
    await page.screenshot({ path: path.join(OUT, `cards-${mg}-result.png`) });
    await checkCard(page, mg, 'result');
  } catch (e) {
    fail(`${mg}: ${e.message.split('\n')[0]}`);
  }
  if (errors.length) fail(`${mg}: page errors: ${errors.slice(0, 3).join(' | ')}`);
  await ctx.close();
}

const centre = (page, sel) =>
  page.$eval(sel, (e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
const touch = (cdp, type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
const resUp = (page) => page.evaluate(() => !!document.querySelector('[data-ui="res-again"]'));

async function guardChecks(browser, mg) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(recordResult);
  const cdp = await ctx.newCDPSession(page);
  const url = `${URL_}?mg=${mg}&seed=3&skip=1&autoplay=win`;
  try {
    // where Replay sits (it never moves)
    await page.goto(url);
    await page.waitForSelector('[data-ui="res-again"]', { state: 'attached', timeout: 240000 });
    const rp = await centre(page, '[data-ui="res-again"]');

    // A) a finger held from gameplay through the card: a second finger tapping Replay well after
    //    0.8 s does nothing until the held finger lifts; then a fresh tap works
    await page.goto(url);
    await sleep(2500);
    const held = [40, 700];
    await touch(cdp, 'touchStart', [held]);
    await page.waitForSelector('[data-ui="res-again"]', { state: 'attached', timeout: 240000 });
    await sleep(1500);
    await touch(cdp, 'touchStart', [held, [rp.x, rp.y]]);
    await sleep(60);
    await touch(cdp, 'touchEnd', [held]);
    await sleep(400);
    if (!(await resUp(page))) fail(`${mg}: a tap with a gameplay finger still held pressed Replay`);
    else ok(`${mg}: held gameplay finger: Replay ignores presses until it lifts`);
    await touch(cdp, 'touchEnd', []);
    await sleep(100);
    await page.touchscreen.tap(rp.x, rp.y);
    try {
      await page.waitForSelector('[data-ui="res-again"]', { state: 'detached', timeout: 1500 });
      ok(`${mg}: after the lift a fresh tap on Replay works`);
    } catch {
      fail(`${mg}: a fresh tap after the lift did nothing`);
    }

    // B) rapid tapping at Replay's position from before the card appears: nothing fires within
    //    0.8 s (+0.2 s slide-in) of the card; a later tap does
    await page.goto(url);
    await sleep(2500);
    await page.evaluate(() => sessionStorage.removeItem('cardsLastPress'));
    // tap until the card goes (a replay may reload the page), or 1.2 s into it
    for (;;) {
      await page.touchscreen.tap(rp.x, rp.y).catch(() => {});
      await sleep(120);
      const st = await page.evaluate(() => ({ at: window.__resAt, now: performance.now(), up: !!document.querySelector('[data-ui="res-again"]') })).catch(() => null);
      if (!st || (st.at && !st.up)) break;
      if (st.at && st.now - st.at > 1200) break;
    }
    await sleep(300);
    const gone = !(await resUp(page).catch(() => false));
    const rel = Number(await page.evaluate(() => sessionStorage.getItem('cardsLastPress')).catch(() => null));
    if (gone) {
      // a press may only replay if it began >= 1.0 s after Replay appeared (0.2 s slide + 0.8 s)
      if (rel < 1000) fail(`${mg}: rapid taps replayed from a press ${Math.round(rel)} ms into the card`);
      else ok(`${mg}: rapid taps: the replay came from a press ${Math.round(rel)} ms into the card (>= 1000)`);
    } else {
      ok(`${mg}: rapid taps from before the card never replayed it`);
      await page.touchscreen.tap(rp.x, rp.y);
      try {
        await page.waitForSelector('[data-ui="res-again"]', { state: 'detached', timeout: 1500 });
        ok(`${mg}: a later tap on Replay works`);
      } catch {
        fail(`${mg}: a later tap on Replay did nothing`);
      }
    }

    // C) quick drag then tap (play-test: Chromium dropped the click of a tap right after a quick
    //    drag): buttons fire on pointer-up inside, so the tap must replay
    await page.goto(url);
    await page.waitForSelector('[data-ui="res-again"]', { state: 'attached', timeout: 240000 });
    await sleep(1500);
    const sx = rp.x + 60, sy = rp.y - 120;
    await touch(cdp, 'touchStart', [[sx, sy]]);
    for (let k = 1; k <= 4; k++) {
      await touch(cdp, 'touchMove', [[sx - k * 25, sy + k * 12]]);
      await sleep(8);
    }
    await touch(cdp, 'touchEnd', []);
    await sleep(40);
    await touch(cdp, 'touchStart', [[rp.x, rp.y]]);
    await sleep(40);
    await touch(cdp, 'touchEnd', []);
    try {
      await page.waitForSelector('[data-ui="res-again"]', { state: 'detached', timeout: 1500 });
      ok(`${mg}: quick drag then tap: the tap on Replay works`);
    } catch {
      fail(`${mg}: quick drag then tap: the tap on Replay did nothing`);
    }
  } catch (e) {
    fail(`${mg} guard: ${e.message.split('\n')[0]}`);
  }
  await ctx.close();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ARGS });
  if (!process.env.NATCON_NO_GUARD) await guardChecks(browser, GAMES[0]);
  for (const mg of GAMES) await runGame(browser, mg);
  await browser.close();
  console.log(failures ? `${failures} failure(s)` : 'all card checks passed');
  process.exit(failures ? 1 : 0);
})();
