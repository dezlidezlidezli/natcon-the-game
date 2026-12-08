/**
 * M1 Cog the motions view. 3D Library room (cog table, bookshelves, photocopier, the three
 * big-head delegates) through the shared low-res pipeline, with a 2D layer on top for the chunky
 * interactive bits only: the placards, the cog, the tray of sheets and popups.
 * Reads state; never mutates it. Rebuildable at any time from state.
 */
import * as THREE from 'three';
import { STAGE_W, STEP_HZ } from '../../sim/minigame';
import type { FactionId } from '../../sim/ids';
import {
  INK, PAL, drawText, fill, line, panel, sprite, drawSprite, textWidth,
  type Ctx, type MinigameView, type Rect, type ViewHost,
} from '../../view/kit';
import {
  LOOKS, LowResPipeline, OUTLINE, TEX, blobShadow, box, col, decalTex, flat, groundPlane, makeCharacter, propId, rect,
  step, tex, worldTex, pixelPanel, hex, type Character,
} from '../../view/render';
import { noise, tone } from '../../audio/index';
import {
  COG_MOTIONS, GOAL, GRADE_COGS, LAYOUT, inCog, timeLeftTicks, wanted,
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

  // the photocopier (front right), with its output tray
  const copier = new THREE.Group();
  box(1.7, 1.1, 1.3, col(PAL.concrete[2]), 0, 0.55, 0, copier);
  box(1.7, 0.18, 1.3, col(PAL.metal[1]), 0, 1.19, 0, copier);
  box(1.2, 0.04, 0.8, col(PAL.glass[2]), 0, 1.3, 0, copier);
  box(0.4, 0.12, 0.3, col(PAL.ui.good), 0.6, 1.33, 0.45, copier);
  box(0.9, 0.06, 0.9, col(PAL.metal[2]), -1.1, 0.8, 0, copier);
  LowResPipeline.mark(copier, propId(), OUTLINE.prop);
  copier.add(blobShadow(1.1, 0.9));
  copier.scale.setScalar(1.6);
  copier.position.set(0.6, 0, 7.4);
  scene.add(copier);
  const copyLight = copier.children[3] as THREE.Mesh;
  const lightOn = flat({ color: hex(PAL.marker[2]) });
  const lightOff = col(PAL.ui.good);
  disposables.push(lightOn);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 80);

  // ------------------------------------------------------------ delegates (rebuilt per cog)
  let cast: { key: string; chars: Character[]; born: number } | null = null;
  function ensureCast(s: Readonly<CogState>, t: number): Character[] {
    const key = `${s.cogs}:${s.seats.map((x) => x.faction).join(',')}`;
    if (cast && cast.key === key) return cast.chars;
    cast?.chars.forEach((c) => c.dispose());
    const chars = s.seats.map((st, i) => {
      const c = makeCharacter({ kind: st.faction, seed: host.seed * 7 + s.cogs * 3 + i, tag: null, pose: 'papers', scale: 1.25 });
      c.root.position.set(SEAT_X[i] as number, 0, SEAT_Z);
      scene.add(c.root);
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
    const cy = f.stage.y + LAYOUT.cog.y;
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
    const tab = TAB[sh.colour] as { c: string; d: string };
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

  function placard(ctx: Ctx, s: Readonly<CogState>, i: number, headX: number, headY: number, t: number): void {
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
    const words = wordsOf((COG_MOTIONS[st.motion] as { short: string }).short);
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
    if (st.away && s.phase === 'play') {
      const blink = Math.floor(t * (host.settings.reduceMotion ? 1 : 2)) % 2 === 0;
      if (blink) {
        const w = textWidth('Away') + 8;
        panel(ctx, { x: tx - w / 2, y: r.y + r.h + 20, w, h: 13 }, PAL.ui.chip, { border: INK });
        drawText(ctx, 'Away', tx - w / 2 + 4, r.y + r.h + 23, PAL.marker[2]);
      }
    }
  }

  function nameTag(ctx: Ctx, faction: FactionId, x: number, y: number): void {
    const base = LOOKS[faction].tag;
    if (!base) return;
    // Observer grey-on-grey is hard to read at this size: dark chip, paper text.
    const tg = faction === 'observer' ? { ...base, bg: PAL.observer[0], fg: PAL.paper } : base;
    y = Math.max(LAYOUT.guide.h + 2, Math.min(200, y));
    const w = textWidth(tg.text) + 6;
    const bx = Math.max(1, Math.min(STAGE_W - w - 1, x - (w >> 1)));
    pixelPanel(ctx, bx, y, w, 11, tg.bg);
    drawText(ctx, tg.text, bx + 3, y + 2, tg.fg);
  }

  function marquee(ctx: Ctx, r: Rect, t: number, c: string = PAL.marker[2]): void {
    const rate = host.settings.reduceMotion ? 2 : 4;
    const k = Math.floor(t * rate) % 2;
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
      fill(ctx, Math.round(cx - w / 2) + 1, Math.round(cy - h / 2) + 1, w - 2, Math.max(1, Math.round(8 * (1 - k))), (TAB[g.sheet.colour] as { c: string }).c);
    } else if (g.kind === 'merge') {
      if (age > 8) return;
      sheet(ctx, { ...r0, x: Math.round(r0.x), y: Math.round(r0.y - age) }, g.sheet, { dim: true });
    } else {
      // recycle / clear: slide down out of the tray
      const y = Math.round(g.y + age * age * 0.6);
      if (y > 300) return;
      sheet(ctx, { ...r0, y }, g.sheet, { dim: g.kind === 'recycle' });
    }
  }

  /** Small downward arrow (ink outline, marker fill), tip at (x, y + 9). */
  function arrowDown(ctx: Ctx, x: number, y: number): void {
    const rows = ['..ooooo..', '..oyyyo..', '..oyyyo..', 'oooyyyooo', '.oyyyyyo.', '..oyyyo..', '...oyo...', '....o....'];
    rows.forEach((row, r) => {
      for (let k = 0; k < row.length; k++) {
        const ch = row[k];
        if (ch === 'o') fill(ctx, x - 4 + k, y + r, 1, 1, INK);
        else if (ch === 'y') fill(ctx, x - 4 + k, y + r, 1, 1, PAL.marker[2]);
      }
    });
  }

  /** The pinned guide: a tiny sheet -> cog picture and one line, the whole round. */
  function guideBar(ctx: Ctx, s: Readonly<CogState>): void {
    const g = LAYOUT.guide;
    panel(ctx, { x: g.x - 10, y: g.y, w: g.w + 20, h: g.h }, PAL.ui.chip, { border: INK, hi: PAL.ui.chipHi });
    const want = s.seats.find((x) => !x.filled);
    const tab = TAB[want ? want.colour : 0] as { c: string; d: string };
    // mini sheet
    panel(ctx, { x: 4, y: 3, w: 9, h: 10 }, PAL.paper, { border: INK });
    fill(ctx, 5, 4, 7, 3, tab.c);
    drawText(ctx, '▶', 15, 4, PAL.marker[2]);
    // mini cog
    disc(ctx, 27, 8, 5, INK);
    disc(ctx, 27, 8, 4, PAL.marker[0]);
    disc(ctx, 27, 8, 1, PAL.paper);
    drawText(ctx, 'Drag matches to the cog', 36, 4, PAL.paper);
  }

  // ------------------------------------------------------------ render
  let lastCopy = -10;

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
      if (born < 0.6 && s.cogs > 0) {
        const k = born / 0.6;
        x = homeX + (i === 0 ? -1 : i === 2 ? 1 : 0) * 3 * (1 - k);
        z = SEAT_Z - (i === 1 ? 2 * (1 - k) : 0);
        speed = 1;
      }
      if (st.away && !signing) {
        const away = Math.min(1, (s.tick - st.filledTick) / 50);
        x = homeX + (i === 0 ? -1 : 1) * 6 * away;
        speed = away < 1 ? 1 : 0;
        c.root.rotation.y = away < 1 ? (i === 0 ? -Math.PI / 2 : Math.PI / 2) : 0;
      } else c.root.rotation.y = 0;
      c.root.position.set(x, 0, z);
      const hop = s.tick - st.filledTick < 40;
      c.pose = signing || hop ? 'cheer' : 'papers';
      c.update(t, speed);
    });
    copyLight.material = t - lastCopy < 0.25 ? lightOn : lightOff;
    host.gl().render(scene, camera);

    // ---- placards and tags (top band)
    chars.forEach((c, i) => {
      const st = s.seats[i];
      if (!st) return;
      const head = toStage(c.anchor);
      const away = st.away && !signing && s.tick - st.filledTick > 50;
      const seated = !cast || t - cast.born >= 0.6 || s.cogs === 0;
      if (!away && !(st.away && !signing) && seated) nameTag(ctx, st.faction, head.x, head.y - 6);
      placard(ctx, s, i, head.x, away ? (LAYOUT.placards[i] as Rect).y + 30 : head.y - 6, t);
    });

    // ---- the cog
    const filled = s.seats.filter((x) => x.filled).length;
    const cogX = LAYOUT.cog.x;
    const cogY = LAYOUT.cog.y;
    const hover = s.grab && inCog(s.grab);
    const spin = signing ? Math.floor(s.phaseTick / 4) : filled;
    const g = gear(spin);
    if (hover) disc(ctx, cogX, cogY, R + 10, PAL.marker[2]);
    drawSprite(ctx, g, cogX - (g.width >> 1), cogY - (g.height >> 1));
    // three sockets, one per placard colour
    s.seats.forEach((st, i) => {
      const a = -Math.PI / 2 + ((i - 1) * Math.PI) / 2.6;
      const sx = Math.round(cogX + Math.cos(a) * (R - 15));
      const sy = Math.round(cogY + Math.sin(a) * (R - 14)) - 1;
      const tab = TAB[st.colour] as { c: string; d: string };
      panel(ctx, { x: sx - 6, y: sy - 6, w: 12, h: 12 }, st.filled ? tab.c : PAL.path[2], { border: st.filled ? INK : tab.d });
      if (st.filled) drawText(ctx, '✓', sx - 3, sy - 3, INK);
    });
    const label = `${filled}/3`;
    drawText(ctx, label, cogX - (textWidth(label) * 2) / 2, cogY + 5, INK, { scale: 2 });
    if (signing) {
      const k = s.phaseTick;
      const show = k > 4;
      if (show) {
        const txt = s.seats.some((x) => x.away) && k > 20 ? 'FORGED!' : 'SIGNED!';
        const w = textWidth(txt) * 2 + 10;
        panel(ctx, { x: cogX - w / 2, y: cogY - 12, w, h: 22 }, txt === 'FORGED!' ? PAL.ui.bad : PAL.ui.good, { border: INK, hi: PAL.flyer[4] });
        drawText(ctx, txt, cogX - w / 2 + 5, cogY - 7, PAL.paper, { scale: 2 });
      }
      // signature scribbles over the placards
      s.seats.forEach((_st, i) => {
        const r = LAYOUT.placards[i] as Rect;
        const n = Math.min(8, Math.floor((k - i * 8) / 3));
        for (let j = 0; j < n; j++) line(ctx, r.x + 12 + j * 5, r.y + 22 + (j % 2 ? -4 : 2), r.x + 17 + j * 5, r.y + 22 + (j % 2 ? 2 : -4), PAL.unity[1]);
      });
    }

    // ---- goal counter (left of the cog) and streak (right)
    const cr = { x: 3, y: 108, w: 42, h: 46 };
    panel(ctx, cr, PAL.ui.chip, { border: INK, hi: PAL.ui.chipHi });
    drawText(ctx, 'COGS', cr.x + 9, cr.y + 4, PAL.marker[2]);
    const goal = `${s.cogs}/${GOAL}`;
    const gw = textWidth(goal) * 2;
    drawText(ctx, goal, cr.x + Math.round((cr.w - gw) / 2), cr.y + 15, s.cogs >= GOAL ? PAL.flyer[4] : PAL.paper, { scale: 2 });
    // honest ticks: 8 pips, with the grade steps (3 amended, 5 carried, 8 unanimous) marked
    for (let k = 0; k < GOAL; k++) {
      const px0 = cr.x + 5 + k * 4;
      const step = k + 1 === GRADE_COGS[0] || k + 1 === GRADE_COGS[1] || k + 1 === GRADE_COGS[2];
      fill(ctx, px0, cr.y + 34, 3, step ? 6 : 4, k < s.cogs ? PAL.flyer[4] : step ? PAL.marker[1] : PAL.metal[0]);
    }
    if (s.combo >= 2) {
      const sr = { x: 136, y: 116, w: 40, h: 36 };
      panel(ctx, sr, PAL.ui.accent, { border: INK, hi: PAL.marker[1] });
      drawText(ctx, 'STREAK', sr.x + 3, sr.y + 4, PAL.paper);
      const ct = `x${s.combo}`;
      drawText(ctx, ct, sr.x + Math.round((sr.w - textWidth(ct) * 2) / 2), sr.y + 16, PAL.paper, { scale: 2 });
    }

    // ---- the tray
    const trayR = { x: -10, y: 199, w: STAGE_W + 20, h: 70 };
    panel(ctx, trayR, PAL.metal[1], { border: INK, hi: PAL.metal[2], lo: PAL.metal[0] });
    fill(ctx, trayR.x, trayR.y + trayR.h - 6, trayR.w, 5, PAL.metal[0]);
    drawText(ctx, 'COPIER TRAY', 6, 274, PAL.paper, { outline: INK });
    for (const gh of s.ghosts) if (gh.kind !== 'cog') drawGhost(ctx, s, gh);
    // The answer is only highlighted as help: before the first good drop, or after 4 s stuck.
    const hint = s.phase === 'play' && (s.correct === 0 || s.tick - s.lastGoodTick > 4 * STEP_HZ);
    const dupMotion = (() => {
      const seen = new Map<number, number>();
      for (const sh of s.tray) if (sh) seen.set(sh.motion, (seen.get(sh.motion) ?? 0) + 1);
      for (const [m, n] of seen) if (n > 1) return m;
      return -1;
    })();
    for (let i = 0; i < 3; i++) {
      const sh = s.tray[i];
      if (!sh || s.grab?.slot === i) continue;
      const r = sheetRect(s, i, sh);
      sheet(ctx, r, sh);
      // life left: a draining bar under the words; blinks near the end
      const left = 1 - sh.age / sh.life;
      const bw = Math.round((r.w - 8) * left);
      const blink = left < 0.25 && Math.floor(t * (host.settings.reduceMotion ? 2 : 5)) % 2 === 0;
      fill(ctx, r.x + 4, r.y + r.h - 6, r.w - 8, 3, PAL.path[1]);
      if (!blink) fill(ctx, r.x + 4, r.y + r.h - 6, bw, 3, left < 0.25 ? PAL.ui.bad : PAL.metal[0]);
      if (hint && wanted(s, sh)) marquee(ctx, r, t);
      if (sh.motion === dupMotion) marquee(ctx, r, t + 0.12, PAL.you[2]);
    }
    if (dupMotion >= 0 && !s.grab) {
      const slots = [0, 1, 2].filter((i) => s.tray[i]?.motion === dupMotion);
      const a = LAYOUT.tray[slots[0] as number] as Rect;
      const b = LAYOUT.tray[slots[1] as number] as Rect;
      const mx = Math.round((a.x + a.w / 2 + b.x + b.w / 2) / 2);
      const w = textWidth('Merge?') + 8;
      panel(ctx, { x: mx - w / 2, y: 265, w, h: 13 }, PAL.you[1], { border: INK });
      drawText(ctx, 'Merge?', mx - w / 2 + 4, 268, INK);
    }
    // sheets flying into the cog
    for (const gh of s.ghosts) if (gh.kind === 'cog') drawGhost(ctx, s, gh);
    // the held sheet, above everything
    if (s.grab) {
      const sh = s.tray[s.grab.slot];
      if (sh) sheet(ctx, sheetRect(s, s.grab.slot, sh), sh, { lift: true });
    }

    // ---- ghost hand: show the verb on the real objects until the first good drop
    const demo = s.correct === 0 || s.tick - s.lastGoodTick > 4 * STEP_HZ;
    if (s.phase === 'play' && demo && !s.grab && !s.fingerDown) {
      const i = s.tray.findIndex((sh) => sh !== null && wanted(s, sh) && sh.age > 10);
      if (i >= 0) {
        const r = LAYOUT.tray[i] as Rect;
        const loop = (t % 1.9) / 1.5;
        const k = Math.min(1, loop);
        const ease = k * k * (3 - 2 * k);
        // starts on the card's bottom edge (the hand hangs below it, never over the words)
        const x0 = r.x + r.w / 2;
        const y0 = r.y + r.h - 2;
        const hx = Math.round(x0 + (cogX - x0) * ease);
        const hy = Math.round(y0 + (cogY + R - 6 - y0) * ease); // ends on the rim, below the label
        if (loop < 1) drawSprite(ctx, HAND, hx - 9, hy - 1, { scale: 2 });
      }
    }

    // while a sheet is held, a bouncing arrow points at the cog
    if (s.grab && s.phase === 'play') {
      const bob = Math.floor(t * (host.settings.reduceMotion ? 2 : 4)) % 2;
      arrowDown(ctx, cogX, cogY - R - 16 + bob);
    }
    guideBar(ctx, s);

    // last seconds
    if (timeLeftTicks(s) < 6 * STEP_HZ && s.phase !== 'done' && Math.floor(t * 2) % 2 === 0) {
      drawText(ctx, 'HURRY', 140, 272, PAL.flyer[0], { outline: INK });
    }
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
      if (name === 'good') {
        if (data?.merge) host.kit.popup(x, y - 12, `Merged +${data.pts}`, 'good');
        else host.kit.popup(x, y, `+${data?.pts ?? 10}`, 'good');
        host.kit.haptic('light');
      } else if (name === 'bad') {
        host.kit.popup(x, y, String(data?.why ?? 'Not that one'), 'bad');
        host.kit.shake(1);
      } else if (name === 'score') {
        host.kit.popup(LAYOUT.cog.x, LAYOUT.pop.y + 16, 'Cog signed! +40', 'good');
        tone({ freq: 520, to: 780, dur: 0.12, type: 'square', gain: 0.12 });
        noise({ dur: 0.18, freq: 2400, q: 0.8, gain: 0.08, at: 0.12 });
      } else if (name === 'forged') {
        host.kit.popup(LAYOUT.cog.x, LAYOUT.pop.y + 30, 'Forged. Carefully.', 'info');
      } else if (name === 'say') {
        // Kept off the HUD strip so the pinned guide is never covered: a short in-stage popup.
        if (data?.away) host.kit.popup(LAYOUT.cog.x, LAYOUT.pop.y + 16, 'Away! Forge it.', 'info');
      } else if (name === 'copier') {
        lastCopy = performance.now() / 1000;
        noise({ dur: 0.22, freq: 900, q: 1.4, gain: 0.05 });
      } else if (name === 'drop') {
        host.kit.cue('tap');
        host.kit.popup(LAYOUT.cog.x, LAYOUT.pop.y, 'Drag to the cog', 'info');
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
