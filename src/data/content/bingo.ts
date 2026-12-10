/**
 * NatCon Bingo (H8): squares and the moment vocabulary that ticks them. Pure data.
 *
 * Moment keys follow the core contract (src/sim/ids.ts MomentKey): `<minigameId>:<slug>` from a
 * minigame round, `hub:<slug>` from the hub. Slugs are kebab-case. Hub slugs start with a verb:
 *   hub:heard-<line>   the player heard a bark carrying that `moment` (see barks.ts)
 *   hub:visit-<place>  the player walked up to a landmark or secret
 *   hub:kit-<event>    Lanyard Kit progress
 *   hub:played-<what>  "played" stamps
 * Minigame agents: emit the slugs listed for your game in MINIGAME_MOMENTS (add to your
 * meta.moments with these exact slugs).
 */

import type { SourceTag } from './barks';

export type ContentMinigameId =
  | 'checkin' | 'cog' | 'bizcomm' | 'dining' | 'media'
  | 'punch' | 'quorum' | 'enbloc' | 'chant' | 'keytowel';

/** Slug -> description, per minigame. Keys become `<id>:<slug>`. */
export const MINIGAME_MOMENTS = {
  checkin: {
    'found-fifty': 'Handed over the real $50',
    'three-twenties': 'Paid with 3 x $20',
    'fiddled-sleeve': 'Fumbled the lanyard sleeve',
    'signed-code': 'Handed over the signed Code of Conduct',
    late: 'Missed check-in',
  },
  cog: {
    'signed-cog': 'Every faction signed the cog',
    'forged-signature': 'Traced a forged signature',
  },
  bizcomm: {
    'ate-motion': 'Ate a motion',
    'tore-motion': 'Tore up a motion',
    caught: 'Caught by the Chair (point of order)',
  },
  dining: {
    'hot-lunch': 'Reached the bain-marie while it was still hot',
    'bumped-back': 'Got bumped back a place',
    'exact-change': 'Paid a registration fee in exact change',
  },
  media: {
    'no-comment': 'Spotted by student media (no comment)',
    quoted: 'Got quoted (spotted twice)',
    unquoted: 'Reached the doors without being spotted',
  },
  punch: {
    'punch-1145': 'Someone yelled "Punch!" at 11:45',
    /** Still declared in punch/meta.ts (punch.test.ts keeps the two equal); the torch is gone, so no square uses it. */
    'torch-arrived': 'The security torch reached the window',
    'perfect-cup': 'Poured a cup exactly on the line',
  },
  quorum: {
    schrodinger: "Gauges level at the bell: Schrodinger's quorum",
    inquorate: 'Emptied the room below quorum',
    'stood-outside': 'A bloc stopped just outside the doors',
  },
  enbloc: {
    'moved-en-bloc': 'Moved a full tray en bloc',
    'whole-chapter': 'Moved a whole chapter in one bloc',
    'merged-duplicate': 'Merged a duplicate motion',
  },
  chant: {
    'six-seven': 'Hit the "Six seven!" bonus beat',
    'unity-forever': 'Chanted "Student Unity Forever"',
    'hecs-best': 'Chanted "HECS is best"',
    shame: 'Chanted "SHAME!"',
    'unity-up': 'Chanted "Unity up!"',
  },
  keytowel: {
    'both-returned': 'Handed back key AND towel',
    'no-towel': 'Handed back the key without the towel',
    'bus-horn': 'The bus horn sounded',
  },
} as const satisfies Record<ContentMinigameId, Record<string, string>>;

/** Hub moments the hub must emit. `hub:heard-*` keys also appear on barks (barks.ts `moment`). */
export const HUB_MOMENTS = {
  'heard-unity-up': 'Heard "Unity up!"',
  'heard-hecs-best': 'Heard "HECS is best!"',
  'heard-unity-forever': 'Heard "Student Unity Forever!"',
  'heard-feet-up': 'Heard Unity put their feet up',
  'heard-punch': 'Heard "Punch! It\'s 11:45!"',
  'heard-how-dare-you': 'Heard "Student media?! How dare you!"',
  'heard-on-the-menu': 'Heard "not at the table, on the menu"',
  'heard-two-pronged': 'Heard about the two-pronged approach',
  'heard-which-left': 'Heard "Which Left?"',
  'heard-cog-table': 'Heard the Left looking for its cog table',
  'heard-why-though': 'Heard "Why is that though?"',
  'heard-standing-outside': 'Heard SAlt standing outside',
  'heard-second-flyer': 'Was offered a second flyer',
  'heard-all-three': 'Heard all three Grassroots arrive',
  'heard-barely-meet': 'Heard "We don\'t bind. We barely meet."',
  'heard-where-sorry': 'Heard "Where\'s that, sorry?"',
  'heard-eats-paper': 'An observer asked if BizComm is a sandwich',
  'heard-any-seat': 'Heard the Lone Liberal look for a seat',
  'heard-drop-bear': 'Heard "Like spotting a drop bear."',
  'heard-nothing-happens': 'Heard "Nothing ever happens."',
  'heard-lions-den': 'Heard "Reporting from the lion\'s den."',
  'heard-anonymously': 'Was asked for an anonymous quote',
  'heard-be-kind': 'Was thanked for being kind',
  'heard-reaccreditation': 'Heard re-accreditation is quick. Ish.',
  'heard-hold-sixty': 'Heard "We\'ll hold the sixty."',
  'heard-quorum-anyone': 'Heard the Chair ask for quorum',
  'heard-quorum-possibly': 'Heard "Quorum is present. Possibly."',
  'heard-en-bloc': 'Heard a whole chapter moved en bloc',
  'heard-rescinded': 'Heard "Carried. ...Rescinded."',
  'heard-six-seven': 'Heard "Six seven!"',
  'heard-no-motion': 'Heard "What motion? There was no motion."',
  'heard-zero-of-418': 'Heard "Order paper: zero of 418."',
  'heard-quiet-time': 'Heard "Quiet time, mate."',
  'heard-where-towel': 'Heard "Key\'s great. Where\'s the towel?"',
  'heard-shame': 'Heard "SHAME!"',
  'heard-duck': 'Heckled by the duck',
  'visit-atm-sign': 'Walked up to the "To ATM" sign that points at bush',
  'visit-session-delayed': 'Read the SESSION DELAYED sign on the Auditorium',
  'visit-big-screen': 'Looked through the Auditorium windows at the big screen',
  'visit-water-tower': 'Found the water tower',
  'visit-footbridge': 'Crossed the footbridge on the hub',
  'kit-first': 'Clipped the first Lanyard Kit item',
  'kit-full': 'Completed the Lanyard Kit',
  'played-all': 'A "played" stamp on every door',
} as const satisfies Record<string, string>;

export interface BingoSquare {
  id: string;
  /** The square's full text (shown under the card when picked): at most 22 characters, plain ASCII. */
  label: string;
  /**
   * Shorter text printed in the grid cell when a word of `label` is too wide for it (tiny font,
   * 32 px; wraps at spaces only, or after a hyphen). tests/hubbingo.test.ts checks every cell.
   */
  cell?: string;
  /** The main moment that ticks the square. */
  key: string;
  /** Every moment that ticks the square (always includes `key`). Core shape. */
  moments: readonly string[];
  source: SourceTag;
  /** Only the centre square. */
  free?: true;
}

/** The free centre square. */
export const FREE_SQUARE = {
  id: 'sq-free',
  label: 'Nothing ever happens',
  key: 'hub:free',
  moments: [],
  source: 'reported 2025',
  free: true,
} as const satisfies BingoSquare;

export const BINGO_SQUARES = [
  // Check-in
  { id: 'sq-found-fifty', label: 'Found the $50', key: 'checkin:found-fifty', moments: ['checkin:found-fifty'], source: 'owner' },
  { id: 'sq-signed-code', label: 'Signed the Code', key: 'checkin:signed-code', moments: ['checkin:signed-code'], source: 'owner' },
  { id: 'sq-hold-sixty', label: "We'll hold the $60", key: 'checkin:three-twenties', moments: ['checkin:three-twenties', 'hub:heard-hold-sixty'], source: 'owner' },
  { id: 'sq-fiddled-sleeve', label: 'Fiddled the sleeve', key: 'checkin:fiddled-sleeve', moments: ['checkin:fiddled-sleeve'], source: 'owner' },
  // Cog the motions
  { id: 'sq-signed-cog', label: 'Signed the cog', key: 'cog:signed-cog', moments: ['cog:signed-cog'], source: 'reported 2025' },
  { id: 'sq-forged', label: 'Forged a signature', cell: 'Forged a name', key: 'cog:forged-signature', moments: ['cog:forged-signature'], source: 'owner' },
  // Business committee
  { id: 'sq-ate-motion', label: 'Ate a motion', key: 'bizcomm:ate-motion', moments: ['bizcomm:ate-motion'], source: 'owner' },
  { id: 'sq-tore-motion', label: 'Tore up a motion', key: 'bizcomm:tore-motion', moments: ['bizcomm:tore-motion'], source: 'owner' },
  { id: 'sq-no-motion', label: 'What motion?', key: 'bizcomm:caught', moments: ['bizcomm:caught', 'hub:heard-no-motion'], source: 'owner' },
  // Dining hall rush
  { id: 'sq-hot-lunch', label: 'Still-hot lunch', key: 'dining:hot-lunch', moments: ['dining:hot-lunch'], source: 'invented' },
  { id: 'sq-bumped', label: 'Bumped in the queue', key: 'dining:bumped-back', moments: ['dining:bumped-back'], source: 'invented' },
  { id: 'sq-exact-change', label: 'Exact change', key: 'dining:exact-change', moments: ['dining:exact-change'], source: 'invented' },
  // Avoid student media
  { id: 'sq-no-comment', label: 'No comment', key: 'media:no-comment', moments: ['media:no-comment'], source: 'reported 2025' },
  { id: 'sq-quoted-anon', label: 'Quoted anonymously', cell: 'Quoted anon.', key: 'media:quoted', moments: ['media:quoted', 'hub:heard-anonymously'], source: 'reported 2023' },
  { id: 'sq-unquoted', label: 'Made it unquoted', key: 'media:unquoted', moments: ['media:unquoted'], source: 'invented' },
  // Mix the punch
  { id: 'sq-punch-1145', label: 'Punch! at 11:45', key: 'punch:punch-1145', moments: ['punch:punch-1145', 'hub:heard-punch'], source: 'reported 2025' },
  { id: 'sq-perfect-cup', label: 'Ratio: classified', cell: 'Ratio: secret', key: 'punch:perfect-cup', moments: ['punch:perfect-cup'], source: 'invented' },
  // Quorum pull
  { id: 'sq-schrodinger', label: "Schrodinger's quorum", cell: 'Quorum? Maybe', key: 'quorum:schrodinger', moments: ['quorum:schrodinger', 'hub:heard-quorum-possibly'], source: 'reported 2025' },
  { id: 'sq-inquorate', label: 'Inquorate!', cell: 'No quorum!', key: 'quorum:inquorate', moments: ['quorum:inquorate'], source: 'reported 2025' },
  { id: 'sq-standing-outside', label: 'Standing outside', cell: 'Stood outside', key: 'quorum:stood-outside', moments: ['quorum:stood-outside', 'hub:heard-standing-outside'], source: 'reported 2025' },
  // En bloc rush
  { id: 'sq-en-bloc', label: 'Moved en bloc', key: 'enbloc:moved-en-bloc', moments: ['enbloc:moved-en-bloc'], source: 'reported 2025' },
  { id: 'sq-heard-en-bloc', label: 'Whole chapter en bloc', key: 'hub:heard-en-bloc', moments: ['hub:heard-en-bloc'], source: 'reported 2025' },
  { id: 'sq-whole-chapter', label: 'A whole chapter', key: 'enbloc:whole-chapter', moments: ['enbloc:whole-chapter'], source: 'reported 2025' },
  { id: 'sq-duplicate', label: 'Merged a duplicate', cell: 'Merged a dupe', key: 'enbloc:merged-duplicate', moments: ['enbloc:merged-duplicate'], source: 'reported 2025' },
  // Chant-off (and heard on the hub)
  { id: 'sq-six-seven', label: 'Six seven!', key: 'chant:six-seven', moments: ['chant:six-seven', 'hub:heard-six-seven'], source: 'reported 2025' },
  { id: 'sq-shame', label: 'SHAME!', key: 'hub:heard-shame', moments: ['hub:heard-shame', 'chant:shame'], source: 'reported 2025' },
  { id: 'sq-hecs-best', label: 'HECS is best', key: 'hub:heard-hecs-best', moments: ['hub:heard-hecs-best', 'chant:hecs-best'], source: 'reported 2025' },
  { id: 'sq-unity-forever', label: 'Student Unity Forever', key: 'hub:heard-unity-forever', moments: ['hub:heard-unity-forever', 'chant:unity-forever'], source: 'reported 2025' },
  { id: 'sq-unity-up', label: 'Unity up!', key: 'hub:heard-unity-up', moments: ['hub:heard-unity-up', 'chant:unity-up'], source: 'reported 2025' },
  // Key AND towel
  { id: 'sq-key-and-towel', label: 'Key AND towel', key: 'keytowel:both-returned', moments: ['keytowel:both-returned'], source: 'owner' },
  { id: 'sq-no-towel', label: 'No towel, no $50', key: 'keytowel:no-towel', moments: ['keytowel:no-towel', 'hub:heard-where-towel'], source: 'owner' },
  { id: 'sq-bus-horn', label: 'The bus horn', key: 'keytowel:bus-horn', moments: ['keytowel:bus-horn'], source: 'owner' },
  // Hub: heard (one or two per faction, kept even)
  { id: 'sq-feet-up', label: 'Feet up, numbers done', key: 'hub:heard-feet-up', moments: ['hub:heard-feet-up'], source: 'invented' },
  { id: 'sq-how-dare-you', label: 'How dare you!', key: 'hub:heard-how-dare-you', moments: ['hub:heard-how-dare-you'], source: 'reported 2024' },
  { id: 'sq-on-the-menu', label: 'On the menu', key: 'hub:heard-on-the-menu', moments: ['hub:heard-on-the-menu'], source: 'reported 2023' },
  { id: 'sq-two-pronged', label: 'Two-pronged approach', key: 'hub:heard-two-pronged', moments: ['hub:heard-two-pronged'], source: 'reported 2024' },
  { id: 'sq-which-left', label: 'Which Left?', key: 'hub:heard-which-left', moments: ['hub:heard-which-left', 'hub:heard-cog-table'], source: 'reported 2025' },
  { id: 'sq-why-though', label: 'Why is that though?', key: 'hub:heard-why-though', moments: ['hub:heard-why-though'], source: 'reported 2024' },
  { id: 'sq-second-flyer', label: 'Handed a second flyer', key: 'hub:heard-second-flyer', moments: ['hub:heard-second-flyer'], source: 'reported 2026' },
  { id: 'sq-all-three', label: 'All three made it', key: 'hub:heard-all-three', moments: ['hub:heard-all-three', 'hub:heard-barely-meet'], source: 'reported 2026' },
  { id: 'sq-where-sorry', label: "Where's that, sorry?", key: 'hub:heard-where-sorry', moments: ['hub:heard-where-sorry'], source: 'invented' },
  { id: 'sq-sandwich', label: 'Is BizComm a sandwich?', cell: 'Is BizComm a sanga?', key: 'hub:heard-eats-paper', moments: ['hub:heard-eats-paper'], source: 'owner' },
  { id: 'sq-lions-den', label: "The lion's den", key: 'hub:heard-lions-den', moments: ['hub:heard-lions-den', 'hub:heard-nothing-happens'], source: 'reported 2026' },
  { id: 'sq-any-seat', label: 'Any seat taken?', key: 'hub:heard-any-seat', moments: ['hub:heard-any-seat'], source: 'reported 2025' },
  { id: 'sq-drop-bear', label: 'Drop bear sighting', key: 'hub:heard-drop-bear', moments: ['hub:heard-drop-bear'], source: 'reported 2024' },
  // Hub: officials and campus
  { id: 'sq-be-kind', label: 'Thanked for kindness', cell: 'Thanked for being kind', key: 'hub:heard-be-kind', moments: ['hub:heard-be-kind'], source: 'owner' },
  { id: 'sq-reaccredited', label: 'Re-accredited. Ish.', cell: 'Re-accred. Ish.', key: 'hub:heard-reaccreditation', moments: ['hub:heard-reaccreditation'], source: 'reported 2025' },
  { id: 'sq-quorum-anyone', label: 'Quorum? Anyone?', key: 'hub:heard-quorum-anyone', moments: ['hub:heard-quorum-anyone'], source: 'reported 2025' },
  { id: 'sq-rescinded', label: 'Carried. Rescinded.', cell: 'Carried. Undone.', key: 'hub:heard-rescinded', moments: ['hub:heard-rescinded'], source: 'reported 2025' },
  { id: 'sq-zero-of-418', label: 'Zero of 418', key: 'hub:heard-zero-of-418', moments: ['hub:heard-zero-of-418'], source: 'reported 2025' },
  { id: 'sq-quiet-time', label: 'Quiet time, mate', key: 'hub:heard-quiet-time', moments: ['hub:heard-quiet-time'], source: 'owner' },
  { id: 'sq-duck', label: 'Heckled by a duck', key: 'hub:heard-duck', moments: ['hub:heard-duck'], source: 'invented' },
  { id: 'sq-atm-sign', label: 'The To ATM sign', key: 'hub:visit-atm-sign', moments: ['hub:visit-atm-sign'], source: 'owner' },
  { id: 'sq-session-delayed', label: 'Session delayed', key: 'hub:visit-session-delayed', moments: ['hub:visit-session-delayed'], source: 'reported 2025' },
  { id: 'sq-big-screen', label: 'Phone game, hour four', key: 'hub:visit-big-screen', moments: ['hub:visit-big-screen'], source: 'reported 2024' },
  { id: 'sq-water-tower', label: 'Found the water tower', key: 'hub:visit-water-tower', moments: ['hub:visit-water-tower'], source: 'owner' },
  { id: 'sq-footbridge', label: 'Over the footbridge', cell: 'Over the bridge', key: 'hub:visit-footbridge', moments: ['hub:visit-footbridge'], source: 'owner' },
  { id: 'sq-kit-first', label: 'Clipped on a thing', key: 'hub:kit-first', moments: ['hub:kit-first'], source: 'invented' },
  { id: 'sq-kit-full', label: 'Nice lanyard', key: 'hub:kit-full', moments: ['hub:kit-full'], source: 'invented' },
  { id: 'sq-played-all', label: 'Every door stamped', key: 'hub:played-all', moments: ['hub:played-all'], source: 'invented' },
] as const satisfies readonly BingoSquare[];

/** Card layout: 5 x 5, free square in the centre (index 12). */
export const BINGO_CARD = { size: 5, freeIndex: 12 } as const;
