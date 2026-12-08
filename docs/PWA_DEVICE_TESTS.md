# PWA: real-device tests for the owner

Everything below was built and checked in headless Chromium only (screenshots in `docs/screens/pwa/`,
checks in `tests/e2e/pwa.cjs`). Chromium cannot reproduce Safari's status bar, safe areas, Share sheet,
Home Screen install or iOS picture-in-picture. These checks need a real phone. Allow about 20 minutes
for the full pass; section 1 takes two.

Use the deployed site (`https://<user>.github.io/natcon-the-game/`), not localhost.

## 1. Two-minute frame test (status bar mode) — do this first

`index.html` uses `apple-mobile-web-app-status-bar-style` = **`black`** (opaque bar). That copies Whiteout,
whose code comment says `black-translucent` gave a Home Screen app a viewport that was short by the
status-bar height, and blurred anything drawn under the bar (docs/IOS_LESSONS.md §1.2). Nobody has
measured this on a current iPhone.

1. In Safari, open the site with `?probe=1` (the core agent's frame probe overlay). Screenshot.
2. Add to Home Screen (leave **Open as Web App** on). Open it from the Home Screen, add `?probe=1`
   if the probe needs it (or use the probe's own toggle), and screenshot again.
3. Read the results:
   - **Standalone, frame height + status bar ≈ screen height, magenta reaches the bottom edge, no
     strip:** `black` works as expected. Keep it.
   - **A strip of background colour at the bottom** (frame shorter than the screen by ~47-59 px): the
     Whiteout failure. Keep `black`; if it happens even with `black`, report the numbers.
   - **Want the scene under the status bar?** Change the one commented line to `black-translucent`,
     rebuild, delete and re-add the Home Screen icon (iOS caches the old setting), repeat step 2. It is
     only acceptable if the frame height equals the screen height and the top inset is > 0. If the
     frame is short, switch back.
   - iOS 26.1+ has a reported WebKit bug that shows the status bar even in fullscreen web apps
     (bug 301994); with `standalone` + `black` that does not matter.
4. Send both screenshots; the numbers decide the meta value for good.

## 2. iPhone, Safari (iOS 26 and, if available, iOS 17/18)

Clear site data first (Settings > Apps > Safari > Advanced > Website Data, delete the site).

| Check | Expected |
| --- | --- |
| Play one minigame to the results screen | ~2 s later a bottom card: "Motion carried." with Don't ask again / Not now / Show me how. Never appears during play. |
| Show me how | Sheet "Install NatCon" with a line like "Looks like your address bar is at the bottom." The guess combines the iOS version with the height the browser bars take (thresholds in `src/pwa/layoutguess.ts` are **uncalibrated**). |
| **Calibrate the layout guess** — for each Safari layout you try (Settings > Apps > Safari > Tabs), open the site fresh (new tab, do not scroll) with `?probe=1` | Note: was the preselected layout right? What does the probe report for screen height, page height (innerHeight / visualViewport), safe-area top/bottom? Or run `__natconPwa.safariLayout()` in Web Inspector. Send the numbers per layout so the table can be set. |
| Change Safari's layout (Settings > Apps > Safari > Tabs: Compact / Bottom / Top) and pick it in the sheet | Animation and the written steps match where Share really is. [?] Compact: is Share really behind `•••` beside the address bar? Is Add to Home Screen in the list, or behind Edit Actions / More / View More? |
| Add sheet | [?] The "Open as Web App" switch exists and is on by default (iOS 26). On iOS 17/18 there is no switch and the guide does not mention it. |
| Open the sheet (Show me how / Install) and watch the walkthrough | It is the **video**, inline and already playing (silent), before you touch anything. |
| **Auto-float**: tap anywhere in the sheet (a step, the text) | [?] The guide floats in a picture-in-picture window on that tap; only then does the inline box collapse (no black "playing in picture in picture" box). The sheet drops to the lower half with "Guide is floating." and "Tap ••• then Share" (Compact) or "Tap Share" (Bottom/Top) plus an arrow. If three taps do not float it, a big **Keep the guide on screen** button appears under the video (the button that worked before). |
| Tap Compact / Bottom / Top while it floats | [?] The window stays open and switches to that layout's video. |
| Open Share with the guide floating | [?] The window stays visible over the Share sheet and the Add sheet. Note where iOS puts it. |
| Stop floating (button on the "Guide is floating" line) | The window closes and the inline video comes back; the button reads Float again, and taps no longer re-float it until you tap Float again. Closing the window with its own close button behaves the same. |
| Timing and sound | Each step holds about 3.5 s, step 1 about 6 s; the loop restarts cleanly. No sound, your music keeps playing. |
| **If anything fails: open the site with `?probe=1`**, open the sheet, tap once | A small box bottom-left shows `js` (running bundle), `sw` / `server` versions (`STALE: reload` means the tab runs old code: reload once) and the last PiP attempt: trigger, api, `supports`, `ready`, `paused`, `err`, `mode`. Send us a screenshot of it. |
| If floating never starts | Fine: the guide falls back to the inline animation with no error. Tell us the iOS version and Safari layout. |
| Close the sheet while the guide floats | The floating window closes with it. |
| Finish the install, open from the Home Screen | Opens full screen. Welcome card "You're in. Welcome to conference." Because the app starts with empty storage, it offers **Paste save code**. |
| Save code: in the Safari tab, Pause menu > Save code > Copy code; in the app, Paste save code > Restore | Progress appears in the app. Restoring over existing progress asks for a second tap. |
| After the keyboard closes (save-code field) | The game is not shifted up; no empty strip at the bottom. |
| Home Screen icon | Lanyard + badge + yellow motion paper, no black corners, name "NatCon". |
| Rotate to landscape | "Turn your phone upright" overlay. |
| Pinch / double-tap / long-press on the game | No zoom, no text selection, no callout. |

## 3. iPhone, other browsers and in-app browsers

| Browser | Expected |
| --- | --- |
| Chrome (iOS) | Guide says "Tap Share in the address bar" and floats like in Safari, with the arrow pointing up (top right). [?] Is Share there, or behind `•••`? Does Add to Home Screen show the Open as Web App switch? |
| Firefox (iOS) | Guide says menu (three lines) > Share. [?] Confirm the menu location and wording. |
| Edge (iOS) | Guide says `•••` (bottom middle) > Share. [?] Confirm. |
| Instagram, Facebook, Messenger, TikTok, LinkedIn (open a link to the site in a DM/post) | Top banner "You're inside Instagram. Open in Safari…". The install card never shows. **Open in Safari** [?] uses the `x-safari-https://` link; note whether it opens Safari. **Copy link** must always work. |

## 4. Android

| Check | Expected |
| --- | --- |
| Chrome: play one minigame | Card with **Install** (native prompt). Install puts NatCon in the launcher; a "Installed." card appears; reopening launches standalone, portrait. |
| Chrome: dismiss the native prompt | Counts as "Not now"; next offer after 7 days, then 14, then 30; at most 3 offers. |
| Samsung Internet | Card offers Install (if Samsung fires the prompt) or "Show me how": menu (bottom right) > Add page to > Home screen. [?] Confirm wording. |
| Firefox Android | "Show me how": menu > Add app to Home screen / Install. [?] Confirm wording and toolbar position. |
| Edge Android | `•••` (bottom middle) > Add to phone. [?] Confirm. |
| Facebook / Instagram in-app | Banner with **Open in Chrome** (an `intent://` link). [?] Does it open Chrome? Copy link always works. |
| No floating guide on Android | Correct: Android PiP would shrink the whole browser, so the guide never floats there and no video is loaded. |

## 5. Offline and updates (either phone, installed)

1. Open the installed app once online, wait for "Ready to play offline." (first visit only).
2. Airplane mode, force-quit, relaunch: the game loads and plays.
3. Deploy a new build. Switch back to the Safari tab or app (or reload): within a few seconds it
   reloads itself into the new build, with no button. Inside a minigame round it waits and reloads
   when you are back on the campus or title. No reload loops. Check the build stamp (bottom of the
   Menu, or `?probe=1`) against the latest deploy.

## 6. What to send back

Screenshots for section 1, and for each [?] row: what the screen actually says, and where the
button actually is. Those answers go into `src/pwa/guide/guides.ts`.
