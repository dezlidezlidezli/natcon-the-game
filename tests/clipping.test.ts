/** Clipping guards that need no browser: label placement, text fitting, and copy that must fit. */
import { describe, expect, it } from 'vitest';
import { BODY, fitText, textFits, textWidth, wrapText } from '../src/view/render/font';
import { placeLabel, type TagRect } from '../src/view/render/tags';
import { METAS } from '../src/minigames/registry';
import { createRng } from '../src/sim/rng';
import { STAGE_W } from '../src/sim/minigame';

const hit = (a: TagRect, b: TagRect): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

describe('placeLabel', () => {
  it('never overlaps another label and never leaves the bounds', () => {
    const rng = createRng(11);
    const bounds: TagRect = { x: 2, y: 1, w: 240, h: 500 };
    for (let round = 0; round < 200; round++) {
      const placed: TagRect[] = [];
      for (let i = 0; i < 30; i++) {
        const w = 20 + Math.floor(rng.next() * 90);
        // a crowd: everyone wants the same few rows, some anchors are off screen
        const spot = placeLabel(-40 + Math.floor(rng.next() * 320), -30 + Math.floor(rng.next() * 120), w, 11, placed, bounds);
        if (!spot) continue;
        expect(spot.x).toBeGreaterThanOrEqual(bounds.x);
        expect(spot.y).toBeGreaterThanOrEqual(bounds.y);
        expect(spot.x + spot.w).toBeLessThanOrEqual(bounds.x + bounds.w);
        expect(spot.y + spot.h).toBeLessThanOrEqual(bounds.y + bounds.h);
        for (const q of placed) expect(hit(spot, q)).toBe(false);
        placed.push(spot);
      }
    }
  });

  it('hides a label that cannot fit instead of drawing it over another', () => {
    const bounds: TagRect = { x: 0, y: 0, w: 50, h: 12 };
    const first = placeLabel(0, 0, 50, 11, [], bounds);
    expect(first).not.toBeNull();
    expect(placeLabel(0, 0, 50, 11, [first as TagRect], bounds)).toBeNull();
    expect(placeLabel(0, 0, 60, 11, [], bounds)).toBeNull();
  });
});

describe('fitText', () => {
  it('returns text that fits, with an ellipsis when cut', () => {
    for (const s of ['Dig out the $50', 'LAKESIDE LEDGER', 'Stay out of sight', 'x']) {
      for (const maxW of [0, 6, 20, 40, 80, 200]) {
        const out = fitText(s, maxW);
        expect(textWidth(out)).toBeLessThanOrEqual(maxW);
        if (textFits(s, maxW)) expect(out).toBe(s);
        else if (out) expect(out.endsWith('…')).toBe(true);
      }
    }
  });
});

describe('minigame copy fits the stage', () => {
  // Cards are at most the stage wide with 8 px padding each side; the pause sheet prints the
  // longest one-line form of the title.
  const INNER = STAGE_W - 16;
  for (const [id, meta] of METAS) {
    it(`${id}: pause-sheet title on one line, tutorial in at most 3 lines, no word wider than the card`, () => {
      expect(textFits(`PAUSED · ${meta.title.toUpperCase()}`, INNER, BODY)).toBe(true);
      const lines = wrapText(meta.tutorial.body, INNER);
      expect(lines.length).toBeLessThanOrEqual(3);
      for (const l of lines) expect(textWidth(l)).toBeLessThanOrEqual(INNER);
    });
  }
});
