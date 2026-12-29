import { ACTION_BY_ID } from "../runtime/BloodV3Adapter.js";

export const ARCADE_SCENES = Object.freeze({
  1: "ArcadeLoadoutScene",
  2: "ArcadeFlightScene",
  3: "ArcadeFlightScene",
  4: "ArcadeFlightScene",
  5: "ArcadeDescentScene",
  6: "ArcadeEvaScene",
  7: "ArcadeAirlockScene",
  8: "ArcadeReturnScene",
  9: "ArcadeReturnScene",
  10: "ArcadeDebriefScene",
});

export const LOADOUTS = Object.freeze([
  Object.freeze({
    id: "pathfinder",
    key: "1",
    name: "PATHFINDER",
    role: "Balanced crew survival",
    detail: "Margin-first vehicle, repeated pressure test, seal kit, protected return.",
    actions: ["planning.profile.margin_first", "planning.pressure.repeat_cycle_test", "planning.cargo.seal_kit", "planning.return_policy.protected"],
    accent: 0xf0eadc,
  }),
  Object.freeze({
    id: "surveyor",
    key: "2",
    name: "SURVEYOR",
    role: "High science return",
    detail: "Science-forward vehicle, accepted operating limit, volatiles instrument, extended return.",
    actions: ["planning.profile.science_forward", "planning.pressure.accept_operating_limit", "planning.cargo.volatiles_instrument", "planning.return_policy.extended"],
    accent: 0xd9483b,
  }),
  Object.freeze({
    id: "outrider",
    key: "3",
    name: "OUTRIDER",
    role: "Fast operational tempo",
    detail: "Margin-first vehicle, accepted operating limit, volatiles instrument, protected return.",
    actions: ["planning.profile.margin_first", "planning.pressure.accept_operating_limit", "planning.cargo.volatiles_instrument", "planning.return_policy.protected"],
    accent: 0xaaa59a,
  }),
]);

export const PHASE_NAMES = Object.freeze({
  1: "MANIFEST", 2: "LAUNCH", 3: "TRANSLUNAR", 4: "LUNAR APPROACH", 5: "DESCENT",
  6: "SURFACE EVA", 7: "AIRLOCK", 8: "ASCENT", 9: "EARTH RETURN", 10: "DEBRIEF",
});

export function actionId(code) {
  for (const action of Object.values(ACTION_BY_ID)) if (action.code === code) return action.id;
  return null;
}

export function clamp(value, low = 0, high = 100) {
  return Math.max(low, Math.min(high, value));
}

export function formatMass(grams) {
  return grams >= 1000 ? `${(grams / 1000).toFixed(1)} kg` : `${Math.round(grams)} g`;
}
