import Phaser from "phaser";
import { INPUT_HELP, outcomeCopy } from "../content.js";

const KEY_ALIASES = Object.freeze({
  " ": "space", Spacebar: "space", ArrowUp: "arrowup", ArrowDown: "arrowdown", ArrowLeft: "arrowleft", ArrowRight: "arrowright",
});

function normalizedKey(event) {
  const key = event.key;
  if (KEY_ALIASES[key]) return KEY_ALIASES[key];
  return key.length === 1 ? key.toLowerCase() : key.toLowerCase();
}

function editableTarget(target) {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement || target?.isContentEditable;
}

export class BaseScene extends Phaser.Scene {
  baseCreate({ title, kicker = "LUNAR PASSAGE · BLOOD PROTOCOL V3", objective, help = INPUT_HELP.global, ambient = "transit", focus = true } = {}) {
    this.controller = this.registry.get("controller");
    this.ui = this.registry.get("ui");
    this.audio = this.registry.get("audio");
    this.transitioning = false;
    this.domListeners = [];
    this.unsubscribers = [];
    this.controller.setScene(this.scene.key, { objective, help });
    this.ui.setScene({ title, kicker, objective, help, focus });
    this.audio.setAmbience(ambient);
    this.cameras.main.setBackgroundColor(0x07080a);
    if (!this.controller.reduceMotion) {
      const duration = this.controller.motionDuration(220);
      if (duration > 0) this.cameras.main.fadeIn(duration, 7, 8, 10);
    }
    this.unsubscribers.push(this.controller.on("blood:accepted", (result) => {
      // Recovery owns its short, skippable presentation beat before the
      // authoritative debrief scene is shown.
      if (result.action.code === 55 && this.scene.key === "ReturnScene") return;
      if (result.state.phaseCode === 10 && this.scene.key !== "DebriefScene") this.go("DebriefScene");
    }));
    this.events.once("shutdown", () => this.cleanupBase());
  }

  cleanupBase() {
    for (const unsubscribe of this.unsubscribers ?? []) unsubscribe();
    for (const [target, type, listener, options] of this.domListeners ?? []) target.removeEventListener(type, listener, options);
    this.domListeners = [];
  }

  bindDomKey(key, handler, { preventDefault = true, allowRepeat = false, allowButtonTarget = true } = {}) {
    const wanted = key.toLowerCase();
    const listener = (event) => {
      if (editableTarget(event.target) || this.scene.isPaused()) return;
      if (normalizedKey(event) !== wanted) return;
      if (!allowButtonTarget) {
        const tag = event.target?.tagName;
        if (tag === "BUTTON" || tag === "SUMMARY" || tag === "A") return;
      }
      if (event.repeat && !allowRepeat) return;
      if (preventDefault) event.preventDefault();
      handler(event);
    };
    window.addEventListener("keydown", listener, true);
    this.domListeners.push([window, "keydown", listener, true]);
    return listener;
  }

  bindDomKeyUp(key, handler, { preventDefault = true, allowButtonTarget = true } = {}) {
    const wanted = key.toLowerCase();
    const listener = (event) => {
      if (editableTarget(event.target)) return;
      if (normalizedKey(event) !== wanted) return;
      if (!allowButtonTarget) {
        const tag = event.target?.tagName;
        if (tag === "BUTTON" || tag === "SUMMARY" || tag === "A") return;
      }
      if (preventDefault) event.preventDefault();
      handler(event);
    };
    window.addEventListener("keyup", listener, true);
    this.domListeners.push([window, "keyup", listener, true]);
    return listener;
  }

  duration(milliseconds) {
    return this.controller.motionDuration(milliseconds);
  }

  go(sceneKey, data = {}) {
    if (this.transitioning || !sceneKey) return;
    // A deliberate navigation resumes presentation. Otherwise the fade would
    // run on a paused scene and never complete, soft-locking the mission.
    if (this.controller.paused) this.controller.setPaused(false);
    this.transitioning = true;
    this.controller.beginBusy();
    const start = () => {
      try { this.scene.start(sceneKey, data); } finally { this.controller.endBusy(); }
    };
    const duration = this.duration(260);
    if (duration === 0 || this.controller.reduceMotion) {
      start();
      return;
    }
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, start);
    this.cameras.main.fadeOut(duration, 7, 8, 10);
  }

  setObjective(objective) {
    this.controller.setSceneContext({ objective });
  }

  setHelp(help) {
    this.controller.setSceneContext({ help });
  }

  setFeedback(message) {
    this.controller.actionFeedback = message;
    this.controller.emit("change", { result: null, state: this.controller.state });
  }

  acceptedFeedback(result, extra = "") {
    const base = `Accepted · ${result.action.label} · revision ${result.revision}. ${outcomeCopy(result.state.latestOutcomeCode)}`;
    this.controller.actionFeedback = `${base}${extra ? ` ${extra}` : ""}`;
    this.controller.emit("change", { result, state: this.controller.state });
    this.controller.announce(`${result.action.label}. ${outcomeCopy(result.state.latestOutcomeCode)}`);
  }

  act(actionOrId, parameter = 0) {
    return this.controller.dispatch(actionOrId, parameter);
  }

  actionIfLegal(actionId, parameter = 0) {
    if (!this.controller.isLegal(actionId, parameter)) return null;
    return this.act(actionId, parameter);
  }

  legal(actionId, parameter = 0) {
    return this.controller.isLegal(actionId, parameter);
  }

  actionButton(actionId, { parameter = 0, label, primary = false, danger = false, disabled = false } = {}) {
    const action = this.controller.adapter.resolveAction(actionId);
    return {
      id: actionId,
      bloodAction: actionId,
      bloodParameter: parameter,
      label: label ?? action?.label ?? actionId,
      primary,
      danger,
      disabled: disabled || !this.legal(actionId, parameter),
      onSelect: () => this.act(actionId, parameter),
    };
  }

  showOnlyWhenLegal(actionId) {
    return this.legal(actionId) ? [this.actionButton(actionId)] : [];
  }
}