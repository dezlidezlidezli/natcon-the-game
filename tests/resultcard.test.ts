/** Result card wording and marks (src/view/kit/ui.ts): plain words, robust to custom grade labels. */
import { describe, expect, it } from 'vitest';
import { metaRows, resultMark, showNewBest } from '../src/view/kit/ui';
import { textWidth } from '../src/view/render/font';

describe('result card', () => {
  it('mark comes from stars only: 0 stars is a cross whatever the label says', () => {
    expect(resultMark('lapsed')).toBe('✗ ');
    expect(resultMark('amended')).toBe('✓ ');
    expect(resultMark('carried')).toBe('✓ ');
    expect(resultMark('unanimous')).toBe('✓ ');
  });

  it('never says "New best!" for a 0-star or 0-score round', () => {
    expect(showNewBest('lapsed', 120, true)).toBe(false);
    expect(showNewBest('carried', 0, true)).toBe(false);
    expect(showNewBest('carried', 120, false)).toBe(false);
    expect(showNewBest('amended', 120, true)).toBe(true);
  });

  it('explains points and deposit in plain words, and hides an unchanged deposit', () => {
    expect(metaRows(49, 50, 50)).toEqual([{ text: 'Conference points +49', tone: 'good' }]);
    expect(metaRows(49)).toHaveLength(1);
    expect(metaRows(12, 40, 50)).toEqual([
      { text: 'Conference points +12', tone: 'good' },
      { text: 'Room deposit $40 (-$10)', tone: 'bad' },
    ]);
  });

  it('rows fit the narrowest card (320 px wide screen: 172 - 16 px of text)', () => {
    for (const r of [...metaRows(9999, 0, 50), ...metaRows(9999, 40, 50)]) expect(textWidth(r.text)).toBeLessThanOrEqual(156);
  });
});
