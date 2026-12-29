# Cloudflare room architecture

## Scope

This architecture supports optional live team rooms. It is not required for solo/offline play. It specifies components and contracts only; this repository phase includes no deployment, credentials, account system, billing integration, or analytics.

## Component map

```text
Browser client
  ├── local solo runtime: Blood/Wasm + IndexedDB
  └── optional team connection: HTTPS + WebSocket
            ↓
Cloudflare Worker
  ├── serves immutable application assets
  ├── validates route shape and coarse request bounds
  ├── maps opaque room ID to one Durable Object
  └── never decides game outcomes
            ↓
Room Durable Object (one SQLite-backed object per room)
  ├── invite hashes and seat capabilities
  ├── room policy and host controls
  ├── ordered revisioned event log
  ├── current authoritative state and snapshots
  ├── same game-rule validator used for every actor
  └── hibernating WebSocket pub/sub hub
            ↓
R2
  ├── immutable versioned first-party assets
  └── optional immutable final replay artifacts
```

R2 never stores live room state, active snapshots, invite records, mutable chat, QomputeAI Mission Companion prompts, or WebSocket session data.

## Worker boundary

The Worker is a narrow edge gateway. It may:

- Serve versioned immutable assets with integrity metadata and cache headers
- Create a room subject to coarse abuse limits
- Route room HTTP and WebSocket requests to the object named by an opaque room ID
- Enforce method, origin, content type, body-size, and timeout limits before forwarding
- Stream a finalized replay artifact after the room authorizes its replay capability

The Worker must not:

- Apply game actions or keep a second authoritative state
- Accept arbitrary object or bucket keys from a client
- Log invite tokens, seat capabilities, chat bodies, Mission Companion prompts, or replay contents
- Add authentication, identity tracking, payment, telemetry, advertising, or third-party analytics
- Proxy arbitrary outbound URLs

Room IDs are unguessable routing identifiers, not authorization. Every non-public room operation also requires a capability.

## One Durable Object per room

Each room maps to exactly one Durable Object instance and one private SQLite database. That object is the sole writer for the room. The single-writer boundary provides total ordering without cross-object consensus.

No participant, Worker route, R2 object, or secondary service may mutate room state around the Durable Object. There is no sharded room and no global mutable room database in the initial design.

### SQLite logical tables

```text
room_meta(
  room_id, status, created_at, expires_at, current_revision,
  rules_version, content_hash, host_cap_hash, policy_json
)

invites(
  invite_id, token_hash, role_scope, kind, created_at, expires_at,
  max_uses, uses, revoked_at
)

seats(
  seat_id, capability_hash, kind, display_name, role_scope,
  joined_at, removed_at, last_command_at
)

events(
  revision PRIMARY KEY, event_id UNIQUE, command_id, actor_seat_id,
  kind, payload, state_hash_after, committed_at
)

command_results(
  actor_seat_id, command_id, expected_revision, result_code,
  first_revision, last_revision, response_digest,
  PRIMARY KEY(actor_seat_id, command_id)
)

snapshots(
  revision PRIMARY KEY, rules_version, content_hash,
  compressed_state, state_hash, created_at
)
```

Chat may be represented as bounded event payloads only when room chat is enabled. Generated Mission Companion dialogue is not part of authoritative state and is excluded from snapshots and final replays by default.

## Authoritative transaction

For every state-changing intent, the object performs one SQLite transaction:

1. Resolve and verify the seat capability by constant-time comparison of derived/hash values.
2. Check room status, expiry, seat status, role scope, rate limits, and message bounds.
3. Return the prior result when `(seat_id, command_id)` already exists.
4. Require `expected_revision == current_revision`.
5. Decode a closed action schema and call the authoritative game validator.
6. Reject without mutation if the action is not legal.
7. Apply the deterministic transition against the current state.
8. Append ordered event rows beginning at `current_revision + 1`.
9. Update room state/current revision and write an idempotency result.
10. Add a snapshot when the snapshot policy requires one.
11. Commit, then publish the committed revision range.

The validator must be the same rules implementation or conformance-tested rules build used for local humans, remote humans, and the QomputeAI Mission Companion. Actor type cannot select a privileged validation path.

## Revision and event rules

- Revisions are unsigned monotonic integers scoped to one room.
- Every committed event consumes exactly one revision.
- A command may emit several contiguous events and receives the first/last revision range.
- Rejected commands consume no revision.
- Event IDs and client command IDs are stable opaque IDs with strict length and character bounds.
- Event payloads use a closed, versioned schema. Unknown kinds are rejected.
- Mission waypoint events cite the exact expected revision, authored adjacent endpoints, required gate IDs, and matching telemetry snapshot; impossible skips do not commit.
- State hashes detect corruption and replay mismatch; they are not signatures.
- Wall-clock timestamps are metadata and never affect deterministic mission outcomes.

The event log is the durable audit of authoritative changes. Presence, typing, and connection health are ephemeral pub/sub messages and do not consume revisions.

## WebSocket hibernation and pub/sub

The room object accepts authenticated WebSockets and uses the Durable Objects WebSocket Hibernation API. Each accepted socket stores only a bounded attachment containing seat ID, connection ID, protocol version, and last acknowledged revision. The object may sleep while sockets remain connected.

On wake/message:

- Re-authenticate the attachment against current seat state.
- Parse one complete bounded envelope; no unbounded streaming parser.
- Apply per-seat and per-room rate limits.
- Process commands serially through the transaction path.
- Publish accepted event batches to all current room sockets.
- Send rejections only to the initiating socket.
- Drop slow consumers whose bounded outbound queue cannot keep up; they reconnect from revision.

The Durable Object is the room's pub/sub hub. No external queue or cross-room pub/sub service is required for the initial release.

## Reconnect snapshots

The object maintains periodic snapshots, for example at phase transitions and every 100 authoritative events. A snapshot contains only validated game state, room policy needed by clients, and its exact revision/hash.

Reconnect request:

```json
{
  "type": "resume",
  "protocol": 1,
  "last_revision": 42,
  "content_hash": "sha256:..."
}
```

Reconnect response is one of:

- `events`: contiguous events `43..current`, when the tail fits the response bound
- `snapshot`: latest snapshot plus a bounded contiguous tail
- `upgrade_required`: incompatible protocol/rules/content
- `room_closed`: no active session

Clients apply only contiguous revisions. Snapshot decompression and decode have explicit size, nesting, count, and time bounds.

## Message bounds

Initial hard limits, to be adjusted only with measurements and tests:

| Item | Limit |
|---|---:|
| WebSocket application envelope | 32 KiB UTF-8/encoded bytes |
| Action parameters | 8 KiB |
| Plain-text chat message | 1 KiB UTF-8, 10 lines |
| Display name | 48 Unicode scalar values |
| Proposal rationale | 2 KiB UTF-8 |
| Events in one published batch | 128 |
| Uncompressed reconnect snapshot | 4 MiB |
| Active human seats | 4 |
| Active QomputeAI Mission Companion seats | 1 |
| Connections per room | 8 |
| Action intents per seat | 10 per 10 seconds, burst 5 |
| Chat/proposals per seat | 5 per 10 seconds, burst 3 |

The decoder rejects duplicate object keys, invalid UTF-8, excessive nesting, non-finite numbers, unknown fields where the schema is closed, and integer overflow. Compression ratios and decompression output are bounded.

## R2 policy

R2 has two permitted uses:

1. Versioned immutable application/content/art/audio assets addressed by build-controlled keys.
2. An optional final replay artifact generated after the room reaches `ended`.

Final replay rules:

- The room creates it once from committed events and version metadata.
- It excludes chat, presence, invite/seat capabilities, IP/network metadata, and generated dialogue by default.
- It is content-addressed or stored under an unguessable server-generated key.
- The bucket is private; access goes through a bounded Worker route and opaque replay capability.
- It cannot be overwritten. A correction creates a new artifact/version.
- The host can choose no R2 artifact and download locally instead.
- Expiry/deletion policy is explicit in the privacy specification.

## Availability and recovery

- The SQLite event log and snapshots are the recovery source for an active room.
- R2 is not a live-state failover mechanism.
- If publication fails after commit, clients recover by revision; the command result remains idempotent.
- If the object restarts, it reconstructs current state from the newest valid snapshot plus later events.
- Corruption or rules/content mismatch closes mutation, preserves original bytes, and returns a stable recovery error.
- Clients never elect a peer as authority and never merge divergent room histories.

## Observability without analytics

Operational safety may use aggregate Cloudflare platform metrics such as error counts, CPU, storage, and rate-limit events where available, with no game payloads or participant identifiers. Application-level analytics, behavior funnels, session replay, advertising IDs, and telemetry are out of scope.

Security logs must be minimal, bounded, and redact route secrets. They may record coarse event type, room-object hash/prefix, response code, and timestamp for short-lived abuse diagnosis. See [Privacy](16-privacy.md).
