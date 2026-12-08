#!/usr/bin/env node
// Procedural app icons: a conference lanyard with its badge, and a yellow motion paper.
// Original pixel art on a 32x32 grid, integer-upscaled (nearest neighbour), PNGs written with a
// tiny built-in encoder (no dependencies). Re-run after changing the art:
//
//   node scripts/make-icons.mjs
//
// Writes public/icons/{icon-192,icon-512,maskable-192,maskable-512,apple-touch-icon-180,favicon-32}.png
// and placeholder narrow screenshots in public/screenshots/ (replace with real captures via
// tests/e2e/screenshots.cjs once the game has screens).

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Palette (src/view/render/palette.ts).
const P = {
  ink: '#17120e',
  bg: '#1e3a2a', // PAL.ui.numbers
  bgHi: '#33604a',
  bgLo: '#132619',
  strap: '#f27d1c', // PAL.player
  strapDk: '#c2550c',
  clip: '#b5b3aa',
  clipDk: '#5d5c58',
  card: '#f6f0dc',
  cardDk: '#e2dcca',
  band: '#c4423a',
  skin: '#d9a176',
  hair: '#3e2618',
  line: '#8f8a7c',
  paper: '#e8c33c',
  paperDk: '#b8922a',
  paperLine: '#6e5418',
};

const N = 32;
function art() {
  const g = Array.from({ length: N }, () => Array(N).fill(P.bg));
  const px = (x, y, c) => {
    if (x >= 0 && y >= 0 && x < N && y < N) g[y][x] = c;
  };
  const rect = (x, y, w, h, c) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x + i, y + j, c);
  };
  // background: lighter top-left glow, darker bottom band
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (x + y < 14) px(x, y, P.bgHi);
  rect(0, 28, N, 4, P.bgLo);

  // motion paper (behind the badge), dog-eared corner, outline
  const mx = 17, my = 5, mw = 12, mh = 16;
  rect(mx - 1, my - 1, mw + 2, mh + 2, P.ink);
  rect(mx, my, mw, mh, P.paper);
  rect(mx, my + mh - 2, mw, 2, P.paperDk);
  for (let k = 0; k < 3; k++) for (let j = 0; j <= k; j++) px(mx + mw - 3 + k, my + j, k === j ? P.ink : P.bg);
  px(mx + mw - 3, my + 1, P.paperDk);
  px(mx + mw - 3, my + 2, P.paperDk);
  px(mx + mw - 2, my + 2, P.paperDk);
  for (let r = 0; r < 5; r++) rect(mx + 2, my + 4 + r * 2, r === 4 ? 4 : mw - 4 - (r % 2) * 2, 1, P.paperLine);

  // lanyard straps: two diagonals from the top meeting at the clip
  const strap = (x0, dir) => {
    for (let y = 0; y < 13; y++) {
      const x = x0 + Math.round((y * dir * 5) / 12);
      px(x - 1, y, P.ink);
      px(x, y, P.strap);
      px(x + 1, y, P.strap);
      px(x + 2, y, P.strapDk);
      px(x + 3, y, P.ink);
    }
  };
  strap(4, 1);
  strap(14, -1);
  // clip
  rect(8, 12, 5, 4, P.ink);
  rect(9, 13, 3, 2, P.clip);
  px(10, 14, P.clipDk);

  // badge card
  const bx = 3, by = 16, bw = 15, bh = 12;
  rect(bx - 1, by - 1, bw + 2, bh + 2, P.ink);
  rect(bx, by, bw, bh, P.card);
  rect(bx, by + bh - 1, bw, 1, P.cardDk);
  rect(bx, by, bw, 3, P.band);
  rect(9, by, 3, 1, P.ink); // slot
  // photo
  rect(bx + 1, by + 4, 5, 6, P.ink);
  rect(bx + 2, by + 5, 3, 4, P.skin);
  rect(bx + 2, by + 5, 3, 1, P.hair);
  // name lines
  rect(bx + 7, by + 5, 6, 1, P.line);
  rect(bx + 7, by + 7, 5, 1, P.line);
  rect(bx + 7, by + 9, 6, 1, P.ink);
  return g;
}

function hex(c) {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}

function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB, opaque (iOS turns transparency into black)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Render the grid at integer `scale`, centred on a `size` canvas filled with `fill`. */
function render(grid, size, scale, fill = P.bg) {
  const buf = Buffer.alloc(size * size * 3);
  const f = hex(fill);
  for (let i = 0; i < size * size; i++) f.forEach((v, k) => (buf[i * 3 + k] = v));
  const off = Math.floor((size - N * scale) / 2);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = hex(grid[y][x]);
      for (let j = 0; j < scale; j++)
        for (let i = 0; i < scale; i++) {
          const X = off + x * scale + i;
          const Y = off + y * scale + j;
          if (X < 0 || Y < 0 || X >= size || Y >= size) continue;
          const o = (Y * size + X) * 3;
          buf[o] = c[0];
          buf[o + 1] = c[1];
          buf[o + 2] = c[2];
        }
    }
  return png(size, size, buf);
}

const grid = art();
const icons = join(root, 'public/icons');
mkdirSync(icons, { recursive: true });
const out = (name, data) => {
  writeFileSync(join(icons, name), data);
  console.log('public/icons/' + name, data.length, 'bytes');
};
out('icon-192.png', render(grid, 192, 6));
out('icon-512.png', render(grid, 512, 16));
// Maskable: art inside the central safe circle (radius 40%); background bleeds to the edges.
out('maskable-192.png', render(grid, 192, 4));
out('maskable-512.png', render(grid, 512, 11));
// iOS: 180 is not a multiple of 32, so scale 5 with a 10 px margin of background. Opaque.
out('apple-touch-icon-180.png', render(grid, 180, 5));
out('favicon-32.png', render(grid, 32, 1));

// Placeholder narrow screenshots (1080x1920): the icon art on the page background.
const shots = join(root, 'public/screenshots');
mkdirSync(shots, { recursive: true });
function screenshot(w, h, scale) {
  const buf = Buffer.alloc(w * h * 3);
  const bg = hex(P.ink);
  for (let i = 0; i < w * h; i++) bg.forEach((v, k) => (buf[i * 3 + k] = v));
  const ox = Math.floor((w - N * scale) / 2);
  const oy = Math.floor((h - N * scale) / 2);
  for (let y = 0; y < N * scale; y++)
    for (let x = 0; x < N * scale; x++) {
      const c = hex(grid[Math.floor(y / scale)][Math.floor(x / scale)]);
      const o = ((oy + y) * w + ox + x) * 3;
      buf[o] = c[0];
      buf[o + 1] = c[1];
      buf[o + 2] = c[2];
    }
  return png(w, h, buf);
}
for (const n of [1, 2]) {
  const f = join(shots, `portrait-${n}.png`);
  writeFileSync(f, screenshot(1080, 1920, 24));
  console.log('public/screenshots/portrait-' + n + '.png (placeholder)');
}
