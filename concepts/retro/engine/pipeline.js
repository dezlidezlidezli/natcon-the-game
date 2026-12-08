// Low-res pipeline:
//  1. colour pass into a W x H target (W ~ device width / integer factor)
//  2. mask pass (object id, view depth, outline priority) into a float target, same size
//  3. outline pass: 1-px ink line around characters/props, 1-px darker seam between ground materials
//  4. the canvas backing store is exactly W x H and is shown at W*f device pixels with image-rendering: pixelated,
//     so every game pixel is an exact f x f square (integer upscale, no resampling).
import * as THREE from '../../node_modules/three/build/three.module.js';
import { snapUniform, SNAP_GLSL } from './materials.js';

export class LowResPipeline {
  constructor({ canvas, overlays = [], targetWidth = 260 }) {
    this.canvas = canvas; this.overlays = overlays; this.targetWidth = targetWidth;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(1);
    const opt = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
    this.rtColor = new THREE.WebGLRenderTarget(4, 4, opt);
    this.rtMask = new THREE.WebGLRenderTarget(4, 4, { ...opt, type: THREE.FloatType });
    this.maskMats = new Map();
    this.post = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: this.rtColor.texture }, tMask: { value: this.rtMask.texture }, texel: { value: new THREE.Vector2() }, ink: { value: new THREE.Color(0x17120e) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        uniform sampler2D tColor, tMask; uniform vec2 texel; uniform vec3 ink; varying vec2 vUv;
        const float EPS = 0.0015; // 0.3 m in depth/200 units
        void main(){
          vec3 c = texture2D(tColor, vUv).rgb;
          vec4 m = texture2D(tMask, vUv); if (m.a < .5) m.g = 1e3;
          float k = 0.;
          vec2 o[4]; o[0]=vec2(1.,0.); o[1]=vec2(-1.,0.); o[2]=vec2(0.,1.); o[3]=vec2(0.,-1.);
          for (int i=0;i<4;i++){
            vec4 n = texture2D(tMask, vUv + o[i]*texel); if (n.a < .5) n.g = 1e3;
            if (abs(n.r - m.r) > .5) {
              float dz = m.g - n.g;
              bool front = dz > EPS || (abs(dz) <= EPS && n.b > m.b);
              if (front && max(n.b, m.b) > 0.) { if (n.b >= .5) k = 2.; else k = max(k, 1.); }
            }
          }
          if (k > 1.5) c = ink; else if (k > .5) c *= .62;
          gl_FragColor = vec4(c, 1.);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.postScene = new THREE.Scene(); this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post));
    this.resize();
  }
  /** Integer factor chosen so the internal width is close to targetWidth, for any devicePixelRatio. */
  resize() {
    const dpr = window.devicePixelRatio || 1;
    const devW = Math.round(innerWidth * dpr), devH = Math.round(innerHeight * dpr);
    const f = Math.max(1, Math.round(devW / this.targetWidth));
    this.factor = f; this.W = Math.ceil(devW / f); this.H = Math.ceil(devH / f);
    const cssW = this.W * f / dpr + 'px', cssH = this.H * f / dpr + 'px';
    this.renderer.setSize(this.W, this.H, false);
    for (const c of [this.canvas, ...this.overlays]) { c.style.width = cssW; c.style.height = cssH; if (c !== this.canvas) { c.width = this.W; c.height = this.H; } }
    this.rtColor.setSize(this.W, this.H); this.rtMask.setSize(this.W, this.H);
    this.post.uniforms.texel.value.set(1 / this.W, 1 / this.H);
    snapUniform.value.set(this.W / 2, this.H / 2);
  }
  /** Tag every mesh under `obj` with an outline id. prio >= .5 draws an ink outline; lower values draw a soft seam. */
  static mark(obj, id, prio) { obj.traverse((o) => { if (o.isMesh) o.userData.mask = { id, prio }; }); }
  maskMat(id, prio, side) {
    const k = id + ':' + prio + ':' + side; let m = this.maskMats.get(k);
    if (!m) {
      m = new THREE.ShaderMaterial({ side, uniforms: { uSnap: snapUniform, uId: { value: id }, uPrio: { value: prio } },
        vertexShader: `uniform vec2 uSnap; varying float vD; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vD = -mv.z; gl_Position = projectionMatrix*mv; ${SNAP_GLSL} }`,
        fragmentShader: 'uniform float uId, uPrio; varying float vD; void main(){ gl_FragColor = vec4(uId, vD/200., uPrio, 1.); }' });
      this.maskMats.set(k, m);
    }
    return m;
  }
  render(scene, camera) {
    const r = this.renderer;
    camera.aspect = this.W / this.H; camera.updateProjectionMatrix();
    r.setRenderTarget(this.rtColor); r.render(scene, camera);
    // mask pass: swap materials, hide transparent overlays
    const swapped = [], hidden = [], bg = scene.background, fog = scene.fog;
    scene.background = null; scene.fog = null;
    scene.traverseVisible((o) => {
      if (!(o.isMesh || o.isSprite)) return;
      const mat = o.material, md = o.userData.mask;
      if (o.isSprite || o.userData.noMask || (!md && (Array.isArray(mat) ? mat[0] : mat).transparent)) { hidden.push(o); return; }
      swapped.push([o, mat]);
      o.material = this.maskMat(md ? md.id : 0, md ? md.prio : 0, (Array.isArray(mat) ? mat[0] : mat).side);
    });
    for (const o of hidden) o.visible = false;
    r.setClearColor(0x000000, 0); r.setRenderTarget(this.rtMask); r.clear();
    // clear writes depth 0; fill "far" via a background quad is unnecessary: empty pixels are id 0, prio 0, depth 0 (sky)
    r.render(scene, camera);
    for (const [o, m] of swapped) o.material = m;
    for (const o of hidden) o.visible = true;
    scene.background = bg; scene.fog = fog;
    r.setRenderTarget(null); r.render(this.postScene, this.postCam);
  }
}
