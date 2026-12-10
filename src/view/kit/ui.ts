/**
 * The shared UI kit (D1): everything is painted on the UI-grid PixelLayer in the house pixel
 * style; each interactive element is backed by a transparent DOM <button data-ui> at the same
 * place, for hit-testing, keyboard and VoiceOver. Minigames never restyle these widgets.
 *
 * Components (all promise based): tutorialCard, countdown, resultCard, pauseSheet, settingsSheet,
 * infoCard, plus toast() and the HUD (timer, score, meter, status, pause button).
 */
import { INK, PAL } from '../render/palette';
import { BODY, LINE_H, drawText, textFits, textWidth, wrapText, fitText } from '../render/font';
import type { PixelLayer } from '../render/layer';
import { getFrame, type Frame } from '../frame';
import type { HudState, MinigameMeta, MinigameResult } from '../../sim/minigame';
import { GRADE_LABELS, type Grade } from '../../sim/minigame';
import type { Settings } from '../../sim/save';
import { button, card, centredText, chip, fill, meter, panel, type ButtonVariant, type Ctx, type Rect } from './draw';
import { play } from '../../audio/index';
import { haptic } from './haptics';

export interface HitSpec {
  id: string;
  rect: Rect;
  label: string;
  variant?: ButtonVariant;
  /** Draw as a toggle row (label left, ON/OFF right). */
  toggle?: boolean;
  on?: boolean;
  onPress: () => void;
  /** Card buttons: only a press the guard accepted (see PressGuard) may fire onPress. */
  guard?: PressGuard;
  /** Not painted (the caller draws the face itself); still a real button for touch and VoiceOver. */
  unpainted?: boolean;
}

/**
 * Press guard for card buttons (play-test: a press meant for the game landed on Replay the
 * instant the result card appeared). A button fires only for a press that BEGAN on it after the
 * card had been fully shown for `delay` seconds AND after every finger had been lifted at least
 * once since the card appeared, so a finger held or mid-gesture from play can never activate it.
 * Pure (times in seconds, finger counts passed in) so it is unit-tested directly.
 */
export class PressGuard {
  private shownAt = -1;
  private lifted = false;
  constructor(readonly delay: number) {}
  /** The card is fully on screen at `now` with `fingersDown` pointers currently down. */
  show(now: number, fingersDown: number): void {
    if (this.shownAt >= 0) return;
    this.shownAt = now;
    this.lifted = fingersDown === 0;
  }
  get shown(): boolean {
    return this.shownAt >= 0;
  }
  /** Any pointer went up or was cancelled anywhere; `fingersDown` is the count left down. */
  lift(fingersDown: number): void {
    if (this.shownAt >= 0 && fingersDown === 0) this.lifted = true;
  }
  /** A press began on a guarded button at `now`: may it fire when released? */
  accepts(now: number): boolean {
    return this.shownAt >= 0 && this.lifted && now - this.shownAt >= this.delay;
  }
}

/**
 * Pointer presses on hit buttons (pure, unit-tested): a button fires when the pointer that began
 * a press on it is released inside it, and only if its guard accepted the press when it began.
 * A press that began elsewhere, slid off, was cancelled or began too early never fires.
 */
export class ButtonPresses {
  private active = new Map<string, { pointer: number; armed: boolean }>();
  /** A pointer went down on button `id`; false if another pointer already holds it. */
  down(id: string, pointer: number, armed: boolean): boolean {
    if (this.active.has(id)) return false;
    this.active.set(id, { pointer, armed });
    return true;
  }
  /** The pointer went up (inside the button or not): should the button fire? */
  up(id: string, pointer: number, inside: boolean): boolean {
    const p = this.active.get(id);
    if (!p || p.pointer !== pointer) return false;
    this.active.delete(id);
    return p.armed && inside;
  }
  /** The press was cancelled (or the button went away: no pointer given). */
  cancel(id: string, pointer?: number): void {
    const p = this.active.get(id);
    if (p && (pointer === undefined || p.pointer === pointer)) this.active.delete(id);
  }
}

export interface Overlay {
  /** Blocks game input and dims the scene. */
  modal: boolean;
  draw(ctx: Ctx, t: number, f: Frame): void;
  hits(f: Frame): HitSpec[];
}

interface Toast {
  text: string;
  tone: 'info' | 'good' | 'bad';
  until: number;
}

/** Grades from worst to best; stars = rank (lapsed 0 .. unanimous 3), so every game gets them. */
const GRADE_ORDER: readonly Grade[] = ['lapsed', 'amended', 'carried', 'unanimous'];
const starsFor = (g: Grade): number => Math.max(0, GRADE_ORDER.indexOf(g));
/** Stamp colour by stars only (a game's custom gradeLabel never changes it): 3 green, 0 muted red. */
const stampColour = (stars: number): string => (stars >= 3 ? PAL.ui.good : stars <= 0 ? PAL.ui.badDark : PAL.metal[0]);

/** The result card's pass/fail mark: from stars only (0 stars = ✗), whatever the grade label says. */
export function resultMark(grade: Grade): '✓ ' | '✗ ' {
  return starsFor(grade) > 0 ? '✓ ' : '✗ ';
}

/** "New best!" only for a starred round that scored (a failed round is never celebrated). */
export function showNewBest(grade: Grade, score: number, newBest: boolean): boolean {
  return newBest && score > 0 && starsFor(grade) > 0;
}

/**
 * The plain-words meta rows under the stats: the conference points this round added, and the
 * room deposit only when this round changed it (e.g. "Room deposit $40 (-$10)").
 */
export function metaRows(numbers: number, deposit?: number, depositBefore?: number): { text: string; tone: 'good' | 'bad' }[] {
  const rows: { text: string; tone: 'good' | 'bad' }[] = [{ text: `Conference points +${numbers}`, tone: 'good' }];
  if (deposit !== undefined && depositBefore !== undefined && deposit !== depositBefore) {
    const d = deposit - depositBefore;
    rows.push({ text: `Room deposit $${deposit} (${d < 0 ? '-' : '+'}$${Math.abs(d)})`, tone: d < 0 ? 'bad' : 'good' });
  }
  return rows;
}

/** 9x9 pixel star (drawn with fills, not a font glyph). */
const STAR = ['....#....', '...###...', '...###...', '#########', '.#######.', '..#####..', '..##.##..', '.##...##.', '.#.....#.'];
const STAR_W = 9;
const STAR_GAP = 3;

/** A row of three stars, `n` filled (gold, ink outline) and the rest hollow (grey outline). */
function drawStars(ctx: Ctx, x: number, y: number, n: number): void {
  for (let k = 0; k < 3; k++) {
    const ox = x + k * (STAR_W + STAR_GAP);
    const on = k < n;
    const edge = on ? INK : PAL.metal[1];
    const body = on ? PAL.marker[1] : PAL.ui.paperDim;
    const at = (r: number, c: number): boolean => r >= 0 && r < 9 && c >= 0 && c < 9 && STAR[r][c] === '#';
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (!at(r, c)) continue;
        const rim = !at(r - 1, c) || !at(r + 1, c) || !at(r, c - 1) || !at(r, c + 1);
        fill(ctx, ox + c, y + r, 1, 1, rim ? edge : body);
      }
    }
  }
}

/** Line pitch of a two-line 2x intro title: 14 px glyphs + 5 px of leading. */
const TITLE_LEAD = 19;

const CONTROL_WORDS: Record<string, string> = {
  tap: 'TAP', drag: 'DRAG', trace: 'TRACE', hold: 'HOLD', swipe: 'SWIPE', pinch: 'PINCH', stick: 'STICK', mash: 'MASH',
};

export class Ui {
  private overlays: Overlay[] = [];
  private toasts: Toast[] = [];
  private buttons = new Map<string, HTMLButtonElement>();
  private pressed = new Set<string>();
  private blocker: HTMLDivElement;
  private now = 0;
  /** Pointers currently down anywhere on the page, and the card guards waiting on them. */
  private fingers = new Set<number>();
  private guards = new Set<PressGuard>();
  /** Per button: the pointer press in progress (and whether its guard accepted it). */
  private presses = new ButtonPresses();
  /** Per button: when its last pointer press ended (performance.now ms), to skip its click. */
  private pointerEnded = new Map<string, number>();
  private specs = new Map<string, HitSpec>();
  private onDownAny = (e: PointerEvent): void => {
    this.fingers.add(e.pointerId);
  };
  private onUpAny = (e: PointerEvent): void => {
    this.fingers.delete(e.pointerId);
    for (const g of this.guards) g.lift(this.fingers.size);
  };
  reduceMotion = false;
  leftHand = false;

  constructor(
    readonly layer: PixelLayer,
    private hitRoot: HTMLElement,
  ) {
    this.blocker = document.createElement('div');
    this.blocker.dataset.ui = 'blocker';
    this.blocker.style.cssText = 'position:absolute;inset:0;display:none;touch-action:none';
    hitRoot.appendChild(this.blocker);
    window.addEventListener('pointerdown', this.onDownAny, true);
    window.addEventListener('pointerup', this.onUpAny, true);
    window.addEventListener('pointercancel', this.onUpAny, true);
  }

  /** A card guard: mark it shown (fully drawn, after any slide-in) from its draw() each frame. */
  private makeGuard(delay: number): { guard: PressGuard; shownIfAfter: (readyAt: number) => void; drop: () => void } {
    const guard = new PressGuard(delay);
    this.guards.add(guard);
    return {
      guard,
      shownIfAfter: (readyAt) => {
        if (!guard.shown && this.now >= readyAt) guard.show(performance.now() / 1000, this.fingers.size);
      },
      drop: () => this.guards.delete(guard),
    };
  }

  get modalOpen(): boolean {
    return this.overlays.some((o) => o.modal);
  }

  push(o: Overlay): void {
    this.overlays.push(o);
  }

  remove(o: Overlay): void {
    this.overlays = this.overlays.filter((x) => x !== o);
  }

  clearOverlays(): void {
    this.overlays = [];
    this.guards.clear();
  }

  /** Non-modal message under the HUD for ~2 s. */
  toast(text: string, tone: Toast['tone'] = 'info', seconds = 2.2): void {
    this.toasts = this.toasts.filter((t) => t.until > this.now).slice(-1);
    this.toasts.push({ text, tone, until: this.now + seconds });
  }

  /** Paint overlays and toasts and sync hit buttons. Call after the scene/HUD is drawn. */
  render(t: number): void {
    this.now = t;
    const f = getFrame();
    const ctx = this.layer.ctx;
    const hits: HitSpec[] = [];
    for (const o of this.overlays) {
      if (o.modal) {
        ctx.fillStyle = 'rgba(23,18,14,0.55)';
        ctx.fillRect(0, 0, this.layer.W, this.layer.H);
      }
      o.draw(ctx, t, f);
      const hs = o.hits(f);
      for (const h of hs) this.paintHit(ctx, h);
      hits.push(...hs);
    }
    this.drawToasts(ctx, f);
    this.sync(hits, f);
  }

  /** Extra hit specs not owned by an overlay (e.g. the HUD pause button). */
  private extra: HitSpec[] = [];
  setExtraHits(h: HitSpec[]): void {
    this.extra = h;
  }

  paintHit(ctx: Ctx, h: HitSpec): void {
    if (h.unpainted) return;
    if (h.toggle) {
      const r = h.rect;
      panel(ctx, r, PAL.path[2], { hi: PAL.path[3], lo: PAL.path[0] });
      drawText(ctx, h.label, r.x + 6, r.y + Math.floor((r.h - 7) / 2), INK);
      const pill = { x: r.x + r.w - 34, y: r.y + 4, w: 28, h: r.h - 8 };
      panel(ctx, pill, h.on ? PAL.ui.good : PAL.metal[1]);
      centredText(ctx, h.on ? 'ON' : 'OFF', pill.x + pill.w / 2, pill.y + Math.floor((pill.h - 7) / 2), h.on ? PAL.paper : INK);
    } else button(ctx, h.rect, h.label, h.variant ?? 'primary', this.pressed.has(h.id));
  }

  /** Where toasts start below the safe-area top (a scene with taller HUD chips can push them down). */
  toastTop = 26;

  private drawToasts(ctx: Ctx, f: Frame): void {
    this.toasts = this.toasts.filter((x) => x.until > this.now);
    let y = f.uiSafe.y + this.toastTop;
    for (const tt of this.toasts) {
      const lines = wrapText(tt.text, Math.min(f.uiSafe.w - 12, 170));
      const w = Math.max(...lines.map((l) => textWidth(l))) + 10;
      const h = lines.length * LINE_H + 6;
      const x = Math.floor(f.uiSafe.x + (f.uiSafe.w - w) / 2);
      const fillC = tt.tone === 'good' ? PAL.ui.good : tt.tone === 'bad' ? PAL.ui.bad : PAL.ui.chip;
      panel(ctx, { x, y, w, h }, fillC, { hi: tt.tone === 'info' ? PAL.ui.chipHi : undefined, shadow: true });
      lines.forEach((l, i) => drawText(ctx, l, x + 5, y + 4 + i * LINE_H, PAL.paper));
      y += h + 3;
    }
  }

  private sync(hits: HitSpec[], f: Frame): void {
    const all = [...hits, ...this.extra];
    const seen = new Set<string>();
    const k = f.ui.css;
    for (const h of all) {
      seen.add(h.id);
      let b = this.buttons.get(h.id);
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.dataset.ui = h.id;
        b.className = 'nc-hit';
        const id = h.id;
        const el = b;
        // Buttons fire on pointer-up inside the button for a press that began on it (not on the
        // synthetic click: play-test, Chromium dropped the click of a tap right after a quick drag).
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          const g = this.specs.get(id)?.guard;
          const ok = !g || g.accepts(performance.now() / 1000);
          if (!this.presses.down(id, e.pointerId, ok)) return;
          try {
            el.setPointerCapture(e.pointerId);
          } catch {
            /* capture is a nicety: touch pointers are implicitly captured anyway */
          }
          if (!ok) return;
          this.pressed.add(id);
          play('tap');
          haptic('light');
        });
        b.addEventListener('pointerup', (e) => {
          const r = el.getBoundingClientRect();
          const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
          const fire = this.presses.up(id, e.pointerId, inside);
          this.pressed.delete(id);
          this.pointerEnded.set(id, performance.now());
          if (fire) this.specs.get(id)?.onPress();
        });
        b.addEventListener('pointercancel', (e) => {
          this.presses.cancel(id, e.pointerId);
          this.pressed.delete(id);
        });
        b.addEventListener('lostpointercapture', (e) => {
          this.presses.cancel(id, e.pointerId);
          this.pressed.delete(id);
        });
        // keyboard / VoiceOver activation: a click with no pointer press of ours just before it.
        // A click that follows a pointer press was already handled (or refused) on pointer-up.
        b.addEventListener('click', (e) => {
          e.preventDefault();
          const ended = this.pointerEnded.get(id);
          if (ended !== undefined && performance.now() - ended < 1000) return;
          const spec = this.specs.get(id);
          if (!spec) return;
          if (spec.guard && !spec.guard.accepts(performance.now() / 1000)) return;
          spec.onPress();
        });
        this.hitRoot.appendChild(b);
        this.buttons.set(h.id, b);
      }
      this.specs.set(h.id, h);
      // Runs every frame: touch the DOM only on change (attribute and style writes invalidate
      // style, which on iOS can cost a style recalc every frame even for the same value).
      const aria = h.toggle ? `${h.label}: ${h.on ? 'on' : 'off'}` : h.label;
      const geo = `${h.rect.x * k},${h.rect.y * k},${h.rect.w * k},${h.rect.h * k}`;
      const was = this.domState.get(b);
      if (!was || was.aria !== aria) b.setAttribute('aria-label', aria);
      if (!was || was.geo !== geo) {
        const st = b.style;
        st.left = `${h.rect.x * k}px`;
        st.top = `${h.rect.y * k}px`;
        st.width = `${h.rect.w * k}px`;
        st.height = `${h.rect.h * k}px`;
      }
      this.domState.set(b, { aria, geo });
    }
    for (const [id, b] of this.buttons) {
      if (!seen.has(id)) {
        b.remove();
        this.buttons.delete(id);
        this.pressed.delete(id);
        this.presses.cancel(id);
        this.pointerEnded.delete(id);
        this.specs.delete(id);
      }
    }
    const disp = this.modalOpen ? 'block' : 'none';
    if (this.blocker.style.display !== disp) this.blocker.style.display = disp;
  }
  /** Last aria label / geometry written to each hit button (sync writes only changes). */
  private domState = new WeakMap<HTMLButtonElement, { aria: string; geo: string }>();

  dispose(): void {
    for (const b of this.buttons.values()) b.remove();
    this.buttons.clear();
    this.blocker.remove();
    window.removeEventListener('pointerdown', this.onDownAny, true);
    window.removeEventListener('pointerup', this.onUpAny, true);
    window.removeEventListener('pointercancel', this.onUpAny, true);
  }

  // ------------------------------------------------------------------ layout helpers

  /** Card rect centred in the safe area for a given content height. */
  cardRect(f: Frame, contentH: number, w = 172): Rect {
    const cw = Math.min(w, f.uiSafe.w);
    const h = Math.min(contentH, f.uiSafe.h);
    const x = Math.floor(f.uiSafe.x + (f.uiSafe.w - cw) / 2);
    const y = Math.floor(f.uiSafe.y + (f.uiSafe.h - h) / 2);
    return { x, y, w: cw, h };
  }

  // ------------------------------------------------------------------ components

  /** The one tutorial card: title, body, controls, Play / Not now. */
  tutorialCard(meta: Pick<MinigameMeta, 'title' | 'tutorial' | 'code'>): Promise<'play' | 'later'> {
    return new Promise((resolve) => {
      const bodyLines = (f: Frame): string[] => wrapText(meta.tutorial.body, Math.min(172, f.uiSafe.w) - 16);
      const titleFor = (f: Frame): { lines: string[]; scale: number; extra: number } => {
        const maxW = Math.min(172, f.uiSafe.w) - 16;
        const t = meta.title.toUpperCase();
        let lines = wrapText(t, maxW, BODY, 2);
        if (lines.length <= 2 && lines.every((l) => textWidth(l) * 2 <= maxW)) return { lines, scale: 2, extra: (lines.length - 1) * TITLE_LEAD };
        lines = wrapText(t, maxW, BODY, 1);
        return { lines, scale: 1, extra: 0 };
      };
      const t0 = this.now;
      const pg = this.makeGuard(0.4);
      const o: Overlay = {
        modal: true,
        draw: (ctx, _t, f) => {
          pg.shownIfAfter(t0);
          const lines = bodyLines(f);
          const ti = titleFor(f);
          const h = 36 + ti.extra + lines.length * LINE_H + 22 + 40;
          // No slide-in: the card (and so its Play button) is still from its first frame. It used
          // to slide, and a tap during a slow first 3D frame (shader compile on iPhone) was
          // dispatched after the button had moved and fell through it (play-test finding).
          const r = this.cardRect(f, h);
          card(ctx, r);
          fill(ctx, r.x + 1, r.y + 1, r.w - 2, 26 + ti.extra, PAL.ui.chip);
          if (ti.scale === 2) ti.lines.forEach((l, i) => drawText(ctx, l, r.x + 8, r.y + 7 + i * TITLE_LEAD, PAL.marker[2], { scale: 2 }));
          else drawText(ctx, ti.lines.join(' '), r.x + 8, r.y + 10, PAL.marker[2]);
          lines.forEach((l, i) => drawText(ctx, l, r.x + 8, r.y + 34 + ti.extra + i * LINE_H, INK));
          let cx = r.x + 8;
          const cy = r.y + 36 + ti.extra + lines.length * LINE_H + 4;
          for (const c of meta.tutorial.controls) {
            const cr = chip(ctx, cx, cy, CONTROL_WORDS[c] ?? c.toUpperCase(), { fill: PAL.unity[0], hi: PAL.unity[1] });
            cx += cr.w + 3;
          }
        },
        hits: (f) => {
          const lines = bodyLines(f);
          const h = 36 + titleFor(f).extra + lines.length * LINE_H + 22 + 40;
          const r = this.cardRect(f, h);
          const by = r.y + r.h - 34;
          const bw = Math.floor((r.w - 22) / 2);
          const play = { x: r.x + r.w - 8 - bw, y: by, w: bw, h: 26 };
          const later = { x: r.x + 8, y: by, w: bw, h: 26 };
          return [
            { id: 'tut-play', rect: this.leftHand ? later : play, label: 'Play', variant: 'primary', guard: pg.guard, onPress: () => done('play') },
            { id: 'tut-later', rect: this.leftHand ? play : later, label: 'Not now', variant: 'secondary', guard: pg.guard, onPress: () => done('later') },
          ];
        },
      };
      const done = (v: 'play' | 'later'): void => {
        pg.drop();
        this.remove(o);
        resolve(v);
      };
      this.push(o);
    });
  }

  /** 3-2-1 countdown (about 2.4 s; 1.2 s with reduce motion). */
  countdown(): Promise<void> {
    return new Promise((resolve) => {
      const t0 = this.now;
      const step = this.reduceMotion ? 0.4 : 0.7;
      let last = -1;
      const o: Overlay = {
        modal: true,
        draw: (ctx, t, f) => {
          const i = Math.floor((t - t0) / step);
          if (i !== last && i < 3) {
            last = i;
            play('tick');
          }
          if (i >= 3) {
            if (i === 3 && last !== 3) {
              last = 3;
              play('good');
            }
            if (t - t0 >= step * 3 + 0.3) {
              this.remove(o);
              resolve();
              return;
            }
          }
          const label = i < 3 ? String(3 - i) : 'GO';
          const scale = 6;
          const w = textWidth(label) * scale;
          const cx = Math.floor(f.uiSafe.x + f.uiSafe.w / 2);
          const cy = Math.floor(f.stage.y + f.stage.h / 2) - 21;
          drawText(ctx, label, cx - Math.floor(w / 2), cy, PAL.marker[2], { scale, outline: INK });
        },
        hits: () => [],
      };
      this.push(o);
    });
  }

  /** Result card: score, best, grade stamp, quip, stats, Play again / Back to campus. */
  resultCard(o: {
    title: string;
    result: MinigameResult;
    best: number;
    newBest: boolean;
    numbers: number;
    /** Room deposit after this round, and before it (the row shows only when it changed). */
    deposit?: number;
    depositBefore?: number;
  }): Promise<'again' | 'campus'> {
    return new Promise((resolve) => {
      const t0 = this.now;
      const r0 = o.result;
      const gradeText = r0.gradeLabel ?? GRADE_LABELS[r0.grade];
      const stats = (r0.stats ?? []).slice(0, 3);
      const stars = starsFor(r0.grade);
      const mark = resultMark(r0.grade);
      const rows = metaRows(o.numbers, o.deposit, o.depositBefore);
      const layout = (f: Frame): { r: Rect; quip: string[]; grade: string[] } => {
        const quip = wrapText(r0.quip, Math.min(172, f.uiSafe.w) - 16);
        if (r0.headline) quip.push(...wrapText(r0.headline, Math.min(172, f.uiSafe.w) - 16).slice(0, 2));
        const grade = wrapText(gradeText.toUpperCase(), Math.min(172, f.uiSafe.w) - 20 - textWidth(mark));
        const h = 30 + 30 + 13 + grade.length * LINE_H + 10 + quip.length * LINE_H + 6 + stats.length * LINE_H + 3 + rows.length * LINE_H + 10 + 36;
        // No slide-in: the card has its full final height and place from the first frame (it used
        // to slide up under the fixed buttons, which were drawn over its last rows meanwhile).
        return { r: this.cardRect(f, h), quip, grade };
      };
      // presses count from 1.0 s after the card appears (0.2 s settle + 0.8 s) and a lift of every finger
      const pg = this.makeGuard(0.8);
      const ov: Overlay = {
        modal: true,
        draw: (ctx, _t, f) => {
          pg.shownIfAfter(t0 + 0.2);
          const { r, quip, grade } = layout(f);
          card(ctx, r);
          fill(ctx, r.x + 1, r.y + 1, r.w - 2, 24, PAL.ui.chip);
          drawText(ctx, fitText(o.title.toUpperCase(), r.w - 16), r.x + 8, r.y + 9, PAL.marker[2]);
          let y = r.y + 30;
          const sc = String(r0.score);
          drawText(ctx, sc, r.x + 8, y, INK, { scale: 3 });
          // Best: a steady chip on a new best, otherwise the stored best (no flashing).
          const room = r.w - 16 - textWidth(sc) * 3 - 6;
          if (showNewBest(r0.grade, r0.score, o.newBest)) {
            const label = fitText('New best!', room - 8);
            const cw = textWidth(label) + 8;
            chip(ctx, r.x + r.w - 8 - cw, y + 4, label, { fill: PAL.ui.good, hi: PAL.flyer[4] });
          } else {
            const b = fitText(`Best: ${o.best}`, room);
            drawText(ctx, b, r.x + r.w - 8 - textWidth(b), y + 7, PAL.metal[0]);
          }
          y += 28;
          // grade stamp: stars, colour and a symbol, never colour alone
          const stampC = stampColour(stars);
          const sh = 4 + 9 + 4 + grade.length * LINE_H + 2;
          panel(ctx, { x: r.x + 6, y, w: r.w - 12, h: sh }, PAL.ui.paper, { border: stampC });
          fill(ctx, r.x + 7, y + 1, r.w - 14, 1, stampC);
          drawStars(ctx, r.x + 10, y + 4, stars);
          const tier = ['Not this time', 'Scraped in', 'Solid', 'Top marks'][stars];
          if (textFits(tier, r.w - 24 - 3 * STAR_W - 2 * STAR_GAP - 6)) drawText(ctx, tier, r.x + r.w - 10 - textWidth(tier), y + 5, PAL.metal[0]);
          grade.forEach((l, i) => drawText(ctx, (i === 0 ? mark : '  ') + l, r.x + 10, y + 17 + i * LINE_H, stampC));
          y += sh + 6;
          quip.forEach((l, i) => drawText(ctx, l, r.x + 8, y + i * LINE_H, INK));
          y += quip.length * LINE_H + 4;
          for (const s of stats) {
            drawText(ctx, s.label, r.x + 8, y, PAL.metal[0]);
            drawText(ctx, s.value, r.x + r.w - 8 - textWidth(s.value), y, INK);
            y += LINE_H;
          }
          y += 2;
          fill(ctx, r.x + 8, y, r.w - 16, 1, PAL.path[1]);
          y += 4;
          for (const row of rows) {
            drawText(ctx, fitText(row.text, r.w - 16), r.x + 8, y, row.tone === 'bad' ? PAL.ui.bad : PAL.ui.goodDark);
            y += LINE_H;
          }
        },
        hits: (f) => {
          const { r } = layout(f);
          const by = r.y + r.h - 32;
          // Back to campus is the main, wider button; Replay is the small secondary one
          const rw = textWidth('Replay') + 20;
          const cw = r.w - 16 - 6 - rw;
          const main = { x: r.x + r.w - 8 - cw, y: by, w: cw, h: 26 };
          const again = { x: r.x + 8, y: by, w: rw, h: 26 };
          const mainL = { x: r.x + 8, y: by, w: cw, h: 26 };
          const againL = { x: r.x + r.w - 8 - rw, y: by, w: rw, h: 26 };
          return [
            { id: 'res-campus', rect: this.leftHand ? mainL : main, label: 'Back to campus', variant: 'primary', guard: pg.guard, onPress: () => done('campus') },
            { id: 'res-again', rect: this.leftHand ? againL : again, label: 'Replay', variant: 'secondary', guard: pg.guard, onPress: () => done('again') },
          ];
        },
      };
      const done = (v: 'again' | 'campus'): void => {
        pg.drop();
        this.remove(ov);
        resolve(v);
      };
      this.push(ov);
    });
  }

  /** Settings rows as toggles (shared by the pause sheet and the hub's pause menu). */
  settingsHits(r: Rect, y0: number, settings: Settings, change: (k: keyof Settings, v: boolean) => void): HitSpec[] {
    const rows: [keyof Settings, string][] = [
      ['sound', 'Sound'],
      ['haptics', 'Vibration'],
      ['reduceMotion', 'Reduce motion'],
      ['leftHand', 'Left-handed'],
      ['extraTime', '+50% time'],
    ];
    return rows.map(([k, label], i) => ({
      id: `set-${k}`,
      rect: { x: r.x + 8, y: y0 + i * 24, w: r.w - 16, h: 22 },
      label,
      toggle: true,
      on: settings[k],
      onPress: () => change(k, !settings[k]),
    }));
  }

  /** Pause sheet: Resume / Restart / Campus plus settings. */
  pauseSheet(o: { title: string; settings: () => Settings; change: (k: keyof Settings, v: boolean) => void }): Promise<'resume' | 'restart' | 'campus'> {
    return new Promise((resolve) => {
      const H = 26 + 3 * 30 + 20 + 5 * 24 + 8;
      const ov: Overlay = {
        modal: true,
        draw: (ctx, _t, f) => {
          const r = this.cardRect(f, H);
          card(ctx, r);
          fill(ctx, r.x + 1, r.y + 1, r.w - 2, 22, PAL.ui.chip);
          drawText(ctx, fitText(`Paused: ${o.title}`, r.w - 16), r.x + 8, r.y + 8, PAL.marker[2]);
          // settings are visibly a separate group from the three actions
          const sy = r.y + 28 + 3 * 30 + 2;
          fill(ctx, r.x + 8, sy, r.w - 16, 1, PAL.path[1]);
          drawText(ctx, 'Settings', r.x + 8, sy + 5, PAL.metal[0]);
        },
        hits: (f) => {
          const r = this.cardRect(f, H);
          const b = (i: number): Rect => ({ x: r.x + 8, y: r.y + 28 + i * 30, w: r.w - 16, h: 26 });
          return [
            { id: 'p-resume', rect: b(0), label: '▶ Keep playing', variant: 'primary', onPress: () => done('resume') },
            { id: 'p-restart', rect: b(1), label: 'Start this game again', variant: 'secondary', onPress: () => done('restart') },
            { id: 'p-campus', rect: b(2), label: 'Leave to the campus', variant: 'secondary', onPress: () => done('campus') },
            ...this.settingsHits(r, r.y + 28 + 3 * 30 + 18, o.settings(), o.change),
          ];
        },
      };
      const done = (v: 'resume' | 'restart' | 'campus'): void => {
        this.remove(ov);
        resolve(v);
      };
      this.push(ov);
    });
  }

  /** Settings on their own (hub pause menu can embed settingsHits instead). */
  settingsSheet(o: { settings: () => Settings; change: (k: keyof Settings, v: boolean) => void }): Promise<void> {
    return new Promise((resolve) => {
      const H = 26 + 5 * 24 + 40;
      const ov: Overlay = {
        modal: true,
        draw: (ctx, _t, f) => {
          const r = this.cardRect(f, H);
          card(ctx, r);
          fill(ctx, r.x + 1, r.y + 1, r.w - 2, 22, PAL.ui.chip);
          drawText(ctx, 'SETTINGS', r.x + 8, r.y + 8, PAL.marker[2]);
        },
        hits: (f) => {
          const r = this.cardRect(f, H);
          return [
            ...this.settingsHits(r, r.y + 28, o.settings(), o.change),
            { id: 's-done', rect: { x: r.x + 8, y: r.y + r.h - 32, w: r.w - 16, h: 26 }, label: 'Done', variant: 'primary', onPress: () => done() },
          ];
        },
      };
      const done = (): void => {
        this.remove(ov);
        resolve();
      };
      this.push(ov);
    });
  }

  /** A simple message card with one button (e.g. "Opening soon"). */
  infoCard(title: string, body: string, buttonLabel = 'OK'): Promise<void> {
    return new Promise((resolve) => {
      const lines = (f: Frame): string[] => wrapText(body, Math.min(172, f.uiSafe.w) - 16);
      const rectFor = (f: Frame): Rect => this.cardRect(f, 30 + lines(f).length * LINE_H + 44);
      const ov: Overlay = {
        modal: true,
        draw: (ctx, _t, f) => {
          const r = rectFor(f);
          card(ctx, r);
          fill(ctx, r.x + 1, r.y + 1, r.w - 2, 22, PAL.ui.chip);
          drawText(ctx, title.toUpperCase(), r.x + 8, r.y + 8, PAL.marker[2]);
          lines(f).forEach((l, i) => drawText(ctx, l, r.x + 8, r.y + 30 + i * LINE_H, INK));
        },
        hits: (f) => {
          const r = rectFor(f);
          return [{ id: 'info-ok', rect: { x: r.x + 8, y: r.y + r.h - 32, w: r.w - 16, h: 26 }, label: buttonLabel, variant: 'primary', onPress: () => done() }];
        },
      };
      const done = (): void => {
        this.remove(ov);
        resolve();
      };
      this.push(ov);
    });
  }
}

// ------------------------------------------------------------------ HUD

/** Paint the minigame HUD (timer, score, status, meter) and return the pause button spec. */
export function drawHud(ctx: Ctx, f: Frame, hud: HudState, o: { leftHand: boolean; onPause: () => void; warnAt?: number }): HitSpec {
  const top = f.uiSafe.y;
  const left = f.uiSafe.x;
  const right = f.uiSafe.x + f.uiSafe.w;
  const pauseW = 24;
  const pauseRect = { x: o.leftHand ? left : right - pauseW, y: top - 1, w: pauseW, h: 20 };
  let x = o.leftHand ? left + pauseW + 4 : left;
  if (hud.timeLeft !== null) {
    const s = Math.max(0, Math.ceil(hud.timeLeft));
    const txt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const warn = s <= (o.warnAt ?? 10);
    const r = chip(ctx, x, top, txt, { dot: warn ? PAL.ui.bad : PAL.marker[1], fill: warn ? PAL.ui.badDark : PAL.ui.chip, minW: 38 });
    x += r.w + 3;
  }
  if (hud.score !== null) {
    const r = chip(ctx, x, top, String(Math.round(hud.score)), { fill: PAL.ui.numbers, hi: PAL.ui.numbersHi, minW: 30 });
    x += r.w + 3;
  }
  if (hud.status) {
    const maxRight = o.leftHand ? right : right - pauseW - 3;
    const room = maxRight - x;
    if (room > 30) {
      const avail = room - 8;
      let s = hud.status;
      if (!textFits(s, avail)) {
        const words = s.split(/\s+/);
        let cut = '';
        while (words.length > 1) {
          words.pop();
          const c = words.join(' ') + '…';
          if (textFits(c, avail)) {
            cut = c;
            break;
          }
        }
        s = cut || fitText(s, avail);
      }
      chip(ctx, x, top, s, { fill: PAL.ui.chip });
    }
  }
  if (hud.meter) {
    meter(ctx, { x: left, y: top + 13, w: f.uiSafe.w - pauseW - 3, h: 9 }, hud.meter.value, hud.meter.label, hud.meter.tone);
  }
  return { id: 'hud-pause', rect: pauseRect, label: '⏸', variant: 'ghost', onPress: o.onPause };
}

export { BODY };
