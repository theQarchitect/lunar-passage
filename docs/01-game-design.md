# Game design

## Player fantasy

The player is the person in the room who must decide whether the mission still has a safe path. They do not manually fly every second. They assemble evidence, protect reserves, listen to specialists, and make commitments under uncertainty.

The desired emotion is earned relief: a compromised mission returns safely because the player protected an option earlier.

## Session structure

| Segment | Target time | Decisions |
|---|---:|---:|
| Briefing and tutorial cue | 2–3 min | 1 |
| Mission planning | 6–9 min | 6–10 |
| Launch and translunar transit | 4–6 min | 3–5 |
| Lunar orbit and commit gate | 2–3 min | 2–3 |
| Guided descent | 3–5 min | 6 |
| Surface EVA | 7–10 min | 8–14 |
| Ascent, return, debrief | 4–6 min | 3–5 |

The game should present a consequential choice every 45–75 seconds. Routine time advances through concise mission-log beats and forecasts rather than waiting. Solo/offline play is the baseline and remains complete.

A persistent mission map connects these segments through stable operational waypoints: launch, parking orbit, translunar injection, a free-return checkpoint, lunar arrival and capture, landing commitment, descent, surface operations, ascent/rendezvous, Trans-Earth injection, entry, and recovery. Each boundary names the system gate and abort option that gives the movement consequence. The map is not a progress meter: it projects accepted mission state, authored SI telemetry, and the return options preserved by earlier decisions.

## Optional team session

Team play places two to four invited human operators in one private room. The room shares the same mission clock, state, legal actions, and causal debrief as solo play. Suggested roles are Flight Director, Systems, Navigation/Landing, and Surface/EVA; one person may cover several roles.

The host chooses host-commit, delegated-role, or turn-owner authority. Proposals, readiness, votes, presence, chat, and optional QomputeAI Mission Companion dialogue are advisory. Only an accepted stable action ID at the current room revision advances the mission. Reading, discussion, reconnect, and network delay never consume mission resources.

The optional QomputeAI Mission Companion occupies a visible, separately scoped seat. It may observe structured state, request legal actions, and propose. Direct action is off by default and uses the same legal-action and validator path as humans. See [Team play](11-team-play.md) and the [QomputeAI Mission Companion protocol](14-qomputeai-mission-companion-protocol.md).

## Core loop

1. **Review:** objective, hazards, unresolved evidence, launch conditions.
2. **Plan:** mission profile, trajectory, site, crew, cargo, tests, thresholds.
3. **Commit:** spend budget, schedule, workforce, and mass.
4. **Advance:** simulate one mission interval with seeded uncertainty.
5. **Resolve:** choose a procedure, repair, abort, or revised objective.
6. **Debrief:** inspect the cause chain and carry a new understanding into replay.

## Planning flow

### Mission profile

- **Conservative:** strongest reserves and abort coverage, shortest surface plan.
- **Balanced:** moderate reserves with two primary science objectives.
- **Ambitious:** larger science package and longer EVA, tighter margins.

Profiles are editable presets. They teach reasonable starting points without hiding trade-offs.

### Trajectory

| Choice | Advantage | Cost | Primary event hooks |
|---|---|---|---|
| Free-return biased | Strong passive return option | Less flexible arrival and site timing | Navigation, lighting |
| Fast transit | Less consumable use and radiation time | Higher propellant demand | Burn margin, thermal load |
| Efficient transit | Preserves propellant | Longer exposure and tighter calendar | Life support, radiation |

No orbital calculation is required from the player. The interface shows ranges and the options each path preserves.

### Landing sites

The release uses fictional sites derived from south-pole environmental patterns:

| Site | Lighting | Terrain | Communications | Science | Play style |
|---|---|---|---|---|---|
| Beacon Ridge | Stable for the mission window | Moderate slopes | Strong relay view | Medium | Beginner-safe |
| Nobile Shelf | Intermittent long shadows | Rough approaches | Variable | High volatiles interest | Power planning |
| Shackleton Reach | Strong ridge lighting, difficult access | Steep local hazards | Strong at ridge, weak in bowl | High | EVA route planning |

Each site includes a topographic card, illumination timeline, text summary, and uncertainty rating.

### Crew

Four fictional crew members each have:

- Role: commander/pilot, systems, EVA lead, science/medical
- Two competencies
- One workload or communication trait
- Current fatigue and radiation state
- A voiced recommendation during relevant decisions

Crew traits add options rather than flat percentage bonuses. Example: a systems specialist may identify a safe degraded operating mode; an EVA specialist may detect that a route estimate omitted return slope.

### Cargo manifest

Launch choices:

1. Water reserve
2. Oxygen reserve
3. Carbon-dioxide scrubber reserve
4. Battery pallet
5. Radiation shelter liner
6. General repair kit
7. Seal and bearing kit
8. Suit consumables pack
9. Medical kit
10. Relay beacon
11. Geology instrument
12. Volatiles instrument

Every item has mass, volume class, acquisition cost, readiness state, and one or more event tags. No item is universally optimal. Site, trajectory, and mission profile change its value.

### Testing and training

The player receives a fixed preparation capacity and chooses among:

- Pressure-cycle test
- Thermal-vacuum test
- Full-duration life-support run
- Lander software-in-loop test
- Landing simulation block
- EVA emergency drill
- Relay end-to-end check
- Suit/lander interface fit check

A completed activity changes evidence from unverified to tested or raises a crew procedure state. It does not buy abstract safety.

### Contingency policy

Before departure, the player defines thresholds:

- Minimum descent reserve before abort
- Minimum EVA return margin
- Maximum acceptable crew radiation forecast
- Minimum energy reserve through the next darkness interval
- Sample jettison order
- Objective priority order

A threshold can be changed later, but doing so is an explicit risk acceptance recorded in the debrief.

## Mission phases

### Launch

Launch is not a reflex minigame. It validates whether schedule pressure produced unresolved launch risks, then uses a short cinematic and status sequence. The player may hold or launch if a late warning appears.

### Transit

Transit compresses several days into watches. The player manages trajectory corrections, thermal attitude, communications, exercise, sleep, and anomalies. Transit should feel controlled, not constantly failing.

### Lunar orbit

This is the final landing commit gate. New imagery and lighting forecasts may change site confidence. The player can land, switch to a secondary site, wait one orbit at consumable cost, or convert to orbital objectives.

### Surface

The lander becomes a small operational base. Energy, dust, suit readiness, crew fatigue, and communication geometry constrain EVA. The mission clock advances by tasks, not real time.

### Return

Return tests preserved margins and unresolved damage. It should not introduce a disconnected “final boss.” Events here must follow existing conditions, such as a degraded seal, low propellant, radiation exposure, or sample return mass.

## Event director

At each event opportunity:

1. Filter by phase, state, cooldown, and exclusivity.
2. Calculate weight from a documented base plus risk tags.
3. Reject candidates that violate fairness rules.
4. Select with deterministic seeded randomness.
5. Store candidate weights and selected event in the run log.
6. Apply immediate effects and schedule delayed consequences.

### Severity budget

The director maintains a rolling pressure state:

- `calm`: opportunity, information, or minor maintenance events
- `loaded`: one unresolved moderate hazard
- `critical`: one active severe hazard
- `recovering`: severe events blocked until the player reaches a stable choice

This is pacing state, not hidden difficulty manipulation. It does not change the probability inside a displayed choice.

## Difficulty

### Training

- Full causal factors and probability ranges
- Suggested choices and threshold warnings
- Rewind to the latest commitment
- No catastrophic crew outcome
- Automatic safe route suggestion

### Mission

- Probability ranges and major factors
- Checkpoint restart by phase
- Persistent consequences within the run
- Catastrophic outcome only after multiple explicit warnings

### Flight Director, post-release

- Incomplete QomputeAI Diagnostics information
- Persistent campaign outcomes
- Stricter reserve assumptions
- No rewind

Difficulty changes information and persistence before changing event frequency.

## Narrative and tone

- Use concise mission-control language during action.
- Let crew members speak as experts, not exposition machines.
- Avoid jokes about injury, death, bodily functions, or mission failure.
- Use restrained humor in routine crew interactions and equipment quirks.
- Explain technical terms on first use and add them to the codex.
- Never imply that bravery substitutes for engineering evidence.

## Debrief

The debrief shows a horizontal cause chain:

`Planning choice → latent condition → trigger → response → resource effect → objective effect → outcome`

For each link, show:

- What the player knew at the time
- What remained uncertain
- Which random draw occurred
- What mitigation worked or was unavailable
- What could be changed on replay
- Which participant seat committed each team action, with Mission Companion seats visibly labeled as QomputeAI
- The related codex concept

The player can export a compact run code containing version, seed, profile, and outcome, but no personal information.

## Replayability

Variation comes from objective combinations, sites, crew competency arrangements, hardware evidence, seed, late forecasts, and optional science. The game avoids shuffling the same event order as its only variation.

Do not use one aggregate score. A debrief radar or bar profile permits conservative, scientific, efficient, and infrastructure-focused successes.

## Anti-patterns

Do not ship:

- Random failures disconnected from planning state
- A cargo screen with one mathematically dominant loadout
- Twitch skill that can erase twenty minutes of planning
- Hidden “correct” choices that require memorizing event scripts
- Meters that fall continuously while the player reads
- Crew personalities reduced to expendable stat bonuses
- Dense cockpit decoration that obscures the five active values
- A catastrophic outcome presented as a punchline
