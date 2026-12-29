import type { Env } from "./index.ts";
import type { ClientMessage, GameAction, RoomEvent } from "../../../protocol/src/types.ts";
import { QOMPUTEAI_MISSION_COMPANION_LABEL } from "../../../protocol/src/types.ts";
import { randomToken, tokenHash } from "./crypto.ts";
import { DeterministicFakeProvider, StrictFakeGameEngine } from "./engine.ts";
import { isStableId, LIMITS, parseAction, parseClientMessage, parseDisplayName, parseRevision, ProtocolError } from "./schema.ts";

type Role = "host" | "member";
type Participant = { id: string; role: Role; display_name: string; active: number };
type RoomRow = { room_id: string; revision: number; state_json: string; locked: number; finalized: number; finalizing: number; created_at: number };
type SocketAttachment = { participantId: string; role: Role; windowStarted: number; count: number; violations: number };

const engine = new StrictFakeGameEngine();
const teammate = new DeterministicFakeProvider();
const NO_STORE = { "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };

const schema = `
CREATE TABLE IF NOT EXISTS room (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1), room_id TEXT NOT NULL UNIQUE,
  revision INTEGER NOT NULL, state_json TEXT NOT NULL, locked INTEGER NOT NULL DEFAULT 0,
  finalized INTEGER NOT NULL DEFAULT 0, finalizing INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS participants (
  id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('host','member')),
  display_name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1,
  joined_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY, secret TEXT NOT NULL UNIQUE, secret_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0,
  uses INTEGER NOT NULL DEFAULT 0, max_uses INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  revision INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, type TEXT NOT NULL,
  actor_id TEXT NOT NULL, payload_json TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, action_json TEXT NOT NULL,
  created_revision INTEGER NOT NULL, acted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS rate_limits (
  participant_id TEXT PRIMARY KEY, window_started INTEGER NOT NULL, count INTEGER NOT NULL
);
`;

function rows<T>(cursor: SqlStorageCursor<Record<string, SqlStorageValue>>): T[] { return [...cursor] as unknown as T[]; }
function first<T>(cursor: SqlStorageCursor<Record<string, SqlStorageValue>>): T | undefined { return rows<T>(cursor)[0]; }
function json(value: unknown, status = 200): Response { return Response.json(value, { status, headers: NO_STORE }); }
function publicEvent(row: Record<string, unknown>): RoomEvent {
  return {
    revision: Number(row.revision), id: String(row.id), type: String(row.type), actorId: String(row.actor_id),
    payload: JSON.parse(String(row.payload_json)), createdAt: Number(row.created_at),
  };
}

export class Room {
  private readonly sql: SqlStorage;
  constructor(private readonly ctx: DurableObjectState, private readonly env: Env) {
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => { this.sql.exec(schema); });
  }

  async fetch(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      if (url.pathname === "/internal/create" && request.method === "POST") return await this.create(request);
      if (url.pathname === "/internal/join" && request.method === "POST") return await this.join(request);
      const roomId = this.room()?.room_id;
      const match = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9_-]{22})(?:\/(.*))?$/);
      if (!roomId || !match || match[1] !== roomId) return json({ error: "not_found", message: "room not found" }, 404);
      const tail = match[2] ?? "";
      if (tail === "ws" && request.method === "GET") return await this.connect(request);
      const participant = await this.authorize(request);
      if (!participant) return json({ error: "unauthorized", message: "valid room session required" }, 401);
      if (request.method !== "GET" && !this.allowHttp(participant.id, Date.now())) return json({ error: "rate_limited", message: "rate limit exceeded" }, 429);
      if (tail === "snapshot" && request.method === "GET") return json(this.snapshot(participant));
      if (tail === "invites" && request.method === "POST") return await this.createInvite(request, participant);
      const invite = tail.match(/^invites\/([A-Za-z0-9_-]{22})(?:\/(revoke|qr-payload))?$/);
      if (invite?.[2] === "revoke" && request.method === "POST") return this.revokeInvite(invite[1], request, participant);
      if (invite?.[2] === "qr-payload" && request.method === "GET") return this.qrPayload(invite[1], request, participant);
      if (tail === "controls" && request.method === "POST") return await this.control(request, participant);
      const ai = tail.match(/^ai\/(observe|legal-actions|propose|act)$/);
      if (ai && request.method === "POST") return await this.aiHttp(ai[1], request, participant);
      return json({ error: "not_found", message: "not found" }, 404);
    } catch (error) { return this.errorResponse(error); }
  }

  private room(): RoomRow | undefined { return first<RoomRow>(this.sql.exec("SELECT * FROM room WHERE singleton = 1")); }

  private async body(request: Request, max = 4096): Promise<Record<string, unknown>> {
    const length = Number(request.headers.get("content-length") || 0);
    if (length > max) throw new ProtocolError(413, "body_too_large", "request body is too large");
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > max) throw new ProtocolError(413, "body_too_large", "request body is too large");
    let value: unknown;
    try { value = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new ProtocolError(400, "invalid_json", "request body must be JSON"); }
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new ProtocolError(400, "invalid_body", "request body must be an object");
    return value as Record<string, unknown>;
  }

  private async create(request: Request): Promise<Response> {
    if (this.room()) return json({ error: "room_exists", message: "room already exists" }, 409);
    const body = await this.body(request);
    const roomId = String(body.roomId ?? ""), sessionToken = String(body.sessionToken ?? ""), displayName = parseDisplayName(body.displayName);
    if (!/^[A-Za-z0-9_-]{22}$/.test(roomId) || !/^[A-Za-z0-9_-]{32}$/.test(sessionToken)) throw new ProtocolError(400, "invalid_create", "invalid room creation data");
    const now = Date.now(), hostId = randomToken(16), hash = await tokenHash(sessionToken);
    this.sql.exec("INSERT INTO room VALUES (1, ?, 0, ?, 0, 0, 0, ?)", roomId, JSON.stringify(engine.initialState()), now);
    this.sql.exec("INSERT INTO participants VALUES (?, 'host', ?, ?, 1, ?)", hostId, displayName, hash, now);
    const event = this.append("room_created", "room.created", hostId, { engine: engine.kind }, now);
    return json({ protocolVersion: 1, roomId, participantId: hostId, role: "host", revision: event.revision }, 201);
  }

  private async join(request: Request): Promise<Response> {
    const room = this.room();
    if (!room) return json({ error: "not_found", message: "room not found" }, 404);
    if (room.locked || room.finalized || room.finalizing) return json({ error: room.finalized ? "finalized" : room.finalizing ? "finalizing" : "locked", message: "room is not accepting joins" }, 423);
    const body = await this.body(request);
    const secret = String(body.inviteSecret ?? ""), sessionToken = String(body.sessionToken ?? ""), displayName = parseDisplayName(body.displayName);
    if (!/^[A-Za-z0-9_-]{32}$/.test(secret) || !/^[A-Za-z0-9_-]{32}$/.test(sessionToken)) throw new ProtocolError(400, "invalid_join", "invalid join data");
    const secretHash = await tokenHash(secret);
    const invite = first<{ id: string; expires_at: number; revoked: number; uses: number; max_uses: number }>(this.sql.exec("SELECT id, expires_at, revoked, uses, max_uses FROM invites WHERE secret_hash = ?", secretHash));
    const now = Date.now();
    if (!invite) return json({ error: "invalid_invite", message: "invalid invite capability" }, 404);
    if (invite.revoked) return json({ error: "revoked_invite", message: "invite was revoked" }, 410);
    if (invite.expires_at <= now) return json({ error: "expired_invite", message: "invite expired" }, 410);
    if (invite.uses >= invite.max_uses) return json({ error: "used_invite", message: "invite was already used" }, 410);
    const participantId = randomToken(16), sessionHash = await tokenHash(sessionToken);
    this.sql.exec("UPDATE invites SET uses = uses + 1 WHERE id = ?", invite.id);
    this.sql.exec("INSERT INTO participants VALUES (?, 'member', ?, ?, 1, ?)", participantId, displayName, sessionHash, now);
    const event = this.append(`join_${participantId}`, "participant.joined", participantId, { participantId, role: "member", displayName }, now);
    this.broadcast({ type: "event", event });
    return json({ protocolVersion: 1, roomId: room.room_id, participantId, role: "member", revision: event.revision }, 201);
  }

  private async authorize(request: Request): Promise<Participant | undefined> {
    const url = new URL(request.url);
    const bearer = request.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{32})$/)?.[1];
    const query = url.searchParams.get("session");
    const token = bearer ?? (query && /^[A-Za-z0-9_-]{32}$/.test(query) ? query : undefined);
    if (!token) return undefined;
    const hash = await tokenHash(token);
    return first<Participant>(this.sql.exec("SELECT id, role, display_name, active FROM participants WHERE token_hash = ? AND active = 1", hash));
  }

  private allowHttp(participantId: string, now: number): boolean {
    const current = first<{ window_started: number; count: number }>(this.sql.exec("SELECT window_started, count FROM rate_limits WHERE participant_id = ?", participantId));
    if (!current || now - current.window_started >= LIMITS.rateWindowMs) {
      this.sql.exec("INSERT INTO rate_limits VALUES (?, ?, 1) ON CONFLICT(participant_id) DO UPDATE SET window_started=excluded.window_started, count=1", participantId, now);
      return true;
    }
    this.sql.exec("UPDATE rate_limits SET count=count+1 WHERE participant_id=?", participantId);
    return current.count < LIMITS.messagesPerWindow;
  }

  private requireHost(participant: Participant): void {
    if (participant.role !== "host") throw new ProtocolError(403, "host_required", "host role required");
  }

  private requireMutable(): RoomRow {
    const room = this.room();
    if (!room) throw new ProtocolError(404, "not_found", "room not found");
    if (room.finalized) throw new ProtocolError(409, "finalized", "room is finalized", room.revision);
    if (room.finalizing) throw new ProtocolError(409, "finalizing", "room finalization is in progress", room.revision);
    return room;
  }

  private async createInvite(request: Request, participant: Participant): Promise<Response> {
    this.requireHost(participant); const room = this.requireMutable();
    const body = await this.body(request);
    const ttlSeconds = body.ttlSeconds === undefined ? 600 : Number(body.ttlSeconds);
    if (!Number.isInteger(ttlSeconds) || ttlSeconds < LIMITS.inviteMinSeconds || ttlSeconds > LIMITS.inviteMaxSeconds) throw new ProtocolError(400, "invalid_ttl", "ttlSeconds is outside the allowed range");
    const inviteId = randomToken(16), secret = randomToken(24), hash = await tokenHash(secret), now = Date.now(), expiresAt = now + ttlSeconds * 1000;
    this.sql.exec("INSERT INTO invites VALUES (?, ?, ?, ?, 0, 0, 1, ?)", inviteId, secret, hash, expiresAt, now);
    const event = this.append(`invite_${inviteId}`, "invite.created", participant.id, { inviteId, expiresAt }, now);
    this.broadcast({ type: "event", event });
    const origin = new URL(request.url).origin, joinUrl = `${origin}/api/join/${room.room_id}.${secret}`;
    return json({ inviteId, expiresAt, joinUrl, qrPayloadPath: `/api/rooms/${room.room_id}/invites/${inviteId}/qr-payload`, revision: event.revision }, 201);
  }

  private async requestId(request: Request): Promise<string> {
    const body = await this.body(request);
    if (!isStableId(body.requestId)) throw new ProtocolError(400, "invalid_id", "requestId must be a stable URL-safe ID");
    return body.requestId;
  }

  private revokeInvite(inviteId: string, request: Request, participant: Participant): Response {
    this.requireHost(participant); this.requireMutable();
    const found = first<{ revoked: number }>(this.sql.exec("SELECT revoked FROM invites WHERE id=?", inviteId));
    if (!found) return json({ error: "not_found", message: "invite not found" }, 404);
    if (!found.revoked) this.sql.exec("UPDATE invites SET revoked=1 WHERE id=?", inviteId);
    const event = this.append(`revoke_${inviteId}`, "invite.revoked", participant.id, { inviteId }, Date.now());
    this.broadcast({ type: "event", event });
    return json({ ok: true, revision: event.revision });
  }

  private qrPayload(inviteId: string, request: Request, participant: Participant): Response {
    this.requireHost(participant);
    const room = this.room()!;
    const invite = first<{ secret: string; expires_at: number; revoked: number }>(this.sql.exec("SELECT secret, expires_at, revoked FROM invites WHERE id=?", inviteId));
    if (!invite) return json({ error: "not_found", message: "invite not found" }, 404);
    if (invite.revoked || invite.expires_at <= Date.now()) return json({ error: "unavailable_invite", message: "invite is no longer available" }, 410);
    return json({ mediaType: "text/plain", payload: `${new URL(request.url).origin}/api/join/${room.room_id}.${invite.secret}`, expiresAt: invite.expires_at });
  }

  private async control(request: Request, participant: Participant): Promise<Response> {
    this.requireHost(participant); const room = this.requireMutable(), body = await this.body(request);
    if (!isStableId(body.requestId)) throw new ProtocolError(400, "invalid_id", "requestId must be stable");
    const existing = this.eventById(body.requestId); if (existing) return json({ event: existing, deduplicated: true });
    const action = body.action, now = Date.now(); let event: RoomEvent;
    if (action === "lock" || action === "unlock") {
      const locked = action === "lock" ? 1 : 0;
      this.sql.exec("UPDATE room SET locked=? WHERE singleton=1", locked);
      event = this.append(body.requestId, `room.${action}ed`, participant.id, { locked: Boolean(locked) }, now);
    } else if (action === "kick") {
      if (!isStableId(body.participantId)) throw new ProtocolError(400, "invalid_participant", "participantId is required");
      const target = first<Participant>(this.sql.exec("SELECT id, role, display_name, active FROM participants WHERE id=?", body.participantId));
      if (!target || target.role === "host") throw new ProtocolError(400, "invalid_participant", "only an active member may be removed");
      this.sql.exec("UPDATE participants SET active=0 WHERE id=?", target.id);
      for (const ws of this.ctx.getWebSockets(`p:${target.id}`)) try { ws.close(4003, "removed by host"); } catch { /* closing */ }
      event = this.append(body.requestId, "participant.removed", participant.id, { participantId: target.id }, now);
    } else if (action === "finalize") {
      return await this.finalize(body.requestId, participant, room);
    } else throw new ProtocolError(400, "invalid_control", "unknown host control");
    this.broadcast({ type: "event", event });
    return json({ event });
  }

  private async finalize(requestId: string, participant: Participant, room: RoomRow): Promise<Response> {
    if (!this.env.REPLAYS) throw new ProtocolError(503, "replay_storage_unavailable", "replay storage is unavailable");
    const revision = room.revision + 1, now = Date.now();
    const finalEvent: RoomEvent = { revision, id: requestId, type: "room.finalized", actorId: participant.id, payload: {}, createdAt: now };
    const prior = rows<Record<string, unknown>>(this.sql.exec("SELECT * FROM events ORDER BY revision"));
    if (prior.length >= LIMITS.replayMaxEvents) throw new ProtocolError(413, "replay_too_large", "room event log exceeds replay limit");
    const artifact = { protocolVersion: 1, roomId: room.room_id, engine: engine.kind, finalizedAt: now, revision, game: JSON.parse(room.state_json), events: [...prior.map(publicEvent), finalEvent] };
    const key = `replays/${room.room_id}/${revision}.json`;
    this.sql.exec("UPDATE room SET finalizing=1 WHERE singleton=1");
    try {
      await this.env.REPLAYS.put(key, JSON.stringify(artifact), { httpMetadata: { contentType: "application/json" } });
    } catch (error) {
      this.sql.exec("UPDATE room SET finalizing=0 WHERE singleton=1");
      throw error;
    }
    const current = this.room()!;
    if (current.revision !== room.revision || current.finalized) {
      this.sql.exec("UPDATE room SET finalizing=0 WHERE singleton=1");
      throw new ProtocolError(409, "revision_conflict", "room changed during finalization", current.revision);
    }
    this.sql.exec("UPDATE room SET finalized=1, finalizing=0, locked=1, revision=? WHERE singleton=1", revision);
    this.sql.exec("INSERT INTO events VALUES (?, ?, ?, ?, ?, ?)", revision, requestId, finalEvent.type, participant.id, "{}", now);
    this.broadcast({ type: "event", event: finalEvent });
    return json({ event: finalEvent, replayKey: key });
  }

  private async aiHttp(operation: string, request: Request, participant: Participant): Promise<Response> {
    const body = await this.body(request);
    if (!isStableId(body.requestId)) throw new ProtocolError(400, "invalid_id", "requestId must be stable");
    let msg: ClientMessage;
    if (operation === "act") {
      if (!isStableId(body.proposalId)) throw new ProtocolError(400, "invalid_id", "proposalId must be stable");
      msg = { type: "ai.act", id: body.requestId, proposalId: body.proposalId, expectedRevision: parseRevision(body.expectedRevision) };
    } else msg = { type: `ai.${operation === "legal-actions" ? "legal_actions" : operation}` as "ai.observe", id: body.requestId };
    return json(await this.processMessage(msg, participant));
  }

  private async processMessage(message: ClientMessage, participant: Participant): Promise<unknown> {
    const room = this.room()!;
    if (message.type === "ai.observe") return { type: "ai.observation", companionLabel: QOMPUTEAI_MISSION_COMPANION_LABEL, requestId: message.id, revision: room.revision, observation: engine.observe(JSON.parse(room.state_json), participant.id) };
    if (message.type === "ai.legal_actions") return { type: "ai.legal_actions", companionLabel: QOMPUTEAI_MISSION_COMPANION_LABEL, requestId: message.id, revision: room.revision, actions: engine.legalActions(JSON.parse(room.state_json), "ai_teammate") };
    if (message.type === "ai.propose") return await this.propose(message.id, participant);
    if (message.type === "ai.act") { this.requireHost(participant); return this.actProposal(message.id, message.proposalId, message.expectedRevision, participant); }
    return this.applyCommand(message.id, message.expectedRevision, message.action, participant);
  }

  private async propose(requestId: string, participant: Participant): Promise<unknown> {
    this.requireMutable();
    const prior = first<{ id: string; action_json: string; created_revision: number }>(this.sql.exec("SELECT id, action_json, created_revision FROM proposals WHERE request_id=?", requestId));
    if (prior) return { type: "ai.proposal", companionLabel: QOMPUTEAI_MISSION_COMPANION_LABEL, requestId, revision: prior.created_revision, proposalId: prior.id, action: JSON.parse(prior.action_json), deduplicated: true };
    const before = this.room()!, state = JSON.parse(before.state_json), actions = engine.legalActions(state, "ai_teammate");
    const action = await teammate.propose(engine.observe(state, participant.id), actions, requestId);
    const current = this.room()!;
    if (current.revision !== before.revision) throw new ProtocolError(409, "revision_conflict", "room changed while proposal was prepared", current.revision);
    const proposalId = randomToken(16), event = this.append(requestId, "ai.proposed", participant.id, { proposalId, action, sourceLabel: QOMPUTEAI_MISSION_COMPANION_LABEL }, Date.now());
    this.sql.exec("INSERT INTO proposals VALUES (?, ?, ?, ?, 0)", proposalId, requestId, JSON.stringify(action), event.revision);
    this.broadcast({ type: "event", event });
    return { type: "ai.proposal", companionLabel: QOMPUTEAI_MISSION_COMPANION_LABEL, requestId, revision: event.revision, proposalId, action };
  }

  private actProposal(requestId: string, proposalId: string, expectedRevision: number, participant: Participant): unknown {
    const existing = this.eventById(requestId); if (existing) return { type: "event", event: existing, deduplicated: true };
    const room = this.requireExpected(expectedRevision);
    const proposal = first<{ action_json: string; created_revision: number; acted: number }>(this.sql.exec("SELECT action_json, created_revision, acted FROM proposals WHERE id=?", proposalId));
    if (!proposal || proposal.acted) throw new ProtocolError(409, "invalid_proposal", "proposal is missing or already acted", room.revision);
    if (proposal.created_revision !== room.revision) throw new ProtocolError(409, "stale_proposal", "proposal is stale", room.revision);
    const action = parseAction(JSON.parse(proposal.action_json)), state = engine.apply(JSON.parse(room.state_json), "ai_teammate", action);
    this.sql.exec("UPDATE proposals SET acted=1 WHERE id=?", proposalId);
    this.sql.exec("UPDATE room SET state_json=? WHERE singleton=1", JSON.stringify(state));
    const event = this.append(requestId, "ai.acted", participant.id, { proposalId, action, sourceLabel: QOMPUTEAI_MISSION_COMPANION_LABEL }, Date.now());
    this.broadcast({ type: "event", event });
    return { type: "event", event };
  }

  private applyCommand(requestId: string, expectedRevision: number, action: GameAction, participant: Participant): unknown {
    const existing = this.eventById(requestId); if (existing) return { type: "event", event: existing, deduplicated: true };
    const room = this.requireExpected(expectedRevision), state = engine.apply(JSON.parse(room.state_json), participant.id, action);
    this.sql.exec("UPDATE room SET state_json=? WHERE singleton=1", JSON.stringify(state));
    const event = this.append(requestId, "game.action", participant.id, { action }, Date.now());
    this.broadcast({ type: "event", event });
    return { type: "event", event };
  }

  private requireExpected(expected: number): RoomRow {
    const room = this.requireMutable();
    if (room.revision !== expected) throw new ProtocolError(409, "revision_conflict", "expectedRevision does not match", room.revision);
    return room;
  }

  private append(id: string, type: string, actorId: string, payload: unknown, now: number): RoomEvent {
    const existing = this.eventById(id); if (existing) return existing;
    this.sql.exec("UPDATE room SET revision=revision+1 WHERE singleton=1");
    const revision = this.room()!.revision;
    this.sql.exec("INSERT INTO events VALUES (?, ?, ?, ?, ?, ?)", revision, id, type, actorId, JSON.stringify(payload), now);
    return { revision, id, type, actorId, payload, createdAt: now };
  }

  private eventById(id: unknown): RoomEvent | undefined {
    if (typeof id !== "string") return undefined;
    const row = first<Record<string, unknown>>(this.sql.exec("SELECT * FROM events WHERE id=?", id));
    return row ? publicEvent(row) : undefined;
  }

  private snapshot(participant: Participant) {
    const room = this.room()!;
    const participants = rows<Participant>(this.sql.exec("SELECT id, role, display_name, active FROM participants WHERE active=1 ORDER BY joined_at, id"));
    const events = rows<Record<string, unknown>>(this.sql.exec("SELECT * FROM events ORDER BY revision DESC LIMIT ?", LIMITS.eventHistory)).reverse().map(publicEvent);
    return { type: "snapshot", protocolVersion: 1, roomId: room.room_id, participantId: participant.id, role: participant.role, revision: room.revision, locked: Boolean(room.locked), finalized: Boolean(room.finalized), game: JSON.parse(room.state_json), participants: participants.map((p) => ({ id: p.id, role: p.role, displayName: p.display_name })), events };
  }

  private async connect(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return json({ error: "upgrade_required", message: "WebSocket upgrade required" }, 426);
    const participant = await this.authorize(request);
    if (!participant) return json({ error: "unauthorized", message: "valid room session required" }, 401);
    const pair = new WebSocketPair(), client = pair[0], server = pair[1];
    const attachment: SocketAttachment = { participantId: participant.id, role: participant.role, windowStarted: Date.now(), count: 0, violations: 0 };
    server.serializeAttachment(attachment);
    this.ctx.acceptWebSocket(server, [`p:${participant.id}`, `role:${participant.role}`]);
    server.send(JSON.stringify(this.snapshot(participant)));
    this.broadcast({ type: "presence", participantId: participant.id, present: true }, server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, value: string | ArrayBuffer): Promise<void> {
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    if (!attachment) { ws.close(1011, "missing session"); return; }
    const now = Date.now();
    if (now - attachment.windowStarted >= LIMITS.rateWindowMs) { attachment.windowStarted = now; attachment.count = 0; attachment.violations = 0; }
    attachment.count += 1;
    if (attachment.count > LIMITS.messagesPerWindow) {
      attachment.violations += 1; ws.serializeAttachment(attachment);
      this.send(ws, { type: "error", code: "rate_limited", message: "rate limit exceeded" });
      if (attachment.violations >= 3) ws.close(1013, "rate limit exceeded");
      return;
    }
    ws.serializeAttachment(attachment);
    if (typeof value !== "string") { this.send(ws, { type: "error", code: "binary_unsupported", message: "text JSON required" }); return; }
    try {
      const participant = first<Participant>(this.sql.exec("SELECT id, role, display_name, active FROM participants WHERE id=? AND active=1", attachment.participantId));
      if (!participant) { ws.close(4003, "session inactive"); return; }
      const message = parseClientMessage(value), response = await this.processMessage(message, participant);
      if (message.type !== "command" && message.type !== "ai.act") this.send(ws, response);
    } catch (error) { this.send(ws, this.errorObject(error)); }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    if (attachment) this.broadcast({ type: "presence", participantId: attachment.participantId, present: false }, ws);
  }
  async webSocketError(ws: WebSocket): Promise<void> { await this.webSocketClose(ws); }

  private broadcast(message: unknown, except?: WebSocket): void {
    const encoded = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) if (socket !== except) try { socket.send(encoded); } catch { /* closing */ }
  }
  private send(ws: WebSocket, message: unknown): void { try { ws.send(JSON.stringify(message)); } catch { /* closing */ } }

  private errorObject(error: unknown) {
    if (error instanceof ProtocolError) return { type: "error", code: error.code, message: error.message, revision: error.revision };
    console.error("room operation failed", error instanceof Error ? error.message : "unknown error");
    return { type: "error", code: "internal_error", message: "internal error" };
  }
  private errorResponse(error: unknown): Response {
    const body = this.errorObject(error);
    return json({ error: body.code, message: body.message, revision: body.revision }, error instanceof ProtocolError ? error.status : 500);
  }
}
