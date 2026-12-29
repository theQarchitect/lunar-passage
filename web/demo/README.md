# Lunar Passage playable demo

This directory is the dedicated dependency-free browser vertical slice for Blood ABI 2 / rules 2. It is separate from [`web/prototype/`](../prototype/), which remains a design board.

## Run

From the repository root:

```sh
python3 scripts/demo.py serve
```

Open <http://127.0.0.1:8000/web/demo/>. Do not open `index.html` through `file://`; browsers require HTTP to fetch the Wasm module and route JSON.

To rebuild the pinned Blood Wasm module and copy a self-contained static tree under `build/demo-static`:

```sh
python3 scripts/demo.py build
python3 scripts/demo.py serve --built
```

`build` verifies the canonical official-logo hashes before and after copying. To package the current Wasm without rebuilding it:

```sh
python3 scripts/demo.py build --skip-wasm
```

## Controls

1. Enter or randomize a decimal unsigned 64-bit seed before the first action.
2. Choose exactly one mission profile, pressure-evidence posture, and cargo allocation. Each choice is immediately accepted and projected by Blood. Accepted rows remain locked and visibly labeled; the status names the remaining required rows.
3. Review the Blood commit forecast and commit the plan. Until commit, the four resource cards say **Pending / not committed** and retain Blood’s exact zero-valued pre-commit projection as supporting text rather than presenting zero as an active margin.
4. Follow the compact Plan → Commit → Watch 1 → Watch 2 → Debrief strip and its current/next decision text.
5. Advance the first watch, choose one legal response to the anomaly, advance the second watch, and choose another legal response. Blood ends the mission after the second resolution.
6. Every accepted action remains in an accessible decision log with Blood revision, authored consequence, changed Blood margins, and next decision.
7. A safe abort is available during transit. It requires confirmation and ends with Blood's safe-partial debrief.
8. The debrief distinguishes complete, qualified, and safe-partial outcomes with wording, symbols, and border treatment; compares committed→final Blood margins; and shows the accepted causal chain.
9. Use **Skip queued route motion** to apply every remaining visual transition immediately but still one adjacent authored edge at a time.
10. Restart, export, or import a local save from the command strip. A rejected import leaves the current run untouched.

Every run is keyboard-operable. There is no timer. Controls are at least 44 CSS pixels high, and the layout reflows for mobile and 200% zoom. The page honors browser reduced-motion and forced-colors settings; the local reduced-motion checkbox is saved with the run.

## Authority boundary

- [`../blood-wasm-adapter.mjs`](../blood-wasm-adapter.mjs) loads `web/dist/lunar_passage_core.wasm`, verifies ABI 2 and rules 2, and asks Blood for every legal action, mutation, resource, event, outcome, ending, revision, digest, and debrief code.
- JavaScript renders Blood projections and stores the seed plus accepted compact action-code log. It does not choose event order, determine legality, apply resource costs, or classify endings.
- ABI v2 has an eight-action maximum. The demo locks each planning row after one accepted selection so a full run fits exactly: three selections, commit, two watch advances, and two responses.
- The five displayed primary margins are reserve gas, propellant, hardware, science, and objective state. During planning, Blood still projects zero for the four resources, but the UI labels those values **Pending / not committed** until `planning.commit` activates the flight margins.

## Route presentation policy

The route comes from [`../../data/mission-route.v1.json`](../../data/mission-route.v1.json) and is labeled **authored scenario projection** throughout.

The policy maps Blood state to presentation targets:

| Blood state | Authored target |
|---|---|
| Planning | Earth launch |
| Plan committed, watch 0 | Translunar injection |
| Watch 1 anomaly pending | Free-return checkpoint |
| Watch 1 resolved | Lunar sphere-of-influence boundary |
| Watch 2 anomaly pending | Lunar orbit insertion |
| Normal ending | Recovery, reached through every remaining adjacent nominal edge |
| Safe abort | Freeze at the last reached projection waypoint |

A Blood action may move the target across several waypoints. `DemoRouteProjectionAdapter` queues each adjacent route transition and validates each snapshot/event through `MissionMapProjection`; it never skips an authored edge. Route revisions are presentation revisions, not Blood revisions. Displayed route values are midpoint samples inside the route's authored ranges. They are non-live and non-authoritative. Animation does not call `BloodWasmAdapter.act` and cannot mutate game state.

Safe abort settles any already queued adjacent presentation edges and then freezes because route schema v1 contains only the nominal launch-to-recovery chain and no authored abort-return edges. Save resume/import replays the accepted Blood action prefixes through the same presentation policy, settles those adjacent edges, and freezes at the same target instead of resetting the map to launch. Showing a return path would otherwise fabricate a route transition.

## QomputeAI Mission Companion handoff

The page uses the existing Mission Companion and handoff modules. It shares the current `BloodWasmAdapter` with the game UI, registers protocol-2/tool-revision-2 WebMCP tools when `document.modelContext` exists, and remains fully playable when it does not.

The pinned model remains **Gemma 4 E4B · Q4_K_M**, file `QomputeAI-Google-Gemma-4-E4B-it-q4_k_m.gguf`, 5,335,291,136 bytes, SHA-256 `0cb0a99d3efa5e9b4ea63b52fe47eb6eac102a3bcab38ea4013b0390f606110e`, Apache-2.0. Lunar Passage does not download or inspect QiChat's model storage. The player opens QiChat manually and connects this page through QiChat Settings → Tools.

The visible and effective default is **proposal only**. Direct action starts disabled. This demo exposes no policy control that enables it.

## Saves and privacy

Autosave uses key `lunar-passage.demo.save.v1` in same-origin local storage. Schema 1 is a closed envelope capped at 4 KiB and contains only:

- kind and schema version;
- decimal seed;
- up to eight known ABI action codes;
- the reduced-motion setting.

Import validates JSON shape, bounds, code values, seed range, and the complete replay through Blood before replacing current state. The demo makes no analytics, telemetry, room-service, remote-model, CDN, or external-font requests. The QiChat link is user-directed.

## Test

Focused demo tests:

```sh
node --test --test-reporter=spec web/test/demo.test.mjs
```

All browser modules and static checks:

```sh
node --test --test-reporter=spec web/test/*.test.mjs
python3 scripts/check-branding.py
python3 scripts/check_visuals.py
python3 scripts/check_local_links.py
```

The full project verification commands and public-release checklist are in [`../../DEMO.md`](../../DEMO.md).

## Current limitations

- Blood ABI v2 limits replay to eight actions, so planning choices are one-shot in this demo. Restart to explore another combination.
- The route has no authored abort-return edges; safe abort freezes the map instead of inventing one.
- Route telemetry is authored midpoint presentation, not a Blood flight-dynamics projection and not live data.
- WebMCP support depends on the browser and QiChat. It is optional.
- There is no service worker. The game is local-only after the source assets have loaded, but a reload still needs the local static server.
- This demo does not enable team rooms, public deployment, direct Mission Companion action, audio, or a production service.
