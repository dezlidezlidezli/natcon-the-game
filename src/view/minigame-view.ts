/**
 * THE MINIGAME CONTRACT (view half). See docs/MINIGAME_GUIDE.md.
 *
 * A minigame folder exports (index.ts, default export) a MinigameDef: its meta, its pure sim and
 * a `createView(host)` factory. The host owns the loop, the HUD, the tutorial card, the
 * countdown, pause, the result card, saving and the meta hooks; the view only turns gestures
 * into sim inputs and paints state.
 */
import type * as THREE from 'three';
import type { FactionId } from '../sim/ids';
import type { MinigameMeta, MinigameSim } from '../sim/minigame';
import type { Look, Settings } from '../sim/save';
import type { Frame } from './frame';
import type { GestureEvent, StickState } from './kit/input';
import type { LowResPipeline } from './render/pipeline';
import type * as draw from './kit/draw';
import type { CueName } from '../audio/index';

export interface ViewKit {
  /** Pixel painters (panel, button face, chip, meter, sprite, drawSprite, dottedPath, line, text...). */
  draw: typeof draw;
  /** Short non-modal message under the HUD. */
  toast(text: string, tone?: 'info' | 'good' | 'bad'): void;
  /** Floating stepped popup text at a stage point (e.g. "+20", "$5?"). */
  popup(x: number, y: number, text: string, tone?: 'good' | 'bad' | 'info'): void;
  /** Screen shake (skipped with reduce motion) paired with a haptic. 1 = small, 3 = big. */
  shake(strength?: number): void;
  /** Play a standard cue. */
  cue(name: CueName): void;
  haptic(kind?: 'light' | 'medium' | 'heavy'): void;
}

export interface GlHost {
  /** The shared low-res pipeline (outlines, stepped light, exact upscale). */
  pipeline: LowResPipeline;
  /** Render a scene through the pipeline this frame. */
  render(scene: THREE.Scene, camera: THREE.Camera): void;
}

export interface ViewHost {
  readonly meta: MinigameMeta;
  readonly seed: number;
  readonly faction: FactionId;
  readonly look: Look;
  /** Player name or '' (optional in set-up). */
  readonly name: string;
  readonly settings: Readonly<Settings>;
  /** Current frame geometry (changes on resize; re-read it every render). */
  frame(): Frame;
  /**
   * The stage context: a UI-grid 2D context already translated so (0,0) is the stage's
   * top-left (STAGE_W x STAGE_H game px). It has been cleared to the backdrop before
   * `render`; paint margins outside the stage too if you like (negative coords are fine).
   */
  readonly ctx: CanvasRenderingContext2D;
  /** The 3D layer (behind the stage). Only valid when the def sets `options.gl`. */
  gl(): GlHost;
  /** Virtual stick state (only when the def sets `options.stick`), for drawing your own hint. */
  readonly stick: StickState;
  readonly kit: ViewKit;
}

export interface MinigameView<S, I> {
  /** Turn one gesture (stage coordinates) into zero or more sim inputs. `state` is for hit-tests only. */
  input(e: GestureEvent, state: Readonly<S>): I | readonly I[] | null | undefined;
  /** Paint the state. `alpha` (0..1) interpolates between sim steps; `t` is wall time in seconds. */
  render(state: Readonly<S>, alpha: number, t: number): void;
  /** Effects the sim reported this step (ctx.fx); standard cue names already played a sound. */
  fx?(name: string, data: Readonly<Record<string, number | string | boolean>> | undefined, state: Readonly<S>): void;
  /** Free everything (GPU resources included). The view may be rebuilt from state at any time. */
  dispose(): void;
}

export interface MinigameDef<S = any, I = any> {
  meta: MinigameMeta;
  sim: MinigameSim<S, I>;
  createView(host: ViewHost): MinigameView<S, I>;
  options?: {
    /** Use the 3D layer behind the stage. */
    gl?: boolean;
    /** Enable the floating virtual stick (emits 'stick' gestures; drawn by the host). */
    stick?: boolean;
    /** Backdrop colour painted over the whole screen before render (default: PAL.ui.chip). */
    backdrop?: string;
  };
}

/** Identity helper so a folder's index.ts gets full type checking. */
export function defineMinigame<S, I>(def: MinigameDef<S, I>): MinigameDef<S, I> {
  return def;
}
