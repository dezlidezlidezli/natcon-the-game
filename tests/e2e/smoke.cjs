#!/usr/bin/env node
// Smoke test against a running server (default http://localhost:5173/, override with NATCON_URL).
// Playwright + Chromium are preinstalled globally: never npm install them.
//
//   npm run dev -- --port 5173 &   node tests/e2e/smoke.cjs
//
// Fails on console errors. Exercises what exists: boot, the game canvas, the PWA layer, the
// portrait overlay in landscape, and that nothing scrolls or zooms the page.

const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const URL_ = process.env.NATCON_URL || 'http://localhost:5173/';
const OUT = path.resolve(__dirname, '../../docs/screens');
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';

let failures = 0;
const fail = (m) => {
  failures++;
  console.error('FAIL ' + m);
};
const ok = (m) => console.log('ok   ' + m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: IPHONE_UA,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    const resp = await page.goto(URL_, { waitUntil: 'load' });
    if (!resp || !resp.ok()) fail('page did not load: ' + (resp && resp.status()));
    await sleep(2500);

    // Head tags the PWA relies on.
    const meta = await page.evaluate(() => ({
      viewport: document.querySelector('meta[name="viewport"]')?.getAttribute('content') || '',
      manifest: document.querySelector('link[rel="manifest"]')?.getAttribute('href') || '',
    }));
    if (!/viewport-fit=cover/.test(meta.viewport)) fail('viewport meta lacks viewport-fit=cover');
    if (!meta.manifest || meta.manifest.startsWith('/')) fail('manifest link missing or absolute: ' + meta.manifest);
    else ok('head tags');

    // PWA layer initialised (initPwa ran).
    if (await page.evaluate(() => !!document.getElementById('ncp-layer') && !!window.__natconPwa)) ok('PWA layer ready');
    else fail('initPwa did not run');

    // Game canvas, if the game has one yet: fills the frame.
    const canvas = await page.evaluate(() => {
      const c = [...document.querySelectorAll('canvas')].find((e) => !e.closest('#ncp-layer'));
      return c ? { w: c.clientWidth, h: c.clientHeight } : null;
    });
    if (!canvas) console.log('note no game canvas yet');
    else if (canvas.w < 380 || canvas.h < 800) fail('game canvas does not fill the frame: ' + JSON.stringify(canvas));
    else ok(`game canvas ${canvas.w}x${canvas.h}`);

    // Page must not scroll (rubber-band / keyboard leftovers).
    await page.mouse.wheel(0, 400);
    await sleep(200);
    const scrolled = await page.evaluate(() => window.scrollY || document.scrollingElement?.scrollTop || 0);
    if (scrolled) fail('page scrolled by ' + scrolled);
    else ok('page does not scroll');

    fs.mkdirSync(path.join(OUT, 'pwa'), { recursive: true });
    await page.screenshot({ path: path.join(OUT, 'pwa', 'smoke-portrait.png') });

    // Landscape: portrait overlay covers the game.
    await page.setViewportSize({ width: 844, height: 390 });
    await sleep(400);
    const rot = await page.evaluate(() => {
      const e = document.querySelector('[data-ncp="rotate"]');
      return !!e && getComputedStyle(e).display !== 'none';
    });
    if (rot) ok('rotate overlay in landscape');
    else fail('rotate overlay not shown in landscape');
    await page.screenshot({ path: path.join(OUT, 'pwa', 'smoke-landscape.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await sleep(300);
  } catch (e) {
    fail(e.stack || String(e));
  }
  if (errors.length) fail('console errors:\n  ' + errors.join('\n  '));
  await browser.close();
  console.log(failures ? `${failures} failure(s)` : 'smoke passed');
  process.exit(failures ? 1 : 0);
})();
