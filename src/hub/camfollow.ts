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

export function texelSnap(x: number, z: number, qx: number, qz: number, out: Snapped = { x: 0, z: 0, sx: 0, sy: 0 }): Snapped {
  out.x = Math.round(x / qx) * qx;
  out.z = Math.round(z / qz) * qz;
  // camera right of the drawn one: the world shows further left; camera further south (+z,
  // backing away): the world shows higher up
  out.sx = -(x - out.x) / qx;
  out.sy = -(z - out.z) / qz;
  return out;
}
