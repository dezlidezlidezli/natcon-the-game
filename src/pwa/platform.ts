// Platform detection and install-guide selection. Pure functions (no DOM access) so they can be
// unit tested over a table of real user agents (platform.test.ts). User agents drift, so every
// guide must still make sense when a guess is wrong (docs/PWA_ONBOARDING.md §1, §7).

export type OS = 'ios' | 'ipados' | 'android' | 'macos' | 'windows' | 'chromeos' | 'linux' | 'other';
export type Browser = 'safari' | 'chrome' | 'edge' | 'firefox' | 'samsung' | 'opera' | 'webview' | 'other';

export interface Platform {
  os: OS;
  /** Major OS version where the UA tells us (iOS from Safari's Version/ token when the OS token is frozen). */
  osVersion: number | null;
  browser: Browser;
  browserVersion: number | null;
  /** Name of the app whose embedded browser we are in, or null. */
  inApp: string | null;
  isMobile: boolean;
  /** iPhone/iPad, any browser: everything is WebKit, no install prompt event. */
  appleMobile: boolean;
}

export interface UAInput {
  userAgent: string;
  maxTouchPoints?: number;
}

const IAB_TOKENS: Array<[RegExp, string]> = [
  [/Instagram/i, 'Instagram'],
  [/FBAN\/Messenger|MessengerForiOS|MessengerLite|Orca-Android|FB_IAB\/Orca/i, 'Messenger'],
  [/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i, 'Facebook'],
  [/musical_ly|BytedanceWebview|TikTok|trill_|aweme/i, 'TikTok'],
  [/LinkedInApp/i, 'LinkedIn'],
  [/Snapchat/i, 'Snapchat'],
  [/Twitter for|TwitterAndroid|\bTwitter\//i, 'X'],
  [/Pinterest/i, 'Pinterest'],
  [/\bLine\//i, 'LINE'],
  [/MicroMessenger/i, 'WeChat'],
  [/Discord/i, 'Discord'],
  [/Barcelona|Threads/i, 'Threads'],
  [/\bGSA\//i, 'Google app'],
];

const num = (m: RegExpExecArray | null, i = 1): number | null => (m ? parseInt(m[i], 10) : null);

export function detectPlatform(input: UAInput): Platform {
  const ua = input.userAgent || '';
  const touch = input.maxTouchPoints ?? 0;

  let os: OS = 'other';
  let osVersion: number | null = null;
  if (/iPhone|iPod/.test(ua)) {
    os = 'ios';
    osVersion = num(/OS (\d+)[._]\d/.exec(ua));
  } else if (/iPad/.test(ua)) {
    os = 'ipados';
    osVersion = num(/OS (\d+)[._]\d/.exec(ua));
  } else if (/Macintosh/.test(ua) && touch > 1) {
    os = 'ipados'; // iPad asking for desktop sites
  } else if (/Android/.test(ua)) {
    os = 'android';
    osVersion = num(/Android (\d+)/.exec(ua));
  } else if (/CrOS/.test(ua)) os = 'chromeos';
  else if (/Macintosh|Mac OS X/.test(ua)) os = 'macos';
  else if (/Windows/.test(ua)) os = 'windows';
  else if (/Linux|X11/.test(ua)) os = 'linux';
  const appleMobile = os === 'ios' || os === 'ipados';

  let inApp: string | null = null;
  for (const [re, name] of IAB_TOKENS) {
    if (re.test(ua)) {
      inApp = name;
      break;
    }
  }

  let browser: Browser = 'other';
  let browserVersion: number | null = null;
  let m: RegExpExecArray | null;
  if ((m = /SamsungBrowser\/(\d+)/.exec(ua))) browser = 'samsung';
  else if ((m = /(?:EdgiOS|EdgA|Edg)\/(\d+)/.exec(ua))) browser = 'edge';
  else if ((m = /(?:OPR|OPT|OPiOS|OPX)\/(\d+)/.exec(ua))) browser = 'opera';
  else if ((m = /(?:FxiOS|Firefox)\/(\d+)/.exec(ua))) browser = 'firefox';
  else if ((m = /CriOS\/(\d+)/.exec(ua))) browser = 'chrome';
  else if (!inApp && /;\s?wv\)/.test(ua)) browser = 'webview';
  else if ((m = /(?:Chrome|Chromium)\/(\d+)/.exec(ua))) browser = 'chrome';
  else if ((m = /Version\/(\d+)[.\d]* (?:Mobile\/\S+ )?Safari\//.exec(ua))) browser = 'safari';
  else if (appleMobile && /AppleWebKit/.test(ua) && !/Safari\//.test(ua)) browser = 'webview';
  browserVersion = browser === 'webview' ? null : num(m);
  if (inApp) browser = 'webview';
  // Generic embedded views (an app's own WKWebView or Android System WebView).
  if (!inApp && browser === 'webview') inApp = 'app';

  // Safari 26 freezes the OS token in its UA at 18_x; Safari's own version tracks iOS since 26.
  if (appleMobile && browser === 'safari' && browserVersion && (osVersion === null || browserVersion > osVersion)) {
    osVersion = browserVersion;
  }
  if (os === 'ipados' && osVersion === null) osVersion = num(/Version\/(\d+)/.exec(ua));

  const isMobile = appleMobile || os === 'android' || /Mobi/.test(ua);
  return { os, osVersion, browser, browserVersion, inApp, isMobile, appleMobile };
}

/** Which install walkthrough to show. */
export type GuideId =
  | 'ios-safari'
  | 'ios-chrome'
  | 'ios-firefox'
  | 'ios-edge'
  | 'ios-other'
  | 'android-native'
  | 'android-chrome'
  | 'android-samsung'
  | 'android-firefox'
  | 'android-edge'
  | 'android-other'
  | 'inapp-ios'
  | 'inapp-android'
  | 'desktop-native'
  | 'mac-safari'
  | 'desktop-other';

/** Safari on iPhone: where the Share button lives. Not detectable from a page; the player picks. */
export type SafariLayout = 'compact' | 'bottom' | 'top';

export function pickGuide(p: Platform, nativePrompt: boolean): GuideId {
  if (p.inApp) return p.appleMobile ? 'inapp-ios' : p.os === 'android' ? 'inapp-android' : 'desktop-other';
  if (p.appleMobile) {
    switch (p.browser) {
      case 'safari':
        return 'ios-safari';
      case 'chrome':
        return 'ios-chrome';
      case 'firefox':
        return 'ios-firefox';
      case 'edge':
        return 'ios-edge';
      default:
        return 'ios-other';
    }
  }
  if (p.os === 'android') {
    if (nativePrompt) return 'android-native';
    switch (p.browser) {
      case 'chrome':
        return 'android-chrome';
      case 'samsung':
        return 'android-samsung';
      case 'firefox':
        return 'android-firefox';
      case 'edge':
        return 'android-edge';
      default:
        return 'android-other';
    }
  }
  if (nativePrompt) return 'desktop-native';
  if (p.os === 'macos' && p.browser === 'safari' && (p.browserVersion ?? 0) >= 17) return 'mac-safari';
  return 'desktop-other';
}

/** Best guess at the iPhone Safari layout: iOS 26 defaults to Compact, older iOS to the bottom bar. */
export function defaultSafariLayout(p: Platform): SafariLayout {
  if (p.os === 'ipados') return 'top';
  return (p.osVersion ?? 0) >= 26 ? 'compact' : 'bottom';
}

/** iOS 26 adds the "Open as Web App" switch to the Add to Home Screen sheet. */
export function hasWebAppToggle(p: Platform): boolean | 'maybe' {
  if (!p.appleMobile) return false;
  if (p.browser === 'safari') return (p.osVersion ?? 0) >= 26;
  return 'maybe'; // other iOS browsers do not report the iOS version reliably
}

/** Whether this platform can install at all from the current browser. */
export function canInstallHere(p: Platform, nativePrompt: boolean): boolean {
  if (p.inApp) return false;
  if (p.appleMobile) return true; // Safari since forever; Chrome/Firefox/Edge since iOS 16.4
  if (p.os === 'android') return true;
  return nativePrompt || (p.os === 'macos' && p.browser === 'safari');
}

export function isStandalone(): boolean {
  try {
    return (
      matchMedia('(display-mode: standalone)').matches ||
      matchMedia('(display-mode: fullscreen)').matches ||
      matchMedia('(display-mode: minimal-ui)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

export function currentPlatform(): Platform {
  return detectPlatform({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints });
}
