#!/usr/bin/env node
// Walking smoothness guard (hub). Loads the hub with the stepped clock (`?step=1`), holds the
// stick along a fixed route (straight, diagonal, into a wall, around a corner) and draws frames
// at simulated 30, 60 and 120 Hz refresh (window.__ncFrameAt). Every frame it records where the
// player and two static landmarks are SHOWN (device px, after the vertex snap and the pipeline's
// sub-texel shift; __natconHub.screen) and the camera position, then reports per refresh rate:
//   lmJerk   rms frame-to-frame change of a landmark's screen step (px): 0 = perfectly even scroll
//   lmBack   landmark screen steps against the direction of the scroll (back-steps / +-1 alternation)
//   plJerk   the same for the player's shown position
//   relJerk  player-vs-landmark relative jerk (px)
//   camSpike max camera acceleration (m/s^2) while the stick is held steady
// and, in real time (normal clock), the frame-interval and JS-ms percentiles of the same walk.
// Fails over the thresholds below.
//
//   node tests/e2e/smooth.cjs     (own vite server on SMOOTH_PORT, default 5381, HMR and watching off
//                                  so other edits cannot reload the page mid-run; or SMOOTH_URL=...)
//   SMOOTH_QUERY=hubcam=lattice ...      (A/B: the old whole-texel camera)
//
// Playwright + Chromium are preinstalled globally: never npm install them.
const { chromium } = require('playwright');

const path = require('node:path');
const PORT = Number(process.env.SMOOTH_PORT) || 5381;
let URL_ = process.env.SMOOTH_URL || '';
const EXTRA = process.env.SMOOTH_QUERY ? '&' + process.env.SMOOTH_QUERY : '';
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
// Off the focal plane a vertex-snapped point still hops one texel now and then against the ground
// (perspective parallax on a whole-texel lattice; inherent and intended), hence the looser lm* limits.
// Measured (390x844@3): the old whole-texel camera (SMOOTH_QUERY=hubcam=lattice) gives focal jerk
// 3.2-4.8, focal err 7.5-7.9, lmErr 7.5-8.6, plErr 7.2-7.3, camSpike 156-2500; the sub-texel scroll
// gives 1.3-2.0, 2.4-3.0, 4.2-4.9, 3.3-3.8, 17-18. Back-steps of off-focal points (parallax
// texel hops) are reported, not limited.
const LIMITS = { fJerk: 2.5, fErr: 3.5, fBack: 4, lmJerk: 3, lmErr: 6, plErr: 4.5, plJerk: 3, relJerk: 4, camSpike: 40 };
/** [stick x, stick y (south +), seconds] */
const ROUTE = [
  [0, -1, 1.4], // straight north
  [0.71, -0.71, 1.2], // diagonal
  [1, 0, 1.0], // east
  [0, 1, 1.2], // south
  [-1, 0, 1.6], // west
  [-0.71, 0.71, 1.0], // diagonal back
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function intoHub(page) {
  for (let i = 0; i < 80; i++) {
    const st = await page.evaluate(() => window.__natconHub && window.__natconHub.state());
    if (st && st.mode === 'walk' && !st.modal && !st.screen) return st;
    if (st && (st.mode === 'title' || st.modal || st.screen)) {
      const vp = page.viewportSize();
      await page.mouse.click(vp.width / 2, vp.height * 0.855);
    }
    await page.evaluate(() => window.__ncStep && window.__ncStep(250));
    await sleep(50);
  }
  throw new Error('never reached walk mode');
}

function stats(rec, key) {
  // rec: frames of one steady stick segment; key -> [x, y] shown, key + 'i' -> [x, y] ideal
  // (unsnapped camera at the true follow position, no rounding)
  let jerk = 0;
  let ideal = 0;
  let n = 0;
  let back = 0;
  const off = [0, 0];
  for (const r of rec) for (let k = 0; k < 2; k++) off[k] += (r[key][k] - r[key + 'i'][k]) / rec.length;
  let err = 0;
  for (const r of rec) for (let k = 0; k < 2; k++) err = Math.max(err, Math.abs(r[key][k] - r[key + 'i'][k] - off[k]));
  for (let i = 2; i < rec.length; i++) {
    const [a, b, c] = [rec[i - 2][key], rec[i - 1][key], rec[i][key]];
    const [ai, bi, ci] = [rec[i - 2][key + 'i'], rec[i - 1][key + 'i'], rec[i][key + 'i']];
    for (let k = 0; k < 2; k++) {
      const d1 = b[k] - a[k];
      const d2 = c[k] - b[k];
      jerk += (d2 - d1) ** 2;
      ideal += (ci[k] - 2 * bi[k] + ai[k]) ** 2;
      n++;
      // a shown step against the true motion (a back-step or a +-1 alternation)
      const t2 = ci[k] - bi[k];
      if (Math.abs(t2) > 0.5 && d2 !== 0 && Math.sign(d2) !== Math.sign(t2)) back++;
    }
  }
  return { jerk: Math.sqrt(jerk / Math.max(1, n)), ideal: Math.sqrt(ideal / Math.max(1, n)), back, err };
}

async function stepped(browser, hz) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(`${URL_}?step=1${EXTRA}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000 });
  await intoHub(page);
  const out = await page.evaluate(
    async ({ hz, route }) => {
      const H = window.__natconHub;
      const st0 = H.state();
      H.tp(-14, -22.6);
      const x0 = -14;
      const z0 = -22.6;
      const lm = [
        [x0 + 3, 0.6, z0 - 7],
        [x0 - 4, 2.2, z0 - 3],
      ];
      let t = performance.now() + 1000;
      const dt = 1000 / hz;
      const frames = [];
      // settle
      for (let i = 0; i < hz; i++) window.__ncFrameAt((t += dt));
      for (let s = 0; s < route.length; s++) {
        const [sx, sy, secs] = route[s];
        H.stick(sx, sy);
        // a third landmark on the ground where the camera looks as the segment starts (the focal
        // plane: the texel-snapped camera plus picture shift should show it exactly)
        const s0 = H.state();
        const fp = [s0.followX + sx * 2, 0, s0.followZ + sy * 2];
        const n = Math.round(secs * hz);
        for (let i = 0; i < n; i++) {
          window.__ncFrameAt((t += dt));
          const st = H.state();
          frames.push({
            seg: s,
            i,
            t: t / 1000,
            p: [st.x, st.z],
            cam: [st.camX, st.camZ],
            follow: [st.followX, st.followZ],
            pl: H.screen('player', 1),
            a: H.screen(...lm[0]),
            b: H.screen(...lm[1]),
            pli: H.screen('player', 1, 0, true),
            ai: H.screen(...lm[0], true),
            bi: H.screen(...lm[1], true),
            f: H.screen(...fp),
            fi: H.screen(...fp, true),
          });
        }
      }
      H.stick(null);
      return { frames, st0 };
    },
    { hz, route: ROUTE },
  );
  await ctx.close();
  const f = out.frames;
  // steady part of each segment: skip the first 0.35 s (turning, camera catching up)
  const segs = ROUTE.map((_, s) => f.filter((r) => r.seg === s && r.i >= Math.round(0.35 * hz)));
  const agg = { fSegs: 0, fJerk: 0, fBack: 0, fErr: 0, lmJerk: 0, lmBack: 0, lmErr: 0, plJerk: 0, plErr: 0, relJerk: 0, idealJerk: 0, camSpike: 0 };
  let nj = 0;
  for (const seg of segs) {
    for (const r of seg) {
      r.rel = [r.pl[0] - r.a[0], r.pl[1] - r.a[1]];
      r.reli = [r.pli[0] - r.ai[0], r.pli[1] - r.ai[1]];
    }
    const A = stats(seg, 'a');
    const B = stats(seg, 'b');
    const PL = stats(seg, 'pl');
    const F = stats(seg, 'f');
    if (process.env.SMOOTH_VERBOSE) console.log(hz, 'seg', seg[0] && seg[0].seg, 'focal err', F.err.toFixed(2), 'back', F.back, 'pl err', PL.err.toFixed(2));
    // the focal check only where the depth holds (the camera does not move north/south much):
    // a point moving in depth leaves the focal plane and hops texels like any other (parallax)
    const zs = seg.map((r) => r.follow[1]);
    if (seg.length && Math.max(...zs) - Math.min(...zs) < 1.2) {
      agg.fJerk = Math.max(agg.fJerk, F.jerk);
      agg.fBack += F.back;
      agg.fErr = Math.max(agg.fErr, F.err);
      agg.fSegs++;
    }
    agg.lmJerk += (A.jerk + B.jerk) / 2;
    agg.idealJerk += (A.ideal + B.ideal) / 2;
    agg.lmBack += A.back + B.back;
    agg.lmErr = Math.max(agg.lmErr, A.err, B.err);
    agg.plErr = Math.max(agg.plErr, PL.err);
    agg.plJerk += PL.jerk;
    agg.relJerk += stats(seg, 'rel').jerk;
    nj++;
    const h = 1 / hz;
    for (let i = 2; i < seg.length; i++) {
      for (let k = 0; k < 2; k++) {
        // the camera as SHOWN = the follow position (the drawn camera is snapped, the picture shift makes up the rest)
        const c = (j) => (process.env.SMOOTH_QUERY && /hubcam=lattice/.test(process.env.SMOOTH_QUERY) ? seg[j].cam[k] : seg[j].follow[k]);
        const acc = Math.abs(c(i) - 2 * c(i - 1) + c(i - 2)) / (h * h);
        agg.camSpike = Math.max(agg.camSpike, acc);
      }
    }
  }
  agg.lmJerk /= nj;
  agg.plJerk /= nj;
  agg.relJerk /= nj;
  agg.idealJerk /= nj;
  const last = f[f.length - 1];
  const segEnd = ROUTE.map((_, s) => f.filter((r) => r.seg === s).pop().p.map((v) => Math.round(v * 100) / 100));
  if (process.env.SMOOTH_VERBOSE) console.log(hz, JSON.stringify(segEnd));
  return { hz, ...agg, end: last.p, endCam: last.cam };
}

async function realtime(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(EXTRA ? `${URL_}?${EXTRA.slice(1)}` : URL_, { waitUntil: 'commit', timeout: 90000 });
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000 });
  for (let i = 0; i < 30; i++) {
    const st = await page.evaluate(() => window.__natconHub && window.__natconHub.state());
    if (st && st.mode === 'walk' && !st.modal && !st.screen) break;
    await page.mouse.click(195, 844 * 0.855);
    await sleep(600);
  }
  await page.evaluate(() => {
    window.__natconHub.tp(-14, -22.6);
    window.__ncPerf && window.__ncPerf.reset();
    const iv = [];
    let last = 0;
    window.__smoothIv = iv;
    const f = (t) => {
      if (last) iv.push(t - last);
      last = t;
      if (!window.__smoothStop) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  for (const [sx, sy, secs] of ROUTE) {
    await page.evaluate(([x, y]) => window.__natconHub.stick(x, y), [sx, sy]);
    await sleep(secs * 1000);
  }
  const res = await page.evaluate(() => {
    window.__smoothStop = 1;
    window.__natconHub.stick(null);
    const v = window.__smoothIv.slice().sort((a, b) => a - b);
    const q = (p) => v[Math.min(v.length - 1, Math.floor(v.length * p))];
    return { n: v.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), long: v.filter((x) => x > 25).length, js: window.__ncPerf ? window.__ncPerf.snapshot().ms : null };
  });
  await ctx.close();
  return res;
}

(async () => {
  let server = null;
  if (!URL_) {
    const { createServer } = await import('vite');
    const ROOT = path.resolve(__dirname, '../..');
    server = await createServer({ root: ROOT, configFile: path.join(ROOT, 'vite.config.ts'), logLevel: 'error', server: { port: PORT, strictPort: true, hmr: false, watch: null } });
    await server.listen();
    URL_ = `http://localhost:${PORT}/`;
  }
  const browser = await chromium.launch({ args: ARGS });
  const fails = [];
  const ends = [];
  const lines = [];
  const log = (x) => lines.push(x);
  try {
    for (const hz of [30, 60, 120]) {
      const r = await stepped(browser, hz);
      ends.push(r);
      const fmt = (x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : x);
      log(`${hz} Hz  focal(${r.fSegs} segs): jerk ${fmt(r.fJerk)} err ${fmt(r.fErr)} back ${r.fBack} | lmJerk ${fmt(r.lmJerk)} (ideal ${fmt(r.idealJerk)})  lmErr ${fmt(r.lmErr)}  plErr ${fmt(r.plErr)}  lmBack ${r.lmBack}  plJerk ${fmt(r.plJerk)}  relJerk ${fmt(r.relJerk)}  camSpike ${fmt(r.camSpike)}  end ${r.end.map(fmt)}`);
      if (!r.fSegs) fails.push(`${hz} Hz: no segment held its depth (route changed?)`);
      for (const k of Object.keys(LIMITS)) if (r[k] > LIMITS[k]) fails.push(`${hz} Hz ${k} ${fmt(r[k])} > ${LIMITS[k]}`);
    }
    // the same route ends in the same place whatever the refresh rate (dt-correct motion)
    const d = Math.max(...ends.map((e) => Math.hypot(e.end[0] - ends[1].end[0], e.end[1] - ends[1].end[1])));
    const dc = Math.max(...ends.map((e) => Math.hypot(e.endCam[0] - ends[1].endCam[0], e.endCam[1] - ends[1].endCam[1])));
    log(`end spread across rates: player ${d.toFixed(3)} m, camera ${dc.toFixed(3)} m`);
    if (d > 0.35) fails.push(`player end spread ${d.toFixed(3)} m`);
    if (!process.env.SMOOTH_NO_REALTIME) {
      // (a fresh browser: after the stepped pages Chromium stopped firing rAF for new pages)
      const b2 = await chromium.launch({ args: ARGS });
      const rt = await realtime(b2).finally(() => b2.close());
      log(`real time (SwiftShader): frames ${rt.n}  interval p50 ${rt.p50?.toFixed(1)} p95 ${rt.p95?.toFixed(1)} p99 ${rt.p99?.toFixed(1)} ms  >25ms ${rt.long}  js ${rt.js ? `avg ${rt.js.avg.toFixed(2)} p95 ${rt.js.p95.toFixed(2)} max ${rt.js.max.toFixed(2)}` : 'n/a'}`);
    }
  } finally {
    await browser.close();
    if (server) await server.close();
    console.log('\n' + lines.join('\n'));
  }
  if (fails.length) {
    console.log('FAIL\n  ' + fails.join('\n  '));
    process.exit(1);
  }
  console.log('OK');
})();
