import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { BloodWasmAdapter } from "../blood-wasm-adapter.mjs";
import { MissionCompanion } from "../mission-companion.mjs";
import { prepareMissionRoute } from "../mission-map.mjs";
import {
  DEMO_SAVE_KIND,
  DemoRouteProjectionAdapter,
  acceptedBloodTransitions,
  adapterFromEnvelope,
  announceAndFocus,
  committedBloodState,
  createSaveEnvelope,
  parseSaveText,
  planningSelectionStatus,
  routeTargetForBloodState,
  validateSaveEnvelope,
} from "../demo/demo-state.mjs";

const wasmPath = fileURLToPath(new URL("../dist/lunar_passage_core.wasm", import.meta.url));
const wasmBytes = await readFile(wasmPath);
const wasmModule = await WebAssembly.compile(wasmBytes);
const wasmExports = (await WebAssembly.instantiate(wasmModule, {})).exports;
const routePath = fileURLToPath(new URL("../../data/mission-route.v1.json", import.meta.url));
const route = prepareMissionRoute(JSON.parse(await readFile(routePath, "utf8")));
const htmlPath = fileURLToPath(new URL("../demo/index.html", import.meta.url));
const cssPath = fileURLToPath(new URL("../demo/demo.css", import.meta.url));
const modulePath = fileURLToPath(new URL("../demo/demo.mjs", import.meta.url));
const [html, css, demoSource] = await Promise.all([
  readFile(htmlPath, "utf8"),
  readFile(cssPath, "utf8"),
  readFile(modulePath, "utf8"),
]);

function act(adapter, actionId) {
  const result = adapter.act(actionId, adapter.revision);
  assert.equal(result.accepted, true, `${actionId} should be accepted`);
}

function resolvePending(adapter) {
  const state = adapter.observe();
  const action = state.pending_event === "cabin_seal_trend"
    ? "event.seal.clean_and_inspect"
    : "event.navigation.correct_now";
  act(adapter, action);
}

function planned(seed = 42n, {
  profile = "planning.profile.margin_first",
  evidence = "planning.pressure.repeat_cycle_test",
  cargo = "planning.cargo.seal_kit",
} = {}) {
  const adapter = new BloodWasmAdapter(wasmExports, { seed });
  act(adapter, profile);
  act(adapter, evidence);
  act(adapter, cargo);
  act(adapter, "planning.commit");
  return adapter;
}

function finish(adapter, { seal = "event.seal.use_reserve_gas", navigation = "event.navigation.protect_free_return" } = {}) {
  act(adapter, "transit.advance_watch");
  act(adapter, adapter.observe().pending_event === "cabin_seal_trend" ? seal : navigation);
  act(adapter, "transit.advance_watch");
  act(adapter, adapter.observe().pending_event === "cabin_seal_trend" ? seal : navigation);
  return adapter.observe();
}

test("demo completes both seeded anomalies entirely through Blood", () => {
  const adapter = planned();
  act(adapter, "transit.advance_watch");
  resolvePending(adapter);
  act(adapter, "transit.advance_watch");
  resolvePending(adapter);
  const state = adapter.observe();
  assert.equal(state.phase, "ended");
  assert.ok(["complete_success", "qualified_success", "safe_partial"].includes(state.ending_class));
  assert.equal(state.watch, 2);
  assert.equal(state.action_count, 8);
  assert.ok(state.debrief.first_event_id);
  assert.ok(state.debrief.second_event_id);
  assert.notEqual(state.debrief.first_event_id, state.debrief.second_event_id);
});

test("representative seeds reach complete, qualified, and safe-partial outcomes through Blood", () => {
  const complete = finish(planned(42n));
  assert.equal(complete.ending_class, "complete_success");
  assert.equal(complete.debrief.cause_code, "full_objectives_preserved");

  const qualified = finish(planned(42n, {
    profile: "planning.profile.science_forward",
    evidence: "planning.pressure.accept_operating_limit",
    cargo: "planning.cargo.volatiles_instrument",
  }), { navigation: "event.navigation.correct_now" });
  assert.equal(qualified.ending_class, "qualified_success");
  assert.equal(qualified.debrief.cause_code, "margins_reduced");

  const safePartial = finish(planned(11n), { seal: "event.seal.isolate_airlock" });
  assert.equal(safePartial.ending_class, "safe_partial");
  assert.equal(safePartial.debrief.cause_code, "airlock_isolated");
  assert.equal(safePartial.objective_state, "reduced");
});

test("planning status distinguishes accepted rows and committed Blood margins", () => {
  const adapter = new BloodWasmAdapter(wasmExports, { seed: 42n });
  assert.deepEqual(planningSelectionStatus(adapter).remaining, ["profile", "evidence", "cargo"]);
  act(adapter, "planning.profile.margin_first");
  assert.equal(planningSelectionStatus(adapter).accepted_count, 1);
  assert.deepEqual(planningSelectionStatus(adapter).remaining, ["evidence", "cargo"]);
  act(adapter, "planning.pressure.repeat_cycle_test");
  act(adapter, "planning.cargo.seal_kit");
  assert.equal(committedBloodState(adapter), null);
  act(adapter, "planning.commit");
  const committed = committedBloodState(adapter);
  assert.equal(committed.phase, "transit");
  assert.deepEqual(committed.resources, adapter.observe().resources);
  assert.deepEqual(acceptedBloodTransitions(adapter).map((item) => item.next.revision), [1, 2, 3, 4]);
});

test("demo safe abort is a legal Blood ending and freezes route policy", () => {
  const adapter = planned(2026n);
  act(adapter, "transit.advance_watch");
  const before = adapter.observe();
  assert.equal(adapter.isLegal("mission.abort_objective"), true);
  act(adapter, "mission.abort_objective");
  const ended = adapter.observe();
  assert.equal(ended.phase, "ended");
  assert.equal(ended.ending_class, "safe_partial");
  assert.equal(ended.debrief.cause_code, "safe_abort");
  assert.equal(ended.debrief.second_outcome_code, 30);
  assert.equal(routeTargetForBloodState(ended, 3), 3);
  assert.notEqual(before.state_digest, ended.state_digest);
});

test("save, resume, export text, and valid import preserve deterministic state", () => {
  const adapter = planned(9n);
  act(adapter, "transit.advance_watch");
  const envelope = createSaveEnvelope(adapter, { reduce_motion: true });
  assert.equal(envelope.kind, DEMO_SAVE_KIND);
  validateSaveEnvelope(envelope);
  const exported = JSON.stringify(envelope);
  const imported = parseSaveText(exported);
  const resumed = adapterFromEnvelope(wasmExports, imported);
  assert.deepEqual(resumed.observe(), adapter.observe());
  assert.deepEqual(resumed.actionIds(), adapter.actionIds());
  assert.equal(imported.settings.reduce_motion, true);
});

test("corrupt and oversized imports reject before current state can be replaced", () => {
  const current = planned(77n);
  const digest = current.observe().state_digest;
  assert.throws(() => parseSaveText("{broken"), /valid JSON/);
  assert.throws(() => parseSaveText("x".repeat(4097)), /too large/);
  const badReplay = {
    schema_version: 1,
    kind: DEMO_SAVE_KIND,
    seed: "77",
    action_codes: [8],
    settings: { reduce_motion: false },
  };
  assert.throws(() => adapterFromEnvelope(wasmExports, badReplay), /rejected the compact action log/);
  assert.equal(current.observe().state_digest, digest);
});

test("route queue emits every adjacent authored transition without mutating Blood", () => {
  const scheduled = [];
  const emitted = [];
  const projection = new DemoRouteProjectionAdapter(route, {
    schedule(callback, delay) { scheduled.push({ callback, delay }); return scheduled.length; },
    cancel() {},
  });
  projection.subscribe(({ transitionEvent }) => { if (transitionEvent) emitted.push(transitionEvent); });
  const adapter = planned(42n);
  const digest = adapter.observe().state_digest;
  projection.syncBloodState(adapter.observe());
  while (scheduled.length) scheduled.shift().callback();
  assert.equal(projection.index, 2);
  assert.deepEqual(emitted.map((event) => [event.from_waypoint_id, event.to_waypoint_id]), [
    [route.waypoints[0].id, route.waypoints[1].id],
    [route.waypoints[1].id, route.waypoints[2].id],
  ]);
  assert.ok(emitted.every((event) => event.authoritative === false));
  assert.equal(adapter.observe().state_digest, digest);
});

test("route skip still applies adjacent snapshots and reduced motion uses bounded delay", () => {
  const scheduled = [];
  const emitted = [];
  const projection = new DemoRouteProjectionAdapter(route, {
    reducedMotion: () => true,
    schedule(callback, delay) { scheduled.push({ callback, delay }); return scheduled.length; },
    cancel() {},
  });
  projection.subscribe(({ transitionEvent }) => { if (transitionEvent) emitted.push(transitionEvent); });
  const state = { phase: "ended", debrief: { cause_code: "full_objectives_preserved" } };
  projection.syncBloodState(state);
  assert.equal(scheduled[0].delay, route.transitions[0].movement.reduced_duration_ms);
  projection.skipMotion();
  assert.equal(projection.index, route.waypoints.length - 1);
  assert.equal(emitted.length, route.transitions.length);
  for (let index = 0; index < emitted.length; index += 1) {
    assert.equal(emitted[index].from_waypoint_id, route.waypoints[index].id);
    assert.equal(emitted[index].to_waypoint_id, route.waypoints[index + 1].id);
  }
});

test("safe abort settles its reached presentation target and clears later route motion", () => {
  const adapter = planned(2026n);
  act(adapter, "transit.advance_watch");
  act(adapter, "mission.abort_objective");
  const scheduled = [];
  const projection = new DemoRouteProjectionAdapter(route, {
    schedule(callback, delay) { scheduled.push({ callback, delay }); return scheduled.length; },
    cancel() {},
  });
  for (const transition of acceptedBloodTransitions(adapter)) {
    if (transition.next.phase === "ended" && transition.next.debrief?.cause_code === "safe_abort") projection.skipMotion();
    projection.syncBloodState(transition.next);
  }
  assert.equal(projection.index, 3);
  assert.equal(projection.targets.length, 0);
  assert.equal(projection.timer, null);
  projection.skipMotion();
  assert.equal(projection.index, 3);
});

test("QomputeAI Mission Companion remains optional and proposal-only", async () => {
  const adapter = planned(3n);
  const before = adapter.observe().state_digest;
  const companion = new MissionCompanion(adapter);
  const status = await companion.register({});
  assert.equal(status.webMcpSupported, false);
  assert.equal(status.mode, "proposal only");
  assert.equal(adapter.observe().state_digest, before);
  assert.match(demoSource, /game remains fully playable/i);
  assert.doesNotMatch(demoSource, /setHostPolicy\s*\(/);
});

test("action updates can announce status and move logical focus", () => {
  const live = { textContent: "" };
  let focusOptions = null;
  const heading = { focus(options) { focusOptions = options; } };
  const fakeDocument = { getElementById(id) { return id === "demo-live" ? live : id === "mission-actions-title" ? heading : null; } };
  announceAndFocus(fakeDocument, "Advance accepted at revision 5.");
  assert.equal(live.textContent, "Advance accepted at revision 5.");
  assert.deepEqual(focusOptions, { preventScroll: true });
  assert.match(html, /id="demo-live"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /id="mission-actions-title" tabindex="-1"/);
});

test("demo DOM has unique IDs, complete controls, and responsive accessibility policies", () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ["main-content", "mission-map", "debrief", "qomputeai-mission-companion", "skip-route", "error-dialog", "planning-status-title", "current-task-title", "latest-action-feedback", "debrief-margin-rows"]) assert.ok(ids.includes(id));
  assert.match(html, /type="file"/);
  assert.match(html, /No timer/);
  assert.match(html, /data-progress-stage="watch-2"/);
  assert.match(html, /id="margin-gas">PENDING<\/strong>/);
  assert.match(html, /id="demo-live"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /id="latest-action-feedback">/);
  assert.doesNotMatch(html, /id="event-copy"[^>]*role="status"/);
  assert.match(html, /id="action-controls"[^>]*role="group"/);
  assert.match(html, /<h3 id="ending-class"[^>]*tabindex="-1"/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /\.debrief\[data-ending="complete_success"\]/);
  assert.match(css, /\.ending-class[^}]*color:\s*var\(--paper\)/s);
  assert.match(html, /data-planning-status="profile">Required<\/span>/);
  assert.match(css, /\.planning-brief button\[aria-pressed="true"\]/);
  assert.match(html, /class="seal-boundary"/);
  assert.match(html, /class="observation-cone"/);
  assert.match(css, /@media \(max-width: 560px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.match(demoSource, /if \(prior\.phase === "planning"\)/);
  assert.match(demoSource, /try \{ localStorage\.removeItem\(DEMO_SAVE_KEY\); \} catch/);
});

test("runtime assets are local-only except explicit user-directed QiChat handoff", () => {
  const references = [...html.matchAll(/\s(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(references.every((value) => !/^(?:https?:)?\/\//.test(value)));
  assert.doesNotMatch(css, /url\(\s*["']?https?:/i);
  assert.doesNotMatch(demoSource, /fetch\(\s*["']https?:/i);
  assert.match(demoSource, /\.\.\/dist\/lunar_passage_core\.wasm/);
  assert.match(demoSource, /\.\.\/\.\.\/data\/mission-route\.v1\.json/);
  assert.doesNotMatch(html + css + demoSource, /(?:googletagmanager|google-analytics|segment\.com|mixpanel|fonts\.googleapis)/i);
});
