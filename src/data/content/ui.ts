/**
 * Common UI copy: buttons, pause, settings, set-up, meters, install and browser prompts.
 * Pure data, plain ASCII, Australian spelling. Slots in braces: {n}, {name}, {amount}.
 * Lines meant for a small pixel font are kept at or under 60 characters.
 */

export const BUTTONS = {
  play: 'Play',
  notNow: 'Not now',
  again: 'Again',
  backToCampus: 'Back to campus',
  share: 'Share',
  resume: 'Resume',
  restart: 'Restart',
  campus: 'Campus',
  justPlay: 'Just play',
  done: 'Done',
  skip: 'Skip',
  close: 'Close',
  ok: 'OK',
  install: 'Install',
  copyLink: 'Copy link',
  linkCopied: 'Link copied',
  openInChrome: 'Open in Chrome',
  tapToPlay: 'Tap to play',
} as const;

export const TITLE_SCREEN = {
  title: 'NatCon: The Game',
  subtitle: 'A national conference, in miniature.',
  disclaimer: 'Satire. Affectionate. No real people. Every faction gets teased.',
} as const;

export const GRADES = {
  unanimous: 'Carried unanimously',
  carried: 'Carried',
  amended: 'Carried on amendment',
  lapsed: 'Lapsed',
} as const;

export const RESULT_CARD = {
  score: 'Score',
  best: 'Personal best',
  newBest: 'New personal best',
  numbersAdded: '+{n} Numbers',
  playedStamp: 'PLAYED',
} as const;

export const PAUSE_MENU = {
  title: 'Paused',
  subtitle: 'The floor is adjourned. Briefly.',
  resume: 'Resume',
  restart: 'Restart',
  campus: 'Back to campus',
  sound: 'Sound',
  settings: 'Settings',
  lanyardKit: 'Lanyard Kit',
  bingo: 'NatCon Bingo',
  autoPaused: 'Paused while you were away.',
} as const;

export const SETTINGS = {
  title: 'Settings',
  sound: 'Sound',
  music: 'Music',
  reduceMotion: 'Reduce motion',
  leftHanded: 'Left-handed',
  extraTime: '+50% time',
  holdToTap: 'Hold instead of mash',
  captions: 'Captions',
  install: 'Install the app',
  exportSave: 'Copy save code',
  importSave: 'Paste save code',
  importPrompt: 'Have a save code from the browser? Paste it here.',
  importOk: 'Save restored. Welcome back, delegate.',
  importBad: "That code didn't take. Nothing was changed.",
  changeFaction: 'Change faction and look',
  resetAll: 'Reset everything',
  resetConfirm: 'Reset bests, stamps, kit and bingo? This cannot be undone.',
  on: 'On',
  off: 'Off',
} as const;

export const SETUP = {
  title: 'Accreditation',
  subtitle: 'Who are you here with? Flavour only. No perks.',
  factionPrompt: 'Pick a faction',
  otherPrompt: 'Other: pick one',
  justPlayHint: 'Picks a faction for you at random.',
  namePrompt: 'Name (optional)',
  namePlaceholder: 'Delegate',
  lookPrompt: 'Look (optional)',
  look: { skin: 'Skin', hair: 'Hair', glasses: 'Glasses', tote: 'Tote bag' },
  confirm: 'Collect lanyard',
  skip: 'Skip',
  lanyardPreview: 'DELEGATE',
  observerLanyard: 'OBSERVER',
  mediaLanyard: 'MEDIA',
} as const;

/**
 * @deprecated No longer used for names anywhere in the hub or content (owner rule "no real
 * individuals"). Kept ONLY because src/minigames/media/sim.ts still imports it to consume its seeded
 * RNG draw (its result is discarded for HEADLINE_NAME_RULE.fallback); delete with that import.
 */
export const NAME_SYLLABLES = {
  start: ['Bri', 'Cal', 'Dar', 'Fen', 'Jal', 'Kip', 'Lor', 'Nim', 'Pel', 'Quin', 'Ros', 'Tav', 'Wil', 'Yar', 'Zel'],
  end: ['bo', 'da', 'ek', 'ie', 'ko', 'la', 'mo', 'ny', 'per', 'quo', 'rin', 'sy', 'to', 'vy', 'wen', 'zo'],
} as const;

/**
 * Share card (N1). No personal names at all (owner rule "no real individuals": a rolled
 * syllable name could land on a real person's nickname), only a role word.
 */
export const SHARE_CARD = {
  title: '{TITLE}: {GRADE}',
  line: 'A delegate scored {n} at NatCon.',
  nameRule: 'role-word-only',
  allowTypedName: false,
} as const;

export const NUMBERS = {
  label: 'Numbers',
  hud: 'Numbers: {n}',
  hint: 'The numbers are the numbers. It only goes up.',
} as const;

/** Per-visit Deposit (R6). Starts at $50, never below $0, never saved. */
export const DEPOSIT = {
  label: 'Deposit',
  hud: 'Deposit: ${amount}',
  start: 50,
  leaving: 'Deposit returned: ${amount}',
  leavingFull: 'Deposit returned: $50. In full. Remarkable.',
  leavingNone: 'Deposit returned: $0. FedLiving thanks you for your contribution.',
  dockToast: '-${amount}: {reason}',
} as const;

export interface DepositReason {
  id: string;
  /** Whole dollars docked. */
  amount: number;
  /** Short reason for the toast and result card, at most 32 characters. */
  reason: string;
  /** Which minigame docks it (X11 is not in the first release). */
  from: string;
}

export const DEPOSIT_REASONS = [
  { id: 'fiddled-sleeve', amount: 15, reason: 'Fiddled lanyard sleeve', from: 'checkin' },
  { id: 'three-twenties', amount: 10, reason: "3 x $20: we'll hold the $60", from: 'checkin' },
  { id: 'no-towel', amount: 25, reason: 'Towel not returned', from: 'keytowel' },
  { id: 'no-key', amount: 25, reason: 'Room key not returned', from: 'keytowel' },
  { id: 'missed-bus', amount: 10, reason: 'Missed the bus (V/Line fare)', from: 'keytowel' },
  { id: 'vape-callout', amount: 30, reason: 'Vape set off the fire alarm', from: 'later (X11)' },
] as const satisfies readonly DepositReason[];

export const DOOR_CARD = {
  playedStamp: 'PLAYED',
  best: 'Best: {n}',
  noBest: 'Not yet played',
  /** For scenery buildings and doors not built yet. */
  openingSoon: {
    title: 'Opening soon',
    body: 'This session has been moved to a later date. As usual.',
    sign: 'OPENING SOON',
  },
} as const;

export const BINGO_UI = {
  title: 'NatCon Bingo',
  hint: 'Ticks itself as things happen. Never pauses a game.',
  line: 'Carried!',
  full: 'Bingo! Bingo!',
  pin: 'BINGO',
  newCard: 'Fresh card dealt.',
  cardsDone: 'Full cards: {n}',
} as const;

export const TOASTS = {
  offlineReady: 'Offline ready. Quorum not required.',
  updateReady: 'New version ready. Tap to reload on campus.',
  savedLocal: 'Saved on this device.',
} as const;

/** Install prompt (shown after a first result, never mid-play, dismissible). */
export const INSTALL = {
  cardTitle: 'Take it home',
  cardBody: 'Full screen, offline, and your stamps stay put.',
  notNow: 'Not now',
  never: "Don't ask again",
  android: {
    button: 'Install',
    noPrompt: 'Open the browser menu, then Install app or Add to Home screen.',
  },
  ios: {
    title: 'Add to Home Screen',
    steps: [
      'Tap Share (or the ... menu, then Share).',
      'Scroll down and tap Add to Home Screen.',
      'Leave Open as Web App switched on.',
      'Tap Add. Then open it from your Home Screen.',
    ],
    progressWarning: "Your progress won't move across by itself. Copy your save code first.",
  },
  installed: 'Installed. You are now a delegate for life.',
} as const;

/** In-app browser (Instagram, Messenger and friends): a slim, non-blocking top banner. */
export const IN_APP_BANNER = {
  text: 'For the full game and to install, open this in your browser.',
  ios: 'Tap ... (or the share icon), then Open in Safari.',
  android: 'Tap Open in Chrome, or use the menu.',
  progressNote: "Progress here won't carry over. Copy your save code first.",
  dismiss: 'Got it',
} as const;

/** Landscape on a phone: overlay and pause. */
export const ROTATE_OVERLAY = {
  title: 'Portrait, please',
  body: 'Turn your phone upright. The floor will wait. Just this once.',
} as const;

export const ACCESSIBILITY = {
  holdHint: 'Hold to repeat',
  mirrorHint: 'Controls mirrored for left hand',
  extraTimeHint: 'Every round gets half as long again.',
} as const;
