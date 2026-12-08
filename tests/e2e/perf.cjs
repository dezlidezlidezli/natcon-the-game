#!/usr/bin/env node
// Performance guard. Starts its own dev server (vite, port 5340), loads the hub and every built
// minigame (?mg=<id>&skip=1&autoplay=win) at an iPhone viewport (390x844 @3x) and records, from the
// dev-only `window.__ncPerf` hook in src/view/render/pipeline.ts:
//   draw calls and triangles per frame (all passes), shader programs, live textures and
//   geometries (renderer.info), JS ms per frame (update + render + 2D present; SwiftShader GPU
//   time is meaningless, so wall-clock fps is not reported) and JS heap growth over 10 s.
// Fails on > 80 draw calls, > 40k triangles, or textures / geometries that keep growing (leak).
//
//   node tests/e2e/perf.cjs
//   PERF_ONLY=hub,checkin PERF_SHOTS=/tmp/perf node tests/e2e/perf.cjs
//
// Playwright + Chromium are preinstalled globally: never npm install them.

const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PERF_PORT) || 5340;
const URL_ = `http://localhost:${PORT}/`;
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const ROOT = path.resolve(__dirname, '../..');
const MG_DIR = path.join(ROOT, 'src/minigames');
const built = fs
  .readdirSync(MG_DIR)
  .filter((d) => fs.existsSync(path.join(MG_DIR, d, 'index.ts')) && fs.existsSync(path.join(MG_DIR, d, 'meta.ts')));
const only = process.env.PERF_ONLY ? process.env.PERF_ONLY.split(',') : null;
const TARGETS = ['hub', ...built].filter((t) => !only || only.includes(t));
const SHOTS = process.env.PERF_SHOTS || '';
const EXTRA = process.env.PERF_QUERY ? '&' + process.env.PERF_QUERY : '';
const MAX_CALLS = 80;
const MAX_TRIS = 40000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Own vite server through the JS API with HMR and file watching off: other agents edit files while
// this runs, and an HMR full reload mid-measurement would wreck the sample. PERF_OVERRIDE=<dir>
// serves any file present under <dir> (mirroring the repo paths) instead of the repo copy, for
// before/after comparisons.
async function startServer() {
  const { createServer } = await import('vite');
  const override = process.env.PERF_OVERRIDE ? path.resolve(process.env.PERF_OVERRIDE) : '';
  const plugins = [];
  if (override) {
    plugins.push({
      name: 'perf-override',
      enforce: 'pre',
      async resolveId(source, importer, opts) {
        const imp = importer && importer.startsWith(override + '/') ? path.join(ROOT, path.relative(override, importer)) : importer;
        const r = await this.resolve(source, imp, { ...opts, skipSelf: true });
        if (!r || !r.id.startsWith(ROOT + '/src/')) return r;
        const alt = path.join(override, path.relative(ROOT, r.id));
        return fs.existsSync(alt) ? alt : r;
      },
    });
  }
  const server = await createServer({
    root: ROOT,
    configFile: path.join(ROOT, 'vite.config.ts'),
    logLevel: 'error',
    server: { port: PORT, strictPort: true, hmr: false, watch: null, fs: { strict: false } },
    plugins,
  });
  await server.listen();
  return server;
}

async function stopServer(server) {
  await server.close();
}

async function heap(cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  const h = await cdp.send('Runtime.getHeapUsage');
  return h.usedSize;
}

const snap = (page) => page.evaluate(() => globalThis.__ncPerf.snapshot());

async function measure(browser, target) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  const url = target === 'hub' ? `${URL_}?x=1${EXTRA}` : `${URL_}?mg=${target}&seed=7&faction=unity&skip=1&autoplay=win${EXTRA}`;
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && globalThis.__ncPerf, null, { timeout: 30000 });
  if (target === 'hub') {
    await sleep(1500);
    await page.mouse.click(195, 844 * 0.855); // through the title card
    await sleep(1500);
  } else await sleep(2500);
  const cdp = await ctx.newCDPSession(page);
  const h0 = await heap(cdp);
  await page.evaluate(() => globalThis.__ncPerf.reset());
  const counts = [];
  for (let i = 0; i < 5; i++) {
    const s = await snap(page);
    counts.push([s.textures, s.geometries]);
    await sleep(2000);
  }
  const s = await snap(page);
  counts.push([s.textures, s.geometries]);
  const h1 = await heap(cdp);
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    fs.writeFileSync(path.join(SHOTS, `${target}.png`), await page.screenshot());
  }
  await ctx.close();
  // steady growth: every 2 s sample up on the previous one, and a real rise overall
  const grows = (k) => counts.every((c, i) => i === 0 || c[k] >= counts[i - 1][k]) && counts[counts.length - 1][k] - counts[0][k] >= 10;
  const fails = [];
  if (s.calls.max > MAX_CALLS) fails.push(`draw calls ${s.calls.max} > ${MAX_CALLS}`);
  if (s.tris.max > MAX_TRIS) fails.push(`triangles ${s.tris.max} > ${MAX_TRIS}`);
  if (grows(0)) fails.push(`textures grow ${counts.map((c) => c[0]).join('>')}`);
  if (grows(1)) fails.push(`geometries grow ${counts.map((c) => c[1]).join('>')}`);
  for (const e of errors) fails.push('page error: ' + e);
  return { target, s, heapKb: Math.round((h1 - h0) / 1024), fails };
}

(async () => {
  const server = await startServer();
  const browser = await chromium.launch({ args: ARGS });
  const rows = [];
  try {
    for (const t of TARGETS) {
      try {
        rows.push(await measure(browser, t));
      } catch (err) {
        rows.push({ target: t, s: null, heapKb: 0, fails: ['did not run: ' + String(err).split('\n')[0].slice(0, 160)] });
      }
      const r = rows[rows.length - 1];
      process.stdout.write(`${t} ${r.fails.length ? 'FAIL' : 'ok'}\n`);
    }
  } finally {
    await browser.close();
    await stopServer(server);
  }
  const pad = (v, n) => String(v).padStart(n);
  console.log('\ntarget      calls(avg/max)  tris(avg/max)    prog  tex  geo  js ms(avg/p95)  heap+kB  res      q');
  for (const r of rows) {
    if (!r.s) {
      console.log(`${r.target.padEnd(10)}  -`);
      continue;
    }
    const s = r.s;
    console.log(
      `${r.target.padEnd(10)}  ${pad(Math.round(s.calls.avg), 5)}/${pad(s.calls.max, 4)}   ${pad(Math.round(s.tris.avg), 6)}/${pad(s.tris.max, 6)}  ${pad(s.programs, 4)} ${pad(s.textures, 4)} ${pad(s.geometries, 4)}  ${pad(s.ms.avg.toFixed(2), 6)}/${pad(s.ms.p95.toFixed(2), 6)}  ${pad(r.heapKb, 7)}  ${pad(s.res.join('x'), 7)}  ${s.level}`,
    );
  }
  const bad = rows.filter((r) => r.fails.length);
  for (const r of bad) console.log(`FAIL ${r.target}: ${r.fails.join('; ')}`);
  process.exit(bad.length ? 1 : 0);
})();
