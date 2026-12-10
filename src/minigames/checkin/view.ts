/**
 * M5 Check-in view. 3D retro scene behind the stage (the Jardine Drive car park desk, a big-head
 * Secretariat volunteer, you, and the queue behind you), with a chunky 2D layer on top for the
 * things you touch: the open bag, its contents, the instruction banner, arrows and the ghost hand.
 * Reads state; never mutates it. Rebuildable at any time from state.
 */
import * as THREE from 'three';
import { INK, LOOKS, PAL, drawText, fill, fitText, line, panel, sprite, drawSprite, textWidth, type Ctx, type MinigameView, type ViewHost } from '../../view/kit';
import {
  GROUND, LowResPipeline, OUTLINE, TEX, blobShadow, box, col, decalTex, drawTags, flat, groundPlane, gumTree, hex, makeCharacter,
  propId, rect, signBoard, tex, type Character, type GumTree, type PixelLayer, type TagItem,
} from '../../view/render';
import { mergeStatic } from '../../view/render/props';
import {
  GOAL, INSTRUCTION, LAYOUT, OUTRO_TICKS, centre, currentRequest, isClutter, target, isCorrect, nextTouch, showDemo, showHint, timeLeftTicks,
  type CheckinInput, type CheckinState, type Item, type ItemKind,
} from './sim';

// ------------------------------------------------------------------ 2D item art (chunky, ink-outlined)

/** Centred text helper. */
function ctext(ctx: Ctx, s: string, cx: number, y: number, c: string, scale = 1, outline?: string): void {
  drawText(ctx, s, Math.round(cx - (textWidth(s) * scale) / 2), y, c, { scale, outline });
}

function note(ctx: Ctx, x: number, y: number, w: number, h: number, body: string, dark: string, label: string, fg: string, big: boolean): void {
  panel(ctx, { x, y, w, h }, body, { border: INK });
  fill(ctx, x + 3, y + 3, w - 6, 1, dark);
  fill(ctx, x + 3, y + h - 4, w - 6, 1, dark);
  fill(ctx, x + 3, y + 3, 1, h - 6, dark);
  fill(ctx, x + w - 4, y + 3, 1, h - 6, dark);
  // a plain oval-ish window on the right (stylised: colour, size, numeral; no real designs)
  const ww = Math.max(6, Math.round(w * 0.18));
  const wx = x + w - ww - 6;
  fill(ctx, wx, y + 6, ww, h - 12, PAL.paper);
  fill(ctx, wx, y + 6, ww, 1, dark);
  const sc = big ? 2 : 1;
  const tw = textWidth(label) * sc;
  drawText(ctx, label, Math.round(x + (w - ww - 6 - tw) / 2) + 1, Math.round(y + h / 2 - 3.5 * sc), fg, { scale: sc, outline: fg === PAL.paper ? INK : undefined });
}

const KEY_SPR = sprite(
  ['.oooo..........', 'oyyyyo.........', 'oy..yoooooooooo', 'oy..yyyyyyyyyyo', 'oyyyyooooyoyoyo', '.oooo....o.o.o.'],
  { o: INK, y: PAL.metal[2] },
);
const HAND = sprite(
  ['...oo.....', '..owwo....', '..owwo....', '..owwoooo.', '..owwowwoo', 'oooowwwwwo', 'owwowwwwwo', '.owwwwwwwo', '..owwwwwo.', '...owwwwo.', '...oooooo.'],
  { o: INK, w: PAL.paper },
);

/** Draw an item of `kind` in the rect. `mini` = the banner picture (no big lettering). */
export function drawItem(ctx: Ctx, kind: ItemKind | 'lanyard' | 'key' | 'towel', x: number, y: number, w: number, h: number, o: { mini?: boolean; faction?: string } = {}): void {
  const big = !o.mini;
  if (isClutter(kind as ItemKind) && big) panel(ctx, { x, y, w, h }, PAL.path[2], { border: INK, hi: PAL.path[3], lo: PAL.path[1] });
  switch (kind) {
    case 'n50':
      return note(ctx, x, y, w, h, PAL.marker[1], PAL.marker[0], '$50', INK, big);
    case 'n5':
      return note(ctx, x, y, w, h, PAL.flyer[3], PAL.media[0], '$5', INK, big);
    case 'n5g':
      // the late look-alike: the $50's own colour; only the big numeral differs
      return note(ctx, x, y, w, h, PAL.marker[1], PAL.marker[0], '$5', INK, big);
    case 'tix26':
    case 'tix25': {
      const yr = kind === 'tix26' ? '2026' : '2025';
      panel(ctx, { x, y, w, h }, PAL.paper, { border: INK });
      fill(ctx, x + 1, y + 1, w - 2, Math.max(2, Math.round(h * 0.14)), PAL.vest[1]);
      // a perforated stub on the left
      for (let i = y + 4; i < y + h - 3; i += 4) fill(ctx, x + 10, i, 1, 2, PAL.metal[1]);
      if (big) {
        drawText(ctx, 'TICKET', x + 16, y + 9, INK);
        drawText(ctx, yr, x + 16, y + 19, INK, { scale: 2 });
      } else {
        fill(ctx, x + 13, y + 5, w - 16, 2, INK);
        fill(ctx, x + 13, y + 9, w - (kind === 'tix26' ? 18 : 24), 2, INK);
      }
      return;
    }
    case 'n20x3': {
      fill(ctx, x + 7, y, w - 7, h - 6, INK);
      fill(ctx, x + 8, y + 1, w - 9, h - 8, PAL.ui.badDark);
      fill(ctx, x + 4, y + 3, w - 5, h - 6, INK);
      fill(ctx, x + 5, y + 4, w - 7, h - 8, PAL.flyer[0]);
      note(ctx, x, y + 6, w - 7, h - 6, PAL.flyer[0], PAL.ui.badDark, '$20', PAL.paper, big);
      if (big) {
        panel(ctx, { x: x + w - 20, y: y + h - 13, w: 20, h: 13 }, PAL.paper, { border: INK });
        drawText(ctx, 'x3', x + w - 16, y + h - 10, INK);
      }
      return;
    }
    case 'id': {
      panel(ctx, { x, y, w, h }, PAL.paper, { border: INK });
      fill(ctx, x + 1, y + 1, w - 2, Math.max(2, Math.round(h * 0.16)), PAL.you[1]);
      const pw = Math.round(h * 0.5);
      const py = y + Math.round(h * 0.28);
      fill(ctx, x + 5, py, pw, Math.round(h * 0.6), INK);
      fill(ctx, x + 6, py + 1, pw - 2, Math.round(h * 0.6) - 2, PAL.skin[1]);
      fill(ctx, x + 6, py + 1, pw - 2, Math.max(2, Math.round(h * 0.15)), PAL.hair[1]);
      fill(ctx, x + 6 + Math.round(pw * 0.25), py + Math.round(h * 0.28), 1, 2, INK);
      fill(ctx, x + 6 + Math.round(pw * 0.6), py + Math.round(h * 0.28), 1, 2, INK);
      if (big) {
        drawText(ctx, 'ID', x + pw + 14, y + 11, INK, { scale: 2 });
        fill(ctx, x + pw + 12, y + h - 9, w - pw - 20, 1, INK);
      } else {
        fill(ctx, x + pw + 9, py + 2, w - pw - 14, 2, INK);
        fill(ctx, x + pw + 9, py + 7, w - pw - 18, 2, INK);
      }
      return;
    }
    case 'sleeve': {
      fill(ctx, x + w / 2 - 9, y - 2, 3, 6, PAL.you[1]);
      fill(ctx, x + w / 2 + 6, y - 2, 3, 6, PAL.you[1]);
      panel(ctx, { x, y: y + 3, w, h: h - 3 }, PAL.water[3], { border: INK });
      fill(ctx, x + 4, y + 7, w - 8, h - 11, PAL.path[3]);
      for (let i = x + 6; i < x + w - 6; i += 4) fill(ctx, i, y + 9, 2, 1, PAL.water[1]);
      if (big) ctext(ctx, 'EMPTY', x + w / 2, y + h / 2 - 1, PAL.water[0]);
      return;
    }
    case 'buspass': {
      panel(ctx, { x, y, w, h }, PAL.liberal[1], { border: INK });
      const bx = x + 6;
      const by = y + Math.round(h * 0.25);
      const bw = Math.round(w * 0.42);
      const bh = Math.round(h * 0.45);
      panel(ctx, { x: bx, y: by, w: bw, h: bh }, PAL.paper, { border: INK });
      for (let i = 0; i < 3; i++) fill(ctx, bx + 3 + i * Math.round(bw / 3.3), by + 3, Math.round(bw / 4.5), Math.round(bh * 0.35), PAL.glass[2]);
      fill(ctx, bx + 4, by + bh, 4, 3, INK);
      fill(ctx, bx + bw - 8, by + bh, 4, 3, INK);
      if (big) drawText(ctx, 'BUS', x + w - 25, y + 15, INK);
      return;
    }
    case 'code':
    case 'code-blank': {
      panel(ctx, { x, y, w, h }, PAL.paper, { border: INK });
      if (!big) {
        fill(ctx, x + 3, y + 3, w - 10, 2, INK);
        fill(ctx, x + 3, y + h - 4, w - 12, 1, INK);
        if (kind === 'code') fill(ctx, x + w - 6, y + 3, 4, 4, PAL.ui.good);
        return;
      }
      drawText(ctx, 'CODE', x + 6, y + 4, INK);
      for (let i = 0; i < 2; i++) fill(ctx, x + 6, y + 14 + i * 4, 26 - i * 6, 1, PAL.metal[1]);
      // the mark (all inside FEATURE: x+4..x+64, y+8..y+34): a big tick box and the signature
      const ly = y + 31;
      fill(ctx, x + 6, ly, 34, 1, INK);
      const bx = x + 44;
      const by = y + 10;
      if (kind === 'code') {
        const pts = [[7, -3], [11, -8], [14, -1], [19, -7], [23, -1], [28, -6], [33, -2], [38, -4]];
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1] as number[];
          const b = pts[i] as number[];
          line(ctx, x + (a[0] as number), ly + (a[1] as number), x + (b[0] as number), ly + (b[1] as number), PAL.unity[1]);
        }
        panel(ctx, { x: bx, y: by, w: 18, h: 18 }, PAL.ui.good, { border: INK });
        drawText(ctx, '✓', bx + 6, by + 5, PAL.paper);
      } else {
        // an empty dashed box: nothing ticked, nothing signed
        panel(ctx, { x: bx, y: by, w: 18, h: 18 }, PAL.paper, { border: INK });
        for (let i = 3; i < 15; i += 4) {
          fill(ctx, bx + i, by + 3, 2, 1, PAL.metal[1]);
          fill(ctx, bx + i, by + 14, 2, 1, PAL.metal[1]);
        }
      }
      return;
    }
    // ---- clutter: pictures, no words (each on a cloth so what you see is what you grab)
    case 'socks': {
      for (const [ox, oy] of [[6, 4], [28, 8]] as const) {
        panel(ctx, { x: x + ox, y: y + oy, w: 16, h: 28 }, PAL.paper, { border: INK });
        panel(ctx, { x: x + ox, y: y + oy + 22, w: 28, h: 14 }, PAL.paper, { border: INK });
        fill(ctx, x + ox + 1, y + oy + 22, 14, 2, PAL.paper);
        for (let k = 0; k < 3; k++) fill(ctx, x + ox + 1, y + oy + 3 + k * 5, 14, 2, PAL.flyer[2]);
      }
      return;
    }
    case 'charger': {
      panel(ctx, { x: x + 8, y: y + 6, w: 26, h: 24 }, PAL.paper, { border: INK, lo: PAL.concrete[1] });
      fill(ctx, x + 14, y + 1, 3, 6, INK);
      fill(ctx, x + 25, y + 1, 3, 6, INK);
      for (let i = 0; i < 3; i++) {
        line(ctx, x + 21, y + 30, x + 21 + i * 6, y + 38 + i * 2, INK, 2);
        line(ctx, x + 21 + i * 6, y + 38 + i * 2, x + 54, y + 44 - i * 4, INK, 2);
      }
      panel(ctx, { x: x + 48, y: y + 30, w: 12, h: 9 }, PAL.paper, { border: INK });
      return;
    }
    case 'snack': {
      panel(ctx, { x: x + 3, y: y + 14, w: w - 6, h: 22 }, PAL.regional[2], { border: INK });
      for (let i = x + 4; i < x + w - 4; i += 3) {
        fill(ctx, i, y + 12, 2, 3, PAL.regional[2]);
        fill(ctx, i, y + 35, 2, 3, PAL.regional[2]);
      }
      fill(ctx, x + 3, y + 14, 6, 22, PAL.wood[2]);
      fill(ctx, x + w - 9, y + 14, 6, 22, PAL.wood[2]);
      panel(ctx, { x: x + 18, y: y + 18, w: w - 36, h: 14 }, PAL.wood[3], { border: INK });
      for (let i = 0; i < 4; i++) fill(ctx, x + 21 + i * 6, y + 22 + (i % 2) * 4, 3, 3, PAL.wood[1]);
      return;
    }
    case 'bottle': {
      panel(ctx, { x: x + 4, y: y + 16, w: w - 14, h: 22 }, PAL.liberal[2], { border: INK });
      fill(ctx, x + 5, y + 22, w - 16, 10, PAL.liberal[1]);
      panel(ctx, { x: x + w - 12, y: y + 20, w: 9, h: 14 }, PAL.unity[1], { border: INK });
      fill(ctx, x + 10, y + 19, w - 26, 2, PAL.paper);
      return;
    }
    case 'sunnies': {
      fill(ctx, x + 4, y + 18, w - 8, 3, INK);
      for (const ox of [6, 34]) {
        panel(ctx, { x: x + ox, y: y + 16, w: 22, h: 18 }, PAL.glass[1], { border: INK });
        fill(ctx, x + ox + 3, y + 19, 6, 2, PAL.glass[2]);
      }
      line(ctx, x + 6, y + 19, x + 1, y + 10, INK, 2);
      line(ctx, x + w - 6, y + 19, x + w - 1, y + 10, INK, 2);
      return;
    }
    case 'policy': {
      panel(ctx, { x: x + 4, y: y + 4, w: w - 8, h: h - 8 }, PAL.brick[2], { border: INK, hi: PAL.brick[3] });
      fill(ctx, x + 5, y + h - 12, w - 10, 6, PAL.paper);
      for (let i = 0; i < 3; i++) fill(ctx, x + 6, y + h - 11 + i * 2, w - 12, 1, PAL.metal[1]);
      fill(ctx, x + 8, y + 5, 5, h - 18, PAL.brick[1]);
      panel(ctx, { x: x + 18, y: y + 10, w: w - 28, h: 12 }, PAL.paper, { border: INK });
      ctext(ctx, '523', x + 18 + (w - 28) / 2, y + 12, INK);
      return;
    }
    case 'phone': {
      panel(ctx, { x: x + 14, y: y + 2, w: 34, h: h - 4 }, INK, { border: INK });
      fill(ctx, x + 17, y + 6, 28, h - 14, PAL.glass[2]);
      panel(ctx, { x: x + 22, y: y + 16, w: 16, h: 9 }, PAL.paper, { border: INK });
      fill(ctx, x + 24, y + 18, 3, 5, PAL.ui.bad);
      fill(ctx, x + 38, y + 19, 2, 3, INK);
      return;
    }
    case 'flavour': {
      const shirt = o.faction ?? PAL.paper;
      for (let i = 2; i >= 0; i--) {
        panel(ctx, { x: x + 4 + i * 5, y: y + 4 + i * 3, w: w - 20, h: h - 16 }, i === 0 ? shirt : PAL.paper, { border: INK });
      }
      for (let k = 0; k < 4; k++) fill(ctx, x + 9, y + 12 + k * 5, w - 34 - (k % 2) * 8, 2, i0(shirt));
      return;
    }
    case 'lanyard': {
      line(ctx, x + 8, y + 2, x + w / 2 - 4, y + h / 2, PAL.you[1], 3);
      line(ctx, x + w - 10, y + 2, x + w / 2 + 3, y + h / 2, PAL.you[1], 3);
      panel(ctx, { x: x + w / 2 - 10, y: y + h / 2 - 2, w: 20, h: 16 }, PAL.paper, { border: INK });
      fill(ctx, x + w / 2 - 9, y + h / 2 - 1, 18, 3, PAL.you[1]);
      return;
    }
    case 'key':
      drawSprite(ctx, KEY_SPR, x + 2, y + h / 2 - 6, { scale: 2 });
      return;
    case 'towel': {
      panel(ctx, { x: x + 2, y: y + 6, w: w - 4, h: h - 10 }, PAL.paper, { border: INK });
      for (let i = 0; i < 3; i++) fill(ctx, x + 3, y + 10 + i * 6, w - 6, 2, PAL.flyer[2]);
      fill(ctx, x + 3, y + h - 9, w - 6, 1, PAL.concrete[1]);
      return;
    }
  }
}

/** Ink on a faction shirt colour: pale shirts get ink lines, dark ones paper. */
function i0(shirt: string): string {
  const n = parseInt(shirt.slice(1), 16);
  const lum = ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11;
  return lum > 140 ? INK : PAL.paper;
}

/** A stepped marker outline (two pixels, ink then marker) around a rect. */
function pulseRect(ctx: Ctx, x: number, y: number, w: number, h: number, on: boolean): void {
  const c = on ? PAL.marker[2] : PAL.marker[0];
  fill(ctx, x - 3, y - 3, w + 6, 2, c);
  fill(ctx, x - 3, y + h + 1, w + 6, 2, c);
  fill(ctx, x - 3, y - 3, 2, h + 6, c);
  fill(ctx, x + w + 1, y - 3, 2, h + 6, c);
  fill(ctx, x - 4, y - 4, w + 8, 1, INK);
  fill(ctx, x - 4, y + h + 3, w + 8, 1, INK);
  fill(ctx, x - 4, y - 4, 1, h + 8, INK);
  fill(ctx, x + w + 3, y - 4, 1, h + 8, INK);
}

/** A chunky down-pointing arrow with its tip at (x, y). */
function arrowDown(ctx: Ctx, x: number, y: number): void {
  const rows = [9, 9, 9, 9, 15, 13, 11, 9, 7, 5, 3, 1];
  rows.forEach((w, r) => {
    fill(ctx, x - (w >> 1) - 1, y - rows.length + r, w + 2, 1, INK);
  });
  rows.forEach((w, r) => {
    if (w > 2) fill(ctx, x - (w >> 1) + 1, y - rows.length + r, w - 2, 1, PAL.marker[1]);
  });
  fill(ctx, x - 5, y - rows.length - 1, 11, 1, INK);
}

// ------------------------------------------------------------------ the view

const OUTRO_ITEMS = ['lanyard', 'key', 'towel'] as const;

/** Which of the three outro things is on show. */
function outroIndex(s: Readonly<CheckinState>): number {
  return s.phase === 'done' ? 2 : Math.min(2, Math.floor((s.phaseTick * 3) / OUTRO_TICKS));
}

export function createCheckinView(host: ViewHost): MinigameView<CheckinState, CheckinInput> {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(hex(PAL.sky));
  scene.fog = new THREE.Fog(hex(PAL.sky), 30, 70);
  scene.add(new THREE.AmbientLight(0xffffff, 0.7 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.34 * Math.PI);
  sun.position.set(-6, 12, 8);
  scene.add(sun);

  // Ground: the Jardine Drive car park, a concrete pad under the desk, grass and gums behind.
  scene.add(groundPlane(90, 90, tex(TEX.asphalt()), 0, { id: GROUND.road, prio: OUTLINE.path }));
  scene.add(groundPlane(9, 7, tex(TEX.concrete()), 0.01, { id: GROUND.apron, prio: OUTLINE.apron }).translateY(-0.5));
  const grass = groundPlane(90, 30, tex(TEX.grass()), 0.012, { id: GROUND.bank, prio: OUTLINE.bank });
  grass.position.z = -20;
  scene.add(grass);
  const lineMat = flat({ color: hex(PAL.paper) });
  const lines = new THREE.Group();
  for (let i = -4; i <= 4; i++) {
    if (Math.abs(i) <= 1) continue;
    box(0.12, 0.01, 4.2, lineMat, i * 2.6, 0.02, 5.8, lines);
  }
  mergeStatic(lines); // one draw call for the bay lines (performance budget)
  lines.traverse((o) => (o.userData.noMask = true));
  scene.add(lines);
  const trees: GumTree[] = [];
  for (const [x, z, s] of [[-6, -8, 1.3], [-1.5, -10, 1.1], [4, -9, 1.4], [8.5, -7, 1.2], [-9.5, -5, 1.1]] as const) {
    const g = gumTree(Math.abs(Math.round(x * 13 + z)) + 3, s);
    g.root.position.set(x, 0, z);
    scene.add(g.root);
    trees.push(g);
  }
  // Parked cars (plain blocks) along the back row.
  for (const [x, c] of [[-5.5, PAL.water[2]], [-2.6, PAL.metal[2]], [5.8, PAL.brick[2]]] as const) {
    const car = new THREE.Group();
    box(1.8, 0.7, 3.6, col(c), 0, 0.55, 0, car);
    box(1.6, 0.55, 1.9, col(PAL.glass[1]), 0, 1.15, -0.2, car);
    for (const sx of [-0.8, 0.8]) for (const sz of [-1.1, 1.1]) box(0.25, 0.5, 0.6, col(INK), sx, 0.25, sz, car);
    mergeStatic(car);
    LowResPipeline.mark(car, propId(), OUTLINE.prop);
    car.add(blobShadow(1.2, 2));
    car.position.set(x, 0, -4.8);
    scene.add(car);
  }

  // The check-in tent: posts, a high roof, the sign, and the trestle desk.
  const tent = new THREE.Group();
  const post = col(PAL.metal[1]);
  for (const sx of [-2.3, 2.3]) {
    box(0.1, 3.6, 0.1, post, sx, 1.8, -1.9, tent);
    box(0.1, 3.6, 0.1, post, sx, 1.8, 0.4, tent);
  }
  const canopyTex = decalTex(16, 8, (g) => {
    for (let i = 0; i < 16; i += 4) {
      rect(g, i, 0, 2, 8, PAL.paper);
      rect(g, i + 2, 0, 2, 8, PAL.vest[1]);
    }
  });
  const canopy = col(PAL.vest[1]);
  box(4.9, 0.16, 2.6, [canopy, canopy, canopy, canopy, tex(canopyTex), canopy], 0, 3.62, -0.75, tent);
  const sign = signBoard('CHECK-IN', 3.2);
  sign.position.set(0, 3.0, -1.85);
  tent.add(sign);
  const desk = new THREE.Group();
  const cloth = col(PAL.paper);
  box(3.6, 0.08, 0.95, cloth, 0, 0.94, 0, desk);
  box(3.6, 0.72, 0.04, cloth, 0, 0.56, 0.47, desk);
  box(0.04, 0.72, 0.95, cloth, -1.8, 0.56, 0, desk);
  box(0.04, 0.72, 0.95, cloth, 1.8, 0.56, 0, desk);
  box(3.6, 0.1, 0.05, col(PAL.vest[1]), 0, 0.82, 0.49, desk);
  // Things on the desk: the cash tin, a box of lanyards, a stack of towels, a key box.
  box(0.42, 0.16, 0.3, col(PAL.metal[1]), -1.45, 1.06, -0.2, desk);
  box(0.36, 0.1, 0.3, col(PAL.you[1]), 1.5, 1.03, -0.22, desk);
  for (let i = 0; i < 3; i++) box(0.5, 0.09, 0.36, col(i % 2 ? PAL.paper : PAL.flyer[2]), 1.0, 1.03 + i * 0.09, -0.25, desk);
  mergeStatic(desk);
  LowResPipeline.mark(desk, propId(), OUTLINE.prop);
  desk.add(blobShadow(1.6, 0.7));
  tent.add(desk);
  mergeStatic(tent);
  for (const c of tent.children) if (c !== desk && !c.userData.mask) LowResPipeline.mark(c, propId(), OUTLINE.prop);
  scene.add(tent);

  // People: the volunteer, you at the end of the desk, and the queue behind you.
  const volunteer = makeCharacter({ kind: 'secretariat', seed: 9, tag: null, mouth: 'smile', scale: 1 });
  volunteer.root.position.set(-0.15, 0, -0.85);
  scene.add(volunteer.root);
  const me = makeCharacter({ kind: host.faction, look: host.look, player: true, tag: null, scale: 1 });
  me.root.position.set(2.35, 0, -0.55);
  me.root.rotation.y = -1.75;
  scene.add(me.root);
  const kinds = (['unity', 'left', 'salt', 'grassroots', 'regional', 'observer', 'media', 'liberal'] as const).filter((k) => k !== host.faction);
  const queue: Character[] = [];
  for (let i = 0; i < 4; i++) {
    const kind = kinds[(host.seed + i * 3) % kinds.length] as (typeof kinds)[number];
    const c = makeCharacter({ kind, seed: host.seed * 7 + i, pose: i === 1 ? 'notepad' : 'idle', scale: 1 });
    c.root.position.set(2.75 + i * 0.35, 0, -1.55 - i * 1.0);
    c.root.rotation.y = -1.9;
    scene.add(c.root);
    queue.push(c);
  }
  const people = [volunteer, me, ...queue];

  // Given items appear on the desk in 3D (built lazily from state).
  const deskProps: THREE.Object3D[] = [];
  function syncDeskProps(s: Readonly<CheckinState>): void {
    const want = s.phase === 'dig' && s.beat > 0 ? s.progress - 1 : s.progress;
    while (deskProps.length < want) {
      const i = deskProps.length;
      const c = i === 0 ? (s.paid === '3x20' ? PAL.flyer[0] : PAL.marker[1]) : PAL.paper;
      const m = box(0.34, 0.03 + (i % 2) * 0.01, 0.26, col(c), -1.15 + i * 0.4, 1.0, 0.12);
      LowResPipeline.mark(m, propId(), OUTLINE.prop);
      desk.add(m);
      deskProps.push(m);
    }
  }

  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 120);
  const camTarget = new THREE.Vector3(0, 0.95, 0);
  camera.position.copy(camTarget).add(new THREE.Vector3(-0.6, 6.4, 9.2));
  camera.lookAt(camTarget);
  const DESK_W = 3.6;
  const v3 = new THREE.Vector3();

  /** Fit the camera so the 3D desk sits exactly under the 2D desk drop zone. */
  function placeCamera(): void {
    const f = host.frame();
    const aspect = f.cssW / f.cssH;
    const d = camera.position.distanceTo(camTarget);
    const zoneCss = LAYOUT.desk.w * f.ui.css;
    const visW = (DESK_W * f.cssW) / zoneCss;
    const hfov = 2 * Math.atan(visW / (2 * d));
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / aspect));
    camera.aspect = aspect;
    const W = f.world.W;
    const H = f.world.H;
    const k = f.ui.s / f.world.s;
    const dc = centre(LAYOUT.desk);
    const tx = (f.stage.x + dc.x) * k;
    const ty = (f.stage.y + dc.y + 4) * k;
    camera.setViewOffset(W, H, W / 2 - tx, H / 2 - ty, W, H);
    camera.updateProjectionMatrix();
  }

  /** Project a world object to stage coordinates. */
  function toStage(o: THREE.Object3D): { x: number; y: number } {
    const f = host.frame();
    o.getWorldPosition(v3);
    v3.project(camera);
    return { x: (v3.x * 0.5 + 0.5) * f.ui.W - f.stage.x, y: (-v3.y * 0.5 + 0.5) * f.ui.H - f.stage.y };
  }

  let mouth: 'smile' | 'flat' | 'o' = 'smile';
  function setMouth(m: typeof mouth): void {
    if (m !== mouth) {
      mouth = m;
      volunteer.setMouth(m);
    }
  }

  // ---------------------------------------------------------------- 2D layers

  const factionShirt = LOOKS[host.faction].shirt;
  /** The one slow pulse (about once a second); with reduced motion it is a static outline. */
  const blink = (t: number): boolean => host.settings.reduceMotion || Math.floor(t * 2) % 2 === 0;

  /** One quiet line pinned at the top: the instruction (or what you are handed) and the n/3 counter. */
  function drawBanner(ctx: Ctx, s: Readonly<CheckinState>): void {
    // Hidden once the round ends: the result card takes over.
    if (s.phase === 'done') return;
    const b = LAYOUT.banner;
    panel(ctx, { x: b.x - 2, y: b.y, w: b.w + 4, h: b.h }, PAL.paper, { border: INK, lo: PAL.path[1] });
    const cnt = `${s.progress}/${GOAL}`;
    const cw = textWidth(cnt) * 2 + 6;
    panel(ctx, { x: 178 - cw, y: 2, w: cw, h: b.h - 5 }, PAL.ui.chip, { border: INK });
    drawText(ctx, cnt, 181 - cw, 4, PAL.paper, { scale: 2 });
    const room = 178 - cw - 4 - 5;
    const req = currentRequest(s);
    let lead: string;
    let big: string;
    if (req) ({ lead, big } = INSTRUCTION[req]);
    else {
      lead = 'Here is your';
      big = OUTRO_ITEMS[outroIndex(s)]!.toUpperCase();
    }
    drawText(ctx, fitText(`${lead} ${big}`, room), 5, 7, INK);
  }

  function drawBag(ctx: Ctx): void {
    const b = LAYOUT.bag;
    // canvas tote: handles, rim and a light interior that bleeds past the stage bottom
    fill(ctx, b.x + 22, b.y - 14, 5, 16, INK);
    fill(ctx, b.x + 23, b.y - 13, 3, 15, PAL.concrete[1]);
    fill(ctx, b.x + b.w - 27, b.y - 14, 5, 16, INK);
    fill(ctx, b.x + b.w - 26, b.y - 13, 3, 15, PAL.concrete[1]);
    fill(ctx, b.x + 22, b.y - 14, b.w - 44, 4, INK);
    fill(ctx, b.x + 23, b.y - 13, b.w - 46, 2, PAL.concrete[1]);
    panel(ctx, { x: b.x - 6, y: b.y - 6, w: b.w + 12, h: b.h + 40 }, PAL.concrete[3], { border: INK, hi: PAL.path[3] });
    fill(ctx, b.x - 1, b.y - 1, b.w + 2, b.h + 40, INK);
    fill(ctx, b.x, b.y, b.w, b.h + 40, PAL.path[3]);
    fill(ctx, b.x, b.y, b.w, 4, PAL.path[2]);
    // a stitched seam on the rim
    for (let x = b.x - 3; x < b.x + b.w + 3; x += 4) fill(ctx, x, b.y - 4, 2, 1, PAL.concrete[1]);
  }

  /** Settle bounce (stage px up) after a drop or a pop-in. */
  function bounce(s: Readonly<CheckinState>, it: Item): number {
    if (host.settings.reduceMotion) return 0;
    const age = s.tick - it.t;
    return [0, 3, 4, 3, 2, 1, 0, 1, 0][Math.floor(age / 2)] ?? 0;
  }

  function drawBagItem(ctx: Ctx, s: Readonly<CheckinState>, it: Item): void {
    if (it.state === 'held') {
      fill(ctx, it.x + 4, it.y + 5, it.w, it.h, PAL.ui.shade);
      drawItem(ctx, it.kind, it.x - 1, it.y - 3, it.w, it.h, { faction: factionShirt });
      return;
    }
    const age = s.tick - it.t;
    // A refused thing gives a short wiggle where it lands; anything else a small settle bounce.
    const fresh = it.rejected && s.react.kind === 'bad' && s.react.tick === it.t;
    const wig = fresh && !host.settings.reduceMotion ? ([2, -2, 2, -2, 1, -1][Math.floor(age / 2)] ?? 0) : 0;
    const x = it.x + wig;
    const y = it.y - (fresh ? 0 : bounce(s, it));
    drawItem(ctx, it.kind, x, y, it.w, it.h, { faction: factionShirt });
    if (it.rejected) {
      panel(ctx, { x: x + it.w - 13, y: y - 4, w: 14, h: 13 }, PAL.ui.bad, { border: INK });
      drawText(ctx, '✗', x + it.w - 9, y - 1, PAL.paper);
    }
  }

  /** The tray on the desk: a quiet outline, pulsing slowly only while you hold the right thing. */
  function drawDeskZone(ctx: Ctx, t: number, holdingTarget: boolean): void {
    const d = LAYOUT.desk;
    if (holdingTarget) {
      pulseRect(ctx, d.x, d.y, d.w, d.h, blink(t));
      return;
    }
    fill(ctx, d.x - 2, d.y - 2, d.w + 4, 1, INK);
    fill(ctx, d.x - 2, d.y + d.h + 1, d.w + 4, 1, INK);
    fill(ctx, d.x - 2, d.y - 2, 1, d.h + 4, INK);
    fill(ctx, d.x + d.w + 1, d.y - 2, 1, d.h + 4, INK);
    fill(ctx, d.x - 1, d.y - 1, d.w + 2, 1, PAL.paper);
    fill(ctx, d.x - 1, d.y + d.h, d.w + 2, 1, PAL.paper);
    fill(ctx, d.x - 1, d.y - 1, 1, d.h + 2, PAL.paper);
    fill(ctx, d.x + d.w, d.y - 1, 1, d.h + 2, PAL.paper);
  }

  /** The hint: a slow outline and a still arrow on the next thing to touch (Calm rule 1). */
  function drawGuide(ctx: Ctx, s: Readonly<CheckinState>, t: number): void {
    if (!showHint(s)) return;
    const next = nextTouch(s);
    if (!next) return;
    pulseRect(ctx, next.x, next.y - bounce(s, next), next.w, next.h, blink(t));
    const tg = target(s);
    const gp = tg ? centre(tg) : centre(next);
    arrowDown(ctx, Math.round(gp.x), Math.round(next.y - 5));
  }

  /** The ghost hand. On the very first item, before any touch, it shows both moves in turn:
   * slide the top thing off the pile, then drag the $50 to the desk. Otherwise, the next move. */
  function drawGhost(ctx: Ctx, s: Readonly<CheckinState>, t: number): void {
    // Only while playing: never under the tutorial or result card.
    if (!showDemo(s) || s.tick === 0 || timeLeftTicks(s) <= 0) return;
    const next = nextTouch(s);
    if (!next) return;
    const tg = target(s);
    const aside = (it: Item): { x: number; y: number } => ({ x: centre(it).x < 90 ? -6 : 186, y: centre(it).y - 18 });
    const legs: { it: Item; a: { x: number; y: number }; b: { x: number; y: number } }[] = [];
    const press = tg ? centre(tg) : centre(next);
    if (isCorrect(s, next)) legs.push({ it: next, a: press, b: centre(LAYOUT.desk) });
    else {
      legs.push({ it: next, a: press, b: aside(next) });
      if (tg && s.reqIdx === 0 && s.touches === 0) legs.push({ it: tg, a: centre(tg), b: centre(LAYOUT.desk) });
    }
    const period = 1.8;
    const leg = legs[Math.floor(t / period) % legs.length]!;
    const { a, b, it } = leg;
    const cyc = (t % period) / period;
    const f = cyc < 0.2 ? 0 : cyc > 0.8 ? 1 : (cyc - 0.2) / 0.6;
    const p = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    // a faint copy of the thing being moved, then the dotted path and the hand
    ctx.save();
    ctx.globalAlpha = 0.55;
    drawItem(ctx, it.kind, Math.round(p.x - it.w / 2), Math.round(p.y - it.h / 2), it.w, it.h, { faction: factionShirt });
    ctx.restore();
    const n = Math.max(2, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 5));
    for (let i = 0; i <= n; i++) {
      const q = { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n };
      fill(ctx, q.x - 1, q.y - 1, 3, 3, INK);
      fill(ctx, q.x, q.y, 1, 1, PAL.paper);
    }
    drawSprite(ctx, HAND, Math.round(p.x - 6), Math.round(p.y - 1 + (cyc < 0.2 || cyc > 0.8 ? 1 : 0)), { scale: 2 });
  }

  function drawFlying(ctx: Ctx, s: Readonly<CheckinState>): void {
    for (const it of s.items) {
      const age = s.tick - it.t;
      if (it.state === 'flung' && age < 36) {
        drawItem(ctx, it.kind, Math.round(it.x + it.vx * age), Math.round(it.y + it.vy * age - age * 2 + (age * age) / 14), it.w, it.h, { faction: factionShirt });
      }
      if (it.state === 'given' && s.phase === 'dig') {
        const pop = host.settings.reduceMotion ? 0 : [0, 4, 6, 4, 2, 0][Math.floor(age / 3)] ?? 0;
        drawItem(ctx, it.kind, it.x, it.y - pop, it.w, it.h, { faction: factionShirt });
      }
    }
  }

  /** Outro: the lanyard, then the key, then the towel, one at a time on the desk. */
  function drawOutro(ctx: Ctx, s: Readonly<CheckinState>): void {
    if (s.phase !== 'outro') return;
    const d = LAYOUT.desk;
    const i = outroIndex(s);
    const age = s.phaseTick - (i * OUTRO_TICKS) / 3;
    const drop = host.settings.reduceMotion ? 0 : Math.max(0, 8 - age);
    const w = 60;
    const h = 40;
    const x = Math.round(d.x + (d.w - w) / 2);
    const y = Math.round(d.y + (d.h - h) / 2 - drop);
    panel(ctx, { x, y, w, h }, PAL.path[3], { border: INK });
    drawItem(ctx, OUTRO_ITEMS[i]!, x + 10, y + 5, w - 20, h - 10);
  }

  function drawSpeech(ctx: Ctx, s: Readonly<CheckinState>): void {
    if (s.msgTicks <= 0 || !s.msg || s.phase !== 'dig') return;
    const head = toStage(volunteer.anchor);
    const w = textWidth(s.msg) + 10;
    const h = 15;
    const x = Math.max(2, Math.min(178 - w, Math.round(head.x - w / 2)));
    const y = Math.max(LAYOUT.banner.h + 2, Math.round(head.y - h - 5));
    const bg = s.msgTone === 'bad' ? PAL.ui.bad : s.msgTone === 'good' ? PAL.ui.good : PAL.paper;
    const fg = s.msgTone === 'info' ? INK : PAL.paper;
    panel(ctx, { x, y, w, h }, bg, { border: INK });
    // tail down to the volunteer
    const tx = Math.max(x + 4, Math.min(x + w - 6, Math.round(head.x)));
    fill(ctx, tx - 2, y + h - 1, 5, 2, INK);
    fill(ctx, tx - 1, y + h + 1, 3, 2, INK);
    fill(ctx, tx - 1, y + h - 1, 3, 1, bg);
    fill(ctx, tx, y + h, 1, 2, bg);
    drawText(ctx, s.msg, x + 5, y + 4, fg);
  }

  // ---------------------------------------------------------------- animation of the people

  function animate(s: Readonly<CheckinState>, t: number): void {
    const since = s.tick - s.react.tick;
    const fresh = since < 50;
    volunteer.pose = fresh && s.react.kind === 'good' ? 'cheer' : s.phase !== 'dig' ? 'wave' : 'idle';
    setMouth(fresh && s.react.kind === 'bad' ? 'flat' : fresh && s.react.kind === 'joke' ? 'o' : 'smile');
    volunteer.update(t, 0);
    if (fresh && s.react.kind === 'bad' && !host.settings.reduceMotion) volunteer.head.rotation.y = Math.sin(since * 0.5) * 0.45;
    me.pose = s.phase !== 'dig' ? 'cheer' : 'idle';
    me.update(t, 0);
    // The queue just waits (Calm: crowds stay still).
    queue.forEach((c, i) => {
      c.pose = i === 1 ? 'notepad' : 'idle';
      c.update(t + i, 0);
    });
    for (const g of trees) g.update(t);
  }

  function drawWorldTags(t: number): void {
    const ctx = host.ctx;
    const f = host.frame();
    const items: TagItem[] = [];
    if (me.tag) items.push({ anchor: me.anchor, tag: me.tag });
    if (!items.length) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawTags({ ctx, W: f.ui.W, H: f.ui.H } as unknown as PixelLayer, camera, items, t, me.anchor);
    ctx.restore();
  }

  return {
    input(e) {
      if (e.type === 'down') return { t: 'down', x: e.x, y: e.y };
      if (e.type === 'move') return { t: 'move', x: e.x, y: e.y };
      if (e.type === 'up') return { t: 'up', x: e.x, y: e.y };
      return null;
    },
    render(s, _alpha, t) {
      placeCamera();
      syncDeskProps(s);
      animate(s, t);
      host.gl().render(scene, camera);
      drawWorldTags(t);
      const ctx = host.ctx;
      const held = s.held >= 0 ? s.items.find((i) => i.id === s.held) : undefined;
      drawDeskZone(ctx, t, !!held && isCorrect(s, held));
      drawBag(ctx);
      const bag = s.items.filter((i) => i.state === 'ready').sort((a, b) => a.z - b.z);
      for (const it of bag) drawBagItem(ctx, s, it);
      drawGuide(ctx, s, t);
      drawFlying(ctx, s);
      drawOutro(ctx, s);
      if (held) drawBagItem(ctx, s, held);
      drawGhost(ctx, s, t);
      drawSpeech(ctx, s);
      drawBanner(ctx, s);
    },
    fx(name, data) {
      const d = { x: LAYOUT.desk.x + LAYOUT.desk.w - 24, y: LAYOUT.desk.y + LAYOUT.desk.h + 6 };
      if (name === 'good' && typeof data?.points === 'number') {
        host.kit.popup(d.x, d.y, `+${data.points}`, 'good');
        host.kit.haptic('medium');
      } else if (name === 'bad') {
        // No shake (Calm): the volunteer's words and the wiggle say it.
        const pen = Number(data?.penalty ?? 0);
        if (pen > 0) host.kit.popup(d.x, d.y, `-${pen}s`, 'bad');
      } else if (name === 'gavel' && data?.joke) {
        host.kit.popup(d.x, d.y, '-$10', 'bad');
      }
    },
    dispose() {
      for (const p of people) p.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      canopyTex.dispose();
    },
  };
}

