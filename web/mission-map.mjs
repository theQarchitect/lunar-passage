export const MISSION_ROUTE_SCHEMA_VERSION = 1;
export const MISSION_MAP_CONTRACT_VERSION = 1;

const ID_PATTERN = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
const SOURCE_KINDS = new Set(["authored_scenario_projection", "authoritative_simulation_projection"]);
const MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export class MissionMapContractError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "MissionMapContractError";
    this.code = code;
  }
}

function fail(code, message) {
  throw new MissionMapContractError(code, message);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireId(value, label) {
  if (typeof value !== "string" || !ID_PATTERN.test(value) || value.length > 128) fail("invalid_route", `${label} must be a bounded stable ID`);
}

function requireRange(value, label, { integer = true } = {}) {
  if (!Array.isArray(value) || value.length !== 2) fail("invalid_route", `${label} must contain exactly two values`);
  const valid = value.every((item) => Number.isFinite(item) && item >= 0 && (!integer || Number.isSafeInteger(item)));
  if (!valid || value[0] > value[1]) fail("invalid_route", `${label} must be a non-negative ascending range`);
}

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

function clone(value) {
  return globalThis.structuredClone ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}

function routeIndexes(route) {
  return {
    waypointById: new Map(route.waypoints.map((waypoint) => [waypoint.id, waypoint])),
    levelById: new Map(route.levels.map((level) => [level.id, level])),
    transitionByPair: new Map(route.transitions.map((transition) => [`${transition.from_waypoint_id}\u0000${transition.to_waypoint_id}`, transition])),
  };
}

export function validateMissionRoute(input) {
  if (!isRecord(input)) fail("invalid_route", "Route data must be an object");
  if (input.schema_version !== MISSION_ROUTE_SCHEMA_VERSION) fail("unsupported_route_schema", `Expected route schema ${MISSION_ROUTE_SCHEMA_VERSION}`);
  requireId(input.id, "route.id");
  if (input.source_kind !== "authored_scenario_visual_telemetry" || input.live_measurement !== false) {
    fail("invalid_route", "Route data must identify itself as authored, non-live scenario telemetry");
  }
  if (typeof input.notice !== "string" || !/not live/i.test(input.notice) || !/NASA mission telemetry/i.test(input.notice)) {
    fail("invalid_route", "Route notice must clearly distinguish authored data from live NASA telemetry");
  }
  const requiredUnits = { distance: "m", elapsed_time: "s", velocity: "m/s", signal_delay: "s", angle: "deg" };
  for (const [field, unit] of Object.entries(requiredUnits)) {
    if (input.units_policy?.[field] !== unit) fail("invalid_route", `units_policy.${field} must be ${unit}`);
  }
  if (!Array.isArray(input.levels) || input.levels.length < 2) fail("invalid_route", "Route requires ordered levels");
  if (!Array.isArray(input.waypoints) || input.waypoints.length < 2) fail("invalid_route", "Route requires ordered waypoints");
  if (!Array.isArray(input.transitions)) fail("invalid_route", "Route transitions must be an array");

  const levelIds = new Set();
  input.levels.forEach((level, index) => {
    requireId(level.id, `levels[${index}].id`);
    if (levelIds.has(level.id)) fail("duplicate_id", `Duplicate level ID ${level.id}`);
    if (level.sequence !== index) fail("invalid_route", `Level ${level.id} sequence must be ${index}`);
    levelIds.add(level.id);
  });

  const waypointIds = new Set();
  const gateIds = new Set();
  input.waypoints.forEach((waypoint, index) => {
    requireId(waypoint.id, `waypoints[${index}].id`);
    if (waypointIds.has(waypoint.id)) fail("duplicate_id", `Duplicate waypoint ID ${waypoint.id}`);
    if (waypoint.sequence !== index) fail("invalid_route", `Waypoint ${waypoint.id} sequence must be ${index}`);
    if (!levelIds.has(waypoint.level_id)) fail("invalid_route", `Waypoint ${waypoint.id} refers to an unknown level`);
    requireRange(waypoint.position?.distance_from_launch_range_m, `${waypoint.id}.distance_from_launch_range_m`);
    requireRange(waypoint.position?.altitude_range_m, `${waypoint.id}.altitude_range_m`);
    requireRange(waypoint.telemetry?.elapsed_time_range_s, `${waypoint.id}.elapsed_time_range_s`);
    requireRange(waypoint.telemetry?.velocity_range_m_s, `${waypoint.id}.velocity_range_m_s`);
    requireRange(waypoint.telemetry?.one_way_signal_delay_range_s, `${waypoint.id}.one_way_signal_delay_range_s`, { integer: false });
    for (const field of ["entry_criteria", "exit_criteria", "active_system_ids", "primary_system_ids", "system_gates", "abort_options", "event_hooks"]) {
      if (!Array.isArray(waypoint[field]) || waypoint[field].length === 0) fail("invalid_route", `${waypoint.id}.${field} must be non-empty`);
    }
    for (const gate of waypoint.system_gates) {
      requireId(gate.id, `${waypoint.id}.system_gate.id`);
      if (gateIds.has(gate.id)) fail("duplicate_id", `Duplicate gate ID ${gate.id}`);
      gateIds.add(gate.id);
    }
    for (const id of [...waypoint.active_system_ids, ...waypoint.primary_system_ids, ...waypoint.event_hooks]) requireId(id, `${waypoint.id} referenced ID`);
    requireRange([waypoint.map_position?.x_ppm, waypoint.map_position?.x_ppm], `${waypoint.id}.map_position.x_ppm`);
    requireRange([waypoint.map_position?.y_ppm, waypoint.map_position?.y_ppm], `${waypoint.id}.map_position.y_ppm`);
    if (waypoint.map_position.x_ppm > 1_000_000 || waypoint.map_position.y_ppm > 1_000_000) fail("invalid_route", `${waypoint.id} map position exceeds ppm bounds`);
    waypointIds.add(waypoint.id);
  });

  if (input.start_waypoint_id !== input.waypoints[0].id) fail("invalid_route", "start_waypoint_id must identify sequence zero");
  if (input.recovery_waypoint_id !== input.waypoints.at(-1).id) fail("invalid_route", "recovery_waypoint_id must identify the final waypoint");
  const transitionIds = new Set();
  const outgoing = new Map();
  const incoming = new Map();
  for (const transition of input.transitions) {
    requireId(transition.id, "transition.id");
    if (transitionIds.has(transition.id)) fail("duplicate_id", `Duplicate transition ID ${transition.id}`);
    if (!waypointIds.has(transition.from_waypoint_id) || !waypointIds.has(transition.to_waypoint_id)) fail("invalid_route", `${transition.id} refers to an unknown waypoint`);
    const from = input.waypoints.find((waypoint) => waypoint.id === transition.from_waypoint_id);
    const to = input.waypoints.find((waypoint) => waypoint.id === transition.to_waypoint_id);
    if (transition.kind !== "nominal" || to.sequence !== from.sequence + 1) fail("impossible_transition", `${transition.id} skips or reverses the nominal route`);
    if (!Array.isArray(transition.required_gate_ids) || transition.required_gate_ids.some((id) => !gateIds.has(id))) fail("invalid_route", `${transition.id} has an unknown required gate`);
    if (!Number.isInteger(transition.movement?.duration_ms) || transition.movement.duration_ms < 600 || transition.movement.duration_ms > 5000) fail("invalid_route", `${transition.id} cinematic duration is out of bounds`);
    if (transition.movement.reduced_motion !== "crossfade" || !Number.isInteger(transition.movement.reduced_duration_ms) || transition.movement.reduced_duration_ms > 200) fail("invalid_route", `${transition.id} needs a bounded reduced-motion crossfade`);
    if (outgoing.has(from.id) || incoming.has(to.id)) fail("invalid_route", "Nominal route must have one transition into and out of each interior waypoint");
    outgoing.set(from.id, to.id);
    incoming.set(to.id, from.id);
    transitionIds.add(transition.id);
  }
  if (input.transitions.length !== input.waypoints.length - 1) fail("invalid_route", "Nominal transition count must connect every adjacent waypoint");

  let reachable = input.start_waypoint_id;
  const seen = new Set([reachable]);
  while (outgoing.has(reachable)) {
    reachable = outgoing.get(reachable);
    if (seen.has(reachable)) fail("invalid_route", "Route graph contains a cycle");
    seen.add(reachable);
  }
  if (reachable !== input.recovery_waypoint_id || seen.size !== input.waypoints.length) fail("unreachable_recovery", "Recovery must be reachable from launch through every waypoint");
  return true;
}

export function prepareMissionRoute(input) {
  const route = clone(input);
  validateMissionRoute(route);
  return deepFreeze(route);
}

export async function loadMissionRoute(url, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== "function") fail("route_unavailable", "No fetch implementation is available");
  const response = await fetchImpl(url);
  if (!response?.ok) fail("route_unavailable", `Mission route load failed with HTTP ${response?.status ?? "unknown"}`);
  return prepareMissionRoute(await response.json());
}

function validateTelemetrySnapshot(waypoint, snapshot, revision) {
  if (!isRecord(snapshot)) fail("invalid_snapshot", "A telemetry snapshot is required");
  requireId(snapshot.snapshot_id, "telemetry.snapshot_id");
  if (snapshot.waypoint_id !== waypoint.id || snapshot.revision !== revision) fail("invalid_snapshot", "Telemetry waypoint and revision must match the mission snapshot");
  if (!SOURCE_KINDS.has(snapshot.source_kind) || snapshot.live_measurement !== false) fail("invalid_snapshot", "Telemetry must be labeled as a non-live scenario or simulation projection");
  const checks = [
    [snapshot.elapsed_time_s, waypoint.telemetry.elapsed_time_range_s, "elapsed_time_s"],
    [snapshot.distance_from_launch_m, waypoint.position.distance_from_launch_range_m, "distance_from_launch_m"],
    [snapshot.altitude_m, waypoint.position.altitude_range_m, "altitude_m"],
    [snapshot.velocity_m_s, waypoint.telemetry.velocity_range_m_s, "velocity_m_s"],
    [snapshot.one_way_signal_delay_s, waypoint.telemetry.one_way_signal_delay_range_s, "one_way_signal_delay_s"],
  ];
  for (const [value, range, label] of checks) {
    if (!Number.isFinite(value) || value < range[0] || value > range[1]) fail("telemetry_out_of_bounds", `${label} is outside the authored waypoint range`);
  }
  if (snapshot.attitude_state !== waypoint.telemetry.attitude_state || snapshot.maneuver_state !== waypoint.telemetry.maneuver_state) fail("invalid_snapshot", "Telemetry attitude or maneuver state does not match the waypoint contract");
}

export function validateMissionMapSnapshot(route, snapshot) {
  validateMissionRoute(route);
  if (!isRecord(snapshot)) fail("invalid_snapshot", "Mission map snapshot must be an object");
  if (snapshot.contract_version !== MISSION_MAP_CONTRACT_VERSION || snapshot.route_id !== route.id || snapshot.route_schema_version !== route.schema_version || snapshot.route_content_version !== route.content_version) fail("incompatible_snapshot", "Mission map snapshot versions do not match the route");
  if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0) fail("invalid_snapshot", "Snapshot revision must be a non-negative safe integer");
  if (typeof snapshot.motion_permitted !== "boolean") fail("invalid_snapshot", "motion_permitted must be explicit");
  const indexes = routeIndexes(route);
  const waypoint = indexes.waypointById.get(snapshot.current_waypoint_id);
  if (!waypoint) fail("invalid_snapshot", "Snapshot current_waypoint_id is unknown");
  if (!Array.isArray(snapshot.visited_waypoint_ids)) fail("invalid_snapshot", "visited_waypoint_ids must be an array");
  const expectedVisited = route.waypoints.slice(0, waypoint.sequence).map((item) => item.id);
  if (snapshot.visited_waypoint_ids.length !== expectedVisited.length || snapshot.visited_waypoint_ids.some((id, index) => id !== expectedVisited[index])) fail("impossible_transition", "Visited waypoints must be the contiguous authored path before the current waypoint");
  validateTelemetrySnapshot(waypoint, snapshot.telemetry, snapshot.revision);
  return true;
}

export function validateWaypointTransitionEvent(route, event, priorSnapshot, nextSnapshot) {
  if (!isRecord(event) || event.type !== "mission_waypoint_transition" || event.contract_version !== MISSION_MAP_CONTRACT_VERSION) fail("invalid_transition", "Transition event type or version is invalid");
  if (event.route_id !== route.id || event.expected_revision !== priorSnapshot.revision || event.revision !== nextSnapshot.revision || event.revision !== event.expected_revision + 1) fail("stale_revision", "Transition event must cite and advance the exact expected revision");
  if (event.from_waypoint_id !== priorSnapshot.current_waypoint_id || event.to_waypoint_id !== nextSnapshot.current_waypoint_id) fail("invalid_transition", "Transition event endpoints do not match adjacent snapshots");
  const transition = routeIndexes(route).transitionByPair.get(`${event.from_waypoint_id}\u0000${event.to_waypoint_id}`);
  if (!transition || transition.id !== event.transition_id) fail("impossible_transition", "The authored route does not permit this waypoint transition");
  if (!Array.isArray(event.satisfied_gate_ids) || transition.required_gate_ids.some((gateId) => !event.satisfied_gate_ids.includes(gateId))) fail("gate_rejected", "Transition event does not satisfy every required system gate");
  if (event.telemetry_snapshot_id !== nextSnapshot.telemetry.snapshot_id) fail("invalid_transition", "Transition telemetry reference does not match the next snapshot");
  return transition;
}

export function movementPlan({ transition = null, motionPermitted = false, reducedMotion = false } = {}) {
  if (!transition || !motionPermitted) return deepFreeze({ kind: "instant", duration_ms: 0, parallax_layers: 0 });
  if (reducedMotion) return deepFreeze({ kind: "crossfade", duration_ms: transition.movement.reduced_duration_ms, parallax_layers: 0 });
  return deepFreeze({ kind: "cinematic", duration_ms: transition.movement.duration_ms, parallax_layers: transition.movement.parallax_layers });
}

export class MissionMapProjection {
  constructor(route, { prefersReducedMotion = () => false } = {}) {
    this.route = prepareMissionRoute(route);
    this.prefersReducedMotion = prefersReducedMotion;
    this.snapshot = null;
  }

  applySnapshot(input, { transitionEvent = null } = {}) {
    const snapshot = clone(input);
    validateMissionMapSnapshot(this.route, snapshot);
    let transition = null;
    if (this.snapshot) {
      if (snapshot.revision < this.snapshot.revision) fail("stale_revision", "Mission map cannot apply an older revision");
      if (snapshot.revision === this.snapshot.revision && JSON.stringify(snapshot) !== JSON.stringify(this.snapshot)) fail("revision_conflict", "One revision cannot project two different waypoint states");
      if (transitionEvent) transition = validateWaypointTransitionEvent(this.route, transitionEvent, this.snapshot, snapshot);
      else if (snapshot.current_waypoint_id !== this.snapshot.current_waypoint_id) transition = null;
    } else if (transitionEvent) {
      fail("invalid_transition", "An initial snapshot cannot carry a transition event");
    }
    const previous = this.snapshot;
    this.snapshot = deepFreeze(snapshot);
    const waypoint = this.route.waypoints.find((item) => item.id === snapshot.current_waypoint_id);
    const statuses = Object.fromEntries(this.route.waypoints.map((item) => [item.id, item.id === waypoint.id ? "current" : item.sequence < waypoint.sequence ? "visited" : "planned"]));
    return deepFreeze({
      snapshot: clone(this.snapshot),
      previous_waypoint_id: previous?.current_waypoint_id ?? null,
      waypoint_id: waypoint.id,
      statuses,
      transition_id: transition?.id ?? null,
      movement: movementPlan({ transition, motionPermitted: snapshot.motion_permitted, reducedMotion: Boolean(this.prefersReducedMotion()) }),
    });
  }
}

function midpoint(range) {
  return range[0] + ((range[1] - range[0]) / 2);
}

function previewSnapshot(route, index, revision, motionPermitted) {
  const waypoint = route.waypoints[index];
  return deepFreeze({
    contract_version: MISSION_MAP_CONTRACT_VERSION,
    route_id: route.id,
    route_schema_version: route.schema_version,
    route_content_version: route.content_version,
    revision,
    current_waypoint_id: waypoint.id,
    visited_waypoint_ids: route.waypoints.slice(0, index).map((item) => item.id),
    motion_permitted: motionPermitted,
    telemetry: {
      snapshot_id: `telemetry.design_preview.r${revision}`,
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
    },
  });
}

export function createDesignPreviewAdapter(inputRoute, { motionPermitted = true } = {}) {
  const route = prepareMissionRoute(inputRoute);
  let index = 0;
  let revision = 0;
  let snapshot = previewSnapshot(route, index, revision, motionPermitted);
  const listeners = new Set();
  const publish = (transitionEvent = null) => {
    const envelope = deepFreeze({ snapshot: clone(snapshot), transitionEvent: transitionEvent ? clone(transitionEvent) : null });
    for (const listener of listeners) listener(envelope);
  };
  return Object.freeze({
    kind: "design_preview",
    getSnapshot: () => clone(snapshot),
    subscribe(listener) {
      if (typeof listener !== "function") throw new TypeError("Mission map listener must be a function");
      listeners.add(listener);
      listener(deepFreeze({ snapshot: clone(snapshot), transitionEvent: null }));
      return () => listeners.delete(listener);
    },
    advancePreview() {
      if (index >= route.waypoints.length - 1) return deepFreeze({ advanced: false, reason: "recovery_reached" });
      const prior = snapshot;
      const transition = route.transitions[index];
      index += 1;
      revision += 1;
      snapshot = previewSnapshot(route, index, revision, motionPermitted);
      const event = {
        type: "mission_waypoint_transition",
        contract_version: MISSION_MAP_CONTRACT_VERSION,
        route_id: route.id,
        transition_id: transition.id,
        from_waypoint_id: prior.current_waypoint_id,
        to_waypoint_id: snapshot.current_waypoint_id,
        expected_revision: prior.revision,
        revision: snapshot.revision,
        satisfied_gate_ids: [...transition.required_gate_ids],
        telemetry_snapshot_id: snapshot.telemetry.snapshot_id,
        source_kind: "design_preview_event",
        authoritative: false,
      };
      publish(event);
      return deepFreeze({ advanced: true, revision, waypoint_id: snapshot.current_waypoint_id, authoritative: false });
    },
  });
}

function svgElement(documentObject, tag, attributes = {}) {
  const node = documentObject.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

function htmlElement(documentObject, tag, text, attributes = {}) {
  const node = documentObject.createElement(tag);
  if (text !== undefined) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

function point(waypoint) {
  return {
    x: 35 + waypoint.map_position.x_ppm * 0.00093,
    y: 25 + waypoint.map_position.y_ppm * 0.00029,
  };
}

function formatNumber(value, maximumFractionDigits = 2) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits }).format(value);
}

function formatRange(range, unit) {
  return `${formatNumber(range[0])}–${formatNumber(range[1])} ${unit}`;
}

function statusLabel(status) {
  return status === "current" ? "Current" : status === "visited" ? "Visited" : "Planned";
}

export class MissionMapView {
  constructor(root, route, adapter, { matchMedia = globalThis.matchMedia?.bind(globalThis) } = {}) {
    if (!root?.ownerDocument) throw new TypeError("MissionMapView requires a DOM root");
    if (!adapter || typeof adapter.subscribe !== "function") throw new TypeError("MissionMapView requires a snapshot adapter");
    this.root = root;
    this.document = root.ownerDocument;
    this.route = prepareMissionRoute(route);
    this.adapter = adapter;
    this.media = typeof matchMedia === "function" ? matchMedia(MOTION_QUERY) : { matches: false };
    this.projection = new MissionMapProjection(this.route, { prefersReducedMotion: () => Boolean(this.media.matches) });
    this.activeAnimations = [];
    this.selectedWaypointId = null;
    this.unsubscribe = null;
    this.renderStructure();
  }

  renderStructure() {
    const d = this.document;
    this.root.replaceChildren();
    this.root.classList.add("mission-map");
    this.root.setAttribute("aria-describedby", "mission-map-summary");
    this.root.dataset.routeId = this.route.id;
    const isDesignPreview = this.adapter.kind === "design_preview";
    const isAuthoredDemo = this.adapter.kind === "authored_demo_projection";
    this.root.dataset.mapAuthority = isDesignPreview ? "design-preview" : isAuthoredDemo ? "authored-demo-projection" : "authoritative-projection";

    const noticeText = isDesignPreview
      ? "Design preview · authored scenario telemetry · not a game command · not live NASA data"
      : isAuthoredDemo
        ? "Authored scenario route projection · not authoritative game state · not live NASA data"
        : "Read-only projection of authoritative mission state · not live NASA data";
    const notice = htmlElement(d, "p", noticeText, { class: "mission-map__notice" });
    const summary = htmlElement(d, "p", this.route.notice, { class: "mission-map__summary", id: "mission-map-summary" });
    const layout = htmlElement(d, "div", undefined, { class: "mission-map__layout" });
    const visual = htmlElement(d, "div", undefined, { class: "mission-map__visual" });
    this.svg = svgElement(d, "svg", { viewBox: "0 0 1000 360", role: "img", "aria-labelledby": "mission-map-svg-title mission-map-svg-desc", preserveAspectRatio: "xMidYMid meet" });
    this.svg.append(
      Object.assign(svgElement(d, "title", { id: "mission-map-svg-title" }), { textContent: "Schematic mission route from Earth launch to crew recovery" }),
      Object.assign(svgElement(d, "desc", { id: "mission-map-svg-desc" }), { textContent: "A multi-reference-frame, non-scale visual projection. The following waypoint table provides the complete accessible route." }),
    );
    const defs = svgElement(d, "defs");
    const stipple = svgElement(d, "pattern", { id: "mission-map-stipple", width: 9, height: 9, patternUnits: "userSpaceOnUse" });
    stipple.append(svgElement(d, "circle", { cx: 2, cy: 2, r: 1.1 }), svgElement(d, "circle", { cx: 7, cy: 6, r: 0.55 }));
    const hatch = svgElement(d, "pattern", { id: "mission-map-hatch", width: 11, height: 11, patternUnits: "userSpaceOnUse", patternTransform: "rotate(31)" });
    hatch.append(svgElement(d, "path", { d: "M0 0V11" }));
    defs.append(stipple, hatch);
    const background = svgElement(d, "g", { class: "mission-map__parallax mission-map__parallax--far", "aria-hidden": "true" });
    background.append(
      svgElement(d, "path", { d: "M0 118H1000M0 252H1000", class: "mission-map__reference-rule" }),
      Object.assign(svgElement(d, "text", { x: 18, y: 22, class: "mission-map__reference-label" }), { textContent: "EARTH-CENTERED / SCHEMATIC" }),
      Object.assign(svgElement(d, "text", { x: 18, y: 142, class: "mission-map__reference-label" }), { textContent: "EARTH–MOON ROTATING → MOON-CENTERED / SCHEMATIC" }),
      Object.assign(svgElement(d, "text", { x: 18, y: 276, class: "mission-map__reference-label" }), { textContent: "LOCAL SURFACE + RECOVERY / SCHEMATIC" }),
      svgElement(d, "circle", { cx: 48, cy: 294, r: 52, class: "mission-map__body mission-map__body--earth" }),
      svgElement(d, "circle", { cx: 48, cy: 294, r: 49, class: "mission-map__body-texture mission-map__body-texture--earth" }),
      svgElement(d, "circle", { cx: 730, cy: 238, r: 30, class: "mission-map__body mission-map__body--moon" }),
      svgElement(d, "circle", { cx: 730, cy: 238, r: 27, class: "mission-map__body-texture mission-map__body-texture--moon" }),
    );
    const routeGroup = svgElement(d, "g", { class: "mission-map__route-layer" });
    const pathData = this.route.waypoints.map((waypoint, index) => `${index ? "L" : "M"}${point(waypoint).x},${point(waypoint).y}`).join(" ");
    routeGroup.append(svgElement(d, "path", { d: pathData, class: "mission-map__route", "data-route-kind": "authored-schematic" }));
    this.progressPath = svgElement(d, "path", { d: pathData, class: "mission-map__route-progress", pathLength: 1000, "aria-hidden": "true" });
    routeGroup.append(this.progressPath);
    this.nodeById = new Map();
    for (const waypoint of this.route.waypoints) {
      const p = point(waypoint);
      const group = svgElement(d, "g", { class: "mission-map__node", transform: `translate(${p.x} ${p.y})`, "data-waypoint-id": waypoint.id, "data-level-id": waypoint.level_id });
      group.append(svgElement(d, "circle", { r: 8 }), Object.assign(svgElement(d, "text", { x: 0, y: waypoint.sequence % 2 ? -15 : 24, "text-anchor": "middle" }), { textContent: String(waypoint.sequence + 1).padStart(2, "0") }));
      routeGroup.append(group);
      this.nodeById.set(waypoint.id, group);
    }
    this.marker = svgElement(d, "g", { class: "mission-map__marker", "aria-hidden": "true" });
    this.marker.append(svgElement(d, "circle", { r: 14 }), svgElement(d, "path", { d: "M-5 0L0-7 5 0 0 7Z" }));
    routeGroup.append(this.marker);
    this.camera = svgElement(d, "g", { class: "mission-map__camera" });
    this.camera.append(background, routeGroup);
    this.svg.append(defs, this.camera);
    this.gateReadout = htmlElement(d, "p", "System gate awaiting route projection", { class: "mission-map__gate-readout", "aria-live": "off" });
    this.referenceReadout = htmlElement(d, "p", "Reference frame awaiting route projection", { class: "mission-map__reference-readout" });
    visual.append(
      this.svg,
      this.gateReadout,
      this.referenceReadout,
      htmlElement(d, "p", "Multiple schematic reference-frame views; spacing and body sizes are not to scale. Distances and ranges are listed below in SI units.", { class: "mission-map__scale-note" }),
    );

    this.details = htmlElement(d, "aside", undefined, { class: "mission-map__details", "aria-labelledby": "mission-map-detail-title" });
    this.detailsTitle = htmlElement(d, "h3", "Waypoint", { id: "mission-map-detail-title" });
    this.detailStatus = htmlElement(d, "p", "", { class: "mission-map__detail-status" });
    this.detailPosition = htmlElement(d, "p", "", { class: "mission-map__detail-position" });
    this.telemetryList = htmlElement(d, "dl", undefined, { class: "mission-map__telemetry", "data-telemetry-kind": "authored-scenario" });
    this.gatesHeading = htmlElement(d, "h4", "System gates");
    this.gatesList = htmlElement(d, "ul", undefined, { class: "mission-map__gates" });
    this.abortHeading = htmlElement(d, "h4", "Abort options");
    this.abortList = htmlElement(d, "ul", undefined, { class: "mission-map__aborts" });
    this.returnCurrent = htmlElement(d, "button", "Return to current waypoint", { type: "button", class: "mission-map__return" });
    this.returnCurrent.addEventListener("click", () => { this.selectedWaypointId = null; this.renderDetail(this.projection.snapshot.current_waypoint_id); });
    this.details.append(this.detailsTitle, this.detailStatus, this.detailPosition, this.telemetryList, this.gatesHeading, this.gatesList, this.abortHeading, this.abortList, this.returnCurrent);
    layout.append(visual, this.details);

    const controls = htmlElement(d, "div", undefined, { class: "mission-map__controls", "aria-label": "Mission map design preview controls" });
    this.advanceButton = htmlElement(d, "button", "Advance design preview", { type: "button", class: "mission-map__preview-advance" });
    this.advanceButton.addEventListener("click", () => this.adapter.advancePreview?.());
    this.skipButton = htmlElement(d, "button", "Skip visual motion", { type: "button", class: "mission-map__skip-motion" });
    this.skipButton.addEventListener("click", () => this.finishAnimations());
    this.describeButton = htmlElement(d, "button", "Describe current waypoint", { type: "button", class: "mission-map__describe" });
    this.describeButton.addEventListener("click", () => { this.selectedWaypointId = null; this.renderDetail(this.projection.snapshot.current_waypoint_id); this.detailsTitle.focus?.(); this.live.textContent = this.currentDescription(); });
    if (this.adapter.kind === "design_preview") controls.append(this.advanceButton, this.skipButton, this.describeButton);
    else controls.append(this.skipButton, this.describeButton);

    const tableHeading = htmlElement(d, "h3", "Waypoint route list", { id: "mission-map-table-title" });
    const tableWrap = htmlElement(d, "div", undefined, { class: "mission-map__table-wrap", role: "region", "aria-label": "Complete waypoint route table; scroll horizontally when needed", tabindex: "0" });
    const table = htmlElement(d, "table", undefined, { class: "mission-map__table", "aria-labelledby": "mission-map-table-title" });
    const thead = htmlElement(d, "thead");
    const headerRow = htmlElement(d, "tr");
    for (const label of ["Waypoint", "Level / phase", "State", "Elapsed time", "Altitude", "Velocity", "Gate / abort"]) headerRow.append(htmlElement(d, "th", label, { scope: "col" }));
    thead.append(headerRow);
    this.tableBody = htmlElement(d, "tbody");
    this.rowById = new Map();
    for (const waypoint of this.route.waypoints) {
      const row = htmlElement(d, "tr", undefined, { "data-waypoint-id": waypoint.id, "data-level-id": waypoint.level_id });
      const nameCell = htmlElement(d, "th", undefined, { scope: "row" });
      const inspect = htmlElement(d, "button", waypoint.label, { type: "button", class: "mission-map__inspect", "data-waypoint-id": waypoint.id });
      inspect.addEventListener("click", () => { this.selectedWaypointId = waypoint.id; this.renderDetail(waypoint.id); });
      nameCell.append(inspect);
      const gate = waypoint.system_gates[0];
      const abort = waypoint.abort_options[0];
      row.append(
        nameCell,
        htmlElement(d, "td", `${this.route.levels.find((level) => level.id === waypoint.level_id).label} / ${waypoint.phase_id}`),
        htmlElement(d, "td", "Planned", { class: "mission-map__state" }),
        htmlElement(d, "td", formatRange(waypoint.telemetry.elapsed_time_range_s, "s")),
        htmlElement(d, "td", formatRange(waypoint.position.altitude_range_m, "m")),
        htmlElement(d, "td", formatRange(waypoint.telemetry.velocity_range_m_s, "m/s")),
        htmlElement(d, "td", `${gate.summary} Abort: ${abort.label}.`),
      );
      this.tableBody.append(row);
      this.rowById.set(waypoint.id, row);
    }
    table.append(thead, this.tableBody);
    tableWrap.append(table);
    this.live = htmlElement(d, "p", "", { class: "mission-map__live", role: "status", "aria-live": "polite" });
    this.root.append(notice, summary, layout, controls, tableHeading, tableWrap, this.live);
  }

  start() {
    this.unsubscribe?.();
    this.unsubscribe = this.adapter.subscribe(({ snapshot, transitionEvent }) => {
      try { this.update(snapshot, transitionEvent); }
      catch (error) {
        this.root.dataset.mapError = error.code ?? "projection_error";
        this.live.textContent = `Mission map projection rejected: ${String(error.message || error)}`;
      }
    });
    return this;
  }

  stop() {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.finishAnimations();
  }

  update(snapshot, transitionEvent) {
    const result = this.projection.applySnapshot(snapshot, { transitionEvent });
    this.root.dataset.currentWaypointId = result.waypoint_id;
    this.root.dataset.revision = String(result.snapshot.revision);
    this.root.dataset.motionMode = result.movement.kind;
    const waypoint = this.route.waypoints.find((item) => item.id === result.waypoint_id);
    this.root.dataset.currentLevelId = waypoint.level_id;
    this.root.dataset.currentPhaseId = waypoint.phase_id;
    const transition = result.transition_id ? this.route.transitions.find((item) => item.id === result.transition_id) : null;
    this.root.dataset.transitionBoundary = transition?.boundary ?? "none";
    const routeProgress = waypoint.sequence / Math.max(1, this.route.waypoints.length - 1);
    this.progressPath.style.strokeDasharray = "1000";
    this.progressPath.style.strokeDashoffset = String(1000 - routeProgress * 1000);
    const gate = waypoint.system_gates[0];
    this.gateReadout.textContent = `SYSTEM GATE / ${gate.id} / REQUIRED ${gate.required_state}`;
    this.gateReadout.dataset.gateId = gate.id;
    this.referenceReadout.textContent = `REFERENCE FRAME / ${waypoint.position.reference_frame} / ${waypoint.level_id}`;
    for (const item of this.route.waypoints) {
      const status = result.statuses[item.id];
      const node = this.nodeById.get(item.id);
      node.dataset.state = status;
      node.setAttribute("class", `mission-map__node mission-map__node--${status}`);
      const row = this.rowById.get(item.id);
      row.dataset.state = status;
      row.querySelector(".mission-map__state").textContent = statusLabel(status);
      row.querySelector(".mission-map__inspect").setAttribute("aria-current", status === "current" ? "step" : "false");
    }
    const p = point(waypoint);
    this.marker.setAttribute("transform", `translate(${p.x} ${p.y})`);
    if (!this.selectedWaypointId || this.selectedWaypointId === result.previous_waypoint_id) this.selectedWaypointId = null;
    this.renderDetail(this.selectedWaypointId ?? result.waypoint_id);
    this.animate(result);
    this.advanceButton && (this.advanceButton.disabled = waypoint.id === this.route.recovery_waypoint_id);
    this.live.textContent = `${waypoint.label} is current at revision ${result.snapshot.revision}. ${result.movement.kind === "cinematic" ? "Cinematic map movement is a visual projection only." : result.movement.kind === "crossfade" ? "Reduced-motion crossfade selected." : "Map position updated without travel animation."}`;
  }

  renderDetail(waypointId) {
    const waypoint = this.route.waypoints.find((item) => item.id === waypointId);
    const current = this.projection.snapshot;
    if (!waypoint || !current) return;
    const status = waypoint.id === current.current_waypoint_id ? "current" : waypoint.sequence < this.route.waypoints.find((item) => item.id === current.current_waypoint_id).sequence ? "visited" : "planned";
    this.detailsTitle.textContent = waypoint.label;
    this.detailsTitle.setAttribute("tabindex", "-1");
    this.detailStatus.textContent = `${statusLabel(status)} · ${waypoint.level_id} · phase ${waypoint.phase_id}`;
    this.detailPosition.textContent = waypoint.position.semantics;
    this.telemetryList.replaceChildren();
    const values = waypoint.id === current.current_waypoint_id ? [
      ["Elapsed time", `${formatNumber(current.telemetry.elapsed_time_s)} s`],
      ["Distance from launch", `${formatNumber(current.telemetry.distance_from_launch_m)} m`],
      ["Altitude", `${formatNumber(current.telemetry.altitude_m)} m`],
      ["Velocity", `${formatNumber(current.telemetry.velocity_m_s)} m/s`],
      ["One-way ideal signal delay", `${formatNumber(current.telemetry.one_way_signal_delay_s, 3)} s`],
      ["Attitude", current.telemetry.attitude_state],
      ["Maneuver", current.telemetry.maneuver_state],
      ["Applicability", current.telemetry.applicability],
    ] : [
      ["Elapsed range", formatRange(waypoint.telemetry.elapsed_time_range_s, "s")],
      ["Distance from launch", formatRange(waypoint.position.distance_from_launch_range_m, "m")],
      ["Altitude range", formatRange(waypoint.position.altitude_range_m, "m")],
      ["Velocity range", formatRange(waypoint.telemetry.velocity_range_m_s, "m/s")],
      ["One-way ideal signal delay", formatRange(waypoint.telemetry.one_way_signal_delay_range_s, "s")],
      ["Attitude", waypoint.telemetry.attitude_state],
      ["Maneuver", waypoint.telemetry.maneuver_state],
      ["Applicability", waypoint.telemetry.applicability],
    ];
    for (const [term, description] of values) this.telemetryList.append(htmlElement(this.document, "dt", term), htmlElement(this.document, "dd", description));
    this.gatesList.replaceChildren(...waypoint.system_gates.map((gate) => htmlElement(this.document, "li", `${gate.required_state}: ${gate.summary}`, { "data-gate-id": gate.id })));
    this.abortList.replaceChildren(...waypoint.abort_options.map((abort) => htmlElement(this.document, "li", `${abort.label}: ${abort.disposition}`, { "data-abort-id": abort.id })));
    this.returnCurrent.hidden = waypoint.id === current.current_waypoint_id;
  }

  animate(result) {
    this.finishAnimations();
    if (!result.previous_waypoint_id || result.previous_waypoint_id === result.waypoint_id || result.movement.kind === "instant") return;
    const fromWaypoint = this.route.waypoints.find((item) => item.id === result.previous_waypoint_id);
    const toWaypoint = this.route.waypoints.find((item) => item.id === result.waypoint_id);
    const from = point(fromWaypoint);
    const to = point(toWaypoint);
    if (typeof this.marker.animate !== "function") return;
    if (result.movement.kind === "crossfade") {
      this.activeAnimations.push(this.marker.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: result.movement.duration_ms, easing: "linear", fill: "none" }));
      this.activeAnimations.push(this.gateReadout.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: result.movement.duration_ms, easing: "linear", fill: "none" }));
      return;
    }
    const duration = result.movement.duration_ms;
    const holdEasing = "cubic-bezier(.42,0,.18,1)";
    this.activeAnimations.push(this.marker.animate([
      { transform: `translate(${from.x}px, ${from.y}px)` },
      { transform: `translate(${(from.x + to.x) / 2}px, ${Math.min(from.y, to.y) - 18}px)`, offset: 0.56 },
      { transform: `translate(${to.x}px, ${to.y}px)` },
    ], { duration, easing: holdEasing, fill: "none" }));
    const fromProgress = fromWaypoint.sequence / Math.max(1, this.route.waypoints.length - 1);
    const toProgress = toWaypoint.sequence / Math.max(1, this.route.waypoints.length - 1);
    this.activeAnimations.push(this.progressPath.animate([
      { strokeDashoffset: String(1000 - fromProgress * 1000) },
      { strokeDashoffset: String(1000 - toProgress * 1000) },
    ], { duration: Math.round(duration * 0.72), easing: holdEasing, fill: "none" }));
    const transition = this.route.transitions.find((item) => item.id === result.transition_id);
    const cameraFrames = transition?.boundary === "inter_level"
      ? [{ transform: "translate(0px, 0px) scale(1)" }, { transform: "translate(-6px, 2px) scale(.975)", offset: 0.46 }, { transform: "translate(0px, 0px) scale(1)" }]
      : [{ transform: "translate(0px, 0px)" }, { transform: "translate(-7px, 0px)" }, { transform: "translate(0px, 0px)" }];
    this.activeAnimations.push(this.camera.animate(cameraFrames, { duration, easing: holdEasing, fill: "none" }));
    this.activeAnimations.push(this.gateReadout.animate([
      { opacity: 0.42, transform: "translateY(3px)" },
      { opacity: 1, transform: "translateY(0px)" },
    ], { duration: Math.min(420, duration), delay: Math.round(duration * 0.42), easing: holdEasing, fill: "none" }));
  }

  finishAnimations() {
    for (const animation of this.activeAnimations) {
      try { animation.finish(); } catch { animation.cancel?.(); }
    }
    this.activeAnimations = [];
  }

  currentDescription() {
    const snapshot = this.projection.snapshot;
    const waypoint = this.route.waypoints.find((item) => item.id === snapshot.current_waypoint_id);
    return `${waypoint.label}, revision ${snapshot.revision}. ${waypoint.position.semantics} Altitude ${formatNumber(snapshot.telemetry.altitude_m)} m. Velocity ${formatNumber(snapshot.telemetry.velocity_m_s)} m/s. ${waypoint.system_gates.length} system gate${waypoint.system_gates.length === 1 ? "" : "s"} listed.`;
  }
}

export function mountMissionMap(root, route, adapter, options) {
  return new MissionMapView(root, route, adapter, options).start();
}
