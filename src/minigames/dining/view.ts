/**
 * M3 Dining hall rush view. 3D: the lunch queue in Function Room 3 (big-head characters between
 * stanchions, the bain-marie and its trays at the front). 2D on top: the puzzle bubble over the
 * person ahead (who turns round to quiz you), three chunky answer buttons, the "AHEAD" counter
 * and the streak chip. Reads state only; rebuildable from state at any time.
 */
import * as THREE from 'three';
import {
  INK, PAL, drawText, fill, panel, textWidth, wrapText, fitText, sprite, drawSprite,
  type Ctx, type MinigameView, type ViewHost,
} from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, blobShadow, box, col, flat, groundPlane, makeCharacter, propId, step, tex, worldTex, rect, px, youRing,
  placeLabel, type Character, type TagRect,
} from '../../view/render';
import { START_AHEAD, buttonsFor, TRAYS, queueHolds, slipBar, traysLeft, type DiningInput, type DiningState, type Person } from './sim';


// ------------------------------------------------------------------ world layout (metres)

const SLOT = 1.9; // queue spacing
const COUNTER_Z = -1.5;
/** Single file: each person keeps their own small sideways offset, so nobody zigzags as the line moves. */
const slotX = (_k: number, seed: number): number => ((seed % 7) - 3) * 0.04;
const slotZ = (k: number): number => k * SLOT;
/** Stage y the camera's look point lands on (between you and the person ahead). */
const LOOK_STAGE_Y = 74;
/** With four answers the card sits higher: the camera looks a little higher too, so you stay in view. */
const LOOK_STAGE_Y4 = 50;
const CAM_OFF = new THREE.Vector3(0, 15, 16);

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
  let lookY = -1;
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
    const n = s.puzzle?.options.length ?? s.last?.options.length ?? 3;
    const target = n === 4 ? LOOK_STAGE_Y4 : LOOK_STAGE_Y;
    lookY = lookY < 0 || host.settings.reduceMotion ? target : lookY + (target - lookY) * Math.min(1, dt * 4);
    const py = (f.stage.y + lookY) * f.ui.css;
    camera.setViewOffset(f.cssW, f.cssH, 0, f.cssH / 2 - py, f.cssW, f.cssH);
    camera.updateProjectionMatrix();
    gl.render(scene, camera);
  }

  // ---------------------------------------------------------------- 2D

  function nameTag(ctx: Ctx, text: string, bg: string, fg: string, r: TagRect): void {
    panel(ctx, { x: r.x, y: r.y, w: r.w, h: r.h }, bg);
    drawText(ctx, text, r.x + 3, r.y + 2, fg);
  }

  function buttons(ctx: Ctx, s: Readonly<DiningState>, t: number): void {
    const p = s.puzzle;
    const last = s.last;
    // Between questions the last answers stay up with their marks (never a placeholder).
    const showLast = !p && !!last;
    const opts = p ? p.options : showLast ? last.options : null;
    void t;
    if (!opts) return;
    const rects = buttonsFor(opts.length);
    const allBig = opts.every((o) => textWidth(fitText(o, rects[0]!.w - 24)) * 2 <= rects[0]!.w - 20);
    rects.forEach((r0, i) => {
      let r = r0;
      let face: string = PAL.paper;
      let fg: string = INK;
      let pressed = false;
      // Before the first step (during the 3-2-1) taps are not taken: the buttons look disabled.
      if (p && s.tick === 0) {
        face = PAL.path[1];
        fg = PAL.path[0];
      }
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
      if (p && s.tick > 0) {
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
      // One text size for all three, so a long label never gives the answer away.
      const scale = allBig ? 2 : 1;
      const x = r.x + ((r.w - textWidth(label) * scale) >> 1);
      drawText(ctx, label, x, y + ((r.h - 7 * scale) >> 1), fg, { scale });
      const my = y + ((r.h - 7) >> 1);
      if (showLast && last && i === last.answer) drawText(ctx, '✓', r.x + r.w - 14, my, PAL.paper);
      if (showLast && last && i === last.picked && i !== last.answer) drawText(ctx, '✗', r.x + r.w - 14, my, PAL.paper);
    });
  }

  /** The ghost hand: one hand, still, on question one until the first touch. Its fingertip is on
   *  the right answer's bottom-right corner, beside the label, never over its words (play-test). */
  function ghostHand(ctx: Ctx, s: Readonly<DiningState>): void {
    const p = s.puzzle;
    if (!p || !s.demo || s.puzzlesDealt !== 1) return;
    const b = buttonsFor(p.options.length)[p.answer]!;
    // the fingertip is sprite pixel (3.5, 0), x2
    drawSprite(ctx, HAND, b.x + b.w - 14, b.y + b.h - 8, { scale: 2 });
  }

  const TOP_Y = 5;

  /** Two short lines ("12 people" / "ahead"), so the chip stays narrow and off the queue at 320. */
  function counterLines(s: Readonly<DiningState>): [string, string] {
    return s.ahead >= 2 ? [`${s.ahead} people`, 'ahead'] : s.ahead === 1 ? ['1 person', 'ahead'] : ["You're", 'next!'];
  }

  /**
   * The one pinned counter: "5 people / ahead" down to "You're / next!". A compact chip in the
   * top-left corner, clear of the queue lane, so it never hides the people ahead of you.
   */
  function counterRect(s: Readonly<DiningState>): TagRect {
    const [a, b] = counterLines(s);
    const w = Math.max(textWidth(a), textWidth(b)) + 6;
    return { x: 2, y: TOP_Y, w, h: 24 };
  }

  /** When the count changes the chip eases in from 3 px (down when you lose a place): no flash. */
  let shownAhead = -1;
  let changedAt = -1;
  let changeDir = 0;
  function counterPanel(ctx: Ctx, s: Readonly<DiningState>): void {
    if (shownAhead >= 0 && s.ahead !== shownAhead) {
      changeDir = s.ahead > shownAhead ? 1 : -1;
      changedAt = s.tick;
    }
    shownAhead = s.ahead;
    const k = changedAt < 0 || host.settings.reduceMotion ? 1 : Math.min(1, (s.tick - changedAt) / 24);
    const r0 = counterRect(s);
    const r = { ...r0, y: r0.y - Math.round(changeDir * 3 * (1 - k) * (1 - k)) };
    panel(ctx, r, PAL.ui.chip, { hi: PAL.ui.chipHi });
    counterLines(s).forEach((t, i) => drawText(ctx, t, r.x + ((r.w - textWidth(t)) >> 1), r.y + 4 + i * 10, PAL.paper));
  }

  /** The question panel, directly above the buttons (never over the queue). */
  /** Two lines of question (every prompt fits two: dining.test.ts), then the 8 px queue bar. */
  const BAR_H = 8;
  const Q_H = 2 * 11 + 6 + 7 + BAR_H + 5;
  /** Directly above whichever button stack is up (three or four answers). */
  const qRect = (n: number): TagRect => ({ x: 4, y: buttonsFor(n)[0]!.y - 6 - Q_H, w: 172, h: Q_H });

  function questionPanel(ctx: Ctx, s: Readonly<DiningState>): void {
    const r = qRect(s.puzzle?.options.length ?? s.last?.options.length ?? 3);
    panel(ctx, r, PAL.paper, { hi: PAL.path[3], lo: PAL.path[1], shadow: true });
    const last = s.last;
    if (s.puzzle) {
      const lines = wrapText(s.puzzle.prompt, r.w - 12).slice(0, 2);
      // centred in the space above the bar, at least 7 px clear of it
      const room = r.h - BAR_H - 5 - 7;
      const y0 = r.y + Math.max(5, (room - (lines.length * 11 - 4)) >> 1);
      lines.forEach((l, i) => drawText(ctx, l, r.x + ((r.w - textWidth(l)) >> 1), y0 + i * 11, INK));
      // The one quiet pressure cue: an 8 px bar that drains until someone behind slips past.
      // Calm green, then a steady amber in its last third (no flashing, no pulse).
      if (s.tick > 0) {
        const full = r.w - 12;
        const k = slipBar(s);
        const w = Math.round((full - 2) * k);
        const by = r.y + r.h - BAR_H - 5;
        fill(ctx, r.x + 6, by, full, BAR_H, INK);
        fill(ctx, r.x + 7, by + 1, full - 2, BAR_H - 2, PAL.path[2]);
        if (queueHolds(s)) {
          // nobody else pushes in (the queue behind holds): the bar rests, full and grey
          fill(ctx, r.x + 7, by + 1, full - 2, BAR_H - 2, PAL.path[1]);
        } else if (w > 0) {
          const amber = k <= 1 / 3;
          fill(ctx, r.x + 7, by + 1, w, BAR_H - 2, amber ? PAL.marker[1] : PAL.ui.good);
          fill(ctx, r.x + 7, by + 1, w, 1, amber ? PAL.marker[2] : PAL.flyer[4]);
        }
      }
    } else if (last) {
      // Feedback between questions, under the question it answers (kept up, greyed): "Right!", or
      // why the pick was wrong and "It was ..." (with the green / red buttons below).
      const lines = wrapText(last.prompt, r.w - 12).slice(0, 2);
      lines.forEach((l, i) => drawText(ctx, l, r.x + ((r.w - textWidth(l)) >> 1), r.y + 4 + i * 10, PAL.path[0]));
      const top = r.y + 4 + lines.length * 10 + 1;
      fill(ctx, r.x + 6, top - 2, r.w - 12, 1, PAL.path[1]);
      const room = r.y + r.h - 4 - top;
      if (last.kind === 'slip') {
        const scale = 7 * 2 <= room ? 2 : 1;
        drawText(ctx, 'Right!', r.x + ((r.w - textWidth('Right!') * scale) >> 1), top + ((room - 7 * scale) >> 1), PAL.ui.good, { scale });
      } else {
        const it = fitText(`It was ${last.options[last.answer]}`, r.w - 12);
        const why = last.kind === 'bump' && last.why ? fitText(last.why, r.w - 12) : '';
        const rows = why ? [why, it] : [it];
        const y0 = top + ((room - (rows.length * 9 - 2)) >> 1);
        rows.forEach((t, i) => drawText(ctx, t, r.x + ((r.w - textWidth(t)) >> 1), y0 + i * 9, i === 0 && why ? PAL.ui.bad : INK));
      }
    }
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
      const placed: TagRect[] = [counterRect(s)];
      const bounds: TagRect = { x: 2, y: 0, w: 176, h: qRect(s.puzzle?.options.length ?? s.last?.options.length ?? 3).y - 2 };
      const me = actors.get(0);
      if (me) {
        const pt = toStage(me.ch.anchor);
        if (pt) {
          youStage = pt;
          // Beside your head, pointing at it: above it would sit on the person ahead (the
          // camera looks up the queue from behind you).
          const label = 'YOU';
          const w = textWidth(label) + 6;
          const r = placeLabel(pt.x + 12, pt.y + 4, w, 11, placed, bounds);
          if (r) {
            placed.push(r);
            nameTag(ctx, label, PAL.you[0], PAL.paper, r);
            const my = r.y + 5;
            fill(ctx, r.x - 1, my - 2, 1, 5, INK);
            fill(ctx, r.x - 2, my - 1, 1, 3, INK);
            fill(ctx, r.x - 3, my, 1, 1, INK);
            fill(ctx, r.x - 1, my - 1, 1, 3, PAL.you[0]);
            fill(ctx, r.x - 2, my, 1, 1, PAL.you[0]);
            // Someone just pushed in past you: say so beside the tag, every time.
            const lp = s.last;
            if (lp && lp.kind === 'passed' && s.tick - lp.tick < 80 && s.phase === 'play') {
              const txt = `${s.pushed} pushed in`;
              const pw = textWidth(txt) + 6;
              const hop = host.settings.reduceMotion ? 0 : Math.max(0, 3 - Math.floor((s.tick - lp.tick) / 3));
              const pr = placeLabel(pt.x + 12, r.y + 13 - hop, pw, 11, placed, bounds);
              if (pr) {
                placed.push(pr);
                nameTag(ctx, txt, PAL.ui.bad, PAL.paper, pr);
              }
            }
          }
        }
      }
      if (s.phase !== 'done') counterPanel(ctx, s);
      // When the round ends the question and the buttons go: nothing behind the result card.
      if (s.phase === 'play') {
        questionPanel(ctx, s);
        buttons(ctx, s, t);
        ghostHand(ctx, s);
      }
    },

    fx(name, data, st) {
      const k = host.kit;
      const at = { x: Math.max(44, Math.min(136, youStage.x + 30)), y: Math.max(70, Math.min(166, youStage.y + 34)) };
      if (name === 'good') {
        const pts = Number(data?.points ?? 0);
        k.popup(at.x, at.y, pts > 0 ? `+${pts}` : 'Back in!', 'good');
        k.haptic('light');
      } else if (name === 'bad') {
        // The red X, the green answer and the "It was ..." caption say it; no popup on top.
        k.haptic('medium');
      } else if (name === 'stray') {
        k.popup(90, buttonsFor(st.puzzle?.options.length ?? 3)[0]!.y - 8, 'Tap an answer', 'info');
      } else if (name === 'passed') {
        // The queue moved on: the overtaker steps past in 3D and the count eases down; no popup.
        k.haptic('light');
      } else if (name === 'deal') {
        // quiet: a new puzzle arrives without a sound
      } else if (name === 'flavour') {
        // no banner: faction flavour never covers a question
      } else if (name === 'low') {
        // quiet: no trays meter on screen any more
      } else if (name === 'win') {
        // no toast: the result card says it
      } else if (name === 'lose') {
        // no toast: the result card says it
      }
    },

    dispose() {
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
