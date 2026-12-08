/**
 * M5 Check-in view: 2D pixel art on the stage (STAGE_W x STAGE_H) using only kit painters and
 * palette colours. Reads state; never mutates it. Rebuildable at any time from state.
 */
import { STEP_HZ } from '../../sim/minigame';
import {
  INK, PAL, TINY, chip, delegateSprite, dottedPath, drawSprite, drawText, fill, line, panel, sprite, textWidth, wrapText,
  type Ctx, type MinigameView, type Rect, type ViewHost,
} from '../../view/kit';
import { LAYOUT, WAIT_SECONDS, shadeRect, timeLeftTicks, type BagItem, type CheckinInput, type CheckinState } from './sim';

const NOTE_COLOURS: Record<string, { fill: string; dark: string; label: string }> = {
  n50: { fill: PAL.flyer[1], dark: PAL.marker[0], label: '50' },
  n20: { fill: PAL.flyer[0], dark: PAL.ui.badDark, label: '20' },
  n5: { fill: PAL.flyer[3], dark: PAL.media[0], label: '5' },
  fake50: { fill: PAL.flyer[4], dark: PAL.grassroots[0], label: '50' },
  corner: { fill: PAL.flyer[1], dark: PAL.marker[0], label: '5' },
};

function banknote(ctx: Ctx, it: Rect & { kind: string }, rejected: boolean): void {
  const c = NOTE_COLOURS[it.kind] ?? (NOTE_COLOURS.n50 as { fill: string; dark: string; label: string });
  const { x, y, w, h } = it;
  if (it.kind === 'corner') {
    // a folded corner of something: a triangle-ish scrap
    for (let r = 0; r < h; r++) fill(ctx, x, y + r, Math.max(2, w - r), 1, rejected ? PAL.metal[2] : c.fill);
    fill(ctx, x, y, w, 1, INK);
    fill(ctx, x, y, 1, h, INK);
    for (let r = 0; r < h; r++) fill(ctx, x + Math.max(2, w - r), y + r, 1, 1, INK);
    drawText(ctx, c.label, x + 3, y + 3, rejected ? PAL.metal[0] : c.dark, { font: TINY });
    return;
  }
  panel(ctx, { x, y, w, h }, rejected ? PAL.metal[2] : c.fill, { border: rejected ? PAL.metal[0] : c.dark });
  fill(ctx, x + 2, y + 2, w - 4, 1, rejected ? PAL.metal[1] : c.dark);
  fill(ctx, x + 2, y + h - 3, w - 4, 1, rejected ? PAL.metal[1] : c.dark);
  // stylised: colour, size, numeral, a plain oval window. No portraits, no real designs.
  fill(ctx, x + Math.floor(w / 2) - 5, y + 5, 10, h - 10, rejected ? PAL.metal[1] : PAL.paper);
  drawText(ctx, c.label, x + 3, y + 5, rejected ? PAL.metal[0] : INK, { font: TINY });
  drawText(ctx, c.label, x + w - 3 - textWidth(c.label, TINY), y + h - 10, rejected ? PAL.metal[0] : INK, { font: TINY });
  if (it.kind === 'fake50') drawText(ctx, 'PLAY', x + Math.floor(w / 2) - 7, y + 7, PAL.grassroots[0], { font: TINY });
  if (rejected) {
    line(ctx, x + 2, y + 2, x + w - 3, y + h - 3, PAL.ui.bad);
    line(ctx, x + w - 3, y + 2, x + 2, y + h - 3, PAL.ui.bad);
  }
}

function clutter(ctx: Ctx, it: BagItem, factionShirt: string): void {
  const { x, y, w, h } = it;
  switch (it.kind) {
    case 'charger':
      panel(ctx, { x, y, w, h }, PAL.metal[2], { hi: PAL.paper, lo: PAL.metal[0] });
      fill(ctx, x + 4, y + 4, 8, 6, PAL.metal[0]);
      line(ctx, x + w - 2, y + h - 6, x + w + 6, y + h + 4, INK);
      break;
    case 'snacks':
      panel(ctx, { x, y, w, h }, PAL.flyer[0], { hi: PAL.flyer[1], lo: PAL.ui.badDark });
      fill(ctx, x + 1, y + 1, w - 2, 4, PAL.flyer[1]);
      break;
    case 'policy':
      panel(ctx, { x, y, w, h }, PAL.paper, { lo: PAL.path[0] });
      for (let ly = y + 16; ly < y + h - 4; ly += 4) fill(ctx, x + 5, ly, w - 10 - ((ly * 7) % 9), 1, PAL.metal[1]);
      fill(ctx, x + w - 8, y, 3, 10, PAL.flyer[0]); // bookmark on page 2
      drawText(ctx, '523 PP', x + w - 4 - textWidth('523 PP', TINY), y + h - 8, PAL.metal[0], { font: TINY });
      break;
    case 'socks':
      panel(ctx, { x, y, w, h }, PAL.paper);
      for (let sy = y + 3; sy < y + h - 2; sy += 6) fill(ctx, x + 1, sy, w - 2, 3, PAL.flyer[2]);
      break;
    default:
      panel(ctx, { x, y, w, h }, factionShirt, { hi: PAL.paper });
  }
  // label strip, always readable (ink on paper)
  const lw = Math.min(w - 4, textWidth(it.label, TINY) + 4);
  fill(ctx, x + 2, y + 3, lw, 7, PAL.paper);
  drawText(ctx, it.label, x + 4, y + 4, INK, { font: TINY });
}

/** Stepped blinking highlight around the current target (marker = brightest colour). */
function target(ctx: Ctx, r: Rect, t: number): void {
  if (Math.floor(t * 4) % 2) return;
  const c = PAL.marker[2];
  fill(ctx, r.x - 2, r.y - 2, r.w + 4, 1, c);
  fill(ctx, r.x - 2, r.y + r.h + 1, r.w + 4, 1, c);
  fill(ctx, r.x - 2, r.y - 2, 1, r.h + 4, c);
  fill(ctx, r.x + r.w + 1, r.y - 2, 1, r.h + 4, c);
}

const CUP = sprite(['.oooooo.', 'oyyyyyyo', 'oyywyyyo', 'oyyyyyyo', '.oyyyyo.', '.oyyyyo.', '..oooo..'], { o: INK, y: PAL.marker[0], w: PAL.paper });
const KEY = sprite(['.ooo......', 'oyyyooooo.', 'oy.yyyyyyo', 'oyyyoo.o.o', '.ooo......'], { o: INK, y: PAL.marker[1] });
const SUN = sprite(['..y..y..', '...yy...', 'y.yyyy.y', '.yyyyyy.', '.yyyyyy.', 'y.yyyy.y', '...yy...', '..y..y..'], { y: PAL.marker[1] });

export function createCheckinView(host: ViewHost): MinigameView<CheckinState, CheckinInput> {
  const me = delegateSprite(host.faction, host.look, { lanyard: true });
  const ahead = [delegateSprite('unity', { skin: 2, hair: 0 }), delegateSprite('salt', { skin: 3, hair: 0 }), delegateSprite('left', { skin: 0, hair: 2 })];
  const volunteer = delegateSprite('secretariat', { skin: 1, hair: 3 }, { arms: 'up' });
  const shirt = PAL.paper;

  function caption(ctx: Ctx, s: CheckinState): void {
    if (s.msgTicks <= 0 || !s.msg) return;
    const lines = wrapText(s.msg, 160);
    const h = lines.length * 10 + 6;
    const y = 288 - h - 2;
    panel(ctx, { x: 4, y, w: 172, h }, PAL.ui.chip, { hi: PAL.ui.chipHi });
    lines.forEach((l, i) => drawText(ctx, l, 9, y + 4 + i * 10, PAL.paper));
  }

  function drawWait(ctx: Ctx, s: CheckinState, t: number): void {
    const k = Math.min(1, s.phaseTick / (WAIT_SECONDS * STEP_HZ));
    fill(ctx, -200, -200, 580, 330, PAL.sky);
    drawSprite(ctx, SUN, Math.round(150 - 120 * k), 18 + Math.round(Math.abs(k - 0.5) * 20), { scale: 2 });
    // hills of gum bush, car park and grass
    fill(ctx, -200, 112, 580, 20, PAL.leafDark[1]);
    for (let x = -10; x < 190; x += 14) fill(ctx, x, 104 + ((x * 7) % 6), 12, 10, PAL.leafDark[2]);
    fill(ctx, -200, 130, 580, 70, PAL.asphalt[1]);
    for (let x = 6; x < 180; x += 28) fill(ctx, x, 150, 14, 1, PAL.paper);
    fill(ctx, -200, 200, 580, 300, PAL.grass[2]);
    // check-in tent and table
    fill(ctx, 112, 120, 64, 6, PAL.flyer[2]);
    for (let x = 112; x < 176; x += 8) fill(ctx, x, 126, 4, 3, PAL.flyer[2]);
    fill(ctx, 114, 126, 2, 46, PAL.metal[0]);
    fill(ctx, 172, 126, 2, 46, PAL.metal[0]);
    drawSprite(ctx, volunteer, 138, 140);
    panel(ctx, { x: 120, y: 158, w: 50, h: 12 }, PAL.wood[2], { hi: PAL.wood[3] });
    drawText(ctx, 'CHECK-IN', 122, 121, PAL.paper, { font: TINY });
    // queue walkway, the shade, the queue
    fill(ctx, -200, LAYOUT.queueY - 12, 580, 26, PAL.path[2]);
    for (let x = -4; x < 184; x += 8) fill(ctx, x, LAYOUT.queueY - 12, 1, 26, PAL.path[0]);
    const sh = shadeRect(s);
    fill(ctx, sh.x, sh.y - 2, sh.w, sh.h + 4, PAL.ui.shade);
    ahead.forEach((spr, i) => drawSprite(ctx, spr, 168 - i * 16 - 7, LAYOUT.queueY - 22));
    const px = Math.round(s.playerX - 7);
    drawSprite(ctx, me, px, LAYOUT.queueY - 20);
    const inShade = s.playerX >= sh.x && s.playerX <= sh.x + sh.w;
    if (!inShade && Math.floor(t * 4) % 2 === 0) {
      // heat shimmer: stepped wavy pixels above the head
      for (let i = 0; i < 3; i++) fill(ctx, px + 3 + i * 4, LAYOUT.queueY - 26 - (i % 2), 1, 3, PAL.ui.bad);
    }
    // the clock: hours skip by
    const mins = Math.floor(k * 240);
    const hh = 9 + Math.floor(mins / 60);
    const label = `${hh > 12 ? hh - 12 : hh}:${String(mins % 60 - (mins % 15)).padStart(2, '0')}${hh >= 12 ? 'pm' : 'am'}`;
    chip(ctx, 4, 4, label, { dot: PAL.marker[1] });
    if (s.ojState === 'offered') {
      const o = LAYOUT.oj;
      target(ctx, o, t);
      drawSprite(ctx, CUP, o.x, o.y + 4, { scale: 2 });
      panel(ctx, { x: o.x - 28, y: o.y - 14, w: 44, h: 12 }, PAL.paper);
      drawText(ctx, 'Warm OJ?', o.x - 25, o.y - 12, INK);
    }
    if (s.ojState === 'drunk') drawSprite(ctx, CUP, px + 12, LAYOUT.queueY - 12);
  }

  function drawBag(ctx: Ctx, s: CheckinState, t: number): void {
    fill(ctx, -200, -200, 580, 700, PAL.wood[1]);
    const b = LAYOUT.bag;
    panel(ctx, { x: b.x - 4, y: b.y - 10, w: b.w + 8, h: b.h + 14 }, PAL.concrete[1], { hi: PAL.concrete[3], lo: PAL.concrete[0] });
    fill(ctx, b.x, b.y, b.w, b.h, PAL.mud[1]); // the bag's dark inside
    fill(ctx, b.x + 30, b.y - 30, 4, 22, PAL.concrete[1]);
    fill(ctx, b.x + b.w - 34, b.y - 30, 4, 22, PAL.concrete[1]);
    fill(ctx, b.x + 30, b.y - 30, b.w - 60, 3, PAL.concrete[1]);
    drawText(ctx, 'YOUR BAG', 6, 4, PAL.paper, { outline: INK });
    const items = s.items.filter((i) => !i.taken).sort((a, c) => a.z - c.z);
    for (const it of items) {
      if (it.kind === 'n50' || it.kind === 'n20' || it.kind === 'n5' || it.kind === 'fake50' || it.kind === 'corner') banknote(ctx, it, it.rejected);
      else clutter(ctx, it, shirt);
    }
    if (s.twenties > 0) {
      for (let i = 0; i < s.twenties; i++) banknote(ctx, { x: 120 + i * 6, y: 4 + i * 2, w: 40, h: 20, kind: 'n20' }, false);
    }
    if (s.grabbed >= 0) {
      const g = s.items[s.grabbed];
      if (g) target(ctx, g, t + 0.25);
    }
  }

  function drawHandover(ctx: Ctx, s: CheckinState, t: number): void {
    fill(ctx, -200, -200, 580, 700, PAL.grass[1]);
    // the desk
    fill(ctx, -200, 18, 580, 46, PAL.wood[2]);
    fill(ctx, -200, 18, 580, 2, PAL.wood[3]);
    fill(ctx, -200, 62, 580, 2, PAL.wood[0]);
    drawSprite(ctx, volunteer, 30, -4, { scale: 2 });
    const tray = LAYOUT.tray;
    panel(ctx, tray, PAL.metal[1], { hi: PAL.metal[2], lo: PAL.metal[0] });
    drawText(ctx, 'TRAY', tray.x + 4, tray.y + 3, INK, { font: TINY });
    // lanyard sleeve
    const sl = LAYOUT.sleeve;
    fill(ctx, sl.x + 12, sl.y - 18, 3, 18, PAL.you[1]);
    fill(ctx, sl.x + sl.w - 15, sl.y - 18, 3, 18, PAL.you[1]);
    panel(ctx, sl, s.sealed ? PAL.water[3] : PAL.path[3], { border: PAL.water[1] });
    fill(ctx, sl.x + 2, sl.y + 2, sl.w - 4, 2, PAL.paper);
    if (!s.sealed) drawText(ctx, 'ID HERE', sl.x + 10, sl.y + 18, PAL.water[1], { font: TINY });
    const card = s.sealed ? { x: sl.x + 9, y: sl.y + 8, w: 42, h: 28 } : s.idCard;
    panel(ctx, card, PAL.paper, { border: INK });
    fill(ctx, card.x + 3, card.y + 4, 12, 14, PAL.flyer[2]);
    fill(ctx, card.x + 18, card.y + 6, 20, 1, PAL.metal[0]);
    fill(ctx, card.x + 18, card.y + 10, 16, 1, PAL.metal[0]);
    drawText(ctx, 'ID', card.x + 20, card.y + 15, INK, { font: TINY });
    if (s.sealed) {
      fill(ctx, sl.x, sl.y + sl.h - 6, sl.w, 2, PAL.ui.good);
      drawText(ctx, 'SEALED', sl.x + sl.w + 4, sl.y + 18, PAL.ui.goodDark, { font: TINY });
    }
    if (s.step === 'sleeve') target(ctx, s.idCard, t);
    // the cash
    if (!s.cashHanded) {
      const kind = s.paid === '3x20' ? 'n20' : 'n50';
      if (s.sealed) {
        if (kind === 'n20') for (let i = 2; i > 0; i--) banknote(ctx, { ...s.cash, x: s.cash.x + i * 3, y: s.cash.y - i * 2, kind }, false);
        banknote(ctx, { ...s.cash, kind }, false);
        if (s.step === 'cash') {
          target(ctx, s.cash, t);
          target(ctx, tray, t + 0.25);
        }
      }
    } else {
      banknote(ctx, { x: tray.x + 16, y: tray.y + 6, w: 40, h: 20, kind: s.paid === '3x20' ? 'n20' : 'n50' }, false);
    }
    // the Code of Conduct
    const sh = LAYOUT.sheet;
    panel(ctx, sh, PAL.paper, { lo: PAL.path[1], shadow: true });
    drawText(ctx, 'CODE OF CONDUCT', sh.x + 8, sh.y + 6, INK);
    for (let i = 0; i < 6; i++) fill(ctx, sh.x + 8, sh.y + 20 + i * 6, sh.w - 16 - ((i * 13) % 30), 1, PAL.metal[1]);
    drawText(ctx, 'SIGN HERE', sh.x + 8, sh.y + 58, PAL.metal[0], { font: TINY });
    const path = s.signPath;
    if (s.step === 'sign' || s.signed) {
      dottedPath(ctx, path, PAL.unity[1], 3);
      const p0 = path[0];
      if (p0 && s.step === 'sign' && !s.signed) {
        drawText(ctx, 'x', p0.x - 8, p0.y - 4, PAL.ui.bad);
        target(ctx, { x: p0.x - 3, y: p0.y - 3, w: 6, h: 6 }, t);
      }
    }
    for (let i = 1; i < s.stroke.length; i++) {
      const a = s.stroke[i - 1];
      const b = s.stroke[i];
      if (a && b) line(ctx, a.x, a.y, b.x, b.y, INK);
    }
    if (s.phase === 'outro') {
      drawSprite(ctx, KEY, tray.x + 6, tray.y + 8, { scale: 2 });
      panel(ctx, { x: tray.x + 32, y: tray.y + 4, w: 30, h: 22 }, PAL.paper, { border: PAL.flyer[2] });
      for (let y = tray.y + 8; y < tray.y + 24; y += 4) fill(ctx, tray.x + 33, y, 28, 1, PAL.flyer[2]);
      chip(ctx, 50, 118, 'Key AND towel', { fill: PAL.ui.good, hi: PAL.flyer[4] });
    }
  }

  return {
    input(e) {
      if (e.type === 'down') return { t: 'down', x: e.x, y: e.y };
      if (e.type === 'move') return { t: 'move', x: e.x, y: e.y };
      if (e.type === 'up') return { t: 'up', x: e.x, y: e.y };
      return null;
    },
    render(s, _alpha, t) {
      const ctx = host.ctx;
      if (s.phase === 'wait') drawWait(ctx, s, t);
      else if (s.phase === 'bag') drawBag(ctx, s, t);
      else drawHandover(ctx, s, t);
      caption(ctx, s);
      if (timeLeftTicks(s) < 10 * STEP_HZ && s.phase !== 'done' && Math.floor(t * 2) % 2 === 0) {
        drawText(ctx, 'HURRY', 140, 4, PAL.ui.bad, { outline: INK });
      }
    },
    fx(name, data, s) {
      if (name === 'bad' && data?.penalty) {
        host.kit.popup(s.ptr.x, s.ptr.y, `-${data.penalty}s`, 'bad');
        host.kit.shake(1);
      } else if (name === 'good') host.kit.popup(s.ptr.x, s.ptr.y, '✓', 'good');
    },
    dispose() {
      /* 2D only: nothing to free */
    },
  };
}
