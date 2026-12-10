/**
 * Cog e2e: no two text labels overlap, at round start (2 matching sheets), after taps on all three
 * cards at once (two people touching), after wrong drops, and with 1 match left.
 * Text rects come from the `globalThis.__ncClip` hook (src/view/render/font.ts).
 *   node src/minigames/cog/labels.e2e.cjs     (dev server at NATCON_URL, default :5173)
 * Env: NATCON_URL, VIEWPORTS ("390x844,320x568"), SHOTS (dir for screenshots, optional).
 * The sim never offers three matches at once (two on cog 1, one after), so "3" is covered by
 * three simultaneous touches instead.
 */
const { chromium } = require('playwright');
const BASE = process.env.NATCON_URL || 'http://localhost:5173/';
const VIEWPORTS = (process.env.VIEWPORTS || '390x844,320x568').split(',').map((v) => v.split('x').map(Number));
const SHOTS = process.env.SHOTS || '';

async function sample(page) {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => {
          globalThis.__ncClip = [];
          requestAnimationFrame(() => {
            const recs = globalThis.__ncClip || [];
            globalThis.__ncClip = null;
            // recs are in the UI buffer's pixels (rec.cw x rec.ch), which spans the viewport
            const cw = recs[0] ? recs[0].cw : innerWidth;
            const ch = recs[0] ? recs[0].ch : innerHeight;
            resolve({ recs, sx: innerWidth / cw, sy: innerHeight / ch, left: 0, top: 0, cw, ch });
          });
        });
      }),
  );
}

function overlaps(recs) {
  const out = [];
  for (let i = 0; i < recs.length; i++) {
    for (let j = i + 1; j < recs.length; j++) {
      const a = recs[i];
      const b = recs[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 1 && oy > 1) out.push(`"${a.text}" x "${b.text}"`);
    }
  }
  return out;
}

/** Stage mapping from two known labels: the pinned line (stage 36,4) and the cog's "sheets" caption (stage y 130). */
function stageMap(f) {
  const g = f.recs.find((r) => r.text.startsWith('Drag matches') || r.text.startsWith('Not on a sign'));
  const c = f.recs.find((r) => r.text === 'sheets');
  if (!g || !c) return null;
  const k = (c.y - g.y) / (130 - 4);
  return { k, x0: g.x - 36 * k, y0: g.y - 4 * k };
}

/** Card word rects: text whose stage y is in the tray (196-250), grouped by slot. */
function cards(f) {
  const m = stageMap(f);
  if (!m) return [null, null, null];
  const st = (r) => ({ x: (r.x + r.w / 2 - m.x0) / m.k, y: (r.y - m.y0) / m.k });
  const cols = [[], [], []];
  for (const r of f.recs) {
    const p = st(r);
    if (p.y > 196 && p.y < 250 && p.x > 0 && p.x < 180) cols[Math.min(2, Math.floor(p.x / 60))].push(r);
  }
  return cols.map((c) => (c.length ? { text: c.map((w) => w.text).join(' '), x: c[0].x + c[0].w / 2, y: c[0].y } : null));
}
const toPage = (f, x, y) => ({ x: f.left + x * f.sx, y: f.top + y * f.sy });

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let problems = 0;
  for (const [W, H] of VIEWPORTS) {
   for (let attempt = 1; attempt <= 3; attempt++) {
    const before = problems;
    try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(`${BASE}?mg=cog&seed=1&faction=unity&skip=1`);
    await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 });
    // past the host's 3-2-1-GO countdown (drawn over the cog; not part of the round's labels)
    for (let k = 0; k < 40; k++) {
      const f = await sample(page);
      if (f.recs.length && !f.recs.some((r) => /^(GO|[123])!?$/.test(r.text))) break;
      await page.waitForTimeout(500);
    }
    const check = async (name) => {
      const f = await sample(page);
      const bad = overlaps(f.recs);
      console.log(`${bad.length ? 'FAIL' : 'ok  '} cog ${W}x${H} ${name}${bad.length ? ': ' + bad.slice(0, 4).join(', ') : ''}`);
      problems += bad.length;
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/cog-labels-${name}-${W}x${H}.png`, timeout: 60000 }).catch(() => {});
      return f;
    };
    const f0 = await check('2-match');
    // three touches at once (two people at the phone): taps on every card in one burst
    const cs = cards(f0);
    console.log('     cards:', cs.map((c) => c && c.text).join(' | '));
    for (const c of cs) if (c) {
      const p = toPage(f0, c.x, c.y);
      await page.touchscreen.tap(p.x, p.y);
    }
    await check('3-taps');
    // drag cards to the cog one by one until a sheet counts (a sheet tick lights): 1 match left
    const m0 = stageMap(f0);
    const placards = f0.recs.filter((r) => m0 && (r.y - m0.y0) / m0.k > 16 && (r.y - m0.y0) / m0.k < 50).map((r) => r.text.toLowerCase());
    const order = cs.map((c, i) => ({ c, i, hit: c && placards.includes(c.text.split(' ')[0].toLowerCase()) ? 0 : 1 }))
      .filter((o) => o.c).sort((a, b) => a.hit - b.hit);
    for (const { c } of order) {
      const a = toPage(f0, c.x, c.y);
      const cog = toPage(f0, m0.x0 + 90 * m0.k, m0.y0 + 140 * m0.k);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      for (let k = 1; k <= 6; k++) await page.mouse.move(a.x + ((cog.x - a.x) * k) / 6, a.y + ((cog.y - a.y) * k) / 6);
      await page.mouse.up();
      const f = await check('drop');
      if (f.recs.some((r) => r.text.startsWith('+'))) break;
    }
    const f1 = await check('1-match');
    // a wrong sheet: its "Not wanted" popup and red X must not collide with any other label
    const live = f1.recs.filter((r) => m0 && (r.y - m0.y0) / m0.k > 16 && (r.y - m0.y0) / m0.k < 50).map((r) => r.text.toLowerCase());
    const decoy = cards(f1).find((c) => c && !live.includes(c.text.split(' ')[0].toLowerCase()));
    if (decoy) {
      const a = toPage(f1, decoy.x, decoy.y);
      const cog = toPage(f1, m0.x0 + 90 * m0.k, m0.y0 + 140 * m0.k);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      for (let k = 1; k <= 6; k++) await page.mouse.move(a.x + ((cog.x - a.x) * k) / 6, a.y + ((cog.y - a.y) * k) / 6);
      await page.mouse.up();
      await check('wrong');
    }
    await ctx.close();
    break;
    } catch (e) {
      problems = before;
      console.log(`retry ${W}x${H} (${String(e).split('\n')[0]}): another tool reloaded the dev server?`);
      if (attempt === 3) problems++;
    }
   }
  }
  await browser.close();
  console.log(problems ? `\n${problems} overlapping label pair(s)` : '\nno overlapping labels');
  process.exit(problems ? 1 : 0);
})();
