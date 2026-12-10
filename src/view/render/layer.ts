/**
 * A 2D pixel layer: a full-screen canvas whose backing store is exactly DW x DH device pixels,
 * fed by a low-res offscreen canvas on one of the frame's grids (world or ui). Draw into `ctx`
 * in game pixels; `present()` blits it with an exact integer scale (nearest neighbour). The
 * last partial column/row is clipped (bleed).
 */
import type { Frame, Grid } from '../frame';

export class PixelLayer {
  readonly canvas: HTMLCanvasElement;
  readonly off: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  private out: CanvasRenderingContext2D;
  grid: Grid;
  /** Something was drawn since the last clear (set by the wrapped ctx draw calls). */
  private touched = true;
  /** The visible canvas holds pixels (so an untouched frame must still clear it once). */
  private shown = true;

  constructor(canvas: HTMLCanvasElement, private which: 'world' | 'ui', frame: Frame) {
    this.canvas = canvas;
    this.off = document.createElement('canvas');
    this.ctx = this.off.getContext('2d') as CanvasRenderingContext2D;
    this.out = canvas.getContext('2d') as CanvasRenderingContext2D;
    this.grid = frame[which];
    // Track drawing so an empty layer (no tags this frame, say) skips its two full-screen
    // device-resolution passes (clear + upscale blit) instead of presenting transparency.
    const c = this.ctx as unknown as Record<string, unknown>;
    for (const k of ['fillRect', 'strokeRect', 'drawImage', 'fill', 'stroke', 'fillText', 'strokeText', 'putImageData']) {
      const f = c[k] as ((...a: unknown[]) => unknown) | undefined;
      if (typeof f !== 'function') continue;
      c[k] = (...a: unknown[]): unknown => {
        this.touched = true;
        return f.apply(this.ctx, a);
      };
    }
    this.resize(frame);
  }

  get W(): number {
    return this.grid.W;
  }
  get H(): number {
    return this.grid.H;
  }

  resize(frame: Frame): void {
    this.grid = frame[this.which];
    if (this.canvas.width !== frame.DW) this.canvas.width = frame.DW;
    if (this.canvas.height !== frame.DH) this.canvas.height = frame.DH;
    if (this.off.width !== this.grid.W) this.off.width = this.grid.W;
    if (this.off.height !== this.grid.H) this.off.height = this.grid.H;
    this.ctx.imageSmoothingEnabled = false;
    this.out.imageSmoothingEnabled = false;
    this.touched = this.shown = true;
  }

  clear(): void {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.touched) this.ctx.clearRect(0, 0, this.grid.W, this.grid.H);
    this.touched = false;
  }

  /** `shift`: move the image by whole device px (the world layer follows the 3D sub-texel scroll). */
  present(shift?: { x: number; y: number }): void {
    if (!this.touched) {
      if (this.shown) {
        this.out.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.shown = false;
      }
      return;
    }
    this.shown = true;
    const s = this.grid.s;
    this.out.imageSmoothingEnabled = false;
    this.out.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.out.drawImage(this.off, shift ? shift.x : 0, shift ? shift.y : 0, this.grid.W * s, this.grid.H * s);
  }
}
