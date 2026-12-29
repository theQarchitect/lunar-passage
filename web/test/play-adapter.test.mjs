import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  ACTION_DEFINITIONS,
  BloodV3Adapter,
  BloodV3Error,
  MAX_COMMANDS,
  MAX_SAVE_BYTES,
  OBSERVE_WORDS,
  parseSaveText,
} from "../../game-app/src/runtime/BloodV3Adapter.js";

const wasmPath = new URL("../../game-app/public/wasm/lunar_passage_v3.wasm", import.meta.url);
const fixturePath = new URL("../../game-core-v3/smoke/fixtures.json", import.meta.url);
const [wasmBytes, fixture] = await Promise.all([
  readFile(wasmPath),
  readFile(fixturePath, "utf8").then(JSON.parse),
]);
const adapter = (options = {}) => BloodV3Adapter.fromBytes(wasmBytes, { seed: 42n, ...options });

function accepted(instance, action, parameter = 0) {
  const result = instance.dispatch(action, parameter, instance.revision);
  assert.equal(result.accepted, true, `${action} should be accepted: ${JSON.stringify(result)}`);
  return result;
}

function historyWords(records) {
  return [
    records.length,
    ...records.flatMap((record) => [
      record.sequence, record.phaseBeforeCode, record.actionCode, record.eventCode,
      record.outcomeCode, record.gasAfter, record.propellantAfter, record.digestLow,
    ]),
  ];
}

test("adapter loads the exact v3 Wasm, observes 64 words, and parses the initial projection", async () => {
  const instance = await adapter();
  assert.equal(instance.abiVersion, 3);
  assert.equal(instance.rulesVersion, 3);
  assert.equal(instance.contentVersion, 1);
  assert.equal(instance.maxCommands, 160);
  assert.equal(instance.state.words.length, OBSERVE_WORDS);
  assert.deepEqual(instance.state.words, fixture.initial.observe);
  assert.deepEqual(instance.legalActionCodes(), fixture.initial.legal.slice(1));
  assert.deepEqual(historyWords(instance.history()), fixture.initial.history);
  assert.equal(instance.state.pendingEvent, null);
  assert.equal(instance.state.ending, null);
  assert.equal(instance.state.debriefCause, null);
  assert.equal(instance.state.phase, "planning");
  assert.equal(instance.state.revision, 0);
});

test("legal actions and history match the full 55-command Blood fixture exactly", async () => {
  const instance = await adapter({ commands: fixture.mission.commands });
  assert.deepEqual(instance.state.words, fixture.mission.observe);
  assert.deepEqual(historyWords(instance.history()), fixture.mission.history);
  assert.deepEqual(instance.legalActionCodes(), fixture.mission.legal.slice(1));
  assert.equal(instance.history().length, 55);
  assert.equal(instance.state.phase, "debrief");
  assert.equal(instance.state.ending, "complete_success");
  assert.equal(instance.state.debriefCause, "full_objectives_preserved");
  assert.deepEqual(instance.state.scores, {
    safety: fixture.mission.observe[48],
    science: fixture.mission.observe[49],
    cost: fixture.mission.observe[50],
    schedule: fixture.mission.observe[51],
    hardware: fixture.mission.observe[52],
    risk: fixture.mission.observe[53],
  });
});

test("all 56 stable action mappings are unique and parameter classes are enforced", () => {
  assert.equal(ACTION_DEFINITIONS.length, 56);
  assert.equal(new Set(ACTION_DEFINITIONS.map((action) => action.code)).size, 56);
  assert.equal(new Set(ACTION_DEFINITIONS.map((action) => action.id)).size, 56);
  for (const [index, action] of ACTION_DEFINITIONS.entries()) assert.equal(action.code, index + 1);
  assert.equal(ACTION_DEFINITIONS[12].id, "transit.navigation.correct_now");
  assert.equal(ACTION_DEFINITIONS[12].parameter, "quality");
  assert.equal(ACTION_DEFINITIONS[0].parameter, "none");
});

test("dispatch uses expected revisions, bounded parameters, and caller idempotency", async () => {
  const instance = await adapter();
  const first = instance.dispatch("planning.profile.margin_first", 0, 0, "command-1");
  assert.equal(first.accepted, true);
  assert.equal(first.revision, 1);
  assert.equal(instance.commandLog()[0].commandId, "command-1");
  const duplicate = instance.dispatch("planning.profile.margin_first", 0, 1, "command-1");
  assert.deepEqual(duplicate, { accepted: false, code: "duplicate_command", currentRevision: 1 });
  const stale = instance.dispatch("planning.pressure.repeat_cycle_test", 0, 0);
  assert.equal(stale.accepted, false);
  assert.equal(stale.code, "stale_revision");
  assert.equal(instance.revision, 1);
  const badParameter = instance.dispatch("planning.profile.margin_first", 1, 1);
  assert.equal(badParameter.accepted, false);
  assert.equal(badParameter.code, "invalid_parameter");
  const badAction = instance.dispatch(57, 0, 1);
  assert.equal(badAction.accepted, false);
  assert.equal(badAction.code, "invalid_action");
  assert.equal(instance.revision, 1);
  assert.equal(instance.state.words[5], 1);
});

test("Blood rejects illegal phase/action parameters without changing digest or revision", async () => {
  const instance = await adapter();
  const digest = instance.stateDigest;
  const wrongPhase = instance.dispatch("descent.commit.touchdown", 50, 0);
  assert.equal(wrongPhase.accepted, false);
  assert.equal(wrongPhase.code, "blood_illegal_action_state");
  assert.equal(wrongPhase.failureCode, 4);
  assert.equal(instance.revision, 0);
  assert.equal(instance.stateDigest, digest);
  const qualityTooHigh = instance.dispatch("transit.navigation.correct_now", 101, 0);
  assert.equal(qualityTooHigh.accepted, false);
  assert.equal(qualityTooHigh.code, "invalid_parameter");
  assert.equal(instance.revision, 0);
  assert.equal(instance.stateDigest, digest);
  assert.deepEqual(instance.history(), []);
});

test("preview is a Blood-only forecast and never mutates the live command log", async () => {
  const instance = await adapter();
  accepted(instance, "planning.profile.margin_first");
  accepted(instance, "planning.pressure.repeat_cycle_test");
  accepted(instance, "planning.cargo.volatiles_instrument");
  accepted(instance, "planning.return_policy.protected");
  const beforeDigest = instance.stateDigest;
  const beforeCommands = JSON.stringify(instance.commandPairs);
  const forecast = instance.preview("planning.commit");
  assert.equal(forecast.accepted, true);
  assert.equal(forecast.state.resources.reserveGasG, 12000);
  assert.equal(forecast.state.resources.propellantG, 18000);
  assert.equal(forecast.state.resources.energyWh, 9000);
  assert.equal(forecast.state.phase, "launch");
  assert.equal(instance.stateDigest, beforeDigest);
  assert.equal(JSON.stringify(instance.commandPairs), beforeCommands);
  const committed = accepted(instance, "planning.commit");
  assert.deepEqual(committed.state.words, forecast.state.words);
  assert.deepEqual(committed.state.resources, forecast.state.resources);
});

test("deterministic replay reproduces observation, digest, and every history record", async () => {
  const instance = await adapter({ commands: fixture.mission.commands });
  const replay = instance.verifyDeterministicReplay();
  assert.deepEqual(replay, {
    ok: true,
    digest: instance.stateDigest,
    revision: instance.revision,
    historyRecords: 55,
  });
  const other = await adapter({ commands: fixture.mission.commands });
  assert.deepEqual(other.state.words, instance.state.words);
  assert.deepEqual(other.history(), instance.history());
  const divergent = await adapter({ seed: 43n, commands: fixture.mission.commands });
  assert.notEqual(divergent.stateDigest, instance.stateDigest);
});

test("save export/import is bounded, versioned, and atomically replayed through Blood", async () => {
  const instance = await adapter({ seed: 9n });
  accepted(instance, "planning.profile.science_forward");
  accepted(instance, "planning.pressure.accept_operating_limit");
  accepted(instance, "planning.cargo.volatiles_instrument");
  accepted(instance, "planning.return_policy.extended");
  const text = instance.exportSaveText({ reduced_motion: true, muted: true, no_timer: true });
  assert.ok(new TextEncoder().encode(text).byteLength <= MAX_SAVE_BYTES);
  const parsed = parseSaveText(text);
  assert.equal(parsed.seed, "9");
  assert.equal(parsed.settings.reduced_motion, true);
  assert.deepEqual(parsed.commands, [[2, 0], [4, 0], [6, 0], [8, 0]]);
  const restored = BloodV3Adapter.fromSave(instance.exports, text);
  assert.deepEqual(restored.state.words, instance.state.words);
  assert.deepEqual(restored.history(), instance.history());
  assert.deepEqual(restored.commandPairs, instance.commandPairs);
  assert.equal(restored.verifyDeterministicReplay().ok, true);
});

test("corrupt, duplicate-key, oversized, unsupported, and invalid-replay saves are rejected", async () => {
  const instance = await adapter();
  const before = instance.stateDigest;
  assert.throws(() => parseSaveText("{broken"), /valid JSON|JSON/i);
  const valid = instance.exportSaveText();
  const validSeed = JSON.parse(valid).seed;
  const duplicate = valid.replace(`"seed":"${validSeed}"`, `"seed":"${validSeed}","seed":"${validSeed}"`);
  assert.notEqual(duplicate, valid);
  assert.throws(() => parseSaveText(duplicate), /Duplicate JSON key/);
  assert.throws(() => parseSaveText("x".repeat(MAX_SAVE_BYTES + 1)), /too large/);
  const unsupported = JSON.parse(valid);
  unsupported.protocol = 2;
  assert.throws(() => parseSaveText(JSON.stringify(unsupported)), /version/);
  const unknownField = JSON.parse(valid);
  unknownField.extra = true;
  assert.throws(() => parseSaveText(JSON.stringify(unknownField)), /Unknown save field/);
  const badParameter = JSON.parse(valid);
  badParameter.commands = [[1, 1]];
  assert.throws(() => parseSaveText(JSON.stringify(badParameter)), /parameter/);
  const badReplay = JSON.parse(valid);
  badReplay.commands = [[33, 0]];
  assert.throws(() => BloodV3Adapter.fromSave(instance.exports, badReplay), /rejected/);
  const tooMany = JSON.parse(valid);
  tooMany.commands = Array.from({ length: MAX_COMMANDS + 1 }, () => [1, 0]);
  assert.throws(() => parseSaveText(JSON.stringify(tooMany)), /at most 160/);
  assert.equal(instance.stateDigest, before);
});

test("a full bounded command log can be replayed without stale memory views", async () => {
  const commands = Array.from({ length: MAX_COMMANDS }, (_, index) => [index % 2 === 0 ? 1 : 2, 0]);
  const instance = await adapter({ seed: 0xffff_ffff_ffff_ffffn, commands });
  assert.equal(instance.actionCount, MAX_COMMANDS);
  assert.equal(instance.revision, MAX_COMMANDS);
  assert.equal(instance.verifyDeterministicReplay().ok, true);
  const full = instance.dispatch(1, 0, instance.revision);
  assert.equal(full.accepted, false);
  assert.equal(full.code, "command_log_full");
});