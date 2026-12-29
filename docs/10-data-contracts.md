# Data contracts

This document defines logical contracts. Exact Blood syntax and ABI layout are finalized in Milestone 0 against the pinned compiler.

## Identity and versioning

Every stable authored entity has an ASCII ID:

```text
scenario: southward_01
phase: transit
site: beacon_ridge
event: transit.co2_trend
choice: switch_bed
item: spare.scrubber_bed
codex: life_support.oxygen
asset: tableau.airlock_seal
```

IDs never contain player-facing text and are never reused for a different meaning.

Version fields:

- `save_schema`: storage shape and migration
- `rules_version`: authoritative simulation behavior
- `content_version`: authored scenarios/events/balance
- `abi_version`: Wasm/JavaScript wire contract
- `asset_version`: cache manifest
- `room_protocol`: HTTP/WebSocket/tool envelope contract for optional team play
- `ai_protocol`: stable internal ID for the QomputeAI Mission Companion observe/legal-actions/propose/act schema version

## Save envelope

Logical JSON representation for debugging/export tooling:

```json
{
  "magic": "LUNAR_PASSAGE_SAVE",
  "save_schema": 1,
  "rules_version": "0.1.0",
  "content_version": "2026.12-a",
  "content_hash": "sha256:...",
  "created_unix_ms": 0,
  "updated_unix_ms": 0,
  "seed": "8f9c...",
  "checkpoint": 14,
  "payload": {},
  "checksum": "sha256:..."
}
```

Time stamps are metadata and never affect replay. The checksum detects corruption; it is not an authenticity or security claim.

### Bounds

- Maximum imported save size: 4 MiB
- Maximum action log entries: 10,000
- Maximum string length: 16 KiB unless a smaller field limit applies
- Maximum event flags: 4,096
- Maximum inventory stacks: 512
- Maximum crew: 16, although launch content uses four
- Maximum route nodes: 4,096

The loader validates bounds before allocation.

## Authoritative session

Conceptual Blood shape:

```blood
@derive(std.Json)
pub struct Session {
    pub versions: Versions,
    pub seed: Seed,
    pub streams: RandomStreams,
    pub mission: Mission,
    pub history: Vec<DecisionRecord>,
    pub delayed: Vec<DelayedEffect>,
    pub director: DirectorState,
    pub revision: u64,
}
```

`Mission` is an enum with one payload per phase, not one struct with phase booleans.

```blood
@derive(std.Json)
pub enum Mission {
    Planning(PlanningState),
    Launch(LaunchState),
    Transit(TransitState),
    LunarOrbit(OrbitState),
    Descent(DescentState),
    Surface(SurfaceState),
    Ascent(AscentState),
    Return(ReturnState),
    Ended(Ending),
}
```

Actual derive support and field visibility are validated with Blood `0.0.25` before implementation.

## Actions

All state changes enter through one typed action enum:

```text
Action
- SetProfile
- SetTrajectory
- SetSite
- AssignCrew
- AddCargo
- RemoveCargo
- SchedulePreparation
- SetPolicy
- CommitPlan
- AdvanceWatch
- ChooseEvent
- ChooseDescentAction
- ChooseEvaAction
- AbortObjective
- ConfirmPhase
```

Each action record includes stable action ID, decision ID, exact expected revision, actor seat (for team play), unique command ID, and typed payload. An action against the wrong phase/room revision is rejected rather than applied to changed state. Display labels, chat, proposals, and generated dialogue are never parsed into actions.

## Decision record

```text
DecisionRecord
- sequence
- mission_time_s
- phase
- action_id
- visible_forecast
- selected_option
- random_draw_refs
- immediate_effect_ids
- delayed_effect_ids
- state_hash_after
```

The debrief reads these records; it does not reverse-engineer causality from final state.

## Event source schema

Example authoring shape:

```json
{
  "id": "surface.airlock_seal_contamination",
  "schema": 1,
  "severity": "severe",
  "phases": ["surface"],
  "requires": [
    {"fact": "eva.completed_count", "op": ">=", "value": 1},
    {"fact": "airlock.available", "op": "==", "value": true}
  ],
  "forbids": [
    {"fact": "airlock.isolated", "op": "==", "value": true}
  ],
  "base_weight_ppm": 120000,
  "modifiers": [
    {"risk": "seal_untested", "multiply_ppm": 1700000},
    {"risk": "high_dust_ingress", "multiply_ppm": 2200000},
    {"mitigation": "seal_kit", "multiply_ppm": 650000}
  ],
  "cooldown_group": "airlock",
  "exclusive_tags": ["active_pressure_emergency"],
  "copy": {
    "title": "event.surface.airlock_seal.title",
    "summary": "event.surface.airlock_seal.summary",
    "alt": "event.surface.airlock_seal.alt"
  },
  "asset": "tableau.airlock_seal",
  "choices": ["clean", "isolate", "repressurize_reserve"],
  "codex": ["dust.seals", "life_support.leakage"],
  "fairness": {
    "standard_requires_survivable_choice": true,
    "mitigations": ["seal_kit", "reserve_gas", "end_surface_ops"]
  }
}
```

The authoring language uses a fixed predicate vocabulary. It does not evaluate arbitrary expressions or scripts.

## Event outcome schema

```text
Choice
- id
- label_key
- intent_key
- requirements[]
- forecast[]
- outcomes[]

Outcome
- weight_ppm
- requires[]
- effects[]
- delayed[]
- copy_key
- cause_labels[]
```

Weights are relative within eligible outcomes. Validation uses wide checked accumulation and rejects zero total weight.

## Effects

Effects are a closed enum:

```text
- AddResource(resource, signed_amount)
- SetComponentState(component, state)
- AddWear(component, amount)
- AddContamination(target, amount)
- AddDose(crew, microsievert)
- AddFatigue(crew, amount)
- AdvanceTime(seconds)
- SpendCredits(amount)
- AddFlag(flag)
- RemoveFlag(flag)
- Schedule(effect, mission_time)
- ChangeObjective(objective, state)
- MoveCrew(crew, location)
- ChangeSite(site)
- EndMission(outcome)
```

Every effect validates its target and bounds. Multi-effect outcomes apply transactionally: all validate against a staged state before commit.

## Balance data

Reference and balance values live in separate namespaces/files.

- `reference.*`: sourced values with citation IDs and units
- `balance.*`: fictional capacities, probabilities, prices, and pacing values

A balance record includes:

```text
id
value
unit
min
max
rationale
source_kind: sourced | derived | fictional
citation_ids[]
last_changed
```

The UI can reveal whether a codex number is sourced or a gameplay abstraction.

## Resource definitions

```text
ResourceDef
- id
- unit
- capacity
- emergency_floor
- display_precision
- primary_meter
- lower_is_worse
- forecast_horizon
```

Resource changes cannot mix units. Code generation creates typed identifiers or validated tables rather than passing arbitrary strings through the simulation.

## Mission route, waypoint, and telemetry contracts

The authored route source is a closed, versioned content object. Route, level, waypoint, transition, criterion, gate, abort, system, and event-hook IDs are stable ASCII IDs and are never inferred from labels.

```text
MissionRoute
- schema_version
- id
- content_version
- source_kind: authored_scenario_visual_telemetry
- live_measurement: false
- notice and applicability
- SI units policy
- levels[]
- start_waypoint_id
- recovery_waypoint_id
- waypoint[]
- transition[]
```

Each waypoint carries phase/level, reference-frame and position semantics, distance/altitude ranges in metres, elapsed seconds, velocity in metres per second, ideal one-way signal delay in seconds, attitude/maneuver state IDs, uncertainty/applicability labels, entry/exit criteria, active/primary systems, gates, abort options, and event hooks.

The nominal graph is contiguous and acyclic. Recovery must be reachable from launch. A nominal transition may connect only sequence `n` to `n + 1`; abort outcomes use typed authoritative outcomes or a separately versioned branch graph, never an invented nominal skip.

### Mission-map snapshot

```text
MissionMapSnapshot
- contract_version
- route_id
- route_schema_version
- route_content_version
- revision: u64
- current_waypoint_id
- visited_waypoint_ids[]: exact contiguous prefix before current
- motion_permitted: bool
- telemetry: TelemetrySnapshot

TelemetrySnapshot
- snapshot_id
- waypoint_id
- revision: u64
- source_kind: authored_scenario_projection | authoritative_simulation_projection
- live_measurement: false
- elapsed_time_s
- distance_from_launch_m
- altitude_m
- velocity_m_s
- one_way_signal_delay_s
- attitude_state
- maneuver_state
- uncertainty
- applicability
```

All numeric values are finite, bounded, and inside the authored waypoint range. “Authoritative simulation projection” means authoritative for the game session; it does not mean live spacecraft measurement.

### Waypoint transition event

```text
MissionWaypointTransition
- type: mission_waypoint_transition
- contract_version
- route_id
- transition_id
- from_waypoint_id
- to_waypoint_id
- expected_revision: u64
- revision: u64
- satisfied_gate_ids[]
- telemetry_snapshot_id
```

The event is accepted only when `expected_revision` equals the current revision, `revision` advances it by exactly one, endpoints match adjacent authored waypoints, every required gate is satisfied, and the telemetry snapshot matches the new waypoint and revision. A rejection does not mutate state or projection. Reconnect may install a later validated snapshot without replaying animation.

Waypoint ID, route/content version, accepted transition events, and deterministic telemetry inputs are part of save/replay interpretation. Animation frames, interpolation, parallax, selected map row, and focus are excluded from state hashes and replay.

See [Mission route, waypoints, and real-space telemetry](21-mission-route-waypoints-and-telemetry.md) and [`data/mission-route.v1.json`](../data/mission-route.v1.json).

## Scene projection contract

Logical frame header:

```text
u32 abi_version
u32 byte_len
u64 frame_revision
u32 viewport_width_px
u32 viewport_height_px
u32 flags
Camera camera
PlaneDesc quads
PlaneDesc triangles
PlaneDesc polylines
PlaneDesc sprites
PlaneDesc particles
PlaneDesc anchors
u64 semantic_summary_id
```

`PlaneDesc` contains byte offset, count, stride, and generation. The host validates:

- Offset plus count × stride fits current memory
- Stride matches ABI version
- Count stays under configured maximum
- Numeric values are finite where floats are used
- Asset indices exist

The host refreshes `WebAssembly.Memory` views after calls that may allocate or grow memory.

## Accessibility projection

Each scene exports a compact semantic summary independent of graphics:

```text
SceneSummary
- heading_key
- status_items[]
- current_location
- target_location
- route_options[]
- hazards[]
- recommendations[]
- action_ids[]
```

`ui.web` uses this to construct text and controls. The custom renderer cannot invent actions absent from the semantic projection.

## Audio cues

```text
AudioCue
- id
- category
- priority
- loop
- gain_millibel
- caption_key
- start_condition
- stop_condition
```

Audio cues are projections, not simulation events. Muting or delayed playback cannot change state.

## Content source record

```json
{
  "id": "nasa.logistics.2023",
  "title": "Logistics Rates and Assumptions for Future Human Spaceflight Missions Beyond LEO",
  "url": "https://ntrs.nasa.gov/citations/20230012635",
  "publisher": "NASA",
  "published": "2023-09",
  "accessed": "2026-12-27",
  "status": "conceptual planning assumptions; not program requirements",
  "units": ["kg/person-day"],
  "volatility": "medium"
}
```

## Optional team-room contracts

The room contracts wrap, but do not replace, the typed `Action` contract.

### Command envelope

```json
{
  "type": "command",
  "room_protocol": 1,
  "command_id": "cmd_opaque",
  "expected_revision": 123,
  "decision_id": "decision.descent.3",
  "action_id": "descent.divert_east",
  "parameters": {}
}
```

The authenticated socket attachment supplies room/seat identity; clients cannot choose a different actor in the envelope. The room checks the seat capability, room status, role scope, current decision/revision, schema, bounds, and authoritative game validator.

Accepted response:

```json
{
  "type": "accepted",
  "command_id": "cmd_opaque",
  "first_revision": 124,
  "last_revision": 125,
  "state_hash_after": "sha256:..."
}
```

Rejected response:

```json
{
  "type": "rejected",
  "command_id": "cmd_opaque",
  "code": "stale_revision",
  "current_revision": 125
}
```

Stable rejection codes include `malformed`, `unsupported_protocol`, `capability_denied`, `scope_denied`, `room_paused`, `room_closed`, `stale_revision`, `decision_closed`, `action_not_legal`, `confirmation_required`, `rate_limited`, and `internal_recovery_required`. Error text never echoes credentials or untrusted payloads.

### Room event

```text
RoomEvent
- revision: u64
- event_id: bounded opaque ID
- command_id: bounded opaque ID or null for room-control events
- actor_seat_id: bounded room-scoped ID
- actor_kind: host | human | ai | system
- kind: closed versioned enum
- payload: bounded typed value
- state_hash_after
- committed_at: metadata only
```

Revisions are monotonic and contiguous within a room. Rejections and ephemeral presence do not consume revisions. Generated QomputeAI Mission Companion dialogue is an ephemeral/optional communication item, not a `RoomEvent` that affects state.

### Idempotency

The room stores one result for `(actor_seat_id, command_id)`. Repeating it returns the original accepted/rejected result. Reusing a command ID with different bytes returns `malformed`/`command_conflict` and never applies the second payload.

### Reconnect

```json
{
  "type": "resume",
  "room_protocol": 1,
  "last_revision": 120,
  "content_hash": "sha256:..."
}
```

The response is either a contiguous bounded event tail or:

```text
ReconnectSnapshot
- snapshot_revision
- current_revision
- rules_version
- content_hash
- state_hash
- bounded compressed state
- contiguous events after snapshot_revision
```

Clients reject gaps, overlap, wrong versions, hash mismatch, excessive decompression, or unknown event kinds and request a fresh compatible snapshot. They never synthesize missing events.

### Invite and seat capabilities

```text
InviteRecord
- invite_id
- token_hash/verifier
- kind: human | ai
- role_scope[]
- created_at
- expires_at
- max_uses
- uses
- revoked_at?

SeatRecord
- seat_id
- capability_hash/verifier
- kind: human | ai
- bounded display_name
- role_scope[]
- joined_at
- removed_at?
```

Raw capability tokens are random, opaque, domain-separated, returned only when issued/exchanged, and never stored in events, snapshots, logs, replays, Mission Companion observations, or R2.

### Team bounds

- WebSocket application envelope: 32 KiB
- Action parameters: 8 KiB
- Chat: 1 KiB UTF-8 and 10 lines
- Display name: 48 Unicode scalar values
- Proposal rationale or generated dialogue item: 2 KiB UTF-8
- Published events per batch: 128
- Uncompressed reconnect snapshot: 4 MiB
- Human seats: 4; QomputeAI Mission Companion seats: 1; connections: 8 per room
- Action intents: 10 per 10 seconds per seat, burst 5
- Chat/proposals: 5 per 10 seconds per seat, burst 3

Schemas also bound object nesting, arrays, identifier lengths, numeric ranges, queued outbound bytes, compression ratio/output, and decode/validation time.

## QomputeAI Mission Companion contracts

The versioned Mission Companion surface has four operations:

```text
observe(since_revision?, focus[]) ->
  role-filtered semantic projection + exact revision/versions

legal_actions(at_revision, decision_id) ->
  bounded stable action IDs + typed parameter schemas + visible forecasts

propose_action(at_revision, decision_id, action_id, parameters, rationale?) ->
  advisory proposal only; no mission mutation

act(command_id, expected_revision, decision_id, action_id, parameters) ->
  normal accepted/rejected command result
```

`observe` and `legal_actions` are read-only. `propose_action` is non-authoritative. `act` is consequential, requires explicit host-enabled Mission Companion scope, and enters the same command/validator/transaction path as a human action. Tool output excludes all capabilities, hidden random/event state, unrelated participant data, and local browser data or QiChat adapter data.

## Final replay artifact

A standard finalized team replay contains only:

```text
ReplayArtifact
- replay_schema
- rules_version
- content_version/hash
- seed/replay initialization
- ordered authoritative room events needed for simulation/debrief
- optional actor role/pseudonym mapping chosen by host
- outcome and integrity hash
- created_at/expires_at metadata
```

It excludes capabilities, IP/user-agent/request metadata, presence, chat, proposal rationales, Mission Companion observations/prompts/generated dialogue, and local settings. It is generated once after `ended`, stored under a server-generated immutable R2 key when the host opts in, and accessed through a separate opaque replay capability.

## Migration policy

- Save schema migrations are pure `vN -> vN+1` steps.
- Keep fixtures for every released version.
- Never reinterpret an old enum tag.
- Preserve unknown original import bytes after refusal.
- A migration may map retired content IDs only through an explicit compatibility table.
- If rules/content changes would alter an in-progress outcome materially, preserve the old content pack or require the player to finish on the compatible version.

## Validation reports

The content build emits machine-readable and human-readable reports:

- IDs and localization coverage
- Unit and bounds validation
- Event reachability by scenario
- Choice/outcome probability validation
- Fairness annotations
- Delayed-effect consumers
- Codex/source coverage
- Asset/alt-text coverage
- Maximum text lengths
- Content hash and source revision
