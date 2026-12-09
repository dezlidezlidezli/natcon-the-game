/**
 * Play-test harness hooks, active only with `?step=1` (see clock.ts and tools/playtest/):
 *   window.__ncStep(ms)  advance game time by ms in 1/60 s frames, render the last; resolves to
 *                        { frames, t } (t = game ms since stepped mode began)
 *   window.__ncState()   small JSON: screen, minigame id, time left, score, result when shown
 * The minigame host registers a status provider (only in stepped mode).
 */
import { clock, installSteppedGlobals } from './clock';

export type PtScreen = 'loading' | 'title' | 'hub' | 'intro' | 'playing' | 'paused' | 'result';
export interface PtStatus {
  screen: PtScreen;
  minigame: string | null;
  phase?: string;
  timeLeft: number | null;
  score: number | null;
  status?: string;
  result?: { stars: number; grade: string; label: string; score: number; quip: string };
}

let provider: (() => PtStatus) | null = null;
let booted = false;

/** The minigame host: report status while a minigame runs (null when it exits). */
export function setPtProvider(p: (() => PtStatus) | null): void {
  provider = p;
}

/** Stepped mode: install the globals; `frame(now)` is the app loop body. */
export function installStepped(frame: (now: number) => void): void {
  clock.enableStepped(1000);
  installSteppedGlobals();
  const ch = new MessageChannel();
  const waiters: (() => void)[] = [];
  ch.port1.onmessage = () => waiters.shift()?.();
  // A macrotask (no 4 ms timer clamp): lets every pending promise continuation run between frames.
  const yieldTask = (): Promise<void> =>
    new Promise((r) => {
      waiters.push(r);
      ch.port2.postMessage(0);
    });
  let busy: Promise<unknown> = Promise.resolve();
  const w = window as unknown as Record<string, unknown>;
  w.__ncStep = (ms: number) => {
    const run = busy.then(async () => {
      const frames = await clock.advance(Number(ms) || 0, (now) => frame(now), yieldTask);
      await yieldTask();
      return { frames, t: Math.round(clock.elapsed * 1000) / 1000 };
    });
    busy = run.catch(() => {});
    return run;
  };
  // Redraw at the current game time (time does not move; the pacer runs no sim step at dt 0).
  w.__ncDraw = () => {
    busy = busy.then(() => frame(clock.now())).catch(() => {});
    return busy;
  };
  w.__ncState = ():PtStatus & { t: number } => ({ ...status(), t: Math.round(clock.elapsed * 1000) / 1000 });
  // One first frame at t0 (layout, the ready event); time does not move.
  requestAnimationFrame(() => {
    clock.drawing = true;
    frame(clock.now());
    booted = true;
  });
}

function status(): PtStatus {
  if (provider) return provider();
  const hub = (window as unknown as { __natconHub?: { state(): { mode?: string } } }).__natconHub;
  if (!booted || !hub) return { screen: 'loading', minigame: null, timeLeft: null, score: null };
  let mode: string | undefined;
  try {
    mode = hub.state().mode;
  } catch {
    /* ignore */
  }
  return { screen: mode === 'title' ? 'title' : 'hub', minigame: null, phase: mode, timeLeft: null, score: null };
}
