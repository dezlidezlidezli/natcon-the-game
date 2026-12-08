#!/usr/bin/env node
// PWA checks + screenshots. Playwright and Chromium are preinstalled globally: never npm install them.
//
//   node tests/e2e/pwa.cjs            # UI screenshots (dev server) + build checks (vite preview)
//   node tests/e2e/pwa.cjs --ui       # only the overlay screenshots
//   node tests/e2e/pwa.cjs --build    # only manifest / service worker / offline checks
//
// UI part: starts `vite` on port 5224 (or uses NATCON_DEV_URL) and opens tests/e2e/pwa-harness.html,
// which runs the real src/pwa code over a still of the game, emulating each platform's user agent.
// Screenshots go to docs/screens/pwa/. Build part: `vite build`, `vite preview` on 5225 (or
// NATCON_URL), checks the manifest and icons, service-worker control, and an offline reload.

const { chromium, devices } = require('playwright');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, 'docs/screens/pwa');
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const only = process.argv.includes('--ui') ? 'ui' : process.argv.includes('--build') ? 'build' : 'all';

const UA = {
  iosSafari26:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  iosSafari18:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  iosChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  iosFirefox:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15',
  iosEdge:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/131.0.2903.68 Mobile/15E148 Safari/605.1.15',
  instagramIOS:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.30.109 (iPhone15,3; iOS 18_5; en_AU; en; scale=3.00; 1290x2796; 668054444)',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  samsung:
    'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  firefoxAndroid: 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
  edgeAndroid:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.2903.70',
  facebookAndroid:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A.240405.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.52.79;]',
  desktopChrome:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

let failures = 0;
const fail = (msg) => {
  failures++;
  console.error('FAIL ' + msg);
};
const ok = (msg) => console.log('ok   ' + msg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(url, ms = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch {
      /* not up yet */
    }
    await sleep(300);
  }
  return false;
}

function startServer(args, url) {
  const p = spawn('npx', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  p.stdout.on('data', () => {});
  p.stderr.on('data', (d) => process.env.DEBUG && process.stderr.write(d));
  return {
    ready: () => waitFor(url),
    stop: () => {
      try {
        process.kill(-p.pid, 'SIGTERM');
      } catch {
        /* gone */
      }
    },
  };
}

/** Collects console errors; returns a checker. */
function watchConsole(page, label) {
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  // allowNetErrors: how many generic "Failed to load resource" lines are explained by known
  // failed requests (offline update checks).
  return (allowNetErrors = 0) => {
    let budget = allowNetErrors;
    const real = errors.filter((e) => {
      if (/Failed to load resource: net::ERR_(FAILED|INTERNET_DISCONNECTED)/.test(e) && budget > 0) {
        budget--;
        return false;
      }
      return !/favicon|Failed to load resource.*(guide\/|404)/i.test(e);
    });
    if (real.length) fail(`${label}: console errors:\n  ${real.join('\n  ')}`);
  };
}

async function tapTargets(page, label) {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('#ncp-layer button')]
      .filter((b) => b.offsetParent !== null)
      .map((b) => {
        const r = b.getBoundingClientRect();
        return { n: b.dataset.ncp || b.getAttribute('aria-label'), w: Math.round(r.width), h: Math.round(r.height) };
      })
      .filter((r) => r.w < 44 || r.h < 44),
  );
  if (small.length) fail(`${label}: tap targets under 44px: ${JSON.stringify(small)}`);
}

async function offscreen(page, label) {
  const bad = await page.evaluate(() => {
    const W = innerWidth;
    return [...document.querySelectorAll('#ncp-layer .ncp-card, #ncp-layer .ncp-sheet, #ncp-layer button')]
      .filter((e) => e.offsetParent !== null || e.classList.contains('ncp-card'))
      .map((e) => ({ c: e.className, r: e.getBoundingClientRect() }))
      .filter(({ r }) => r.left < -1 || r.right > W + 1)
      .map(({ c, r }) => `${c} ${Math.round(r.left)}..${Math.round(r.right)}`);
  });
  if (bad.length) fail(`${label}: overflows the viewport: ${bad.join(', ')}`);
}

// ---------------------------------------------------------------- UI screenshots

async function uiShots(base) {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ARGS });
  const harness = base.replace(/\/$/, '') + '/tests/e2e/pwa-harness.html';

  async function shoot(name, opts, act) {
    const vp = opts.viewport || { width: 390, height: 844 };
    const ctx = await browser.newContext({
      viewport: vp,
      deviceScaleFactor: opts.dpr || 2,
      isMobile: opts.mobile !== false,
      hasTouch: opts.mobile !== false,
      userAgent: opts.ua,
      reducedMotion: opts.reducedMotion ? 'reduce' : 'no-preference',
    });
    const page = await ctx.newPage();
    if (opts.init) await page.addInitScript(opts.init);
    // Chromium has no Safari bars: inject plausible iPhone measurements for the layout guess.
    if (opts.metrics) await page.addInitScript((m) => (window.__natconLayoutMetrics = m), opts.metrics);
    const check = watchConsole(page, name);
    await page.goto(harness + (opts.query || ''));
    await page.waitForFunction(() => !!window.__natconPwa);
    await act(page);
    await sleep(opts.wait ?? 900);
    await tapTargets(page, name);
    await offscreen(page, name);
    await page.screenshot({ path: path.join(OUT, name + '.png') });
    if (opts.scrolled) {
      await page.evaluate(() => {
        const s = document.querySelector('.ncp-sheet');
        if (s) s.scrollTop = s.scrollHeight;
      });
      await sleep(300);
      await page.screenshot({ path: path.join(OUT, name + '-end.png') });
    }
    check();
    await ctx.close();
    ok('screenshot ' + name);
  }

  const openInstall = (p) => p.evaluate(() => window.__natconPwa.openInstall());
  const card = (p) => p.evaluate(() => window.__natconPwa.showCard());
  // Fake a Chromium install prompt (headless Chrome will not fire one for this harness).
  const fakePrompt = () => {
    window.addEventListener('load', () => {
      const e = new Event('beforeinstallprompt', { cancelable: true });
      e.prompt = async () => {};
      e.userChoice = Promise.resolve({ outcome: 'dismissed' });
      window.dispatchEvent(e);
    });
  };

  // iPhone Safari, iOS 26 (Compact layout by default) at three sizes. Measurements as an iPhone
  // 14-size Safari tab would report them (uncalibrated; see src/pwa/layoutguess.ts).
  const COMPACT = { screenHeight: 844, innerHeight: 770, safeAreaTop: 0 };
  const CLASSIC = { screenHeight: 844, innerHeight: 664, safeAreaTop: 0 };
  await shoot('ios26-safari-sheet', { ua: UA.iosSafari26, scrolled: true, metrics: COMPACT }, openInstall);
  await shoot('ios26-safari-sheet-360x640', { ua: UA.iosSafari26, viewport: { width: 360, height: 640 }, scrolled: true, metrics: { screenHeight: 667, innerHeight: 620 } }, openInstall);
  await shoot('ios26-safari-sheet-430x932', { ua: UA.iosSafari26, viewport: { width: 430, height: 932 }, dpr: 3, metrics: { screenHeight: 932, innerHeight: 860 } }, openInstall);
  await shoot('ios26-safari-sheet-guess-bottom', { ua: UA.iosSafari26, metrics: CLASSIC }, openInstall);
  await shoot('ios26-safari-sheet-guess-unsure', { ua: UA.iosSafari26, metrics: { screenHeight: 844, innerHeight: 710 } }, openInstall);
  await shoot('ios26-safari-sheet-picked-top', { ua: UA.iosSafari26, metrics: COMPACT }, async (p) => {
    await openInstall(p);
    await p.click('[data-ncp="layout-top"]');
  });
  await shoot('ios18-safari-sheet', { ua: UA.iosSafari18, scrolled: true, metrics: CLASSIC }, openInstall);
  // A manual choice is remembered across opens.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: UA.iosSafari26 });
    const page = await ctx.newPage();
    await page.addInitScript((m) => (window.__natconLayoutMetrics = m), COMPACT);
    await page.goto(harness);
    await page.waitForFunction(() => !!window.__natconPwa);
    const g = await page.evaluate(() => window.__natconPwa.safariLayout());
    if (g && g.guess.layout === 'compact' && g.guess.confidence === 'high') ok('layout guess: compact/high from injected metrics');
    else fail('layout guess: ' + JSON.stringify(g));
    await openInstall(page);
    await page.click('[data-ncp="layout-bottom"]');
    await page.evaluate(() => window.__natconPwa.closeAll());
    await sleep(300);
    await openInstall(page);
    const checked = await page.getAttribute('[data-ncp="layout-bottom"]', 'aria-checked');
    if (checked === 'true') ok('manual layout choice remembered');
    else fail('manual layout choice not remembered');
    await ctx.close();
  }
  await floatChecks(browser, harness);
  await shoot('ios-chrome-sheet', { ua: UA.iosChrome }, openInstall);
  await shoot('ios-firefox-sheet', { ua: UA.iosFirefox }, openInstall);
  await shoot('ios-edge-sheet', { ua: UA.iosEdge }, openInstall);
  await shoot('ios26-safari-sheet-reduced-motion', { ua: UA.iosSafari26, reducedMotion: true }, async (p) => {
    await openInstall(p);
    await p.click('.ncp-dot:nth-child(2)');
  });
  await shoot('ios-install-card', { ua: UA.iosSafari26, wait: 1400 }, card);
  await shoot('ios-install-card-360x640', { ua: UA.iosSafari26, viewport: { width: 360, height: 640 }, wait: 1400 }, card);
  await shoot('ios-save-note-with-progress', { ua: UA.iosSafari26, scrolled: true, init: () => localStorage.setItem('natcon.save', '{"v":1,"best":{"checkin":420}}') }, openInstall);

  await shoot('android-chrome-card-native', { ua: UA.androidChrome, init: fakePrompt, wait: 1400 }, card);
  await shoot('android-chrome-sheet-native', { ua: UA.androidChrome, init: fakePrompt }, openInstall);
  await shoot('android-chrome-sheet', { ua: UA.androidChrome, scrolled: true }, openInstall);
  await shoot('android-samsung-sheet', { ua: UA.samsung }, openInstall);
  await shoot('android-firefox-sheet', { ua: UA.firefoxAndroid }, openInstall);
  await shoot('android-edge-sheet', { ua: UA.edgeAndroid }, openInstall);

  await shoot('inapp-instagram-ios-banner', { ua: UA.instagramIOS, wait: 1800 }, async () => {});
  await shoot('inapp-instagram-ios-sheet', { ua: UA.instagramIOS }, openInstall);
  await shoot('inapp-facebook-android-banner', { ua: UA.facebookAndroid, wait: 1800 }, async () => {});

  await shoot('desktop-chrome-sheet', { ua: UA.desktopChrome, mobile: false, viewport: { width: 1024, height: 768 }, dpr: 1 }, openInstall);

  await shoot('save-code-sheet', { ua: UA.iosSafari26, init: () => localStorage.setItem('natcon.save', '{"v":1,"profile":{"faction":"observer"},"best":{"checkin":420,"cog":77}}') }, (p) =>
    p.evaluate(() => window.__natconPwa.openSaveCode()),
  );
  await shoot(
    'standalone-welcome-ios',
    { ua: UA.iosSafari26, wait: 2000, init: () => Object.defineProperty(navigator, 'standalone', { get: () => true }) },
    async () => {},
  );
  await shoot('rotate-overlay', { ua: UA.iosSafari26, viewport: { width: 844, height: 390 } }, async () => {});

  // Behaviour: card never shows mid-minigame, appears after leaving it.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: UA.iosSafari26 });
    const page = await ctx.newPage();
    const check = watchConsole(page, 'card timing');
    await page.goto(harness);
    await page.waitForFunction(() => !!window.__natconPwa);
    await page.evaluate(() => window.__natconPwa.setInteractive(true));
    await page.evaluate(() => window.__natconPwa.showCard());
    await sleep(300);
    if (await page.$('[data-ncp="install-card"]')) fail('install card shown during a minigame');
    else ok('install card held back during a minigame');
    await page.evaluate(() => window.__natconPwa.setInteractive(false));
    await sleep(300);
    if (await page.$('[data-ncp="install-card"]')) ok('install card shown after the minigame');
    else fail('install card did not appear after the minigame');
    await page.click('[data-ncp="card-later"]');
    await sleep(300);
    const st = await page.evaluate(() => JSON.parse(localStorage.getItem('natcon.pwa.install.v1')));
    if (st && st.dismissCount === 1 && st.asks === 1) ok('Not now recorded (7-day wait)');
    else fail('dismiss not recorded: ' + JSON.stringify(st));
    // Save code round trip through the real UI.
    await page.evaluate(() => localStorage.setItem('natcon.save', '{"v":1,"best":{"checkin":999}}'));
    const code = await page.evaluate(() => window.__natconPwa.exportCode());
    await page.evaluate(() => localStorage.removeItem('natcon.save'));
    const r = await page.evaluate((c) => window.__natconPwa.importCode(c), code);
    const back = await page.evaluate(() => localStorage.getItem('natcon.save'));
    if (r.ok && back === '{"v":1,"best":{"checkin":999}}') ok('save code export/import round trip');
    else fail('save code round trip: ' + JSON.stringify(r) + ' ' + back);
    check();
    await ctx.close();
  }
  await browser.close();
}

// ---------------------------------------------------------------- floating guide (PiP)

// Records every picture-in-picture request (and whether it ran inside a user gesture), then lets
// it through: headless Chromium opens a real PiP window, so the floating state is not simulated.
const recordPip = () => {
  window.__pip = [];
  const orig = HTMLVideoElement.prototype.requestPictureInPicture;
  HTMLVideoElement.prototype.requestPictureInPicture = function () {
    const rec = { key: this.dataset.key, gesture: navigator.userActivation.isActive, trigger: window.event && window.event.type, rs: this.readyState };
    window.__pip.push(rec);
    return orig.call(this).then(
      (w) => ((rec.res = 'ok'), w),
      (e) => {
        rec.res = e.name;
        throw e;
      },
    );
  };
};
// PiP refused every time (to test the fallback button).
const refusePip = () => {
  window.__pip = [];
  HTMLVideoElement.prototype.requestPictureInPicture = function () {
    window.__pip.push({ key: this.dataset.key, res: 'NotAllowedError' });
    return Promise.reject(new DOMException('refused', 'NotAllowedError'));
  };
};
// A stand-in for the game's menu entry, so the sheet opens from a real tap.
const addOpener = (p) =>
  p.evaluate(() => {
    const b = document.createElement('button');
    b.id = 'opener';
    b.textContent = 'Install';
    b.style.cssText = 'position:fixed;left:8px;top:120px;width:120px;height:60px;z-index:1';
    b.onclick = () => window.__natconPwa.openInstall();
    document.body.append(b);
  });

async function floatChecks(browser, harness) {
  const COMPACT = { screenHeight: 844, innerHeight: 770, safeAreaTop: 0 };
  const open = async (ua, opts = {}) => {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      userAgent: ua,
      reducedMotion: opts.reducedMotion ? 'reduce' : 'no-preference',
    });
    const page = await ctx.newPage();
    await page.addInitScript(opts.refuse ? refusePip : recordPip);
    await page.addInitScript((m) => (window.__natconLayoutMetrics = m), COMPACT);
    const check = watchConsole(page, opts.name || 'float');
    await page.goto(harness + (opts.query || ''));
    await page.waitForFunction(() => !!window.__natconPwa);
    await addOpener(page);
    return { ctx, page, check };
  };
  // The inline video is showing and already playing (muted autoplay) before any tap.
  const videoPlaying = (page) =>
    page
      .waitForFunction(() => {
        const v = document.querySelector('.ncp-sheet .ncp-stage video');
        return !!v && !v.paused && v.readyState >= 2 && v.currentTime > 0.1;
      }, null, { timeout: 8000 })
      .then(() => true, () => false);
  const state = (page) =>
    page.evaluate(() => {
      const sheet = document.querySelector('.ncp-sheet');
      const player = document.querySelector('.ncp-sheet .ncp-player');
      const pr = player && player.getBoundingClientRect();
      const v = document.querySelector('.ncp-sheet video');
      const vr = v && v.getBoundingClientRect();
      const line = document.querySelector('.ncp-floatline');
      const ctl = document.querySelector('[data-ncp="float-toggle"]');
      const pipEl = document.pictureInPictureElement;
      return {
        pip: window.__pip,
        floating: !!sheet && sheet.classList.contains('ncp-floating'),
        pipKey: pipEl ? pipEl.dataset.key : null,
        sheetTop: sheet ? sheet.getBoundingClientRect().top : 0,
        vh: innerHeight,
        playerH: pr ? pr.height : -1,
        playerDisplay: player ? getComputedStyle(player).display : null,
        video: v ? { w: Math.round(vr.width), h: Math.round(vr.height), paused: v.paused, muted: v.muted, inline: v.playsInline, audio: v.webkitAudioDecodedByteCount, key: v.dataset.key } : null,
        lineShown: !!line && getComputedStyle(line).display !== 'none',
        lineText: line ? line.textContent : '',
        ctl: ctl && !ctl.hidden ? ctl.textContent : null,
        pipBtn: !!document.querySelector('[data-ncp="pip"]:not([hidden])'),
      };
    });

  // 1. iPhone Safari: inline playing video, first tap floats it, layout tap keeps it floating.
  {
    const { ctx, page, check } = await open(UA.iosSafari26, { name: 'float: safari' });
    await page.tap('#opener');
    const playing = await videoPlaying(page);
    let s = await state(page);
    if (playing && s.video && s.video.w >= 200 && s.video.muted && s.video.inline) ok(`inline guide video visible (${s.video.w}x${s.video.h}), muted, playing before any tap`);
    else fail('inline video: ' + JSON.stringify(s));
    await page.screenshot({ path: path.join(OUT, 'ios26-safari-video-inline.png') });
    await page.tap('.ncp-step');
    await sleep(700);
    s = await state(page);
    const first = s.pip.find((r) => r.res === 'ok');
    if (first && first.gesture && ['touchend', 'pointerup', 'click'].includes(first.trigger) && s.pipKey === 'ios-safari-compact-t') ok(`first tap floats the playing video (from ${first.trigger}, readyState ${first.rs})`);
    else fail('first tap float: ' + JSON.stringify(s.pip));
    if (s.floating && s.video && !s.video.paused && s.playerDisplay !== 'none' && s.playerH <= 2) ok('confirmed PiP: inline box collapsed, video still rendering and playing');
    else fail('collapse after PiP: ' + JSON.stringify(s));
    if (s.lineShown && /Guide is floating\..*Tap ••• then Share/.test(s.lineText) && s.ctl === 'Stop floating') ok('status line + Stop floating');
    else fail('status line: ' + JSON.stringify(s));
    if (s.sheetTop >= s.vh * 0.4) ok(`floating sheet stays in the lower part (top ${Math.round(s.sheetTop)} of ${s.vh})`);
    else fail(`floating sheet reaches the top-right area: top ${s.sheetTop}`);
    if (!s.video.audio) ok('no audio decoded');
    else fail('audio decoded: ' + s.video.audio);
    await tapTargets(page, 'floating sheet');
    await page.screenshot({ path: path.join(OUT, 'ios26-safari-floating.png') });
    ok('screenshot ios26-safari-floating');

    await page.tap('[data-ncp="layout-bottom"]');
    await sleep(1200);
    s = await state(page);
    if (s.pipKey === 'ios-safari-bottom-t' && s.floating) ok('layout change while floating: same window, bottom-bar video');
    else fail('layout change: ' + JSON.stringify(s));
    await page.screenshot({ path: path.join(OUT, 'ios26-safari-floating-bottom.png') });
    ok('screenshot ios26-safari-floating-bottom');

    await page.tap('[data-ncp="float-toggle"]');
    await sleep(600);
    s = await state(page);
    const n = s.pip.length;
    if (!s.pipKey && !s.floating && s.ctl === 'Float again' && s.video && s.video.h > 100) ok('Stop floating: inline video back, control reads Float again');
    else fail('stop floating: ' + JSON.stringify(s));
    await page.screenshot({ path: path.join(OUT, 'ios26-safari-float-stopped.png') });
    await page.tap('.ncp-step');
    await sleep(400);
    s = await state(page);
    if (s.pip.length === n) ok('no auto re-float after the player stopped it');
    else fail('re-floated after stop: ' + JSON.stringify(s.pip.slice(n)));
    await page.tap('[data-ncp="float-toggle"]');
    await sleep(600);
    s = await state(page);
    if (s.pipKey && s.floating) ok('Float again works');
    else fail('float again: ' + JSON.stringify(s));
    await page.tap('[data-ncp="install-close"]').catch(() => page.evaluate(() => window.__natconPwa.closeAll()));
    await sleep(500);
    if (!(await page.evaluate(() => !!document.pictureInPictureElement))) ok('closing the sheet ends the float');
    else fail('float outlived the sheet');
    check();
    await ctx.close();
  }

  // 2. PiP refused: three automatic tries, then the explicit "Keep the guide on screen" button.
  {
    const { ctx, page, check } = await open(UA.iosSafari26, { name: 'float: refused', refuse: true });
    await page.tap('#opener');
    await videoPlaying(page);
    for (let i = 0; i < 3; i++) {
      await page.tap('.ncp-step');
      await sleep(600);
    }
    const s = await state(page);
    if (s.pipBtn && !s.floating && s.video && !s.video.paused) ok(`refused ${s.pip.length} times: explicit Keep the guide on screen button shown, video keeps playing inline`);
    else fail('refused fallback: ' + JSON.stringify(s));
    await page.screenshot({ path: path.join(OUT, 'ios26-safari-pip-button.png') });
    check();
    await ctx.close();
  }

  // 3. iOS Chrome: its own video, arrow up.
  {
    const { ctx, page, check } = await open(UA.iosChrome, { name: 'float: ios chrome' });
    await page.tap('#opener');
    await videoPlaying(page);
    await page.tap('.ncp-step');
    await sleep(700);
    const s = await state(page);
    if (s.pipKey === 'ios-chrome-m' && /top right/.test(s.lineText)) ok('iOS Chrome floats its own guide, arrow up');
    else fail('iOS Chrome float: ' + JSON.stringify(s));
    await page.screenshot({ path: path.join(OUT, 'ios-chrome-floating.png') });
    check();
    await ctx.close();
  }

  // 4. Never on Android; reduced motion keeps the still frames and never floats.
  for (const [ua, name, rm] of [
    [UA.androidChrome, 'android', false],
    [UA.iosSafari26, 'reduced motion', true],
  ]) {
    const { ctx, page, check } = await open(ua, { name: 'float: ' + name, reducedMotion: rm });
    await page.tap('#opener');
    await sleep(800);
    await page.tap('.ncp-step');
    await sleep(500);
    const s = await state(page);
    if (!s.pip.length && !s.video && !s.floating) ok(`${name}: no video, no float`);
    else fail(`${name} float: ` + JSON.stringify(s));
    check();
    await ctx.close();
  }

  // 5. ?probe=1 readout: build ids and the last PiP attempt.
  {
    const { ctx, page, check } = await open(UA.iosSafari26, { name: 'float: probe', query: '?probe=1' });
    await page.tap('#opener');
    await videoPlaying(page);
    await page.tap('.ncp-step');
    await sleep(800);
    const t = await page.evaluate(() => (document.getElementById('ncp-probe') || {}).textContent || '');
    if (/js \S+/.test(t) && /sw /.test(t) && /pip (touchend|pointerup|click) standard/.test(t) && /mode=picture-in-picture/.test(t)) ok('probe readout: ' + t.split('\n').join(' | '));
    else fail('probe readout: ' + JSON.stringify(t));
    await page.screenshot({ path: path.join(OUT, 'ios26-safari-probe.png') });
    check();
    await ctx.close();
  }
}

// The guide videos must have no audio stream at all (rendered with -an).
function silentVideos() {
  const dir = path.join(ROOT, 'public/guide');
  const probe = spawnSync('ffprobe', ['-version']);
  if (probe.status !== 0) return console.log('skip audio-stream check: no ffprobe');
  const loud = fs
    .readdirSync(dir)
    .filter((f) => /\.(mp4|webm)$/.test(f))
    .filter((f) => {
      const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', path.join(dir, f)], { encoding: 'utf8' });
      return r.stdout.includes('audio');
    });
  if (loud.length) fail('guide videos with an audio stream: ' + loud.join(', '));
  else ok('guide videos have no audio stream');
}

// ---------------------------------------------------------------- self-applying updates

// Two builds (A, B) served in turn from one origin by a tiny static server that, like GitHub
// Pages, sends max-age=600. The page must move to the new build with no click, on a visibility
// change; and must not reload inside a minigame round, only once it is back on the campus.
async function updateChecks() {
  const http = require('node:http');
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'natcon-upd-'));
  const dirs = {};
  for (const id of ['A', 'B']) {
    dirs[id] = path.join(tmp, id);
    const b = spawnSync('npx', ['vite', 'build', '--outDir', dirs[id], '--emptyOutDir', '--logLevel', 'warn'], {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, NC_BUILD_ID: 'upd-' + id },
    });
    if (b.status !== 0) throw new Error('vite build ' + id + ' failed');
  }
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.mp4': 'video/mp4', '.webm': 'video/webm', '.svg': 'image/svg+xml' };
  let root = dirs.A;
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, path.normalize(p));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
      res.writeHead(404);
      return res.end('not found');
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(5226, r));
  const url = 'http://localhost:5226/';
  const browser = await chromium.launch({ args: ARGS });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: UA.iosSafari26 });
    const page = await ctx.newPage();
    const build = async () => {
      try {
        return await page.evaluate(() => ({ id: window.__natconPwa ? window.__natconPwa.build().id : null, marker: window.__marker || 0 }));
      } catch {
        return { id: null, marker: 0 }; // mid-navigation
      }
    };
    const until = async (pred, ms) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const b = await build();
        if (pred(b)) return b;
        await sleep(300);
      }
      return build();
    };
    const visible = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))).catch(() => undefined);

    await page.goto(url);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller && !!window.__natconPwa, null, { timeout: 30000 });
    let b = await build();
    if (b.id === 'upd-A') ok('build A loaded and controlled by its worker');
    else fail('build A: ' + JSON.stringify(b));

    // A -> B on a visibility change, no click.
    root = dirs.B;
    await page.evaluate(() => (window.__marker = 1));
    await sleep(5500); // past the visibility-check throttle
    await visible();
    b = await until((x) => x.id === 'upd-B', 30000);
    if (b.id === 'upd-B' && !b.marker) ok('new build applied itself (reloaded to B, no click)');
    else fail('update A->B: ' + JSON.stringify(b));
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => undefined);
    const label = await page.evaluate(() => window.__natconPwa.build().label);
    if (/^Build upd-B · \d{4}-\d\d-\d\d \d\d:\d\dZ$/.test(label)) ok('build label: ' + label);
    else fail('build label: ' + label);

    // B -> A while inside a minigame round: no reload until the player is back on the campus.
    await page.evaluate(() => {
      window.__natconPwa.setInteractive(true);
      window.__marker = 2;
    });
    root = dirs.A;
    await sleep(11000); // past the loop guard and the throttle
    await visible();
    await sleep(8000);
    b = await build();
    if (b.id === 'upd-B' && b.marker === 2) ok('no reload inside a minigame round');
    else fail('reloaded mid-minigame: ' + JSON.stringify(b));
    await page.evaluate(() => window.__natconPwa.setInteractive(false));
    b = await until((x) => x.id === 'upd-A', 20000);
    if (b.id === 'upd-A' && !b.marker) ok('update applied on returning to the campus');
    else fail('after the minigame: ' + JSON.stringify(b));

    // A fresh navigation always gets the current shell, even with the old worker in control.
    root = dirs.B;
    await page.goto(url);
    b = await until((x) => x.id === 'upd-B', 15000);
    if (b.id === 'upd-B') ok('navigation is network-first: fresh load shows the current build');
    else fail('stale shell on navigation: ' + JSON.stringify(b));
    await ctx.close();
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- build checks

async function buildChecks(url) {
  const browser = await chromium.launch({ args: ARGS });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const check = watchConsole(page, 'build');
  await page.goto(url);

  // Manifest: linked relatively, parses, has what installability needs, icons resolve.
  const href = await page.evaluate(() => document.querySelector('link[rel="manifest"]')?.getAttribute('href'));
  if (!href || href.startsWith('/') || /^https?:/.test(href)) fail('manifest link must be relative: ' + href);
  const murl = new URL(href || 'manifest.webmanifest', url).href;
  const m = await (await fetch(murl)).json();
  for (const k of ['id', 'name', 'short_name', 'start_url', 'scope', 'display', 'icons', 'theme_color', 'background_color']) {
    if (!(k in m)) fail('manifest missing ' + k);
  }
  if (m.start_url !== './' || m.scope !== './' || m.id !== './') fail('manifest id/start_url/scope must be "./"');
  const sizes = new Set(m.icons.map((i) => i.sizes + (i.purpose || 'any')));
  for (const s of ['192x192any', '512x512any', '192x192maskable', '512x512maskable']) if (!sizes.has(s)) fail('manifest icon missing ' + s);
  for (const i of [...m.icons, ...(m.screenshots || [])]) {
    const r = await fetch(new URL(i.src, murl));
    if (!r.ok) fail('icon not served: ' + i.src);
  }
  const apple = await page.evaluate(() => document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'));
  if (!apple) fail('apple-touch-icon link missing');
  else if (!(await fetch(new URL(apple, url))).ok) fail('apple-touch-icon not served');
  const metas = await page.evaluate(() =>
    Object.fromEntries([...document.querySelectorAll('meta[name]')].map((e) => [e.getAttribute('name'), e.getAttribute('content')])),
  );
  if (!/viewport-fit=cover/.test(metas.viewport || '')) fail('viewport meta lacks viewport-fit=cover');
  if (!metas['apple-mobile-web-app-status-bar-style']) fail('status-bar-style meta missing');
  ok('manifest, icons and head tags');

  // Service worker: registers, takes control, precaches the app.
  const reg = await page.evaluate(async () => {
    const r = await navigator.serviceWorker.ready;
    return { scope: r.scope, active: !!r.active };
  });
  if (!reg.active) fail('service worker not active');
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 }).catch(() => {});
  const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
  if (!controlled) fail('page not controlled by the service worker after reload');
  else ok('service worker registered (' + reg.scope + ') and controlling');
  const sw = await (await fetch(new URL('sw.js', url))).text();
  if (!/"index\.html"/.test(sw)) fail('sw.js precache list lacks index.html');

  // Offline: reload with the network cut. The only allowed network failure is the worker's own
  // update check (sw.js is never served from cache, by design).
  const failed = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await ctx.setOffline(true);
  let offlineOk = false;
  try {
    const resp = await page.reload({ waitUntil: 'load' });
    offlineOk = !!resp && (resp.ok() || resp.fromServiceWorker());
    await sleep(1500);
    // The game itself booted from cache (it renders into #app), not just the HTML shell.
    const booted = await page.evaluate(() => !!document.querySelector('#app canvas, #app > *') && !!document.getElementById('ncp-layer'));
    offlineOk = offlineOk && booted;
  } catch (e) {
    fail('offline reload threw: ' + e.message);
  }
  if (offlineOk) ok('offline reload served from the service worker');
  else fail('offline reload failed');
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT, 'offline-reload.png') });
  await ctx.setOffline(false);
  const unexpected = failed.filter((u) => !/\/sw\.js(\?|$)/.test(u));
  if (unexpected.length) fail('requests failed offline: ' + unexpected.join(', '));
  else ok('offline: no app request failed (' + failed.length + ' sw.js update check(s) failed, as expected)');
  check(failed.length);
  await browser.close();
}

(async () => {
  const servers = [];
  try {
    if (only !== 'build') {
      let dev = process.env.NATCON_DEV_URL;
      if (!dev) {
        dev = 'http://localhost:5224/';
        const s = startServer(['vite', '--port', '5224', '--strictPort', '--bypass-lock'], dev + 'tests/e2e/pwa-harness.html');
        servers.push(s);
        if (!(await s.ready())) throw new Error('dev server did not start');
      }
      silentVideos();
      await uiShots(dev);
    }
    if (only !== 'ui') {
      let url = process.env.NATCON_URL;
      if (!url) {
        if (!fs.existsSync(path.join(ROOT, 'index.html'))) {
          console.log('skip build checks: no index.html yet');
        } else {
          const b = spawnSync('npx', ['vite', 'build'], { cwd: ROOT, stdio: 'inherit' });
          if (b.status !== 0) throw new Error('vite build failed');
          url = 'http://localhost:5225/';
          const s = startServer(['vite', 'preview', '--port', '5225', '--strictPort'], url);
          servers.push(s);
          if (!(await s.ready())) throw new Error('preview server did not start');
        }
      }
      if (url) await buildChecks(url);
      if (!process.env.NATCON_URL && url) await updateChecks();
    }
  } catch (e) {
    fail(e.stack || String(e));
  } finally {
    for (const s of servers) s.stop();
  }
  console.log(failures ? `${failures} failure(s)` : 'all PWA checks passed');
  process.exit(failures ? 1 : 0);
})();
