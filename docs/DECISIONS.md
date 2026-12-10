# Decisions (approved by the owner)

These override anything in `PROPOSAL.md` that disagrees.

## Shape

- Not a campaign. Standalone minigames reached by walking a miniature Mt Helen campus. Everything is
  open from the first minute. No overall goal, no progression, no difficulty tiers or ramps.
  One self-contained 45–90 second round per minigame, with seeded variety.
- Persistence: personal best per minigame, a "played" stamp per building, settings, faction and look,
  the Lanyard Kit (collectibles) and the NatCon Bingo card.
- Meters: a Numbers tally that only goes up (saved), and a per-visit Deposit that starts at $50 and is
  docked by comic failures (never saved). No Energy, Cred or faction floor share.
- Set-up is one skippable screen: faction (Student Left, Student Unity, Socialist Alternative, Other:
  Grassroots/Independent, First-year observer, Student media, Lone Liberal),
  with optional name and look. Faction is flavour only.

## First release: ten minigames

| ID | Folder | Minigame | Location |
| --- | --- | --- | --- |
| M5 | `checkin` | Check-in (reference build) | L1 Jardine Drive |
| M1 | `cog` | Cog the motions | L8 Library |
| M2 | `bizcomm` | Business committee | L11 Auditorium, side door |
| M3 | `dining` | Dining hall rush | L9 Coates / Function Room 3 |
| M4 | `media` | Avoid student media | L7 Lakes and footbridge |
| M6 | `punch` | Mix the punch | L4 Common room |
| X2 | `quorum` | Quorum Pull | L11 Auditorium, main doors |
| X15 | `enbloc` | En Bloc Rush | L13 Student HQ / Secretariat |
| X4 | `chant` | Chant-off | L6 Paddock |
| X8 | `keytowel` | Key AND Towel | L5 FedLiving office |

## Content

- Jokes and references from 2023–2026 only. Motions being eaten and torn up is confirmed and core.
- No real individuals, ever. Every faction is teased equally.
- Real faction names on shirts and in set-up; no logos of any organisation.
- "Mt Helen" and "Fed Uni" in text; no university logo.
- Buildings are letter plus function ("C Building Auditorium", "Residences"), not the names that
  honour real people.
- Punch: "ingredients classified". No brands; never aspirational.
- Real chants word for word, clean lines only ("HECS is best", "Student Unity Forever", "SHAME!",
  "Unity up!").
- Student papers appear under fictional mastheads.
- Function Room 3 is placed in the Coates complex.
- The keffiyeh is worn as ordinary clothing, drawn respectfully, and is never the subject of a joke.
- Banknotes are stylised (colour, size, numeral); no real note designs or portraits.

## Look

- Late-90s low-res 3D, made as clear as possible within that style: factions readable by silhouette
  and colour block (navy tee with a wide pale chest band; cream shirt with a red pocket square; bold
  checked keffiyeh), one-pixel dark outlines on characters, pixel name tags, stepped lighting, no
  dither over textures, exact integer upscaling, materials kept apart by lightness.
  Reference pipeline: `concepts/retro/`.

## Process

- One agent per minigame, each working only in its own folder against a common design language,
  followed by a consistency audit.
- The game opens directly on the title screen: no ceremonial, formal or legal text of any kind.
- The political substance is never the joke. Comedy comes only from procedure, factional habits,
  logistics and conference culture (quorum, paper, queues, deposits, chants, deals, lanyards).
  No motion, line or mechanic may make a cause, a demand or the people it is for look trivial,
  silly, naive or not worth passing.
- The name is written "NatCon" (capital C) everywhere players or readers see it: "NatCon: The Game".

## Motions and political substance (from the content review)

- Motions in the policy chapters are plausible and sincere: short, plain titles a real delegate
  would be glad to move, with no comic tag, no petty or absurd version of a real demand and no
  reference to the conference itself.
- Jokes about the agenda, catering or logistics live in a separate Procedural chapter.
- Only Procedural motions may be shown by title while being eaten, torn, sat on, shredded, forged
  onto a cog, or named in a clue about who opposes what. Everywhere else a destroyed sheet shows a
  motion number and a faction colour, never a title or a policy chapter.
- No line may suggest a cause is trivial, unread, interchangeable, performative or merely a
  bargaining chip, and no chapter is named as the one being skipped.
- Typed player names never appear on headlines or share cards.

## Confirmed after the content review

- "HECS is best" stays as a Student Unity chant.
- The keffiyeh stays as the Socialist Alternative look.
- "Do. You. Fight?" appears only in the Chant-off, never as a hub speech bubble.
- The Lone Liberal stays in, teased for habits like every other faction.
- Regional delegate type removed at the owner's request (save v2 migrates a saved 'regional'
  faction to Grassroots / Independent; any unknown saved faction also falls back to Grassroots).
