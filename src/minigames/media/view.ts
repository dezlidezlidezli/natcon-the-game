/**
 * M4 Avoid student media: the view. The lake path, footbridge and Auditorium forecourt in the
 * shared low-res 3D pipeline (big-head characters, ink outlines, textured ground), with a thin 2D
 * layer on the stage: the YOU tag, one small caption when you are spotted, a small faint stick
 * and the ghost-hand demo. The instruction and distance live in the HUD row (sim.hud status), so
 * nothing covers the path ahead. Calm: scenery is still; only the vision cones sweep.
 * Reads state; never mutates it. Rebuildable at any time from state.
 */
import * as THREE from 'three';
import { INK, PAL, drawText, fill, sprite, drawSprite, textWidth, type MinigameView, type ViewHost } from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, animateWater, box, building, col, doorMarker, groundPlane,
  groundShape, groundStrip, gumTree, hex, makeCharacter, noticeboard, pixelPanel, tex,
  youRing, type Character,
} from '../../view/render';
import { GROUND, mergeStatic, propId } from '../../view/render/props';
import {
  CONE_HALF, CONE_RANGE, DOOR_Z, KNOCKBACK, LAKE, SIDE_LAKE, rayDist, spottedNow, walkable, type MediaInput, type MediaState,
} from './sim';

/** Enough segments that the drawn arc matches the detection arc to a few millimetres. */
const CONE_SEGS = 24;
const CONE_Y = 0.17;
const DECK_Y = 0.13;
/** Own floating stick (stage px): full speed at STICK_FULL, drawn small and faint. */
const STICK_FULL = 16;
const STICK_DRAW = 11;
const STICK_DEAD = 0.12;
/** Says exactly how far a sighting sends you (a marker on the path shows where). */
const CAPTION = `Spotted! Back ${KNOCKBACK} m`;

/** A pointing hand for the ghost demo (ink outline, paper fill). */
const HAND = sprite(
  [
    '...oo.......',
    '..owwo......',
    '..owwo......',
    '..owwoooo...',
    '..owwowwoo..',
    'oooowwwwwwo.',
    'owwowwwwwwwo',
    'owwwwwwwwwwo',
    '.owwwwwwwwwo',
    '..owwwwwwwo.',
    '...owwwwwo..',
    '...ooooooo..',
  ],
  { o: INK, w: PAL.paper },
);

/**
 * Bake `root` (any depth) into flat world-space meshes under `into`, then merge them per material
 * (one draw call per material for a whole class of still scenery) and give them one outline id.
 */
function bake(into: THREE.Group, roots: readonly THREE.Object3D[], prio: number): THREE.Group {
  for (const root of roots) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
      const flat = new THREE.Mesh(g, m.material);
      flat.userData = { ...m.userData };
      flat.renderOrder = m.renderOrder;
      into.add(flat);
    });
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
  }
  // Decals (shadows: noMask, transparent) merge too: lift the flags for the merge, then restore.
  const flags = new Map<THREE.Material, { transparent: boolean; noMask: boolean }>();
  for (const c of into.children) {
    const m = c as THREE.Mesh;
    const mat = m.material as THREE.Material;
    if (!flags.has(mat)) flags.set(mat, { transparent: mat.transparent, noMask: !!m.userData.noMask });
    m.userData.noMask = false;
    mat.transparent = false;
  }
  mergeStatic(into);
  const id = propId();
  for (const c of into.children) {
    const m = c as THREE.Mesh;
    const f = flags.get(m.material as THREE.Material);
    if (!m.isMesh || !f) continue;
    if (f.noMask) m.userData.noMask = true;
    else m.userData.mask = { id, prio };
  }
  for (const [mat, f] of flags) mat.transparent = f.transparent;
  return into;
}

export function createMediaView(host: ViewHost): MinigameView<MediaState, MediaInput> {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(hex(PAL.sky));
  scene.fog = new THREE.Fog(hex(PAL.sky), 40, 80);
  scene.add(new THREE.AmbientLight(0xffffff, 0.68 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.34 * Math.PI);
  sun.position.set(-6, 12, 8);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(44, 1, 4, 120);
  const disposables: { dispose(): void }[] = [];

  let built = false;
  let me!: Character;
  let ring!: THREE.Mesh;
  const reporters: Character[] = [];
  const cones: THREE.Mesh[] = [];
  /** Cover gums whose crowns are cut while they would hide you from the camera. */
  const fadeable: { x: number; z: number; meshes: THREE.Mesh[]; solid: THREE.Material[]; faded: boolean }[] = [];
  let door!: ReturnType<typeof doorMarker>;
  const coneCalm = new THREE.MeshBasicMaterial({ color: hex(PAL.marker[0]), transparent: true, opacity: 0.4, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const coneHot = new THREE.MeshBasicMaterial({ color: hex(PAL.flyer[0]), transparent: true, opacity: 0.55, depthWrite: false, fog: false, side: THREE.DoubleSide });
  // the tell: a faint preview of where the cone will be when the reporter looks up
  const coneTell = new THREE.MeshBasicMaterial({ color: hex(PAL.marker[1]), transparent: true, opacity: 0.24, depthWrite: false, fog: false, side: THREE.DoubleSide });
  disposables.push(coneCalm, coneHot, coneTell);
  // A dark edge round every cone (play-test: pale and orange cones were low-contrast on the sand
  // and the cobbles). Solid while live; dashed and lighter for the tell.
  const edgeLive = new THREE.LineBasicMaterial({ color: hex(INK), transparent: true, opacity: 0.9, depthWrite: false, fog: false });
  const edgeTell = new THREE.LineBasicMaterial({ color: hex(INK), transparent: true, opacity: 0.55, depthWrite: false, fog: false });
  disposables.push(edgeLive, edgeTell);
  const edges: THREE.LineSegments[] = [];
  /** Segments per straight side of a cone's edge (so the tell can dash it). */
  const SIDE_SEGS = 10;
  const EDGE_SEGS = 2 * SIDE_SEGS + CONE_SEGS;

  // own floating stick (stage px)
  const stick = { active: false, cx: 0, cy: 0, kx: 0, ky: 0 };
  let mouthO = false;

  function makeCone(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((CONE_SEGS + 2) * 3), 3));
    const idx: number[] = [];
    for (let k = 0; k < CONE_SEGS; k++) idx.push(0, k + 2, k + 1);
    g.setIndex(idx);
    const m = new THREE.Mesh(g, coneCalm);
    m.userData.noMask = true;
    m.frustumCulled = false;
    m.renderOrder = 2;
    scene.add(m);
    disposables.push(g);
    return m;
  }

  function makeEdge(): THREE.LineSegments {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(EDGE_SEGS * 2 * 3), 3));
    const m = new THREE.LineSegments(g, edgeLive);
    m.userData.noMask = true;
    m.frustumCulled = false;
    m.renderOrder = 3;
    scene.add(m);
    disposables.push(g);
    return m;
  }

  function build(s: Readonly<MediaState>): void {
    built = true;
    // still water (calm: the shared water texture is not animated here)
    animateWater(0);
    // ground: grass, the path, the lake and its muddy bank
    scene.add(groundPlane(140, 180, tex(TEX.grass()), -0.06));
    const e = SIDE_LAKE.edge;
    const lake: [number, number][] = [
      [e - 0.3, SIDE_LAKE.from - 0.4], [e - 0.2, -12], [e - 0.5, -19], [e - 0.25, -25], [e - 0.3, LAKE.near + 0.1],
      [40, LAKE.near + 0.1], [40, LAKE.far - 0.1], [-40, LAKE.far - 0.1], [-40, SIDE_LAKE.from + 2],
    ];
    const bank: [number, number][] = [
      [e + 0.2, SIDE_LAKE.from + 0.2], [e + 0.3, -12], [e, -19], [e + 0.25, -25], [e + 0.2, LAKE.near + 0.6],
      [40, LAKE.near + 0.6], [40, LAKE.far - 0.6], [-40, LAKE.far - 0.6], [-40, SIDE_LAKE.from + 2.6],
    ];
    scene.add(groundShape(bank, tex(TEX.mud()), -0.03, { id: GROUND.bank, prio: OUTLINE.bank }));
    scene.add(groundShape(lake, tex(TEX.water()), 0.0, { id: GROUND.water, prio: OUTLINE.water }));
    const V = (x: number, z: number): THREE.Vector3 => new THREE.Vector3(x, 0, z);
    scene.add(groundStrip([V(0, 6), V(0.4, -6), V(-0.3, -16), V(0.3, -24), V(0, LAKE.near + 0.4)], 3, tex(TEX.path())));
    scene.add(groundStrip([V(0, LAKE.far - 0.4), V(0, -52), V(0, -58)], 3, tex(TEX.path())));
    const apron = groundPlane(14, 7, tex(TEX.concrete()), 0.03, { id: GROUND.apron, prio: OUTLINE.apron });
    apron.position.z = -61;
    scene.add(apron);

    // reeds along the water (one shared material)
    const reed = col(PAL.leaf[1]);
    const reeds = new THREE.Group();
    for (let i = 0; i < 26; i++) {
      const z = -7 - i * 0.9 - ((i * 7) % 3) * 0.2;
      const r = box(0.1, 0.5 + ((i * 5) % 4) * 0.12, 0.1, reed, SIDE_LAKE.edge - 0.35 - ((i * 3) % 4) * 0.15, 0.3, z, reeds);
      r.rotation.z = (((i * 11) % 7) - 3) * 0.06;
    }
    mergeStatic(reeds);
    scene.add(reeds);

    // the footbridge: a low boardwalk deck with rails
    const deck = new THREE.Group();
    const plank = tex(TEX.wood());
    const len = LAKE.near - LAKE.far + 1.2;
    const midZ = (LAKE.near + LAKE.far) / 2;
    box(2.1, DECK_Y, len, plank, 0, DECK_Y / 2, midZ, deck);
    const slat = col(PAL.wood[0]);
    for (let i = 0; i < len; i += 1) box(2.15, 0.03, 0.1, slat, 0, DECK_Y + 0.01, LAKE.near + 0.6 - i - 0.5, deck);
    const rail = col(PAL.wood[1]);
    for (const sx of [-1, 1]) {
      box(0.12, 0.12, len, rail, sx * 1.02, 1.05, midZ, deck);
      for (let z = 0; z <= len; z += 2) box(0.16, 1.0, 0.16, rail, sx * 1.02, 0.55, LAKE.near + 0.6 - z, deck);
    }
    mergeStatic(deck);
    LowResPipeline.mark(deck, propId(), OUTLINE.prop);
    scene.add(deck);

    // hedges on the far side of the path
    const hedgeM = tex(TEX.leafDark());
    const hedges = new THREE.Group();
    const hedge = (x: number, z0: number, z1: number): void => void box(1.1, 1.0, z0 - z1, hedgeM, x, 0.5, (z0 + z1) / 2, hedges);
    hedge(5.3, 4, LAKE.near + 0.8);
    hedge(5.3, LAKE.far - 0.8, -60);
    hedge(-5.3, LAKE.far - 0.8, -60);
    mergeStatic(hedges);
    LowResPipeline.mark(hedges, propId(), OUTLINE.tree);
    scene.add(hedges);


    /** Still props baked into one merged group per class (boards, bush, buildings). */
    const boards: THREE.Object3D[] = [];
    const bushes: THREE.Object3D[] = [];
    // cover: gums and noticeboards from the sim
    for (const c of s.covers) {
      if (c.kind === 'gum') {
        const g = gumTree(Math.round(Math.abs(c.x * 31 + c.z * 17)) + 3, 0.85);
        g.root.position.set(c.x, 0, c.z);
        scene.add(g.root);
        const crown = g.root.children.find((o) => (o as THREE.Group).isGroup);
        // trunk and shadow join the baked bush; only the crown stays its own (it fades to show you)
        g.root.updateMatrixWorld(true);
        const holder = new THREE.Group();
        holder.matrixAutoUpdate = false;
        holder.matrix.copy(g.root.matrixWorld);
        for (const o of g.root.children.filter((o) => (o as THREE.Mesh).isMesh)) {
          o.removeFromParent();
          holder.add(o);
        }
        bushes.push(holder);
        const meshes: THREE.Mesh[] = [];
        const solid: THREE.Material[] = [];
        crown?.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const mat = m.material as THREE.Material;
          // the branches barely show under the leaves: skip them (two draw calls per tree)
          if ((mat as THREE.MeshToonMaterial).map === TEX.bark()) {
            m.visible = false;
            return;
          }
          meshes.push(m);
          solid.push(mat);
        });
        // A crown that would hang between the camera and a reporter (or the start of its cone)
        // is cut for good: every spotter and its cone stay fully in view.
        const nearSpotter = s.reporters.some((r) => Math.abs(r.x - c.x) < 4 && r.z > c.z - 6.6 && r.z < c.z + 2);
        if (nearSpotter) for (const m of meshes) m.visible = false;
        else fadeable.push({ x: c.x, z: c.z, meshes, solid, faded: false });
      } else {
        const b = noticeboard();
        b.position.set(c.x, 0, c.z);
        b.rotation.y = c.rot;
        boards.push(b);
      }
    }
    // background bush (still)
    const bush: [number, number, number][] = [
      [8, 2, 1.2], [9.5, -8, 1.4], [8.2, -20, 1.1], [9, -48, 1.3], [-8.5, -50, 1.2], [8.5, -57, 1.1], [-8.4, -58, 1.3], [-9.5, 3, 1.2], [10, -33, 1.0],
    ];
    for (const [x, z, k] of bush) {
      const g = gumTree(Math.round(Math.abs(x * 13 + z * 7)) + 1, k, true);
      g.root.position.set(x, 0, z);
      bushes.push(g.root);
    }
    scene.add(bake(new THREE.Group(), boards, OUTLINE.prop));
    scene.add(bake(new THREE.Group(), bushes, OUTLINE.tree));

    // the Auditorium (the No Camera Zone)
    const aud = building({ w: 16, h: 6.5, d: 8, wall: 'brick', roof: 'tan', storeys: 2, doorX: 0, sign: 'AUDITORIUM' });
    aud.position.set(0, 0, -67.2);
    door = doorMarker();
    door.root.position.set(0, 0, DOOR_Z - 0.6);
    scene.add(door.root);
    door.update(0, 0);

    // the food court behind you
    const coates = building({ w: 14, h: 4.5, d: 6, wall: 'concrete', roof: 'green', storeys: 1, doorX: 0, sign: 'FOOD COURT' });
    coates.position.set(0, 0, 9.5);
    coates.rotation.y = Math.PI;

    // a duck, asleep on the side lake (it sees nothing and never moves; it is a duck)
    const duck = new THREE.Group();
    box(0.55, 0.3, 0.32, col(PAL.mud[2]), 0, 0.15, 0, duck);
    box(0.24, 0.24, 0.24, col(PAL.leaf[1]), 0.28, 0.38, 0, duck);
    box(0.16, 0.07, 0.12, col(PAL.marker[0]), 0.46, 0.34, 0, duck);
    LowResPipeline.mark(duck, propId(), OUTLINE.prop);
    duck.position.set(-8.5, 0.03, -16);
    duck.rotation.y = 0.6;
    scene.add(bake(new THREE.Group(), [aud], OUTLINE.prop));
    scene.add(bake(new THREE.Group(), [coates], OUTLINE.prop));
    scene.add(bake(new THREE.Group(), [duck], OUTLINE.prop));

    // people
    me = makeCharacter({ kind: host.faction, look: host.look, player: true, tag: null });
    scene.add(me.root);
    ring = youRing();
    scene.add(ring);
    s.reporters.forEach((r, i) => {
      const c = makeCharacter({ kind: 'reporter', seed: 11 + i * 7, pose: 'notepad', tag: null });
      c.root.position.set(r.x, 0, r.z);
      scene.add(c.root);
      reporters.push(c);
      cones.push(makeCone());
      edges.push(makeEdge());
    });
    // Prewarm: draw the whole route once from high above so every geometry and texture is uploaded
    // now, not piecemeal as the camera walks up the path.
    const wide = new THREE.PerspectiveCamera(60, 0.5, 4, 120);
    wide.position.set(0, 100, -28);
    wide.lookAt(0, 0, -28.01);
    me.root.position.set(0, 0, 0);
    host.gl().render(scene, wide);
  }

  const onDeck = (z: number): boolean => z < LAKE.near + 0.6 && z > LAKE.far - 0.6;

  /** One mesh per cone; vertices rewritten in place (no allocation). Exactly the detection shape. */
  function updateCone(s: Readonly<MediaState>, i: number): void {
    const r = s.reporters[i];
    const m = cones[i];
    if (!r || !m) return;
    m.visible = (!r.scribbling || r.tell) && s.phase === 'play';
    if (edges[i]) edges[i]!.visible = false;
    if (!m.visible) return;
    m.material = r.scribbling ? coneTell : r.seeing ? coneHot : coneCalm;
    const pos = m.geometry.attributes.position as THREE.BufferAttribute;
    pos.setXYZ(0, r.x, CONE_Y, r.z);
    for (let k = 0; k <= CONE_SEGS; k++) {
      const a = r.facing - CONE_HALF + (2 * CONE_HALF * k) / CONE_SEGS;
      const d = rayDist(s.covers, r.x, r.z, a, CONE_RANGE);
      pos.setXYZ(k + 1, r.x + Math.sin(a) * d, CONE_Y, r.z + Math.cos(a) * d);
    }
    pos.needsUpdate = true;
    // the edge: apex -> arc start, the arc, arc end -> apex; every other segment dropped for the tell
    const e = edges[i];
    if (!e) return;
    e.visible = true;
    e.material = r.scribbling ? edgeTell : edgeLive;
    const ep = e.geometry.attributes.position as THREE.BufferAttribute;
    const y = CONE_Y + 0.02;
    const ax = pos.getX(0);
    const az = pos.getZ(0);
    const sx = pos.getX(1);
    const sz = pos.getZ(1);
    const tx = pos.getX(CONE_SEGS + 1);
    const tz = pos.getZ(CONE_SEGS + 1);
    let n = 0;
    const seg = (x0: number, z0: number, x1: number, z1: number): void => {
      const gap = r.scribbling && n % 2 === 1;
      ep.setXYZ(2 * n, x0, y, z0);
      ep.setXYZ(2 * n + 1, gap ? x0 : x1, y, gap ? z0 : z1);
      n++;
    };
    for (let k = 0; k < SIDE_SEGS; k++) seg(ax + ((sx - ax) * k) / SIDE_SEGS, az + ((sz - az) * k) / SIDE_SEGS, ax + ((sx - ax) * (k + 1)) / SIDE_SEGS, az + ((sz - az) * (k + 1)) / SIDE_SEGS);
    for (let k = 1; k <= CONE_SEGS; k++) seg(pos.getX(k), pos.getZ(k), pos.getX(k + 1), pos.getZ(k + 1));
    for (let k = 0; k < SIDE_SEGS; k++) seg(tx + ((ax - tx) * k) / SIDE_SEGS, tz + ((az - tz) * k) / SIDE_SEGS, tx + ((ax - tx) * (k + 1)) / SIDE_SEGS, tz + ((az - tz) * (k + 1)) / SIDE_SEGS);
    ep.needsUpdate = true;
  }

  // ---------------------------------------------------------------- 2D overlay helpers

  const v3 = new THREE.Vector3();
  const sp = { x: 0, y: 0, ok: false };
  /** Project a world point to stage px into `sp` (no allocation). */
  function toStage(x: number, y: number, z: number): boolean {
    v3.set(x, y, z).project(camera);
    sp.ok = !(v3.z > 1 || Math.abs(v3.x) > 1.3 || Math.abs(v3.y) > 1.3);
    if (!sp.ok) return false;
    const f = host.frame();
    sp.x = Math.round(((v3.x * 0.5 + 0.5) * f.cssW) / f.ui.css - f.stage.x);
    sp.y = Math.round(((-v3.y * 0.5 + 0.5) * f.cssH) / f.ui.css - f.stage.y);
    return true;
  }

  const ctx = host.ctx;
  const clampX = (x: number, w: number): number => Math.max(2, Math.min(178 - w, x));

  /** A small plain tag (YOU) with a tick down to the anchor. */
  function tag(text: string, ax: number, ay: number, bg: string, fg: string): number {
    const w = textWidth(text) + 6;
    const x = clampX(ax - (w >> 1), w);
    const y = Math.max(2, Math.min(274, ay - 13));
    fill(ctx, Math.max(x + 2, Math.min(x + w - 3, ax)), y + 11, 1, 2, INK);
    pixelPanel(ctx, x, y, w, 11, bg);
    drawText(ctx, text, x + 3, y + 2, fg);
    return y;
  }

  /** The one caption: small, near the player, above their tag. */
  function caption(text: string, ax: number, above: number): void {
    const w = textWidth(text) + 8;
    const x = clampX(ax - (w >> 1), w);
    const y = Math.max(2, above - 15);
    pixelPanel(ctx, x, y, w, 13, PAL.paper);
    drawText(ctx, text, x + 4, y + 3, INK);
  }

  /** Small, faint floating stick (35% opacity) so it never hides a reporter. */
  function drawStickHint(): void {
    if (!stick.active) return;
    ctx.save();
    ctx.globalAlpha = 0.35;
    for (let a = 0; a < 28; a++) {
      const ang = (a / 28) * Math.PI * 2;
      fill(ctx, Math.round(stick.cx + Math.cos(ang) * STICK_DRAW), Math.round(stick.cy + Math.sin(ang) * STICK_DRAW), 1, 1, PAL.paper);
    }
    fill(ctx, stick.kx - 3, stick.ky - 3, 7, 7, INK);
    fill(ctx, stick.kx - 2, stick.ky - 2, 5, 5, PAL.paper);
    ctx.restore();
  }

  /** Ghost hand: only before the first move. Below the player, never over the
   *  path. It shows the floating stick itself (ring and knob, the knob pushed up by the hand), so it
   *  is clear the stick sits wherever you touch and pulling below that point walks you back. */
  function ghostHand(t: number): void {
    const k = (t % 1.5) / 1.5;
    const cx = 138;
    const cy = 254;
    const push = Math.round(Math.min(1, k * 1.6) * STICK_DRAW);
    // the stick: a dark ring where the thumb lands and a knob pushed up by the thumb
    ctx.save();
    ctx.globalAlpha = 0.45;
    for (let yy = -STICK_DRAW; yy <= STICK_DRAW; yy++) {
      const hw = Math.round(Math.sqrt(STICK_DRAW * STICK_DRAW - yy * yy));
      fill(ctx, cx - hw, cy + yy, hw * 2 + 1, 1, INK);
    }
    ctx.restore();
    for (let a = 0; a < 40; a++) {
      const ang = (a / 40) * Math.PI * 2;
      fill(ctx, Math.round(cx + Math.cos(ang) * STICK_DRAW), Math.round(cy + Math.sin(ang) * STICK_DRAW), 1, 1, PAL.paper);
    }
    fill(ctx, cx - 5, cy - push - 5, 11, 11, INK);
    fill(ctx, cx - 4, cy - push - 4, 9, 9, PAL.paper);
    drawSprite(ctx, HAND, cx - 2, cy - push + 3, { scale: 2 });
    const label = 'Touch anywhere, drag to walk';
    const w = textWidth(label);
    drawText(ctx, label, Math.max(2, Math.min(178 - w, cx - (w >> 1))), 280, PAL.paper, { outline: INK });
  }

  /** While spotted: a dotted red line down the path to where you will land, so "back" has a size
   *  (it runs off the bottom of the screen for a long slide: then an arrow marks the edge). */
  function knockbackMarker(s: Readonly<MediaState>, px: number, py: number, pz: number): void {
    if (s.pause <= 0) return;
    let lz = pz;
    for (let d = 0; d < KNOCKBACK && walkable(px, lz + 0.25); d += 0.25) lz += 0.25;
    let last = { x: 0, y: 0, ok: false };
    // the screen's bottom edge in stage px (the stage can end above it on a tall phone)
    const f = host.frame();
    const bottom = Math.floor(f.cssH / f.ui.css - f.stage.y) - 6;
    for (let z = pz + 0.6; z <= lz; z += 0.5) {
      if (!toStage(px, py + 0.05, z) || sp.y > bottom) break;
      fill(ctx, sp.x - 1, sp.y - 1, 3, 3, INK);
      fill(ctx, sp.x, sp.y, 1, 1, PAL.ui.bad);
      last = { x: sp.x, y: sp.y, ok: true };
    }
    if (!last.ok) return;
    if (toStage(px, py + 0.05, lz) && sp.y <= bottom) {
      // the landing spot: a red bar across the path
      fill(ctx, sp.x - 6, sp.y - 2, 13, 4, INK);
      fill(ctx, sp.x - 5, sp.y - 1, 11, 2, PAL.ui.bad);
    } else {
      // off screen: a down arrow at the edge
      for (let k = 0; k < 4; k++) fill(ctx, last.x - 3 + k, last.y + k, 7 - k * 2, 1, PAL.ui.bad);
    }
  }

  /** The tell: a "!" over a reporter who is about to look up from the notepad. */
  function tellMarks(s: Readonly<MediaState>): void {
    if (s.phase !== 'play') return;
    for (const r of s.reporters) {
      if (!r.tell) continue;
      // only for a reporter standing on screen (feet in view)
      if (!toStage(r.x, 0, r.z) || sp.y < 8 || sp.y > 284) continue;
      if (!toStage(r.x, 2.6, r.z)) continue;
      const x = clampX(sp.x - 6, 13);
      const y = Math.max(2, sp.y - 20);
      pixelPanel(ctx, x, y, 13, 18, PAL.marker[1]);
      drawText(ctx, '!', x + 4, y + 2, INK, { scale: 2 });
    }
  }

  function steerFrom(x: number, y: number): MediaInput {
    const dx = x - stick.cx;
    const dy = y - stick.cy;
    const d = Math.hypot(dx, dy);
    const kk = Math.min(1, d / STICK_DRAW);
    stick.kx = Math.round(stick.cx + (d > 0 ? (dx / d) * kk * STICK_DRAW : 0));
    stick.ky = Math.round(stick.cy + (d > 0 ? (dy / d) * kk * STICK_DRAW : 0));
    let m = Math.min(1, d / STICK_FULL);
    m = m < STICK_DEAD ? 0 : (m - STICK_DEAD) / (1 - STICK_DEAD);
    const vx = d > 0 ? (dx / d) * m : 0;
    const vy = d > 0 ? (dy / d) * m : 0;
    return { t: 'steer', x: Math.round(vx * 100) / 100, y: Math.round(vy * 100) / 100 };
  }

  return {
    input(e) {
      if (e.type === 'down') {
        stick.active = true;
        stick.cx = stick.kx = Math.round(e.x);
        stick.cy = stick.ky = Math.round(e.y);
        return { t: 'steer', x: 0, y: 0 };
      }
      if (e.type === 'move' && stick.active) return steerFrom(e.x, e.y);
      if (e.type === 'up') {
        stick.active = false;
        return { t: 'steer', x: 0, y: 0 };
      }
      return null;
    },

    render(s, alpha, t) {
      if (!built) build(s);
      const f = host.frame();
      const px = s.prevX + (s.x - s.prevX) * alpha;
      const pz = s.prevZ + (s.z - s.prevZ) * alpha;
      const py = onDeck(pz) ? DECK_Y : 0;
      const playing = s.phase === 'play';
      const caught = playing && spottedNow(s);
      me.root.position.set(px, py, pz);
      me.root.rotation.y = s.heading;
      me.update(t, playing ? s.moving : 0);
      ring.position.set(px, py + 0.02, pz);
      const wantO = caught || (playing && s.seen);
      if (wantO !== mouthO) {
        mouthO = wantO;
        me.setMouth(wantO ? 'o' : 'smile');
      }
      for (let i = 0; i < s.reporters.length; i++) {
        const r = s.reporters[i]!;
        const c = reporters[i];
        if (!c) continue;
        c.root.rotation.y = r.facing;
        // head down while scribbling; up again (with the notepad raised) for the tell
        c.head.rotation.x = r.scribbling && !r.tell ? 0.45 : 0;
        c.update(t, 0);
        // the tell: the notepad (and pen-camera) comes up
        if (r.tell) c.armR.rotation.x = -1.5;
        updateCone(s, i);
      }
      for (const g of fadeable) {
        const fade = g.z > pz - 1 && g.z < pz + 5.5 && Math.abs(g.x - px) < 2.6;
        if (fade === g.faded) continue;
        g.faded = fade;
        for (let k = 0; k < g.meshes.length; k++) {
          const m = g.meshes[k]!;
          const solid = g.solid[k]!;
          // cut, not see-through: a faded crown would tint you
          m.visible = !fade;
          void solid;
        }
      }
      if (s.phase === 'won') door.update(0, 1);

      // Camera: the player sits in the lower-middle with the route ahead above the thumb.
      camera.aspect = f.cssW / f.cssH;
      camera.fov = 44;
      camera.updateProjectionMatrix();
      const cx = px * 0.6;
      const cz = Math.max(pz, DOOR_Z + 8);
      camera.position.set(cx, 27, cz + 10.5);
      camera.lookAt(cx, 0, cz - 7);
      host.gl().render(scene, camera);

      // ---- 2D layer (stage coordinates)
      tellMarks(s);
      if (caught) knockbackMarker(s, px, py, pz);
      if (toStage(px, py + 2.75, pz)) {
        const top = tag('YOU', sp.x, sp.y, PAL.you[1], INK);
        if (caught) caption(CAPTION, sp.x, top);
      }
      if (playing) {
        // only before the first move (play-test: it came back mid-run and covered the path)
        if (s.firstInput < 0 && !stick.active && !caught) ghostHand(t);
        drawStickHint();
      }
    },

    dispose() {
      me?.dispose();
      reporters.forEach((c) => c.dispose());
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      for (const d of disposables) d.dispose();
    },
  };
}
