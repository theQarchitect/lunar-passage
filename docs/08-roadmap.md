# Roadmap

## Delivery strategy

Build one thin end-to-end mission before adding content breadth. The first technical risk is Blood + `ui.web` + custom scene projection in real browsers, not event writing. The first design risk is whether planning choices create satisfying later consequences.

Milestones 0–8 deliver the complete solo/offline game. Optional human team rooms and the QomputeAI Mission Companion do not enter this sequence and cannot delay or weaken it. Their protocol, security, privacy, moderation, and release gates are staged in [`18-staged-roadmap.md`](18-staged-roadmap.md): room primitives, private human alpha, replay beta, Mission Companion proposals, then bounded Mission Companion direct action.

Estimates assume two experienced developers with part-time support from game design, 2D art, accessibility, and a space-domain reviewer. A solo developer should expect roughly four to six months for the defined solo release. Team and QomputeAI stages require separate estimates after the offline validator and browser architecture are measured.

## Milestone 0: toolchain and browser spike

**Target:** 1 week

Deliverables:

- Pin Blood compiler and package revisions
- Commit `workspace.blood`, manifests, lockfile, lint config
- Compile a minimal `ui.App` through `ui.web`
- Display one accessible button and one custom scene quad in browser
- Exercise WebGPU and Canvas2D fallback
- Round-trip a small save through IndexedDB
- Confirm Wasm trap recovery behavior
- Record build commands and supported browser baseline

Exit criteria:

- Clean checkout builds with one documented command sequence.
- Button is keyboard and screen-reader operable.
- Custom scene and UI overlay align across resize/DPR changes.
- Toolchain risks are updated with measured findings.

Stop/replan trigger: if current `ui.web` cannot support accessible controls over the custom scene with acceptable stability, reduce the renderer to `ui.web` image/triangle planes or reassess the showcase architecture before writing game content.

## Milestone 1: deterministic simulation skeleton

**Target:** 1–2 weeks

Deliverables:

- Phase state machine
- Versioned mission route and stable waypoint IDs from launch through recovery
- Fixed-point resource types
- Named random streams and test vectors
- Action log, waypoint transition events, and replay
- Current-version save/load
- Headless command-line simulation harness
- Phase and resource model checks

Exit criteria:

- Same seed/actions produce byte-identical authoritative state.
- Save/load continuation matches uninterrupted play.
- Phase and resource abstractions return `.Proved`.

## Milestone 2: planning vertical slice

**Target:** 2 weeks

Deliverables:

- Mission profile, trajectory, site, cargo, tests, and thresholds
- Mass/budget/calendar/readiness constraints
- Accessible planning UI
- Crew recommendations
- Preflight forecast and unresolved-risk summary

Exit criteria:

- A first-time player can produce a valid manifest without outside explanation.
- At least three viable planning strategies exist.
- No required information is canvas-only.

## Milestone 3: causal event engine

**Target:** 2 weeks

Deliverables:

- Event schema and authoring validator
- Deterministic weighted selection
- Severity/recovery director
- Delayed effects and cause chain
- First eight events and two complete chains
- Debrief prototype

Exit criteria:

- Every severe result points to an earlier visible risk.
- Automated random play finds no invalid choice or deadlock.
- Seed replay reproduces event candidates and selected branches.

## Milestone 4: landing scene

**Target:** 1–2 weeks

Deliverables:

- Six-beat descent state machine
- Terrain and path projection
- Original lander/terrain art set
- Text-equivalent controls
- Descent model check
- Graduated landing/abort outcomes

Exit criteria:

- Keyboard, touch, and screen-reader users can finish.
- Frame rate has no effect on outcome.
- Poor play usually produces a recoverable or partial outcome.

## Milestone 5: EVA and airlock

**Target:** 2–3 weeks

Deliverables:

- Route graph and map/list views
- Suit resources, dust, fatigue, tools, and objectives
- Airlock procedure and leak event
- EVA and airlock model checks
- Surface consequence tableaux

Exit criteria:

- Route planner includes a valid nominal return.
- Player understands the turn-back threshold.
- Airlock exhaustive model returns `.Proved`.
- Map and text list produce equivalent actions.

## Milestone 6: full mission and content

**Target:** 2–3 weeks

Deliverables:

- Transit, lunar-orbit, ascent, and return phases
- Authoritative stable waypoint projection and adjacent route transitions from launch through recovery
- Accessible real-space mission map with system gates, abort options, and authored SI telemetry
- All 24 events and six causal chains
- Ten sourced codex entries
- Three sites and all cargo choices
- Complete debrief profile
- Training and Mission modes

Exit criteria:

- Full run fits 25–35 minutes for most first-time players.
- Standard mode has a survivable path in at least 95% of certified seeds.
- No cargo loadout dominates seed testing.

## Milestone 7: art, audio, accessibility, and polish

**Target:** 2–3 weeks

Deliverables:

- Final visual system and original scene art
- Sound set and captions
- Reduced/instant motion, including mission-map crossfade/instant equivalents
- Responsive layouts and 200% zoom
- VoiceOver/NVDA fixes
- Canvas2D parity
- Offline service worker

Exit criteria:

- All accessibility checks in the test plan pass.
- All operational sounds have visual/text equivalents.
- Fallback preserves authoritative information.

## Milestone 8: balancing and release candidate

**Target:** 2 weeks

Deliverables:

- Structured playtest rounds
- Seed certification and balance analysis
- Performance profiling
- Save migration freeze
- Factual review
- Deployment and rollback checklist

Exit criteria:

- Product acceptance criteria in `SPEC.md` pass.
- A clean release build is reproducible.
- Content/source review is signed off.
- Offline run works after first load.

## Team roles

- **Blood/simulation engineer:** core, models, saves, ABI
- **Web/UI engineer:** `ui.web`, host, renderer, persistence, browser tests
- **Game designer/content lead:** economy, events, balance, debrief
- **2D artist/motion designer:** scene assets, icons, tableaux, animation
- **Accessibility reviewer:** interaction and assistive-technology testing
- **Space-domain reviewer:** factual layer and terminology

One person can hold multiple roles, but domain and accessibility review should include an independent reader.

## Major risks

| Risk | Probability | Impact | Mitigation |
|---|---|---|---|
| Blood/ui.web API churn | High | High | Pin revisions; narrow adapter; upgrade only deliberately |
| Custom renderer integration grows | Medium | High | Prove in Milestone 0; keep command set small |
| Event writing dominates schedule | High | Medium | 24-event cap; reusable chains; validator early |
| Planning has an optimal loadout | Medium | High | Multi-dimensional objectives; seed sweeps; explicit balance telemetry in tests |
| Randomness feels unfair | Medium | High | Visible causes; severity budget; causal debrief |
| Accessibility arrives late | Medium | High | Semantic UI from first spike; manual checks every milestone |
| Current Artemis facts change | High | Low | Fictional mission; dated codex; no current schedule in core rules |
| Scope expands to full campaign | High | High | Solo first-release boundary in `SPEC.md`; campaign only after validation |
| Team layer becomes required for solo | Medium | Critical | Network-disabled full-run gate at every stage |
| Rules diverge between local/team/QomputeAI | Medium | Critical | Shared validator contract and pinned conformance fixtures |
| Capability or room-content leak | Medium | High | Opaque scoped tokens, redacted logs, local QR, short retention, review |
| Mission Companion acts outside player intent | Medium | High | Proposal-only default, explicit scopes, exact revision, same validator, revocation |

## Post-solo options

Priority depends on player evidence and the security gates in [`18-staged-roadmap.md`](18-staged-roadmap.md):

1. Private invite-only human team rooms
2. Optional immutable final replay sharing
3. QomputeAI Mission Companion advisory mode using observe/legal-actions/propose through an optional QiChat/WebMCP adapter
4. Bounded Mission Companion direct action under explicit host policy
5. Four-chapter program campaign
6. Tethered orbital inspection/MMU training scene
7. Docking minigame
8. Cargo lander and surface-power infrastructure
9. Long-duration darkness and pressurized rover chapter
10. Native desktop build from the same Blood UI/core
11. Classroom preset/seed packs with chat and the Mission Companion off by default

Mars is a separate product-scale expansion because transit duration, communication delay, entry/descent/landing, surface systems, and economics require a different simulation model.
