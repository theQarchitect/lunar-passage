export const PROTOCOL_VERSION = 1 as const;
export const QOMPUTEAI_MISSION_COMPANION_LABEL = "QomputeAI Mission Companion" as const;

export type StableId = string;
export type Role = "host" | "member";

export type GameAction =
  | { kind: "pass" }
  | { kind: "score"; points: 1 | 2 | 3 };

export type ClientMessage =
  | { type: "command"; id: StableId; expectedRevision: number; action: GameAction }
  | { type: "ai.observe"; id: StableId }
  | { type: "ai.legal_actions"; id: StableId }
  | { type: "ai.propose"; id: StableId }
  | { type: "ai.act"; id: StableId; proposalId: StableId; expectedRevision: number };

export interface RoomEvent {
  revision: number;
  id: StableId;
  type: string;
  actorId: StableId;
  payload: unknown;
  createdAt: number;
}

export interface SnapshotMessage {
  type: "snapshot";
  protocolVersion: typeof PROTOCOL_VERSION;
  roomId: StableId;
  participantId: StableId;
  role: Role;
  revision: number;
  locked: boolean;
  finalized: boolean;
  game: unknown;
  participants: Array<{ id: StableId; role: Role; displayName: string }>;
  events: RoomEvent[];
}

export type ServerMessage =
  | SnapshotMessage
  | { type: "event"; event: RoomEvent }
  | { type: "presence"; participantId: StableId; present: boolean }
  | { type: "ai.observation"; companionLabel: typeof QOMPUTEAI_MISSION_COMPANION_LABEL; requestId: StableId; revision: number; observation: unknown }
  | { type: "ai.legal_actions"; companionLabel: typeof QOMPUTEAI_MISSION_COMPANION_LABEL; requestId: StableId; revision: number; actions: GameAction[] }
  | { type: "ai.proposal"; companionLabel: typeof QOMPUTEAI_MISSION_COMPANION_LABEL; requestId: StableId; revision: number; proposalId: StableId; action: GameAction }
  | { type: "error"; requestId?: StableId; code: string; message: string; revision?: number };

export interface CreateRoomResponse {
  protocolVersion: typeof PROTOCOL_VERSION;
  roomId: StableId;
  participantId: StableId;
  role: "host";
  sessionToken: string;
  revision: number;
  wsPath: string;
}

export interface CreateInviteResponse {
  inviteId: StableId;
  expiresAt: number;
  joinUrl: string;
  qrPayloadPath: string;
}
