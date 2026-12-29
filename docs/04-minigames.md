# Minigames and interactive danger scenes

## Shared rules

Minigames are short decision systems inside the same simulation. They do not use a separate score or hidden physics. Their output is a normal mission-state transition.

Required properties:

- Turn-based by default
- No mandatory timer
- Keyboard, touch, and assistive-technology operation
- Text description of every authoritative value
- Graduated outcomes
- Preparation and crew state materially affect available choices
- Failure cannot erase the campaign because of pointer precision
- Team discussion, reconnect, or latency cannot advance a turn or consume resources
- The current decision, turn owner/authority, room revision, and committed actor remain visible in team play
- A team or QomputeAI Mission Companion proposal never becomes an action until an authorized intent passes the same minigame validator

## Guided descent

### Purpose

The landing scene turns terrain, fuel, uncertainty, and abort policy into six legible decisions. It is not a lunar-lander arcade clone.

### Display

- Main 2D side/oblique view of lander, terrain, target ellipse, and projected path
- QomputeAI Guidance instrument strip: altitude, vertical speed, horizontal drift, propellant, guidance confidence
- Terrain inset with target quality and hazards
- Crew/ground recommendation
- Three or four actions per beat
- Abort action always visible while physically available

### Decision beats

1. **Target confirm**  
   Keep primary target, shift within ellipse, or choose alternate.

2. **Braking profile**  
   Efficient, balanced, or conservative braking. Changes reserve and later maneuver authority.

3. **Hazard update**  
   Continue, divert, or request another scan at time/fuel cost.

4. **Approach control**  
   Correct drift, prioritize vertical speed, or preserve propellant.

5. **Dust phase**  
   Trust current estimate, reduce descent rate, or move to a clearer patch.

6. **Commit**  
   Touch down, make one final correction, or abort.

### State

```text
DescentState
- altitude_cm
- vertical_speed_cms
- horizontal_speed_cms
- propellant_g
- guidance_confidence_ppm
- target_quality_ppm
- hazard_class
- leg_load_forecast
- abort_available
- beat
```

### Outcome classes

- Precision landing
- Safe landing in target region
- Safe landing outside target region
- Hard landing with inspectable damage
- Descent abort
- Vehicle loss only after an extreme, warned state

Landing position changes EVA distance, relay coverage, lighting, and science. It is not merely a score multiplier.

### Assistance

- Recommended action explanation
- Predicted range overlay
- Automatic stabilization of nonstrategic axes
- Slow/instant animation choice
- Text list equivalent to clicking terrain

An optional continuous-control variant may come later but cannot provide uniquely better campaign outcomes.

## Surface EVA route game

### Purpose

The EVA scene makes “turn back while you still have margin” the central skill.

### QomputeAI SurfaceNav map

A small authored grid or nav graph contains:

- Slope class
- Surface roughness
- Lighting and shadow timing
- Communications quality
- Dust/activity modifier
- Science or infrastructure nodes
- Shelter and return paths

The visual map and text route list are equivalent interfaces.

### Planning

Before depressurization:

1. Select crew pair and suit assignments.
2. Select tools, emergency supply, and objective priority.
3. Inspect nominal outward and return costs.
4. Choose a route and conservative turn threshold.
5. Confirm airlock gas and post-EVA cleaning capacity.

### EVA turn

One turn represents five minutes. Actions:

- Move one route segment
- Survey terrain
- Collect or document a sample
- Deploy an instrument or relay
- Clean/inspect a suit
- Assist crewmate
- Repair equipment
- Rest/reorient
- Abandon an item
- Begin return

Each action updates time, suit consumables, fatigue, dust, and location. Movement cost depends on slope, roughness, load, suit mobility, and lighting.

### Portable maneuvering scene

The original Mars concept included a portable MMU movement challenge. Lunar surface EVA does not normally need an MMU, so the release reframes this mechanic as a **tethered orbital inspection training scenario** in the tutorial/codex demonstration, not the surface mission.

Interaction uses discrete translation and rotation commands:

- Translate forward/back/left/right/up/down
- Rotate pitch/yaw/roll in fixed pulses
- Stabilize
- Reel tether
- Abort to assisted recovery

Every pulse consumes propellant and changes momentum. Too few corrective movements can leave the astronaut drifting, while too many waste reserve. Training mode overlays the predicted vector. A failed attempt produces equipment loss, delayed schedule, or suit damage rather than automatic crew death.

This scene can become a campaign chapter later. It is excluded from the first release implementation unless the core mission finishes ahead of scope.

### EVA outcomes

- All planned work completed within margin
- Optional objective deferred
- Return delayed with increased dust/fatigue
- Tool or sample abandoned
- Minor suit anomaly managed
- Assisted return
- Emergency repressurization
- EVA terminated with no science but crew safe

### EVA safety invariants

- Both crew positions are known at every turn.
- A crew member outside has a valid route or explicit assisted-recovery state.
- Suit resources never become negative.
- The planner includes return cost and emergency reserve.
- Airlock state and cabin pressure follow the airlock model.
- A completed ingress precedes repressurization.
- Crew cannot be marked inside and outside simultaneously.

## Airlock procedure scene

This is a short state-machine interaction used before and after EVA and during seal anomalies.

Steps:

1. Inventory and tool check
2. Inner hatch close and verify
3. Leak check
4. Controlled depressurization
5. Outer hatch operation
6. EVA transition
7. Ingress inspection and dust removal
8. Outer hatch close and verify
9. Repressurization
10. Inner hatch open

Routine operation collapses into a short animation after the tutorial. An anomaly expands the relevant steps into choices. The player never repeats rote clicks merely to prove memory.

## Docking

Docking is represented as an event sequence in the first release, not a minigame. It uses alignment, propellant, sensor confidence, and seal state to produce choices. A future campaign can add a turn-based relative-motion scene after landing and EVA are validated.

## Solar event shelter scene

A space-weather warning creates an allocation puzzle:

- Move crew and critical supplies into the best-shielded volume
- Shut down or protect vulnerable systems
- Decide whether to abandon an active procedure
- Arrange available water, food, and equipment as additional shielding
- Maintain heat rejection and life support within the smaller shelter volume

The player receives forecast ranges and warning-time updates. The scene rewards early preparation but keeps a survivable late response if the mission carried sufficient margin.

## Emergency diagnosis interaction

For selected anomalies, the player can spend time gathering evidence before choosing a repair:

- Compare redundant sensors
- Isolate one subsystem
- Run a short test
- Ask ground specialists when communications permit
- Inspect visually or by crew procedure

Diagnosis narrows outcome ranges; it does not reveal a magic answer. Time spent diagnosing consumes the relevant mission resources.

## Control mapping

| Action | Keyboard | Pointer/touch | Assistive interface |
|---|---|---|---|
| Move focus | Tab/Shift+Tab, arrows where grouped | Tap | Standard focus navigation |
| Select action | Enter/Space | Tap | Button activation |
| Inspect detail | `I` or focused Details | Tap Details | Expanded region |
| Map destination | Arrow/list selection | Tap node | Destination list/radio group |
| Confirm | Enter on explicit button | Tap | Button activation |
| Abort/back | Escape then confirmation | Persistent Abort/Back | Button activation |

No critical action triggers on key-down repetition or pointer release outside a clearly focused control.

## Minigame acceptance tests

- A player can complete each scene without viewing the illustration.
- A player can complete each scene without a pointer.
- Pausing or backgrounding the tab cannot consume resources.
- Identical inputs produce identical authoritative outcomes at different frame rates.
- Reduced motion preserves all state cues.
- Every noncatastrophic state retains an exit, abort, or explicit ending.
- A poor minigame outcome produces a graduated mission consequence rather than an unrelated instant loss.
