/**
 * Custom chants from the external "Chant Tapper" page. Pure and deterministic; never throws.
 *
 * Code: "NCC1." + base64url (no padding) of UTF-8 JSON
 *   {"v":1,"t":"Point of or-der!","c":["Point","of","or-","-der!"],"s":[0,2,3,4],"b":110}
 *   c: one bubble per tap (1..8), s: strictly increasing half-beat offsets from the first note
 *   (same length as c, first 0, gaps 1..8), b: bpm 70..170 (kept for reference; the round plays
 *   the chart's own tempo so it stays fair).
 *
 * The text is user-typed and only ever shown to that user, on their own device.
 */

export const CUSTOM_PREFIX = 'NCC1.';
export const MAX_CODE = 4000;
export const MAX_TEXT = 40;
export const MAX_CHUNK = 12;
export const MAX_NOTES = 8;
/** Half-beats in one bar (4 beats) and in two. */
const ONE_BAR = 8;
const TWO_BARS = 16;

export interface CustomChant {
  text: string;
  chunks: string[];
  /** Half-beat offsets from the first note. */
  steps: number[];
  bpm: number;
}

/** Control, zero-width and bidi-override characters. */
// eslint-disable-next-line no-control-regex
const CTRL = /[\u0000-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;

/** Strip control characters, trim, clamp to `max` code points. */
export function cleanText(s: string, max: number): string {
  return [...s.replace(CTRL, '').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function b64urlDecode(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  const out: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const ch of s) {
    acc = (acc << 6) | B64.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 0xff);
    }
  }
  return new Uint8Array(out);
}

function b64urlEncode(bytes: Uint8Array): string {
  let out = '';
  let acc = 0;
  let bits = 0;
  for (const b of bytes) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      out += B64[(acc >> bits) & 63];
    }
  }
  if (bits > 0) out += B64[(acc << (6 - bits)) & 63];
  return out;
}

/** Parse and validate a code. Returns null for anything malformed. Never throws. */
export function parseCustomChant(code: unknown): CustomChant | null {
  try {
    if (typeof code !== 'string') return null;
    const raw = code.trim();
    if (raw.length > MAX_CODE || !raw.startsWith(CUSTOM_PREFIX)) return null;
    const bytes = b64urlDecode(raw.slice(CUSTOM_PREFIX.length));
    if (!bytes || bytes.length === 0) return null;
    const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const o: unknown = JSON.parse(json);
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const { v, t, c, s, b } = o as Record<string, unknown>;
    if (v !== 1 || typeof t !== 'string' || !Array.isArray(c) || !Array.isArray(s)) return null;
    if (c.length < 1 || c.length > MAX_NOTES || s.length !== c.length) return null;
    if (typeof b !== 'number' || !Number.isFinite(b) || b < 70 || b > 170) return null;
    const chunks: string[] = [];
    for (const x of c) {
      if (typeof x !== 'string') return null;
      const cl = cleanText(x, MAX_CHUNK);
      if (!cl) return null;
      chunks.push(cl);
    }
    const steps: number[] = [];
    for (let i = 0; i < s.length; i++) {
      const x = s[i];
      if (typeof x !== 'number' || !Number.isInteger(x)) return null;
      if (i === 0 ? x !== 0 : x - (steps[i - 1] as number) < 1 || x - (steps[i - 1] as number) > 8) return null;
      steps.push(x);
    }
    const text = cleanText(t, MAX_TEXT);
    if (!text) return null;
    return { text, chunks, steps, bpm: Math.round(b) };
  } catch {
    return null;
  }
}

/** Build a code (for tests and tools). */
export function encodeCustomChant(o: { t: string; c: readonly string[]; s: readonly number[]; b: number; v?: number }): string {
  const json = JSON.stringify({ v: o.v ?? 1, t: o.t, c: o.c, s: o.s, b: o.b });
  return CUSTOM_PREFIX + b64urlEncode(new TextEncoder().encode(json));
}

/**
 * Fit a rhythm to the chart: one bar if it spans under 8 half-beats, otherwise two; anything
 * longer is squeezed into two bars keeping the order and at least a half-beat between notes.
 */
export function fitSteps(steps: readonly number[]): { offsets: number[]; bars: 1 | 2 } {
  const last = steps[steps.length - 1] ?? 0;
  if (last < ONE_BAR) return { offsets: [...steps], bars: 1 };
  if (last < TWO_BARS) return { offsets: [...steps], bars: 2 };
  const k = (TWO_BARS - 1) / last;
  const offsets: number[] = [];
  steps.forEach((x, i) => {
    const prev = i ? (offsets[i - 1] as number) : -1;
    offsets.push(Math.max(prev + 1, Math.round(x * k)));
  });
  // keep the tail inside two bars (at most 8 notes, so there is room)
  for (let i = offsets.length - 1; i >= 0; i--) {
    const cap = TWO_BARS - 1 - (offsets.length - 1 - i);
    if ((offsets[i] as number) > cap) offsets[i] = cap;
  }
  return { offsets, bars: 2 };
}

// ------------------------------------------------------------------ the round's custom chant

let current: CustomChant | null = null;

/** Set by the view layer (from local storage) before a round starts; read by the sim's init. */
export function setCustomChant(c: CustomChant | null): void {
  current = c ? { text: c.text, chunks: [...c.chunks], steps: [...c.steps], bpm: c.bpm } : null;
}

export function getCustomChant(): CustomChant | null {
  return current;
}
