/**
 * Hub camera maths, pure (tests/camfollow.test.ts).
 *
 * follow(): dt-correct exponential smoothing (the same path at 30, 60 and 120 Hz).
 * texelSnap(): the camera the scene is rendered from is the follow position rounded to whole
 * low-res texels in the camera's screen plane (qx metres per texel across, qz along the ground
 * at the focus depth); the leftover fraction is returned as the picture shift in texels (x right,
 * y down) that LowResPipeline.setShift applies to the upscaled image in whole device pixels.
 * Rendered texels then never change from resampling (no shimmer), while the picture as shown
 * moves exactly with the follow position: smooth scrolling at device resolution.
 */
export function follow(cur: number, target: number, dt: number, rate: number): number {
  return cur + (target - cur) * (1 - Math.exp(-dt * rate));
}

export interface Snapped {
  /** Camera focus to render from (whole texels). */
  x: number;
  z: number;
  /** Picture shift in texels (|sx|, |sy| <= 0.5). */
  sx: number;
  sy: number;
}

/**
 * `hold` (texels, 0..0.4): hysteresis. The rendered camera keeps its previous lattice point (in
 * `out`) until the follow position is more than 0.5 + hold texels from it, so a camera resting on
 * a half-texel boundary (player pressing into a hedge, the follow easing in by micrometres) cannot
 * flip the whole rendered picture a texel and back every frame. |sx|, |sy| <= 0.5 + hold then.
 */
export function texelSnap(x: number, z: number, qx: number, qz: number, out: Snapped = { x: 0, z: 0, sx: 0, sy: 0 }, hold = 0): Snapped {
  const keep = (prev: number, v: number, q: number): number => {
    const k = Math.round(prev / q);
    // only a previous point on this lattice (the zoom may have changed the texel size)
    if (hold > 0 && Math.abs(prev / q - k) < 1e-6 && Math.abs(v / q - k) <= 0.5 + hold) return k * q;
    return Math.round(v / q) * q;
  };
  out.x = keep(out.x, x, qx);
  out.z = keep(out.z, z, qz);
  // camera right of the drawn one: the world shows further left; camera further south (+z,
  // backing away): the world shows higher up
  out.sx = -(x - out.x) / qx;
  out.sy = -(z - out.z) / qz;
  return out;
}

/** Stick deflection (0..1 of the ring) past which the player walks at full speed. */
export const STICK_FULL = 0.6;
/** Speed factor while inside a door pad's radius: small steps onto a pad are easy to stop. */
export const PAD_SLOW = 0.6;

/**
 * Analogue stick: 0 inside the dead zone, then speed proportional to deflection up to STICK_FULL
 * of the ring, full speed beyond (a play-tester overshot a door pad four times with an all-or-
 * nothing stick). Returns 0..1.
 */
export function stickSpeed(deflection: number, dead: number, full = STICK_FULL): number {
  if (!(deflection > dead)) return 0;
  return Math.min(1, (deflection - dead) / (full - dead));
}
