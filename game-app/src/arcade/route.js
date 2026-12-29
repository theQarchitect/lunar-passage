import { ARCADE_SCENES } from "./constants.js";
// Start the scene that owns the current Blood phase, unless it is already running.
// Returns the target scene key (or null when no change was needed or possible).
export function routeByPhase(scene) {
  const controller = scene.registry.get("controller");
  const target = ARCADE_SCENES[controller.state.phaseCode];
  if (!target || target === scene.scene.key) return null;
  const manager = scene.scene.manager;
  if (!manager.keys[target]) { controller.announce?.(`Scene ${target} is not available.`, true); return null; }
  if (controller.paused) controller.setPaused(false);
  scene.scene.start(target);
  return target;
}
