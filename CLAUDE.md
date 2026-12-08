# NatCon: The Game

Portrait touch PWA of short minigames on a 3D campus hub. TypeScript (strict) + three.js + Vite +
vitest. Read `docs/DECISIONS.md` first; minigame builders read `docs/MINIGAME_GUIDE.md`.

## Commands

- `npm run dev -- --port <n>`; harness `?mg=<id>&seed=<n>&faction=<f>&skip=1&autoplay=win`,
  frame overlay `?probe=1`
- `npm run typecheck`, `npm test` (vitest; one file: `npx vitest run <path>`), `npm run build`
- Browser checks: `node tests/e2e/smoke.cjs` against a running server (`NATCON_URL`)

## Layout and ownership

- `src/sim/` pure deterministic core (contract, RNG, save, events, pacer, headless runner)
- `src/data/` pure data; `src/data/content/` is owned by the content agent
- `src/view/` app shell, frame, kit, renderer (`render/`), minigame host; `src/audio/` cues
- `src/minigames/<id>/` one folder per minigame, touched only by its owner
- `src/hub/` campus (hub agent); `src/pwa/`, `public/`, `.github/`, `tests/e2e/`, `<head>` (PWA agent)

## Rules

- Sims and data: no DOM, no three.js, no `Math.random`/`Date`; seeded `ctx.rng` only.
- No external assets, fonts, CDNs or network calls. Relative URLs only (`base: './'`).
- Lay out from `getFrame()`, never a fixed 390 x 844. Exact integer pixel scaling only; no CSS
  sizing of canvases from JS.
- Palette colours and the pixel font only. Copy: Australian spelling, at most 12 words a line,
  no real people, the political substance is never the joke. Write the name "NatCon".
- Saves never break: bump `SAVE_VERSION`, add a migration and a default in `normalizeSave`.
- Verify visual work with real screenshots at 390 x 844, deviceScaleFactor 2 (Playwright is
  preinstalled globally; never install it). Save them under `docs/screens/`.
