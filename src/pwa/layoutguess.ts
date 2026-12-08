// Best guess at where Safari's address bar is on an iPhone, so the install guide can preselect the
// right walkthrough. A page cannot ask Safari for its layout; we combine two weak signals:
//
// 1. iOS major version (dominant): Safari 26 defaults to Compact, iOS 15-18 to Bottom, older iOS has
//    the address bar on top.
// 2. Height taken by browser chrome, measured at load before any scroll collapses the bars:
//      bars = screenHeight - pageHeight - statusBar
//    pageHeight = visualViewport height (else innerHeight). statusBar = 0 when the page already
//    extends under the status bar (safe-area-inset-top > 0), else STATUS_BAR_PX (the inset is then
//    not reported; 20 px on home-button iPhones).
//
// UNCALIBRATED thresholds (CSS px, portrait iPhone). Measure with ?probe=1 on real phones and
// adjust (docs/PWA_DEVICE_TESTS.md):
//
//   bars <= 70        "slim":    Compact (one floating bar; the page runs behind it)
//   71 .. 169         "classic": Bottom or Top: both take ~110-140 px (address bar + toolbar +
//                                home indicator), so height cannot tell them apart
//   >= 170            "tall":    Top (address bar on top plus a full toolbar), weak evidence
//
// Height only overrides the version when it clearly disagrees (MARGIN px past the boundary);
// otherwise the version wins with low confidence.

export type SafariLayoutGuess = 'compact' | 'bottom' | 'top';

export interface LayoutMetrics {
  iosMajor: number | null;
  screenHeight: number;
  innerHeight: number;
  visualViewportHeight?: number | null;
  safeAreaTop: number;
  safeAreaBottom: number;
  standalone: boolean;
}

export interface LayoutGuess {
  layout: SafariLayoutGuess;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
}

/** Status bar when not reported: 47 px on Face ID iPhones, 20 px on home-button ones (screen <= 736). */
export const STATUS_BAR_PX = 47;
export const STATUS_BAR_HOME_BUTTON_PX = 20;
export const SLIM_MAX = 70;
export const TALL_MIN = 170;
export const MARGIN = 25;

type HeightClass = 'slim' | 'classic' | 'tall';

export function chromeHeight(m: LayoutMetrics): number {
  const page = m.visualViewportHeight && m.visualViewportHeight > 0 ? m.visualViewportHeight : m.innerHeight;
  const status = m.safeAreaTop > 0 ? 0 : m.screenHeight <= 736 ? STATUS_BAR_HOME_BUTTON_PX : STATUS_BAR_PX;
  return Math.round(m.screenHeight - page - status);
}

function classify(bars: number): { cls: HeightClass; clear: boolean } {
  if (bars <= SLIM_MAX) return { cls: 'slim', clear: bars <= SLIM_MAX - MARGIN };
  if (bars >= TALL_MIN) return { cls: 'tall', clear: bars >= TALL_MIN + MARGIN };
  return { cls: 'classic', clear: bars >= SLIM_MAX + MARGIN && bars <= TALL_MIN - MARGIN };
}

function versionDefault(v: number | null): SafariLayoutGuess | null {
  if (v === null) return null;
  if (v >= 26) return 'compact';
  if (v >= 15) return 'bottom';
  return 'top';
}

const agrees = (layout: SafariLayoutGuess, cls: HeightClass): boolean =>
  (layout === 'compact' && cls === 'slim') || (layout !== 'compact' && cls === 'classic') || (layout === 'top' && cls === 'tall');

export function guessSafariLayout(m: LayoutMetrics): LayoutGuess {
  const byVersion = versionDefault(m.iosMajor);
  const fallback = byVersion ?? 'bottom';
  // Installed / landscape / nonsense numbers: nothing to measure.
  const plausible = !m.standalone && m.screenHeight >= 480 && m.innerHeight > 0 && m.innerHeight <= m.screenHeight + 1;
  if (!plausible) {
    return { layout: fallback, confidence: 'low', reason: m.standalone ? 'standalone: no browser bars to measure' : 'no usable measurement' };
  }
  const bars = chromeHeight(m);
  const { cls, clear } = classify(bars);
  const h = `bars ${bars}px (${cls}${clear ? '' : ', near a threshold'})`;

  if (byVersion === null) {
    const layout: SafariLayoutGuess = cls === 'slim' ? 'compact' : cls === 'tall' ? 'top' : 'bottom';
    return { layout, confidence: clear ? 'medium' : 'low', reason: `unknown iOS version; ${h}` };
  }
  if (agrees(byVersion, cls)) {
    // Classic height cannot separate Bottom from Top, so it only half-confirms those.
    const conf = !clear ? 'medium' : byVersion === 'compact' ? 'high' : cls === 'tall' || byVersion === 'bottom' ? 'high' : 'medium';
    return { layout: byVersion, confidence: conf, reason: `iOS ${m.iosMajor} default ${byVersion}; ${h} agrees` };
  }
  if (!clear) {
    return { layout: byVersion, confidence: 'low', reason: `iOS ${m.iosMajor} default ${byVersion}; ${h} unclear` };
  }
  // Height clearly disagrees with the version default.
  if (byVersion === 'compact') {
    // iOS 26 switched to Bottom or Top: Bottom is the closer relative of the old default.
    return { layout: cls === 'tall' ? 'top' : 'bottom', confidence: 'medium', reason: `iOS ${m.iosMajor}, but ${h}: not Compact` };
  }
  if (cls === 'slim') {
    // Before iOS 26 there is no Compact; slim bars mean they were already collapsed. Keep the default.
    return { layout: byVersion, confidence: 'low', reason: `iOS ${m.iosMajor} default ${byVersion}; ${h} (bars collapsed?)` };
  }
  return { layout: 'top', confidence: 'medium', reason: `iOS ${m.iosMajor}, but ${h}: address bar on top` };
}

/** Reads the metrics from the page. Call early (at load), before anything scrolls. */
export function measureLayoutMetrics(iosMajor: number | null, standalone: boolean): LayoutMetrics {
  let top = 0;
  let bottom = 0;
  try {
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    top = parseFloat(cs.paddingTop) || 0;
    bottom = parseFloat(cs.paddingBottom) || 0;
    probe.remove();
  } catch {
    /* ignore */
  }
  // Test hook: e2e scripts inject realistic iPhone numbers (Chromium emulation has no bars).
  const fake = (window as unknown as { __natconLayoutMetrics?: Partial<LayoutMetrics> }).__natconLayoutMetrics;
  return {
    iosMajor,
    screenHeight: screen.height,
    innerHeight: window.innerHeight,
    visualViewportHeight: fake ? null : (window.visualViewport?.height ?? null),
    safeAreaTop: top,
    safeAreaBottom: bottom,
    standalone,
    ...fake,
  };
}
