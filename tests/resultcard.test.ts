/** Result card wording and marks (src/view/kit/ui.ts): plain words, robust to custom grade labels. */
import { describe, expect, it } from 'vitest';
import { ButtonPresses, PressGuard, metaRows, resultMark, showNewBest } from '../src/view/kit/ui';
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

describe('card buttons fire on pointer-up inside the button (not on a synthetic click)', () => {
  it('quick drag then tap: the tap fires on its own pointer-up, with no click needed', () => {
    const g = new PressGuard(0.8);
    const p = new ButtonPresses();
    g.show(10, 0);
    // a quick drag elsewhere on the card (pointer 1) ends at 11.00 ...
    g.lift(0);
    // ... and a tap on Back to campus begins 50 ms later (pointer 2)
    expect(p.down('res-campus', 2, g.accepts(11.05))).toBe(true);
    g.lift(0);
    expect(p.up('res-campus', 2, true)).toBe(true);
    // the drag's pointer never pressed the button, so its release never fires it
    expect(p.up('res-campus', 1, true)).toBe(false);
  });

  it('a press must begin on the same button and end inside it', () => {
    const p = new ButtonPresses();
    expect(p.up('res-again', 5, true)).toBe(false); // began elsewhere, released on the button
    p.down('res-again', 6, true);
    expect(p.up('res-again', 6, false)).toBe(false); // slid off before release
    p.down('res-again', 7, true);
    p.cancel('res-again', 7);
    expect(p.up('res-again', 7, true)).toBe(false); // cancelled (scroll, system gesture)
    p.down('res-again', 8, true);
    expect(p.down('res-again', 9, true)).toBe(false); // a second finger does not steal the press
    expect(p.up('res-again', 9, true)).toBe(false);
    expect(p.up('res-again', 8, true)).toBe(true);
  });

  it('a press the guard refused when it began never fires, even if released after the delay', () => {
    const g = new PressGuard(0.8);
    const p = new ButtonPresses();
    g.show(10, 0);
    p.down('res-again', 1, g.accepts(10.3));
    expect(g.accepts(11)).toBe(true);
    expect(p.up('res-again', 1, true)).toBe(false);
  });
});
