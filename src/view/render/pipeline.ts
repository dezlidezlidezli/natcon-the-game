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
import type { Frame, Grid } from '../frame';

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

export class LowResPipeline {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  grid: Grid = { s: 1, W: 4, H: 4, css: 1, safe: { top: 0, right: 0, bottom: 0, left: 0 } };
  private DW = 4;
  private DH = 4;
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
    this.rtColor.setSize(g.W, g.H);
    this.rtMask.setSize(g.W, g.H);
    (this.post.uniforms.texel as THREE.IUniform<THREE.Vector2>).value.set(1 / g.W, 1 / g.H);
    snapUniform.value.set(g.W / 2, g.H / 2);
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
        uniforms: { uSnap: snapUniform, uId: { value: id }, uPrio: { value: prio } },
        vertexShader: `uniform vec2 uSnap; varying float vD; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vD = -mv.z; gl_Position = projectionMatrix*mv; ${snapGlsl('mv')} }`,
        fragmentShader: 'uniform float uId, uPrio; varying float vD; void main(){ gl_FragColor = vec4(uId, vD/200., uPrio, 1.); }',
      });
      this.maskMats.set(k, m);
    }
    return m;
  }

  /** Render a scene through the pipeline to the canvas. Sets the camera aspect for you. */
  render(scene: THREE.Scene, camera: THREE.Camera): void {
    const r = this.renderer;
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const pc = camera as THREE.PerspectiveCamera;
      const aspect = this.W / this.H;
      if (pc.aspect !== aspect) {
        pc.aspect = aspect;
        pc.updateProjectionMatrix();
      }
    }
    (this.post.uniforms.outlines as THREE.IUniform<number>).value = this.outlines ? 1 : 0;
    const sf = scene.fog as THREE.Fog | null;
    const fr = (this.post.uniforms.fogRange as THREE.IUniform<THREE.Vector2>).value;
    if (sf && sf.isFog) fr.set(sf.near, sf.far);
    else fr.set(1e6, 2e6);
    if (this.lost) return;
    r.setRenderTarget(this.rtColor);
    r.render(scene, camera);
    if (this.outlines) {
      const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
      const hidden: THREE.Object3D[] = [];
      const bg = scene.background;
      const fog = scene.fog;
      scene.background = null;
      scene.fog = null;
      scene.traverseVisible((o) => {
        const mesh = o as THREE.Mesh;
        if (!(mesh.isMesh || (o as THREE.Sprite).isSprite)) return;
        const mat = mesh.material;
        const first = (Array.isArray(mat) ? mat[0] : mat) as THREE.Material;
        const md = o.userData.mask as MaskTag | undefined;
        if ((o as THREE.Sprite).isSprite || o.userData.noMask || (!md && first.transparent)) {
          hidden.push(o);
          return;
        }
        swapped.push([mesh, mat]);
        mesh.material = this.maskMat(md ? md.id : 0, md ? md.prio : 0, first.side);
      });
      for (const o of hidden) o.visible = false;
      const prevClear = r.getClearColor(new THREE.Color());
      const prevAlpha = r.getClearAlpha();
      r.setClearColor(0x000000, 0);
      r.setRenderTarget(this.rtMask);
      r.clear();
      r.render(scene, camera);
      r.setClearColor(prevClear, prevAlpha);
      for (const [o, m] of swapped) o.material = m;
      for (const o of hidden) o.visible = true;
      scene.background = bg;
      scene.fog = fog;
    }
    r.setRenderTarget(null);
    // Exact integer upscale, top-left aligned; overflow past the canvas is clipped (bleed).
    const s = this.grid.s;
    r.setViewport(0, (this.DH - this.grid.H * s) , this.grid.W * s, this.grid.H * s);
    r.render(this.postScene, this.postCam);
    r.setViewport(0, 0, this.DW, this.DH);
  }

  /** Project a world point to integer world-grid pixel coordinates (NaN when off screen). */
  project(p: THREE.Vector3, camera: THREE.Camera): [number, number] {
    const v = p.clone().project(camera);
    if (Math.abs(v.x) > 1.02 || Math.abs(v.y) > 1.02 || v.z > 1) return [NaN, NaN];
    return [Math.round((v.x * 0.5 + 0.5) * this.W), Math.round((-v.y * 0.5 + 0.5) * this.H)];
  }

  dispose(): void {
    this.rtColor.dispose();
    this.rtMask.dispose();
    for (const m of this.maskMats.values()) m.dispose();
    this.post.dispose();
    this.renderer.dispose();
  }
}
