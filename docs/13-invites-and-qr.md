# Invites and QR join flow

## Security model

A room invite is a bearer capability. Anyone who possesses an unexpired, unrevoked token can use it within its role and use limits. The service has no account system, so it cannot prove a person's identity or recover a lost capability.

The design therefore uses narrow, opaque, expiring, use-limited, and revocable invites. Room IDs and display names are not credentials.

## Token properties

- Generate invite tokens with at least 192 bits from a cryptographically secure random source.
- Encode tokens with URL-safe base64 without meaningful fields.
- Never derive a token from room ID, display name, time, or a short code.
- Store only a hash/derived verifier in the room Durable Object.
- Compare verifiers in constant time.
- Never place raw tokens in logs, analytics, error text, replay files, or R2 keys.
- A participant invite has a role scope, kind, expiry, maximum uses, and revocation timestamp.
- A QomputeAI Mission Companion invite uses the distinct internal `ai` kind and cannot join as a human operator.
- The host capability and participant invites use separate token domains so one cannot be substituted for another.

Recommended defaults:

| Invite kind | Default expiry | Default uses | Maximum |
|---|---:|---:|---:|
| Human participant | 30 minutes | 1 | 4 uses only by explicit host choice |
| QomputeAI Mission Companion | 15 minutes | 1 | 1 |
| Replay view | 7 days | bounded downloads | host-selected retention cap |

The host may shorten an expiry or revoke immediately. Extending an invite creates a new token rather than editing secret material in place.

## Link shape

Use a non-secret opaque room route and keep the invite token in the URL fragment:

```text
https://game.example/join/<opaque-room-id>#invite=<opaque-token>
```

The fragment is not sent in the initial HTTP request or ordinary `Referer` headers. The join page reads it locally, clears it from the visible URL/history with `history.replaceState`, then exchanges it in a same-origin HTTPS request to that room Durable Object.

This reduces accidental disclosure but does not make the browser safe from malicious extensions, screenshots, clipboard history, or same-page script compromise. A strict CSP, no third-party scripts, and short expiry remain required.

The exchange returns a new seat capability. The invite token is no longer used for game commands. Single-use invites are consumed atomically with seat creation.

## Host flow

1. Host chooses participant kind and role scope.
2. Room creates an invite record and returns the raw token once.
3. Host UI shows expiry, use count, role, and a revoke button.
4. The browser constructs the join URL and renders its QR code locally.
5. Host may copy or share the link through a channel of their choice.
6. On successful exchange, the host sees the new seat and invite use count.
7. Host can revoke unused invites or remove a joined seat.

The service does not email, text, post, or otherwise send an invite. No contact list is uploaded.

## Local QR rendering

The QR image is generated entirely in the host browser from the invite URL. The URL is never sent to a QR API, image service, analytics endpoint, or R2.

Requirements:

- Use a pinned, bundled QR encoder with no network calls.
- Encode the exact URL; do not use a third-party shortener.
- Render to local SVG or canvas and provide a text-copy alternative.
- Do not include the token in accessible alt text, DOM labels, filenames, or download metadata.
- Mark the QR as sensitive and show its expiry.
- Hide or regenerate it when the host revokes the invite.
- Clear temporary pixel/canvas references when the invite dialog closes where practical.
- Use sufficient quiet zone, contrast, and size; never rely on color alone.

The accessible interface announces “Sensitive room invite QR, expires in …” and offers Copy link, Hide QR, Regenerate, and Revoke. It does not read the token aloud by default.

## Join flow

1. Join page validates route and fragment length before decoding.
2. It removes the fragment from browser history promptly.
3. It sends room ID, invite token, protocol version, and optional bounded display name to the exchange endpoint.
4. The room verifies status, expiry, revocation, kind, role, uses, and rate limits in one transaction.
5. The room increments use count and creates a random seat capability atomically.
6. The client stores the seat capability in session-scoped browser storage by default.
7. The client opens the authenticated room WebSocket and receives lobby/current state.
8. On failure, the UI shows a stable generic reason without echoing the token.

“Remember this room on this device” may store the seat capability in local IndexedDB only after explicit opt-in. The UI explains that anyone with access to that browser profile can rejoin as that seat.

## Revocation semantics

- Revoking an unused invite prevents future exchanges immediately.
- Revoking an invite does not automatically remove seats already created from a multi-use invite; the host removes those seats separately.
- Removing a seat revokes its seat capability and closes associated sockets.
- Revoking a Mission Companion invite prevents a new QomputeAI Mission Companion seat; disabling/removing the current Mission Companion seat ends its direct-action capability.
- Closing a room revokes all room capabilities.
- A revoked capability cannot be restored. Create a new invite instead.

A connection already processing an action may finish only if revocation and command validation serialize after it. The ordered event log makes the outcome visible. After revocation commits, later commands fail.

## Abuse and enumeration controls

- Opaque room IDs have at least 128 bits of entropy.
- Unknown room, expired invite, revoked invite, and wrong token return comparable public responses and timing where practical.
- Exchange attempts have per-room and coarse network rate limits.
- Request bodies and tokens have strict maximum lengths.
- Failed exchanges do not reveal role, host label, participant list, room status detail, or expiry.
- A host may lock joining without closing active seats.
- No human-readable fallback PIN is provided in the first release because short PINs materially weaken the bearer model.

## Clipboard and sharing warnings

The UI states:

- The link grants room access until used, expired, or revoked.
- Share it only with intended participants.
- Messaging apps and managed devices may retain copied links.
- Regenerate/revoke after accidental sharing.
- A QR visible on screen can be photographed.

## Invite acceptance tests

- Tokens meet entropy and encoding requirements and never appear in application logs.
- Single-use exchange is atomic under concurrent scans.
- Expired, revoked, overused, wrong-kind, and oversized tokens fail without creating seats.
- QR generation performs no network request and matches the copyable URL.
- The token fragment is removed from visible history before room UI loads.
- Revoked seat capabilities cannot send WebSocket commands or reconnect.
- Keyboard and screen-reader users can create, hide, copy, regenerate, revoke, and consume invites.
