// Authoritative, stateless Lunar Passage protocol-v3 host adapter.
// Blood owns rules, resources, randomness, outcomes, and endings. This module
// only marshals bounded buffers, records ordered commands, and validates saves.

export const BLOOD_ABI_VERSION = 3;
export const BLOOD_RULES_VERSION = 3;
export const BLOOD_CONTENT_VERSION = 1;
export const OBSERVE_WORDS = 64;
export const HISTORY_RECORD_WORDS = 8;
export const MAX_COMMANDS = 160;
export const MAX_SAVE_BYTES = 32 * 1024;
export const SAVE_KIND = "lunar-passage.v3.save";
export const SAVE_SCHEMA_VERSION = 1;

const QUALITY = "quality";
const NONE = "none";
const definition = (code, id, label, parameter = NONE) => Object.freeze({ code, id, label, parameter });
export const ACTION_DEFINITIONS = Object.freeze([
  definition(1, "planning.profile.margin_first", "Select margin-first profile"),
  definition(2, "planning.profile.science_forward", "Select science-forward profile"),
  definition(3, "planning.pressure.repeat_cycle_test", "Repeat pressure-cycle test"),
  definition(4, "planning.pressure.accept_operating_limit", "Accept pressure operating limit"),
  definition(5, "planning.cargo.seal_kit", "Carry seal kit"),
  definition(6, "planning.cargo.volatiles_instrument", "Carry volatiles instrument"),
  definition(7, "planning.return_policy.protected", "Select protected return policy"),
  definition(8, "planning.return_policy.extended", "Select extended return policy"),
  definition(9, "planning.commit", "Commit mission plan"),
  definition(10, "launch.checkout", "Complete launch checkout"),
  definition(11, "transit.commit_tli", "Commit translunar injection"),
  definition(12, "transit.advance_watch", "Advance transit watch"),
  definition(13, "transit.navigation.correct_now", "Correct navigation now", QUALITY),
  definition(14, "transit.navigation.gather_observation", "Gather navigation observation", QUALITY),
  definition(15, "transit.navigation.protect_free_return", "Protect free-return trajectory"),
  definition(16, "transit.continue_lunar_coast", "Continue lunar coast"),
  definition(17, "approach.capture_lunar_orbit", "Capture lunar orbit", QUALITY),
  definition(18, "approach.commit_landing", "Commit to landing"),
  definition(19, "descent.target.primary", "Select primary landing target"),
  definition(20, "descent.target.alternate", "Select alternate landing target"),
  definition(21, "descent.braking.efficient", "Fly efficient braking profile", QUALITY),
  definition(22, "descent.braking.balanced", "Fly balanced braking profile", QUALITY),
  definition(23, "descent.braking.conservative", "Fly conservative braking profile", QUALITY),
  definition(24, "descent.hazard.divert", "Divert around boulder field", QUALITY),
  definition(25, "descent.hazard.scan", "Scan landing hazards"),
  definition(26, "descent.hazard.continue_primary", "Continue through primary corridor", QUALITY),
  definition(27, "descent.approach.correct_drift", "Correct lateral drift", QUALITY),
  definition(28, "descent.approach.vertical_priority", "Prioritize vertical speed", QUALITY),
  definition(29, "descent.approach.preserve_propellant", "Preserve approach propellant"),
  definition(30, "descent.dust.trust_inertial", "Trust inertial guidance in dust", QUALITY),
  definition(31, "descent.dust.reduce_rate", "Reduce descent rate in dust", QUALITY),
  definition(32, "descent.dust.shift_clear", "Shift to clear terrain", QUALITY),
  definition(33, "descent.commit.touchdown", "Commit touchdown", QUALITY),
  definition(34, "descent.commit.final_correction", "Make final descent correction", QUALITY),
  definition(35, "descent.abort", "Abort descent"),
  definition(36, "surface.eva.begin", "Begin surface EVA"),
  definition(37, "surface.eva.move_north", "Move north"),
  definition(38, "surface.eva.move_east", "Move east"),
  definition(39, "surface.eva.move_south", "Move south"),
  definition(40, "surface.eva.move_west", "Move west"),
  definition(41, "surface.eva.collect_sample", "Collect ridge sample", QUALITY),
  definition(42, "surface.eva.deploy_relay", "Deploy relay", QUALITY),
  definition(43, "surface.eva.collect_volatiles", "Collect volatiles", QUALITY),
  definition(44, "surface.eva.clean_suit", "Clean suit"),
  definition(45, "surface.eva.return_to_lander", "Return to lander"),
  definition(46, "surface.eva.ingress", "Ingress lander"),
  definition(47, "airlock.clean_and_inspect", "Clean and inspect airlock", QUALITY),
  definition(48, "airlock.isolate", "Isolate airlock"),
  definition(49, "airlock.use_reserve_gas", "Use reserve gas"),
  definition(50, "airlock.shorten_surface_ops", "Shorten surface operations"),
  definition(51, "return.departure.commit", "Commit lunar departure"),
  definition(52, "return.ascent_rendezvous.commit", "Commit ascent rendezvous", QUALITY),
  definition(53, "return.tei.commit", "Commit trans-Earth injection", QUALITY),
  definition(54, "return.entry.commit", "Commit Earth entry", QUALITY),
  definition(55, "return.recover", "Recover crew"),
  definition(56, "mission.abort_objective", "Abort mission objective"),
]);
export const ACTION_BY_CODE = Object.freeze(Object.fromEntries(ACTION_DEFINITIONS.map((action) => [action.code, action])));
export const ACTION_BY_ID = Object.freeze(Object.fromEntries(ACTION_DEFINITIONS.map((action) => [action.id, action])));

export const PHASES = Object.freeze({
  1: "planning", 2: "launch", 3: "transit", 4: "lunar_approach", 5: "descent",
  6: "surface_eva", 7: "airlock_event", 8: "ascent", 9: "earth_return", 10: "debrief",
});
export const EVENTS = Object.freeze({ 0: null, 1: "navigation_residual", 2: "airlock_seal_contamination" });
export const ENDINGS = Object.freeze({
  0: null, 1: "complete_success", 2: "qualified_success", 3: "safe_partial", 4: "mission_failure",
});
export const FAILURES = Object.freeze({
  0: "none", 1: "too_many_commands", 2: "invalid_action", 3: "invalid_parameter",
  4: "illegal_action_state", 5: "stale_revision", 6: "invalid_output",
});
export const DEBRIEF_CAUSES = Object.freeze({
  0: null, 1: "full_objectives_preserved", 2: "margins_reduced", 3: "airlock_isolated",
  4: "safe_abort", 5: "vehicle_loss", 6: "crew_loss", 7: "return_gate_missed", 8: "objective_deferred",
});
export const REQUIRED_BLOOD_EXPORTS = Object.freeze([
  "memory", "blood_alloc", "blood_free", "lp_v3_abi_version", "lp_v3_rules_version",
  "lp_v3_content_version", "lp_v3_max_commands", "lp_v3_observe", "lp_v3_legal_actions", "lp_v3_history",
]);
const SETTING_KEYS = Object.freeze(["reduced_motion", "muted", "sfx", "ambient", "no_timer", "test_mode"]);
const initializedExports = new WeakSet();

export class BloodV3Error extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = "BloodV3Error";
    this.code = code;
    Object.assign(this, details);
  }
}

function integer(value, name, low = 0, high = 0xffff_ffff) {
  const number = typeof value === "bigint" ? Number(value) : value;
  if (!Number.isSafeInteger(number) || number < low || number > high) {
    throw new BloodV3Error("invalid_input", `${name} must be an integer in ${low}..${high}`);
  }
  return number;
}

export function seedBigInt(seed) {
  if (typeof seed === "bigint") {
    if (seed < 0n || seed > 0xffff_ffff_ffff_ffffn) throw new BloodV3Error("invalid_seed", "Seed is outside u64 range");
    return seed;
  }
  if (typeof seed === "number") {
    if (!Number.isSafeInteger(seed) || seed < 0) throw new BloodV3Error("invalid_seed", "Numeric seed must be a non-negative safe integer");
    return BigInt(seed);
  }
  if (typeof seed === "string" && /^(0|[1-9][0-9]*)$/.test(seed)) {
    const value = BigInt(seed);
    if (value <= 0xffff_ffff_ffff_ffffn) return value;
  }
  throw new BloodV3Error("invalid_seed", "Seed must be a decimal u64 string");
}

function seedParts(seed) {
  const value = seedBigInt(seed);
  return { lo: Number(value & 0xffff_ffffn) >>> 0, hi: Number((value >> 32n) & 0xffff_ffffn) >>> 0 };
}

function plainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function mapped(table, code) {
  return Object.hasOwn(table, code) ? table[code] : `unknown_${code}`;
}

export function validateSettings(settings = {}) {
  if (!plainObject(settings)) throw new BloodV3Error("invalid_save", "Save settings must be an object");
  for (const key of Object.keys(settings)) {
    if (!SETTING_KEYS.includes(key) || typeof settings[key] !== "boolean") {
      throw new BloodV3Error("invalid_save", `Unknown or invalid save setting: ${key}`);
    }
  }
  return Object.freeze(Object.fromEntries(SETTING_KEYS.filter((key) => Object.hasOwn(settings, key)).map((key) => [key, settings[key]])));
}

function normalizeCommands(commands) {
  if (!Array.isArray(commands) || commands.length > MAX_COMMANDS) {
    throw new BloodV3Error("invalid_action_log", `Command log must contain at most ${MAX_COMMANDS} pairs`);
  }
  return commands.map((pair, index) => {
    if (!Array.isArray(pair) || pair.length !== 2) throw new BloodV3Error("invalid_action_log", `Command ${index} must be an [action, parameter] pair`);
    const action = integer(pair[0], `Command ${index} action`, 0, 127);
    const parameter = integer(pair[1], `Command ${index} parameter`, 0, 100);
    const definition = ACTION_BY_CODE[action];
    if (!definition) throw new BloodV3Error("invalid_action", `Command ${index} uses unknown action ${action}`);
    if (definition.parameter === NONE && parameter !== 0) {
      throw new BloodV3Error("invalid_parameter", `${definition.id} requires parameter zero`);
    }
    return Object.freeze([action, parameter]);
  });
}

function parseObservation(words) {
  if (!Array.isArray(words) || words.length !== OBSERVE_WORDS) throw new BloodV3Error("abi_mismatch", "Blood observation must contain exactly 64 words");
  const w = words;
  const digest = (BigInt(w[38]) << 32n) | BigInt(w[37]);
  return Object.freeze({
    protocol: w[0], rulesVersion: w[1], contentVersion: w[2], valid: w[3] === 1,
    phaseCode: w[4], phase: PHASES[w[4]] ?? `unknown_${w[4]}`, revision: w[5],
    routeWaypoint: w[6], pendingEventCode: w[7], pendingEvent: mapped(EVENTS, w[7]), substate: w[8],
    resources: Object.freeze({
      reserveGasG: w[9], propellantG: w[10], energyWh: w[11], hardwareBp: w[12], crewBp: w[13],
      sciencePoints: w[14], fundingCredits: w[15], scheduleDays: w[16], suitOxygenG: w[17], suitEnergyWh: w[18], dustPpm: w[19],
    }),
    descent: Object.freeze({
      altitudeM: w[20], verticalSpeedCmS: w[21], horizontalSpeedCmS: w[22], guidanceBp: w[23],
      targetQualityBp: w[24], legLoadBp: w[25], landingQualityCode: w[26],
      landingQuality: Object.freeze(["unknown", "precision", "safe", "hard"])[w[26]] ?? `unknown_${w[26]}`,
    }),
    airlock: Object.freeze({ pressureKpa: w[27] }),
    eva: Object.freeze({ x: w[28], y: w[29], turns: w[30], objectives: w[31] }),
    endingCode: w[32], ending: mapped(ENDINGS, w[32]),
    latestEventCode: w[33], latestOutcomeCode: w[34], latestEventDrawPpm: w[35], latestOutcomeDrawPpm: w[36],
    digestLow: w[37], digestHigh: w[38], stateDigest: digest.toString(16).padStart(16, "0"),
    plan: Object.freeze({
      profileCode: w[39], profile: Object.freeze(["unset", "margin_first", "science_forward"])[w[39]] ?? `unknown_${w[39]}`,
      pressureCode: w[40], pressure: Object.freeze(["unset", "repeat_cycle_test", "accept_operating_limit"])[w[40]] ?? `unknown_${w[40]}`,
      cargoCode: w[41], cargo: Object.freeze(["unset", "seal_kit", "volatiles_instrument"])[w[41]] ?? `unknown_${w[41]}`,
      returnPolicyCode: w[42], returnPolicy: Object.freeze(["unset", "protected", "extended"])[w[42]] ?? `unknown_${w[42]}`,
    }),
    navigationResolutionCode: w[43], currentObjectiveCode: w[44], surfaceObjectivesCompleted: w[45], returnStep: w[46],
    debriefCauseCode: w[47], debriefCause: mapped(DEBRIEF_CAUSES, w[47]),
    scores: Object.freeze({ safety: w[48], science: w[49], cost: w[50], schedule: w[51], hardware: w[52], risk: w[53] }),
    cueCode: w[54], failureCode: w[55], failure: FAILURES[w[55]] ?? `unknown_${w[55]}`,
    words: Object.freeze([...w]),
  });
}

// JSON.parse alone silently accepts duplicate keys. This small structural scan
// rejects duplicates before a save can reach Blood.
function parseJsonStrict(text) {
  const stack = [];
  let index = 0;
  const fail = (message) => { throw new BloodV3Error("invalid_save", message); };
  const whitespace = () => { while (index < text.length && /\s/.test(text[index])) index += 1; };
  function readString() {
    const start = index;
    index += 1;
    while (index < text.length) {
      const char = text[index];
      if (char === "\\") { index += 2; continue; }
      if (char === '"') { index += 1; return { raw: text.slice(start, index), value: JSON.parse(text.slice(start, index)) }; }
      if (char.charCodeAt(0) < 0x20) fail("Control character in JSON string");
      index += 1;
    }
    fail("Unterminated JSON string");
  }
  function value(context) {
    whitespace();
    const char = text[index];
    if (char === "{") {
      index += 1;
      const frame = { kind: "object", keys: new Set(), context };
      stack.push(frame);
      whitespace();
      if (text[index] === "}") { index += 1; stack.pop(); return; }
      while (index < text.length) {
        whitespace();
        if (text[index] !== '"') fail("Object key must be a string");
        const key = readString().value;
        if (frame.keys.has(key)) fail(`Duplicate JSON key: ${key}`);
        frame.keys.add(key);
        whitespace();
        if (text[index] !== ":") fail("Expected colon after object key");
        index += 1;
        value(frame);
        whitespace();
        if (text[index] === "}") { index += 1; stack.pop(); return; }
        if (text[index] !== ",") fail("Expected comma in object");
        index += 1;
      }
      fail("Unterminated object");
    }
    if (char === "[") {
      index += 1;
      stack.push({ kind: "array", context });
      whitespace();
      if (text[index] === "]") { index += 1; stack.pop(); return; }
      while (index < text.length) {
        value(stack.at(-1));
        whitespace();
        if (text[index] === "]") { index += 1; stack.pop(); return; }
        if (text[index] !== ",") fail("Expected comma in array");
        index += 1;
      }
      fail("Unterminated array");
    }
    if (char === '"') { readString(); return; }
    const rest = text.slice(index);
    const primitive = /^(?:-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null)(?=[\s,\]}]|$)/.exec(rest);
    if (!primitive) fail("Invalid JSON value");
    index += primitive[0].length;
  }
  value(null);
  whitespace();
  if (index !== text.length) fail("Trailing JSON content");
  return JSON.parse(text);
}

export function validateSaveEnvelope(envelope) {
  if (!plainObject(envelope)) throw new BloodV3Error("invalid_save", "Save must be an object");
  const allowed = new Set(["schema_version", "kind", "protocol", "rules", "content", "seed", "commands", "settings"]);
  for (const key of Object.keys(envelope)) if (!allowed.has(key)) throw new BloodV3Error("invalid_save", `Unknown save field: ${key}`);
  if (envelope.schema_version !== SAVE_SCHEMA_VERSION || envelope.kind !== SAVE_KIND) throw new BloodV3Error("unsupported_save", "Unsupported save schema");
  if (envelope.protocol !== BLOOD_ABI_VERSION || envelope.rules !== BLOOD_RULES_VERSION || envelope.content !== BLOOD_CONTENT_VERSION) {
    throw new BloodV3Error("unsupported_save", "Save protocol, rules, or content version does not match");
  }
  const seed = seedBigInt(envelope.seed).toString(10);
  const commands = normalizeCommands(envelope.commands);
  const settings = validateSettings(envelope.settings);
  const normalized = Object.freeze({
    schema_version: SAVE_SCHEMA_VERSION, kind: SAVE_KIND, protocol: BLOOD_ABI_VERSION,
    rules: BLOOD_RULES_VERSION, content: BLOOD_CONTENT_VERSION, seed,
    commands: Object.freeze(commands.map((pair) => Object.freeze([...pair]))), settings,
  });
  if (new TextEncoder().encode(JSON.stringify(normalized)).byteLength > MAX_SAVE_BYTES) {
    throw new BloodV3Error("save_too_large", `Save is too large: exceeds ${MAX_SAVE_BYTES} bytes`);
  }
  return normalized;
}

export function parseSaveText(text) {
  if (typeof text !== "string") throw new BloodV3Error("invalid_save", "Save import must be text");
  if (new TextEncoder().encode(text).byteLength > MAX_SAVE_BYTES) throw new BloodV3Error("save_too_large", `Save is too large: exceeds ${MAX_SAVE_BYTES} bytes`);
  let parsed;
  try { parsed = parseJsonStrict(text); } catch (error) {
    const detail = error instanceof BloodV3Error ? error.message : `Save is not valid JSON: ${error.message}`;
    throw new BloodV3Error("invalid_save", `Save is not valid JSON: ${detail}`);
  }
  return validateSaveEnvelope(parsed);
}

export class BloodV3Adapter {
  constructor(exports, { seed = 2026n, commands = [] } = {}) {
    for (const name of REQUIRED_BLOOD_EXPORTS) {
      if (name === "memory" ? !exports?.memory?.buffer : typeof exports?.[name] !== "function") {
        throw new BloodV3Error("abi_mismatch", `Blood Wasm export ${name} is missing`);
      }
    }
    if (!initializedExports.has(exports)) {
      if (typeof exports.__wasm_call_ctors === "function") exports.__wasm_call_ctors();
      initializedExports.add(exports);
    }
    if (exports.lp_v3_abi_version() !== BLOOD_ABI_VERSION || exports.lp_v3_rules_version() !== BLOOD_RULES_VERSION
      || exports.lp_v3_content_version() !== BLOOD_CONTENT_VERSION || exports.lp_v3_max_commands() !== MAX_COMMANDS) {
      throw new BloodV3Error("abi_mismatch", "Blood protocol, rules, content, or command bound does not match v3");
    }
    this.exports = exports;
    this.seed = seedBigInt(seed);
    this.seedParts = seedParts(this.seed);
    this.commandPairs = normalizeCommands(commands);
    this.commandIds = [];
    this.commandSerial = 0;
    this.state = this.#observe(this.commandPairs);
    if (!this.state.valid) {
      throw new BloodV3Error("invalid_replay", `Blood rejected the command log (${this.state.failure})`, { failureCode: this.state.failureCode, state: this.state });
    }
    this.legalCacheKey = null;
    this.legalCache = null;
  }

  static async fromBytes(bytes, options = {}) {
    const module = await WebAssembly.compile(bytes);
    const imports = WebAssembly.Module.imports(module);
    if (imports.length) throw new BloodV3Error("abi_mismatch", "Blood v3 Wasm must have zero imports");
    const instance = await WebAssembly.instantiate(module, {});
    return new BloodV3Adapter(instance.exports, options);
  }

  static async load(url, options = {}) {
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    if (typeof fetchImpl !== "function") throw new BloodV3Error("wasm_unavailable", "No fetch implementation is available");
    const response = await fetchImpl(url);
    if (!response?.ok) throw new BloodV3Error("wasm_unavailable", `Blood Wasm load failed with HTTP ${response?.status ?? "unknown"}`);
    const { fetchImpl: _ignored, ...adapterOptions } = options;
    return BloodV3Adapter.fromBytes(await response.arrayBuffer(), adapterOptions);
  }

  static fromSave(exports, input) {
    const envelope = typeof input === "string" ? parseSaveText(input) : validateSaveEnvelope(input);
    return new BloodV3Adapter(exports, { seed: envelope.seed, commands: envelope.commands });
  }

  get abiVersion() { return BLOOD_ABI_VERSION; }
  get rulesVersion() { return BLOOD_RULES_VERSION; }
  get contentVersion() { return BLOOD_CONTENT_VERSION; }
  get maxCommands() { return MAX_COMMANDS; }
  get revision() { return this.state.revision; }
  get actionCount() { return this.commandPairs.length; }
  get seedDecimal() { return this.seed.toString(10); }
  get stateDigest() { return this.state.stateDigest; }

  #call(name, commands, capacity) {
    if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 4096) throw new BloodV3Error("invalid_output", "Invalid Blood output capacity");
    const commandBytes = Math.max(8, commands.length * 8);
    const outputBytes = capacity * 4;
    let commandPtr = 0;
    let outputPtr = 0;
    try {
      commandPtr = this.exports.blood_alloc(commandBytes, 4) >>> 0;
      if (!commandPtr) throw new BloodV3Error("abi_mismatch", "blood_alloc failed for command buffer");
      outputPtr = this.exports.blood_alloc(outputBytes, 4) >>> 0;
      if (!outputPtr) throw new BloodV3Error("abi_mismatch", "blood_alloc failed for output buffer");
      // Allocating may grow memory and detach every previous ArrayBuffer view.
      let view = new DataView(this.exports.memory.buffer);
      commands.forEach(([action, parameter], index) => {
        view.setUint32(commandPtr + index * 8, action, true);
        view.setUint32(commandPtr + index * 8 + 4, parameter, true);
      });
      const result = this.exports[name](this.seedParts.lo, this.seedParts.hi, commandPtr, commands.length, outputPtr, capacity) >>> 0;
      // Blood may grow memory while executing; always reacquire the view.
      view = new DataView(this.exports.memory.buffer);
      const words = Array.from({ length: capacity }, (_, index) => view.getUint32(outputPtr + index * 4, true));
      return { result, words };
    } finally {
      if (outputPtr) this.exports.blood_free(outputPtr, outputBytes);
      if (commandPtr) this.exports.blood_free(commandPtr, commandBytes);
    }
  }

  #observe(commands) {
    const { result, words } = this.#call("lp_v3_observe", commands, OBSERVE_WORDS);
    const state = parseObservation(words);
    if (result !== 0 && result !== OBSERVE_WORDS) throw new BloodV3Error("abi_mismatch", `Unexpected observe word count ${result}`);
    return state;
  }

  #legalFor(commands) {
    let capacity = 128;
    let response = this.#call("lp_v3_legal_actions", commands, capacity);
    if (response.result > capacity) {
      capacity = response.result;
      response = this.#call("lp_v3_legal_actions", commands, capacity);
    }
    if (response.result === 0) {
      if (commands.length && !this.#observe(commands).valid) return [];
      throw new BloodV3Error("abi_mismatch", "Blood legal-action query failed");
    }
    const count = response.words[0];
    if (response.result !== count + 1 || count + 1 > capacity) throw new BloodV3Error("abi_mismatch", "Malformed Blood legal-action projection");
    return Object.freeze(response.words.slice(1, count + 1).map((code) => {
      const action = ACTION_BY_CODE[code];
      if (!action) throw new BloodV3Error("abi_mismatch", `Blood returned unknown legal action ${code}`);
      return action;
    }));
  }

  legalActions() {
    const cacheKey = `${this.commandPairs.length}:${this.stateDigest}`;
    if (this.legalCacheKey === cacheKey && this.legalCache) return this.legalCache;
    const actions = this.#legalFor(this.commandPairs);
    this.legalCacheKey = cacheKey;
    this.legalCache = actions;
    return actions;
  }

  legalActionCodes() {
    return this.legalActions().map((action) => action.code);
  }

  isLegal(actionOrId, parameter = 0) {
    const action = this.resolveAction(actionOrId);
    if (!action) return false;
    if (action.parameter === QUALITY) {
      try { integer(parameter, "parameter", 0, 100); } catch { return false; }
    } else if (parameter !== 0) return false;
    return this.legalActionCodes().includes(action.code);
  }

  resolveAction(actionOrId) {
    if (typeof actionOrId === "string") return ACTION_BY_ID[actionOrId] ?? null;
    return ACTION_BY_CODE[actionOrId] ?? null;
  }

  history() {
    const requiredCapacity = 1 + this.commandPairs.length * HISTORY_RECORD_WORDS;
    let response = this.#call("lp_v3_history", this.commandPairs, requiredCapacity);
    if (response.result > requiredCapacity) response = this.#call("lp_v3_history", this.commandPairs, response.result);
    if (response.result === 0) throw new BloodV3Error("invalid_replay", "Blood rejected history replay");
    const count = response.words[0];
    if (response.result !== 1 + count * HISTORY_RECORD_WORDS || count > this.commandPairs.length) {
      throw new BloodV3Error("abi_mismatch", "Malformed Blood history projection");
    }
    const records = [];
    for (let index = 0; index < count; index += 1) {
      const offset = 1 + index * HISTORY_RECORD_WORDS;
      const actionCode = response.words[offset + 2];
      records.push(Object.freeze({
        sequence: response.words[offset], phaseBeforeCode: response.words[offset + 1],
        phaseBefore: PHASES[response.words[offset + 1]] ?? `unknown_${response.words[offset + 1]}`,
        actionCode, actionId: ACTION_BY_CODE[actionCode]?.id ?? `unknown_${actionCode}`,
        eventCode: response.words[offset + 3], outcomeCode: response.words[offset + 4],
        gasAfter: response.words[offset + 5], propellantAfter: response.words[offset + 6], digestLow: response.words[offset + 7],
      }));
    }
    return Object.freeze(records);
  }

  actionIds() {
    return this.commandPairs.map(([action]) => ACTION_BY_CODE[action].id);
  }

  commandLog() {
    return Object.freeze(this.commandPairs.map(([action, parameter], index) => Object.freeze({
      commandId: this.commandIds[index] ?? `replay-${index}`, expectedRevision: index,
      action, actionId: ACTION_BY_CODE[action].id, parameter,
    })));
  }

  #evaluate(commands) {
    const state = this.#observe(commands);
    return { accepted: state.valid, state, legalActions: state.valid ? this.#legalFor(commands) : [] };
  }

  preview(actionOrId, parameter = 0) {
    const action = this.resolveAction(actionOrId);
    if (!action) return Object.freeze({ accepted: false, code: "invalid_action", parameter });
    let candidate;
    try {
      if (action.parameter === QUALITY) integer(parameter, "parameter", 0, 100);
      else if (parameter !== 0) throw new BloodV3Error("invalid_parameter", `${action.id} requires parameter zero`);
      candidate = normalizeCommands([...this.commandPairs, [action.code, parameter]]);
    } catch (error) {
      return Object.freeze({ accepted: false, code: "invalid_parameter", message: error.message });
    }
    const result = this.#evaluate(candidate);
    if (!result.accepted) {
      return Object.freeze({ accepted: false, code: `blood_${result.state.failure}`, failureCode: result.state.failureCode, state: result.state });
    }
    return Object.freeze({ accepted: true, code: "accepted", action, parameter, state: result.state, legalActions: result.legalActions });
  }

  dispatch(actionOrId, parameter = 0, expectedRevision = this.revision, commandId = null) {
    const action = this.resolveAction(actionOrId);
    if (!action) return Object.freeze({ accepted: false, code: "invalid_action", currentRevision: this.revision });
    const expected = integer(expectedRevision, "expected_revision", 0, MAX_COMMANDS);
    if (expected !== this.revision) {
      return Object.freeze({ accepted: false, code: "stale_revision", expectedRevision: expected, currentRevision: this.revision });
    }
    if (commandId !== null) {
      if (typeof commandId !== "string" || commandId.length < 1 || commandId.length > 96) {
        return Object.freeze({ accepted: false, code: "invalid_command_id", currentRevision: this.revision });
      }
      if (this.commandIds.includes(commandId)) {
        return Object.freeze({ accepted: false, code: "duplicate_command", currentRevision: this.revision });
      }
    }
    try {
      if (action.parameter === QUALITY) integer(parameter, "parameter", 0, 100);
      else if (parameter !== 0) throw new BloodV3Error("invalid_parameter", `${action.id} requires parameter zero`);
    } catch (error) {
      return Object.freeze({ accepted: false, code: "invalid_parameter", message: error.message, currentRevision: this.revision });
    }
    if (this.commandPairs.length >= MAX_COMMANDS) return Object.freeze({ accepted: false, code: "command_log_full", currentRevision: this.revision });
    const candidate = normalizeCommands([...this.commandPairs, [action.code, parameter]]);
    const result = this.#evaluate(candidate);
    if (!result.accepted) {
      return Object.freeze({
        accepted: false, code: `blood_${result.state.failure}`, failureCode: result.state.failureCode,
        currentRevision: this.revision, state: result.state,
      });
    }
    if (result.state.revision !== this.revision + 1) throw new BloodV3Error("abi_mismatch", "Blood did not advance exactly one revision");
    this.commandPairs = candidate;
    this.commandSerial += 1;
    const id = commandId ?? `lp-${this.seed.toString(16)}-${this.revision}-${this.commandSerial}`;
    this.commandIds.push(id);
    this.state = result.state;
    return Object.freeze({
      accepted: true, code: "accepted", commandId: id, priorRevision: expected,
      revision: this.revision, action, parameter, state: this.state, legalActions: result.legalActions,
    });
  }

  act(actionOrId, expectedRevision = this.revision, parameter = 0, commandId = null) {
    return this.dispatch(actionOrId, parameter, expectedRevision, commandId);
  }

  exportSave(settings = {}) {
    return validateSaveEnvelope({
      schema_version: SAVE_SCHEMA_VERSION, kind: SAVE_KIND, protocol: BLOOD_ABI_VERSION,
      rules: BLOOD_RULES_VERSION, content: BLOOD_CONTENT_VERSION, seed: this.seedDecimal,
      commands: this.commandPairs.map((pair) => [...pair]), settings,
    });
  }

  exportSaveText(settings = {}) {
    const text = JSON.stringify(this.exportSave(settings));
    if (new TextEncoder().encode(text).byteLength > MAX_SAVE_BYTES) throw new BloodV3Error("save_too_large", "Save is too large: exceeds 32 KiB");
    return text;
  }

  verifyDeterministicReplay() {
    const replay = new BloodV3Adapter(this.exports, { seed: this.seed, commands: this.commandPairs });
    const currentHistory = this.history();
    const replayHistory = replay.history();
    const same = replay.state.stateDigest === this.state.stateDigest && replay.revision === this.revision
      && JSON.stringify(replay.state.words) === JSON.stringify(this.state.words)
      && JSON.stringify(replayHistory) === JSON.stringify(currentHistory);
    return Object.freeze({ ok: same, digest: replay.state.stateDigest, revision: replay.revision, historyRecords: replayHistory.length });
  }
}

export async function loadBloodV3Wasm(url = "wasm/lunar_passage_v3.wasm", options = {}) {
  return BloodV3Adapter.load(url, options);
}