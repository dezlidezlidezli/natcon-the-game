/** Result card wording and marks (src/view/kit/ui.ts): plain words, robust to custom grade labels. */
import { describe, expect, it } from 'vitest';
import { PressGuard, metaRows, resultMark, showNewBest } from '../src/view/kit/ui';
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

describe('card press guard (play-test: a pour landed on Replay as the card appeared)', () => {
  it('a finger held from gameplay through the card can never press it, however long', () => {
    const g = new PressGuard(0.8);
    g.show(10, 1); // card fully shown while a finger is still down from the pour
    expect(g.accepts(11)).toBe(false);
    expect(g.accepts(30)).toBe(false); // still the same press: never lifted
    g.lift(0);
    expect(g.accepts(30.1)).toBe(true); // a fresh press after the lift
  });

  it('rapid tapping at the button position from before the card appears: only a press after 0.8 s counts', () => {
    const g = new PressGuard(0.8);
    // taps every 0.15 s from t=9 (card not yet shown) up to t=12
    const fired: number[] = [];
    for (let t = 9; t < 12; t += 0.15) {
      if (t >= 10) g.show(10, 0);
      if (g.accepts(t)) fired.push(t);
      g.lift(0);
    }
    expect(fired.length).toBeGreaterThan(0);
    expect(Math.min(...fired)).toBeGreaterThanOrEqual(10.8);
  });

  it('lifting one of two fingers is not enough; every finger must come up', () => {
    const g = new PressGuard(0.4);
    g.show(0, 2);
    g.lift(1);
    expect(g.accepts(1)).toBe(false);
    g.lift(0);
    expect(g.accepts(1)).toBe(true);
  });

  it('nothing is accepted before the card is shown, and the intro uses the shorter 0.4 s', () => {
    const g = new PressGuard(0.4);
    expect(g.accepts(100)).toBe(false);
    g.show(5, 0);
    expect(g.accepts(5.3)).toBe(false);
    expect(g.accepts(5.4)).toBe(true);
    g.show(50, 1); // a second show() never re-arms or moves the clock
    expect(g.accepts(5.5)).toBe(true);
  });
});
