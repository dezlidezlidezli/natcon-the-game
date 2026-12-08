# Art-style sample brief (identical for every sample)

"NatCon: The Game" is a satirical, affectionate mobile web game (three.js, portrait, touch) about an
Australian student-politics conference held at Federation University's Mt Helen campus, Ballarat.
The player walks a miniature 3D campus and enters minigames at buildings. The owner will choose one
art style from several samples of this same scene, each built by a different person. Follow the scene
exactly and push YOUR assigned style as far and as polished as you can.

## References (view with the Read tool)

- `/tmp/claude-0/s/488981040404/scratchpad/refs/aerial-auditorium-library.png`, `aerial-core.png`,
  `aerial-lakes-residences.png`, `aerial-peter-lalor.png`, `aerial-bella-guerin.png`, `campus-map.png`
- `/home/user/natcon-the-game/docs/REFERENCE_NOTES.md` ("Campus" section)

The real place: 1970s brown/tan brick and concrete blocks with flat beige metal roofs, pale-green
roofed residences, grey car parks, dense grey-green gum trees, straw-coloured dry grass, a dark lake
with a footbridge.

## Scene (portrait 390×844, elevated 3/4 camera as the walkable hub would be seen)

- A brown-brick, flat-roofed campus building with a doorway and a sign reading "AUDITORIUM"
  (the conference floor), and a glowing marker at the door showing a minigame can be entered.
- A footpath, dry grass, 2–3 gum trees, a bench, a noticeboard plastered with coloured flyers, and
  the edge of the lake with a bit of footbridge.
- The player: a delegate wearing a lanyard, holding a stack of papers.
- Two faction NPCs mid-argument: a Student Unity delegate in a navy t-shirt with "STUDENT UNITY '26"
  in big lettering across the front, and a Student Left delegate in a cream shirt with small red
  lettering on the breast pocket. Nearby, a Socialist Alternative member wearing a keffiyeh
  (black-and-white patterned scarf, drawn respectfully) holding a placard or newspaper bundle.
- One student-media reporter with a microphone or notepad.
- A minimal HUD in the same style (HTML/CSS overlay): a chip "NATCON · MON 1:00pm", a readout
  "Numbers 12", and a virtual joystick ring bottom-left, so the owner sees how UI sits with the art.
- Gentle idle animation: bobbing characters, swaying trees, pulsing marker.
- Original designs only. Do not imitate any existing game's characters, textures or UI. No real
  logos (do not draw the university's or any organisation's logo).

## How

- Work only in your own folder `/home/user/natcon-the-game/concepts/<your-folder>/`. Create a
  self-contained `index.html` importing three r170 with
  `import * as THREE from '../node_modules/three/build/three.module.js'` (already installed; addons
  under `../node_modules/three/examples/jsm/`). Everything procedural: no external assets, fonts,
  CDNs or network calls. Support `?cam=close` for a close-up framing of the characters.
- Serve with `python3 -m http.server <your-port> --directory /home/user/natcon-the-game/concepts`
  (background) and screenshot with Playwright, which is preinstalled globally: `require('playwright')`
  works from a `.cjs` script anywhere. Never install Playwright or browsers. Launch chromium with
  `args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']`,
  viewport 390×844, deviceScaleFactor 2. Save `shot.png` and `shot-closeup.png` in your folder.
- Look at your screenshots with the Read tool and iterate at least three rounds until the result is
  appealing and unmistakably in your style: full frame with no dead areas, legible sign text, no
  clipping or z-fighting, characters that read clearly at phone size. Stop your server when done.
- Do not run git commands. Do not touch files outside your folder.

## Report back (under 120 words)

What the style achieves, its risks for a phone game with a campus hub and about ten minigames
(frame rate, effort per asset, legibility), and your screenshot paths.
