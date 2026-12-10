/**
 * HUD layout on the UI grid, pure so tests can check it at every width: the Games / Menu buttons
 * in the top-right corner and the guide chip on the left, which never runs under the buttons.
 */
import { fitText, textWidth } from '../view/render/font';

export interface HudRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const HUD_BTN_W = 40;

/** The last HUD rects handed out (UI grid units), read by the screen audit under ?probe=1. */
export const HUD_PROBE: {
  safe: HudRect | null;
  games: HudRect | null;
  menu: HudRect | null;
  chip: HudRect | null;
  chipText: string;
  /** The guide's edge arrow (when drawn this frame) and the door card (the enter prompt). */
  arrow: HudRect | null;
  door: HudRect | null;
} = { safe: null, games: null, menu: null, chip: null, chipText: '', arrow: null, door: null };
(globalThis as unknown as { __natconHud?: typeof HUD_PROBE }).__natconHud = HUD_PROBE;
export const CHIP_PAD = 8;

/** The Games and Menu buttons for a safe rect (left-handed swaps them, same area). */
export function hudButtonRects(s: HudRect, leftHand = false): { games: HudRect; menu: HudRect } {
  const r1 = { x: s.x + s.w - HUD_BTN_W * 2 - 3, y: s.y, w: HUD_BTN_W, h: 24 };
  const r2 = { x: s.x + s.w - HUD_BTN_W, y: s.y, w: HUD_BTN_W, h: 24 };
  const out = leftHand ? { games: r2, menu: r1 } : { games: r1, menu: r2 };
  HUD_PROBE.safe = s;
  HUD_PROBE.games = out.games;
  HUD_PROBE.menu = out.menu;
  return out;
}

/**
 * The guide chip's text and rect: the name and distance if they fit left of the buttons, else the
 * name alone, else the name shortened with an ellipsis.
 */
export function guideChip(s: HudRect, name: string, tail: string): { text: string; rect: HudRect } {
  const maxW = s.w - HUD_BTN_W * 2 - 3 - 4; // keep a 4 px gap to the first button
  const fits = (t: string): boolean => textWidth(t) + CHIP_PAD <= maxW;
  let text = `${name} ▶ ${tail}`;
  if (!fits(text)) {
    // shorten the name but keep the distance; if too little of the name is left, drop the distance
    const short = fitText(name, maxW - CHIP_PAD - textWidth(` ▶ ${tail}`));
    text = short.length >= 8 ? `${short} ▶ ${tail}` : fits(name) ? name : fitText(name, maxW - CHIP_PAD);
  }
  const rect = { x: s.x, y: s.y + 4, w: textWidth(text) + CHIP_PAD, h: 13 };
  HUD_PROBE.chip = rect;
  HUD_PROBE.chipText = text;
  return { text, rect };
}
