import { describe, expect, it } from 'vitest';
import { chromeHeight, guessSafariLayout, type LayoutMetrics } from './layoutguess';

// Plausible (uncalibrated) iPhone portrait measurements in CSS px.
const base = (o: Partial<LayoutMetrics>): LayoutMetrics => ({
  iosMajor: 26,
  screenHeight: 844,
  innerHeight: 844,
  visualViewportHeight: null,
  safeAreaTop: 0,
  safeAreaBottom: 34,
  standalone: false,
  ...o,
});

const ROWS: Array<[string, Partial<LayoutMetrics>, string, string]> = [
  // name, metrics, layout, confidence
  ['iOS 26 Compact: page runs under status bar and floating bar', { iosMajor: 26, innerHeight: 844, safeAreaTop: 47 }, 'compact', 'high'],
  ['iOS 26 Compact, page below status bar, slim bar', { iosMajor: 26, innerHeight: 770 }, 'compact', 'high'],
  ['iOS 26 switched to Bottom (classic bars)', { iosMajor: 26, innerHeight: 664 }, 'bottom', 'medium'],
  ['iOS 26 switched to Top with tall chrome', { iosMajor: 26, innerHeight: 600 }, 'top', 'medium'],
  ['iOS 26, bars near the slim/classic boundary', { iosMajor: 26, innerHeight: 730 }, 'compact', 'medium'],
  ['iOS 26, classic-ish but near the boundary: version wins, low', { iosMajor: 26, innerHeight: 710 }, 'compact', 'low'],
  ['iOS 18 Bottom, bars expanded at load', { iosMajor: 18, innerHeight: 664 }, 'bottom', 'high'],
  ['iOS 17 Bottom on iPhone SE (667 screen)', { iosMajor: 17, screenHeight: 667, innerHeight: 548 }, 'bottom', 'high'],
  ['iOS 18 Bottom on Pro Max (932 screen)', { iosMajor: 18, screenHeight: 932, innerHeight: 746 }, 'bottom', 'high'],
  ['iOS 18 but bars already collapsed (slim)', { iosMajor: 18, innerHeight: 790 }, 'bottom', 'low'],
  ['iOS 18 with very tall chrome: Top', { iosMajor: 18, innerHeight: 590 }, 'top', 'medium'],
  ['iOS 14: address bar on top', { iosMajor: 14, innerHeight: 664 }, 'top', 'medium'],
  ['Unknown version, slim bars', { iosMajor: null, innerHeight: 800 }, 'compact', 'medium'],
  ['Unknown version, classic bars', { iosMajor: null, innerHeight: 664 }, 'bottom', 'medium'],
  ['visualViewport preferred over innerHeight', { iosMajor: 18, innerHeight: 844, visualViewportHeight: 664 }, 'bottom', 'high'],
  ['Standalone: version default, low', { iosMajor: 26, standalone: true }, 'compact', 'low'],
  ['Landscape / nonsense numbers: version default, low', { iosMajor: 18, screenHeight: 390, innerHeight: 300 }, 'bottom', 'low'],
];

describe('guessSafariLayout', () => {
  for (const [name, m, layout, confidence] of ROWS) {
    it(name, () => {
      const g = guessSafariLayout(base(m));
      expect({ layout: g.layout, confidence: g.confidence }).toEqual({ layout, confidence });
      expect(g.reason.length).toBeGreaterThan(5);
    });
  }

  it('subtracts the status bar only when the page does not run under it', () => {
    expect(chromeHeight(base({ innerHeight: 664 }))).toBe(133);
    expect(chromeHeight(base({ innerHeight: 760, safeAreaTop: 59 }))).toBe(84);
  });
});
