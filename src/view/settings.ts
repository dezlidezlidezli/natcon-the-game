/** Apply and change settings (persisted in the save). */
import { events } from '../sim/events';
import type { Settings } from '../sim/save';
import { setMuted } from '../audio/index';
import { setHapticsEnabled } from './kit/haptics';
import { loadSave, updateSave } from './store';
import { SAVE_KEY } from '../sim/save';

/**
 * First run (nothing stored yet): reduced motion follows the system setting. The sim default
 * stays false so saves remain deterministic; this is a view-layer choice made once.
 */
const FIRST_RUN = ((): boolean => {
  try {
    return localStorage.getItem(SAVE_KEY) === null && localStorage.getItem(`${SAVE_KEY}.bak`) === null;
  } catch {
    return false;
  }
})();
let systemChecked = false;
function adoptSystemDefaults(): void {
  if (systemChecked) return;
  systemChecked = true;
  if (!FIRST_RUN) return;
  let reduce = false;
  try {
    reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    /* no matchMedia */
  }
  if (reduce && !loadSave().settings.reduceMotion)
    updateSave((sv) => {
      sv.settings.reduceMotion = true;
    });
}

type Applier = (s: Settings) => void;
const appliers = new Set<Applier>();

/** Register something that follows settings (e.g. the Ui's reduceMotion/leftHand flags). */
export function onSettings(fn: Applier): () => void {
  appliers.add(fn);
  adoptSystemDefaults();
  fn(loadSave().settings);
  return () => appliers.delete(fn);
}

export function applySettings(s?: Settings): void {
  adoptSystemDefaults();
  s ??= loadSave().settings;
  setMuted(!s.sound);
  setHapticsEnabled(s.haptics);
  document.documentElement.classList.toggle('nc-reduce-motion', s.reduceMotion);
  document.documentElement.classList.toggle('nc-left-hand', s.leftHand);
  for (const fn of appliers) fn(s);
}

export function changeSetting<K extends keyof Settings>(k: K, v: Settings[K]): void {
  const s = updateSave((sv) => {
    sv.settings[k] = v;
  });
  applySettings(s.settings);
  events.emit('settings:change', { key: k, value: v });
}

export const getSettings = (): Settings => loadSave().settings;
