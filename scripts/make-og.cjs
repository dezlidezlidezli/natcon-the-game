#!/usr/bin/env node
/**
 * Regenerates public/og.png (1200 x 630 link-preview image for iMessage, WhatsApp, Discord...).
 *
 *   npx vite --port 5330 --strictPort &      # any running dev server
 *   OG_URL=http://localhost:5330/ node scripts/make-og.cjs
 *
 * 1. Captures the real title-screen campus (UI layer hidden) at a small viewport, so the game's own
 *    pixels are used, then crops a 600 x 315 window.
 * 2. Paints the title-screen lanyard card on top at the same 1:1 pixel grid, using the BODY bitmap
 *    font parsed from src/view/render/font.ts and colours from src/view/render/palette.ts.
 * 3. Upscales exactly 2x nearest-neighbour to 1200 x 630 and writes public/og.png.
 * Everything important stays 30 logical px (60 output px) from the edges, and the card fits inside
 * a centred square crop. Uses Playwright (preinstalled; never install it). No network.
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const URL = process.env.OG_URL || 'http://localhost:5173/';
const OUT = path.join(ROOT, 'public', 'og.png');
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const W = 600;
const H = 315;
const SCENE_VIEW = { width: 600, height: 700 }; // title camera framing used for the capture
const CROP_Y = Number(process.env.OG_CROP_Y || 30);
const TAGLINE = 'A national conference, in miniature.';

/** BODY glyphs from font.ts: `A: g('...')`, `'.': g('...')`, `"'": g('...')`. */
function readFont() {
  const src = fs.readFileSync(path.join(ROOT, 'src/view/render/font.ts'), 'utf8');
  const body = src.slice(src.indexOf('export const BODY'), src.indexOf('export const TINY'));
  const out = {};
  const re = /(?:([A-Za-z0-9_]+)|'([^']+)'|"([^"]+)"):\s*g\('([^']*)'\)/g;
  for (const m of body.matchAll(re)) out[m[1] ?? m[2] ?? m[3]] = m[4].split('|');
  return out;
}

/** Palette hexes by dotted path, e.g. 'ui.accentDark' or 'unity.0'. */
function readPalette() {
  const src = fs.readFileSync(path.join(ROOT, 'src/view/render/palette.ts'), 'utf8');
  const get = (key) => {
    const [a, b] = key.split('.');
    if (a === 'ui') return src.match(new RegExp(`\\n\\s+${b}: '(#[0-9a-f]{6})'`))[1];
    if (b === undefined) return src.match(new RegExp(`\\n\\s+${a}: '(#[0-9a-f]{6})'`))[1];
    const arr = src.match(new RegExp(`\\n\\s+${a}: \\[([^\\]]*)\\]`))[1].match(/#[0-9a-f]{6}/g);
    return arr[Number(b)];
  };
  const keys = ['paper', 'unity.0', 'you.1', 'path.1', 'path.3', 'metal.1', 'ui.accentDark', 'ui.chip', 'ui.chipHi', 'marker.1'];
  const pal = Object.fromEntries(keys.map((k) => [k, get(k)]));
  pal.ink = src.match(/export const INK = '(#[0-9a-f]{6})'/)[1];
  return pal;
}

async function captureScene(browser) {
  const ctx = await browser.newContext({ viewport: SCENE_VIEW, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(URL);
  await page.waitForFunction(() => window.__natconHub, null, { timeout: 120000 });
  await page.waitForTimeout(3500);
  await page.evaluate(() => {
    document.getElementById('nc-ui').style.visibility = 'hidden';
  });
  await page.waitForTimeout(300);
  const png = await page.screenshot({ clip: { x: 0, y: CROP_Y, width: W, height: H } });
  await ctx.close();
  return png.toString('base64');
}

async function compose(browser, sceneB64, font, pal) {
  const ctx = await browser.newContext({ viewport: { width: W * 2, height: H * 2 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.setContent('<!doctype html><body style="margin:0;background:#000"></body>');
  const dataUrl = await page.evaluate(
    async ({ sceneB64, font, pal, W, H, TAGLINE }) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + sceneB64;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const x = c.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(img, 0, 0);
      const fill = (px, py, w, h, col) => {
        x.fillStyle = col;
        x.fillRect(px, py, w, h);
      };
      const glyph = (ch) => font[ch] ?? font[ch.toUpperCase()] ?? font['?'];
      const tw = (s) => [...s].reduce((w, ch) => w + glyph(ch)[0].length + 1, 0) - 1;
      const text = (s, px, py, col, k = 1) => {
        x.fillStyle = col;
        for (const ch of s) {
          const gl = glyph(ch);
          gl.forEach((row, r) => [...row].forEach((v, cc) => v === '#' && x.fillRect(px + cc * k, py + r * k, k, k)));
          px += (gl[0].length + 1) * k;
        }
      };
      const centred = (s, cx, py, col, k) => text(s, cx - Math.floor((tw(s) * k) / 2), py, col, k);
      // ink-bordered panel with clipped corners, bevel and drop shadow (kit/draw.ts panel()).
      const panel = (r, f, hi, lo) => {
        x.fillStyle = 'rgba(23,18,14,.55)';
        x.fillRect(r.x + 3, r.y + r.h, r.w - 3, 3);
        x.fillRect(r.x + r.w, r.y + 3, 3, r.h - 3);
        fill(r.x + 1, r.y, r.w - 2, r.h, pal.ink);
        fill(r.x, r.y + 1, r.w, r.h - 2, pal.ink);
        fill(r.x + 1, r.y + 1, r.w - 2, r.h - 2, f);
        if (hi) fill(r.x + 1, r.y + 1, r.w - 2, 1, hi);
        if (lo) fill(r.x + 1, r.y + r.h - 2, r.w - 2, 1, lo);
      };

      // soft darkening so the card reads at thumbnail size
      x.fillStyle = 'rgba(23,18,14,.22)';
      x.fillRect(0, 0, W, H);

      const cx = W / 2;
      const name = 'NatCon';
      const k = 7;
      const cw = tw(name) * k + 44;
      const sub = 4;
      const ch = 26 + 7 * k + 10 + 7 * sub + 14;
      const card = { x: cx - cw / 2, y: 72, w: cw, h: ch };
      // lanyard straps from the top edge
      for (const sx of [cx - 46, cx + 41]) {
        fill(sx - 1, 0, 7, card.y + 3, pal.ink);
        fill(sx, 0, 5, card.y + 3, pal['you.1']);
      }
      panel(card, pal.paper, pal['path.3'], pal['path.1']);
      fill(card.x + 1, card.y + 1, cw - 2, 16, pal['unity.0']);
      fill(cx - 12, card.y + 6, 24, 5, pal['metal.1']);
      centred(name, cx, card.y + 26, pal.ink, k);
      centred('THE GAME', cx, card.y + 26 + 7 * k + 10, pal['ui.accentDark'], sub);
      // tagline on a chip under the card
      const tk = 2;
      const sw = tw(TAGLINE) * tk + 16;
      const chip = { x: cx - sw / 2, y: card.y + ch + 10, w: sw, h: 7 * tk + 12 };
      panel(chip, pal['ui.chip'], pal['ui.chipHi']);
      centred(TAGLINE, cx, chip.y + 6, pal.paper, tk);

      const big = document.createElement('canvas');
      big.width = W * 2;
      big.height = H * 2;
      const b = big.getContext('2d');
      b.imageSmoothingEnabled = false;
      b.drawImage(c, 0, 0, W * 2, H * 2);
      return big.toDataURL('image/png');
    },
    { sceneB64, font, pal, W, H, TAGLINE },
  );
  await ctx.close();
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  try {
    const scene = await captureScene(browser);
    const png = await compose(browser, scene, readFont(), readPalette());
    fs.writeFileSync(OUT, png);
    console.log(`wrote ${path.relative(ROOT, OUT)} (${Math.round(png.length / 1024)} KB)`);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
