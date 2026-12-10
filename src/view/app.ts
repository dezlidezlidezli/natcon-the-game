/**
 * The app shell: the full-screen layers, the frame, the shared 3D pipeline, the UI kit and the
 * single rAF loop. Exactly one AppScene (the hub, a minigame, ...) is active at a time.
 *
 * Layers (bottom to top), all `position:absolute; inset:0; width:100%; height:100%`:
 *   #nc-gl    WebGL, world grid (3D scene)
 *   #nc-tags  2D, world grid (name tags, bubbles, the you-arrow)
 *   #nc-ui    2D, UI grid (minigame stage, HUD, cards, toasts, stick)
 *   #nc-hit   DOM: transparent kit buttons ([data-ui]) and any text inputs
 */
import { flushSave } from './store';
import { getFrame, initFrame, onFrameChange, type Frame } from './frame';
import { LowResPipeline } from './render/pipeline';
import { PixelLayer } from './render/layer';
import { Ui } from './kit/ui';
import { onSettings } from './settings';
import { steppedRequested } from './clock';
import { installStepped } from './playtest';

export interface AppScene {
  /** Draw this frame (and step any sim). `now` in ms (rAF timestamp). */
  tick(now: number): void;
  /** True if the scene renders 3D through app.pipeline this frame. */
  readonly usesGl: boolean;
  /** Page hidden / shown. */
  pause?(): void;
  resume?(): void;
  /** The WebGL context came back: rebuild GPU resources. */
  contextRestored?(): void;
  dispose(): void;
}

export class App {
  readonly root: HTMLElement;
  readonly glCanvas: HTMLCanvasElement;
  readonly pipeline: LowResPipeline;
  readonly tags: PixelLayer;
  readonly uiLayer: PixelLayer;
  readonly hitRoot: HTMLElement;
  readonly ui: Ui;
  private scene: AppScene | null = null;
  private lostSince = 0;
  private running = false;
  frame: Frame;

  constructor(root: HTMLElement) {
    this.root = root;
    root.classList.add('nc-app');
    const mk = (id: string): HTMLCanvasElement => {
      const c = document.createElement('canvas');
      c.id = id;
      c.className = 'nc-layer';
      root.appendChild(c);
      return c;
    };
    this.glCanvas = mk('nc-gl');
    const tagsCanvas = mk('nc-tags');
    const uiCanvas = mk('nc-ui');
    this.hitRoot = document.createElement('div');
    this.hitRoot.id = 'nc-hit';
    root.appendChild(this.hitRoot);
    this.frame = initFrame(root);
    this.pipeline = new LowResPipeline({ canvas: this.glCanvas, frame: this.frame });
    this.tags = new PixelLayer(tagsCanvas, 'world', this.frame);
    this.uiLayer = new PixelLayer(uiCanvas, 'ui', this.frame);
    this.ui = new Ui(this.uiLayer, this.hitRoot);
    onSettings((s) => {
      this.ui.reduceMotion = s.reduceMotion;
      this.ui.leftHand = s.leftHand;
    });
    onFrameChange((f) => {
      this.frame = f;
      this.pipeline.resize(f);
      this.tags.resize(f);
      this.uiLayer.resize(f);
    });
    this.glCanvas.addEventListener('webglcontextrestored', () => this.scene?.contextRestored?.());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.scene?.pause?.();
      else this.scene?.resume?.();
    });
    window.addEventListener('pageshow', () => this.scene?.resume?.());
  }

  setScene(s: AppScene | null): void {
    this.scene?.dispose();
    this.ui.clearOverlays();
    this.ui.setExtraHits([]);
    this.scene = s;
  }

  get current(): AppScene | null {
    return this.scene;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    let first = true;
    const frame = (now: number): void => {
      // Nothing to draw while hidden; on 90/120 Hz screens draw at most ~60 fps (every frame
      // costs battery and the look is a 60 fps one).
      if (document.hidden && !first) return;
      const t0 = performance.now();
      this.pipeline.frameBegin(now);
      this.frame = getFrame();
      // WebGL loss: if not restored within 6 visible seconds, save and reload.
      if (this.pipeline.lost && !document.hidden) {
        this.lostSince ||= now;
        if (now - this.lostSince > 6000) {
          flushSave(true);
          location.reload();
        }
      } else this.lostSince = 0;
      this.tags.clear();
      this.uiLayer.clear();
      const sc = this.scene;
      this.glCanvas.style.visibility = sc?.usesGl ? 'visible' : 'hidden';
      try {
        sc?.tick(now);
      } catch (err) {
        console.error('[app] scene tick failed', err);
      }
      this.ui.render(now / 1000);
      this.tags.present(this.pipeline.shiftPx);
      this.uiLayer.present();
      this.pipeline.frameEnd(performance.now() - t0);
      if (first) {
        first = false;
        document.documentElement.dataset.ready = '1';
        window.dispatchEvent(new Event('nc-ready'));
      }
    };
    // `?step=1` (play-test harness): no rAF loop; game time moves only through window.__ncStep.
    if (steppedRequested()) {
      // tests/e2e/smooth.cjs: one drawn frame at an arbitrary timestamp (simulates 30/120 Hz
      // refresh without touching the stepped game clock's own 1/60 s frames).
      (window as unknown as { __ncFrameAt?: (now: number) => void }).__ncFrameAt = (now: number) => frame(now);
      return installStepped(frame);
    }
    const loop = (now: number): void => {
      requestAnimationFrame(loop);
      frame(now);
    };
    requestAnimationFrame(loop);
  }
}
