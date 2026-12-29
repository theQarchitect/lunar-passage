import type { ClientMessage, GameAction } from "../../../protocol/src/types.ts";

export const LIMITS = {
  messageBytes: 16 * 1024,
  displayNameChars: 40,
  eventHistory: 100,
  messagesPerWindow: 30,
  rateWindowMs: 10_000,
  inviteMinSeconds: 30,
  inviteMaxSeconds: 24 * 60 * 60,
  replayMaxEvents: 10_000,
} as const;

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const exactKeys = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).length === keys.length && keys.every((key) => key in value);

export function isStableId(value: unknown): value is string {
  return typeof value === "string" && ID.test(value);
}

export function parseDisplayName(value: unknown): string {
  if (typeof value !== "string") throw new ProtocolError(400, "invalid_display_name", "displayName must be a string");
  const name = value.trim();
  if (!name || [...name].length > LIMITS.displayNameChars || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new ProtocolError(400, "invalid_display_name", `displayName must be 1-${LIMITS.displayNameChars} visible characters`);
  }
  return name;
}

export function parseAction(value: unknown): GameAction {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ProtocolError(400, "invalid_action", "action must be an object");
  const action = value as Record<string, unknown>;
  if (action.kind === "pass" && exactKeys(action, ["kind"])) return { kind: "pass" };
  if (action.kind === "score" && exactKeys(action, ["kind", "points"]) && Number.isInteger(action.points) && Number(action.points) >= 1 && Number(action.points) <= 3) {
    return { kind: "score", points: action.points as 1 | 2 | 3 };
  }
  throw new ProtocolError(400, "invalid_action", "action is not in the v1 schema");
}

export function parseClientMessage(raw: string): ClientMessage {
  if (new TextEncoder().encode(raw).byteLength > LIMITS.messageBytes) throw new ProtocolError(413, "message_too_large", "message exceeds 16 KiB");
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new ProtocolError(400, "invalid_json", "message must be JSON"); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ProtocolError(400, "invalid_message", "message must be an object");
  const msg = value as Record<string, unknown>;
  if (!isStableId(msg.id)) throw new ProtocolError(400, "invalid_id", "id must be 1-64 URL-safe characters");
  if (msg.type === "command" && exactKeys(msg, ["type", "id", "expectedRevision", "action"])) {
    return { type: "command", id: msg.id, expectedRevision: parseRevision(msg.expectedRevision), action: parseAction(msg.action) };
  }
  if (["ai.observe", "ai.legal_actions", "ai.propose"].includes(String(msg.type)) && exactKeys(msg, ["type", "id"])) return msg as unknown as ClientMessage;
  if (msg.type === "ai.act" && exactKeys(msg, ["type", "id", "proposalId", "expectedRevision"]) && isStableId(msg.proposalId)) {
    return { type: "ai.act", id: msg.id, proposalId: msg.proposalId, expectedRevision: parseRevision(msg.expectedRevision) };
  }
  throw new ProtocolError(400, "invalid_message", "message does not match protocol v1");
}

export function parseRevision(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) < 0) throw new ProtocolError(400, "invalid_revision", "expectedRevision must be a non-negative safe integer");
  return Number(value);
}

export class ProtocolError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly revision?: number) { super(message); }
}
