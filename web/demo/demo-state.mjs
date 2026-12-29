import {
  ACTION_CODE_MAP,
  BloodWasmAdapter,
  MAX_ABI_ACTIONS,
} from "../blood-wasm-adapter.mjs";
import {
  MISSION_MAP_CONTRACT_VERSION,
  MissionMapProjection,
  prepareMissionRoute,
} from "../mission-map.mjs";

export const DEMO_SAVE_SCHEMA = 1;
export const DEMO_SAVE_KIND = "lunar-passage.demo.save";
export const DEMO_SAVE_KEY = "lunar-passage.demo.save.v1";
export const MAX_SAVE_BYTES = 4096;
export const MAX_SEED = 0xffff_ffff_ffff_ffffn;

const KNOWN_CODES = new Set(Object.values(ACTION_CODE_MAP).map((item) => item.code));
const PLANNING_GROUPS = Object.freeze({
  profile: Object.freeze(["planning.profile.margin_first", "planning.profile.science_forward"]),
  evidence: Object.freeze(["planning.pressure.repeat_cycle_test", "planning.pressure.accept_operating_limit"]),
  cargo: Object.freeze(["planning.cargo.seal_kit", "planning.cargo.volatiles_instrument"]),
});

function plainRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function exactKeys(value, keys) {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

export function parseSeed(value) {
  const text = String(value).trim();
  if (!/^(0|[1-9][0-9]{0,19})$/.test(text)) throw new TypeError("Seed must be a decimal unsigned 64-bit integer.");
  const seed = BigInt(text);
  if (seed > MAX_SEED) throw new TypeError("Seed exceeds the unsigned 64-bit maximum.");
  return seed;
}

export function createSaveEnvelope(adapter, settings = {}) {
  const envelope = {
    schema_version: DEMO_SAVE_SCHEMA,
    kind: DEMO_SAVE_KIND,
    seed: adapter.seed.toString(),
    action_codes: [...adapter.actionCodes],
    settings: {
      reduce_motion: Boolean(settings.reduce_motion),
    },
  };
  validateSaveEnvelope(envelope);
  return Object.freeze(envelope);
}

export function validateSaveEnvelope(input) {
  if (!plainRecord(input) || !exactKeys(input, ["schema_version", "kind", "seed", "action_codes", "settings"])) {
    throw new TypeError("Save must be a closed versioned envelope.");
  }
  if (input.schema_version !== DEMO_SAVE_SCHEMA || input.kind !== DEMO_SAVE_KIND) throw new TypeError("Save version or kind is unsupported.");
  parseSeed(input.seed);
  if (!Array.isArray(input.action_codes) || input.action_codes.length > MAX_ABI_ACTIONS || input.action_codes.some((code) => !Number.isInteger(code) || !KNOWN_CODES.has(code))) {
    throw new TypeError("Save action log is invalid for Blood ABI v2.");
  }
  if (!plainRecord(input.settings) || !exactKeys(input.settings, ["reduce_motion"]) || typeof input.settings.reduce_motion !== "boolean") {
    throw new TypeError("Save settings are invalid.");
  }
  const encoded = new TextEncoder().encode(JSON.stringify(input));
  if (encoded.byteLength > MAX_SAVE_BYTES) throw new TypeError("Save exceeds the bounded envelope size.");
  return true;
}

export function parseSaveText(text) {
  if (typeof text !== "string" || new TextEncoder().encode(text).byteLength > MAX_SAVE_BYTES) throw new TypeError("Save file is empty or too large.");
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { throw new TypeError("Save file is not valid JSON."); }
  validateSaveEnvelope(parsed);
  return Object.freeze({
    ...parsed,
    action_codes: Object.freeze([...parsed.action_codes]),
    settings: Object.freeze({ ...parsed.settings }),
  });
}

export function adapterFromEnvelope(wasmExports, envelope) {
  validateSaveEnvelope(envelope);
  return new BloodWasmAdapter(wasmExports, { seed: parseSeed(envelope.seed), actionCodes: envelope.action_codes });
}

export function selectedPlanningGroups(adapter) {
  const ids = new Set(adapter.actionIds());
  return Object.freeze(Object.fromEntries(Object.entries(PLANNING_GROUPS).map(([group, actionIds]) => [group, actionIds.find((id) => ids.has(id)) ?? null])));
}

export function planningComplete(adapter) {
  return Object.values(selectedPlanningGroups(adapter)).every(Boolean);
}

export function planningSelectionStatus(adapter) {
  const selected = selectedPlanningGroups(adapter);
  const remaining = Object.entries(selected).filter(([, actionId]) => !actionId).map(([group]) => group);
  return Object.freeze({
    selected,
    accepted_count: Object.keys(selected).length - remaining.length,
    required_count: Object.keys(selected).length,
    remaining: Object.freeze(remaining),
  });
}

export function acceptedBloodTransitions(adapter) {
  const replay = new BloodWasmAdapter(adapter.exports, { seed: adapter.seed });
  const transitions = [];
  for (const actionId of adapter.actionIds()) {
    const prior = replay.observe();
    const result = replay.act(actionId, replay.revision);
    if (!result.accepted) throw new TypeError("Blood rejected an action from its accepted replay log.");
    transitions.push(Object.freeze({ action_id: actionId, prior, next: replay.observe() }));
  }
  return Object.freeze(transitions);
}

export function committedBloodState(adapter) {
  const commitIndex = adapter.actionIds().indexOf("planning.commit");
  if (commitIndex < 0) return null;
  const replay = new BloodWasmAdapter(adapter.exports, {
    seed: adapter.seed,
    actionCodes: adapter.actionCodes.slice(0, commitIndex + 1),
  });
  return replay.observe();
}

export function bloodCommitForecast(adapter) {
  if (adapter.observe().phase !== "planning" || !planningComplete(adapter) || !adapter.isLegal("planning.commit")) return null;
  const preview = new BloodWasmAdapter(adapter.exports, { seed: adapter.seed, actionCodes: [...adapter.actionCodes] });
  const result = preview.act("planning.commit", preview.revision);
  return result.accepted ? preview.observe() : null;
}

export function routeTargetForBloodState(state, currentIndex = 0) {
  if (state.phase === "planning") return 0;
  if (state.phase === "ended") return state.debrief?.cause_code === "safe_abort" ? currentIndex : 12;
  if (state.watch === 0) return 2;
  if (state.watch === 1) return state.pending_event ? 3 : 4;
  if (state.watch >= 2) return state.pending_event ? 5 : 6;
  return currentIndex;
}

function midpoint(range) {
  return range[0] + ((range[1] - range[0]) / 2);
}

export function authoredSnapshot(route, index, revision, motionPermitted) {
  const waypoint = route.waypoints[index];
  return Object.freeze({
    contract_version: MISSION_MAP_CONTRACT_VERSION,
    route_id: route.id,
    route_schema_version: route.schema_version,
    route_content_version: route.content_version,
    revision,
    current_waypoint_id: waypoint.id,
    visited_waypoint_ids: route.waypoints.slice(0, index).map((item) => item.id),
    motion_permitted: Boolean(motionPermitted),
    telemetry: Object.freeze({
      snapshot_id: `telemetry.demo_projection.r${revision}`,
      waypoint_id: waypoint.id,
      revision,
      source_kind: "authored_scenario_projection",
      live_measurement: false,
      elapsed_time_s: midpoint(waypoint.telemetry.elapsed_time_range_s),
      distance_from_launch_m: midpoint(waypoint.position.distance_from_launch_range_m),
      altitude_m: midpoint(waypoint.position.altitude_range_m),
      velocity_m_s: midpoint(waypoint.telemetry.velocity_range_m_s),
      one_way_signal_delay_s: midpoint(waypoint.telemetry.one_way_signal_delay_range_s),
      attitude_state: waypoint.telemetry.attitude_state,
      maneuver_state: waypoint.telemetry.maneuver_state,
      uncertainty: waypoint.telemetry.uncertainty,
      applicability: waypoint.telemetry.applicability,
    }),
  });
}

export class DemoRouteProjectionAdapter {
  constructor(inputRoute, {
    reducedMotion = () => false,
    schedule = (callback, delay) => globalThis.setTimeout(callback, delay),
    cancel = (token) => globalThis.clearTimeout(token),
  } = {}) {
    this.kind = "authored_demo_projection";
    this.route = prepareMissionRoute(inputRoute);
    this.reducedMotion = reducedMotion;
    this.schedule = schedule;
    this.cancelSchedule = cancel;
    this.index = 0;
    this.revision = 0;
    this.snapshot = authoredSnapshot(this.route, 0, 0, true);
    this.projection = new MissionMapProjection(this.route, { prefersReducedMotion: reducedMotion });
    this.projection.applySnapshot(this.snapshot);
    this.listeners = new Set();
    this.targets = [];
    this.timer = null;
  }

  getSnapshot() { return structuredClone(this.snapshot); }

  subscribe(listener) {
    if (typeof listener !== "function") throw new TypeError("Route listener must be a function.");
    this.listeners.add(listener);
    listener(Object.freeze({ snapshot: this.getSnapshot(), transitionEvent: null }));
    return () => this.listeners.delete(listener);
  }

  publish(transitionEvent) {
    const envelope = Object.freeze({ snapshot: this.getSnapshot(), transitionEvent: structuredClone(transitionEvent) });
    for (const listener of this.listeners) listener(envelope);
  }

  syncBloodState(state) {
    if (state.phase === "ended" && state.debrief?.cause_code === "safe_abort") {
      if (this.timer !== null) this.cancelSchedule(this.timer);
      this.timer = null;
      this.targets = [];
      return Object.freeze({ queued: 0, target: this.index });
    }
    const target = routeTargetForBloodState(state, this.index);
    if (target <= this.index) return Object.freeze({ queued: 0, target: this.index });
    const previousTarget = this.targets.length ? this.targets.at(-1) : this.index;
    for (let next = previousTarget + 1; next <= target; next += 1) this.targets.push(next);
    this.pump();
    return Object.freeze({ queued: target - previousTarget, target });
  }

  pump() {
    if (this.timer !== null || this.targets.length === 0) return;
    const nextIndex = this.targets.shift();
    this.advanceAdjacent(nextIndex);
    if (this.targets.length === 0) return;
    const transition = this.route.transitions[this.index - 1];
    const delay = this.reducedMotion() ? transition.movement.reduced_duration_ms : transition.movement.duration_ms;
    this.timer = this.schedule(() => { this.timer = null; this.pump(); }, delay);
  }

  advanceAdjacent(nextIndex) {
    if (nextIndex !== this.index + 1) throw new TypeError("Demo route projection may only advance to an adjacent authored waypoint.");
    const prior = this.snapshot;
    const transition = this.route.transitions[this.index];
    this.index = nextIndex;
    this.revision += 1;
    this.snapshot = authoredSnapshot(this.route, this.index, this.revision, true);
    const event = Object.freeze({
      type: "mission_waypoint_transition",
      contract_version: MISSION_MAP_CONTRACT_VERSION,
      route_id: this.route.id,
      transition_id: transition.id,
      from_waypoint_id: prior.current_waypoint_id,
      to_waypoint_id: this.snapshot.current_waypoint_id,
      expected_revision: prior.revision,
      revision: this.snapshot.revision,
      satisfied_gate_ids: [...transition.required_gate_ids],
      telemetry_snapshot_id: this.snapshot.telemetry.snapshot_id,
      source_kind: "authored_demo_presentation_policy",
      authoritative: false,
    });
    this.projection.applySnapshot(this.snapshot, { transitionEvent: event });
    this.publish(event);
  }

  skipMotion() {
    if (this.timer !== null) { this.cancelSchedule(this.timer); this.timer = null; }
    while (this.targets.length) this.advanceAdjacent(this.targets.shift());
  }

  stop() {
    if (this.timer !== null) this.cancelSchedule(this.timer);
    this.timer = null;
    this.targets = [];
    this.listeners.clear();
  }
}

export function announceAndFocus(documentObject, message, focusId = "mission-actions-title") {
  const live = documentObject?.getElementById?.("demo-live");
  if (live) live.textContent = message;
  const target = documentObject?.getElementById?.(focusId);
  target?.focus?.({ preventScroll: true });
}
