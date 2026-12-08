#!/usr/bin/env node
// Captures the manifest's narrow screenshots (public/screenshots/portrait-N.png, 1080x1920) from a
// running build, replacing the placeholders made by scripts/make-icons.mjs. Chrome's richer
// Android install sheet shows these.
//
//   NATCON_URL=http://localhost:5225/ node tests/e2e/screenshots.cjs ["?query-for-shot-1" "?query-for-shot-2"]
//
// Each argument is appended to NATCON_URL for one shot (e.g. a debug query that opens the hub or a
// minigame once the game supports one). Defaults to two shots of the start screen 3 s apart.

const { chromium } = require('playwright');
const path = require('node:path');

const URL_ = process.env.NATCON_URL || 'http://localhost:5173/';
const OUT = path.resolve(__dirname, '../../public/screenshots');
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const shots = process.argv.slice(2).length ? process.argv.slice(2) : ['', ''];

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  let n = 0;
  for (const q of shots) {
    n++;
    // 360x640 CSS at 3x = 1080x1920, the 9:16 size the manifest declares.
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(URL_ + q, { waitUntil: 'load' });
    await page.waitForTimeout(3000 * n);
    // Hide PWA overlays: the screenshot should show the game.
    await page.addStyleTag({ content: '#ncp-layer{display:none!important}' });
    const file = path.join(OUT, `portrait-${n}.png`);
    await page.screenshot({ path: file });
    console.log('wrote', path.relative(process.cwd(), file));
    await ctx.close();
  }
  await browser.close();
})();
