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
 * - Only PROCEDURAL_MOTIONS may be shown by title while eaten, torn, binned, signed onto a cog or
 *   duplicated. Anywhere else a destroyed sheet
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
  { id: 'pr-1', chapter: 'procedural', title: 'Print Enough Agendas for Everyone in the Room', short: 'Enough agendas', destructible: true },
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

/**
 * BizComm sheets shown by title, cog sheets and En Bloc duplicates come only from here. BizComm
 * sheets show only a motion number and a faction colour stripe unless drawn from this pool.
 */
export const COG_MOTION_POOL = PROCEDURAL_MOTIONS;
export const BIZCOMM_TITLE_POOL = PROCEDURAL_MOTIONS;
export const ENBLOC_DUPLICATE_POOL = PROCEDURAL_MOTIONS;

// ------------------------------------------------------------------ M1 Cog the motions

export const COG_LINES = {
  bell: 'Ding. The cog is what it is.',
} as const;

// ------------------------------------------------------------------ M4 Avoid student media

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
  'DELEGATE SPOTTED ON FOOTBRIDGE, DECLINES TO DECLINE',
  "{FACTION} DELEGATE: 'NO COMMENT' (EXCLUSIVE)",
  'WE ASKED A DELEGATE ONE QUESTION. THEY HID BEHIND A GUM',
  'SOURCES CONFIRM DELEGATE EXISTS',
  'DELEGATE SEEN NEAR LAKE. DUCK UNAVAILABLE FOR COMMENT',
  "'UM': DELEGATE BREAKS SILENCE",
  '{FACTION} DELEGATE HIDES BEHIND SAPLING, FOOLS NO ONE',
  'ANONYMOUS DELEGATE, DEFINITELY YOU, SPEAKS',
  'DAY FOUR: DELEGATE STILL WALKING TO AUDITORIUM',
  "DELEGATE 'NOT AWARE' THERE WAS A FOOTBRIDGE",
  'EXCLUSIVE: DELEGATE HAS OPINIONS, WILL NOT SAY WHICH',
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
 * "Unity up!", "Six seven!"), plus "<faction> up!" calls built on the
 * reported 2025 "[faction] up" voting call. Nothing else is presented as a real chant.
 */
export const CHANT_LINES = [
  { id: 'unity-forever', text: 'Student Unity Forever!', beats: 4, faction: 'unity', source: 'reported 2025' },
  { id: 'hecs-best', text: 'HECS is best!', beats: 3, faction: 'unity', source: 'reported 2025' },
  { id: 'unity-up', text: 'Unity up!', beats: 3, faction: 'unity', source: 'reported 2025' },
  { id: 'shame', text: 'SHAME!', beats: 1, source: 'reported 2025' },
  { id: 'shame-3', text: 'SHAME! SHAME! SHAME!', beats: 3, source: 'reported 2025' },
  { id: 'six-seven', text: 'Six seven!', beats: 2, source: 'reported 2025' },
  { id: 'left-up', text: 'Left up!', beats: 2, faction: 'left', source: 'reported 2025' },
  { id: 'grassroots-up', text: 'Grassroots up!', beats: 3, faction: 'grassroots', source: 'reported 2025' },
  { id: 'indies-up', text: 'Indies up!', beats: 3, faction: 'regional', source: 'reported 2025' },
  { id: 'observers-up', text: 'Observers... up?', beats: 3, faction: 'observer', source: 'invented' },
  { id: 'no-comment', text: 'No comment!', beats: 3, faction: 'media', source: 'invented' },
  { id: 'libs-up', text: 'Libs up!', beats: 2, faction: 'liberal', source: 'invented' },
] as const satisfies readonly ChantLine[];

/** Lead chant per faction (your faction's line leads). */
export const CHANT_LEAD = {
  unity: 'unity-forever',
  left: 'left-up',
  salt: 'shame-3',
  grassroots: 'grassroots-up',
  regional: 'indies-up',
  observer: 'observers-up',
  media: 'no-comment',
  liberal: 'libs-up',
} as const satisfies Record<ContentFactionId, string>;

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
      'Drag clutter aside to dig out the real $50. Not the $5.',
      'Drag it to the desk. Then your ID, then the signed Code.',
    ],
    win: [
      'Key, towel, lanyard. You are now legally a delegate.',
      'Exact $50. The volunteer nearly cried.',
      'Four hours, one note, zero ATMs. Flawless.',
      'ID sealed. Code signed. Towel acquired.',
      'Checked in before the shade moved. Unheard of.',
      'Your lanyard is pristine. Security is disappointed.',
      'Found the fifty under the Policy Book. Classic hiding spot.',
      'Handed over the fifty. It was even a real one.',
    ],
    lose: [
      'That was a board-game fifty. They noticed.',
      "Three twenties. We'll hold the full $60.",
      'The $5 note was a bold choice.',
      'You handed over socks. Please hand over the Code.',
      'Lanyard sleeve fiddled. Security has thoughts.',
      'Wrong pocket, wrong note, wrong queue. Right bag, though.',
      'Still in the queue. Hour five.',
      'A board-game fifty. Lovely artwork. Not legal tender.',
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
      "Each delegate holds up the motion they want. Find it in the tray.",
      'Drag it into the cog. Three sheets in, and everyone signs.',
    ],
    win: [
      'The cog is signed. Nobody remembers agreeing. Perfect.',
      'Every faction signed. Some of them on purpose.',
      'Three sheets in, three signatures. Next table, please.',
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
      'The photocopier jammed. The cog waited politely.',
      'Wrong sheet. The delegate held their sign up higher.',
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
      media: "You're watching through the glass. You read the signs from there.",
      liberal: 'Your signature is very neat. You practised it last night.',
    },
  },
  bizcomm: {
    id: 'bizcomm',
    code: 'M2',
    title: 'Business Committee',
    doorSign: 'BIZCOMM',
    tutorial: [
      'Drag the red sheets to the bin while the Chair is reading.',
      "When the Chair looks up, hands off. Three slips and you're out.",
    ],
    win: [
      'Order paper: 3 of 418 reached. Masterful.',
      'What motion? There was no motion.',
      'Every fifth sheet went down with water. Fibre.',
      'Not a crumb. The Chair suspects nothing.',
      'Your sheets got through. Theirs got digested.',
      'Binned between glances. The Chair never looked up in time.',
      "Filed under 'bin'. Cross-referenced under 'never'.",
      'Clean table. Full stomach. Good governance.',
    ],
    lose: [
      'Point of order: is the delegate eating the agenda?',
      'Caught mid-chew. Ruled out of order.',
      'You reached for a sheet mid-glance. Seen.',
      'Three catches. The Chair has started taking notes.',
      'Stomach full, water gone, motion carried.',
      'You tore it loudly. Everyone turned around.',
      "Their sheet got through. It's on the floor now.",
      'Carried. You could have eaten that. You chose not to.',
    ],
    jokeGrade: 'Ruled out of order',
    flavour: {
      left: 'Some red sheets are from a rival splinter. Bin them gently.',
      unity: 'You put your feet up between sheets.',
      salt: 'You keep offering the red sheets a flyer. Bin them instead.',
      grassroots: "You're the whole committee's crossbench. Bin accordingly.",
      regional: 'Your motion is on page 498. Guard it with your life.',
      observer: 'Someone told you this is normal. It is not. Bin anyway.',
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
      'Tap the right answer over the person ahead to slip past them.',
      'Wrong, and you are bumped back a place. Reach the bain-marie.',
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
      'Miscounted the queue. Back you go.',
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
      'Steer from the food court to the Auditorium doors, unquoted.',
      "Keep out of the reporters' cones. Gums and noticeboards hide you.",
    ],
    win: [
      'Reached the No Camera Zone. Not one sighting.',
      "The live-blog says 'delegate sighted, briefly'. That's all.",
      'You crossed the footbridge like a rumour.',
      'No comment, no headline, no problem.',
      'The reporters filed about the duck instead.',
      'Unquoted. Unseen. Slightly damp.',
      'You kept a gum between you and every notepad.',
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
      'Hold to pour. Let go in the shaded band around the line.',
      'Six cups before midnight. The third part stays classified.',
    ],
    win: [
      'Midnight. Every cup within tolerance. Contents classified.',
      'Precise ratios, zero spills. Quiet time respected. Ish.',
      'Every pour in the band. Nothing here but good order.',
      'Six cups, one tub, zero complaints.',
      'Recipe followed exactly. Recipe remains classified.',
      'Served before midnight. Off to your room, quietly.',
      'Not a drop on the carpet. FedLiving thanks you.',
      'Ratios so precise the Secretariat checked them twice.',
    ],
    lose: [
      'Over the line again. The tub sighs.',
      'Spilled the tub. The carpet now has a position.',
      'Under the line. The cup looks disappointed.',
      'The card said 3 : 1 : classified. You did 1 : 3 : chaos.',
      'Midnight. Six cups, all wrong. Very democratic.',
      'One cup clinked. Then all of them did.',
      'Overflowed. The tub has moved to adjourn.',
      "It's 12:01. The punch is a matter for tomorrow.",
    ],
    flavour: {
      left: 'Halfway through, a new splinter wants less sugar.',
      unity: 'You put your feet up between cups. At 11:50. Bold.',
      salt: 'You pour with one hand and hand out flyers with the other.',
      grassroots: 'Three of you, six cups. Two each. Done by 11:46.',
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
      'Walk up to delegates and they follow you, up to three at a time.',
      'Lead them out the lit doors. Get the room under five by the bell.',
    ],
    win: [
      'Inquorate! The Chair stares at the empty seats.',
      'Out the doors in a neat little line. Very orderly walkout.',
      'Three at a time, out the lit doors. The gauge dropped.',
      'Fifty percent plus one. Democracy, technically.',
      'Room emptied in record time. Even the Chair left.',
      'The Chair counted twice. Still four.',
      'The doors are yours. Nothing ever happens. Now.',
      "Quorum pulled. Everyone's outside, looking pleased.",
    ],
    lose: [
      "Schrodinger's quorum. Present and absent. Bell.",
      'Delegates wandered back for the air-con.',
      'Your line trailed off. The stragglers sat back down.',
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
      'Drag each motion card into its matching chapter tray.',
      'Duplicates go in MERGE. Full trays move en bloc with the gavel.',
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
      grassroots: "You're voting unbound. It's still just sorting cards.",
      regional: 'You sort from the back row. Long reach. Accurate.',
      observer: 'You think en bloc is French. It sort of is.',
      media: "You count the motions as they fly. 'Zero of 418' is outdated.",
      liberal: 'You drag each card with a straight wrist. Ironed technique.',
    },
  },
  chant: {
    id: 'chant',
    code: 'X4',
    title: 'Chant-off',
    doorSign: 'THE PADDOCK',
    tutorial: [
      'Tap as each word of your chant hits the ring.',
      "When the chair reads motion 4.67, the floor says 'Six seven!'",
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
      salt: "Your bloc leads with 'SHAME! SHAME! SHAME!' At volume.",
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
      "Tap the door to hand both in before the 12:30 bus. Key alone won't do.",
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
