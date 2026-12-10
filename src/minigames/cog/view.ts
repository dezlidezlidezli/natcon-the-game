/**
 * M1 Cog the motions view. 3D Library room (cog table, bookshelves, photocopier, the three
 * big-head delegates) through the shared low-res pipeline, with a 2D layer on top for the chunky
 * interactive bits only: the placards, the cog, the tray of sheets and popups.
 * Reads state; never mutates it. Rebuildable at any time from state.
 */
import * as THREE from 'three';
import { STEP_HZ } from '../../sim/minigame';
import {
  INK, PAL, drawText, fill, line, panel, sprite, drawSprite, textWidth,
  type Ctx, type MinigameView, type Rect, type ViewHost,
} from '../../view/kit';
import {
  LowResPipeline, OUTLINE, TEX, blobShadow, box, col, decalTex, groundPlane, makeCharacter, propId, rect,
  step, tex, worldTex, hex, type Character,
} from '../../view/render';
import { noise, tone } from '../../audio/index';
import {
  COG_MOTIONS, GOAL, LAYOUT, PTS, inCog, signText, wanted,
  type CogInput, type CogState, type Ghost, type Sheet,
} from './sim';

/** Motion tab colours (index = Sheet.colour), with a darker edge and readable ink. */
const TAB: { c: string; d: string }[] = [
  { c: PAL.flyer[0], d: PAL.ui.badDark },
  { c: PAL.flyer[2], d: PAL.unity[0] },
  { c: PAL.flyer[1], d: PAL.marker[0] },
  { c: PAL.flyer[4], d: PAL.grassroots[0] },
  { c: PAL.flyer[3], d: PAL.regional[0] },
  { c: PAL.media[2], d: PAL.media[0] },
  { c: PAL.marker[0], d: PAL.regional[0] },
];

/** World metres per stage pixel at the table, and the camera. */
const K = 0.04;
const PITCH = 0.72; // radians down from horizontal
const DIST = 13;
const TARGET = new THREE.Vector3(0, 0.82, 0);
const SEAT_X = LAYOUT.seats.map((x) => (x - 90) * K);
const SEAT_Z = -1.55;
/** Length of the cog-3 wander-and-come-back (ticks). */
const FLIP_TICKS = 48;

const HAND = sprite(
  [
    '....oo....',
    '...owwo...',
    '...owwo...',
    '...owwo...',
    '...owwooo.',
    '.ooowwowwo',
    'owwowwowwo',
    'owwwwwwwwo',
    'owwwwwwwwo',
    '.owwwwwwwo',
    '..owwwwwo.',
    '...owwwwo.',
    '...oooooo.',
  ],
  { o: INK, w: PAL.paper },
);

function wordsOf(short: string): string[] {
  return short.split(' ');
}

/** Pixel disc / ring helpers (stepped, no smoothing). */
function disc(ctx: Ctx, cx: number, cy: number, r: number, c: string): void {
  ctx.fillStyle = c;
  for (let y = -r; y <= r; y++) {
    const w = Math.floor(Math.sqrt(r * r - y * y + r * 0.6));
    ctx.fillRect(cx - w, cy + y, w * 2 + 1, 1);
  }
}

export function createCogView(host: ViewHost): MinigameView<CogState, CogInput> {
  // ------------------------------------------------------------ 3D room
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(hex(PAL.brick[0]));
  scene.add(new THREE.AmbientLight(0xffffff, 0.7 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.34 * Math.PI);
  sun.position.set(-5, 12, 9);
  scene.add(sun);
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // carpet: library green tiles
  const carpet = keep(
    worldTex(16, 16, (g) => {
      rect(g, 0, 0, 16, 16, PAL.roofGreen[1]);
      rect(g, 0, 15, 16, 1, PAL.roofGreen[0]);
      rect(g, 15, 0, 1, 16, PAL.roofGreen[0]);
      for (const [x, y] of [[3, 4], [10, 2], [6, 11], [12, 9]] as const) rect(g, x, y, 1, 1, PAL.roofGreen[2]);
    }),
  );
  scene.add(groundPlane(40, 40, tex(carpet)));

  // back wall with bookshelves
  const wall = step({ map: TEX.brick() });
  const back = box(30, 16, 0.4, wall, 0, 8, -4.2);
  scene.add(back);
  const spines = keep(
    decalTex(48, 80, (g, w, h) => {
      rect(g, 0, 0, w, h, PAL.wood[1]);
      const cs = [PAL.flyer[0], PAL.flyer[2], PAL.flyer[5], PAL.unity[1], PAL.leaf[1], PAL.regional[1], PAL.marker[0], PAL.media[1], PAL.paper];
      for (let row = 0; row < 8; row++) {
        const y0 = row * 10 + 1;
        rect(g, 0, y0 + 8, w, 1, PAL.wood[0]);
        let x = 1;
        let k = row * 3;
        while (x < w - 2) {
          const bw = 2 + ((k * 7) % 3);
          const bh = 6 + ((k * 5) % 3);
          rect(g, x, y0 + 8 - bh, bw, bh, cs[k % cs.length] as string);
          rect(g, x, y0 + 8 - bh, 1, bh, INK);
          x += bw + ((k * 11) % 4 === 0 ? 2 : 0);
          k++;
        }
      }
    }),
  );
  const shelfMat = step({ map: spines });
  // Plain (non-repeating) frame material so the spines decal keeps 0..1 UVs on the front face.
  const frameMat = col(PAL.wood[1]);
  const shelves = new THREE.Group();
  for (const sx of [-7.2, -3.6, 0, 3.6, 7.2]) {
    box(3.4, 6.4, 0.7, [frameMat, frameMat, frameMat, frameMat, shelfMat, frameMat], sx, 3.2, -3.7, shelves);
  }
  LowResPipeline.mark(shelves, propId(), OUTLINE.prop);
  scene.add(shelves);

  // the cog table
  const table = new THREE.Group();
  const top = step({ map: TEX.wood() });
  box(6.6, 0.16, 2.3, top, 0, 0.8, 0, table);
  for (const [x, z] of [[-3, -0.95], [3, -0.95], [-3, 0.95], [3, 0.95]] as const) box(0.16, 0.8, 0.16, col(PAL.wood[0]), x, 0.4, z, table);
  // paper stacks and a coffee cup on the table
  box(0.7, 0.12, 0.5, col(PAL.paper), -2.4, 0.94, 0.3, table);
  box(0.6, 0.08, 0.45, col(PAL.path[2]), -2.35, 1.03, 0.28, table);
  box(0.22, 0.3, 0.22, col(PAL.paper), 2.5, 1.03, 0.5, table);
  LowResPipeline.mark(table, propId(), OUTLINE.prop);
  table.add(blobShadow(3.6, 1.5));
  scene.add(table);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 80);

  // ------------------------------------------------------------ delegates (rebuilt per cog)
  let cast: { key: string; chars: Character[]; born: number } | null = null;
  /** Each delegate's arms as built (holding papers), to restore after a cheer. */
  const armBase = new Map<Character, [THREE.Euler, THREE.Euler]>();
  function ensureCast(s: Readonly<CogState>, t: number): Character[] {
    const key = s.seats.map((x) => x.faction).join(',');
    if (cast && cast.key === key) return cast.chars;
    cast?.chars.forEach((c) => c.dispose());
    const chars = s.seats.map((st, i) => {
      const c = makeCharacter({ kind: st.faction, seed: host.seed * 7 + i, tag: null, pose: 'papers', scale: 1.25 });
      c.root.position.set(SEAT_X[i] as number, 0, SEAT_Z);
      scene.add(c.root);
      armBase.set(c, [c.armL.rotation.clone(), c.armR.rotation.clone()]);
      return c;
    });
    cast = { key, chars, born: t };
    return chars;
  }

  // ------------------------------------------------------------ projection (world <-> stage px)
  const v3 = new THREE.Vector3();
  function frameCamera(): void {
    const f = host.frame();
    const uiW = f.cssW / f.ui.css;
    const uiH = f.cssH / f.ui.css;
    camera.aspect = f.cssW / f.cssH;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan((uiH * K) / 2 / DIST));
    camera.position.set(TARGET.x, TARGET.y + Math.sin(PITCH) * DIST, TARGET.z + Math.cos(PITCH) * DIST);
    camera.lookAt(TARGET);
    const cx = f.stage.x + LAYOUT.cog.x;
    // The scene sits 10 px higher than the cog, so the cog never covers the middle delegate's hands.
    const cy = f.stage.y + LAYOUT.cog.y - 10;
    camera.setViewOffset(uiW, uiH, uiW / 2 - cx, uiH / 2 - cy, uiW, uiH);
    camera.updateProjectionMatrix();
  }
  function toStage(o: THREE.Object3D): { x: number; y: number } {
    const f = host.frame();
    o.getWorldPosition(v3);
    v3.project(camera);
    const uiW = f.cssW / f.ui.css;
    const uiH = f.cssH / f.ui.css;
    return { x: Math.round((v3.x * 0.5 + 0.5) * uiW - f.stage.x), y: Math.round((-v3.y * 0.5 + 0.5) * uiH - f.stage.y) };
  }

  // ------------------------------------------------------------ 2D pieces
  const gearCache = new Map<number, HTMLCanvasElement>();
  const R = LAYOUT.cog.r;
  function gear(phase: number): HTMLCanvasElement {
    const key = phase % 4;
    let c = gearCache.get(key);
    if (c) return c;
    const S = R * 2 + 12;
    c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const g = c.getContext('2d') as Ctx;
    const o = S / 2;
    const teeth = 10;
    // teeth (ink outline then brass)
    for (const [rr, colour] of [[R + 6, INK], [R + 5, PAL.marker[0]]] as const) {
      g.fillStyle = colour;
      for (let y = -rr; y <= rr; y++) {
        for (let x = -rr; x <= rr; x++) {
          const d = Math.hypot(x, y);
          if (d > rr) continue;
          const a = Math.atan2(y, x) + (key * Math.PI) / teeth / 2;
          const k = ((a / (2 * Math.PI)) * teeth + 100) % 1;
          const inTooth = k > 0.25 && k < 0.75;
          if (d <= rr - 6 || inTooth) g.fillRect(o + x, o + y, 1, 1);
        }
      }
    }
    disc(g, o, o, R - 2, INK);
    disc(g, o, o, R - 3, PAL.marker[1]);
    disc(g, o, o, R - 9, PAL.marker[0]);
    disc(g, o, o, R - 10, PAL.paper);
    gearCache.set(key, c);
    return c;
  }

  /** A motion sheet: paper, a colour tab, two short words. */
  function sheet(ctx: Ctx, r: Rect, sh: Sheet, o: { lift?: boolean; dim?: boolean } = {}): void {
    // No colour stripe: card colours never matched the signs and misled (blind test). Neutral header.
    const tab = { c: PAL.path[2], d: PAL.path[1] };
    if (o.lift) fill(ctx, r.x + 3, r.y + 4, r.w, r.h, PAL.ui.shade);
    panel(ctx, r, o.dim ? PAL.path[1] : PAL.paper, { border: INK, lo: PAL.path[1] });
    fill(ctx, r.x + 1, r.y + 1, r.w - 2, 8, tab.c);
    fill(ctx, r.x + 1, r.y + 9, r.w - 2, 1, tab.d);
    // tiny ruled lines at the tab (paper texture)
    fill(ctx, r.x + 4, r.y + 4, 10, 1, tab.d);
    const words = wordsOf((COG_MOTIONS[sh.motion] as { short: string }).short);
    words.forEach((w, i) => {
      const tw = textWidth(w);
      drawText(ctx, w, Math.round(r.x + (r.w - tw) / 2), r.y + 14 + i * 11, INK);
    });
  }

  function placard(ctx: Ctx, s: Readonly<CogState>, i: number, headX: number, headY: number): void {
    const st = s.seats[i];
    if (!st) return;
    const r = LAYOUT.placards[i] as Rect;
    const tab = TAB[st.colour] as { c: string; d: string };
    // tail down to the delegate's head
    const tx = Math.max(r.x + 6, Math.min(r.x + r.w - 7, headX));
    fill(ctx, tx - 1, r.y + r.h - 1, 3, Math.max(0, headY - (r.y + r.h)), INK);
    fill(ctx, tx, r.y + r.h - 1, 1, Math.max(0, headY - (r.y + r.h)), st.filled ? PAL.ui.good : tab.c);
    panel(ctx, r, st.filled ? PAL.ui.paperDim : PAL.paper, { border: INK, lo: PAL.path[1] });
    fill(ctx, r.x + 1, r.y + 1, 7, r.h - 2, tab.c);
    fill(ctx, r.x + 8, r.y + 1, 1, r.h - 2, tab.d);
    const words = wordsOf(signText(s, i));
    words.forEach((w, k) => {
      const tw = textWidth(w);
      drawText(ctx, w, Math.round(r.x + 9 + (r.w - 9 - tw) / 2), r.y + 3 + k * 11 + (words.length === 1 ? 5 : 0), st.filled ? PAL.metal[0] : INK);
    });
    if (st.filled) {
      // a big tick badge on the pole, under the placard
      const age = s.tick - st.filledTick;
      const pop = age < 8 ? 1 : 0;
      panel(ctx, { x: tx - 7 - pop, y: r.y + r.h + 2 - pop, w: 15 + pop * 2, h: 12 + pop * 2 }, PAL.ui.good, { border: INK, hi: PAL.flyer[4] });
      drawText(ctx, '✓', tx - 3, r.y + r.h + 4, PAL.paper);
    }
  }


  function marquee(ctx: Ctx, r: Rect, t: number, c: string = PAL.marker[2]): void {
    const rate = host.settings.reduceMotion ? 2 : 4;
    const k = 0 * Math.floor(t * rate);
    const g = 2 + k;
    fill(ctx, r.x - g - 1, r.y - g - 1, r.w + 2 * g + 2, 2, INK);
    fill(ctx, r.x - g - 1, r.y + r.h + g - 1, r.w + 2 * g + 2, 2, INK);
    fill(ctx, r.x - g - 1, r.y - g - 1, 2, r.h + 2 * g + 2, INK);
    fill(ctx, r.x + r.w + g - 1, r.y - g - 1, 2, r.h + 2 * g + 2, INK);
    fill(ctx, r.x - g, r.y - g, r.w + 2 * g, 1, c);
    fill(ctx, r.x - g, r.y + r.h + g - 1, r.w + 2 * g, 1, c);
    fill(ctx, r.x - g, r.y - g, 1, r.h + 2 * g, c);
    fill(ctx, r.x + r.w + g - 1, r.y - g, 1, r.h + 2 * g, c);
  }

  /** Where a tray sheet is drawn: always its own fixed slot (it never moves), or under the finger. */
  function sheetRect(s: Readonly<CogState>, i: number, _sh: Sheet): Rect {
    const r = LAYOUT.tray[i] as Rect;
    if (s.grab && s.grab.slot === i) return { x: Math.round(s.grab.x + s.grab.dx), y: Math.round(s.grab.y + s.grab.dy), w: r.w, h: r.h };
    // a nudged card (tap or stray drop) wiggles in place
    const n = s.tick - s.nudge.tick;
    const dx = s.nudge.slot === i && n < 16 && !host.settings.reduceMotion ? (Math.floor(n / 2) % 2 ? 2 : -2) : 0;
    return { x: r.x + dx, y: r.y, w: r.w, h: r.h };
  }

  function drawGhost(ctx: Ctx, s: Readonly<CogState>, g: Ghost): void {
    const age = s.tick - g.tick;
    const k = Math.min(1, age / 14);
    const r0 = { x: g.x, y: g.y, w: 54, h: 54 };
    if (g.kind === 'cog') {
      const w = Math.round(54 * (1 - k));
      const h = Math.round(54 * (1 - k));
      if (w < 6) return;
      const cx = g.x + 27 + (LAYOUT.cog.x - g.x - 27) * k;
      const cy = g.y + 27 + (LAYOUT.cog.y - g.y - 27) * k;
      panel(ctx, { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h }, PAL.paper, { border: INK });
    }
    // recycle / clear: not drawn. The slot's next card is already there, and two cards in one
    // slot read as a duplicate (blind test).
    void r0;
  }

  /**
   * The pinned guide: a tiny sheet -> cog picture and one line, the whole round, with the cog count
   * on the right ("Cog 2/3": which of the three cogs this is). On the first cog, once a match has
   * gone in, the line says the other sheets are meant to be left alone (they go to recycling).
   */
  function guideBar(ctx: Ctx, s: Readonly<CogState>): void {
    const g = LAYOUT.guide;
    panel(ctx, { x: g.x - 10, y: g.y, w: g.w + 20, h: g.h }, PAL.ui.chip, { border: INK, hi: PAL.ui.chipHi });
    // while a cog is being signed it is still that cog's number
    const chip = `Cog ${Math.min(GOAL, s.phase === 'signing' ? s.cogs : s.cogs + 1)}/${GOAL}`;
    const cw = textWidth(chip) + 6;
    // right of the line (the guide panel runs to stage x 190; 186 is on screen at 390 and 320)
    panel(ctx, { x: 186 - cw, y: 2, w: cw, h: 11 }, PAL.marker[1], { border: INK });
    drawText(ctx, chip, 189 - cw, 4, INK);
    // mini sheet
    panel(ctx, { x: 4, y: 3, w: 9, h: 10 }, PAL.paper, { border: INK });
    fill(ctx, 5, 4, 7, 3, PAL.path[2]);
    drawText(ctx, '▶', 15, 4, PAL.marker[2]);
    // mini cog
    disc(ctx, 27, 8, 5, INK);
    disc(ctx, 27, 8, 4, PAL.marker[0]);
    disc(ctx, 27, 8, 1, PAL.paper);
    drawText(ctx, decoyHint(s) ? 'Not on a sign? Leave it' : 'Drag matches to the cog', 36, 4, PAL.paper);
  }

  /** First cog only, after the first match: sheets nobody holds up are meant to be left. */
  const decoyHint = (s: Readonly<CogState>): boolean => s.cogs === 0 && s.correct >= 1;

  /**
   * This cog's sheets: a "sheets" caption and three tick boxes, one per delegate (left to right,
   * edged in their sign's colour), each ticked the moment that delegate's sheet goes in.
   */
  function sheetTicks(ctx: Ctx, s: Readonly<CogState>, cogX: number, cogY: number, caption = true): void {
    const cap = 'sheets';
    if (caption) drawText(ctx, cap, cogX - Math.floor(textWidth(cap) / 2), cogY - 10, PAL.metal[0]);
    s.seats.forEach((st, k) => {
      const px0 = cogX - 18 + k * 13;
      const tab = TAB[st.colour] as { c: string; d: string };
      panel(ctx, { x: px0, y: cogY + 1, w: 11, h: 10 }, st.filled ? PAL.ui.good : PAL.paper, { border: st.filled ? INK : tab.d });
      if (!st.filled) fill(ctx, px0 + 1, cogY + 2, 9, 2, tab.c);
      else drawText(ctx, '✓', px0 + 2, cogY + 2, PAL.paper);
    });
  }

  // ------------------------------------------------------------ render
  let lastCopy = -10;
  /** The sim has taken its first step (the intro card and countdown are gone). */
  let started = false;

  function render(s: Readonly<CogState>, _alpha: number, t: number): void {
    const ctx = host.ctx;
    frameCamera();
    const chars = ensureCast(s, t);
    const signing = s.phase === 'signing';
    // delegates: walk in when a new cog sits down, cheer when their motion goes in, wander off
    chars.forEach((c, i) => {
      const st = s.seats[i];
      if (!st) return;
      const born = cast ? t - cast.born : 9;
      const homeX = SEAT_X[i] as number;
      let x = homeX;
      let z = SEAT_Z;
      let speed = 0;
      void born;
      // cog 3's gag: a short wander (step aside, turn round, back) with the new motion
      const fk = st.flipTick >= 0 ? (s.tick - st.flipTick) / FLIP_TICKS : 1;
      if (fk < 1 && !host.settings.reduceMotion) {
        x = homeX + (i === 2 ? -1 : 1) * 0.9 * Math.sin(Math.PI * fk);
        speed = 1;
        c.root.rotation.y = Math.PI * 2 * fk;
      } else c.root.rotation.y = 0;
      c.root.position.set(x, 0, z);
      // Only the delegate receiving a sheet reacts; at the very end everyone cheers once.
      const finale = s.cogs >= GOAL && s.phase !== 'play' && s.phaseTick > 18 && s.phaseTick < 70;
      const hop = s.tick - st.filledTick < 40;
      const pose = hop || finale ? 'cheer' : 'papers';
      // The shared rig's 'papers' pose leaves the arms where 'cheer' put them (that kept delegates'
      // arms up on the next cog once the cast stopped being rebuilt), so put them back ourselves.
      if (pose !== 'cheer' && c.pose === 'cheer') {
        const b = armBase.get(c);
        if (b) {
          c.armL.rotation.copy(b[0]);
          c.armR.rotation.copy(b[1]);
        }
        c.body.position.y = 0;
      }
      c.pose = pose;
      c.update(t, speed);
    });
    host.gl().render(scene, camera);

    // ---- placards and tags (top band)
    chars.forEach((c, i) => {
      const st = s.seats[i];
      if (!st) return;
      const head = toStage(c.anchor);
      placard(ctx, s, i, head.x, head.y - 6);
    });

    // ---- the cog
    const filled = s.seats.filter((x) => x.filled).length;
    const cogX = LAYOUT.cog.x;
    const cogY = LAYOUT.cog.y;
    const hover = s.grab && inCog(s.grab);
    const spin = filled;
    const g = gear(spin);
    if (hover) disc(ctx, cogX, cogY, R + 10, PAL.marker[2]);
    drawSprite(ctx, g, cogX - (g.width >> 1), cogY - (g.height >> 1));
    // This cog's sheets (the cog count is in the guide bar): redrawn above a held sheet too.
    sheetTicks(ctx, s, cogX, cogY);
    if (signing) {
      const k = s.phaseTick;
      const show = k > 4;
      if (show) {
        const txt = s.cogs >= GOAL ? 'ALL SIGNED!' : `SIGNED! +${PTS.cog}`;
        const w = textWidth(txt) * 2 + 10;
        // under the cog, over the (idle) tray: clear of the delegates' faces, signs and the ticks
        const by = cogY + R + 8;
        panel(ctx, { x: cogX - w / 2, y: by, w, h: 22 }, PAL.ui.good, { border: INK, hi: PAL.flyer[4] });
        drawText(ctx, txt, cogX - w / 2 + 5, by + 5, PAL.paper, { scale: 2 });
      }
      // signature scribbles over the placards
      s.seats.forEach((_st, i) => {
        const r = LAYOUT.placards[i] as Rect;
        const n = Math.min(8, Math.floor((k - i * 8) / 3));
        for (let j = 0; j < n; j++) line(ctx, r.x + 12 + j * 5, r.y + 22 + (j % 2 ? -4 : 2), r.x + 17 + j * 5, r.y + 22 + (j % 2 ? 2 : -4), PAL.unity[1]);
      });
    }

    // ---- the tray
    for (const gh of s.ghosts) if (gh.kind !== 'cog') drawGhost(ctx, s, gh);
    // Help (static outline + ghost hand): once at the start until the first touch, then only
    // after 5 s stuck without a correct drop (Calm, guide 0a).
    const stuck = s.tick - Math.max(s.lastGoodTick, s.lastActionTick) > 5 * STEP_HZ;
    const hint = (started || s.tick > 0) && s.phase === 'play' && !s.fingerDown && (s.lastActionTick === 0 || stuck);
    for (let i = 0; i < 3; i++) {
      const sh = s.tray[i];
      if (!sh || s.grab?.slot === i) continue;
      const r = sheetRect(s, i, sh);
      sheet(ctx, r, sh);
      // a wrong sheet: a readable dark chip just above the card and a small red X (no shake)
      if (s.nudge.bad && s.nudge.slot === i && s.tick - s.nudge.tick < 45) {
        const txt = 'Not wanted';
        const w = textWidth(txt) + 8;
        const bx = Math.max(1, Math.min(179 - w, Math.round(r.x + r.w / 2 - w / 2)));
        panel(ctx, { x: bx, y: r.y - 15, w, h: 13 }, PAL.ui.chip, { border: INK });
        drawText(ctx, txt, bx + 4, r.y - 12, PAL.paper);
      }
      if (s.nudge.bad && s.nudge.slot === i && s.tick - s.nudge.tick < 30) {
        const cx = r.x + r.w - 9;
        const cy = r.y + r.h - 10;
        disc(ctx, cx, cy, 6, INK);
        disc(ctx, cx, cy, 5, PAL.ui.bad);
        for (let d = -2; d <= 2; d++) {
          fill(ctx, cx + d, cy + d, 1, 1, PAL.paper);
          fill(ctx, cx + d, cy - d, 1, 1, PAL.paper);
        }
      }
      if (hint && wanted(s, sh)) marquee(ctx, r, t);
    }
    // sheets flying into the cog
    for (const gh of s.ghosts) if (gh.kind === 'cog') drawGhost(ctx, s, gh);
    // the held sheet, above everything
    if (s.grab) {
      const sh = s.tray[s.grab.slot];
      if (sh) sheet(ctx, sheetRect(s, s.grab.slot, sh), sh, { lift: true });
      // the sheet ticks stay readable while a sheet is held over the cog
      if (hover) sheetTicks(ctx, s, cogX, cogY, false); // just the boxes: the sheet's words stay clear
    }

    // ---- ghost hand: hangs under the wanted card (never over its words), slow 1 Hz nudge
    if (hint) {
      const i = s.tray.findIndex((sh) => sh !== null && wanted(s, sh));
      if (i >= 0) {
        const r = LAYOUT.tray[i] as Rect;
        const bob = host.settings.reduceMotion ? 0 : Math.floor(t) % 2;
        drawSprite(ctx, HAND, r.x + r.w / 2 - 9, r.y + r.h + 1 - bob, { scale: 2 });
      }
    }

    // The pinned line only while the round is actually being played (not under the intro card,
    // the countdown, the closing beat or the result card).
    if ((started || s.tick > 0) && s.phase !== 'done' && s.cogs < GOAL) guideBar(ctx, s);

  }

  return {
    input(e) {
      if (e.type === 'down') return { t: 'down', x: e.x, y: e.y };
      if (e.type === 'move') return { t: 'move', x: e.x, y: e.y };
      if (e.type === 'up') return { t: 'up', x: e.x, y: e.y };
      return null;
    },
    render,
    fx(name, data, s) {
      const x = typeof data?.x === 'number' ? data.x : s.ptr.x;
      const y = typeof data?.y === 'number' ? data.y : s.ptr.y;
      if (name === 'start') started = true;
      if (name === 'good') {
        // beside the cog (by the seat it went to), never where the SIGNED! banner goes
        void y;
        const side = Number(data?.seat ?? 1) === 0 ? -1 : 1;
        if (!data?.last) host.kit.popup(LAYOUT.cog.x + side * (R + 22), LAYOUT.cog.y + 4, `+${data?.pts ?? 10}`, 'good');
        void x;
        host.kit.haptic('light');
      } else if (name === 'bad') {
        // drawn in render as a dark chip over the card (one at a time: the last nudge only)
      } else if (name === 'score') {
        // the SIGNED! banner (drawn in render) carries the points: no second popup on top of it
        tone({ freq: 520, to: 780, dur: 0.12, type: 'square', gain: 0.12 });
        noise({ dur: 0.18, freq: 2400, q: 0.8, gain: 0.08, at: 0.12 });
      } else if (name === 'forged') {
        // the cog's own stamp reads FORGED!; no extra popup
      } else if (name === 'say') {
        // One short bubble under the delegate who changed their motion (cog 3's gag).
        const r = LAYOUT.placards[Number(data?.seat ?? 1)] as Rect | undefined;
        if (r) host.kit.popup(Math.max(30, Math.min(150, r.x + r.w / 2)), r.y + r.h + 24, String(data?.text ?? 'New motion!'), 'info');
      } else if (name === 'recycle' && s.cogs === 0) {
        // first cog: a sheet nobody wanted goes quietly (the guide says to leave them)
        const r = LAYOUT.tray[Number(data?.slot ?? 0)] as Rect | undefined;
        if (r) host.kit.popup(r.x + r.w / 2, r.y + 8, 'Recycled', 'info');
      } else if (name === 'copier') {
        const now = performance.now() / 1000;
        if (now - lastCopy > 0.5) noise({ dur: 0.18, freq: 900, q: 1.4, gain: 0.04 });
        lastCopy = now;
      } else if (name === 'drop') {
        // Just a tap cue and the card's wiggle: the pinned line already says what to do, and a
        // label per tap stacked up when two people touched at once (owner's iPhone).
        host.kit.cue('tap');
      }
    },
    dispose() {
      cast?.chars.forEach((c) => c.dispose());
      cast = null;
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      disposables.forEach((d) => d.dispose());
      gearCache.clear();
    },
  };
}
