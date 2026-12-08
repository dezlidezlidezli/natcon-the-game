import { describe, expect, it } from 'vitest';
import { defaultSafariLayout, detectPlatform, hasWebAppToggle, pickGuide, type GuideId, type Platform } from './platform';
import { canAskAgain, MAX_ASKS, type InstallState } from './store';

interface Row {
  name: string;
  ua: string;
  touch?: number;
  expect: Partial<Platform>;
  guide: GuideId;
  nativeGuide?: GuideId;
}

const ROWS: Row[] = [
  {
    name: 'iPhone Safari 17',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    expect: { os: 'ios', osVersion: 17, browser: 'safari', inApp: null, isMobile: true },
    guide: 'ios-safari',
  },
  {
    name: 'iPhone Safari 26 (OS token frozen at 18_6)',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
    expect: { os: 'ios', osVersion: 26, browser: 'safari', browserVersion: 26 },
    guide: 'ios-safari',
  },
  {
    name: 'iPad Safari desktop-class UA',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
    touch: 5,
    expect: { os: 'ipados', osVersion: 18, browser: 'safari', appleMobile: true },
    guide: 'ios-safari',
  },
  {
    name: 'Mac Safari (no touch)',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
    touch: 0,
    expect: { os: 'macos', browser: 'safari', isMobile: false },
    guide: 'mac-safari',
  },
  {
    name: 'Chrome on iOS',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.6367.88 Mobile/15E148 Safari/604.1',
    expect: { os: 'ios', browser: 'chrome', browserVersion: 124, inApp: null },
    guide: 'ios-chrome',
  },
  {
    name: 'Firefox on iOS',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/125.0 Mobile/15E148 Safari/605.1.15',
    expect: { os: 'ios', browser: 'firefox', browserVersion: 125 },
    guide: 'ios-firefox',
  },
  {
    name: 'Edge on iOS',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/124.0.2478.50 Mobile/15E148 Safari/605.1.15',
    expect: { os: 'ios', browser: 'edge', browserVersion: 124 },
    guide: 'ios-edge',
  },
  {
    name: 'DuckDuckGo on iOS',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15',
    expect: { os: 'ios', inApp: null },
    guide: 'ios-other', // generic Share > Add to Home Screen steps
  },
  {
    name: 'Instagram on iOS',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 334.0.4.32.98 (iPhone15,3; iOS 17_5; en_AU; en; scale=3.00; 1290x2796; 609335133)',
    expect: { os: 'ios', browser: 'webview', inApp: 'Instagram' },
    guide: 'inapp-ios',
  },
  {
    name: 'Facebook on iOS',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/466.0.0.39.106;FBBV/600000000;FBDV/iPhone15,3;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]',
    expect: { os: 'ios', inApp: 'Facebook' },
    guide: 'inapp-ios',
  },
  {
    name: 'Messenger on iOS',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 LightSpeed [FBAN/MessengerLiteForiOS;FBAV/460.0.0.36.108;FBBV/598000000;FBDV/iPhone15,3;FBMD/iPhone;FBSN/iOS;FBSV/17.5]',
    expect: { inApp: 'Messenger' },
    guide: 'inapp-ios',
  },
  {
    name: 'TikTok on iOS',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_34.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/AU',
    expect: { inApp: 'TikTok' },
    guide: 'inapp-ios',
  },
  {
    name: 'LinkedIn on iOS',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]/9.29.1',
    expect: { inApp: 'LinkedIn' },
    guide: 'inapp-ios',
  },
  {
    name: 'Generic iOS WKWebView',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    expect: { inApp: 'app', browser: 'webview' },
    guide: 'inapp-ios',
  },
  {
    name: 'Android Chrome',
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.82 Mobile Safari/537.36',
    expect: { os: 'android', osVersion: 14, browser: 'chrome', browserVersion: 124, inApp: null, isMobile: true },
    guide: 'android-chrome',
    nativeGuide: 'android-native',
  },
  {
    name: 'Android Chrome reduced UA',
    ua: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    expect: { os: 'android', browser: 'chrome' },
    guide: 'android-chrome',
  },
  {
    name: 'Samsung Internet',
    ua: 'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
    expect: { os: 'android', browser: 'samsung', browserVersion: 25 },
    guide: 'android-samsung',
    nativeGuide: 'android-native',
  },
  {
    name: 'Firefox Android',
    ua: 'Mozilla/5.0 (Android 14; Mobile; rv:125.0) Gecko/125.0 Firefox/125.0',
    expect: { os: 'android', browser: 'firefox', browserVersion: 125 },
    guide: 'android-firefox',
  },
  {
    name: 'Edge Android',
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36 EdgA/124.0.2478.64',
    expect: { os: 'android', browser: 'edge' },
    guide: 'android-edge',
  },
  {
    name: 'Opera Android',
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Mobile Safari/537.36 OPR/81.0.4292.78',
    expect: { os: 'android', browser: 'opera' },
    guide: 'android-other',
  },
  {
    name: 'Instagram on Android',
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A.240405.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.6367.82 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android (34/14; 420dpi; 1080x2400; Google/google; Pixel 8; shiba; shiba; en_AU; 595416123)',
    expect: { os: 'android', inApp: 'Instagram', browser: 'webview' },
    guide: 'inapp-android',
  },
  {
    name: 'Facebook on Android',
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A.240405.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.6367.82 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/460.0.0.48.109;]',
    expect: { inApp: 'Facebook' },
    guide: 'inapp-android',
  },
  {
    name: 'Android System WebView',
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A.240405.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.6367.82 Mobile Safari/537.36',
    expect: { inApp: 'app', browser: 'webview' },
    guide: 'inapp-android',
  },
  {
    name: 'Desktop Chrome Windows',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    expect: { os: 'windows', browser: 'chrome', isMobile: false },
    guide: 'desktop-other',
    nativeGuide: 'desktop-native',
  },
  {
    name: 'Desktop Edge',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.2478.80',
    expect: { os: 'windows', browser: 'edge' },
    guide: 'desktop-other',
  },
  {
    name: 'Desktop Firefox Linux',
    ua: 'Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0',
    expect: { os: 'linux', browser: 'firefox' },
    guide: 'desktop-other',
  },
  {
    name: 'ChromeOS',
    ua: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    expect: { os: 'chromeos', browser: 'chrome' },
    guide: 'desktop-other',
  },
];

describe('detectPlatform', () => {
  for (const r of ROWS) {
    it(r.name, () => {
      const p = detectPlatform({ userAgent: r.ua, maxTouchPoints: r.touch ?? (/iPhone|Android/.test(r.ua) ? 5 : 0) });
      expect(p).toMatchObject(r.expect);
      expect(pickGuide(p, false)).toBe(r.guide);
      if (r.nativeGuide) expect(pickGuide(p, true)).toBe(r.nativeGuide);
    });
  }

  it('picks Compact Safari layout on iOS 26 and the bottom bar before', () => {
    const s26 = detectPlatform({ userAgent: ROWS[1].ua, maxTouchPoints: 5 });
    const s17 = detectPlatform({ userAgent: ROWS[0].ua, maxTouchPoints: 5 });
    expect(defaultSafariLayout(s26)).toBe('compact');
    expect(defaultSafariLayout(s17)).toBe('bottom');
    expect(hasWebAppToggle(s26)).toBe(true);
    expect(hasWebAppToggle(s17)).toBe(false);
    expect(hasWebAppToggle(detectPlatform({ userAgent: ROWS[4].ua }))).toBe('maybe');
  });

  it('never treats an in-app browser as installable', () => {
    for (const r of ROWS.filter((x) => x.guide.startsWith('inapp'))) {
      const p = detectPlatform({ userAgent: r.ua });
      expect(pickGuide(p, true)).toMatch(/^inapp/);
    }
  });
});

describe('re-ask rules', () => {
  const DAY = 86_400_000;
  const base: InstallState = { v: 1, completions: 1, asks: 0, dismissCount: 0, lastDismissAt: 0, neverAsk: false, installed: false };
  it('asks the first time', () => expect(canAskAgain(base, 0)).toBe(true));
  it('waits 7, 14, then 30 days', () => {
    const t0 = 1_000 * DAY;
    for (const [n, days] of [
      [1, 7],
      [2, 14],
    ] as const) {
      const s = { ...base, asks: n, dismissCount: n, lastDismissAt: t0 };
      expect(canAskAgain(s, t0 + (days - 1) * DAY)).toBe(false);
      expect(canAskAgain(s, t0 + days * DAY)).toBe(true);
    }
    expect(canAskAgain({ ...base, asks: 2, dismissCount: 3, lastDismissAt: t0 }, t0 + 29 * DAY)).toBe(false);
    expect(canAskAgain({ ...base, asks: 2, dismissCount: 3, lastDismissAt: t0 }, t0 + 30 * DAY)).toBe(true);
  });
  it('stops after the maximum, on never-ask and once installed', () => {
    expect(canAskAgain({ ...base, asks: MAX_ASKS }, 0)).toBe(false);
    expect(canAskAgain({ ...base, neverAsk: true }, 0)).toBe(false);
    expect(canAskAgain({ ...base, installed: true }, 0)).toBe(false);
  });
});
