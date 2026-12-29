# Trust boundaries and threat model

## Scope and security goals

This model covers the optional team-room system, invite flow, room communication, final replay artifacts, and QomputeAI Mission Companion adapter. Solo/offline play retains the existing local import and browser security model.

Security goals:

- Only valid room capabilities can observe or affect a private room.
- Only the room Durable Object orders and commits online mission state.
- Humans and the QomputeAI Mission Companion can commit only currently legal actions within their scopes.
- Reconnect, retry, and duplicate delivery cannot duplicate effects or fork history.
- Secrets and private room content do not enter logs, QR services, analytics, or public R2 objects.
- Untrusted text cannot become code, markup, model instruction, or game action.
- Abuse by a participant can be contained with host controls and strict bounds.

Non-goals:

- Verified civil identity or proof that a display name belongs to a person
- Protection from a compromised participant browser, malicious extension, screen capture, or shared device
- Account recovery, global bans, public matchmaking reputation, or law-enforcement identity attribution
- Hiding game state from an authorized participant who can view the room
- Preventing a host from ending their own room or excluding participants
- Cryptographic non-repudiation of room decisions

## Assets

Protect:

- Host, invite, seat, Mission Companion-seat, and replay capabilities
- Authoritative mission state, ordered events, and snapshots
- Room policy, role assignments, and moderation actions
- Optional chat/proposals and Mission Companion observations
- Final replay content and access capability
- Availability of room create/join/action endpoints
- Rules/content version integrity

Public or non-secret values include application assets, protocol version, game rules, room route shape, and stable game content IDs. An opaque room ID is hard to enumerate but is not sufficient authorization.

## Actors

- Honest host
- Honest or mistaken participant
- Malicious invited participant
- External attacker without a valid capability
- Person who obtains a leaked invite/capability
- Modified client that sends arbitrary envelopes
- AI model or adapter that may hallucinate, retry, or process hostile text
- Cloudflare platform and application operator
- Compromised browser origin or third-party script, which is catastrophic within that browser

The design assumes HTTPS/TLS and the relevant Cloudflare isolation/storage guarantees. It does not treat the client, player text, model output, or network timing as trustworthy.

## Trust boundaries

### Browser ↔ Worker

Untrusted network input crosses into the service. Enforce HTTPS, same-site origin policy where applicable, strict methods/content types, request bounds, protocol versions, and no reflective secret errors.

### Worker ↔ room Durable Object

The Worker routes but is not authoritative for gameplay. The room object must repeat authorization and schema validation. Internal routing does not imply actor authorization.

### WebSocket ↔ room state machine

Socket attachment and client messages are untrusted. Recheck seat status, capability, revision, scope, schema, and rate limits after wake and before each command.

### Durable Object SQLite ↔ runtime state

Stored bytes can be old, partial, or incompatible. Validate snapshot/event versions, bounds, contiguity, and hashes before constructing state. On mismatch, fail closed for mutation.

### Room ↔ R2

Only server-generated immutable asset/replay keys are allowed. Do not accept raw bucket keys from clients. Finalization strips excluded fields and records content hash/version.

### Authored route / room snapshot ↔ mission-map renderer

Route files are first-party build data but remain closed and versioned. Room snapshots and transition events are untrusted network data. The renderer validates route/content versions, stable waypoint IDs, contiguous visited prefixes, SI bounds, exact revisions, adjacent graph edges, required gate IDs, and telemetry references before projection. It has no command, capability, or resource-mutation interface. Animation completion is never an input to authority.

### Game page ↔ QomputeAI Mission Companion adapter

Observations and tool results may leave the game page for a model selected by the user. Grant a narrow Mission Companion seat, expose bounded structured data, treat all prose as untrusted, and require explicit host consent for action.

### Text ↔ UI/model

Display names, chat, rationales, event content, and Mission Companion dialogue are plain data. Escape on render, prohibit HTML/markdown execution and URLs in initial chat, and never parse prose as action authority.

## Threats and controls

| Threat | Primary controls | Residual risk |
|---|---|---|
| Room enumeration | 128-bit or stronger opaque room IDs; generic failures; rate limits | A shared room URL reveals the route |
| Invite guessing | 192-bit random tokens; short expiry; use limits | Token theft beats guessing |
| Invite leak through URL/log/referrer | Fragment token; prompt removal; no third-party scripts; redacted logs; no-referrer | Browser history sync, extensions, screenshots, clipboard may retain it |
| Concurrent invite use | Atomic exchange/use increment in room SQLite | Multi-use invites intentionally create several seats |
| Stolen seat/host capability | Session storage default; opt-in persistence; revocation; room expiry | No account recovery or device binding |
| Modified client sends illegal action | Closed schema and authoritative validator in room | Validator defects remain a critical risk |
| Duplicate/replayed command | Per-seat command ID idempotency table | Storage exhaustion if IDs are not bounded/expired |
| Stale race | Exact expected revision and decision ID | User must reconsider after rejection |
| Event reorder/gap | Single writer; monotonic revisions; contiguous replay; snapshot/hash checks | Availability loss during recovery |
| Fabricated waypoint or visual skip | Closed route/content versions; stable IDs; exact revision; adjacent graph and gate validation; read-only renderer | A first-party renderer bug may misdisplay an otherwise valid state |
| Animation changes mission state | No map command/resource API; mission state updates before motion; animation frames excluded from hashes/replay | Compromised first-party code remains in the browser trust domain |
| QomputeAI Mission Companion bypasses rules | Same validator and role scope; direct action off by default | the Mission Companion may still recommend a poor legal choice |
| Prompt injection from chat/content | Structured tools; prose treated as data; no authority from text; capability exclusion | Model explanation may be misleading |
| XSS/markup injection | Plain-text rendering; no user HTML; CSP; no third-party runtime scripts | A first-party XSS can steal room capabilities |
| Oversized/decompression payload | Hard byte/count/depth/time/output bounds | Resource pressure within accepted bounds |
| Message flood/slow consumer | Per-seat/room rate limits; bounded queues; disconnect/reconnect | Small rooms can still be disrupted by an invited participant |
| Host abuse | Visible host actions; local block/mute/leave; no claims of neutral host | No central adjudication in initial release |
| Chat harassment | Chat optional; mute, kick, disable, plain text, local export | No global identity or ban system |
| Replay leaks chat/secrets | Default exclusion; immutable sanitized finalization; private R2; capability access | Authorized recipients can copy content |
| R2 overwrite/tamper | Immutable keys/object version; content hash; build-controlled keys | Hash is integrity evidence, not third-party signature |
| Cross-room confusion | Room ID and seat scope included in capabilities/context; object-local IDs | UI bugs could still display wrong local cached projection |
| Supply-chain compromise | Pin dependencies/toolchain; self-host assets; integrity manifest; review upgrades | Build environment compromise remains possible |
| Sensitive logging | Allowlist structured security events; redact headers/body/query/fragment; short retention | Cloud/platform metadata such as IP may exist outside app payload logs |

## Authorization matrix

| Operation | Host | Human seat | Mission Companion seat | Anonymous |
|---|---:|---:|---:|---:|
| Observe room | Yes | Yes, role-filtered | Yes, role-filtered and enabled | No |
| Propose action | Yes | Yes | Yes, if enabled | No |
| Commit game action | Yes | If delegated/turn owner | If direct-action scope enabled | No |
| Create/revoke invite | Yes | No | No | No |
| Assign role/scope | Yes | No | No | No |
| Mute/remove seat | Yes | No | No | No |
| Close/delete room | Yes | No | No | No |
| Finalize replay | Yes | No | No | No |
| Fetch replay | Capability | Capability | No special access | Capability only |

All “Yes” entries still require room status, protocol, rate, bounds, revision, and game-rule checks.

## Security invariants

- One room has one authoritative object and one monotonic revision sequence.
- No accepted action exists without a durable event and actor seat.
- No rejected action changes state or revision.
- A command ID has at most one result per seat.
- Revoked/removed seats cannot authorize later commands.
- Actor kind cannot select a different game validator.
- R2 contains no mutable active-room state.
- QR generation sends no invite data over the network.
- No application analytics or third-party runtime script receives room data.
- Generated dialogue cannot create events or change deterministic replay.
- A visual mission-map transition cannot create an event, consume a resource, or change a revision.
- Every projected waypoint transition is adjacent, exact-revision, and gate-complete.
- Secrets never appear in model observations or tool output.

## Security verification

Before a team-play release:

- Property-test ordering, stale races, idempotency, reconnect, and revocation.
- Fuzz every HTTP/WebSocket/action/snapshot decoder with allocation and time budgets.
- Test capability-domain substitution across host, invite, seat, the internal `ai` kind, and replay tokens.
- Test concurrent invite exchange and revoke-vs-command serialization.
- Verify logs under success/error paths contain no raw capabilities or message bodies.
- Run CSP/XSS checks on every untrusted text field.
- Verify R2 policy with automated object inventory tests.
- Exercise hibernation wake with removed seats, old attachments, and stale revisions.
- Red-team prompt-like player text against Mission Companion tools and scope controls.
- Obtain an independent application-security review before enabling public room creation.

## Incident behavior

The service can disable new room creation or joining while preserving offline play. A room with suspected invariant failure becomes read-only, retains original data for bounded diagnosis, and refuses replay finalization. Capability exposure is handled by revoking the affected invite/seat or closing the room; there is no password reset or account recovery path.
