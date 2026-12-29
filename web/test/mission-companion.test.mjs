import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { BloodWasmAdapter } from "../blood-wasm-adapter.mjs";
import {
  MISSION_COMPANION_PROTOCOL,
  MissionCompanion,
  TOOL_IDS,
  TOOL_REVISIONS,
  TOOL_SCHEMAS,
} from "../mission-companion.mjs";
import { handoffState } from "../mission-companion-ui.mjs";
import { MISSION_COMPANION_MODEL, MODEL_HANDOFF_COPY, QICHAT_ORIGIN } from "../model-metadata.mjs";

async function realAdapter(seed = 11n) {
  const path = fileURLToPath(new URL("../dist/lunar_passage_core.wasm", import.meta.url));
  const bytes = await readFile(path);
  const { instance } = await WebAssembly.instantiate(bytes, {});
  return new BloodWasmAdapter(instance.exports, { seed });
}

function contextInput(adapter, extra = {}) {
  return {
    protocol: MISSION_COMPANION_PROTOCOL,
    at_revision: adapter.revision,
    decision_id: adapter.decisionId(),
    ...extra,
  };
}

function directInput(adapter, actionId, extra = {}) {
  return {
    protocol: MISSION_COMPANION_PROTOCOL,
    command_id: `cmd_test_${adapter.revision}_${actionId.replaceAll(".", "_")}`,
    expected_revision: adapter.revision,
    decision_id: adapter.decisionId(),
    action_id: actionId,
    parameters: {},
    ...extra,
  };
}

test("model metadata exactly pins QiChat's default E4B Q4_K_M variant", () => {
  assert.deepEqual(MISSION_COMPANION_MODEL, {
    id: "qomputeai-gemma-4-e4b-q4-k-m",
    label: "Gemma 4 E4B · Q4_K_M",
    file: "QomputeAI-Google-Gemma-4-E4B-it-q4_k_m.gguf",
    sizeBytes: 5_335_291_136,
    sha256: "0cb0a99d3efa5e9b4ea63b52fe47eb6eac102a3bcab38ea4013b0390f606110e",
    license: "Apache-2.0",
    origin: "https://qichat.ai",
  });
  assert.equal(QICHAT_ORIGIN, "https://qichat.ai");
  assert.match(MODEL_HANDOFF_COPY.isolationNote, /prevents Lunar Passage from inspecting or reading/);
  assert.match(MODEL_HANDOFF_COPY.isolationNote, /does not test whether the model is cached/);
});

test("real Blood Wasm supplies legal actions and rejects stale revisions", async () => {
  const adapter = await realAdapter();
  assert.equal(adapter.abiVersion, 2);
  assert.equal(adapter.rulesVersion, 2);
  assert.equal(adapter.revision, 0);
  assert.deepEqual(adapter.legalActions().map((action) => action.action_id), [
    "planning.profile.margin_first",
    "planning.profile.science_forward",
    "planning.pressure.repeat_cycle_test",
    "planning.pressure.accept_operating_limit",
    "planning.cargo.seal_kit",
    "planning.cargo.volatiles_instrument",
    "planning.commit",
  ]);

  const accepted = adapter.act("planning.pressure.accept_operating_limit", 0);
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.revision, 1);
  const before = adapter.observe();
  const stale = adapter.act("planning.cargo.volatiles_instrument", 0);
  assert.deepEqual(stale, { accepted: false, code: "stale_revision", expected_revision: 0, current_revision: 1 });
  assert.deepEqual(adapter.observe(), before);

  assert.equal(adapter.act("planning.cargo.volatiles_instrument", 1).accepted, true);
  assert.equal(adapter.act("planning.commit", 2).accepted, true);
  assert.deepEqual(adapter.legalActions().map((action) => action.action_id), ["transit.advance_watch", "mission.abort_objective"]);
});

test("all registered tools use stable IDs, revisions, closed schemas, and QiChat exposure", async () => {
  const adapter = await realAdapter();
  const companion = new MissionCompanion(adapter);
  const definitions = [];
  const fakeDocument = {
    modelContext: {
      registerTool(definition, options) {
        definitions.push({ definition, options });
        return Promise.resolve();
      },
    },
  };
  const status = await companion.register(fakeDocument);
  assert.equal(status.toolsExposed, true);
  assert.deepEqual(definitions.map(({ definition }) => definition.name), Object.values(TOOL_IDS));
  for (const { definition, options } of definitions) {
    assert.equal(TOOL_REVISIONS[definition.name], 2);
    assert.strictEqual(definition.inputSchema, TOOL_SCHEMAS[definition.name]);
    assert.equal(definition.inputSchema.additionalProperties, false);
    assert.deepEqual(definition.exposedTo, [QICHAT_ORIGIN]);
    assert.ok(options.signal instanceof AbortSignal);
  }
  assert.equal(definitions.find(({ definition }) => definition.name === TOOL_IDS.observe).definition.annotations.readOnlyHint, true);
  assert.equal(definitions.find(({ definition }) => definition.name === TOOL_IDS.act).definition.annotations.consequentialHint, true);

  const observed = await definitions.find(({ definition }) => definition.name === TOOL_IDS.observe).definition.execute({ protocol: MISSION_COMPANION_PROTOCOL });
  assert.equal(observed.ok, true);
  assert.equal(observed.tool_revision, 2);
  assert.deepEqual(observed.selected_plan, { profile: "margin_first", evidence: "accept_operating_limit", cargo: "seal_kit" });
  assert.deepEqual(observed.resources, { reserve_gas_g: 0, propellant_g: 0, hardware_bp: 0, science_milli: 0 });
  assert.equal(observed.debrief, null);
  assert.equal(companion.status().connected, true);
  const unknown = await definitions.find(({ definition }) => definition.name === TOOL_IDS.observe).definition.execute({ protocol: MISSION_COMPANION_PROTOCOL, surprise: true });
  assert.equal(unknown.code, "invalid_input");
});

test("proposal-only is the default and proposals never mutate Blood state", async () => {
  const adapter = await realAdapter();
  const companion = new MissionCompanion(adapter, { hostPolicy: { directActionEnabled: true, actionScopes: ["*"] } });
  assert.equal(companion.status().mode, "proposal only");
  const actionId = "planning.pressure.accept_operating_limit";
  const proposal = companion.proposeAction({
    ...contextInput(adapter),
    action_id: actionId,
    parameters: {},
    rationale: "Preserve schedule while accepting the visible pressure margin.",
  });
  assert.equal(proposal.ok, true);
  assert.equal(proposal.authoritative, false);
  assert.equal(adapter.revision, 0);
  const denied = await companion.act(directInput(adapter, actionId));
  assert.equal(denied.code, "scope_denied");
  assert.equal(adapter.revision, 0);
});

test("only a host can enable scoped direct action and stale calls fail closed", async () => {
  const adapter = await realAdapter();
  const companion = new MissionCompanion(adapter);
  assert.equal(companion.setHostPolicy({ directActionEnabled: true, actionScopes: ["planning.*"] }, { isHost: false }).code, "host_required");
  assert.equal(companion.status().mode, "proposal only");
  assert.equal(companion.setHostPolicy({ directActionEnabled: true, actionScopes: ["planning.*"] }, { isHost: true }).ok, true);

  const first = await companion.act(directInput(adapter, "planning.pressure.accept_operating_limit"));
  assert.equal(first.ok, true);
  assert.equal(adapter.revision, 1);
  const stale = await companion.act(directInput(adapter, "planning.cargo.volatiles_instrument", {
    command_id: "cmd_stale_revision_01",
    expected_revision: 0,
    decision_id: "lp.abi2.rules2.planning.r0",
  }));
  assert.equal(stale.code, "stale_revision");
  assert.equal(adapter.revision, 1);

  companion.setHostPolicy({ actionScopes: ["event.*"] }, { isHost: true });
  const outsideScope = await companion.act(directInput(adapter, "planning.cargo.volatiles_instrument", { command_id: "cmd_outside_scope_01" }));
  assert.equal(outsideScope.code, "scope_denied");
  assert.equal(adapter.revision, 1);
});

test("handoff state gives direct-to-QiChat fallback and waiting instructions", () => {
  const unsupported = handoffState({ wasmReady: true, webMcpSupported: false, toolsExposed: false, connected: false });
  assert.equal(unsupported.code, "webmcp_unsupported");
  assert.match(unsupported.message, /still open QiChat/);
  const waiting = handoffState({ wasmReady: true, webMcpSupported: true, toolsExposed: true, connected: false });
  assert.equal(waiting.code, "waiting_for_qichat");
  assert.match(waiting.message, /Settings → Tools/);
  const connected = handoffState({ wasmReady: true, webMcpSupported: true, toolsExposed: true, connected: true, mode: "proposal only" });
  assert.equal(connected.code, "connected");
  assert.match(connected.message, /proposal only/);
});

test("prototype handoff uses an explicit link and no automatic navigation", async () => {
  const html = await readFile(fileURLToPath(new URL("../prototype/index.html", import.meta.url)), "utf8");
  const bootstrap = await readFile(fileURLToPath(new URL("../prototype/mission-companion-bootstrap.mjs", import.meta.url)), "utf8");
  const ui = await readFile(fileURLToPath(new URL("../mission-companion-ui.mjs", import.meta.url)), "utf8");
  assert.match(html, /id="qomputeai-mission-companion"/);
  assert.match(html, /mission-companion-bootstrap\.mjs/);
  assert.match(ui, /"a", "Open QiChat"/);
  assert.match(ui, /Lunar Passage never opens QiChat automatically/);
  assert.doesNotMatch(bootstrap, /location\s*=|location\.assign|location\.replace|window\.open/);
});
