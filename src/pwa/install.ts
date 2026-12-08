// Install onboarding: the native prompt on Chromium, the per-browser walkthrough sheet everywhere
// else, the celebratory card after the first completed minigame, re-ask rules, the in-app browser
// banner, success states and the first-launch restore offer. See docs/PWA_ONBOARDING.md §2, §8.

import {
  ICON_ADD,
  ICON_COPY,
  ICON_KEBAB,
  ICON_MORE,
  ICON_SHARE,
  ICON_TOGGLE,
  pixelIcon,
} from './icons';
import {
  canInstallHere,
  currentPlatform,
  defaultSafariLayout,
  hasWebAppToggle,
  isStandalone,
  pickGuide,
  type GuideId,
  type Platform,
  type SafariLayout,
} from './platform';
import { buildGuide, type GuideDef, type IconName } from './guide/guides';
import type { LayoutGuess } from './layoutguess';
import { createPlayer, exitFloatingGuide } from './guide/player';
import { canAskAgain, loadInstallState, PWA_KEY_PREFIX, readJSON, saveInstallState, sessionFlag, writeJSON } from './store';
import { openSaveCodeSheet, hasProgress } from './savesheet';
import { button, card, closeAllSheets, copyText, el, isSheetOpen, openSheet, relabel, text, title } from './ui';
import { requestPersistentStorage } from './device';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let platform: Platform | null = null;
let shownThisSession = false;
let pendingCard = false;
let inMinigame = (): boolean => false;

const plat = (): Platform => (platform ??= currentPlatform());

/** Register as early as possible: the event can fire before the game has loaded. */
export function captureInstallEvents(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // no mini-infobar; we choose the moment
    deferred = e as BeforeInstallPromptEvent;
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    const s = loadInstallState();
    s.installed = true;
    saveInstallState(s);
    closeCard();
    closeAllSheets();
    exitFloatingGuide();
    celebrate('Installed. NatCon is on your home screen.', 'Open it from there for full screen and offline play.');
  });
}

export function configureInstall(opts: { inMinigame: () => boolean }): void {
  inMinigame = opts.inMinigame;
}

export function nativePromptAvailable(): boolean {
  return !!deferred;
}

/** Whether a menu should show an "Install app" entry. */
export function installEntryVisible(): boolean {
  if (isStandalone() || loadInstallState().installed) return false;
  return true; // every other context gets a guide (or the way out of an in-app browser)
}

// ---------- the walkthrough sheet ----------

const ICONS: Record<IconName, () => HTMLElement> = {
  share: () => pixelIcon(ICON_SHARE, 3, 'Share button'),
  more: () => pixelIcon(ICON_MORE, 3, 'More button'),
  add: () => pixelIcon(ICON_ADD, 3, 'Add to Home Screen'),
  toggle: () => pixelIcon(ICON_TOGGLE, 3, 'Switch on'),
  kebab: () => pixelIcon(ICON_KEBAB, 3, 'Menu'),
  burger: () => pixelIcon(['wwwwww', '......', 'wwwwww', '......', 'wwwwww'], 3, 'Menu'),
  copy: () => pixelIcon(ICON_COPY, 3, 'Copy'),
  compass: () =>
    pixelIcon(['..bbbb..', '.b....b.', 'b...ww.b', 'b..ww..b', 'b..rr..b', 'b.rr...b', '.b....b.', '..bbbb..'], 3, 'Compass'),
};

const LAYOUT_KEY = PWA_KEY_PREFIX + 'safariLayout';

function guideFor(id: GuideId, layout: SafariLayout): GuideDef {
  const p = plat();
  return buildGuide({ id, layout, toggle: hasWebAppToggle(p), appName: p.inApp ?? undefined });
}

async function nativeInstall(): Promise<void> {
  const ev = deferred;
  if (!ev) return;
  deferred = null; // single use
  try {
    await ev.prompt();
    const { outcome } = await ev.userChoice;
    if (outcome === 'dismissed') recordDismiss();
  } catch {
    /* ignore */
  }
}

function inAppEscapeButtons(p: Platform): HTMLElement {
  const row = el('div', 'ncp-row ncp-end');
  const url = location.href.split('#')[0];
  if (p.os === 'android') {
    const u = new URL(url);
    const intent = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
    row.append(button('Open in Chrome', 'go', () => (location.href = intent), 'open-browser'));
  } else if (p.appleMobile) {
    // x-safari-https: hands the page to Safari from many in-app viewers on recent iOS [?].
    // If the app ignores it nothing happens, and the steps + Copy link below still work.
    row.append(button('Open in Safari', 'go', () => (location.href = 'x-safari-' + url), 'open-browser'));
  }
  const copy = button('Copy link', 'plain', () => {
    void copyText(url).then((ok) => relabel(copy, ok ? 'Link copied' : 'Copy failed'));
  }, 'copy-link');
  row.append(copy);
  return row;
}

let layoutGuess: LayoutGuess | null = null;

/** Measured once at startup, before anything can scroll the browser bars away. */
export function setLayoutGuess(g: LayoutGuess | null): void {
  layoutGuess = g;
}

function layoutLine(layout: SafariLayout, chosen: boolean, confidence: LayoutGuess['confidence']): string {
  const where =
    layout === 'compact'
      ? "Safari's compact bar: one floating bar with a ••• button."
      : layout === 'bottom'
        ? 'your address bar at the bottom.'
        : 'your address bar at the top.';
  if (chosen) return 'Showing steps for ' + where;
  return (confidence === 'low' ? 'Probably ' : 'Looks like ') + where;
}

/** Opens the install help for this platform. Returns false when already installed. */
export function openInstallSheet(source: 'card' | 'menu' | 'banner' = 'menu'): boolean {
  if (isStandalone()) return false;
  const p = plat();
  const id = pickGuide(p, !!deferred);
  // A manual choice wins; otherwise preselect the measured guess (layoutguess.ts).
  const manual = readJSON<{ v: SafariLayout | '' }>(LAYOUT_KEY, { v: '' }).v;
  const guess = layoutGuess ?? { layout: defaultSafariLayout(p), confidence: 'low' as const, reason: 'not measured' };
  let layout: SafariLayout = manual || guess.layout;
  let chosen = !!manual;

  let player: ReturnType<typeof createPlayer> | null = null;
  const sheet = openSheet(
    'install',
    (close) => {
      const body = el('div', 'ncp-col');
      const render = (): void => {
        player?.destroy();
        player = null;
        const gd = guideFor(id, layout);
        const head = el(
          'div',
          'ncp-head',
          el('img', 'ncp-appicon'),
          el('div', 'ncp-grow ncp-col ncp-tight', title(gd.heading), text(gd.intro, { color: '#d8c584' })),
        );
        const img = head.querySelector('img');
        if (img) {
          img.src = './icons/icon-192.png';
          img.alt = '';
        }
        const parts: Node[] = [head];

        // Native install: one big button, manual steps below as the fallback.
        if (deferred) {
          parts.push(button('Install NatCon', 'go', () => void nativeInstall().then(close), 'native-install'));
          if (gd.steps.length) parts.push(text('Or by hand:', { color: '#d8c584' }));
        }
        if (id === 'inapp-ios' || id === 'inapp-android') parts.push(inAppEscapeButtons(p));
        if (id === 'desktop-other') {
          const copy = button('Copy link', 'go', () => {
            void copyText(location.href.split('#')[0]).then((ok) => relabel(copy, ok ? 'Link copied' : 'Copy failed'));
          }, 'copy-link');
          parts.push(el('div', 'ncp-row ncp-end', copy));
        }

        // Safari layout: preselected from the guess, one tap to correct (remembered).
        if (id === 'ios-safari') {
          const pick = el('div', 'ncp-seg');
          pick.setAttribute('role', 'radiogroup');
          pick.setAttribute('aria-label', 'Your Safari layout');
          const opts: Array<[SafariLayout, string]> = [
            ['compact', 'Compact'],
            ['bottom', 'Bottom'],
            ['top', 'Top'],
          ];
          for (const [v, label] of opts) {
            const b = button(label, v === layout ? 'go' : 'plain', () => {
              layout = v;
              chosen = true;
              writeJSON(LAYOUT_KEY, { v });
              render();
            }, 'layout-' + v);
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', String(v === layout));
            pick.append(b);
          }
          parts.push(
            el(
              'div',
              'ncp-col ncp-tight',
              text(layoutLine(layout, chosen, guess.confidence)),
              text(chosen ? 'Changed it? Pick again:' : 'Not right? Pick yours:', { color: '#d8c584' }),
              pick,
            ),
          );
        }

        const stepEls: HTMLElement[] = [];
        if (gd.animated && gd.steps.some((s) => s.shots.length)) {
          player = createPlayer(gd, {
            allowPip: p.appleMobile || (!p.isMobile && p.os !== 'android'),
            onStep: (i) => stepEls.forEach((s, k) => s.classList.toggle('ncp-active', k === i)),
          });
          parts.push(player.root);
        }
        if (gd.steps.length) {
          const list = el('ol', 'ncp-steps');
          gd.steps.forEach((s, i) => {
            const li = el(
              'li',
              'ncp-step',
              el('span', 'ncp-step-n', text(String(i + 1), { scale: 2, wrap: false, color: '#17120e', shadow: null })),
              el('div', 'ncp-step-body', text(s.long)),
              s.icons.length ? el('span', 'ncp-step-icons', ...s.icons.map((n) => ICONS[n]())) : null,
            );
            stepEls.push(li);
            list.append(li);
          });
          parts.push(list);
        }

        // iOS: the installed app starts with empty storage. Inline browsers: progress stays there.
        if (p.appleMobile || p.inApp) {
          const progress = hasProgress();
          const note = el(
            'div',
            'ncp-note ncp-col ncp-tight',
            text(
              p.inApp
                ? progress
                  ? `Progress made inside ${p.inApp === 'app' ? 'this app' : p.inApp} stays here. Copy your save code, then paste it in ${p.os === 'android' ? 'Chrome' : 'Safari'}.`
                  : `Progress made inside ${p.inApp === 'app' ? 'this app' : p.inApp} stays here. Switch before you play much.`
                : progress
                  ? "Your progress here won't move to the app by itself. Copy your save code first, then paste it in the app."
                  : 'Tip: the app keeps its own saves. Install now, before you have much to lose.',
            ),
          );
          if (progress) note.append(el('div', 'ncp-row ncp-end', button('Save code', 'plain', () => openSaveCodeSheet(), 'save-code')));
          parts.push(note);
        }
        parts.push(el('div', 'ncp-row ncp-end', button(source === 'card' ? 'Not now' : 'Close', 'plain', close, 'install-close')));
        body.replaceChildren(...parts);
      };
      render();
      return [body];
    },
    () => player?.destroy(),
  );
  sheet.panel.classList.add('ncp-install');
  return true;
}

// ---------- the celebratory card ----------

function appIconImg(): HTMLImageElement {
  const img = el('img', 'ncp-appicon');
  img.src = './icons/icon-192.png';
  img.alt = '';
  return img;
}

let cardClose: (() => void) | null = null;
function closeCard(): void {
  cardClose?.();
  cardClose = null;
}

function recordDismiss(never = false): void {
  const s = loadInstallState();
  s.dismissCount += 1;
  s.lastDismissAt = Date.now();
  if (never) s.neverAsk = true;
  saveInstallState(s);
}

function shouldOffer(): boolean {
  if (shownThisSession || isStandalone()) return false;
  const p = plat();
  if (p.inApp) return false; // the banner handles in-app browsers
  if (!deferred && !canInstallHere(p, false)) return false; // desktop without a prompt: stay quiet
  return canAskAgain(loadInstallState(), Date.now());
}

function confetti(): HTMLElement {
  const box = el('div', 'ncp-confetti');
  box.setAttribute('aria-hidden', 'true');
  const cols = ['#e8c33c', '#f1e7c8', '#e889a8', '#7cc06a', '#4b8fc6', '#d9483b'];
  for (let i = 0; i < 14; i++) {
    const p = el('i');
    p.style.left = `${4 + ((i * 37) % 92)}%`;
    p.style.background = cols[i % cols.length];
    p.style.animationDelay = `${(i % 5) * 0.07}s`;
    p.style.setProperty('--dx', `${((i * 53) % 40) - 20}px`);
    box.append(p);
  }
  return box;
}

export function showInstallCard(): void {
  if (!shouldOffer() || inMinigame() || isSheetOpen()) {
    pendingCard = shouldOffer();
    return;
  }
  pendingCard = false;
  shownThisSession = true;
  const s = loadInstallState();
  s.asks += 1;
  saveInstallState(s);
  const p = plat();
  const primary = deferred ? 'Install' : p.os === 'android' || p.appleMobile ? 'Show me how' : 'Install';
  const c = card('install-card', 'bottom', [
    confetti(),
    el(
      'div',
      'ncp-row',
      appIconImg(),
      el(
        'div',
        'ncp-grow ncp-col ncp-tight',
        title('Motion carried.'),
        text('Keep NatCon on your home screen: full screen, plays offline, saves that stick.'),
      ),
    ),
    el(
      'div',
      'ncp-row ncp-split',
      button("Don't ask again", 'link', () => {
        recordDismiss(true);
        closeCard();
      }, 'card-never'),
      button('Not now', 'plain', () => {
        recordDismiss();
        closeCard();
      }, 'card-later'),
    ),
    el(
      'div',
      'ncp-row',
      button(primary, 'go', () => {
        closeCard();
        if (deferred) void nativeInstall();
        else openInstallSheet('card');
      }, 'card-install'),
    ),
  ]);
  c.root.classList.add('ncp-celebrate');
  cardClose = c.close;
}

/** Re-offer a card that had to wait for the player to leave a minigame. */
export function flushPendingCard(): void {
  if (pendingCard) showInstallCard();
}

export function hideTransientUi(): void {
  // Entering a minigame: no install card over play.
  if (cardClose) {
    closeCard();
    pendingCard = false;
  }
}

let completedTimer = 0;
export function minigameCompleted(): void {
  const s = loadInstallState();
  s.completions += 1;
  saveInstallState(s);
  if (s.completions === 1) void requestPersistentStorage().then((r) => {
    const st = loadInstallState();
    st.persist = r ?? undefined;
    saveInstallState(st);
  });
  clearTimeout(completedTimer);
  // Let the results screen land first (~2 s), then offer.
  completedTimer = window.setTimeout(showInstallCard, 2200);
}

// ---------- success states ----------

function celebrate(head: string, line: string, extra: Node[] = []): { close: () => void } {
  const c = card('celebrate', 'bottom', [
    confetti(),
    el('div', 'ncp-row', appIconImg(), el('div', 'ncp-grow ncp-col ncp-tight', title(head), text(line))),
    ...extra,
  ]);
  c.root.classList.add('ncp-celebrate');
  if (!extra.length) {
    c.root.append(el('div', 'ncp-row ncp-end', button('Nice', 'go', c.close, 'celebrate-ok')));
    setTimeout(c.close, 9000);
  }
  return c;
}

/** First launch from the home screen: welcome, and offer to restore progress if the save is empty. */
export function welcomeStandalone(): void {
  if (!isStandalone()) return;
  const s = loadInstallState();
  const first = !s.installed || !s.importOffered;
  if (!s.installed) s.installed = true;
  if (!first) {
    saveInstallState(s);
    return;
  }
  s.importOffered = true;
  saveInstallState(s);
  void requestPersistentStorage();
  if (sessionFlag(PWA_KEY_PREFIX + 'welcomed')) return;
  sessionFlag(PWA_KEY_PREFIX + 'welcomed', true);
  const p = plat();
  if (!hasProgress() && p.appleMobile) {
    const c = celebrate("You're in. Welcome to conference.", 'Played in Safari before? Bring that progress over with your save code.', [
      el(
        'div',
        'ncp-row ncp-end',
        button('Fresh start', 'plain', () => c.close(), 'welcome-fresh'),
        button('Paste save code', 'go', () => {
          c.close();
          openSaveCodeSheet('import');
        }, 'welcome-import'),
      ),
    ]);
  } else {
    celebrate("You're in. Welcome to conference.", 'Full screen, offline, and your saves stay put.');
  }
}

// ---------- in-app browser banner ----------

export function showInAppBanner(force = false): void {
  const p = plat();
  if (!p.inApp || isStandalone()) return;
  const key = PWA_KEY_PREFIX + 'iabDismissed';
  if (!force && sessionFlag(key)) return;
  const where = p.inApp === 'app' ? 'this app' : p.inApp;
  const target = p.os === 'android' ? 'Chrome' : 'Safari';
  const c = card('iab', 'top', [
    el(
      'div',
      'ncp-col ncp-tight',
      el(
        'div',
        'ncp-row',
        el('div', 'ncp-grow', text(`You're inside ${where}. Open in ${target} to install and play offline.`)),
        button('×', 'link', () => {
          sessionFlag(key, true);
          c.close();
        }, 'iab-close'),
      ),
      el(
        'div',
        'ncp-row ncp-end',
        button('How?', 'link', () => openInstallSheet('banner'), 'iab-how'),
        ...Array.from(inAppEscapeButtons(p).children),
      ),
    ),
  ]);
  c.root.classList.add('ncp-iab');
  c.root.querySelector('[data-ncp="iab-close"]')?.setAttribute('aria-label', 'Dismiss');
}
