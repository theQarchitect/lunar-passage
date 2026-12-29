# Team play

## Product boundary

Team play is an optional online mode for two to four people and, if the host enables it, one QomputeAI Mission Companion. It shares the same mission rules, content, accessibility requirements, and deterministic action model as solo play.

Solo play remains complete. A player can install/cache the application, create a mission, finish it, save it, export it, and replay it without opening a room or making a network request. Team availability never gates content, difficulty modes, debriefs, or saves.

The initial team release covers one live room for one mission. It does not include public matchmaking, accounts, friend lists, persistent communities, cross-room chat, rankings, or asynchronous campaigns.

## Shared player model

The room has these participants:

- One **host**, represented by a revocable host capability rather than an account.
- Up to four human **operator seats**.
- At most one optional **QomputeAI Mission Companion seat**.
- The room service, which is authoritative for the online mission.

Display names are optional, self-asserted room labels. They are not verified identities. The UI must not imply otherwise.

Suggested operator roles are Flight Director, Systems, Navigation/Landing, and Surface/EVA. Roles filter recommendations and action lists; they do not create different hidden simulations. A room may use fewer people, and one person may cover several roles.

## Authority modes

The host chooses one mode when opening a room and may tighten it later:

### Host commits

Everyone can inspect state and propose legal actions. Only the host commits an action. This is the default and the Training-mode recommendation.

### Delegated roles

The host assigns action scopes to seats. A delegated operator may commit a legal action in that scope. Examples include `descent.*` for Navigation/Landing and `eva.*` for Surface/EVA. The host can revoke delegation immediately.

### Turn owner

The host assigns one current decision to one seat. Other participants can propose or vote, but only the turn owner or host can commit. Ownership expires when that decision closes.

Votes, readiness marks, and proposals are advisory. The game never treats a vote as an authoritative mission action unless a future, separately specified policy converts it through the normal validator.

## Room lifecycle

1. The host creates a room from the team-play entry point.
2. The server creates one room Durable Object and returns a host capability plus invite-management controls.
3. The host creates role-bounded participant or Mission Companion invites.
4. Invitees join by link or locally rendered QR code.
5. The host starts the mission after reviewing seats and authority mode.
6. Clients send intents against the current room revision.
7. The room validates, commits, and publishes ordered events, including stable waypoint transitions and telemetry snapshots when an accepted action crosses a route boundary.
8. Reconnecting clients receive a snapshot and any later events; the waypoint ID and visited prefix must match the replayed authoritative state.
9. At mission end, participants receive the same causal debrief. The host may optionally finalize a replay artifact.
10. The room expires under the retention policy; the host may close it earlier.

A room in `lobby` has no running simulation. A room in `active` accepts mission actions. A room in `ended` is read-only except for replay finalization and deletion. A room in `closed` refuses all joins and commands.

## Decision flow

Every decision uses the same sequence:

1. A client observes revision `r`, the current decision ID, and legal action IDs.
2. A participant may attach a bounded proposal or rationale.
3. An authorized participant submits an intent with `expected_revision: r` and a unique command ID.
4. The room checks membership capability, role scope, phase, current revision, parameters, resources, and game rules.
5. On success, the room appends one or more events in one SQLite transaction and advances the revision.
6. The room publishes the accepted events and resulting summary to all connected clients.
7. On rejection, only the sender receives a stable error code and current revision. No game state changes.

Human and Mission Companion intents follow this exact path. No client can directly edit room state.

## Presence and communication

Presence is transient and non-authoritative. Join, leave, reconnect, typing, cursor, and readiness signals may be dropped without affecting the mission. Mission decisions, role changes, kicks, and room closure are durable events.

Room communication is deliberately small:

- Optional room chat, off by host policy if desired
- Action proposals tied to a stable decision and action ID
- Ready/not-ready signals
- Host announcements
- Optional generated Mission Companion dialogue, visually labeled and non-authoritative

The release does not support direct messages, attachments, images, voice, arbitrary links, markdown/HTML, or cross-room messaging. Chat and labels render as plain text.

## Conflict and reconnect behavior

The room serializes accepted actions. Two intents based on the same revision cannot both silently win:

- The first valid committed intent advances the revision.
- A later stale intent receives `stale_revision` with the new revision and current legal actions.
- Repeating the same command ID returns the original result and does not duplicate effects.
- The client refreshes before offering resubmission. It never rewrites `expected_revision` automatically for a consequential action.

On reconnect, the client sends its room capability and last applied revision. The room returns either:

- a bounded event tail from that revision, or
- the latest validated snapshot, including route/content version, current waypoint ID, contiguous visited-waypoint prefix, and telemetry snapshot, plus events after the snapshot.

The client verifies contiguous revisions and state hashes where provided. A gap or mismatch triggers a fresh snapshot; the client does not guess.

## Host controls

The host can:

- Create, expire, and revoke invites
- Assign and revoke roles or action scopes
- Switch to a stricter authority mode
- Disable chat or Mission Companion dialogue
- Mute proposals from a seat
- Remove a participant and revoke that seat capability
- Pause new mission actions
- Close the room
- Request early deletion of room data
- Choose whether to create a final replay artifact

The host cannot bypass game safety rules, rewrite committed history, make an illegal action legal, read a participant's local data, or secretly enable Mission Companion direct action.

## Failure behavior

- If a participant disconnects, the room remains playable by remaining authorized seats.
- If the host disconnects, the room pauses host-only actions but does not immediately close. The same host capability can reconnect within the room lifetime.
- There is no account-based host recovery. Losing the host capability can make host controls unrecoverable.
- If online service becomes unavailable, clients keep the last confirmed projection read-only. They do not fork the shared authoritative run.
- A participant may start a new solo run locally, but it is a separate run with a new ID and history.

## Team-play acceptance criteria

- Two to four humans can finish a mission without any participant receiving a different authoritative outcome.
- Solo and cached offline play still satisfy all existing acceptance criteria.
- Duplicate, delayed, reordered, and stale commands cannot duplicate effects or corrupt state.
- A reconnect from every phase restores a current, usable projection.
- Revoking a seat or invite prevents new authenticated room commands.
- Every committed action records actor seat, stable action ID, prior revision, resulting revision, and validation result.
- Keyboard and screen-reader users can join, inspect presence, propose, commit when authorized, and use host controls.
- Chat-disabled rooms and rooms with the Mission Companion disabled remain fully playable.
