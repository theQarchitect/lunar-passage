# Verification and testing

## Quality strategy

Lunar Passage uses three complementary methods:

1. **Example tests** confirm authored cases and UI behavior.
2. **Property tests** explore broad numeric and action input spaces with reproducible shrinking.
3. **Finite-state model checks** prove safety properties in deliberately bounded abstractions.

A passing sampled property is evidence, not proof. A `pkg/verify` result counts as exhaustive only when its verdict is `.Proved`; `.Bounded`, `.Sampled`, and `.Unknown` are not accepted as proofs.

## Model-checking targets

### Mission phase model

States:

- Planning
- Launch
- Transit
- Lunar orbit
- Descent
- Surface
- Ascent
- Return
- Ended with outcome class

Actions include commit, hold, abort, advance, land, depart, and recover where legal.

Invariants:

- Ended is terminal.
- Surface is reachable only through a successful landing transition.
- Ascent is reachable only from Surface or a modeled surface emergency.
- Return is reachable only with a crew vehicle path.
- Every nonterminal state has at least one legal action or explicit timeout/event transition.
- No action can move backward into planning after launch.
- An abort leads to a defined safe/failed outcome, never an unrepresented limbo.

### Airlock model

State includes inner door, outer door, chamber pressure class, cabin pressure class, crew location, and isolation.

Invariants:

- Both doors are never open simultaneously.
- Outer door cannot open at cabin pressure in a connected chamber.
- Inner door cannot open when chamber pressure is unsafe for the cabin.
- Crew location remains unique.
- Repressurization requires gas source and closed outer door.
- Nominal ingress/egress sequences reach their intended end state.
- Every partial sequence offers a safe halt or recovery when modeled resources remain.

### Resource transfer model

A small integer model covers oxygen/gas transfer among tank, cabin, airlock, and vent.

Invariants:

- Total modeled gas never increases without a source action.
- No inventory becomes negative.
- Transfer cannot exceed source inventory or destination capacity.
- Isolation cannot create gas.
- A failed transfer produces a typed outcome without partial unrecorded mutation.

### EVA model

A bounded route graph models crew positions, suit margin classes, objective state, and return threshold.

Invariants:

- Outside crew always occupy valid nodes.
- Completed ingress is required before inside state.
- Suit margin never becomes negative.
- Standard-mode event branches retain a safe action when fairness preconditions hold.
- A route accepted by the planner has a nominal return path.
- Ending an EVA resolves both crew members and airlock state.

### Descent model

A coarse abstraction uses altitude bands, reserve bands, hazard class, and abort availability.

Invariants:

- Altitude never increases except in an abort/ascent transition.
- Landing occurs only in the ground band with bounded vertical speed.
- Abort consumes required reserve and cannot be offered after physical availability ends.
- Every beat yields a next beat, landing outcome, abort, or explicit loss.

### Event director model

A bounded event set verifies:

- Severe events cannot occur back-to-back without recovery.
- Cooldowns and exclusivity tags hold.
- Required mitigations are not offered when unavailable.
- Every selected event has at least one valid choice.
- Delayed effects are consumed or debriefed.
- The director cannot deadlock because all candidates were invalidated.

## Property tests

### Determinism

For arbitrary valid seeds and action streams:

```text
run(seed, actions) == run(seed, actions)
serialize(run) → deserialize → same state and continuation
frame cadence does not affect mission state
cosmetic draws do not affect simulation draws
```

### Conservation and bounds

- Resource values remain within `[0, capacity]`.
- Transfers conserve modeled quantity minus explicit loss.
- Cargo mass equals the sum of selected item masses and fixed payload.
- Return mass never silently exceeds allowance.
- Probabilities and weight sums cannot overflow.
- Every narrowed integer was range-checked first.
- Render-plane indices and offsets remain in bounds.
- Coordinates and scales are finite and within projection limits.

### Event content

Generate valid mission states and verify:

- Event preconditions and forbidden conditions are respected.
- Every available choice can resolve without invalid state.
- Displayed resource ranges contain all possible outcomes.
- Fairness filters prevent unavoidable severe failures in Standard mode.
- Causal labels survive save/load.
- Every branch has localization and alt text.

### Save files

- Round-trip current schema.
- Round-trip every historical schema through migration.
- Reject truncation at every byte boundary.
- Reject invalid tags, huge counts, bad checksum, unsupported future versions, and content mismatch.
- Loading a rejected file does not modify the active session.
- Fuzzed input stays within allocation and time bounds.

### Minigames

- Identical action sequences produce identical outcomes.
- No frame-time input changes resources.
- Abort availability matches state.
- Route planner cost is at least the actual nominal route cost.
- Text and visual projections name the same current position, hazard, and values.

### Mission route and telemetry

- Route JSON parses as a closed versioned schema and clearly identifies authored, non-live scenario telemetry.
- Stable route, level, waypoint, transition, criterion, gate, abort, system, and event-hook IDs are unique in their domains and resolve.
- Every numeric field has the required SI unit, finite bounded value, ascending range, and applicability label.
- The nominal graph has exactly one adjacent transition between each waypoint, contains no skips/reversals/cycles, and reaches recovery from launch.
- Every transition cites an exact expected revision, legal adjacent endpoints, required gate IDs, and a matching telemetry snapshot.
- Stale, impossible, under-gated, out-of-bounds, and incompatible-version snapshots/events fail without projection or authority mutation.
- Known revisions project identical current, visited, and planned states in SVG, table, accessibility summary, replay, and reconnect snapshots.
- Cinematic movement occurs only when motion is explicitly permitted. Reduced motion crossfades; motion-withheld and reconnect projection update instantly.
- Selecting, describing, skipping animation, frame cadence, and animation completion do not change waypoint, revision, time, resources, legal actions, or replay.

See [Mission route, waypoints, and real-space telemetry](21-mission-route-waypoints-and-telemetry.md).

## Example and regression tests

Every reported defect adds:

- The smallest reproducing seed/action sequence
- A focused example test
- A stable replay token where Blood supports it
- A save fixture if migration or browser state is involved

Certified seeds cover:

- Clean complete success
- Safe landing abort
- Hard landing and shortened EVA
- Airlock leak chain
- Solar event shelter chain
- Suit dust/abrasion chain
- Return sample isolation chain
- Low-power surface recovery

## UI tests

Use Blood headless UI tools to verify:

- Draw/update behavior
- Stable keys and focus after list changes
- Button and keyboard activation
- Dialog focus trapping and return
- Reduced/instant motion preference
- All primary values and actions appear in the accessibility projection
- Mission waypoint, current/visited/planned status, system gates, telemetry, and abort options match between SVG, table, and semantic projection
- Text expansion and 200% equivalent layout

Warm repeated frames before asserting allocation budgets.

## Browser tests

Required browser coverage before release:

- Current stable Chrome/Chromium
- Current stable Firefox
- Current stable Safari on supported macOS
- iPad-class Safari for touch/layout
- Chromebook-class integrated GPU

Scenarios:

- Wasm load and constructor call
- WebGPU path
- Canvas2D fallback
- Device-pixel-ratio change
- Resize and orientation
- Pointer capture/cancel
- Keyboard focus and tab order
- Mission-map waypoint inspection, describe-current action, 44 px targets, and table/SVG state parity
- Reduced-motion crossfade and motion-withheld instant waypoint projection
- IME and text editing
- Screen-reader controls
- Hidden-tab suspend/resume
- Memory growth and typed-array refresh
- Wasm trap recovery from autosave
- IndexedDB unavailable or full
- Offline reload after cache
- Corrupt imported save

## Accessibility verification

Automated checks are necessary but insufficient.

Manual release checks:

- Complete run with keyboard only
- Complete run with VoiceOver on macOS/Safari
- Complete run with NVDA on Windows/Firefox or Chromium
- 200% browser zoom
- Reduced motion
- High-contrast/forced-colors where supported
- Grayscale and common color-vision simulations
- Touch-only completion
- Audio muted completion

Record findings by screen and action, not only by generic conformance rule.

## Team-room verification

Property and integration tests cover:

- One SQLite Durable Object per room and one monotonic revision sequence
- Two same-revision valid intents: exactly one commits first and the other is stale
- Duplicate `(seat_id, command_id)` returns the original result without new events
- Publication failure after commit recovers through revision replay
- Snapshot plus tail reconstructs the same state/hash as full event replay
- Event gaps, wrong hashes, incompatible rules/content, and oversized snapshots fail closed
- Hibernation wake rechecks removed seats, revoked capabilities, protocol version, and room status
- Slow consumers are disconnected without blocking commits and can reconnect
- Invite use/revocation, seat removal, and command races serialize visibly
- Capability substitution across host, human invite/seat, QomputeAI Mission Companion invite/seat, and replay domains fails
- Closed schemas reject duplicate keys, unknown action kinds, invalid UTF-8, excessive nesting, non-finite values, overflow, and decompression expansion
- Chat-disabled rooms reject chat server-side; all text remains plain and bounded
- R2 inventory contains only immutable versioned assets and optional finalized replays
- Standard replays exclude capabilities, chat, presence, network metadata, proposals, and Mission Companion dialogue
- Captured logs contain no capability or message bodies

Load tests enforce the limits in [Cloudflare room architecture](12-cloudflare-room-architecture.md), including per-seat rates, room connection caps, queue limits, and reconnect response bounds.

## QomputeAI Mission Companion protocol verification

- `observe` and `legal_actions` expose only role-visible structured state and stable IDs at an exact revision.
- `propose_action` never mutates authoritative mission state.
- `act` is unavailable without an active Mission Companion seat and explicit host direct-action scope.
- Human and Mission Companion envelopes with equal scope, revision, action ID, and parameters receive the same validator result.
- Stale, fabricated, hidden, malformed, duplicate, and out-of-scope Mission Companion actions fail without unintended mutation.
- Revocation stops later actions, including after WebSocket hibernation/wake.
- Player/event text that resembles instructions or tool calls cannot invoke tools or change scope.
- Tool output contains no host, invite, seat, Mission Companion, or replay capabilities.
- Missing, disabled, malformed, or hidden generated dialogue cannot affect state, available actions, or replay.
- The QiChat/WebMCP adapter being unsupported or disconnected leaves solo and human team modes complete.

## Invite/QR and privacy verification

- Concurrent single-use invite scans create at most one seat.
- Expired, revoked, overused, wrong-kind, malformed, and oversized tokens fail generically.
- Invite fragments are removed from visible history promptly.
- QR creation performs no network request and encodes the exact copyable join URL.
- Room/replay expiry and host-requested deletion pass lifecycle tests.
- A dependency/network audit finds no trackers, analytics, ads, remote fonts, QR APIs, shorteners, or third-party runtime CDN.
- A cached solo run produces no network request.

## Performance tests

Measure release builds on representative hardware.

- First load compressed bytes and time-to-interactive
- Wasm instantiation
- Event transition p50/p95
- UI and custom scene frame time
- Heap allocations and buffer copies after warmup
- Memory after a full run and five restarts
- Autosave latency and size
- Content validation duration

Blood tools:

```sh
blood bench
blood profile game.native.main --alloc --heap-live
blood profile game.native.main --static
```

Use `@budget` only on private test wrappers. A budget trap is not a user-facing error strategy.

## Test commands

Implementation baseline:

```sh
# Focused inner loop
blood test path/or/symbol --engine vm

# Finish gate
blood check
blood lint
blood test --engine vm --seeds 0:256
blood test --engine native

# Periodic stress
blood test game-core/ --fuzz 30s

# Focused real-Wasm ABI, QomputeAI adapter, and mission-map suites
node --test --test-reporter=spec web/test/*.test.mjs

# Production build
blood build game.core.lp_replay_digest \
  --emit cdylib \
  --target wasm32-unknown-unknown \
  --opt z \
  -o web/dist/lunar_passage_core.wasm
```

The focused browser-module harness is Node's built-in test runner. Full browser, accessibility, and offline harnesses remain selected in Milestone 0.

## Mutation gates

Plant simple mutants and require verification/tests to catch them:

- Permit both airlock doors open
- Skip gas subtraction during repressurization
- Allow EVA movement at zero suit margin
- Ignore descent abort reserve
- Reuse cosmetic random stream for events
- Permit severe event while recovering
- Omit one delayed effect from save data

Use `verify.breaks` and `verify.assert_all_break` for finite model mutations.

## Release gates

No release candidate proceeds unless:

- All required commands pass from a clean checkout.
- Every exhaustive model returns `.Proved` within recorded bounds.
- No certified seed soft-locks.
- Every content event is reachable or explicitly scenario-specific.
- Save imports are bounded and fuzzed.
- Accessibility manual checks pass.
- WebGPU and fallback outcomes match.
- Performance stays within the documented budget or the budget is deliberately revised with measurements.
- The factual codex has source and date review.

A team/QomputeAI stage adds these gates:

- The solo/offline finish gate remains passing with networking unavailable.
- Revision ordering, idempotency, reconnect, hibernation wake, revocation, schema fuzzing, and log-redaction suites pass.
- Human/Mission Companion authoritative validator conformance passes for the pinned rules/content versions.
- Invite QR generation is local and R2 inventory contains only permitted immutable object classes.
- Accessibility manual checks include join, roles, stale action, reconnect, host controls, Mission Companion scope, mute, hide, leave, and revoke.
- Independent application-security and privacy review finds no unresolved critical/high issue before public room creation.
- Public operation remains a separate decision; test success does not authorize deployment.
