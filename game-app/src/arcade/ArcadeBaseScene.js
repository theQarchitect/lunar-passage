import Phaser from "phaser";
import { NOIR } from "../game/art.js";
import { ArcadeHUD } from "./kit.js";

const CONTROL_KEYS = new Set(["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "spacebar"]);
function normalize(key) {
  if (key === " " || key === "Spacebar") return "space";
  return key.length === 1 ? key.toLowerCase() : key.toLowerCase();
}
function editable(target) {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement || target?.isContentEditable;
}

export class ArcadeBaseScene extends Phaser.Scene {
  arcadeCreate({ stage, objective, controls = "", ambient = "transit", hud = true } = {}) {
    this.controller = this.registry.get("controller");
    this.ui = this.registry.get("ui");
    this.audio = this.registry.get("audio");
    this.controller.setScene(this.scene.key, { objective, help: controls });
    this.controller.setArcadeStage(stage, { stage });
    this.audio.setAmbience(ambient);
    this.cameras.main.setBackgroundColor(NOIR.field);
    this.held = new Set();
    this.domListeners = [];
    this.transitioning = false;
    this.touch = null;
    if (hud) this.hud = new ArcadeHUD(this, { stage: this.stageLabel(stage), objective, controls });
    const down = (event) => {
      if (editable(event.target) || this.controller.paused) return;
      const key = normalize(event.key);
      if (CONTROL_KEYS.has(key) || key === "space") event.preventDefault();
      if (!event.repeat) this.held.add(key);
      this.onArcadeKeyDown?.(key, event);
    };
    const up = (event) => {
      if (editable(event.target)) return;
      const key = normalize(event.key);
      if (CONTROL_KEYS.has(key) || key === "space") event.preventDefault();
      this.held.delete(key);
      this.onArcadeKeyUp?.(key, event);
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    this.domListeners.push([window, "keydown", down, true], [window, "keyup", up, true]);
    this.events.once("shutdown", () => this.cleanupArcade());
    if (!this.controller.reduceMotion) {
      const duration = this.controller.motionDuration(180);
      if (duration > 0) this.cameras.main.fadeIn(duration, 7, 8, 10);
    }
    return this;
  }
  stageLabel(stage) {
    return {
      title: "Lunar Passage",
      loadout: "Loadout",
      transit: "Launch / Transit",
      descent: "Powered Descent",
      eva: "Surface EVA",
      airlock: "Airlock",
      return: "Earth Return",
      debrief: "Debrief",
    }[stage] ?? stage;
  }
  cleanupArcade() {
    for (const [target, type, listener, options] of this.domListeners ?? []) target.removeEventListener(type, listener, options);
    this.domListeners = [];
    this.held?.clear();
  }
  isDown(...keys) {
    return keys.some((key) => this.held.has(key));
  }
  bindPress(key, handler) {
    const wanted = normalize(key);
    this[`press_${wanted}`] = handler;
  }
  onArcadeKeyDown(key) {
    this[`press_${key}`]?.();
  }
  togglePause() {
    this.controller.setPaused(!this.controller.paused);
  }
  toggleMute() {
    this.audio.unlock?.();
    this.controller.setSettings({ muted: !this.controller.settings.muted });
  }
  duration(milliseconds) {
    return this.controller.motionDuration(milliseconds);
  }
  checkpointDuration(milliseconds) {
    return this.controller.checkpointDuration(milliseconds);
  }
  go(sceneKey, data = {}) {
    if (this.transitioning || !sceneKey) return;
    if (this.controller.paused) this.controller.setPaused(false);
    this.transitioning = true;
    const start = () => {
      try { this.scene.start(sceneKey, data); } finally { this.transitioning = false; }
    };
    const duration = this.duration(200);
    if (duration === 0 || this.controller.reduceMotion) { start(); return; }
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, start);
    this.cameras.main.fadeOut(duration, 7, 8, 10);
  }
  routeToState() {
    const target = this.controller.sceneForState;
    if (target && this.scene.key !== target) this.go(target);
  }
  announce(message, assertive = false) {
    this.controller.announce(message, assertive);
  }
}