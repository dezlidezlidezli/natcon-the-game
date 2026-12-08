/**
 * The save store (localStorage), hardened per docs/IOS_LESSONS.md 2.8:
 * - every storage access is wrapped (private mode, disabled storage, quota);
 * - each write keeps the previous save as `<key>.bak`; on a quota error the .bak is dropped
 *   and the write retried;
 * - an unreadable save is quarantined to `<key>.broken` (never overwritten) and the .bak used;
 * - saves on visibility hidden and pagehide (call `installSaveTriggers()` once).
 * The format itself (versions, migrations, defaults) lives in src/sim/save.ts.
 */
import { SAVE_KEY, defaultSave, normalizeSave, serializeSave, type SaveData } from '../sim/save';

let save: SaveData | null = null;
let dirty = false;
let warned = false;
const listeners = new Set<(s: SaveData) => void>();
/** Set when nothing could be stored (quota/private mode); the UI may tell the player once. */
export let storageFailed = false;

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function set(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
function del(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function tryParse(text: string | null): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null; // null = present but unreadable
  }
}

function freshSeed(): number {
  try {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] as number;
  } catch {
    return (Date.now() ^ 0x5eed) >>> 0;
  }
}

/** Load (once) and return the save. Never throws. */
export function loadSave(): SaveData {
  if (save) return save;
  const main = tryParse(get(SAVE_KEY));
  if (main === null) {
    // Quarantine the unreadable save rather than overwriting it.
    const raw = get(SAVE_KEY);
    if (raw !== null) set(`${SAVE_KEY}.broken`, raw);
  }
  const source = main ?? tryParse(get(`${SAVE_KEY}.bak`));
  save = source ? normalizeSave(source, freshSeed()) : defaultSave(freshSeed());
  return save;
}

/** Mutate the save, then mark it for writing. Listeners are told after the change. */
export function updateSave(fn: (s: SaveData) => void): SaveData {
  const s = loadSave();
  fn(s);
  dirty = true;
  for (const l of [...listeners]) l(s);
  return s;
}

export function onSaveChange(fn: (s: SaveData) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Write now if anything changed. Returns false only if nothing could be stored. */
export function flushSave(force = false): boolean {
  if (!save || (!dirty && !force)) return true;
  const text = serializeSave(save);
  const prev = get(SAVE_KEY);
  if (prev !== null && tryParse(prev)) set(`${SAVE_KEY}.bak`, prev);
  let ok = set(SAVE_KEY, text);
  if (!ok) {
    del(`${SAVE_KEY}.bak`);
    del(`${SAVE_KEY}.broken`);
    ok = set(SAVE_KEY, text);
  }
  dirty = !ok;
  if (!ok && !warned) {
    warned = true;
    storageFailed = true;
    console.warn('[save] could not write the save (storage full or blocked)');
  }
  return ok;
}

/** Reset everything (keeps a `.reset-backup`). */
export function resetSave(): SaveData {
  const prev = get(SAVE_KEY);
  if (prev) set(`${SAVE_KEY}.reset-backup`, prev);
  save = defaultSave(freshSeed());
  dirty = true;
  flushSave();
  for (const l of [...listeners]) l(save);
  return save;
}

let installed = false;
/** Save on hidden / pagehide and every 10 s if dirty. Call once at boot. */
export function installSaveTriggers(): void {
  if (installed) return;
  installed = true;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushSave();
  });
  window.addEventListener('pagehide', () => flushSave());
  window.setInterval(() => flushSave(), 10_000);
}

/** For tests and the harness: replace the in-memory save. */
export function _setSaveForTests(s: SaveData | null): void {
  save = s;
}
