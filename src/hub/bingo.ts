/**
 * NatCon Bingo (H8) card logic. Pure: no DOM, no three.js (tested in tests/hub.test.ts).
 * A card is dealt from the content squares, seeded by the install's bingo seed and the number of
 * full cards so far. The free square sits in the centre.
 */
import { createRng } from '../sim/rng';
import { BINGO_SQUARES, FREE_SQUARE, BINGO_CARD } from '../data/content/bingo';
import { TINY, textWidth } from '../view/render/font';

export interface Square {
  id: string;
  label: string;
  /** Shorter grid-cell text (content `cell`), when the label has a word too wide for a cell. */
  cell?: string;
  moments: readonly string[];
  free?: boolean;
}

export const DEALABLE: readonly Square[] = BINGO_SQUARES as readonly Square[];

export const FREE: Square = { id: FREE_SQUARE.id, label: FREE_SQUARE.label, moments: [], free: true };

/** Deal a 5 x 5 card (25 squares, free centre). Same seed and card number = same card. */
export function dealCard(seed: number, cardNo: number): Square[] {
  const rng = createRng(((seed >>> 0) ^ Math.imul(cardNo + 1, 0x9e3779b1)) >>> 0);
  const picks = rng.shuffle(DEALABLE).slice(0, BINGO_CARD.size * BINGO_CARD.size - 1);
  picks.splice(BINGO_CARD.freeIndex, 0, FREE);
  return picks;
}

/** The 12 lines of a 5 x 5 card (indices). */
export const LINES: readonly number[][] = (() => {
  const n = BINGO_CARD.size;
  const out: number[][] = [];
  for (let r = 0; r < n; r++) out.push([...Array(n)].map((_, c) => r * n + c));
  for (let c = 0; c < n; c++) out.push([...Array(n)].map((_, r) => r * n + c));
  out.push([...Array(n)].map((_, i) => i * n + i));
  out.push([...Array(n)].map((_, i) => i * n + (n - 1 - i)));
  return out;
})();

export function isTicked(card: readonly Square[], ticked: readonly string[], i: number): boolean {
  const s = card[i];
  return !!s && (!!s.free || ticked.includes(s.id));
}

export function completeLines(card: readonly Square[], ticked: readonly string[]): number[][] {
  return LINES.filter((l) => l.every((i) => isTicked(card, ticked, i)));
}

export interface TickOutcome {
  /** Square ids newly ticked by this moment. */
  ticked: string[];
  /** Lines newly completed. */
  lines: number[][];
  /** The whole card is now complete. */
  full: boolean;
}

/** Apply a moment to a card. Mutates `ticked` (the list of ticked square ids). */
export function applyMoment(card: readonly Square[], ticked: string[], key: string): TickOutcome {
  const before = completeLines(card, ticked).length;
  const newly: string[] = [];
  for (const s of card) {
    if (s.free || ticked.includes(s.id)) continue;
    if (s.moments.includes(key)) {
      ticked.push(s.id);
      newly.push(s.id);
    }
  }
  if (!newly.length) return { ticked: [], lines: [], full: false };
  const now = completeLines(card, ticked);
  const lines = now.length > before ? now.filter((l) => l.some((i) => newly.includes((card[i] as Square).id))) : [];
  const full = card.every((_, i) => isTicked(card, ticked, i));
  return { ticked: newly, lines, full };
}

/**
 * A bingo cell's lines (tiny font, upper case): wrapped at spaces only, never mid-word; a word
 * still too wide may break after its own hyphen. Words join on a line only within `maxW - 2` (a
 * pixel clear of the cell border each side); a single word may use the full `maxW`. `fits` is
 * false when a line is still wider than `maxW` (the caller draws it condensed) or there are more
 * than `maxLines` lines. Commas are dropped (the tiny font has none).
 * (Play-test: "SANDWI-CH", "BICOMM-IT" from mid-word hyphenation.)
 */
export function cellLines(sq: Pick<Square, 'label' | 'cell'>, maxW: number, maxLines = 4): { lines: string[]; fits: boolean } {
  const words: string[] = [];
  for (const w of (sq.cell ?? sq.label).toUpperCase().replace(/,/g, '').split(/\s+/).filter(Boolean)) {
    if (textWidth(w, TINY) <= maxW || !w.slice(0, -1).includes('-')) words.push(w);
    else words.push(...w.split(/(?<=-)(?!$)/));
  }
  const lines: string[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    const glue = last !== undefined && !last.endsWith('-') ? ' ' : '';
    if (last !== undefined && textWidth(last + glue + w, TINY) <= maxW - 2) lines[lines.length - 1] = last + glue + w;
    else lines.push(w);
  }
  return { lines, fits: lines.length <= maxLines && lines.every((l) => textWidth(l, TINY) <= maxW) };
}
