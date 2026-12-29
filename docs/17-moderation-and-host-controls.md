# Moderation and host controls

## Product boundary

Lunar Passage team play is private, invite-only collaboration. It has no public lobby, matchmaking, profiles, follows, direct messages, attachments, voice, or cross-room discovery. Moderation focuses on containing abuse inside a small room rather than operating a social network.

There are no verified identities or central account bans. Host powers are room-scoped and capability-based. The UI must state these limits plainly.

## Safer defaults

- Chat is plain text and may be disabled when the room is created.
- Classroom preset: chat off, QomputeAI Mission Companion off, host-commit authority, single-use 15-minute invites.
- New Mission Companion seats are proposal-only.
- Joining is locked automatically when the seat cap is reached.
- No clickable user-supplied links, markdown, HTML, images, files, reactions, or audio.
- Display names are optional, bounded, escaped, and replaceable by neutral seat labels.
- Generated dialogue can be hidden independently from structured Mission Companion proposals.

## Host capabilities

The host can:

- Lock or unlock new joins
- Create/revoke invites and inspect non-secret metadata such as role, expiry, and use count
- Assign/revoke roles and direct-action scopes
- Require host commit or designate a turn owner
- Pause authoritative game actions
- Disable chat for the whole room
- Mute a seat's chat/proposals
- Remove a seat and revoke its capability
- Disable or remove the QomputeAI Mission Companion seat
- Hide generated Mission Companion dialogue room-wide
- Close the room and request deletion
- Export a bounded moderation record locally

Every host action is confirmed when destructive, committed as an ordered room-control event, and visible to current participants. The host cannot edit another participant's message to change its meaning or rewrite authoritative game history.

## Participant controls

Each participant can:

- Leave immediately
- Mute a seat locally
- Hide all chat or Mission Companion dialogue locally
- Report a message to the host inside the room without sending it to a central service
- View current authority mode, host label, Mission Companion scope, and chat status
- Copy/export a bounded local record of selected messages and event IDs
- Clear their local room capability/cache

A local mute takes effect immediately and does not require host approval. It does not remove authoritative game events.

## Content handling

Chat, display names, proposal rationales, and Mission Companion dialogue:

- Render as plain text with Unicode normalization appropriate for display
- Have byte, scalar, line, and rate bounds
- Cannot contain executable markup
- Do not become action IDs, parameters, permissions, or model instructions
- Are excluded from final replay by default
- May be retained only for the room lifetime under the privacy policy

The initial release should not attempt opaque automated content classification. Filters can create false confidence and would add model/service data flows. Clear controls, small private rooms, and minimal social features are the primary protections.

## Message actions

### Mute

Stops a seat's new chat/proposals from being published. It does not remove the seat or block legal game actions unless the host separately changes authority scope.

### Remove

Revokes the seat capability, closes its sockets, and blocks reconnect. Previously committed game actions remain in history. Prior chat may remain until room expiry unless the host uses the bounded redact control described below.

### Redact from room display

For an abusive chat item, the host may replace the displayed body with a fixed tombstone while preserving event ID, sender seat, timestamp, and moderation reason code. The original body should be deleted from active room storage where feasible. Redaction never applies to authoritative game actions or changes the mission state hash.

### Pause

Stops new consequential game actions while discussion or moderation occurs. Presence, leave, local mute, and host controls remain available. Pause does not consume mission time.

### Close

Ends all joins and actions, revokes room capabilities, and starts deletion/finalization policy. Closing requires confirmation and cannot be undone.

## QomputeAI Mission Companion controls

The Mission Companion seat is always labeled. Host controls separately govern observation, proposals, generated dialogue, and direct action.

- Any participant may hide Mission Companion dialogue locally.
- The host may disable Mission Companion dialogue while keeping structured proposals.
- Revoking direct action does not require removing observation/proposal access.
- Removing the Mission Companion seat revokes its capability and stops all tool calls.
- Mission Companion output that is abusive, misleading, or repetitive can be hidden/redacted like chat without changing state.
- Mission Companion-generated text never speaks as a human participant or official mission authority.

The host cannot silently enable Mission Companion observation. Participants receive a room event/notice when a Mission Companion seat joins or its scope expands.

## Evidence and reporting

There is no central report intake in the initial release because there are no accounts, public discovery, or moderation staff. “Report to host” is a room-local signal.

A local moderation export may include:

- Room ID hash and rules/content version
- Selected message/event IDs and displayed text
- Seat aliases/roles
- Host actions and revision/timestamps

It excludes capabilities, IP addresses, hidden random state, unrelated chat, local device data, and QiChat adapter memory. The person exporting controls where the file goes.

If a public room directory, account system, or central reporting service is ever proposed, it requires a separate privacy, abuse, staffing, appeal, and legal specification before implementation.

## Abuse cases and responses

| Case | Immediate response | Durable response |
|---|---|---|
| Spam/flood | Automatic rate limit; local mute | Host mute/remove |
| Offensive display name | Neutral seat label locally | Host rename-to-seat-label or remove |
| Harassing chat | Local mute; report to host | Host redact/mute/remove |
| Griefing with legal game actions | Pause | Revoke role/delegation; host-commit mode; remove |
| Illegal/fabricated action client | Reject automatically | Rate limit/remove; security review if validator issue |
| QomputeAI Mission Companion repeats or hallucinates | Hide dialogue; proposal ignored | Disable dialogue/proposals/direct action or remove the Mission Companion |
| Leaked invite | Lock joins | Revoke/regenerate invite; remove unknown seat |
| Host abuse | Leave, local export if safe | No central adjudication; do not rejoin with that host |

## Accessibility

Moderation controls must be keyboard and screen-reader operable. Notices identify who acted, what changed, and whether mission actions are paused. Color is not the sole signal. Mute, leave, and Hide Mission Companion dialogue controls remain reachable without navigating through abusive content.

## Acceptance criteria

- Chat-disabled rooms expose no chat composer and reject chat envelopes server-side.
- Local mute, leave, and Hide Mission Companion dialogue work without host cooperation.
- Removed/revoked seats cannot publish or reconnect.
- Host actions are ordered, attributed, visible, and reconnect-safe.
- Redaction cannot alter authoritative mission events or replay determinism.
- User text never renders as HTML or creates a game action.
- Flood tests stay within CPU/storage/queue bounds and do not corrupt room state.
- Classroom preset starts with the documented restrictive defaults.
