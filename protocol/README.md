# Lunar Passage realtime protocol v1

This directory is the transport contract for the local Cloudflare Worker slice. It contains no deployment identifiers or credentials.

## Capabilities and roles

`POST /api/rooms` creates one room and returns a host session capability. The host creates a short-lived, single-use member invite at `POST /api/rooms/:roomId/invites`. The returned `joinUrl` contains an opaque, unguessable capability. Clients must treat the whole URL as secret and must not parse or log it.

`POST /api/join/:capability` consumes an invite and returns a stable participant ID plus a reconnect session capability. Session capabilities authorize room HTTP operations and WebSocket connections. The local slice has no external auth provider.

Host-only operations are invite creation/revocation, room locking/unlocking, member removal, QomputeAI Mission Companion proposal approval, and replay finalization. A room lock prevents new joins. Finalization makes the room immutable.

## QR contract

`GET /api/rooms/:roomId/invites/:inviteId/qr-payload` returns:

```json
{
  "mediaType": "text/plain",
  "payload": "http://local.invalid/api/join/<opaque-capability>"
}
```

The browser may render `payload` with a locally bundled QR encoder. The Worker never contacts a QR service. Responses containing capabilities use `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.

## WebSocket

Connect to the returned `wsPath`. The local browser contract puts the reconnect capability in the `session` query parameter because the WebSocket browser API cannot set an Authorization header. Do not send that URL to logs or third parties. On every connection the server sends a complete `snapshot`, including the current revision, engine state, participants, and bounded recent event history.

Client messages are UTF-8 JSON, at most 16 KiB, and match the `ClientMessage` union in `src/types.ts`. IDs are stable caller-generated identifiers of 1–64 URL-safe characters. Mutations carry `expectedRevision`; a stale mutation receives `revision_conflict` and must reconnect or use the supplied current revision. The server applies a per-participant fixed-window limit and closes persistently abusive WebSockets.

Every accepted mutation appends exactly one ordered event with the next room revision. Duplicate client IDs are idempotent and return the original event.

## QomputeAI Mission Companion

The QomputeAI Mission Companion uses the same operations over WebSocket (`ai.observe`, `ai.legal_actions`, `ai.propose`, `ai.act`) and HTTP:

- `POST /api/rooms/:roomId/ai/observe`
- `POST /api/rooms/:roomId/ai/legal-actions`
- `POST /api/rooms/:roomId/ai/propose`
- `POST /api/rooms/:roomId/ai/act`

Observe and legal-actions are read-only. Propose records a deterministic proposal at a room revision. Only the host can approve it with `ai.act`; approval fails if the proposal or expected room revision is stale. The local implementation uses a deterministic fake Mission Companion provider and makes no remote model call.

The additive `companionLabel` response metadata is always `QomputeAI Mission Companion`; player-facing clients use it for observations, legal actions, and proposals. Stable `ai.*` operation and event IDs remain unchanged for wire compatibility.

## Engine boundary

The Worker depends on `GameEngine`, not a concrete Blood implementation. `StrictFakeGameEngine` provides deterministic local behavior. `BloodWasmGameEngine` is an explicit fail-closed adapter boundary: construction requires the expected Wasm exports, and its methods remain unavailable until authoritative state/action serialization is integrated.
