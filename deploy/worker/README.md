# Lunar Passage local realtime Worker

A local-only Cloudflare Worker slice with one SQLite-backed Durable Object per room, hibernatable WebSockets, capability-based host/member access, a deterministic fake QomputeAI Mission Companion provider, and finalized replay storage in R2.

No production route, account ID, credential, remote model, external QR request, auth provider, billing, analytics, or telemetry is configured. `wrangler.jsonc` uses placeholder names and disables `workers.dev` deployment. Do not deploy this slice as-is.

## Commands

Requires a current Node.js release supported by Wrangler.

```sh
npm install
npm run check
npm test
npm run dev
```

`npm run dev` expands to `wrangler dev --local`. Wrangler supplies local SQLite Durable Object and R2 persistence. Open `http://localhost:8787/health` to verify the local Worker.

## Main routes

- `POST /api/rooms`
- `GET /api/rooms/:roomId/ws?session=:reconnectCapability`
- `GET /api/rooms/:roomId/snapshot`
- `POST /api/rooms/:roomId/invites`
- `POST /api/rooms/:roomId/invites/:inviteId/revoke`
- `GET /api/rooms/:roomId/invites/:inviteId/qr-payload`
- `POST /api/join/:opaqueCapability`
- `POST /api/rooms/:roomId/controls`
- `POST /api/rooms/:roomId/ai/{observe,legal-actions,propose,act}`

Send room session capabilities as `Authorization: Bearer <capability>` for HTTP requests. See `../../protocol/README.md` for message and QR contracts.

R2 is accessed only by the host `finalize` control. Before finalization, room state and the ordered event log remain in the room Durable Object's SQLite storage.
