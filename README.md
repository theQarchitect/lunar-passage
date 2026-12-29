# Lunar Passage

**A browser-first Artemis-era survival and mission-management game built to showcase Blood, WebAssembly, and `ui.web`.**

Lunar Passage combines Oregon Trail-style planning and consequence chains with a grounded lunar campaign. One player can direct the complete mission locally and offline, or two to four invited operators can share one optional online room with the optional QomputeAI Mission Companion. The mission runs from procurement and cargo planning through translunar flight, landing, surface EVA, ascent, and return. Success means preserving the crew and mission options, not merely reaching the Moon.

> Independent educational fiction inspired by contemporary lunar exploration. This project is not affiliated with or endorsed by NASA, its partners, or any contractor. Artemis and NASA names belong to their respective owners.

## Product decision

The first game release is one replayable 25–35 minute lunar landing mission with complete solo/offline play. Optional team play adds private, invite-only rooms without changing mission rules or requiring accounts. A later, separately gated stage may add the Mission Companion, which observes structured state, proposes legal actions, and acts only with explicit host permission. A later campaign can span uncrewed tests, crewed demonstrations, first landing, and an early south-pole outpost.

## Signature experience

1. The player accepts a visible compromise during planning.
2. A related anomaly occurs during flight or EVA.
3. A reserve, test, spare, or abort option either protects the mission or proves absent.
4. The player revises the objective and returns with a complete, partial, or failed mission.
5. The debrief explains the causal chain without blaming the crew or hiding the random seed.

## Specification map

- [`SPEC.md`](SPEC.md): product contract and release boundary
- [`docs/01-game-design.md`](docs/01-game-design.md): loop, campaign, pacing, outcomes, and difficulty
- [`docs/02-simulation-model.md`](docs/02-simulation-model.md): resources, units, equations, economy, and failure propagation
- [`docs/03-content-and-events.md`](docs/03-content-and-events.md): event grammar, sample chains, and launch content
- [`docs/04-minigames.md`](docs/04-minigames.md): landing, EVA, docking, and emergency interactions
- [`docs/05-ux-art-audio.md`](docs/05-ux-art-audio.md): interaction model, visual language, animation, sound, and accessibility
- [`docs/06-technical-architecture.md`](docs/06-technical-architecture.md): Blood/Wasm/browser architecture and package boundaries
- [`docs/07-verification-and-testing.md`](docs/07-verification-and-testing.md): model checks, properties, UI tests, and acceptance gates
- [`docs/08-roadmap.md`](docs/08-roadmap.md): milestones, staffing assumptions, risks, and definition of done
- [`docs/09-research-and-sources.md`](docs/09-research-and-sources.md): dated factual basis and primary sources
- [`docs/10-data-contracts.md`](docs/10-data-contracts.md): save, event, balance, projection, room, and ABI contracts
- [`docs/11-team-play.md`](docs/11-team-play.md): seats, authority modes, shared decisions, reconnect, and host controls
- [`docs/12-cloudflare-room-architecture.md`](docs/12-cloudflare-room-architecture.md): Worker, one SQLite Durable Object per room, WebSocket hibernation/pubsub, and R2 limits
- [`docs/13-invites-and-qr.md`](docs/13-invites-and-qr.md): opaque invite capabilities, local QR rendering, exchange, and revocation
- [`docs/14-qomputeai-mission-companion-protocol.md`](docs/14-qomputeai-mission-companion-protocol.md): QomputeAI Mission Companion protocol and QiChat/WebMCP adapter profile
- [`docs/15-trust-boundaries-and-threat-model.md`](docs/15-trust-boundaries-and-threat-model.md): assets, boundaries, threats, controls, and security gates
- [`docs/16-privacy.md`](docs/16-privacy.md): data inventory, purpose, retention, replay, QomputeAI, and no-analytics policy
- [`docs/17-moderation-and-host-controls.md`](docs/17-moderation-and-host-controls.md): private-room safety defaults and room-scoped controls
- [`docs/18-staged-roadmap.md`](docs/18-staged-roadmap.md): offline-first sequence from room primitives through bounded Mission Companion action
- [`docs/19-qomputeai-brand-standard.md`](docs/19-qomputeai-brand-standard.md): mandatory QomputeAI product naming, visual lockup, accessibility, and adapter attribution
- [`docs/20-qomputeai-model-handoff-implementation.md`](docs/20-qomputeai-model-handoff-implementation.md): pinned QiChat model, origin-isolated cache handoff, WebMCP tools, and Blood ABI mapping
- [`docs/21-mission-route-waypoints-and-telemetry.md`](docs/21-mission-route-waypoints-and-telemetry.md): authoritative waypoint contract, authored SI telemetry, system gates, route transitions, map interaction, replay, and accessibility
- [`docs/decisions/0001-browser-rendering.md`](docs/decisions/0001-browser-rendering.md): renderer decision
- [`docs/decisions/0002-fictional-artemis-era.md`](docs/decisions/0002-fictional-artemis-era.md): historical and branding decision
- [`docs/decisions/0003-film-noir-spaceflight.md`](docs/decisions/0003-film-noir-spaceflight.md): accepted noir visual system, palette, texture, motion, and accessibility limits

## Mission route prototype

- [`data/mission-route.v1.json`](data/mission-route.v1.json): versioned fictional launch-to-recovery waypoint graph, system gates, abort options, and authored SI telemetry ranges
- [`web/mission-map.mjs`](web/mission-map.mjs): dependency-free validation, read-only projection, SVG/table rendering, and reduced-motion behavior
- [`web/test/mission-map.test.mjs`](web/test/mission-map.test.mjs): graph, revision, bounds, replay projection, motion, and no-mutation tests

## Concept art

- [`art/brand/qompute-lockup-400.png`](art/brand/qompute-lockup-400.png): canonical official QomputeAI full lockup
- [`art/brand/qompute-mark-512.png`](art/brand/qompute-mark-512.png): canonical official QomputeAI mark
- [`art/brand/SOURCE.md`](art/brand/SOURCE.md): official retrieval URLs, dimensions, dates, and SHA-256 hashes
- [`art/concepts/mission-screen.svg`](art/concepts/mission-screen.svg): noir QomputeAI FlightCore descent dossier with five-margin status and decision timeline
- [`art/concepts/airlock-danger.svg`](art/concepts/airlock-danger.svg): noir QomputeAI Diagnostics airlock cutaway and measured-response case file
- [`art/concepts/mission-network-team.svg`](art/concepts/mission-network-team.svg): noir QomputeAI Mission Network operations board with separate advisory authority
- [`art/concepts/mission-route-dossier.svg`](art/concepts/mission-route-dossier.svg): noir QomputeAI Guidance multi-reference-frame route dossier with waypoint, gate, telemetry, abort, and inter-level context

The concept compositions are original editable SVGs in the accepted film-noir spaceflight direction. Each embeds the exact official QomputeAI PNG mark bytes for reliable rendering; bounded pointillist masks, halftone, crosshatch, and scanline texture remain separate from text and authoritative state.

## Intended stack

- Blood `0.0.25`, pinned per project
- Pure deterministic simulation in Blood
- `pkg/verify` for finite-state safety models and property tests
- `pkg/ui` + `ui.web` for accessible controls, text, layout, and HUD
- A small JavaScript host for browser APIs, local persistence, audio, and a custom batched 2D scene plane
- `wasm32-unknown-unknown` production target
- WebGPU where available, Canvas2D fallback
- Optional Cloudflare Worker gateway with exactly one SQLite-backed Durable Object per team room
- Durable Objects WebSocket Hibernation API as each room's bounded pub/sub hub
- Private R2 only for immutable build assets and optional immutable final replay artifacts
- Optional QomputeAI Mission Companion connection through the QiChat/WebMCP adapter; no companion-only game-rules path

Blood is early pre-alpha and has no compatibility promise before 1.0. The project pins both compiler and package revisions and isolates browser ABI code so upgrades remain contained.

## Current status

**Playable deterministic browser demo implemented; complete game and production service not implemented.** The repository contains a Blood `0.0.25` game-core prototype, a rebuilt `web/dist/lunar_passage_core.wasm` ABI v2 module, local Worker-room tests, a versioned authored launch-to-recovery mission route, an accessible dependency-free mission map, the browser QomputeAI Mission Companion adapter, and a dedicated playable vertical slice under [`web/demo/`](web/demo/). The demo supports all three planning selections, required/accepted planning-row status, explicitly pending pre-commit margins, a Blood-backed commit forecast, compact current/next mission context, both seeded anomaly watches and legal responses, persistent revision/consequence/margin feedback, complete/qualified/safe-partial debriefs with committed→final Blood margins and a causal chain, safe abort, five-margin telemetry, deterministic seed control, bounded autosave/export/import, an adjacent-only authored route projection, reduced motion, mobile/zoom reflow, and optional proposal-only Mission Companion handoff. The compact gameplay round fits exactly eight actions when all three planning dimensions are selected. The design board under `web/prototype/` remains separate and non-authoritative. No public deployment, production room service, or direct Mission Companion action is configured.

### Playable demo quick start

From the repository root, serve the source tree with Python's local-only static server wrapper:

```sh
python3 scripts/demo.py serve
```

Open <http://127.0.0.1:8000/web/demo/>. To rebuild the pinned Wasm and copy a static bundle first:

```sh
python3 scripts/demo.py build
python3 scripts/demo.py serve --built
```

No package install, public deployment, credential, room service, or global-tool change is involved. See [`DEMO.md`](DEMO.md) for controls, authority boundaries, exact verification commands, limitations, and the public-deployment checklist. Demo-specific architecture and route policy are documented in [`web/demo/README.md`](web/demo/README.md).

### QomputeAI Mission Companion model handoff

Lunar Passage uses QiChat as the local model host and does not download another 5.3 GB model copy. The pinned default is **Gemma 4 E4B · Q4_K_M**, file `QomputeAI-Google-Gemma-4-E4B-it-q4_k_m.gguf`, 5,335,291,136 bytes, SHA-256 `0cb0a99d3efa5e9b4ea63b52fe47eb6eac102a3bcab38ea4013b0390f606110e`, Apache-2.0.

Browser storage is origin-isolated. Lunar Passage cannot inspect or read QiChat's OPFS/cache and never claims that it did. The player opens [QiChat](https://qichat.ai), obtains or loads the model there, then connects the Lunar Passage site from **QiChat Settings → Tools**. QiChat's loader reuses its own cached file when present. Lunar Passage only exposes the versioned mission tools through `document.modelContext`; it does not fetch model bytes, call a remote model API, or navigate to QiChat automatically. See the [implementation note](docs/20-qomputeai-model-handoff-implementation.md).

Focused tests:

```sh
node --test --test-reporter=spec web/test/*.test.mjs
```

## Design constraints

- Solo/offline play is a complete product path. After cached load, a player can start, finish, save, export, and replay without a room service.
- Team play is optional, private, capability-invited, and server-authoritative. It has no accounts, public matchmaking, billing, ads, or analytics.
- Every room uses one SQLite-backed Durable Object, an ordered revisioned event log, hibernating WebSocket pub/sub, and snapshot-plus-tail reconnect.
- All network messages, snapshots, text, rates, seats, and allocations are bounded.
- Invites are opaque, high-entropy, expiring, use-limited, and revocable. QR codes are rendered locally and never sent to a QR service.
- R2 stores only immutable build assets and optional immutable final replay artifacts, never active room state.
- Humans and the QomputeAI Mission Companion submit stable action IDs against the current revision through the same authoritative validator.
- Mission-map animation consumes only validated waypoint/revision projections and never advances resources or creates a transition.
- Generated Mission Companion dialogue is optional, labeled, non-authoritative, and absent from deterministic replay by default.
- No real astronauts, current politicians, or claims of official mission simulation.
- No mandatory twitch controls or timers.
- No arbitrary crew deaths used as jokes or routine punishment.
- Every severe failure must have a visible causal chain and at least one earlier mitigation opportunity.
- Every gameplay screen must remain operable by keyboard and expose authoritative text to assistive technology.

## Research snapshot

Mission facts and public cost anchors are current through **2026-12-27** and are deliberately separated from fictional balance values. See [`docs/09-research-and-sources.md`](docs/09-research-and-sources.md). Blood architecture is based on upstream commit [`5428bcbc`](https://github.com/anomalyco/blood/commit/5428bcbc1f21a5d0383860e06a2f138682fb8858).

Source material is paraphrased. No source is reproduced verbatim beyond short labels and technical names.
