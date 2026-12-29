// Browser adapter for the stateless Blood game-core ABI.
// Stable IDs map Blood-owned scalar projections; JavaScript never decides rules or outcomes.
export const BLOOD_ABI_VERSION = 2;
export const BLOOD_RULES_VERSION = 2;
export const MAX_ABI_ACTIONS = 8;

const ACTIONS = [
  [1, "planning.profile.margin_first", "Set margin-first mission profile"],
  [2, "planning.profile.science_forward", "Set science-forward mission profile"],
  [3, "planning.pressure.repeat_cycle_test", "Repeat pressure cycle test"],
  [4, "planning.pressure.accept_operating_limit", "Accept pressure operating limit"],
  [5, "planning.cargo.seal_kit", "Carry seal kit"],
  [6, "planning.cargo.volatiles_instrument", "Carry volatiles instrument"],
  [7, "planning.commit", "Commit mission plan"],
  [8, "transit.advance_watch", "Advance transit watch"],
  [9, "event.seal.clean_and_inspect", "Clean and inspect cabin seal"],
  [10, "event.seal.isolate_airlock", "Isolate airlock"],
  [11, "event.seal.use_reserve_gas", "Use reserve gas"],
  [12, "event.navigation.correct_now", "Correct navigation now"],
  [13, "event.navigation.gather_observation", "Gather another navigation observation"],
  [14, "event.navigation.protect_free_return", "Protect free-return margin"],
  [15, "mission.abort_objective", "Abort objective and preserve crew return"],
];

export const ACTION_CODE_MAP = Object.freeze(
  Object.fromEntries(ACTIONS.map(([code, id, label]) => [id, Object.freeze({ code, id, label })])),
);
const ACTION_BY_CODE = new Map(ACTIONS.map(([code, id, label]) => [code, Object.freeze({ code, id, label })]));

const PHASES = Object.freeze({ 1: "planning", 2: "transit", 3: "ended" });
const EVENTS = Object.freeze({ 0: null, 1: "cabin_seal_trend", 2: "navigation_residual" });
const PROFILES = Object.freeze({ 1: "margin_first", 2: "science_forward" });
const EVIDENCE = Object.freeze({ 1: "repeat_cycle_test", 2: "accept_operating_limit" });
const CARGO = Object.freeze({ 1: "seal_kit", 2: "volatiles_instrument" });
const OBJECTIVES = Object.freeze({ 1: "open", 2: "reduced" });
const ENDINGS = Object.freeze({ 0: null, 1: "complete_success", 2: "qualified_success", 3: "safe_partial" });
const DEBRIEF_CAUSES = Object.freeze({
  0: null,
  1: "full_objectives_preserved",
  2: "margins_reduced",
  3: "airlock_isolated",
  4: "safe_abort",
});

export const REQUIRED_BLOOD_EXPORTS = Object.freeze([
  "lp_abi_version",
  "lp_rules_version",
  "lp_replay_digest",
  "lp_replay_revision",
  "lp_replay_phase",
  "lp_replay_event",
  "lp_legal_actions",
  "lp_selected_profile",
  "lp_selected_evidence",
  "lp_selected_cargo",
  "lp_watch",
  "lp_reserve_gas_g",
  "lp_propellant_g",
  "lp_hardware_bp",
  "lp_science_milli",
  "lp_objective_state",
  "lp_ending_class",
  "lp_latest_event",
  "lp_latest_outcome",
  "lp_latest_event_draw_ppm",
  "lp_latest_outcome_draw_ppm",
  "lp_debrief_cause",
  "lp_debrief_first_event",
  "lp_debrief_first_outcome",
  "lp_debrief_second_event",
  "lp_debrief_second_outcome",
]);

export class BloodAbiError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "BloodAbiError";
    this.code = code;
  }
}

function u64(value, name) {
  if (typeof value === "bigint") {
    if (value < 0n || value > 0xffff_ffff_ffff_ffffn) throw new BloodAbiError("invalid_input", `${name} is outside u64 range`);
    return value;
  }
  if (!Number.isSafeInteger(value) || value < 0) throw new BloodAbiError("invalid_input", `${name} must be a non-negative safe integer`);
  return BigInt(value);
}

function safeNumber(value, name) {
  const integer = typeof value === "bigint" ? value : BigInt(value);
  if (integer < 0n || integer > BigInt(Number.MAX_SAFE_INTEGER)) throw new BloodAbiError("abi_mismatch", `Blood returned an invalid ${name}`);
  return Number(integer);
}

function mapped(table, code, name) {
  if (!Object.hasOwn(table, code)) throw new BloodAbiError("abi_mismatch", `Blood returned an unknown ${name} code`);
  return table[code];
}

export async function loadBloodWasm(url = new URL("./dist/lunar_passage_core.wasm", import.meta.url), fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== "function") throw new BloodAbiError("wasm_unavailable", "No fetch implementation is available for the Blood Wasm module");
  const response = await fetchImpl(url);
  if (!response?.ok) throw new BloodAbiError("wasm_unavailable", `Blood Wasm load failed with HTTP ${response?.status ?? "unknown"}`);
  const bytes = await response.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  return new BloodWasmAdapter(instance.exports);
}

export class BloodWasmAdapter {
  constructor(exports, { seed = 2026n, actionCodes = [] } = {}) {
    for (const name of REQUIRED_BLOOD_EXPORTS) {
      if (typeof exports?.[name] !== "function") throw new BloodAbiError("abi_mismatch", `Blood Wasm export ${name} is missing`);
    }
    if (exports.lp_abi_version() !== BLOOD_ABI_VERSION) {
      throw new BloodAbiError("abi_mismatch", `Expected Blood ABI ${BLOOD_ABI_VERSION}, received ${exports.lp_abi_version()}`);
    }
    if (exports.lp_rules_version() !== BLOOD_RULES_VERSION) {
      throw new BloodAbiError("rules_mismatch", `Expected Blood rules ${BLOOD_RULES_VERSION}, received ${exports.lp_rules_version()}`);
    }
    if (!Array.isArray(actionCodes) || actionCodes.length > MAX_ABI_ACTIONS || actionCodes.some((code) => !ACTION_BY_CODE.has(code))) {
      throw new BloodAbiError("invalid_action_log", "The compact action log is invalid for Blood ABI v2");
    }
    this.exports = exports;
    this.seed = u64(seed, "seed");
    this.actionCodes = [...actionCodes];
    this.#assertReplay();
  }

  get abiVersion() { return BLOOD_ABI_VERSION; }
  get rulesVersion() { return BLOOD_RULES_VERSION; }
  get revision() { return safeNumber(this.#callU64("lp_replay_revision"), "revision"); }

  #packed(codes = this.actionCodes) {
    return codes.reduce((packed, code, index) => packed | (BigInt(code) << BigInt(index * 8)), 0n);
  }

  #call(name, codes = this.actionCodes) {
    return this.exports[name](this.seed, this.#packed(codes), codes.length);
  }

  #callU64(name, codes = this.actionCodes) {
    return BigInt.asUintN(64, this.#call(name, codes));
  }

  #assertReplay(codes = this.actionCodes) {
    const revision = this.#callU64("lp_replay_revision", codes);
    const digest = this.#callU64("lp_replay_digest", codes);
    if (revision === 0xffff_ffff_ffff_ffffn || digest === 0n) {
      throw new BloodAbiError("invalid_action_log", "Blood rejected the compact action log");
    }
  }

  decisionId() {
    const state = this.observe();
    return `lp.abi${BLOOD_ABI_VERSION}.rules${BLOOD_RULES_VERSION}.${state.phase}.r${state.revision}`;
  }

  observe() {
    this.#assertReplay();
    const phase = mapped(PHASES, this.#call("lp_replay_phase"), "phase");
    const pendingEvent = mapped(EVENTS, this.#call("lp_replay_event"), "event");
    const endingClass = mapped(ENDINGS, this.#call("lp_ending_class"), "ending");
    const causeCode = this.#call("lp_debrief_cause");
    const cause = mapped(DEBRIEF_CAUSES, causeCode, "debrief cause");
    const actionCount = this.actionCodes.length;
    const latestEvent = mapped(EVENTS, this.#call("lp_latest_event"), "latest event");
    const latestRecord = actionCount === 0 ? null : Object.freeze({
      sequence: this.revision,
      event_id: latestEvent,
      outcome_code: this.#call("lp_latest_outcome") >>> 0,
      event_draw_ppm: safeNumber(this.#callU64("lp_latest_event_draw_ppm"), "event draw"),
      outcome_draw_ppm: safeNumber(this.#callU64("lp_latest_outcome_draw_ppm"), "outcome draw"),
    });
    const debrief = endingClass === null ? null : Object.freeze({
      ending_class: endingClass,
      cause_code: cause,
      first_event_id: mapped(EVENTS, this.#call("lp_debrief_first_event"), "first debrief event"),
      first_outcome_code: this.#call("lp_debrief_first_outcome") >>> 0,
      second_event_id: mapped(EVENTS, this.#call("lp_debrief_second_event"), "second debrief event"),
      second_outcome_code: this.#call("lp_debrief_second_outcome") >>> 0,
    });
    return Object.freeze({
      abi_version: BLOOD_ABI_VERSION,
      rules_version: BLOOD_RULES_VERSION,
      revision: this.revision,
      phase,
      pending_event: pendingEvent,
      selected_plan: Object.freeze({
        profile: mapped(PROFILES, this.#call("lp_selected_profile"), "profile"),
        evidence: mapped(EVIDENCE, this.#call("lp_selected_evidence"), "evidence"),
        cargo: mapped(CARGO, this.#call("lp_selected_cargo"), "cargo"),
      }),
      watch: safeNumber(this.#callU64("lp_watch"), "watch"),
      resources: Object.freeze({
        reserve_gas_g: safeNumber(this.#callU64("lp_reserve_gas_g"), "reserve gas"),
        propellant_g: safeNumber(this.#callU64("lp_propellant_g"), "propellant"),
        hardware_bp: safeNumber(this.#callU64("lp_hardware_bp"), "hardware condition"),
        science_milli: safeNumber(this.#callU64("lp_science_milli"), "science return"),
      }),
      objective_state: mapped(OBJECTIVES, this.#call("lp_objective_state"), "objective"),
      ending_class: endingClass,
      latest_record: latestRecord,
      debrief,
      state_digest: this.#callU64("lp_replay_digest").toString(16).padStart(16, "0"),
      action_count: actionCount,
    });
  }

  legalActions() {
    const mask = this.#call("lp_legal_actions") >>> 0;
    return ACTIONS.filter(([code]) => (mask & (1 << code)) !== 0).map(([code, id, label]) =>
      Object.freeze({
        action_id: id,
        label,
        abi_code: code,
        parameters_schema: Object.freeze({ type: "object", properties: Object.freeze({}), additionalProperties: false }),
      }),
    );
  }

  actionIds() {
    return this.actionCodes.map((code) => ACTION_BY_CODE.get(code).id);
  }

  isLegal(actionId) {
    return this.legalActions().some((action) => action.action_id === actionId);
  }

  act(actionId, expectedRevision) {
    const expected = safeNumber(u64(expectedRevision, "expected_revision"), "expected revision");
    const current = this.revision;
    if (expected !== current) {
      return Object.freeze({ accepted: false, code: "stale_revision", expected_revision: expected, current_revision: current });
    }
    const mapping = ACTION_CODE_MAP[actionId];
    if (!mapping || !this.isLegal(actionId)) {
      return Object.freeze({ accepted: false, code: "action_not_legal", current_revision: current });
    }
    if (this.actionCodes.length >= MAX_ABI_ACTIONS) {
      return Object.freeze({ accepted: false, code: "abi_log_full", current_revision: current });
    }
    const nextCodes = [...this.actionCodes, mapping.code];
    try { this.#assertReplay(nextCodes); }
    catch (error) {
      if (error instanceof BloodAbiError) return Object.freeze({ accepted: false, code: "action_not_legal", current_revision: current });
      throw error;
    }
    const nextRevision = safeNumber(this.#callU64("lp_replay_revision", nextCodes), "revision");
    if (nextRevision !== current + 1) throw new BloodAbiError("abi_mismatch", "Blood did not advance exactly one revision");
    this.actionCodes = nextCodes;
    const state = this.observe();
    return Object.freeze({
      accepted: true,
      code: "accepted",
      prior_revision: current,
      revision: nextRevision,
      action_id: actionId,
      state_digest: state.state_digest,
      outcome: state.latest_record,
      debrief: state.debrief,
    });
  }
}
