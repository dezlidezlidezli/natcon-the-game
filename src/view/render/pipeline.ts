/**
 * Low-res render pipeline (ported from concepts/retro/engine/pipeline.js):
 *  1. colour pass into a W x H target on the WORLD grid;
 *  2. mask pass (object id, view depth, outline priority) into a float target, same size;
 *  3. outline pass: a 1-px ink line around characters and props (prio >= .5) and a 1-px darker
 *     seam between ground materials (prio < .5), e.g. path / grass / bank / water;
 *  4. the post pass draws into the canvas (backing store exactly DW x DH device px) at an exact
 *     integer scale s, top-left aligned; the partial last column/row is clipped (bleed).
 *
 * Tag meshes for outlines with `LowResPipeline.mark(object, id, prio)`. Untagged opaque meshes
 * are id 0 (no outline against each other). Transparent meshes, sprites and objects with
 * `userData.noMask = true` are skipped in the mask pass.
 */
import * as THREE from 'three';
import { INK } from './palette';
import { snapGlsl, snapUniform } from './materials';

/** Slots of `LowResPipeline.maskClip` (the hub's FADE_SLOTS must equal it). */
export const MASK_CLIP_SLOTS = 6;
import type { Frame, Grid } from '../frame';
import { clock } from '../clock';

THREE.ColorManagement.enabled = false; // palette colours are used exactly as authored

export interface MaskTag {
  id: number;
  prio: number;
}

/** Outline priorities. */
export const OUTLINE = {
  /** Characters: full ink outline. */
  character: 1,
  /** Props (benches, boards, bridges, markers): ink outline. */
  prop: 0.7,
  /** Trees: ink outline. */
  tree: 0.6,
  /** Ground materials: soft darker seam where they meet (water > bank > path > apron). */
  water: 0.3,
  bank: 0.2,
  apron: 0.12,
  path: 0.1,
} as const;

/** Dev-only sampling hook (window.__ncPerf, used by tests/e2e/perf.cjs). */
let perfHook: ((p: LowResPipeline, jsMs: number) => void) | null = null;
function installPerfHook(p: LowResPipeline): void {
  const N = 600;
  const ms = new Float32Array(N);
  const calls = new Float32Array(N);
  const tris = new Float32Array(N);
  let n = 0;
  perfHook = (pl, jsMs) => {
    const i = n++ % N;
    ms[i] = jsMs;
    calls[i] = pl.perf.frameCalls;
    tris[i] = pl.perf.frameTris;
  };
  const stat = (a: Float32Array, k: number): { avg: number; p95: number; max: number } => {
    const v = Array.from(a.subarray(0, k)).sort((x, y) => x - y);
    const avg = v.reduce((s, x) => s + x, 0) / Math.max(1, k);
    return { avg, p95: v[Math.floor(k * 0.95)] ?? 0, max: v[k - 1] ?? 0 };
  };
  (window as unknown as { __ncPerf?: unknown }).__ncPerf = {
    reset: () => {
      n = 0;
    },
    snapshot: () => {
      const k = Math.min(n, N);
      const mem = p.renderer.info.memory;
      return {
        frames: k,
        ms: stat(ms, k),
        calls: stat(calls, k),
        tris: stat(tris, k),
        programs: p.renderer.info.programs?.length ?? 0,
        textures: mem.textures,
        geometries: mem.geometries,
        level: p.quality,
        res: [p.renderW, p.renderH],
      };
    },
    setQuality: (lv: number) => p.setQuality(lv, true),
  };
}

export class LowResPipeline {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  grid: Grid = { s: 1, W: 4, H: 4, css: 1, safe: { top: 0, right: 0, bottom: 0, left: 0 } };
  private DW = 4;
  private DH = 4;
  /**
   * Adaptive quality (the governor): 0 renders at the world grid; 1 renders one integer scale
   * coarser; 2 also renders the outline mask at half that size. `grid`, `W`, `H` and `project()`
   * always stay on the frame's world grid (name tags line up with it), only the internal render
   * target shrinks.
   */
  quality = 0;
  /** Internal render size and its integer scale to device pixels. */
  renderW = 4;
  renderH = 4;
  private rs = 1;
  /**
   * Sub-texel scroll. A scene whose camera moves in whole texels (the hub: no shimmer) passes the
   * camera's leftover fraction here every frame; the colour target is then rendered one texel
   * larger on every side and the upscaled image is moved by that fraction in whole device pixels,
   * so the world scrolls smoothly at device resolution while every texel stays crisp. Cleared at
   * each frameBegin: scenes that never call setShift (the minigames) render exactly as before.
   */
  private shiftOn = false;
  private margin = 0;
  /** This frame's image shift in whole device px (x right, y down). */
  readonly shiftPx = { x: 0, y: 0 };
  private projSave = new THREE.Matrix4();
  private projScale = new THREE.Matrix4();
  /** The governor runs only when true (off under SwiftShader, where timings are meaningless). */
  autoQuality = false;
  private gov = { last: 0, ema: 16.7, js: 4, slow: 0, fast: 0, steppedUp: false };
  /** True while the WebGL context is lost (the host decides whether to rebuild or reload). */
  lost = false;
  private rtColor: THREE.WebGLRenderTarget;
  private rtMask: THREE.WebGLRenderTarget;
  private maskMats = new Map<string, THREE.ShaderMaterial>();
  private post: THREE.ShaderMaterial;
  private postScene = new THREE.Scene();
  private postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** Turn the outline pass off (saves the mask render) for very simple scenes. */
  outlines = true;
  /**
   * Moving things drawn without the vertex snap (direct children of the scene: the hub's player
   * and walking NPCs), in a second pass over the same depth. With the sub-texel scroll the world
   * glides by device pixels while a snapped body could only move by whole texels in the render
   * target: against the world it went -1, -1, +3 device px over and over (an edge shimmer, the
   * flicker guard's hub-walk failures). Unsnapped, it moves on screen with the camera.
   */
  noSnap: THREE.Object3D[] = [];
  /**
   * World-space boxes whose contents leave the outline mask while see-through (the hub's
   * occluder fade, bake.ts FadeBoxes: x0, z0, x1, z1 / top / opacity per slot). A faded tree kept
   * its solid ink rim and read as a thick dark blob. Point `.value` at the live arrays.
   */
  readonly maskClip = {
    boxes: { value: Array.from({ length: MASK_CLIP_SLOTS }, () => new THREE.Vector4(1, 1, -1, -1)) },
    tops: { value: new Array<number>(MASK_CLIP_SLOTS).fill(-1) },
    alphas: { value: new Array<number>(MASK_CLIP_SLOTS).fill(1) },
  };
  /** Per-frame counters (draw calls / triangles of every render() this frame, JS ms of the frame). */
  readonly perf = { calls: 0, tris: 0, frameCalls: 0, frameTris: 0, jsMs: 0, frames: 0 };

  constructor(opts: { canvas: HTMLCanvasElement; frame: Frame }) {
    this.canvas = opts.canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(1);
    const opt = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
    this.rtColor = new THREE.WebGLRenderTarget(4, 4, opt);
    // Float colour targets need EXT_color_buffer_float (missing on some phones): fall back to half
    // float (ids stay exact up to 2048) rather than an incomplete framebuffer and no outlines.
    const floatOk = this.renderer.capabilities.isWebGL2 && this.renderer.extensions.has('EXT_color_buffer_float');
    this.rtMask = new THREE.WebGLRenderTarget(4, 4, { ...opt, type: floatOk ? THREE.FloatType : THREE.HalfFloatType });
    this.post = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: this.rtColor.texture },
        tMask: { value: this.rtMask.texture },
        texel: { value: new THREE.Vector2() },
        ink: { value: new THREE.Color(parseInt(INK.slice(1), 16)) },
        outlines: { value: 1 },
        fogRange: { value: new THREE.Vector2(1e6, 2e6) },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        uniform sampler2D tColor, tMask; uniform vec2 texel; uniform vec3 ink; uniform float outlines; uniform vec2 fogRange; varying vec2 vUv;
        const float EPS = 0.0015; // 0.3 m in depth/200 units
        void main(){
          vec3 c = texture2D(tColor, vUv).rgb;
          if (outlines > .5) {
            vec4 m = texture2D(tMask, vUv); if (m.a < .5) m.g = 1e3;
            float k = 0.; float zn = m.g;
            vec2 o[4]; o[0]=vec2(1.,0.); o[1]=vec2(-1.,0.); o[2]=vec2(0.,1.); o[3]=vec2(0.,-1.);
            for (int i=0;i<4;i++){
              vec4 n = texture2D(tMask, vUv + o[i]*texel); if (n.a < .5) n.g = 1e3;
              if (abs(n.r - m.r) > .5) {
                float dz = m.g - n.g;
                bool front = dz > EPS || (abs(dz) <= EPS && n.b > m.b);
                if (front && max(n.b, m.b) > 0.) { if (n.b >= .5) k = 2.; else k = max(k, 1.); zn = min(zn, n.g); }
              }
            }
            // Lines fade with the scene fog, so fogged-out buildings do not leave ink ghosts in the sky.
            float vis = 1. - smoothstep(fogRange.x, fogRange.y, min(zn, m.g) * 200.);
            if (k > 1.5) c = mix(c, ink, vis); else if (k > .5) c *= mix(1., .62, vis);
          }
          gl_FragColor = vec4(c, 1.);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post));
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
    });
    this.resize(opts.frame);
    // `?quality=0|1|2` pins a level; the governor is off under SwiftShader (headless tests), where
    // frame times say nothing about a phone.
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('quality') : null;
    // Off by default: Low Power Mode halves the frame rate, which wrongly tripped the step-down
    // and made the game coarser. Only `?quality=auto` turns the governor on.
    if (q === 'auto') this.autoQuality = true;
    else if (q !== null) this.setQuality(Number(q) || 0, true);
    else if (q !== 'auto') {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const name = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      if (/swiftshader|llvmpipe|software/i.test(name)) this.autoQuality = false;
    }
    if (import.meta.env.DEV) installPerfHook(this);
  }

  get W(): number {
    return this.grid.W;
  }
  get H(): number {
    return this.grid.H;
  }

  /** Follow the frame (call from onFrameChange). Cheap when nothing changed. */
  resize(frame: Frame): void {
    const g = frame.world;
    const same = g.W === this.grid.W && g.H === this.grid.H && g.s === this.grid.s && frame.DW === this.DW && frame.DH === this.DH;
    this.grid = g;
    if (same) return;
    this.DW = frame.DW;
    this.DH = frame.DH;
    this.renderer.setSize(frame.DW, frame.DH, false); // backing store only; CSS stays 100%
    this.applySize();
  }

  private applySize(): void {
    const g = this.grid;
    const rs = g.s + (this.quality >= 1 ? 1 : 0);
    this.rs = rs;
    this.renderW = Math.ceil(this.DW / rs);
    this.renderH = Math.ceil(this.DH / rs);
    const M = this.margin;
    const tw = this.renderW + 2 * M;
    const th = this.renderH + 2 * M;
    this.rtColor.setSize(tw, th);
    const mw = this.quality >= 2 ? Math.ceil(tw / 2) : tw;
    const mh = this.quality >= 2 ? Math.ceil(th / 2) : th;
    this.rtMask.setSize(mw, mh);
    (this.post.uniforms.texel as THREE.IUniform<THREE.Vector2>).value.set(1 / mw, 1 / mh);
    // (with a margin the snap lattice is the same one as without: ndc is scaled by W / (W + 2M))
    snapUniform.value.set(tw / 2, th / 2);
    this.projScale.makeScale(this.renderW / tw, this.renderH / th, 1);
  }

  /** Set the quality level (0..2). `pin` stops the governor (dev hook, `?quality=`). */
  setQuality(level: number, pin = false): void {
    if (pin) this.autoQuality = false;
    const q = Math.max(0, Math.min(2, Math.round(level)));
    if (q === this.quality) return;
    this.quality = q;
    if (this.DW > 4) this.applySize();
  }

  /**
   * The governor, fed once per drawn frame. Drops one quality step when the smoothed frame time
   * stays over 22 ms for 2 s; steps back up at most once, after 10 s of solid 60 fps with light
   * JS work (a 60 Hz display never reports frames under 16.7 ms, so "fast" means the frame
   * interval holds near 16.7 ms and the JS part of the frame stays under 12 ms).
   */
  private govern(now: number): void {
    const g = this.gov;
    const dt = g.last ? now - g.last : 0;
    g.last = now;
    if (!this.autoQuality || dt <= 0 || dt > 250) {
      g.slow = g.fast = 0;
      return;
    }
    g.ema += (dt - g.ema) * 0.1;
    g.js += (this.perf.jsMs - g.js) * 0.1;
    if (g.ema > 22) {
      g.slow += dt;
      g.fast = 0;
      if (g.slow > 2000 && this.quality < 2) {
        this.setQuality(this.quality + 1);
        g.slow = 0;
      }
    } else {
      g.slow = 0;
      if (!g.steppedUp && this.quality > 0 && g.ema < 17.5 && g.js < 12) {
        g.fast += dt;
        if (g.fast > 10000) {
          this.setQuality(this.quality - 1);
          g.steppedUp = true;
          g.fast = 0;
        }
      } else g.fast = 0;
    }
  }

  /**
   * This frame: show the image moved by (x, y) render texels (x right, y down; |x|, |y| <= 1),
   * rounded to whole device pixels. Call before render(); the hub's camera remainder.
   */
  setShift(x: number, y: number): void {
    const s = this.rs;
    this.shiftOn = true;
    this.shiftPx.x = Math.round(Math.max(-1, Math.min(1, x)) * s);
    this.shiftPx.y = Math.round(Math.max(-1, Math.min(1, y)) * s);
  }

  /** Tag every mesh under `obj` with an outline id. prio >= .5 draws ink; lower draws a soft seam. */
  static mark(obj: THREE.Object3D, id: number, prio: number): void {
    obj.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.userData.mask = { id, prio } satisfies MaskTag;
    });
  }

  private maskMat(id: number, prio: number, side: THREE.Side): THREE.ShaderMaterial {
    const k = `${id}:${prio}:${side}`;
    let m = this.maskMats.get(k);
    if (!m) {
      m = new THREE.ShaderMaterial({
        side,
        uniforms: { uSnap: snapUniform, uId: { value: id }, uPrio: { value: prio }, uClipB: this.maskClip.boxes, uClipY: this.maskClip.tops, uClipA: this.maskClip.alphas },
        // skinning chunks: characters are one skinned mesh each (no-ops for plain meshes)
        vertexShader: `#include <common>
          #include <skinning_pars_vertex>
          uniform vec2 uSnap; varying float vD; varying vec3 vW;
          void main(){
            vec3 transformed = position;
            #include <skinbase_vertex>
            #include <skinning_vertex>
            vW = (modelMatrix * vec4(transformed, 1.)).xyz;
            vec4 mv = modelViewMatrix*vec4(transformed,1.); vD = -mv.z; gl_Position = projectionMatrix*mv; ${snapGlsl('mv')}
          }`,
        fragmentShader: `uniform float uId, uPrio; varying float vD; varying vec3 vW;
          uniform vec4 uClipB[${MASK_CLIP_SLOTS}]; uniform float uClipY[${MASK_CLIP_SLOTS}]; uniform float uClipA[${MASK_CLIP_SLOTS}];
          void main(){
            for (int i = 0; i < ${MASK_CLIP_SLOTS}; i++) {
              vec4 b = uClipB[i];
              float top = uClipY[i];
              if (top > 500.0) top -= 1000.0;
              if (vW.x > b.x && vW.x < b.z && vW.z > b.y && vW.z < b.w && vW.y < top && (uClipY[i] > 500.0 || uClipA[i] < 0.98)) discard;
            }
            gl_FragColor = vec4(uId, vD/200., uPrio, 1.);
          }`,
      });
      this.maskMats.set(k, m);
    }
    return m;
  }

  // mask-pass scratch, reused every frame (no per-frame allocation)
  private swapped: THREE.Mesh[] = [];
  private swappedMats: (THREE.Material | THREE.Material[])[] = [];
  private hidden: THREE.Object3D[] = [];
  private prevClear = new THREE.Color();
  private collect = (o: THREE.Object3D): void => {
    const mesh = o as THREE.Mesh;
    if (!(mesh.isMesh || (o as THREE.Sprite).isSprite)) return;
    const mat = mesh.material;
    const first = (Array.isArray(mat) ? mat[0] : mat) as THREE.Material;
    const md = o.userData.mask as MaskTag | undefined;
    // translucent things (an occluder faded out in front of the player) get no ink outline: a
    // solid dark rim round a see-through tree read as a thick black blob that crawled as it faded
    if ((o as THREE.Sprite).isSprite || o.userData.noMask || (first.transparent && (!md || first.opacity < 0.98))) {
      this.hidden.push(o);
      return;
    }
    this.swapped.push(mesh);
    this.swappedMats.push(mat);
    mesh.material = this.maskMat(md ? md.id : 0, md ? md.prio : 0, first.side);
  };

  private kidsVis: boolean[] = [];
  /** Render the scene; the `noSnap` objects in a second pass with the vertex snap off. */
  private drawSplit(scene: THREE.Scene, camera: THREE.Camera): void {
    const r = this.renderer;
    const ns = this.noSnap;
    let any = false;
    for (const o of ns) if (o.visible && o.parent === scene) any = true;
    if (!any || !this.shiftOn) {
      r.render(scene, camera);
      return;
    }
    const kids = scene.children;
    const was = this.kidsVis;
    was.length = 0;
    for (const c of kids) was.push(c.visible);
    for (const o of ns) if (o.parent === scene) o.visible = false;
    r.render(scene, camera);
    for (let i = 0; i < kids.length; i++) {
      const c = kids[i] as THREE.Object3D;
      c.visible = (c as THREE.Light).isLight ? was[i]! : false;
    }
    for (const o of ns) if (o.parent === scene) o.visible = was[kids.indexOf(o)]!;
    const bg = scene.background;
    scene.background = null;
    const ac = r.autoClear;
    r.autoClear = false;
    const sx = snapUniform.value.x;
    const sy = snapUniform.value.y;
    snapUniform.value.set(1e6, 1e6);
    r.info.render.frame--;
    r.render(scene, camera);
    snapUniform.value.set(sx, sy);
    r.autoClear = ac;
    scene.background = bg;
    for (let i = 0; i < kids.length; i++) (kids[i] as THREE.Object3D).visible = was[i]!;
  }

  /** Render a scene through the pipeline to the canvas. Sets the camera aspect for you. */
  render(scene: THREE.Scene, camera: THREE.Camera): void {
    const r = this.renderer;
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const pc = camera as THREE.PerspectiveCamera;
      const aspect = this.renderW / this.renderH;
      if (pc.aspect !== aspect) {
        pc.aspect = aspect;
        pc.updateProjectionMatrix();
      }
    }
    const M = this.shiftOn ? 1 : 0;
    if (M !== this.margin) {
      this.margin = M;
      if (this.DW > 4) this.applySize();
    }
    if (!clock.drawing) return; // stepped play-test clock: an intermediate frame nobody sees
    (this.post.uniforms.outlines as THREE.IUniform<number>).value = this.outlines ? 1 : 0;
    const sf = scene.fog as THREE.Fog | null;
    const fr = (this.post.uniforms.fogRange as THREE.IUniform<THREE.Vector2>).value;
    if (sf && sf.isFog) fr.set(sf.near, sf.far);
    else fr.set(1e6, 2e6);
    if (this.lost) return;
    const info = r.info;
    const autoReset = info.autoReset;
    info.autoReset = false;
    const c0 = info.render.calls;
    const t0 = info.render.triangles;
    // overscan: the same frustum lands on the inner renderW x renderH texels of the larger target
    const pm = (camera as THREE.PerspectiveCamera).projectionMatrix;
    if (M) {
      this.projSave.copy(pm);
      pm.premultiply(this.projScale);
    }
    r.setRenderTarget(this.rtColor);
    this.drawSplit(scene, camera);
    if (this.outlines) {
      const swapped = this.swapped;
      const hidden = this.hidden;
      const bg = scene.background;
      const fog = scene.fog;
      scene.background = null;
      scene.fog = null;
      scene.traverseVisible(this.collect);
      for (let i = 0; i < hidden.length; i++) (hidden[i] as THREE.Object3D).visible = false;
      r.getClearColor(this.prevClear);
      const prevAlpha = r.getClearAlpha();
      r.setClearColor(0x000000, 0);
      r.setRenderTarget(this.rtMask);
      r.clear();
      // Same frame number as the colour pass: three then skips re-uploading skinning bones and
      // re-checking geometry for every object (identical within one frame).
      info.render.frame--;
      this.drawSplit(scene, camera);
      r.setClearColor(this.prevClear, prevAlpha);
      for (let i = 0; i < swapped.length; i++) (swapped[i] as THREE.Mesh).material = this.swappedMats[i] as THREE.Material;
      for (let i = 0; i < hidden.length; i++) (hidden[i] as THREE.Object3D).visible = true;
      swapped.length = 0;
      this.swappedMats.length = 0;
      hidden.length = 0;
      scene.background = bg;
      scene.fog = fog;
    }
    if (M) pm.copy(this.projSave);
    r.setRenderTarget(null);
    // Exact integer upscale, top-left aligned (moved by the sub-texel shift, margin outside the
    // canvas); overflow past the canvas is clipped (bleed).
    const s = this.rs;
    const ox = M ? this.shiftPx.x - M * s : 0;
    const oy = M ? this.shiftPx.y - M * s : 0;
    const tw = (this.renderW + 2 * M) * s;
    const th = (this.renderH + 2 * M) * s;
    r.setViewport(ox, this.DH - oy - th, tw, th);
    r.render(this.postScene, this.postCam);
    r.setViewport(0, 0, this.DW, this.DH);
    this.perf.calls += info.render.calls - c0;
    this.perf.tris += info.render.triangles - t0;
    info.autoReset = autoReset;
  }

  /** App loop: a new frame starts (`now` = the rAF timestamp). */
  frameBegin(now: number): void {
    this.govern(now);
    this.shiftOn = false;
    this.shiftPx.x = this.shiftPx.y = 0;
    this.perf.calls = 0;
    this.perf.tris = 0;
  }

  /** App loop: the frame is done (`jsMs` = time spent in tick + UI + present). */
  frameEnd(jsMs: number): void {
    const p = this.perf;
    p.frameCalls = p.calls;
    p.frameTris = p.tris;
    p.jsMs = jsMs;
    p.frames++;
    perfHook?.(this, jsMs);
  }

  /** Project a world point to integer world-grid pixel coordinates (NaN when off screen). */
  project(p: THREE.Vector3, camera: THREE.Camera): [number, number] {
    const v = p.clone().project(camera);
    if (Math.abs(v.x) > 1.02 || Math.abs(v.y) > 1.02 || v.z > 1) return [NaN, NaN];
    // the render target may be coarser than the world grid (quality > 0): map through device px
    const k = this.rs / this.grid.s;
    return [Math.round((v.x * 0.5 + 0.5) * this.renderW * k), Math.round((-v.y * 0.5 + 0.5) * this.renderH * k)];
  }

  /**
   * Where a world point is shown on the canvas, in device px (x right, y down), as the vertex
   * snap places it plus this frame's shift (tests/e2e/smooth.cjs). NaN when behind the camera.
   */
  shownAt(p: THREE.Vector3, camera: THREE.Camera): [number, number] {
    const v = p.clone().project(camera);
    if (v.z > 1) return [NaN, NaN];
    const hw = this.renderW / 2;
    const hh = this.renderH / 2;
    const tx = Math.floor(v.x * hw + 0.5) + hw;
    const ty = hh - Math.floor(v.y * hh + 0.5);
    return [tx * this.rs + this.shiftPx.x, ty * this.rs + this.shiftPx.y];
  }

  dispose(): void {
    this.rtColor.dispose();
    this.rtMask.dispose();
    for (const m of this.maskMats.values()) m.dispose();
    this.post.dispose();
    this.renderer.dispose();
  }
}
