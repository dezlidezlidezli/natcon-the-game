/**
 * Procedural WebAudio (K5). FIXED CONTRACT: import audio only from 'src/audio/index.ts'.
 *
 * iOS hardening (docs/IOS_LESSONS.md 2.5):
 * - the AudioContext is created lazily inside a user gesture, never at import (safe under Node);
 * - resume is attempted on every touch, on `statechange`, on `pageshow` and on visibility visible;
 * - a watchdog replaces a context that says "running" but whose clock has stopped for 2 s;
 * - suspended while the page is hidden; `navigator.audioSession.type = 'ambient'` where offered (never 'playback').
 *
 * Standard cues: tap, good, bad, tick, score, win, lose, gavel, pickup, crowd, beat, whoosh.
 * Minigames may add at most three custom cues with `tone()` / `noise()` (see the guide).
 */

export type CueName = 'tap' | 'good' | 'bad' | 'tick' | 'score' | 'win' | 'lose' | 'gavel' | 'pickup' | 'crowd' | 'beat' | 'whoosh';

export const CUES: readonly CueName[] = ['tap', 'good', 'bad', 'tick', 'score', 'win', 'lose', 'gavel', 'pickup', 'crowd', 'beat', 'whoosh'];

export const isCue = (name: string): name is CueName => (CUES as readonly string[]).includes(name);

export interface ToneOptions {
  /** Start frequency (Hz). */
  freq: number;
  /** Optional end frequency for a slide. */
  to?: number;
  /** Seconds. */
  dur: number;
  type?: OscillatorType;
  /** 0..1 (default .25). */
  gain?: number;
  /** Delay from now in seconds. */
  at?: number;
}

export interface NoiseOptions {
  dur: number;
  gain?: number;
  /** Band-pass centre (Hz). */
  freq?: number;
  q?: number;
  at?: number;
}

type AnyCtx = AudioContext;

let ctx: AnyCtx | null = null;
let master: GainNode | null = null;
let muted = false;
let broken = false;
let noiseBuf: AudioBuffer | null = null;
let lastClock = -1;
let lastClockAt = 0;
let installed = false;

function makeContext(): AnyCtx | null {
  try {
    const C = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as typeof AudioContext | undefined;
    if (!C) return null;
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) {
      try {
        // 'ambient': obeys the silent switch, mixes with the player's own music and never shows
        // as Now Playing in the Dynamic Island or on the lock screen (owner device report).
        session.type = 'ambient';
      } catch {
        /* ignore */
      }
    }
    const c = new C({ latencyHint: 'interactive' });
    const g = c.createGain();
    g.gain.value = muted ? 0 : 0.8;
    g.connect(c.destination);
    master = g;
    noiseBuf = null;
    c.addEventListener('statechange', () => {
      if (c.state !== 'running' && c.state !== 'closed' && !document.hidden) void c.resume().catch(() => {});
    });
    return c;
  } catch {
    return null;
  }
}

function nudge(c: AnyCtx): void {
  try {
    const b = c.createBuffer(1, 1, 22050);
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(c.destination);
    s.start(0);
  } catch {
    /* ignore */
  }
}

/** Call from inside any user gesture: creates, resumes or replaces the context. */
export function unlock(): void {
  if (broken && ctx) {
    try {
      void ctx.close();
    } catch {
      /* ignore */
    }
    ctx = null;
    broken = false;
  }
  if (!ctx) ctx = makeContext();
  if (!ctx) return;
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  nudge(ctx);
}

function watchdog(): void {
  if (!ctx || ctx.state !== 'running' || document.hidden) {
    lastClock = -1;
    return;
  }
  const now = performance.now();
  if (ctx.currentTime !== lastClock) {
    lastClock = ctx.currentTime;
    lastClockAt = now;
  } else if (lastClock >= 0 && now - lastClockAt > 2000) {
    broken = true; // the next gesture rebuilds it
  }
}

/** Install gesture and lifecycle hooks once at boot. */
export function initAudio(opts: { muted?: boolean } = {}): void {
  muted = opts.muted ?? muted;
  if (installed) return;
  installed = true;
  const g = (): void => unlock();
  for (const ev of ['pointerdown', 'touchend', 'keydown', 'click'] as const) window.addEventListener(ev, g, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend().catch(() => {});
    else void ctx.resume().catch(() => {});
  });
  window.addEventListener('pageshow', () => {
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {});
  });
  window.setInterval(watchdog, 250);
}

export function setMuted(m: boolean): void {
  muted = m;
  if (master && ctx) master.gain.setValueAtTime(m ? 0 : 0.8, ctx.currentTime);
}

export const isMuted = (): boolean => muted;

function ready(): AnyCtx | null {
  if (muted || !ctx || !master || ctx.state !== 'running') return null;
  return ctx;
}

/** A simple enveloped oscillator note. No-op when muted or locked. */
export function tone(o: ToneOptions): void {
  const c = ready();
  if (!c || !master) return;
  const t0 = c.currentTime + (o.at ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? 'square';
  osc.frequency.setValueAtTime(o.freq, t0);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + o.dur);
  const peak = (o.gain ?? 0.25) * 0.5;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + o.dur + 0.02);
}

/** A band-passed noise burst (paper, crowd, gavel thump). */
export function noise(o: NoiseOptions): void {
  const c = ready();
  if (!c || !master) return;
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < d.length; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      d[i] = (s / 0x3fffffff - 1) * 0.8;
    }
  }
  const t0 = c.currentTime + (o.at ?? 0);
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = o.freq ?? 1200;
  f.Q.value = o.q ?? 1;
  const g = c.createGain();
  const peak = (o.gain ?? 0.3) * 0.6;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  src.connect(f);
  f.connect(g);
  g.connect(master);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + o.dur + 0.02);
}

/** Play a standard cue. */
export function play(cue: CueName): void {
  switch (cue) {
    case 'tap':
      tone({ freq: 880, dur: 0.05, gain: 0.15 });
      break;
    case 'good':
      tone({ freq: 660, dur: 0.08, gain: 0.2 });
      tone({ freq: 990, dur: 0.12, gain: 0.2, at: 0.07 });
      break;
    case 'bad':
      tone({ freq: 220, to: 150, dur: 0.22, type: 'sawtooth', gain: 0.18 });
      break;
    case 'tick':
      tone({ freq: 1500, dur: 0.025, gain: 0.08, type: 'triangle' });
      break;
    case 'score':
      tone({ freq: 1200, dur: 0.05, gain: 0.12 });
      tone({ freq: 1600, dur: 0.06, gain: 0.12, at: 0.05 });
      break;
    case 'win':
      [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: 0.16, gain: 0.2, at: i * 0.09 }));
      break;
    case 'lose':
      [392, 330, 262].forEach((f, i) => tone({ freq: f, dur: 0.22, gain: 0.18, type: 'triangle', at: i * 0.14 }));
      break;
    case 'gavel':
      noise({ dur: 0.08, freq: 400, q: 2, gain: 0.5 });
      tone({ freq: 140, to: 80, dur: 0.12, type: 'sine', gain: 0.5 });
      break;
    case 'pickup':
      tone({ freq: 784, dur: 0.06, gain: 0.15 });
      tone({ freq: 1175, dur: 0.1, gain: 0.15, at: 0.06 });
      break;
    case 'crowd':
      noise({ dur: 0.9, freq: 700, q: 0.6, gain: 0.25 });
      break;
    case 'beat':
      tone({ freq: 110, to: 60, dur: 0.12, type: 'sine', gain: 0.4 });
      break;
    case 'whoosh':
      noise({ dur: 0.25, freq: 2400, q: 0.8, gain: 0.2 });
      break;
  }
}

export const audio = { initAudio, unlock, play, tone, noise, setMuted, isMuted, isCue, CUES };
export default audio;
