/**
 * X4 Chant-off view. A 3D paddock (the campus pipeline: big-head delegates, ink outlines, gum
 * trees, a fence) with a deliberately bare 2D layer on top: the pinned instruction line, a quiet
 * "Chant 2 of 4" pip row, the call line (what the rival bloc is chanting, then yours), the beat
 * lane (the ring swells softly on every beat; beat marks and word tiles slide into it; a closing
 * ring around the next word meets the ring exactly on its beat) and the tug bar.
 * Fully readable muted: everything audible is also visible. Reads state only.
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
import {
  CHANTS, DEMO_TICK, LEAD_IN, LEAD_TICKS, TILE_EXIT, COUNT_IN, CHUNKS, chantAt, factionTag, share,
  type Chant, type ChantInput, type ChantState, type Note,
} from './sim';

/** Lane geometry (stage px). */
const LANE_Y = 142;
const LANE_H = 34;
const LANE_MID = LANE_Y + (LANE_H >> 1);
const RING_R = 15;
/** Ring centre from the near edge; tiles enter at the far stage edge LEAD_TICKS before their beat. */
const RING_IN = 28;
const SPEED = (STAGE_W - RING_IN) / LEAD_TICKS; // px per tick
/** The closing approach ring starts this far out, one beat before the word. */
const APPROACH = 16;
/** Height of the pinned one-line guide at the top of the stage. */
const GUIDE_H = 14;
const GUIDE_TEXT = 'Tap as each word meets the ring.';
const PIPS_Y = 17;
const CALL_Y = 29;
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

function tri(ctx: Ctx, x: number, y: number, dir: number, c: string): void {
  // a small solid arrow, 4 px tall, pointing dir (+1 right, -1 left)
  for (let i = 0; i < 4; i++) fill(ctx, dir > 0 ? x + i : x - i, y - 3 + i, 1, 7 - 2 * i, c);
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

  /** 0..1: how recently the current call chunk was spoken (the rival bloc, or the chair). */
  function callPulse(s: ChantState, now: number): { p: number; chair: boolean } {
    const ch = s.chants[chantAt(s, now)];
    if (!ch || now < ch.tick || now >= ch.hand) return { p: 0, chair: false };
    let p = 0;
    for (const c of ch.calls) if (now >= c.tick) p = Math.max(p, 1 - (now - c.tick) / 14);
    return { p: Math.max(0, p), chair: ch.bonus };
  }

  function animate(sc: Scene3D, s: ChantState, now: number, t: number): void {
    const reduce = host.settings.reduceMotion;
    const pHit = Math.max(0, 1 - (now - s.lastHitTick) / 16);
    const sad = (s.judge === 'miss' || s.judge === 'early') && now - s.judgeTick < 24;
    sc.me.update(t, 0);
    pump(sc.me, reduce ? 0 : pHit, s.faction === 'media');
    setMouth(sc.me, pHit > 0.3 ? 'shout' : sad ? 'o' : 'smile');
    sc.mates.forEach((c, i) => {
      c.update(t, 0);
      const p = Math.max(0, 1 - (now - s.lastHitTick - i * 2) / 16);
      pump(c, reduce ? 0 : p, s.faction === 'media');
      setMouth(c, p > 0.3 ? 'shout' : sad ? 'o' : 'smile');
    });
    const call = callPulse(s, now);
    for (const c of sc.rivals) {
      c.update(t * 0.5, 0);
      const p = call.chair ? 0 : call.p;
      pump(c, reduce ? 0 : p * 0.8);
      setMouth(c, p > 0.3 ? 'shout' : 'smile');
    }
    sc.chair.update(t, 0);
    setMouth(sc.chair, call.chair && call.p > 0.3 ? 'shout' : 'smile');
    for (const g of sc.trees) g.update(t);
  }

  // ------------------------------------------------------------------ 2D layer

  /** The tug between YOU (left) and the rival bloc (right), no numbers. */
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

  /** "Chant 2 of 4" and a pip per chant: quiet, static except when a chant ends. */
  function pips(ctx: Ctx, s: ChantState, now: number): void {
    const cur = now < LEAD_IN ? -1 : chantAt(s, now);
    const label = cur < 0 ? `${CHANTS} chants` : `Chant ${cur + 1} of ${CHANTS}`;
    const pw = CHANTS * 8;
    const w = textWidth(label) + 6 + pw;
    const x = Math.round((STAGE_W - w) / 2);
    panel(ctx, { x: x - 4, y: PIPS_Y - 2, w: w + 8, h: 11 }, PAL.ui.shade);
    drawText(ctx, label, x, PIPS_Y, PAL.paper);
    for (let i = 0; i < CHANTS; i++) {
      const px = x + textWidth(label) + 6 + i * 8;
      const done = i < cur || s.finished;
      fill(ctx, px, PIPS_Y, 6, 6, INK);
      fill(ctx, px + 1, PIPS_Y + 1, 4, 4, done ? PAL.marker[1] : i === cur ? PAL.paper : PAL.metal[0]);
    }
  }

  /** Their turn: each word of the call pops above the rival bloc on its beat, in their colour. */
  function callPop(ctx: Ctx, s: ChantState, now: number): void {
    if (now < LEAD_IN || s.finished) return;
    const ch = s.chants[chantAt(s, now)] as Chant;
    if (now < ch.tick) return;
    if (now >= ch.hand) {
      // your turn: their line stays up, dimmed, so you can see what you are answering
      const chunks = ch.bonus ? ['Motion', '4.67.'] : CHUNKS[ch.rival as keyof typeof CHUNKS];
      const line = chunks.map((c, i) => c.replace(/-/g, '') + (c.endsWith('-') || chunks[i + 1]?.startsWith('-') ? '' : ' ')).join('').trim();
      const who = ch.bonus ? 'CHAIR' : factionTag(s.rivalFaction);
      const w = textWidth(who) + textWidth(line) + 16;
      const x = Math.round((STAGE_W - w) / 2);
      panel(ctx, { x, y: CALL_Y + 4, w, h: 13 }, PAL.metal[0]);
      drawText(ctx, who, x + 4, CALL_Y + 7, PAL.metal[2]);
      drawText(ctx, line, x + 10 + textWidth(who), CALL_Y + 7, PAL.metal[2]);
      return;
    }
    let k = -1;
    ch.calls.forEach((c, i) => {
      if (now >= c.tick) k = i;
    });
    if (k < 0) return;
    const text = (ch.calls[k] as { text: string }).text.replace(/-/g, '');
    const who = ch.bonus ? 'CHAIR' : factionTag(s.rivalFaction);
    const age = now - (ch.calls[k] as { tick: number }).tick;
    const lift = host.settings.reduceMotion ? 0 : Math.max(0, 2 - Math.floor(age / 3));
    const w = Math.max(textWidth(text) * 2, textWidth(who)) + 12;
    const x = Math.round((STAGE_W - w) / 2) + (ch.bonus ? 40 : 0);
    const y = CALL_Y + lift;
    panel(ctx, { x, y, w, h: 30 }, rivalColour(s, ch.bonus), { hi: PAL.ui.chipHi });
    drawText(ctx, who, x + 6, y + 3, PAL.paper);
    drawText(ctx, text, x + Math.round((w - textWidth(text) * 2) / 2), y + 13, PAL.paper, { outline: INK, scale: 2 });
  }

  function rivalColour(s: ChantState, chair = false): string {
    return chair ? PAL.ui.chip : LOOKS[s.rivalFaction].tag?.bg ?? PAL.metal[1];
  }

  function lane(ctx: Ctx, s: ChantState, now: number, ringX: number, dir: number): void {
    const reduce = host.settings.reduceMotion;
    // Whose turn, ON the lane: tinted in their colour with THEM during the call (nothing travels
    // and taps do nothing), in yours with YOU from the hand-over on.
    const ci = chantAt(s, now);
    const cur = s.chants[ci] as Chant | undefined;
    const theirs = !!cur && now >= LEAD_IN && now >= cur.tick && now < cur.hand && !s.finished;
    const tint = theirs ? rivalColour(s, cur!.bonus) : LOOKS[s.faction].tag?.bg ?? PAL.you[1];
    ctx.fillStyle = PAL.ui.shade;
    ctx.fillRect(-60, LANE_Y, STAGE_W + 120, LANE_H);
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = tint;
    ctx.fillRect(-60, LANE_Y, STAGE_W + 120, LANE_H);
    ctx.globalAlpha = 1;
    fill(ctx, -60, LANE_Y - 1, STAGE_W + 120, 1, INK);
    fill(ctx, -60, LANE_Y + LANE_H, STAGE_W + 120, 1, INK);
    if (now >= LEAD_IN && !s.finished) {
      const label = theirs ? (cur!.bonus ? 'CHAIR' : 'THEM') : 'YOU';
      const bw = textWidth(label) + 8;
      const bx = dir > 0 ? STAGE_W - bw - 4 : 4;
      panel(ctx, { x: bx, y: LANE_Y - 12, w: bw, h: 12 }, tint, { hi: PAL.ui.chipHi });
      // your line is chanted twice: a pip per time through, filled as each one ends
      const len = cur ? CHUNKS[cur.mine].length : 1;
      const reps = cur ? Math.round(cur.count / len) : 1;
      if (cur && !theirs && reps > 1) {
        drawText(ctx, `x${reps}`, bx - 6 - reps * 7 - textWidth(`x${reps}`), LANE_Y - 9, PAL.paper, { outline: INK });
        for (let r = 0; r < reps; r++) {
          const done = (s.notes[cur.first + (r + 1) * len - 1] as Note).res !== 0;
          const px = bx - 4 - (reps - r) * 7;
          fill(ctx, px, LANE_Y - 9, 6, 6, INK);
          fill(ctx, px + 1, LANE_Y - 8, 4, 4, done ? PAL.marker[1] : PAL.metal[0]);
        }
      }
      drawText(ctx, label, bx + 4, LANE_Y - 9, PAL.paper, { outline: INK });
    }
    const xAt = (tick: number): number => Math.round(ringX + dir * (tick - now) * SPEED);
    // Beat marks slide with the words: every beat of the round, so the grid is always visible.
    for (const bt of s.beats) {
      const x = xAt(bt);
      if (x < -2 || x > STAGE_W + 2) continue;
      fill(ctx, x, LANE_Y + LANE_H + 3, 1, 1, PAL.path[1]); // faint beat dot under the lane
    }
    // The metronome: the ring swells softly on every beat (a colour step only with reduce motion).
    let since = 999;
    for (const bt of s.beats) if (bt <= now && now - bt < since) since = now - bt;
    if (now < LEAD_IN && DEMO_TICK <= now) since = Math.min(since, now - DEMO_TICK);
    const beatP = since < 18 ? 1 - since / 18 : 0;
    const swell = reduce ? 0 : Math.round(3 * beatP);
    const age = now - s.lastTap;
    const hitNow = age >= 0 && age < 10 && s.lastHitTick === s.lastTap;
    const strayNow = age >= 0 && age < 10 && s.lastStrayTick === s.lastTap;
    const R = RING_R + swell;
    const wob = now - s.lastInert;
    if (wob >= 0 && wob < 12) {
      ringX += reduce ? 0 : wob % 6 < 3 ? 1 : -1;
      drawText(ctx, 'listen', ringX - (textWidth('listen') >> 1), LANE_Y + LANE_H + 3, PAL.paper, { outline: INK });
    }
    disc(ctx, ringX, LANE_MID, R - 2, hitNow ? PAL.marker[1] : beatP > 0.4 ? PAL.ui.chipHi : PAL.ui.chip);
    ring(ctx, ringX, LANE_MID, R, INK, 1);
    ring(ctx, ringX, LANE_MID, R - 1, strayNow ? PAL.flyer[0] : PAL.marker[1], 2);
    ring(ctx, ringX, LANE_MID, RING_R - 3, INK, 1);
    // (1) The count-in: from the hand-over, three pips over the ring fill on the beat (3, 2, 1);
    // your first word lands on the beat after the third.
    if (cur && !theirs && now >= cur.hand && now < cur.resp && !s.finished) {
      const k = Math.min(COUNT_IN, Math.floor((now - cur.hand) / cur.tpb) + 1);
      for (let i = 0; i < COUNT_IN; i++) {
        const px = ringX - 10 + i * 8;
        fill(ctx, px, LANE_Y - 8, 6, 6, INK);
        fill(ctx, px + 1, LANE_Y - 7, 4, 4, i < k ? PAL.marker[1] : PAL.metal[0]);
      }
      const d = String(COUNT_IN + 1 - k);
      drawText(ctx, d, ringX - (textWidth(d) >> 1), LANE_MID - 3, PAL.paper, { outline: INK });
    }

    // Word tiles, clipped to the stage so they slide in from its far edge.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, LANE_Y, STAGE_W, LANE_H);
    ctx.clip();
    const lo = Math.max(0, s.next - 4);
    const hi = Math.min(s.notes.length, s.next + 5);
    const drawn: { n: Note; label: string; x: number; look: 'idle' | 'next' | 'hit' | 'missed'; dy: number }[] = [];
    for (let i = lo; i < hi; i++) {
      const n = s.notes[i] as Note;
      if (now < (s.chants[n.chant] as Chant).hand) continue; // nothing travels during their call
      const a = now - n.at;
      if (n.res === 1 || n.res === 2) {
        if (a < 14) drawn.push({ n, label: n.text, x: ringX, look: 'hit', dy: -Math.min(3, Math.round(a / 3)) });
        continue;
      }
      if (n.res === 3 && a > TILE_EXIT) continue;
      const x = n.res === 3 ? xAt(Math.min(n.tick, n.at)) : xAt(n.tick);
      if (Math.abs(x - ringX) > STAGE_W + 30) continue;
      const prev = s.notes[i - 1];
      const nxt = s.notes[i + 1];
      const gap = Math.min(prev ? n.tick - prev.tick : 999, nxt ? nxt.tick - n.tick : 999);
      const label = fitText(n.text, Math.max(14, Math.floor(gap * SPEED) - 8));
      drawn.push({ n, label, x, look: n.res === 3 ? 'missed' : i === s.next ? 'next' : 'idle', dy: n.res === 3 ? Math.round(a * 0.8) : 0 });
    }
    // far ones first, so the next word is always on top
    for (let k = drawn.length - 1; k >= 0; k--) {
      const d = drawn[k]!;
      bubble(ctx, d.n, d.label, d.x, d.look, d.dy);
    }
    // Ghost demo word (before the first chant): slides in and is tapped by the ghost hand.
    if (now < LEAD_IN) {
      const first = s.notes[0];
      const text = first?.text ?? 'SHAME!';
      if (now <= DEMO_TICK) bubble(ctx, { tick: DEMO_TICK, chant: 0, text, bonus: false, res: 0, at: 0 }, text, xAt(DEMO_TICK), 'next', 0);
      else if (now - DEMO_TICK < 14) bubble(ctx, { tick: DEMO_TICK, chant: 0, text, bonus: false, res: 1, at: DEMO_TICK }, text, ringX, 'hit', -1);
    }
    ctx.restore();

    // The approach cue: a thin ring closing on the ring, meeting it exactly on the next word's beat.
    const n = now < LEAD_IN ? (now <= DEMO_TICK ? { tick: DEMO_TICK } : null) : s.notes[s.next];
    if (n && !s.finished) {
      const tpb = now < LEAD_IN ? 68 : (s.chants[chantAt(s, n.tick)] as Chant).tpb;
      const dt = n.tick - now;
      if (dt >= 0 && dt <= tpb) {
        const r = RING_R + 1 + Math.round((APPROACH * dt) / tpb);
        ring(ctx, ringX, LANE_MID, r, PAL.paper, 1);
      }
    }
  }

  function bubble(ctx: Ctx, n: Note, label: string, x: number, look: 'idle' | 'next' | 'hit' | 'missed', dy: number): void {
    const missed = look === 'missed';
    const next = look === 'next';
    const w = Math.max(20, textWidth(label) + 8);
    const h = 22;
    const x0 = Math.round(x - w / 2);
    const y0 = LANE_MID - (h >> 1) + dy;
    const bg = missed ? PAL.metal[1] : look === 'hit' ? PAL.marker[1] : n.bonus ? PAL.marker[2] ?? PAL.paper : PAL.paper;
    if (next) panel(ctx, { x: x0 - 2, y: y0 - 2, w: w + 4, h: h + 4 }, PAL.marker[1]);
    panel(ctx, { x: x0, y: y0, w, h }, bg, { hi: missed ? PAL.metal[2] : PAL.path[3], lo: missed ? PAL.metal[0] : PAL.path[1] });
    drawText(ctx, label, x0 + Math.round((w - textWidth(label)) / 2), y0 + 6, missed ? PAL.metal[0] : INK);
    // the tile's notch: lines up with the ring's notches on the beat
    if (!missed && look !== 'hit') {
      // the word's one hit-mark: a bright bar under its centre that meets the ring's centre
      fill(ctx, Math.round(x) - 2, y0 + h, 4, LANE_Y + LANE_H - y0 - h, INK);
      fill(ctx, Math.round(x) - 1, y0 + h, 2, LANE_Y + LANE_H - y0 - h - 1, PAL.marker[1]);
    }
    if (missed) fill(ctx, x0 + 3, y0 + 10, w - 6, 1, PAL.metal[0]);
  }

  /** One short verdict per tap, above the ring, one at a time; early/late get a small arrow. */
  function verdict(ctx: Ctx, s: ChantState, now: number, ringX: number, dir: number): void {
    if (!s.judge || s.finished) return;
    const age = now - s.judgeTick;
    if (age >= 40) return;
    if (s.judge === 'stray') {
      drawText(ctx, '-1', ringX + RING_R + 4, LANE_Y - 10, PAL.flyer[0], { outline: INK });
      return;
    }
    if (s.judge === 'free') {
      const t = 'Wait for the word';
      const x = Math.max(2, Math.min(STAGE_W - 2 - textWidth(t), ringX - 8));
      drawText(ctx, t, x, LANE_Y - 12, PAL.paper, { outline: INK });
      return;
    }
    const text = s.judge === 'perfect' ? 'Perfect' : s.judge === 'good' ? 'Good' : s.judge === 'early' ? 'Too early' : s.judge === 'late' ? 'Too late' : 'Miss';
    const c = s.judge === 'perfect' ? PAL.marker[1] : s.judge === 'good' ? PAL.paper : PAL.metal[2];
    const w = textWidth(text) * 2;
    const x = Math.max(2, Math.min(STAGE_W - 2 - w - 10, ringX - 10));
    const y = LANE_Y - 22;
    drawText(ctx, text, x, y, c, { outline: INK, scale: 2 });
    if (s.judgeDir !== 0) {
      // early: the word had not arrived yet, so the arrow points back up the track ("wait");
      // late: it points along the track ("sooner").
      const sub = s.judgeDir < 0 ? 'early' : 'late';
      const sx = x + w + 4;
      if (s.judge === 'good') drawText(ctx, sub, sx, y + 4, PAL.paper, { outline: INK });
      const ax = s.judge === 'good' ? sx + textWidth(sub) + 6 : sx + 2;
      tri(ctx, ax, y + 7, s.judgeDir < 0 ? dir : -dir, PAL.paper);
    }
  }

  /** Ghost hand: the opening demo, then only after 5 s without a hit while words pass. */
  function ghost(ctx: Ctx, s: ChantState, now: number, ringX: number, dir: number): void {
    if (s.finished) return;
    let target: number | null = null;
    if (now < LEAD_IN) target = DEMO_TICK;
    else {
      const n = s.notes[s.next];
      // stuck: the last two words went by without a hit, and no hit for 5 s
      const a = s.notes[s.next - 1];
      const b = s.notes[s.next - 2];
      const stuck = a?.res === 3 && b?.res === 3 && now - Math.max(s.lastHitTick, LEAD_IN) > 300;
      if (n && stuck && n.tick - now < 70) target = n.tick;
    }
    if (target === null) return;
    const down = Math.abs(target - now) <= 4;
    const y = LANE_Y + LANE_H + 4 + (down ? 0 : 4);
    drawSprite(ctx, HAND, ringX - 12, y, { scale: 2 });
    if (down) {
      const w = textWidth('Tap!');
      drawText(ctx, 'Tap!', dir > 0 ? ringX + 16 : ringX - 16 - w, y + 8, PAL.paper, { outline: INK });
    }
  }

  /** The instruction, pinned for the whole round, with a little ring + tile picture. */
  function guide(ctx: Ctx): void {
    panel(ctx, { x: 2, y: 0, w: STAGE_W - 4, h: GUIDE_H }, PAL.ui.chip, { hi: PAL.ui.chipHi });
    disc(ctx, 10, 7, 4, PAL.ui.chip);
    ring(ctx, 10, 7, 5, PAL.marker[1], 2);
    fill(ctx, 16, 4, 7, 7, PAL.paper);
    fill(ctx, 16, 4, 7, 1, INK);
    drawText(ctx, fitText(GUIDE_TEXT, STAGE_W - 33), 27, 3, PAL.paper);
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
      const ringX = left ? STAGE_W - RING_IN : RING_IN;
      const dir = left ? -1 : 1;
      if (s.tick > 0 && !s.finished) {
        guide(ctx);
        pips(ctx, s, now);
        callPop(ctx, s, now);
      }
      lane(ctx, s, now, ringX, dir);
      verdict(ctx, s, now, ringX, dir);
      ghost(ctx, s, now, ringX, dir);
      volumeBar(ctx, s);
    },

    fx(name, data) {
      if (name === 'hit') {
        noise({ dur: 0.1, freq: data?.bonus ? 1400 : 900, q: 1.4, gain: 0.2 });
        if (data?.perfect) tone({ freq: 660, dur: 0.07, gain: 0.1 });
      } else if (name === 'stray') {
        if (!data?.free) noise({ dur: 0.09, freq: 160, q: 0.8, gain: 0.25 }); // a dull thud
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
