import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import {
  BloodAbiError,
  BloodWasmAdapter,
  MAX_ABI_ACTIONS,
  REQUIRED_BLOOD_EXPORTS,
} from "../blood-wasm-adapter.mjs";

const wasmPath = fileURLToPath(new URL("../dist/lunar_passage_core.wasm", import.meta.url));
const wasmBytes = await readFile(wasmPath);
const wasmModule = await WebAssembly.compile(wasmBytes);

async function realAdapter(seed = 42n, actionCodes = []) {
  const instance = await WebAssembly.instantiate(wasmModule, {});
  return new BloodWasmAdapter(instance.exports, { seed, actionCodes });
}

function accepted(adapter, actionId) {
  const result = adapter.act(actionId, adapter.revision);
  assert.equal(result.accepted, true, `${actionId}: ${result.code}`);
  return result;
}

function plan(adapter, { profile, evidence, cargo }) {
  accepted(adapter, `planning.profile.${profile}`);
  accepted(adapter, `planning.pressure.${evidence}`);
  accepted(adapter, `planning.cargo.${cargo}`);
  accepted(adapter, "planning.commit");
}

function resolveCurrent(adapter, { seal, navigation }) {
  const event = adapter.observe().pending_event;
  if (event === "cabin_seal_trend") return accepted(adapter, `event.seal.${seal}`);
  if (event === "navigation_residual") return accepted(adapter, `event.navigation.${navigation}`);
  assert.fail(`No pending event at revision ${adapter.revision}`);
}

function finish(adapter, choices) {
  accepted(adapter, "transit.advance_watch");
  resolveCurrent(adapter, choices);
  accepted(adapter, "transit.advance_watch");
  return resolveCurrent(adapter, choices);
}

test("real Wasm has zero imports and the complete ABI v2 export group", () => {
  assert.deepEqual(WebAssembly.Module.imports(wasmModule), []);
  const names = new Set(WebAssembly.Module.exports(wasmModule).map(({ name }) => name));
  for (const name of REQUIRED_BLOOD_EXPORTS) assert.equal(names.has(name), true, `missing ${name}`);
});

test("u64 projections normalize signed WebAssembly values and fail closed", async () => {
  for (let seed = 0; seed < 64; seed += 1) {
    const adapter = await realAdapter(BigInt(seed));
    assert.match(adapter.observe().state_digest, /^[0-9a-f]{16}$/, `seed ${seed}`);
  }
  const adapter = await realAdapter(42n);
  assert.equal(BigInt.asUintN(64, adapter.exports.lp_replay_revision(42n, 8n, 1)), 0xffff_ffff_ffff_ffffn);
  assert.throws(
    () => new BloodWasmAdapter(adapter.exports, { seed: 42n, actionCodes: [8] }),
    (error) => error instanceof BloodAbiError && error.code === "invalid_action_log",
  );
});

test("planning projections change the seeded first anomaly while preserving both events", async () => {
  const protectedPlan = await realAdapter(42n);
  plan(protectedPlan, { profile: "margin_first", evidence: "repeat_cycle_test", cargo: "seal_kit" });
  accepted(protectedPlan, "transit.advance_watch");
  assert.equal(protectedPlan.observe().pending_event, "navigation_residual");

  const exposedPlan = await realAdapter(42n);
  plan(exposedPlan, { profile: "margin_first", evidence: "accept_operating_limit", cargo: "volatiles_instrument" });
  accepted(exposedPlan, "transit.advance_watch");
  assert.equal(exposedPlan.observe().pending_event, "cabin_seal_trend");

  resolveCurrent(protectedPlan, { seal: "use_reserve_gas", navigation: "protect_free_return" });
  accepted(protectedPlan, "transit.advance_watch");
  assert.equal(protectedPlan.observe().pending_event, "cabin_seal_trend");

  resolveCurrent(exposedPlan, { seal: "use_reserve_gas", navigation: "protect_free_return" });
  accepted(exposedPlan, "transit.advance_watch");
  assert.equal(exposedPlan.observe().pending_event, "navigation_residual");
});

test("an eight-action mission projects complete outcome, resources, records, and causal debrief", async () => {
  const adapter = await realAdapter(42n);
  plan(adapter, { profile: "margin_first", evidence: "repeat_cycle_test", cargo: "seal_kit" });
  const result = finish(adapter, { seal: "use_reserve_gas", navigation: "protect_free_return" });
  const state = adapter.observe();

  assert.equal(result.debrief.ending_class, "complete_success");
  assert.equal(adapter.revision, MAX_ABI_ACTIONS);
  assert.equal(state.phase, "ended");
  assert.deepEqual(state.selected_plan, {
    profile: "margin_first",
    evidence: "repeat_cycle_test",
    cargo: "seal_kit",
  });
  assert.equal(state.watch, 2);
  assert.deepEqual(state.resources, {
    reserve_gas_g: 8_200,
    propellant_g: 18_000,
    hardware_bp: 10_000,
    science_milli: 500,
  });
  assert.equal(state.objective_state, "open");
  assert.equal(state.ending_class, "complete_success");
  assert.deepEqual(state.latest_record, {
    sequence: 8,
    event_id: "cabin_seal_trend",
    outcome_code: 4,
    event_draw_ppm: 0,
    outcome_draw_ppm: 0,
  });
  assert.deepEqual(state.debrief, {
    ending_class: "complete_success",
    cause_code: "full_objectives_preserved",
    first_event_id: "navigation_residual",
    first_outcome_code: 12,
    second_event_id: "cabin_seal_trend",
    second_outcome_code: 4,
  });
  assert.deepEqual(adapter.legalActions(), []);
});

test("real Wasm reaches qualified and safe-partial endings without JavaScript outcome rules", async () => {
  const qualified = await realAdapter(42n);
  plan(qualified, { profile: "science_forward", evidence: "accept_operating_limit", cargo: "volatiles_instrument" });
  finish(qualified, { seal: "use_reserve_gas", navigation: "correct_now" });
  assert.equal(qualified.observe().ending_class, "qualified_success");
  assert.equal(qualified.observe().debrief.cause_code, "margins_reduced");

  const partial = await realAdapter(42n);
  plan(partial, { profile: "margin_first", evidence: "repeat_cycle_test", cargo: "seal_kit" });
  finish(partial, { seal: "isolate_airlock", navigation: "protect_free_return" });
  assert.equal(partial.observe().ending_class, "safe_partial");
  assert.equal(partial.observe().objective_state, "reduced");
  assert.equal(partial.observe().debrief.cause_code, "airlock_isolated");

  const aborted = await realAdapter(7n);
  plan(aborted, { profile: "margin_first", evidence: "repeat_cycle_test", cargo: "seal_kit" });
  accepted(aborted, "mission.abort_objective");
  assert.equal(aborted.observe().ending_class, "safe_partial");
  assert.equal(aborted.observe().debrief.cause_code, "safe_abort");
});

test("every seed in the certified sweep has an eight-action survivable path with bounded resources", async () => {
  for (let seed = 0; seed < 256; seed += 1) {
    const adapter = await realAdapter(BigInt(seed));
    plan(adapter, { profile: "science_forward", evidence: "accept_operating_limit", cargo: "volatiles_instrument" });
    finish(adapter, { seal: "isolate_airlock", navigation: "protect_free_return" });
    const state = adapter.observe();
    assert.equal(state.phase, "ended", `seed ${seed}`);
    assert.equal(state.ending_class, "safe_partial", `seed ${seed}`);
    assert.equal(state.debrief.first_event_id === state.debrief.second_event_id, false, `seed ${seed}`);
    assert.ok(state.resources.reserve_gas_g >= 0 && state.resources.reserve_gas_g <= 12_000, `seed ${seed}`);
    assert.ok(state.resources.propellant_g >= 0 && state.resources.propellant_g <= 18_000, `seed ${seed}`);
    assert.ok(state.resources.hardware_bp >= 0 && state.resources.hardware_bp <= 10_000, `seed ${seed}`);
    assert.ok(state.resources.science_milli >= 0 && state.resources.science_milli <= 10_000, `seed ${seed}`);
  }
});

test("adapter preserves stale-revision, closed-action, and compact-log validation", async () => {
  const adapter = await realAdapter(11n);
  const before = adapter.observe();
  assert.deepEqual(adapter.act("planning.commit", 1), {
    accepted: false,
    code: "stale_revision",
    expected_revision: 1,
    current_revision: 0,
  });
  assert.deepEqual(adapter.observe(), before);
  assert.deepEqual(adapter.act("event.navigation.correct_now", 0), {
    accepted: false,
    code: "action_not_legal",
    current_revision: 0,
  });
  assert.deepEqual(adapter.observe(), before);

  const fullPlanningLog = await realAdapter(11n);
  for (let index = 0; index < MAX_ABI_ACTIONS; index += 1) {
    accepted(fullPlanningLog, index % 2 === 0 ? "planning.profile.margin_first" : "planning.profile.science_forward");
  }
  assert.deepEqual(fullPlanningLog.act("planning.commit", 8), {
    accepted: false,
    code: "abi_log_full",
    current_revision: 8,
  });
  assert.throws(
    () => new BloodWasmAdapter(fullPlanningLog.exports, { seed: 11n, actionCodes: Array(9).fill(1) }),
    (error) => error instanceof BloodAbiError && error.code === "invalid_action_log",
  );
});
