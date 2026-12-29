// Maps the player's measured flight behavior to a Blood-legal action. The
// quality is a bounded 0..100 performance number; Blood decides the outcome.
const q = (value) => Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)));
const NO_QUALITY = new Set([
  "descent.target.primary", "descent.target.alternate", "descent.hazard.scan", "descent.approach.preserve_propellant",
]);
export function chooseAction(controller, m) {
  let prefs;
  let quality = 0;
  switch (m.beat) {
    case 1:
      prefs = m.padKey === "alternate" ? ["descent.target.alternate", "descent.target.primary"] : ["descent.target.primary", "descent.target.alternate"];
      break;
    case 2:
      quality = m.bandQuality;
      prefs = m.avgVy < 124 ? ["descent.braking.conservative", "descent.braking.balanced", "descent.braking.efficient"]
        : m.avgVy > 138 ? ["descent.braking.efficient", "descent.braking.balanced", "descent.braking.conservative"]
          : ["descent.braking.balanced", "descent.braking.conservative", "descent.braking.efficient"];
      break;
    case 3:
      quality = m.clearanceQuality;
      prefs = m.displacement >= 50 && m.clearanceQuality >= 40 ? ["descent.hazard.divert", "descent.hazard.scan", "descent.hazard.continue_primary"]
        : m.scanned ? ["descent.hazard.scan", "descent.hazard.divert", "descent.hazard.continue_primary"]
          : ["descent.hazard.continue_primary", "descent.hazard.divert", "descent.hazard.scan"];
      break;
    case 4:
      quality = m.driftQuality;
      prefs = m.activity > 0.25 ? ["descent.approach.correct_drift", "descent.approach.vertical_priority", "descent.approach.preserve_propellant"]
        : m.duty > 0.5 ? ["descent.approach.vertical_priority", "descent.approach.correct_drift", "descent.approach.preserve_propellant"]
          : m.duty < 0.15 ? ["descent.approach.preserve_propellant", "descent.approach.correct_drift", "descent.approach.vertical_priority"]
            : ["descent.approach.correct_drift", "descent.approach.vertical_priority", "descent.approach.preserve_propellant"];
      break;
    case 5:
      quality = m.bandQuality;
      prefs = m.displacement >= 60 ? ["descent.dust.shift_clear", "descent.dust.reduce_rate", "descent.dust.trust_inertial"]
        : m.avgVy < 88 ? ["descent.dust.reduce_rate", "descent.dust.trust_inertial", "descent.dust.shift_clear"]
          : ["descent.dust.trust_inertial", "descent.dust.reduce_rate", "descent.dust.shift_clear"];
      break;
    default:
      return null;
  }
  for (const id of prefs) {
    const parameter = NO_QUALITY.has(id) ? 0 : q(quality);
    if (controller.isLegal(id, parameter)) return { id, parameter };
  }
  return null;
}
