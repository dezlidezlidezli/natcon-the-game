/**
 * Hub screens painted with the kit on the UI layer: title, set-up (faction, name, look), the
 * menu, the "Where to?" map list, the Lanyard Kit corkboard and the NatCon Bingo card.
 * Each screen is a base overlay (kit buttons) plus an art overlay painted on top of them.
 */
import type { App } from '../view/app';
import type { Frame } from '../view/frame';
import type { HitSpec, Overlay } from '../view/kit/ui';
import { button, card, centredText, fill, panel, type Ctx, type Rect } from '../view/kit/draw';
import { INK, PAL } from '../view/render/palette';
import { BODY, LINE_H, TINY, drawText, fitText, textWidth, wrapText } from '../view/render/font';
import { LOOKS } from '../view/render/looks';
import { FACTIONS, SETUP_ORDER, type ContentFactionId } from '../data/content/factions';
import { TITLE_SCREEN, SETUP, PAUSE_MENU, BINGO_UI } from '../data/content/ui';
import { KIT_COPY } from '../data/content/collectibles';
import { DOOR_ORDER } from '../data/hub';
import { locationById } from '../data/locations';
import { METAS, isBuilt } from '../minigames/registry';
import { GRADE_LABELS } from '../sim/minigame';
import type { FactionId, MinigameId } from '../sim/ids';
import type { Look } from '../sim/save';
import { loadSave } from '../view/store';
import { bestGrade, currentCard, KIT_ON_MAP } from './meta';
import { cellLines, isTicked } from './bingo';

export interface Screen {
  close(): void;
  /**
   * True once closed, however it closed (its own buttons close it themselves, e.g. Menu ->
   * Resume): the hub drops a closed screen every frame, so a stale handle can never keep the
   * world modal and the stick dead (soft-lock found in a play-test).
   */
  readonly closed: boolean;
}

function pushScreen(app: App, o: { modal: boolean; draw?: (ctx: Ctx, t: number, f: Frame) => void; hits: (f: Frame) => HitSpec[]; top?: (ctx: Ctx, t: number, f: Frame) => void }): Screen {
  const base: Overlay = { modal: o.modal, draw: o.draw ?? (() => {}), hits: o.hits };
  const top: Overlay = { modal: false, draw: o.top ?? (() => {}), hits: () => [] };
  app.ui.push(base);
  app.ui.push(top);
  let closed = false;
  return {
    close() {
      closed = true;
      app.ui.remove(base);
      app.ui.remove(top);
    },
    get closed() {
      return closed;
    },
  };
}

/** A button face with scale-2 lettering, painted in the art overlay over the kit button. */
function bigFace(ctx: Ctx, r: Rect, label: string, variant: 'primary' | 'secondary'): void {
  button(ctx, r, '', variant);
  const w = textWidth(label) * 2;
  drawText(ctx, label, r.x + Math.floor((r.w - w) / 2), r.y + Math.floor((r.h - 14) / 2), INK, { scale: 2 });
}

export const titleName = 'NatCon';

/** Hits whose faces a screen paints itself (registered as the app's extra hits, which are not painted). */
let unpainted: ((f: Frame) => HitSpec[]) | null = null;
export function screenExtraHits(f: Frame): HitSpec[] {
  return unpainted ? unpainted(f) : [];
}

const titleLayout = (f: Frame): { play: Rect; choose: Rect; logoY: number } => {
  const s = f.uiSafe;
  const bw = Math.min(140, s.w - 20);
  const x = Math.floor(s.x + (s.w - bw) / 2);
  // the buttons sit on their own backing panel near the bottom (never over a doorway)
  return { play: { x, y: s.y + s.h - 70, w: bw, h: 34 }, choose: { x: x + 10, y: s.y + s.h - 31, w: bw - 20, h: 22 }, logoY: s.y + Math.max(26, Math.floor(s.h * 0.1)) };
};

/** Title: logo, one line, one big Play button. No ceremonial or legal text. */
export function titleScreen(app: App, onPlay: (choose: boolean) => void): Screen {
  let sc: Screen | null = null;
  sc = pushScreen(app, {
    modal: false,
    // The big Play face is painted by `top`; its hit is registered unpainted so "Play" is drawn once.
    // the backing panel goes under the buttons (drawn before the hits are painted)
    draw: (ctx, _t, f) => {
      const { play, choose } = titleLayout(f);
      panel(ctx, { x: play.x - 6, y: play.y - 6, w: play.w + 12, h: choose.y + choose.h - play.y + 12 }, PAL.ui.chip, { hi: PAL.ui.chipHi });
    },
    hits: (f) => [{ id: 'title-choose', rect: titleLayout(f).choose, label: 'Choose your delegate', variant: 'secondary', onPress: () => close(true) }],
    top: (ctx, t, f) => {
      const s = f.uiSafe;
      const { play, logoY } = titleLayout(f);
      const cx = Math.floor(s.x + s.w / 2);
      // logo on a lanyard card
      const cw = Math.min(170, s.w - 8);
      const ch = 74;
      const card0 = { x: cx - (cw >> 1), y: logoY, w: cw, h: ch };
      // a lanyard: one wide strap in a V from the top edge down to a clip on the card
      for (let y = 0; y < logoY + 2; y++) {
        const k = y / (logoY + 2);
        const off = Math.round(30 - k * 22);
        for (const sx of [-1, 1]) {
          const x0 = cx + sx * off - (sx < 0 ? 5 : 0);
          fill(ctx, x0, y, 5, 1, PAL.you[1]);
          fill(ctx, sx < 0 ? x0 - 1 : x0 + 5, y, 1, 1, INK);
          if (y % 6 === 0) fill(ctx, x0 + 1, y, 3, 1, PAL.you[2]);
        }
      }
      fill(ctx, cx - 4, logoY - 3, 8, 5, PAL.metal[1]);
      fill(ctx, cx - 4, logoY - 3, 8, 1, INK);
      panel(ctx, card0, PAL.paper, { hi: PAL.path[3], lo: PAL.path[1], shadow: true });
      fill(ctx, card0.x + 1, card0.y + 1, cw - 2, 12, PAL.unity[0]);
      fill(ctx, cx - 8, card0.y + 4, 16, 3, PAL.metal[1]);
      centredText(ctx, titleName, cx, card0.y + 18, INK, { scale: 4 });
      centredText(ctx, 'THE GAME', cx, card0.y + 52, PAL.ui.accentDark, { scale: 2 });
      // subtitle under the card
      // the tagline sits on a small panel so it never floats over the road
      const sub = wrapText(TITLE_SCREEN.subtitle, s.w - 24);
      const sw = Math.max(...sub.map((l) => textWidth(l))) + 10;
      panel(ctx, { x: cx - (sw >> 1), y: card0.y + ch + 4, w: sw, h: sub.length * LINE_H + 7 }, PAL.ui.chip, { hi: PAL.ui.chipHi });
      sub.forEach((l, i) => centredText(ctx, l, cx, card0.y + ch + 8 + i * LINE_H, PAL.paper));
      const pressed = Math.floor(t * 1.5) % 2 === 0;
      bigFace(ctx, play, '▶ Play', 'primary');
      if (pressed) fill(ctx, play.x + 3, play.y + play.h + 3, play.w - 6, 1, PAL.marker[2]);
    },
  });
  const hitsFor = (f: Frame): HitSpec[] => [{ id: 'title-play', rect: titleLayout(f).play, label: 'Play', variant: 'primary', onPress: () => close(false) }];
  unpainted = hitsFor;
  const inner = sc;
  const close = (choose: boolean): void => {
    if (unpainted === hitsFor) unpainted = null;
    inner.close();
    onPlay(choose);
  };
  return {
    close() {
      if (unpainted === hitsFor) unpainted = null;
      inner.close();
    },
    get closed() {
      return inner.closed;
    },
  };
}

// ------------------------------------------------------------------ set-up

export interface SetupState {
  faction: FactionId | null;
  name: string;
  look: Look;
}

const FACTION_BY_ID = new Map(FACTIONS.map((f) => [f.id as string, f]));


interface SetupLayout {
  panel: Rect;
  main: Rect[];
  other: Rect[];
  tagY: number;
  name: Rect;
  look: Rect[];
  just: Rect;
  go: Rect;
}

function setupLayout(f: Frame): SetupLayout {
  const s = f.uiSafe;
  const w = Math.min(s.w, 186);
  const x = Math.floor(s.x + (s.w - w) / 2);
  const H = 232;
  const y = s.y + s.h - H;
  const pad = 6;
  const iw = w - pad * 2;
  let yy = y + 18;
  const col3 = (n: number, yv: number, h: number): Rect[] => {
    const cw = Math.floor((iw - 2 * 3) / 3);
    return [...Array(n)].map((_, i) => ({ x: x + pad + i * (cw + 3), y: yv, w: cw, h }));
  };
  const main = col3(3, yy, 26);
  yy += 29;
  const col2 = (yv: number, h: number): Rect[] => {
    const cw = Math.floor((iw - 3) / 2);
    return [0, 1].map((i) => ({ x: x + pad + i * (iw - cw), y: yv, w: cw, h }));
  };
  const other = [...col2(yy, 22), ...col2(yy + 25, 22)];
  yy += 50;
  const tagY = yy;
  yy += 22;
  const name = { x: x + pad, y: yy, w: iw, h: 24 };
  yy += 27;
  const lw = Math.floor((iw - 9) / 4);
  const look = [...Array(4)].map((_, i) => ({ x: x + pad + i * (lw + 3), y: yy, w: lw, h: 24 }));
  yy += 30;
  const bw = Math.floor((iw - 4) / 2);
  return { panel: { x, y, w, h: H }, main, other, tagY, name, look, just: { x: x + pad, y: yy, w: bw - 10, h: 28 }, go: { x: x + pad + bw - 6, y: yy, w: iw - bw + 6, h: 28 } };
}

const LOOK_LABELS = ['Skin', 'Hair', 'Style', 'Specs'] as const;

/**
 * One screen: faction tiles, optional name and look, and two ways in. "Just play" picks a
 * faction at random. `onChange` updates the 3D preview.
 */
/** One plain line per faction (what it is, not the joke). */
const PLAIN: Record<string, string> = {
  left: 'A big left-leaning student group.',
  unity: 'A large, well-organised student group.',
  salt: 'A small, very loud activist group.',
  grassroots: 'Independents, no big group behind them.',
  observer: 'Your first conference: here to watch.',
  media: 'Here to report on it, not to vote.',
  liberal: 'The only conservative in the room.',
};

/** First run: one big Play; everything else sits behind "Choose your delegate". */
function quickLayout(f: Frame): { panel: Rect; play: Rect; choose: Rect } {
  const s = f.uiSafe;
  const w = Math.min(s.w, 170);
  const x = Math.floor(s.x + (s.w - w) / 2);
  const H = 96;
  const y = s.y + s.h - H - 6;
  return { panel: { x, y, w, h: H }, play: { x: x + 8, y: y + 20, w: w - 16, h: 38 }, choose: { x: x + 8, y: y + 64, w: w - 16, h: 24 } };
}

export function setupScreen(app: App, init: SetupState, detailedAtStart: boolean, onChange: (s: SetupState) => void, onDone: (s: SetupState) => void): Screen {
  let detailed = detailedAtStart;
  const st: SetupState = { faction: init.faction, name: init.name, look: { ...init.look } };
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 16;
  input.value = st.name;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', SETUP.namePrompt);
  input.dataset.ui = 'setup-name';
  input.style.cssText =
    'position:absolute;background:transparent;border:0;outline:0;color:transparent;caret-color:transparent;font-size:16px;padding:0;margin:0;touch-action:manipulation;-webkit-user-select:text;user-select:text';
  app.hitRoot.appendChild(input);
  input.addEventListener('input', () => {
    st.name = input.value.replace(/[^\x20-\x7e]/g, '').slice(0, 16);
    onChange(st);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
  });
  const change = (): void => onChange(st);
  const pick = (id: ContentFactionId): void => {
    st.faction = id as FactionId;
    change();
  };
  const finish = (random: boolean): void => {
    input.blur();
    if (random || !st.faction) {
      const all = [...SETUP_ORDER.main, ...SETUP_ORDER.other];
      st.faction = all[(Date.now() >>> 3) % all.length] as FactionId;
    }
    sc.close();
    input.remove();
    onDone(st);
  };
  const tileVariant = (id: string): 'primary' | 'secondary' => (st.faction === id ? 'primary' : 'secondary');
  const sc = pushScreen(app, {
    modal: false,
    draw: (ctx, _t, f) => {
      if (!detailed) {
        input.style.left = '-9999px';
        const Q = quickLayout(f);
        card(ctx, Q.panel);
        fill(ctx, Q.panel.x + 1, Q.panel.y + 1, Q.panel.w - 2, 14, PAL.unity[0]);
        drawText(ctx, 'Welcome to the conference', Q.panel.x + 6, Q.panel.y + 4, PAL.paper);
        return;
      }
      const L = setupLayout(f);
      // place the DOM input over the drawn field
      const k = f.ui.css;
      input.style.left = `${L.name.x * k}px`;
      input.style.top = `${L.name.y * k}px`;
      input.style.width = `${L.name.w * k}px`;
      input.style.height = `${L.name.h * k}px`;
      card(ctx, L.panel);
      fill(ctx, L.panel.x + 1, L.panel.y + 1, L.panel.w - 2, 14, PAL.unity[0]);
      drawText(ctx, 'Who are you here with?', L.panel.x + 6, L.panel.y + 4, PAL.paper);
    },
    hits: (f) => {
      if (!detailed) {
        const Q = quickLayout(f);
        return [
          { id: 'su-play', rect: Q.play, label: 'Play', variant: 'primary', onPress: () => finish(true) },
          { id: 'su-choose', rect: Q.choose, label: 'Choose your delegate', variant: 'secondary', onPress: () => { detailed = true; } },
        ];
      }
      const L = setupLayout(f);
      const hs: HitSpec[] = [];
      SETUP_ORDER.main.forEach((id, i) => hs.push({ id: `su-${id}`, rect: L.main[i] as Rect, label: FACTION_BY_ID.get(id)?.short ?? id, variant: tileVariant(id), onPress: () => pick(id) }));
      SETUP_ORDER.other.forEach((id, i) => hs.push({ id: `su-${id}`, rect: L.other[i] as Rect, label: FACTION_BY_ID.get(id)?.short ?? id, variant: tileVariant(id), onPress: () => pick(id) }));
      const looks: (() => void)[] = [
        () => (st.look.skin = (st.look.skin + 1) % 4),
        () => (st.look.hair = (st.look.hair + 1) % 5),
        () => (st.look.hairStyle = (st.look.hairStyle + 1) % 4),
        () => (st.look.glasses = !st.look.glasses),
      ];
      LOOK_LABELS.forEach((lb, i) => hs.push({ id: `su-look-${i}`, rect: L.look[i] as Rect, label: lb, variant: 'secondary', onPress: () => { looks[i]?.(); change(); } }));
      hs.push({ id: 'su-just', rect: L.just, label: SETUP.skip === 'Skip' ? 'Just play' : 'Just play', variant: 'secondary', onPress: () => finish(true) });
      hs.push({ id: 'su-go', rect: L.go, label: SETUP.confirm, variant: 'primary', onPress: () => finish(false) });
      return hs;
    },
    top: (ctx, t, f) => {
      if (!detailed) return;
      const L = setupLayout(f);
      // colour swatches on the faction tiles (silhouette colour blocks)
      const sw = (r: Rect, id: string): void => {
        const lk = LOOKS[id as keyof typeof LOOKS];
        if (!lk) return;
        const x = r.x + 3;
        const y = r.y + Math.floor((r.h - 9) / 2);
        panel(ctx, { x, y, w: 7, h: 9 }, lk.shirt);
        fill(ctx, x + 1, y + 3, 5, 2, lk.accent);
      };
      SETUP_ORDER.main.forEach((id, i) => {
        const r = L.main[i] as Rect;
        sw(r, id);
      });
      // tagline of the chosen faction
      const fac = st.faction ? FACTION_BY_ID.get(st.faction) : null;
      const line = fac ? `${fac.name}: ${PLAIN[fac.id] ?? fac.tagline}` : 'Pick a group. You can change it later in Menu.';
      wrapText(line, L.panel.w - 12).slice(0, 2).forEach((l, i) => drawText(ctx, l, L.panel.x + 6, L.tagY + i * 10, fac ? INK : PAL.metal[0]));
      // the name field
      panel(ctx, L.name, PAL.ui.paperDim, { border: INK });
      const focused = document.activeElement === input;
      const shown = st.name || (focused ? '' : SETUP.namePrompt);
      let txt = shown;
      while (txt.length > 1 && textWidth(txt) > L.name.w - 10) txt = txt.slice(1);
      drawText(ctx, txt, L.name.x + 5, L.name.y + 8, st.name ? INK : PAL.metal[0]);
      if (focused && Math.floor(t * 2) % 2 === 0) fill(ctx, L.name.x + 6 + (st.name ? textWidth(txt) : 0), L.name.y + 6, 1, 11, INK);
      // look buttons show their state
      fill(ctx, (L.look[0] as Rect).x + 3, (L.look[0] as Rect).y + 3, 4, 4, PAL.skin[st.look.skin % 4] as string);
      fill(ctx, (L.look[1] as Rect).x + 3, (L.look[1] as Rect).y + 3, 4, 4, PAL.hair[st.look.hair % 5] as string);
      if (st.look.glasses) drawText(ctx, '✓', (L.look[3] as Rect).x + (L.look[3] as Rect).w - 8, (L.look[3] as Rect).y + 2, PAL.ui.goodDark);
    },
  });
  return {
    close() {
      sc.close();
      input.remove();
    },
    get closed() {
      return sc.closed;
    },
  };
}

// ------------------------------------------------------------------ menu

export interface MenuActions {
  kit(): void;
  bingo(): void;
  settings(): void;
  setup(): void;
  install: (() => void) | null;
  saveCode(): void;
  /** Build stamp shown small at the bottom of the sheet. */
  build?: string;
}

export function menuScreen(app: App, a: MenuActions): Screen {
  const rows: [string, string, () => void][] = [
    ['m-resume', PAUSE_MENU.resume, () => {}],
    ['m-kit', `${PAUSE_MENU.lanyardKit}  ${loadSave().kit.filter((k) => KIT_ON_MAP.some((x) => x.id === k)).length}/${KIT_ON_MAP.length}`, a.kit],
    ['m-bingo', PAUSE_MENU.bingo, a.bingo],
    ['m-settings', PAUSE_MENU.settings, a.settings],
    ['m-setup', 'Faction and look', a.setup],
    ...(a.install ? ([['m-install', 'Install the app', a.install]] as [string, string, () => void][]) : []),
    ['m-save', 'Save code', a.saveCode],
  ];
  const rectFor = (f: Frame): Rect => app.ui.cardRect(f, 40 + rows.length * 28 + 4 + (a.build ? 12 : 0), 172);
  let sc: Screen | null = null;
  sc = pushScreen(app, {
    modal: true,
    draw: (ctx, _t, f) => {
      const r = rectFor(f);
      card(ctx, r);
      fill(ctx, r.x + 1, r.y + 1, r.w - 2, 22, PAL.ui.chip);
      drawText(ctx, 'MENU', r.x + 8, r.y + 8, PAL.marker[2]);
      // Numbers and Deposit live here, not on the walking screen (calm)
      drawText(ctx, 'Paused', r.x + 8, r.y + 27, PAL.metal[0]);
      if (a.build) drawText(ctx, fitText(a.build, r.w - 16, TINY), r.x + 8, r.y + r.h - 11, PAL.metal[1], { font: TINY });
    },
    hits: (f) => {
      const r = rectFor(f);
      return rows.map(([id, label, fn], i) => ({
        id,
        rect: { x: r.x + 8, y: r.y + 40 + i * 28, w: r.w - 16, h: 25 },
        label,
        variant: i === 0 ? 'primary' : 'secondary',
        onPress: () => {
          sc?.close();
          fn();
        },
      }));
    },
  });
  return sc;
}

// ------------------------------------------------------------------ map list


/** The result card's 9x9 star (same shape as src/view/kit/ui.ts), three in a row, `n` filled. */
const STAR = ['....#....', '...###...', '...###...', '#########', '.#######.', '..#####..', '..##.##..', '.##...##.', '.#.....#.'];
const GRADE_RANK = ['lapsed', 'amended', 'carried', 'unanimous'];
function drawStars(ctx: Ctx, x: number, y: number, n: number): void {
  const at = (r: number, c: number): boolean => r >= 0 && r < 9 && c >= 0 && c < 9 && STAR[r]![c] === '#';
  for (let k = 0; k < 3; k++) {
    const ox = x + k * 12;
    const on = k < n;
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (!at(r, c)) continue;
        const rim = !at(r - 1, c) || !at(r + 1, c) || !at(r, c - 1) || !at(r, c + 1);
        fill(ctx, ox + c, y + r, 1, 1, rim ? (on ? INK : PAL.metal[1]) : on ? PAL.marker[1] : PAL.ui.paperDim);
      }
    }
  }
}
/** A small grey padlock (7x8). */
function drawLock(ctx: Ctx, x: number, y: number): void {
  fill(ctx, x + 1, y, 5, 1, PAL.metal[0]);
  fill(ctx, x + 1, y, 1, 4, PAL.metal[0]);
  fill(ctx, x + 5, y, 1, 4, PAL.metal[0]);
  fill(ctx, x, y + 3, 7, 5, PAL.metal[0]);
  fill(ctx, x + 3, y + 5, 1, 2, PAL.metal[2]);
}

export function mapScreen(app: App, current: MinigameId | null, onPick: (id: MinigameId) => void, onClose: () => void): Screen {
  const rowH = 24;
  // open games first (in door order), parked "Soon" ones at the bottom
  const order = (): MinigameId[] => [...DOOR_ORDER.filter((id) => isBuilt(id)), ...DOOR_ORDER.filter((id) => !isBuilt(id))];
  const rectFor = (f: Frame): Rect => app.ui.cardRect(f, 36 + DOOR_ORDER.length * (rowH + 2) + 34, 180);
  const rowRect = (r: Rect, i: number): Rect => ({ x: r.x + 6, y: r.y + 36 + i * (rowH + 2), w: r.w - 12, h: rowH });
  let sc: Screen | null = null;
  const close = (): void => {
    sc?.close();
    onClose();
  };
  sc = pushScreen(app, {
    modal: true,
    draw: (ctx, _t, f) => {
      const r = rectFor(f);
      card(ctx, r);
      fill(ctx, r.x + 1, r.y + 1, r.w - 2, 22, PAL.ui.chip);
      drawText(ctx, 'GAMES', r.x + 8, r.y + 8, PAL.marker[2]);
      drawText(ctx, 'Tap one. Follow the arrow.', r.x + 8, r.y + 25, PAL.metal[0]);
    },
    hits: (f) => {
      const r = rectFor(f);
      const hs: HitSpec[] = [];
      order().forEach((id, i) => {
        if (!isBuilt(id)) return; // "Soon" rows are not tappable
        hs.push({
          id: `map-${id}`,
          rect: rowRect(r, i),
          label: METAS.get(id)?.title ?? id,
          variant: 'secondary',
          onPress: () => {
            sc?.close();
            onPick(id);
          },
        });
      });
      hs.push({ id: 'map-close', rect: { x: r.x + 6, y: r.y + r.h - 30, w: r.w - 12, h: 25 }, label: 'Close', variant: 'ghost', onPress: close });
      return hs;
    },
    top: (ctx, _t, f) => {
      const r = rectFor(f);
      const save = loadSave();
      order().forEach((id, i) => {
        const row = rowRect(r, i);
        const title = METAS.get(id)?.title ?? titleFor(id);
        const ty = row.y + Math.floor((row.h - 7) / 2);
        if (!isBuilt(id)) {
          // parked: flat grey, a padlock and "Soon" only (no tick, no grade, no red)
          panel(ctx, row, PAL.ui.paperDim, { border: PAL.metal[1] });
          drawLock(ctx, row.x + 4, ty - 1);
          drawText(ctx, title, row.x + 14, ty, PAL.metal[0]);
          drawText(ctx, 'Soon', row.x + row.w - 4 - textWidth('Soon'), ty, PAL.metal[0]);
          return;
        }
        // every row on a light face (dark text stays readable); the current target gets a marker stripe
        button(ctx, row, '', 'secondary');
        if (id === current) {
          fill(ctx, row.x + 2, row.y + 2, 3, row.h - 5, PAL.marker[1]);
          fill(ctx, row.x + 2, row.y + row.h - 4, row.w - 4, 1, PAL.marker[1]);
        }
        drawText(ctx, title, row.x + 8, ty, INK);
        const played = (save.plays[id] ?? 0) > 0;
        if (played) {
          const g = bestGrade(id);
          drawStars(ctx, row.x + row.w - 5 - 33, row.y + Math.floor((row.h - 9) / 2), g ? Math.max(0, GRADE_RANK.indexOf(g)) : 0);
        } else drawText(ctx, 'New', row.x + row.w - 4 - textWidth('New'), ty, PAL.ui.accentDark);
      });
    },
  });
  return {
    close,
    get closed() {
      return sc?.closed ?? true;
    },
  };
}

/** Title for a door whose minigame is not built yet. */
/** Tiny-font text with no gap between letters, centred: the last resort for a too-wide cell line. */
function drawCondensed(ctx: Ctx, s: string, cx: number, y: number, col: string): void {
  const ws = [...s].map((ch) => textWidth(ch, TINY));
  let x = Math.round(cx - ws.reduce((a, b) => a + b, 0) / 2);
  [...s].forEach((ch, i) => {
    drawText(ctx, ch, x, y, col, { font: TINY });
    x += ws[i]!;
  });
}

export function titleFor(id: MinigameId): string {
  const t: Record<MinigameId, string> = {
    checkin: 'Check-in', cog: 'Cog the motions', bizcomm: 'Business committee', dining: 'Dining hall rush', media: 'Avoid student media',
    punch: 'Mix the punch', quorum: 'Quorum Pull', enbloc: 'En Bloc Rush', chant: 'Chant-off', keytowel: 'Key AND Towel',
  };
  return METAS.get(id)?.title ?? t[id];
}

// ------------------------------------------------------------------ Lanyard Kit corkboard

export function kitScreen(app: App, onClose: () => void): Screen {
  let sel: string | null = null;
  const items = KIT_ON_MAP;
  const cols = 3;
  const rowsN = Math.ceil(items.length / cols);
  const cellH = 46;
  const rectFor = (f: Frame): Rect => app.ui.cardRect(f, 30 + rowsN * (cellH + 2) + 30 + 32, 180);
  const cellRect = (r: Rect, i: number): Rect => {
    const cw = Math.floor((r.w - 12 - 4) / cols);
    return { x: r.x + 6 + (i % cols) * (cw + 2), y: r.y + 28 + Math.floor(i / cols) * (cellH + 2), w: cw, h: cellH };
  };
  let sc: Screen | null = null;
  const close = (): void => {
    sc?.close();
    onClose();
  };
  sc = pushScreen(app, {
    modal: true,
    draw: (ctx, _t, f) => {
      const r = rectFor(f);
      panel(ctx, r, PAL.wood[2], { hi: PAL.wood[3], lo: PAL.wood[0], shadow: true });
      fill(ctx, r.x + 1, r.y + 1, r.w - 2, 22, PAL.ui.chip);
      const have = loadSave().kit;
      const n = items.filter((k) => have.includes(k.id)).length;
      drawText(ctx, KIT_COPY.boardTitle.toUpperCase(), r.x + 8, r.y + 8, PAL.marker[2]);
      const prog = `${n} of ${items.length}`;
      drawText(ctx, prog, r.x + r.w - 8 - textWidth(prog), r.y + 8, PAL.paper);
    },
    hits: (f) => {
      const r = rectFor(f);
      const have = loadSave().kit;
      const hs: HitSpec[] = items.map((k, i) => ({
        id: `kit-${k.id}`,
        rect: cellRect(r, i),
        label: have.includes(k.id) ? k.name : 'Not found yet',
        variant: 'secondary',
        unpainted: true,
        onPress: () => (sel = k.id),
      }));
      hs.push({ id: 'kit-close', rect: { x: r.x + 6, y: r.y + r.h - 30, w: r.w - 12, h: 25 }, label: 'Done', variant: 'primary', onPress: close });
      return hs;
    },
    top: (ctx, _t, f) => {
      const r = rectFor(f);
      const have = loadSave().kit;
      items.forEach((k, i) => {
        const c = cellRect(r, i);
        const got = have.includes(k.id);
        panel(ctx, c, got ? (sel === k.id ? PAL.marker[3] : PAL.paper) : PAL.wood[1], { hi: got ? PAL.path[3] : PAL.wood[2] });
        // a pin
        fill(ctx, c.x + (c.w >> 1) - 1, c.y + 1, 3, 3, PAL.ui.bad);
        if (got) {
          const [a, b] = KIT_ICON[k.id] ?? [PAL.marker[1], INK];
          panel(ctx, { x: c.x + (c.w >> 1) - 7, y: c.y + 5, w: 14, h: 9 }, a);
          fill(ctx, c.x + (c.w >> 1) - 5, c.y + 8, 10, 2, b);
          wrapText(k.name, c.w - 4).slice(0, 2).forEach((l, j) => centredText(ctx, l, c.x + (c.w >> 1), c.y + 19 + j * 11, INK));
        } else {
          // where to look, whole words in the body font (play-test: "COMMON RD" in the tiny font);
          // the tiny font only for a word too wide for the cell even on its own line
          const sign = locationById(k.location).sign;
          let where = wrapText(sign, c.w - 4);
          const body = where.length <= 2 && where.every((l) => textWidth(l) <= c.w - 4);
          if (!body) where = wrapText(sign, c.w - 4, TINY).slice(0, 2);
          const two = where.length > 1;
          centredText(ctx, KIT_COPY.emptySlot, c.x + (c.w >> 1), c.y + (two ? 5 : 8), PAL.wood[3], { scale: 2 });
          where.forEach((l, j) => centredText(ctx, l, c.x + (c.w >> 1), c.y + (two ? 23 : 29) + j * (body ? 10 : 7), PAL.wood[3], body ? {} : { font: TINY }));
        }
      });
      const capY = r.y + 28 + rowsN * (cellH + 2) + 2;
      const it = sel ? items.find((k) => k.id === sel) : null;
      const got = it && have.includes(it.id);
      const cap = got ? it.caption : 'Walk over things on campus to clip them on.';
      panel(ctx, { x: r.x + 6, y: capY, w: r.w - 12, h: 26 }, PAL.paper);
      wrapText(cap, r.w - 20).slice(0, 2).forEach((l, j) => drawText(ctx, l, r.x + 10, capY + 3 + j * 10, INK));
    },
  });
  return {
    close,
    get closed() {
      return sc?.closed ?? true;
    },
  };
}

const KIT_ICON: Record<string, [string, string]> = {
  towel: [PAL.paper, PAL.flyer[2]], 'key-tag': [PAL.marker[1], PAL.metal[1]], fifty: [PAL.flyer[1], PAL.marker[0]],
  'lanyard-sleeve': [PAL.you[2], PAL.you[1]], 'policy-book': [PAL.ui.bad, PAL.paper], 'red-cup': [PAL.ui.cupRed, PAL.paper],
  flyer: [PAL.flyer[3], PAL.flyer[5]], notepad: [PAL.paper, PAL.media[1]], 'hecs-badge': [PAL.unity[0], PAL.unity[2]],
  'cog-leg': [PAL.wood[2], PAL.wood[0]], nameplate: [PAL.wood[3], INK], 'atm-sign': [PAL.paper, PAL.flyer[0]],
};

// ------------------------------------------------------------------ bingo card

export function bingoScreen(app: App, onClose: () => void): Screen {
  let sel = 12;
  const cell = 34;
  const rectFor = (f: Frame): Rect => app.ui.cardRect(f, 28 + 5 * (cell - 4) + 4 + 30 + 32, 180);
  const cellRect = (r: Rect, i: number): Rect => {
    const x0 = r.x + Math.floor((r.w - 5 * cell - 4) / 2);
    return { x: x0 + (i % 5) * (cell + 1), y: r.y + 28 + Math.floor(i / 5) * (cell - 3), w: cell, h: cell - 4 };
  };
  let sc: Screen | null = null;
  const close = (): void => {
    sc?.close();
    onClose();
  };
  sc = pushScreen(app, {
    modal: true,
    draw: (ctx, _t, f) => {
      const r = rectFor(f);
      card(ctx, r);
      fill(ctx, r.x + 1, r.y + 1, r.w - 2, 22, PAL.ui.chip);
      drawText(ctx, BINGO_UI.title.toUpperCase(), r.x + 8, r.y + 8, PAL.marker[2]);
      const s = loadSave();
      const pins = s.bingo.pins ? `★ ${s.bingo.pins}` : '';
      if (pins) drawText(ctx, pins, r.x + r.w - 8 - textWidth(pins), r.y + 8, PAL.marker[2]);
    },
    hits: (f) => {
      const r = rectFor(f);
      const card0 = currentCard();
      const hs: HitSpec[] = card0.map((sq, i) => ({ id: `bingo-${i}`, rect: cellRect(r, i), label: sq.label, variant: 'ghost', unpainted: true, onPress: () => (sel = i) }));
      hs.push({ id: 'bingo-close', rect: { x: r.x + 6, y: r.y + r.h - 30, w: r.w - 12, h: 25 }, label: 'Done', variant: 'primary', onPress: close });
      return hs;
    },
    top: (ctx, t, f) => {
      const r = rectFor(f);
      const card0 = currentCard();
      const ticked = loadSave().bingo.ticked;
      card0.forEach((sq, i) => {
        const c = cellRect(r, i);
        const on = isTicked(card0, ticked, i);
        panel(ctx, c, on ? PAL.ui.note : i === sel ? PAL.marker[3] : PAL.ui.paperDim, { border: i === sel ? PAL.ui.accentDark : INK });
        // wrapped at spaces only (content gives a shorter `cell` text where a word is too wide);
        // a line that still does not fit is drawn condensed (no letter gaps), never cut mid-word
        const { lines } = cellLines(sq, c.w - 2);
        const shown = lines.slice(0, 4);
        const y0 = c.y + Math.floor((c.h - shown.length * 6) / 2);
        shown.forEach((l, j) => {
          if (textWidth(l, TINY) <= c.w - 2) centredText(ctx, l, c.x + (c.w >> 1), y0 + j * 6, INK, { font: TINY });
          else drawCondensed(ctx, l, c.x + (c.w >> 1), y0 + j * 6, INK);
        });
        if (on && !sq.free) {
          // a stamped tick in the corner
          fill(ctx, c.x + c.w - 9, c.y + 1, 8, 8, PAL.ui.good);
          drawText(ctx, '✓', c.x + c.w - 9, c.y + 1, PAL.paper);
        }
      });
      const sq = card0[sel];
      const by = r.y + 28 + 5 * (cell - 3) + 3;
      panel(ctx, { x: r.x + 6, y: by, w: r.w - 12, h: 26 }, PAL.paper);
      const txt = sq ? `${sq.label}${isTicked(card0, ticked, sel) ? '  ✓' : ''}` : BINGO_UI.hint;
      wrapText(txt, r.w - 20).slice(0, 1).forEach((l) => drawText(ctx, l, r.x + 10, by + 4, INK));
      {
        const hint = wrapText(BINGO_UI.hint, r.w - 20);
        drawText(ctx, hint.length > 1 ? `${BINGO_UI.hint.split('. ')[0]}.` : hint[0] ?? '', r.x + 10, by + 14, PAL.metal[0]);
      }
      void t;
    },
  });
  return {
    close,
    get closed() {
      return sc?.closed ?? true;
    },
  };
}

export { GRADE_LABELS, BODY };
