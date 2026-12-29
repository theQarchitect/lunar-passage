# Staged roadmap for offline, team, and QomputeAI play

## Sequencing rule

Do not make the optional network service a prerequisite for the game. The deterministic solo/offline mission reaches its quality bar first. Team rooms reuse that validator and event model. The QomputeAI Mission Companion arrives only after human team play, capability revocation, reconnect, and host controls are proven.

This roadmap specifies product and engineering gates. It does not authorize deployment, create accounts, select billing, or add analytics.

## Stage A: solo/offline foundation

**Outcome:** One complete mission works after cached load with no server connection.

Deliverables:

- Existing Milestones 0–8 in [`08-roadmap.md`](08-roadmap.md)
- Stable action IDs, decision IDs, entity IDs, revisions, and deterministic event records
- Validator callable independently of UI actor type
- Local snapshot/replay conformance fixtures
- No hidden dependency on room or Mission Companion code

Exit gates:

- Current solo acceptance, accessibility, determinism, save, and offline gates pass.
- Network-disabled browser tests complete a full cached run.
- A fixed conformance corpus proves that the same action envelope yields the same validator result in supported builds.

Do not proceed if team support would require a second game-rules implementation without demonstrated conformance.

## Stage B: protocol and threat-model spike

**Outcome:** Validate the risky room primitives without public service or full UI.

Deliverables:

- Versioned room/action/event/snapshot schemas
- One local/emulated SQLite Durable Object per test room
- Transactional revision and command-idempotency tests
- WebSocket hibernation wake/resume spike
- Snapshot plus tail reconnect
- Opaque invite exchange and revocation
- Threat-model and privacy review of logs and storage

Exit gates:

- Concurrent same-revision intents serialize correctly.
- Duplicate command IDs cannot duplicate effects.
- Hibernation/resume survives stale attachments and revoked seats.
- Fuzzed envelopes and snapshots stay inside time/memory bounds.
- Test logs contain no raw capability or message body.

No public room creation is part of this stage.

## Stage C: private human team alpha

**Outcome:** Two to four invited humans finish a room mission.

Deliverables:

- Host, participant seats, role scopes, and host-commit mode
- Invite link plus local QR rendering
- Bounded WebSocket pub/sub and presence
- Ordered room events, reconnect snapshots, and stale-action UX
- Pause, lock, mute, remove, close, and delete controls
- Chat off by default for the first alpha; structured proposals first
- Local replay download; no R2 replay required

Exit gates:

- Repeated multi-browser runs produce one consistent history.
- Disconnect/reconnect works in every phase.
- Revocation, kick, invite races, and slow consumers behave as specified.
- Full team flow is keyboard and screen-reader operable.
- Solo/offline regression suite remains unchanged and passing.
- Independent security review finds no critical/high unresolved issue.

Alpha distribution remains private and invite-only.

## Stage D: human team beta and replay finalization

**Outcome:** Room controls, privacy lifecycle, and optional sharing are production candidates.

Deliverables:

- Delegated-role and turn-owner authority modes
- Optional bounded plain-text chat with moderation controls
- Classroom preset
- Explicit room/replay expiry UI and early deletion
- Optional immutable final replay artifact in private R2
- Replay capability, sanitized export, and deletion lifecycle
- Operational health metrics only; still no product analytics

Exit gates:

- Standard replay contains no chat, capabilities, network metadata, or Mission Companion text.
- R2 inventory contains only allowed immutable assets/final replays.
- Room and replay expiry/deletion tests pass.
- Abuse/load tests validate per-room and per-seat limits.
- Privacy and age/classroom review is complete for intended availability.

If these gates cannot be met, ship team play without R2 sharing or keep it private.

## Stage E: QomputeAI Mission Companion advisory mode

**Outcome:** The Mission Companion can observe and propose through stable, bounded tools but cannot directly act.

Deliverables:

- `observe`, `legal_actions`, and `propose_action` protocol tools
- QiChat/WebMCP adapter with explicit origin/scope consent
- One-use Mission Companion-seat invite and visible QomputeAI presence
- Structured proposals with optional labeled dialogue
- Prompt-injection test corpus
- Mission Companion scope/revocation and dialogue-hide controls

Exit gates:

- Tool output contains no capabilities or hidden state.
- Proposals reference a current stable action ID and exact revision.
- Host/participants can disable or hide the Mission Companion without affecting play.
- Malicious player/event text cannot expand tool authority.
- The QiChat adapter being unavailable/unsupported leaves team and solo modes complete.

## Stage F: bounded QomputeAI Mission Companion direct action

**Outcome:** The Mission Companion may commit selected actions only under explicit host policy.

Deliverables:

- `act` protocol tool marked consequential
- Proposal-only default and separate direct-action grant
- Named action scopes and confirmation policy
- Mandatory confirmation for high-impact actions
- QomputeAI-attributed event/debrief records
- Rate limits, stale-revision recovery, and kill switch

Exit gates:

- Human and Mission Companion action envelopes use the same authoritative validator path.
- Revocation blocks later Mission Companion actions, including after WebSocket hibernation.
- Duplicate/retry behavior is idempotent.
- A model cannot act from dialogue, chat, or a copied label alone.
- Direct action demonstrates player value in supervised playtests without weakening comprehension or agency.

Direct action remains optional even after release.

## Stage G: public-readiness decision

**Outcome:** Decide whether to operate rooms beyond a controlled beta.

Required evidence:

- Capacity and cost measurements without adding billing to the product
- Incident and room-disable procedure that preserves offline play
- Independent security and privacy review
- Published retention and plain-language notices
- Classroom/age decision for supported regions
- Support ownership for abuse and availability issues
- Reproducible build and rollback plan maintained outside this documentation-only phase

A “no” decision leaves a complete offline game and may retain private/self-operated room support. Public service is not required for product completeness.

## Cross-stage release gates

At every stage:

- Offline solo play remains complete.
- No accounts, auth provider, billing, ads, or product analytics are introduced.
- No third-party runtime CDN, font, QR, or tracking service is introduced.
- Every new decoder and storage record is bounded/versioned/fuzzed.
- Accessibility tests cover new controls.
- Threat model and privacy tables are updated when data flow changes.
- R2 use stays limited to immutable assets and optional final replays.
- Generated dialogue stays optional and non-authoritative.
