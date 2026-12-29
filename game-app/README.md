# Lunar Passage — Phaser 3 / Blood v3

This is the playable Phaser 3 mission, not a static dashboard. Blood owns the
simulation. `src/runtime/BloodV3Adapter.js` only allocates ABI buffers, replays
the bounded seed + command log, exposes legal actions/history, and validates
saves. All resource forecasts are speculative Blood replays; no Blood outcome
or resource formula is reimplemented in JavaScript.

## Exact commands

From the repository root:

```sh
python3 scripts/play.py prepare
python3 scripts/play.py build
python3 scripts/play.py serve
# Open http://127.0.0.1:8001/
```

`build` copies the verified `game-core-v3/target/lunar_passage_v3.wasm` and the
byte-identical official QomputeAI lockup into `game-app/public/`, runs `npm ci`
against the exact lockfile, then writes the static game to `web/play/`.

Development and verification:

```sh
python3 scripts/play.py dev
# Open http://127.0.0.1:5173/

cd game-app
npm ci
npm run build
npm test
npx playwright test
```

Or run the complete sequence from the root:

```sh
python3 scripts/play.py test
```

Playwright uses real headless Chromium. The main path starts at the title,
plays planning, launch, both transit anomalies, lunar capture, all six descent
beats, surface EVA movement/procedures/return, airlock, return, and debrief.
The second path is keyboard-only and saves/reloads mid-mission before reaching
the same deterministic debrief. Test mode shortens presentation tweens only;
it never changes commands, quality values, or Blood outcomes.

Screenshots and measured gameplay reports are written to
`game-app/test-results/screenshots/` and
`game-app/test-results/gameplay-report.json`.

## Layout

- `src/runtime/BloodV3Adapter.js` — v3 ABI, command log, replay, saves.
- `src/game/GameController.js` — local settings, autosave, import/export,
  deterministic seed/restart.
- `src/game/scenes/` — ten full-screen Phaser scenes.
- `src/game/ui/` — accessible DOM controls, reticle/timing minigames.
- `src/game/art.js` — procedural noir textures and vector illustrations.
- `src/game/AudioDirector.js` — procedural Web Audio and captioned cues.
- `../web/test/play-*.test.mjs` — Node and Playwright verification.

No CDN, analytics, external fonts, external images, or network service is
required. The only raster asset is the untouched official QomputeAI lockup.
