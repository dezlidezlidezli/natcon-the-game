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
    out({ ok: true, usage: 'pt start --url U [--w 390 --h 844 --query "mg=punch&seed=3&skip=1" --precise --dpr 1] | look | tap x y [--after ms] | hold x y --for ms [--after ms] | drag x1 y1 x2 y2 --over ms [--after ms] | down x y | move x y [--over ms] | up | wait ms | film [x y] --for ms --every ms | mark [name] | restore [name] | log | state | stop' });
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

// ------------------------------------------------------------------ daemon
async function daemon(argv) {
  const { opt } = parse(argv);
  const { chromium } = require('playwright');
  const W = Number(opt.w || 390);
  const H = Number(opt.h || 844);
  const dpr = Number(opt.dpr || 1);
  const human = !opt.precise;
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
  let fingerDown = null; // {x,y}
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
  }

  const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  async function rawStep(ms) {
    const r = await page.evaluate((m) => window.__ncStep(m), ms);
    gt = r.t;
    return r;
  }
  async function rawTouch(type, x, y) {
    const touchPoints = type === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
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
    fingerDown = type === 'touchEnd' ? null : { x, y };
  }
  /** Human reaction: no input lands sooner than ~180-260 ms game time after the last look. */
  async function react(after) {
    let a = Number(after || 0);
    if (a > 0) a = Math.max(0, a + jit(60));
    await step(a);
    if (human) {
      const need = 180 + rnd() * 80;
      if (sinceLook < need) await step(need - sinceLook);
    }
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
    return file;
  }
  async function pressFor(x, y, ms) {
    await touch('touchStart', x, y);
    await step(ms);
    await touch('touchEnd', x, y);
    await step(FRAME); // one frame so the release shows
  }
  async function film(o, pos) {
    const forMs = Number(o.for || 2000);
    const every = Math.max(FRAME, Number(o.every || 250));
    const holding = pos.length >= 2;
    if (holding) {
      await react(o.after);
      const [x, y] = pt(pos[0], pos[1]);
      await touch('touchStart', x, y);
    } else await step(Number(o.after || 0));
    const start = gt;
    const frames = [];
    for (let t = 0; t < forMs - 1e-6; t += every) {
      await step(Math.min(every, forMs - t));
      const buf = await page.screenshot();
      frames.push({ t: gt, rel: Math.round(gt - start), st: await state(), png: buf.toString('base64') });
    }
    if (holding) {
      await touch('touchEnd', fingerDown.x, fingerDown.y);
      await step(FRAME);
    }
    // contact sheet, composed in a throwaway page
    const cols = Math.min(4, frames.length) || 1;
    const sc = 0.5;
    const sheet = await ctx.newPage();
    await sheet.setViewportSize({ width: Math.ceil(cols * (W * sc + 8)) + 8, height: 200 });
    const cells = frames
      .map((f) => `<div class=c><img src="data:image/png;base64,${f.png}" width=${W * sc} height=${H * sc}><b>+${f.rel} ms (t=${Math.round(f.t)})${f.st.timeLeft != null ? ' left ' + Number(f.st.timeLeft).toFixed(2) : ''}${f.st.score != null ? ' sc ' + f.st.score : ''}</b></div>`)
      .join('');
    await sheet.setContent(`<style>body{margin:4px;background:#222;font:12px monospace;color:#fff;display:grid;grid-template-columns:repeat(${cols},${W * sc + 8}px)}.c{padding:4px}img{display:block;image-rendering:pixelated}b{display:block;padding:2px 0}</style>${cells}`);
    const file = path.join(shots, `${String(++shotN).padStart(4, '0')}-film.png`);
    await sheet.screenshot({ path: file, fullPage: true });
    await sheet.close();
    sinceLook = 0;
    return { sheet: file, frames: frames.map((f) => ({ rel: f.rel, t: Math.round(f.t), timeLeft: f.st.timeLeft, score: f.st.score, screen: f.st.screen })), heldFrom: holding ? Math.round(start) : undefined };
  }
  async function replay(list) {
    await open();
    for (const o of list) {
      if (o.op === 'step') await rawStep(o.ms);
      else await rawTouch(o.type, o.x, o.y);
    }
    ops = list.slice();
    fingerDown = null;
    for (const o of list) if (o.op === 'touch') fingerDown = o.type === 'touchEnd' ? null : { x: o.x, y: o.y };
  }

  async function run(argv) {
    const { pos, opt: o } = parse(argv);
    const cmd = pos.shift();
    const res = { ok: true, cmd };
    switch (cmd) {
      case 'look':
      case 'state':
        break;
      case 'tap':
        await react(o.after);
        await pressFor(...pt(pos[0], pos[1]), human ? 60 + rnd() * 50 : 80);
        break;
      case 'hold':
        await react(o.after);
        await pressFor(...pt(pos[0], pos[1]), dur(o.for || 500));
        break;
      case 'drag': {
        await react(o.after);
        const [x1, y1] = pt(pos[0], pos[1]);
        const [x2, y2] = pt(pos[2], pos[3]);
        const over = dur(o.over || 300, 2 * FRAME);
        await touch('touchStart', x1, y1);
        const n = Math.max(1, Math.round(over / FRAME));
        for (let i = 1; i <= n; i++) {
          await step(over / n);
          await touch('touchMove', x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n);
        }
        await touch('touchEnd', x2, y2);
        await step(FRAME);
        break;
      }
      case 'down':
        await react(o.after);
        await touch('touchStart', ...pt(pos[0], pos[1]));
        await step(FRAME);
        break;
      case 'move': {
        if (!fingerDown) throw new Error('no finger down (use: down x y)');
        await react(o.after);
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
        if (!fingerDown) throw new Error('no finger down');
        await react(o.after);
        await touch('touchEnd', fingerDown.x, fingerDown.y);
        await step(FRAME);
        break;
      case 'wait':
        await step(Number(pos[0] || o.for || 0));
        break;
      case 'film':
        Object.assign(res, await film(o, pos));
        break;
      case 'mark':
        marks.set(pos[0] || 'default', { ops: ops.slice(), gt });
        res.mark = pos[0] || 'default';
        res.ops = ops.length;
        break;
      case 'restore': {
        const m = marks.get(pos[0] || 'default');
        if (!m) throw new Error('no such mark');
        await replay(m.ops);
        res.restored = pos[0] || 'default';
        res.replayMatches = Math.abs(gt - m.gt) < 1e-6;
        break;
      }
      case 'log':
        res.human = human;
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
    if (cmd !== 'state' && cmd !== 'mark' && cmd !== 'film') res.shot = await look(cmd);
    res.t = Math.round(gt * 10) / 10;
    res.state = await state();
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
