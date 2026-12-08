# PWA onboarding: NatCon: The Game

Researched 2026-12-08 for a static three.js + Vite game on GitHub Pages (sub-path), portrait, touch-only, offline, no backend.

## Verification status (read first)

The research session could use web search but **could not fetch primary pages** (webkit.org, web.dev, MDN, developer.chrome.com all failed DNS: not on the network allowlist). So:

- **[V]** = confirmed via search results quoting WebKit/Apple/press pages (URLs below).
- **[K]** = from long-standing platform knowledge (web.dev / MDN / Chrome docs), not re-fetched this session. Re-check these against the linked primary source before shipping.
- **[?]** = uncertain or contradictory; test on a real device.

## Sources

- WebKit, Safari 26.0 features (Home Screen / web app default): https://webkit.org/blog/17333/webkit-features-in-safari-26-0/ [V via search summary]
- WebKit, WWDC25 news: https://webkit.org/blog/16993/news-from-wwdc25-web-technology-coming-this-fall-in-safari-26-beta/
- WebKit, Web Push for web apps on iOS (16.4; id, badging, Home Screen apps): https://webkit.org/blog/13878/
- WebKit, Updates to Storage Policy (Safari 17 Storage API, persist heuristics): https://webkit.org/blog/14403/
- WebKit, tracking prevention / 7-day cap: https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/
- WebKit bug, iOS 26.1+ fullscreen web apps showing status bar: https://bugs.webkit.org/show_bug.cgi?id=301994
- Apple Support, add website to Home Screen (iOS 26): https://support.apple.com/guide/iphone/iphea86e5236/26/ios/26
- MacRumors / iDownloadBlog / heise on iOS 26 behaviour: https://www.macrumors.com/2025/06/18/safari-changes-on-ios-26/ , https://www.idownloadblog.com/?p=1042117 , https://heise.de/-10749652
- Apple Dev Forums, blank Add to Home Screen sheet on iOS 26: https://developer.apple.com/forums/thread/794662
- web.dev install strategy / customize install: https://web.dev/articles/define-install-strategy , https://web.dev/articles/customize-install [K]
- web.dev installable manifest: https://web.dev/articles/add-manifest [K]
- MDN, Making PWAs installable: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable [K]
- MDN, Web app manifest: https://developer.mozilla.org/en-US/docs/Web/Manifest [K]
- Chrome for Developers, install criteria / richer install UI: https://developer.chrome.com/docs/capabilities/pwa-install-criteria ; https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest [K]
- vite-plugin-pwa: https://vite-pwa-org.netlify.app/ [K]
- Workbox: https://developer.chrome.com/docs/workbox [K]

---

## 1. Install flows

### Android (Chrome, Samsung Internet, Edge)

[K] Chromium fires `beforeinstallprompt` when installability criteria are met (manifest with name/short_name, icons 192 + 512, start_url, display standalone/fullscreen/minimal-ui; HTTPS; a fetch-handling service worker is no longer strictly required on recent Chrome desktop/Android, but keep one for offline anyway). Samsung Internet supports the same event. Firefox Android has no event (menu install only), so the custom button must be hidden when the event never fires.

Pattern: capture, `preventDefault()`, stash, show our own button after an engagement moment, call `prompt()` only from a user gesture, once per event.

```ts
let deferred: BeforeInstallPromptEvent | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();          // suppress mini-infobar; we choose the moment
  deferred = e as BeforeInstallPromptEvent;
  installState.canPromptNative = true;   // UI decides when to reveal
});
window.addEventListener('appinstalled', () => {
  deferred = null; installState.installed = true; // hide all install UI
});
async function nativeInstall() {          // call from a tap handler
  if (!deferred) return;
  await deferred.prompt();
  const { outcome } = await deferred.userChoice; // 'accepted' | 'dismissed'
  deferred = null;                       // event is single-use
  if (outcome === 'dismissed') recordDismiss();
}
```

Notes: the event may fire before your UI exists, so register the listener in the very first script (top of `main.ts`), not after assets load. Do not call `prompt()` without a gesture. `getInstalledRelatedApps()` is unreliable for same-origin PWAs; rely on `appinstalled` + display-mode.

### iOS

[V] There is no programmatic install prompt and no `beforeinstallprompt` in any iOS browser. All iOS browsers use WebKit.

[V] **iOS 26 change:** every site added to the Home Screen now opens as a web app by default, even without a manifest or meta tags. The Add to Home Screen sheet has an "Open as Web App" toggle (default on); the user can turn it off to save a plain bookmark, even for a site that is configured as a web app. WebKit describes installability as having no requirements any more; a manifest still supplies icons, name, display mode etc. Sources: WebKit Safari 26.0 post; MacRumors; iDownloadBlog; heise.

Implications for us:
- Keep the manifest and `apple-mobile-web-app-*` tags anyway (icon, name, standalone chrome, consistent behaviour on iOS < 26).
- [V] Our overlay should tell iOS 26 users to leave "Open as Web App" switched on. This is a new failure mode (bookmark mode = Safari chrome, no offline guarantee, shared storage).
- [?] One MacRumors forum post claims the toggle only appears for sites that support web apps; WebKit's text says all sites. Not worth resolving; instruction text works either way.
- [V] Reported bug: blank Add to Home Screen sheet with greyed Add button on some iOS 26 devices (Apple Dev Forums thread 794662). Cannot fix from our side; mention "if the sheet is blank, restart Safari" only in a help link, not the main flow.
- [V] Bug: from iOS 26.1 (still reproducing on 26.5.2 per Bugzilla 301994) fullscreen-mode web apps show the status bar. Prefer `display: standalone` and design the top safe-area so it does not matter.

**Share button location** [V partially]: in iOS 26 Safari's default (Compact) layout the Share button is no longer a visible toolbar item; it is reached via the "..." (more) button at the right of the address bar/bottom bar, then **Share**, then scroll to **Add to Home Screen**. On older iOS (and iOS 26 with other layouts) it is the box-with-up-arrow at the bottom centre (iPhone) of the toolbar. [?] Exact placement varies by tab-bar layout setting (Bottom / Top / Compact) and iOS version. **Recommendation: do not draw an arrow at a fixed pixel position.** Show a text-and-icon step list ("Tap the Share icon, or the ... menu then Share") with both iconography variants, and an optional pointer arrow only toward the bottom edge when we can detect a bottom toolbar (`window.innerHeight` vs `screen.height` is not reliable; skip).

**Chrome / Firefox / Edge on iOS**: [K, confirm on device] Chrome on iOS (CriOS) has had Add to Home Screen via its share sheet since iOS 16.4; Firefox (FxiOS) and Edge (EdgiOS) too. Home Screen apps from third-party browsers open as web apps on 16.4+. Since behaviour varies, the simplest instruction for any iOS browser is "Share, then Add to Home Screen"; if unsure, suggest Safari. Do not claim Safari is mandatory.

### Detection recipe

```ts
const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPadOS reports as Mac
const isStandalone =
  matchMedia('(display-mode: standalone)').matches ||
  matchMedia('(display-mode: fullscreen)').matches ||
  (navigator as any).standalone === true;       // iOS legacy flag, still works
const isCriOS = /CriOS/.test(ua), isFxiOS = /FxiOS/.test(ua), isEdgiOS = /EdgiOS/.test(ua);
const isIOSSafari = isIOS && /Safari/.test(ua) && !isCriOS && !isFxiOS && !isEdgiOS &&
  !/(FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|TikTok|BytedanceWebview|musical_ly|Twitter|LinkedInApp|GSA\/)/.test(ua);
const isAndroid = /Android/.test(ua);
const isSamsung = /SamsungBrowser/.test(ua);
```

Re-evaluate `isStandalone` on `matchMedia(...).addEventListener('change')` (Android install flips it live).

---

## 2. Timing and re-ask rules

[K, per web.dev define-install-strategy] Do not prompt on load; prompt after the user has experienced value. Keep the promotion non-modal and dismissible; never gate play.

Recommended rules:
1. Never show before the player's first completed run/level ("first win") plus a short settle (>= 2 s after the results screen appears), and never mid-play.
2. Show as a slim card on the results/menu screen, never a full-screen blocker. Always one tap to "Not now".
3. "Not now" -> suppress for 7 days, doubling each time (7, 14, 30), cap at 3 asks total; "Don't show again" link after the second ask.
4. Any successful install (`appinstalled`, or standalone detected) -> suppress forever.
5. Android native prompt `outcome === 'dismissed'` counts as a dismissal (Chrome also throttles re-firing itself).
6. Store `{dismissCount, lastDismissAt, neverAsk}` in localStorage under a versioned key. Wrap in try/catch (private mode, quota).
7. Do not show in in-app browsers (show the "open in browser" nudge instead, section 7).
8. Always keep a passive "Install" entry in Settings/menu that works regardless of dismissal.

---

## 3. Manifest (GitHub Pages sub-path)

[K] Required for Chromium installability: `name` or `short_name`, `icons` (192 and 512 px PNG), `start_url`, `display` (standalone/fullscreen/minimal-ui). Recommended: `id`, `scope`, `orientation`, `theme_color`, `background_color`, `description`, `screenshots`, `categories`.

Sub-path rules: use **relative** URLs everywhere (`./`), so the same manifest works at `https://user.github.io/natcon-the-game/`. `scope` defaults to the manifest directory; set it explicitly. `id` should be stable and never change (changing it makes a second app). Set Vite `base: './'` (or `'/natcon-the-game/'`) consistently with the service worker scope.

```json
{
  "id": "./",
  "name": "NatCon: The Game",
  "short_name": "NatCon",
  "description": "A satirical 3D arcade game.",
  "start_url": "./?source=pwa",
  "scope": "./",
  "display": "standalone",
  "display_override": ["standalone"],
  "orientation": "portrait",
  "background_color": "#101820",
  "theme_color": "#101820",
  "categories": ["games"],
  "icons": [
    { "src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ],
  "screenshots": [
    { "src": "screenshots/portrait-1.png", "sizes": "1080x1920", "type": "image/png", "form_factor": "narrow", "label": "Gameplay" },
    { "src": "screenshots/portrait-2.png", "sizes": "1080x1920", "type": "image/png", "form_factor": "narrow", "label": "Menu" }
  ]
}
```

- Icons: keep `any` and `maskable` as **separate files** (do not use `"any maskable"` combined). Maskable art must keep content inside the central 80% safe zone (a circle of 40% radius). Test at https://maskable.app/.
- Screenshots: Chrome's richer install UI on Android wants >= 2 screenshots with `form_factor: "narrow"`, same-ish aspect ratio, PNG/JPEG/WebP, between 320 and 3840 px, max aspect 2.3:1 [K; confirm in developer.chrome.com richer install UI doc]. Wide screenshots are only for desktop; skip them.
- `orientation: portrait` is honoured on Android installed apps; iOS ignores it (section 6).
- `?source=pwa` on `start_url` lets analytics-free local logic know the launch source if wanted; fine without it.
- Link: `<link rel="manifest" href="./manifest.webmanifest">` (relative).

### iOS tags (still add; harmless on iOS 26, required before)

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="NatCon">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="theme-color" content="#101820">
<link rel="apple-touch-icon" href="./icons/apple-touch-icon-180.png">
```

- `apple-touch-icon`: 180x180 PNG, **opaque, square, no transparency, no pre-rounded corners** (iOS applies the mask; transparency becomes black). Safari does not use manifest icons for the Home Screen icon reliably on older iOS; supply the tag. [K]
- `black-translucent` draws the page under the status bar (needs safe-area padding); `default`/`black` reserve a bar. [K]
- Splash screens: iOS generates a splash from the icon and `background_color` on modern versions [K, [?] unverified for iOS 26]. The old `apple-touch-startup-image` media-query matrix is a maintenance burden; **recommendation: skip it** and instead render an in-page loading screen coloured as `background_color` so the transition is seamless.

---

## 4. Service worker and offline

Recommended: **vite-plugin-pwa** (generateSW, Workbox under the hood) [K]. Reasons: precache manifest is generated from Vite's hashed output automatically, so a hand-rolled list cannot drift; handles base path; update flow helpers (`virtual:pwa-register`). Hand-rolled is viable for tiny games (50 lines) but you own cache versioning and stale-file bugs. Use `injectManifest` only if you need custom logic.

```ts
// vite.config.ts
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig({
  base: './',
  plugins: [VitePWA({
    registerType: 'prompt',            // we control the update UX
    injectRegister: false,             // we import virtual:pwa-register ourselves
    manifest: false,                   // use our hand-written public/manifest.webmanifest
    workbox: {
      globPatterns: ['**/*.{js,css,html,png,svg,webp,ogg,mp3,woff2,glb,json,webmanifest}'],
      maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      navigateFallback: 'index.html',
      cleanupOutdatedCaches: true
    }
  })]
});
```

Strategy for a static game: **precache everything** (the whole game is the app shell and the assets), cache-first by hash; `index.html` revalidated via precache revision. No runtime caching needed since there is no backend. Keep total precache small enough for iOS (cache quota is generous in 17+, but first-install download over mobile data matters; prefer compressed textures/audio).

Update flow:

```ts
import { registerSW } from 'virtual:pwa-register';
const updateSW = registerSW({
  onNeedRefresh() { ui.showToast('New version ready', 'Reload', () => updateSW(true)); },
  onOfflineReady() { ui.showToast('Ready to play offline'); }
});
```

Rules: never reload mid-run. Show a small toast on the menu screen only; apply on tap or on next cold start. Also call `registration.update()` on `visibilitychange` -> visible, because iOS Home Screen apps are suspended rather than reloaded and can run stale code for days. Make the game save before applying an update.

GitHub Pages: SW scope is limited to its directory; with the app at `/natcon-the-game/` the default scope is fine. Pages serves `Cache-Control: max-age=600`; the SW file itself is revalidated by browsers (`updateViaCache` default is 'imports' in modern browsers) so this is ok. Provide `404.html` = copy of `index.html` only if using client routing (we do not need to).

Offline verification: ship an in-app "Offline ready" indicator after `onOfflineReady` so we can tell the player when it is safe to go underground/airplane mode.

---

## 5. Storage

- Use **localStorage for tiny settings** and **IndexedDB for saves** (via a thin wrapper; localStorage is synchronous and capped ~5 MB). Keep a versioned save format with migration, and a **manual export/import code** as the escape hatch (see below).
- [V, partial] Safari applies a 7-day cap on script-writable storage (localStorage, IndexedDB, SW registrations, cookies) for sites without user interaction in 7 days of browser use (ITP). WebKit's storage policy post (14403) states home-screen web apps have their own counter and are exempt from the "browser use" cap in practice; third-party analyses (Ionic) conclude the counter effectively never reaches 7 days for an installed app. [?] Apple has not stated the exemption as a hard guarantee in the sources I could see. Treat Safari-tab progress as **fragile** and installed progress as **durable**.
- [V] `navigator.storage.persist()` / `estimate()` are supported from Safari 17 / iOS 17 (WebKit storage policy post); WebKit grants `persist()` using heuristics, notably whether the site is a Home Screen web app. [?] Whether persisted storage protects against the 7-day ITP cap is **not documented**; an Apple Dev Forums thread says the same. Call it anyway after the first win and log the boolean result locally; do not rely on it.
- Android Chrome: `persist()` is granted heuristically (installed, bookmarked, high engagement); installing makes it very likely. Call after first win.

```ts
async function hardenStorage() {
  if (!navigator.storage?.persist) return;
  if (await navigator.storage.persisted()) return;
  const granted = await navigator.storage.persist();
  localStorage.setItem('nc.persist', String(granted));
}
```

### Separate storage between Safari and the Home Screen app [K, long-standing; V that web apps are separate from Safari per Computerworld/WebKit]

A Home Screen web app on iOS has its **own storage container**, empty at first launch. Anything the player did in Safari (progress, settings, unlocked content) is **not visible** in the installed app. Consequences and mitigations:

1. **Warn before install**: the iOS install card should say "Your progress won't move automatically; use Save code first" if they already have progress.
2. Offer **Export / Import save** (short base64 code or text the player can copy/paste, or a downloadable file via Share) in Settings. On first launch of the installed app with empty save, show "Have a save code from the browser? Paste it here."
3. Best approach: **encourage install before meaningful progress**, i.e. show the iOS card after the *first* win (little to lose), not after hours of play.
4. A cookie-based handoff is unreliable (cookies are also partitioned; and script-set cookies are capped at 7 days).
5. Android installed PWAs share storage with the Chrome profile for the origin, so no loss there.
6. Each Home Screen entry on iOS 17+ can have its own container if the user adds twice; ignore.

---

## 6. iOS gotchas for games

- **Safe areas**: `viewport-fit=cover` plus `env(safe-area-inset-*)`. Pad HUD and touch zones, not the WebGL canvas (canvas can bleed to edges).
  ```css
  :root { --sat: env(safe-area-inset-top); --sab: env(safe-area-inset-bottom); --sal: env(safe-area-inset-left); --sar: env(safe-area-inset-right); }
  .hud { padding: max(12px, var(--sat)) max(12px, var(--sar)) max(12px, var(--sab)) max(12px, var(--sal)); }
  ```
- **Viewport height**: use `100dvh` (fallback `100vh`), size the canvas from `visualViewport` / `ResizeObserver`, and handle `orientationchange` + `resize` (iOS fires late; debounce by one `requestAnimationFrame`). Set `html, body { height: 100%; overflow: hidden; position: fixed; inset: 0; }` for games.
- **Rubber-band / pull-to-refresh / zoom / selection**:
  ```css
  html, body { overscroll-behavior: none; touch-action: none; -webkit-user-select: none; user-select: none;
               -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
  canvas { touch-action: none; }
  ```
  ```ts
  document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  for (const t of ['gesturestart','gesturechange','gestureend']) document.addEventListener(t, e => e.preventDefault());
  // block double-tap zoom: touch-action: manipulation on controls; user-scalable=no is ignored by Safari for a11y in places, so rely on the above too.
  ```
  [K] Safari ignores `user-scalable=no` in some cases (accessibility pinch zoom); the gesture* handlers and `touch-action` cover it. Do not break text inputs (save-code field): allow selection on `.selectable` elements.
- **Audio unlock**: AudioContext starts `suspended` until a user gesture. Resume on first `touchend`/`pointerup` (not `touchstart` on older iOS), play a silent buffer, and also resume on `visibilitychange` and after interruptions (calls, Siri, lock). The hardware silent switch mutes Web Audio on iOS unless an HTML media element plays; consider a tiny looping silent `<audio>` trick [?] and tell players if sound is off. Gate "tap to start" splash on this gesture, which doubles as the unlock.
  ```ts
  const unlock = async () => { await ctx.resume(); const b = ctx.createBuffer(1,1,22050); const s = ctx.createBufferSource(); s.buffer=b; s.connect(ctx.destination); s.start(0); window.removeEventListener('pointerup', unlock); };
  window.addEventListener('pointerup', unlock);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx.state !== 'running') ctx.resume(); });
  ```
- **Wake lock**: `navigator.wakeLock.request('screen')` is supported in Safari 16.4+ in the browser and (after a fixed bug in 18.4) in Home Screen apps [K, [?] verify on device]. Re-request on `visibilitychange`. Feature-detect and fail silently.
- **Haptics**: `navigator.vibrate` is **not available on iOS** (any browser). [K] Safari 17.4+ has an undocumented trick: toggling a hidden `<input type="checkbox" switch>` label gives a light haptic tick; unofficial, may change. Treat haptics as Android-only progressive enhancement, never required for feedback; always pair with visual/audio cues.
- **Orientation lock**: `screen.orientation.lock()` is **not supported on iOS Safari** and the manifest `orientation` is ignored. Design for portrait, and when landscape is detected (`matchMedia('(orientation: landscape)')`), show a "Rotate to portrait" overlay and pause. On Android installed PWA the manifest orientation is honoured.
- **Fullscreen API**: not available on iPhone Safari for arbitrary elements; installed standalone mode is the way to remove browser chrome. This is another reason to push install.
- **WebGL**: cap `devicePixelRatio` (e.g. `Math.min(devicePixelRatio, 2)`), handle `webglcontextlost`/`restored`, and keep memory modest; iOS kills tabs/WebViews under memory pressure and the app will reload from saved state.
- **Standalone-mode oddities**: no back button, no URL bar; provide in-game navigation. Status bar bug on 26.1+ (see above). Links that leave scope open an in-app Safari sheet.

---

## 7. In-app browsers (Instagram, Facebook, Messenger, TikTok, etc.)

Players will mostly arrive this way. These WebViews: cannot install a PWA, may not persist storage the same way, often break audio/WebGL, and have no Share-to-Home-Screen path (some do offer "Open in Safari/Browser" in a menu).

Detect (UA tokens, [K], may drift):

```ts
const IAB = /(FBAN|FBAV|FB_IAB|FBIOS|Instagram|Messenger|Line\/|MicroMessenger|Snapchat|TikTok|BytedanceWebview|musical_ly|Twitter|LinkedInApp|Pinterest|GSA\/)/i;
const inAppBrowser = IAB.test(navigator.userAgent) ||
  (isIOS && !/Safari\//.test(navigator.userAgent)); // iOS WebView without "Safari/" token
const androidWebView = isAndroid && /; wv\)/.test(navigator.userAgent);
```

What to do:
- Show a **non-blocking top banner** (game still runs, saves still work): "For the best experience and to install, open in your browser."
- **Android**: an `intent://` link can hand the URL to Chrome: `intent://HOST/PATH#Intent;scheme=https;package=com.android.chrome;end` [K, works in many WebViews, not guaranteed].
- **iOS**: no reliable programmatic escape. Instruct: "Tap ... (or the share icon) then Open in Safari." Provide a **Copy link** button (`navigator.clipboard.writeText`) as fallback. Do not auto-redirect or hijack; it is flaky and annoying.
- Do not show the install card inside an in-app browser. Do not nag more than once per session; remember dismissal.
- Progress made inside the in-app browser lives in that WebView's storage and will **not** carry to Safari; again, the save-code export/import is the bridge. Mention it in the banner if progress exists.

---

## 8. Recommended onboarding sequence for NatCon

1. **First load (any context)**: boot straight to "Tap to play" (this tap unlocks audio). No install UI. Register SW and listen for `beforeinstallprompt` silently.
2. **If in-app browser**: slim banner "Open in Safari/Chrome for the full game" with Copy link / Open in Chrome (Android). Play continues.
3. **Play the first level/run.** Never interrupt.
4. **First win / results screen**: after ~2 s, if not standalone and not suppressed, show the install card (one line of value: "Play offline, full screen, saves safely").
   - Android with deferred event: button "Install" -> `deferred.prompt()`.
   - Android without event (Firefox/Samsung quirks): "Menu -> Install app / Add to Home screen".
   - iOS (Safari or other): "Install" opens the instruction sheet: 1) tap Share (or ... then Share), 2) Add to Home Screen, 3) keep **Open as Web App** on, 4) tap Add. Include a note if progress already exists: "Copy your save code first".
5. **Call `navigator.storage.persist()`** and warm the offline cache (prefetch any lazy assets) at the same moment; show "Ready to play offline" toast once `onOfflineReady` fires.
6. **Dismiss** -> apply re-ask rules (7/14/30 days, max 3, "don't ask again").
7. **After install** (`appinstalled`, or first standalone launch): hide all install UI. On first standalone launch with an empty save, show "Import save code?" (iOS only matters) and a brief "Welcome to the app" confirmation. Request nothing else (no notifications; none needed).
8. **Ongoing**: update toast on the menu screen only; Settings has Install help, Export/Import save, and Reset.

---

## 9. QA checklist

Devices/browsers: iPhone Safari (current iOS 26.x and one older iOS 17/18), Chrome on iOS, Instagram + Facebook + Messenger in-app browsers (iOS and Android), Android Chrome, Samsung Internet, Firefox Android.

- [ ] Manifest passes Chrome DevTools > Application > Manifest with no warnings; icons (incl. maskable) render correctly; screenshots show in the install dialog on Android.
- [ ] Lighthouse/installability check passes under the real sub-path URL (not localhost root).
- [ ] `start_url`, `scope`, `id` all resolve under `/natcon-the-game/`; no root-absolute URLs anywhere (assets, SW, manifest, fetches).
- [ ] Android: native prompt appears only after first win; dismissal suppresses; `appinstalled` hides UI; launches standalone in portrait.
- [ ] iOS Safari: instruction sheet text matches the real UI (Share location in Compact/Bottom/Top layouts on iOS 26); "Open as Web App" on -> opens standalone, no Safari chrome; off -> game still works as a normal page.
- [ ] iOS: apple-touch-icon appears with no black corners; app name is "NatCon".
- [ ] Detection: standalone flag true in installed mode (both `display-mode` and `navigator.standalone`); false in Safari tab. iPadOS desktop-UA case handled.
- [ ] In-app browsers detected on each app; banner shown; Copy link works; install card hidden.
- [ ] Airplane mode after first visit: cold-launch installed app plays fully (audio, models, textures).
- [ ] Update: deploy a new build, reopen app, toast appears, reload applies it, save survives; no mid-run reload.
- [ ] Storage: save in Safari tab, install, confirm the app starts empty and Import code restores it; save survives force-quit and a reboot; test `persist()` result logged.
- [ ] Audio: unlocked after first tap, resumes after phone call / lock / app switch; silent-switch behaviour understood.
- [ ] Layout: safe areas on notch/Dynamic Island devices in both Safari and standalone; no rubber-band, pull-to-refresh, pinch/double-tap zoom, text selection or callouts; landscape shows rotate overlay and pauses.
- [ ] Status bar appearance on iOS 26.1+ standalone acceptable (known WebKit bug 301994).
- [ ] Performance: dpr cap, no WebGL context loss crash, memory ok on older iPhone after 10 min.
- [ ] Accessibility: install card and sheet are keyboard/VoiceOver reachable, dismiss target >= 44 px.
- [ ] Repeat on a fresh profile after clearing site data to verify the first-visit path.
