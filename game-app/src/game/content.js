// Authored presentation copy only. Stable codes come from protocol v3; Blood
// remains the sole source of action legality, resource deltas, and outcomes.

export const SCENE_MANIFEST = Object.freeze([
  Object.freeze({ key: "TitleScene", title: "Lunar Passage", phase: "title", file: "src/game/scenes/TitleScene.js" }),
  Object.freeze({ key: "BriefingScene", title: "Mission Briefing", phase: "briefing", file: "src/game/scenes/BriefingScene.js" }),
  Object.freeze({ key: "PlanningScene", title: "Mission Planning", phase: "planning", file: "src/game/scenes/PlanningScene.js" }),
  Object.freeze({ key: "LaunchScene", title: "Launch", phase: "launch", file: "src/game/scenes/LaunchScene.js" }),
  Object.freeze({ key: "TransitScene", title: "Translunar Transit", phase: "transit", file: "src/game/scenes/TransitScene.js" }),
  Object.freeze({ key: "DescentScene", title: "Powered Descent", phase: "descent", file: "src/game/scenes/DescentScene.js" }),
  Object.freeze({ key: "EvaScene", title: "Surface EVA", phase: "surface_eva", file: "src/game/scenes/EvaScene.js" }),
  Object.freeze({ key: "AirlockScene", title: "Airlock Event", phase: "airlock_event", file: "src/game/scenes/AirlockScene.js" }),
  Object.freeze({ key: "ReturnScene", title: "Earth Return", phase: "return", file: "src/game/scenes/ReturnScene.js" }),
  Object.freeze({ key: "DebriefScene", title: "Mission Debrief", phase: "debrief", file: "src/game/scenes/DebriefScene.js" }),
]);

export const PHASE_LABELS = Object.freeze({
  title: "Title", briefing: "Crew briefing", planning: "Planning", launch: "Launch", transit: "Translunar transit",
  lunar_approach: "Lunar approach", descent: "Powered descent", surface_eva: "Surface EVA",
  airlock_event: "Airlock event", ascent: "Lunar ascent", earth_return: "Earth return", debrief: "Debrief",
});

export const OUTCOME_COPY = Object.freeze({
  0: "No outcome recorded.",
  1: "The manifest is committed. Blood has established the mission margins.",
  2: "Launch checkout is complete. The vehicle is configured for departure.",
  3: "Trans-Earth coast telemetry is updated.",
  4: "The watch advances. Crew rest and vehicle margins change under Blood.",
  10: "Navigation correction accepted; the residual is closed.",
  11: "A fresh navigation observation is folded into the solution.",
  12: "The free-return corridor is protected.",
  13: "Lunar coast continues on the accepted trajectory.",
  14: "Lunar orbit capture is complete.",
  15: "Descent guidance is initialized from the Blood navigation state.",
  20: "Primary target confirmed.",
  21: "Alternate target accepted; the landing ellipse shifts.",
  22: "Efficient braking profile flown.",
  23: "Balanced braking profile flown.",
  24: "Conservative braking profile flown.",
  25: "The boulder field is behind the lander.",
  26: "Hazard scan completed and the terrain solution is updated.",
  27: "The primary corridor remains selected.",
  28: "Lateral drift correction is complete.",
  29: "Vertical-rate priority is complete.",
  30: "Propellant is preserved for the final approach.",
  31: "Inertial guidance carries the lander through the dust.",
  32: "Descent rate is reduced in the dust.",
  33: "The lander shifts toward clearer terrain.",
  34: "Touchdown is recorded by Blood.",
  35: "A final correction is applied before commitment.",
  36: "Descent abort is accepted. Surface objectives are closed.",
  40: "The crew is outside on the surface grid.",
  41: "Movement is accepted on the authoritative grid.",
  42: "Ridge sample secured.",
  43: "Relay deployed on the shelf.",
  44: "Volatile sample sealed for return.",
  45: "Suit dust is reduced by the cleaning procedure.",
  46: "The crew is back at the lander with surface work complete.",
  47: "Ingress begins; the seal is inspected under pressure.",
  48: "The crew is inside and the cabin is repressurized.",
  50: "The seal inspection clears the contamination path.",
  51: "The inspection leaves a measurable repair cost.",
  52: "The airlock is isolated and surface objectives are closed.",
  53: "Reserve gas restores a safe cabin boundary.",
  54: "Surface operations are shortened to protect the return.",
  60: "Lunar departure is accepted.",
  61: "Ascent rendezvous is complete.",
  62: "Trans-Earth injection is complete.",
  63: "Entry interface is stable; recovery is ahead.",
  64: "Entry loads leave a measurable crew and hardware cost.",
  65: "The crew is recovered.",
  70: "The mission objective is aborted to preserve the crew.",
  90: "Vehicle loss is recorded by Blood.",
});

export const FAILURE_COPY = Object.freeze({
  0: "No failure.",
  1: "The command log is full.",
  2: "That action code is not valid in protocol v3.",
  3: "That action parameter is outside its bounded range.",
  4: "Blood does not allow that action in the current phase or state.",
  5: "The expected revision is stale. Review the current state before acting.",
  6: "The Blood output buffer is invalid.",
});

export const LANDING_LABELS = Object.freeze({ unknown: "Not landed", precision: "Precision", safe: "Safe", hard: "Hard" });
export const ENDING_LABELS = Object.freeze({
  complete_success: "Complete success", qualified_success: "Qualified success",
  safe_partial: "Safe partial", mission_failure: "Mission failure",
});
export const CAUSE_LABELS = Object.freeze({
  full_objectives_preserved: "All planned surface objectives preserved",
  margins_reduced: "Mission margins reduced",
  airlock_isolated: "Airlock isolated",
  safe_abort: "Safe abort",
  vehicle_loss: "Vehicle loss",
  crew_loss: "Crew loss",
  return_gate_missed: "Return gate missed",
  objective_deferred: "Objective deferred",
});

export const EVA_LANDMARKS = Object.freeze([
  Object.freeze({ id: "lander", name: "Lander", x: 1, y: 5, action: null }),
  Object.freeze({ id: "sample", name: "Sample Ridge", x: 3, y: 3, action: "surface.eva.collect_sample", bit: 1 }),
  Object.freeze({ id: "relay", name: "Relay Shelf", x: 6, y: 2, action: "surface.eva.deploy_relay", bit: 2 }),
  Object.freeze({ id: "volatiles", name: "Volatiles Outcrop", x: 7, y: 5, action: "surface.eva.collect_volatiles", bit: 4 }),
  Object.freeze({ id: "cache", name: "Return Cache", x: 4, y: 5, action: null, bit: 0 }),
]);
// Presentation copy of the contract grid. Movement legality and every resource
// cost are still decided by Blood on each submitted action.
export const EVA_BLOCKED = Object.freeze(new Set(["2,1", "3,1", "4,2", "4,3", "5,4", "6,4", "7,2"]));
export const EVA_WIDTH = 9;
export const EVA_HEIGHT = 7;

export const DESCENT_BEATS = Object.freeze({
  1: Object.freeze({ name: "Target selection", objective: "Choose a landing target and confirm the ellipse.", help: "Select a target pad on the terrain or use the target buttons." }),
  2: Object.freeze({ name: "Braking", objective: "Hold thrust inside the moving throttle band, then choose a braking profile.", help: "Hold Space or the thrust button and release in the band. Step and focus controls provide a non-twitch path." }),
  3: Object.freeze({ name: "Hazard avoidance", objective: "Thread the boulder field and establish lateral clearance.", help: "Use Left/Right or the lane buttons to move the lander. Focus plots a clear lane; scan or divert with Blood." }),
  4: Object.freeze({ name: "Drift correction", objective: "Null the lateral drift before the final descent.", help: "Use Left/Right correction pulses. Focus zeroes the displayed drift." }),
  5: Object.freeze({ name: "Dust control", objective: "Set a descent rate that preserves guidance in the dust.", help: "Use Down/Up or the rate buttons. Focus places the rate in the clear band." }),
  6: Object.freeze({ name: "Touchdown", objective: "Make the final timing commit, with one correction still available if legal.", help: "Press Space or Touchdown at the marker. Stabilize provides a keyboard-only timing solution." }),
});

export const RETURN_BEATS = Object.freeze([
  Object.freeze({ step: 0, name: "Lunar departure", objective: "Commit ascent from the surface and establish the return trajectory.", help: "Review the Blood return gate, then commit departure." }),
  Object.freeze({ step: 1, name: "Ascent rendezvous", objective: "Match the ascent vehicle with the return craft.", help: "Align the reticle and lock rendezvous quality, then commit." }),
  Object.freeze({ step: 2, name: "Trans-Earth injection", objective: "Place the TEI burn inside the corridor.", help: "Set the burn marker and lock navigation quality, then commit TEI." }),
  Object.freeze({ step: 3, name: "Earth entry", objective: "Hold the entry corridor through the plasma blackout.", help: "Set the entry corridor marker and lock entry quality." }),
  Object.freeze({ step: 4, name: "Recovery", objective: "Recover the crew and close the mission record.", help: "Commit recovery to open the Blood debrief." }),
]);

export const INPUT_HELP = Object.freeze({
  global: "Tab moves through controls; Enter or Space activates. P pauses. M mutes. Every canvas interaction has a DOM equivalent.",
  reticle: "Arrow keys or the step buttons move the reticle. Focus centers it on the target; Lock records 0–100 quality.",
  procedure: "Start the procedure, then Lock at the marker. Focus timing gives a non-twitch solution.",
  eva: "WASD or arrow keys move one cell per accepted Blood action. The D-pad is equivalent. Collection requires a procedure.",
});

export function outcomeCopy(code) {
  return OUTCOME_COPY[code] ?? `Blood outcome ${code} recorded.`;
}

export function formatBp(value) {
  return `${(value / 100).toFixed(2)}%`;
}

export function formatInteger(value) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

export function findRoute(from, to, blocked = EVA_BLOCKED) {
  // Topological presentation route only. Blood still checks reserve on every
  // submitted step; this helper never computes an oxygen or energy cost.
  const key = (x, y) => `${x},${y}`;
  const queue = [{ x: from.x, y: from.y, path: [] }];
  const seen = new Set([key(from.x, from.y)]);
  const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  while (queue.length) {
    const current = queue.shift();
    if (current.x === to.x && current.y === to.y) return current.path;
    for (const [dx, dy] of directions) {
      const x = current.x + dx;
      const y = current.y + dy;
      if (x < 0 || x >= EVA_WIDTH || y < 0 || y >= EVA_HEIGHT || blocked.has(key(x, y)) || seen.has(key(x, y))) continue;
      seen.add(key(x, y));
      queue.push({ x, y, path: [...current.path, { x, y }] });
    }
  }
  return [];
}