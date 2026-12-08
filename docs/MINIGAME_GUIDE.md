# Minigame guide

How to build a NatCon: The Game minigame. Read this, `docs/DECISIONS.md` and the tone guardrails
(`docs/PROPOSAL.md` section 7) first. The reference implementation is `src/minigames/checkin/`:
copy its shape.

## 0. Readability and fun (owner feedback, overrides anything below)

The owner found the first Check-in build hard to read and off-style: flat tiny 2D sprites, three
verbs, small overlapping labels, big empty areas. Every minigame must meet all of these.

1. **One verb.** One core action for the whole round (tap, or drag, or swipe, or hold, or steer).
   A second phase is allowed only if it uses the same verb. The tutorial is ONE sentence of at most
   8 words ("Drag the $50 to the desk.") and one control chip.
2. **Looks like the campus.** Use the 3D retro pipeline (`options.gl: true`, `src/view/render`)
   with the same big-head characters (`makeCharacter`), name tags, ink outlines, textured ground
   and props as the hub. People are ALWAYS the 3D big-head characters, never the 14x24 2D sprite
   and never a hand-drawn stick figure. A 2D layer on top is for big chunky interactive objects,
   arrows and popups only, drawn with ink outlines in the kit palette.
3. **Fill the stage.** The scene fills all of 180x288 and bleeds past it; no flat empty bands.
   The thing you act on is large and central.
4. **Big and few.** At most 5 interactive things on screen at once. Each at least 28x28 stage px
   with 6 px gaps; labels never overlap or get covered. Text on objects: at most 2 words, `BODY`
   font, key words at `scale: 2`. Never `TINY` for anything the player must read.
5. **Show, don't tell.** The round opens with a 1.5 s looping ghost-hand demonstration of the verb
   on the real objects (until the first correct input). The next thing to touch always has a
   pulsing outline or a bouncing arrow. A big goal counter ("3 / 8") is always visible in the stage.
6. **Juice.** Every input gets an immediate reaction: popup (+10, "Carried!"), squash or hop,
   cue sound, haptic; mistakes shake and say why in 3 words. Streaks build a visible combo.
7. **Forgiving.** Mistakes cost a little time or points, never the round. First 10 seconds are easy.
8a. **The guide stays on screen, automatically.** The one-line instruction (with a small picture of
   the target where there is one) is pinned at the top of the stage for the WHOLE round, never
   dismissed, never needing a tap. The arrow/pulse on the next thing to touch never switches off,
   and the ghost-hand demo comes back by itself after 4 s without a correct input.
8. **The 3-second test.** Look at each mid-play screenshot for 3 seconds: a stranger must be able
   to say what to do and how well it is going. If not, simplify and repeat.
9. Nothing about orange juice anywhere (owner: not funny, not accurate).

## 0a. Calm (first real user's feedback: "overstimulating" — this overrides rules 5, 6 and 8a above)

Clear beats busy. A screen should feel quiet until the player does something.

1. **One thing moves for attention at a time.** At most one pulsing/bouncing cue on screen, slow
   (about one pulse a second), and it stops for good after the first correct action; it returns
   only after 5 s stuck. No constantly bobbing arrows, flashing rings, blinking text or sparkles.
   Ghost hand: shown once at the start, gone after the first input, back only after 5 s stuck.
2. **Fewer panels.** During play the stage shows: the one-line instruction (small, pinned, static)
   and ONE progress counter. No streak/combo badges, no second status panel, no duplicate of the
   HUD status, no decorative labels. Name tags only on the player and on characters the player
   must tell apart to play.
3. **Small, rare feedback.** One popup at a time, small, under 0.8 s, near the action. No screen
   shake, no flashes, no full-screen tints. A correct action = a soft sound + a small tick/pop; a
   mistake = a short wiggle + 2-3 words. Characters react with a pose, not with particles.
4. **Quiet colour.** Backgrounds and scenery are muted and low-contrast; saturated colour and
   strong outlines are reserved for the things the player touches. No more than three accent
   colours on screen.
5. **Still by default.** Idle characters breathe slowly or stand still; crowds do not all animate
   at once. Camera moves are slow and eased. Nothing loops fast.
6. **Sparse sound.** No sound more than about twice a second; no stacked cues; nothing continuous.
7. **Pace.** Start slow: fewer things arriving, more time than needed. Never more than 3
   interactive things on screen in the first 15 s.
9. **Short.** A round is a small, finishable goal: a typical first play ends in 30-45 s, because
   the goal was reached, not because a long clock ran out. No more than about 10-12 repetitions of
   the verb in a round. The clock (max 60 s) is only a backstop. (Owner: "too long and tiresome".)
8. Honour `reduceMotion`: no pulses at all, cues become static outlines.

Test: watch 10 s of play without touching. If more than one thing is competing for the eye, cut.

## 1. Folder rules

- You own **only** `src/minigames/<id>/`. Do not edit anything outside it. If you need a core
  change, ask the coordinator; do not patch the kit locally.
- `<id>` is one of `MinigameId` in `src/sim/ids.ts` (`cog`, `bizcomm`, `dining`, `media`, `punch`,
  `quorum`, `enbloc`, `chant`, `keytowel`; `checkin` is done).
- Files (discovered automatically with `import.meta.glob`, no registration anywhere):

| File | What | May import |
| --- | --- | --- |
| `meta.ts` | `export const meta: MinigameMeta` (eager, tiny) | `src/sim/*` types only |
| `sim.ts` | the pure sim (`MinigameSim<S, I>`) | `src/sim/*`, `src/data/*` |
| `bots.ts` | `export const bots = { win, fail, ... }` | the sim |
| `view.ts` | `createView(host)` | `src/view/kit`, `src/view/render` (3D), `src/audio/index.ts`, the sim |
| `index.ts` | `export default defineMinigame({ meta, sim, createView, options })` | the above |
| `*.test.ts` | vitest (sim only) | anything in your folder, `src/sim/headless` |

- Sims (`meta.ts`, `sim.ts`, `bots.ts`) are pure TypeScript: no DOM, no three.js, no
  `Math.random`, no `Date`. Use `ctx.rng` (seeded). Same seed + same inputs = same result.
- No external assets, fonts, CDNs or network. Everything is drawn procedurally. Relative URLs only.

## 2. The contract (`src/sim/minigame.ts`, `src/view/minigame-view.ts`)

```ts
interface MinigameSim<S, I> {
  init(ctx: MinigameContext): S;               // build round state from ctx.seed / ctx.faction
  step(s: S, inputs: readonly I[], ctx): void; // one fixed tick (60 Hz, STEP_DT); mutate s
  hud(s: S): HudState;                         // { timeLeft, score, meter?, status? }
  done(s: S): boolean;
  result(s: S): MinigameResult;                // score, grade, quip, stats, moments, depositDocks...
}
interface MinigameView<S, I> {
  input(e: GestureEvent, s): I | I[] | null;   // gesture (stage coords) -> sim inputs
  render(s, alpha, t): void;                   // paint state; never mutate it
  fx?(name, data, s): void;                    // react to ctx.fx events (popups, shake)
  dispose(): void;
}
```

- `MinigameContext`: `seed`, `faction`, `rng` (`next/int/range/chance/pick/shuffle/fork`),
  `extraTime` (the +50% time setting: use `roundTicks(seconds, ctx.extraTime)`), and
  `fx(name, data?)` for presentational events. An `fx` name that is a standard cue
  (`tap good bad tick score win lose gavel pickup crowd beat whoosh`) plays that sound and a haptic
  automatically.
- Rounds last **45 to 90 seconds** when idle, and an idle round must end `lapsed`.
- Inputs are plain serialisable objects in **stage coordinates** (`STAGE_W` x `STAGE_H` =
  180 x 288 game px). The host converts pointer positions for you.
- The view is rebuilt from state at any time (WebGL context restore): keep no game logic in it.
- `MinigameResult`:
  - `score`: integer >= 0. `grade`: `gradeFor(score, [amended, carried, unanimous])` gives
    `'unanimous' | 'carried' | 'amended' | 'lapsed'` (shown as "Carried unanimously", "Carried",
    "Carried on amendment", "Lapsed"). `gradeLabel` overrides the label for a joke grade.
  - `quip`: one dry line, at most 12 words. `headline`: optional second line.
  - `stats`: at most 3 `{ label, value }` rows.
  - `moments`: slugs from your meta (`'checkin:found-fifty'`); these tick bingo squares.
  - `numbers`: Numbers earned (default `numbersForScore(score)`).
  - `depositDocks`: `[{ amount, reason }]` taken off the $50 deposit.

### Worked example (abridged from `checkin`)

```ts
// meta.ts
export const meta: MinigameMeta = {
  id: 'checkin', code: 'M5', title: 'Check-in', location: 'L1', seconds: 75,
  tutorial: { body: 'Keep to the shade. Dig through your bag for the $50 note. ...',
              controls: ['drag', 'tap', 'trace'] },
  moments: { 'found-fifty': 'Handed over the real $50', late: 'Missed check-in' },
};

// sim.ts
export const checkinSim: MinigameSim<CheckinState, CheckinInput> = {
  init: (ctx) => ({ tick: 0, end: roundTicks(75, ctx.extraTime), phase: 'wait', ... }),
  step(s, inputs, ctx) { for (const i of inputs) handle(s, i, ctx); s.tick++; ... },
  hud: (s) => ({ timeLeft: ticksLeft(s) / STEP_HZ, score: liveScore(s), status: 'Find the $50' }),
  done: (s) => s.phase === 'done',
  result: (s) => ({ score, grade: gradeFor(score, [300, 600, 800]), quip: 'Key AND towel.',
                    moments: ['checkin:found-fifty'], stats: [{ label: 'Wrong notes', value: '0' }] }),
};

// bots.ts: a bot is (state, rng, tick) => inputs for this tick
export const bots = { win: (s, rng, tick) => [...], fail: () => [] };

// view.ts
export function createCheckinView(host: ViewHost): MinigameView<CheckinState, CheckinInput> {
  return {
    input: (e) => (e.type === 'down' || e.type === 'move' || e.type === 'up') ? { t: e.type, x: e.x, y: e.y } : null,
    render(s, _a, t) { const ctx = host.ctx; /* paint with kit painters */ },
    fx(name, data, s) { if (name === 'bad') host.kit.popup(s.ptr.x, s.ptr.y, '-3s', 'bad'); },
    dispose() {},
  };
}

// index.ts
export default defineMinigame({ meta, sim: checkinSim, createView: createCheckinView,
                                options: { backdrop: PAL.grass[1] } });
```

`options`: `gl: true` to draw 3D behind the stage via `host.gl()`, `stick: true` for the floating
virtual stick (`host.stick`), `backdrop` (a palette colour) for the 2D clear.

## 3. What the host does for you (do not rebuild these)

Tutorial card (Play / Not now), 3-2-1, the HUD (timer, score, meter, status, pause button,
left-hand mirroring), pause sheet with settings, fixed-step pacing, auto-pause when backgrounded,
result card (score, personal best, grade stamp, quip, stats, Numbers, Deposit, Play again / Back
to campus), saving, and the meta hooks. **Never draw your own timer, score or result screen.** Do
not put UI in the top `HUD_H` (22) px of the screen: the stage already starts below it.

## 4. Layout: use `getFrame()`, never 390 x 844

Screens differ. Two pixel grids, both exact integer scales of the device:

- **UI grid** (`frame.ui`, `s = floor(deviceWidth / 180)`): the stage, HUD and cards. Your stage
  is always 180 x 288 and always fully visible below the HUD. The screen around it varies
  (`frame.ui.W x frame.ui.H`, at least 180 wide); paint margins with negative / overflow coords so
  no device shows a bare edge, but never put anything the player must touch or read outside the
  stage or outside `frame.uiSafe` (safe area + 4 px).
- **World grid** (`frame.world`, about 234 to 260 px across): the 3D pipeline and name tags.

`host.frame()` returns the current `Frame` (re-read it each render; it changes on rotation or
resize). Check yours with `?probe=1`.

### Clipping rules (guarded by `node tests/e2e/clipping.cjs` and `tests/clipping.test.ts`)

1. Text: measure before you draw (`textFits`), else `wrapText` or `fitText`. Keep 2 px to the
   panel edge and 3 px under a line above `scale: 2` text. Size boxes for the longest value.
2. Nothing readable or touchable outside `0..180 x 0..288` of the stage; clamp popups, tags and
   dragged items to it (the host clamps `kit.popup`). Only backdrop paint may bleed.
3. Labels never cover labels: place them with `placeLabel(x, y, w, h, placed, bounds)` (or
   `drawTags`) and hide the ones that return null. Keep tags out of your own banner and the HUD.
4. Ground layers (lawn, path, water, decals, shadows) are flat, face up, within 0.25 m of y = 0 and
   at least 0.01 m apart; use `groundPlane/Strip/Shape`. Never stack two faces at the same height.
5. Camera: near >= 0.5, far <= 200, the whole play area inside the frustum at 375x667 and 430x932.
   Set `frustumCulled = false` on any mesh whose vertices you move after creation.
6. People stand on free floor: at least 0.9 m between characters, 0.5 m from walls and props, and
   no prop or tree between the camera and a character or sign the player must read.
7. Layers on a wall (frame, glass, sign, plate) stand >= 0.06 m proud of what is behind them and
   use `proud(colour, layer)`; ground decals sit above the scene's tallest ground layer.
8. Nothing flips on one frame's evidence: fades, label show/hide and camera steps need hysteresis.
   Follow cameras move in whole world-grid pixels once the zoom is steady (see `placeCamera`).
9. `node tests/e2e/flicker.cjs` (frame-by-frame, slow motion) must pass: no region may change
   and change straight back. Whitelist intended one-frame effects there, with a reason.

## 5. Kit API (`src/view/kit/index.ts`)

- Palette: `PAL` ramps (dark to light) and `PAL.ui` tokens (`ink paper accent good bad chip
  numbers shade note`...), `INK`. Use only these colours. Flat fills, 1 px grout lines, no
  gradients, no dither, no smoothing, no rotation of sprites (flip only).
- Text: `drawText(ctx, s, x, y, colour, { font: BODY|TINY, outline, shadow, scale })`, `textWidth`,
  `wrapText`, `drawTextBlock`, `textFits`, `fitText`. `BODY` (5x7, upper and lower case, `$ % & … ' –`, ✓ ✗ ★ ♥ ▶);
  `TINY` (3x5, caps, digits, `' . ! - $ / : & ?`). Body text never below `BODY`.
- Painters: `fill`, `panel(ctx, rect, fill, {hi, lo, border, shadow})`, `card`, `button`, `chip`,
  `meter`, `line`, `dottedPath`, `outlinedText`, `centredText`, `sprite(rows, palette)` +
  `drawSprite(ctx, spr, x, y, { scale, flipX })`.
- People in 2D: `delegateSprite(kind, look, { lanyard, arms })` (14 x 24) in faction colours.
  `kind` is any faction, `'secretariat' | 'guard' | 'reporter' | 'local' | 'delegate'`.
- `host.kit`: `popup(x, y, text, tone)`, `toast(text, tone)`, `shake(1..3)` (skipped with reduce
  motion), `cue(name)`, `haptic(kind)`.
- Settings you must respect: `host.settings.reduceMotion` (no flashing, no shake, slower blinks),
  `leftHand` (mirror any one-sided control you draw). Extra time comes through `ctx.extraTime`.

### Palette, characters and props in 3D (`src/view/render/index.ts`)

`makeCharacter({ kind, look, seed, tag, pose, mouth, player, scale })` -> `Character` with
`root`, `anchor` (name-tag point), `update(t, speed)`, `setMouth`, `dispose`; poses `idle walk argue
placard notepad papers wave cheer`. Props: `box`, `groundPlane`, `groundStrip`, `groundShape`,
`blobShadow`, `youRing`, `doorMarker`, `gumTree`, `bench`, `noticeboard`, `signBoard`, `building`,
`TEX.*` textures with `tex()`/`flat()`/`col()` materials. Mark every mesh for outlines with
`LowResPipeline.mark(obj, id, OUTLINE.prop)` (characters do this themselves). Name tags:
`drawTags(layer, camera, items, t, player)`; door tags `doorTag('AUDITORIUM')`.

## 6. Input (`GestureEvent`, stage coordinates)

`down`, `move`, `up {cancelled}`, `tap`, `hold {phase, duration}`, `swipe {dir, vx, vy}`,
`drag {phase, x0, y0}`, `pinch`, `stick {x, y, active}`. Thresholds: tap <= 6 px and <= 300 ms,
hold 350 ms, swipe >= 18 px at >= 260 px/s. Touches are released on blur, page hide and
backgrounding (you get `up {cancelled: true}`). One finger only; do not depend on multi-touch.
Hit targets at least 16 x 16 stage px; anything the thumb covers must also be visible elsewhere.
Traces: record `move` points and score with `traceScore(trace, target, tolerance)` from
`src/sim/geom.ts`.

## 7. Audio cues (`src/audio/index.ts`)

Standard cues via `ctx.fx('good')` in the sim or `host.kit.cue('good')` in the view. At most
**three** custom sounds per minigame, made with `tone({ freq, to, dur, type, gain, at })` or
`noise({ dur, freq, q, gain, at })`. No music loops, nothing louder than `win`.

## 8. Copy: voice and tone

- Australian spelling (organise, colour, programme for events, metre). Dry, procedural, warm.
- **At most 12 words** per line (quips, captions, status, tutorial sentences). The tutorial body is
  two or three short sentences.
- The political substance is never the joke. Comedy comes only from procedure, factional habits
  and logistics (quorum, paper, queues, deposits, chants, deals, lanyards).
- Satirise the institution, never real people. No real names anywhere. Tease every faction
  equally. No positions on real causes. The keffiyeh is drawn plainly and is never a joke.
- References from 2023 to 2026 only. No Acknowledgement of Country or other ceremonial text.
- **Motions flagged `gentle`** (First Nations and Disability chapters) must never be offered as
  eat, tear, shred, sit-on or forge targets. Only Procedural motions may be shown by title while
  being destroyed; elsewhere a destroyed sheet shows a motion number and a faction colour only.
- Typed player names never appear on headlines or share cards.

## 9. Meta hooks: Numbers, Deposit, bingo, events

You only return data; the host applies it (`src/view/session.ts`):

- `result.numbers` -> `numbers:add`; `result.depositDocks` -> `deposit:dock` (the session starts
  with a $50 deposit; docks never go below 0).
- `result.moments` and live `ctx.fx('moment', { key })` -> bingo. Every moment slug must be
  declared in `meta.moments` (test it, as `checkin.test.ts` does). Keys are `'<id>:<slug>'`.
- Events (`src/sim/events.ts`): `minigame:start/finish/exit`, `moment`, `numbers:add`,
  `deposit:dock`, `kit:collect`, `bingo:tick/line/full`, `bark`, `settings:change`, `door:enter`.
  Minigames do not emit or listen to events directly.

## 10. Performance budget

- 60 fps on an iPhone 12. Sim step under 0.5 ms; render under 4 ms for 2D.
- 2D: draw into `host.ctx` only, at game-pixel resolution (never create full-res canvases). Cache
  sprites with `sprite()` at module load or in `createView`, not per frame.
- 3D: under 150 draw calls and 30k triangles; reuse materials; dispose geometry in `dispose()`.
- No allocation-heavy work per tick; no `setTimeout`/`setInterval` (use ticks).
- Code-split for free: your folder is loaded only when its door is entered.

## 11. Tests, bots and screenshots

- Write `bots.ts` with at least `win` (finishes well) and `fail` (does nothing useful, lapses).
- In `<id>.test.ts`: `expect(contractProblems(sim, bots)).toEqual([])` (determinism, scores,
  idle length, lapse, quip length), plus your own `runHeadless(sim, { seed, faction, bot })` checks
  for every faction. Run `npx vitest run src/minigames/<id>`.
- Harness: `npm run dev -- --port <n>` then open `?mg=<id>&seed=7&faction=left` (`&skip=1` skips
  the tutorial, `&autoplay=win` lets a bot play, `?probe=1` shows the frame overlay).
- Screenshots: Playwright is preinstalled globally (`require('playwright')` from a `.cjs`; never
  install it). Use viewport 390 x 844, `deviceScaleFactor: 2`, `isMobile`, `hasTouch`, and launch
  args `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`.
  Also check 375 x 667 and 430 x 932. Save to `docs/screens/<id>/`.

## 12. Definition of done

- [ ] Only files in `src/minigames/<id>/` changed; `npm run typecheck` and `npm test` pass.
- [ ] `contractProblems` empty; win and fail bots behave for all 8 factions; idle round lapses in
      45 to 90 s; extra time stretches it by 1.5x.
- [ ] All moments declared and reachable; grades span all four outcomes.
- [ ] Every string <= 12 words, Australian spelling, tone rules met, no real names.
- [ ] Palette colours only, pixel font only, no smoothing; readable at 375 x 667.
- [ ] Nothing interactive outside the stage or safe area; nothing in the HUD strip.
- [ ] Reduce motion and left-handed honoured; works with sound off.
- [ ] Screenshots of tutorial, each phase and the result in `docs/screens/<id>/`, reviewed.

---

## Hub guide (for the hub agent, `src/hub/`)

- Seam: `startHub(app: App)` in `src/hub/index.ts` makes the campus the active `AppScene`
  (`{ tick(now), usesGl, pause?, resume?, contextRestored?, dispose }`). `main.ts` calls it at
  boot and after a harness round. The placeholder shows the pattern: on a door, call
  `playMinigame(app, await loadMinigame(id))` and `startHub(app)` again when it resolves.
- Doors: `METAS` (eager, from `src/minigames/registry.ts`) has every built minigame's title and
  location; `isBuilt(id)` false means show `app.ui.infoCard(title, 'Opening soon...')`. Locations
  and their doors: `src/data/locations.ts`.
- Camera and renderer: one `THREE.PerspectiveCamera` (reference: fov 44, offset (0, 17.5, 21.8)
  from the player, looking at the player), `camera.aspect = frame.cssW / frame.cssH` each frame;
  render with `app.pipeline.render(scene, camera)`. Lights as in the placeholder (ambient .68pi,
  sun .34pi), fog in `PAL.sky`. Set `scene.background` to `PAL.sky`.
- Characters and props: section 5. The player is `makeCharacter({ kind: faction, look, player:
  true })` plus `youRing()`; the you-arrow is drawn by `drawTags(..., player.anchor)`.
- Bitmap labels: name tags and door tags via `drawTags(app.tags, camera, items, t, player)` on the
  world-grid layer (`style: 'door'` for doors, `bubble` for barks, `shout` for arguing NPCs).
  HUD lettering on `app.uiLayer.ctx` with `drawText(..., { outline: INK })` inside `frame.uiSafe`.
- Stick input: `new GestureSource(app.root, emit, { space: 'ui', stick: true })`; read
  `source.stick` (`x, y` in -1..1, `active`); call `source.update(now)` each tick, `releaseAll()`
  in `pause()`, `dispose()` in `dispose()`. Draw it with `drawStick` from
  `src/view/minigame-host.ts`. Doors enter after standing still in the ring for `DOOR_HOLD` s.
- Kit UI: `app.ui` (`toast`, `infoCard`, `settingsSheet`, `pauseSheet`), DOM hit buttons live in
  `app.hitRoot`.
- Event bus: `events.on/emit` from `src/sim/events.ts`. The hub emits `door:enter`, `kit:collect`,
  `kit:complete`, `bark`, `moment` (`hub:<slug>`), and owns bingo: listen to `moment`, tick
  squares from `src/data/content` (`CONTENT.bingo`), emit `bingo:tick/line/full`, persist in
  `save.bingo` with `updateSave`.
- Content: `src/data/content/index.ts` (`CONTENT`: factions, barks, kit, bingo). Speakers are
  `SpeakerGroup` (`src/data/types.ts`): the eight factions, NPC roles `reporter secretariat guard
  local` (character kinds of the same names) and voices (`chair`, `sign`, `crowd`...).
- Save: `loadSave()`, `updateSave(fn)`, `flushSave()` (`src/view/store.ts`). New fields need a
  `SAVE_VERSION` bump, a migration and a default in `normalizeSave` (`src/sim/save.ts`).
