# Lunar Passage product specification

**Version:** 1.2 offline/team/mission-waypoint design baseline  
**Status:** Approved for staged prototype  
**Research cutoff:** 2026-12-27  
**Target:** Browser, responsive desktop/tablet first  
**Audience:** Ages 13+, classrooms, space enthusiasts, and systems-game players

## 1. Product statement

Lunar Passage is a mission-management role-playing game about delivering a fictional Artemis-era crew to the lunar south-pole region and returning them safely. A complete solo mission runs locally and offline after cached load. An optional private team mode lets two to four invited people share the same mission, and a later gated mode may add one QomputeAI Mission Companion. Every mode teaches why mass, reserve, testing, redundancy, and abort options matter by making those ideas determine what choices remain after an anomaly.

The game is text-led and graphics-rich. Planning and event decisions use readable panels. High-risk moments shift into illustrated 2D tableaux and turn-based interactive scenes. The game presents consequences in direct operational language:

> The outer hatch seal picked up abrasive dust. Cabin leakage rose by 0.34 kg of gas per day. You can clean the seal, isolate the airlock, or shorten the surface stay.

The game never claims to predict a real mission. It uses fictional dates, crew, vehicle variants, contracts, and event probabilities. A sourced codex explains which underlying constraints come from public references.

## 2. Goals

### Player goals

- Build a mission whose mass, schedule, budget, and readiness fit together.
- Preserve crew safety and a viable return path.
- Complete as much science and infrastructure work as margins allow.
- Understand why an abort or reduced objective can be an operational success.
- Learn from a causal debrief and improve the next seeded run.

### Product goals

- Demonstrate a polished Blood application running through WebAssembly in a browser.
- Demonstrate one simulation core and authoritative validator shared by solo, team, browser, native/headless tests, model checks, and actions submitted by the Mission Companion.
- Show `ui.web` accessibility, controls, text, layout, and animation.
- Show custom 2D rendering fed by compact Blood projections.
- Make the full Earth-to-Moon-to-recovery passage a meaningful mission map with stable waypoints, physical scale, system gates, abort options, and accessible telemetry.
- Remain fully playable without a server after first load.
- Add optional private, invite-only team rooms without weakening solo/offline play.
- Make reconnect, revision ordering, role authority, privacy, and host controls understandable to players.
- Permit the bounded QomputeAI Mission Companion only through stable IDs, current revisions, explicit host scope, and the human validator path.

### Non-goals for the solo release

- Full six-degree-of-freedom spacecraft simulation
- Exact reproduction of a current NASA mission plan
- Real procurement, contractor, or political simulation
- Public multiplayer, matchmaking, accounts, profiles, leaderboards, or cloud saves
- 3D rendering
- Required or authoritative generated prose
- Manual docking or atmospheric reentry
- A persistent multi-mission base campaign

### Non-goals for optional team/QomputeAI stages

- Public room discovery, friend lists, direct messages, voice, attachments, or cross-room chat
- Identity verification, account recovery, global bans, or account-based host transfer
- Deploy work, an authentication provider, subscriptions/billing, advertising, or product analytics in this specification phase
- R2 as a mutable database, live room-state store, chat archive, or QomputeAI Mission Companion prompt store
- Mission Companion-created rules, free-form action parsing, hidden actions, or bypass of the authoritative validator
- Mandatory QomputeAI Mission Companion use, mandatory network access, or loss of any solo/offline content

## 3. Release scope

The minimum lovable release contains one 25–35 minute mission with six phases:

1. **Planning:** select profile, trajectory, landing site, crew assignments, cargo, tests, and abort policy.
2. **Launch and transit:** resolve readiness consequences, life-support use, trajectory corrections, radiation, and system anomalies.
3. **Lunar orbit:** inspect the landing zone, update weather and illumination forecasts, and commit or abort.
4. **Descent:** play a six-beat turn-based landing scene.
5. **Surface EVA:** plan a route and spend a finite turn budget on science, repair, and infrastructure.
6. **Ascent and return:** preserve rendezvous and reentry margins, then receive a causal debrief.

Launch content includes:

- One versioned real-space mission route with stable waypoints from launch through recovery, system gates, abort options, authored SI telemetry, and equivalent map/table views
- Four fictional crew members
- Three mission profiles
- Three trajectory choices
- Three south-pole-inspired landing sites
- Twelve cargo choices
- Five primary mission meters
- Twenty-four authored events, including at least six two-event causal chains
- One landing minigame
- One EVA minigame
- Ten sourced codex entries
- Training and Mission difficulty modes
- Local autosave plus save export/import
- Seed sharing
- A complete solo/offline path with no room or Mission Companion dependency

Optional team scope, staged after the solo release, includes:

- One private live room for one mission
- Two to four invited human operator seats
- Host-commit, delegated-role, and turn-owner authority policies
- Opaque expiring/revocable invites and locally rendered QR join
- Ordered revisioned room events, idempotent commands, and snapshot reconnect
- Optional bounded plain-text chat/proposals and room-scoped host controls
- At most one optional QomputeAI Mission Companion seat, proposal-only by default
- Optional immutable final replay artifact; local replay export remains available

## 4. Design pillars

### Decisions create consequences

Anomalies draw from unresolved risks and accumulated conditions. The player can see why an event was eligible. Randomness chooses among plausible outcomes; it does not replace causality.

### Margins are playable

Mass, energy, life support, propellant, time, and crew workload compete for the same mission opportunity. Reserve is useful capacity, not dead weight.

### Partial success matters

The outcome model recognizes safe aborts, shortened EVAs, alternate landing sites, preserved vehicles, and returned data. Crew survival always outranks score.

### Complexity stays inspectable

The main mission display exposes five meters. Detailed oxygen, water, carbon-dioxide removal, radiation, dust, battery, and component values remain available in drill-down panels and the debrief.

### Failure teaches

The debrief separates player choice, known uncertainty, random trigger, resulting condition, mitigation, and final consequence. Training mode can rewind to the last commitment.

## 5. Player role and fiction

In solo play, the player represents a compact fictional campaign and flight-director team. In team play, invited operators divide that same responsibility through visible room roles while sharing one authoritative mission. The optional QomputeAI Mission Companion occupies a labeled, separately scoped seat; it is never presented as a crew member or hidden authority. This abstraction grants the group authority to make program and flight decisions that would belong to many real specialists. Crew members are active experts who advise, object to unsafe plans, and perform procedures. They are never disposable inventory.

The launch mission uses fictional organizations and generic system names:

- **Aster launch vehicle**: heavy-lift crew launcher
- **Wayfarer**: four-person crew vehicle
- **Peregrine**: lunar lander
- **Horizon suits**: surface EVA system
- **Lumen relay**: communications asset

Player-facing mission computing uses the QomputeAI hierarchy: **QomputeAI FlightCore**, **QomputeAI Guidance**, **QomputeAI Diagnostics**, and **QomputeAI SurfaceNav**. Team-room/realtime computing may use **QomputeAI Mission Network** where a visible label is needed. Ordinary physical hardware remains unbranded. QiChat/WebMCP appears only as adapter attribution for the QomputeAI Mission Companion, never as the product-facing seat or system brand.

The codex may name real Artemis systems when explaining public facts, with clear attribution and dates.

## 6. Core resources

### Campaign/planning resources

- **Funding:** pays for tests, replacements, training, and upgrades.
- **Calendar:** limits work before launch windows and milestones.
- **Workforce:** limits concurrent preparation tasks.
- **Evidence:** records whether each major system is unverified, tested, flight-proven, degraded, or backed by a spare/abort.
- **Public confidence:** affects end-of-run profile and later campaign funding; it is not spendable.

### Mission resources shown at all times

- **Propellant reserve**
- **Electrical energy**
- **Life-support margin**
- **Crew condition**
- **Hardware condition**

### Detailed resources

- Oxygen, water, food, carbon-dioxide removal, cabin leakage
- Battery charge and solar generation
- Radiation dose and shelter capacity
- Dust contamination by subsystem
- Suit oxygen, cooling water, scrubber, battery, and integrity
- Component state, spares, and repair time
- Science samples and return mass

All physical values use SI units internally. The interface may show familiar secondary units in codex material only.

## 7. Economy

Planning has four simultaneous constraints:

- **Budget:** acquiring and testing hardware costs money.
- **Mass:** every spare and consumable displaces science or another mitigation.
- **Schedule:** extra testing or replacement can miss a launch opportunity.
- **Readiness evidence:** unresolved uncertainty increases event eligibility and widens outcome ranges.

The game uses fictionalized cost units rather than claiming that a public program budget maps directly to one mission. Public dollar values appear only in the codex as scale references.

Purchases must be concrete. The player buys a pressure-cycle test, redundant pump, suit-bearing kit, battery pallet, relay checkout, or crew simulation. There is no abstract “+10% safety” purchase.

## 8. Outcome model

Every run ends in one of these mission classes:

- **Complete success:** crew returned and all primary objectives met.
- **Qualified success:** crew returned and the main objective met with meaningful losses or deferred work.
- **Safe partial:** crew returned after landing abort, shortened surface stay, or converted objective.
- **Mission failure:** crew returned but no primary objective was achieved.
- **Campaign loss:** no safe continuation remains because of funding, schedule, or vehicle availability.
- **Catastrophic loss:** rare, sober, and only reachable after repeated warnings or deliberately extreme risk acceptance.

The debrief scores separate dimensions rather than a single total:

- Crew safety
- Scientific return
- Cost control
- Schedule performance
- Hardware preserved
- Risk discipline
- Infrastructure established

## 9. Fairness contract

The event director must satisfy these rules:

- It cannot trigger a resource demand the player had no way to anticipate or mitigate.
- It cannot schedule two severe events without an intervening recovery opportunity.
- It cannot hide an irreversible threshold before commitment.
- Standard difficulty keeps at least one survivable response unless prior choices exhausted all such responses.
- The debrief records the seed, eligibility reasons, weight modifiers, and selected branch.
- Events may create uncertainty but cannot silently alter their stated probabilities after commitment.

## 10. Accessibility contract

A run must be completable with keyboard only and with a screen reader. Canvas is visual enhancement; authoritative controls and state are exposed through `ui.web` accessibility projection or DOM-backed controls.

Required:

- WCAG 2.2 AA contrast
- Visible focus and logical focus order
- 44×44 CSS pixel minimum touch targets
- Text/icon/pattern status encoding, never color alone
- 200% zoom and responsive reflow
- Reduced-motion and instant-motion modes
- No mandatory drag, rapid input, timer, or pointer precision
- Text summaries for maps, charts, landing, and EVA
- No flashing that violates accessibility guidance
- Autosave before every irreversible choice

## 11. Technical contract

### Solo/offline

- The simulation is deterministic for a save version, content version, seed, and ordered input log.
- Blood owns authoritative state, rules, event selection, phase and waypoint transitions, action validation, telemetry snapshots, and render projection data.
- JavaScript owns browser APIs: module loading, animation scheduling, local persistence, asset decode, audio, service worker, and optional custom world rendering.
- `ui.web` owns accessible HUD controls, text, focus, text editing, and modest vector UI.
- Browser integration uses a narrow, versioned C-compatible Wasm ABI.
- Wasm has zero required imports for the core solo release build.
- Saves are versioned, checksummed, bounded, and validated before use.
- No network access is needed to start or finish a cached solo run.

### Optional team rooms

- Cloudflare Worker is a bounded gateway and asset/replay delivery layer; it never decides game outcomes.
- Each room has exactly one SQLite-backed Durable Object as sole writer and authority.
- The room uses Durable Objects WebSocket Hibernation API as its bounded pub/sub hub.
- Every accepted event has a room-scoped monotonic revision; rejected commands do not advance it.
- Each intent includes actor seat, unique command ID, stable action/decision IDs, typed parameters, and expected current revision.
- Commands are idempotent. Stale commands are rejected rather than silently rebased.
- Reconnect returns a contiguous event tail or a validated snapshot plus tail.
- All inputs, envelopes, strings, counts, rates, queues, snapshots, and decompression output are bounded.
- Invites and room/seat/replay credentials are opaque bearer capabilities that expire or are revocable as specified.
- QR invite images are rendered locally. No invite secret is sent to a QR or short-link service.
- R2 stores only immutable versioned application assets and optional immutable finalized replay artifacts. Active room state, snapshots, invites, mutable chat, and Mission Companion prompts stay out of R2.

### Optional QomputeAI Mission Companion

- The Mission Companion protocol exposes observe, legal-actions, propose-action, and act operations through versioned structured schemas.
- Mission Companion observations omit credentials, hidden random state, unrevealed content, and unrelated/local data.
- Mission Companion proposals/actions cite stable IDs and the exact current revision. The server never infers an action from prose.
- Direct action is off by default, separately host-enabled, role-bounded, rate-bounded, revocable, and visibly attributed.
- Mission Companion actions pass through the same authoritative validator and transaction path as human actions.
- Generated dialogue is optional and non-authoritative; disabling it cannot change any game state or option.

See [`docs/12-cloudflare-room-architecture.md`](docs/12-cloudflare-room-architecture.md), [`docs/14-qomputeai-mission-companion-protocol.md`](docs/14-qomputeai-mission-companion-protocol.md), and [`docs/15-trust-boundaries-and-threat-model.md`](docs/15-trust-boundaries-and-threat-model.md).

## 12. Acceptance criteria

The release is complete when:

- At least 80% of first-time test players finish a Training run within 35 minutes.
- At least 75% can explain two mission trade-offs afterward without prompts.
- No cargo configuration dominates more than 60% of tested seeds.
- Standard mode has a survivable path in at least 95% of certified seeds.
- Every severe outcome identifies an earlier communicated cause or accepted risk.
- Automated random play finds no dead-end state without an explicit ending.
- Exhaustive finite models prove phase, airlock, and resource invariants within documented bounds.
- Save migration tests cover every released schema version.
- Keyboard-only and screen-reader users can finish the entire mission.
- The mission map reaches recovery only through valid adjacent waypoint transitions, rejects stale/impossible transitions, and exposes the same waypoint, gate, telemetry, and abort state through its text projection.
- WebGPU and Canvas2D paths produce equivalent authoritative outcomes.
- A space-domain reviewer and accessibility reviewer approve the factual and interaction layers.

Team/QomputeAI stages add these gates without weakening the solo gates:

- Two to four humans complete a room with one consistent authoritative history.
- Duplicate, reordered, delayed, stale, or retried commands cannot duplicate effects or fork state.
- A participant reconnects from every mission phase through a contiguous tail or validated snapshot plus tail.
- Invite/seat revocation prevents later joins or commands, including after WebSocket hibernation.
- A full cached solo run issues no network request.
- Application logs and standard final replays contain no capabilities, chat, Mission Companion prompts/dialogue, or network identifiers.
- QR invite generation produces no third-party request.
- Human and Mission Companion envelopes with the same authorized scope and action receive the same validator result.
- Disabling chat, the Mission Companion, generated dialogue, or R2 replay sharing leaves the mission fully playable.
- Independent security and privacy review approves the applicable stage before public room availability.

## 13. Follow-on campaign

After the first mission proves the loop, expand to four chapters:

1. **Pathfinder:** uncrewed vehicle and communications tests
2. **First Passage:** crewed lunar flyby/orbit demonstration
3. **Southward:** first landing
4. **Long Night:** extended stay with dust, stored power, and infrastructure

Campaign state carries funding, calendar pressure, tested hardware, crew experience, relay assets, surface caches, discoveries, and unresolved risks. Mars remains a possible future sequel, not first-release scope.
