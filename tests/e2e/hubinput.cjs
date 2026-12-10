#!/usr/bin/env node
// Hub soft-lock guard (a blind play-test could not move again after Games / Menu -> Resume).
// For every order of the panel actions below, with a finger put down and lifted at awkward
// moments (held while a panel opens, pressed during a panel, lifted after it closes), the player
// must move within 0.3 s of a fresh drag on the stick. Runs with the real clock and with the
// stepped play-test clock (?step=1), at 390x844 and 320x568.
//
//   npx vite --port 5173 &   NATCON_URL=http://localhost:5173/ node tests/e2e/hubinput.cjs
//   HUBINPUT_QUICK=1 (fewer orders)
// Playwright + Chromium are preinstalled globally: never npm install them.

const { chromium } = require('playwright');

const URL_ = process.env.NATCON_URL || 'http://localhost:5173/';
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function perms(a) {
  if (a.length <= 1) return [a];
  return a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p]));
}

async function run(browser, [W, H], stepped, orders, withGame) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  const cdp = await ctx.newCDPSession(page);
  const notes = new Set();
  const q = `?${withGame ? 'hubautoplay=win' : ''}${stepped ? '&step=1' : ''}`;
  await page.goto(URL_ + q, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1' || typeof window.__ncState === 'function', null, { timeout: 30000 });
  const pass = async (ms) => {
    if (stepped) await page.evaluate((m) => window.__ncStep(m), ms);
    else await sleep(ms);
  };
  let fingerAt = null;
  const touch = async (type, x, y) => {
    // A lift straight after a quick drag makes Chromium start a fling, and Chromium then swallows
    // the click of the next tap (tap suppression on fling cancel: pointerdown/up arrive on the
    // button, no click). That is a desktop-Chromium harness artefact, so rest the finger first.
    if (type === 'touchEnd' && fingerAt) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: fingerAt.x, y: fingerAt.y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
      await sleep(160);
    }
    const pts = type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    fingerAt = pts.length ? { x, y } : null;
    await pass(20);
  };
  const rect = (id) =>
    page.evaluate((k) => {
      const b = document.querySelector(`button.nc-hit[data-ui="${k}"]`);
      if (!b || getComputedStyle(b).display === 'none') return null;
      const r = b.getBoundingClientRect();
      return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null;
    }, id);
  const tap = async (id, tries = 40) => {
    for (let i = 0; i < tries; i++) {
      const c = await rect(id);
      if (c) {
        if (fingerAt) await touch('touchEnd', fingerAt.x, fingerAt.y);
        await touch('touchStart', c[0], c[1]);
        await pass(60);
        await touch('touchEnd', c[0], c[1]);
        await pass(120);
        return true;
      }
      await pass(150);
    }
    return false;
  };
  // Card buttons (tutorial Play / Not now, result Back to campus / Replay) carry a press guard: a press that begins
  // within 0.4 s of the card appearing, or before every finger was lifted, is ignored on purpose.
  // Wait the guard out, press, and check the card actually went (retry once more if it did not).
  const tapCard = async (id, tries = 40) => {
    for (let i = 0; i < tries; i++) {
      if (await rect(id)) break;
      await pass(150);
    }
    if (!(await rect(id))) return false;
    if (fingerAt) await touch('touchEnd', fingerAt.x, fingerAt.y);
    for (let k = 0; k < 3; k++) {
      await pass(500);
      const c = await rect(id);
      if (!c) return true;
      await touch('touchStart', c[0], c[1]);
      await pass(60);
      await touch('touchEnd', c[0], c[1]);
      await pass(200);
      if (!(await rect(id))) return true;
    }
    return false;
  };
  const tapAny = async (prefix, tries = 20) => {
    for (let i = 0; i < tries; i++) {
      const id = await page.evaluate((p) => {
        const b = [...document.querySelectorAll('button.nc-hit')].find((e) => e.dataset.ui.startsWith(p) && e.dataset.ui !== 'map-close' && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0);
        return b ? b.dataset.ui : null;
      }, prefix);
      if (id) return tap(id);
      await pass(100);
    }
    if (process.env.HUBINPUT_SHOT) await page.screenshot({ path: process.env.HUBINPUT_SHOT });
    console.log('no ' + prefix + ' button; buttons:', await page.evaluate(() => [...document.querySelectorAll('button.nc-hit')].map((e) => `${e.dataset.ui}:${getComputedStyle(e).display}`).join(' ')), JSON.stringify(await hub()));
    return false;
  };
  const hub = () => page.evaluate(() => (window.__natconHub ? window.__natconHub.state() : null)).catch(() => null);
  const toWalk = async () => {
    for (let i = 0; i < 80; i++) {
      const st = await hub();
      if (st && st.mode === 'walk' && !st.screen && !st.modal) return true;
      for (const id of ['title-play', 'su-just']) if (await rect(id)) await tap(id, 1);
      if (await rect('res-campus')) await tapCard('res-campus', 1);
      await pass(250);
    }
    return false;
  };
  const W2 = W / 2;
  /** A fresh drag on the stick must move the player within 0.3 s; null when it does. */
  const moves = async () => {
    if (!(await toWalk())) return 'not in walk mode';
    if (fingerAt) await touch('touchEnd', fingerAt.x, fingerAt.y);
    const a = await hub();
    await touch('touchStart', W2, H * 0.6);
    await touch('touchMove', W2 + 15, H * 0.6);
    await touch('touchMove', W2 + 40, H * 0.6);
    await pass(260);
    const b = await hub();
    await touch('touchEnd', W2 + 40, H * 0.6);
    const moved = a && b ? Math.hypot(b.x - a.x, b.z - a.z) : 0;
    if (!(moved > 0.2)) return `the player did not move (${moved.toFixed(3)} m in 0.3 s; state ${JSON.stringify(b && { mode: b.mode, screen: b.screen, modal: b.modal })})`;
    return null;
  };
  const fingerDownWorld = () => touch('touchStart', W2, H * 0.72);
  const actions = {
    // open Games with a finger already down on the world, pick a game (sets the guide)
    games: async () => {
      await fingerDownWorld();
      await touch('touchMove', W2 + 30, H * 0.72);
      await touch('touchEnd', W2 + 30, H * 0.72);
      await pass(300);
      if (!(await tap('hub-map'))) return 'no Games button';
      if (process.env.HUBINPUT_VERBOSE) {
        const st = await hub();
        if (!st.screen) console.log('Games did not open:', await page.evaluate(() => { const b = document.querySelector('button.nc-hit[data-ui="hub-map"]'); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return `${e && (e.dataset.ui || e.tagName)} events ${window.__ev.join(' ')}`; }));
      }
      if (!(await tapAny('map-'))) return 'no game row';
      return null;
    },
    gamesClose: async () => {
      if (!(await tap('hub-map'))) return 'no Games button';
      await touch('touchStart', W2, H * 0.97); // a press on the panel's backdrop
      await touch('touchEnd', W2, H * 0.97);
      if ((await rect('map-close')) && !(await tap('map-close'))) return 'no Close';
      return null;
    },
    // Menu -> Resume, a finger pressed down on the world while the menu is up, lifted after
    menu: async () => {
      if (!(await tap('hub-menu'))) return 'no Menu button';
      // a finger goes down on the world while the sheet is up and is lifted on Resume
      const c = await rect('m-resume');
      if (!c) return 'no Resume';
      await touch('touchStart', W2, H * 0.97);
      await touch('touchEnd', W2, H * 0.97);
      if (!(await rect('m-resume'))) await tap('hub-menu');
      if (!(await tap('m-resume'))) return 'no Resume';
      return null;
    },
    // walk onto a door pad, decline the tutorial card ("Not now"), come back
    notNow: async () => {
      const d = await page.evaluate(() => window.__natconHub.door('checkin'));
      await page.evaluate(([x, z]) => window.__natconHub.tp(x, z), [d.x + d.nx * 3.2, d.z + d.nz * 3.2]);
      await pass(100);
      await touch('touchStart', W2, H * 0.72);
      for (let i = 1; i <= 6; i++) await touch('touchMove', W2 - d.nx * 10 * i, H * 0.72 - d.nz * 10 * i);
      for (let i = 0; i < 60; i++) {
        const st = await hub();
        if (!st || st.mode !== 'walk') break;
        await pass(100);
      }
      await touch('touchEnd', W2, H * 0.72);
      if (!(await tapCard('tut-later', 60))) {
        // no tutorial card (already seen): back to the campus the way a player would leave
        notes.add('notNow: no tutorial card shown, left through the pause sheet instead');
        for (const id of ['hud-pause', 'p-campus']) await tap(id, 10);
        await tapCard('res-campus', 10);
      }
      if (!(await toWalk())) return 'not back in walk mode after Not now';
      const m = await moves();
      return m ? `after Not now: ${m}` : null;
    },
    // play a game (autoplay) and come back with Campus
    game: async () => {
      const d = await page.evaluate(() => window.__natconHub.door('checkin'));
      await page.evaluate(([x, z]) => window.__natconHub.tp(x, z), [d.x + d.nx * 3.2, d.z + d.nz * 3.2]);
      await pass(100);
      await touch('touchStart', W2, H * 0.72);
      for (let i = 1; i <= 6; i++) await touch('touchMove', W2 - d.nx * 10 * i, H * 0.72 - d.nz * 10 * i);
      for (let i = 0; i < 60; i++) {
        const st = await hub();
        if (!st || st.mode !== 'walk') break;
        await pass(100);
      }
      await touch('touchEnd', W2, H * 0.72);
      if (!(await tapCard('tut-play', 80))) return 'no tutorial Play';
      for (let i = 0; i < 600; i++) {
        if (await rect('res-campus')) break;
        await pass(200);
      }
      // a finger already down when Campus is pressed, lifted in the hub
      await fingerDownWorld();
      await touch('touchEnd', W2, H * 0.72);
      if (!(await tapCard('res-campus', 20))) return 'no Campus';
      if (!(await toWalk())) return 'not back in walk mode after Campus';
      const m = await moves();
      return m ? `after Campus: ${m}` : null;
    },
  };
  const fails = [];
  if (process.env.HUBINPUT_VERBOSE) await page.evaluate(() => { window.__ev = []; for (const t of ['pointerdown', 'pointerup', 'click', 'contextmenu', 'pointercancel']) document.addEventListener(t, (e) => { window.__ev.push(`${t}:${e.target.dataset?.ui || e.target.tagName}:${e.pointerType || ''}`); if (window.__ev.length > 12) window.__ev.shift(); }, true); });
  if (!(await toWalk())) fails.push('never reached walk mode');
  const canMove = async (label) => {
    const err = await moves();
    if (err) fails.push(`${label}: ${err}`);
    // back to open ground for the next order
    await page.evaluate(() => window.__natconHub.tp(-14, -22.6));
    await pass(100);
  };
  for (const order of orders) {
    const label = `${W}x${H}${stepped ? ' step' : ''} ${order.join(' > ')}`;
    for (const k of order) {
      const err = await actions[k]();
      if (err) fails.push(`${label}: ${k}: ${err}`);
      if (process.env.HUBINPUT_VERBOSE) console.log(label, k, err || 'ok', JSON.stringify(await hub()));
    }
    await canMove(label);
  }
  if (withGame) {
    for (const order of [['game', 'menu', 'games'], ['games', 'game', 'menu']]) {
      const label = `${W}x${H}${stepped ? ' step' : ''} ${order.join(' > ')}`;
      for (const k of order) {
        const err = await actions[k]();
        if (err) fails.push(`${label}: ${k}: ${err}`);
      }
      await canMove(label);
    }
  }
  for (const e of errors) fails.push('page error: ' + e);
  for (const n of notes) console.log('note: ' + n);
  await ctx.close();
  return fails;
}

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  const all = perms(['games', 'menu', 'notNow', 'gamesClose']);
  const orders = process.env.HUBINPUT_ORDER ? [process.env.HUBINPUT_ORDER.split(',')] : process.env.HUBINPUT_QUICK ? all.filter((_, i) => i % 6 === 0) : all;
  const fails = [];
  const vps = process.env.HUBINPUT_VIEWPORTS ? process.env.HUBINPUT_VIEWPORTS.split(',').map((v) => v.split('x').map(Number)) : [[390, 844], [320, 568]];
  const modes = process.env.HUBINPUT_STEP ? [process.env.HUBINPUT_STEP === '1'] : [false, true];
  for (const vp of vps) {
    for (const stepped of modes) {
      const f = await run(browser, vp, stepped, stepped ? orders : orders.filter((_, i) => i % 4 === 0), vp[0] === 390);
      console.log(`${f.length ? 'FAIL' : 'ok  '} ${vp.join('x')}${stepped ? ' ?step=1' : ''}`);
      fails.push(...f);
    }
  }
  await browser.close();
  for (const f of fails) console.error('FAIL ' + f);
  if (fails.length) {
    console.error(`\n${fails.length} soft-lock problem(s)`);
    process.exit(1);
  }
  console.log('\nhub input guard passed');
})();
