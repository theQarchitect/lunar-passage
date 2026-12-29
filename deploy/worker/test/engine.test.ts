import { describe, expect, it } from "vitest";
import { BloodWasmGameEngine, DeterministicFakeProvider, StrictFakeGameEngine } from "../src/engine.ts";

describe("local engine and teammate boundaries", () => {
  it("uses a strict deterministic fake engine", () => {
    const engine = new StrictFakeGameEngine(), initial = engine.initialState();
    expect(engine.apply(initial, "member_1", { kind: "score", points: 2 })).toEqual({ version: 1, turn: 1, lastActorId: "member_1", scores: { member_1: 2 } });
    expect(() => engine.apply(initial, "member_1", { kind: "score", points: 9 } as never)).toThrow("illegal action");
    expect(initial).toEqual({ version: 1, turn: 0, lastActorId: null, scores: {} });
  });

  it("returns the same legal proposal for the same stable request ID without a remote call", async () => {
    const provider = new DeterministicFakeProvider();
    const actions = [{ kind: "pass" } as const, { kind: "score", points: 1 } as const, { kind: "score", points: 2 } as const];
    const first = await provider.propose({ hidden: "ignored" }, actions, "stable-request");
    const second = await provider.propose({ changed: true }, actions, "stable-request");
    expect(second).toEqual(first);
    expect(actions).toContainEqual(first);
  });

  it("fails closed at the Blood Wasm boundary until authoritative serialization exists", () => {
    expect(() => new BloodWasmGameEngine({})).toThrow("missing required export");
    const stub = new BloodWasmGameEngine({
      memory: new WebAssembly.Memory({ initial: 1 }),
      blood_initial_state: () => 0,
      blood_observe: () => 0,
      blood_legal_actions: () => 0,
      blood_apply: () => 0,
    });
    expect(() => stub.initialState()).toThrow("serialization contract is not integrated");
  });
});
