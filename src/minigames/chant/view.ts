/**
 * X4 Chant-off view. A 3D paddock (the campus pipeline: big-head delegates, ink outlines, gum
 * trees, a fence) with a 2D layer on top: the volume tug bar, the chant banner, the beat lane with
 * one word bubble per beat, and the ring. Reads state only; rebuildable at any time.
 */
import * as THREE from 'three';
import { STAGE_W } from '../../sim/minigame';
import type { FactionId } from '../../sim/ids';
import { INK, LOOKS, PAL, drawText, fill, panel, sprite, drawSprite, textWidth, wrapText, type Ctx, type MinigameView, type ViewHost } from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, box, col, gumTree, groundPlane, hex, makeCharacter, pixelPanel, propId, signBoard, speechBubble, tex, youRing,
  type Character, type GumTree, type Mouth,
} from '../../view/render';
import { noise, tone } from '../../audio/index';
import { CHANT_LINES_UI, MINIGAMES } from '../../data/content/minigames';
import {
  LEAD_IN, barAt, chantBeats, chantText, comboMult, factionTag, share,
  type Bar, type ChantInput, type ChantState, type Note,
} from './sim';

/** Lane geometry (stage px). */
const LANE_Y = 142;
const LANE_H = 34;
const LANE_MID = LANE_Y + (LANE_H >> 1);
const SPEED = 1.7; // px per tick
const RING_R = 15;
/** Height of the pinned one-line guide at the top of the stage. */
const GUIDE_H = 14;
const GUIDE_TEXT = 'Tap when each word hits the ring.';
/** Ghost hand comes back after this long without a hit (ticks). */
const GHOST_AFTER = 240;
/** Your bloc's depth (m): near the camera, under the lane. */
const ME_Z = 6.6;
const ME_X = -0.45;

const HAND = sprite(
  [
    '....oo......',
    '...owwo.....',
    '...owwo.....',
    '...owwoooo..',
    '...owwowwoo.',
    'oo.owwowwowo',
    'owoowwwwwwwo',
    'owwowwwwwwwo',
    '.owwwwwwwwwo',
    '..owwwwwwwo.',
    '...owwwwwwo.',
    '....oooooo..',
  ],
  { o: INK, w: PAL.paper },
);

function disc(ctx: Ctx, cx: number, cy: number, r: number, c: string): void {
  ctx.fillStyle = c;
  for (let y = -r; y <= r; y++) {
    const w = Math.floor(Math.sqrt(r * r + r * 0.8 - y * y));
    ctx.fillRect(cx - w, cy + y, w * 2 + 1, 1);
  }
}

function ring(ctx: Ctx, cx: number, cy: number, r: number, c: string, th: number): void {
  ctx.fillStyle = c;
  for (let y = -r - 1; y <= r + 1; y++) {
    for (let x = -r - 1; x <= r + 1; x++) {
      const d = Math.hypot(x, y);
      if (d <= r + 0.5 && d > r + 0.5 - th) ctx.fillRect(cx + x, cy + y, 1, 1);
    }
  }
}

interface Scene3D {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  me: Character;
  mates: Character[];
  rivals: Character[];
  chair: Character;
  trees: GumTree[];
  you: THREE.Mesh;
}

function buildScene(faction: FactionId, rivalF: FactionId, look: ViewHost['look'], seed: number): Scene3D {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(hex(PAL.sky));
  scene.fog = new THREE.Fog(hex(PAL.sky), 34, 80);
  scene.add(new THREE.AmbientLight(0xffffff, 0.68 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.34 * Math.PI);
  sun.position.set(-6, 12, 8);
  scene.add(sun);
  scene.add(groundPlane(120, 120, tex(TEX.grass())));

  // Paddock fence behind the rival bloc, with the sign.
  const fence = new THREE.Group();
  const wood = col(PAL.wood[2]);
  const dark = col(PAL.wood[1]);
  for (let x = -12; x <= 12; x += 4) box(0.24, 1.5, 0.24, dark, x, 0.75, 0, fence);
  box(25, 0.18, 0.1, wood, 0, 1.15, 0.14, fence);
  box(25, 0.18, 0.1, wood, 0, 0.6, 0.14, fence);
  fence.position.set(0, 0, -8.5);
  LowResPipeline.mark(fence, propId(), OUTLINE.prop);
  scene.add(fence);
  const sign = signBoard('THE PADDOCK', 3.6);
  sign.position.set(4.9, 2.15, -8.3);
  const post = new THREE.Group();
  box(0.16, 2.2, 0.16, dark, 3.4, 1.1, -8.4, post);
  box(0.16, 2.2, 0.16, dark, 6.4, 1.1, -8.4, post);
  LowResPipeline.mark(post, propId(), OUTLINE.prop);
  scene.add(post, sign);

  const trees = [gumTree(11, 1.25), gumTree(29, 1.1), gumTree(5, 1.4, true)];
  trees[0]!.root.position.set(7.5, 0, -10.5);
  trees[1]!.root.position.set(-9.5, 0, -4);
  trees[2]!.root.position.set(3, 0, -16);
  for (const g of trees) scene.add(g.root);

  // The rival bloc (far), facing the chair (the camera).
  const rivals: Character[] = [];
  const rx = [-2.4, -0.8, 0.8, 2.4];
  rx.forEach((x, i) => {
    const c = makeCharacter({ kind: rivalF, seed: seed * 7 + i * 13 + 1, tag: i === 1 ? undefined : null });
    c.root.position.set(x, 0, -4.4 + (i % 2) * 0.5);
    c.root.rotation.y = -x * 0.06;
    scene.add(c.root);
    rivals.push(c);
  });

  // Your bloc (near): you in front, two of yours behind.
  const me = makeCharacter({ kind: faction, look, player: true, tag: { text: 'YOU', bg: PAL.you[0], fg: PAL.paper } });
  me.root.position.set(ME_X, 0, ME_Z);
  scene.add(me.root);
  const mates: Character[] = [];
  [[-2.6, ME_Z - 1.4], [2.0, ME_Z - 1.5]].forEach(([x, z], i) => {
    const c = makeCharacter({ kind: faction, seed: seed * 5 + i * 17 + 3, tag: null });
    c.root.position.set(x as number, 0, z as number);
    c.root.rotation.y = (x as number) * 0.08;
    scene.add(c.root);
    mates.push(c);
  });
  const you = youRing();
  you.position.set(ME_X, you.position.y, ME_Z);
  scene.add(you);

  // The chair, on the side, with papers.
  const chair = makeCharacter({ kind: 'secretariat', seed: 9, pose: 'papers', tag: null });
  chair.root.position.set(-4.6, 0, -0.6);
  chair.root.rotation.y = 0.7;
  scene.add(chair.root);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 120);
  camera.position.set(0, 12.5, 19.5);
  camera.lookAt(0, 0.6, -1.2);
  return { scene, camera, me, mates, rivals, chair, trees, you };
}

export function createChantView(host: ViewHost): MinigameView<ChantState, ChantInput> {
  let built: Scene3D | null = null;
  let builtFor = '';
  const mouths = new Map<Character, Mouth>();
  const v = new THREE.Vector3();
  const flavour = MINIGAMES.chant.flavour[host.faction];

  function scene3d(s: ChantState): Scene3D {
    const key = `${s.faction}:${s.rivalFaction}`;
    if (!built || builtFor !== key) {
      if (built) disposeScene(built);
      built = buildScene(s.faction, s.rivalFaction, host.look, host.seed);
      builtFor = key;
      mouths.clear();
    }
    return built;
  }

  function disposeScene(b: Scene3D): void {
    for (const c of [b.me, ...b.mates, ...b.rivals, b.chair]) c.dispose();
    b.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
  }

  /** World object -> stage px. */
  function toStage(obj: THREE.Object3D, cam: THREE.Camera): [number, number] {
    const f = host.frame();
    obj.getWorldPosition(v);
    v.project(cam);
    const x = ((v.x * 0.5 + 0.5) * f.world.W * f.world.s) / f.ui.s - f.stage.x;
    const y = ((-v.y * 0.5 + 0.5) * f.world.H * f.world.s) / f.ui.s - f.stage.y;
    return [Math.round(x), Math.round(y)];
  }

  function setMouth(c: Character, m: Mouth): void {
    if (mouths.get(c) === m) return;
    mouths.set(c, m);
    c.setMouth(m);
  }

  /** Arms up and a hop on the beat (p 0..1). */
  function pump(c: Character, p: number, notepad = false): void {
    c.armR.rotation.z = 0.15 + 2.45 * p;
    c.armR.rotation.x = 0;
    if (!notepad) {
      c.armL.rotation.z = -0.15 - 2.45 * p;
      c.armL.rotation.x = 0;
    }
    c.body.position.y = 0.22 * p;
  }

  function lastRivalBeat(s: ChantState, now: number): number {
    const bi = barAt(s, now);
    for (let i = bi; i >= Math.max(0, bi - 1); i--) {
      const b = s.bars[i] as Bar;
      for (let k = chantBeats(b.rival) - 1; k >= 0; k--) {
        const bt = b.tick + k * b.tpb;
        if (bt <= now) return bt;
      }
    }
    return -999;
  }

  function animate(sc: Scene3D, s: ChantState, now: number, t: number): void {
    const reduce = host.settings.reduceMotion;
    const pHit = Math.max(0, 1 - (now - s.lastHitTick) / 16);
    const pRival = s.tick < s.end ? Math.max(0, 1 - (now - lastRivalBeat(s, now)) / 16) : 0;
    const sad = s.judge === 'miss' && now - s.judgeTick < 24;
    sc.me.update(t, 0);
    pump(sc.me, reduce ? Math.min(pHit, 0.6) : pHit, s.faction === 'media');
    setMouth(sc.me, pHit > 0.3 ? 'shout' : sad ? 'o' : 'smile');
    sc.mates.forEach((c, i) => {
      c.update(t, 0);
      const p = Math.max(0, 1 - (now - s.lastHitTick - i * 2) / 16);
      pump(c, reduce ? Math.min(p, 0.6) : p, s.faction === 'media');
      setMouth(c, p > 0.3 ? 'shout' : sad ? 'o' : 'smile');
    });
    sc.rivals.forEach((c, i) => {
      c.update(t, 0);
      const p = Math.max(0, pRival - (i % 2) * 0.1);
      pump(c, reduce ? Math.min(p, 0.6) : p, s.rivalFaction === 'media');
      setMouth(c, p > 0.3 ? 'shout' : 'flat');
    });
    sc.chair.update(t, 0);
    for (const g of sc.trees) g.update(t);
    sc.you.scale.setScalar(1 + (Math.floor(t * 3) % 2) * 0.06);
  }

  const tagW = (text: string): number => textWidth(text) + 6;

  /** A speech bubble to the right of a name tag, tail pointing left; wraps if it runs out. */
  function sideBubble(ctx: Ctx, text: string, x: number, y: number): void {
    const lines = wrapText(text, STAGE_W - 2 - x - 8);
    const w = Math.max(...lines.map((l) => textWidth(l))) + 8;
    const h = lines.length * 10 + 3;
    pixelPanel(ctx, x, y, w, h, PAL.paper);
    fill(ctx, x - 2, y + 4, 3, 3, INK);
    fill(ctx, x - 1, y + 5, 2, 1, PAL.paper);
    lines.forEach((l, i) => drawText(ctx, l, x + 4, y + 2 + i * 10, INK));
  }

  function nameTag(ctx: Ctx, x: number, y: number, text: string, bg: string, fg: string): void {
    const w = textWidth(text) + 6;
    pixelPanel(ctx, x - (w >> 1), y - 13, w, 11, bg);
    drawText(ctx, text, x - (w >> 1) + 3, y - 11, fg);
    fill(ctx, x, y - 2, 1, 2, INK);
  }

  // ------------------------------------------------------------------ 2D layer

  function volumeBar(ctx: Ctx, s: ChantState): void {
    const x = 2;
    const y = GUIDE_H + 2;
    const w = STAGE_W - 4;
    const h = 19;
    const total = s.mine + s.rival;
    const sh = total > 0 ? share(s) : 0.5;
    const mineC = LOOKS[s.faction].tag?.bg ?? PAL.you[1];
    const rivalC = LOOKS[s.rivalFaction].tag?.bg ?? PAL.ui.bad;
    panel(ctx, { x, y, w, h }, rivalC);
    const split = Math.round((w - 2) * sh);
    if (split > 0) fill(ctx, x + 1, y + 1, split, h - 2, mineC);
    fill(ctx, x + 1 + split - 1, y + 1, 2, h - 2, PAL.marker[2]);
    fill(ctx, x + 1 + split - 1, y, 2, 1, INK);
    // majority mark
    fill(ctx, x + (w >> 1), y + h - 4, 1, 3, INK);
    const pct = total > 0 ? `${Math.round(sh * 100)}%` : '50%';
    const pw = drawText(ctx, pct, x + 4, y + 2, PAL.paper, { outline: INK, scale: 2 });
    drawText(ctx, 'YOU', x + 8 + pw, y + 6, PAL.paper, { outline: INK });
    const rt = factionTag(s.rivalFaction);
    drawText(ctx, rt, x + w - 4 - textWidth(rt), y + 6, PAL.paper, { outline: INK });
  }

  function banner(ctx: Ctx, s: ChantState, now: number): void {
    const n = s.notes[s.next];
    const bi = n ? n.bar : barAt(s, now);
    const bar = s.bars[bi];
    if (!bar || s.finished) return;
    const text = chantText(bar.mine);
    const lines = wrapText(text, STAGE_W - 8, undefined, 2);
    const colr = bar.bonus ? PAL.marker[1] : PAL.paper;
    const y0 = LANE_Y - 6 - lines.length * 17;
    // a light bounce on each of your beats
    const beatAge = (now - bar.tick) % bar.tpb;
    const hop = !host.settings.reduceMotion && now >= bar.tick && beatAge < 4 ? 1 : 0;
    lines.forEach((l, i) => {
      const w = textWidth(l) * 2;
      drawText(ctx, l, (STAGE_W - w) >> 1, y0 + i * 17 - hop, colr, { outline: INK, scale: 2 });
    });
  }

  function lane(ctx: Ctx, s: ChantState, now: number, t: number, ringX: number, dir: number): void {
    // band
    ctx.fillStyle = PAL.ui.shade;
    ctx.fillRect(-60, LANE_Y, STAGE_W + 120, LANE_H);
    fill(ctx, -60, LANE_Y - 1, STAGE_W + 120, 1, INK);
    fill(ctx, -60, LANE_Y + LANE_H, STAGE_W + 120, 1, INK);
    const xAt = (tick: number): number => Math.round(ringX + dir * (tick - now) * SPEED);
    // beat marks: a short tick on every beat, a dot where the beat is silent
    const b0 = Math.max(0, barAt(s, now) - 1);
    for (let i = b0; i < Math.min(s.bars.length, b0 + 4); i++) {
      const b = s.bars[i] as Bar;
      for (let k = 0; k < 4; k++) {
        const bt = b.tick + k * b.tpb;
        const x = xAt(bt);
        if (x < -10 || x > STAGE_W + 10 || bt >= s.end) continue;
        fill(ctx, x, LANE_Y + 1, 1, 3, PAL.path[0]);
        fill(ctx, x, LANE_Y + LANE_H - 4, 1, 3, PAL.path[0]);
        if (k >= b.count) fill(ctx, x - 1, LANE_MID - 1, 3, 3, PAL.path[0]);
      }
    }
    // the ring (pulses on every beat)
    const bar = s.bars[barAt(s, now)] as Bar;
    const age = now >= bar.tick ? (now - bar.tick) % bar.tpb : 99;
    const pulse = age < 6 && s.tick < s.end;
    disc(ctx, ringX, LANE_MID, RING_R - 2, pulse ? PAL.marker[0] : PAL.ui.chip);
    ring(ctx, ringX, LANE_MID, RING_R + (pulse ? 1 : 0), INK, 1);
    ring(ctx, ringX, LANE_MID, RING_R - 1 + (pulse ? 1 : 0), pulse ? PAL.marker[2] : PAL.marker[1], 2);
    ring(ctx, ringX, LANE_MID, RING_R - 3, INK, 1);
    // notes: the passed ones first, then the pending ones from the far end in
    const lo = Math.max(0, s.next - 6);
    const hi = Math.min(s.notes.length, s.next + 6);
    for (let i = hi - 1; i >= lo; i--) {
      const n = s.notes[i] as Note;
      if (n.res === 1 || n.res === 2) {
        const a = now - n.at;
        if (a < 12) burst(ctx, ringX, a, n.bonus);
        continue;
      }
      const x = xAt(n.tick);
      if (x < -40 || x > STAGE_W + 40) continue;
      bubble(ctx, n, x, n.res === 3, i === s.next, t);
    }
  }

  function bubble(ctx: Ctx, n: Note, x: number, missed: boolean, next: boolean, t: number): void {
    const w = Math.max(30, textWidth(n.text) + 10);
    const h = 24;
    const x0 = Math.round(x - w / 2);
    const y0 = LANE_MID - (h >> 1);
    const bg = missed ? PAL.metal[1] : n.bonus ? PAL.marker[1] : PAL.paper;
    if (next) {
      const on = host.settings.reduceMotion || Math.floor(t * 4) % 2 === 0;
      panel(ctx, { x: x0 - 2, y: y0 - 2, w: w + 4, h: h + 4 }, on ? PAL.marker[2] : PAL.marker[0]);
    }
    panel(ctx, { x: x0, y: y0, w, h }, bg, { hi: missed ? PAL.metal[2] : n.bonus ? PAL.marker[2] : PAL.path[3], lo: missed ? PAL.metal[0] : n.bonus ? PAL.marker[0] : PAL.path[1] });
    drawText(ctx, n.text, x0 + Math.round((w - textWidth(n.text)) / 2), y0 + 8, missed ? PAL.metal[0] : INK);
    if (missed) fill(ctx, x0 + 3, y0 + 11, w - 6, 1, PAL.metal[0]);
  }

  function burst(ctx: Ctx, x: number, age: number, bonus: boolean): void {
    const r = RING_R + 2 + age * 2;
    const c = bonus ? PAL.marker[2] : PAL.flyer[4];
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      fill(ctx, Math.round(x + Math.cos(a) * r) - 1, Math.round(LANE_MID + Math.sin(a) * r) - 1, 3, 3, c);
    }
  }

  function judgeLine(ctx: Ctx, s: ChantState, now: number, ringX: number, dir: number): void {
    const age = now - s.judgeTick;
    const y = LANE_Y + LANE_H + 5;
    if (s.judge && age < 40) {
      const [text, c] =
        s.judge === 'perfect' ? ['PERFECT!', PAL.flyer[4]] : s.judge === 'good' ? ['GOOD', PAL.paper] : s.judge === 'miss' ? ['Missed it', PAL.flyer[0]] : ['Off the beat', PAL.flyer[0]];
      const w = textWidth(text);
      const x = dir > 0 ? Math.max(2, ringX - RING_R) : Math.min(STAGE_W - 2 - w, ringX + RING_R - w);
      drawText(ctx, text, x, y - (age < 4 ? 1 : 0), c, { outline: INK });
    }
    if (s.combo >= 2) {
      const mult = comboMult(s.combo);
      const label = mult > 1 ? `COMBO x${mult}` : 'COMBO';
      const num = String(s.combo);
      const nw = textWidth(num) * 2;
      const lw = textWidth(label);
      const right = dir > 0 ? STAGE_W - 4 : 4 + nw + 3 + lw;
      drawText(ctx, num, right - lw - 3 - nw, y - 2, PAL.marker[2], { outline: INK, scale: 2 });
      drawText(ctx, label, right - lw, y + 5, mult > 1 ? PAL.marker[1] : PAL.paper, { outline: INK });
    }
  }

  function ghost(ctx: Ctx, s: ChantState, now: number, ringX: number): void {
    if (now - s.lastHitTick < GHOST_AFTER || s.finished) return;
    const n = s.notes[s.next];
    if (!n) return;
    const d = n.tick - now;
    const down = Math.abs(d) <= 4;
    drawSprite(ctx, HAND, ringX - 7, LANE_MID + 2 + (down ? 0 : 5), { scale: 2 });
    if (down || d > 60) drawText(ctx, 'TAP!', ringX + 14, LANE_MID + 12, PAL.marker[2], { outline: INK });
  }

  /** The instruction, pinned for the whole round, with a little ring + bubble picture. */
  function guide(ctx: Ctx): void {
    panel(ctx, { x: 2, y: 0, w: STAGE_W - 4, h: GUIDE_H }, PAL.ui.chip, { hi: PAL.ui.chipHi });
    disc(ctx, 10, 7, 4, PAL.ui.chip);
    ring(ctx, 10, 7, 5, PAL.marker[1], 2);
    fill(ctx, 16, 4, 7, 7, PAL.paper);
    fill(ctx, 16, 4, 7, 1, INK);
    drawText(ctx, GUIDE_TEXT, 27, 3, PAL.paper);
  }

  function caption(ctx: Ctx, text: string): void {
    const lines = wrapText(text, 160);
    const h = lines.length * 10 + 6;
    const y = 288 - h - 3;
    panel(ctx, { x: 4, y, w: 172, h }, PAL.ui.chip, { hi: PAL.ui.chipHi });
    lines.forEach((l, i) => drawText(ctx, l, 9, y + 4 + i * 10, PAL.paper));
  }

  return {
    input(e) {
      // One verb: any touch down on the stage is a chant beat.
      if (e.type === 'down') return { t: 'tap' };
      return null;
    },

    render(s, alpha, t) {
      const sc = scene3d(s);
      const now = s.finished ? s.tick : s.tick + alpha - 1;
      const f = host.frame();
      sc.camera.aspect = f.world.W / f.world.H;
      sc.camera.updateProjectionMatrix();
      animate(sc, s, now, t);
      host.gl().render(sc.scene, sc.camera);
      const ctx = host.ctx;
      const left = host.settings.leftHand;
      const ringX = left ? STAGE_W - 34 : 34;
      const dir = left ? -1 : 1;

      // tags and bubbles over the 3D
      const [mx, my] = toStage(sc.me.anchor, sc.camera);
      nameTag(ctx, mx, my, 'YOU', PAL.you[0], PAL.paper);
      const lead = sc.rivals[1] as Character;
      const [rx, ry] = toStage(lead.anchor, sc.camera);
      const rTag = LOOKS[s.rivalFaction].tag;
      const rName = factionTag(s.rivalFaction);
      if (rTag) nameTag(ctx, rx, ry, rName, rTag.bg, rTag.fg);
      const bar = s.bars[barAt(s, now)];
      if (bar && !s.finished && now >= LEAD_IN - 40) {
        const chanting = now - lastRivalBeat(s, now) < bar.tpb * 1.5;
        if (chanting) sideBubble(ctx, chantText(bar.rival), rx + (tagW(rName) >> 1) + 5, ry - 13);
        const nextBar = s.bars[barAt(s, now) + 1];
        if (nextBar?.bonus && now >= bar.tick) {
          const [cx, cy] = toStage(sc.chair.anchor, sc.camera);
          speechBubble(ctx, CHANT_LINES_UI.call, cx, cy - 2, 90, { W: STAGE_W });
        }
      }

      guide(ctx);
      volumeBar(ctx, s);
      banner(ctx, s, now);
      lane(ctx, s, now, t, ringX, dir);
      judgeLine(ctx, s, now, ringX, dir);
      ghost(ctx, s, now, ringX);
      if (s.tick < 230) caption(ctx, flavour);
    },

    fx(name, data, s) {
      const ringX = host.settings.leftHand ? STAGE_W - 34 : 34;
      if (name === 'good' || name === 'tap') {
        const gain = Number(data?.gain ?? 0);
        host.kit.popup(ringX, LANE_Y - 2, `+${gain}`, 'good');
        noise({ dur: 0.12, freq: data?.bonus ? 1400 : 900, q: 1.4, gain: 0.22 });
      } else if (name === 'bad') {
        host.kit.popup(ringX + 30, LANE_MID - 4, 'Shh!', 'bad');
        host.kit.shake(1);
      } else if (name === 'score') {
        host.kit.popup(STAGE_W - 40, LANE_Y - 2, `x${comboMult(s.combo)}!`, 'good');
      } else if (name === 'call') {
        host.kit.cue('gavel');
      } else if (name === 'sixseven') {
        host.kit.popup(STAGE_W >> 1, LANE_Y - 40, CHANT_LINES_UI.response, 'good');
        tone({ freq: 784, dur: 0.1, gain: 0.2 });
        tone({ freq: 988, dur: 0.16, gain: 0.2, at: 0.1 });
      }
    },

    dispose() {
      if (built) disposeScene(built);
      built = null;
    },
  };
}
