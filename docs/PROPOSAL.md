# Natcon: The Game — design proposal (rev 3)

Status: proposal only, nothing built. Reply with IDs (e.g. "yes M1–M6, X2 X15; no O5").

**The shape (decided by you):** a series of minigames. Walk a miniature Mt Helen, step into any
building, play one 45–90 second round, get a score, walk on. Everything is open from the first
minute. No campaign, no goal, no difficulty climb, nothing to remember. A 2-minute session is a
complete session.

**Basis tags.**
- **[owner]** — your briefing or confirmation.
- **[reported YYYY]** — student-media coverage, 2023–2026 only.
- **[invented]** — mine.

Sources: `docs/REFERENCE_NOTES.md`, `docs/LORE.md`, `docs/research/HONI.md`,
`docs/research/OTHER_MEDIA.md` (Farrago section 5 wins where they disagree), campus maps and
aerials.

IDs are stable across revisions. Ideas cut in rev 3 are listed at the end so their IDs are never
reused.

---

## 1. What persists, and nothing else

- **Personal best** per minigame, shown on its result card and on the building's door sign.
- **"Played" stamp** — a rubber-stamp mark on each building you've tried. That's the whole sense
  of progress.
- **Settings** (sound, reduce motion, left-hand) and your faction and look.
- **Lanyard Kit and Bingo card** (H6, H8, approved). They fill passively and gate nothing.

No unlocks, story, goals or fail state that loses anything. Quit mid-round and nothing is lost. The
only possible additions are the optional light meters below.

### Light meters (optional, each approved separately)

None of these gate anything, need managing, or set a target.

- **R5 Numbers tally** — *Every result adds to one HUD count, "Numbers: 1,240". It only goes up and
  there's no target.* Saved between visits: a joke on "the numbers are the numbers", not a goal.
  [invented; reported 2025 "Unity up!" numbers culture] **Recommend yes.**
- **R6 Deposit (per visit)** — *Each visit starts at $50; comic failures dock it, and leaving shows
  "Deposit returned: $35".* Docked by a fiddled lanyard sleeve (M5), 3 × $20 (M5, −$10), a towel not
  returned (X8), or a vape callout (X11, if built). It resets every session and is never saved.
  [owner] **Recommend yes.**
- **R7 Faction floor share** — *A hub bar showing your faction's share of the floor; wins nudge it
  up and more of your faction's crowd appears on campus.* Honest flag: this implies a contest
  between factions and edges toward campaign feel. [invented] **Recommend later (your call).**

**Energy and Cred are cut.** They only make sense with progression: something to spend, recover or
earn toward. Without a campaign they'd be meters that do nothing.

---

## 2. Set-up (one screen, skippable)

- **Faction** — big tiles: Student Left, Student Unity, Socialist Alternative, Other. A **Just
  play** button picks at random. [owner]
- **Optional:** a name (typed, or rolled from fictional syllables) and look (skin, hair, glasses,
  tote). The shirt or keffiyeh comes from the faction. [invented; owner looks]

### Factions are flavour only

Each faction gives your character's look, NPC reactions and barks, and one small comic touch per
minigame (listed under each game). There are no perks, weaknesses or balance changes.

- **F1 Student Left** — *Cream shirt, small red pocket lettering, a new splinter since lunch.*
  [owner look; reported 2025: formerly NLS, now with splintered groups]
- **F2 Student Unity** — *Navy tee, "STUDENT UNITY '26" across the front; "Unity up!"*
  [owner look; reported 2024–25]
- **F3 Socialist Alternative** — *Keffiyeh, megaphone voice, a flyer for everyone.*
  [owner look; reported 2026 flyers joke] See T7.
- **F4 Other** — choose one:
  - **O1 Grassroots / Independent** — *All three of you.* [reported 2026]
  - **O2 Small & Regional indie** — *Drove six hours; "where's that, sorry?"* [invented]
  - **O3 First-year observer** — *A lanyard reading OBSERVER; everyone explains things to you,
    wrongly.* [invented]
  - **O4 Student media** — *Notepad only: the floor banned filming again.* [reported 2025]
  - **O5 Lone Liberal** — *Booed from every corner, even by the people you sat with.*
    [reported 2025] Your call.

---

## 3. The hub: miniature Mt Helen

The map comes from the real campus, compressed so it's dense: about **25 s** to cross, a playable
door every few steps, and the rest is scenery with barks. [owner campus notes, maps]

```
  ~~~~~~~~~ gum bush ~~~~~~~~~   N↑
 [L1]BUS STOP +        [L5]FEDLIVING
   CHECK-IN (Jardine Dr)   office
 [L2]BELLA   [L4]COMMON  [L3]PETER
   GUERIN      ROOM+BBQ     LALOR
 ========= North Terrace =========
 [L6]paddock  ≈LAKE≈╪≈LAKE≈
               [L7]footbridge
 [L14]B   [L8]LIBRARY  [L9]COATES food
 [L11]AUDITORIUM         court, Fn Rm 3
   (C) ◉bus  [L12]LAWN  [L10]BAR
             [L13]STUDENT HQ / Secretariat
  ~~~~~~~~~ gum bush ~~~~~~~~~
```

### Recommended first release: 10 minigames

The six required games plus the four strongest extras (★ = playable door, the rest is scenery).

| ID | Minigame | Location |
| --- | --- | --- |
| M1 | Cog the motions | ★ L8 Library |
| M2 | Business committee | ★ L11 Auditorium (side door) |
| M3 | Dining hall rush | ★ L9 Coates / Function Room 3 |
| M4 | Avoid student media | ★ L7 Lakes + footbridge |
| M5 | Check-in | ★ L1 Jardine Dr |
| M6 | Mix the punch | ★ L4 Common room |
| X2 | Quorum pull | ★ L11 Auditorium (main doors) |
| X15 | En bloc rush | ★ L13 Student HQ / Secretariat |
| X4 | Chant-off | ★ L6 Paddock |
| X8 | Key AND towel | ★ L5 FedLiving |

**Scenery (no door at launch):** L2 Bella Guerin, L3 Peter Lalor, L10 Bar, L12 Lawn, L14 Business
School. Each gets NPC clusters, barks and a sign, and can host a later extra.

### Hub design

- **H1 Floating virtual stick** ★ — *Appears under your thumb; analogue; one-handed.* [invented]
- **H1b Tap-to-move** — *Accessibility toggle.* [invented]
- **H2 Camera** — *Fixed 3/4 follow; buildings in front fade.* [invented]
- **H3 Enter by standing** — *Stand in a door's glowing ring for 0.6 s; a one-card tutorial slides
  up with Play / Not now.* No world buttons. [invented]
- **H4 NPCs** — *Faction clusters in their looks, notepad reporters, Secretariat in "please be kind"
  vests, a security guard.* Barks come from section 6 and react to your faction. [owner + reported]
- **H5 Light** — *One fixed sunny 17 °C afternoon.* [owner] (Day/night belonged to the cut
  campaign; this is simpler.)
- **H7 Secrets** — *The "To ATM" sign that leads into bush; a heckling duck; the water tower.*
  Scenery only, nothing to track. [owner map + invented]
- **H10 The big screen** — *Through the Auditorium windows, a muted phone game plays forever.*
  [reported 2023, 2024]
- **H11 Delay ticker** — *A sign on the Auditorium: "$300,000 of student money and rising".*
  Static scenery. [reported 2025]

### Collectibles and bingo — yes (approved by owner)

Both fill passively from what you see and do, across any number of visits. They never gate a
minigame, have no deadline and need no management. They're viewed from the pause menu.

- **H6 Collectibles: the Lanyard Kit** — *Twelve odd little things lying around campus; walk over one
  to clip it onto your lanyard.* All twelve are on the map from the first minute, several in the
  scenery-only locations, so wandering pays off. Each has a one-line caption:
  1. Spare towel — "Not yours. Hand it in anyway." [owner]
  2. Room key tag — "Swapping is a fire-safety matter." [owner]
  3. A $50 note — "There is no ATM. This is it." [owner]
  4. Warm orange juice — "Hour four." [reported 2024]
  5. The Policy Book — "523 pages. Bookmark on page 2." [reported 2026]
  6. Red cup — "Smells like 11:45." [reported 2025]
  7. A flyer — "You have this one. Have another." [reported 2026]
  8. Reporter's notepad — "Filming's banned. Spelling isn't." [reported 2025]
  9. "HECS is best" badge [reported 2025]
  10. Cog-table leg — "The cog is stable, ish." [reported 2025]
  11. The meme-rabbit nameplate from BizComm [reported 2025]
  12. The "To ATM" sign — "Points at bush." [owner map]
  The kit shows on a small corkboard (this absorbs N6). The full set earns a one-off bark from every
  NPC you pass: "Nice lanyard." Nothing else changes.
- **H8 NatCon Bingo** — *A 5×5 card that ticks itself off as things happen, in minigames or on the
  hub.* The free centre square is "Nothing ever happens". Example squares:
  - From minigames: "Ate a motion", "Schrödinger's quorum", "3 × $20", "Moved en bloc", "Punch!
    at 11:45", "No comment".
  - From the hub: "Lone Liberal booed", "Six seven!", "SHAME!", "Unity up!", "Why is that though?",
    "$300,000 sign", "Handed a second flyer".
  - Squares are drawn from 2023–26 material or owner facts. The card is seeded per install.
  - **A line:** a gavel bang, a confetti burst of torn motion paper, and the nearest NPC yelling
    "Carried!" (two seconds, then you're back walking).
  - **A full card:** the whole hub crowd chants "Bingo! Bingo!" for a beat, your lanyard gets a gold
    BINGO pin, and a fresh card is dealt. No reward beyond the pin.
  - It never prompts you to go and do something, and it never pauses a minigame.

### Optional extras (approve or decline)

- **H9 Procedural of the Day** — a date-seeded silly rule that tweaks one minigame cosmetically
  (e.g. BizComm renamed after a meme rabbit [reported 2025]). *Recommend later.*
- **H12 Gossip feed** — one-liners about your last round, in the pause menu. [reported 2026]
  *Recommend later.*
- **N1 Share card** — the result card as an image via the share sheet. **Recommend yes: the
  lightest extra, with no persistence at all.**

---

## 4. Required minigames

Every minigame is one self-contained 45–90 s round. It plays the same way each time, with seeded
variety (different bag, different clues, different reporter paths). The tutorial is one card. The
round ends with a score and a grade (D3).

### M1 — Cog the motions *(L8 Library)*
*Work out who agrees with whom, then get every faction's signature on the cog.*
- **Basis.** The "cog table" [reported 2025], "NLS cog" [reported 2023], duplicate motions from a
  fractured Left and AI-written motions [reported 2025], signing and forging [owner].
- **How it plays.** First, a 3×3 logic grid (factions × motions) with clues in floor voice. Tap
  cells for ✓ / ✗; obvious cells auto-cross. One pair of cards are duplicates, and merging them
  scores a bonus. Then drag the agreeing motions into one cog and trace each faction's signature
  along a dotted path. A head who's wandered off gets forged on a thinner, stricter path.
- **Controls.** Tap, drag, trace.
- **Ends.** When the cog is signed or the 75 s bell rings. Score: correct cells + trace accuracy +
  time left.
- **Faction flavour.** Left: one of the signature lines is your own splinter's. Media: you're
  watching through the glass, and the clue cards are written in shorthand.

### M2 — Business committee *(L11 Auditorium, side door)*
*Motions slide up the table toward the Chair. Stop the wrong ones: tear, sit on, shred or eat.*
- **Basis.** Motions eaten and torn up at BizComm [owner, confirmed]. BizComm decides what gets
  heard [reported 2025]. Whole chapters en bloc, and zero of 418 passed in two days [reported 2025].
- **How it plays.** Sheets slide up a long table, some marked hostile and some yours. Stop the
  hostile ones while the Chair isn't looking (an eye cue warns a beat ahead):
  - **Tear** (pinch apart): fast and noisy.
  - **Sit on** (drag to your chair): silent, holds one at a time.
  - **Shred** under the table (swipe down).
  - **Eat** (tap-mash): silent, slow, fills a stomach meter that water clears.
  Let your own sheets through. Late in the round, an en bloc bundle arrives and has to be eaten a
  page at a time.
- **Controls.** Pinch, drag, swipe, tap-mash.
- **Ends.** At 75 s, or after three catches ("Point of order: is the delegate eating the agenda?").
  The score card reads "Order paper: 3 of 418 reached".
- **Faction flavour.** SAlt: the sheets include your own paper, which you refuse to eat. Unity:
  you put your feet up between sheets.

### M3 — Dining hall rush *(L9 Coates / Function Room 3)*
*Lunch is at twelve, re-accreditation is at one, and the queue is round the room.*
- **Basis.** Lunch 12pm, meals in Function Room 3 [owner]. Re-accreditation every session, up to an
  hour [reported 2025]. Puzzles [invented].
- **How it plays.** You're in a snaking queue. Every few seconds a micro-puzzle pops over the person
  ahead: match their lanyard colour, make change for the vending machine, pick out your dietary
  tray, finish the chant. Solve it to slip past them; miss it and you're bumped back one place. The
  trays empty as the clock runs.
- **Controls.** Tap one of up to three big answers.
- **Ends.** You reach the bain-marie (with a still-hot bonus) or the trays run out. Score: places
  gained and streak.
- **Faction flavour.** Unity: the navy block waves you through as one unit. SAlt: people let you in
  to stop the flyering. Grassroots: there's no one to save you a spot.

### M4 — Avoid student media *(L7 Lakes + footbridge)*
*Coates to Auditorium without becoming tomorrow's headline.*
- **Basis.** Student media barred from filming [reported 2025]. "Student media?! How dare you!"
  [reported 2024]. The speaker-anonymity procedural [reported 2023]. The gossip account
  [reported 2026].
- **How it plays.** A top-down dash along the lake path and over the footbridge choke point.
  Notepad reporters have vision cones. Break line of sight behind gums, noticeboards or a passing
  bloc. Being seen fills a Quote meter. The Auditorium doors are a No Camera Zone.
- **Controls.** The hub stick, plus a "No comment" chip on a cooldown.
- **Ends.** You reach the doors (score: time + meter left) or get quoted (a funny headline about you
  as the "lose" card).
- **Faction flavour.** Unity: one reporter shouts "would you like a comment?" at *you*. Media: the
  reporters are a rival paper, and they're dodging you too.

### M5 — Check-in *(L1 Jardine Drive)*
*Four hours in the sun, warm orange juice, then find the $50. Not 3 × $20. Not the $5.*
- **Basis.** The $50 deposit, "3 × $20 and we hold $60", ID sealed in the lanyard, Code of Conduct,
  key and towel [owner]. The four-hour wait in the heat with warm OJ [reported 2024].
- **How it plays.**
  1. A few seconds of **the wait**: hours skip by while you shuffle into the shrinking shade.
  2. **The bag**: drag clutter aside (charger, snacks, a 523-page Policy Book printout, socks) to
     find the real $50 among decoys ($5, $20s, a board-game fifty, a folded corner).
  3. **Hand-over**: slide the ID into the lanyard sleeve (it seals), hand over the $50, trace a
     signature on the Code of Conduct.
- **Controls.** Drag, tap, trace.
- **Ends.** Key and towel handed over, with a score for time. Handing over 3 × $20 still finishes,
  with a grade of "We'll hold the full $60."
- **Faction flavour.** Bag contents: SAlt, a stack of papers. Unity, spare proxy forms. Left, badges.
  Regional, exact cash right on top.

### M6 — Mix the punch *(L4 Common room)*
*11:45pm, the floor hits its midnight stop, someone yells "Punch!", and you have a tub and a stack
of red cups.*
- **Basis.** The 11:45pm stop for the midnight rule and the shout for punch, plus the Unity Punch
  tub [reported 2025]. Drinking in the accommodation only, quiet time 10:30pm [owner]. Ratios and
  the noise meter [invented].
- **How it plays.** The clock runs 11:45 to midnight. Recipe cards arrive ("3 : 1 : classified").
  Hold to pour, release at the line, serve red cups. Clinks and spills fill a noise meter (it's
  well past quiet time) and a security torch drifts toward the window.
- **Controls.** Press-hold to pour, release, tap to serve.
- **Ends.** Midnight (score: cups within tolerance) or the noise meter fills (the torch arrives).
- **Faction flavour.** Unity: the tub has your name on it. Left: halfway through, a new splinter
  wants less sugar. SAlt: you chant while you pour.

---

## 5. Extra minigames

Same format. ★ marks the first-release picks.

- **X2 Quorum Pull ★** *(L11 main doors)* — *Two gauges, delegates AND votes, both needing 50%.
  Empty the room, or fill it.*
  - Basis: the 50% rule and SAlt withholding quorum for two days, standing outside [reported 2025];
    "Schrödinger's quorum" [reported 2025].
  - Plays: sheepdog-herd delegates out through the doors. A proxy-holder leaving takes up to five
    votes, so the votes gauge can crash first. Seeded flip: some rounds you're filling the room
    instead.
  - Ends: a gauge crosses 50% before 60 s. If it's level at the bell, the grade is "Schrödinger's
    quorum".
  - Flavour: SAlt walkers stop just outside and chant. Unity walk out in matching shirts, in
    formation.
- **X15 En Bloc Rush ★** *(L13 Student HQ)* — *Zero of 418 passed in two days; now pass whole
  chapters before dinner.*
  - Basis: [reported 2025].
  - Plays: motion cards pour in; flick each into its chapter bin (Women's, Ethnocultural, Welfare…).
    Full bins get moved "en bloc" with a gavel.
  - Ends: 60 s; score is motions passed.
  - Flavour: Left gets duplicate cards from rival splinters.
- **X4 Chant-off ★** *(L6 Paddock)* — *Call and response: "Student Unity Forever!" vs "SHAME!" vs
  "HECS is best!".*
  - Basis: [reported 2025].
  - Plays: tap on the beat to out-volume the other bloc. "Six seven!" bonus beats when motion 4.67 is
    read [reported 2025].
  - Ends: 60 s; score is volume share.
  - Flavour: your faction's line leads. Clean chants only.
- **X8 Key AND Towel ★** *(L5 FedLiving)* — *The bus leaves at 12:30. Find the key, find the towel,
  hand back both.*
  - Basis: [owner].
  - Plays: search a dorm room (under the bed, the wardrobe, the shared bathroom) by tapping hiding
    spots.
  - Ends: both handed in (score: time) or the bus horn. Key only gets the grade "No towel, no $50."
  - Flavour: SAlt's towel is under a stack of papers. Unity's is in the punch tub.

Later candidates (one line each):
- **X1 The Buses Will Not Wait** — Southern Cross dash with a wheelie bag. [owner]
- **X3 Proxy Shuffle** — hand out forms without anyone exercising more than five votes. [owner]
- **X5 Caucus Binding** — keep your bloc on the bound vote as everyone lobbies them. [reported 2025]
- **X6 Counting the Floor** — "Unity up!": count the cards in a three-second pan. [reported 2025]
- **X7 Speaking List** — sort for/against, and keep "Why is that though?" off the list.
  [invented; reported 2024]
- **X9 3am Room Find** — identical doors, torch at 4%, no swapping. [owner]
- **X10 Quiet Time** — sneak past the security torch after 10:30pm. [owner; reported 2025 cabin
  parties]
- **X11 Vape vs Fire Alarm** — exhale out the window before the detector trips. [owner]
- **X12 How-to-Vote Gauntlet** — swipe away the cards, fill in your own ballot. [owner; reported
  2023]
- **X13 Live-blog** — fling quotes to the right speaker before the other paper. [reported 2023–26]
- **X14 Nominations at Noon** — form, seconders, Returning Officer, 11:58am. [owner]
- **X16 Hold the Chair** — recognise speakers, rule points of order, stop at 11:45.
  [reported 2025]
- **X17 Campus Vote** — for to the left, against to the right, before the count closes.
  [reported 2023]
- **X18 Re-accreditation** — process a lanyard line quickly but kindly. [reported 2025; owner]
- **X20 Sweetheart Deal** — pair President and General Secretary before someone reneges.
  [reported 2024–25]

---

## 6. Bark and copy bank

Short lines for NPCs, signs and result cards. No real people named; profane originals are
paraphrased.

**Unity**
- B1 "Unity up!" [reported 2025]
- B2 "HECS is best!" [reported 2025]
- B3 "Student Unity Forever!" (title only) [reported 2025]
- B4 "Student media?! How dare you!" [reported 2024]
- B5 "Would you like a comment? No? Lovely." [reported 2025]
- B6 "Punch! It's 11:45!" [reported 2025]
- B7 "Feet up. The numbers are done." [invented]

**Left**
- B8 "If you're not at the table, you're on the menu." [reported 2023]
- B9 "Two-pronged approach. Third prong pending." [reported 2024 + invented]
- B10 "We're the Student Left. Formerly. Currently. Pending." [reported 2025 + invented]
- B11 "Has anyone seen our cog table?" [reported 2025 + invented]
- B12 "Which Left? Ask after lunch." [invented]

**SAlt**
- B13 "Why is that though?" [reported 2024]
- B14 "Do. You. Fight?" [reported 2025]
- B15 "We're not leaving. We're standing outside." [reported 2025]
- B16 "Flyer? You've got one? Have another." [reported 2026]
- B17 "Quorum's a privilege, comrade." [invented]

**Grassroots / Liberal**
- B18 "All three of us made it!" [reported 2026]
- B19 "We don't bind. We barely meet." [invented]
- B20 "Is this seat taken? …Is any seat taken?" [reported 2025 + invented]
- B21 Crowd, on sighting a Liberal: "Like spotting a drop bear." [reported 2024]

**Media**
- B22 "Nothing ever happens. Filing anyway." [reported 2025]
- B23 "Reporting from the lion's den." [reported 2026]
- B24 "Can I quote you? Anonymously? Per the procedural?" [reported 2023]
- B25 "The gossip account already has it." [reported 2026]
- B26 "Wrapped. Like the sandwiches." [invented]

**Secretariat, Chair, BizComm**
- B27 "Lanyard, please. Thank you for being kind." [owner]
- B28 "Re-accreditation is quick. Ish." [reported 2025]
- B29 "ID stays sealed in the lanyard, love." [owner]
- B30 "Can we have quorum, please? Anyone?" [reported 2025]
- B31 "Quorum is present. Possibly." [reported 2025]
- B32 "It's 11:45. We stop at midnight." [reported 2025]
- B33 "Moving the Women's chapter en bloc. All twenty-six." [reported 2025]
- B34 "Carried. …Rescinded." [reported 2025]
- B35 "Motion 4.67." / Floor: "Six seven!" [reported 2025]
- B36 Chewing: "What motion? There was no motion." [owner]
- B37 "Order paper: zero of 418. Productive." [reported 2025]
- B38 "This motion is on the importance of passing the motion." [reported 2026]

**Campus**
- B39 Security: "Quiet time, mate. It's 10:31." [owner]
- B40 Security: "Whose vape was that? Callout's yours." [owner]
- B41 FedLiving: "Key's great. Where's the towel?" [owner]
- B42 Check-in: "Three twenties? We'll hold the sixty." [owner]
- B43 Bus driver: "Eight o'clock means eight o'clock." [owner]
- B44 Sign: "$300,000 of student money and rising." [reported 2025]
- B45 Big screen: "Now showing: a phone game, muted, hour four." [reported 2024]
- B46 Duck: "Quack. Point of order." [invented]

---

## 7. Tone guardrails

- **T1** — Satirise the institution, never real people (including office-bearers named in the
  press). [owner]
- **T2** — Equal teasing: each faction gets roughly the same number of jokes; the audit counts them.
- **T3** — No positions on real causes; motions stay generic.
- **T4 Names and marks**
  - Faction names as you've written them, with no logos.
  - Clean reported chants only; profane ones are paraphrased.
  - Real student papers aren't named; use fictional mastheads.
  - No university logo; call it "Mt Helen campus" plus a fictional uni name.
  - Buildings named after real people become letter + function unless you say otherwise.
- **T5** — Affection: mock the circus, respect the delegates.
- **T6** — Drinking and vaping appear as rule-bureaucracy jokes, never aspirational.
- **T7** — The keffiyeh is drawn carefully and neutrally. It's never the punchline or a prop. SAlt
  jokes target flyers, volume and tactics.
- **T8** — Source pass done against `docs/research/`. Woroni-only items stay unconfirmed.
- **T9** — The Acknowledgement of Country (Wadawurrung land) on the title screen is shown plainly.
  No gags about the First Nations session or about accessibility failures.
- **T10** — Recency: references only from 2023–2026. Motion-eating is the owner-confirmed
  exception.

---

## 8. Common design language

- **D1 UI kit** — `Button` (≥48 pt), `Chip`, `Timer`, `ScoreTicker`, `Meter`, `TutorialCard`
  (exactly one card), `ResultCard`, `PauseSheet`, `Toast`. Minigames never restyle them.
- **D2 Layout** — top 64 pt HUD, play area in the middle, bottom 40% thumb zone, safe areas.
- **D3 Flow and grades** — one card → 3-2-1 → play → result card (score, personal best, grade,
  *Again* / *Back to campus*, optional *Share*).
  - Grades by score threshold: *Carried unanimously* · *Carried* · *Carried on amendment* ·
    *Lapsed*.
  - Per-game joke grades: *Ruled out of order*, *Rescinded*, *Schrödinger's quorum*, "We'll hold the
    full $60".
- **D4 Palette tokens**
  - Campus: `--brick #8a5a3c`, `--tan-roof #cdb38a`, `--gum #6f7f5f`, `--straw #d8c48a`,
    `--lake #22323a`, `--asphalt #5d6266`, `--sky #bcd7e6`.
  - UI: `--ink #1d1f22`, `--paper #f6f1e6`, `--accent #e2683c`, `--good #3f8f5a`, `--bad #c4423a`,
    `--cup-red #c8322b`.
  - Factions: `--unity-navy #1f2f55`, `--left-cream #efe6cf` / `--left-red #b23a32`,
    `--salt-keffiyeh #e9e6df` / `#2a2a2a`, `--indie #7a6aa8`.
  - Tokens only, no raw hex.
- **D5 Type** — system stack only; sizes 28 / 17 / 13.
- **D6 Sound cues** — `tap confirm deny tick score win lapse gavel crowd-murmur chant-beat shame`;
  at most three custom cues per game.
- **D7 Haptics** — paired with a visual shake; iOS Safari has no vibration.
- **D8 Pause** — auto-pause when the app is backgrounded; Resume / Restart / Campus / Sound.
- **D9 Accessibility** — never colour alone; reduce motion; no flashing above 3 Hz; captions;
  hold-to-tap alternative; +50% time option; left-hand mirror.
- **D10 Copy voice** — dry, procedural, ≤ 12 words, Australian spelling, lines from the B bank.

---

## 9. Technical framework

- **K1 Layout** — `src/core` (rng, input, save), `src/hub`, `src/ui/kit`, `src/audio` (fixed
  contract), and `src/minigames/<id>/` (index, sim, view, data, test, README). Minigames are
  auto-discovered and lazy-loaded; there's no shared registry.
- **K2 Minigame interface**
  ```ts
  export interface MinigameMeta {
    id: `M${number}` | `X${number}`;
    title: string; pitch: string; location: LocationId;
    seconds: number;                         // 45–90
    cues?: CueName[];                        // ≤ 3 custom
  }
  export interface MinigameContext {
    seed: number;                            // seeded variety, same rules every time
    faction: FactionId;                      // cosmetic/comic only
    rng: Rng;
  }
  export interface MinigameResult {
    score: number;
    grade: 'unanimous' | 'carried' | 'amended' | 'lapsed' | string; // string = joke grade
    headline?: string;                        // for the share card
    bingo?: SquareId[];                       // H8 squares this round ticked
    numbers?: number;                         // R5 tally added (if approved)
    depositDock?: { amount: number; reason: string }; // R6 (if approved)
  }
  export interface MinigameSim<S, I> {       // pure, fixed 60 Hz
    init(ctx: MinigameContext): S;
    step(state: S, inputs: readonly I[], dt: number): S;
    done(state: S): boolean;
    result(state: S): MinigameResult;
    bot(state: S, rng: Rng): I[];            // for headless tests
  }
  export interface MinigameView<S, I> {
    mount(host: ViewHost): void;
    input(e: GestureEvent): I | null;
    render(state: S, alpha: number): void;
    unmount(): void;                          // frees all GPU resources
  }
  export interface MinigameModule<S = unknown, I = unknown> {
    meta: MinigameMeta; sim: MinigameSim<S, I>; view: MinigameView<S, I>;
  }
  ```
- **K3 Save** — a tiny localStorage JSON:
  `{ version, settings, faction, look?, name?, best: {[id]: score}, played: {[id]: true},
  numbers?: number, floorShare?: number, kit: ItemId[], bingo: { seed, ticked: SquareId[],
  cards: number } }`. R6 Deposit lives in memory only. Versioned with
  migrations; anything unreadable resets to defaults without throwing.
- **K4 Input** — Pointer Events: `tap hold swipe drag trace pinch-apart stick`; no zoom; 48 pt
  targets.
- **K5 Audio** — procedural WebAudio only, unlocked on first touch.
- **K6 Budget** (iPhone 12 class) — 60 fps hub, DPR ≤ 2, ≤ 120 draw calls, ≤ 80k tris. Initial JS
  ≤ 250 KB gz plus three.js; each minigame ≤ 60 KB gz; under 3 s to the hub on 4G.
- **K7 Testing** — vitest per minigame:
  - determinism;
  - the bot finishes with a non-zero score;
  - idling ends cleanly;
  - rounds last 45–90 s.
  Plus save-migration and hub-reachability tests, and Playwright at 390×844 @2×: boot → every door
  → autoplay → screenshot the result card.
- **K8 CI/deploy** — Actions: typecheck → test → build → Playwright → GitHub Pages; relative URLs;
  `WIP` commits skip deploy.
- **K9 PWA** — manifest (portrait, standalone), a precaching service worker, offline after first
  load.

---

## 10. Build plan

- **P0** (one agent) — shell, save, input, audio, UI kit and tokens, hub with L1–L14 (doors for the
  ten first-release games), set-up screen, B bank as data, and **M5 Check-in as the reference
  minigame**, plus `MINIGAME_GUIDE.md` and `_template/`. Gate: M5 plays end to end at 390×844 in CI.
- **P1** (one agent, parallel) — hub art in the chosen style, faction looks, NPCs, barks.
- **P2** (one agent per minigame) — each copies `_template/` and works only in its own folder.
  Order: M1–M4, M6, X2, X15, X4, X8.
- **P3** (one agent) — consistency audit: kit-only UI, tokens, one-card tutorials, 45–90 s bot
  rounds, grades wording, T2 joke count, T10 recency, performance.

---

## 11. Cut in rev 3 (campaign ideas, not used; IDs retired)

- **Structure:** ST1 (now simply *the* design), ST2 Conference Week, ST3 campaign. Mon–Fri slots,
  day mapping, "Day N: Wrapped".
- **Resources and endings:** R1 Numbers, R2 Cred, R3 Energy and R4 Deposit as campaign meters
  (Numbers and Deposit return in lighter form as R5 and R6), E1–E9.
- **Set-up:** S2 home campus, S3 proxies held, S5 stored signature, S6 wallet, S7 bus choice,
  S8 difficulty, S10 Code of Conduct (now inside M5), S11 Policy Book, S12 PreCon. S1 name, S4
  lanyard and S9 look survive only as optional flavour in §2.
- **Factions:** all perks, weaknesses and easier/harder lists. O3's easy mode. O4's inverted
  games.
- **Hub:** H5 day/night cycle.
- **Minigames:** X19 The Stand-off; all "ramp" tiers.
- **Extras:** N5 faction leaderboards, N7 bingo share, N8 recap quiz.
- **Older references (pre-2023)**, still excluded under T10: stolen lunches (2018), rat noises
  (2019), laminated ballots, BeReal, hijacked chair, wrong lanyard, lost chargers, smokers' area
  (all 2022), barricaded doors, dance break, the private faction bingo card of 2017 (H8 is our own invention), formal-opposition gaming (2015–17),
  red-cup punch (2015–16), open letters on filming, "no touching" rule, Zoom mute.

---

## Owner-only decisions

1. Real faction names on shirts and in set-up: confirm.
2. University name: fictional stand-in, or real with no logo?
3. Building names honouring real people (Blainey, Coates, Guerin, Lalor), or letter + function?
4. Punch contents: "classified" (default) or explicit?
5. Include O5 Lone Liberal?
6. Keffiyeh guardrail (T7) OK?
7. Is Function Room 3 in the Coates?
8. Stylised banknotes OK?
9. Reported chants used verbatim?
10. Fictional mastheads instead of real student papers?
11. First release of 10 (M1–M6 + X2, X15, X4, X8): right picks?
12. Light meters: R5 Numbers tally and R6 Deposit in? R7 floor share now, later or never?

---

## Approval checklist

| ID | Item | Rec |
| --- | --- | --- |
| R5 | Numbers tally (only goes up) | yes |
| R6 | Deposit, per visit | yes |
| R7 | Faction floor share | later / your call |
| F1–F3 | Factions (flavour only) | yes |
| O1–O4 | Other sub-types | yes |
| O5 | Lone Liberal | your call |
| S1, S4, S9 | Optional name / lanyard / look | yes |
| L1–L14 | Hub map (5 scenery-only) | yes |
| H1 | Floating stick | **yes** |
| H1b | Tap-to-move | later |
| H2–H4, H7 | Camera, entry, NPCs, secrets | yes |
| H10–H11 | Big screen, delay sign | yes |
| H6 | Collectibles (Lanyard Kit, 12 items) | **yes (approved by owner)** |
| H8 | NatCon Bingo | **yes (approved by owner)** |
| H9 | Procedural of the Day | later |
| H12 | Gossip feed | later |
| M1–M6 | Required minigames | **yes** |
| X2 | Quorum pull | **yes** |
| X15 | En bloc rush | **yes** |
| X4 | Chant-off | **yes** |
| X8 | Key AND towel | **yes** |
| X1, X3, X5–X7, X9–X14, X16–X18, X20 | Later candidates | later |
| B1–B46 | Bark bank | yes |
| T1–T10 | Tone guardrails | yes |
| D1–D10 | Design language | yes |
| K1–K9 | Tech | yes |
| P0–P3 | Build plan | yes |
| N1 | Share card | **yes** |
| N2 | Daily seed | later |
| N3 | Challenge links | later |
| N4 | Ghost replays | no |
| N6 | Lanyard gallery | merged into H6 |
