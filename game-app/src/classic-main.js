import Phaser from "phaser";
import "./styles.css";
import { loadBloodV3Wasm } from "./runtime/BloodV3Adapter.js";
import { GameController } from "./game/GameController.js";
import { AudioDirector } from "./game/AudioDirector.js";
import { AccessibleUI } from "./game/ui/AccessibleUI.js";
import { SCENE_MANIFEST } from "./game/content.js";
import { TitleScene } from "./game/scenes/TitleScene.js";
import { BriefingScene } from "./game/scenes/BriefingScene.js";
import { PlanningScene } from "./game/scenes/PlanningScene.js";
import { LaunchScene } from "./game/scenes/LaunchScene.js";
import { TransitScene } from "./game/scenes/TransitScene.js";
import { DescentScene } from "./game/scenes/DescentScene.js";
import { EvaScene } from "./game/scenes/EvaScene.js";
import { AirlockScene } from "./game/scenes/AirlockScene.js";
import { ReturnScene } from "./game/scenes/ReturnScene.js";
import { DebriefScene } from "./game/scenes/DebriefScene.js";

const fatal = (message) => {
  const panel = document.querySelector("#scene-content");
  if (panel) {
    panel.innerHTML = "";
    const paragraph = document.createElement("p");
    paragraph.className = "inline-warning";
    paragraph.textContent = message;
    panel.append(paragraph);
  }
  document.querySelector("#action-feedback").textContent = message;
};

async function boot() {
  let loader;
  try {
    const wasmUrl = new URL("wasm/lunar_passage_v3.wasm", document.baseURI);
    loader = await loadBloodV3Wasm(wasmUrl);
  } catch (error) {
    fatal(`Blood Wasm could not be loaded. Run python3 scripts/play.py prepare, then rebuild. ${error.message}`);
    throw error;
  }
  const controller = new GameController({
    exports: loader.exports,
    url: globalThis.location?.href ?? null,
  });
  const audio = new AudioDirector(controller);
  const ui = new AccessibleUI();
  ui.mount(controller, null, audio);
  const scenes = [
    TitleScene, BriefingScene, PlanningScene, LaunchScene, TransitScene,
    DescentScene, EvaScene, AirlockScene, ReturnScene, DebriefScene,
  ];
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "phaser-container",
    backgroundColor: "#07080a",
    banner: false,
    disableContextMenu: true,
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: "100%",
      height: "100%",
    },
    render: {
      antialias: true,
      pixelArt: false,
      roundPixels: true,
      powerPreference: "high-performance",
    },
    fps: { target: 60, smoothStep: true },
    input: { keyboard: true, mouse: true, touch: true, windowEvents: false },
    scene: scenes,
    callbacks: {
      preBoot(instance) {
        instance.registry.set("controller", controller);
        instance.registry.set("ui", ui);
        instance.registry.set("audio", audio);
      },
    },
  });
  ui.game = game;
  game.events.once("ready", () => {
    const canvas = game.canvas;
    if (canvas) {
      canvas.setAttribute("aria-hidden", "true");
      canvas.setAttribute("tabindex", "-1");
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !controller.paused) controller.setPaused(true);
  });
  const debug = Object.freeze({
    ready: true,
    version: "1.0.0",
    sceneManifest: SCENE_MANIFEST,
    get scene() { return controller.sceneKey; },
    get phase() { return controller.state.phase; },
    get revision() { return controller.revision; },
    get seed() { return controller.seedDecimal; },
    get digest() { return controller.state.stateDigest; },
    get busy() { return controller.presentationBusy > 0; },
    get settings() { return controller.settings; },
    get snapshot() { return controller.snapshot(); },
    get adapter() { return controller.adapter; },
    get history() { return controller.history(); },
    get saveText() { return controller.exportText(); },
    controller,
    game,
  });
  globalThis.__LP_GAME__ = debug;
  globalThis.__LP_SCENES__ = SCENE_MANIFEST.map((scene) => scene.key);
  return debug;
}

boot().catch((error) => {
  console.error(error);
  fatal(`Lunar Passage failed to start: ${error.message}`);
});