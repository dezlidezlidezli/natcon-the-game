/** Bingo grid cells (src/hub/bingo.ts cellLines): every square fits its cell without breaking a word. */
import { describe, expect, it } from 'vitest';
import { DEALABLE, FREE, cellLines } from '../src/hub/bingo';
import { TINY, textWidth } from '../src/view/render/font';

// screens.ts: 34 px cells, text inside a 1 px border (32 px), at most 4 tiny lines
const CELL_W = 32;

describe('bingo cells (play-test: "SANDWI-CH", "BICOMM-IT" split mid-word)', () => {
  it('every square wraps at spaces (or after its own hyphen) into at most 4 lines that fit', () => {
    const bad: string[] = [];
    for (const sq of [...DEALABLE, FREE]) {
      const { lines, fits } = cellLines(sq, CELL_W);
      if (!fits) bad.push(`${sq.id}: ${lines.join(' / ')}`);
      // no letters lost or reordered: the lines rejoin to the cell text
      const text = (sq.cell ?? sq.label).toUpperCase().replace(/,/g, '').replace(/\s+/g, ' ');
      // every letter has a tiny-font glyph (no '?' stand-ins)
      for (const ch of lines.join('')) expect(TINY[ch], `${sq.id}: '${ch}'`).toBeDefined();
      expect(lines.join(' ').replace(/- /g, '-')).toBe(text);
    }
    expect(bad).toEqual([]);
  });

  it('never splits a word that has no hyphen; a hyphenated word may break after the hyphen', () => {
    expect(cellLines({ label: 'Is BizComm a sandwich?' }, CELL_W).lines).toContain('SANDWICH?');
    expect(cellLines({ label: 'Is BizComm a sandwich?' }, CELL_W).fits).toBe(false);
    expect(cellLines({ label: 'Two-pronged approach' }, CELL_W).lines).toEqual(['TWO-', 'PRONGED', 'APPROACH']);
    expect(cellLines({ label: 'Quiet time, mate' }, CELL_W).lines).toEqual(['QUIET', 'TIME', 'MATE']);
  });

  it('cell texts stay short (at most 22 characters)', () => {
    for (const sq of DEALABLE) {
      if (!sq.cell) continue;
      expect(sq.cell.length, sq.id).toBeLessThanOrEqual(22);
      expect(textWidth(sq.cell.toUpperCase(), TINY)).toBeGreaterThan(0);
    }
  });
});
