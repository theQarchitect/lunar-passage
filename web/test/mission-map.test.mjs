import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import {
  MISSION_MAP_CONTRACT_VERSION,
  MissionMapContractError,
  MissionMapProjection,
  createDesignPreviewAdapter,
  movementPlan,
  prepareMissionRoute,
  validateMissionMapSnapshot,
  validateMissionRoute,
  validateWaypointTransitionEvent,
} from "../mission-map.mjs";

const routePath = fileURLToPath(new URL("../../data/mission-route.v1.json", import.meta.url));
const rawRoute = JSON.parse(await readFile(routePath, "utf8"));
const route = prepareMissionRoute(rawRoute);

function midpoint(range) {
  return range[0] + (range[1] - range[0]) / 2;
}

function snapshotAt(index, revision = index, motionPermitted = true) {
  const waypoint = route.waypoints[index];
  return {
    contract_version: MISSION_MAP_CONTRACT_VERSION,
    route_id: route.id,
    route_schema_version: route.schema_version,
    route_content_version: route.content_version,
    revision,
    current_waypoint_id: waypoint.id,
    visited_waypoint_ids: route.waypoints.slice(0, index).map((item) => item.id),
    motion_permitted: motionPermitted,
    telemetry: {
      snapshot_id: `telemetry.test.r${revision}`,
      waypoint_id: waypoint.id,
      revision,
      source_kind: "authoritative_simulation_projection",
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
    },
  };
}

function eventBetween(fromIndex, expectedRevision = fromIndex) {
  const transition = route.transitions[fromIndex];
  const next = snapshotAt(fromIndex + 1, expectedRevision + 1);
  return {
    type: "mission_waypoint_transition",
    contract_version: MISSION_MAP_CONTRACT_VERSION,
    route_id: route.id,
    transition_id: transition.id,
    from_waypoint_id: transition.from_waypoint_id,
    to_waypoint_id: transition.to_waypoint_id,
    expected_revision: expectedRevision,
    revision: expectedRevision + 1,
    satisfied_gate_ids: [...transition.required_gate_ids],
    telemetry_snapshot_id: next.telemetry.snapshot_id,
  };
}

test("route JSON is schema-valid, authored, non-live, bounded, and SI-only", () => {
  assert.equal(validateMissionRoute(rawRoute), true);
  assert.equal(route.schema_version, 1);
  assert.equal(route.source_kind, "authored_scenario_visual_telemetry");
  assert.equal(route.live_measurement, false);
  assert.match(route.notice, /not live/i);
  assert.deepEqual(route.units_policy, {
    system: "SI",
    distance: "m",
    elapsed_time: "s",
    velocity: "m/s",
    signal_delay: "s",
    angle: "deg",
  });
  assert.doesNotMatch(JSON.stringify(route.units_policy), /\b(km|mi|ft|mph|kph)\b/i);
  for (const waypoint of route.waypoints) {
    assert.ok(waypoint.position.altitude_range_m[0] <= waypoint.position.altitude_range_m[1]);
    assert.ok(waypoint.telemetry.velocity_range_m_s[0] <= waypoint.telemetry.velocity_range_m_s[1]);
    assert.ok(waypoint.telemetry.elapsed_time_range_s[0] <= waypoint.telemetry.elapsed_time_range_s[1]);
    assert.ok(waypoint.telemetry.one_way_signal_delay_range_s[0] <= waypoint.telemetry.one_way_signal_delay_range_s[1]);
    assert.ok(waypoint.telemetry.applicability.length > 20);
  }
});

test("all authored IDs are unique and transition references resolve", () => {
  const ids = [
    route.id,
    ...route.levels.map((item) => item.id),
    ...route.waypoints.map((item) => item.id),
    ...route.transitions.map((item) => item.id),
    ...route.waypoints.flatMap((item) => item.system_gates.map((gate) => gate.id)),
  ];
  assert.equal(new Set(ids).size, ids.length);
  const waypoints = new Set(route.waypoints.map((item) => item.id));
  for (const transition of route.transitions) {
    assert.ok(waypoints.has(transition.from_waypoint_id));
    assert.ok(waypoints.has(transition.to_waypoint_id));
  }
});

test("nominal graph has no impossible skips and reaches recovery", () => {
  const byId = new Map(route.waypoints.map((waypoint) => [waypoint.id, waypoint]));
  const outgoing = new Map();
  for (const transition of route.transitions) {
    const from = byId.get(transition.from_waypoint_id);
    const to = byId.get(transition.to_waypoint_id);
    assert.equal(to.sequence, from.sequence + 1);
    assert.equal(outgoing.has(from.id), false);
    outgoing.set(from.id, to.id);
  }
  let current = route.start_waypoint_id;
  const visited = new Set([current]);
  while (outgoing.has(current)) {
    current = outgoing.get(current);
    assert.equal(visited.has(current), false);
    visited.add(current);
  }
  assert.equal(current, route.recovery_waypoint_id);
  assert.equal(visited.size, route.waypoints.length);
});

test("telemetry snapshot validates stable waypoint and authored bounds", () => {
  const valid = snapshotAt(5, 42);
  assert.equal(validateMissionMapSnapshot(route, valid), true);
  const invalid = structuredClone(valid);
  invalid.telemetry.velocity_m_s = route.waypoints[5].telemetry.velocity_range_m_s[1] + 1;
  assert.throws(() => validateMissionMapSnapshot(route, invalid), (error) => error instanceof MissionMapContractError && error.code === "telemetry_out_of_bounds");
});

test("projection advances only with exact revision and legal adjacent event", () => {
  const projection = new MissionMapProjection(route);
  const first = projection.applySnapshot(snapshotAt(0, 0));
  assert.equal(first.waypoint_id, route.start_waypoint_id);
  assert.equal(first.statuses[route.start_waypoint_id], "current");

  const nextSnapshot = snapshotAt(1, 1);
  const event = eventBetween(0, 0);
  assert.equal(validateWaypointTransitionEvent(route, event, snapshotAt(0, 0), nextSnapshot).id, route.transitions[0].id);
  const next = projection.applySnapshot(nextSnapshot, { transitionEvent: event });
  assert.equal(next.snapshot.revision, 1);
  assert.equal(next.statuses[route.start_waypoint_id], "visited");
  assert.equal(next.statuses[nextSnapshot.current_waypoint_id], "current");
  assert.equal(next.statuses[route.waypoints[2].id], "planned");

  const staleEvent = { ...eventBetween(1, 0), from_waypoint_id: nextSnapshot.current_waypoint_id };
  assert.throws(() => projection.applySnapshot(snapshotAt(2, 1), { transitionEvent: staleEvent }), (error) => error.code === "stale_revision" || error.code === "revision_conflict");
});

test("impossible skip event is rejected even with internally consistent revision", () => {
  const from = snapshotAt(0, 7);
  const to = snapshotAt(2, 8);
  const impossible = {
    type: "mission_waypoint_transition",
    contract_version: MISSION_MAP_CONTRACT_VERSION,
    route_id: route.id,
    transition_id: "transition.impossible_skip",
    from_waypoint_id: from.current_waypoint_id,
    to_waypoint_id: to.current_waypoint_id,
    expected_revision: 7,
    revision: 8,
    satisfied_gate_ids: ["gate.launch_commit"],
    telemetry_snapshot_id: to.telemetry.snapshot_id,
  };
  assert.throws(() => validateWaypointTransitionEvent(route, impossible, from, to), (error) => error instanceof MissionMapContractError && error.code === "impossible_transition");
});

test("reduced motion crossfades, full motion is cinematic, and withheld motion is instant", () => {
  const transition = route.transitions[0];
  assert.deepEqual(movementPlan({ transition, motionPermitted: false, reducedMotion: false }), { kind: "instant", duration_ms: 0, parallax_layers: 0 });
  assert.deepEqual(movementPlan({ transition, motionPermitted: true, reducedMotion: true }), { kind: "crossfade", duration_ms: 120, parallax_layers: 0 });
  assert.deepEqual(movementPlan({ transition, motionPermitted: true, reducedMotion: false }), { kind: "cinematic", duration_ms: 1600, parallax_layers: 2 });

  const reduced = new MissionMapProjection(route, { prefersReducedMotion: () => true });
  reduced.applySnapshot(snapshotAt(0, 0));
  assert.equal(reduced.applySnapshot(snapshotAt(1, 1), { transitionEvent: eventBetween(0, 0) }).movement.kind, "crossfade");
});

test("projection does not mutate authoritative snapshot or route input", () => {
  const routeInput = structuredClone(rawRoute);
  const beforeRoute = JSON.stringify(routeInput);
  const snapshot = snapshotAt(0, 99);
  const beforeSnapshot = JSON.stringify(snapshot);
  const projection = new MissionMapProjection(routeInput);
  projection.applySnapshot(snapshot);
  assert.equal(JSON.stringify(routeInput), beforeRoute);
  assert.equal(JSON.stringify(snapshot), beforeSnapshot);
  assert.notStrictEqual(projection.snapshot, snapshot);
  assert.equal(Object.isFrozen(projection.snapshot), true);
});

test("design preview adapter is explicitly non-authoritative and emits contiguous revisions", () => {
  const adapter = createDesignPreviewAdapter(route);
  assert.equal(adapter.kind, "design_preview");
  const events = [];
  const unsubscribe = adapter.subscribe((event) => events.push(event));
  const before = adapter.getSnapshot();
  const result = adapter.advancePreview();
  const after = adapter.getSnapshot();
  unsubscribe();
  assert.equal(result.authoritative, false);
  assert.equal(before.revision, 0);
  assert.equal(after.revision, 1);
  assert.equal(events[1].transitionEvent.authoritative, false);
  assert.equal(events[1].transitionEvent.expected_revision, 0);
  assert.equal(events[1].snapshot.current_waypoint_id, route.waypoints[1].id);
});

test("prototype includes accessible map projection, design-preview wording, and companion handoff", async () => {
  const html = await readFile(fileURLToPath(new URL("../prototype/index.html", import.meta.url)), "utf8");
  const moduleSource = await readFile(fileURLToPath(new URL("../mission-map.mjs", import.meta.url)), "utf8");
  assert.match(html, /id="mission-map"/);
  assert.match(html, /design preview/i);
  assert.match(html, /mission-map-bootstrap\.mjs/);
  assert.match(html, /\.mission-map button\s*\{[\s\S]*min-height:\s*2\.75rem/);
  assert.match(moduleSource, /"table"/);
  assert.match(moduleSource, /aria-current/);
  assert.match(moduleSource, /"aria-live": "polite"/);
  assert.match(moduleSource, /Describe current waypoint/);
  assert.match(moduleSource, /data-telemetry-kind/);
  assert.match(html, /id="qomputeai-mission-companion"/);
  assert.match(html, /mission-companion-bootstrap\.mjs/);
});
