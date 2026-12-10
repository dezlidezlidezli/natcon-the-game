# pt — play-test with a stopped clock

`pt.cjs` drives the game in one persistent headless Chromium. The page is opened with `?step=1`,
which stops the game clock: **game time moves only when you act**. Nothing on screen changes
until your next action, but your thinking is charged in game time when that action lands (below).

Every command prints ONE line of JSON: `t` (game ms since start), `state` (`screen`:
title/hub/intro/playing/paused/result, `minigame`, `timeLeft`, `score`, `result` with `stars`
0-3 and `label` on the result card) and `shot` (absolute path of the screenshot taken after the
action; open it). Coordinates are CSS pixels of the screenshot (390x844 by default).

```
P="node tools/playtest/pt.cjs"            # from the repo root (or use the absolute path)
$P start --url http://localhost:5173/ [--query "mg=punch&seed=3&skip=1"] [--w 390 --h 844]
$P look                       # screenshot; time does not move
$P tap X Y [--think easy|normal|hard] [--after MS] [--blind]   # think, wait MS, quick tap
$P hold X Y --for MS          # press, keep still MS, release
$P drag X1 Y1 X2 Y2 --over MS # press, slide over MS, release
$P down X Y | move X Y [--over MS] | up   # keep a finger down across several looks (steering)
$P wait MS                    # let MS of game time pass, hands off
$P film [X Y] --for MS --every MS [--crop X,Y,W,H] [--trail [N]]  # watch (holding at X Y if given)
$P mark [NAME] | restore [NAME]     # rewind: replays your input log from the seed
$P log | state | stop
```

Use `PT_SESSION=<your-name>` so parallel testers get separate browsers (files go to
`$TMPDIR/natcon-pt-<session>/`).

## Thinking time (on by default; `start --precise` turns it off, `--think-scale 0..2` scales it)
- After a look (incl. the shot every action returns, or the last frame of `wait`/`film`), your next
  input lands only after 350 ms + `--think easy|normal|hard` (+150/+600/+1500 ms, default normal), ±20 % seeded.
- easy = obvious repeat action; normal = had to read or choose; hard = had to search, compare look-alikes or do sums.
- `--blind` on an input returns no screenshot, so the next input (a pre-planned sequence) pays only motor time.
- Inputs print `thinkMs`; every reply has `gameTimeMs`, `thoughtTotalMs`, `thinkCounts`. Report them per round.
- Judge difficulty WITH thinking charged: "too easy" only if a careful first-timer charged honestly still gets 3 stars.

## Honesty rules (on by default)
- Time only moves on actions. `look`/`state` never move it; the thinking they imply is charged
  on your next input.
- Human error is ON: an input never lands sooner than 180-260 ms of game time after your last
  look (folded into the thinking time above, never charged twice); press/release times and `--after` get ±60 ms jitter; positions get ±6 px. It is seeded,
  so a run is reproducible, but you cannot act with machine precision. `--precise` on `start`
  turns it off: developers only, never for a verdict.
- `tap`/`hold`/`drag`/`down`/`up` print `input`: where it really landed and the real press/release
  game ms after jitter (`pressedAt`, `releasedAt`, `heldMs`, `afterLookMs`). `up` with no finger
  down is a no-op with a `note`. On the result screen `state.ended` says if the timer ran out (the
  game itself exposes no other end reason; read the card).
- `film` is how you watch and act at once. Sheets: <= 12 tiles each, >= 240 px wide, split into
  several files (`sheets`, in order); each tile is stamped `#n t=<game s> +<s since your last
  input>`, timer and score. `--crop X,Y,W,H` (CSS px) films just that region, bigger. `--trail [N]`
  instead returns ONE image (`trail`): the last frame crisp with thick red outlines (END), N
  ghosts of earlier frames (default 6) outlined blue -> yellow -> red with frame numbers, and dots
  tracing what moved. If the screen changes (e.g. the result card) filming stops at once
  (`stoppedEarly`); a held finger is lifted as a cancel, so nothing on the new screen is pressed.
- Treat rewinds (`restore`) like practice rounds and say how many you used.

## Worked example (punch pour)
```
$P start --url http://localhost:5173/ --query "mg=punch&seed=3&skip=1"   # intro (3-2-1)
$P wait 3000          # state.screen == "playing", timeLeft 59.417
$P mark try
$P film 200 600 --for 2000 --every 250    # sheet: fill crosses the line between +1750 and +2000
$P restore try
$P hold 200 600 --for 1850 --think easy    # held 1790-1910 ms, pressed ~400-600 ms after your look
```

## Motion games (shuffles, chases, anything you must follow)
- Watch each movement ONCE, as a player would: no `mark`/`restore` to re-watch a shuffle.
- `look` first and note which object is which, then film only the play area: e.g.
  `$P film --for 2400 --every 100 --crop 0,280,390,360 --trail 5`, and/or the same without
  `--trail` for numbered sheets (open every file in `sheets`, in order).
- Say honestly when you could not follow (and whether it was the game or the tool); never guess
  from `state` or code.

## Limits
- Sound: WebAudio plays in real time when triggered; you hear nothing headless anyway.
- DOM overlays from the PWA layer (install card, update toasts) use wall-clock timers.
- `restore` reloads and replays; it is deterministic for a fixed seed (selftest checks this),
  but editing source under a dev server reloads the page and breaks a running session: restart.
- Single touch only (no pinch). Screenshots are at deviceScaleFactor 1 (`--dpr 2` on start).
- Self-test: `node tools/playtest/selftest.cjs --url http://localhost:5173/ [--mg cog]`.
