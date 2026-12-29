import {
  BloodV3Adapter, BloodV3Error, MAX_SAVE_BYTES, SAVE_KIND, validateSettings, seedBigInt, parseSaveText,
} from "../runtime/BloodV3Adapter.js";

export const SETTINGS_KEY = "lunar-passage.v3.settings";
export const AUTOSAVE_KEY = "lunar-passage.v3.autosave";
export const DEFAULT_SETTINGS = Object.freeze({
  reduced_motion: false,
  muted: false,
  sfx: true,
  ambient: true,
  no_timer: false,
  test_mode: false,
});

const SCENE_FOR_PHASE = Object.freeze({
  1: "PlanningScene", 2: "LaunchScene", 3: "TransitScene", 4: "TransitScene", 5: "DescentScene",
  6: "EvaScene", 7: "AirlockScene", 8: "ReturnScene", 9: "ReturnScene", 10: "DebriefScene",
});

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

function freshSeed() {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.getRandomValues) {
    const values = new Uint32Array(2);
    cryptoApi.getRandomValues(values);
    return (BigInt(values[0]) << 32n) | BigInt(values[1]);
  }
  const now = BigInt(Date.now());
  return (now << 16n) ^ BigInt(Math.floor(Math.random() * 0xffff));
}

export class GameController extends EventTarget {
  constructor({ exports, seed = 2026n, settings = {}, url = null } = {}) {
    super();
    if (!exports) throw new BloodV3Error("abi_mismatch", "Wasm exports are required");
    this.exports = exports;
    const search = url ? new URL(url, "http://local/").searchParams : null;
    const stored = this.readSettings();
    const reducedDefault = !Object.hasOwn(stored, "reduced_motion")
      && globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    this.settings = Object.freeze({
      ...DEFAULT_SETTINGS,
      ...(reducedDefault ? { reduced_motion: true } : {}),
      ...stored,
      ...validateSettings(settings),
      ...(search?.get("test") === "1" ? { test_mode: true } : {}),
      ...(search?.get("reduced") === "1" ? { reduced_motion: true } : {}),
    });
    this.urlOverrides = Object.freeze({
      test_mode: search?.get("test") === "1",
      reduced_motion: search?.get("reduced") === "1",
    });
    const requestedSeed = search?.get("seed");
    this.initialSeed = requestedSeed !== null && requestedSeed !== undefined ? seedBigInt(requestedSeed) : null;
    this.adapter = new BloodV3Adapter(exports, { seed: this.initialSeed ?? seed, commands: [] });
    this.paused = false;
    this.presentationBusy = 0;
    this.sceneKey = "TitleScene";
    this.sceneContext = Object.freeze({ objective: "Start a mission when ready.", help: "" });
    this.actionFeedback = "No Blood action has been submitted.";
    this.soundCaption = "Audio is standing by. It starts after your first input.";
    this.writeSettings();
  }

  readSettings() {
    const storage = safeStorage();
    if (!storage) return {};
    try {
      const parsed = JSON.parse(storage.getItem(SETTINGS_KEY) ?? "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      return validateSettings(parsed);
    } catch { return {}; }
  }

  writeSettings() {
    const storage = safeStorage();
    if (!storage) return false;
    try { storage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); return true; } catch { return false; }
  }

  setSettings(partial) {
    const next = validateSettings({ ...this.settings, ...partial });
    this.settings = Object.freeze({ ...this.settings, ...next });
    this.writeSettings();
    this.saveNow();
    this.emit("settings", this.settings);
    return this.settings;
  }

  emit(type, detail = {}) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  on(type, listener) {
    const wrapped = (event) => listener(event.detail, event);
    this.addEventListener(type, wrapped);
    return () => this.removeEventListener(type, wrapped);
  }

  get state() { return this.adapter.state; }
  get revision() { return this.adapter.revision; }
  get seed() { return this.adapter.seed; }
  get seedDecimal() { return this.adapter.seedDecimal; }
  get currentSceneKey() { return this.sceneKey; }
  get sceneForState() { return SCENE_FOR_PHASE[this.state.phaseCode] ?? "TitleScene"; }
  get isCommitted() { return this.state.phaseCode !== 1 || this.adapter.actionIds().includes("planning.commit"); }
  get isTestMode() { return this.settings.test_mode; }
  get reduceMotion() { return this.settings.reduced_motion; }
  get noTimer() { return this.settings.no_timer; }

  motionDuration(milliseconds) {
    if (this.settings.reduced_motion) return 0;
    if (this.settings.test_mode) return Math.min(80, Math.max(16, Math.round(milliseconds * 0.08)));
    return milliseconds;
  }

  beginBusy() {
    this.presentationBusy += 1;
    this.emit("busy", { busy: true });
  }

  endBusy() {
    this.presentationBusy = Math.max(0, this.presentationBusy - 1);
    this.emit("busy", { busy: this.presentationBusy > 0 });
  }

  setScene(sceneKey, context = {}) {
    this.sceneKey = sceneKey;
    this.sceneContext = Object.freeze({ ...this.sceneContext, ...context });
    this.emit("scene", { sceneKey, context: this.sceneContext });
  }

  setSceneContext(context) {
    this.sceneContext = Object.freeze({ ...this.sceneContext, ...context });
    this.emit("context", this.sceneContext);
  }

  announce(message, assertive = false) {
    this.emit("announce", { message, assertive });
  }

  setSoundCaption(message) {
    this.soundCaption = message;
    this.emit("sound", { message });
  }

  dispatch(actionOrId, parameter = 0, { commandId = null } = {}) {
    if (this.paused) {
      this.actionFeedback = "Presentation is paused. Resume before submitting a Blood action.";
      this.announce(this.actionFeedback, true);
      this.emit("blood:rejected", { accepted: false, code: "presentation_paused", currentRevision: this.revision });
      return Object.freeze({ accepted: false, code: "presentation_paused", currentRevision: this.revision });
    }
    const result = this.adapter.dispatch(actionOrId, parameter, this.revision, commandId);
    if (result.accepted) {
      this.actionFeedback = `Accepted · ${result.action.label} · revision ${result.revision}.`;
      this.saveNow();
      this.emit("blood:accepted", result);
      this.emit("change", { result, state: this.state });
    } else {
      const failure = result.failureCode ? ` Blood code ${result.failureCode}.` : "";
      this.actionFeedback = `Not accepted · ${result.code.replaceAll("_", " ")}.${failure} State remains at revision ${this.revision}.`;
      this.announce(this.actionFeedback, true);
      this.emit("blood:rejected", result);
      this.emit("change", { result, state: this.state });
    }
    return result;
  }

  preview(actionOrId, parameter = 0) {
    return this.adapter.preview(actionOrId, parameter);
  }

  isLegal(actionOrId, parameter = 0) {
    return this.adapter.isLegal(actionOrId, parameter);
  }

  legalActions() {
    return this.adapter.legalActions();
  }

  history() {
    return this.adapter.history();
  }

  saveNow() {
    const storage = safeStorage();
    if (!storage) return false;
    try {
      const text = this.adapter.exportSaveText(this.settings);
      if (new TextEncoder().encode(text).byteLength > MAX_SAVE_BYTES) return false;
      storage.setItem(AUTOSAVE_KEY, text);
      this.emit("saved", { revision: this.revision });
      return true;
    } catch { return false; }
  }

  hasSave() {
    return Boolean(safeStorage()?.getItem(AUTOSAVE_KEY));
  }

  loadSavedAdapter() {
    const storage = safeStorage();
    const text = storage?.getItem(AUTOSAVE_KEY);
    if (!text) throw new BloodV3Error("save_missing", "No local mission save exists");
    return BloodV3Adapter.fromSave(this.exports, text);
  }

  savedEnvelope() {
    const text = safeStorage()?.getItem(AUTOSAVE_KEY);
    if (!text) return null;
    return BloodV3Adapter.fromSave(this.exports, text).exportSave();
  }

  continueSavedMission() {
    // Construction and Blood replay finish before any current state changes.
    const text = safeStorage()?.getItem(AUTOSAVE_KEY);
    if (!text) throw new BloodV3Error("save_missing", "No local mission save exists");
    const envelope = parseSaveText(text);
    const candidate = BloodV3Adapter.fromSave(this.exports, envelope);
    this.settings = Object.freeze({
      ...this.settings,
      ...envelope.settings,
      ...(this.urlOverrides.test_mode ? { test_mode: true } : {}),
      ...(this.urlOverrides.reduced_motion ? { reduced_motion: true } : {}),
    });
    this.writeSettings();
    this.adoptAdapter(candidate);
    return this.sceneForState;
  }

  adoptAdapter(candidate) {
    if (!(candidate instanceof BloodV3Adapter)) throw new BloodV3Error("invalid_save", "Invalid restored adapter");
    this.adapter = candidate;
    this.actionFeedback = `Mission restored at revision ${candidate.revision}. Blood replay verified.`;
    this.saveNow();
    this.emit("change", { result: null, state: this.state, restored: true });
  }

  newMission(seed = this.initialSeed ?? freshSeed()) {
    const candidate = new BloodV3Adapter(this.exports, { seed, commands: [] });
    this.adapter = candidate;
    this.actionFeedback = "New mission initialized. No actions committed.";
    this.saveNow();
    this.emit("change", { result: null, state: this.state, newMission: true });
    return candidate;
  }

  restartSameSeed() {
    return this.newMission(this.seed);
  }

  newSeed() {
    return this.newMission(freshSeed());
  }

  exportText() {
    return this.adapter.exportSaveText(this.settings);
  }

  validateImportText(text) {
    return BloodV3Adapter.fromSave(this.exports, text);
  }

  importText(text, { apply = true } = {}) {
    // Parsing, bounds checks, and full Blood replay all happen first. An invalid
    // import cannot replace or partially mutate the active mission.
    const envelope = parseSaveText(text);
    const candidate = this.validateImportText(text);
    if (apply) {
      this.settings = Object.freeze({
        ...this.settings,
        ...envelope.settings,
        ...(this.urlOverrides.test_mode ? { test_mode: true } : {}),
        ...(this.urlOverrides.reduced_motion ? { reduced_motion: true } : {}),
      });
      this.writeSettings();
      this.adoptAdapter(candidate);
    }
    return { ok: true, adapter: candidate };
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    this.emit("pause", { paused: this.paused });
  }

  snapshot() {
    return Object.freeze({
      scene: this.sceneKey,
      sceneForState: this.sceneForState,
      phase: this.state.phase,
      phaseCode: this.state.phaseCode,
      revision: this.revision,
      seed: this.seedDecimal,
      digest: this.state.stateDigest,
      legalActions: this.adapter.legalActionCodes(),
      commandCount: this.adapter.actionCount,
      busy: this.presentationBusy > 0,
      paused: this.paused,
      settings: this.settings,
      actionFeedback: this.actionFeedback,
      saveKind: SAVE_KIND,
    });
  }
}

export { freshSeed };