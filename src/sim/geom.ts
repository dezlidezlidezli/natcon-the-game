/** Small pure geometry helpers for sims (stage coordinates). */

export interface Pt {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

export function inRect(p: Pt, r: Rect, pad = 0): boolean {
  return p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Area of overlap between two rects (0 if disjoint). */
export function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Distance from p to segment ab. */
export function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Distance from p to a polyline. */
export function distToPath(p: Pt, path: readonly Pt[]): number {
  if (path.length === 1) return dist(p, path[0] as Pt);
  let best = Infinity;
  for (let i = 0; i + 1 < path.length; i++) best = Math.min(best, distToSegment(p, path[i] as Pt, path[i + 1] as Pt));
  return best;
}

/** Points spaced evenly (step) along a polyline. */
export function resamplePath(path: readonly Pt[], step: number): Pt[] {
  const out: Pt[] = [];
  if (path.length === 0) return out;
  out.push({ ...(path[0] as Pt) });
  let carry = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i] as Pt;
    const b = path[i + 1] as Pt;
    const len = dist(a, b);
    let d = step - carry;
    while (d <= len) {
      const t = d / len;
      out.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
      d += step;
    }
    carry = len - (d - step);
  }
  return out;
}

/**
 * Trace-path scoring (for "trace a signature" and similar).
 * Returns coverage (share of target samples within `tolerance` of the trace), accuracy (share of
 * trace samples within tolerance of the target) and score = coverage * accuracy, all 0..1.
 */
export function traceScore(
  trace: readonly Pt[],
  target: readonly Pt[],
  tolerance: number,
): { coverage: number; accuracy: number; score: number } {
  if (trace.length < 2 || target.length < 2) return { coverage: 0, accuracy: 0, score: 0 };
  const t = resamplePath(target, Math.max(1, tolerance / 2));
  const tr = resamplePath(trace, Math.max(1, tolerance / 2));
  const covered = t.filter((p) => distToPath(p, tr) <= tolerance).length / t.length;
  const accurate = tr.filter((p) => distToPath(p, target) <= tolerance).length / tr.length;
  return { coverage: covered, accuracy: accurate, score: covered * accurate };
}
