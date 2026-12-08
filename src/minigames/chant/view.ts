/**
 * X4 Chant-off view. A 3D paddock (the campus pipeline: big-head delegates, ink outlines, gum
 * trees, a fence) with a deliberately bare 2D layer on top: the pinned instruction line, the beat
 * lane with one word tile per spoken chunk arriving at the ring, and the tug bar (the one counter).
 * Reads state only; rebuildable at any time.
 */
import * as THREE from 'three';
import { STAGE_W } from '../../sim/minigame';
import type { FactionId } from '../../sim/ids';
import { INK, LOOKS, PAL, drawText, fitText, fill, panel, sprite, drawSprite, textWidth, type Ctx, type MinigameView, type ViewHost } from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, box, col, gumTree, groundPlane, hex, makeCharacter, propId, tex,
  type Character, type GumTree, type Mouth,
} from '../../view/render';
import { noise, tone } from '../../audio/index';
import { barAt, factionTag, share, type Bar, type ChantInput, type ChantState, type Note } from './sim';

/** Lane geometry (stage px). */
const LANE_Y = 142;
const LANE_H = 34;
const LANE_MID = LANE_Y + (LANE_H >> 1);
const SPEED = 1.7; // px per tick
const RING_R = 15;
/** Height of the pinned one-line guide at the top of the stage. */
const GUIDE_H = 14;
const GUIDE_TEXT = 'Tap when each word hits the ring.';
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

  const trees = [gumTree(11, 1.25), gumTree(29, 1.1), gumTree(5, 1.4, true)];
  trees[0]!.root.position.set(7.5, 0, -10.5);
  trees[1]!.root.position.set(-9.5, 0, -4);
  trees[2]!.root.position.set(3, 0, -16);
  for (const g of trees) scene.add(g.root);

  // The rival bloc (far), facing the chair (the camera).
  const rivals: Character[] = [];
  const rx = [-2.4, -0.8, 0.8, 2.4];
  rx.forEach((x, i) => {
    const c = makeCharacter({ kind: rivalF, seed: seed * 7 + i * 13 + 1, tag: null });
    c.root.position.set(x, 0, -4.4 + (i % 2) * 0.5);
    c.root.rotation.y = -x * 0.06;
    scene.add(c.root);
    rivals.push(c);
  });

  // Your bloc (near): you in front, two of yours behind.
  const me = makeCharacter({ kind: faction, look, player: true, tag: null });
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

  // The chair, on the side, with papers.
  const chair = makeCharacter({ kind: 'secretariat', seed: 9, pose: 'papers', tag: null });
  chair.root.position.set(4.1, 0, -2.8);
  chair.root.rotation.y = -0.5;
  scene.add(chair.root);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 120);
  camera.position.set(0, 12.5, 19.5);
  camera.lookAt(0, 0.6, -1.2);
  return { scene, camera, me, mates, rivals, chair, trees };
}

export function createChantView(host: ViewHost): MinigameView<ChantState, ChantInput> {
  let built: Scene3D | null = null;
  let builtFor = '';
  const mouths = new Map<Character, Mouth>();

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

  function setMouth(c: Character, m: Mouth): void {
    if (mouths.get(c) === m) return;
    mouths.set(c, m);
    c.setMouth(m);
  }

  /** Arms up and a hop on the beat (p 0..1). */
  function pump(c: Character, p: number, notepad = false): void {
    c.armR.rotation.z = 0.15 + 1.2 * p;
    c.armR.rotation.x = 0;
    if (!notepad) {
      c.armL.rotation.z = -0.15 - 1.2 * p;
      c.armL.rotation.x = 0;
    }
    c.body.position.y = 0.1 * p;
  }

  function animate(sc: Scene3D, s: ChantState, now: number, t: number): void {
    const reduce = host.settings.reduceMotion;
    const pHit = Math.max(0, 1 - (now - s.lastHitTick) / 16);
    const sad = s.judge === 'miss' && now - s.judgeTick < 24;
    sc.me.update(t, 0);
    pump(sc.me, reduce ? 0 : pHit, s.faction === 'media');
    setMouth(sc.me, pHit > 0.3 ? 'shout' : sad ? 'o' : 'smile');
    sc.mates.forEach((c, i) => {
      c.update(t, 0);
      const p = Math.max(0, 1 - (now - s.lastHitTick - i * 2) / 16);
      pump(c, reduce ? 0 : p, s.faction === 'media');
      setMouth(c, p > 0.3 ? 'shout' : sad ? 'o' : 'smile');
    });
    for (const c of sc.rivals) c.update(t * 0.5, 0);
    sc.chair.update(t, 0);
    for (const g of sc.trees) g.update(t);
  }

  // ------------------------------------------------------------------ 2D layer

  /** The one progress counter: a tug between YOU (left) and the rival bloc (right), no numbers. */
  function volumeBar(ctx: Ctx, s: ChantState): void {
    const x = 4;
    const w = STAGE_W - 8;
    const h = 15;
    const y = 288 - h - 4;
    const sh = share(s);
    const mineC = LOOKS[s.faction].tag?.bg ?? PAL.you[1];
    const rivalC = s.faction === 'observer' ? PAL.path[2] : PAL.metal[1];
    panel(ctx, { x, y, w, h }, rivalC);
    const split = Math.round((w - 2) * sh);
    if (split > 0) fill(ctx, x + 1, y + 1, split, h - 2, mineC);
    fill(ctx, x + split, y, 1, h, INK);
    fill(ctx, x + (w >> 1), y + h - 3, 1, 2, INK); // majority mark
    drawText(ctx, 'YOU', x + 4, y + 4, PAL.paper, { outline: INK });
    const rt = factionTag(s.rivalFaction);
    drawText(ctx, rt, x + w - 4 - textWidth(rt), y + 4, PAL.paper, { outline: INK });
  }

  function lane(ctx: Ctx, s: ChantState, now: number, ringX: number, dir: number): void {
    // band
    ctx.fillStyle = PAL.ui.shade;
    ctx.fillRect(-60, LANE_Y, STAGE_W + 120, LANE_H);
    fill(ctx, -60, LANE_Y - 1, STAGE_W + 120, 1, INK);
    fill(ctx, -60, LANE_Y + LANE_H, STAGE_W + 120, 1, INK);
    const xAt = (tick: number): number => Math.round(ringX + dir * (tick - now) * SPEED);
    // beat marks: a short tick on every beat
    const b0 = Math.max(0, barAt(s, now) - 1);
    for (let i = b0; i < Math.min(s.bars.length, b0 + 4); i++) {
      const b = s.bars[i] as Bar;
      for (let k = 0; k * b.tpb < b.len; k++) {
        const bt = b.tick + k * b.tpb;
        const x = xAt(bt);
        if (x < -10 || x > STAGE_W + 10 || bt >= s.end) continue;
        fill(ctx, x, LANE_Y + 1, 1, 3, PAL.path[0]);
        fill(ctx, x, LANE_Y + LANE_H - 4, 1, 3, PAL.path[0]);
      }
    }
    // the ring reacts to every tap: a quick swell, gold for a clean word, red for a stray
    const age = now - s.lastTap;
    const pulse = age >= 0 && age < 10 ? Math.round(4 * (1 - age / 10)) : 0;
    const hitNow = pulse > 0 && s.lastHitTick === s.lastTap;
    const strayNow = pulse > 0 && s.lastStrayTick === s.lastTap;
    const R = RING_R + pulse;
    if (hitNow) disc(ctx, ringX, LANE_MID, R + 2, PAL.paper);
    disc(ctx, ringX, LANE_MID, R - 2, hitNow ? PAL.marker[1] : PAL.ui.chip);
    ring(ctx, ringX, LANE_MID, R, INK, 1);
    ring(ctx, ringX, LANE_MID, R - 1, strayNow ? PAL.flyer[0] : PAL.marker[1], 2);
    ring(ctx, ringX, LANE_MID, RING_R - 3, INK, 1);
    // notes: the passed ones first, then the pending ones from the far end in
    const lo = Math.max(0, s.next - 6);
    const hi = Math.min(s.notes.length, s.next + 6);
    for (let i = hi - 1; i >= lo; i--) {
      const n = s.notes[i] as Note;
      const a = now - n.at;
      if (n.res === 1 || n.res === 2) {
        // hit: the tile pops in gold on the ring, then is gone
        if (a < 26) bubble(ctx, n, n.text, ringX, 'hit', -Math.min(4, Math.round(a / 2)));
        continue;
      }
      // miss: the tile greys and drops out of the lane
      if (n.res === 3 && a > 36) continue;
      const x = n.res === 3 ? ringX : xAt(n.tick);
      // Close notes (custom rhythms) get their label shortened so bubbles never overlap.
      const prev = s.notes[i - 1];
      const nxt = s.notes[i + 1];
      const gap = Math.min(prev ? n.tick - prev.tick : 999, nxt ? nxt.tick - n.tick : 999);
      const label = fitText(n.text, Math.max(16, Math.floor(gap * SPEED) - 16));
      const bw = bubbleW(label, n.bonus);
      if (x - bw / 2 < 1 || x + bw / 2 > STAGE_W - 1) continue;
      bubble(ctx, n, label, x, n.res === 3 ? 'missed' : i === s.next ? 'next' : 'idle', n.res === 3 ? Math.min(14, Math.round(a * 0.6)) : 0);
    }
  }

  function bubble(ctx: Ctx, n: Note, label: string, x: number, look: 'idle' | 'next' | 'hit' | 'missed', dy: number): void {
    const missed = look === 'missed';
    const next = look === 'next';
    const w = bubbleW(label, n.bonus);
    const h = 24;
    const x0 = Math.max(1, Math.min(STAGE_W - 1 - w, Math.round(x - w / 2)));
    const y0 = LANE_MID - (h >> 1) + dy;
    const bg = missed ? PAL.metal[1] : look === 'hit' ? PAL.marker[1] : PAL.paper;
    if (next) panel(ctx, { x: x0 - 2, y: y0 - 2, w: w + 4, h: h + 4 }, PAL.marker[1]);
    panel(ctx, { x: x0, y: y0, w, h }, bg, { hi: missed ? PAL.metal[2] : PAL.path[3], lo: missed ? PAL.metal[0] : PAL.path[1] });
    const tw = textWidth(label) + (n.bonus ? textWidth(' x3') : 0);
    const tx = drawText(ctx, label, x0 + Math.round((w - tw) / 2), y0 + 8, missed ? PAL.metal[0] : INK);
    if (n.bonus) drawText(ctx, ' x3', x0 + Math.round((w - tw) / 2) + tx, y0 + 8, missed ? PAL.metal[0] : PAL.ui.accentDark);
    if (missed) fill(ctx, x0 + 3, y0 + 11, w - 6, 1, PAL.metal[0]);
  }

  function bubbleW(text: string, bonus = false): number {
    return Math.max(30, textWidth(text) + (bonus ? textWidth(' x3') : 0) + 10);
  }

  /** One short verdict per word, above the ring, one at a time. */
  function verdict(ctx: Ctx, s: ChantState, now: number, ringX: number): void {
    if (!s.judge || s.finished) return;
    const age = now - s.judgeTick;
    if (s.judge === 'stray') {
      // a small red "-1" by the ring, drifting up
      if (age < 30) drawText(ctx, '-1', ringX + RING_R + 4, LANE_Y - 10 - Math.min(6, age >> 2), PAL.flyer[0], { outline: INK });
      return;
    }
    if (age >= 36) return;
    const text = s.judge === 'perfect' ? 'Nice' : s.judge === 'early' ? 'Early' : s.judge === 'late' ? 'Late' : 'Miss';
    const c = s.judge === 'miss' ? PAL.metal[2] : s.judge === 'perfect' ? PAL.marker[1] : PAL.paper;
    const w = textWidth(text) * 2;
    const x = Math.max(2, Math.min(STAGE_W - 2 - w, ringX - (w >> 1)));
    drawText(ctx, text, x, LANE_Y - 22, c, { outline: INK, scale: 2 });
  }

  /** The ghost hand shows until the first word lands, then never again. */
  function ghostOn(s: ChantState): boolean {
    return s.tick > 0 && !s.finished && s.perfect + s.good === 0;
  }

  /** Beside the ring (below it, never over the arriving tile), pressing on each word. */
  function ghost(ctx: Ctx, s: ChantState, now: number, ringX: number, dir: number): void {
    if (!ghostOn(s)) return;
    const n = s.notes[s.next];
    if (!n) return;
    const down = Math.abs(n.tick - now) <= 4;
    const y = LANE_Y + LANE_H + 4 + (down ? 0 : 4);
    drawSprite(ctx, HAND, ringX - 12, y, { scale: 2 });
    if (down) {
      const w = textWidth('Tap!');
      drawText(ctx, 'Tap!', dir > 0 ? ringX + 16 : ringX - 16 - w, y + 8, PAL.paper, { outline: INK });
    }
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

      // Only the instruction line, the lane (ring + word tiles) and the tug bar.
      // (not over the intro card or the countdown, nor under the result card)
      if (s.tick > 0 && !s.finished && s.perfect + s.good === 0) guide(ctx); // learned after the first word
      lane(ctx, s, now, ringX, dir);
      verdict(ctx, s, now, ringX);
      ghost(ctx, s, now, ringX, dir);
      volumeBar(ctx, s);
    },

    fx(name, data) {
      if (name === 'good') {
        noise({ dur: 0.12, freq: data?.bonus ? 1400 : 900, q: 1.4, gain: 0.22 });
        tone({ freq: 660, dur: 0.07, gain: 0.12 });
      } else if (name === 'stray') {
        noise({ dur: 0.09, freq: 160, q: 0.8, gain: 0.3 }); // a dull thud
      } else if (name === 'call') {
        host.kit.cue('gavel');
      } else if (name === 'sixseven') {
        tone({ freq: 784, dur: 0.1, gain: 0.15 });
      }
    },

    dispose() {
      if (built) disposeScene(built);
      built = null;
    },
  };
}
