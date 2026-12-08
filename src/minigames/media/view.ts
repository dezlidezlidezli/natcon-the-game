/**
 * M4 Avoid student media: the view. The lake path, footbridge and Auditorium forecourt in the
 * shared low-res 3D pipeline (big-head characters, ink outlines, textured ground), with a thin 2D
 * layer on the stage for tags, bubbles, the distance counter and the ghost-hand demo.
 * Reads state; never mutates it. Rebuildable at any time from state.
 */
import * as THREE from 'three';
import { STEP_HZ } from '../../sim/minigame';
import {
  INK, PAL, centredText, drawText, fill, panel, sprite, drawSprite, textWidth, wrapText,
  type Ctx, type MinigameView, type ViewHost,
} from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, animateWater, box, building, col, doorMarker, groundPlane,
  groundShape, groundStrip, gumTree, hex, makeCharacter, noticeboard, pixelPanel, signBoard, speechBubble, tex,
  youRing, type Character, type GumTree,
} from '../../view/render';
import { GROUND, propId } from '../../view/render/props';
import { MEDIA_LINES } from '../../data/content/minigames';
import {
  CONE_HALF, CONE_RANGE, DOOR_Z, LAKE, SIDE_LAKE, metresLeft, rayDist, type MediaInput, type MediaState,
} from './sim';

const CONE_SEGS = 14;
const CONE_Y = 0.17;
const DECK_Y = 0.13;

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
  const bloc: Character[] = [];
  const trees: GumTree[] = [];
  /** Cover gums whose crowns fade when they would hide you from the camera. */
  const fadeable: { x: number; z: number; meshes: THREE.Mesh[]; faded: boolean }[] = [];
  let duck!: THREE.Group;
  let door!: ReturnType<typeof doorMarker>;
  const coneCalm = new THREE.MeshBasicMaterial({ color: hex(PAL.marker[0]), transparent: true, opacity: 0.45, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const coneHot = new THREE.MeshBasicMaterial({ color: hex(PAL.flyer[0]), transparent: true, opacity: 0.62, depthWrite: false, fog: false, side: THREE.DoubleSide });
  disposables.push(coneCalm, coneHot);

  // presentational timers (wall clock)
  let noCommentUntil = 0;
  let nowT = 0;
  let mouthHot = false;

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

  function build(s: Readonly<MediaState>): void {
    built = true;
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

    // reeds along the water
    const reed = col(PAL.leaf[1]);
    for (let i = 0; i < 26; i++) {
      const z = -7 - i * 0.9 - ((i * 7) % 3) * 0.2;
      const r = box(0.1, 0.5 + ((i * 5) % 4) * 0.12, 0.1, reed, SIDE_LAKE.edge - 0.35 - ((i * 3) % 4) * 0.15, 0.3, z, scene);
      r.rotation.z = (((i * 11) % 7) - 3) * 0.06;
    }

    // the footbridge: a low boardwalk deck with rails
    const deck = new THREE.Group();
    const plank = tex(TEX.wood());
    const len = LAKE.near - LAKE.far + 1.2;
    const midZ = (LAKE.near + LAKE.far) / 2;
    box(2.1, DECK_Y, len, plank, 0, DECK_Y / 2, midZ, deck);
    for (let i = 0; i < len; i += 1) box(2.15, 0.03, 0.1, col(PAL.wood[0]), 0, DECK_Y + 0.01, LAKE.near + 0.6 - i - 0.5, deck);
    const rail = col(PAL.wood[1]);
    for (const sx of [-1, 1]) {
      box(0.12, 0.12, len, rail, sx * 1.02, 1.05, midZ, deck);
      for (let z = 0; z <= len; z += 2) box(0.16, 1.0, 0.16, rail, sx * 1.02, 0.55, LAKE.near + 0.6 - z, deck);
    }
    LowResPipeline.mark(deck, propId(), OUTLINE.prop);
    scene.add(deck);

    // hedges on the far side of the path
    const hedgeM = tex(TEX.leafDark());
    const hedge = (x: number, z0: number, z1: number): void => {
      const h = box(1.1, 1.0, z0 - z1, hedgeM, x, 0.5, (z0 + z1) / 2, scene);
      LowResPipeline.mark(h, propId(), OUTLINE.tree);
    };
    hedge(5.3, 4, LAKE.near + 0.8);
    hedge(5.3, LAKE.far - 0.8, -60);
    hedge(-5.3, LAKE.far - 0.8, -60);

    // cover: gums and noticeboards from the sim
    for (const c of s.covers) {
      if (c.kind === 'gum') {
        const g = gumTree(Math.round(Math.abs(c.x * 31 + c.z * 17)) + 3, 0.85);
        g.root.position.set(c.x, 0, c.z);
        scene.add(g.root);
        trees.push(g);
        const crown = g.root.children.find((o) => (o as THREE.Group).isGroup);
        const meshes: THREE.Mesh[] = [];
        crown?.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.material = (m.material as THREE.Material).clone();
            meshes.push(m);
            disposables.push(m.material as THREE.Material);
          }
        });
        fadeable.push({ x: c.x, z: c.z, meshes, faded: false });
      } else if (c.kind === 'board') {
        const b = noticeboard();
        b.position.set(c.x, 0, c.z);
        b.rotation.y = c.rot;
        scene.add(b);
      }
    }
    // background bush
    const bush: [number, number, number][] = [
      [8, 2, 1.2], [9.5, -8, 1.4], [8.2, -20, 1.1], [9, -48, 1.3], [-8.5, -50, 1.2], [8.5, -57, 1.1], [-8.4, -58, 1.3], [-9.5, 3, 1.2], [10, -33, 1.0],
    ];
    for (const [x, z, k] of bush) {
      const g = gumTree(Math.round(Math.abs(x * 13 + z * 7)) + 1, k, true);
      g.root.position.set(x, 0, z);
      scene.add(g.root);
      trees.push(g);
    }

    // the Auditorium and the No Camera Zone
    const aud = building({ w: 16, h: 6.5, d: 8, wall: 'brick', roof: 'tan', storeys: 2, doorX: 0, sign: 'AUDITORIUM' });
    aud.position.set(0, 0, -67.2);
    scene.add(aud);
    const zone = signBoard(MEDIA_LINES.noCameraZone, 4.2, { bg: PAL.ui.badDark, fg: PAL.paper });
    zone.position.set(-3.6, 2.0, -61.2);
    scene.add(zone);
    const zoneBack = new THREE.Group();
    box(0.14, 2.0, 0.14, col(PAL.metal[0]), -5.3, 1.0, -61.3, zoneBack);
    box(0.14, 2.0, 0.14, col(PAL.metal[0]), -1.9, 1.0, -61.3, zoneBack);
    LowResPipeline.mark(zoneBack, propId(), OUTLINE.prop);
    scene.add(zoneBack);
    door = doorMarker();
    door.root.position.set(0, 0, DOOR_Z - 0.6);
    scene.add(door.root);

    // the food court behind you
    const coates = building({ w: 14, h: 4.5, d: 6, wall: 'concrete', roof: 'green', storeys: 1, doorX: 0, sign: 'FOOD COURT' });
    coates.position.set(0, 0, 9.5);
    coates.rotation.y = Math.PI;
    scene.add(coates);

    // a duck (it sees nothing; it is a duck)
    duck = new THREE.Group();
    box(0.55, 0.3, 0.32, col(PAL.mud[2]), 0, 0.15, 0, duck);
    box(0.24, 0.24, 0.24, col(PAL.leaf[1]), 0.28, 0.38, 0, duck);
    box(0.16, 0.07, 0.12, col(PAL.marker[0]), 0.46, 0.34, 0, duck);
    LowResPipeline.mark(duck, propId(), OUTLINE.prop);
    scene.add(duck);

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
    });
    for (let i = 0; i < 3; i++) {
      const c = makeCharacter({ kind: s.bloc.kind, seed: 40 + i * 5, pose: 'walk', tag: null });
      c.root.rotation.y = Math.PI;
      scene.add(c.root);
      bloc.push(c);
    }
  }

  const BLOC_OFF: readonly [number, number][] = [[-0.55, 0.35], [0.55, 0.15], [0, -0.55]];
  const onDeck = (z: number): boolean => z < LAKE.near + 0.6 && z > LAKE.far - 0.6;

  function updateCone(s: Readonly<MediaState>, i: number): void {
    const r = s.reporters[i];
    const m = cones[i];
    if (!r || !m) return;
    m.visible = !r.scribbling && s.phase === 'play';
    if (!m.visible) return;
    m.material = r.seeing ? coneHot : coneCalm;
    const pos = (m.geometry.attributes.position as THREE.BufferAttribute);
    pos.setXYZ(0, r.x, CONE_Y, r.z);
    for (let k = 0; k <= CONE_SEGS; k++) {
      const a = r.facing - CONE_HALF + (2 * CONE_HALF * k) / CONE_SEGS;
      const d = Math.max(0.3, rayDist(s.covers, r.x, r.z, a, CONE_RANGE));
      pos.setXYZ(k + 1, r.x + Math.sin(a) * d, CONE_Y, r.z + Math.cos(a) * d);
    }
    pos.needsUpdate = true;
  }

  // ---------------------------------------------------------------- 2D overlay helpers

  const v3 = new THREE.Vector3();
  function toStage(x: number, y: number, z: number): { x: number; y: number } | null {
    v3.set(x, y, z).project(camera);
    if (v3.z > 1 || Math.abs(v3.x) > 1.3 || Math.abs(v3.y) > 1.3) return null;
    const f = host.frame();
    const ux = ((v3.x * 0.5 + 0.5) * f.cssW) / f.ui.css;
    const uy = ((-v3.y * 0.5 + 0.5) * f.cssH) / f.ui.css;
    return { x: Math.round(ux - f.stage.x), y: Math.round(uy - f.stage.y) };
  }

  type Box = { x: number; y: number; w: number; h: number };
  let placed: Box[] = [];
  const hits = (b: Box): Box | undefined => placed.find((q) => b.x < q.x + q.w + 1 && b.x + b.w + 1 > q.x && b.y < q.y + q.h + 1 && b.y + b.h + 1 > q.y);
  /** Lift a box until it clears everything already placed this frame. */
  function settle(b: Box, sideways = false): Box {
    const q0 = sideways ? hits(b) : undefined;
    if (q0) {
      const right = { ...b, x: q0.x + q0.w + 3 };
      const left = { ...b, x: q0.x - b.w - 3 };
      if (right.x + right.w <= 179 && !hits(right)) b = right;
      else if (left.x >= 1 && !hits(left)) b = left;
    }
    for (let k = 0; k < 8; k++) {
      const q = hits(b);
      if (!q) break;
      b.y = q.y - b.h - 2;
    }
    placed.push(b);
    return b;
  }

  function tag(ctx: Ctx, text: string, x: number, y: number, bg: string, fg: string): Box {
    const w = textWidth(text) + 6;
    const h = 11;
    const tx = Math.max(1, Math.min(179 - w, x - (w >> 1)));
    const b = settle({ x: tx, y: y - h - 2, w, h }, true);
    const lx = Math.max(b.x + 2, Math.min(b.x + w - 3, x));
    if (b.x === tx && b.y === y - h - 2) fill(ctx, lx, b.y + h, 1, 2, INK);
    pixelPanel(ctx, b.x, b.y, w, h, bg);
    drawText(ctx, text, b.x + 3, b.y + 2, fg);
    return b;
  }

  /** A speech bubble above (x, y), lifted clear of other labels. */
  function bubble(ctx: Ctx, text: string, x: number, y: number, maxW: number): Box {
    const lines = wrapText(text, maxW - 8);
    const w = Math.max(...lines.map((l) => textWidth(l))) + 8;
    const h = lines.length * 10 + 5;
    const bx = Math.max(2, Math.min(178 - w, x - (w >> 1)));
    const b = settle({ x: bx, y: y - h - 4, w, h: h + 4 });
    return speechBubble(ctx, text, x, b.y + h + 4, maxW, { W: 180 });
  }

  function youArrow(ctx: Ctx, x: number, y: number, t: number): void {
    const bob = Math.floor(t * 3) % 2;
    const rows = ['#######', '.#####.', '..###..', '...#...'];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) if (rows[r]?.[k] === '#') fill(ctx, x - 3 + k, y - 6 + r + bob - 1, 1, 1, INK);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 7; k++) if (rows[r]?.[k] === '#' && k > r && k < 6 - r) fill(ctx, x - 3 + k, y - 6 + r + bob, 1, 1, PAL.you[2]);
  }

  function upArrow(ctx: Ctx, x: number, y: number, c: string): void {
    for (let r = 0; r < 6; r++) fill(ctx, x - r - 1, y + r, r * 2 + 3, 1, INK);
    for (let r = 1; r < 5; r++) fill(ctx, x - r, y + r, r * 2 + 1, 1, c);
    fill(ctx, x - 2, y + 6, 5, 6, INK);
    fill(ctx, x - 1, y + 5, 3, 6, c);
  }

  /** A tiny Auditorium door: the picture of the target. */
  function doorIcon(ctx: Ctx, x: number, y: number): void {
    fill(ctx, x, y, 12, 14, INK);
    fill(ctx, x + 1, y + 1, 10, 12, PAL.brick[2]);
    fill(ctx, x + 3, y + 4, 6, 9, PAL.glass[2]);
    fill(ctx, x + 3, y + 2, 6, 1, PAL.marker[2]);
    fill(ctx, x + 5, y + 4, 1, 9, INK);
  }

  /** The guide, pinned for the whole round: instruction, target picture, metres to go. */
  function guideBar(ctx: Ctx, s: Readonly<MediaState>, t: number): void {
    const x = 2;
    const y = 4;
    const w = 176;
    panel(ctx, { x, y, w, h: 22 }, PAL.ui.chip, { hi: PAL.ui.chipHi });
    doorIcon(ctx, x + 4, y + 4);
    drawText(ctx, 'Sneak to the doors', x + 20, y + 8, PAL.paper);
    const num = `${metresLeft(s)}m`;
    const nw = textWidth(num) * 2;
    drawText(ctx, num, x + w - nw - 12, y + 4, PAL.marker[2], { scale: 2 });
    const bob = Math.floor(t * 3) % 2;
    upArrow(ctx, x + w - 7, y + 5 - bob, PAL.marker[2]);
  }

  function hiddenBadge(ctx: Ctx, s: Readonly<MediaState>): void {
    const near = s.reporters.some((r) => !r.scribbling && Math.hypot(r.x - s.x, r.z - s.z) < CONE_RANGE + 1.5);
    const rising = s.meter > s.prevMeter;
    if (!rising && !near) return;
    const text = rising ? 'SEEN!' : 'HIDDEN';
    const w = textWidth(text) + 10;
    const x = 176 - w;
    const y = 29;
    panel(ctx, { x, y, w, h: 13 }, rising ? PAL.ui.bad : PAL.ui.good, { hi: rising ? PAL.flyer[0] : PAL.ui.goodDark });
    drawText(ctx, text, x + 5, y + 3, PAL.paper);
  }

  function ghostHand(ctx: Ctx, t: number): void {
    const k = (t % 1.5) / 1.5;
    const cx = 138;
    const cy = 250;
    // the stick ring it drags from
    for (let a = 0; a < 32; a++) {
      const ang = (a / 32) * Math.PI * 2;
      fill(ctx, Math.round(cx + Math.cos(ang) * 16), Math.round(cy + Math.sin(ang) * 16), 2, 2, PAL.paper);
    }
    const dy = Math.round(Math.min(1, k * 1.6) * -16);
    fill(ctx, cx - 4, cy + dy - 4, 9, 9, PAL.paper);
    drawSprite(ctx, HAND, cx - 6, cy + dy + 2, { scale: 2 });
    centredText(ctx, 'Drag up to walk', 132, 274, PAL.paper, { outline: INK });
  }

  return {
    input(e) {
      if (e.type === 'stick') return { t: 'steer', x: Math.round(e.x * 100) / 100, y: Math.round(e.y * 100) / 100 };
      return null;
    },

    render(s, alpha, t) {
      nowT = t;
      if (!built) build(s);
      const f = host.frame();
      animateWater(t);
      const px = s.prevX + (s.x - s.prevX) * alpha;
      const pz = s.prevZ + (s.z - s.prevZ) * alpha;
      const py = onDeck(pz) ? DECK_Y : 0;
      me.root.position.set(px, py, pz);
      me.root.rotation.y = s.heading;
      me.update(t, s.phase === 'play' ? s.moving : 0);
      ring.position.set(px, py + 0.02, pz);
      ring.scale.setScalar(1 + (Math.floor(t * 3) % 2) * 0.06);
      if (s.seen !== mouthHot) {
        mouthHot = s.seen;
        me.setMouth(s.seen ? 'o' : 'smile');
      }
      s.reporters.forEach((r, i) => {
        const c = reporters[i];
        if (!c) return;
        c.root.rotation.y = r.facing;
        c.head.rotation.x = r.scribbling ? 0.45 : 0;
        c.update(t, 0);
        updateCone(s, i);
      });
      bloc.forEach((c, i) => {
        const o = BLOC_OFF[i] ?? [0, 0];
        const z = s.bloc.z + o[1];
        c.root.position.set(s.bloc.x + o[0], onDeck(z) ? DECK_Y : 0, z);
        c.update(t + i * 0.3, 1);
      });
      duck.position.set(s.duck.x, 0.03 + (Math.floor(t * 2) % 2) * 0.03, s.duck.z);
      duck.rotation.y = Math.floor(t * 0.5) % 2 ? 0 : Math.PI;
      for (const g of trees) g.update(t);
      for (const f of fadeable) {
        const fade = f.z > pz - 1 && f.z < pz + 5.5 && Math.abs(f.x - px) < 2.6;
        if (fade === f.faded) continue;
        f.faded = fade;
        for (const m of f.meshes) {
          const mat = m.material as THREE.Material;
          mat.transparent = fade;
          mat.opacity = fade ? 0.35 : 1;
          mat.depthWrite = !fade;
          mat.needsUpdate = true;
          m.userData.noMask = fade;
        }
      }
      door.update(t, s.phase === 'won' ? 1 : 0);

      camera.aspect = f.cssW / f.cssH;
      camera.fov = 44;
      camera.updateProjectionMatrix();
      const cx = px * 0.6;
      const cz = Math.max(pz, DOOR_Z + 4);
      camera.position.set(cx, 25, cz + 12.5);
      camera.lookAt(cx, 0, cz - 5.5);
      host.gl().render(scene, camera);

      // ---- 2D layer (stage coordinates)
      const ctx = host.ctx;
      const playing = s.phase === 'play';
      placed = [{ x: 0, y: 0, w: 180, h: 28 }];
      // the opening line comes from the first reporter, as a bubble
      const opening = playing && s.firstInput >= 0 && s.tick - s.firstInput < 4 * STEP_HZ;
      // you first: your tag and your 'No comment!' never get covered
      const me2 = toStage(px, py + 2.75, pz);
      if (me2) {
        const b = tag(ctx, 'YOU', me2.x, me2.y, PAL.you[1], INK);
        youArrow(ctx, me2.x, b.y - 1, t);
        placed.push({ x: me2.x - 4, y: b.y - 8, w: 9, h: 7 });
        if (t < noCommentUntil && playing) bubble(ctx, `${MEDIA_LINES.noCommentChip}!`, me2.x, b.y - 8, 100);
      }
      // reporters, nearest first: tags, alerts and calls
      const order = s.reporters.map((r, i) => ({ r, i, p: toStage(r.x, 2.75, r.z) })).filter((e) => e.p && e.p.y >= 44 && e.p.y <= 300);
      order.sort((a, b) => (b.p?.y ?? 0) - (a.p?.y ?? 0));
      for (const { r, i, p } of order) {
        if (!p) continue;
        const box = tag(ctx, r.masthead, p.x, p.y, r.seeing ? PAL.ui.bad : PAL.media[0], PAL.paper);
        if (!playing) continue;
        if (r.seeing) {
          const blink = Math.floor(t * 6) % 2 === 0 || host.settings.reduceMotion;
          if (blink) drawText(ctx, '!', box.x + box.w + 2, box.y - 3, PAL.flyer[0], { scale: 2, outline: INK });
          bubble(ctx, r.call, p.x, box.y - 1, 110);
        } else if (opening && i === 0 && box.y > 50) {
          bubble(ctx, r.call, p.x, box.y - 1, 110);
        } else if (r.scribbling && box.y > 50) {
          bubble(ctx, 'scribble…', p.x, box.y - 1, 80);
        }
      }
      // door arrow when the doors are on screen
      if (playing) {
        const d = toStage(0, 3.4, DOOR_Z - 0.6);
        if (d && d.y > 34 && d.y < 280) upArrowDown(ctx, d.x, d.y - 8 + (Math.floor(t * 3) % 2) * 2);
      }

      if (playing) {
        guideBar(ctx, s, t);
        hiddenBadge(ctx, s);
        const idle = s.firstInput < 0 || s.tick - s.lastSteer > 4 * STEP_HZ;
        if (idle) ghostHand(ctx, t);
      } else if (s.phase === 'won') {
        panel(ctx, { x: 20, y: 44, w: 140, h: 28 }, PAL.marker[2], { border: INK, shadow: true });
        centredText(ctx, MEDIA_LINES.noCameraZone, 90, 54, INK);
      }
    },

    fx(name, data, s) {
      const p = toStage(s.x, 2.2, s.z);
      const at = p ?? { x: 90, y: 180 };
      if (name === 'bad') {
        host.kit.shake(1);
        host.kit.popup(140, 58, 'Seen!', 'bad');
      } else if (name === 'nocomment') {
        noCommentUntil = nowT + 1.6;
      } else if (name === 'good' && data?.passed !== undefined) {
        host.kit.popup(at.x, at.y - 30, 'Slipped past!', 'good');
      } else if (name === 'win') {
        host.kit.popup(at.x, at.y - 30, 'Unquoted!', 'good');
      } else if (name === 'quoted') {
        host.kit.shake(2);
        host.kit.popup(90, 70, 'Quoted! -3s', 'bad');
      }
    },

    dispose() {
      me?.dispose();
      reporters.forEach((c) => c.dispose());
      bloc.forEach((c) => c.dispose());
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      for (const d of disposables) d.dispose();
    },
  };
}

/** A bouncing down-arrow over the doors. */
function upArrowDown(ctx: Ctx, x: number, y: number): void {
  for (let r = 0; r < 6; r++) fill(ctx, x - (5 - r) - 1, y + r, (5 - r) * 2 + 3, 1, INK);
  for (let r = 0; r < 4; r++) fill(ctx, x - (4 - r), y + r + 1, (4 - r) * 2 + 1, 1, PAL.marker[2]);
  fill(ctx, x - 2, y - 6, 5, 7, INK);
  fill(ctx, x - 1, y - 5, 3, 6, PAL.marker[2]);
}
