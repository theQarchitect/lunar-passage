import { loadBloodWasm } from "./blood-wasm-adapter.mjs";
import { QICHAT_ORIGIN } from "./model-metadata.mjs";

export const MISSION_COMPANION_PROTOCOL = 2;
export const TOOL_IDS = Object.freeze({
  observe: "lunar_passage.observe",
  legalActions: "lunar_passage.legal_actions",
  proposeAction: "lunar_passage.propose_action",
  act: "lunar_passage.act",
});
export const TOOL_REVISIONS = Object.freeze(Object.fromEntries(Object.values(TOOL_IDS).map((id) => [id, 2])));

const EMPTY_PARAMETERS_SCHEMA = Object.freeze({ type: "object", properties: Object.freeze({}), additionalProperties: false });
const ACTION_ID_SCHEMA = Object.freeze({ type: "string", minLength: 1, maxLength: 96, pattern: "^[a-z0-9._-]+$" });
const DECISION_ID_SCHEMA = Object.freeze({ type: "string", minLength: 1, maxLength: 128, pattern: "^[A-Za-z0-9._-]+$" });
const REVISION_SCHEMA = Object.freeze({ type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER });

export const TOOL_SCHEMAS = Object.freeze({
  [TOOL_IDS.observe]: Object.freeze({
    type: "object",
    properties: Object.freeze({
      protocol: Object.freeze({ type: "integer", const: MISSION_COMPANION_PROTOCOL }),
      since_revision: REVISION_SCHEMA,
      focus: Object.freeze({
        type: "array",
        maxItems: 3,
        uniqueItems: true,
        items: Object.freeze({ type: "string", enum: Object.freeze(["decision", "mission", "recent_actions"]) }),
      }),
    }),
    required: Object.freeze(["protocol"]),
    additionalProperties: false,
  }),
  [TOOL_IDS.legalActions]: Object.freeze({
    type: "object",
    properties: Object.freeze({
      protocol: Object.freeze({ type: "integer", const: MISSION_COMPANION_PROTOCOL }),
      at_revision: REVISION_SCHEMA,
      decision_id: DECISION_ID_SCHEMA,
    }),
    required: Object.freeze(["protocol", "at_revision", "decision_id"]),
    additionalProperties: false,
  }),
  [TOOL_IDS.proposeAction]: Object.freeze({
    type: "object",
    properties: Object.freeze({
      protocol: Object.freeze({ type: "integer", const: MISSION_COMPANION_PROTOCOL }),
      at_revision: REVISION_SCHEMA,
      decision_id: DECISION_ID_SCHEMA,
      action_id: ACTION_ID_SCHEMA,
      parameters: EMPTY_PARAMETERS_SCHEMA,
      rationale: Object.freeze({ type: "string", maxLength: 2048 }),
    }),
    required: Object.freeze(["protocol", "at_revision", "decision_id", "action_id", "parameters", "rationale"]),
    additionalProperties: false,
  }),
  [TOOL_IDS.act]: Object.freeze({
    type: "object",
    properties: Object.freeze({
      protocol: Object.freeze({ type: "integer", const: MISSION_COMPANION_PROTOCOL }),
      command_id: Object.freeze({ type: "string", minLength: 8, maxLength: 96, pattern: "^[A-Za-z0-9._-]+$" }),
      expected_revision: REVISION_SCHEMA,
      decision_id: DECISION_ID_SCHEMA,
      action_id: ACTION_ID_SCHEMA,
      parameters: EMPTY_PARAMETERS_SCHEMA,
    }),
    required: Object.freeze(["protocol", "command_id", "expected_revision", "decision_id", "action_id", "parameters"]),
    additionalProperties: false,
  }),
});

const DEFAULT_POLICY = Object.freeze({
  observationEnabled: true,
  proposalsEnabled: true,
  directActionEnabled: false,
  actionScopes: Object.freeze([]),
});

export function supportsWebMcp(documentObject = globalThis.document) {
  return Boolean(documentObject?.modelContext && typeof documentObject.modelContext.registerTool === "function");
}

function invalid(message) {
  return Object.freeze({ ok: false, code: "invalid_input", message });
}

function closedObject(value, allowed, required) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "input must be an object";
  const keys = Object.keys(value);
  const unknown = keys.find((key) => !allowed.includes(key));
  if (unknown) return `unknown field: ${unknown}`;
  const missing = required.find((key) => !Object.hasOwn(value, key));
  if (missing) return `missing field: ${missing}`;
  if (value.protocol !== MISSION_COMPANION_PROTOCOL) return `protocol must be ${MISSION_COMPANION_PROTOCOL}`;
  return null;
}

function emptyParameters(value) {
  return value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 0;
}

function stableActionId(value) {
  return typeof value === "string" && /^[a-z0-9._-]{1,96}$/.test(value);
}

function exactContext(adapter, input, revisionKey) {
  const revision = adapter.revision;
  if (!Number.isSafeInteger(input[revisionKey]) || input[revisionKey] < 0 || input[revisionKey] !== revision) {
    return Object.freeze({ ok: false, code: "stale_revision", current_revision: revision, decision_id: adapter.decisionId() });
  }
  if (input.decision_id !== adapter.decisionId()) {
    return Object.freeze({ ok: false, code: "stale_decision", current_revision: revision, decision_id: adapter.decisionId() });
  }
  return null;
}

function inScope(scopes, actionId) {
  return scopes.includes("*") || scopes.some((scope) => scope.endsWith(".*") ? actionId.startsWith(scope.slice(0, -1)) : scope === actionId);
}

function definitionsFor(companion) {
  const wrap = (name, execute) => async (input) => {
    companion.noteToolCall(name);
    try { return await execute(input); }
    catch (error) { return Object.freeze({ ok: false, code: "tool_error", message: String(error?.message || error) }); }
  };
  return [
    {
      name: TOOL_IDS.observe,
      title: "QomputeAI Mission Companion status and observation",
      description: "Protocol v2, revision 2. Read the bounded Lunar Passage state projected by the authoritative Blood Wasm core.",
      inputSchema: TOOL_SCHEMAS[TOOL_IDS.observe],
      execute: wrap(TOOL_IDS.observe, (input) => companion.observe(input)),
      annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true },
      exposedTo: [QICHAT_ORIGIN],
    },
    {
      name: TOOL_IDS.legalActions,
      title: "QomputeAI Mission Companion legal actions",
      description: "Protocol v2, revision 2. Read exact action IDs legal at the cited Blood state revision.",
      inputSchema: TOOL_SCHEMAS[TOOL_IDS.legalActions],
      execute: wrap(TOOL_IDS.legalActions, (input) => companion.legalActions(input)),
      annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true },
      exposedTo: [QICHAT_ORIGIN],
    },
    {
      name: TOOL_IDS.proposeAction,
      title: "QomputeAI Mission Companion proposal",
      description: "Protocol v2, revision 2. Record a non-authoritative proposal for a currently legal action; mission state does not change.",
      inputSchema: TOOL_SCHEMAS[TOOL_IDS.proposeAction],
      execute: wrap(TOOL_IDS.proposeAction, (input) => companion.proposeAction(input)),
      annotations: { readOnlyHint: false, consequentialHint: false, untrustedContentHint: true },
      exposedTo: [QICHAT_ORIGIN],
    },
    {
      name: TOOL_IDS.act,
      title: "QomputeAI Mission Companion direct action",
      description: "Protocol v2, revision 2. Submit an exact action to Blood only when the host separately enabled and scoped direct action.",
      inputSchema: TOOL_SCHEMAS[TOOL_IDS.act],
      execute: wrap(TOOL_IDS.act, (input) => companion.act(input)),
      annotations: { readOnlyHint: false, consequentialHint: true, untrustedContentHint: true },
      exposedTo: [QICHAT_ORIGIN],
    },
  ];
}

export class MissionCompanion {
  constructor(adapter, { hostPolicy = {}, confirmAction = null } = {}) {
    this.adapter = adapter;
    this.policy = Object.freeze({
      ...DEFAULT_POLICY,
      ...hostPolicy,
      directActionEnabled: false,
      actionScopes: Object.freeze([...(hostPolicy.actionScopes ?? DEFAULT_POLICY.actionScopes)]),
    });
    this.confirmAction = confirmAction;
    this.proposal = null;
    this.commandResults = new Map();
    this.webMcpSupported = false;
    this.toolsExposed = false;
    this.lastToolCallAt = null;
    this.listeners = new Set();
    this.unregister = null;
  }

  status() {
    return Object.freeze({
      wasmReady: true,
      abiVersion: this.adapter.abiVersion,
      rulesVersion: this.adapter.rulesVersion,
      webMcpSupported: this.webMcpSupported,
      toolsExposed: this.toolsExposed,
      connected: this.lastToolCallAt !== null,
      lastToolCallAt: this.lastToolCallAt,
      mode: this.policy.directActionEnabled ? "host-scoped direct action" : "proposal only",
    });
  }

  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.status());
    return () => this.listeners.delete(listener);
  }

  notify() { for (const listener of this.listeners) listener(this.status()); }

  noteToolCall() {
    this.lastToolCallAt = Date.now();
    this.notify();
  }

  setHostPolicy(nextPolicy, actor = {}) {
    if (actor.isHost !== true) return Object.freeze({ ok: false, code: "host_required" });
    for (const field of ["observationEnabled", "proposalsEnabled", "directActionEnabled"]) {
      if (Object.hasOwn(nextPolicy, field) && typeof nextPolicy[field] !== "boolean") return invalid(`${field} must be boolean`);
    }
    const scopes = nextPolicy.actionScopes ?? this.policy.actionScopes;
    if (!Array.isArray(scopes) || scopes.some((value) => typeof value !== "string" || value.length > 96 || !/^(\*|[a-z0-9._-]+\*?)$/.test(value))) return invalid("actionScopes must contain bounded stable IDs or prefix scopes");
    this.policy = Object.freeze({ ...this.policy, ...nextPolicy, actionScopes: Object.freeze([...scopes]) });
    this.notify();
    return Object.freeze({ ok: true, mode: this.status().mode });
  }

  async register(documentObject = globalThis.document) {
    this.webMcpSupported = supportsWebMcp(documentObject);
    if (!this.webMcpSupported) { this.toolsExposed = false; this.notify(); return this.status(); }
    this.unregister?.();
    const controller = new AbortController();
    try {
      await Promise.all(definitionsFor(this).map((definition) => Promise.resolve(
        documentObject.modelContext.registerTool(definition, { signal: controller.signal }),
      )));
      this.unregister = () => controller.abort();
      this.toolsExposed = true;
    } catch (error) {
      controller.abort();
      this.toolsExposed = false;
      this.notify();
      throw error;
    }
    this.notify();
    return this.status();
  }

  close() {
    this.unregister?.();
    this.unregister = null;
    this.toolsExposed = false;
    this.notify();
  }

  observe(input) {
    const problem = closedObject(input, ["protocol", "since_revision", "focus"], ["protocol"]);
    if (problem) return invalid(problem);
    if (!this.policy.observationEnabled) return Object.freeze({ ok: false, code: "scope_denied" });
    if (input.since_revision !== undefined && (!Number.isSafeInteger(input.since_revision) || input.since_revision < 0)) return invalid("since_revision must be a non-negative integer");
    if (input.since_revision !== undefined && input.since_revision > this.adapter.revision) return Object.freeze({ ok: false, code: "stale_revision", current_revision: this.adapter.revision, decision_id: this.adapter.decisionId() });
    if (input.focus !== undefined && (!Array.isArray(input.focus) || input.focus.length > 3 || new Set(input.focus).size !== input.focus.length || input.focus.some((item) => !["decision", "mission", "recent_actions"].includes(item)))) return invalid("focus is invalid");
    const state = this.adapter.observe();
    return Object.freeze({
      ok: true,
      protocol: MISSION_COMPANION_PROTOCOL,
      tool_revision: TOOL_REVISIONS[TOOL_IDS.observe],
      authority: "Blood Wasm ABI",
      authoritative: true,
      revision: state.revision,
      decision_id: this.adapter.decisionId(),
      phase_id: state.phase,
      pending_event_id: state.pending_event,
      selected_plan: state.selected_plan,
      watch: state.watch,
      resources: state.resources,
      objective_state: state.objective_state,
      ending_class: state.ending_class,
      latest_record: state.latest_record,
      debrief: state.debrief,
      rules_version: state.rules_version,
      abi_version: state.abi_version,
      state_digest: state.state_digest,
      recent_action_ids: Object.freeze(this.adapter.actionIds()),
      direct_action_enabled: this.policy.directActionEnabled,
      generated_prose_authoritative: false,
      truncated: false,
    });
  }

  legalActions(input) {
    const problem = closedObject(input, ["protocol", "at_revision", "decision_id"], ["protocol", "at_revision", "decision_id"]);
    if (problem) return invalid(problem);
    if (!this.policy.observationEnabled) return Object.freeze({ ok: false, code: "scope_denied" });
    const stale = exactContext(this.adapter, input, "at_revision");
    if (stale) return stale;
    return Object.freeze({
      ok: true,
      protocol: MISSION_COMPANION_PROTOCOL,
      tool_revision: TOOL_REVISIONS[TOOL_IDS.legalActions],
      revision: this.adapter.revision,
      decision_id: this.adapter.decisionId(),
      actions: Object.freeze(this.adapter.legalActions().map((action) => Object.freeze({
        ...action,
        host_confirmation_required: action.action_id === "planning.commit" || action.action_id === "mission.abort_objective",
      }))),
    });
  }

  proposeAction(input) {
    const problem = closedObject(input, ["protocol", "at_revision", "decision_id", "action_id", "parameters", "rationale"], ["protocol", "at_revision", "decision_id", "action_id", "parameters", "rationale"]);
    if (problem) return invalid(problem);
    if (!this.policy.observationEnabled || !this.policy.proposalsEnabled) return Object.freeze({ ok: false, code: "scope_denied" });
    const stale = exactContext(this.adapter, input, "at_revision");
    if (stale) return stale;
    if (!stableActionId(input.action_id)) return invalid("action_id is invalid");
    if (!emptyParameters(input.parameters)) return invalid("parameters must be an empty closed object for ABI v2");
    if (typeof input.rationale !== "string" || new TextEncoder().encode(input.rationale).length > 2048) return invalid("rationale exceeds 2 KiB UTF-8");
    if (!this.adapter.isLegal(input.action_id)) return Object.freeze({ ok: false, code: "action_not_legal", current_revision: this.adapter.revision });
    this.proposal = Object.freeze({ revision: input.at_revision, decision_id: input.decision_id, action_id: input.action_id, rationale: input.rationale });
    return Object.freeze({ ok: true, recorded: true, authoritative: false, revision: input.at_revision, action_id: input.action_id });
  }

  async act(input) {
    const problem = closedObject(input, ["protocol", "command_id", "expected_revision", "decision_id", "action_id", "parameters"], ["protocol", "command_id", "expected_revision", "decision_id", "action_id", "parameters"]);
    if (problem) return invalid(problem);
    if (typeof input.command_id !== "string" || !/^[A-Za-z0-9._-]{8,96}$/.test(input.command_id)) return invalid("command_id is invalid");
    if (!stableActionId(input.action_id)) return invalid("action_id is invalid");
    const prior = this.commandResults.get(input.command_id);
    const fingerprint = JSON.stringify(input);
    if (prior) return prior.fingerprint === fingerprint ? prior.result : Object.freeze({ ok: false, code: "command_id_conflict" });
    if (!this.policy.directActionEnabled || !inScope(this.policy.actionScopes, input.action_id)) return Object.freeze({ ok: false, code: "scope_denied", current_revision: this.adapter.revision });
    const stale = exactContext(this.adapter, input, "expected_revision");
    if (stale) return stale;
    if (!emptyParameters(input.parameters)) return invalid("parameters must be an empty closed object for ABI v2");
    if (!this.adapter.isLegal(input.action_id)) return Object.freeze({ ok: false, code: "action_not_legal", current_revision: this.adapter.revision });
    const needsConfirmation = input.action_id === "planning.commit" || input.action_id === "mission.abort_objective";
    if (needsConfirmation && typeof this.confirmAction !== "function") return Object.freeze({ ok: false, code: "confirmation_required", current_revision: this.adapter.revision });
    if (needsConfirmation && !(await this.confirmAction(Object.freeze({ ...input })))) return Object.freeze({ ok: false, code: "confirmation_denied", current_revision: this.adapter.revision });
    if (!this.policy.directActionEnabled || !inScope(this.policy.actionScopes, input.action_id)) return Object.freeze({ ok: false, code: "scope_denied", current_revision: this.adapter.revision });
    const changed = exactContext(this.adapter, input, "expected_revision");
    if (changed) return changed;
    const applied = this.adapter.act(input.action_id, input.expected_revision);
    const result = Object.freeze({ ok: applied.accepted, ...applied, protocol: MISSION_COMPANION_PROTOCOL, tool_revision: TOOL_REVISIONS[TOOL_IDS.act] });
    if (this.commandResults.size >= 64) this.commandResults.delete(this.commandResults.keys().next().value);
    this.commandResults.set(input.command_id, { fingerprint, result });
    this.proposal = null;
    return result;
  }
}

export async function createMissionCompanion(options = {}) {
  const adapter = options.adapter ?? await loadBloodWasm(options.wasmUrl, options.fetchImpl);
  return new MissionCompanion(adapter, options);
}
