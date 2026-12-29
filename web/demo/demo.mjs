import {
  BloodWasmAdapter,
  MAX_ABI_ACTIONS,
  loadBloodWasm,
} from "../blood-wasm-adapter.mjs";
import { loadMissionRoute, mountMissionMap } from "../mission-map.mjs";
import { MissionCompanion } from "../mission-companion.mjs";
import { mountMissionCompanionHandoff } from "../mission-companion-ui.mjs";
import {
  DEMO_SAVE_KEY,
  MAX_SAVE_BYTES,
  DemoRouteProjectionAdapter,
  acceptedBloodTransitions,
  adapterFromEnvelope,
  announceAndFocus,
  bloodCommitForecast,
  committedBloodState,
  createSaveEnvelope,
  parseSaveText,
  parseSeed,
  planningComplete,
  planningSelectionStatus,
  selectedPlanningGroups,
} from "./demo-state.mjs";

const ACTION_LABELS = Object.freeze({
  "planning.profile.margin_first": "Margin-first profile",
  "planning.profile.science_forward": "Science-forward profile",
  "planning.pressure.repeat_cycle_test": "Repeat pressure cycle test",
  "planning.pressure.accept_operating_limit": "Accept pressure operating limit",
  "planning.cargo.seal_kit": "Carry seal kit",
  "planning.cargo.volatiles_instrument": "Carry volatiles instrument",
  "planning.commit": "Commit mission plan",
  "transit.advance_watch": "Advance transit watch",
  "event.seal.clean_and_inspect": "Clean and inspect cabin seal",
  "event.seal.isolate_airlock": "Isolate airlock",
  "event.seal.use_reserve_gas": "Use reserve gas",
  "event.navigation.correct_now": "Correct navigation now",
  "event.navigation.gather_observation": "Gather another navigation observation",
  "event.navigation.protect_free_return": "Protect free-return margin",
  "mission.abort_objective": "Safe abort: preserve crew return",
});

const OUTCOMES = Object.freeze({
  0: "No event outcome recorded",
  1: "Seal clean-and-inspect succeeded with bounded gas use",
  2: "Seal inspection found degradation; gas and hardware margins fell",
  3: "Airlock isolated; surface objective reduced",
  4: "Reserve gas used to answer the seal trend",
  10: "Navigation corrected now; propellant margin fell",
  11: "Additional observation gathered; hardware and science changed",
  12: "Free-return margin protected; science return fell",
  20: "Cabin seal trend selected",
  21: "Navigation residual selected",
  30: "Objective aborted to preserve crew return",
});

const EVENT_LABELS = Object.freeze({
  cabin_seal_trend: "Cabin seal trend",
  navigation_residual: "Navigation residual",
});
const ENDING_LABELS = Object.freeze({
  complete_success: "Complete success",
  qualified_success: "Qualified success",
  safe_partial: "Safe partial return",
});
const CAUSE_LABELS = Object.freeze({
  full_objectives_preserved: "All objectives remained open with the required final margins.",
  margins_reduced: "The crew returned after mission margins fell below the complete-success threshold.",
  airlock_isolated: "Airlock isolation preserved the crew path and reduced the objective.",
  safe_abort: "The objective was deliberately aborted to preserve crew return.",
});
const HUMAN = Object.freeze({
  margin_first: "Margin first",
  science_forward: "Science forward",
  repeat_cycle_test: "Repeat cycle test",
  accept_operating_limit: "Accept operating limit",
  seal_kit: "Seal kit",
  volatiles_instrument: "Volatiles instrument",
  open: "Open",
  reduced: "Reduced",
});
const PLANNING_GROUP_LABELS = Object.freeze({
  profile: "mission profile",
  evidence: "pressure evidence",
  cargo: "cargo allocation",
});
const ENDING_DISTINCTIONS = Object.freeze({
  complete_success: "Crew returned with every primary objective open and all complete-success margin thresholds preserved.",
  qualified_success: "Crew returned and the main objective held, but one or more final margins crossed Blood’s complete-success threshold.",
  safe_partial: "Crew return was preserved while the objective was reduced or deliberately aborted. This is a safe, incomplete outcome.",
});
const MARGINS = Object.freeze([
  Object.freeze({ key: "reserve_gas_g", label: "Reserve gas", unit: "g" }),
  Object.freeze({ key: "propellant_g", label: "Propellant", unit: "g" }),
  Object.freeze({ key: "hardware_bp", label: "Hardware", unit: "basis points" }),
  Object.freeze({ key: "science_milli", label: "Science", unit: "milli-points" }),
]);
const PROGRESS_STAGES = Object.freeze(["plan", "commit", "watch-1", "watch-2", "debrief"]);

const byId = (id) => document.getElementById(id);
let adapter;
let wasmExports;
let route;
let routeAdapter;
let mapView;
let companion;
let unmountCompanion;
let settings = { reduce_motion: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false };

function formatNumber(value) {
  return new Intl.NumberFormat("en-US").format(value);
}

function progressStage(state) {
  if (state.phase === "ended") return "debrief";
  if (state.phase === "planning") return planningComplete(adapter) ? "commit" : "plan";
  if (state.watch === 0) return "watch-1";
  if (state.watch === 1 && state.pending_event === null) return "watch-2";
  return state.watch >= 2 ? "watch-2" : "watch-1";
}

function decisionContext(state, sourceAdapter = adapter) {
  if (state.phase === "ended") return {
    current: `Review ${ENDING_LABELS[state.ending_class].toLowerCase()}`,
    next: "Compare the committed and final Blood margins, then replay with another seed or plan.",
  };
  if (state.phase === "planning") {
    const status = planningSelectionStatus(sourceAdapter);
    if (status.remaining.length) return {
      current: `Accept ${PLANNING_GROUP_LABELS[status.remaining[0]]}`,
      next: `${status.remaining.length} required planning row${status.remaining.length === 1 ? " remains" : "s remain"}, then commit.`,
    };
    return { current: "Review the Blood commit forecast", next: "Commit the accepted plan and begin transit watch 1." };
  }
  if (state.pending_event) return {
    current: `Resolve ${EVENT_LABELS[state.pending_event].toLowerCase()}`,
    next: state.watch === 1 ? "Advance transit watch 2 after this response." : "This response closes the run and opens the debrief.",
  };
  return state.watch === 0
    ? { current: "Begin transit watch 1", next: "Blood will expose the first seeded anomaly and its legal responses." }
    : { current: "Begin transit watch 2", next: "Blood will expose the remaining anomaly and then close the run after your response." };
}

function marginChangeSummary(prior, next) {
  if (next.phase === "planning") return "Margins: not committed. Blood’s pre-commit resource projection remains 0 for all four margins.";
  if (prior.phase === "planning") {
    return `Flight margins committed: ${MARGINS.map((margin) => `${margin.label} ${formatNumber(next.resources[margin.key])} ${margin.unit}`).join("; ")}.`;
  }
  const changes = [];
  for (const margin of MARGINS) {
    const before = prior.resources[margin.key];
    const after = next.resources[margin.key];
    if (before !== after) changes.push(`${margin.label} ${formatNumber(before)}→${formatNumber(after)} ${margin.unit}`);
  }
  if (prior.objective_state !== next.objective_state) changes.push(`Objective ${HUMAN[prior.objective_state]}→${HUMAN[next.objective_state]}`);
  return changes.length ? `Changed margins: ${changes.join("; ")}.` : "Changed margins: none.";
}

function actionConsequence(actionId, next) {
  if (actionId.startsWith("planning.") && actionId !== "planning.commit") {
    const status = planningSelectionStatus(new BloodWasmAdapter(adapter.exports, { seed: adapter.seed, actionCodes: adapter.actionCodes.slice(0, next.action_count) }));
    return `${ACTION_LABELS[actionId]} recorded by Blood. ${status.accepted_count} of ${status.required_count} required rows are accepted.`;
  }
  if (actionId === "planning.commit") return "Plan committed. Blood activated the flight margins and opened transit watch 1.";
  const code = next.latest_record?.outcome_code ?? 0;
  return OUTCOMES[code] ?? `Blood recorded closed outcome code ${code}.`;
}

function feedbackForTransition(transition) {
  const sourceAdapter = new BloodWasmAdapter(adapter.exports, {
    seed: adapter.seed,
    actionCodes: adapter.actionCodes.slice(0, transition.next.action_count),
  });
  const context = decisionContext(transition.next, sourceAdapter);
  return Object.freeze({
    revision: transition.next.revision,
    action: ACTION_LABELS[transition.action_id] ?? transition.action_id,
    consequence: actionConsequence(transition.action_id, transition.next),
    margins: marginChangeSummary(transition.prior, transition.next),
    next: context.current,
  });
}

function renderProgressContext(state) {
  const active = progressStage(state);
  const activeIndex = PROGRESS_STAGES.indexOf(active);
  document.querySelectorAll("[data-progress-stage]").forEach((item) => {
    const index = PROGRESS_STAGES.indexOf(item.dataset.progressStage);
    item.dataset.state = index < activeIndex ? "complete" : index === activeIndex ? "current" : "upcoming";
    if (index === activeIndex) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
  const context = decisionContext(state);
  byId("current-task-title").textContent = context.current;
  byId("next-task").textContent = context.next;
}

function renderFeedback() {
  const root = byId("feedback-log");
  root.replaceChildren();
  const entries = acceptedBloodTransitions(adapter).map(feedbackForTransition);
  byId("feedback-count").textContent = String(entries.length);
  if (!entries.length) {
    byId("latest-action-feedback").textContent = "No action accepted yet. Choose the first required planning row.";
    const empty = document.createElement("li");
    empty.textContent = "No accepted actions.";
    root.append(empty);
    return;
  }
  const latest = entries.at(-1);
  byId("latest-action-feedback").textContent = `Revision ${latest.revision}. ${latest.consequence} ${latest.margins} Next decision: ${latest.next}.`;
  for (const entry of entries) {
    const item = document.createElement("li");
    const revision = document.createElement("span");
    revision.className = "feedback-revision";
    revision.textContent = `Revision ${entry.revision} · ${entry.action}`;
    const consequence = document.createElement("strong");
    consequence.className = "feedback-consequence";
    consequence.textContent = entry.consequence;
    const margins = document.createElement("span");
    margins.className = "feedback-margins";
    margins.textContent = entry.margins;
    const next = document.createElement("span");
    next.className = "feedback-next";
    next.textContent = `Next decision: ${entry.next}.`;
    item.append(revision, consequence, margins, next);
    root.append(item);
  }
}

function nextFocusId(state) {
  if (state.phase === "ended") return "ending-class";
  if (state.phase !== "planning") return "decision-title";
  const remaining = planningSelectionStatus(adapter).remaining;
  return remaining.length ? `planning-group-${remaining[0]}-title` : "forecast-title";
}

function showError(message) {
  byId("error-message").textContent = message;
  const dialog = byId("error-dialog");
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

function saveLocal() {
  try { localStorage.setItem(DEMO_SAVE_KEY, JSON.stringify(createSaveEnvelope(adapter, settings))); }
  catch (error) { byId("demo-live").textContent = `Autosave unavailable: ${String(error?.message || error)}`; }
}

function replaceAdapter(nextAdapter, nextSettings = settings, { resume = false } = {}) {
  adapter = nextAdapter;
  settings = { reduce_motion: Boolean(nextSettings.reduce_motion) };
  byId("reduce-motion").checked = settings.reduce_motion;
  setupRouteProjection({ resume });
  setupCompanion();
  render();
  saveLocal();
}

function setupRouteProjection({ resume = false } = {}) {
  mapView?.stop();
  routeAdapter?.stop();
  routeAdapter = new DemoRouteProjectionAdapter(route, { reducedMotion: () => settings.reduce_motion || Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) });
  mapView = mountMissionMap(byId("mission-map"), route, routeAdapter);
  if (resume) {
    for (const transition of acceptedBloodTransitions(adapter)) {
      if (transition.next.phase === "ended" && transition.next.debrief?.cause_code === "safe_abort") routeAdapter.skipMotion();
      routeAdapter.syncBloodState(transition.next);
    }
    routeAdapter.skipMotion();
  } else {
    routeAdapter.syncBloodState(adapter.observe());
  }
}

async function setupCompanion() {
  unmountCompanion?.();
  companion?.close();
  companion = new MissionCompanion(adapter);
  unmountCompanion = mountMissionCompanionHandoff(byId("qomputeai-mission-companion"), companion, { pageUrl: location.href });
  try { await companion.register(document); }
  catch (error) {
    const status = byId("qomputeai-mission-companion").querySelector("[role=status]");
    if (status) status.textContent = `Mission Companion tools could not be exposed: ${String(error?.message || error)}. The game remains fully playable.`;
  }
}

function act(actionId) {
  const prior = adapter.observe();
  if (!adapter.isLegal(actionId)) {
    announceAndFocus(document, `Action rejected before submission: ${actionId} is not legal at Blood revision ${prior.revision}.`);
    return;
  }
  if (actionId === "mission.abort_objective" && !globalThis.confirm("Abort the objective and preserve the crew return path? This ends the current mission.")) return;
  const result = adapter.act(actionId, prior.revision);
  if (!result.accepted) {
    announceAndFocus(document, `Blood rejected ${ACTION_LABELS[actionId] ?? actionId}: ${result.code}.`);
    render();
    return;
  }
  saveLocal();
  const next = adapter.observe();
  if (actionId === "mission.abort_objective") {
    routeAdapter.skipMotion();
    mapView.finishAnimations();
  }
  routeAdapter.syncBloodState(next);
  render();
  const ending = next.ending_class ? ` ${ENDING_LABELS[next.ending_class]}.` : "";
  const feedback = byId("latest-action-feedback").textContent;
  announceAndFocus(document, `${ACTION_LABELS[actionId] ?? actionId} accepted at Blood revision ${next.revision}.${ending} ${feedback}`, nextFocusId(next));
}

function renderPlanning(state, legalIds) {
  const selected = selectedPlanningGroups(adapter);
  const selectionStatus = planningSelectionStatus(adapter);
  byId("planning-status-title").textContent = `${selectionStatus.accepted_count} of ${selectionStatus.required_count} required rows accepted`;
  const remainingLabels = selectionStatus.remaining.map((group) => PLANNING_GROUP_LABELS[group]);
  byId("planning-remaining").textContent = remainingLabels.length
    ? `Still required: ${new Intl.ListFormat("en-US", { style: "long", type: "conjunction" }).format(remainingLabels)}.`
    : "All required rows are accepted. Review the Blood projection, then commit the plan.";
  document.querySelectorAll("[data-planning-group]").forEach((fieldset) => {
    const group = fieldset.dataset.planningGroup;
    fieldset.dataset.status = selected[group] ? "accepted" : "required";
    const statusLabel = fieldset.querySelector(`[data-planning-status="${group}"]`);
    if (statusLabel) statusLabel.textContent = selected[group] ? "Accepted" : "Required";
    fieldset.querySelectorAll("button[data-action-id]").forEach((button) => {
      const actionId = button.dataset.actionId;
      const isSelected = selected[group] === actionId;
      button.setAttribute("aria-pressed", String(isSelected));
      button.disabled = Boolean(selected[group]) || !legalIds.has(actionId) || state.phase !== "planning";
    });
  });
  const complete = planningComplete(adapter);
  const commit = byId("commit-plan");
  commit.hidden = state.phase !== "planning";
  commit.disabled = !complete || !legalIds.has("planning.commit");
  byId("planning-brief").hidden = state.phase !== "planning";

  const forecast = bloodCommitForecast(adapter);
  byId("forecast-copy").textContent = forecast
    ? `Blood post-commit projection: ${formatNumber(forecast.resources.reserve_gas_g)} g reserve gas; ${formatNumber(forecast.resources.propellant_g)} g propellant; ${formatNumber(forecast.resources.hardware_bp)} hardware basis points; ${formatNumber(forecast.resources.science_milli)} science milli-points; objective ${forecast.objective_state}. Event order and outcomes remain undisclosed until Blood advances the seeded watches.`
    : "Choose all three dossier rows to request a post-commit resource projection from Blood.";
}

function renderActions(state, legalActions) {
  const root = byId("action-controls");
  root.replaceChildren();
  if (state.phase === "planning" || state.phase === "ended") return;
  for (const action of legalActions) {
    if (action.action_id === "planning.commit") continue;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.actionId = action.action_id;
    button.textContent = ACTION_LABELS[action.action_id] ?? action.label;
    button.className = action.action_id === "mission.abort_objective" ? "abort-action" : "decision-action";
    button.addEventListener("click", () => act(action.action_id));
    root.append(button);
  }
}

function renderDecision(state) {
  const title = byId("decision-title");
  const detail = byId("decision-detail");
  const scene = byId("event-illustration");
  const caption = byId("scene-caption");
  if (state.phase === "planning") {
    title.textContent = "Select the mission profile, evidence posture, and cargo.";
    detail.textContent = "Blood exposes every legal planning action. This demo records one choice per row so the ABI v2 log retains room for both anomalies.";
    scene.dataset.scene = "planning";
    caption.textContent = "Planning plate · authored illustration · no telemetry";
  } else if (state.phase === "ended") {
    title.textContent = ENDING_LABELS[state.ending_class];
    detail.textContent = `Blood ended the run with cause code ${state.debrief.cause_code}. Read the causal record below.`;
    scene.dataset.scene = "ended";
    caption.textContent = "Recovery plate · authored illustration · Blood ending shown below";
  } else if (state.pending_event) {
    title.textContent = EVENT_LABELS[state.pending_event];
    detail.textContent = state.pending_event === "cabin_seal_trend"
      ? `Watch ${state.watch}. The cabin pressure trace departs baseline at the outer airlock seal. Choose one exact legal Blood response, or preserve crew return with the safe abort. There is no timer.`
      : `Watch ${state.watch}. The latest navigation observation separates from the protected return corridor. Choose one exact legal Blood response, or preserve crew return with the safe abort. There is no timer.`;
    scene.dataset.scene = state.pending_event;
    caption.textContent = `${EVENT_LABELS[state.pending_event]} plate · authored illustration · not measured telemetry`;
  } else {
    title.textContent = state.watch === 0 ? "Plan committed. Begin the first transit watch." : "First anomaly resolved. Begin the second transit watch.";
    detail.textContent = "Advancing the watch asks Blood to draw the next seeded anomaly. Route motion is a separate visual projection.";
    scene.dataset.scene = "navigation_residual";
    caption.textContent = "Transit coast plate · authored illustration · no live telemetry";
  }
}

function renderTelemetry(state) {
  const committed = state.phase !== "planning";
  const marginGrid = document.querySelector(".margin-grid");
  marginGrid.dataset.commitState = committed ? "committed" : "pending";
  for (const margin of MARGINS) {
    const id = margin.key === "reserve_gas_g" ? "gas" : margin.key === "propellant_g" ? "propellant" : margin.key === "hardware_bp" ? "hardware" : "science";
    byId(`margin-${id}`).textContent = committed ? formatNumber(state.resources[margin.key]) : "PENDING";
    byId(`margin-${id}-meta`).textContent = committed ? margin.unit : `Not committed · Blood projection: ${formatNumber(state.resources[margin.key])} ${margin.unit}`;
  }
  byId("margin-objective").textContent = HUMAN[state.objective_state].toUpperCase();
  byId("margin-objective-meta").textContent = committed ? "Blood state" : "Blood planning projection";
  const selections = planningSelectionStatus(adapter).selected;
  byId("selected-profile").textContent = selections.profile ? HUMAN[state.selected_plan.profile] : `Pending · Blood projection: ${HUMAN[state.selected_plan.profile]}`;
  byId("selected-evidence").textContent = selections.evidence ? HUMAN[state.selected_plan.evidence] : `Pending · Blood projection: ${HUMAN[state.selected_plan.evidence]}`;
  byId("selected-cargo").textContent = selections.cargo ? HUMAN[state.selected_plan.cargo] : `Pending · Blood projection: ${HUMAN[state.selected_plan.cargo]}`;
  byId("watch").textContent = String(state.watch);
  byId("revision").textContent = String(state.revision);
  byId("digest").textContent = state.state_digest;
  byId("seed-readout").textContent = adapter.seed.toString();
  byId("action-count").textContent = `${state.action_count} / ${MAX_ABI_ACTIONS}`;
  const record = state.latest_record;
  byId("latest-event").textContent = record?.event_id ? EVENT_LABELS[record.event_id] : "None";
  byId("latest-outcome").textContent = record ? `Code ${record.outcome_code} / ${OUTCOMES[record.outcome_code] ?? "Unknown closed code"}` : "Code 0 / no accepted action";
  byId("event-draw").textContent = record?.event_draw_ppm ? `${formatNumber(record.event_draw_ppm)} ppm` : "Not drawn for latest action";
  byId("outcome-draw").textContent = record?.outcome_draw_ppm ? `${formatNumber(record.outcome_draw_ppm)} ppm` : "Not drawn for latest action";
  const log = byId("action-log");
  log.replaceChildren();
  const ids = adapter.actionIds();
  if (!ids.length) {
    const item = document.createElement("li");
    item.textContent = "No accepted actions.";
    log.append(item);
  } else ids.forEach((id, index) => {
    const item = document.createElement("li");
    item.textContent = `${index + 1}. ${id}`;
    log.append(item);
  });
}

function renderDebrief(state) {
  const section = byId("debrief");
  section.hidden = !state.debrief;
  if (!state.debrief) {
    delete section.dataset.ending;
    return;
  }
  section.dataset.ending = state.debrief.ending_class;
  byId("ending-kind").textContent = state.debrief.ending_class === "complete_success"
    ? "Complete outcome"
    : state.debrief.ending_class === "qualified_success"
      ? "Qualified outcome"
      : state.debrief.cause_code === "safe_abort" ? "Safe return · objective aborted" : "Safe return · objective reduced";
  byId("ending-class").textContent = ENDING_LABELS[state.debrief.ending_class];
  byId("ending-distinction").textContent = ENDING_DISTINCTIONS[state.debrief.ending_class];
  byId("debrief-cause").textContent = `Cause code ${state.debrief.cause_code}: ${CAUSE_LABELS[state.debrief.cause_code]}`;

  const committed = committedBloodState(adapter);
  const rows = byId("debrief-margin-rows");
  rows.replaceChildren();
  if (committed) {
    for (const margin of MARGINS) {
      const before = committed.resources[margin.key];
      const after = state.resources[margin.key];
      const delta = after - before;
      const row = document.createElement("tr");
      const label = document.createElement("th");
      label.scope = "row";
      label.textContent = margin.label;
      const start = document.createElement("td");
      start.textContent = `${formatNumber(before)} ${margin.unit}`;
      const final = document.createElement("td");
      final.textContent = `${formatNumber(after)} ${margin.unit}`;
      const change = document.createElement("td");
      change.textContent = `${delta > 0 ? "+" : delta < 0 ? "−" : "±"}${formatNumber(Math.abs(delta))} ${margin.unit}`;
      change.dataset.change = delta < 0 ? "loss" : delta > 0 ? "gain" : "unchanged";
      row.append(label, start, final, change);
      rows.append(row);
    }
    const objectiveRow = document.createElement("tr");
    const objectiveLabel = document.createElement("th");
    objectiveLabel.scope = "row";
    objectiveLabel.textContent = "Objective";
    const objectiveStart = document.createElement("td");
    objectiveStart.textContent = HUMAN[committed.objective_state];
    const objectiveFinal = document.createElement("td");
    objectiveFinal.textContent = HUMAN[state.objective_state];
    const objectiveChange = document.createElement("td");
    objectiveChange.textContent = committed.objective_state === state.objective_state ? "Unchanged" : `${HUMAN[committed.objective_state]}→${HUMAN[state.objective_state]}`;
    objectiveChange.dataset.change = committed.objective_state === state.objective_state ? "unchanged" : "loss";
    objectiveRow.append(objectiveLabel, objectiveStart, objectiveFinal, objectiveChange);
    rows.append(objectiveRow);
  }

  const chain = byId("causal-chain");
  chain.replaceChildren();
  const steps = [
    `Committed plan → ${HUMAN[state.selected_plan.profile]}; ${HUMAN[state.selected_plan.evidence]}; ${HUMAN[state.selected_plan.cargo]}.`,
  ];
  const records = [
    [state.debrief.first_event_id, state.debrief.first_outcome_code],
    [state.debrief.second_event_id, state.debrief.second_outcome_code],
  ];
  for (const [event, outcome] of records) {
    if (!event || outcome === 30) continue;
    steps.push(outcome === 0
      ? `${EVENT_LABELS[event]} exposed by Blood → no event response accepted before the abort boundary.`
      : `${EVENT_LABELS[event]} → outcome code ${outcome}: ${OUTCOMES[outcome] ?? "No authored interpretation"}.`);
  }
  if (state.debrief.cause_code === "safe_abort") steps.push(`Safe abort → outcome code 30: ${OUTCOMES[30]}.`);
  steps.push(`Blood ending → ${ENDING_LABELS[state.debrief.ending_class]}; cause code ${state.debrief.cause_code}.`);
  for (const text of steps) {
    const item = document.createElement("li");
    item.textContent = text;
    chain.append(item);
  }
}

function render() {
  const state = adapter.observe();
  const legalActions = adapter.legalActions();
  const legalIds = new Set(legalActions.map((item) => item.action_id));
  byId("phase-stamp").textContent = state.phase.toUpperCase();
  byId("mission-actions-title").textContent = state.phase === "planning" ? "Mission planning" : state.phase === "transit" ? "Transit decision" : "Mission debrief ready";
  byId("seed-input").value = adapter.seed.toString();
  byId("seed-input").disabled = state.action_count > 0;
  byId("randomize-seed").disabled = state.action_count > 0;
  renderPlanning(state, legalIds);
  renderActions(state, legalActions);
  renderDecision(state);
  renderTelemetry(state);
  renderDebrief(state);
  renderProgressContext(state);
  renderFeedback();
}

function newSeed() {
  if (globalThis.crypto?.getRandomValues) {
    const values = new BigUint64Array(1);
    crypto.getRandomValues(values);
    return values[0];
  }
  return BigInt(Date.now());
}

function restart(seed = parseSeed(byId("seed-input").value)) {
  replaceAdapter(new BloodWasmAdapter(wasmExports, { seed }), settings);
  announceAndFocus(document, `Mission restarted with deterministic seed ${seed}.`);
}

function bindControls() {
  document.querySelectorAll("[data-planning-group] button[data-action-id]").forEach((button) => button.addEventListener("click", () => act(button.dataset.actionId)));
  byId("commit-plan").addEventListener("click", () => act("planning.commit"));
  byId("restart-mission").addEventListener("click", () => {
    if (adapter.observe().action_count && !globalThis.confirm("Restart and replace the current local mission progress?")) return;
    try { restart(); } catch (error) { showError(String(error?.message || error)); }
  });
  byId("randomize-seed").addEventListener("click", () => restart(newSeed()));
  byId("seed-input").addEventListener("change", () => {
    try { restart(parseSeed(byId("seed-input").value)); }
    catch (error) { byId("seed-input").value = adapter.seed.toString(); showError(String(error?.message || error)); }
  });
  byId("reduce-motion").addEventListener("change", () => {
    settings.reduce_motion = byId("reduce-motion").checked;
    saveLocal();
    announceAndFocus(document, `Reduced route motion ${settings.reduce_motion ? "enabled" : "disabled"}.`, "reduce-motion");
  });
  byId("skip-route").addEventListener("click", () => {
    routeAdapter.skipMotion();
    mapView.finishAnimations();
    announceAndFocus(document, "Queued route presentation completed through adjacent authored transitions.", "route-title");
  });
  byId("export-save").addEventListener("click", () => {
    const text = `${JSON.stringify(createSaveEnvelope(adapter, settings), null, 2)}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `lunar-passage-seed-${adapter.seed}.json`;
    link.click();
    URL.revokeObjectURL(url);
    announceAndFocus(document, "Bounded local save exported.", "export-save");
  });
  byId("import-save").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > MAX_SAVE_BYTES) throw new TypeError("Save file exceeds the 4 KiB limit.");
      const envelope = parseSaveText(await file.text());
      const candidate = adapterFromEnvelope(wasmExports, envelope);
      if (adapter.observe().action_count && !globalThis.confirm("Import this save and replace the current local mission progress?")) return;
      replaceAdapter(candidate, envelope.settings, { resume: true });
      announceAndFocus(document, `Save imported at Blood revision ${candidate.revision}.`, nextFocusId(candidate.observe()));
    } catch (error) { showError(`${String(error?.message || error)} Current mission state was not changed.`); }
  });
  byId("close-error").addEventListener("click", () => byId("error-dialog").close?.());
}

async function boot() {
  try {
    const [loadedAdapter, loadedRoute] = await Promise.all([
      loadBloodWasm(new URL("../dist/lunar_passage_core.wasm", import.meta.url)),
      loadMissionRoute(new URL("../../data/mission-route.v1.json", import.meta.url)),
    ]);
    wasmExports = loadedAdapter.exports;
    route = loadedRoute;
    let initial = loadedAdapter;
    let resumed = false;
    try {
      const local = localStorage.getItem(DEMO_SAVE_KEY);
      if (local) {
        const envelope = parseSaveText(local);
        initial = adapterFromEnvelope(wasmExports, envelope);
        settings = { ...envelope.settings };
        resumed = true;
      }
    } catch (error) {
      try { localStorage.removeItem(DEMO_SAVE_KEY); } catch { /* Storage may be unavailable; local play still starts. */ }
      byId("boot-status").textContent = `Saved mission was unavailable or invalid and was ignored: ${String(error?.message || error)}`;
    }
    bindControls();
    replaceAdapter(initial, settings, { resume: resumed });
    byId("main-content").hidden = false;
    byId("boot-status").hidden = true;
    announceAndFocus(
      document,
      resumed ? `Local mission resumed at Blood revision ${initial.revision}.` : "Blood rules v2 loaded. Mission planning ready.",
      resumed ? nextFocusId(initial.observe()) : "mission-actions-title",
    );
  } catch (error) {
    byId("boot-status").dataset.state = "error";
    byId("boot-status").textContent = `Demo could not start: ${String(error?.message || error)}. Build the Wasm module and serve the repository root over HTTP.`;
  }
}

boot();
