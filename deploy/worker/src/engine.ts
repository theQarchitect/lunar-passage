import type { GameAction } from "../../../protocol/src/types.ts";

export interface FakeGameState {
  version: 1;
  turn: number;
  lastActorId: string | null;
  scores: Record<string, number>;
}

export interface GameEngine<State = unknown> {
  readonly kind: string;
  initialState(): State;
  observe(state: State, viewerId: string): unknown;
  legalActions(state: State, actorId: string): GameAction[];
  apply(state: State, actorId: string, action: GameAction): State;
}

/** Strict, deterministic stand-in until the authoritative Blood Wasm is supplied. */
export class StrictFakeGameEngine implements GameEngine<FakeGameState> {
  readonly kind = "strict-fake-v1";

  initialState(): FakeGameState {
    return { version: 1, turn: 0, lastActorId: null, scores: {} };
  }

  observe(state: FakeGameState, viewerId: string) {
    this.assertState(state);
    return { ...structuredClone(state), viewerId };
  }

  legalActions(state: FakeGameState, _actorId: string): GameAction[] {
    this.assertState(state);
    return [{ kind: "pass" }, { kind: "score", points: 1 }, { kind: "score", points: 2 }, { kind: "score", points: 3 }];
  }

  apply(state: FakeGameState, actorId: string, action: GameAction): FakeGameState {
    this.assertState(state);
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(actorId)) throw new Error("invalid actor");
    const legal = this.legalActions(state, actorId).some((candidate) => JSON.stringify(candidate) === JSON.stringify(action));
    if (!legal) throw new Error("illegal action");
    const next = structuredClone(state);
    next.turn += 1;
    next.lastActorId = actorId;
    if (action.kind === "score") next.scores[actorId] = (next.scores[actorId] ?? 0) + action.points;
    return next;
  }

  private assertState(state: FakeGameState): void {
    if (state?.version !== 1 || !Number.isSafeInteger(state.turn) || state.turn < 0 || typeof state.scores !== "object") {
      throw new Error("invalid fake game state");
    }
  }
}

export interface BloodWasmExports {
  memory: WebAssembly.Memory;
  blood_initial_state: WebAssembly.ExportValue;
  blood_observe: WebAssembly.ExportValue;
  blood_legal_actions: WebAssembly.ExportValue;
  blood_apply: WebAssembly.ExportValue;
}

/**
 * Explicit integration seam for authoritative Blood Wasm. It fails closed until
 * canonical byte serialization, allocation, and error semantics are specified.
 */
export class BloodWasmGameEngine implements GameEngine<never> {
  readonly kind = "blood-wasm-pending";

  constructor(exports: Partial<BloodWasmExports>) {
    for (const name of ["memory", "blood_initial_state", "blood_observe", "blood_legal_actions", "blood_apply"] as const) {
      if (!(name in exports)) throw new Error(`Blood Wasm missing required export: ${name}`);
    }
  }

  private unavailable(): never {
    throw new Error("Blood Wasm serialization contract is not integrated; use StrictFakeGameEngine locally");
  }
  initialState(): never { return this.unavailable(); }
  observe(_state: never, _viewerId: string): never { return this.unavailable(); }
  legalActions(_state: never, _actorId: string): never { return this.unavailable(); }
  apply(_state: never, _actorId: string, _action: GameAction): never { return this.unavailable(); }
}

export interface TeammateProvider {
  propose(observation: unknown, legalActions: GameAction[], requestId: string): Promise<GameAction>;
}

/** No network access. Identical inputs always choose the same legal action. */
export class DeterministicFakeProvider implements TeammateProvider {
  async propose(_observation: unknown, legalActions: GameAction[], requestId: string): Promise<GameAction> {
    if (!legalActions.length) throw new Error("no legal actions");
    let hash = 2166136261;
    for (const char of requestId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
    return structuredClone(legalActions[hash % legalActions.length]);
  }
}
