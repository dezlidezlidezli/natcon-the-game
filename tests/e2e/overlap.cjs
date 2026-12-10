#!/usr/bin/env node
// Screen-space overlap audit of the campus (docs/AUDIT_OVERLAPS.md, part B).
//
// Against a running dev server (NATCON_URL, default http://localhost:5173/) with the stepped clock
// and the probe hooks (?step=1&probe=1): for each phone viewport it teleports the player over a grid
// covering the whole campus and onto every door, lets the camera settle, and reads the rects the
// 2D layers really drew (window.__natconLabels from src/hub/labels.ts, window.__natconHud from
// src/hub/hudlayout.ts). It fails on:
//   - LABEL-LABEL: two world labels (door tag, sign post, speech bubble) overlapping;
//   - LABEL-HUD: a label under the guide chip or the Games / Menu buttons;
//   - LABEL-PLAYER / CHIP-PLAYER: a label or the guide chip over the player (body or YOU arrow);
//   - CLIPPED: a label or HUD rect outside the screen / safe area;
//   - BLINK: walking three routes, a label's visibility changes more than once per 0.5 s;
//   - FLICKER? (a printed hint, not a failure): the same view rendered twice with a 2 cm camera nudge changes a large patch of a
//     flat surface (coplanar overlap / z-fighting candidate).
// It also opens the title screen and the Games and Menu panels and saves screenshots of them
// (OVERLAP_SHOTS=<dir>) for a look at every width.
//
//   npx vite --port 5382 --strictPort &   NATCON_URL=http://localhost:5382/ node tests/e2e/overlap.cjs
//   OVERLAP_VIEWPORTS=390x844 OVERLAP_GRID=6 node tests/e2e/overlap.cjs
// Playwright + Chromium are preinstalled globally: never npm install them.

const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const URL_ = process.env.NATCON_URL || 'http://localhost:5173/';
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const VIEWPORTS = (process.env.OVERLAP_VIEWPORTS || '320x568,375x667,390x844,430x932').split(',').map((s) => s.split('x').map(Number));
const GRID = Number(process.env.OVERLAP_GRID) || 8;
const SHOTS = process.env.OVERLAP_SHOTS || '';
// door markers (x, z) from src/data/hub.ts DOORS, fetched from the page
const B = { x0: -30.5, x1: 30.5, z0: -44.5, z1: 38.5 };

const problems = [];
const notes = [];
const report = (kind, vp, where, detail) => problems.push({ kind, vp, where, detail });
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const r1 = (v) => Math.round(v * 10) / 10;

async function enterHub(page, W, H) {
  for (let k = 0; k < 12; k++) {
    const st = await page.evaluate(() => window.__natconHub && window.__natconHub.state());
    if (st && st.mode === 'walk' && !st.modal && !st.screen) return true;
    // the title's Play button sits low and centred; first-run screens take a tap near the bottom too
    const ys = [0.865, 0.84, 0.89, 0.8, 0.93, 0.76];
    await page.touchscreen.tap(W / 2, H * ys[k % ys.length]);
    await page.evaluate(() => window.__ncStep(900));
  }
  return false;
}

/** A point pushed out of every door pad's leave ring (standing on a pad opens its game). */
function offPads(doors, x, z) {
  for (const d of doors) {
    const dx = x - d.x;
    const dz = z - d.z;
    const r = Math.hypot(dx, dz);
    if (r < 2.7) {
      const k = r > 1e-3 ? 2.7 / r : 0;
      x = r > 1e-3 ? d.x + dx * k : d.x;
      z = r > 1e-3 ? d.z + dz * k : d.z + 2.7;
    }
  }
  return [x, z];
}

/** Labels, HUD, player in CSS px. */
async function frameRects(page, W) {
  return page.evaluate((VW) => {
    const L = window.__natconLabels;
    const h = window.__natconHud;
    const st = window.__natconHub.state();
    if (!L) return null;
    const kx = L.css.w / L.W;
    const ky = L.css.h / L.H;
    const T = (r) => ({ x: L.css.x + r.x * kx, y: L.css.y + r.y * ky, w: r.w * kx, h: r.h * ky });
    const uiW = h.safe ? h.safe.w + 2 * h.safe.x : VW;
    const ku = VW / uiW;
    const U = (r) => (r ? { x: r.x * ku, y: r.y * ku, w: r.w * ku, h: r.h * ku } : null);
    return {
      frame: L.frame,
      labels: L.labels.map((l) => ({ kind: l.kind, text: l.text, held: l.held, ...T(l) })),
      player: L.player ? T(L.player) : null,
      arrow: L.arrow ? T({ x: L.arrow[0] - 4, y: L.arrow[1] - 10, w: 8, h: 6 }) : null,
      chip: st.mode === 'walk' && !st.modal && !st.screen ? U(h.chip) : null,
      chipText: h.chipText,
      edgeArrow: st.mode === 'walk' && !st.modal && !st.screen ? U(h.arrow) : null,
      doorCard: st.mode === 'walk' && !st.modal && !st.screen ? U(h.door) : null,
      games: U(h.games),
      menu: U(h.menu),
      safe: U(h.safe),
    };
  }, W);
}

function checkFrame(f, vp, where, W, H) {
  if (!f) return;
  const ls = f.labels;
  for (let i = 0; i < ls.length; i++) {
    const a = ls[i];
    for (let j = i + 1; j < ls.length; j++) if (hit(a, ls[j])) report('LABEL-LABEL', vp, where, `${a.text} / ${ls[j].text}`);
    for (const [n, r] of [['chip', f.chip], ['Games', f.games], ['Menu', f.menu], ['edge arrow', f.edgeArrow], ['door card', f.doorCard]]) if (r && hit(a, r)) report('LABEL-HUD', vp, where, `${a.kind} "${a.text}" under ${n}${n === 'chip' ? ` "${f.chipText}"` : ''}`);
    for (const [n, r] of [['player', f.player], ['YOU arrow', f.arrow]]) if (r && hit(a, r)) report('LABEL-PLAYER', vp, where, `${a.kind} "${a.text}" over the ${n}`);
    if (a.x < 0 || a.y < 0 || a.x + a.w > W || a.y + a.h > H) report('CLIPPED', vp, where, `${a.kind} "${a.text}" ${r1(a.x)},${r1(a.y)} ${r1(a.w)}x${r1(a.h)}`);
  }
  if (f.chip) {
    for (const [n, r] of [['player', f.player], ['YOU arrow', f.arrow]]) if (r && hit(f.chip, r)) report('CHIP-PLAYER', vp, where, `guide chip over the ${n}`);
    for (const r of [f.games, f.menu]) if (r && hit(f.chip, r)) report('LABEL-HUD', vp, where, `guide chip under a HUD button`);
  }
  for (const [n, r] of [['edge arrow', f.edgeArrow], ['door card', f.doorCard]]) {
    if (!r) continue;
    for (const [m, o] of [['chip', f.chip], ['Games', f.games], ['Menu', f.menu], ['player', f.player]]) if (o && hit(r, o)) report('LABEL-HUD', vp, where, `${n} over the ${m}`);
  }
  for (const [n, r] of [['chip', f.chip], ['Games', f.games], ['Menu', f.menu], ['edge arrow', f.edgeArrow], ['door card', f.doorCard]]) if (r && (r.x < 0 || r.y < 0 || r.x + r.w > W || r.y + r.h > H)) report('CLIPPED', vp, where, `${n} outside the screen`);
}

/** Changed 8x8 blocks between two PNG screenshots, decoded in the page. */
async function diffBlocks(page, a, b) {
  return page.evaluate(async ([A, Bb]) => {
    const load = async (s) => {
      const img = new Image();
      img.src = `data:image/png;base64,${s}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const x = c.getContext('2d');
      x.drawImage(img, 0, 0);
      return x.getImageData(0, 0, c.width, c.height);
    };
    const p = await load(A);
    const q = await load(Bb);
    // the camera snaps to whole texels, so a nudge shifts the picture: find that shift first, and
    // count only what changed beyond it (z-fighting changes pixels in place)
    const px = (img, x, y) => (y * img.width + x) * 4;
    const differs = (x, y, dx, dy) => {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= q.width || yy >= q.height) return false;
      const i = px(p, x, y);
      const j = px(q, xx, yy);
      return Math.abs(p.data[i] - q.data[j]) + Math.abs(p.data[i + 1] - q.data[j + 1]) + Math.abs(p.data[i + 2] - q.data[j + 2]) > 60;
    };
    let best = [0, 0];
    let bestN = Infinity;
    for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) {
      let n2 = 0;
      for (let y = 40; y < p.height - 40; y += 7) for (let x = 40; x < p.width - 40; x += 7) if (differs(x, y, dx, dy)) n2++;
      if (n2 < bestN) {
        bestN = n2;
        best = [dx, dy];
      }
    }
    const bw = Math.floor(p.width / 8);
    const bh = Math.floor(p.height / 8);
    let n = 0;
    const where = [];
    for (let by = 2; by < bh - 2; by++) {
      for (let bx = 2; bx < bw - 2; bx++) {
        let d = 0;
        for (let y = by * 8; y < by * 8 + 8; y++) for (let x = bx * 8; x < bx * 8 + 8; x++) if (differs(x, y, best[0], best[1])) d++;
        if (d > 24) {
          n++;
          if (where.length < 6) where.push([bx * 8, by * 8]);
        }
      }
    }
    return { n, total: bw * bh, where, shift: best };
  }, [a.toString('base64'), b.toString('base64')]);
}

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  for (const [W, H] of VIEWPORTS) {
    const vp = `${W}x${H}`;
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e.message || e)));
    await page.goto(`${URL_}${URL_.includes('?') ? '&' : '?'}step=1&probe=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window.__ncState === 'function' && window.__ncState().screen !== 'loading', null, { timeout: 60000 });
    await page.evaluate(() => window.__ncStep(600));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `title-${vp}.png`) });
    if (!(await enterHub(page, W, H))) {
      report('SETUP', vp, 'title', 'could not reach the walking hub');
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `stuck-${vp}.png`) });
      await ctx.close();
      continue;
    }
    const doors = await page.evaluate(() => ['checkin', 'punch', 'keytowel', 'chant', 'media', 'cog', 'quorum', 'bizcomm', 'dining', 'enbloc'].map((id) => window.__natconHub.door(id)));
    const spots = [];
    for (let x = B.x0; x <= B.x1; x += GRID) for (let z = B.z0; z <= B.z1; z += GRID) spots.push([`grid ${r1(x)},${r1(z)}`, x, z]);
    for (const d of doors) spots.push([`door ${d.minigame}`, d.x, d.z + 1.9], [`exit ${d.minigame}`, d.exitX, d.exitZ], [`beside ${d.minigame}`, d.x + 2, d.z + 0.5]);
    let withLabels = 0;
    for (const [where, x0, z0] of spots) {
      // never stand on a pad (it would open its game): push the spot just off it
      const [x, z] = offPads(doors, x0, z0);
      await page.evaluate(([x, z]) => window.__natconHub.tp(x, z), [x, z]);
      // a spot inside a building resolves to its nearest face: keep that off the pads too
      const at = await page.evaluate(() => window.__natconHub.state());
      const [x2, z2] = offPads(doors, at.x, at.z);
      if (x2 !== at.x || z2 !== at.z) await page.evaluate(([x, z]) => window.__natconHub.tp(x, z), [x2, z2]);
      await page.evaluate(() => window.__ncStep(700));
      const st = await page.evaluate(() => window.__natconHub.state());
      if (st.mode !== 'walk' || st.modal) {
        report('SETUP', vp, where, `hub left walk mode (${st.mode}${st.modal ? ', modal' : ''})`);
        break;
      }
      const f = await frameRects(page, W);
      if (f && f.labels.length) withLabels++;
      checkFrame(f, vp, where, W, H);
    }
    console.log(`${vp}: ${spots.length} spots, ${withLabels} with world labels`);

    // BLINK: walk three routes with a real finger on the stick (the camera follows with its lag),
    // reading the labels every 100 ms of game time; no label may change visibility twice in 0.5 s
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
    const byId = Object.fromEntries(doors.map((d) => [d.minigame, d]));
    const routes = [
      // [name, start x, z, legs: [screen dx, dy (CSS px of drag), seconds]]
      ['away from check-in, south to chant-off', byId.checkin.exitX, byId.checkin.exitZ, [[0, 60, 3.5], [10, 60, 2]]],
      ['away from chant-off, south and east', byId.chant.exitX, byId.chant.exitZ, [[0, 60, 1.5], [60, 0, 3]]],
      ['spawn, east past punch and keytowel', -14, -22.6, [[60, 0, 6]]],
      ['promenade, west to east past the auditorium', -29, 16.8, [[60, 0, 6]]],
      ['west from check-in along the road, then back', byId.checkin.exitX, -19, [[-60, 0, 2.5], [60, 0, 2.5]]],
      ['north from cog to the lake and back', byId.cog.exitX + 2, byId.cog.exitZ, [[0, -60, 3], [0, 60, 3]]],
    ];
    for (const [name, sx, sz, legs] of routes) {
      await page.evaluate(([x, z]) => window.__natconHub.tp(x, z), [sx, sz]);
      await page.evaluate(() => window.__ncStep(800));
      const seen = new Map();
      let prev = null;
      let t = 0;
      const cx = W / 2;
      const cy = H * 0.7;
      await touch('touchStart', cx, cy);
      for (const [dx, dy, secs] of legs) {
        await touch('touchMove', cx + dx * 0.5, cy + dy * 0.5);
        await touch('touchMove', cx + dx, cy + dy);
        for (let k = 0; k < secs * 10; k++) {
          await page.evaluate(() => window.__ncStep(100));
          t += 0.1;
          const st = await page.evaluate(() => window.__natconHub.state());
          if (st.mode !== 'walk') break;
          const f = await frameRects(page, W);
          const now = new Set((f ? f.labels : []).filter((l) => l.kind !== 'bubble').map((l) => `${l.kind}:${l.text}`));
          if (process.env.OVERLAP_VERBOSE) console.log(name.slice(0, 12), r1(t), r1(st.x), r1(st.z), [...now].join(','), f ? f.labels.filter((l) => l.kind === 'door').map((l) => `${r1(l.x)},${r1(l.y)}`).join(' ') : '');
          if (prev) {
            for (const s2 of new Set([...now, ...prev])) {
              if (now.has(s2) === prev.has(s2)) continue;
              const ev = seen.get(s2) || [];
              ev.push(t);
              seen.set(s2, ev);
              if (ev.length >= 2 && t - ev[ev.length - 2] < 0.5 - 1e-6) report('BLINK', vp, `${name} t=${r1(t)}`, `${s2} shown/hidden twice within ${r1(t - ev[ev.length - 2])} s`);
            }
          }
          prev = now;
        }
      }
      await touch('touchEnd', cx, cy);
      await page.evaluate(() => window.__ncStep(300));
      const st = await page.evaluate(() => window.__natconHub.state());
      if (st.mode !== 'walk' || st.modal) {
        report('SETUP', vp, name, `walk ended in ${st.mode}${st.modal ? ' (modal)' : ''}`);
        break;
      }
    }

    // FLICKER: same view twice with a 2 cm camera nudge, at a few flat, busy spots
    if (vp === '390x844') {
      for (const [where, x, z] of [['lawn crossing', -1.5, 24], ['footbridge', 5, -4], ['car park kerbs', -18, -19.5], ['promenade junction', 5.5, 3], ['channel', 5, -13.5]]) {
        await page.evaluate(([x, z]) => window.__natconHub.tp(x, z), [x, z]);
        await page.evaluate(() => window.__ncStep(800));
        const a = await page.screenshot();
        await page.evaluate(([x, z]) => window.__natconHub.tp(x, z), [x + 0.02, z]);
        await page.evaluate(() => window.__ncStep(17)); // one frame: walkers barely move
        const b = await page.screenshot();
        const d = await diffBlocks(page, a, b);
        if (SHOTS && d.n > d.total * 0.02) {
          fs.writeFileSync(path.join(SHOTS, `flicker-${where.replace(/ /g, '-')}-a.png`), a);
          fs.writeFileSync(path.join(SHOTS, `flicker-${where.replace(/ /g, '-')}-b.png`), b);
        }
        // a hint only: labels, crumbs and the HUD do not shift with the world, so this over-reports;
        // the data audit's coplanar rule (tests/hubaudit.test.ts) is the authority on z-fighting
        if (d.n > d.total * 0.02) notes.push(['FLICKER?', vp, where, `${d.n}/${d.total} 8px blocks changed in place for a 2 cm nudge (shift ${d.shift}), e.g. ${JSON.stringify(d.where)}`]);
      }
    }

    // panels: Games and Menu (screenshots for a look; HUD rects must stay on screen)
    if (SHOTS) {
      await page.evaluate(() => window.__natconHub.tp(-14, -22.6));
      await page.evaluate(() => window.__ncStep(700));
      await page.screenshot({ path: path.join(SHOTS, `hub-${vp}.png`) });
      const f = await frameRects(page, W);
      for (const [n, r] of [['games', f.games], ['menu', f.menu]]) {
        if (!r) continue;
        await page.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2);
        await page.evaluate(() => window.__ncStep(700));
        await page.screenshot({ path: path.join(SHOTS, `${n}-${vp}.png`) });
        await page.touchscreen.tap(W / 2, 8); // outside / back
        await page.keyboard.press('Escape');
        await page.evaluate(() => window.__ncStep(700));
      }
    }
    for (const e of errs) report('PAGE-ERROR', vp, '', e.slice(0, 160));
    await ctx.close();
  }
  await browser.close();
  const counts = {};
  for (const p of problems) counts[p.kind] = (counts[p.kind] || 0) + 1;
  const seenLine = new Set();
  for (const p of problems) {
    const line = `${p.kind}\t${p.vp}\t${p.where}\t${p.detail}`;
    if (!seenLine.has(line)) console.log(line);
    seenLine.add(line);
  }
  for (const n of notes) console.log(`note\t${n.join('\t')}`);
  console.log(JSON.stringify({ problems: problems.length, counts }));
  process.exit(problems.length ? 1 : 0);
})();
