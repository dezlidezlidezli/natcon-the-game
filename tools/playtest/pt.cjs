#!/usr/bin/env node
/* Play-test driver: one persistent headless Chromium, game time moves only on actions.
 * See tools/playtest/README.md. No dependencies beyond the globally installed `playwright`. */
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const SESSION = process.env.PT_SESSION || 'default';
const DIR = process.env.PT_DIR || path.join(os.tmpdir(), `natcon-pt-${SESSION}`);
const INFO = path.join(DIR, 'daemon.json');
const FRAME = 1000 / 60;

function parse(argv) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const nx = argv[i + 1];
      if (nx === undefined || (nx.startsWith('--') && isNaN(Number(nx)))) opt[k] = true;
      else opt[k] = argv[++i];
    } else pos.push(a);
  }
  return { pos, opt };
}
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');

// ------------------------------------------------------------------ client
async function client(argv) {
  const cmd = argv[0];
  if (cmd === 'start') return startDaemon(argv.slice(1));
  if (!cmd || cmd === 'help') {
    out({ ok: true, usage: 'pt start --url U [--w 390 --h 844 --query "mg=punch&seed=3&skip=1" --precise --think-scale 1 --dpr 1] | look | tap x y [--after ms] | hold x y --for ms [--after ms] | drag x1 y1 x2 y2 --over ms [--after ms] | down x y | move x y [--over ms] | up | wait ms | film [x y] --for ms --every ms [--crop x,y,w,h] [--trail] (inputs: --think easy|normal|hard, --blind) | mark [name] | restore [name] | log | state | stop' });
    return;
  }
  let info;
  try {
    info = JSON.parse(fs.readFileSync(INFO, 'utf8'));
  } catch {
    out({ ok: false, error: `no daemon (run: pt start --url ...); dir ${DIR}` });
    process.exitCode = 1;
    return;
  }
  const res = await post(info.port, { argv }).catch((e) => ({ ok: false, error: String(e.message || e) }));
  out(res);
  if (!res.ok) process.exitCode = 1;
}

function post(port, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port, path: '/', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } }, (r) => {
      let s = '';
      r.on('data', (c) => (s += c));
      r.on('end', () => {
        try {
          resolve(JSON.parse(s));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
    req.end(data);
  });
}

async function startDaemon(argv) {
  fs.mkdirSync(DIR, { recursive: true });
  if (fs.existsSync(INFO)) {
    try {
      const info = JSON.parse(fs.readFileSync(INFO, 'utf8'));
      await post(info.port, { argv: ['stop'] });
    } catch {
      /* stale */
    }
    fs.rmSync(INFO, { force: true });
  }
  const logFd = fs.openSync(path.join(DIR, 'daemon.log'), 'w');
  const child = spawn(process.execPath, [__filename, '__daemon', ...argv], { detached: true, stdio: ['ignore', logFd, logFd], env: { ...process.env, PT_DIR: DIR } });
  child.unref();
  const t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    await new Promise((r) => setTimeout(r, 200));
    if (fs.existsSync(INFO)) {
      const info = JSON.parse(fs.readFileSync(INFO, 'utf8'));
      if (info.error) {
        out({ ok: false, error: info.error });
        process.exitCode = 1;
        return;
      }
      const res = await post(info.port, { argv: ['look'] });
      out({ ...res, started: true, dir: DIR, pid: info.pid });
      return;
    }
  }
  out({ ok: false, error: 'daemon did not start; see ' + path.join(DIR, 'daemon.log') });
  process.exitCode = 1;
}

/** Runs inside a blank page: one onion-skin image of the frames. Base: the LAST frame. Earlier
 * frames (`ghosts` of them, evenly spaced) are pasted, semi-transparent, only where they differ
 * from the last frame, i.e. where something USED to be; each such ghost is outlined in its time
 * colour (blue = first ... yellow ... red = last) and labelled with its frame number. Movers'
 * final positions are redrawn crisp on top with a thick red outline. A dot per frame per mover
 * (centre of what moved) traces the paths. Returns a PNG data URL. */
async function trailPainter({ pngs, labels, ghosts }) {
  const imgs = await Promise.all(pngs.map((b) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = 'data:image/png;base64,' + b; })));
  const n = imgs.length;
  const w = imgs[0].naturalWidth;
  const h = imgs[0].naturalHeight;
  const P = w * h;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const data = imgs.map((im) => (g.drawImage(im, 0, 0), g.getImageData(0, 0, w, h).data));
  const L = data[n - 1];
  const diff = (A, B) => { const m = new Uint8Array(P); for (let q = 0, p = 0; q < P; q++, p += 4) if (Math.abs(A[p] - B[p]) + Math.abs(A[p + 1] - B[p + 1]) + Math.abs(A[p + 2] - B[p + 2]) > 80) m[q] = 1; return m; };
  const K = Math.max(2, Math.min(n, ghosts || 6));
  const gl = [...new Set(Array.from({ length: K }, (_, k) => Math.round((k * (n - 1)) / (K - 1))))].sort((a, b) => a - b);
  // coarse grid + blobs
  const S = Math.max(4, Math.round(Math.min(w, h) / 80));
  const gw = Math.ceil(w / S);
  const gh = Math.ceil(h / S);
  const blobsOf = (m) => {
    const cell = new Uint16Array(gw * gh);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) cell[((y / S) | 0) * gw + ((x / S) | 0)]++;
    const on = (k) => cell[k] > (S * S) / 5;
    const seen = new Uint8Array(gw * gh);
    const blobs = [];
    for (let k = 0; k < gw * gh; k++) {
      if (seen[k] || !on(k)) continue;
      const st = [k];
      const cells = [];
      seen[k] = 1;
      let sx = 0;
      let sy = 0;
      while (st.length) {
        const c = st.pop();
        cells.push(c);
        const cx = c % gw;
        const cy = (c / gw) | 0;
        sx += cx;
        sy += cy;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx;
          const ny = cy + dy;
          const nk = ny * gw + nx;
          if (nx >= 0 && ny >= 0 && nx < gw && ny < gh && !seen[nk] && on(nk)) (seen[nk] = 1), st.push(nk);
        }
      }
      if (cells.length >= 4) blobs.push({ cells, x: (sx / cells.length + 0.5) * S, y: (sy / cells.length + 0.5) * S });
    }
    return blobs;
  };
  // typical scene: per-pixel median of up to 15 frames
  const pick = [...new Set(Array.from({ length: Math.min(15, n) }, (_, k) => Math.round((k * (n - 1)) / Math.max(1, Math.min(15, n) - 1))))];
  const bg = new Uint8ClampedArray(P * 4);
  const tmp = new Array(pick.length);
  for (let p = 0; p < P * 4; p++) {
    for (let k = 0; k < pick.length; k++) tmp[k] = data[pick[k]][p];
    tmp.sort((a, b) => a - b);
    bg[p] = tmp[tmp.length >> 1];
  }
  const and = (A, B) => A.map((v, q) => v & B[q]);
  // ghost i: where frame i differs from both the end and the typical scene (something WAS there)
  const G = gl.filter((i) => i !== n - 1).map((i) => ({ i, m: and(diff(data[i], L), diff(data[i], bg)) }));
  // final movers (drawn crisp, never covered by ghosts): last-frame pixels that differ from the
  // typical scene or from the first frame
  const Fm = diff(L, bg);
  const F0 = diff(L, data[0]);
  for (let q = 0; q < P; q++) Fm[q] |= F0[q];
  const out = new Uint8ClampedArray(P * 4);
  for (let p = 0; p < P * 4; p += 4) {
    for (let c = 0; c < 3; c++) out[p + c] = 0.6 * L[p + c] + 10;
    out[p + 3] = 255;
  }
  G.forEach(({ i, m }, k) => {
    const d = data[i];
    const a = 0.55 + (0.3 * k) / Math.max(1, G.length - 1);
    for (let q = 0, p = 0; q < P; q++, p += 4) if (m[q] && !Fm[q]) for (let c = 0; c < 3; c++) out[p + c] = (1 - a) * out[p + c] + a * d[p + c];
  });
  for (let q = 0, p = 0; q < P; q++, p += 4) if (Fm[q]) for (let c = 0; c < 3; c++) out[p + c] = L[p + c];
  const scale = Math.max(1, Math.min(3, 780 / w, 1500 / h));
  const legendH = 34;
  const oc = document.createElement('canvas');
  oc.width = Math.round(w * scale);
  oc.height = Math.round(h * scale) + legendH;
  const o = oc.getContext('2d');
  g.putImageData(new ImageData(out, w, h), 0, 0);
  o.imageSmoothingEnabled = false;
  o.fillStyle = '#000';
  o.fillRect(0, 0, oc.width, oc.height);
  o.drawImage(cv, 0, 0, w * scale, h * scale);
  const css = (i) => `hsl(${240 - 240 * (n > 1 ? i / (n - 1) : 1)},100%,60%)`;
  const mark = new Uint8Array(gw * gh);
  const E = S * scale;
  const outline = (b, col, lw) => {
    for (const c of b.cells) mark[c] = 1;
    o.strokeStyle = col;
    o.lineWidth = lw;
    o.beginPath();
    for (const c of b.cells) {
      const cx = c % gw;
      const cy = (c / gw) | 0;
      const X = cx * E;
      const Y = cy * E;
      if (cy === 0 || !mark[c - gw]) (o.moveTo(X, Y), o.lineTo(X + E, Y));
      if (cy === gh - 1 || !mark[c + gw]) (o.moveTo(X, Y + E), o.lineTo(X + E, Y + E));
      if (cx === 0 || !mark[c - 1]) (o.moveTo(X, Y), o.lineTo(X, Y + E));
      if (cx === gw - 1 || !mark[c + 1]) (o.moveTo(X + E, Y), o.lineTo(X + E, Y + E));
    }
    o.stroke();
    for (const c of b.cells) mark[c] = 0;
  };
  const label = (txt, x, y, col) => {
    o.font = 'bold 18px monospace';
    o.textAlign = 'center';
    o.textBaseline = 'middle';
    o.lineWidth = 4;
    o.strokeStyle = '#000';
    o.fillStyle = col;
    o.strokeText(txt, x, y);
    o.fillText(txt, x, y);
  };
  // path dots: centre of what moved between consecutive frames
  for (let i = 1; i < n; i++)
    for (const b of blobsOf(diff(data[i], data[i - 1]))) {
      o.fillStyle = css(i);
      o.strokeStyle = '#000';
      o.lineWidth = 1.5;
      o.beginPath();
      o.arc(b.x * scale, b.y * scale, 3.5, 0, Math.PI * 2);
      o.fill();
      o.stroke();
    }
  const marks = [];
  for (const { i, m } of G) {
    for (const b of blobsOf(m)) (outline(b, css(i), 3), marks.push([String(i + 1), b.x * scale, b.y * scale, css(i)]));
  }
  for (const b of blobsOf(Fm)) (outline(b, css(n - 1), 4), marks.push([`${n}`, b.x * scale, b.y * scale, css(n - 1)]));
  for (const mk of marks) label(...mk);
  const ly = h * scale;
  const grad = o.createLinearGradient(10, 0, oc.width - 10, 0);
  for (const f of [0, 0.25, 0.5, 0.75, 1]) grad.addColorStop(f, css(f * (n - 1)));
  o.fillStyle = grad;
  o.fillRect(10, ly + 4, oc.width - 20, 8);
  o.font = 'bold 15px monospace';
  o.fillStyle = '#fff';
  o.textBaseline = 'top';
  o.textAlign = 'left';
  o.fillText(`#1 ${labels[0]}: where things WERE (ghosts)`, 10, ly + 15);
  o.textAlign = 'right';
  o.fillText(`#${n} ${labels[n - 1]}: END (thick)`, oc.width - 10, ly + 15);
  return oc.toDataURL('image/png');
}

// ------------------------------------------------------------------ daemon
async function daemon(argv) {
  const { opt } = parse(argv);
  const { chromium } = require('playwright');
  const W = Number(opt.w || 390);
  const H = Number(opt.h || 844);
  const dpr = Number(opt.dpr || 1);
  const human = !opt.precise;
  const thinkScale = opt['think-scale'] == null || opt['think-scale'] === true ? 1 : Number(opt['think-scale']);
  if (!(thinkScale >= 0 && thinkScale <= 2)) throw new Error('--think-scale wants a number 0..2');
  let base = String(opt.url || 'http://localhost:5173/');
  const query = String(opt.query || '');
  const url = base + (base.includes('?') ? '&' : '?') + 'step=1' + (query ? '&' + query.replace(/^\?/, '') : '');
  const seed0 = Number(opt.hseed || (query.match(/seed=(\d+)/) || [])[1] || 1) >>> 0;
  const shots = path.join(DIR, 'shots');
  fs.mkdirSync(shots, { recursive: true });

  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ctx = null;
  let page = null;
  let cdp = null;
  let ops = []; // the exact applied inputs, for replay: {op:'step',ms} | {op:'touch',type,x,y}
  let gt = 0; // game ms since stepped mode began
  let sinceLook = 1e9; // game ms since the last look
  // thinking time: game ms of the first unpaid look since the last input; null = none (a planned
  // --blind sequence). wait/film reset it to their end (their last frame is a fresh look).
  let thinkFrom = null;
  let thoughtTotal = 0;
  let thinkCounts = { easy: 0, normal: 0, hard: 0 };
  const DECIDE = { easy: 150, normal: 600, hard: 1500 };
  let fingerDown = null; // {x,y}
  let lastInputT = null; // game ms of the last applied touch
  let lastPlaying = null; // last state seen while screen == 'playing' (for `ended`)
  let shotN = 0;
  const marks = new Map();
  const errors = [];
  // seeded human error (mulberry32)
  let rs = seed0 ^ 0x9e3779b9;
  const rnd = () => {
    rs = (rs + 0x6d2b79f5) >>> 0;
    let t = rs;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const jit = (k) => (human ? (rnd() * 2 - 1) * k : 0);

  async function open() {
    if (ctx) await ctx.close().catch(() => {});
    ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
    page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 200)));
    cdp = await ctx.newCDPSession(page);
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window.__ncState === 'function' && window.__ncState().screen !== 'loading', null, { timeout: 60000, polling: 100 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
    await page.evaluate(() => window.__ncDraw());
    gt = 0;
    fingerDown = null;
    thinkFrom = null;
  }

  const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  async function rawStep(ms) {
    const r = await page.evaluate((m) => window.__ncStep(m), ms);
    gt = r.t;
    return r;
  }
  async function rawTouch(type, x, y) {
    const touchPoints = type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await settle();
  }
  async function step(ms) {
    if (!(ms > 0)) return;
    ops.push({ op: 'step', ms });
    await rawStep(ms);
    sinceLook += ms;
  }
  async function touch(type, x, y) {
    x = Math.max(0, Math.min(W - 1, Math.round(x)));
    y = Math.max(0, Math.min(H - 1, Math.round(y)));
    ops.push({ op: 'touch', type, x, y, t: gt });
    await rawTouch(type, x, y);
    lastInputT = gt;
    fingerDown = type === 'touchEnd' || type === 'touchCancel' ? null : { x, y };
  }
  const r1 = (v) => Math.round(v * 10) / 10;
  /** Thinking + reaction: after a look, the input lands only once perception (350 ms) + the
   * declared decision cost (--think easy/normal/hard = 150/600/1500 ms), ±20 % seeded jitter,
   * x --think-scale, has passed since that look (never less than the old 180-260 ms reaction).
   * wait/film reset the pending look to their end. No look since the last input
   * (a --blind sequence): motor time only. Then --after. Returns the thinking ms charged. */
  let lastThink = 0;
  async function react(after, think) {
    const lvl = think == null || think === true ? 'normal' : String(think);
    if (!(lvl in DECIDE)) throw new Error('--think wants easy, normal or hard');
    lastThink = 0;
    if (human && thinkFrom != null) {
      const reaction = 180 + rnd() * 80;
      const thinkNeed = (350 + DECIDE[lvl]) * (1 + (rnd() * 2 - 1) * 0.2) * thinkScale;
      const need = Math.max(reaction, thinkNeed);
      const have = gt - thinkFrom;
      thinkCounts[lvl]++;
      if (have < need) {
        lastThink = need - have;
        await step(lastThink);
        thoughtTotal += lastThink;
      }
    }
    thinkFrom = null;
    let a = Number(after || 0);
    if (a > 0) a = Math.max(0, a + jit(60));
    await step(a);
    return lastThink;
  }
  const pt = (x, y) => [Number(x) + jit(6), Number(y) + jit(6)];
  const dur = (ms, min = FRAME) => Math.max(min, Number(ms) + jit(60));
  async function state() {
    return page.evaluate(() => window.__ncState());
  }
  async function look(tag = 'look') {
    const file = path.join(shots, `${String(++shotN).padStart(4, '0')}-${tag}.png`);
    await page.screenshot({ path: file });
    sinceLook = 0;
    if (thinkFrom == null) thinkFrom = gt;
    return file;
  }
  /** Returns what actually happened after human error: where it landed, press/release game ms. */
  async function pressFor(x, y, ms) {
    const look0 = gt - sinceLook;
    await touch('touchStart', x, y);
    const at = { ...fingerDown };
    const pressedAt = gt;
    await step(ms);
    await touch('touchEnd', at.x, at.y);
    const releasedAt = gt;
    await step(FRAME); // one frame so the release shows
    return { ...at, pressedAt: r1(pressedAt), releasedAt: r1(releasedAt), heldMs: r1(releasedAt - pressedAt), afterLookMs: r1(pressedAt - look0) };
  }
  function parseCrop(c) {
    if (!c || c === true) return null;
    const v = String(c).split(/[ ,]+/).map(Number);
    if (v.length !== 4 || v.some((n) => !isFinite(n))) throw new Error('--crop wants x,y,w,h in CSS px');
    const x = Math.max(0, Math.min(W - 1, v[0]));
    const y = Math.max(0, Math.min(H - 1, v[1]));
    return { x, y, width: Math.max(1, Math.min(W - x, v[2])), height: Math.max(1, Math.min(H - y, v[3])) };
  }
  /** film: frames every `every` ms for `for` ms (optionally holding at x y), stops early when
   * __ncState().screen changes (a held finger is then cancelled, so nothing gets tapped).
   * Output: contact sheets (<= 12 tiles each, split automatically) or, with --trail, one image. */
  async function film(o, pos) {
    const forMs = Number(o.for || 2000);
    const every = Math.max(FRAME, Number(o.every || 250));
    const crop = parseCrop(o.crop);
    const cw = crop ? crop.width : W;
    const ch = crop ? crop.height : H;
    const holding = pos.length >= 2;
    let pressedAt;
    if (holding) {
      await react(o.after, o.think);
      const [x, y] = pt(pos[0], pos[1]);
      await touch('touchStart', x, y);
      pressedAt = gt;
    } else await step(Number(o.after || 0));
    const screen0 = (await state()).screen;
    const start = gt;
    const frames = [];
    let stopped = null;
    const snap = async (st) => {
      const buf = await page.screenshot(crop ? { clip: crop } : {});
      frames.push({ t: gt, rel: Math.round(gt - start), since: lastInputT == null ? null : Math.round(gt - lastInputT), st, png: buf.toString('base64') });
    };
    for (let t = 0; t < forMs - 1e-6 && !stopped; ) {
      const chunk = Math.min(every, forMs - t);
      let done = 0;
      while (done < chunk - 1e-6) {
        const d = Math.min(50, chunk - done);
        await step(d);
        done += d;
        const st = await state();
        if (st.screen !== screen0) {
          stopped = { at: r1(gt), from: screen0, to: st.screen };
          break;
        }
      }
      t += done;
      await snap(await withEnded(await state()));
    }
    let released;
    if (holding && fingerDown) {
      if (stopped) {
        await touch('touchCancel', fingerDown.x, fingerDown.y); // system-style cancel: no tap, no click
        released = { cancelledAt: r1(gt), why: 'screen changed; finger lifted as a cancel so nothing on the new screen was pressed' };
      } else {
        await touch('touchEnd', fingerDown.x, fingerDown.y);
        released = { releasedAt: r1(gt) };
      }
      await step(FRAME);
    }
    const label = (f, i) =>
      `#${i + 1} t=${(f.t / 1000).toFixed(2)}s` +
      (f.since != null ? ` +${(f.since / 1000).toFixed(2)}s since input` : '') +
      `\n${f.st.timeLeft != null ? 'left ' + Number(f.st.timeLeft).toFixed(2) + ' ' : ''}${f.st.score != null ? 'score ' + f.st.score : ''}${f.st.screen !== screen0 ? ' ' + f.st.screen.toUpperCase() : ''}`;
    const files = [];
    const counts = [];
    const sheet = await ctx.newPage();
    if (o.trail) {
      await sheet.setViewportSize({ width: 800, height: 800 });
      await sheet.setContent('<body style="margin:0;background:#111"></body>');
      const dataUrl = await sheet.evaluate(trailPainter, { pngs: frames.map((f) => f.png), labels: frames.map((f) => `${(f.t / 1000).toFixed(2)}s`), ghosts: o.trail === true ? 6 : Number(o.trail) });
      const file = path.join(shots, `${String(++shotN).padStart(4, '0')}-trail.png`);
      fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
      files.push(file);
    } else {
      // tiles: >= 240 px wide, <= 12 per sheet, each sheet <= ~1560 x 1700 px so it is not downscaled
      const tw = Math.round(Math.max(240, Math.min(480, cw, (520 * cw) / ch)));
      const th = Math.round((ch * tw) / cw);
      const cols = Math.max(1, Math.min(4, Math.floor(1560 / (tw + 8)), frames.length));
      const rows = Math.max(1, Math.floor(1700 / (th + 8)));
      const per = Math.max(1, Math.min(12, cols * rows));
      for (let s0 = 0; s0 < frames.length; s0 += per) {
        const part = frames.slice(s0, s0 + per);
        const cells = part
          .map((f, k) => `<div class=c><img src="data:image/png;base64,${f.png}" width=${tw} height=${th}><b>${label(f, s0 + k).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</b></div>`)
          .join('');
        const nc = Math.min(cols, part.length);
        await sheet.setViewportSize({ width: nc * (tw + 8) + 8, height: 200 });
        await sheet.setContent(`<style>body{margin:4px;background:#222;display:grid;grid-template-columns:repeat(${nc},${tw + 8}px)}.c{padding:4px;position:relative}img{display:block;image-rendering:pixelated}b{position:absolute;left:4px;top:4px;white-space:pre;font:bold ${tw >= 320 ? 20 : 16}px/1.15 monospace;color:#ff0;background:rgba(0,0,0,.72);padding:3px 5px}</style>${cells}`);
        const file = path.join(shots, `${String(++shotN).padStart(4, '0')}-film-${files.length + 1}.png`);
        await sheet.screenshot({ path: file, fullPage: true });
        files.push(file);
        counts.push(part.length);
      }
    }
    await sheet.close();
    sinceLook = 0;
    thinkFrom = gt; // reset: the watch already paid for the old look; the last frame is a new one
    const res = { frames: frames.map((f, i) => ({ n: i + 1, t: Math.round(f.t), sinceInput: f.since, rel: f.rel, timeLeft: f.st.timeLeft, score: f.st.score, screen: f.st.screen })) };
    if (o.trail) res.trail = files[0];
    else Object.assign(res, { sheets: files, perSheet: counts });
    if (pressedAt != null) res.pressedAt = r1(pressedAt);
    if (released) Object.assign(res, released);
    if (crop) res.crop = crop;
    if (stopped) res.stoppedEarly = { ...stopped, note: `screen changed ${stopped.from} -> ${stopped.to}; filming stopped` };
    return res;
  }
  /** The host exposes no end reason; derive one from the timer (last 'playing' state seen). */
  async function withEnded(st) {
    if (st.screen === 'playing') lastPlaying = st;
    if (st.screen !== 'result') return st;
    const left = st.timeLeft != null ? st.timeLeft : lastPlaying && lastPlaying.timeLeft;
    st.ended = left != null && left <= 0.05 ? 'timer ran out' : `before the timer (${left == null ? '?' : Number(left).toFixed(2)} s left); the game does not report why: read the result card`;
    return st;
  }
  async function replay(list) {
    await open();
    for (const o of list) {
      if (o.op === 'step') await rawStep(o.ms);
      else await rawTouch(o.type, o.x, o.y);
    }
    ops = list.slice();
    fingerDown = null;
    thinkFrom = null;
    lastInputT = null;
    for (const o of list) {
      if (o.op !== 'touch') continue;
      fingerDown = o.type === 'touchEnd' || o.type === 'touchCancel' ? null : { x: o.x, y: o.y };
      lastInputT = o.t;
    }
  }

  async function run(argv) {
    const { pos, opt: o } = parse(argv);
    const cmd = pos.shift();
    const res = { ok: true, cmd };
    lastThink = 0;
    const isInput = ['tap', 'hold', 'drag', 'down', 'move', 'up'].includes(cmd) || (cmd === 'film' && pos.length >= 2);
    switch (cmd) {
      case 'look':
      case 'state':
        break;
      case 'tap':
        await react(o.after, o.think);
        res.input = await pressFor(...pt(pos[0], pos[1]), human ? 60 + rnd() * 50 : 80);
        break;
      case 'hold':
        await react(o.after, o.think);
        res.input = await pressFor(...pt(pos[0], pos[1]), dur(o.for || 500));
        break;
      case 'drag': {
        await react(o.after, o.think);
        const [x1, y1] = pt(pos[0], pos[1]);
        const [x2, y2] = pt(pos[2], pos[3]);
        const over = dur(o.over || 300, 2 * FRAME);
        await touch('touchStart', x1, y1);
        const pressedAt = gt;
        const n = Math.max(1, Math.round(over / FRAME));
        for (let i = 1; i <= n; i++) {
          await step(over / n);
          await touch('touchMove', x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n);
        }
        await touch('touchEnd', x2, y2);
        res.input = { from: [Math.round(x1), Math.round(y1)], to: [Math.round(x2), Math.round(y2)], pressedAt: r1(pressedAt), releasedAt: r1(gt), overMs: r1(gt - pressedAt) };
        await step(FRAME);
        break;
      }
      case 'down':
        await react(o.after, o.think);
        await touch('touchStart', ...pt(pos[0], pos[1]));
        res.input = { ...fingerDown, pressedAt: r1(gt) };
        await step(FRAME);
        break;
      case 'move': {
        if (!fingerDown) throw new Error('no finger down (use: down x y)');
        await react(o.after, o.think);
        const [x2, y2] = pt(pos[0], pos[1]);
        const { x: x1, y: y1 } = fingerDown;
        const over = Number(o.over || 0);
        const n = Math.max(1, Math.round(over / FRAME));
        for (let i = 1; i <= n; i++) {
          if (over > 0) await step(over / n);
          await touch('touchMove', x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n);
        }
        await step(FRAME);
        break;
      }
      case 'up':
        if (!fingerDown) {
          res.note = 'no finger was down: nothing released, time did not move';
          break;
        }
        await react(o.after, o.think);
        await touch('touchEnd', fingerDown.x, fingerDown.y);
        res.input = { releasedAt: r1(gt) };
        await step(FRAME);
        break;
      case 'wait':
        await step(Number(pos[0] || o.for || 0));
        thinkFrom = null; // reset: the wait paid for the old look; its screenshot is a new one
        break;
      case 'film':
        Object.assign(res, await film(o, pos));
        break;
      case 'mark':
        marks.set(pos[0] || 'default', { ops: ops.slice(), gt, thoughtTotal, thinkCounts: { ...thinkCounts } });
        res.mark = pos[0] || 'default';
        res.ops = ops.length;
        break;
      case 'restore': {
        const m = marks.get(pos[0] || 'default');
        if (!m) throw new Error('no such mark');
        await replay(m.ops);
        thoughtTotal = m.thoughtTotal;
        thinkCounts = { ...m.thinkCounts };
        res.restored = pos[0] || 'default';
        res.replayMatches = Math.abs(gt - m.gt) < 1e-6;
        break;
      }
      case 'log':
        res.human = human;
        res.thinkScale = thinkScale;
        res.ops = ops;
        return { ...res, t: gt };
      case 'stop':
        setTimeout(async () => {
          await browser.close().catch(() => {});
          fs.rmSync(INFO, { force: true });
          process.exit(0);
        }, 50);
        return res;
      default:
        throw new Error('unknown command ' + cmd);
    }
    if (cmd !== 'state' && cmd !== 'mark' && cmd !== 'film') {
      if (o.blind && isInput) res.blind = 'no screenshot: the next input is part of a planned sequence and pays no thinking time';
      else res.shot = await look(cmd);
    }
    res.t = Math.round(gt * 10) / 10;
    if (isInput) res.thinkMs = r1(lastThink);
    res.gameTimeMs = res.t;
    res.thoughtTotalMs = Math.round(thoughtTotal);
    res.thinkCounts = { ...thinkCounts };
    if (!human) res.precise = true;
    res.state = await withEnded(await state());
    if (fingerDown) res.fingerDown = fingerDown;
    if (errors.length) res.pageErrors = errors.splice(0);
    return res;
  }

  try {
    await open();
  } catch (e) {
    fs.writeFileSync(INFO, JSON.stringify({ error: 'page did not get ready: ' + String(e.message || e) }));
    await browser.close().catch(() => {});
    process.exit(1);
  }
  let chain = Promise.resolve();
  const server = http.createServer((req, resp) => {
    let s = '';
    req.on('data', (c) => (s += c));
    req.on('end', () => {
      chain = chain.then(async () => {
        let r;
        try {
          r = await run(JSON.parse(s).argv || []);
        } catch (e) {
          r = { ok: false, error: String(e.message || e) };
        }
        resp.setHeader('content-type', 'application/json');
        resp.end(JSON.stringify(r));
      });
    });
  });
  server.listen(0, '127.0.0.1', () => {
    fs.writeFileSync(INFO, JSON.stringify({ port: server.address().port, pid: process.pid, url }));
  });
}

if (process.argv[2] === '__daemon') daemon(process.argv.slice(3)).catch((e) => {
  try {
    fs.writeFileSync(INFO, JSON.stringify({ error: String(e.stack || e) }));
  } catch {
    /* ignore */
  }
  process.exit(1);
});
else client(process.argv.slice(2));
