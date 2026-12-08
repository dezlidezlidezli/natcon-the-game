// Tiny storage helpers. localStorage can throw (private mode, quota, disabled); never let it break boot.

export const PWA_KEY_PREFIX = 'natcon.pwa.';

export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as T) };
  } catch {
    return fallback;
  }
}

export function writeJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function sessionFlag(key: string, set?: boolean): boolean {
  try {
    if (set) sessionStorage.setItem(key, '1');
    return sessionStorage.getItem(key) === '1';
  } catch {
    return !!set;
  }
}

/** Install-promotion bookkeeping (docs/PWA_ONBOARDING.md §2). */
export interface InstallState {
  v: 1;
  completions: number;
  asks: number;
  dismissCount: number;
  lastDismissAt: number;
  neverAsk: boolean;
  installed: boolean;
  persist?: boolean;
  importOffered?: boolean;
}

const INSTALL_KEY = PWA_KEY_PREFIX + 'install.v1';
const DEFAULT_STATE: InstallState = {
  v: 1,
  completions: 0,
  asks: 0,
  dismissCount: 0,
  lastDismissAt: 0,
  neverAsk: false,
  installed: false,
};

export function loadInstallState(): InstallState {
  return readJSON(INSTALL_KEY, DEFAULT_STATE);
}

export function saveInstallState(s: InstallState): void {
  writeJSON(INSTALL_KEY, s);
}

const DAY = 24 * 60 * 60 * 1000;
/** Wait after the 1st, 2nd and 3rd "Not now". */
export const REASK_DAYS = [7, 14, 30];
export const MAX_ASKS = 3;

/** Pure re-ask rule so it can be unit tested. */
export function canAskAgain(s: InstallState, now: number): boolean {
  if (s.installed || s.neverAsk) return false;
  if (s.asks >= MAX_ASKS) return false;
  if (s.dismissCount === 0) return true;
  const wait = REASK_DAYS[Math.min(s.dismissCount, REASK_DAYS.length) - 1] * DAY;
  return now - s.lastDismissAt >= wait;
}
