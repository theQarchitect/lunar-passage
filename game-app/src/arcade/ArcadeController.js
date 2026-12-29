import { GameController } from "../game/GameController.js";

export const ARCADE_SCENE_FOR_PHASE = Object.freeze({
  1: "ArcadeLoadoutScene",
  2: "ArcadeTransitScene",
  3: "ArcadeTransitScene",
  4: "ArcadeTransitScene",
  5: "ArcadeDescentScene",
  6: "ArcadeEvaScene",
  7: "ArcadeAirlockScene",
  8: "ArcadeReturnScene",
  9: "ArcadeReturnScene",
  10: "ArcadeDebriefScene",
});

export const ARCADE_STAGE_FOR_PHASE = Object.freeze({
  1: "loadout",
  2: "transit",
  3: "transit",
  4: "transit",
  5: "descent",
  6: "eva",
  7: "airlock",
  8: "return",
  9: "return",
  10: "debrief",
});

// Presentation-only performance inputs. Values in this object never change
// Blood state; the scenes pass bounded quality parameters (0..100) to Blood at
// actual gameplay checkpoints.
export class ArcadeController extends GameController {
  constructor(options = {}) {
    super(options);
    this.arcadeMode = true;
    this.sceneKey = "ArcadeTitleScene";
    this.sceneContext = Object.freeze({ objective: "Fly the passage. Preserve the crew. Bring the return home.", help: "" });
    this.arcadeStage = "title";
    this.arcadePerformance = {
      stage: "title",
      quality: 100,
      collisions: 0,
      checkpoint: null,
      lastQuality: null,
      lastAction: null,
    };
  }
  get sceneForState() {
    return ARCADE_SCENE_FOR_PHASE[this.state.phaseCode] ?? "ArcadeTitleScene";
  }
  get stage() {
    return this.arcadeStage;
  }
  get performance() {
    return Object.freeze({ ...this.arcadePerformance });
  }
  setArcadeStage(stage, patch = {}) {
    this.arcadeStage = stage;
    this.arcadePerformance = {
      ...this.arcadePerformance,
      ...patch,
      stage,
      quality: clampQuality(patch.quality ?? this.arcadePerformance.quality),
    };
    this.emit("arcade:stage", this.performance);
  }
  setPerformance(patch = {}) {
    this.arcadePerformance = {
      ...this.arcadePerformance,
      ...patch,
      stage: this.arcadeStage,
      quality: clampQuality(patch.quality ?? this.arcadePerformance.quality),
    };
    this.emit("arcade:performance", this.performance);
  }
  checkpointDuration(milliseconds) {
    if (this.settings.test_mode) return Math.max(16, Math.round(milliseconds * 0.12));
    return milliseconds;
  }
  snapshot() {
    return Object.freeze({
      ...super.snapshot(),
      arcade: true,
      mode: "arcade",
      stage: this.arcadeStage,
      performance: this.performance,
    });
  }
}

function clampQuality(value) {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
}

export { clampQuality };