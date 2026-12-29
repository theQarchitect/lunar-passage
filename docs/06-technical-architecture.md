# Technical architecture

## Decision summary

Build a deterministic Blood simulation compiled to `wasm32-unknown-unknown`. Use `ui.web` for layout, text, controls, focus, accessibility, and modest vector UI. Use a thin JavaScript host for browser APIs and a custom batched 2D world plane for scene-heavy graphics. This local runtime is the complete solo/offline product.

Optional team play and the QomputeAI Mission Companion add a separate Cloudflare room layer: a narrow Worker gateway and exactly one SQLite-backed Durable Object per room. The room orders intents and persists events/snapshots while calling the same authoritative rules/validator contract. Hibernating WebSockets make the room object its pub/sub hub. R2 is restricted to immutable build assets and optional finalized replay artifacts. See [Cloudflare room architecture](12-cloudflare-room-architecture.md).

This hybrid browser renderer is chosen over an all-`v.canvas` renderer because Blood documents a limit of 256 strokes and 128 triangles per canvas. It is chosen over an all-JavaScript game because the project exists to demonstrate Blood's simulation, effects, testing, verification, and UI capabilities.

See [ADR 0001](decisions/0001-browser-rendering.md).

## Blood baseline

Architecture review used official Blood upstream commit [`5428bcbc1f21a5d0383860e06a2f138682fb8858`](https://github.com/anomalyco/blood/commit/5428bcbc1f21a5d0383860e06a2f138682fb8858), dated 2026-12-27, and the `0.0.25` skill snapshot.

Important constraints:

- Blood is early pre-alpha with no backward compatibility guarantee before 1.0.
- The ownership checker has known gaps; release code avoids security-sensitive use.
- Browser builds support `wasm32-unknown-unknown` and one task width.
- WebAssembly tasks run inline; browser concurrency must not depend on Blood channels or later tasks.
- `ui.web` provides a zero-import Wasm surface, growable render planes, accessibility projection, input, and text editing.
- JavaScript must refresh typed-array views after any operation that may grow Wasm memory.
- JavaScript represents Blood `u64` values as `BigInt`.
- A Wasm trap invalidates the UI surface; the host must offer a clean reload from the latest valid autosave.

## Proposed repository layout

```text
lunar-passage/
├── workspace.blood
├── package.lock
├── blood-lint.json
├── game-core/
│   ├── package.blood
│   ├── state.blood
│   ├── action.blood
│   ├── simulation.blood
│   ├── resources.blood
│   ├── rng.blood
│   ├── save.blood
│   ├── projection.blood
│   └── *_tests.blood
├── game-content/
│   ├── package.blood
│   ├── event.blood
│   ├── scenario.blood
│   ├── codex.blood
│   └── generated/
├── game-verify/
│   ├── package.blood
│   ├── airlock_model_tests.blood
│   ├── phase_model_tests.blood
│   └── resource_model_tests.blood
├── game-ui/
│   ├── package.blood
│   ├── app.blood
│   ├── draw.blood
│   ├── update.blood
│   ├── screens/
│   └── *_tests.blood
├── game-web/
│   ├── package.blood
│   ├── surface.blood
│   ├── exports.blood
│   └── abi_tests.blood
├── tools/
│   ├── content-check/
│   └── replay-check/
├── web/
│   ├── src/
│   │   ├── host.js
│   │   ├── renderer.js
│   │   ├── audio.js
│   │   ├── persistence.js
│   │   └── service-worker.js
│   ├── assets/
│   └── dist/
├── data/
├── art/
└── docs/
```

## Package boundaries

### `game-core`

Pure deterministic rules with `caps: []` and no FFI. It owns:

- Mission state and phase transitions
- Resource ledgers
- Event selection and outcomes
- Minigame state
- Deterministic random streams
- Save payload encoding/decoding
- Render and accessibility projections

It must not know about DOM, browser time, audio, storage, or frame rate.

### `game-content`

Typed generated content and validation. Source authoring files compile into Blood data at build time. Runtime content cannot execute arbitrary script.

### `game-verify`

Test-only `pkg/verify` models. It has no runtime dependency from the game.

### `game-ui`

`ui.App<Msg>` model/view/update layer. It translates UI messages into `game-core.Action`, draws accessible controls, and consumes projections. It keeps stable keys across frames.

### `game-web`

Narrow Wasm adapter around `ui.web.Surface<Msg>` and the game session. It owns handles, frame snapshots, host input, save byte transfer, and custom render-plane reads.

## Effects and capabilities

Set `caps` explicitly in every package. Omitted `caps` allow all capabilities.

Recommended:

| Package | `caps` | FFI |
|---|---|---|
| `game-core` | `[]` | No |
| `game-content` | `[]` | No |
| `game-verify` | `[]`, test capabilities only as required | No |
| `game-ui` | `[]` | Through pinned `ui` dependency only |
| `game-web` | `[]` | Export ABI and approved `ui.web` dependency |
| content tool | `.Fs`, `.Stdio` | No |

Use Blood services for replaceable clocks or storage in native tools. Browser services remain explicit host messages/exports rather than pretending Wasm has native host access.

## State/update flow

```text
Browser input
    ↓
ui.web host bridge
    ↓
UI Msg
    ↓
game-ui update
    ↓
game-core Action
    ↓
deterministic transition
    ├── next authoritative state
    ├── UI projection
    ├── custom scene projection
    ├── audio cues
    └── autosave request
    ↓
ui.web planes + game render plane
    ↓
WebGPU/Canvas2D + accessibility DOM
```

The UI draw function is pure with respect to mission outcomes. It may request an animation frame but cannot consume resources.

The real-space mission map follows the same boundary. `web/mission-map.mjs` validates and projects a versioned route plus a supplied current waypoint/revision. It has no action or resource API. Cinematic travel starts only after an adjacent, exact-revision transition event passes graph and system-gate checks. Blood ABI v2 projects the compact gameplay round but does not yet export waypoint snapshots; the browser prototype therefore keeps the visibly non-authoritative design-preview adapter until a future versioned export group supplies them.

For a team room, clients send typed intents instead of applying local authoritative transitions:

```text
Human or QomputeAI Mission Companion intent
  (seat capability, command ID, expected revision,
   decision ID, stable action ID, typed parameters)
    ↓
Worker route and coarse bounds
    ↓
One room Durable Object
    ↓
capability/scope/revision/schema checks
    ↓
same authoritative action validator
    ↓
SQLite transaction: events + state + idempotency + optional snapshot
    ↓
hibernating WebSocket pub/sub
    ↓
clients apply contiguous revisions or reconnect snapshot + tail
```

The Worker, WebSocket handler, participant client, and Mission Companion adapter cannot directly write mission state or invent a legal action.

## Frame loop

Use fixed-step animation state separate from turn-based mission time:

1. Browser collects pointer, keyboard, touch, resize, and visibility changes.
2. `ui.web` translates accessible and text-input events.
3. Host sends elapsed monotonic time and queued inputs to Wasm.
4. Wasm clamps visual frame delta to 50 ms and performs at most four catch-up animation steps.
5. Mission simulation advances only for committed actions.
6. Wasm writes `ui.web` planes and a reusable custom scene command buffer.
7. Browser refreshes memory views if memory grew, then draws scene and UI overlay.
8. Host schedules another frame only when animation or a timer requires it.

When hidden, the game stops requesting visual frames. Returning to the tab does not advance mission resources.

## Custom scene projection

Use a compact struct-of-arrays or packed command buffer:

```text
FrameHeader
- ABI version
- frame revision
- camera
- counts and byte offsets
- semantic scene summary ID

Quad[]
Polyline[]
Triangle[]
Sprite[]
Particle[]
LabelAnchor[]
```

All offsets and counts are bounds-checked before JavaScript creates views. Buffers are reused and grow geometrically. Browser rendering never writes authoritative state.

## Wasm ABI

Version every export group. Proposed exports:

```text
lp_abi_version() -> u32
lp_open(seed_hi, seed_lo, content_hash_ptr, content_hash_len) -> handle
lp_close(handle)
lp_step(handle, now_ns, width, height, scale) -> frame_status
lp_input(handle, kind, a, b, c, d) -> status
lp_action(handle, action_ptr, action_len) -> status
lp_frame_header(handle, out_ptr, out_len) -> required_len
lp_read_plane(handle, plane, out_ptr, out_len) -> required_len
lp_save_len(handle) -> u32
lp_save_read(handle, out_ptr, out_len) -> status
lp_load(save_ptr, save_len) -> handle
lp_last_error(out_ptr, out_len) -> required_len
```

Rules:

- No returned slice points into storage that can move on the next call.
- Host allocates transfer buffers with `blood_alloc` and frees them.
- Host calls `__wasm_call_ctors()` once if exported.
- `u32` values are normalized with unsigned JavaScript operations.
- `u64` uses `BigInt`.
- Any call that may allocate can grow memory; refresh views afterward.
- Handles include generation counters so stale handles fail safely.
- Malformed input yields status/error text, not an unchecked trap.

## Save and persistence

The browser stores the latest validated save in IndexedDB, with localStorage used only for a small pointer/settings record. Save export produces a bounded binary or JSON envelope containing:

- Magic and schema version
- Rules version
- Content pack hash
- Seed
- Mission state payload
- Ordered decision log checkpoint
- Checksum

The loader validates length, version, checksum, enum tags, counts, numeric ranges, and content compatibility before constructing state. Unknown future versions are refused without deleting the original data.

Autosave occurs:

- After planning commits
- Before and after event choices
- At every phase transition
- At EVA and descent turns
- Before showing an ending

## Content pipeline

Author content in reviewable JSON or YAML, validate with a Blood tool, then generate typed Blood values and localization catalogs.

Build output includes:

- Content pack hash
- Event reachability report
- Source/codex link report
- Localization key report
- Asset manifest and hashes
- Certified seed list for smoke tests

Runtime never parses unbounded remote content.

## Randomness

Implement a small specified PRNG with stable test vectors. Derive independent streams from the run seed:

- `events`
- `event_outcomes`
- `forecast_noise`
- `cosmetic`

Never use browser randomness for authoritative play after seed creation. Save the stream state or derive draws from stable event counters.

## Performance budgets

Initial targets on a mid-range Chromebook class device:

- Wasm + JS + compressed first-party code: under 2 MiB gzip, excluding art/audio
- Initial interactive load on broadband: under 3 s
- Warm UI frame: no heap allocations in Blood after capacity stabilization
- Active animation: 60 fps target, 30 fps acceptable fallback
- Input-to-visual response: under 100 ms
- Memory: under 128 MiB steady state
- Autosave: under 20 ms main-thread work, chunked if larger
- Event/action transition: under 5 ms p95 in release build

Use Blood's `blood profile`, `blood bench`, heap allocation counters, and `@budget` test wrappers after measurement. Do not optimize speculative paths.

## Security and privacy

### Solo/offline

- No runtime network requirement after cached load
- No telemetry, analytics, advertising, accounts, or personal profile
- Strict Content Security Policy and self-hosted assets
- Validate all save imports and content files
- Bound every count and allocation from imported data
- Escape untrusted filenames and save labels
- Use `std.SecureMap` if imported keys can influence a hash map
- Treat Blood crypto/TLS as unaudited and do not use them for security claims

### Optional team/QomputeAI layer

- Opaque room IDs are routing values; separate host/invite/seat/Mission Companion/replay bearer capabilities authorize operations.
- Invites have at least 192 bits of random entropy, expiry, use limits, and revocation. Only verifiers are stored.
- Invite tokens stay in URL fragments until same-origin exchange and are removed from visible history promptly.
- QR codes are bundled/local renders with no QR API or shortener.
- HTTP/WebSocket/action/snapshot schemas have hard byte/count/depth/rate/decompression bounds.
- Every command cites the expected current revision and a unique per-seat command ID; stale commands fail and duplicates are idempotent.
- The room Durable Object is the sole writer. Worker routes and R2 objects never mutate active state.
- R2 stores immutable assets and optional sanitized final replays only.
- Chat, display names, proposals, imported text, and Mission Companion output render as plain untrusted data.
- Mission Companion tools never receive capabilities or hidden state. Mission Companion actions use stable IDs and the same validator as humans.
- Application logs exclude raw capabilities, URL fragments, request/message bodies, chat, saves, snapshots, Mission Companion content, and replay bodies.
- Retention, host controls, threat boundaries, and residual risks are defined in [Privacy](16-privacy.md), [Moderation](17-moderation-and-host-controls.md), and the [Threat model](15-trust-boundaries-and-threat-model.md).

This phase specifies architecture only. It does not include deployment, authentication providers, billing, or analytics.

## Toolchain and dependency policy

- Pin `toolchain: "0.0.25"` when Milestone 0 confirms the release.
- Pin Blood package source to a full commit if using APIs newer than the corresponding release tag.
- Commit `package.lock`.
- Record the upstream commit and generated ABI hashes.
- Upgrade only in a dedicated branch with `UPGRADE.md`, API diff, compile, test, replay, and screenshot comparison.

## Build sketch

Expected commands after Milestone 0:

```sh
blood pkg lock
blood check
blood lint
blood test --engine vm
blood test --engine native
blood build game.core.lp_replay_digest \
  --emit cdylib \
  --target wasm32-unknown-unknown \
  --opt z \
  -o web/dist/lunar_passage_core.wasm
```

`wasm-ld` is required. On macOS, install LLVM/lld or set `BLOOD_CC` and `BLOOD_WASM_LD` explicitly.

## Native/headless use

The core and UI draw/update logic must run in headless tests with `ui.FakeShell`, `ui.Window.headless`, and `ui.OutlineText`. A native developer shell is optional and must not become a separate game implementation.

## Known risks

- Blood pre-alpha API churn
- `ui.web` not being a complete game engine
- Single-threaded Wasm execution
- Browser asset decode/audio/storage requiring JavaScript bridges
- No established production browser matrix for this exact stack
- Custom renderer and `ui.web` overlay ordering/focus integration
- Team rules drifting from local Blood behavior if the authoritative validator is duplicated incorrectly
- Durable Object hibernation/reconnect, stale capability attachments, and storage lifecycle errors
- Bearer-capability leakage without account-based recovery
- Mission Companion prompt-like content, stale actions, or misleading legal recommendations

Mitigations are revision pinning, narrow adapters, pure core rules, a small renderer proof before content production, browser tests from the first vertical slice, validator conformance fixtures, one single-writer object per room, exact-revision/idempotency rules, revocable narrow capabilities, bounded schemas, and staged human-team-before-QomputeAI gates.
