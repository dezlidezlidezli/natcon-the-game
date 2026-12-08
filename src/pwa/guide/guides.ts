// Install walkthroughs per platform: the exact steps, the icons for the written list, and the
// animation shots. Browser menus change between versions; labels marked [?] in
// docs/PWA_DEVICE_TESTS.md must be checked on real devices, so the long texts name alternatives.
// Pure data + functions (no DOM) so scripts/render-guide-videos.mjs can use it in Node.

import type { GuideId, SafariLayout } from '../platform';
import type { Chrome, Guide, GuideStep, Overlay, Shot } from './scene';

export type IconName = 'share' | 'more' | 'add' | 'toggle' | 'kebab' | 'burger' | 'copy' | 'compass';

export interface StepDef extends GuideStep {
  /** Full sentence for the written list. */
  long: string;
  icons: IconName[];
}

export interface GuideDef extends Guide {
  /** Heading on the sheet. */
  heading: string;
  /** One line under the heading. */
  intro: string;
  steps: StepDef[];
  /** Whether the phone animation is meaningful for this guide. */
  animated: boolean;
  /** Key of the pre-rendered PiP video (public/guide/<key>.mp4|webm), if one exists. */
  video: string | null;
}

export interface GuideParams {
  id: GuideId;
  layout: SafariLayout;
  toggle: boolean | 'maybe';
  /** App name for in-app browser texts. */
  appName?: string;
}

const none: Overlay = { kind: 'none' };
const tap = (chrome: Chrome, overlay: Overlay, target: Shot['target'], dur = 1.6): Shot => ({ chrome, overlay, target, act: 'tap', dur });

const SHARE_SCROLL = (chrome: Chrome): Shot => ({
  chrome,
  overlay: { kind: 'share', scroll: 'anim' },
  target: 'home-row',
  act: 'scroll',
  dur: 2.8,
});

function iosTail(chrome: Chrome, toggle: boolean | 'maybe'): StepDef[] {
  const steps: StepDef[] = [
    {
      caption: 'Scroll down. Tap Add to Home Screen.',
      long: 'Scroll down the list and tap Add to Home Screen. Not there? Tap Edit Actions or More at the bottom of the list.',
      icons: ['add'],
      shots: [SHARE_SCROLL(chrome), tap(chrome, { kind: 'share', scroll: 'end' }, 'home-row', 1.2)],
    },
  ];
  if (toggle) {
    steps.push({
      caption: toggle === true ? 'Leave Open as Web App on.' : 'Open as Web App? Leave it on.',
      long:
        (toggle === true ? 'Leave Open as Web App switched on.' : 'If you see Open as Web App, leave it switched on.') +
        ' Off makes a plain bookmark: no full screen, no offline.',
      icons: ['toggle'],
      shots: [{ chrome, overlay: { kind: 'ios-add', toggle: true }, target: 'toggle', act: 'point', dur: 2.2 }],
    });
  }
  steps.push(
    {
      caption: 'Tap Add.',
      long: 'Tap Add at the top right.',
      icons: [],
      shots: [tap(chrome, { kind: 'ios-add', toggle: !!toggle }, 'add', 1.6)],
    },
    {
      caption: 'Open NatCon from your Home Screen.',
      long: 'Open NatCon from your Home Screen. It runs full screen and works offline.',
      icons: [],
      shots: [{ chrome, overlay: { kind: 'home' }, target: 'icon', act: 'point', dur: 2.2 }],
    },
  );
  return steps;
}

function androidTail(chrome: Chrome, dialogTitle: string, ok: string): StepDef[] {
  return [
    {
      caption: `Tap ${ok[0] + ok.slice(1).toLowerCase()}.`,
      long: `Confirm with ${ok[0] + ok.slice(1).toLowerCase()}. If you are asked to choose, pick Install, not Create shortcut.`,
      icons: [],
      shots: [tap(chrome, { kind: 'dialog', title: dialogTitle, ok }, 'ok', 1.6)],
    },
    {
      caption: 'Open NatCon from your home screen.',
      long: 'Open NatCon from your home screen or app drawer. It runs full screen and works offline.',
      icons: [],
      shots: [{ chrome, overlay: { kind: 'home' }, target: 'icon', act: 'point', dur: 2.2 }],
    },
  ];
}

const INTRO = 'Full screen. Works offline. Your saves stay put.';
const IOS_INTRO = 'Add it to your Home Screen. Full screen, works offline, saves stay put.';

export function videoKey(p: GuideParams): string | null {
  switch (p.id) {
    case 'ios-safari':
      return `ios-safari-${p.layout}-${p.toggle === true ? 't' : p.toggle === 'maybe' ? 'm' : 'n'}`;
    case 'ios-chrome':
    case 'ios-firefox':
    case 'ios-edge':
      return `${p.id}-${p.toggle === true ? 't' : p.toggle === 'maybe' ? 'm' : 'n'}`;
    default:
      return null;
  }
}

/** Every guide variant that gets a pre-rendered video (iPhone browsers, where PiP can help). */
export const VIDEO_VARIANTS: GuideParams[] = [
  { id: 'ios-safari', layout: 'compact', toggle: true },
  { id: 'ios-safari', layout: 'bottom', toggle: true },
  { id: 'ios-safari', layout: 'bottom', toggle: false },
  { id: 'ios-safari', layout: 'top', toggle: true },
  { id: 'ios-safari', layout: 'top', toggle: false },
  { id: 'ios-chrome', layout: 'bottom', toggle: 'maybe' },
  { id: 'ios-firefox', layout: 'bottom', toggle: 'maybe' },
  { id: 'ios-edge', layout: 'bottom', toggle: 'maybe' },
];

/** Seconds each step is on screen: long enough to read in a floating window. Step 1 (the button
 * to find while the page is still visible) holds longest. */
export const FIRST_STEP_SECONDS = 6;
export const STEP_SECONDS = 3.5;

/** Stretch each step's shots proportionally to the target hold time. */
function paced(steps: StepDef[]): StepDef[] {
  return steps.map((s, i) => {
    const total = s.shots.reduce((t, sh) => t + sh.dur, 0);
    if (!total) return s;
    const k = (i === 0 ? FIRST_STEP_SECONDS : STEP_SECONDS) / total;
    return { ...s, shots: s.shots.map((sh) => ({ ...sh, dur: Math.round(sh.dur * k * 100) / 100 })) };
  });
}

export function buildGuide(p: GuideParams): GuideDef {
  const base = (heading: string, intro: string, steps: StepDef[], animated = true): GuideDef => ({
    id: p.id,
    heading,
    intro,
    steps: paced(steps),
    animated,
    video: animated ? videoKey(p) : null,
  });

  switch (p.id) {
    case 'ios-safari': {
      if (p.layout === 'compact') {
        const c: Chrome = 'ios-compact';
        return base('Install NatCon', IOS_INTRO, [
          {
            caption: 'Tap ••• then Share.',
            long: 'Tap the ••• button beside the address bar, then tap Share.',
            icons: ['more', 'share'],
            shots: [
              tap(c, none, 'more', 1.5),
              tap(c, { kind: 'menu', items: ['SHARE', 'ADD BOOKMARK', 'COPY', 'NEW TAB'], hi: 0, from: 'bottom-right' }, 'item', 1.5),
            ],
          },
          ...iosTail(c, p.toggle),
        ]);
      }
      const c: Chrome = p.layout === 'top' ? 'ios-top' : 'ios-bottom';
      return base('Install NatCon', IOS_INTRO, [
        {
          caption: 'Tap Share.',
          long: 'Tap the Share button in the toolbar (the square with an arrow).',
          icons: ['share'],
          shots: [tap(c, none, 'share', 1.8)],
        },
        ...iosTail(c, p.toggle),
      ]);
    }
    case 'ios-chrome': {
      const c: Chrome = 'ios-chrome';
      return base('Install NatCon', IOS_INTRO, [
        {
          caption: 'Tap Share in the address bar.',
          long: 'Tap the Share icon at the right of the address bar. No icon there? Tap ••• and then Share.',
          icons: ['share', 'more'],
          shots: [tap(c, none, 'share', 1.8)],
        },
        ...iosTail(c, p.toggle),
      ]);
    }
    case 'ios-firefox': {
      const c: Chrome = 'ios-firefox';
      return base('Install NatCon', IOS_INTRO, [
        {
          caption: 'Tap the menu, then Share.',
          long: 'Tap the menu button (three lines), then Share.',
          icons: ['burger', 'share'],
          shots: [
            tap(c, none, 'more', 1.5),
            tap(c, { kind: 'menu', items: ['SHARE', 'BOOKMARKS', 'HISTORY', 'SETTINGS'], hi: 0, from: 'bottom-sheet' }, 'item', 1.5),
          ],
        },
        ...iosTail('ios-firefox', p.toggle),
      ]);
    }
    case 'ios-edge': {
      const c: Chrome = 'ios-edge';
      return base('Install NatCon', IOS_INTRO, [
        {
          caption: 'Tap ••• then Share.',
          long: 'Tap ••• in the middle of the bottom bar, then Share.',
          icons: ['more', 'share'],
          shots: [
            tap(c, none, 'more', 1.5),
            tap(c, { kind: 'menu', items: ['SHARE', 'FAVORITES', 'HISTORY', 'SETTINGS'], hi: 0, from: 'bottom-sheet' }, 'item', 1.5),
          ],
        },
        ...iosTail(c, p.toggle),
      ]);
    }
    case 'ios-other': {
      const c: Chrome = 'ios-bottom';
      return base('Install NatCon', IOS_INTRO, [
        {
          caption: 'Find Share and tap it.',
          long: "Find your browser's Share button (in the toolbar or its menu) and tap it. No Add to Home Screen there? Open this page in Safari.",
          icons: ['share', 'more'],
          shots: [tap(c, none, 'share', 1.8)],
        },
        ...iosTail(c, p.toggle),
      ]);
    }
    case 'android-native':
    case 'android-chrome':
    case 'android-other': {
      const c: Chrome = 'and-chrome';
      return base('Install NatCon', INTRO, [
        {
          caption: 'Tap the menu, top right.',
          long: 'Tap the browser menu (three dots, top right).',
          icons: ['kebab'],
          shots: [tap(c, none, 'more', 1.6)],
        },
        {
          caption: 'Tap Add to Home screen.',
          long: 'Tap Add to Home screen. It may say Install app instead.',
          icons: ['add'],
          shots: [tap(c, { kind: 'menu', items: ['NEW TAB', 'HISTORY', 'DOWNLOADS', 'ADD TO HOME SCREEN'], hi: 3, from: 'top-right' }, 'item', 1.8)],
        },
        ...androidTail(c, 'INSTALL APP', 'INSTALL'),
      ]);
    }
    case 'android-samsung': {
      const c: Chrome = 'and-samsung';
      return base('Install NatCon', INTRO, [
        {
          caption: 'Tap the menu, bottom right.',
          long: 'Tap the menu button (three lines, bottom right). Or tap the install icon in the address bar if you see one.',
          icons: ['burger'],
          shots: [tap(c, none, 'more', 1.6)],
        },
        {
          caption: 'Tap Add page to.',
          long: 'Tap Add page to.',
          icons: ['add'],
          shots: [tap(c, { kind: 'menu', items: ['ADD PAGE TO', 'DOWNLOADS', 'HISTORY', 'SETTINGS'], hi: 0, from: 'bottom-sheet' }, 'item', 1.6)],
        },
        {
          caption: 'Tap Home screen.',
          long: 'Tap Home screen.',
          icons: [],
          shots: [tap(c, { kind: 'menu', items: ['BOOKMARKS', 'QUICK ACCESS', 'HOME SCREEN'], hi: 2, from: 'bottom-sheet' }, 'item', 1.6)],
        },
        ...androidTail(c, 'ADD TO HOME SCREEN', 'ADD'),
      ]);
    }
    case 'android-firefox': {
      const c: Chrome = 'and-firefox';
      return base('Install NatCon', INTRO, [
        {
          caption: 'Tap the menu (three dots).',
          long: 'Tap the menu (three dots) next to the address bar, at the top or bottom.',
          icons: ['kebab'],
          shots: [tap(c, none, 'more', 1.6)],
        },
        {
          caption: 'Tap Add to Home screen.',
          long: 'Tap Add app to Home screen (or Install, or Add to Home screen).',
          icons: ['add'],
          shots: [tap(c, { kind: 'menu', items: ['NEW TAB', 'BOOKMARKS', 'ADD TO HOME SCREEN', 'SETTINGS'], hi: 2, from: 'bottom-right' }, 'item', 1.8)],
        },
        ...androidTail(c, 'ADD TO HOME SCREEN', 'ADD'),
      ]);
    }
    case 'android-edge': {
      const c: Chrome = 'and-edge';
      return base('Install NatCon', INTRO, [
        {
          caption: 'Tap ••• at the bottom.',
          long: 'Tap ••• in the middle of the bottom bar.',
          icons: ['more'],
          shots: [tap(c, none, 'more', 1.6)],
        },
        {
          caption: 'Tap Add to phone.',
          long: 'Tap Add to phone (or Add to Home screen).',
          icons: ['add'],
          shots: [tap(c, { kind: 'menu', items: ['ADD TO PHONE', 'SHARE', 'HISTORY', 'SETTINGS'], hi: 0, from: 'bottom-sheet' }, 'item', 1.6)],
        },
        ...androidTail(c, 'ADD TO PHONE', 'INSTALL'),
      ]);
    }
    case 'inapp-ios': {
      const app = p.appName && p.appName !== 'app' ? p.appName : 'this app';
      return base(
        `Can't install inside ${app}`,
        `${app[0].toUpperCase() + app.slice(1)} opens links in its own viewer, which can't add apps to your Home Screen. Open NatCon in Safari first.`,
        [
          {
            caption: 'Tap ••• or the compass.',
            long: 'Tap ••• (top or bottom corner) or the compass icon.',
            icons: ['more', 'compass'],
            shots: [],
          },
          {
            caption: 'Open in Safari.',
            long: 'Choose Open in Safari or Open in browser. Then come back here and tap Install app.',
            icons: [],
            shots: [],
          },
        ],
        false,
      );
    }
    case 'inapp-android': {
      const app = p.appName && p.appName !== 'app' ? p.appName : 'this app';
      return base(
        `Can't install inside ${app}`,
        `${app[0].toUpperCase() + app.slice(1)} opens links in its own viewer, which can't install apps. Open NatCon in Chrome first.`,
        [
          {
            caption: 'Tap the menu.',
            long: 'Tap the menu (three dots, top right).',
            icons: ['kebab'],
            shots: [],
          },
          {
            caption: 'Open in browser.',
            long: 'Choose Open in Chrome or Open in browser. Then tap Install app there.',
            icons: [],
            shots: [],
          },
        ],
        false,
      );
    }
    case 'desktop-native':
      return base('Install NatCon', 'NatCon is built for phones, but it installs here too.', [], false);
    case 'mac-safari':
      return base(
        'Add NatCon to your Dock',
        'NatCon is built for phones. On this Mac:',
        [
          { caption: 'File, Add to Dock.', long: 'In the menu bar choose File, then Add to Dock.', icons: [], shots: [] },
          { caption: 'Click Add.', long: 'Click Add.', icons: [], shots: [] },
        ],
        false,
      );
    case 'desktop-other':
    default:
      return base(
        'Best on your phone',
        'NatCon is built for phones. Open this link on your phone, then install it from there.',
        [],
        false,
      );
  }
}
