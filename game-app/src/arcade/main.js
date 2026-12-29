import Phaser from "phaser";
import "./styles.css";
import { loadBloodV3Wasm } from "../runtime/BloodV3Adapter.js";
import { AudioDirector } from "../game/AudioDirector.js";
import { GameController } from "../game/GameController.js";
import { ARCADE_SCENES } from "./constants.js";
import { installPause } from "./pause.js";
import { ArcadeTitleScene } from "./scenes/ArcadeTitleScene.js";
import { ArcadeLoadoutScene } from "./scenes/ArcadeLoadoutScene.js";
import { ArcadeFlightScene } from "./scenes/ArcadeFlightScene.js";
import { ArcadeDescentScene } from "./scenes/ArcadeDescentScene.js";
import { ArcadeEvaScene } from "./scenes/ArcadeEvaScene.js";
import { ArcadeAirlockScene } from "./scenes/ArcadeAirlockScene.js";
import { ArcadeReturnScene } from "./scenes/ArcadeReturnScene.js";
import { ArcadeDebriefScene } from "./scenes/ArcadeDebriefScene.js";
function fatal(message) {
  const alert = document.querySelector("#arcade-alert");
  if (alert) alert.textContent = message;
  const box = document.createElement("p");
  box.className = "noscript";
  box.textContent = message;
  document.body.append(box);
  console.error(message);
}
async function boot() {
  const search = new URLSearchParams(globalThis.location?.search ?? "");
  let loader;
  try {
    loader = await loadBloodV3Wasm(new URL("wasm/lunar_passage_v3.wasm", document.baseURI));
  } catch (error) {
    fatal(`Blood Wasm could not be loaded. Run python3 scripts/play.py prepare, then rebuild. ${error.message}`);
    throw error;
  }
  let controller;
  try {
    controller = new GameController({ exports: loader.exports, url: globalThis.location.href });
  } catch (error) {
    // Typically an invalid ?seed=. Fall back to the default seed and say so.
    controller = new GameController({ exports: loader.exports, url: `${globalThis.location.origin}${globalThis.location.pathname}` });
    controller.announce(`Ignored invalid URL parameters: ${error.message}`, true);
  }
  controller.setScene("ArcadeTitleScene");
  globalThis.__LP_TEST_ASSIST__ = controller.settings.test_mode === true;
  const audio = new AudioDirector(controller);
  controller.audio = audio;
  const unlock = () => audio.unlock();
  window.addEventListener("pointerdown", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });
  if (search.get("touch") === "1") document.body.classList.add("touch");
  const scenes = [
    ArcadeTitleScene, ArcadeLoadoutScene, ArcadeFlightScene, ArcadeDescentScene,
    ArcadeEvaScene, ArcadeAirlockScene, ArcadeReturnScene, ArcadeDebriefScene,
  ];
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "arcade-root",
    backgroundColor: "#07080a",
    banner: false,
    disableContextMenu: true,
    scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
    render: { antialias: true, pixelArt: false, roundPixels: true, powerPreference: "high-performance" },
    fps: { target: 60, smoothStep: true },
    input: { keyboard: true, mouse: true, touch: true, activePointers: 3 },
    scene: scenes,
    callbacks: { preBoot(instance) { instance.registry.set("controller", controller); instance.registry.set("audio", audio); } },
  });
  installPause(game, controller);
  // Chrome buttons.
  const mute = document.querySelector("#arcade-mute");
  const syncMute = () => { if (mute) { mute.textContent = controller.settings.muted ? "Unmute" : "Mute"; mute.setAttribute("aria-pressed", String(controller.settings.muted)); } };
  if (mute) mute.onclick = () => controller.setSettings({ muted: !controller.settings.muted });
  controller.on("settings", syncMute);
  syncMute();
  const home = document.querySelector("#arcade-home");
  if (home) home.onclick = () => {
    if (controller.paused) controller.setPaused(false);
    const active = game.scene.getScenes(true)[0];
    if (active && active.scene.key !== "ArcadeTitleScene") active.scene.start("ArcadeTitleScene");
  };
  game.events.once("ready", () => {
    const canvas = game.canvas;
    if (canvas) {
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", "Lunar Passage arcade game. The Accessible actions drawer lists every available action as a button.");
    }
  });
  // Autosave at every accepted Blood checkpoint, and when the page is hidden or closed.
  controller.on("blood:accepted", () => controller.saveNow());
  const flush = () => { if (controller.adapter.actionCount > 0) controller.saveNow(); };
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { flush(); if (!controller.paused && controller.adapter.actionCount > 0) controller.setPaused(true); }
  });
  const debug = {
    ready: true,
    version: "2.0.0-arcade",
    mode: "arcade",
    sceneManifest: ARCADE_SCENES,
    get scene() { return game.scene.getScenes(true)[0]?.scene.key ?? controller.sceneKey; },
    get phase() { return controller.state.phase; },
    get revision() { return controller.revision; },
    get seed() { return controller.seedDecimal; },
    get digest() { return controller.state.stateDigest; },
    get adapter() { return controller.adapter; },
    get history() { return controller.history(); },
    get saveText() { return controller.exportText(); },
    get settings() { return controller.settings; },
    get snapshot() { return controller.snapshot(); },
    get busy() { return controller.presentationBusy > 0; },
    get paused() { return controller.paused; },
    get stageInfo() { return globalThis.__LP_ARCADE_SCENE__?.getStageInfo?.() ?? null; },
    controller,
    game,
  };
  globalThis.__LP_GAME__ = debug;
  return debug;
}
if (new URLSearchParams(globalThis.location?.search ?? "").get("classic") === "1") {
  const classic = new URL("classic.html", globalThis.location.href);
  classic.search = globalThis.location.search;
  globalThis.location.replace(classic);
} else {
  boot().catch((error) => { console.error(error); fatal(`Lunar Passage Arcade failed to start: ${error.message}`); });
}
