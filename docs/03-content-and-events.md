# Content and events

## Content strategy

The release uses authored, data-driven events. Authorship provides factual control, tone consistency, accessibility text, and testable outcomes. Deterministic selection and stateful chains provide replay variation.

No generative model is required at runtime. Optional QomputeAI Mission Companion dialogue may explain a structured proposal or accepted result, but it is labeled, bounded, non-authoritative, removable, and absent from state hashes and deterministic replay by default. The model cannot invent events, actions, probabilities, requirements, effects, or cause labels. Authored copy and structured projections remain the authoritative player-facing source.

## Event anatomy

Each event defines:

- Stable ID and content schema version
- Title, operational summary, danger illustration, and alt text
- Eligible phases
- Required and forbidden state predicates
- Base selection weight
- Weight modifiers tied to visible risks
- Severity and cooldown groups
- Two to four choices
- Estimated outcomes shown before commitment
- Immediate and delayed effects
- Follow-up flags and event-chain membership
- Debrief cause labels
- Codex/source links
- Training-mode guidance

## Choice anatomy

A choice contains:

- Action label
- Plain-language intent
- Required tools, spares, crew, power, time, or communications
- Expected range for each affected resource
- Success branches and their displayed probability range
- Follow-up scheduling
- Abort/objective changes
- A stable action ID for replay

A choice must not be a disguised correct/incorrect quiz. Each valid option trades at least two goals or preserves different future options.

## Launch event set

The initial pack contains twenty-four events.

### Planning and launch

1. **Pressure-cycle discrepancy**  
   A late sensor result conflicts with an earlier test. Repeat the test, replace the sensor, or launch under an operating limit.

2. **Battery lot variance**  
   A supplier report widens uncertainty in one battery pallet. Replace it at schedule cost or protect a lower usable capacity.

3. **Relay software mismatch**  
   The relay and lander disagree on one message version. Patch, carry a fallback profile, or drop the relay objective.

4. **Suit interface fit issue**  
   A connector loads at an angle during suited testing. Rework it, carry an adapter, or restrict EVA transfer procedure.

### Transit

5. **Carbon-dioxide trend**  
   Scrubber performance drifts below forecast. Diagnose, switch beds, or reduce workload and preserve the spare.

6. **Water separator vibration**  
   A rotating assembly enters a high-vibration band. Shut down for inspection, alter duty cycle, or continue degraded.

7. **Navigation residual**  
   Star-tracker and radio solutions disagree. Spend propellant on an early correction, gather another observation, or protect free-return geometry.

8. **Radiator cold spot**  
   One loop rejects less heat than expected. Reconfigure loops, lower power, or accept battery and thermal penalties.

9. **Solar particle warning**  
   Forecast confidence rises over several watches. Reconfigure shelter early, wait for confirmation, or continue time-critical work.

10. **Crew motion sickness**  
    A crew member cannot complete a scheduled task at normal workload. Reassign, rest, medicate, or defer the task.

### Lunar orbit

11. **Landing-site shadow revision**  
    New imagery lengthens the expected darkness interval. Switch site, carry less surface activity, or consume an orbit waiting for geometry.

12. **Relay occultation**  
    The planned descent window loses part of ground coverage. Delay, accept crew-only decision periods, or move to the secondary site.

13. **Descent sensor contamination**  
    An optical window shows contamination. Clean by procedure, rely on radar, or change the landing ellipse.

14. **Ascent reserve discrepancy**  
    A gauge and bookkeeping estimate differ. Reconcile, protect the lower estimate, or continue with a narrower surface plan.

### Descent and landing

15. **Boulder field in ellipse**  
    Hazard imagery updates during descent. Divert, hover for a second scan, land long, or abort.

16. **Dust-obscured velocity**  
    Plume dust reduces optical confidence near touchdown. Trust inertial estimate, reduce descent rate, or shift laterally.

17. **Landing-leg load spike**  
    Touchdown exceeds one leg's expected load. Inspect before EVA, shorten stay, or prepare ascent contingency.

### Surface and EVA

18. **Airlock seal contamination**  
    Dust raises leakage after repressurization. Clean, isolate, spend reserve gas, or shorten surface operations.

19. **Suit joint abrasion**  
    Mobility resistance rises on one suit. Return now, swap task roles, or use the bearing kit in the field.

20. **Communications blind bowl**  
    Terrain blocks the relay along the planned path. Place a beacon, take a longer ridge route, or proceed with a comm blackout plan.

21. **Unexpected volatile signature**  
    A high-value science opportunity lies beyond the conservative turn point. Preserve plan, trade another objective, or accept narrower margin.

22. **Battery pallet shadowed**  
    Terrain shadow reaches the pallet earlier than forecast. Relocate it, shed loads, or end EVA to conserve habitat power.

23. **Tool tether failure**  
    A tool begins moving downslope. Recover it at suit/time cost, use the spare, or abandon the related objective.

### Return

24. **Sample canister pressure rise**  
    A returned container warms and reports pressure growth. Isolate it, vent and lose volatile data, or discard it to preserve cabin safety.

## Required causal chains

### Chain A: incomplete pressure evidence

`Skip pressure-cycle repeat` → `seal defect remains possible` → `airlock seal contamination event gains weight` → `leak consumes gas or surface time` → `return margin changes`

Mitigations: completed test, seal kit, extra gas, short EVA policy.

### Chain B: thermal schedule compromise

`Protect launch date instead of full thermal-vacuum run` → `radiator uncertainty` → `cold spot in transit` → `load shedding` → `battery state at descent gate`

Mitigations: repeat test, redundant loop, battery pallet, reduced transit workload.

### Chain C: relay shortcut

`Skip end-to-end relay check` → `software mismatch` → `reduced landing coverage` → `ground diagnosis unavailable during descent anomaly`

Mitigations: fallback profile, crew simulation, alternate site.

### Chain D: ambitious science cargo

`Replace seal kit with volatiles instrument` → `higher science opportunity` and `no field bearing repair` → `suit abrasion` → `shortened EVA or increased suit risk`

Mitigations: conservative route, skilled EVA crew, return threshold.

### Chain E: schedule delay

`Replace suspect battery` → `miss original window` → `new site shadow forecast` → `power challenge` but `stronger battery reliability`

This chain demonstrates that a prudent choice can create a different, manageable problem rather than a universal bonus.

### Chain F: excess samples

`Collect beyond planned return mass` → `sample sorting before ascent` → `later canister pressure rise` → `trade science integrity against cabin safety`

Mitigations: sample priority policy, spare containment, conservative collection.

## Event fairness review checklist

An event cannot enter the certified content pack until all answers are yes:

- Does the player understand why the event can happen?
- Did at least one earlier choice alter eligibility, weight, or severity?
- Is every required resource visible before choosing?
- Does standard mode retain a survivable option?
- Are probability ranges accurate for all current modifiers?
- Does each choice preserve a different value or option?
- Are delayed effects named or reasonably inferable?
- Does alt text convey the operationally relevant visual information?
- Is the debrief cause label neutral and specific?
- Does the factual note cite a primary source where needed?
- Can automated play reach and resolve every branch?
- Can no branch produce an invalid phase or negative resource?

## Text format

### Operational headline

Use a concrete system and condition:

- Good: “Airlock leakage exceeds the planned rate.”
- Avoid: “Disaster strikes!”

### Consequence line

Name magnitude and forecast:

- “At the current rate, repressurization gas reaches reserve in 17 hours.”

### Choice labels

Lead with an action:

- “Clean and inspect the seal, 42 min”
- “Isolate the airlock, no further EVA”
- “Repressurize from reserve, −3.8 kg gas”

### Result line

Use past tense and preserve causal detail:

- “Cleaning removed most contamination. Leak rate returned below the abort threshold, but EVA 2 started 51 minutes late.”

## Consequence tableaux

A severe result displays a 6–10 second optional illustrated scene:

- One readable physical problem
- One instrument inset showing the key value
- One short headline and one consequence sentence
- No cinematic camera shake in reduced-motion mode
- Continue button available immediately
- Full alt text and text-only equivalent

Examples:

- Airlock cross-section with dust highlighted at the seal
- Suit joint with rising torque trace
- Lander over a boulder field with fuel reserve inset
- Crew sheltering among water containers during a solar event

## Content tooling requirements

The authoring validator checks:

- Unique IDs and localization keys
- Valid phase and predicate names
- Effect bounds and unit compatibility
- Every choice has at least one outcome
- Outcome probabilities sum correctly
- Every delayed flag has a consumer or explicit debrief-only purpose
- Every severe event has a mitigation and fairness annotation
- Every visual has alt text
- Every codex reference exists
- No unreachable event under the certified scenario set
- No event text exceeds panel limits at 200% zoom

## Localization readiness

The first release is English-only, but all player-facing text uses external keys. Avoid string concatenation for sentences. Variables include explicit units and formatting metadata. Layout tests use expanded pseudo-localized text before release.
