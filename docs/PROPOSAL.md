# Natcon: The Game — design proposal (rev 2)

Status: proposal only, nothing built. Reply with IDs (e.g. "yes ST2, M1–M6, X2 X15; no O5; later N4").
Every idea has an ID, a one-line pitch, a **basis tag**, and just enough detail to judge it. My
recommendation for each is in the **Approval checklist** at the end.

**Basis tags.**
- **[owner]** — your briefing, campus notes or direct confirmation.
- **[reported YYYY]** — student-media coverage from that year. Only 2023–2026 material is used.
- **[invented]** — mine, made up for the game.

Sources:
- `docs/REFERENCE_NOTES.md` — your briefing, campus notes and faction looks.
- `docs/LORE.md` — the first lore pass.
- `docs/research/HONI.md` and `docs/research/OTHER_MEDIA.md` — Honi Soit, plus Farrago read in full
  (section 5 wins where they disagree). Woroni could not be read.
- The campus maps and aerials.

**Rule (yours): jokes and references come only from 2023–2026.** Older material sits in the short
"Older, not used" list at the end. The one exception is eating and tearing motions, which you've
confirmed yourself.

ID key: **ST** structure · **R** resources · **E** endings · **F/O** factions · **S** set-up ·
**L** locations · **H** hub and meta systems · **M** required minigames · **X** extra minigames ·
**B** bark bank · **T** tone · **D** design language · **K** tech · **P** build plan ·
**N** no-backend extras. IDs from rev 1 are unchanged; new ones are appended and marked *new*.

---

## 1. Overall structure

**ST1 — Arcade quad.** *Walk the campus, play anything, chase high scores. No week, no plot.* [invented]
Lightest to build, but nothing pulls you back to the hub.

**ST2 — Conference Week (lite campaign) + Arcade.** *Mon to Fri on the real schedule, five short
days, then everything unlocks for score-chasing.* [owner schedule] ★ Recommended.
- Each day has 3–4 slots (morning, after lunch, after dinner, late). The hub clock shows what's on
  ("TUE 2:00pm · Education"), and 2–3 locations glow per slot.
- Results move four resources (R1–R4). Each day ends on a **"Day N: Wrapped"** card
  [reported 2025, the student-media format] with a headline about you.
- A full week is ~20 minigames, about 35–45 minutes. Short runs, so you replay as another faction.
- Running joke [reported 2025]: Monday and Tuesday may "stall" because quorum is withheld. The day
  then jumps straight to the next slot and a cost ticker (H11) rolls on.

**ST3 — Full campaign.** *Every session, every meal; branching deals; a ballot shaped by the whole
week.* [invented] Two to three times the writing and testing. **Later**: ST2 is built so this can
layer on top.

### Resources

- **R1 Numbers** — your vote, proxies (no more than five exercised at once [owner]) and delegates
  you've bound. Drives the floor games and the ballot.
- **R2 Cred** — standing with each faction, one bar per faction. NPCs react to it.
- **R3 Energy** — sleep, coffee, dinner. Unity Punch borrows from tomorrow: the 2023 coverage had
  punch hangovers delaying ballot day [reported 2023].
- **R4 Deposit** — your $50 [owner]. It can be lost to a tampered lanyard, a vape callout or a
  missing towel.

### Endings

- **E1 "Elected"** — enough Numbers on Thursday. [invented]
- **E2 "Respected Across the Floor"** — Cred above half with everyone. Nobody trusts you. [invented]
- **E3 "Policy Wonk"** — your motions passed, against the odds: zero of 418 passed in the first two
  days of 2025. [reported 2025]
- **E4 "Asleep on the V/Line"** — Energy ran out and you missed the 12:30 bus. [owner]
- **E5 "The $50 Lesson"** — deposit gone; extra line if it was 3 × $20. [owner]
- **E6 "Removed by Security"** — three strikes after quiet time. [owner]
- **E7 "Deposit Returned"** (true ending) — key AND towel back, bus caught. "Nothing ever happens.
  And yet." [owner + reported 2025]
- **E8 "Permanently Inquorate"** *new* — every bloc walks; the final screen is an empty hall.
  [reported 2023: Day 4 ended with everyone pulling quorum; 2024: quorum lost, conference over]
- **E9 "Referred to the Next National Executive"** *new* — the week ends with whatever's left
  referred on before dinner. The "everything unfinished" ending. [reported 2025]

---

## 2. Set-up and factions

Each faction gets **one perk, one weakness, two easier minigames, one harder one** and its own NPC
reactions. Every faction is teased three ways: discipline, floor behaviour and identity.
"Easier" = one tier of help; nothing is ever locked.

**F1 Student Left** — *Cream shirt, small red pocket lettering, and a fourth sub-faction since
lunch.* [owner look; reported 2025: "formerly NLS, now including splintered groups"]
- Perk **Two-Pronged Approach** [reported 2024]: once a day, an extra clue in M1 or an extra
  binding in X5.
- Weakness: splinters. A caucus delegate may peel off to "a new grouping". [reported 2024–25:
  state splits]
- Easier: M1, X5. Harder: X3 (every splinter wants your proxy). [invented]
- Signature line: "If you're not at the table, you're on the menu." [reported 2023]

**F2 Student Unity** — *Navy tee, "STUDENT UNITY '26" in big letters, and the numbers are the
numbers.* [owner look; reported 2023 "sea of blue shirts", 2024 matching shirts]
- Perk **The Numbers**: +1 proxy at start, and you see the next three BizComm items. [invented]
- Weakness: media magnet ("Student media?! How dare you!"). Reporters spot you sooner.
  [reported 2024]
- Easier: X3, X2 (Unity "has the power to pull quorum completely" [reported 2025]). Harder: M4.
- Signature: "Unity up!", "HECS is best", the "Student Unity Forever" singalong, Unity Punch.
  [reported 2025]

**F3 Socialist Alternative** — *Keffiyeh, megaphone voice, a flyer for everyone, twice.*
[owner look; reported 2026 flyers joke]
- Perk **Withhold Quorum**: in X2 your walkout counts double, and you can stand right outside the
  doors. [reported 2025]
- Weakness: "Why is that though?" You speak to everything, so the speaking list fights you (X7).
  [reported 2024 + invented]
- Easier: X4, M2 (you've handled more paper than anyone). Harder: X7. [invented]
- Signature: "Do. You. Fight?" [reported 2025]. Treatment of the keffiyeh: see T7.

**F4 Other** — pick a sub-type:
- **O1 Grassroots / Independent** — *Unbound, unconsulted, all three of you.* [reported 2026: about
  three Grassroots delegates] Perk **Unbound**: retry one failed minigame a day. Weakness: one
  faction column in M1 starts locked (no seat at the cog table). Easier: M3, X12. Harder: X6.
- **O2 Small & Regional campus indie** — *Drove six hours; nobody's heard of your uni.* [invented]
  Perk **Long Haul**: Energy drains 25% slower. Easier: X1, M5. Harder: X2.
- **O3 Confused first-year observer** — *Can't vote, doesn't know what a proxy is, will be back.*
  [invented] Built-in easy mode, ignored by reporters, Numbers locked at 0, its own endings.
- **O4 Student media** — *Notepad only: the floor banned filming again.* [reported 2025] Plays the
  inverted games (M4 Get the Quote, M2 Leak the Agenda, X13 home turf). Cred starts low everywhere.
- **O5 The Lone Liberal** — *The only one here; booed from every corner, including the Unity
  delegates you sat with.* [reported 2025; "like spotting a drop bear", reported 2024] Perk **Point
  of Order**: pause any timer 3 s once per game. Weakness: every faction is frosty. Rev 1 said
  "later"; now that it's sourced and teases everyone equally, I recommend **yes (your call)**.

### Set-up options

- **S1 Delegate name** — *Type one or roll a fictional one.* The syllable generator plus a local
  blocklist means it never produces a real hack's name. [invented]
- **S2 Home campus** — *Pick an archetype: Sandstone, Metro Tech, Regional, Satellite,
  Online-only.* No real uni names. [invented]
- **S3 Proxies held** — *0–4 at start; never more than five exercised at once.* [owner]
- **S4 Lanyard** — *Colour, stickers, pins, all on the OUTSIDE.* Tamper with the tag and it's your
  deposit. [owner]
- **S5 Your signature** — *Draw it once.* Signs the Code of Conduct, appears on result cards, and is
  your practice for M1. [owner + invented]
- **S6 Wallet** — *$50 note, 3 × $20, or card only ("no ATM near the accommodation").* [owner]
- **S7 Which bus** — *8:00, 8:30 or 9:00 from Southern Cross. None will wait.* [owner]
- **S8 Difficulty** — *First-year / Delegate / Hack.* Plus separate assists (D9). [invented]
- **S9 Look** — *Body, skin, hair, glasses, tote.* Shirt or keffiyeh comes from your faction.
  [owner looks]
- **S10 Code of Conduct** — *Scroll (it's long), sign.* Skipping the scroll is allowed. It's noted.
  [owner]
- **S11 Policy Book** — *Read all 523 pages / skim / "it was in a separate email?"* Reading costs
  Energy and buys hints. [owner; reported 2026, 523 pages]
- **S12 PreCon** *new* — *Attend PreCon (meet beforehand "to finalise policies (and attack
  strategies)") or sleep in.* Attending gives one pre-signed cog in M1 and costs Energy.
  [reported 2026]

---

## 3. The hub: miniature Mt Helen

North up, residences on the rise, bush all round. About 40 s to cross the map; room to Auditorium
is about 20 s via the footbridge. [owner campus notes, maps]

```
  ~~~~~~~~~ gum bush ~~~~~~~~~   N↑
 [L1]BUS STOP +        [L5]FEDLIVING
   CHECK-IN (Jardine Dr)   office
 [L2]BELLA   [L4]COMMON  [L3]PETER
   GUERIN      ROOM+BBQ     LALOR
   (your room)  kitchenette  (green roofs)
 ========= North Terrace =========
 [L6]paddock  ≈LAKE≈╪≈LAKE≈
               [L7]footbridge
 [L14]B   [L8]LIBRARY  [L9]COATES food
 [L11]AUDITORIUM         court, Fn Rm 3
   (C) ◉bus  [L12]LAWN  [L10]BAR (lakeside)
             [L13]STUDENT HQ / Secretariat
  ~~~~~~~~~ gum bush ~~~~~~~~~
```

| ID | Location | Lives here |
| --- | --- | --- |
| L1 | Jardine Dr bus stop + check-in [owner] | M5; X1 arrival |
| L2 | Bella Guerin Hall [owner] | X9; X11 |
| L3 | Peter Lalor Hall [owner] | X10 |
| L4 | Common room, kitchenette, BBQ [owner] | M6 |
| L5 | FedLiving office [owner] | X8 |
| L6 | North Terrace paddock [owner] | X4 |
| L7 | Lakes + footbridge [owner] | M4 |
| L8 | Library [owner] | M1 |
| L9 | Coates food court / Function Room 3 [owner] | M3; café = Energy |
| L10 | Coates Bar, lakeside [owner] | X13; ballot night |
| L11 | C Building Auditorium (the floor) [owner] | M2, X2, X6, X7, X15–X17 |
| L12 | Central lawn / polling place [owner] | X12 |
| L13 | Student HQ / Secretariat [owner] | X3, X14, X18 |
| L14 | Business School seminar rooms [invented] | X5, X20 |

### Hub design and meta systems

- **H1 Floating virtual stick** ★ — *Appears wherever your thumb lands; analogue; one-handed.*
  Better than tap-to-move for dodging. [invented]
- **H1b Tap-to-move** — *Accessibility toggle.* [invented]
- **H2 Camera** — *Fixed 3/4 follow, slight lead, buildings in front fade.* [invented]
- **H3 Enter by standing** — *Stand in a glowing ring for 0.6 s and the tutorial card slides up.* No
  world buttons. [invented]
- **H4 NPCs** — *Faction clusters in their looks* (navy tees, cream shirts, keffiyehs), notepad
  reporters, Secretariat in "please be kind" vests, a guard after 10:30pm. Barks come from section 6.
  [owner + reported]
- **H5 Day/night** — *17 °C afternoon, cold blue night, lit windows after quiet time.* [owner]
- **H6 Collectibles** — *Lanyard pins, noticeboard flyers, lost towels, Policy Book pages.* [invented]
- **H7 Secrets** — *The "To ATM" sign leading to bush and no ATM; a heckling duck; the water tower.*
  [owner map + invented]
- **H8 NatCon Bingo card** *new* — *A 5×5 card that fills across the week from things you see:
  "quorum withheld", "SHAME!", "en bloc", "Punch! at 11:45", "motion rescinded", "lone Liberal
  booed", "Six seven!".* A line earns a pin, a full card earns an achievement. Squares only come
  from 2023–26 events. [invented device, reported 2023–25 squares]
- **H9 Procedural of the Day** *new* — *Each morning the floor passes one silly procedural that
  modifies that day's minigames.* The pool (2023–25 only):
  - Rename the Business Committee after a meme rabbit [reported 2025]: cosmetic, BizComm signs change.
  - Speakers anonymised [reported 2023]: X13 and M4 quotes are harder to attribute.
  - Student media banned from filming [reported 2025]: on by default, so phones are greyed out on the
    floor.
  - Sing Happy Birthday to a pop star [reported 2023]: a 5 s singalong interrupts one minigame.
  - Expand the floor into the ballot room [reported 2025]: X12 and floor games run together.
  - Refer everything left to the next National Executive [reported 2025]: ends the day early.
- **H10 The Big Screen** *new* — *The Auditorium screen shows a muted phone endless-runner or a
  random video while nothing happens.* It's the hub's idle animation and a loading screen.
  [reported 2023, 2024]
- **H11 Cost-of-Delay ticker** *new* — *On stalled days a HUD ticker counts up: "$300,000 of
  student money and rising".* [reported 2025]
- **H12 Gossip account** *new* — *An anonymous gossip feed in the pause menu posts one-liners about
  what you just did.* [reported 2026]

---

## 4. Required minigames

Common shape [invented]: tutorial card → 3-2-1 → 60–90 s in three ramping beats → result card.
Every minigame is a headless sim plus a view.

### M1 — Cog the motions *(Library, L8)*
*Work out who agrees with whom, get every faction's signature on the cog, and don't read it too
closely.*
- **Basis.** "Cog table" [reported 2025: Labor Left delegates at their cog table], "NLS cog"
  [reported 2023], duplicate motions from a fractured Left and AI-written motions [reported 2025],
  signing and forging signatures [owner brief].
- **Loop.** Phase 1 (~50 s) is a logic grid, 3–4 factions × 3–4 motions. Clues are in floor voice
  ("The faction that wants the Welfare amendment won't share a cog with the duplicate Housing
  motion"). Tap cells for ✓ / ✗ / blank; auto-cross fills obvious cells. Two motion cards may be
  **duplicates** (same text, different splinter); merging them is a free point. One card may be
  "suspiciously fluent" (AI-written), and spotting it earns Cred.
- **Phase 2 (~30 s).** Drag the motions that agree into one composite, then take it round the **cog
  tables**: trace each faction's signature (a dotted path). If a table's head has wandered off,
  **forge** it with a shrinking, stricter path.
- **Controls.** Tap cells, drag cards, trace.
- **Win/lose.** Win with a correctly cogged composite before the bell. Misread a faction and it
  lapses (−Cred with them). Sloppy forgeries get flagged "irregular".
- **Score.** Cells right, clue reveals spent, trace accuracy, time.
- **Ramp.** 3×3 grid, then 4×4 with negative clues, then two composites at once.
- **Faction twist.** Left: free clue (Two-Pronged). Grassroots: one column locked. Media: you
  overhear the cog through glass, so you only get partial clues. PreCon (S12): one signature
  pre-done.
- Note: how a cog is physically signed isn't documented anywhere; that part is invented on top of
  your brief.

### M2 — Business committee *(Auditorium, front table, L11)*
*Motions travel up the table to the Chair. Some of them must not arrive. Tear, sit, shred or eat.*
- **Basis.** Eating, tearing up and destroying motions at BizComm [owner, confirmed from experience].
  BizComm sets the order and decides what's heard [reported 2025]. "[Faction] up" calls [reported
  2025]. 26- and 28-motion blocs and zero of 418 [reported 2025].
- **Loop.** A long table runs up the screen with the Chair at the top and 5–7 committee seats along
  the sides. Motion sheets slide up one at a time. Kill a hostile one with one of four gestures,
  each with its own speed and risk:
  - **Tear** (two-finger pull apart): fast, but noisy.
  - **Sit on it** (drag to your chair): silent, but holds only one at a time.
  - **Shred under the table** (swipe down off the edge): fast, but the floor might see.
  - **Eat** (tap-mash): silent and slow; fills a stomach meter, which water clears.
  Do any of them only while the Chair isn't looking (the eye cue warns a beat ahead). Your own
  faction's motions must reach the Chair.
- **Controls.** Pinch-apart, drag, swipe, tap-mash, tap.
- **Win/lose.** Survive 75 s. Lose if three hostile motions reach the Chair, or you're caught three
  times ("Point of order: is the delegate eating the agenda?").
- **Score.** Hostiles stopped, own motions delivered, stealth bonus. The final line reads like
  "Order paper: 3 of 418 reached".
- **Ramp.** Single sheets, then stacks, then **en bloc** bundles (a whole chapter at once, eaten a
  page at a time), then urgency motions arriving late from the side.
- **Faction twist.** Unity sees the next three. SAlt has an iron stomach. O4 Media plays **Leak the
  Agenda**: photograph sheets before they vanish (on the floor, so it's risky).

### M3 — Dining hall rush *(Coates / Function Room 3, L9)*
*Lunch is at twelve, re-accreditation is at one, and the queue is already round the room.*
- **Basis.** Lunch 12pm, dinner 6pm, no breakfast, meals in Function Room 3 [owner].
  Re-accreditation every session costs up to an hour [reported 2025]. The rest is [invented].
- **Loop.** The queue snakes to the bain-marie while a clock counts toward the next session's
  accreditation. Every 3–5 s a micro-puzzle pops over the person ahead: match their lanyard colour,
  make change for a vending machine, pick out your dietary tray, finish the chant line, "which
  session are they skipping?". Solve it to slip past; fail and you're bumped back. Trays deplete in
  real time.
- **Controls.** Tap or swipe, three options at most, big targets.
- **Win/lose.** Eat before the trays empty **and** make re-accreditation. Cutting past a Secretariat
  volunteer costs Cred ("please be kind").
- **Score.** Places gained, streak, tray temperature, minutes to spare.
- **Ramp.** 5 s puzzles drop to 2.5 s, then mixed types, then a matching-shirt bloc that has to be
  passed as one unit.
- **Faction twist.** Grassroots: a mate saves a spot. Unity: the navy bloc waves you in. SAlt:
  people let you in to stop the flyering.

### M4 — Avoid student media *(Lakes + footbridge, L7)*
*Coates to Auditorium without becoming tomorrow's "Day 3: Wrapped" headline.*
- **Basis.** Student media barred from filming by procedural [reported 2025]. "Student media?! How
  dare you!" [reported 2024]. Unity offering media "a comment" [reported 2025]. The anonymous gossip
  account [reported 2026]. The speaker-anonymity procedural [reported 2023].
- **Loop.** A top-down dash along the lake path and over the footbridge (the choke point).
  Reporters with **notepads, no cameras** have vision cones; break line of sight behind gums,
  noticeboards or a passing bloc. Sightings fill a **Quote meter**. The Auditorium doors are a
  **No Camera Zone**: safe, and their phones grey out.
- **Controls.** The hub stick plus a "No comment" chip (a shield on cooldown). With the anonymity
  procedural (H9) active, the chip becomes "Anonymise": a quote lands, but not on you.
- **Win/lose.** Reach the doors before the bell with the meter under full. Getting quoted is a soft
  loss: −Cred and you're in the headline.
- **Ramp.** One reporter, then a pair, then a live-blogger radioing your position, then the gossip
  account posting where you are.
- **Faction twist.** Unity: spotted sooner. First-year: invisible. O4 Media plays **Get the Quote**:
  you chase delegates while their minders block you, and a Unity NPC keeps offering a comment you
  don't want.

### M5 — Check-in *(Jardine Drive, L1)*
*Four hours in the sun, warm orange juice, then find the $50. Not 3 × $20. Not the $5.*
- **Basis.** $50 deposit, "3 × $20 means we hold $60", ID sealed in the lanyard, signed Code of
  Conduct, room key and towel [owner]. A four-hour wait in the heat on arrival, warm OJ, a phone game
  on the big screen [reported 2024].
- **Loop.** Beat 1 (~15 s), **the wait**: four hours squeezed into seconds. Drag yourself into the
  shrinking shade and tap the (warm) OJ to keep a heat meter down while the clock skips. Beat 2
  (~45 s), **the bag**: drag clutter aside (charger, snacks, the 523-page Policy Book printout,
  flyers, socks) to find the real **$50** among decoys ($5, $20s, a board-game fifty, a folded note
  showing one corner). Beat 3 (~15 s), **hand-over**: slide your ID into the lanyard sleeve (it
  seals, so no re-opening), hand over the $50, trace your S5 signature on the Code of Conduct.
- **Win/lose.** Key and towel issued. Handing over 3 × $20 is a **soft fail**: "We'll hold the full
  $60" (−$10, permanent). Fiddling with the sealed sleeve gets security curious.
- **Score.** Time, decoys untouched, heat, change kept.
- **Ramp.** Tidy bag, then a stuffed one, then notes folded so only colour and the clear window show,
  then a second bag.
- **Faction twist.** SAlt: bag full of papers. Unity: spare proxy forms. Left: badges, so many
  badges. Regional: exact cash on top. First-year: Mum packed snacks.
- Owner check: notes are drawn stylised (colour, size, numeral, window), no real designs or portraits.

### M6 — Mix the punch *(Common room kitchenette, L4)*
*11:45pm, the floor stops for the midnight hard stop, someone yells "Punch!" and you have fifteen
minutes and a tub of red cups.*
- **Basis.** At 11:45pm a session was stopped for the midnight rule and a Unity convener shouted for
  punch [reported 2025]. The Unity Punch tub [reported 2025]. Punch hangovers delaying ballot day
  [reported 2023]. Drinking only in the accommodation, quiet time 10:30pm [owner]. Red cups, recipes,
  the noise meter: [invented].
- **Loop.** The game clock runs 11:45 → midnight. A row of bottles and a tub. Hold to pour (the flow
  ramps), release at the line. Each faction's punch is a brand with its own secret ratio, and orders
  arrive as recipe cards ("Unity Punch: 3 : 1 : classified"). Serve into **red cups** in a rush.
  "Composite" orders must satisfy two factions at once. Every clink and spill fills a **noise
  meter** (it's well past quiet time) and the security torch drifts toward the window.
- **Controls.** Press-hold to pour, release, swipe to swap tub or jug, tap to cup.
- **Win/lose.** Serve the target number of cups within tolerance by midnight with the meter below
  full.
- **Score.** Accuracy, spills, quiet bonus. Optional: drink one yourself for +Cred now and −Energy
  tomorrow (the hangover).
- **Ramp.** Marked jug, then unmarked, then peeled labels, then two orders at once.
- **Faction twist.** Unity: home ground (wider tolerance, the tub is yours). Left: the order changes
  halfway (a new splinter wants less sugar). SAlt: you chant while pouring, so noise doubles but the
  room's Cred goes up.
- Owner's call (T6): what's in it. The default is "ingredients classified", no brands, never shown
  as aspirational.

---

## 5. Extra minigames (briefer)

Rev 1 IDs are unchanged; X15–X20 are new.

- **X1 The Buses Will Not Wait** *(prologue)* — *Wheelie-bag dash through Southern Cross; miss it
  and face the 2.5 h V/Line slog.* [owner]
- **X2 Quorum Pull** *(L11)* — *Two meters, delegates AND votes, both needing 50%; walk your bloc out
  or fetch them back.* [reported 2025: the 50% rule, SAlt withholding quorum for two days, standing
  outside the doors, "Schrödinger's quorum"] Herd delegates out (or in, playing the other side).
  Every proxy-holder who leaves takes up to five votes with them, so the votes meter can fall before
  the delegates meter does. A tie ends with "Schrödinger's quorum".
- **X3 Proxy Shuffle** *(L13)* — *Juggle proxy forms before the deadline; a sixth vote gets voided.*
  [owner] Twist: a faction parks proxies while its delegates stand outside. [reported 2025]
- **X4 Chant-off** *(L6)* — *Call-and-response duel: "Student Unity Forever!" vs "SHAME!" vs "HECS is
  best!".* [reported 2025] A rhythm game; drown out the other bloc. Clean lines only, no profane
  chants. Bonus round: the floor shouts "Six seven!" when motion 4.67 comes up [reported 2025].
- **X5 Caucus Binding** *(L14)* — *Memorise the bound position, then keep your delegates on it while
  everyone lobbies them.* [reported 2025: binding; Grassroots unbound]
- **X6 Counting the Floor** *(L11)* — *"Unity up!": count the cards in a three-second pan.*
  [reported 2025] Estimate the count, with exact-count bonuses.
- **X7 Speaking List** *(L11)* — *Alternate for and against, first-timers up top, and get "Why is that
  though?" off the list.* [invented; reported 2024 line] Drag-to-sort.
- **X8 Key AND Towel** *(L5)* — *Friday, 12:30 bus: find both, return both.* [owner]
- **X9 3am Room Find** *(L2)* — *Identical blocks, phone torch at 4%; your key fits one door; no
  swapping.* [owner]
- **X10 Quiet Time** *(L3)* — *After 10:30pm, past the security torch to the cabin party (or bed).*
  [owner; reported 2025 cabin parties with loud music]
- **X11 Vape vs Fire Alarm** *(L2)* — *Flavoured vape fog, a smoke detector and a callout invoice.*
  [owner rule; reported 2025 vape smoke at cabin parties] A timing and wind game. Failure shows an
  invoice, never a strobe.
- **X12 How-to-Vote Gauntlet** *(L12)* — *Ballot day: a corridor of how-to-vote cards, then fill in
  your own ballot right.* [owner: ballot 9am–2pm; reported 2023: ballot morning, 10 of 12 spots to
  one bloc]
- **X13 Live-blog** *(L10, ballot night)* — *Catch quotes, attribute them correctly, publish before
  the other paper.* [reported 2025–26: live-blogs, "Nothing ever happens"; 2023 anonymity
  procedural]
- **X14 Nominations Close at Noon** *(L13, Wed)* — *Form, seconders, Returning Officer, 11:58am.*
  [owner]
- **X15 En Bloc Chapter Rush** *new (L11)* — *Two days, zero of 418 passed; now pass whole chapters
  before dinner.* [reported 2025] Sort a flood of motion cards into bloc bins by chapter (Women's,
  Ethnocultural…), fast. Overstuff a bloc and someone moves to split it.
- **X16 Hold the Chair** *new (L11)* — *You're the Chair: recognise speakers, rule on points of order,
  hit the 11:45 stop.* [reported 2025: chair changed by procedural, the new chair alarmed at the size
  of the bloc, the midnight rule] Includes a "carried, then rescinded" trap when the last delegate of
  an absent bloc gets the mic. [reported 2025]
- **X17 Campus Vote** *new (L11)* — *For to the left, against to the right; get there before the count
  closes.* [reported 2023] A quick crowd-dodge race to your bound side.
- **X18 Re-accreditation** *new (L13)* — *Every session, every lanyard, every time.* [reported 2025:
  up to an hour per session; owner: Secretariat, "please be kind"] Process a line of lanyards (name,
  photo, colour) fast but kindly. Rushing the volunteer costs Cred.
- **X19 The Stand-off** *new (hub event, Mon–Tue)* — *Quorum is being withheld; spend the dead hours
  usefully as the cost ticker rolls.* [reported 2025: two-day delay, about $300,000] A light hub
  scavenger: deliver messages between faction huddles to broker the deal that restarts the floor.
- **X20 Sweetheart Deal** *new (L14)* — *Match President to one bloc and General Secretary to the
  other before someone reneges.* [reported 2024–25: the Labor deal and the 2025 lockout of SAlt]
  A card-trading negotiation. The lockout side can retaliate by withholding quorum.

**Day mapping (ST2).**
- **Mon:** X1, M5, X19 (stand-off), M3, M2.
- **Tue:** X19 / X15, M1, M4, M3, M6 (late).
- **Wed:** X14, X5, X2, X7, X18.
- **Thu:** X12, X20, X4, X16, X13 (ballot night), M6.
- **Fri:** X8, final bus.
- **Nights:** X9 / X10 / X11 in rotation.

---

## 6. Bark and copy bank *new*

Short lines for NPCs, cards and HUD. None name real people; profane originals are paraphrased.
Tags as above.

**Student Unity (navy tees)**
- B1 "Unity up!" [reported 2025]
- B2 "HECS is best!" [reported 2025]
- B3 "Student Unity Forever!" (the singalong; title only) [reported 2025]
- B4 "Student media?! How dare you!" [reported 2024]
- B5 "Would you like a comment? No? Lovely." [reported 2025, paraphrased]
- B6 "Punch! It's 11:45!" [reported 2025]
- B7 "Feet up. The numbers are done." [invented]

**Student Left (cream shirts)**
- B8 "If you're not at the table, you're on the menu." [reported 2023]
- B9 "Two-pronged approach. Third prong pending." [reported 2024 + invented]
- B10 "We're the Student Left. Formerly. Currently. Pending." [reported 2025 rename + invented]
- B11 "Has anyone seen our cog table? It was here a minute ago." [reported 2025 + invented]
- B12 "Which Left? Ask after lunch." [invented]

**Socialist Alternative (keffiyehs)**
- B13 "Why is that though?" [reported 2024]
- B14 "Do. You. Fight?" [reported 2025]
- B15 "We're not leaving. We're standing outside." [reported 2025]
- B16 "Flyer? You've got one? Have another." [reported 2026]
- B17 "Quorum's a privilege, comrade." [invented]

**Grassroots / independents / Lone Liberal**
- B18 "All three of us made it!" [reported 2026]
- B19 "We don't bind. We barely meet." [invented]
- B20 "Is this seat taken? …Is any seat taken?" [reported 2025 + invented]
- B21 (crowd, sighting a Liberal) "Like spotting a drop bear." [reported 2024]

**Student media**
- B22 "Nothing ever happens. Filing anyway." [reported 2025]
- B23 "Reporting from the lion's den." [reported 2026]
- B24 "Can I quote you? Anonymously? Per the procedural?" [reported 2023]
- B25 "The gossip account already has it." [reported 2026]
- B26 "Day 3: Wrapped. Like the sandwiches." [invented]

**Secretariat**
- B27 "Lanyard, please. Thank you for being kind." [owner]
- B28 "Re-accreditation is quick. Ish." [reported 2025]
- B29 "ID stays sealed in the lanyard, love." [owner]

**Chair and BizComm**
- B30 "Can we have quorum, please? Anyone?" [reported 2025]
- B31 "Quorum is present. Possibly." (Schrödinger's quorum) [reported 2025]
- B32 "It's 11:45. We stop at midnight." [reported 2025]
- B33 "Moving the Women's chapter en bloc. All twenty-six." [reported 2025]
- B34 "Carried. …Rescinded." [reported 2025]
- B35 "Motion 4.67." / Floor: "Six seven!" [reported 2025]
- B36 (chewing) "What motion? There was no motion." [owner]
- B37 "Order paper: zero of 418. Productive." [reported 2025]
- B38 "This motion is on the importance of passing the motion." [reported 2026]

**Campus**
- B39 Security: "Quiet time, mate. It's 10:31." [owner]
- B40 Security: "Whose vape was that? Callout's yours." [owner]
- B41 FedLiving: "Key's great. Where's the towel?" [owner]
- B42 Check-in: "Three twenties? We'll hold the sixty." [owner]
- B43 Bus driver: "Eight o'clock means eight o'clock." [owner]
- B44 HUD ticker: "$300,000 of student money and rising." [reported 2025]
- B45 Big screen caption: "Now showing: a phone game, muted, hour four." [reported 2024]
- B46 Duck: "Quack. Point of order." [invented]

---

## 7. Tone guardrails

- **T1 Satirise the institution, not people.** No real individuals, including office-bearers named in
  the press. [owner]
- **T2 Equal teasing.** Each faction gets one discipline joke, one floor joke and one identity joke.
  The audit counts them per faction (±1). [invented]
- **T3 No positions on real causes.** Motions stay generic. The 2025 emergency-motion fight appears
  only as an "emergency motion moved to the top" mechanic. [invented]
- **T4 Names and marks.**
  - Faction names as you've written them, with no logos.
  - Reported chants and lines only if clean and from 2023–26; profane ones are paraphrased.
  - "NUS" and "NatCon" used as plain words.
  - **Real student papers are not named in-game.** Use fictional mastheads (e.g. "The Lanyard",
    "Quorum Quarterly").
  - **No university logo or crest.** Call it "Mt Helen campus" plus a fictional uni name or "the
    uni".
  - Buildings named after real people become letter + function ("C Building · Auditorium") unless
    you say otherwise.
- **T5 Affection.** Endings land on: people turned up, argued until late, and cared. [invented]
- **T6 Drinking and vaping.** Rule-bureaucracy jokes and next-day consequences, never aspiration.
  [owner rules]
- **T7 Keffiyeh.** It's SAlt's look per your notes, but the garment means more than a faction. Draw
  it carefully and neutrally. It's never the punchline, never damaged, never a prop; SAlt jokes
  target flyers, volume and tactics. [invented]
- **T8 Source pass.** Done against `docs/research/` for this revision. Woroni was unreadable, so
  anything Woroni-only (the 109 of 419 figure, proxies-outside) stays tagged and gets rechecked if it
  becomes readable. [invented]
- **T9 Respect zones** *new*. The Acknowledgement of Country on the title screen (Wadawurrung land)
  is shown plainly, never interrupted or joked about. The First Nations session gets no gag
  minigame. Accessibility failures reported in 2025 are not joke material; the game itself must be
  accessible (D9). [reported 2025 + invented]
- **T10 Recency** *new*. Only 2023–2026 references; older ones live in the list below. The
  exception is motion-eating, which is owner-confirmed. [owner]

---

## 8. Common design language (for parallel builders, then audited)

All [invented] unless noted.

- **D1 UI kit** — `Button` (≥48 pt), `Chip`, `Timer`, `ScoreTicker`, `Meter`, `TutorialCard`,
  `ResultCard`, `PauseSheet`, `Toast`. Minigames compose these and never restyle them.
- **D2 Layout** — top 64 pt HUD, play area in the middle, bottom 40% thumb zone, safe-area insets.
- **D3 Flow and grades** — tutorial → 3-2-1 → play → result → hub. Grades in meeting language:
  *Carried unanimously* (3★) · *Carried* (2★) · *Carried on amendment* (1★) · *Lapsed* ·
  *Ruled out of order*. New in rev 2: *Rescinded* (won, then lost on a technicality) as a
  minigame-specific soft fail.
- **D4 Palette tokens**
  - Campus: `--brick #8a5a3c`, `--tan-roof #cdb38a`, `--gum #6f7f5f`, `--straw #d8c48a`,
    `--lake #22323a`, `--asphalt #5d6266`, `--sky #bcd7e6`.
  - UI: `--ink #1d1f22`, `--paper #f6f1e6`, `--accent #e2683c`, `--good #3f8f5a`, `--bad #c4423a`,
    `--cup-red #c8322b`.
  - Factions: `--unity-navy #1f2f55`, `--left-cream #efe6cf` / `--left-red #b23a32`,
    `--salt-keffiyeh #e9e6df` / `#2a2a2a`, `--indie #7a6aa8`.
  - No raw hex outside the tokens file.
- **D5 Type** — system stack (`ui-rounded, system-ui, -apple-system, sans-serif`); sizes 28 / 17 / 13;
  "Wrapped" headlines in caps.
- **D6 Sound cues** — `tap confirm deny tick score combo win lapse gavel crowd-murmur chant-beat
  shame` (crowd "SHAME!" swell, new). At most three custom cues per minigame.
- **D7 Haptics** — `light | success | fail`, always paired with a visual shake. iOS Safari has no
  vibration.
- **D8 Pause** — auto-pause on visibilitychange; Resume / Restart / Campus / Sound / Help.
- **D9 Accessibility** — never colour alone; reduce motion; no flashing above 3 Hz; captions;
  hold-to-tap alternative; +50% time assist; left-hand mirror.
- **D10 Copy voice** — dry, procedural, ≤ 12 words, Australian spelling, lines drawn from the B bank.
  "Motion lapsed for want of a seconder. And dinner."

---

## 9. Technical framework

All [invented]; unchanged from rev 1 apart from noted additions.

- **K1 Layout** — `src/core` (rng, clock, save, input), `src/sim` (pure TS campaign), `src/hub`,
  `src/ui/kit`, `src/audio` (fixed contract), `src/minigames/<id>/` (index, sim, view, data, test,
  README). Minigames are auto-discovered with `import.meta.glob`, lazy-loaded, and there's no shared
  registry file.
- **K2 Minigame interface (sketch)**
  ```ts
  export interface MinigameMeta {
    id: `M${number}` | `X${number}`;
    title: string; pitch: string; location: LocationId;
    targetSeconds: [min: 60, max: 90];
    cues?: CueName[];                        // ≤ 3 custom
  }
  export interface MinigameContext {
    seed: number; difficulty: 0 | 1 | 2 | 3;
    faction: FactionId; day?: Day;           // undefined in Arcade
    procedural?: ProceduralId;               // H9 modifier of the day
    rng: Rng;
  }
  export type Outcome =
    'unanimous' | 'carried' | 'amended' | 'lapsed' | 'out-of-order' | 'rescinded';
  export interface MinigameResult {
    outcome: Outcome; score: number; stars: 0 | 1 | 2 | 3;
    deltas: Partial<{ numbers: number; cred: Partial<Record<FactionId, number>>;
                      energy: number; deposit: number }>;
    bingo?: BingoSquareId[];                 // H8 squares this run ticked
    stats: Record<string, number>;
  }
  export interface MinigameSim<S, I> {       // pure, fixed 60 Hz
    init(ctx: MinigameContext): S;
    step(state: S, inputs: readonly I[], dt: number): S;
    status(state: S): 'playing' | 'done';
    result(state: S): MinigameResult;
    bot?(state: S, rng: Rng): I[];           // headless tests
  }
  export interface MinigameView<S, I> {
    mount(host: ViewHost): void;             // shared renderer, kit, audio, input
    input(e: GestureEvent): I | null;
    render(state: S, alpha: number): void;
    unmount(): void;                          // frees all GPU resources
  }
  export interface MinigameModule<S = unknown, I = unknown> {
    meta: MinigameMeta; sim: MinigameSim<S, I>; view: MinigameView<S, I>;
  }
  ```
  Seed + input log = replay. That drives the tests, the daily challenge and bug reports.
- **K3 Save** — a versioned JSON blob in localStorage: `{version, setup, campaign, resources, bingo,
  arcade, unlocks, settings}`. Migrations plus `normalizeSave()`; a corrupt campaign never wipes
  settings or bests. Export/import code.
- **K4 Input** — Pointer Events. Gestures: `tap hold swipe drag trace stick` plus **`pinch-apart`**
  (new, for M2's tear). `touch-action:none`, no double-tap zoom, 48 pt targets.
- **K5 Audio** — procedural WebAudio only, unlocked on first touch. Chants are rhythmic synth
  "voices"; the crowd "SHAME!" swell is filtered noise.
- **K6 Budget** (iPhone 12 class) — 60 fps hub, DPR ≤ 2, ≤ 120 draw calls, ≤ 80k tris, ≤ 150 MB.
  Initial JS ≤ 250 KB gz plus three.js; each minigame ≤ 60 KB gz; < 3 s to hub on 4G.
- **K7 Testing** — vitest per minigame: determinism, the bot wins at every difficulty, idling loses,
  bot runs last 60–90 s. Plus save migrations and hub reachability. Playwright 390×844 @2×: boot →
  set-up → each location → autoplay → screenshot the result card.
- **K8 CI/deploy** — Actions: typecheck → vitest → build → Playwright → Pages. Vite `base: './'`.
  `WIP` commits skip deploy.
- **K9 PWA** — manifest (portrait, standalone), a hand-written service worker precaching the build,
  an update toast "New order paper available", icons generated at build time.

---

## 10. Phased build plan

- **P0 Milestone 0** (one agent) — shell, save, input, audio cues, kit and tokens, hub rings for
  L1–L14, set-up flow, the B bank as a data file, and **M5 Check-in as the reference minigame**.
  Plus `MINIGAME_GUIDE.md` and `minigames/_template/`. Gate: CI green, M5 played end to end at
  390×844.
- **P1 Hub art** (parallel) — the chosen art style, faction looks, NPCs, day/night, the big screen.
- **P2 Minigames** (one agent each) — work only in your own folder plus its test. Kit requests go in
  the README. Order: M1–M4, M6, then the approved X games.
- **P3 Campaign** (one agent) — ST2 schedule, resources, endings, Wrapped cards, bingo (H8),
  procedurals (H9).
- **P4 Consistency audit** (one agent) — D1–D10 compliance, T2 joke count, T10 recency check (every
  reported line traced to 2023–26 or [owner]), performance traces, copy pass.

---

## 11. No-backend extras

- **N1 Result card image** — *A shareable "Day 3: Wrapped" card with lanyard, signature and grade.*
  Canvas plus the Web Share API. [reported 2025 format + invented]
- **N2 Daily Order Paper** — *A date-seeded trio of minigames, the same for everyone.* [invented]
- **N3 Challenge links** — *A seed in a URL.* [invented]
- **N4 Ghost replays** — *Race your best input log.* [invented]
- **N5 Faction leaderboards (local)** — *Best Unity delegate on this phone.* [invented]
- **N6 Lanyard gallery** — *Your pins on a corkboard.* [invented]
- **N7 Bingo card share** *new* — *Post your week's bingo card as an image.* [invented, H8]
- **N8 Recap quiz** *new* — *Three questions on today's Wrapped card, "worth 25% of your grade",
  for a Cred bonus.* [reported 2024]

---

## Older, not used (pre-2023)

Cut under T10. Listed so nobody re-adds them by accident.
- Stolen dietary lunches and one-by-one checks (2018)
- Rat noises after a broken deal (2019)
- Laminated-ballot ban (2022)
- BeReal procedural (2022)
- Hijacked chair, lanyards thrown (2022)
- Wrong-lanyard ejection (2022)
- Lost chargers (2022)
- Smokers' area stand-off (2022)
- Doors barricaded against walkouts (2015, 2017)
- Quorum dance break (2017)
- Private faction bingo card (2017): H8 is an invented device, not this
- Speaking-list "formal opposition" gaming (2017)
- Ballots handed to faction heads (2017–18)
- Red cups of faction punch (2016) and "Unity punch is the best punch" (2015)
- Open letters on filming (2015–16)
- "No touching" BizComm rule (2018)
- Zoom mute (2020)
- Candidates withdrawing "unopposed" (2019)
- Older chants (2015–17)

The one kept regardless of year is eating, tearing and binning motions. [owner]

---

## Owner-only decisions

1. Real faction names on shirts and in set-up: confirm.
2. University name: fictional stand-in, or real with no logo?
3. Building names honouring real people (Blainey, Coates, Guerin, Lalor), or letter + function?
4. What's in the punch (M6): "ingredients classified", or explicit?
5. O5 Lone Liberal in (now recommended)?
6. Keffiyeh guardrail (T7) OK?
7. Is Function Room 3 in the Coates?
8. Stylised banknotes OK?
9. Real chants ("HECS is best", "Student Unity Forever", "SHAME!") used verbatim?
10. Real student papers unnamed, with fictional mastheads?

---

## Approval checklist

| ID | Item | Rec |
| --- | --- | --- |
| ST1 | Arcade only | no (inside ST2) |
| ST2 | Conference Week + Arcade | **yes** |
| ST3 | Full campaign | later |
| R1–R4 | Numbers, Cred, Energy, Deposit | yes |
| E1–E7 | Endings | yes |
| E8 | Permanently Inquorate *new* | yes |
| E9 | Referred to next Nat Exec *new* | yes |
| F1 | Student Left | yes |
| F2 | Student Unity | yes |
| F3 | Socialist Alternative | yes |
| O1 | Grassroots / Independent | yes |
| O2 | Small & Regional indie | yes |
| O3 | First-year observer | yes |
| O4 | Student media | yes |
| O5 | Lone Liberal | yes (owner's call) |
| S1–S10 | Set-up options | yes |
| S11 | Policy Book read? | later |
| S12 | PreCon *new* | later |
| L1–L14 | Hub locations | yes |
| H1 | Floating stick | **yes** |
| H1b | Tap-to-move (a11y) | later |
| H2–H7 | Camera, entry, NPCs, day/night, collectibles, secrets | yes |
| H8 | Bingo card *new* | yes |
| H9 | Procedural of the Day *new* | yes |
| H10 | Big screen *new* | yes |
| H11 | Cost-of-delay ticker *new* | yes |
| H12 | Gossip account *new* | later |
| M1 | Cog the motions | yes |
| M2 | Business committee | yes |
| M3 | Dining hall rush | yes |
| M4 | Avoid student media | yes |
| M5 | Check-in (reference) | **yes** |
| M6 | Mix the punch | yes |
| X1 | Buses will not wait | yes |
| X2 | Quorum pull | **yes** |
| X3 | Proxy shuffle | yes |
| X4 | Chant-off | yes |
| X5 | Caucus binding | later |
| X6 | Counting the floor | later |
| X7 | Speaking list | later |
| X8 | Key AND towel | yes |
| X9 | 3am room find | yes |
| X10 | Quiet time | yes |
| X11 | Vape vs fire alarm | later |
| X12 | How-to-vote gauntlet | yes |
| X13 | Live-blog | later |
| X14 | Nominations at noon | later |
| X15 | En bloc chapter rush *new* | **yes** |
| X16 | Hold the Chair *new* | yes |
| X17 | Campus vote *new* | later |
| X18 | Re-accreditation *new* | later |
| X19 | The Stand-off *new* | yes |
| X20 | Sweetheart Deal *new* | later |
| B1–B46 | Bark and copy bank *new* | yes |
| T1–T8 | Tone guardrails | yes |
| T9 | Respect zones *new* | yes |
| T10 | Recency rule *new* | yes |
| D1–D10 | Design language | yes |
| K1–K9 | Tech framework | yes |
| P0–P4 | Build plan | yes |
| N1 | Result card image | yes |
| N2 | Daily Order Paper | yes |
| N3 | Challenge links | later |
| N4 | Ghost replays | later |
| N5 | Faction leaderboards | yes |
| N6 | Lanyard gallery | later |
| N7 | Bingo card share *new* | later |
| N8 | Recap quiz *new* | yes |
