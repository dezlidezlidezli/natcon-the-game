/**
 * Copy and text lists for the ten first-release minigames. Pure data.
 *
 * Limits: door sign <= 16 chars, tutorial 2 lines <= 70 chars, quips and flavour <= 80 chars,
 * plain ASCII.
 *
 * Motions (DECISIONS.md "Motions and political substance"):
 * - The twelve policy chapters hold sincere, plain titles a real delegate would be glad to move:
 *   no comic tag, no petty version of a real demand, no reference to the conference. They are
 *   never the joke and `destructible: false`.
 * - Jokes about the agenda, catering and logistics live only in the `procedural` chapter
 *   ("Conference Business"), `destructible: true`.
 * - Only PROCEDURAL_MOTIONS may be shown by title while eaten, torn, sat on, shredded, forged onto
 *   a cog, duplicated, or named in a clue about who opposes what. Anywhere else a destroyed sheet
 *   shows a motion number and a faction colour stripe, never a title or a chapter.
 */

import type { ContentFactionId } from './factions';
import type { ContentMinigameId } from './bingo';
import type { SourceTag } from './barks';

// ------------------------------------------------------------------ Motions (bizcomm, cog, enbloc)

export type PolicyChapterId =
  | 'education' | 'welfare' | 'womens' | 'queer' | 'first-nations' | 'disability'
  | 'international' | 'ethnocultural' | 'small-regional' | 'environment'
  | 'student-unionism' | 'trade-unionism';

export type ChapterId = PolicyChapterId | 'procedural';

export interface Chapter {
  id: ChapterId;
  /** Full chapter name. */
  name: string;
  /** Tray (folder) label in En Bloc Rush, at most 14 characters. */
  tray: string;
}

export const CHAPTERS = [
  { id: 'education', name: 'Education', tray: 'EDUCATION' },
  { id: 'welfare', name: 'Welfare', tray: 'WELFARE' },
  { id: 'womens', name: "Women's", tray: "WOMEN'S" },
  { id: 'queer', name: 'Queer', tray: 'QUEER' },
  { id: 'first-nations', name: 'First Nations', tray: 'FIRST NATIONS' },
  { id: 'disability', name: 'Disability', tray: 'DISABILITY' },
  { id: 'international', name: 'International', tray: 'INTERNATIONAL' },
  { id: 'ethnocultural', name: 'Ethnocultural', tray: 'ETHNOCULTURAL' },
  { id: 'small-regional', name: 'Small and Regional', tray: 'SMALL & REG' },
  { id: 'environment', name: 'Environment', tray: 'ENVIRONMENT' },
  { id: 'student-unionism', name: 'Student Unionism', tray: 'STU UNIONISM' },
  { id: 'trade-unionism', name: 'Trade Unionism', tray: 'TRADE UNIONISM' },
  { id: 'procedural', name: 'Conference Business', tray: 'CONF BUSINESS' },
] as const satisfies readonly Chapter[];

export interface PolicyMotion {
  id: string;
  chapter: PolicyChapterId;
  /** Card title, at most 52 characters. Sincere and plain. */
  title: string;
  /** Short label, at most 18 characters. */
  short: string;
  /** Never eaten, torn, sat on, shredded, forged, duplicated or named as opposed. */
  destructible: false;
}

export interface ProceduralMotion {
  id: string;
  chapter: 'procedural';
  title: string;
  short: string;
  /** Conference business: may be shown by title while destroyed, and used in cog clues. */
  destructible: true;
}

export type Motion = PolicyMotion | ProceduralMotion;

export const POLICY_MOTIONS = [
  { id: 'edu-1', chapter: 'education', title: 'Free Undergraduate Education', short: 'Free education', destructible: false },
  { id: 'edu-2', chapter: 'education', title: 'Abolish Student Debt Indexation', short: 'No indexation', destructible: false },
  { id: 'edu-3', chapter: 'education', title: 'Reverse the Job-Ready Graduates Fee Increases', short: 'Reverse fee rises', destructible: false },
  { id: 'edu-4', chapter: 'education', title: 'End Unpaid Placements', short: 'Paid placements', destructible: false },
  { id: 'wel-1', chapter: 'welfare', title: 'Raise Student Income Support Above the Poverty Line', short: 'Raise allowances', destructible: false },
  { id: 'wel-2', chapter: 'welfare', title: 'Free Breakfast Programs on Every Campus', short: 'Free breakfast', destructible: false },
  { id: 'wel-3', chapter: 'welfare', title: 'Affordable Student Housing Built by Universities', short: 'Student housing', destructible: false },
  { id: 'wel-4', chapter: 'welfare', title: 'Free Counselling Without Waitlists', short: 'Counselling', destructible: false },
  { id: 'wom-1', chapter: 'womens', title: 'Free Period Products on Every Campus', short: 'Period products', destructible: false },
  { id: 'wom-2', chapter: 'womens', title: 'Fund Sexual Violence Prevention on Every Campus', short: 'Prevention', destructible: false },
  { id: 'wom-3', chapter: 'womens', title: 'On-Campus Childcare for Student Parents', short: 'Campus childcare', destructible: false },
  { id: 'wom-4', chapter: 'womens', title: 'Safe Lighting on Every Campus Path', short: 'Safe lighting', destructible: false },
  { id: 'qr-1', chapter: 'queer', title: 'All-Gender Bathrooms in Every Building', short: 'Bathroom access', destructible: false },
  { id: 'qr-2', chapter: 'queer', title: 'Simple Name Changes on Student Records', short: 'Name changes', destructible: false },
  { id: 'qr-3', chapter: 'queer', title: 'Fund Queer Collectives and Spaces', short: 'Queer spaces', destructible: false },
  { id: 'qr-4', chapter: 'queer', title: 'Gender-Affirming Care Through Student Health', short: 'Affirming care', destructible: false },
  { id: 'fn-1', chapter: 'first-nations', title: 'Fund First Nations Student Spaces on Every Campus', short: 'Student spaces', destructible: false },
  { id: 'fn-2', chapter: 'first-nations', title: 'Consult First Nations Students on What Affects Them', short: 'Consultation', destructible: false },
  { id: 'fn-3', chapter: 'first-nations', title: 'A First Nations Officer on Every Campus', short: 'Campus officers', destructible: false },
  { id: 'fn-4', chapter: 'first-nations', title: 'Ongoing Support for First Nations Collectives', short: 'Collectives', destructible: false },
  { id: 'dis-1', chapter: 'disability', title: 'Captions on All Recorded Lectures', short: 'Captions', destructible: false },
  { id: 'dis-2', chapter: 'disability', title: 'A Quiet Room on Every Campus', short: 'Quiet rooms', destructible: false },
  { id: 'dis-3', chapter: 'disability', title: 'Fund Disability Officers for the Full Year', short: 'Officer funding', destructible: false },
  { id: 'dis-4', chapter: 'disability', title: 'Reasonable Adjustments Without Repeat Paperwork', short: 'Adjustments', destructible: false },
  { id: 'int-1', chapter: 'international', title: 'Transport Concessions for International Students', short: 'Concessions', destructible: false },
  { id: 'int-2', chapter: 'international', title: 'Cap International Student Fee Increases', short: 'Fee caps', destructible: false },
  { id: 'int-3', chapter: 'international', title: 'Protect International Students From Wage Theft', short: 'Wage protection', destructible: false },
  { id: 'int-4', chapter: 'international', title: 'Fair Visa Fees for International Students', short: 'Fair visa fees', destructible: false },
  { id: 'eth-1', chapter: 'ethnocultural', title: 'Fund Ethnocultural Collectives on Every Campus', short: 'Collective funding', destructible: false },
  { id: 'eth-2', chapter: 'ethnocultural', title: 'Multi-Faith Prayer Rooms on Every Campus', short: 'Prayer rooms', destructible: false },
  { id: 'eth-3', chapter: 'ethnocultural', title: 'Anti-Racism Training for University Staff', short: 'Anti-racism', destructible: false },
  { id: 'eth-4', chapter: 'ethnocultural', title: 'Student Services Information in Community Languages', short: 'Translated info', destructible: false },
  { id: 'reg-1', chapter: 'small-regional', title: 'Fund Student Services on Regional Campuses', short: 'Regional services', destructible: false },
  { id: 'reg-2', chapter: 'small-regional', title: 'Relocation Support for Students Moving for Study', short: 'Relocation help', destructible: false },
  { id: 'reg-3', chapter: 'small-regional', title: 'Public Transport to Every Regional Campus', short: 'Campus transport', destructible: false },
  { id: 'reg-4', chapter: 'small-regional', title: 'Equal Course Offerings at Regional Campuses', short: 'Course offerings', destructible: false },
  { id: 'env-1', chapter: 'environment', title: 'Universities to Divest From Fossil Fuels', short: 'Divestment', destructible: false },
  { id: 'env-2', chapter: 'environment', title: 'Net Zero Campuses by 2035', short: 'Net zero', destructible: false },
  { id: 'env-3', chapter: 'environment', title: 'Climate Education in Every Degree', short: 'Climate education', destructible: false },
  { id: 'env-4', chapter: 'environment', title: 'Support Students Striking for Climate Action', short: 'Climate strikes', destructible: false },
  { id: 'su-1', chapter: 'student-unionism', title: 'Return Full SSAF Funding to Student Unions', short: 'SSAF to unions', destructible: false },
  { id: 'su-2', chapter: 'student-unionism', title: 'Elected Students on Every University Council', short: 'Student reps', destructible: false },
  { id: 'su-3', chapter: 'student-unionism', title: 'Defend Independent Student Media', short: 'Student media', destructible: false },
  { id: 'su-4', chapter: 'student-unionism', title: 'Fund Clubs and Societies Through Student Unions', short: 'Clubs funding', destructible: false },
  { id: 'tu-1', chapter: 'trade-unionism', title: 'Raise Youth Wages to the Adult Rate', short: 'Youth wages', destructible: false },
  { id: 'tu-2', chapter: 'trade-unionism', title: 'Secure Jobs for Casual University Staff', short: 'Secure jobs', destructible: false },
  { id: 'tu-3', chapter: 'trade-unionism', title: 'End Wage Theft in Hospitality and Retail', short: 'End wage theft', destructible: false },
  { id: 'tu-4', chapter: 'trade-unionism', title: 'Protect the Right to Join a Union and Strike', short: 'Union rights', destructible: false },
] as const satisfies readonly PolicyMotion[];

/** Conference business: the only motions that may be the joke. */
export const PROCEDURAL_MOTIONS = [
  { id: 'pr-1', chapter: 'procedural', title: 'Orange Juice at Lunch to Be Served Cold', short: 'Cold orange juice', destructible: true },
  { id: 'pr-2', chapter: 'procedural', title: 'Free Sunscreen at Any Queue Over Four Hours', short: 'Queue sunscreen', destructible: true },
  { id: 'pr-3', chapter: 'procedural', title: 'A Working Kettle in Every Common Room', short: 'Working kettles', destructible: true },
  { id: 'pr-4', chapter: 'procedural', title: 'Re-accreditation to Take Less Than an Hour', short: 'Quick accrediting', destructible: true },
  { id: 'pr-5', chapter: 'procedural', title: 'Quorum to Be Present at Least Once per Day', short: 'Quorum once', destructible: true },
  { id: 'pr-6', chapter: 'procedural', title: 'Business Committee Shall Not Consume the Agenda', short: 'No eating', destructible: true },
  { id: 'pr-7', chapter: 'procedural', title: 'Hear Every Chapter Before Friday', short: 'Before Friday', destructible: true },
  { id: 'pr-8', chapter: 'procedural', title: 'Print the Policy Book Double-Sided', short: 'Double-sided', destructible: true },
  { id: 'pr-9', chapter: 'procedural', title: 'Stop Printing Motions Only for Them to Be Eaten', short: 'Stop printing', destructible: true },
  { id: 'pr-10', chapter: 'procedural', title: 'On the Importance of Passing the Motion', short: 'Passing motions', destructible: true },
  { id: 'pr-11', chapter: 'procedural', title: 'Conference Buses to Leave Some Time After 8am', short: 'Later buses', destructible: true },
  { id: 'pr-12', chapter: 'procedural', title: 'Secretariat Volunteers May Sit Down', short: 'Volunteer chairs', destructible: true },
  { id: 'pr-13', chapter: 'procedural', title: 'The Lunch Queue to Be Shorter Than Lunch', short: 'Shorter queue', destructible: true },
  { id: 'pr-14', chapter: 'procedural', title: 'A Second Microphone for Points of Order', short: 'Second mic', destructible: true },
  { id: 'pr-15', chapter: 'procedural', title: 'Towels to Be Returned by Their Owners', short: 'Towel returns', destructible: true },
  { id: 'pr-16', chapter: 'procedural', title: 'Rename the Business Committee Back Again', short: 'Rename BizComm', destructible: true },
  { id: 'pr-17', chapter: 'procedural', title: 'The Duck Shall Not Be Recognised by the Chair', short: 'The duck', destructible: true },
  { id: 'pr-18', chapter: 'procedural', title: 'Proxy Forms Due Slightly Before They Are Due', short: 'Earlier proxies', destructible: true },
  { id: 'pr-19', chapter: 'procedural', title: 'An ATM Somewhere Near the Accommodation', short: 'An ATM', destructible: true },
  { id: 'pr-20', chapter: 'procedural', title: 'Sessions to Finish Before 11:45, Not at It', short: 'Earlier finish', destructible: true },
] as const satisfies readonly ProceduralMotion[];

export const MOTIONS: readonly Motion[] = [...POLICY_MOTIONS, ...PROCEDURAL_MOTIONS];

/** BizComm sheets shown by title, cog clue {M} slots and En Bloc duplicates come only from here. */
export const COG_MOTION_POOL = PROCEDURAL_MOTIONS;
export const BIZCOMM_TITLE_POOL = PROCEDURAL_MOTIONS;
export const ENBLOC_DUPLICATE_POOL = PROCEDURAL_MOTIONS;

// ------------------------------------------------------------------ M5 Check-in

export const CHECKIN_WAIT = [
  'Hour one. The shade is generous.',
  'Hour two. Orange juice arrives. It is warm.',
  'Hour three. Someone starts a chant. Someone stops it.',
  'Hour four. The shade is a rumour.',
] as const;

/** Bag clutter to drag aside (at most 22 characters each). */
export const BAG_CLUTTER = [
  'Phone charger',
  'Spare phone charger',
  'Squashed muesli bar',
  'One sock',
  '523-page Policy Book',
  'Sunscreen, almost out',
  'Sunglasses',
  'Thermos',
  'Earplugs',
  'Highlighters, all dry',
  'Packet of tissues',
  'Bus timetable',
  'Hoodie (Ballarat)',
  'Water bottle',
  'Bruised apple',
  'Phone at 4%',
  'Umbrella (Ballarat)',
  'Tote bag in a tote bag',
  'Code of Conduct',
  'Lanyard sleeve, empty',
] as const;

/** Faction-specific bag contents (PROPOSAL M5 flavour). */
export const BAG_FACTION_EXTRAS = {
  salt: ['Stack of papers', 'More papers', 'Flyers (spare)'],
  unity: ['Spare proxy forms', 'Spare navy tee', 'Caucus seating plan'],
  left: ['Badge tin', 'More badges', 'Old cog draft'],
  grassroots: ['Three name tags', 'Group chat printout'],
  regional: ['Exact $50, on top', 'Car keys', 'Thermos of tea'],
  observer: ['Glossary (wrong)', 'Map of the wrong campus'],
  media: ['Notepad', 'Second notepad', 'Pen, other pen'],
  liberal: ['Ironed shirt', 'Unused speaking notes'],
} as const satisfies Record<ContentFactionId, readonly string[]>;

/** Notes in the bag: one real $50, the rest decoys. Stylised notes only (no real designs). */
export const BAG_NOTES = [
  { id: 'fifty', label: '$50 note', real: true, value: 50 },
  { id: 'five', label: '$5 note', real: false, value: 5 },
  { id: 'twenty', label: '$20 note', real: false, value: 20 },
  { id: 'board-game', label: 'Board-game fifty', real: false, value: 0 },
  { id: 'corner', label: 'Corner of a fifty', real: false, value: 0 },
  { id: 'raffle', label: 'Raffle ticket ($50 prize)', real: false, value: 0 },
  { id: 'receipt', label: 'Receipt for $50', real: false, value: 0 },
] as const;

export const CHECKIN_LINES = {
  sleeve: 'ID in the sleeve. It seals. Hands off after that.',
  sign: 'Sign the Code of Conduct. Your real signature.',
  handOver: 'Hand over the $50. Just the fifty.',
  threeTwenties: "Three twenties? We'll hold the full $60.",
  done: 'Key, towel, lanyard. You are a delegate.',
} as const;

// ------------------------------------------------------------------ M1 Cog the motions

export type ClueKind = 'backs' | 'rejects' | 'together' | 'apart';

/**
 * Clue sentence templates. Slots: {A} and {B} are faction short names, {M} is the `short` of a
 * motion from COG_MOTION_POOL (procedural motions only, never a policy motion).
 * 'backs' / 'rejects' use {A} and {M}; 'together' / 'apart' use {A} and {B}.
 * `shorthand` versions are for the Student media flavour (clue cards in shorthand).
 */
export const COG_CLUES = {
  backs: [
    '{A} will sign {M}. They said so twice.',
    '{A} wrote {M}. Or copied it. Either way.',
    'Overheard at the urn: {A} likes {M}.',
    '{A} has {M} highlighted in three colours.',
    "{A}'s whip says yes to {M}.",
    '{A} stuck a gold star on {M}.',
  ],
  rejects: [
    '{A} wants {M} sent back to committee.',
    '{A} walked out the last time {M} came up.',
    "{A} says {M} needs 'another read'. Forever.",
    "{A} has {M} under 'no' in the group chat.",
    "{A} won't touch {M}. Not even on the table.",
    '{A} sighed audibly at {M}.',
  ],
  together: [
    '{A} and {B} are backing the same motion. Awkward.',
    '{A} and {B} highlighted the same page. Coincidence.',
    "{A} copied {B}'s homework. Same motion.",
    '{A} and {B} are pretending not to agree.',
  ],
  apart: [
    "{A} and {B} won't sign the same page.",
    'Whatever {A} backs, {B} backs something else.',
    '{A} and {B} sat at opposite ends. Different motions.',
    "{A} and {B} agree on nothing. Not even lunch.",
  ],
  shorthand: {
    backs: ['{A} sgns {M}. Cnfmd.', '{A} pro {M}.'],
    rejects: ['{A} vs {M}. Firm no.', '{A} anti {M}.'],
    together: ['{A}+{B} same mtn.', '{A}={B} on mtn.'],
    apart: ['{A}/{B} diff mtns.', '{A} =/= {B}.'],
  },
} as const;

export const COG_LINES = {
  gridTitle: 'Who backs what?',
  mergeBonus: 'Duplicates merged. The Policy Book lost a page.',
  signPrompt: 'Trace the signature.',
  forgePrompt: 'Their head wandered off. Forge it. Carefully.',
  bell: 'Ding. The cog is what it is.',
} as const;

// ------------------------------------------------------------------ M2 Business committee

/**
 * Sheets on the table show only a motion number and a faction colour stripe, never a title or a
 * chapter, unless the sheet is drawn from BIZCOMM_TITLE_POOL (procedural motions).
 */
export const BIZCOMM_LINES = {
  chairLooking: 'The Chair looks up...',
  chairAway: 'The Chair is reading.',
  catches: [
    'Point of order: is the delegate eating the agenda?',
    'Is the delegate sitting on a motion?',
    'Was that a tear? That sounded like a tear.',
    'Why is there paper under the table?',
  ],
  denials: ['What motion? There was no motion.', 'Mm. Fibre.', 'I was stretching.'],
  water: 'Water. For procedural reasons.',
  enBlocBundle: 'EN BLOC: 26 MOTIONS',
  scoreCard: 'Order paper: {n} of 418 reached',
  /** Nameplate variants for the table (H9-style renames, no real meme names). */
  nameplates: ['BUSINESS COMMITTEE', 'BIZCOMM', 'THE COMMITTEE', 'MEME RABBIT (BY PROCEDURAL)'],
} as const;

// ------------------------------------------------------------------ M3 Dining hall rush

export type DiningPuzzleKind = 'lanyard' | 'change' | 'tray' | 'chant';

export interface DiningPuzzle {
  id: string;
  kind: DiningPuzzleKind;
  /** At most 40 characters. */
  prompt: string;
  /** Exactly three options, each at most 14 characters. */
  options: readonly [string, string, string];
  /** Index of the right option. */
  answer: 0 | 1 | 2;
}

export const DINING_PUZZLES = [
  { id: 'lan-1', kind: 'lanyard', prompt: 'Match their lanyard: GREEN', options: ['Orange', 'Green', 'Blue'], answer: 1 },
  { id: 'lan-2', kind: 'lanyard', prompt: 'Match their lanyard: ORANGE', options: ['Orange', 'Purple', 'Green'], answer: 0 },
  { id: 'lan-3', kind: 'lanyard', prompt: 'Match their lanyard: BLUE', options: ['Green', 'Orange', 'Blue'], answer: 2 },
  { id: 'lan-4', kind: 'lanyard', prompt: 'Match their lanyard: PURPLE', options: ['Purple', 'Blue', 'Orange'], answer: 0 },
  { id: 'lan-5', kind: 'lanyard', prompt: 'Their lanyard says OBSERVER. Yours?', options: ['DELEGATE', 'OBSERVER', 'MEDIA'], answer: 0 },
  { id: 'lan-6', kind: 'lanyard', prompt: 'Lanyard tag tampered with?', options: ['Yes', 'Sealed', 'Eaten'], answer: 1 },
  { id: 'chg-1', kind: 'change', prompt: 'Water $3.50. You paid $5. Change?', options: ['$1.50', '$2.50', '$0.50'], answer: 0 },
  { id: 'chg-2', kind: 'change', prompt: 'Chips $4.20. You paid $5. Change?', options: ['$1.20', '$0.20', '$0.80'], answer: 2 },
  { id: 'chg-3', kind: 'change', prompt: 'Coffee $5.60. You paid $10. Change?', options: ['$5.40', '$4.40', '$4.60'], answer: 1 },
  { id: 'chg-4', kind: 'change', prompt: 'Juice $2.70. You paid $5. Change?', options: ['$2.30', '$3.30', '$2.70'], answer: 0 },
  { id: 'chg-5', kind: 'change', prompt: 'Two waters at $3.50. Paid $10?', options: ['$2.00', '$3.50', '$3.00'], answer: 2 },
  { id: 'chg-6', kind: 'change', prompt: 'Muesli bar $2.20. You paid $3?', options: ['$1.20', '$0.80', '$0.70'], answer: 1 },
  { id: 'try-1', kind: 'tray', prompt: 'Your card says V. Which tray?', options: ['Tray GF', 'Tray V', 'Tray DF'], answer: 1 },
  { id: 'try-2', kind: 'tray', prompt: 'Your card says GF. Which tray?', options: ['Tray GF', 'Tray VG', 'Tray H'], answer: 0 },
  { id: 'try-3', kind: 'tray', prompt: 'Your card says VG. Which tray?', options: ['Tray V', 'Tray DF', 'Tray VG'], answer: 2 },
  { id: 'try-4', kind: 'tray', prompt: 'Your card says DF. Which tray?', options: ['Tray DF', 'Tray GF', 'Tray NF'], answer: 0 },
  { id: 'try-5', kind: 'tray', prompt: 'Your card says H. Which tray?', options: ['Tray V', 'Tray H', 'Tray GF'], answer: 1 },
  { id: 'try-6', kind: 'tray', prompt: 'Your card says NF. Which tray?', options: ['Tray DF', 'Tray VG', 'Tray NF'], answer: 2 },
  { id: 'cht-1', kind: 'chant', prompt: 'Finish it: HECS is...', options: ['best!', 'fine', 'pending'], answer: 0 },
  { id: 'cht-2', kind: 'chant', prompt: 'Finish it: Unity...', options: ['down', 'up!', 'pending'], answer: 1 },
  { id: 'cht-3', kind: 'chant', prompt: 'Finish it: Student Unity...', options: ['Tuesday', 'Pending', 'Forever!'], answer: 2 },
  { id: 'cht-4', kind: 'chant', prompt: 'Chair: "Motion 4.67." Floor:', options: ['Six seven!', 'Seconded', 'Bless you'], answer: 0 },
  { id: 'cht-5', kind: 'chant', prompt: 'Speaker says something unpopular:', options: ['Encore', 'SHAME!', 'Bless you'], answer: 1 },
  { id: 'cht-6', kind: 'chant', prompt: 'Finish it: Why is that...', options: ['then?', 'now?', 'though?'], answer: 2 },
] as const satisfies readonly DiningPuzzle[];

export const DINING_LINES = {
  bumped: 'Bumped back one place.',
  slipped: 'Slipped past. Politely.',
  traysLow: 'Trays running low.',
  reached: 'Bain-marie reached.',
} as const;

// ------------------------------------------------------------------ M4 Avoid student media

/** Fictional mastheads only. Never a real student paper. */
export const MASTHEADS = [
  'The Daily Procedural',
  'Inquorate',
  'The Gum Leaf',
  'Lakeside Ledger',
  'The Bain-Marie',
  'Point of Order Weekly',
] as const;

/**
 * Headline templates for the lose card and share card. Slots: {NAME} and {FACTION} (faction
 * short name, upper case). {NAME} is a ROLLED name (NAME_SYLLABLES) or "DELEGATE", upper case, at
 * most 10 characters: never a name the player typed (DECISIONS.md). At most 60 chars before
 * filling, so a filled headline stays within 80.
 */
export const HEADLINE_NAME_RULE = {
  /** Code must enforce this: typed names never reach a headline or share card. */
  allowTypedName: false,
  sources: ['rolled', 'fallback'],
  fallback: 'DELEGATE',
  maxLength: 10,
} as const;

export const HEADLINES = [
  '{NAME} SPOTTED ON FOOTBRIDGE, DECLINES TO DECLINE',
  "{FACTION} DELEGATE: 'NO COMMENT' (EXCLUSIVE)",
  'WE ASKED {NAME} ONE QUESTION. THEY HID BEHIND A GUM',
  'SOURCES CONFIRM {NAME} EXISTS',
  '{NAME} SEEN NEAR LAKE. DUCK UNAVAILABLE FOR COMMENT',
  "'UM': {NAME} BREAKS SILENCE",
  '{FACTION} DELEGATE HIDES BEHIND SAPLING, FOOLS NO ONE',
  'ANONYMOUS DELEGATE, DEFINITELY {NAME}, SPEAKS',
  'DAY FOUR: {NAME} STILL WALKING TO AUDITORIUM',
  "{NAME} 'NOT AWARE' THERE WAS A FOOTBRIDGE",
  'EXCLUSIVE: {NAME} HAS OPINIONS, WILL NOT SAY WHICH',
  '{FACTION} DELEGATE QUOTED. REST OF {FACTION} RELIEVED',
] as const;

export const REPORTER_CALLS = [
  'Quick quote?',
  'For or against?',
  'Any comment?',
  'Spell your name?',
  'Is that a no?',
  'Anonymously, then?',
] as const;

export const MEDIA_LINES = {
  meterLabel: 'Quote meter',
  noCommentChip: 'No comment',
  noCameraZone: 'NO CAMERA ZONE',
} as const;

// ------------------------------------------------------------------ M6 Mix the punch

/** Recipes: two measured parts and one classified part. No brands, never aspirational. */
export const PUNCH_RECIPES = [
  { id: 'courtyard', name: 'Courtyard Classic', ratio: [3, 1] },
  { id: 'midnight', name: 'The Midnight Procedural', ratio: [2, 1] },
  { id: 'quiet-time', name: 'Quiet-Time Cordial', ratio: [4, 1] },
  { id: 'caucus', name: 'Caucus Blend', ratio: [1, 1] },
  { id: 'en-bloc', name: 'En Bloc Batch', ratio: [5, 2] },
  { id: 'splinter', name: 'The Splinter (Less Sugar)', ratio: [3, 2] },
  { id: 'point-of-order', name: 'Point of Order', ratio: [2, 3] },
  { id: 'schrodinger', name: "Schrodinger's Tub", ratio: [1, 1] },
  { id: 'reaccredit', name: 'Re-accreditation Refresher', ratio: [3, 1] },
  { id: 'bound-vote', name: 'The Bound Vote', ratio: [4, 3] },
  { id: 'six-seven', name: 'Six Seven Special', ratio: [6, 7] },
  { id: 'point-of-info', name: 'Point of Information', ratio: [2, 1] },
] as const satisfies readonly { id: string; name: string; ratio: readonly [number, number] }[];

export const PUNCH_LINES = {
  ratioFormat: '{a} : {b} : classified',
  ingredients: ['Orange stuff', 'Red stuff', 'Classified'],
  clock: ['11:45', '11:50', '11:55', '11:59'],
  noiseLabel: 'Noise',
  torchWarn: 'A torch drifts toward the window...',
  serve: 'Cup!',
  shh: 'Shh!',
} as const;

// ------------------------------------------------------------------ X2 Quorum pull

export const QUORUM_LINES = {
  gaugeDelegates: 'Delegates',
  gaugeVotes: 'Votes',
  modeEmpty: 'Pull quorum: empty the room',
  modeFill: 'Make quorum: fill the room',
  proxyTag: 'PROXY x5',
  threshold: '50%',
  bell: 'Ding. Gauges frozen.',
} as const;

// ------------------------------------------------------------------ X15 En bloc rush

/** Cards are sorted into chapter trays (folders). Duplicates come only from ENBLOC_DUPLICATE_POOL. */
export const ENBLOC_LINES = {
  gavelCalls: ['Moved en bloc!', 'Carried!', 'Any against? No? Carried.', "That's the chapter."],
  counter: 'Passed: {n}',
  dinner: 'Dinner is at six.',
  duplicate: 'Duplicate. Merge it.',
} as const;

// ------------------------------------------------------------------ X4 Chant-off

export interface ChantLine {
  id: string;
  text: string;
  /** Beats in the call (one tap per beat). */
  beats: number;
  /** The faction whose bloc leads with it; absent means anyone. */
  faction?: ContentFactionId;
  source: SourceTag;
}

/**
 * Only real, clean chants verbatim ("HECS is best", "Student Unity Forever", "SHAME!",
 * "Unity up!", "Six seven!", "Why is that though?"), plus "<faction> up!" calls built on the
 * reported 2025 "[faction] up" voting call. Nothing else is presented as a real chant.
 */
export const CHANT_LINES = [
  { id: 'unity-forever', text: 'Student Unity Forever!', beats: 4, faction: 'unity', source: 'reported 2025' },
  { id: 'hecs-best', text: 'HECS is best!', beats: 3, faction: 'unity', source: 'reported 2025' },
  { id: 'unity-up', text: 'Unity up!', beats: 3, faction: 'unity', source: 'reported 2025' },
  { id: 'shame', text: 'SHAME!', beats: 1, source: 'reported 2025' },
  { id: 'shame-3', text: 'SHAME! SHAME! SHAME!', beats: 3, source: 'reported 2025' },
  { id: 'why-though', text: 'Why is that though?', beats: 4, faction: 'salt', source: 'reported 2024' },
  { id: 'six-seven', text: 'Six seven!', beats: 2, source: 'reported 2025' },
  { id: 'left-up', text: 'Left up!', beats: 2, faction: 'left', source: 'reported 2025' },
  { id: 'grassroots-up', text: 'Grassroots up!', beats: 3, faction: 'grassroots', source: 'reported 2025' },
  { id: 'indies-up', text: 'Indies up!', beats: 3, faction: 'regional', source: 'reported 2025' },
  { id: 'observers-up', text: 'Observers... up?', beats: 3, faction: 'observer', source: 'invented' },
  { id: 'no-comment', text: 'No comment!', beats: 3, faction: 'media', source: 'invented' },
  { id: 'libs-up', text: 'Libs up!', beats: 2, faction: 'liberal', source: 'invented' },
  { id: 'do-you-fight', text: 'Do. You. Fight?', beats: 3, faction: 'salt', source: 'reported 2025' },
] as const satisfies readonly ChantLine[];

/** Lead chant per faction (your faction's line leads). */
export const CHANT_LEAD = {
  unity: 'unity-forever',
  left: 'left-up',
  salt: 'why-though',
  grassroots: 'grassroots-up',
  regional: 'indies-up',
  observer: 'observers-up',
  media: 'no-comment',
  liberal: 'libs-up',
} as const satisfies Record<ContentFactionId, string>;

export const CHANT_LINES_UI = {
  call: 'Motion 4.67.',
  response: 'Six seven!',
  volumeLabel: 'Volume share',
} as const;

// ------------------------------------------------------------------ X8 Key AND towel

export const KEYTOWEL_SPOTS = [
  { id: 'bed', label: 'Under the bed', junk: 'A lanyard. Yours, thankfully.' },
  { id: 'wardrobe', label: 'Wardrobe', junk: 'One coat hanger, judging you.' },
  { id: 'desk', label: 'Desk drawer', junk: 'The Code of Conduct. Signed.' },
  { id: 'door', label: 'Behind the door', junk: 'A hoodie that is not yours.' },
  { id: 'bathroom', label: 'Shared bathroom', junk: 'Six towels. None of them yours.' },
  { id: 'couch', label: 'Common area couch', junk: 'Seventeen flyers and a coin.' },
  { id: 'kitchenette', label: 'Kitchenette', junk: 'A red cup. Smells like 11:45.' },
  { id: 'laundry', label: 'Laundry', junk: 'One sock. The other sock is in the bag.' },
  { id: 'policy-book', label: 'Under the Policy Book', junk: 'Your lanyard. The Policy Book was holding it down.' },
  { id: 'bin', label: 'Bin', junk: 'Empty, except for a muesli bar wrapper.' },
  { id: 'window', label: 'Window sill', junk: 'A view of the bush. And the bus.' },
  { id: 'tote', label: 'Tote bag', junk: 'Another tote bag.' },
] as const;

export const KEYTOWEL_LINES = {
  clock: 'Bus leaves 12:30',
  foundKey: 'Key found.',
  foundTowel: 'Towel found.',
  handIn: 'Hand both in at FedLiving.',
  horn: 'HONK.',
} as const;

// ------------------------------------------------------------------ Per-minigame card copy

export interface MinigameCopy {
  id: ContentMinigameId;
  code: string;
  title: string;
  /** Door sign on the building, at most 16 characters. */
  doorSign: string;
  /** One tutorial card: exactly two lines, each at most 70 characters. */
  tutorial: readonly [string, string];
  /** Result-card quips: eight each, at most 80 characters. */
  win: readonly string[];
  lose: readonly string[];
  /** Per-game joke grade (D3), when the game has one. */
  jokeGrade?: string;
  /** One comic line per faction, at most 80 characters (shown on the tutorial card). */
  flavour: Record<ContentFactionId, string>;
}

export const MINIGAMES = {
  checkin: {
    id: 'checkin',
    code: 'M5',
    title: 'Check-in',
    doorSign: 'CHECK-IN',
    tutorial: [
      'Drag the clutter aside and find the real $50. Not the $5.',
      'Seal your ID in the lanyard, hand over the fifty, sign the Code.',
    ],
    win: [
      'Key, towel, lanyard. You are now legally a delegate.',
      'Exact $50. The volunteer nearly cried.',
      'Four hours, one note, zero ATMs. Flawless.',
      'ID sealed. Code signed. Orange juice still warm.',
      'Checked in before the shade moved. Unheard of.',
      'Your lanyard is pristine. Security is disappointed.',
      'Found the fifty under the Policy Book. Classic hiding spot.',
      'Handed over the fifty. It was even a real one.',
    ],
    lose: [
      'That was a board-game fifty. They noticed.',
      "Three twenties. We'll hold the full $60.",
      'The $5 note was a bold choice.',
      'You signed the orange juice. Please sign the Code.',
      'Lanyard sleeve fiddled. Security has thoughts.',
      "The shade moved. You didn't.",
      'Still in the queue. Hour five.',
      'Corner of a fifty. Half marks. No marks.',
    ],
    jokeGrade: "We'll hold the full $60",
    flavour: {
      left: 'Badges. So many badges. One per splinter.',
      unity: 'Spare proxy forms everywhere. None of them is a $50.',
      salt: 'Your bag is mostly papers. The $50 is in there. Somewhere.',
      grassroots: 'Three of everything. One for each delegate.',
      regional: 'Exact cash, right on top. You drove six hours for this moment.',
      observer: 'You packed a map of the wrong campus. Thorough, though.',
      media: 'Notepad, pen, other pen. The $50 is behind the pens.',
      liberal: 'Your bag is spotless. Shirt ironed. Speaking notes tabbed.',
    },
  },
  cog: {
    id: 'cog',
    code: 'M1',
    title: 'Cog the Motions',
    doorSign: 'COG TABLE',
    tutorial: [
      'Tick who backs which motion. Obvious crosses fill themselves in.',
      'Drag agreeing motions into the cog, then trace each signature.',
    ],
    win: [
      'The cog is signed. Nobody remembers agreeing. Perfect.',
      'Every faction signed. Some of them on purpose.',
      'Duplicates merged. The Policy Book lost four pages.',
      'A cog so stable you could put a cup on it.',
      'Signatures traced. Handwriting: plausible.',
      "Signed before the bell. The table didn't even wobble.",
      'Three factions, one cog, zero eye contact.',
      'Cog complete. Now go and argue about it on the floor.',
    ],
    lose: [
      'The cog wobbled. Then it fell over. Then lunch.',
      'Two signatures and a coffee ring.',
      'You cogged the wrong motion. It was about the cog.',
      'Bell rang. The cog is now a working document.',
      'That forgery was shaky. Nobody believes you are three people.',
      'The duplicate motion survived. It now has a duplicate.',
      "The clue said 'after lunch'. It is now after lunch.",
      'A table leg came off. The cog is stable, ish.',
    ],
    jokeGrade: 'Stable, ish',
    flavour: {
      left: "One of these signatures is your own splinter's. Sign anyway.",
      unity: 'You sign first. The others sign where you point.',
      salt: 'You sign in capitals. With an exclamation mark.',
      grassroots: 'Your signature counts for all three of you.',
      regional: 'You sign, then explain where your campus is. Twice.',
      observer: "You sign 'Observer'. It is accepted. Nobody checks.",
      media: "You're watching through the glass. The clues are in shorthand.",
      liberal: 'Your signature is very neat. You practised it last night.',
    },
  },
  bizcomm: {
    id: 'bizcomm',
    code: 'M2',
    title: 'Business Committee',
    doorSign: 'BIZCOMM',
    tutorial: [
      "Stop the other side's motions: tear, sit on, shred or eat them.",
      "Only while the Chair isn't looking. Let your own sheets through.",
    ],
    win: [
      'Order paper: 3 of 418 reached. Masterful.',
      'What motion? There was no motion.',
      'Ate a whole bloc. One page at a time.',
      'Not a crumb. The Chair suspects nothing.',
      'Your sheets got through. Theirs got digested.',
      'Sat on four motions. Very supportive chair, yours.',
      "Shredded under the table. Filed under 'never'.",
      'Clean table. Full stomach. Good governance.',
    ],
    lose: [
      'Point of order: is the delegate eating the agenda?',
      'Caught mid-chew. Ruled out of order.',
      'You ate your own motion. Bold. Confusing.',
      'Three catches. The Chair has started taking notes.',
      'Stomach full, water gone, motion carried.',
      'You tore it loudly. Everyone turned around.',
      "Their sheet got through. It's on the floor now.",
      'Carried. You could have eaten that. You chose not to.',
    ],
    jokeGrade: 'Ruled out of order',
    flavour: {
      left: "Two of the other side's sheets are your splinter's. Eat gently.",
      unity: 'You put your feet up between sheets.',
      salt: 'Some sheets are your own paper. You refuse to eat them.',
      grassroots: "You're the whole committee's crossbench. Eat accordingly.",
      regional: 'Your motion is on page 498. Guard it with your life.',
      observer: 'Someone told you this is normal. It is not. Eat anyway.',
      media: 'Reporting on BizComm from inside BizComm. Conflict noted.',
      liberal: 'You raise a point of order about the catering budget.',
    },
  },
  dining: {
    id: 'dining',
    code: 'M3',
    title: 'Dining Hall Rush',
    doorSign: 'FUNCTION RM 3',
    tutorial: [
      'Solve the puzzle over the person ahead to slip past them.',
      'Miss it and you are bumped back. Lunch is at twelve. So is everyone.',
    ],
    win: [
      'Still-hot lunch. Historians will hear of this.',
      'Reached the bain-marie. It reached back with steam.',
      'Slipped past forty delegates. Kindly.',
      'First tray of the day. Re-accreditation can wait. Ish.',
      "You beat the queue and the queue doesn't know how.",
      'Hot food at a national conference. Write it down.',
      'Lunch secured. Back on the floor by one. Probably.',
      'Dietary tray found. Labelled. Correctly!',
    ],
    lose: [
      "The trays ran out. There's a cafe. Somewhere.",
      'Bumped back. The queue now wraps the room twice.',
      'Lunch: a bread roll and a lesson.',
      'Reached the bain-marie at 12:59. Empty. Judging you.',
      "Re-accreditation's at one. You're still in the lunch queue.",
      'Mismatched the lanyard. Back you go.',
      'The queue moved. You were finishing a chant.',
      'Cold chips. The bain-marie did its best.',
    ],
    flavour: {
      left: 'Your splinter saved you a spot. Another splinter took it.',
      unity: 'The navy block waves you through as one unit.',
      salt: 'People let you in to stop the flyering.',
      grassroots: 'No one to save you a spot. All three of you are queueing.',
      regional: 'You packed sandwiches. You queue anyway, for the experience.',
      observer: 'Someone told you lunch is at two. It is at twelve.',
      media: 'You queue with your notepad out. The queue goes quiet.',
      liberal: 'You queue with nine pages of speaking notes. Just in case.',
    },
  },
  media: {
    id: 'media',
    code: 'M4',
    title: 'Avoid Student Media',
    doorSign: 'FOOTBRIDGE',
    tutorial: [
      'Get from the food court to the Auditorium doors unquoted.',
      "Hide behind gums, signs and crowds. 'No comment' buys a moment.",
    ],
    win: [
      'Reached the No Camera Zone. Quote meter: pristine.',
      "The live-blog says 'delegate sighted, briefly'. That's all.",
      'You crossed the footbridge like a rumour.',
      'No comment, no headline, no problem.',
      'The reporters filed about the duck instead.',
      'Unquoted. Unseen. Slightly damp.',
      'You used a passing bloc as cover. They never noticed.',
      'Made it. The notepad is still blank.',
    ],
    lose: [
      "Quoted. Tomorrow's headline is you.",
      "'No comment,' you said. They printed it in bold.",
      'Caught on the footbridge. Nowhere to go but the lake.',
      'You hid behind a gum. It was a sapling.',
      'The duck gave you away.',
      'Quoted anonymously. Everyone knows it was you.',
      'The gossip account had it before you reached the doors.',
      "Your full quote: 'um'. Front page.",
    ],
    flavour: {
      left: 'They want a comment on which Left you are. So do you.',
      unity: "One reporter shouts 'would you like a comment?' at you.",
      salt: 'You keep stopping to hand reporters flyers. Stop it.',
      grassroots: "The reporters can't find your faction. Neither can you.",
      regional: "They want to know where your campus is. Don't tell them.",
      observer: 'You have no comment because you have no idea. Ideal.',
      media: "The reporters are a rival masthead. They're dodging you too.",
      liberal: "Every reporter wants you. You're the story. Run.",
    },
  },
  punch: {
    id: 'punch',
    code: 'M6',
    title: 'Mix the Punch',
    doorSign: 'COMMON ROOM',
    tutorial: [
      'Hold to pour, release at the line. Tap to serve the red cups.',
      "It's 11:45 and well past quiet time. Keep the noise down.",
    ],
    win: [
      'Midnight. Every cup within tolerance. Contents classified.',
      'Precise ratios, zero spills. Quiet time respected. Ish.',
      'The torch passed by. Nothing here but a tub and good order.',
      'Twelve cups, one tub, no noise complaint.',
      'Recipe followed exactly. Recipe remains classified.',
      'Served before midnight. Off to your room, quietly.',
      'Not a drop on the carpet. FedLiving thanks you.',
      'Ratios so precise the Secretariat checked them twice.',
    ],
    lose: [
      "The torch arrived. 'Quiet time, mate.'",
      'Spilled the tub. The carpet now has a position.',
      'Too loud. Security would like a word. Several.',
      'The card said 3 : 1 : classified. You did 1 : 3 : chaos.',
      'Midnight. Seven cups, all wrong. Very democratic.',
      'One cup clinked. Then all of them did.',
      'Overflowed. The tub has moved to adjourn.',
      "It's 12:01. The punch is a matter for tomorrow.",
    ],
    flavour: {
      left: 'Halfway through, a new splinter wants less sugar.',
      unity: 'You put your feet up between cups. At 11:50. Bold.',
      salt: 'You chant while you pour. The noise meter notices.',
      grassroots: 'Three cups. One each. Done by 11:46.',
      regional: 'You measure by eye. Six hours of driving builds focus.',
      observer: "Someone said the ratio is 'vibes'. It isn't.",
      media: 'You take notes on the ratios. They are classified.',
      liberal: 'You pour with your tie tucked in. Very professional.',
    },
  },
  quorum: {
    id: 'quorum',
    code: 'X2',
    title: 'Quorum Pull',
    doorSign: 'AUDITORIUM',
    tutorial: [
      'Herd delegates through the doors. Watch both: people AND votes.',
      'Cross 50% first. Proxy-holders carry up to five votes each.',
    ],
    win: [
      'Inquorate! The Chair stares at the empty seats.',
      'Quorum restored. The floor sighs and sits down.',
      'The votes gauge crashed first. You took the proxies for a walk.',
      'Fifty percent plus one. Democracy, technically.',
      'Room emptied in record time. Even the Chair left.',
      'Room filled. Somebody even sat at the front.',
      'The doors are yours. Nothing ever happens. Now.',
      "Quorum pulled. Everyone's outside, looking pleased.",
    ],
    lose: [
      "Schrodinger's quorum. Present and absent. Bell.",
      'Delegates wandered back for the air-con.',
      'The proxy-holder stayed. Five votes, sitting there.',
      "You herded them in a circle. They're dizzy and present.",
      'Gauges level at the bell. Physics is confused.',
      'Can we have quorum, please? Anyone? ...No.',
      'They left, then came back for their bags.',
      'Half the room left. The wrong half.',
    ],
    jokeGrade: "Schrodinger's quorum",
    flavour: {
      left: 'Your caucus leaves in three directions at once.',
      unity: 'Your bloc walks out in matching shirts, in formation.',
      salt: 'Your walkers stop just outside the doors and chant.',
      grassroots: 'You pull quorum. All three of you. The gauge twitches.',
      regional: 'Your delegates walk out straight to the car.',
      observer: 'You followed everyone out. Then back in. Then out.',
      media: "You're not a delegate. You just count the doors.",
      liberal: 'You walk out carrying your speaking notes. Unused, again.',
    },
  },
  enbloc: {
    id: 'enbloc',
    code: 'X15',
    title: 'En Bloc Rush',
    doorSign: 'STUDENT HQ',
    tutorial: [
      'Flick each motion card into its chapter tray.',
      'Full trays move en bloc with a gavel. Pass them before dinner.',
    ],
    win: [
      'Whole trays passed before dinner. Procedure, perfected.',
      'Moving the lot en bloc. All of it. Carried.',
      'From zero of 418 to a respectable some.',
      "Gavel, gavel, gavel. Dinner's at six. Made it.",
      'Every tray moved. The Secretariat applauded, kindly.',
      'The gavel has never been busier. It needs a lie down.',
      'You moved a bloc so big it has a postcode.',
      'Carried en bloc. The Chair would like a glass of water.',
    ],
    lose: [
      'Wrong tray. The Secretariat sorts it back, kindly.',
      "Dinner's at six. It's six. The trays are half full.",
      'Bloc moved, then rescinded. Then moved. Then dinner.',
      'The duplicate motion passed twice. Once each.',
      'You sorted the motions by colour. Creative. Wrong.',
      'Lapsed. The gavel is having a lie down.',
      'Too slow. The bloc is now a working group.',
      'The gavel hit the tray. The tray carried.',
    ],
    flavour: {
      left: 'Some cards are duplicates from rival splinters. Spot them.',
      unity: 'You move blocs with a nod. The nod is bound.',
      salt: "You want a speaker for every card. There isn't time.",
      grassroots: "You're voting unbound. It's still just flicking cards.",
      regional: 'You flick from the back row. Long range. Accurate.',
      observer: 'You think en bloc is French. It sort of is.',
      media: "You count the motions as they fly. 'Zero of 418' is outdated.",
      liberal: 'You flick each card with a straight wrist. Ironed technique.',
    },
  },
  chant: {
    id: 'chant',
    code: 'X4',
    title: 'Chant-off',
    doorSign: 'THE PADDOCK',
    tutorial: [
      'Tap on the beat to out-volume the other bloc.',
      "When someone reads motion 4.67, the floor says 'Six seven!'",
    ],
    win: [
      'Out-chanted the paddock. The duck joined your side.',
      'Volume share: majority. The numbers are the numbers.',
      'Your chant carried. Unanimously. Loudly.',
      'Perfect beats. The other bloc clapped along by mistake.',
      'Six seven! Six seven! Nailed it.',
      'The paddock is yours. The duck has conceded.',
      'Heard from the library. Quiet time is hours away.',
      'Clean chants only, and still the loudest. Impressive.',
    ],
    lose: [
      'The other bloc out-volumed you. Better tempo.',
      "You chanted 'Six seven' at motion 4.66.",
      'Off the beat. You were chanting in another time zone.',
      'Volume share: rounding error.',
      'Your bloc drifted off to lunch mid-chant.',
      'SHAME! (That one was at you.)',
      'Lost to a duck. The duck was on the beat.',
      'Hoarse by the second chorus. Hydrate, comrade.',
    ],
    flavour: {
      left: "Your bloc can't agree on a chant. Try 'Left up!'",
      unity: "Your line leads: 'Student Unity Forever!'",
      salt: "Your bloc leads with 'Why is that though?' At volume.",
      grassroots: 'Three voices. Lovely harmony. Very little volume.',
      regional: "You've practised in the car for six hours.",
      observer: 'You learn the chants during the chant-off.',
      media: "You're not chanting. You're transcribing. Faster.",
      liberal: 'You chant in a pressed shirt. Crisp diction.',
    },
  },
  keytowel: {
    id: 'keytowel',
    code: 'X8',
    title: 'Key AND Towel',
    doorSign: 'FEDLIVING',
    tutorial: [
      'Find your room key AND your towel. Tap spots to search them.',
      "Hand both back before the 12:30 bus. Key alone won't do.",
    ],
    win: [
      'Key AND towel. Deposit returned. Weep with joy.',
      'Both handed in. FedLiving nods, almost warmly.',
      '$50 back. The full $50. Not three twenties.',
      'Towel was in the wardrobe. Folded? No. Present? Yes.',
      'Handed in with minutes to spare. The bus driver nods.',
      'Key, towel, lanyard, dignity. Most of them returned.',
      'You found a second towel. Not yours. Handed it in anyway.',
      'On the bus at 12:29. Legend.',
    ],
    lose: [
      'No towel, no $50.',
      'The bus horn. The bus leaves. The towel stays.',
      "Key's great. Where's the towel?",
      "Found a towel. The wrong room's towel.",
      "You searched the bathroom four times. It's a shared bathroom.",
      "No room swapping. And now there's no room key either.",
      'The towel was under the bed. You checked on the bed.',
      'Bus gone. V/Line, then a bus. Two and a half hours.',
    ],
    jokeGrade: 'No towel, no $50',
    flavour: {
      left: "Your towel is in the other splinter's room.",
      unity: 'Your towel is folded under a stack of spare navy shirts.',
      salt: 'Your towel is under a stack of papers.',
      grassroots: 'Three towels for three delegates. Find yours.',
      regional: "Your towel's already in the car. Your key isn't.",
      observer: 'Someone told you towels are optional. They are not.',
      media: 'Your towel is drying on your notepad. Both are ruined.',
      liberal: 'Your towel is folded with hospital corners. Of course.',
    },
  },
} as const satisfies Record<ContentMinigameId, MinigameCopy>;
