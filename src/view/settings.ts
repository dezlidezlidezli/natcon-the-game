/** Apply and change settings (persisted in the save). */
import { events } from '../sim/events';
import type { Settings } from '../sim/save';
import { setMuted } from '../audio/index';
import { setHapticsEnabled } from './kit/haptics';
import { loadSave, updateSave } from './store';

type Applier = (s: Settings) => void;
const appliers = new Set<Applier>();

/** Register something that follows settings (e.g. the Ui's reduceMotion/leftHand flags). */
export function onSettings(fn: Applier): () => void {
  appliers.add(fn);
  fn(loadSave().settings);
  return () => appliers.delete(fn);
}

export function applySettings(s: Settings = loadSave().settings): void {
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
