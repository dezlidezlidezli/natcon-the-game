// PWA shell: public API for the game. Everything else in src/pwa is internal.
//
//   initPwa()                     once, at startup (main.ts). Safe to call more than once.
//   configurePwa({ save, beforeReload, onImported })   when the game's save store exists.
//   notifyGameReady()             after the first frame is drawn (updates then wait for a safe moment).
//   setInteractive(isInMinigame)  true when a minigame round starts, false on hub / menus / results.
//   notifyMinigameCompleted()     when a round's results screen appears.
//   openInstallHelp()             from the pause menu's "Install app" entry (show it when
//                                 installEntryVisible() is true).
//   openSaveCode()                from the pause menu's "Save code" entry.
//   onRotateBlocked(cb)           pause while the portrait overlay is up.
//   unlockAudioContext(ctx)       resume Web Audio on the first gesture and after interruptions.
//   installGestureGuards()        page gesture hardening; idempotent (initPwa already calls it).

import './pwa.css';
import { installDeviceGuards, installRotateOverlay, installWakeLockHandlers, setWakeLock } from './device';
import {
  captureInstallEvents,
  configureInstall,
  flushPendingCard,
  hideTransientUi,
  installEntryVisible as entryVisible,
  setLayoutGuess,
  reopenInstallAfterUpdate,
  minigameCompleted,
  nativePromptAvailable,
  openInstallSheet,
  showInAppBanner,
  showInstallCard,
  welcomeStandalone,
} from './install';
import { guessSafariLayout, measureLayoutMetrics, type LayoutGuess, type LayoutMetrics } from './layoutguess';
import { currentPlatform, isStandalone as standalone } from './platform';
import { localStorageAdapter, type SaveAdapter } from './savecode';
import { openSaveCodeSheet, setSaveAdapter, exportCode, importCode } from './savesheet';
import { installPwaProbe } from './probe';
import { buildInfo, getBuildLabel } from './build';
export { getBuildLabel } from './build';
import { lastPipAttempt } from './guide/pip';
import { configureUpdates, debugShowUpdate, hideUpdate, markGameReady, maybeShowUpdate, registerServiceWorker, swStatus } from './sw-client';
import { closeAllSheets } from './ui';

export type { SaveAdapter } from './savecode';
export { installGestureGuards, onRotateBlocked, isRotateBlocked, unlockAudioContext, requestPersistentStorage } from './device';
export { detectPlatform, pickGuide, type Platform } from './platform';
export { guessSafariLayout, type LayoutGuess, type LayoutMetrics } from './layoutguess';

/** The Safari layout measurement and guess taken at startup (iPhone Safari only), for the probe overlay. */
export function safariLayoutReport(): { metrics: LayoutMetrics; guess: LayoutGuess } | null {
  return layoutDebug;
}

let started = false;
let layoutDebug: { metrics: LayoutMetrics; guess: LayoutGuess } | null = null;
let minigameActive = false;

// Chromium can fire beforeinstallprompt before initPwa runs; listen as soon as this module loads.
if (typeof window !== 'undefined') captureInstallEvents();

export interface PwaOptions {
  /** Read/write the save as one string (default: localStorage keys starting with "natcon"). */
  save?: SaveAdapter;
  /** Called before an update reloads the page, to save. */
  beforeReload?: () => void | Promise<void>;
  /** Called after a save code was restored (default: reload the page). */
  onImported?: () => void;
}

export function configurePwa(opts: PwaOptions): void {
  if (opts.save || opts.onImported) setSaveAdapter(opts.save ?? localStorageAdapter(), opts.onImported);
  if (opts.beforeReload) configureUpdates({ inMinigame: () => minigameActive, beforeReload: opts.beforeReload });
}

export function initPwa(opts: PwaOptions = {}): void {
  configurePwa(opts);
  if (started) return;
  started = true;
  const ready = (): void => {
    // Safari layout guess: measure now, before anything can collapse the browser bars.
    const plat0 = currentPlatform();
    if (plat0.appleMobile && plat0.browser === 'safari') {
      const m = measureLayoutMetrics(plat0.osVersion, standalone());
      const g = guessSafariLayout(m);
      setLayoutGuess(g);
      layoutDebug = { metrics: m, guess: g };
    }
    installDeviceGuards();
    installRotateOverlay();
    installWakeLockHandlers();
    configureUpdates({ inMinigame: () => minigameActive, beforeReload: opts.beforeReload });
    configureInstall({ inMinigame: () => minigameActive });
    document.documentElement.classList.toggle('ncp-standalone', standalone());
    void registerServiceWorker();
    // Give the game a moment to boot before any overlay.
    setTimeout(() => {
      welcomeStandalone();
      showInAppBanner();
      reopenInstallAfterUpdate();
    }, 1200);
    if (new URLSearchParams(location.search).get('probe') === '1') installPwaProbe();
    // Android: installing flips display-mode live.
    try {
      matchMedia('(display-mode: standalone)').addEventListener('change', (e) => {
        document.documentElement.classList.toggle('ncp-standalone', e.matches);
      });
    } catch {
      /* old Safari */
    }
    exposeDebugHooks();
  };
  if (document.body) ready();
  else document.addEventListener('DOMContentLoaded', ready, { once: true });
}

/** The game has drawn its first frame. */
export function notifyGameReady(): void {
  markGameReady();
}

/** A minigame round finished (results screen up). Offers install ~2 s later if appropriate. */
export function notifyMinigameCompleted(): void {
  minigameCompleted();
}

/** true while a minigame round is being played; false on the hub, menus and results. */
export function setInteractive(isInMinigame: boolean): void {
  markGameReady();
  minigameActive = isInMinigame;
  setWakeLock(isInMinigame);
  if (isInMinigame) {
    hideTransientUi();
    hideUpdate();
  } else {
    maybeShowUpdate();
    flushPendingCard();
  }
}

/** Opens the platform's install help. Returns false (and shows nothing) when already installed. */
export function openInstallHelp(): boolean {
  return openInstallSheet('menu');
}

/** Whether the pause menu should list "Install app". */
export function installEntryVisible(): boolean {
  return entryVisible();
}

export function openSaveCode(mode: 'both' | 'import' = 'both'): void {
  openSaveCodeSheet(mode);
}

export function isStandalone(): boolean {
  return standalone();
}

// ---------- test/debug hooks (used by tests/e2e/*.cjs; harmless in production) ----------
function exposeDebugHooks(): void {
  (window as unknown as { __natconPwa: unknown }).__natconPwa = {
    platform: () => currentPlatform(),
    /** Safari layout measurement + guess (for ?probe=1 and calibration). */
    safariLayout: () => layoutDebug,
    sw: () => swStatus(),
    nativePrompt: () => nativePromptAvailable(),
    showCard: () => showInstallCard(),
    openInstall: () => openInstallSheet('menu'),
    openSaveCode: (m?: 'both' | 'import') => openSaveCodeSheet(m),
    banner: () => showInAppBanner(true),
    welcome: () => welcomeStandalone(),
    closeAll: () => closeAllSheets(),
    showUpdate: () => debugShowUpdate(),
    exportCode,
    importCode,
    setInteractive,
    notifyMinigameCompleted,
    pipAttempt: () => lastPipAttempt(),
    build: () => ({ ...buildInfo(), label: getBuildLabel() }),
  };
}
