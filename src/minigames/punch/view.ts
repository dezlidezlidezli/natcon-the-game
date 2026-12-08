/**
 * M6 Mix the punch view. A 3D residence common room (late night, quiet time) behind the stage;
 * a 2D layer on top for the big chunky things you act on: the red cup with its lines, the two
 * jugs, the recipe card, the cup counter. Reads state; never mutates it; rebuildable any time.
 */
import * as THREE from 'three';
import { STEP_HZ } from '../../sim/minigame';
import { MINIGAMES, PUNCH_LINES } from '../../data/content/minigames';
import {
  BODY, INK, PAL, TINY, drawSprite, drawText, fill, panel, sprite, textWidth, wrapText,
  type Ctx, type MinigameView, type ViewHost,
} from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, blobShadow, box, col, flat, groundPlane, makeCharacter, propId, rect, signBoard, tex, worldTex, px,
  type Character, type CharacterKind,
} from '../../view/render';
import { pixelPanel, speechBubble } from '../../view/render/tags';
import { noise as noiseSfx, tone } from '../../audio/index';
import {
  BRIM, CUPS, ghostDue, T_IN, T_OUT, T_SACHET, TORCH_SHOW, alarmOn, currentRecipe, pouring, tolerance,
  type PunchInput, type PunchState,
} from './sim';

// ---------------------------------------------------------------- copy

/**
 * Ingredient names come from the content pool. Owner ruling: nothing orange anywhere (and the
 * ingredients are "classified"), so the first one is shown as Yellow stuff until content changes.
 */
const rename = (s: string): string => (/orange/i.test(s) ? 'Yellow stuff' : s);
const ING_A = rename(PUNCH_LINES.ingredients[0]);
const ING_B = rename(PUNCH_LINES.ingredients[1]);
const FLAVOUR = MINIGAMES.punch.flavour;

/** Liquid colours: part A, part B, the classified layer. */
const LIQ = {
  a: { fill: PAL.marker[1], hi: PAL.marker[2], dark: PAL.marker[0] },
  b: { fill: PAL.flyer[0], hi: PAL.flyer[3], dark: PAL.ui.badDark },
  c: { fill: PAL.media[0], hi: PAL.media[1], dark: INK },
};

// ---------------------------------------------------------------- layout (stage px)

const CX = 90;
const FLOOR = 276; // cup floor (inside)
const BRIM_Y = FLOOR - BRIM; // 176
const halfW = (h: number): number => Math.round(19 + h * 0.11);
const JUG_W = 34;
const JUG_H = 38;
const JUG_Y = 128;
const JUG_X = { a: 6, b: 180 - 6 - JUG_W } as const;
/** Where each stream lands (inside the cup). */
const STREAM_X = { a: CX - 13, b: CX + 11 } as const;

// ---------------------------------------------------------------- small sprites

const HAND = sprite(
  [
    '....oo......',
    '...oWWo.....',
    '...oWWo.....',
    '...oWWo.....',
    '...oWWoooo..',
    '...oWWoWWoo.',
    '.oooWWoWWoWo',
    'oWWoWWWWWoWo',
    'oWWWWWWWWWWo',
    'oWWWWWWWWWWo',
    '.oWWWWWWWWo.',
    '..oWWWWWWWo.',
    '...oWWWWWo..',
    '...oooooo...',
  ],
  { o: INK, W: PAL.paper },
);
const MINI_CUP = sprite(['oooooooo', 'orrrrrro', 'owwwwwwo', 'orrrrrro', '.orrrro.', '.orrrro.', '..oooo..'], { o: INK, r: PAL.ui.cupRed, w: PAL.paper });

// ---------------------------------------------------------------- 3D scene

const CROWD: CharacterKind[] = ['left', 'salt', 'grassroots', 'media', 'regional', 'liberal', 'observer', 'unity'];

interface Scene3D {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  me: Character;
  queue: Character[];
  tubTop: THREE.Mesh;
  torch: THREE.Group;
  alarmLamp: THREE.Mesh;
  lampOn: THREE.Material;
  lampOff: THREE.Material;
  props: THREE.Group;
  owned: THREE.Texture[];
}

function buildScene(host: ViewHost): Scene3D {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAL.glass[0]);
  scene.add(new THREE.AmbientLight(0xffffff, 0.62 * Math.PI));
  const lamp = new THREE.DirectionalLight(0xffffff, 0.36 * Math.PI);
  lamp.position.set(3, 10, 7);
  scene.add(lamp);
  const props = new THREE.Group();
  scene.add(props);
  const owned: THREE.Texture[] = [];
  const mark = (o: THREE.Object3D, prio: number = OUTLINE.prop): THREE.Object3D => {
    LowResPipeline.mark(o, propId(), prio);
    return o;
  };

  // A residence common-room carpet (seen it all).
  const carpet = worldTex(16, 16, (g) => {
    rect(g, 0, 0, 16, 16, PAL.regional[0]);
    for (let i = 0; i < 16; i += 4) for (let j = 0; j < 16; j += 4) px(g, i + ((j >> 2) % 2) * 2, j, PAL.mud[0]);
    px(g, 5, 9, PAL.regional[1]);
    px(g, 13, 2, PAL.regional[1]);
    px(g, 9, 14, PAL.mud[2]);
  });
  owned.push(carpet);
  props.add(groundPlane(60, 60, tex(carpet), 0));

  // Back wall, skirting, window onto the dark courtyard, the quiet-time sign, the alarm.
  const wall = tex(TEX.concrete());
  mark(box(40, 7, 0.4, wall, 0, 3.5, -5.2, props));
  box(40, 0.3, 0.1, col(PAL.wood[1]), 0, 0.15, -4.96, props);
  const win = new THREE.Group();
  win.position.set(0.8, 3.0, -4.95);
  props.add(win);
  box(5, 2.2, 0.08, col(PAL.glass[0]), 0, 0, 0, win);
  for (const [x, y, w, h] of [[0, 1.15, 5.3, 0.18], [0, -1.15, 5.3, 0.18], [-2.58, 0, 0.18, 2.4], [2.58, 0, 0.18, 2.4], [0, 0, 0.1, 2.2]] as const) {
    box(w, h, 0.16, col(PAL.metal[1]), x, y, 0.06, win);
  }
  mark(win);
  const torch = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.42, 12), flat({ color: new THREE.Color(PAL.marker[3]) }));
  const halo = new THREE.Mesh(new THREE.CircleGeometry(0.66, 12), flat({ color: new THREE.Color(PAL.marker[1]) }));
  halo.position.z = -0.01;
  torch.add(halo, disc);
  torch.position.set(0, 0, 0.06);
  torch.visible = false;
  win.add(torch);
  const quiet = signBoard('QUIET TIME 10:30PM', 3.9, { bg: PAL.paper, fg: PAL.ui.badDark });
  quiet.position.set(0.8, 4.65, -4.98);
  props.add(quiet);
  owned.push((quiet.material as THREE.MeshBasicMaterial).map as THREE.Texture);
  const lampOff = col(PAL.ui.badDark);
  const lampOn = col(PAL.flyer[1]);
  box(0.7, 0.7, 0.2, col(PAL.ui.bad), -2.6, 4.65, -4.95, props);
  const alarmLamp = box(0.34, 0.34, 0.16, lampOff, -2.6, 4.65, -4.8, props);
  mark(alarmLamp);

  // Trestle table, the tub, the stack of red cups.
  const table = new THREE.Group();
  props.add(table);
  box(7.4, 0.14, 13.6, col(PAL.path[3]), 0, 0.95, 5.2, table);
  box(7.4, 0.3, 0.06, col(PAL.path[1]), 0, 0.78, 12, table);
  for (const [x, z] of [[-3.4, -1], [3.4, -1], [-3.4, 8.6], [3.4, 8.6]] as const) box(0.12, 0.9, 0.12, col(PAL.metal[0]), x, 0.45, z, table);
  mark(table);
  const tub = new THREE.Group();
  tub.position.set(0, 1.02, -0.6);
  table.add(tub);
  const tubBody = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.9, 0.9, 14, 1, true), col(PAL.flyer[2]));
  tubBody.position.y = 0.45;
  (tubBody.material as THREE.Material).side = THREE.DoubleSide;
  tub.add(tubBody);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.07, 4, 14), col(PAL.water[2]));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.9;
  tub.add(rim);
  const tubTop = new THREE.Mesh(new THREE.CircleGeometry(1.0, 14), col(PAL.flyer[3]));
  tubTop.rotation.x = -Math.PI / 2;
  tubTop.position.y = 0.8;
  tub.add(tubTop);
  const label = signBoard(host.faction === 'unity' ? 'UNITY PUNCH' : 'PUNCH', 1.25, { bg: PAL.paper, fg: INK });
  label.position.set(0, 0.42, 1.06);
  tub.add(label);
  owned.push((label.material as THREE.MeshBasicMaterial).map as THREE.Texture);
  mark(tub);
  const stack = new THREE.Group();
  stack.position.set(2.6, 1.02, 0.2);
  table.add(stack);
  for (let i = 0; i < 3; i++) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.6 + i * 0.25, 8), col(PAL.ui.cupRed));
    c.position.set(i * 0.62 - 0.6, (0.6 + i * 0.25) / 2, (i % 2) * 0.3);
    stack.add(c);
  }
  mark(stack);
  const chairs = new THREE.Group();
  props.add(chairs);
  for (const [x, z] of [[-6.4, -2.6], [6.8, -2.2]] as const) {
    box(1.4, 0.6, 1.4, col(PAL.unity[1]), x, 0.5, z, chairs);
    box(1.4, 1.1, 0.4, col(PAL.unity[1]), x, 1.1, z - 0.6, chairs);
  }
  mark(chairs);

  // People: you behind the tub, a queue of delegates with empty hands.
  const me = makeCharacter({ kind: host.faction, look: host.look, player: true, tag: host.name || 'YOU', seed: host.seed });
  me.root.position.set(-1.7, 0, -2.2);
  me.root.rotation.y = 0.25;
  scene.add(me.root);
  const kinds = CROWD.filter((k) => k !== host.faction);
  const queue: Character[] = [];
  for (let i = 0; i < 4; i++) {
    const kind = kinds[(host.seed + i * 3) % kinds.length] as CharacterKind;
    const c = makeCharacter({ kind, seed: host.seed * 7 + i, pose: 'idle' });
    c.root.position.set([0.5, 1.9, 3.3, -3.1][i] as number, 0, -2.3 - (i % 2) * 0.5);
    c.root.rotation.y = -c.root.position.x * 0.1;
    scene.add(c.root);
    queue.push(c);
  }
  for (const c of [me, ...queue]) {
    const sh = blobShadow(0.55);
    sh.position.set(c.root.position.x, 0, c.root.position.z);
    props.add(sh);
  }

  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 80);
  camera.position.set(0.4, 9, 24);
  camera.lookAt(0.4, 1.2, -1.5);
  return { scene, camera, me, queue, tubTop, torch, alarmLamp, lampOn, lampOff, props, owned };
}

// ---------------------------------------------------------------- 2D painters

/** Stepped blinking outline (the "touch this next" cue). */
function pulseBox(ctx: Ctx, x: number, y: number, w: number, h: number, t: number, slow: boolean): void {
  if (Math.floor(t * (slow ? 2 : 4)) % 2) return;
  const c = PAL.marker[2];
  fill(ctx, x - 2, y - 2, w + 4, 2, c);
  fill(ctx, x - 2, y + h, w + 4, 2, c);
  fill(ctx, x - 2, y - 2, 2, h + 4, c);
  fill(ctx, x + w, y - 2, 2, h + 4, c);
}

/** A big plastic jug, optionally tipped toward the cup (sheared rows, no rotation). */
function jug(ctx: Ctx, x: number, y: number, liq: { fill: string; hi: string; dark: string }, side: 'a' | 'b', tip: number, full: number): void {
  const dir = side === 'a' ? 1 : -1;
  const w = JUG_W;
  const h = JUG_H;
  const shear = (r: number): number => Math.round(((h - r) * tip) / 4) * dir;
  const liquidFrom = Math.round(h - (h - 6) * full);
  for (let r = 0; r < h; r++) {
    const rx = x + shear(r);
    fill(ctx, rx, y + r, w, 1, INK);
    const inner = r === 0 || r === h - 1 ? null : r >= liquidFrom ? (r === liquidFrom ? liq.hi : liq.fill) : PAL.path[3];
    if (inner) fill(ctx, rx + 2, y + r, w - 4, 1, inner);
    if (r > 2 && r < h - 3 && r >= liquidFrom) fill(ctx, rx + (dir > 0 ? 4 : w - 6), y + r, 2, 1, PAL.paper);
  }
  // spout (inner top corner) and handle (outer side)
  const sx = side === 'a' ? x + w + shear(0) - 1 : x + shear(0) - 7;
  for (let i = 0; i < 6; i++) fill(ctx, sx + (side === 'a' ? i : 6 - i), y - 1 + Math.floor(i / 2), 2, 3, i === 0 || i === 5 ? INK : PAL.path[3]);
  fill(ctx, sx + (side === 'a' ? 5 : 0), y - 1, 3, 3, INK);
  const hx = side === 'a' ? x - 7 + shear(10) : x + w + shear(10);
  panel(ctx, { x: hx, y: y + 6, w: 8, h: 22 }, PAL.path[1]);
  fill(ctx, hx + (side === 'a' ? 3 : 1), y + 10, 4, 14, INK);
  // lid band
  fill(ctx, x + shear(1) + 1, y + 1, w - 2, 3, PAL.metal[2]);
  fill(ctx, x + shear(4) + 1, y + 4, w - 2, 1, INK);
}

/** A labelled chip (≤ 2 words) with an ink outline; `on` = marker colours. */
function tag(ctx: Ctx, text: string, cx: number, y: number, on: boolean, swatch: string): { x: number; w: number } {
  const w = textWidth(text) + 16;
  const x = Math.round(Math.max(2, Math.min(178 - w, cx - w / 2)));
  pixelPanel(ctx, x, y, w, 13, on ? PAL.marker[2] : PAL.ui.chip, on ? PAL.marker[3] : PAL.ui.chipHi, on ? PAL.marker[1] : null);
  fill(ctx, x + 3, y + 3, 7, 7, INK);
  fill(ctx, x + 4, y + 4, 5, 5, swatch);
  drawText(ctx, text, x + 12, y + 3, on ? INK : PAL.paper);
  return { x, w };
}

// ---------------------------------------------------------------- the view

export function createPunchView(host: ViewHost): MinigameView<PunchState, PunchInput> {
  const s3 = buildScene(host);
  const v3 = new THREE.Vector3();
  let lastServed = 0;
  let cheerUntil = 0;

  function project(o: THREE.Object3D): { x: number; y: number } | null {
    const f = host.frame();
    o.getWorldPosition(v3);
    v3.project(s3.camera);
    if (v3.z > 1) return null;
    const ux = ((v3.x * 0.5 + 0.5) * f.cssW) / f.ui.css;
    const uy = ((-v3.y * 0.5 + 0.5) * f.cssH) / f.ui.css;
    return { x: Math.round(ux - f.stage.x), y: Math.round(uy - f.stage.y) };
  }

  function nameTags(ctx: Ctx, t: number): void {
    const people = [...s3.queue, s3.me];
    const placed: { x: number; y: number; w: number }[] = [];
    for (const c of people) {
      if (!c.tag) continue;
      const p = project(c.anchor);
      if (!p) continue;
      const w = textWidth(c.tag.text) + 6;
      const x = p.x - (w >> 1);
      let y = p.y - 13;
      for (let k = 0; k < 4; k++) {
        const hit = placed.find((q) => x < q.x + q.w + 2 && x + w + 2 > q.x && Math.abs(y - q.y) < 13);
        if (!hit) break;
        y = hit.y - 13;
      }
      placed.push({ x, y, w });
      fill(ctx, p.x, y + 11, 1, Math.max(2, p.y - y - 11), INK);
      pixelPanel(ctx, x, y, w, 11, c.tag.bg);
      drawText(ctx, c.tag.text, x + 3, y + 2, c.tag.fg);
    }
    // the you-arrow over your head
    const a = project(s3.me.anchor);
    if (a) {
      const bob = host.settings.reduceMotion ? 0 : Math.floor(t * 3) % 2;
      const rows = ['#######', '.#####.', '..###..', '...#...'];
      rows.forEach((r, i) => {
        for (let k = 0; k < 7; k++) if (r[k] === '#') fill(ctx, a.x - 3 + k, a.y - 22 + i + bob, 1, 1, i < 3 && k > i && k < 6 - i ? PAL.you[2] : INK);
      });
    }
  }

  function card(ctx: Ctx, s: PunchState, t: number): void {
    const r = currentRecipe(s);
    const x = 4;
    const y = 19;
    // ratio line: big digits, each sitting on its ingredient colour
    const big = [String(r.a), ':', String(r.b), ':'];
    const ws = big.map((b) => textWidth(b) * 2);
    const classW = textWidth('classified') + 8;
    const w = Math.max(84, ws.reduce((a, b) => a + b + 3, 0) + classW + 12);
    const h = 42;
    const fresh = s.served === CUPS / 2 && s.cup.phase !== 'out' && s.msgTicks > 0;
    panel(ctx, { x, y, w, h }, PAL.paper, { hi: PAL.path[3], lo: PAL.path[1], shadow: true });
    if (fresh) pulseBox(ctx, x, y, w, h, t, host.settings.reduceMotion);
    const name = r.name.length <= 15 ? r.name : r.name.toUpperCase();
    const font = textWidth(name) <= w - 10 ? BODY : TINY;
    drawText(ctx, name, x + 5, y + 4, PAL.metal[0], { font });
    let cx = x + 6;
    const cy = y + 17;
    big.forEach((b, i) => {
      const colour = i === 0 ? LIQ.a.fill : i === 2 ? LIQ.b.fill : INK;
      if (i === 0 || i === 2) {
        panel(ctx, { x: cx - 2, y: cy - 2, w: (ws[i] as number) + 4, h: 18 }, colour);
        drawText(ctx, b, cx, cy, INK, { scale: 2 });
      } else drawText(ctx, b, cx, cy, INK, { scale: 2 });
      cx += (ws[i] as number) + (i % 2 === 0 ? 5 : 4);
    });
    panel(ctx, { x: cx, y: cy, w: classW, h: 14 }, INK);
    drawText(ctx, 'classified', cx + 4, cy + 4, PAL.paper);
  }

  function counter(ctx: Ctx, s: PunchState): void {
    const txt = `${s.served}/${CUPS}`;
    const tw = textWidth(txt) * 2;
    const w = tw + 28;
    const x = 176 - w;
    panel(ctx, { x, y: 19, w, h: 24 }, PAL.ui.chip, { hi: PAL.ui.chipHi });
    drawSprite(ctx, MINI_CUP, x + 5, 24, { scale: 2 });
    drawText(ctx, txt, x + 24, 24, PAL.paper, { scale: 2 });
    if (s.combo >= 2) {
      const c = `Combo x${s.combo}`;
      const cw = textWidth(c) + 8;
      panel(ctx, { x: 176 - cw, y: 46, w: cw, h: 13 }, PAL.ui.good, { hi: PAL.flyer[4] });
      drawText(ctx, c, 176 - cw + 4, 49, PAL.paper);
    }
  }

  function cupX(s: PunchState): number {
    const c = s.cup;
    if (c.phase === 'in') {
      const k = Math.min(1, c.phaseTick / T_IN);
      return Math.round(-50 + (CX + 50) * (1 - (1 - k) * (1 - k)));
    }
    if (c.phase === 'out') {
      const k = Math.max(0, (c.phaseTick - 8) / (T_OUT - 8));
      return Math.round(CX + 150 * k * k);
    }
    return CX;
  }

  function cup(ctx: Ctx, s: PunchState, t: number): void {
    const c = s.cup;
    const spilt = c.phase === 'spill';
    const shake = spilt && !host.settings.reduceMotion && c.phaseTick < 20 ? (Math.floor(t * 30) % 2 ? 1 : -1) : 0;
    const cx = cupX(s) + shake;
    const level = Math.min(BRIM, c.level);
    const levelA = c.part === 1 ? c.levelA : Math.min(level, 999);
    const classified = c.phase === 'sachet' ? (c.phaseTick > T_SACHET * 0.6 ? 6 : 0) : c.phase === 'out' ? 6 : 0;
    // table shadow
    fill(ctx, cx - 30, FLOOR + 4, 60, 3, PAL.ui.shade);
    // walls and contents, row by row (h = height above the floor)
    for (let h = -4; h <= BRIM + 2; h++) {
      const y = FLOOR - h;
      const hw = halfW(Math.max(0, h));
      if (h < 0) {
        fill(ctx, cx - hw - 3, y, hw * 2 + 6, 1, h === -4 ? INK : PAL.ui.cupRed);
        if (h !== -4) {
          fill(ctx, cx - hw - 4, y, 1, 1, INK);
          fill(ctx, cx + hw + 3, y, 1, 1, INK);
        }
        continue;
      }
      // outer ink, red wall
      fill(ctx, cx - hw - 4, y, 1, 1, INK);
      fill(ctx, cx + hw + 3, y, 1, 1, INK);
      fill(ctx, cx - hw - 3, y, 3, 1, PAL.ui.cupRed);
      fill(ctx, cx + hw, y, 3, 1, PAL.ui.cupRed);
      fill(ctx, cx - hw - 2, y, 1, 1, PAL.flyer[3]);
      // inside
      let inside: string = PAL.path[3];
      if (h < level) {
        const top = Math.floor(level) - 1;
        if (classified && h >= level - classified) inside = h === top ? LIQ.c.hi : LIQ.c.fill;
        else if (c.part === 0 || h < levelA) inside = h === Math.floor(c.part === 0 ? level : levelA) - 1 ? LIQ.a.hi : LIQ.a.fill;
        else inside = h === top ? LIQ.b.hi : LIQ.b.fill;
      }
      fill(ctx, cx - hw, y, hw * 2, 1, inside);
      if (h < level && h % 9 === 4) fill(ctx, cx - hw + 3, y, 2, 1, PAL.paper);
    }
    // rim: chunky rolled lip
    const rw = halfW(BRIM) + 5;
    panel(ctx, { x: cx - rw, y: BRIM_Y - 6, w: rw * 2, h: 7 }, PAL.ui.cupRed, { hi: PAL.flyer[3], lo: PAL.ui.badDark });
    // ridges
    for (const hh of [20, 46]) {
      const y = FLOOR - hh;
      const hw = halfW(hh);
      fill(ctx, cx - hw - 3, y, 3, 1, PAL.ui.badDark);
      fill(ctx, cx + hw, y, 3, 1, PAL.ui.badDark);
    }
    if (spilt) {
      // over the brim and down the sides, a puddle on the table
      const k = Math.min(1, c.phaseTick / 20);
      for (const sgn of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const dx = cx + sgn * (rw + 1 + i * 2);
          const len = Math.round((20 + i * 24) * k);
          fill(ctx, dx - 1, BRIM_Y - 2, 3, len, LIQ.b.fill);
          fill(ctx, dx - 1, BRIM_Y - 2 + len, 3, 2, LIQ.b.dark);
        }
      }
      const pw = Math.round(44 + 40 * k);
      panel(ctx, { x: cx - pw, y: FLOOR + 1, w: pw * 2, h: 8 }, LIQ.b.fill, { hi: LIQ.b.hi });
      return;
    }
    // the lines: the active one big and pulsing; the other thin
    if (c.phase === 'pour' || c.phase === 'in') {
      const r = currentRecipe(s);
      const tol = tolerance(s);
      for (const [line, part] of [[r.lineA, 0], [r.lineB, 1]] as const) {
        const y = FLOOR - line;
        const hw = halfW(line);
        const active = part === c.part;
        if (part < c.part) continue;
        if (active) {
          // tolerance band, then the line itself
          const blink = host.settings.reduceMotion ? 0 : Math.floor(t * 4) % 2;
          for (let yy = y - tol; yy <= y + tol; yy++) if ((yy + Math.floor(t * 8)) % 2 === 0) fill(ctx, cx - hw, yy, 2, 1, INK);
          for (let xx = cx - hw - 8; xx < cx + hw + 8; xx += 4) fill(ctx, xx, y - 1, 3, 3, blink ? PAL.marker[2] : INK);
          for (let xx = cx - hw - 8; xx < cx + hw + 8; xx += 4) fill(ctx, xx, y, 3, 1, blink ? INK : PAL.marker[2]);
          // tab to the right
          const tx = cx + hw + 10;
          const label = part === 0 ? String(r.a) : 'FULL';
          const tw = textWidth(label) + 8;
          pixelPanel(ctx, tx, y - 6, tw + 6, 13, PAL.marker[2], PAL.marker[3], PAL.marker[1]);
          fill(ctx, tx - 3, y - 1, 3, 3, INK);
          for (let i = 0; i < 4; i++) fill(ctx, tx + 2 + i, y - i, 1, i * 2 + 1, INK);
          drawText(ctx, label, tx + 8, y - 3, INK);
        } else {
          for (let xx = cx - hw; xx < cx + hw; xx += 4) fill(ctx, xx, y, 2, 1, PAL.metal[0]);
        }
      }
    }
    // the classified sachet
    if (c.phase === 'sachet') {
      const k = Math.min(1, c.phaseTick / (T_SACHET * 0.6));
      const y = Math.round(96 + (FLOOR - level - 112) * k * k);
      if (k < 1) {
        panel(ctx, { x: cx - 8, y, w: 16, h: 18 }, INK, { hi: PAL.metal[0] });
        drawText(ctx, '?', cx - 2, y + 6, PAL.marker[2]);
      } else {
        for (let i = 0; i < 5; i++) fill(ctx, cx - 14 + i * 7, FLOOR - level - 6 - ((i * 3) % 5), 3, 3, PAL.paper);
      }
    }
  }

  function jugs(ctx: Ctx, s: PunchState, t: number): void {
    const c = s.cup;
    const ready = c.phase === 'pour' || c.phase === 'in';
    const pour = pouring(s);
    for (const side of ['a', 'b'] as const) {
      const active = ready && (side === 'a' ? c.part === 0 : c.part === 1);
      const liq = side === 'a' ? LIQ.a : LIQ.b;
      const lift = active && s.holding && !alarmOn(s) ? 1 : 0;
      const x = JUG_X[side] + (active && s.holding ? (side === 'a' ? 16 : -16) : 0);
      const y = JUG_Y - lift * 10;
      const full = 0.85 - (s.served / CUPS) * 0.6;
      if (active && c.phase === 'pour' && !alarmOn(s)) pulseBox(ctx, x - 2 + (pour ? (side === 'a' ? 4 : -4) : 0), y - 2, JUG_W + 4, JUG_H + 4, t, host.settings.reduceMotion);
      jug(ctx, x, y, liq, side, active && pour ? 1 : 0, full);
      if (active && pour) {
        // the stream: from the spout down to the surface
        const sx = STREAM_X[side];
        const top = y + 2;
        const bottom = FLOOR - Math.floor(c.level);
        const wob = Math.floor(t * 16) % 2;
        fill(ctx, sx - 2 + wob, top, 4, bottom - top, liq.fill);
        fill(ctx, sx - 1 + wob, top, 1, bottom - top, liq.hi);
        fill(ctx, sx - 3, bottom - 2, 8, 2, liq.hi);
      }
      tag(ctx, side === 'a' ? ING_A : ING_B, JUG_X[side] + JUG_W / 2, JUG_Y - 22, active, liq.fill);
    }
  }

  /** The pinned one-line guide (rule 8a): always on, top of the stage, with a picture of the line. */
  function guide(ctx: Ctx, s: PunchState, t: number): void {
    const text = alarmOn(s) ? 'Alarm! Let go till it stops.' : 'Hold to pour. Let go on the line.';
    const w = textWidth(text) + 30;
    const x = 90 - (w >> 1);
    panel(ctx, { x, y: 2, w, h: 15 }, PAL.paper, { hi: PAL.path[3], lo: PAL.path[1] });
    // picture: a tiny cup with the line across it
    const ix = x + 5;
    fill(ctx, ix, 5, 1, 9, INK);
    fill(ctx, ix + 10, 5, 1, 9, INK);
    fill(ctx, ix, 13, 11, 1, INK);
    fill(ctx, ix + 1, 10, 9, 3, alarmOn(s) ? PAL.metal[1] : LIQ.a.fill);
    const on = host.settings.reduceMotion || Math.floor(t * 4) % 2 === 0;
    fill(ctx, ix - 2, 8, 15, 1, on ? PAL.marker[0] : INK);
    drawText(ctx, text, x + 21, 6, INK);
  }

  function ghostHand(ctx: Ctx, s: PunchState, t: number): void {
    if (!ghostDue(s)) return;
    const period = host.settings.reduceMotion ? 2.2 : 1.5;
    const k = (t % period) / period;
    const pressed = k > 0.2 && k < 0.8;
    const left = host.settings.leftHand;
    const hx = left ? 16 : 140;
    const hy = 232 + (pressed ? 4 : 0);
    if (pressed) {
      const r = 6 + Math.floor((k - 0.2) * 14);
      fill(ctx, hx + 12 - r, hy + 1, r * 2, 1, PAL.marker[2]);
      fill(ctx, hx + 12 - r, hy + 3, r * 2, 1, INK);
    }
    drawSprite(ctx, HAND, hx + 6, hy - 2, { scale: 2, flipX: left });
    const lbl = 'HOLD';
    const w = textWidth(lbl) * 2 + 8;
    panel(ctx, { x: hx + 18 - w / 2, y: 264, w, h: 20 }, PAL.marker[2], { hi: PAL.marker[3], lo: PAL.marker[1] });
    drawText(ctx, lbl, hx + 22 - w / 2, 267, INK, { scale: 2 });
  }

  function alarm(ctx: Ctx, s: PunchState, t: number): void {
    if (!alarmOn(s)) return;
    const flash = !host.settings.reduceMotion && Math.floor(t * 2) % 2 === 0;
    const y = 66;
    panel(ctx, { x: 10, y, w: 160, h: 26 }, flash ? PAL.ui.badDark : PAL.ui.bad, { hi: PAL.flyer[3], shadow: true });
    const txt = 'FIRE ALARM';
    drawText(ctx, txt, 90 - textWidth(txt), y + 6, PAL.paper, { scale: 2, outline: INK });
  }

  function caption(ctx: Ctx, s: PunchState): void {
    let text = s.msgTicks > 0 ? s.msg : '';
    let flavour = false;
    if (!text && s.served === CUPS / 2 && (s.cup.phase === 'in' || s.cup.phase === 'pour')) {
      text = FLAVOUR[s.faction];
      flavour = true;
    }
    if (!text) return;
    const lines = wrapText(text, 156);
    const h = lines.length * 10 + 6;
    const y = alarmOn(s) ? 80 : flavour ? 96 : 100;
    panel(ctx, { x: 6, y, w: 168, h }, flavour ? PAL.paper : PAL.ui.chip, { hi: flavour ? PAL.path[3] : PAL.ui.chipHi });
    lines.forEach((l, i) => drawText(ctx, l, 90 - (textWidth(l) >> 1), y + 4 + i * 10, flavour ? INK : PAL.paper));
  }

  function update3d(s: PunchState, t: number): void {
    const f = host.frame();
    const cam = s3.camera;
    cam.aspect = f.cssW / f.cssH;
    cam.updateProjectionMatrix();
    s3.me.pose = pouring(s) ? 'papers' : 'idle';
    s3.me.update(t, 0);
    if (s.served !== lastServed) {
      if (s.served > lastServed) cheerUntil = t + 0.8;
      lastServed = s.served;
    }
    s3.queue.forEach((c, i) => {
      c.pose = alarmOn(s) ? 'wave' : i === 0 && t < cheerUntil ? 'cheer' : 'idle';
      c.update(t + i * 0.37, 0);
    });
    s3.tubTop.position.y = 0.8 - (s.served / CUPS) * 0.62;
    const torchK = (s.noise - TORCH_SHOW) / (1 - TORCH_SHOW);
    s3.torch.visible = torchK > 0;
    if (torchK > 0) {
      const sweep = host.settings.reduceMotion ? 0 : Math.sin(t * 2.2) * 0.35 * (1 - torchK);
      s3.torch.position.x = -1.6 + 1.6 * Math.min(1, torchK) + sweep;
    }
    const lampLit = alarmOn(s) && (host.settings.reduceMotion || Math.floor(t * 2) % 2 === 0);
    s3.alarmLamp.material = lampLit ? s3.lampOn : s3.lampOff;
    host.gl().render(s3.scene, cam);
  }

  return {
    input(e) {
      if (e.type === 'down') {
        host.kit.haptic('light');
        return { t: 'down' };
      }
      if (e.type === 'up') return { t: 'up' };
      return null;
    },

    render(s, _alpha, t) {
      update3d(s, t);
      const ctx = host.ctx;
      nameTags(ctx, t);
      if (s.tick < 2.2 * STEP_HZ) {
        const lead = s3.queue[0];
        const p = lead ? project(lead.anchor) : null;
        if (p) speechBubble(ctx, 'Punch!', p.x + 10, p.y - 16, 80, { W: 176 });
      }
      jugs(ctx, s, t);
      cup(ctx, s, t);
      card(ctx, s, t);
      counter(ctx, s);
      alarm(ctx, s, t);
      caption(ctx, s);
      ghostHand(ctx, s, t);
      guide(ctx, s, t);
    },

    fx(name, data, s) {
      const kit = host.kit;
      const lineY = typeof data?.line === 'number' ? FLOOR - data.line : 200;
      const px0 = 36;
      if (name === 'good') {
        if (data?.mark === 'perfect') kit.popup(px0, lineY, 'Perfect! +60', 'good');
        else kit.popup(px0, lineY, 'Good +40', 'good');
      } else if (name === 'bad') {
        if (data?.mark === 'off') {
          kit.popup(px0, lineY, 'Too much!', 'bad');
          kit.shake(1);
        } else if (data?.mark === 'spill') {
          kit.popup(CX, BRIM_Y - 12, 'Spilled!', 'bad');
          kit.shake(2);
        } else if (data?.mark === 'alarm') kit.popup(CX, 120, 'Hands off!', 'bad');
      } else if (name === 'short') {
        kit.cue('tick');
        kit.popup(px0, FLOOR - s.cup.level, 'More...', 'info');
      } else if (name === 'score') {
        kit.popup(150, 66, `+${data?.bonus ?? 0}`, 'good');
      } else if (name === 'sachet') {
        kit.cue('whoosh');
        kit.popup(CX, 110, 'Classified', 'info');
      } else if (name === 'recipe') {
        kit.cue('pickup');
      } else if (name === 'pour') {
        noiseSfx({ dur: 0.22, freq: 900, q: 1.4, gain: 0.12 });
      } else if (name === 'clink') {
        tone({ freq: 2400, to: 2600, dur: 0.05, type: 'triangle', gain: 0.12 });
        tone({ freq: 3100, dur: 0.04, type: 'triangle', gain: 0.08, at: 0.06 });
      } else if (name === 'alarm') {
        for (let i = 0; i < 6; i++) tone({ freq: 880, dur: 0.18, type: 'square', gain: 0.1, at: i * 0.5 });
        kit.shake(1);
      }
    },

    dispose() {
      s3.me.dispose();
      s3.queue.forEach((c) => c.dispose());
      s3.props.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      s3.lampOn.dispose();
      s3.lampOff.dispose();
      s3.owned.forEach((x) => x.dispose());
    },
  };
}
