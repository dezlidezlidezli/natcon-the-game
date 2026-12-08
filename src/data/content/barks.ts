/**
 * NPC bark bank (PROPOSAL section 6, extended). Pure data: no helpers.
 *
 * - Ids B1..B46 are the approved proposal bank, word for word; new lines continue from B47.
 * - Every line is at most 60 characters (small pixel font) and plain ASCII.
 * - Faction speakers tease themselves: each faction has the same number of lines (T2).
 * - `context` says when the line is used; `toFactions` narrows a reaction to the player's faction;
 *   `location` pins a line to one hub location; `moment` is emitted when the player hears it
 *   (bingo listens for these).
 */

import type { ContentFactionId } from './factions';

/** Non-faction speakers. Matches the core SpeakerGroup, plus 'reporter' and 'local'. */
export type RoleSpeaker =
  | 'reporter' // notepad reporter NPC on the hub (M4 chasers)
  | 'secretariat' // "please be kind" vest volunteers
  | 'checkin' // Secretariat at the check-in table (L1)
  | 'chair' // the Chair and Business Committee
  | 'security' // Fed Uni security
  | 'fedliving' // accommodation office staff
  | 'driver' // bus driver
  | 'crowd' // the floor as a whole
  | 'duck' // the heckling duck
  | 'local' // a bemused Fed Uni student who lives here
  | 'sign' // a sign, read when you walk past
  | 'screen'; // the big screen through the Auditorium windows

export type BarkSpeaker = ContentFactionId | RoleSpeaker;

export type BarkContext =
  | 'idle' // said to anyone passing
  | 'sameFaction' // to a player of the speaker's own faction
  | 'rivalFaction' // to a player of any other faction
  | 'toMedia' // to a player in Student media
  | 'toObserver' // to a first-year observer player
  | 'afterWin' // the player just walked out of a minigame with a carried grade
  | 'afterLose' // the player just walked out with Lapsed or a joke grade
  | 'location' // only near `location`
  | 'bingoLine' // the nearest NPC, when a bingo line completes
  | 'bingoFull' // the whole hub, on a full bingo card
  | 'fullKit'; // every NPC once, after the twelfth Lanyard Kit item

export type HubLocationId =
  | 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'L6' | 'L7'
  | 'L8' | 'L9' | 'L10' | 'L11' | 'L12' | 'L13' | 'L14';

export type SourceTag =
  | 'owner'
  | 'reported 2023'
  | 'reported 2024'
  | 'reported 2025'
  | 'reported 2026'
  | 'invented';

export interface Bark {
  id: string;
  speaker: BarkSpeaker;
  context: BarkContext;
  text: string;
  location?: HubLocationId;
  toFactions?: readonly ContentFactionId[];
  /** Only said when an NPC of this faction is close by (e.g. the crowd on sighting the Liberal). */
  near?: ContentFactionId;
  /**
   * Tone tag for the evenness audit: 'exclusion' marks a line whose joke is that a faction is
   * alone, shunned or booed (at most four per faction); 'habit' marks a joke about what they do.
   */
  target?: 'habit' | 'exclusion';
  /** The faction a line is about, when not the speaker (e.g. the crowd on the Liberal). */
  about?: ContentFactionId;
  /** `hub:<slug>` moment emitted when the player hears the line. */
  moment?: `hub:${string}`;
  source: SourceTag;
}

export const BARKS = [
  // ---------------------------------------------------------------- Student Unity (16)
  { id: 'B1', speaker: 'unity', context: 'idle', text: 'Unity up!', moment: 'hub:heard-unity-up', source: 'reported 2025' },
  { id: 'B2', speaker: 'unity', context: 'idle', text: 'HECS is best!', moment: 'hub:heard-hecs-best', source: 'reported 2025' },
  { id: 'B3', speaker: 'unity', context: 'idle', text: 'Student Unity Forever!', moment: 'hub:heard-unity-forever', source: 'reported 2025' },
  { id: 'B7', speaker: 'unity', context: 'idle', text: 'Feet up. The numbers are done.', moment: 'hub:heard-feet-up', source: 'invented' },
  { id: 'B204', speaker: 'unity', context: 'location', location: 'L11', text: 'Shirts tucked. Lanyards straight. Feet up.', source: 'reported 2024' },
  { id: 'B47', speaker: 'unity', context: 'idle', text: 'Matching shirts. Matching opinions. Very efficient.', source: 'reported 2024' },
  { id: 'B48', speaker: 'unity', context: 'sameFaction', text: "Navy on navy. Lovely. Sit where you're told.", source: 'invented' },
  { id: 'B49', speaker: 'unity', context: 'sameFaction', text: "Caucus at six. Bring your vote. It's already been counted.", source: 'invented' },
  { id: 'B50', speaker: 'unity', context: 'rivalFaction', text: "Lovely to see you. We've already counted you.", source: 'invented' },
  { id: 'B51', speaker: 'unity', context: 'rivalFaction', text: "Happy to chat. Vote's bound, but happy to chat.", source: 'invented' },
  { id: 'B4', speaker: 'unity', context: 'toMedia', text: 'Student media?! How dare you!', moment: 'hub:heard-how-dare-you', source: 'reported 2024' },
  { id: 'B5', speaker: 'unity', context: 'toMedia', text: 'Would you like a comment? No? Lovely.', source: 'reported 2025' },
  { id: 'B52', speaker: 'unity', context: 'toObserver', text: 'Hold your lanyard up when we do. Perfect. Again.', source: 'invented' },
  { id: 'B53', speaker: 'unity', context: 'toObserver', text: 'Matching shirt? We have spares. Navy only.', source: 'reported 2024' },
  { id: 'B54', speaker: 'unity', context: 'afterWin', text: 'Carried, obviously. We had the numbers.', source: 'invented' },
  { id: 'B55', speaker: 'unity', context: 'afterLose', text: 'Lapsed? Must be a counting error. Recount.', source: 'invented' },

  // ---------------------------------------------------------------- Student Left (16)
  { id: 'B8', speaker: 'left', context: 'idle', text: "If you're not at the table, you're on the menu.", moment: 'hub:heard-on-the-menu', source: 'reported 2023' },
  { id: 'B9', speaker: 'left', context: 'idle', text: 'Two-pronged approach. Third prong pending.', moment: 'hub:heard-two-pronged', source: 'reported 2024' },
  { id: 'B10', speaker: 'left', context: 'idle', text: "We're the Student Left. Formerly. Currently. Pending.", source: 'reported 2025' },
  { id: 'B11', speaker: 'left', context: 'location', location: 'L8', text: 'Has anyone seen our cog table?', moment: 'hub:heard-cog-table', source: 'reported 2025' },
  { id: 'B12', speaker: 'left', context: 'idle', text: 'Which Left? Ask after lunch.', moment: 'hub:heard-which-left', source: 'invented' },
  { id: 'B56', speaker: 'left', context: 'idle', text: "Splinter meeting at two. Splinter's splinter at three.", source: 'invented' },
  { id: 'B57', speaker: 'left', context: 'sameFaction', text: 'Comrade! Wait. Which caucus are you in now?', source: 'invented' },
  { id: 'B58', speaker: 'left', context: 'sameFaction', text: 'Sit with us. Well, with some of us.', source: 'invented' },
  { id: 'B59', speaker: 'left', context: 'rivalFaction', text: "We'd negotiate, but we're negotiating with ourselves.", source: 'invented' },
  { id: 'B60', speaker: 'left', context: 'rivalFaction', text: 'Happy to cog it. Sign here, here, and here.', source: 'reported 2025' },
  { id: 'B61', speaker: 'left', context: 'toMedia', text: "On background we're united. On the record, pending.", source: 'invented' },
  { id: 'B62', speaker: 'left', context: 'toMedia', text: 'Please spell our new name right. Ask us which first.', source: 'reported 2025' },
  { id: 'B63', speaker: 'left', context: 'toObserver', text: "Lobby and protest at once. It's called two prongs.", source: 'reported 2024' },
  { id: 'B64', speaker: 'left', context: 'toObserver', text: "The Left's simple. Five groups, one table, no chairs.", source: 'invented' },
  { id: 'B65', speaker: 'left', context: 'afterWin', text: 'A win for the Left! Which Left? All of them, today.', source: 'invented' },
  { id: 'B66', speaker: 'left', context: 'afterLose', text: "We lost? Must've been the other splinter.", source: 'invented' },

  // ---------------------------------------------------------------- Socialist Alternative (16)
  { id: 'B13', speaker: 'salt', context: 'idle', text: 'Why is that though?', moment: 'hub:heard-why-though', source: 'reported 2024' },
  { id: 'B205', speaker: 'salt', context: 'idle', text: 'Petition? Sign it. Then sign the other one.', source: 'reported 2026' },
  { id: 'B15', speaker: 'salt', context: 'location', location: 'L11', text: "We're not leaving. We're standing outside.", moment: 'hub:heard-standing-outside', source: 'reported 2025' },
  { id: 'B16', speaker: 'salt', context: 'idle', text: "Flyer? You've got one? Have another.", moment: 'hub:heard-second-flyer', source: 'reported 2026' },
  { id: 'B17', speaker: 'salt', context: 'idle', text: "Quorum's a tactic, comrade.", source: 'invented' },
  { id: 'B67', speaker: 'salt', context: 'idle', text: 'This is my indoor voice. Outdoors is louder.', source: 'invented' },
  { id: 'B68', speaker: 'salt', context: 'sameFaction', text: 'Grab a stack of flyers. Grab two. Grab the box.', source: 'reported 2026' },
  { id: 'B69', speaker: 'salt', context: 'sameFaction', text: 'Meet at the doors. Not through them. At them.', source: 'reported 2025' },
  { id: 'B70', speaker: 'salt', context: 'rivalFaction', text: 'Why is that though? No, but why is that though?', source: 'reported 2024' },
  { id: 'B71', speaker: 'salt', context: 'rivalFaction', text: "Good point. Here's a flyer about why it isn't.", source: 'reported 2026' },
  { id: 'B72', speaker: 'salt', context: 'toMedia', text: 'Quote us loudly. We said it loudly.', source: 'invented' },
  { id: 'B73', speaker: 'salt', context: 'toMedia', text: 'Take a flyer for your readers. All of them.', source: 'reported 2026' },
  { id: 'B74', speaker: 'salt', context: 'toObserver', text: "First year? Here's a flyer. And one for your roommate.", source: 'reported 2026' },
  { id: 'B75', speaker: 'salt', context: 'toObserver', text: "Ask 'why is that though?' It works on everything.", source: 'reported 2024' },
  { id: 'B76', speaker: 'salt', context: 'afterWin', text: "A win! We'll celebrate by standing outside.", source: 'reported 2025' },
  { id: 'B77', speaker: 'salt', context: 'afterLose', text: 'Lost? Fine. Why is that though?', source: 'reported 2024' },

  // ---------------------------------------------------------------- Grassroots / Independent (16)
  { id: 'B18', speaker: 'grassroots', context: 'idle', text: 'All three of us made it!', moment: 'hub:heard-all-three', source: 'reported 2026' },
  { id: 'B19', speaker: 'grassroots', context: 'idle', text: "We don't bind. We barely meet.", moment: 'hub:heard-barely-meet', source: 'invented' },
  { id: 'B78', speaker: 'grassroots', context: 'idle', text: "Our caucus is a group chat. It's muted.", source: 'invented' },
  { id: 'B79', speaker: 'grassroots', context: 'idle', text: "We're the swing vote. We swing alone.", source: 'invented' },
  { id: 'B80', speaker: 'grassroots', context: 'location', location: 'L12', text: 'Faction meeting at the picnic table. Seats three.', source: 'reported 2026' },
  { id: 'B81', speaker: 'grassroots', context: 'idle', text: 'Unbound. Unbothered. Mostly unnoticed.', source: 'invented' },
  { id: 'B82', speaker: 'grassroots', context: 'sameFaction', text: "Oh good, you're here. That makes four. A bloc!", source: 'reported 2026' },
  { id: 'B83', speaker: 'grassroots', context: 'sameFaction', text: "Want to share a proxy? We've got the one.", source: 'invented' },
  { id: 'B84', speaker: 'grassroots', context: 'rivalFaction', text: "No offence, but we'll vote however we like.", source: 'invented' },
  { id: 'B85', speaker: 'grassroots', context: 'rivalFaction', text: "We'd pull quorum, but it takes more than three.", source: 'invented' },
  { id: 'B86', speaker: 'grassroots', context: 'toMedia', text: "Interview? I'll need to consult all three of us.", source: 'reported 2026' },
  { id: 'B87', speaker: 'grassroots', context: 'toMedia', text: "Off the record? There's no record. We're three.", source: 'invented' },
  { id: 'B88', speaker: 'grassroots', context: 'toObserver', text: 'Join us! Instant leadership role. Several, actually.', source: 'invented' },
  { id: 'B89', speaker: 'grassroots', context: 'toObserver', text: 'Independent means you pick your own seat. Any seat.', source: 'invented' },
  { id: 'B90', speaker: 'grassroots', context: 'afterWin', text: "A win! Someone write it down. Any of the three.", source: 'invented' },
  { id: 'B91', speaker: 'grassroots', context: 'afterLose', text: "Lost? Classic. We'll release a statement. To us.", source: 'invented' },

  // ---------------------------------------------------------------- Small & Regional indie (16)
  { id: 'B92', speaker: 'regional', context: 'idle', text: 'Drove six hours. Worth it. Probably.', source: 'invented' },
  { id: 'B93', speaker: 'regional', context: 'idle', text: "Where's that, sorry? It's on the map. Small bit.", moment: 'hub:heard-where-sorry', source: 'invented' },
  { id: 'B94', speaker: 'regional', context: 'idle', text: 'Brought exact cash. One $50 note. Ironed.', source: 'owner' },
  { id: 'B95', speaker: 'regional', context: 'idle', text: "Ballarat's practically the city for us.", source: 'invented' },
  { id: 'B96', speaker: 'regional', context: 'idle', text: "Is it Thursday? We've got a motion Thursday.", source: 'owner' },
  { id: 'B97', speaker: 'regional', context: 'location', location: 'L1', text: 'Missed the city bus. Drove. Got here first.', source: 'owner' },
  { id: 'B98', speaker: 'regional', context: 'sameFaction', text: "Another regional! What's your drive? ...Rookie.", source: 'invented' },
  { id: 'B99', speaker: 'regional', context: 'sameFaction', text: 'Sit up the back with us. Closest to the car park.', source: 'invented' },
  { id: 'B100', speaker: 'regional', context: 'rivalFaction', text: 'Oh, a city campus. Lovely for you.', source: 'invented' },
  { id: 'B101', speaker: 'regional', context: 'rivalFaction', text: 'Our motion is on page 498. We know it by heart.', source: 'reported 2026' },
  { id: 'B102', speaker: 'regional', context: 'toMedia', text: 'Put our campus in the headline. Spell it slowly.', source: 'invented' },
  { id: 'B103', speaker: 'regional', context: 'toMedia', text: "We'd do media, but our paper's printed monthly.", source: 'invented' },
  { id: 'B104', speaker: 'regional', context: 'toObserver', text: 'Tip: fill up the tank before the speeches.', source: 'invented' },
  { id: 'B105', speaker: 'regional', context: 'toObserver', text: 'First conference? Mine too. Six hours each way.', source: 'invented' },
  { id: 'B106', speaker: 'regional', context: 'afterWin', text: 'Won! Worth the drive. Mostly.', source: 'invented' },
  { id: 'B107', speaker: 'regional', context: 'afterLose', text: 'Lost, but I saw a kangaroo on the way. Net positive.', source: 'invented' },

  // ---------------------------------------------------------------- First-year observer (16)
  { id: 'B108', speaker: 'observer', context: 'idle', text: "Sorry, which one's quorum? The tall one?", source: 'invented' },
  { id: 'B109', speaker: 'observer', context: 'idle', text: 'Someone said BizComm eats paper. Is that a sandwich?', moment: 'hub:heard-eats-paper', source: 'owner' },
  { id: 'B110', speaker: 'observer', context: 'idle', text: "I've been holding my lanyard up since lunch.", source: 'invented' },
  { id: 'B111', speaker: 'observer', context: 'idle', text: "My lanyard says OBSERVER. So I'm... observing?", source: 'invented' },
  { id: 'B112', speaker: 'observer', context: 'idle', text: 'Someone told me en bloc is French for dinner.', source: 'invented' },
  { id: 'B113', speaker: 'observer', context: 'idle', text: 'Is it always this loud, or is it a special day?', source: 'invented' },
  { id: 'B114', speaker: 'observer', context: 'sameFaction', text: 'Fellow observer! Do you know what is happening?', source: 'invented' },
  { id: 'B115', speaker: 'observer', context: 'sameFaction', text: "Let's sit together and nod at the right bits.", source: 'invented' },
  { id: 'B116', speaker: 'observer', context: 'rivalFaction', text: "Are you the faction with the shirts? Or the other one?", source: 'invented' },
  { id: 'B117', speaker: 'observer', context: 'rivalFaction', text: 'Sorry, am I allowed to talk to you? Are you?', source: 'invented' },
  { id: 'B118', speaker: 'observer', context: 'toMedia', text: 'Are you a journalist? Can you explain everything?', source: 'invented' },
  { id: 'B119', speaker: 'observer', context: 'toMedia', text: "Please don't quote me. I don't know anything yet.", source: 'invented' },
  { id: 'B120', speaker: 'observer', context: 'location', location: 'L8', text: 'The Policy Book is 523 pages. I brought a trolley.', source: 'reported 2026' },
  { id: 'B121', speaker: 'observer', context: 'location', location: 'L11', text: 'Is this the conference? It looks like a lecture.', source: 'invented' },
  { id: 'B122', speaker: 'observer', context: 'afterWin', text: 'You won? Was that good? It sounded good.', source: 'invented' },
  { id: 'B123', speaker: 'observer', context: 'afterLose', text: 'Someone told me losing is basically winning.', source: 'invented' },

  // ---------------------------------------------------------------- Student media (16)
  { id: 'B22', speaker: 'media', context: 'idle', text: 'Nothing ever happens. Filing anyway.', moment: 'hub:heard-nothing-happens', source: 'reported 2025' },
  { id: 'B23', speaker: 'media', context: 'idle', text: "Reporting from the lion's den.", moment: 'hub:heard-lions-den', source: 'reported 2026' },
  { id: 'B25', speaker: 'media', context: 'idle', text: 'The gossip account already has it.', source: 'reported 2026' },
  { id: 'B26', speaker: 'media', context: 'idle', text: 'Wrapped. Like the sandwiches.', source: 'invented' },
  { id: 'B124', speaker: 'media', context: 'idle', text: "Filming's banned. My handwriting should be too.", source: 'reported 2025' },
  { id: 'B125', speaker: 'media', context: 'idle', text: 'Live-blog update: still waiting for quorum.', source: 'reported 2025' },
  { id: 'B126', speaker: 'media', context: 'sameFaction', text: 'Rival masthead? Truce till we find a power point.', source: 'invented' },
  { id: 'B127', speaker: 'media', context: 'sameFaction', text: "Swap quotes? I've got a procedural, you've got lunch.", source: 'invented' },
  { id: 'B24', speaker: 'media', context: 'rivalFaction', text: 'Can I quote you? Anonymously? Per the procedural?', moment: 'hub:heard-anonymously', source: 'reported 2023' },
  { id: 'B128', speaker: 'media', context: 'rivalFaction', text: 'Any comment? A nod counts. That was a nod.', source: 'invented' },
  { id: 'B129', speaker: 'media', context: 'toObserver', text: 'First time? Write everything down. Nobody else will.', source: 'invented' },
  { id: 'B130', speaker: 'media', context: 'toObserver', text: 'Lesson one: the agenda is a rumour.', source: 'invented' },
  { id: 'B131', speaker: 'media', context: 'location', location: 'L9', text: 'Notepad full. Started on a napkin. Now the tray.', source: 'invented' },
  { id: 'B132', speaker: 'media', context: 'idle', text: "Day four headline: 'Day four.' Hard-hitting stuff.", source: 'invented' },
  { id: 'B133', speaker: 'media', context: 'afterWin', text: 'Front page! Well, page four. Online.', source: 'invented' },
  { id: 'B134', speaker: 'media', context: 'afterLose', text: "Lost? I'll call it 'a principled stand'.", source: 'invented' },

  // ---------------------------------------------------------------- Lone Liberal (16)
  { id: 'B20', speaker: 'liberal', context: 'idle', text: 'Is this seat taken? ...Is any seat taken?', target: 'exclusion', moment: 'hub:heard-any-seat', source: 'reported 2025' },
  { id: 'B135', speaker: 'liberal', context: 'idle', text: "I've ironed my shirt. And my lanyard.", target: 'habit', source: 'invented' },
  { id: 'B136', speaker: 'liberal', context: 'idle', text: 'My tie has a tie clip. Standards.', target: 'habit', source: 'invented' },
  { id: 'B137', speaker: 'liberal', context: 'idle', text: "Point of order: what's the catering budget?", target: 'habit', source: 'invented' },
  { id: 'B138', speaker: 'liberal', context: 'idle', text: 'Speaking notes, page one of nine. Never used.', target: 'habit', source: 'invented' },
  { id: 'B139', speaker: 'liberal', context: 'location', location: 'L11', text: 'I sat with the navy shirts. They booed too.', target: 'exclusion', source: 'reported 2025' },
  { id: 'B140', speaker: 'liberal', context: 'sameFaction', text: 'Another Liberal? Compare speaking notes?', target: 'habit', source: 'invented' },
  { id: 'B141', speaker: 'liberal', context: 'sameFaction', text: "Collar up or down? Let's settle this first.", target: 'habit', source: 'invented' },
  { id: 'B142', speaker: 'liberal', context: 'rivalFaction', text: 'Go on then. Boo. Get it out of your system.', target: 'exclusion', source: 'reported 2025' },
  { id: 'B143', speaker: 'liberal', context: 'rivalFaction', text: "Fair point. I've noted it. In triplicate.", target: 'habit', source: 'invented' },
  { id: 'B144', speaker: 'liberal', context: 'toMedia', text: 'On the record: the catering budget concerns me.', target: 'habit', source: 'invented' },
  { id: 'B145', speaker: 'liberal', context: 'toMedia', text: 'Exclusive: nine pages of notes. Want a copy?', target: 'habit', source: 'invented' },
  { id: 'B146', speaker: 'liberal', context: 'toObserver', text: 'Tip: iron your lanyard. Presentation matters.', target: 'habit', source: 'invented' },
  { id: 'B147', speaker: 'liberal', context: 'toObserver', text: "Bring speaking notes. You won't use them. Bring them.", target: 'habit', source: 'invented' },
  { id: 'B148', speaker: 'liberal', context: 'afterWin', text: "A win! I'll add it to my notes. Page ten.", target: 'habit', source: 'invented' },
  { id: 'B149', speaker: 'liberal', context: 'afterLose', text: "Lost. I'll raise a point of order about it.", target: 'habit', source: 'invented' },

  // ---------------------------------------------------------------- Reporter NPCs (8)
  { id: 'B150', speaker: 'reporter', context: 'location', location: 'L7', text: 'Excuse me! Delegate! Quick quote?', source: 'reported 2025' },
  { id: 'B151', speaker: 'reporter', context: 'idle', text: "For or against? Either's fine. Both is better.", source: 'invented' },
  { id: 'B152', speaker: 'reporter', context: 'idle', text: "Spotted. Don't worry, I'll describe you vaguely.", source: 'reported 2023' },
  { id: 'B153', speaker: 'reporter', context: 'idle', text: 'No camera. Just a very detailed notepad.', source: 'reported 2025' },
  { id: 'B154', speaker: 'reporter', context: 'location', location: 'L7', text: 'The footbridge is a public path. I checked.', source: 'invented' },
  { id: 'B155', speaker: 'reporter', context: 'idle', text: 'Sources say you exist. Care to confirm?', source: 'invented' },
  { id: 'B156', speaker: 'reporter', context: 'idle', text: 'Off the record, is anything on the record?', source: 'invented' },
  { id: 'B157', speaker: 'reporter', context: 'afterLose', text: 'Rough round. Care to comment? No? Noted.', source: 'invented' },

  // ---------------------------------------------------------------- Secretariat and check-in (11)
  { id: 'B27', speaker: 'secretariat', context: 'idle', text: 'Lanyard, please. Thank you for being kind.', moment: 'hub:heard-be-kind', source: 'owner' },
  { id: 'B28', speaker: 'secretariat', context: 'idle', text: 'Re-accreditation is quick. Ish.', moment: 'hub:heard-reaccreditation', source: 'reported 2025' },
  { id: 'B29', speaker: 'checkin', context: 'location', location: 'L1', text: 'ID stays sealed in the lanyard.', source: 'owner' },
  { id: 'B42', speaker: 'checkin', context: 'location', location: 'L1', text: "Three twenties? We'll hold the sixty.", moment: 'hub:heard-hold-sixty', source: 'owner' },
  { id: 'B158', speaker: 'secretariat', context: 'location', location: 'L13', text: "Nominations close at noon. It's 11:58.", source: 'owner' },
  { id: 'B159', speaker: 'secretariat', context: 'idle', text: 'Proxy forms were due yesterday. For today.', source: 'owner' },
  { id: 'B160', speaker: 'secretariat', context: 'idle', text: 'Five votes each, maximum. We do count.', source: 'owner' },
  { id: 'B161', speaker: 'secretariat', context: 'idle', text: "Please be kind. I've been here since seven.", source: 'owner' },
  { id: 'B162', speaker: 'secretariat', context: 'location', location: 'L13', text: "Policy Book's in a separate email. Check spam.", source: 'owner' },
  { id: 'B163', speaker: 'secretariat', context: 'location', location: 'L2', text: "No room swapping. It's a fire safety thing.", source: 'owner' },
  { id: 'B164', speaker: 'checkin', context: 'location', location: 'L1', text: 'Warm orange juice? Hour four. Help yourself.', source: 'reported 2024' },

  // ---------------------------------------------------------------- Chair and Business Committee (10)
  { id: 'B30', speaker: 'chair', context: 'idle', text: 'Can we have quorum, please? Anyone?', moment: 'hub:heard-quorum-anyone', source: 'reported 2025' },
  { id: 'B31', speaker: 'chair', context: 'idle', text: 'Quorum is present. Possibly.', moment: 'hub:heard-quorum-possibly', source: 'reported 2025' },
  { id: 'B32', speaker: 'chair', context: 'idle', text: "It's 11:45. We stop at midnight.", source: 'reported 2025' },
  { id: 'B33', speaker: 'chair', context: 'idle', text: 'Moving the chapter en bloc. All twenty-six.', moment: 'hub:heard-en-bloc', source: 'reported 2025' },
  { id: 'B34', speaker: 'chair', context: 'idle', text: 'Carried. ...Rescinded.', moment: 'hub:heard-rescinded', source: 'reported 2025' },
  { id: 'B35', speaker: 'chair', context: 'location', location: 'L11', text: 'Motion 4.67.', source: 'reported 2025' },
  { id: 'B36', speaker: 'chair', context: 'location', location: 'L11', text: 'What motion? There was no motion.', moment: 'hub:heard-no-motion', source: 'owner' },
  { id: 'B37', speaker: 'chair', context: 'idle', text: 'Order paper: zero of 418. Productive.', moment: 'hub:heard-zero-of-418', source: 'reported 2025' },
  { id: 'B38', speaker: 'chair', context: 'idle', text: 'This motion is on the importance of passing the motion.', source: 'reported 2026' },
  { id: 'B165', speaker: 'chair', context: 'afterLose', text: 'The delegate is ruled out of order. Gently.', source: 'invented' },

  // ---------------------------------------------------------------- Security (8)
  { id: 'B39', speaker: 'security', context: 'location', location: 'L4', text: "Quiet time, mate. It's 10:31.", moment: 'hub:heard-quiet-time', source: 'owner' },
  { id: 'B40', speaker: 'security', context: 'location', location: 'L3', text: "Whose vape was that? Callout's yours.", source: 'owner' },
  { id: 'B166', speaker: 'security', context: 'idle', text: "I can remove you from conference. I won't. Probably.", source: 'owner' },
  { id: 'B167', speaker: 'security', context: 'location', location: 'L4', text: 'Torch is on. Nothing to see. Keep it down.', source: 'owner' },
  { id: 'B168', speaker: 'security', context: 'location', location: 'L11', text: 'Keep the doorway clear. Or full. Pick one.', source: 'reported 2025' },
  { id: 'B169', speaker: 'security', context: 'idle', text: "That lanyard tag looks fiddled with. I'm watching it.", source: 'owner' },
  { id: 'B170', speaker: 'security', context: 'location', location: 'L10', text: "Ballot night's in the bar. Not the car park.", source: 'owner' },
  { id: 'B171', speaker: 'security', context: 'location', location: 'L3', text: 'Ten rooms, two levels, one fire alarm. Be nice to it.', source: 'owner' },

  // ---------------------------------------------------------------- FedLiving and the bus (7)
  { id: 'B41', speaker: 'fedliving', context: 'location', location: 'L5', text: "Key's great. Where's the towel?", moment: 'hub:heard-where-towel', source: 'owner' },
  { id: 'B172', speaker: 'fedliving', context: 'location', location: 'L5', text: "No towel, no $50. I don't make the rules.", source: 'owner' },
  { id: 'B173', speaker: 'fedliving', context: 'location', location: 'L5', text: 'Swap rooms? Fire safety says no. So do I.', source: 'owner' },
  { id: 'B174', speaker: 'fedliving', context: 'location', location: 'L5', text: 'Towel goes on the counter. Not in the punch tub.', source: 'reported 2025' },
  { id: 'B43', speaker: 'driver', context: 'location', location: 'L1', text: "Eight o'clock means eight o'clock.", source: 'owner' },
  { id: 'B175', speaker: 'driver', context: 'location', location: 'L1', text: 'Friday, 12:30. The bus will not wait for you.', source: 'owner' },
  { id: 'B176', speaker: 'driver', context: 'location', location: 'L1', text: 'Missed it? V/Line, then a bus. Two and a half hours.', source: 'owner' },

  // ---------------------------------------------------------------- Signs and the big screen (8)
  { id: 'B44', speaker: 'sign', context: 'location', location: 'L11', text: 'SESSION DELAYED. NEW TIME: PENDING.', moment: 'hub:visit-session-delayed', source: 'reported 2025' },
  { id: 'B45', speaker: 'screen', context: 'location', location: 'L11', text: 'Now showing: a phone game, muted, hour four.', source: 'reported 2024' },
  { id: 'B177', speaker: 'sign', context: 'location', location: 'L2', text: 'TO ATM ->', source: 'owner' },
  { id: 'B178', speaker: 'sign', context: 'location', location: 'L9', text: 'FUNCTION ROOM 3. Lunch 12. Dinner 6. No breakfast.', source: 'owner' },
  { id: 'B179', speaker: 'sign', context: 'location', location: 'L4', text: 'QUIET TIME FROM 10:30PM. YES, YOU.', source: 'owner' },
  { id: 'B180', speaker: 'sign', context: 'location', location: 'L13', text: 'BALLOT THURSDAY 9AM-2PM. IN PERSON. PEN PROVIDED.', source: 'owner' },
  { id: 'B181', speaker: 'sign', context: 'location', location: 'L10', text: 'BALLOT NIGHT: THURSDAY. RESULTS: PROBABLY.', source: 'owner' },
  { id: 'B182', speaker: 'sign', context: 'location', location: 'L14', text: 'B BUILDING. NO MOTIONS BEYOND THIS POINT.', source: 'invented' },

  // ---------------------------------------------------------------- The crowd (9)
  { id: 'B183', speaker: 'crowd', context: 'idle', text: 'SHAME!', moment: 'hub:heard-shame', source: 'reported 2025' },
  { id: 'B35b', speaker: 'crowd', context: 'location', location: 'L11', text: 'Six seven!', moment: 'hub:heard-six-seven', source: 'reported 2025' },
  { id: 'B21', speaker: 'crowd', context: 'idle', near: 'liberal', about: 'liberal', target: 'exclusion', text: 'Like spotting a drop bear.', moment: 'hub:heard-drop-bear', source: 'reported 2024' },
  { id: 'B6', speaker: 'crowd', context: 'location', location: 'L4', text: "Punch! It's 11:45!", moment: 'hub:heard-punch', source: 'reported 2025' },
  { id: 'B185', speaker: 'crowd', context: 'bingoLine', text: 'Carried!', source: 'invented' },
  { id: 'B186', speaker: 'crowd', context: 'bingoFull', text: 'Bingo! Bingo!', source: 'invented' },
  { id: 'B187', speaker: 'crowd', context: 'fullKit', text: 'Nice lanyard.', source: 'invented' },
  { id: 'B188', speaker: 'crowd', context: 'location', location: 'L6', text: 'Point of order! ...On the paddock? Sure.', source: 'invented' },
  { id: 'B189', speaker: 'crowd', context: 'afterWin', text: 'Carried! Unanimously! Well, mostly.', source: 'invented' },

  // ---------------------------------------------------------------- The duck (6)
  { id: 'B46', speaker: 'duck', context: 'location', location: 'L7', text: 'Quack. Point of order.', moment: 'hub:heard-duck', source: 'invented' },
  { id: 'B190', speaker: 'duck', context: 'location', location: 'L7', text: 'Quack. Quorum is not present.', source: 'invented' },
  { id: 'B191', speaker: 'duck', context: 'location', location: 'L6', text: 'Quack. Speaking against.', source: 'invented' },
  { id: 'B192', speaker: 'duck', context: 'location', location: 'L7', text: 'Quack. Is that bread or a motion?', source: 'owner' },
  { id: 'B193', speaker: 'duck', context: 'location', location: 'L7', text: 'Quack. The pond does not recognise the Chair.', source: 'invented' },
  { id: 'B194', speaker: 'duck', context: 'toMedia', text: 'Quack. (No comment.)', source: 'invented' },

  // ---------------------------------------------------------------- Fed Uni locals (9)
  { id: 'B195', speaker: 'local', context: 'location', location: 'L8', text: 'Why is the library full of lanyards?', source: 'invented' },
  { id: 'B196', speaker: 'local', context: 'location', location: 'L9', text: 'I just wanted a coffee. Why is there a quorum?', source: 'invented' },
  { id: 'B197', speaker: 'local', context: 'location', location: 'L12', text: 'Is this a festival? Nobody looks happy enough.', source: 'invented' },
  { id: 'B198', speaker: 'local', context: 'idle', text: 'Someone handed me a flyer and a proxy form.', source: 'invented' },
  { id: 'B199', speaker: 'local', context: 'location', location: 'L14', text: 'My summer unit was in there. It moved. Twice.', source: 'invented' },
  { id: 'B200', speaker: 'local', context: 'idle', text: 'Who are the navy people? And the cream people?', source: 'owner' },
  { id: 'B201', speaker: 'local', context: 'location', location: 'L2', text: 'The ATM? Follow the sign. Into the bush. Good luck.', source: 'owner' },
  { id: 'B202', speaker: 'local', context: 'location', location: 'L6', text: 'Is the paddock booked? There is chanting in it.', source: 'invented' },
  { id: 'B203', speaker: 'local', context: 'location', location: 'L10', text: 'The bar has a ballot? We usually just have trivia.', source: 'owner' },
] as const satisfies readonly Bark[];
