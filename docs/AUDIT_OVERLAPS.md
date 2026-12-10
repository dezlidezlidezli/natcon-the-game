# Campus overlap audit

A mechanical audit of everything placed on the hub campus: data first (pure TypeScript), then the
screen (real browser). Both are re-runnable and both are at zero.

## How to run

```
npx vitest run tests/hubaudit.test.ts                 # data audit (A); HUB_AUDIT_PRINT=1 lists every item
npx vite --port 5382 --strictPort &                   # then the screen audit (B):
NATCON_URL=http://localhost:5382/ node tests/e2e/overlap.cjs
#   OVERLAP_VIEWPORTS=390x844  OVERLAP_GRID=6 (m)  OVERLAP_SHOTS=<dir>  OVERLAP_VERBOSE=1
```

If other work is editing files while it runs, Vite's reloads destroy the page mid-run: serve with
HMR and the watcher off (a config that spreads `vite.config.ts` and sets `server.hmr: false`).

## Method

### A. Data audit: `auditHub()` in `src/data/hubAudit.ts`

It returns `Problem { kind, ids, at, amount, note, allowed? }[]`. The test asserts no problem
outside `ALLOW` (each entry commented with why) and that every `ALLOW` entry is still needed.

Inventory, each with a footprint (box, circle, ellipse or oriented strip):

- **Colliders**: `namedSolids()` in `src/data/hub.ts` (`solids()` is now built from it): hedges,
  paddock fence and gate posts, channel, lakes, buildings, door frames, porch posts, outdoor gate
  arches, bridge rails, props.
- **Drawn solids**: an independent list in `hubAudit.ts` mirroring the sizes `world.ts` /
  `props.ts` draw below head height (overhead roofs, awnings, sign panels, lamp heads are left
  out). Being independent is the point: it is how missing colliders were found.
- **Flat surfaces**: `flatSurfaces()` in `hub.ts`: ground rects with their layer height, kerbs,
  lane lines, lawn path strips, banks, lake and channel water. `world.ts` now draws kerbs, lines,
  lawn strips, channel water and the layer heights from these same functions.
- **Walkways**: paths, aprons, lawn strips, the bridge deck; door approaches (`apronOf`).
- Door pads (`PAD_R` at each marker), label anchors (door tags, sign posts, voices), NPC homes,
  roam discs and door lanes (`NPC_LANES()`, now shared with `npcs.ts`), spawn, door exits, kit
  spots, guide routes (`guideRoute`) from spawn and from every exit to every door, the duck.

Rules (thresholds in `hubAudit.ts`):

| # | kind | rule |
|---|---|---|
| 1 | solid-solid | colliders of different structures interpenetrate > 1 cm; facade dressing drawn through a door frame |
| 2 | solid-walkway | a solid on a path / apron / lawn path / deck (street furniture allowed on plazas >= 4 m wide if the width holds; frames and gates on their own apron) |
| 2 | narrow-walkway | clear width across any walkway or door approach < 1.44 m (1.6 x body diameter), sampled every 0.25 m |
| 3 | coplanar | two flat surfaces at the same height overlapping (z-fighting) |
| 3 | paving-overlap / path-water / path-road / paving-gap | double paving, paving on water or road, cracks < 0.35 m between paving rects |
| 4 | pad-pad / pad-solid / pad-through-path / pad-unreachable | pads closer than two leave rings, inside a collider, on a through path, not reachable from spawn |
| 5 | anchor-conflict / sign-before-door | two label anchors < 1.5 m apart (and < 1.2 m in height); signs or lamps on a door approach |
| 6 | npc-solid / npc-lane / npc-npc / npc-choke | NPC home in a solid, in a door lane, on another NPC, or roaming over a guide-route choke point (< 3 m wide) |
| 7 | spot-blocked / spot-on-pad / door-unreachable / guide-over-pad | spawn, exits, kit spots blocked or on a pad; a route fails or crosses another pad |
| 8 | out-of-bounds / height / duplicate | outside the hedge, bubble anchors at odd heights, duck on dry land, things at identical spots |
| 9 | drawn-no-collider / collider-not-drawn | drawn footprint not within 0.32 m of a collider; collider area with nothing drawn |

### B. Screen audit: `tests/e2e/overlap.cjs`

At 320x568, 375x667, 390x844 and 430x932 (dpr 2), `?step=1&probe=1`: from the title it walks into
the hub, then teleports over an 8 m grid of the campus and to every door (just off its pad, or the
game would open) and exit, lets the camera settle and reads what was really drawn:
`window.__natconLabels` (new, `labels.ts`: every placed label rect, the player body and YOU arrow,
the obstacles) and `window.__natconHud` (new, `hudlayout.ts`: guide chip, Games, Menu, safe area).
It fails on label/label, label/HUD, label or chip over the player, anything off screen, and
**BLINK**: six routes walked with a real finger on the stick (CDP touch, 100 ms steps), where no
label may be shown and hidden again within 0.5 s. FLICKER? (render, nudge the camera 2 cm,
render, diff after removing the texel shift) only prints hints: labels and the HUD do not move
with the world, so it over-reports; the data audit's coplanar rule is the authority. With
`OVERLAP_SHOTS` it saves the title, hub, Games and Menu panels at every width for a look.

## What it found and what was done

Before: 70 data problems (A) + 1 screen problem (B). After: 0 + 0 (3 allowlisted).
`HUB_REV` 4 -> 5. Before/after shots: `docs/screens/hub/audit-{before,after}-*.png` (before is the
last build in `dist/`).

| kind | count | where | fixed how / left why |
|---|---|---|---|
| coplanar | 26 | kerbs: corner squares drawn twice, and road and car-park kerbs on the same line (z -21) | `kerbStrips()`: N/S kerbs own the corners, E/W stop short; no kerb where road meets car park or along the hedge |
| coplanar | 3 | promenade (z 0..2.2) under the three south paths (from z 2) | paths start at z 2.2 |
| coplanar | 1 | the two diagonal lawn paths crossing (same height, different UVs) | `lawnPathStrips()` cuts the second strip at the first's edges |
| coplanar | 2 | channel water over both lake ellipses at y 0.04 | channel one layer lower (0.03); lake sits on top |
| paving-overlap | 4 | check-in, punch, keytowel approach paths under their aprons; paddock path under the Chant-off apron | paths start at the apron edge; Chant apron starts at the path edge |
| paving-overlap, path-water | 3 | footbridge path and a water strip hidden inside the bridge deck (and the path over that strip) | path split before and after the deck; strip removed |
| path-road | 1 | Business path paved over the bus bay | split: path, road, path (a crossing) |
| paving-gap | 1 | 0.3 m crack between the bridge path and the Media gate path | connector starts at x 6 |
| narrow-walkway | 6 | approach paths starting at the wall (frames filled their width); 1 m HQ and auditorium aprons; 1 m Media connector | as above; HQ forecourt z 30..34; auditorium apron 3.1 m deep; connector 1.6 m |
| solid-walkway | 8 | frames on paths (3, gone with the path fixes); lamp on the bridge path; shrubs on the promenade edge; HQ board on the HQ walk; sign post on the auditorium apron | lamp x 3.9 -> 3.7, shrubs z 18.8 -> 19, HQ walk moved; post to the verge (x -12.8) |
| pad-through-path | 3 | HQ walk ran straight across the En Bloc pad; Quorum and Business Committee pads on the promenade | HQ walk moved south to z 34..36 (in line with the west walk), HQ forecourt joins it; auditorium moved 1.5 m north (z 9 -> 7.5) so both pads sit on its apron |
| pad-solid | 1 | Business Committee pad 5 cm into its own frame collider (0.5 deep) | side frame collider 0.45, like the others |
| anchor-conflict | 1 | the big screen's voice on the Quorum door tag | screen moved between the doors (see next) |
| solid-solid | 1 | the auditorium's big screen drawn across the Quorum door frame | `AUDITORIUM_SCREEN_AT` = -0.25 (between the doors); voice and visit spot moved with it |
| drawn-no-collider | 6 | side-door porch posts; Chant-off and Media gate arches (posts and closed leaves); both bridge rails beyond the channel (you could walk through them) | colliders added in `namedSolids()` (paddock gate posts too) |
| collider-not-drawn | 2 | bus shelter collider 0.6 m in front of its glass; water tower circle wider than its legs | shelter collider covers the back wall and seat; tower a 2.4 m box |
| out-of-bounds | 1 | road dashes under the west hedge | North Terrace ends at the hedge (x +-31.2) |
| moved with the fixes | - | car at (-28.5, -22.4) overhung the road by 0.7 m (found while fixing kerbs) | z -23.3 |
| lamp | - | the lamp at (-14.4, 2.8) would have been inside the moved auditorium | (-14.4, -0.4), beside the promenade |
| BLINK (B) | 1 | play-test: Check-in / Chant-off door labels blinking while walking away | see below |

Allowlisted (`ALLOW`): the bridge rails on their own deck (2), and the two sign posts' own voices
sharing the post's label anchor (label and bubble never show together).

**The blink.** Two thresholds had no hysteresis. (1) `doorSignFor` (which door's sign is up)
switched to whichever door was nearest, so a walker wobbling on the line between two doors (or on
the 12 m ring) flipped the sign every frame: `tests/hub.test.ts` reproduces it (several flips
walking check-in to chant-off without hysteresis, exactly one with). Now the sign that is up keeps
it until another door is 1.5 m nearer or the player is 1.5 m past the ring. (2) `drawLabels` culled
anchors past a fixed off-screen margin and dropped a label for any frame with no room, so a
texel-stepped camera could blink a label at the screen edge. Now a label that is up gets a wider
cull margin and keeps its last spot for up to 0.35 s if there is no room. The browser walks did
not reproduce the original blink even with both fixes switched off (the routes may differ from
the tester's), so the unit test is the regression guard; the BLINK check stays on the routes.

## Left, and why

- The **edge arrow** and the **door card** are drawn in `src/hub/index.ts` (not this audit's
  files) and expose no rects, so the screen audit cannot test them. `hudObstacles()` there also
  keeps labels out of a fixed 120 x 20 box for the guide chip, while the chip can be wider (up to
  the buttons); no overlap showed in the sweep, but `index.ts` should use `HUD_PROBE.chip` /
  `guideChip().rect` as the obstacle. For the movement/camera agent.
- The Games/Menu panel shots are for a look only (no rects exposed); at 320 wide nothing clips.
- FLICKER? hints at the footbridge, channel, kerbs and a junction are texel snapping of the moving
  layers, not z-fighting: the data audit finds no coplanar surfaces.
