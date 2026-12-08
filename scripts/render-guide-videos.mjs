#!/usr/bin/env node
// Renders the install walkthrough animations (src/pwa/guide/scene.ts) to small looping videos in
// public/guide/, used for the picture-in-picture guide on iPhone. Same renderer as the inline
// canvas, so the videos always match. Needs ffmpeg with libx264 + libvpx-vp9 on PATH.
//
//   node scripts/render-guide-videos.mjs            # all variants -> public/guide/<key>.mp4 + .webm
//   node scripts/render-guide-videos.mjs --stills   # also write a PNG per step to docs/screens/pwa/frames/
//
// Frames are drawn with a tiny software canvas (fillRect only) and integer-upscaled by ffmpeg with
// nearest-neighbour, so the pixels stay crisp.

import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FPS = 12;
const SCALE = 4;
const stills = process.argv.includes('--stills');

/** Minimal 2D context: fillStyle + fillRect with alpha blending. */
class SoftCtx {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.buf = Buffer.alloc(w * h * 3);
    this.fillStyle = '#000';
  }
  parse(c) {
    let m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c);
    if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), m[2] ? parseInt(m[2], 16) / 255 : 1];
    m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c);
    if (m) return [m[1], m[2], m[3]].map((x) => parseInt(x + x, 16)).concat(1);
    m = /^rgba?\(([^)]+)\)$/.exec(c);
    if (m) {
      const p = m[1].split(',').map((x) => parseFloat(x));
      return [p[0], p[1], p[2], p[3] ?? 1];
    }
    throw new Error('colour ' + c);
  }
  fillRect(x, y, w, h) {
    const [r, g, b, a] = this.parse(this.fillStyle);
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.w, Math.round(x + w));
    const y1 = Math.min(this.h, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++)
      for (let xx = x0; xx < x1; xx++) {
        const i = (yy * this.w + xx) * 3;
        this.buf[i] = Math.round(this.buf[i] * (1 - a) + r * a);
        this.buf[i + 1] = Math.round(this.buf[i + 1] * (1 - a) + g * a);
        this.buf[i + 2] = Math.round(this.buf[i + 2] * (1 - a) + b * a);
      }
  }
}

function ffmpeg(args, input) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { input, maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error('ffmpeg failed: ' + r.stderr?.toString());
}

const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
try {
  const scene = await server.ssrLoadModule('/src/pwa/guide/scene.ts');
  const guides = await server.ssrLoadModule('/src/pwa/guide/guides.ts');
  const outDir = join(root, 'public/guide');
  mkdirSync(outDir, { recursive: true });
  const framesDir = join(root, 'docs/screens/pwa/frames');
  if (stills) mkdirSync(framesDir, { recursive: true });
  const { GW, GH } = scene;
  const variants = [...guides.VIDEO_VARIANTS];
  if (stills) {
    // Android walkthroughs are inline-only (no video) but worth a still check too.
    for (const id of ['android-chrome', 'android-samsung', 'android-firefox', 'android-edge'])
      variants.push({ id, layout: 'bottom', toggle: false });
  }
  for (const v of variants) {
    const g = guides.buildGuide(v);
    const key = guides.videoKey(v) ?? v.id;
    const total = scene.guideDuration(g);
    const n = Math.round(total * FPS);
    const raw = Buffer.alloc(GW * GH * 3 * n);
    for (let f = 0; f < n; f++) {
      const ctx = new SoftCtx(GW, GH);
      scene.renderGuide(ctx, g, f / FPS);
      ctx.buf.copy(raw, f * GW * GH * 3);
    }
    const inArgs = ['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${GW}x${GH}`, '-r', String(FPS), '-i', '-'];
    const vf = ['-vf', `scale=${GW * SCALE}:${GH * SCALE}:flags=neighbor`];
    if (guides.videoKey(v)) {
      ffmpeg([...inArgs, ...vf, '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-crf', '20', '-tune', 'animation', '-movflags', '+faststart', '-an', join(outDir, key + '.mp4')], raw);
      ffmpeg([...inArgs, ...vf, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-crf', '34', '-b:v', '0', '-an', join(outDir, key + '.webm')], raw);
      console.log(`guide/${key}: ${n} frames, ${total.toFixed(1)} s`);
    }
    if (stills) {
      g.steps.forEach((_, i) => {
        const ctx = new SoftCtx(GW, GH);
        scene.renderGuide(ctx, g, scene.stillTime(g, i), { still: true });
        ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${GW}x${GH}`, '-i', '-', '-vf', `scale=${GW * 3}:${GH * 3}:flags=neighbor`, '-frames:v', '1', join(framesDir, `${key}-${i + 1}.png`)], ctx.buf);
      });
    }
  }
} finally {
  await server.close();
}
