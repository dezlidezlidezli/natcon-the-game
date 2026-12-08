/**
 * M3 Dining hall rush view. 3D: the lunch queue in Function Room 3 (big-head characters between
 * stanchions, the bain-marie and its trays at the front). 2D on top: the puzzle bubble over the
 * person ahead (who turns round to quiz you), three chunky answer buttons, the "AHEAD" counter
 * and the streak chip. Reads state only; rebuildable from state at any time.
 */
import * as THREE from 'three';
import { STEP_HZ } from '../../sim/minigame';
import {
  INK, PAL, drawText, fill, panel, textWidth, wrapText, fitText, sprite, drawSprite,
  type Ctx, type MinigameView, type ViewHost,
} from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, blobShadow, box, col, flat, groundPlane, makeCharacter, propId, signBoard, step, tex, worldTex, rect, px, youRing,
  placeLabel, type Character, type TagRect,
} from '../../view/render';
import { MINIGAMES } from '../../data/content/minigames';
import { LAYOUT, START_AHEAD, TRAYS, traysLeft, type DiningInput, type DiningState, type Person } from './sim';

const FLAVOUR = MINIGAMES.dining.flavour as Record<string, string>;

// ------------------------------------------------------------------ world layout (metres)

const SLOT = 1.9; // queue spacing
const COUNTER_Z = -1.5;
const slotX = (k: number, seed: number): number => (k % 2 ? 0.38 : -0.38) + ((seed % 7) - 3) * 0.03;
const slotZ = (k: number): number => k * SLOT;
/** Stage y the camera's look point lands on (between you and the person ahead). */
const LOOK_STAGE_Y = 165;
const CAM_OFF = new THREE.Vector3(0, 15, 16);

const WHY: Record<string, string> = {
  lanyard: 'Wrong lanyard!',
  change: 'Wrong change!',
  tray: 'Wrong tray!',
  chant: 'Wrong chant!',
  slow: 'Too slow!',
};

const SWATCH: Record<string, string> = {
  Orange: PAL.marker[0],
  Green: PAL.grassroots[1],
  Blue: PAL.flyer[2],
  Purple: PAL.media[1],
};

// A pointing hand for the ghost demo (o outline, p skin, s cuff).
const HAND = sprite(
  [
    '...oo.....',
    '..oppo....',
    '..oppo....',
    '..opooooo.',
    '..oppopopo',
    'ooopppppo.',
    'opopppppo.',
    'oppppppppo',
    '.oppppppo.',
    '..ossssso.',
    '..ossssso.',
    '..ooooooo.',
  ],
  { o: INK, p: PAL.skin[0], s: PAL.you[1] },
);

// ------------------------------------------------------------------ the scene

interface Actor {
  person: Person;
  ch: Character;
  x: number;
  z: number;
  /** Sideways step while overtaking (eases back to 0). */
  side: number;
  face: number;
  mouth: string;
  posed?: boolean;
}

/** Concatenate indexed geometries (position, normal, uv), already in place. */
function mergeGeometries(geos: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let base = 0;
  for (const g of geos) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n ? n.getX(i) : 0, n ? n.getY(i) : 1, n ? n.getZ(i) : 0);
      uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) idx.push(base + i);
    base += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

/**
 * Bake a static prop group into one mesh per look (colour / texture), so a room full of posts,
 * ropes, tables and chairs costs a handful of draw calls. Everything gets one outline id.
 */
function mergeStatic(parts: THREE.Object3D, id: number, prio: number): THREE.Group {
  parts.updateMatrixWorld(true);
  const groups = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  parts.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshToonMaterial;
    const key = `${mat.type}|${mat.color?.getHex()}|${mat.map?.uuid ?? ''}|${mat.transparent}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { mat, geos: [] }));
    const geo = m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    g.geos.push(geo);
    m.geometry.dispose();
  });
  const out = new THREE.Group();
  for (const { mat, geos } of groups.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
    if (mat.transparent) mesh.userData.noMask = true;
    else LowResPipeline.mark(mesh, id, prio);
    out.add(mesh);
    geos.forEach((g) => g.dispose());
  }
  return out;
}

/** A lanyard (two straps and a big card) to hang on the person ahead. */
function makeLanyard(): { root: THREE.Group; setColour(c: string): void } {
  const root = new THREE.Group();
  // Palette materials are shared and cached: swap materials, never recolour one.
  const straps = [
    box(0.08, 0.46, 0.05, col(PAL.paper), -0.14, 1.33, 0.22, root),
    box(0.08, 0.46, 0.05, col(PAL.paper), 0.14, 1.33, 0.22, root),
  ];
  (straps[0] as THREE.Mesh).rotation.z = -0.35;
  (straps[1] as THREE.Mesh).rotation.z = 0.35;
  box(0.34, 0.34, 0.05, col(PAL.paper), 0, 1.02, 0.23, root);
  LowResPipeline.mark(root, propId(), OUTLINE.prop);
  return {
    root,
    setColour(c) {
      for (const m of straps) m.material = col(c);
    },
  };
}

export function createDiningView(host: ViewHost): MinigameView<DiningState, DiningInput> {
  const gl = host.gl();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAL.wood[0]);
  scene.fog = new THREE.Fog(PAL.wood[0], 26, 44);
  scene.add(new THREE.AmbientLight(0xffffff, 0.7 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.34 * Math.PI);
  sun.position.set(-5, 12, 7);
  scene.add(sun);

  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(o: T): T => {
    disposables.push(o);
    return o;
  };

  // Floor: parquet for the room, a carpet runner down the queue lane.
  const carpet = keep(
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.concrete[1]);
      rect(g, 0, 0, 16, 1, PAL.concrete[0]);
      rect(g, 0, 8, 16, 1, PAL.concrete[0]);
      for (const [x, y] of [[3, 4], [11, 12], [7, 2], [14, 7]] as const) px(g, x, y, PAL.concrete[2]);
    }),
  );
  const floor = groundPlane(60, 80, tex(TEX.wood()), 0);
  floor.position.z = 10;
  scene.add(floor);
  const lane = groundPlane(2.6, 40, step({ map: carpet }), 0.02, { id: 100, prio: OUTLINE.path });
  lane.position.z = 17;
  scene.add(lane);

  // Stanchions with rope both sides of the lane.
  const post = col(PAL.metal[2]);
  const rope = col(PAL.metal[0]);
  const stanchions = new THREE.Group();
  for (const sx of [-1.55, 1.55]) {
    for (let z = 0; z <= 30; z += 3) {
      box(0.12, 1.0, 0.12, post, sx, 0.5, z, stanchions);
      box(0.3, 0.06, 0.3, post, sx, 0.03, z, stanchions);
      if (z < 30) box(0.06, 0.08, 3, rope, sx, 0.88, z + 1.5, stanchions);
    }
  }
  scene.add(mergeStatic(stanchions, propId(), OUTLINE.prop));

  // The back wall, sign and the bain-marie.
  const wall = box(40, 5, 0.6, tex(TEX.brick()), 0, 2.5, COUNTER_Z - 3.2);
  scene.add(wall);
  const sign = signBoard('FUNCTION ROOM 3', 6);
  sign.position.set(0, 3.6, COUNTER_Z - 2.85);
  scene.add(sign);
  const lunch = signBoard('LUNCH 12:00', 3.4, { bg: PAL.ui.chip, fg: PAL.paper });
  lunch.position.set(5.2, 2.4, COUNTER_Z - 2.85);
  scene.add(lunch);

  const counter = new THREE.Group();
  box(6.4, 0.95, 1.1, col(PAL.metal[1]), 0, 0.48, 0, counter);
  box(6.6, 0.1, 1.3, col(PAL.metal[2]), 0, 0.98, 0, counter);
  box(6.4, 0.08, 0.1, col(PAL.metal[0]), 0, 1.45, 0.55, counter); // sneeze guard rail
  counter.position.z = COUNTER_Z;
  scene.add(mergeStatic(counter, propId(), OUTLINE.prop));
  const FOOD = [PAL.grass[2], PAL.leaf[2], PAL.brick[3], PAL.path[2], PAL.grass[2], PAL.leaf[2], PAL.brick[3], PAL.path[2]];
  const trays: THREE.Mesh[] = [];
  for (let i = 0; i < TRAYS; i++) {
    const tr = box(0.7, 0.26, 0.9, col(FOOD[i] as string), -2.75 + i * 0.786, 1.15, COUNTER_Z);
    LowResPipeline.mark(tr, propId(), OUTLINE.prop);
    scene.add(tr);
    trays.push(tr);
  }
  const steamMat = flat({ color: new THREE.Color(PAL.paper), transparent: true, opacity: 0.55, depthWrite: false });
  const steam: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const m = box(0.18, 0.18, 0.18, steamMat, -2.4 + i * 1.2, 1.4, COUNTER_Z);
    m.userData.noMask = true;
    scene.add(m);
    steam.push(m);
  }
  // A server behind the counter.
  const server = makeCharacter({ kind: 'secretariat', seed: 41, pose: 'papers', tag: null });
  server.root.position.set(0, 0, COUNTER_Z - 1.4);
  scene.add(server.root);

  // Round tables either side (fill the room).
  const tableTop = col(PAL.paper);
  const tableLeg = col(PAL.metal[0]);
  const chair = col(PAL.wood[1]);
  const room = new THREE.Group();
  const shadows = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      const top = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.12, 8), tableTop);
      top.position.y = 0.8;
      g.add(top);
      box(0.14, 0.8, 0.14, tableLeg, 0, 0.4, 0, g);
      box(0.55, 0.5, 0.55, chair, 1.4, 0.25, 0, g);
      box(0.55, 0.5, 0.55, chair, -1.4, 0.25, 0, g);
      box(0.1, 0.3, 0.3, col(PAL.paper), 0.3, 0.95, 0.2, g); // a stack of motions, untitled
      g.position.set(sx * (4.6 + (i % 2) * 0.8), 0, 2 + i * 5);
      room.add(g);
      const sh = blobShadow(1.2, 1.0);
      sh.position.set(g.position.x, sh.position.y, g.position.z);
      shadows.add(sh);
    }
  }
  scene.add(mergeStatic(room, propId(), OUTLINE.prop));
  scene.add(mergeStatic(shadows, 0, 0));
  const lanyard = makeLanyard();

  const ring = youRing();
  scene.add(ring);

  // ---------------------------------------------------------------- actors

  const actors = new Map<number, Actor>();
  function actorFor(p: Person, k: number): Actor {
    let a = actors.get(p.id);
    if (!a) {
      const you = p.id === 0;
      const ch = makeCharacter({
        kind: p.kind,
        seed: p.seed,
        look: you ? host.look : undefined,
        player: you,
        tag: you ? (host.name ? host.name.toUpperCase().slice(0, 10) : 'YOU') : undefined,
        pose: p.kind === 'media' ? 'notepad' : 'idle',
      });
      scene.add(ch.root);
      a = { person: p, ch, x: slotX(k, p.seed), z: slotZ(k), side: 0, face: Math.PI, mouth: 'smile' };
      actors.set(p.id, a);
    }
    return a;
  }

  const camera = new THREE.PerspectiveCamera(44, 1, 0.5, 80);
  const look = new THREE.Vector3();
  let camZ = slotZ(START_AHEAD);
  let lastT = -1;
  const v = new THREE.Vector3();
  let youStage = { x: 90, y: 140 };

  function toStage(obj: THREE.Object3D): { x: number; y: number } | null {
    const f = host.frame();
    obj.getWorldPosition(v);
    v.project(camera);
    if (v.z > 1) return null;
    const ux = ((v.x + 1) / 2) * f.cssW / f.ui.css;
    const uy = ((1 - v.y) / 2) * f.cssH / f.ui.css;
    return { x: Math.round(ux - f.stage.x), y: Math.round(uy - f.stage.y) };
  }

  // ---------------------------------------------------------------- 3D update

  function update3d(s: Readonly<DiningState>, t: number, dt: number): void {
    const you = s.ahead;
    const slip = s.last && s.last.kind === 'slip' && s.tick - s.last.tick < 40;
    const bump = s.last && s.last.kind !== 'slip' && s.tick - s.last.tick < 40;
    for (let k = 0; k < s.line.length; k++) {
      const p = s.line[k] as Person;
      const visible = k >= you - 4 && k <= you + 1; // at most 7 people on screen
      const existing = actors.get(p.id);
      if (!visible && !existing) continue;
      const a = actorFor(p, k);
      a.ch.root.visible = visible;
      const tx = slotX(k, p.seed);
      const tz = slotZ(k);
      const dz = tz - a.z;
      const moving = Math.abs(dz) > 0.02;
      const stepZ = Math.sign(dz) * Math.min(Math.abs(dz), 4.2 * dt);
      a.z += stepZ;
      a.x += (tx - a.x) * Math.min(1, dt * 8);
      // Overtaking: the mover steps out sideways and back in.
      let side = 0;
      if (moving) {
        const prog = 1 - Math.min(1, Math.abs(dz) / SLOT);
        const k2 = Math.sin(Math.PI * prog);
        if (p.id === 0) side = slip ? 0.95 * k2 : -0.95 * k2;
        else side = slip ? -0.25 * k2 : 0.25 * k2;
      }
      a.side = side;
      a.ch.root.position.set(a.x + a.side, 0, a.z);
      // Facing: everyone faces the food; the person ahead turns round to quiz you.
      let face = Math.PI;
      if (k === you - 1 && s.puzzle && !moving) face = 0;
      if (moving && p.id === 0) face = dz < 0 ? Math.PI + (slip ? -0.5 : 0) : 0;
      if (s.phase === 'arrive' && p.id === 0) face = Math.PI;
      a.face += (face - a.face) * Math.min(1, dt * 14);
      a.ch.root.rotation.y = a.face;
      let mouth = 'smile';
      if (k === you - 1 && s.puzzle) mouth = 'o';
      if (p.id === 0) mouth = bump ? 'flat' : slip || s.phase === 'arrive' ? 'smile' : 'flat';
      if (p.id === s.last?.passed && s.tick - (s.last?.tick ?? 0) < 60) mouth = s.last?.kind === 'slip' ? 'o' : 'smile';
      if (mouth !== a.mouth) {
        a.mouth = mouth;
        a.ch.setMouth(mouth as 'smile' | 'flat' | 'shout' | 'o');
      }
      if (p.id === 0 && s.phase === 'arrive') a.ch.pose = 'cheer';
      // Still by default: only movers, you and the person quizzing you animate.
      if (moving || p.id === 0 || k === you - 1 || !a.posed) {
        a.ch.update(moving || s.phase === 'arrive' ? t : 0, moving ? 1 : 0);
        a.posed = true;
      }
    }
    // The person ahead wears the lanyard the puzzle is about.
    const aheadP = s.line[you - 1];
    const lanyardOn = s.puzzle?.kind === 'lanyard' && aheadP ? actors.get(aheadP.id) : undefined;
    if (lanyardOn) {
      const m = /: ([A-Z]+)$/.exec(s.puzzle!.prompt);
      const name = m ? (m[1] as string).charAt(0) + (m[1] as string).slice(1).toLowerCase() : '';
      lanyard.setColour(SWATCH[name] ?? PAL.metal[2]);
      if (lanyard.root.parent !== lanyardOn.ch.body) lanyardOn.ch.body.add(lanyard.root);
    } else lanyard.root.removeFromParent();
    server.update(t, 0);
    const me = actors.get(0);
    if (me) {
      ring.position.set(me.ch.root.position.x, ring.position.y, me.ch.root.position.z);
      ring.scale.setScalar(1);
      camZ += (me.z - camZ) * Math.min(1, dt * 2.5);
    }
    // Trays empty as the clock runs; steam rises in steps while it's hot.
    const left = traysLeft(s);
    trays.forEach((tr, i) => (tr.visible = i < left));
    const hot = s.tick < s.end * 0.67 || s.arrivedAt >= 0;
    steam.forEach((m, i) => {
      const ph = (Math.floor(t) + i * 3) % 6;
      m.visible = !host.settings.reduceMotion && hot && i % 2 === 0 && i * 1.6 < left * 1.1;
      m.position.y = 1.35 + ph * 0.18;
      m.position.x = -2.4 + i * 1.2 + (ph % 2) * 0.08;
    });

    const f = host.frame();
    camera.aspect = f.cssW / f.cssH;
    look.set(0, 0.6, camZ - SLOT * 0.7);
    camera.position.copy(look).add(CAM_OFF);
    camera.lookAt(look);
    const py = (f.stage.y + LOOK_STAGE_Y) * f.ui.css;
    camera.setViewOffset(f.cssW, f.cssH, 0, f.cssH / 2 - py, f.cssW, f.cssH);
    camera.updateProjectionMatrix();
    gl.render(scene, camera);
  }

  // ---------------------------------------------------------------- 2D

  function nameTag(ctx: Ctx, text: string, bg: string, fg: string, r: TagRect): void {
    panel(ctx, { x: r.x, y: r.y, w: r.w, h: r.h }, bg);
    drawText(ctx, text, r.x + 3, r.y + 2, fg);
  }

  function bubbleSize(s: Readonly<DiningState>): { lines: string[]; w: number; h: number } {
    const lines = wrapText(s.puzzle!.prompt, 144);
    const w = Math.max(96, Math.max(...lines.map((l) => textWidth(l))) + 14);
    return { lines, w, h: lines.length * 11 + 15 };
  }

  function bubble(ctx: Ctx, s: Readonly<DiningState>, head: { x: number; y: number }, r: TagRect, lines: string[]): void {
    const { x: bx, y: by, w, h } = r;
    panel(ctx, { x: bx, y: by, w, h }, PAL.paper, { hi: PAL.path[3], lo: PAL.path[1], shadow: true });
    // tail
    const tx = Math.max(bx + 6, Math.min(bx + w - 7, head.x));
    fill(ctx, tx - 3, by + h - 1, 7, 1, PAL.paper);
    fill(ctx, tx - 2, by + h, 5, 1, PAL.paper);
    fill(ctx, tx - 1, by + h + 1, 3, 1, PAL.paper);
    fill(ctx, tx, by + h + 2, 1, 1, PAL.paper);
    fill(ctx, tx - 4, by + h - 1, 1, 1, INK);
    fill(ctx, tx + 4, by + h - 1, 1, 1, INK);
    fill(ctx, tx - 3, by + h, 1, 1, INK);
    fill(ctx, tx + 3, by + h, 1, 1, INK);
    fill(ctx, tx - 2, by + h + 1, 1, 1, INK);
    fill(ctx, tx + 2, by + h + 1, 1, 1, INK);
    fill(ctx, tx - 1, by + h + 2, 1, 1, INK);
    fill(ctx, tx + 1, by + h + 2, 1, 1, INK);
    fill(ctx, tx, by + h + 3, 1, 1, INK);
    lines.forEach((l, i) => drawText(ctx, l, bx + ((w - textWidth(l)) >> 1), by + 4 + i * 11, INK));
    void s;
  }

  function buttons(ctx: Ctx, s: Readonly<DiningState>, t: number): void {
    const p = s.puzzle;
    const last = s.last;
    const showLast = !p && last && s.tick - last.tick < 40;
    const opts = p ? p.options : showLast ? last.options : null;
    void t;
    LAYOUT.buttons.forEach((r0, i) => {
      let r = r0;
      if (!opts) {
        panel(ctx, r, PAL.path[1], { hi: PAL.path[2], lo: PAL.path[0] });
        drawText(ctx, '...', r.x + ((r.w - textWidth('...')) >> 1), r.y + 11, PAL.path[0]);
        return;
      }
      let face: string = PAL.paper;
      let fg: string = INK;
      let pressed = false;
      if (showLast && last) {
        if (i === last.answer) {
          face = PAL.ui.good;
          fg = PAL.paper;
        } else if (i === last.picked) {
          face = PAL.ui.bad;
          fg = PAL.paper;
        } else {
          face = PAL.path[1];
          fg = PAL.path[0];
        }
        pressed = i === last.picked;
      }
      // pulsing marker outline on live answers
      if (p) {
        const c = PAL.marker[1];
        fill(ctx, r.x - 2, r.y - 1, r.w + 4, r.h + 3, c);
        fill(ctx, r.x - 1, r.y - 2, r.w + 2, r.h + 5, c);
      }
      const y = r.y + (pressed ? 1 : 0);
      const wiggle = showLast && last && i === last.picked && i !== last.answer && !host.settings.reduceMotion && s.tick - last.tick < 14 ? ((s.tick >> 2) % 2 ? 1 : -1) : 0;
      r = { ...r, x: r.x + wiggle };
      if (!pressed) fill(ctx, r.x + 1, r.y + r.h, r.w - 2, 2, INK);
      panel(ctx, { x: r.x, y, w: r.w, h: r.h }, face, { hi: showLast ? undefined : PAL.path[3], lo: showLast ? undefined : PAL.path[1] });
      const label = fitText(opts[i] as string, r.w - 24);
      const sw = SWATCH[label];
      const scale = textWidth(label) * 2 <= r.w - (sw ? 44 : 20) ? 2 : 1;
      const tw = textWidth(label) * scale + (sw ? 20 : 0);
      let x = r.x + ((r.w - tw) >> 1);
      if (sw) {
        panel(ctx, { x, y: y + 7, w: 14, h: 14 }, sw);
        x += 20;
      }
      drawText(ctx, label, x, y + ((r.h - 7 * scale) >> 1), fg, { scale });
      if (showLast && last && i === last.answer) drawText(ctx, '✓', r.x + r.w - 14, y + 10, PAL.paper);
      if (showLast && last && i === last.picked && i !== last.answer) drawText(ctx, '✗', r.x + r.w - 14, y + 10, PAL.paper);
    });
  }

  /** The one attention cue: before the first touch, or after 5 s stuck on a puzzle. */
  function stuckCue(s: Readonly<DiningState>): boolean {
    const p = s.puzzle;
    if (!p) return false;
    return !s.touched || s.tick - p.t0 >= 5 * STEP_HZ;
  }

  function ghostHand(ctx: Ctx, s: Readonly<DiningState>, t: number): void {
    const p = s.puzzle;
    if (!p || !stuckCue(s)) return;
    const target = LAYOUT.buttons[p.answer]!;
    const ph = host.settings.reduceMotion ? 0.7 : (t % 2) / 2;
    const tx = target.x + target.w - 22;
    const ty = target.y + 14;
    const sx = 150;
    const sy = 150;
    let x = tx;
    let y = ty;
    if (ph < 0.45) {
      const k = Math.floor((ph / 0.45) * 6) / 6;
      x = sx + (tx - sx) * k;
      y = sy + (ty - sy) * k;
    }
    const press = ph > 0.55 && ph < 0.8;
    drawSprite(ctx, HAND, Math.round(x), Math.round(y + (press ? 2 : 0)), { scale: 2 });
  }

  /** The pinned one-line guide (rule 8a): small, static, on for the whole round. */
  function guideStrip(ctx: Ctx): void {
    const txt = 'Tap the answer!';
    panel(ctx, { x: 4, y: 2, w: 98, h: 18 }, PAL.paper, { hi: PAL.path[3], lo: PAL.path[1] });
    drawText(ctx, fitText(txt, 90), 9, 7, INK);
  }

  /** The one progress counter: people still ahead of you. */
  function counterPanel(ctx: Ctx, s: Readonly<DiningState>): void {
    const n = String(s.ahead);
    const w = 72;
    panel(ctx, { x: 104, y: 2, w, h: 18 }, PAL.ui.chip, { hi: PAL.ui.chipHi });
    const nw = textWidth(n) * 2;
    const total = nw + 4 + textWidth('AHEAD');
    const x0 = 104 + ((w - total) >> 1);
    drawText(ctx, n, x0, 4, PAL.marker[2], { scale: 2 });
    drawText(ctx, 'AHEAD', x0 + nw + 4, 8, PAL.paper);
  }

  return {
    input(e) {
      if (e.type === 'down') return { t: 'down', x: e.x, y: e.y };
      return null;
    },

    render(s, _alpha, t) {
      const dt = lastT < 0 ? 1 : Math.min(0.1, t - lastT);
      lastT = t;
      update3d(s, t, dt);
      const ctx = host.ctx;
      // Labels never cover labels: the pinned guide and counters own their slots, then the
      // puzzle bubble, the tag of the person ahead and the YOU tag are placed around them.
      const placed: TagRect[] = [{ x: 4, y: 2, w: 172, h: 19 }];
      const bounds: TagRect = { x: 2, y: 0, w: 176, h: LAYOUT.buttons[0]!.y - 4 };
      const me = actors.get(0);
      if (me) {
        const pt = toStage(me.ch.anchor);
        if (pt) {
          youStage = pt;
          const label = 'YOU';
          const w = textWidth(label) + 6;
          const r = placeLabel(pt.x - (w >> 1), pt.y - 14, w, 11, placed, bounds);
          if (r) {
            placed.push(r);
            nameTag(ctx, label, PAL.you[0], PAL.paper, r);
            const bob = 0;
            fill(ctx, r.x + (w >> 1) - 2, r.y + 11 + bob, 5, 1, INK);
            fill(ctx, r.x + (w >> 1) - 1, r.y + 12 + bob, 3, 1, PAL.you[2]);
            fill(ctx, r.x + (w >> 1), r.y + 13 + bob, 1, 1, INK);
          }
        }
      }
      const ahead = s.line[s.ahead - 1];
      if (ahead && s.phase === 'play' && s.puzzle) {
        const a = actors.get(ahead.id);
        const head = a ? toStage(a.ch.anchor) : null;
        if (head) {
          const b = bubbleSize(s);
          const bR = placeLabel(head.x - (b.w >> 1), head.y - b.h - 8, b.w, b.h, placed, bounds);
          if (bR) {
            placed.push(bR);
            bubble(ctx, s, { x: head.x, y: head.y }, bR, b.lines);
          }
        }
      }
      guideStrip(ctx);
      counterPanel(ctx, s);
      buttons(ctx, s, t);
      ghostHand(ctx, s, t);
    },

    fx(name, data, s) {
      const k = host.kit;
      const at = { x: Math.max(44, Math.min(136, youStage.x + 30)), y: Math.max(70, Math.min(166, youStage.y + 34)) };
      if (name === 'good') {
        const pts = Number(data?.points ?? 0);
        k.popup(at.x, at.y, pts > 0 ? `+${pts}` : 'Back in!', 'good');
        k.haptic('light');
      } else if (name === 'bad') {
        k.popup(at.x, at.y, WHY[String(data?.why)] ?? 'Bumped back!', 'bad');
        k.haptic('medium');
      } else if (name === 'stray') {
        k.popup(90, LAYOUT.buttons[0]!.y - 8, 'Tap an answer', 'info');
      } else if (name === 'deal') {
        // quiet: a new puzzle arrives without a sound
      } else if (name === 'flavour') {
        // faction flavour is cosmetic: one dry line at the start
        const line = FLAVOUR[s.faction];
        if (line) k.toast(line, 'info');
      } else if (name === 'low') {
        k.toast('Trays running low.', 'bad');
      } else if (name === 'win') {
        k.toast('Bain-marie reached.', 'good');
      } else if (name === 'lose') {
        k.toast('The trays ran out.', 'bad');
      }
    },

    dispose() {
      lanyard.root.removeFromParent();
      lanyard.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      for (const a of actors.values()) a.ch.dispose();
      actors.clear();
      server.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      for (const d of disposables) d.dispose();
    },
  };
}
