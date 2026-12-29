# Mission route, waypoints, and real-space telemetry

**Contract version:** 1  
**Authored route:** `route.southward_01`  
**Data:** [`data/mission-route.v1.json`](../data/mission-route.v1.json)  
**Browser projection:** [`web/mission-map.mjs`](../web/mission-map.mjs)

## Purpose

The mission map makes travel between game levels operationally meaningful. It shows where the fictional crew is in the passage from Earth launch through crew recovery, what physical scale and elapsed-time band applies, which systems are active, which gate blocks the next boundary, and which abort option remains. It is a mission-state projection and navigation aid, not a decorative progress bar.

The route is an authored maneuver-package abstraction. Lunar Passage does not implement a six-degree-of-freedom orbital solver and does not claim to reproduce a current NASA mission plan. Blood remains the sole authority for mission state, resources, legal actions, waypoint transitions, and transition events. JavaScript validates and renders a supplied projection. Animation never advances mission time, consumes propellant, changes a gate, or creates an accepted transition.

## Authored scenario versus measured data

Every route file, snapshot, and map view must state all of the following:

- The route is fictional authored scenario data for Aster, Wayfarer, Peregrine, Horizon suits, and Lumen relay.
- It is not live, measured, predicted, or official NASA mission telemetry.
- SI ranges describe a broad game scenario envelope, not real vehicle flight rules.
- Public facts are limited to cited scale context. They do not convert the fictional route into an official trajectory.
- One-way signal-delay ranges are ideal vacuum propagation ranges derived from authored distance and the exact SI speed of light. They omit relay, network, processing, scheduling, and geometry overhead.

The browser uses `data-telemetry-kind="authored-scenario"` and visible copy to preserve this distinction. A future authoritative Blood projection still uses `live_measurement: false`; “authoritative” means authoritative for the game session, not measured from a spacecraft.

## Physical and public context

The route uses only two public constants as direct context:

| Context | Value used | Source | Applicability |
|---|---:|---|---|
| Mean Earth–Moon distance | 384,400,000 m | [NASA Moon Facts](https://science.nasa.gov/moon/facts/), undated, accessed 2026-12-27 | Mean scale only. Actual distance varies and does not define the authored path. |
| Approximate lunar radius | 1,740,000 m | [NASA Moon Facts](https://science.nasa.gov/moon/facts/), undated, accessed 2026-12-27 | Visual and altitude scale only. |
| Speed of light in vacuum | 299,792,458 m/s exactly | [BIPM SI Brochure, 9th edition](https://www.bipm.org/en/publications/si-brochure), 2019, accessed 2026-12-27 | Used to derive ideal one-way delay from authored distance. |

NASA's [Artemis II map](https://www.nasa.gov/missions/artemis/artemis-ii-map/), published 2023-02-28, gives public program context for a crewed deep-space test around the Moon. It is not the source of this landing route, timings, burns, or telemetry. The dated Artemis architecture references in [Research and primary sources](09-research-and-sources.md) provide product-era context only.

The parking orbit, maneuver velocities, lunar sphere-of-influence boundary, insertion orbit, landing corridor, surface stay, entry interface, and recovery ranges are authored scenario values. None is labeled as measured Orion, SLS, lander, or NASA telemetry.

## Route and level boundaries

The nominal route is contiguous. Each accepted transition moves to the next stable waypoint. An abort may end or branch the mission through a separately modeled outcome, but it may not fabricate a skip on the nominal graph.

| Sequence | Stable waypoint ID | Player-facing waypoint | Phase | Level | Boundary meaning |
|---:|---|---|---|---|---|
| 0 | `waypoint.earth_launch` | Earth surface / launch | `launch` | Earth departure | Launch commitment and ascent start |
| 1 | `waypoint.parking_orbit` | Earth parking orbit | `launch` | Earth departure | Orbital checkout before leaving Earth |
| 2 | `waypoint.translunar_injection` | Translunar injection | `transit` | Translunar coast | Irreversible Earth-departure commitment |
| 3 | `waypoint.free_return_checkpoint` | Free-return coast checkpoint | `transit` | Translunar coast | Navigation and return-option review |
| 4 | `waypoint.lunar_sphere_of_influence` | Lunar sphere-of-influence boundary | `transit` | Lunar arrival | Authored reference-frame handoff |
| 5 | `waypoint.lunar_orbit_insertion` | Lunar orbit insertion | `lunar_orbit` | Lunar arrival | Capture and lander checkout |
| 6 | `waypoint.landing_commit` | Landing commit | `lunar_orbit` | Landing passage | Last reversible landing-objective gate |
| 7 | `waypoint.powered_descent` | Powered descent | `descent` | Landing passage | Beat-dependent divert, hover, abort, and touchdown state |
| 8 | `waypoint.surface_operations` | Surface operations | `surface` | Surface operations | EVA, dust, energy, and departure readiness |
| 9 | `waypoint.ascent_rendezvous` | Ascent and rendezvous | `ascent` | Lunar departure | Crew and samples return to Wayfarer |
| 10 | `waypoint.trans_earth_injection` | Trans-Earth injection | `return` | Earth return | Lunar-departure and entry-corridor commitment |
| 11 | `waypoint.entry_interface` | Earth entry interface | `return` | Earth return | Authored atmospheric-entry boundary |
| 12 | `waypoint.recovery` | Crew recovery | `ended` | Recovery | Terminal state and causal debrief handoff |

The map may compress distance visually. It must always say that spacing is schematic and not to scale, then expose numeric SI ranges in the waypoint table and detail panel.

## Waypoint contract

Every waypoint record contains:

- `id`, immutable and never reused for another meaning
- `sequence`, contiguous from zero
- `phase_id` and `level_id`
- `map_position`, a schematic position in parts per million of the view
- `position.reference_frame` and a plain-language `semantics` statement
- `distance_from_launch_range_m` and `altitude_range_m`
- `telemetry`, including elapsed seconds, velocity in m/s, ideal one-way signal delay in seconds, attitude state, maneuver state, uncertainty, and applicability
- `entry_criteria` and `exit_criteria`, each with stable IDs
- `active_system_ids` and `primary_system_ids`
- `system_gates`, each with stable gate ID, system ID, required state, and summary
- `abort_options`, each with stable ID, label, and disposition
- `event_hooks`, stable IDs available to authored event selection

A waypoint is not a location name alone. It describes a stable mission condition that can be replayed, validated, projected accessibly, and used to explain why the next transition is or is not legal.

## System gates

The route names one primary transition gate at every waypoint:

| Waypoint | Required gate | Meaning |
|---|---|---|
| Earth launch | `gate.launch_commit` | Plan, readiness, crew, and abort coverage accepted |
| Parking orbit | `gate.orbit_checkout` | Power, pressure, navigation, communications, and thermal checkout |
| Translunar injection | `gate.tli_solution` | Burn and free-return-biased corridor accepted |
| Free-return checkpoint | `gate.free_return_confidence` | Navigation residuals and correction reserve support a safe disposition |
| Lunar sphere of influence | `gate.lunar_capture_reserve` | Capture and protected correction reserve available |
| Lunar orbit insertion | `gate.lunar_orbit_stable` | Stable orbit, lander checkout, and return-vehicle continuity |
| Landing commit | `gate.landing_commit` | Descent, site, crew, ascent, and return continuity explicitly accepted |
| Powered descent | `gate.descent_abort_reserve` | Beat-specific legal maneuver and abort state |
| Surface operations | `gate.surface_departure` | Crew ingress, stowage, ascent, rendezvous, and return mass ready |
| Ascent/rendezvous | `gate.rendezvous_solution` | Phasing, reserve, docking, and transfer legal |
| Trans-Earth injection | `gate.tei_entry_corridor` | Correctable Earth-entry corridor and reserve |
| Entry interface | `gate.entry_commit` | Navigation, thermal protection, cabin, and recovery forecast accepted |
| Recovery | `gate.recovery_terminal` | Terminal mission state; no progression command |

The data file states gate requirements. Blood decides whether those requirements are satisfied. The map can display a satisfied gate only when the supplied transition event lists that gate ID.

## Abort semantics

Abort options protect a crew-return path or reduce exposure. They do not work as backward map controls.

- Launch escape and Earth-orbit return end translunar objectives.
- Early return and free-return flyby preserve an Earth-return path where the authoritative state permits it.
- Lunar flyby and orbital-objective conversion avoid landing exposure.
- Landing hold and powered-descent abort are available only while the authoritative state exposes them.
- Ending surface operations early protects ascent and rendezvous reserve.
- Rendezvous safe hold and delayed Trans-Earth injection consume resources only through accepted Blood actions, never through visual waiting.
- Entry contingency procedures are not a reversal of atmospheric entry.
- Recovery is terminal.

A future abort branch may add branch waypoints in a new content version. It must not reuse an existing ID or silently reinterpret a released replay.

## Authoritative snapshot contract

A mission-map snapshot is a bounded semantic projection:

```json
{
  "contract_version": 1,
  "route_id": "route.southward_01",
  "route_schema_version": 1,
  "route_content_version": "2026.12-waypoints.1",
  "revision": 41,
  "current_waypoint_id": "waypoint.lunar_orbit_insertion",
  "visited_waypoint_ids": [
    "waypoint.earth_launch",
    "waypoint.parking_orbit",
    "waypoint.translunar_injection",
    "waypoint.free_return_checkpoint",
    "waypoint.lunar_sphere_of_influence"
  ],
  "motion_permitted": true,
  "telemetry": {
    "snapshot_id": "telemetry.session.r41",
    "waypoint_id": "waypoint.lunar_orbit_insertion",
    "revision": 41,
    "source_kind": "authoritative_simulation_projection",
    "live_measurement": false,
    "elapsed_time_s": 302400,
    "distance_from_launch_m": 384400000,
    "altitude_m": 100000,
    "velocity_m_s": 1650,
    "one_way_signal_delay_s": 1.282,
    "attitude_state": "attitude.orbit_insertion",
    "maneuver_state": "maneuver.lunar_orbit_insertion",
    "uncertainty": "authored_bounded",
    "applicability": "Scenario orbit and timing; not a current Artemis landing profile."
  }
}
```

Rules:

- Version, route, and content identifiers must match before projection.
- `revision` is a non-negative safe integer in JavaScript and a `u64` in Blood/room contracts.
- `current_waypoint_id` must exist.
- `visited_waypoint_ids` must be the exact contiguous prefix before the current waypoint. No duplicate, missing, reordered, or future IDs are accepted.
- Numeric telemetry must be finite and inside the authored applicability range for that waypoint.
- Attitude and maneuver IDs must match the waypoint contract.
- `live_measurement` must be `false` for this product.
- A snapshot is copied and frozen by the browser projection. The browser never writes into the adapter's state.

A reconnect may provide a validated later snapshot without replaying visual movement. It must still include the full contiguous visited prefix and pass normal version and bounds checks.

## Transition event contract

Animation is eligible only after a valid transition event accompanies the next snapshot:

```json
{
  "type": "mission_waypoint_transition",
  "contract_version": 1,
  "route_id": "route.southward_01",
  "transition_id": "transition.lunar_soi_to_loi",
  "from_waypoint_id": "waypoint.lunar_sphere_of_influence",
  "to_waypoint_id": "waypoint.lunar_orbit_insertion",
  "expected_revision": 40,
  "revision": 41,
  "satisfied_gate_ids": ["gate.lunar_capture_reserve"],
  "telemetry_snapshot_id": "telemetry.session.r41"
}
```

Validation requires:

1. `expected_revision` equals the currently projected revision.
2. `revision` equals `expected_revision + 1` and the next snapshot revision.
3. `from_waypoint_id` equals the old current waypoint.
4. `to_waypoint_id` equals the new current waypoint.
5. The exact transition ID and endpoints exist in the authored graph.
6. Every required gate ID appears in `satisfied_gate_ids`.
7. The telemetry snapshot ID matches the next snapshot.

A stale, skipped, reversed, unknown, or under-gated event is rejected without changing the projected state. A rejected event never starts an animation.

## Replay and save behavior

Waypoint transitions join the ordered accepted event history. A replay interpreter derives the same current waypoint, visited prefix, gate evidence, telemetry snapshot, and state hash for the same rules version, content hash, seed, and accepted action sequence.

The released save/replay shape must preserve:

- route ID, route schema, and route content version
- current stable waypoint ID
- accepted waypoint transition events with exact revisions
- telemetry values needed by the debrief, or deterministic inputs sufficient to reproduce them
- state hash after each accepted transition
- explicit compatibility mapping if a future route retires an ID

Visual animation frames, interpolation progress, parallax offsets, selected table row, and map focus never enter the save, state hash, room event log, or deterministic replay.

## Browser adapter boundary

`MissionMapView` accepts an adapter with:

```text
kind: design_preview | authoritative_projection
getSnapshot() -> copied mission-map snapshot
subscribe(listener) -> unsubscribe
```

The view has no `advance`, `act`, `commit`, or resource API. It only subscribes.

The prototype uses `createDesignPreviewAdapter` because Blood ABI v2 projects the compact gameplay round but does not expose waypoint snapshots. The adapter is visibly labeled **Design preview**, emits `authoritative: false`, and has no connection to the Blood command log, QomputeAI Mission Companion tools, room service, saves, or mission resources. Its Advance design preview button demonstrates route states only. It must not be relabeled as a mission command.

A production adapter must translate a Blood-owned waypoint projection or validated room snapshot without deriving progression from browser phase labels. Adding waypoint state requires another versioned export group and conformance tests; ABI v2 intentionally leaves the route design-preview boundary unchanged.

## Map interaction

The browser map provides all of these views from the same validated route and snapshot:

- Schematic SVG route with current, visited, and planned states
- Current marker and level/waypoint data attributes for later styling
- Text notice separating scenario telemetry from live data
- Current or inspected waypoint detail
- SI telemetry definition list
- System gate and abort lists
- Full waypoint table with level, phase, status, elapsed range, altitude, velocity, gate, and abort
- Keyboard-operable Inspect buttons for every waypoint
- Describe current waypoint action and polite status announcements
- Skip visual motion action

Inspecting a waypoint changes only the detail panel. It cannot change the current waypoint. The Return to current waypoint action resets inspection only.

## Movement transition

A valid adjacent transition has one of three visual plans:

- `cinematic`: 1.5–2.2 second marker travel with a shallow arc and restrained parallax
- `crossfade`: at most 120 ms opacity change when reduced motion is requested
- `instant`: no animation when motion is not permitted, the event is absent, or the view is applying a reconnect snapshot

The text, current status, and telemetry update immediately to the accepted revision. Cinematic motion is a projection of the already accepted transition. The player never waits for it to gain or lose a resource. Skip visual motion finishes the visual effect without issuing a command.

`prefers-reduced-motion: reduce` selects crossfade automatically. The product's instant-motion setting will force `instant` when implemented. Hidden tabs, low frame rate, skipped frames, animation cancellation, and missing Web Animations support all leave the same current waypoint and revision.

## Accessibility projection

The map satisfies the general accessibility contract as follows:

- SVG has a title and description, while the table contains the complete route.
- Current, visited, and planned use text, table state, node fill/stroke, and `aria-current`; color is not the only cue.
- Every control has a minimum 44 by 44 CSS pixel target.
- Waypoint inspection is button-based. There is no drag, hover-only content, timing requirement, or pointer-precision action.
- The detail heading can receive programmatic focus after Describe current waypoint.
- A polite live region announces revision, current waypoint, and motion mode.
- The table remains available under reduced motion, forced colors, 200% zoom, and SVG failure.
- The full route works offline from local JSON and JavaScript files. There is no runtime CDN, map API, analytics request, or remote telemetry request.

A future Blood accessibility projection must carry the same stable waypoint ID, revision, telemetry labels/values, gate summaries, abort summaries, and state labels as the visual map.

## Security and authority

Route JSON is first-party build content, but the runtime still validates it as data. Snapshots and room events are untrusted until they pass closed version, ID, bounds, revision, and graph checks.

The map must never:

- infer a transition from animation completion, elapsed wall time, phase text, or selected row
- issue a Blood action or room command
- accept unknown waypoint IDs or transition IDs
- silently rebase a stale event
- render player/model HTML
- include room, host, invite, seat, replay, or QomputeAI Mission Companion capabilities
- fetch NASA, QiChat, qimed, qichat, or any external service at runtime
- put visual state in an authoritative hash

The QomputeAI Mission Companion remains on its existing observe/legal-actions/propose/act boundary. Map telemetry may enter a future bounded semantic observation only after Blood projects it and the Mission Companion protocol version explicitly adds it. Model prose cannot create or satisfy a gate.

## Test requirements

Automated tests must cover:

- JSON parse, route schema version, source label, non-live notice, and SI units
- Numeric range order and bounds for every waypoint
- Unique route, level, waypoint, transition, and gate IDs
- Valid level references, waypoint references, and gate references
- One contiguous nominal edge between each adjacent waypoint
- No nominal skip, reverse edge, duplicate outgoing edge, or cycle
- Reachability from `waypoint.earth_launch` to `waypoint.recovery`
- Snapshot route/content compatibility and telemetry bounds
- Exact expected-revision transition events
- Rejection of stale, skipped, reversed, unknown, or under-gated events
- Current/visited/planned projection at known revisions
- Reduced-motion crossfade, full cinematic motion, and motion-withheld instant behavior
- No mutation of route input, adapter snapshot, Blood state, room state, or resource state
- Accessible table, status labels, live region, and 44 px controls
- Prototype preservation of the QomputeAI Mission Companion handoff
- Offline local loading and absence of external runtime dependencies

Run the focused suite with:

```sh
node --test --test-reporter=spec web/test/mission-map.test.mjs
```

The existing Blood, Wasm ABI, QomputeAI Mission Companion, Worker, branding/hash, local-link, and HTML checks remain required because the map must not weaken those boundaries.
