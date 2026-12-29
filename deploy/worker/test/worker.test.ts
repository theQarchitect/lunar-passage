import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const worker = (exports as unknown as { default: { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> } }).default;
const testEnv = env as unknown as { REPLAYS: R2Bucket };
const origin = "http://local.invalid";

type Created = { roomId: string; participantId: string; sessionToken: string; revision: number; wsPath: string };
type Invite = { inviteId: string; expiresAt: number; joinUrl: string; qrPayloadPath: string; revision: number };
type Joined = Created & { role: "member" };

async function data<T>(response: Response): Promise<T> {
  const value = await response.json();
  if (!response.ok) throw new Error(`unexpected ${response.status}: ${JSON.stringify(value)}`);
  return value as T;
}

async function createRoom(name = "Local Host"): Promise<Created> {
  return data(await worker.fetch(`${origin}/api/rooms`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ displayName: name }),
  }));
}

const auth = (token: string) => ({ authorization: `Bearer ${token}`, "content-type": "application/json" });

async function createInvite(room: Created, ttlSeconds = 600): Promise<Invite> {
  return data(await worker.fetch(`${origin}/api/rooms/${room.roomId}/invites`, {
    method: "POST", headers: auth(room.sessionToken), body: JSON.stringify({ ttlSeconds }),
  }));
}

async function join(invite: Invite, displayName = "Member"): Promise<Joined> {
  return data(await worker.fetch(invite.joinUrl, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ displayName }),
  }));
}

function nextMessage(socket: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("timed out waiting for WebSocket message")), 2000);
    socket.addEventListener("message", (event) => { clearTimeout(timeout); resolve(JSON.parse(String(event.data))); }, { once: true });
  });
}

describe("room capabilities and ordered state", () => {
  it("creates a host, single-use opaque invite, member, and reconnect snapshot", async () => {
    const room = await createRoom();
    expect(room.roomId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(room.sessionToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(room.revision).toBe(1);

    const invite = await createInvite(room);
    expect(invite.joinUrl).toMatch(/^http:\/\/local\.invalid\/api\/join\/[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{32}$/);
    const qr = await data<{ mediaType: string; payload: string }>(await worker.fetch(`${origin}${invite.qrPayloadPath}`, { headers: auth(room.sessionToken) }));
    expect(qr).toEqual({ mediaType: "text/plain", payload: invite.joinUrl, expiresAt: invite.expiresAt });

    const member = await join(invite, "Moon Pilot");
    expect(member.role).toBe("member");
    const reused = await worker.fetch(invite.joinUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ displayName: "Second" }) });
    expect(reused.status).toBe(410);

    const snapshot = await data<any>(await worker.fetch(`${origin}/api/rooms/${room.roomId}/snapshot`, { headers: auth(member.sessionToken) }));
    expect(snapshot.type).toBe("snapshot");
    expect(snapshot.participantId).toBe(member.participantId);
    expect(snapshot.events.map((event: any) => event.revision)).toEqual([1, 2, 3]);
    expect(snapshot.participants.map((person: any) => person.role)).toEqual(["host", "member"]);
  });

  it("revokes invites and enforces lock, role, bounds, revisions, and idempotency", async () => {
    const room = await createRoom(), revoked = await createInvite(room);
    expect((await worker.fetch(`${origin}/api/rooms/${room.roomId}/invites/${revoked.inviteId}/revoke`, { method: "POST", headers: auth(room.sessionToken), body: "{}" })).status).toBe(200);
    expect((await worker.fetch(revoked.joinUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ displayName: "Late" }) })).status).toBe(410);

    const usable = await createInvite(room), member = await join(usable);
    const denied = await worker.fetch(`${origin}/api/rooms/${room.roomId}/controls`, { method: "POST", headers: auth(member.sessionToken), body: JSON.stringify({ requestId: "member-lock", action: "lock" }) });
    expect(denied.status).toBe(403);

    const lockBody = JSON.stringify({ requestId: "lock-1", action: "lock" });
    const locked = await data<any>(await worker.fetch(`${origin}/api/rooms/${room.roomId}/controls`, { method: "POST", headers: auth(room.sessionToken), body: lockBody }));
    const duplicate = await data<any>(await worker.fetch(`${origin}/api/rooms/${room.roomId}/controls`, { method: "POST", headers: auth(room.sessionToken), body: lockBody }));
    expect(duplicate.deduplicated).toBe(true);
    expect(duplicate.event.revision).toBe(locked.event.revision);
    const another = await createInvite(room);
    expect((await worker.fetch(another.joinUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ displayName: "Blocked" }) })).status).toBe(423);

    const oversized = "x".repeat(17 * 1024);
    expect((await worker.fetch(`${origin}/api/rooms/${room.roomId}/ai/observe`, { method: "POST", headers: auth(room.sessionToken), body: oversized })).status).toBe(413);
    const stale = await worker.fetch(`${origin}/api/rooms/${room.roomId}/ai/act`, { method: "POST", headers: auth(room.sessionToken), body: JSON.stringify({ requestId: "act-stale", proposalId: "missing", expectedRevision: 0 }) });
    expect(stale.status).toBe(409);
  });
});

describe("QomputeAI Mission Companion, final replay, and R2 isolation", () => {
  it("observes, lists legal actions, proposes deterministically, requires host approval, and finalizes once", async () => {
    const room = await createRoom(), invite = await createInvite(room), member = await join(invite);
    const observe = await data<any>(await worker.fetch(`${origin}/api/rooms/${room.roomId}/ai/observe`, { method: "POST", headers: auth(member.sessionToken), body: JSON.stringify({ requestId: "observe-1" }) }));
    expect(observe.type).toBe("ai.observation");
    expect(observe.companionLabel).toBe("QomputeAI Mission Companion");
    expect(observe.observation.viewerId).toBe(member.participantId);
    const legal = await data<any>(await worker.fetch(`${origin}/api/rooms/${room.roomId}/ai/legal-actions`, { method: "POST", headers: auth(member.sessionToken), body: JSON.stringify({ requestId: "legal-1" }) }));
    expect(legal.actions).toEqual([{ kind: "pass" }, { kind: "score", points: 1 }, { kind: "score", points: 2 }, { kind: "score", points: 3 }]);

    const proposal = await data<any>(await worker.fetch(`${origin}/api/rooms/${room.roomId}/ai/propose`, { method: "POST", headers: auth(member.sessionToken), body: JSON.stringify({ requestId: "proposal-1" }) }));
    expect(proposal.companionLabel).toBe("QomputeAI Mission Companion");
    const memberAct = await worker.fetch(`${origin}/api/rooms/${room.roomId}/ai/act`, { method: "POST", headers: auth(member.sessionToken), body: JSON.stringify({ requestId: "act-member", proposalId: proposal.proposalId, expectedRevision: proposal.revision }) });
    expect(memberAct.status).toBe(403);
    const acted = await data<any>(await worker.fetch(`${origin}/api/rooms/${room.roomId}/ai/act`, { method: "POST", headers: auth(room.sessionToken), body: JSON.stringify({ requestId: "act-host", proposalId: proposal.proposalId, expectedRevision: proposal.revision }) }));
    expect(acted.event.type).toBe("ai.acted");
    expect(acted.event.payload.sourceLabel).toBe("QomputeAI Mission Companion");

    expect(await testEnv.REPLAYS.list()).toMatchObject({ objects: [] });
    const finalized = await data<any>(await worker.fetch(`${origin}/api/rooms/${room.roomId}/controls`, { method: "POST", headers: auth(room.sessionToken), body: JSON.stringify({ requestId: "final-1", action: "finalize" }) }));
    expect(finalized.replayKey).toBe(`replays/${room.roomId}/${finalized.event.revision}.json`);
    const object = await testEnv.REPLAYS.get(finalized.replayKey);
    expect(object).not.toBeNull();
    const replay = JSON.parse(await object!.text());
    expect(replay.events.at(-1)).toMatchObject({ type: "room.finalized", revision: finalized.event.revision });
    expect((await worker.fetch(`${origin}/api/rooms/${room.roomId}/controls`, { method: "POST", headers: auth(room.sessionToken), body: JSON.stringify({ requestId: "unlock-after-final", action: "unlock" }) })).status).toBe(409);
  });
});

describe("bounded participant rate limits", () => {
  it("returns 429 after the fixed-window HTTP budget is exhausted", async () => {
    const room = await createRoom();
    let response = new Response();
    for (let index = 0; index <= 30; index++) {
      response = await worker.fetch(`${origin}/api/rooms/${room.roomId}/ai/observe`, {
        method: "POST", headers: auth(room.sessionToken), body: JSON.stringify({ requestId: `rate-${index}` }),
      });
    }
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ error: "rate_limited" });
  });
});

describe("hibernatable WebSocket pubsub", () => {
  it("sends reconnect snapshots, validates messages, and broadcasts ordered events", async () => {
    const room = await createRoom(), member = await join(await createInvite(room));
    const hostResponse = await worker.fetch(`${origin}${room.wsPath}`, { headers: { upgrade: "websocket" } });
    const memberResponse = await worker.fetch(`${origin}${member.wsPath}`, { headers: { upgrade: "websocket" } });
    expect(hostResponse.status).toBe(101); expect(memberResponse.status).toBe(101);
    const host = hostResponse.webSocket!, memberSocket = memberResponse.webSocket!;
    host.accept(); memberSocket.accept();
    const hostSnapshot = await nextMessage(host), memberSnapshot = await nextMessage(memberSocket);
    expect(hostSnapshot.type).toBe("snapshot"); expect(memberSnapshot.type).toBe("snapshot");
    expect(await nextMessage(host)).toMatchObject({ type: "presence", participantId: member.participantId, present: true });
    const revision = Number(memberSnapshot.revision);

    const hostEventPromise = nextMessage(host);
    const memberEventPromise = nextMessage(memberSocket);
    memberSocket.send(JSON.stringify({ type: "command", id: "move-1", expectedRevision: revision, action: { kind: "score", points: 2 } }));
    const hostEvent = await hostEventPromise, memberEvent = await memberEventPromise;
    expect(hostEvent).toMatchObject({ type: "event", event: { id: "move-1", revision: revision + 1 } });
    expect(memberEvent).toMatchObject({ type: "event", event: { id: "move-1", revision: revision + 1 } });

    const errorPromise = nextMessage(memberSocket);
    memberSocket.send(JSON.stringify({ type: "command", id: "bad", expectedRevision: revision + 1, action: { kind: "score", points: 99 } }));
    expect(await errorPromise).toMatchObject({ type: "error", code: "invalid_action" });
    host.close(); memberSocket.close();
  });
});
