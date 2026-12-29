import { randomToken, INVITE_CAPABILITY, ROOM_ID } from "./crypto.ts";
import { parseDisplayName, ProtocolError } from "./schema.ts";
export { Room } from "./room.ts";

export interface Env {
  ROOMS: DurableObjectNamespace;
  REPLAYS: R2Bucket;
}

const SECURITY_HEADERS = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
} as const;

function json(value: unknown, status = 200, headers: HeadersInit = {}): Response {
  return Response.json(value, { status, headers: { ...SECURITY_HEADERS, ...headers } });
}

async function boundedJson(request: Request, maxBytes = 4096): Promise<Record<string, unknown>> {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > maxBytes) throw new ProtocolError(413, "body_too_large", "request body is too large");
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > maxBytes) throw new ProtocolError(413, "body_too_large", "request body is too large");
  let value: unknown;
  try { value = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new ProtocolError(400, "invalid_json", "request body must be JSON"); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ProtocolError(400, "invalid_body", "request body must be an object");
  return value as Record<string, unknown>;
}

function roomStub(env: Env, roomId: string): DurableObjectStub {
  return env.ROOMS.get(env.ROOMS.idFromName(roomId));
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "POST" && url.pathname === "/api/rooms") {
    const body = await boundedJson(request);
    const displayName = parseDisplayName(body.displayName ?? "Host");
    const roomId = randomToken(16);
    const sessionToken = randomToken(24);
    const response = await roomStub(env, roomId).fetch("https://room.internal/internal/create", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roomId, sessionToken, displayName }),
    });
    const created = await response.json<Record<string, unknown>>();
    return json({ ...created, sessionToken, wsPath: `/api/rooms/${roomId}/ws?session=${sessionToken}` }, response.status);
  }

  const join = url.pathname.match(/^\/api\/join\/([^/]+)$/);
  if (request.method === "POST" && join) {
    const match = INVITE_CAPABILITY.exec(decodeURIComponent(join[1]));
    if (!match) return json({ error: "invalid_invite", message: "invalid invite capability" }, 400);
    const body = await boundedJson(request);
    const displayName = parseDisplayName(body.displayName ?? "Member");
    const sessionToken = randomToken(24);
    const response = await roomStub(env, match[1]).fetch("https://room.internal/internal/join", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ inviteSecret: match[2], sessionToken, displayName }),
    });
    const joined = await response.json<Record<string, unknown>>();
    return json(response.ok ? { ...joined, sessionToken, wsPath: `/api/rooms/${match[1]}/ws?session=${sessionToken}` } : joined, response.status);
  }

  const roomRoute = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9_-]{22})(?:\/|$)/);
  if (roomRoute && ROOM_ID.test(roomRoute[1])) return roomStub(env, roomRoute[1]).fetch(request);

  if (url.pathname === "/health") return json({ ok: true, protocolVersion: 1, mode: "local" });
  return json({ error: "not_found", message: "not found" }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try { return await route(request, env); }
    catch (error) {
      if (error instanceof ProtocolError) return json({ error: error.code, message: error.message, revision: error.revision }, error.status);
      console.error("request failed", error instanceof Error ? error.message : "unknown error");
      return json({ error: "internal_error", message: "internal error" }, 500);
    }
  },
};
