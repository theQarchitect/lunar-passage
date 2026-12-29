# Playable demo operations

The playable Blood ABI 2 / rules 2 vertical slice is [`web/demo/`](web/demo/). The existing [`web/prototype/`](web/prototype/) remains a non-authoritative design board.

## Local quick start

Prerequisites: Python 3, Node.js with WebAssembly support, and the checked-in pinned Blood/LLD tools for a Wasm rebuild. No package installation or global-tool change is required.

Serve the source tree:

```sh
cd /path/to/lunar-passage
python3 scripts/demo.py serve
```

Open <http://127.0.0.1:8000/web/demo/>.

Build the Blood Wasm and a static copy, then serve that copy:

```sh
python3 scripts/demo.py build
python3 scripts/demo.py serve --built
```

The static output is `build/demo-static/` and is gitignored. The build contains only the demo, first-party modules, route JSON, canonical official QomputeAI lockup, and Wasm. `scripts/demo.py` binds only to `127.0.0.1` by default and does not configure deployment.

## Play controls

- **Seed:** enter or randomize a decimal u64 before the first accepted action.
- **Planning:** choose one profile, one pressure-evidence posture, and one cargo allocation, then commit. Accepted rows remain visibly locked and the planning status names every required row still missing. Pre-commit Blood resource zeros are labeled **Pending / not committed** rather than presented as flight margins; the exact Blood projection remains visible in the supporting text.
- **Decision context:** a compact five-step strip marks the current mission decision and names what follows.
- **Transit:** advance each watch and select one response from the exact legal actions returned by Blood.
- **Action feedback:** every accepted action keeps a persistent revisioned entry with its authored consequence label, before→after Blood margin changes, and next decision. The same update is announced through the polite live region.
- **Abort:** choose the safe abort during transit and confirm. There is no timer.
- **Debrief:** complete, qualified, and safe-partial outcomes use distinct text, symbols, and border treatments. The debrief compares Blood’s committed and final margins and records the accepted cause→consequence chain; complete success uses warm white rather than danger red.
- **Route:** inspect the visual map, accessible route table, and waypoint details. Skip applies queued presentation edges immediately without skipping adjacency.
- **Persistence:** restart manually, rely on local autosave, or export/import the bounded JSON envelope.
- **Keyboard:** tab through controls and activate them with standard browser keys. Accepted actions update a polite live region and move focus to the next decision heading or debrief.

## Architecture boundary

`web/demo/demo.mjs` owns DOM projection and browser APIs. `web/demo/demo-state.mjs` owns closed save validation, Blood-backed commit forecasts, replayed accepted-action projections for persistent feedback, committed-margin baseline lookup, and the read-only route-presentation queue. The game adapter remains [`web/blood-wasm-adapter.mjs`](web/blood-wasm-adapter.mjs).

Blood alone owns:

- legal action masks and action acceptance;
- seeded anomaly order and random draws;
- gas, propellant, hardware, and science mutations;
- objective state, ending class, and debrief cause/outcome codes;
- revision and state digest.

JavaScript may display those values, interpret closed codes with authored copy, persist the seed/action log, and animate the authored route. It never decides mission legality, outcomes, resources, or endings.

The complete eight-action path is three planning choices, commit, two watch advances, and two responses. The demo locks each selected planning row because ABI v2 cannot hold a ninth action.

## QomputeAI Mission Companion handoff

The demo shares its current `BloodWasmAdapter` with the existing `MissionCompanion` module. WebMCP registration is optional; unsupported registration does not block play. The page never opens QiChat automatically.

Pinned model:

- Name: **Gemma 4 E4B · Q4_K_M**
- File: `QomputeAI-Google-Gemma-4-E4B-it-q4_k_m.gguf`
- Size: 5,335,291,136 bytes
- SHA-256: `0cb0a99d3efa5e9b4ea63b52fe47eb6eac102a3bcab38ea4013b0390f606110e`
- License: Apache-2.0

Proposal-only mode is visible and remains the default. Direct action is disabled, and the demo has no UI that enables or scopes it.

## Route projection caveat

The map is an **authored scenario projection**, not Blood state, a flight solution, or live NASA telemetry. Its displayed numeric values are midpoint samples inside the authored waypoint ranges. Its route revision is separate from the Blood revision.

The policy is documented in [`web/demo/README.md`](web/demo/README.md). Each target move is decomposed into validated adjacent events. Map animation never calls the game adapter. A safe abort settles already queued adjacent presentation edges and freezes there because route v1 has no authored abort-return edge. Resume/import reconstructs that presentation target from accepted Blood action prefixes before freezing. Adding an abort path requires a new reviewed route schema/content revision; the demo will not fabricate one.

## Verification

Run from the repository root.

Browser modules and demo playthroughs:

```sh
node --test --test-reporter=spec web/test/*.test.mjs
```

Brand, protected-logo hashes, visuals, local links, HTML IDs, JSON, and SVG:

```sh
python3 scripts/check-branding.py
python3 scripts/check_visuals.py
python3 scripts/check_local_links.py
python3 -m json.tool data/mission-route.v1.json >/dev/null
for file in art/concepts/*.svg; do python3 -c 'import sys, xml.etree.ElementTree as ET; ET.parse(sys.argv[1])' "$file"; done
```

Blood check, lint, VM, seeded VM sweep, native tests, and Wasm rebuild:

```sh
export PATH="$PWD/.tools/blood-0.0.25:$PWD/.tools/lld-bottle/lld/23.1.8/bin:$PATH"
blood check
blood lint
blood test --engine vm
blood test --engine vm --seeds 0:256
blood test --engine native
blood build game.core.lp_replay_digest --emit cdylib --target wasm32-unknown-unknown --opt z -o web/dist/lunar_passage_core.wasm
```

Wasm smoke and all Node tests are included by the browser-module command because `blood-wasm-adapter.test.mjs` compiles the real `web/dist/lunar_passage_core.wasm`, checks imports/exports, and runs a 256-seed sweep.

Worker typecheck and tests:

```sh
cd deploy/worker
npm run check
npm run test
```

Static-package build:

```sh
python3 scripts/demo.py build
python3 scripts/demo.py serve --built
```

For manual browser acceptance, inspect at least:

- desktop 1440×900;
- mobile 390×844;
- 200%-zoom equivalent (720×450 CSS viewport with device scale 2 is not a substitute for checking browser zoom where available);
- planning, each event illustration, ending, route details/table, import rejection, reduced motion, and forced colors;
- a complete keyboard-only run with visible focus and screen-reader live updates;
- browser network tools showing only same-origin demo assets. The explicit QiChat handoff must remain idle until the player activates it.

## Limitations

- ABI v2 supports at most eight accepted actions. Planning selection is one-shot.
- The route is illustrative midpoint telemetry and lacks abort-return edges.
- No service worker is included; reload requires the local server.
- WebMCP support is browser-dependent and optional.
- Team rooms, public Worker binding, multiplayer, direct QomputeAI action, production monitoring, and deployment automation are outside this demo.
- No external assets, fonts, analytics, or telemetry are loaded. The user-directed QiChat link leaves the local origin when activated.

## Public-deployment checklist

Do not deploy from this repository state. Before any public launch, a human owner must explicitly approve the target, domain, release commit, privacy posture, and operational responsibility. Then complete all of the following:

- [ ] Record a reviewed release commit and reproducible Wasm hash/provenance.
- [ ] Re-run every command above on a clean checkout and retain results.
- [ ] Confirm canonical QomputeAI logo hashes and model pin against approved sources.
- [ ] Complete keyboard, screen-reader, 200% zoom, mobile, reduced-motion, forced-colors, and offline acceptance in supported browsers.
- [ ] Complete security review for static hosting headers, content security policy, MIME types, cache rules, import handling, WebMCP exposure, and any room-service boundary.
- [ ] Decide whether to add a service worker and document cache invalidation. Do not imply offline reload until verified.
- [ ] Review fictional-telemetry disclaimers and NASA/non-affiliation language.
- [ ] Publish privacy/support/contact information and a release rollback procedure.
- [ ] If rooms are enabled later, replace placeholder bindings and complete the separate room, invite, moderation, retention, abuse, and secret-management gates.
- [ ] Keep direct Mission Companion action disabled unless a separately reviewed host-policy experience is intentionally shipped.
- [ ] Obtain explicit human approval before creating infrastructure, accessing credentials, changing DNS, or uploading public assets.

No deployment, credential access, DNS change, Worker configuration, or external upload is performed by the demo scripts.
