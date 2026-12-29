import { formatBp, formatInteger, INPUT_HELP } from "../content.js";

const MARGINS = Object.freeze([
  ["reserve", "Reserve gas", "reserveGasG", "g"],
  ["propellant", "Propellant", "propellantG", "g"],
  ["energy", "Electrical energy", "energyWh", "Wh"],
  ["hardware", "Hardware", "hardwareBp", "bp"],
  ["crew", "Crew", "crewBp", "bp"],
]);

export class AccessibleUI {
  constructor() {
    this.controller = null;
    this.game = null;
    this.audio = null;
    this.actions = new Map();
    this.unsubscribers = [];
    this.lastAnnouncement = "";
  }

  mount(controller, game, audio) {
    this.controller = controller;
    this.game = game;
    this.audio = audio;
    this.elements = {
      phase: document.querySelector("#phase-value"),
      revision: document.querySelector("#revision-value"),
      objective: document.querySelector("#objective-value"),
      sceneTitle: document.querySelector("#scene-title"),
      sceneKicker: document.querySelector("#scene-kicker"),
      sceneContent: document.querySelector("#scene-content"),
      actions: document.querySelector("#scene-actions"),
      feedback: document.querySelector("#action-feedback"),
      inputHelp: document.querySelector("#input-help"),
      announcer: document.querySelector("#announcer"),
      alert: document.querySelector("#alert-announcer"),
      pause: document.querySelector("#pause-button"),
      abort: document.querySelector("#global-abort"),
      saveStatus: document.querySelector("#save-status"),
      soundCaption: document.querySelector("#sound-caption"),
      settings: {
        reduced_motion: document.querySelector("#setting-reduced"),
        no_timer: document.querySelector("#setting-no-timer"),
        muted: document.querySelector("#setting-muted"),
        sfx: document.querySelector("#setting-sfx"),
        ambient: document.querySelector("#setting-ambient"),
      },
      dialog: document.querySelector("#confirm-dialog"),
      dialogTitle: document.querySelector("#confirm-title"),
      dialogBody: document.querySelector("#confirm-body"),
      dialogConfirm: document.querySelector("#confirm-accept"),
      dialogCancel: document.querySelector("#confirm-cancel"),
    };
    for (const [key, input] of Object.entries(this.elements.settings)) {
      input.checked = controller.settings[key];
      input.addEventListener("change", () => {
        controller.setSettings({ [key]: input.checked });
        this.applyDocumentSettings();
        this.audio.unlock();
      });
    }
    this.elements.pause.addEventListener("click", () => this.togglePause());
    this.elements.abort.addEventListener("click", () => this.confirmAbort());
    this.unsubscribers.push(
      controller.on("change", () => this.updateHUD()),
      controller.on("scene", () => this.updateHUD()),
      controller.on("context", () => this.updateHUD()),
      controller.on("settings", () => this.syncSettings()),
      controller.on("announce", ({ message, assertive }) => this.announce(message, assertive)),
      controller.on("sound", ({ message }) => { this.elements.soundCaption.textContent = message; }),
      controller.on("saved", ({ revision }) => { this.elements.saveStatus.textContent = `Autosaved at revision ${revision}`; }),
      controller.on("pause", ({ paused }) => this.applyPause(paused)),
      controller.on("blood:accepted", (result) => {
        if (result.action.code === 9) this.audio.play("commit");
        else this.audio.play("accept");
      }),
      controller.on("blood:rejected", () => this.audio.play("reject")),
    );
    document.addEventListener("pointerdown", () => this.audio.unlock(), { once: true, capture: true });
    document.addEventListener("keydown", (event) => {
      this.audio.unlock();
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
      if (event.key === "p" || event.key === "P") {
        // Pause is global, including while a mission button has focus. P has
        // no native button activation, so suppressing it here is safe.
        event.preventDefault();
        this.togglePause();
      }
      if (event.key === "m" || event.key === "M") {
        event.preventDefault();
        this.controller.setSettings({ muted: !this.controller.settings.muted });
        this.audio.unlock();
      }
    });
    this.applyDocumentSettings();
    this.updateHUD();
    return this;
  }

  applyDocumentSettings() {
    const settings = this.controller.settings;
    document.body.classList.toggle("reduced-motion", settings.reduced_motion);
    document.body.classList.toggle("no-timer", settings.no_timer);
    document.documentElement.dataset.reducedMotion = String(settings.reduced_motion);
    document.documentElement.dataset.noTimer = String(settings.no_timer);
    for (const [key, input] of Object.entries(this.elements.settings)) input.checked = settings[key];
  }

  syncSettings() {
    this.applyDocumentSettings();
    this.audio.applySettings();
  }

  setScene({ title, kicker = "", objective = "", help = INPUT_HELP.global, focus = true } = {}) {
    this.elements.sceneTitle.textContent = title;
    this.elements.sceneKicker.textContent = kicker;
    this.elements.objective.textContent = objective;
    this.elements.inputHelp.textContent = help;
    this.controller.setSceneContext({ objective, help });
    if (focus) this.focusHeading();
  }

  focusHeading() {
    const heading = this.elements.sceneTitle;
    heading.focus({ preventScroll: true });
  }

  setContent(html = "") {
    this.elements.sceneContent.innerHTML = html;
    return this.elements.sceneContent;
  }

  clearContent() {
    this.elements.sceneContent.replaceChildren();
    return this.elements.sceneContent;
  }

  appendContent(node) {
    this.elements.sceneContent.append(node);
    return node;
  }

  setActions(actions = []) {
    const active = document.activeElement;
    const restoreId = this.elements.actions.contains(active) ? active?.dataset?.actionId : null;
    this.actions.clear();
    this.elements.actions.replaceChildren();
    for (const action of actions) this.addAction(action);
    if (restoreId && this.actions.has(restoreId)) this.actions.get(restoreId).button.focus({ preventScroll: true });
    return this.actions;
  }

  addAction(action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `mission-button${action.primary ? " primary" : ""}${action.danger ? " danger" : ""}`;
    button.textContent = action.label;
    button.dataset.actionId = action.id;
    if (action.bloodAction) button.dataset.bloodAction = action.bloodAction;
    if (action.bloodParameter !== undefined) button.dataset.bloodParameter = String(action.bloodParameter);
    if (action.ariaLabel) button.setAttribute("aria-label", action.ariaLabel);
    if (action.title) button.title = action.title;
    button.disabled = Boolean(action.disabled);
    button.addEventListener("click", (event) => {
      this.audio.unlock();
      if (!button.disabled) action.onSelect?.(event, button);
    });
    this.actions.set(action.id, { definition: action, button });
    this.elements.actions.append(button);
    return button;
  }

  setActionDisabled(id, disabled) {
    const entry = this.actions.get(id);
    if (entry) entry.button.disabled = Boolean(disabled);
  }

  setActionButton(id, { label, disabled } = {}) {
    const entry = this.actions.get(id);
    if (!entry) return;
    if (label !== undefined) entry.button.textContent = label;
    if (disabled !== undefined) entry.button.disabled = Boolean(disabled);
  }

  announce(message, assertive = false) {
    this.lastAnnouncement = message;
    const target = assertive ? this.elements.alert : this.elements.announcer;
    target.textContent = "";
    // A fresh text node reliably retriggers screen-reader announcements.
    globalThis.setTimeout?.(() => { target.textContent = message; }, 20);
  }

  updateHUD() {
    const state = this.controller.state;
    const phase = this.controller.sceneKey === "TitleScene" ? "Title"
      : this.controller.sceneKey === "BriefingScene" ? "Crew briefing"
        : state.phase.replaceAll("_", " ");
    this.elements.phase.textContent = phase;
    this.elements.revision.textContent = `Revision ${state.revision}`;
    this.elements.objective.textContent = this.controller.sceneContext.objective || "Review the current mission state.";
    this.elements.inputHelp.textContent = this.controller.sceneContext.help || INPUT_HELP.global;
    this.elements.feedback.textContent = this.controller.actionFeedback;
    this.elements.feedback.dataset.rejected = String(this.controller.actionFeedback.startsWith("Not accepted"));
    const committed = this.controller.isCommitted;
    for (const [id, , key, unit] of MARGINS) {
      const element = document.querySelector(`#margin-${id}`);
      const value = element.querySelector("dd");
      if (!committed) {
        value.textContent = "Pending commit";
        element.dataset.pending = "true";
      } else {
        const raw = state.resources[key];
        value.textContent = unit === "bp" ? formatBp(raw) : `${formatInteger(raw)} ${unit}`;
        element.dataset.pending = "false";
      }
    }
    const legalAbort = !["TitleScene", "BriefingScene", "DebriefScene"].includes(this.controller.sceneKey)
      && state.phaseCode !== 10 && this.controller.isLegal("mission.abort_objective");
    this.elements.abort.hidden = !legalAbort;
  }

  async confirmAbort() {
    const accepted = await this.confirm({
      title: "Abort the mission objective?",
      body: "Blood will end the mission with its safe-abort policy. This cannot be undone in the current command log.",
      confirmLabel: "Abort objective",
      danger: true,
    });
    if (accepted) this.controller.dispatch("mission.abort_objective");
  }

  togglePause() {
    this.controller.setPaused(!this.controller.paused);
  }

  applyPause(paused) {
    if (!this.game) return;
    // getScenes(true) only returns RUNNING scenes. After pausing, every scene
    // is PAUSED, so using it for both branches would make Resume a no-op.
    for (const scene of this.game.scene.getScenes(false)) {
      if (scene.scene.key === "UIScene") continue;
      if (paused) {
        if (scene.scene.isActive()) scene.scene.pause();
      } else if (scene.scene.isPaused()) {
        scene.scene.resume();
      }
    }
    this.elements.pause.textContent = paused ? "Resume" : "Pause";
    this.elements.pause.setAttribute("aria-pressed", String(paused));
    this.announce(paused ? "Presentation paused. Blood state is unchanged." : "Presentation resumed.", true);
  }

  confirm({ title, body, confirmLabel = "Confirm", danger = false }) {
    return new Promise((resolve) => {
      const dialog = this.elements.dialog;
      this.elements.dialogTitle.textContent = title;
      this.elements.dialogBody.textContent = body;
      this.elements.dialogConfirm.textContent = confirmLabel;
      this.elements.dialogConfirm.classList.toggle("danger", danger);
      const cleanup = (result) => {
        this.elements.dialogConfirm.removeEventListener("click", onConfirm);
        this.elements.dialogCancel.removeEventListener("click", onCancel);
        dialog.removeEventListener("cancel", onCancelEvent);
        if (dialog.open) dialog.close();
        resolve(result);
      };
      const onConfirm = () => cleanup(true);
      const onCancel = () => cleanup(false);
      const onCancelEvent = (event) => { event.preventDefault(); cleanup(false); };
      this.elements.dialogConfirm.addEventListener("click", onConfirm);
      this.elements.dialogCancel.addEventListener("click", onCancel);
      dialog.addEventListener("cancel", onCancelEvent);
      dialog.showModal();
      this.elements.dialogCancel.focus();
    });
  }

  destroy() {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
  }
}