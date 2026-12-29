# Simulation model

## Modeling principles

- Preserve relationships that create decisions: conservation, reserves, thresholds, degradation, and causal propagation.
- Simplify calculations the player cannot meaningfully influence.
- Separate sourced reference constants from fictional balance constants.
- Use SI units internally and fixed-point integers for authoritative calculations.
- Advance only on player action or explicit simulation ticks. Reading never consumes resources.
- Make every state transition replayable from seed and input log.

## Time

Authoritative time uses integer mission seconds. Strategic phases advance in chunks:

- Transit watch: 6 hours
- Orbit opportunity: one orbit segment selected by scenario data
- Surface task: 5–30 minutes
- EVA turn: 5 minutes
- Landing beat: variable simulated seconds, one player decision

Animation time is visual only and cannot change mission outcomes.

## Mission waypoints

The authoritative session carries one stable route ID, route content version, current waypoint ID, and contiguous visited-waypoint prefix. A waypoint transition is a revisioned event with exact `expected_revision`, adjacent `from`/`to` IDs, satisfied system-gate IDs, and a telemetry snapshot reference. Blood rejects unknown IDs, stale revisions, missing gates, reverse movement, and nominal skips. Reconnect may project a later validated snapshot without replaying travel animation.

Waypoint telemetry uses SI units and bounded authored ranges. It is scenario state, not live NASA measurement. JavaScript may render and interpolate an already accepted transition, but elapsed animation time and animation completion never advance resources or emit a transition. See [Mission route, waypoints, and real-space telemetry](21-mission-route-waypoints-and-telemetry.md).

## Implemented compact gameplay round

The launchable engine slice uses the eight-entry ABI log without compressing decisions:

1. Select mission profile, pressure evidence, and cargo, then commit.
2. Advance to the first anomaly. The named `events` stream and the committed evidence/cargo plan determine whether cabin-seal or navigation risk appears first.
3. Resolve that anomaly, preserving the selected response, random outcome where applicable, and exact resource effects in the action record.
4. Advance to the remaining anomaly and resolve it.
5. End automatically after the second resolution with `complete_success`, `qualified_success`, or `safe_partial`. A safe abort may end the mission from any transit decision.

The two anomalies cannot repeat within the short round. Pressure evidence and seal-kit cargo change both first-event eligibility weight and clean/inspect severity. Profile and cargo set initial reserves/science. Response choices spend gas, propellant, hardware, science, or the surface objective. Every seed retains the always-visible isolation or abort route to a safe-partial ending. Resource subtraction floors at zero, addition is capacity-bounded, and event and outcome draws remain on separate named deterministic streams.

The terminal debrief stores the committed plan, final resources, objective disposition, both anomaly IDs and outcome codes, ending class, and one compact primary cause. JavaScript receives these values only through ABI v2 projections and does not classify the outcome.

## Numeric representation

Recommended fixed-point types:

| Quantity | Storage | Resolution |
|---|---|---:|
| Mass | `u64` grams | 1 g |
| Time | `u64` seconds | 1 s |
| Energy | `u64` watt-seconds | 1 J |
| Power | `u64` milliwatts | 1 mW |
| Gas/water rates | `u64` milligrams per second | 1 mg/s |
| Dose | `u64` microsieverts | 1 µSv |
| Probability/condition | `u32` parts per million | 1 ppm |
| Position | `i64` centimeters | 1 cm |
| Angles | `i32` millidegrees | 0.001° |

Use checked arithmetic. Validate before narrowing because Blood integer conversions wrap when a value does not fit.

## Mission state

The top-level state is a discriminated phase enum. Each phase owns only valid state for that phase.

```text
Mission
├── briefing
├── planning
├── launch
├── transit
├── lunar_orbit
├── descent
├── surface
├── ascent
├── return
└── ended
```

Do not model mutually exclusive phases with booleans. Transition functions validate preconditions and return typed recoverable failures for invalid player actions. Invariant violations trap in tests and are unreachable in release content.

## Mass model

### Planning equation

```text
loaded_mass = fixed_vehicle_payload
            + crew_equipment
            + consumables
            + spares
            + science
            + contingency

manifest_margin = payload_limit - loaded_mass
```

The release does not compute a real launch vehicle trajectory from public performance. Scenario data supplies a fictional payload allocation consistent with the intended trade-off scale.

### Return mass

Samples, failed components, and retained equipment compete for a small return allowance. If return mass exceeds capacity, the player must discard items before departure. Life-critical gear cannot be discarded while still required.

### Volume classes

Mass alone is insufficient. Cargo has a volume class (`small`, `rack`, `pallet`) and mounting compatibility. The MVP uses slots rather than continuous volume.

## Propellant

Propellant is tracked by vehicle and maneuver reserve. The game uses maneuver packages rather than a full orbital solver.

```text
actual_burn = nominal_burn
            × guidance_factor
            × vehicle_condition_factor
            + correction_cost
```

Factors are fixed-point and bounded. Choices affect nominal cost and uncertainty range. Hover during descent consumes propellant every beat; divert and abort have visible estimated ranges.

Reserve is displayed as both mass and “protected maneuvers remaining,” such as descent abort, ascent rendezvous correction, or return correction.

## Electrical power

For each interval:

```text
generated = irradiance × array_effective_area × efficiency × interval
consumed  = base_load + active_system_load + thermal_load + task_load
battery'  = clamp(battery + generated - consumed, 0, capacity)
```

The scenario precomputes site illumination and shadow intervals. Dust, array angle, damage, and low Sun angle modify effective generation. Batteries have usable capacity and a protected emergency floor.

Loss of all power is not an instant generic death. The simulation follows a load-shed order:

1. Science and comfort loads
2. Charging and noncritical QomputeAI FlightCore workloads
3. Communications duty cycle
4. Thermal control degradation
5. Life support emergency mode

The player can alter this order within safe bounds.

## Life support

The detailed ledger tracks oxygen, water, food, carbon-dioxide removal, waste capacity, cabin leakage, and processor condition. The primary UI converts the ledger into a forecasted time-to-limit.

### Baseline planning rates

The sourced planning layer starts with public conceptual values, then scenario balance may adjust vehicle capacity. Reference rates include approximately:

- Surface metabolic oxygen: 0.84 kg per person-day
- Surface water before recycling: about 3.20 kg per person-day across drinking, rehydration, hygiene, and flush uses
- Carbon-dioxide output: 1.08 kg per person-day for the cited reference person
- Ordinary packaged food: 2.39 kg delivered per person-day
- EVA-day packaged food: 2.94 kg delivered per person-day

These are planning references, not claims about a specific flight configuration. See [research and sources](09-research-and-sources.md).

### Interval update

```text
oxygen' = oxygen
        - metabolic_rate(crew, activity) × interval
        - leak_rate(module_condition) × interval
        - procedure_losses

water' = water
       - demand(crew, activity) × interval
       + recovered_water(processor, waste_input)
       - contamination_losses

scrubber_capacity' = scrubber_capacity
                   - co2_output(crew, activity) × interval
```

All rates are explicit in scenario data. Recycling efficiency is never assumed to equal ISS performance unless that equipment is actually present in fiction.

### Forecast margin

```text
life_support_margin = min(
    oxygen_time_to_limit,
    water_time_to_limit,
    scrubber_time_to_limit,
    food_time_to_limit,
    waste_time_to_limit
)
```

The main meter shows the minimum and names the limiting subsystem.

## Cabin and airlock

Cabin zones have pressure, gas inventory, leak rate, door state, contamination, and isolation state.

Safety invariants:

- Inner and outer airlock doors are never open simultaneously.
- A door cannot open against an unsafe pressure differential without an explicit emergency action.
- Depressurization has a known destination or modeled vent loss.
- Repressurization cannot create gas.
- Isolation cannot increase total gas inventory.

A failed seal raises leakage rather than applying a generic oxygen percentage penalty. The UI may summarize the forecast impact as “20% of oxygen reserve now at risk before planned departure.”

## Radiation

Dose accumulates by environment, shielding, activity, and event:

```text
dose' = dose
      + background_rate(environment) × shielding_factor × interval
      + eva_increment
      + solar_event_dose(exposure, shelter, warning_time)
```

The game distinguishes chronic background exposure from episodic solar particle events. A warning starts a timed operational sequence measured in mission decisions, not player reaction speed. Shelter location, crew transit time, and protected volume determine exposure.

Public standards provide context, including a career effective-dose limit below 600 mSv and a 250 mSv design-reference solar-particle-event value in the cited standard. These values belong in the codex and validation layer, not as simplistic health bars.

## Dust

Track contamination separately:

- Suit fabric and joints
- Bearings and seals
- Cabin airborne dust
- Radiators
- Optics and solar arrays
- Tools and sample containers

Each EVA deposits dust based on terrain, activity, fall events, and cleaning procedure. Cleaning consumes crew time, wipes, filters, and sometimes gas. Effects compound:

```text
seal_leak_risk     += seal_dust × wear_factor
mobility_cost      += joint_dust × movement_factor
radiator_efficiency = base - radiator_dust_penalty
solar_efficiency    = base - panel_dust_penalty
cabin_filter_load  += introduced_dust - captured_dust
```

Dust never functions as one generic debuff.

## Crew condition

Each crew member tracks:

- Fatigue
- Acute workload
- Motion sickness state
- Injury state
- Radiation dose
- Sleep debt
- Confidence/coordination flag for specific procedures

Crew condition affects available options and uncertainty ranges, not arbitrary “morale damage.” Rest has schedule and resource cost. A fatigued crew may still perform a critical procedure but with a wider outcome band and a recommendation to abort optional work.

## Hardware

Every critical component has:

- State: `nominal`, `degraded`, `isolated`, `failed`, `repaired`
- Evidence: `unverified`, `tested`, `flight_proven`
- Wear
- Environment exposure
- Redundancy group
- Repair procedure and required spare/tool
- Failure tags

Failure probability is content-driven and bounded:

```text
weight = base_weight
       × evidence_modifier
       × wear_modifier
       × environment_modifier
       × prior_damage_modifier
```

The player sees qualitative and ranged quantitative explanations. The event director selects events by relative weights; it does not roll every component independently each tick.

## EVA suit model

Per suit:

- Oxygen inventory
- Carbon-dioxide removal capacity
- Cooling water
- Battery energy
- Pressure integrity
- Communications
- Mobility condition
- Dust contamination
- Emergency reserve

Suit margin is the minimum forecast among these systems plus route return time. The planner rejects a route that cannot return under nominal assumptions unless the player explicitly enters an emergency-risk scenario in a nonstandard mode.

## Science

Science tasks have value dimensions rather than one score:

- Geology
- Volatiles
- Environmental monitoring
- Engineering demonstration
- Infrastructure

Samples consume mass and contamination-control capacity. Instrument deployment consumes time and power but may produce value after crew departure. The return plan can prioritize unique samples, replaceable samples, or failed hardware for analysis.

## Communications

Communications state affects:

- Availability of ground diagnosis options
- Navigation confidence
- Science data return
- Crew workload
- Event choice information

A blackout removes ground recommendations but never removes controls the crew should physically possess. Relay deployment can improve a site but costs cargo mass and EVA time.

## Economics and schedule

Use fictional **program credits** and **work packages** for gameplay. Public dollar figures are codex context only.

```text
remaining_credits' = remaining_credits - acquisition - test - schedule_recovery
launch_readiness   = completed_required_work / required_work
calendar'          = calendar + work_duration + delays
```

Missing a window changes illumination, site availability, and carrying cost. It does not simply subtract points.

## Determinism

Authoritative state depends only on:

- Save schema version
- Simulation rules version
- Content pack hash
- Initial seed
- Ordered accepted actions/events with stable IDs

In solo mode, the local Blood runtime orders accepted actions. In team mode, one room Durable Object serializes candidate intents, but the same deterministic validator and transition logic decide legality and effects. Actor kind, display name, wall-clock arrival timestamp, WebSocket reconnect, chat, proposals, QomputeAI Mission Companion dialogue, and frame cadence cannot affect simulation outcomes. Every consequential intent cites the exact current revision; stale intents are rejected rather than automatically rebased.

The random generator exposes named streams for event selection, event outcome, cosmetic variation, and test generation. Cosmetic draws cannot perturb simulation streams.

## Simulation boundaries

The release intentionally simplifies:

- Orbital mechanics into authored maneuver packages
- Fluid/gas mixing into zone inventories
- Human physiology into operational limits
- Component reliability into event weights and state transitions
- Terrain into authored grids with slope/hazard classes
- Space weather into forecast/event scenarios

It must preserve:

- Conservation of mass/energy within modeled transfers
- Reserve and abort requirements
- Time and resource costs
- Causal links from preparation to failure response
- Site-specific lighting, terrain, and communications
- The need to turn back before EVA margin expires
