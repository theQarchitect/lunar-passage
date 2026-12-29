import Phaser from "phaser";
import { NOIR, PAPER_CSS, RED_CSS } from "../../game/art.js";
import { outcomeCopy } from "../../game/content.js";
import { ArcadeUI, arcadeButton } from "../ArcadeUI.js";
import { ARCADE_SCENES } from "../constants.js";
import { createMenu } from "../menu.js";
import { bakeReturnTextures, rngf } from "../return/art.js";
import * as PH from "../return/physics.js";

// route.js is owned by the shell worker. Resolve it at build time if present so
// this file builds either way; otherwise fall back to the controller's mapping.
const ROUTE_MODULES = import.meta.glob("../route.js", { eager: true });

const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const FIX = 1 / 60;
const RECOVERY_SECONDS = 14.2;
const MOON_COLOR = 0xaaa59a;

const STAGES = [
  { name: "LUNAR ASCENT", action: "return.departure.commit", hint: "W/S THROTTLE · SPACE FULL BURN · A/D PITCH · FOLLOW RED TICK",
    brief: "Burn up from the stippled surface. Roll over with A/D to follow the red gravity-turn tick until altitude and horizontal speed bars fill." },
  { name: "RENDEZVOUS + DOCKING", action: "return.ascent_rendezvous.commit", hint: "A/D ROTATE · W/S FORE-AFT · Z/C STRAFE · SPACE/E DAMP",
    brief: "Match the orbiter. Point the nose at the port, kill your drift, close inside the speed and alignment limits." },
  { name: "TRANS-EARTH INJECTION", action: "return.tei.commit", hint: "HOLD SPACE/E TO BURN · WATCH THE RED PREDICTION TOWARD EARTH",
    brief: "Hold the burn at the right point of the orbit so the predicted arc escapes the Moon and points at Earth." },
  { name: "EARTH ENTRY", action: "return.entry.commit", hint: "A/D STEER · W/S LIFT · STAY IN THE CORRIDOR · G BELOW LINE",
    brief: "Thread the glowing corridor. Lift (W) trims G-load but lengthens heat soak. Plasma blackout hides the cues." },
  { name: "RECOVERY", action: "return.recover", hint: "A/D DRIFT UNDER CANOPY · RIDE IT DOWN",
    brief: "Drogues, mains, splashdown. Drift toward the recovery vessel." },
];

function hash(n) {
  let x = Math.imul(n | 0, 0x9E3779B1) ^ 0x85EBCA6B;
  x = Math.imul(x ^ (x >>> 15), 0x2C1B3C6D);
  x ^= x >>> 12;
  return ((x >>> 0) % 100000) / 100000;
}

export class ArcadeReturnScene extends Phaser.Scene {
  constructor() { super("ArcadeReturnScene"); }

  /* ------------------------------------------------------------------ */
  create() {
    this.controller = this.registry.get("controller");
    this.audio = this.registry.get("audio");
    this.ready = false;
    const state = this.controller.state;
    if (state.phaseCode < 8 || state.phaseCode > 9) {
      this.routeNow();
      return;
    }
    this.controller.setScene?.(this.scene.key, { objective: "Fly the return to Earth.", help: STAGES[0].hint });
    this.controller.setArcadeStage?.("return", { stage: "return" });
    this.audio?.setAmbience?.("return");
    this.cameras.main.setBackgroundColor(NOIR.field);
    bakeReturnTextures(this);

    this.committing = false;
    this.pending = null;
    this.failT = 0;
    this.auto = false;
    this.assist = false;
    this.autoWaiters = [];
    this.acc = 0;
    this.parts = [];
    this.trail = [];
    this.touchHeld = {};
    this.hudClock = 0;
    this.bannerT = 0;
    this.titleT = 0;
    this.frame = 0;

    this.buildLayers();
    this.ui = new ArcadeUI(this, this.controller, { title: "Earth return", hint: STAGES[0].hint });
    this.buildKeys();
    this.buildTouch();
    this.buildTexts();
    this.layout();
    this.scale.on("resize", this.layout, this);
    this.events.once("shutdown", () => this.teardown());
    window.__LP_ARCADE_SCENE__ = this;

    const last = state.latestOutcomeCode;
    this.ready = true;
    this.beginStage(state.returnStep);
    if (last > 0) this.showBanner(`LAST OUTCOME · ${outcomeCopy(last)}`);
    this.refreshAccessible();
  }

  teardown() {
    this.scale.off("resize", this.layout, this);
    if (window.__LP_ARCADE_SCENE__ === this) window.__LP_ARCADE_SCENE__ = null;
    this.ready = false;
  }

  /* ---------------- scene construction ---------------- */
  buildLayers() {
    this.stars = [["rtn_star_a", 0.012], ["rtn_star_b", 0.03], ["rtn_star_c", 0.07]].map(([key, k], i) => {
      const t = this.add.tileSprite(0, 0, 10, 10, key).setOrigin(0, 0).setDepth(-10 + i);
      t.par = k;
      return t;
    });
    this.moonImg = this.add.image(0, 0, "rtn_moon").setDepth(1).setTint(MOON_COLOR);
    this.earthImg = this.add.image(0, 0, "rtn_earth").setDepth(1);
    this.terrain = this.add.tileSprite(0, 0, 10, 200, "rtn_terrain").setOrigin(0, 0).setDepth(2);
    this.pad = this.add.image(0, 0, "rtn_pad").setOrigin(0.5, 84 / 90).setDepth(3);
    this.ascentShip = this.add.image(0, 0, "rtn_ascent").setDepth(4);
    this.orbiter = this.add.image(0, 0, "rtn_orbiter").setOrigin(0, 0.5).setDepth(3);
    this.rcsShip = this.add.image(0, 0, "rtn_rcs").setOrigin(70 / 72, 0.5).setDepth(4);
    this.capsule = this.add.image(0, 0, "rtn_capsule").setDepth(4);
    this.chute = this.add.image(0, 0, "rtn_chute").setOrigin(0.5, 1).setDepth(3);
    this.sea = this.add.tileSprite(0, 0, 10, 170, "rtn_sea").setOrigin(0, 0).setDepth(2);
    this.vessel = this.add.image(0, 0, "rtn_vessel").setOrigin(0.5, 1).setDepth(3);
    this.bg = this.add.graphics().setDepth(0);
    this.gfx = this.add.graphics().setDepth(5);
    this.pg = this.add.graphics().setDepth(6);
    this.hud = this.add.graphics().setDepth(1500);
    this.shade = this.add.graphics().setDepth(1400);
  }

  buildKeys() {
    const kb = this.input.keyboard;
    this.keys = kb.addKeys("W,A,S,D,E,Z,C,SPACE,UP,DOWN,LEFT,RIGHT");
    kb.on("keydown-X", () => this.openAbortPrompt());
    kb.on("keydown-H", () => this.toggleAssist());
    kb.on("keydown-ESC", () => this.controller.setPaused(!this.controller.paused));
  }

  buildTouch() {
    this.pads = [];
    const touchy = this.sys.game.device.input.touch || new URLSearchParams(globalThis.location?.search ?? "").get("touch") === "1";
    if (!touchy) return;
    this.input.addPointer(2);
    const defs = [["◀", "left", "L"], ["▶", "right", "R"], ["▲", "up", "U"], ["▼", "down", "D"], ["ACT", "act", "A"], ["◁", "sl", "SL"], ["▷", "sr", "SR"]];
    for (const [label, key, slot] of defs) {
      const size = key === "act" ? 76 : 58;
      const c = this.add.container(0, 0).setDepth(2100);
      const g = this.add.graphics();
      g.fillStyle(NOIR.black, 0.55).fillCircle(0, 0, size / 2);
      g.lineStyle(1, NOIR.paper, 0.8).strokeCircle(0, 0, size / 2);
      const t = this.add.text(0, 0, label, { fontFamily: MONO, fontSize: key === "act" ? "16px" : "20px", color: PAPER_CSS }).setOrigin(0.5);
      c.add([g, t]);
      c.setSize(size, size);
      c.setInteractive({ useHandCursor: false });
      const on = () => { this.touchHeld[key] = true; };
      const off = () => { this.touchHeld[key] = false; };
      c.on("pointerdown", on); c.on("pointerup", off); c.on("pointerout", off); c.on("pointerupoutside", off);
      c.slot = slot; c.padKey = key;
      this.pads.push(c);
    }
  }

  buildTexts() {
    const style = (size, color, extra = {}) => ({ fontFamily: MONO, fontSize: `${size}px`, color, ...extra });
    this.titleText = this.add.text(0, 0, "", style(16, RED_CSS, { align: "center" })).setOrigin(0.5, 0).setDepth(1600);
    this.subText = this.add.text(0, 0, "", style(11, PAPER_CSS, { align: "center", wordWrap: { width: 560 } })).setOrigin(0.5, 0).setDepth(1600);
    this.readout = this.add.text(18, 104, "", style(11, PAPER_CSS, { lineSpacing: 3 })).setDepth(1600);
    this.ledger = this.add.text(0, 0, "", style(11, PAPER_CSS)).setDepth(1600);
    this.abortText = this.add.text(0, 0, "", style(11, RED_CSS)).setOrigin(1, 0).setDepth(1600);
    this.bannerText = this.add.text(0, 0, "", style(12, PAPER_CSS, { align: "center", wordWrap: { width: 640 } })).setOrigin(0.5, 1).setDepth(1610).setAlpha(0);
    this.pauseText = this.add.text(0, 0, "PAUSED · ESC TO RESUME", style(20, PAPER_CSS)).setOrigin(0.5).setDepth(1700).setVisible(false);
    this.overText = this.add.text(0, 0, "", style(16, RED_CSS, { align: "center" })).setOrigin(0.5).setDepth(1650).setVisible(false);
    this.labels = [];
    this.retryMenu = null;
  }

  lab(i, text, x, y, color = PAPER_CSS, originX = 0) {
    let t = this.labels[i];
    if (!t) { t = this.add.text(0, 0, "", { fontFamily: MONO, fontSize: "10px", color }).setDepth(1550); this.labels[i] = t; }
    t.setText(text).setPosition(x, y).setColor(color).setOrigin(originX, 0).setVisible(true);
    return t;
  }

  hideLabels(from) { for (let i = from; i < this.labels.length; i++) this.labels[i]?.setVisible(false); }

  layout() {
    if (!this.stars) return;
    const W = this.scale.width, H = this.scale.height;
    this.stars.forEach((s) => s.setSize(W, H));
    this.terrain.setSize(W, 200);
    this.sea.setSize(W, 170);
    this.titleText.setPosition(W / 2, 100);
    this.subText.setPosition(W / 2, 122).setWordWrapWidth(Math.min(600, W - 40));
    this.ledger.setPosition(W >= 760 ? 170 : 14, W >= 760 ? H - 20 : H - 56);
    this.abortText.setPosition(W - 14, H - 20);
    this.bannerText.setPosition(W / 2, H - 56).setWordWrapWidth(Math.min(720, W - 40));
    this.pauseText.setPosition(W / 2, H / 2);
    this.overText.setPosition(W / 2, H * 0.42);
    const by = H - 92;
    for (const p of this.pads ?? []) {
      const map = { L: [54, by], R: [180, by], U: [117, by - 62], D: [117, by + 4], A: [W - 70, by - 16], SL: [W - 70, by - 100], SR: [W - 150, by - 100] };
      const [x, y] = map[p.slot];
      p.setPosition(x, y);
    }
  }

  /* ---------------- helpers ---------------- */
  get S() { return this.controller.state; }
  get noTimer() { return Boolean(this.controller.settings.no_timer); }
  get reduced() { return Boolean(this.controller.settings.reduced_motion); }
  get testAllowed() { return Boolean(globalThis.__LP_TEST_ASSIST__) || Boolean(this.controller.settings.test_mode); }
  audioPlay(name) { try { this.audio?.play?.(name); } catch { /* audio is optional */ } }
  checkpointMs(ms) { return this.controller.checkpointDuration ? this.controller.checkpointDuration(ms) : ms; }

  routeNow() {
    try {
      const mod = Object.values(ROUTE_MODULES)[0];
      if (mod?.routeByPhase) { mod.routeByPhase(this); return; }
    } catch (error) { console.error(error); }
    const target = this.controller.sceneForState ?? ARCADE_SCENES[this.controller.state.phaseCode];
    if (target && target !== this.scene.key) this.scene.start(target);
  }

  showBanner(text, ms = 5600) {
    this.bannerText.setText(`▌ ${text}`).setAlpha(1);
    this.bannerT = ms / 1000;
  }

  feedback(msg, danger = false) { this.ui?.setFeedback(msg, danger); this.controller.announce?.(msg, danger); }

  emit(x, y, vx, vy, life, color = 0xf0eadc, size = 2) {
    if (this.parts.length > 320) this.parts.shift();
    this.parts.push({ x, y, vx, vy, life, max: life, color, size });
  }

  /* ---------------- stage lifecycle ---------------- */
  beginStage(step) {
    const stage = PH.clamp(Math.round(step), 0, 4);
    this.stage = stage;
    this.failT = 0;
    this.pending = null;
    this.committing = false;
    this.overText.setVisible(false);
    this.clearRetryButtons();
    this.parts.length = 0;
    this.trail.length = 0;
    this.arc = null;
    this.acc = 0;
    this.assist = false;
    this.quality = null;
    this.tAfterFinish = 0;
    this.finished = false;
    const W = this.scale.width, H = this.scale.height;
    this.A = this.R = this.T = this.E = this.F = null;
    if (stage === 0) this.A = PH.ascentInit();
    if (stage === 1) this.R = PH.rdvInit();
    if (stage === 2) this.T = PH.teiOrbitState(PH.teiInit(), 0.5);
    if (stage === 3) this.E = PH.entryInit();
    if (stage === 4) this.F = { t: 0, x: 0, vx: 0, splash: false, status: "run" };
    void W; void H;
    const info = STAGES[stage];
    this.titleText.setText(`STAGE ${stage + 1}/5 · ${info.name}`).setAlpha(1);
    this.subText.setText(info.brief).setAlpha(1);
    this.titleT = 6.5;
    this.ui?.setHint(info.hint);
    this.controller.setArcadeStage?.("return", { stage: "return", checkpoint: stage });
    this.moonImg.setVisible(stage === 2 || stage === 1 || stage === 0);
    this.earthImg.setVisible(stage <= 2);
    this.terrain.setVisible(stage === 0);
    this.pad.setVisible(stage === 0);
    this.ascentShip.setVisible(stage === 0);
    this.orbiter.setVisible(stage === 1);
    this.rcsShip.setVisible(stage === 1);
    this.capsule.setVisible(stage >= 3);
    this.chute.setVisible(false);
    this.sea.setVisible(stage === 4);
    this.vessel.setVisible(stage === 4);
    for (const p of this.pads ?? []) {
      const k = p.padKey;
      p.setVisible(!(stage !== 1 && (k === "sl" || k === "sr")) && !(stage === 2 && ["left", "right", "up", "down"].includes(k)) && !(stage === 4 && ["up", "down"].includes(k)));
    }
    this.refreshAccessible();
    this.audioPlay("stage");
    this.announceStage();
  }

  announceStage() {
    this.controller.announce?.(`Stage ${this.stage + 1} of 5: ${STAGES[this.stage].name}. ${STAGES[this.stage].brief}`);
  }

  refreshAccessible() {
    if (!this.ui) return;
    const legal = this.controller.isLegal("mission.abort_objective");
    const acts = [];
    if (this.noTimer || this.reduced || this.testAllowed) {
      acts.push({ id: "assist", label: this.assist ? "Stop assisted flight" : "Fly this stage with assist (quality capped at 80)", run: () => this.toggleAssist() });
    }
    if (this.pending && !this.committing) acts.push({ id: "retry", label: "Retry the Blood commit", run: () => this.retryCommit() });
    acts.push({ id: "abort", label: "Safe abort objective (X menu)", disabled: !legal, run: () => this.tryAbort() });
    this.ui.setAccessibleActions(acts);
  }

  toggleAssist() {
    if (!(this.noTimer || this.reduced || this.testAllowed) || this.committing || this.finished) return;
    this.assist = !this.assist;
    this.feedback(this.assist ? "ASSISTED FLIGHT ON · QUALITY CAPPED AT 80" : "ASSISTED FLIGHT OFF");
    if (this.assist && this.stage === 2 && !this.teiScript) this.teiScript = this.makeTeiScript();
    this.refreshAccessible();
  }

  makeTeiScript() {
    const start = { ...this.T };
    const plan = PH.teiPlan(start);
    return plan ? { ...plan, t0: this.T.t } : null;
  }

  /* ---------------- test hooks ---------------- */
  getStageInfo() {
    return { stage: this.stage ?? 0, progress0to1: this.progress(), name: STAGES[this.stage ?? 0].name, returnStep: this.S.returnStep, phaseCode: this.S.phaseCode, committing: Boolean(this.committing), assisted: Boolean(this.assist || this.auto) };
  }

  progress() {
    if (this.finished || this.committing) return 1;
    switch (this.stage) {
      case 0: return PH.clamp(0.5 * (this.A.alt / PH.ASC.goalAlt + this.A.vx / PH.ASC.goalVx), 0, 1);
      case 1: return PH.clamp(1 - Math.hypot(this.R.x, this.R.y) / 320, 0, 1);
      case 2: return this.T.status === "exit" ? 1 : PH.clamp(Math.hypot(this.T.x, this.T.y) / PH.TEI.exitR, 0, 0.95);
      case 3: return this.E.p;
      default: return PH.clamp(this.F.t / RECOVERY_SECONDS, 0, 1);
    }
  }

  testAutoplay() {
    if (!this.testAllowed || !this.ready) return Promise.resolve({ ok: false, reason: "test_assist_unavailable" });
    if (this.S.phaseCode >= 10 || (this.committing && this.stage === 4)) return Promise.resolve({ ok: true, accepted: true, stage: this.stage, phaseCode: this.S.phaseCode, alreadyDone: true });
    this.auto = true;
    if (this.stage === 2 && !this.teiScript) this.teiScript = this.makeTeiScript();
    return new Promise((resolve) => { this.autoWaiters.push(resolve); });
  }

  settleAuto(result) {
    const waiters = this.autoWaiters.splice(0);
    this.auto = false;
    for (const w of waiters) w(result);
  }

  /* ---------------- commit / Blood ---------------- */
  finishStage(quality) {
    if (this.finished || this.committing) return;
    this.finished = true;
    let q = PH.clamp(Math.round(quality));
    if (this.assist) q = Math.min(80, q);
    this.quality = q;
    const info = STAGES[this.stage];
    this.showBanner(`${info.name} COMPLETE${this.stage < 4 && this.stage !== 0 ? ` · QUALITY ${q}` : ""}`, 3000);
    this.audioPlay("accept");
    this.time.delayedCall(this.checkpointMs(this.stage === 4 ? 900 : 700), () => this.commit(info.action, q));
  }

  commit(actionId, quality) {
    if (this.committing) return;
    this.pending = { actionId, quality };
    this.attempt();
  }

  attempt() {
    const { actionId, quality } = this.pending;
    const stageAtCommit = this.stage;
    const action = this.controller.adapter.resolveAction(actionId);
    const param = action?.parameter === "quality" ? PH.clamp(Math.round(quality)) : 0;
    this.committing = true;
    const result = this.controller.dispatch(actionId, param);
    if (!result.accepted) {
      this.committing = false;
      this.finished = true;
      this.feedback(`Blood did not accept ${actionId} (${result.code ?? "rejected"}). Choose Retry commit and press ENTER.`, true);
      this.audioPlay("reject");
      this.showRetryButtons();
      this.refreshAccessible();
      this.settleAuto({ ok: false, accepted: false, stage: stageAtCommit, code: result.code, quality: param });
      return;
    }
    this.pending = null;
    this.clearRetryButtons();
    const s = this.S;
    this.audioPlay(actionId === "return.recover" ? "success" : "commit");
    this.ui?.update();
    this.showBanner(`EVENT · ${outcomeCopy(s.latestOutcomeCode)}`, 6000);
    this.feedback(`Accepted · ${action?.label ?? actionId}${param ? ` · quality ${param}` : ""}`);
    if (!this.reduced) this.cameras.main.shake(this.controller.motionDuration?.(120) ?? 120, 0.003);
    this.settleAuto({ ok: true, accepted: true, stage: stageAtCommit, quality: param, phaseCode: s.phaseCode, returnStep: s.returnStep });
    const wait = this.checkpointMs(actionId === "return.recover" ? 2400 : 1300);
    this.time.delayedCall(wait, () => {
      if (!this.ready) return;
      this.committing = false;
      const next = this.controller.state;
      this.routeNow();
      if (this.scene.isActive(this.scene.key) && this.ready && next.phaseCode >= 8 && next.phaseCode <= 9) this.beginStage(next.returnStep);
    });
  }

  retryCommit() {
    if (!this.ready || !this.pending || this.committing) return;
    this.clearRetryButtons();
    this.attempt();
  }

  retryItems() {
    const items = [
      { id: "retry", label: "RETRY COMMIT", ariaLabel: "Retry the Blood commit", keys: ["r"], onSelect: () => this.retryCommit() },
      { id: "replay", label: "REPLAY STAGE", onSelect: () => { this.clearRetryButtons(); this.beginStage(this.S.returnStep); } },
    ];
    if (this.controller.isLegal("mission.abort_objective")) items.push({ id: "abort", label: "SAFE ABORT", ariaLabel: "Safe abort objective", onSelect: () => { this.clearRetryButtons(); this.tryAbort(); } });
    return items;
  }
  showRetryButtons() {
    this.clearRetryButtons();
    const W = this.scale.width, H = this.scale.height;
    const items = this.retryItems();
    this.retryMenu = createMenu(this, { items, x: W / 2, y: H * 0.55, layout: "horizontal", width: Math.min(W - 24, 230 * items.length), depth: 2100 });
  }
  clearRetryButtons() {
    this.retryMenu?.destroy();
    this.retryMenu = null;
  }
  // Abort confirmation: arrows navigate it, the flight sim is frozen while it is open.
  openAbortPrompt() {
    if (!this.ready || this.committing || this.promptOpen || this.retryMenu || this.controller.paused) return;
    this.promptOpen = true;
    const W = this.scale.width, H = this.scale.height;
    const close = () => { this.abortMenu?.destroy(); this.abortMenu = null; this.promptOpen = false; this.refreshAccessible(); };
    this.abortMenu = createMenu(this, {
      title: "SAFE ABORT · FLIGHT HELD", panel: true, layout: "vertical", x: W / 2, y: H * 0.4, width: 300, depth: 2300,
      items: [
        { id: "abort", label: "SAFE ABORT OBJECTIVE", detail: "Blood decides the outcome", disabled: !this.controller.isLegal("mission.abort_objective"), onBlocked: () => this.feedback("SAFE ABORT IS NOT LEGAL IN THE CURRENT BLOOD STATE", true), keys: ["x"], onSelect: () => { close(); this.tryAbort(); } },
        { id: "continue", label: "KEEP FLYING", onSelect: close },
      ],
    });
  }
  tryAbort() {
    if (!this.ready || this.committing) return;
    if (!this.controller.isLegal("mission.abort_objective")) { this.feedback("SAFE ABORT IS NOT LEGAL IN THE CURRENT BLOOD STATE", true); return; }
    this.committing = true;
    const result = this.controller.dispatch("mission.abort_objective", 0);
    if (!result.accepted) { this.committing = false; this.feedback(`Abort not accepted (${result.code ?? "rejected"}).`, true); return; }
    this.showBanner(`EVENT · ${outcomeCopy(this.S.latestOutcomeCode)}`, 6000);
    this.audioPlay("warning");
    this.time.delayedCall(this.checkpointMs(1200), () => { if (!this.ready) return; this.committing = false; this.routeNow(); if (this.scene.isActive(this.scene.key)) this.beginStage(this.S.returnStep); });
  }

  failStage(message) {
    this.failT = 2.2;
    this.overText.setText(`${message}\nRESETTING STAGE · BLOOD UNCHANGED`).setVisible(true);
    this.audioPlay("warning");
    this.feedback(message, true);
  }

  /* ---------------- input ---------------- */
  read() {
    const k = this.keys, T = this.touchHeld;
    const left = k.A.isDown || k.LEFT.isDown || T.left;
    const right = k.D.isDown || k.RIGHT.isDown || T.right;
    const up = k.W.isDown || k.UP.isDown || T.up;
    const down = k.S.isDown || k.DOWN.isDown || T.down;
    const act = k.SPACE.isDown || k.E.isDown || T.act;
    return { x: (right ? 1 : 0) - (left ? 1 : 0), y: (up ? 1 : 0) - (down ? 1 : 0), act: Boolean(act), side: (k.C.isDown || T.sr ? 1 : 0) - (k.Z.isDown || T.sl ? 1 : 0) };
  }

  /* ---------------- main loop ---------------- */
  update(_time, delta) {
    if (!this.ready) return;
    this.frame++;
    const real = Math.min(50, delta) / 1000;
    const paused = Boolean(this.controller.paused);
    this.pauseText.setVisible(paused);
    const s = this.S;
    if (s.phaseCode < 8 || s.phaseCode > 9) { if (!this.committing) { this.ready = false; this.routeNow(); } return; }
    if (!this.committing && !this.finished && !this.failT && s.returnStep !== this.stage) this.beginStage(s.returnStep);
    if (!paused && !this.promptOpen) {
      if (this.bannerT > 0) { this.bannerT -= real; if (this.bannerT <= 0) this.bannerText.setAlpha(0); else if (this.bannerT < 0.8 && !this.reduced) this.bannerText.setAlpha(this.bannerT / 0.8); }
      if (this.titleT > 0) { this.titleT -= real; const a = this.titleT > 1.5 ? 1 : Math.max(0, this.titleT / 1.5); this.titleText.setAlpha(a); this.subText.setAlpha(a); }
      if (this.failT > 0) { this.failT -= real; if (this.failT <= 0) this.beginStage(this.stage); }
      else if (!this.finished && !this.committing) {
        const speed = this.auto ? (this.stage === 4 ? 6 : 4) : 1;
        this.acc += real * speed;
        let guard = 0;
        while (this.acc >= FIX && guard++ < 40) { this.acc -= FIX; this.stepSim(FIX); if (this.finished || this.failT) { this.acc = 0; break; } }
      } else if (this.finished && this.stage === 2 && this.arc && !this.committing) this.advanceArc(real);
      this.updateParts(real);
    }
    this.renderAll(real);
    this.hudClock += real;
    if (this.hudClock > 0.25) { this.hudClock = 0; this.ui?.update(); this.updateLedger(); this.updateAbortHint(); }
  }

  stepSim(dt) {
    const inp = this.read();
    const driver = this.assist || this.auto;
    switch (this.stage) {
      case 0: return this.simAscent(dt, inp, driver);
      case 1: return this.simRdv(dt, inp, driver);
      case 2: return this.simTei(dt, inp, driver);
      case 3: return this.simEntry(dt, inp, driver);
      default: return this.simRecovery(dt, inp, driver);
    }
  }

  simAscent(dt, inp, driver) {
    const A = this.A;
    const cmd = driver ? PH.ascentAutopilot(A) : { full: inp.act, throttleDelta: inp.y, pitchCmd: inp.x };
    PH.ascentStep(A, cmd, dt, { infinite: this.noTimer || driver && this.auto, slow: this.noTimer ? 0.7 : 1 });
    if (A.status === "orbit") this.finishStage(PH.ascentQuality(A));
    else if (A.status === "crash") this.failStage("LANDER LOST · IMPACT");
    else if (A.status === "fuel") this.failStage("PROPELLANT DEPLETED BEFORE ORBIT");
  }

  simRdv(dt, inp, driver) {
    const R = this.R;
    const cmd = driver ? PH.rdvAutopilot(R) : { fwd: inp.y, side: inp.side, rot: inp.x, damp: inp.act };
    const before = R.collisions;
    PH.rdvStep(R, cmd, dt, { tol: this.noTimer ? 1.5 : 1, infinite: this.noTimer || this.auto });
    if (R.collisions > before) { this.feedback("CONTACT OUTSIDE LIMITS · BACK OFF AND RE-ALIGN", true); this.audioPlay("warning"); }
    if (R.status === "docked") this.finishStage(R.quality);
    else if (R.status === "fuel") this.failStage("RCS PROPELLANT DEPLETED");
  }

  simTei(dt, inp, driver) {
    const T = this.T;
    let burn = inp.act || inp.y > 0;
    if (driver) {
      if (!this.teiScript) this.teiScript = this.makeTeiScript();
      const sc = this.teiScript;
      const rel = T.t - (sc?.t0 ?? 0);
      burn = Boolean(sc) && rel >= sc.delay && rel < sc.delay + sc.dur;
    }
    if (this.noTimer && T.fuel < 0.5) T.fuel = 0.5;
    for (let i = 0; i < 2 && T.status === "run"; i++) PH.teiStep(T, burn, FIX / 2);
    if (this.frame % 2 === 0) { this.trail.push([T.x, T.y]); if (this.trail.length > 320) this.trail.shift(); }
    if (T.status === "exit") {
      this.finished = true;
      this.arc = { t: 0, q: T.quality, err: T.errDeg };
      this.quality = T.quality;
      this.audioPlay("accept");
    } else if (T.status === "crash") this.failStage("TRAJECTORY INTERSECTS THE LUNAR SURFACE");
    else if (T.status === "bound") this.failStage("INSUFFICIENT DELTA-V · STILL BOUND TO THE MOON");
  }

  advanceArc(real) {
    const a = this.arc;
    a.t += real * (this.auto ? 6 : 1) / 2.2;
    if (this.reduced) a.t = 1;
    if (a.t >= 1 && !a.done) {
      a.done = true;
      this.finished = false;
      let q = a.q;
      this.finished = true;
      this.finishStageFromArc(q);
    }
  }

  finishStageFromArc(q) {
    this.finished = false;
    this.finishStage(q);
  }

  simEntry(dt, inp, driver) {
    const E = this.E;
    const cmd = driver ? PH.entryAutopilot(E) : { x: inp.x, lift: inp.y };
    PH.entryStep(E, cmd, dt, { tol: this.noTimer ? 1.5 : 1, wind: this.noTimer ? 0.5 : 1, heatK: this.noTimer ? 0.7 : 1 });
    if (!this.reduced && E.g > PH.ENT.gLimit && this.frame % 20 === 0) this.cameras.main.shake(90, 0.0025);
    if (E.status === "done") this.finishStage(E.quality);
  }

  simRecovery(dt, inp, driver) {
    const F = this.F;
    F.t += dt;
    const steer = driver ? Phaser.Math.Clamp((0.6 - F.x) * 2, -1, 1) : inp.x;
    F.vx += (steer * 40 - F.vx * 1.4) * dt;
    F.x = PH.clamp(F.x + F.vx * dt * 0.004, -0.6, 0.9);
    if (this.noTimer && (inp.act || this.keys.SPACE.isDown) && F.t > 3 && F.t < RECOVERY_SECONDS - 3) F.t += dt * 3;
    if (!F.splash && F.t >= 11.4) { F.splash = true; this.audioPlay("touchdown"); this.splash(); }
    if (F.t >= RECOVERY_SECONDS) this.finishStage(100);
  }

  /* ---------------- particles ---------------- */
  updateParts(dt) {
    const g = this.pg;
    g.clear();
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      g.fillStyle(p.color, Math.min(1, (p.life / p.max) * 1.3));
      g.fillRect(p.x, p.y, p.size, p.size);
    }
  }

  splash() {
    const { width: W, height: H } = this.scale;
    const x = W * (0.5 + this.F.x * 0.3), y = H * 0.74;
    const n = this.reduced ? 18 : 70;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
      const v = 60 + Math.random() * 160;
      this.emit(x + (Math.random() - 0.5) * 30, y, Math.cos(a) * v, Math.sin(a) * v, 0.8 + Math.random() * 0.7, Math.random() < 0.2 ? NOIR.red : NOIR.paper, 2);
    }
  }

  /* ---------------- rendering ---------------- */
  renderAll(real) {
    const g = this.gfx, hud = this.hud, shade = this.shade;
    g.clear(); hud.clear(); shade.clear();
    const W = this.scale.width, H = this.scale.height;
    // ledger strip rule + thin red accent
    hud.fillStyle(NOIR.black, 0.9).fillRect(0, H - 26, W, 26);
    hud.lineStyle(1, NOIR.red, 0.8).lineBetween(0, H - 26, W, H - 26);
    hud.lineStyle(1, NOIR.rule, 0.5).lineBetween(0, 100 - 6, 0, 100 - 6);
    const par = this.parallaxVel();
    const drift = this.reduced ? 0 : 1;
    this.stars.forEach((s, i) => {
      s.setAlpha(this.stage === 4 ? 0.25 : 0.55 + i * 0.15);
      s.tilePositionX += par.x * s.par * drift * real * 60;
      s.tilePositionY += par.y * s.par * drift * real * 60;
    });
    this.labelCount = 0;
    switch (this.stage) {
      case 0: this.renderAscent(g, hud, W, H); break;
      case 1: this.renderRdv(g, hud, W, H); break;
      case 2: this.renderTei(g, hud, W, H); break;
      case 3: this.renderEntry(g, hud, shade, W, H); break;
      default: this.renderRecovery(g, hud, W, H);
    }
    this.hideLabels(this.labelCount);
    if (this.failT > 0) shade.fillStyle(NOIR.black, 0.45).fillRect(0, 0, W, H);
  }

  nextLab(text, x, y, color, originX) { return this.lab(this.labelCount++, text, x, y, color, originX); }

  bar(hud, x, y, w, h, frac, label, { limit = null, danger = false, vertical = false } = {}) {
    hud.fillStyle(NOIR.raised, 0.9);
    hud.lineStyle(1, NOIR.rule, 0.9);
    const f = PH.clamp(frac, 0, 1);
    if (vertical) {
      hud.fillRect(x, y, w, h).strokeRect(x, y, w, h);
      hud.fillStyle(danger ? NOIR.red : NOIR.paper, 0.85).fillRect(x + 1, y + h - h * f, w - 2, h * f);
      if (limit !== null) hud.lineStyle(1, NOIR.red, 1).lineBetween(x - 5, y + h - h * limit, x + w + 5, y + h - h * limit);
      this.nextLab(label, x + w / 2, y + h + 4, danger ? RED_CSS : PAPER_CSS, 0.5);
    } else {
      hud.fillRect(x, y, w, h).strokeRect(x, y, w, h);
      hud.fillStyle(danger ? NOIR.red : NOIR.paper, 0.85).fillRect(x + 1, y + 1, (w - 2) * f, h - 2);
      if (limit !== null) hud.lineStyle(1, NOIR.red, 1).lineBetween(x + w * limit, y - 3, x + w * limit, y + h + 3);
      this.nextLab(label, x, y - 12, danger ? RED_CSS : PAPER_CSS, 0);
    }
  }

  parallaxVel() {
    if (this.stage === 0 && this.A) return { x: this.A.vx * 0.01, y: this.A.vy * 0.01 };
    if (this.stage === 1 && this.R) return { x: -this.R.vx * 0.05, y: -this.R.vy * 0.05 };
    if (this.stage === 3) return { x: 0, y: -3 - (this.E?.p ?? 0) * 6 };
    if (this.stage === 4) return { x: 0, y: -0.2 };
    return { x: 0.15, y: 0 };
  }

  renderAscent(g, hud, W, H) {
    const A = this.A;
    const baseY = H * 0.80;
    const groundY = baseY + A.alt * 0.25;
    const shipY = Math.max(H * 0.46, baseY - 114 - A.alt * 0.1);
    const cx = W * 0.5;
    this.moonImg.setPosition(W * 0.14, H * 0.30).setScale(0.42).setAlpha(0.8);
    this.earthImg.setPosition(W * 0.86, H * 0.26).setScale(0.3).setAlpha(0.9);
    const scroll = A.dist * 0.05;
    const gv = groundY < H + 40;
    this.terrain.setVisible(gv).setPosition(0, groundY - 40);
    this.terrain.tilePositionX = scroll;
    this.pad.setVisible(gv).setPosition(cx - scroll, groundY + 4);
    if (gv && groundY + 160 < H) { g.fillStyle(NOIR.black, 1).fillRect(0, groundY + 160, W, H - groundY - 160); }
    // limb
    const fade = PH.clamp((groundY - H) / 160, 0, 1);
    if (fade > 0) {
      const R = W * 2.4, limbTop = H * 0.93 + PH.clamp((A.alt - 600) * 0.012, 0, H * 0.3);
      const cyy = limbTop + R;
      for (let x = 0; x <= W; x += 5) {
        const dx = x - W / 2;
        const y = cyy - Math.sqrt(R * R - dx * dx);
        const d = hash(x * 7 + 3) * 22;
        g.fillStyle(NOIR.paper, fade * (0.8 - d / 40)).fillRect(x, y + d, 1.6, 1.6);
        g.fillStyle(NOIR.paper, fade * 0.7).fillRect(x, y, 1.6, 1.6);
      }
      g.lineStyle(1, NOIR.red, 0.6 * fade);
      g.beginPath();
      for (let x = 0; x <= W; x += 20) { const dx = x - W / 2; const y = cyy - Math.sqrt(R * R - dx * dx) - 4; if (x === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.strokePath();
    }
    this.ascentShip.setPosition(cx, shipY).setAngle(A.pitch);
    // guidance tick
    const ideal = PH.idealPitch(A.alt) * Math.PI / 180;
    g.lineStyle(1, NOIR.red, 0.95).lineBetween(cx + Math.sin(ideal) * 62, shipY - Math.cos(ideal) * 62, cx + Math.sin(ideal) * 96, shipY - Math.cos(ideal) * 96);
    g.fillStyle(NOIR.red, 1).fillCircle(cx + Math.sin(ideal) * 100, shipY - Math.cos(ideal) * 100, 3);
    // exhaust
    const thr = A.fuel > 0 || this.noTimer ? A.throttle : 0;
    if (thr > 0.05) {
      const rad = A.pitch * Math.PI / 180;
      const nx = cx - Math.sin(rad) * 48, ny = shipY + Math.cos(rad) * 48;
      const n = this.reduced ? 1 : Math.ceil(thr * 4);
      for (let i = 0; i < n; i++) {
        const sp = 90 + Math.random() * 130 * thr, spread = (Math.random() - 0.5) * 0.35;
        const ang = rad + Math.PI + spread;
        this.emit(nx, ny, Math.sin(ang) * sp * -1, -Math.cos(ang) * sp * -1 + (groundY < H ? 0 : 0), 0.3 + Math.random() * 0.35, Math.random() < 0.18 ? NOIR.red : NOIR.paper, 2);
      }
      if (A.alt < 500 && !this.reduced && Math.random() < 0.6) this.emit(cx + (Math.random() - 0.5) * 160, groundY - 6, (Math.random() - 0.5) * 220, -10 - Math.random() * 30, 0.9, NOIR.dim, 2);
    }
    // gauges
    const top = 166, bh = Math.max(120, H * 0.36);
    this.bar(hud, 22, top, 14, bh, A.throttle, "THR", { vertical: true });
    this.bar(hud, 52, top, 14, bh, A.fuel, "FUEL", { vertical: true, danger: A.fuel < 0.2 && !this.noTimer });
    this.bar(hud, W - 190, 128, 150, 10, A.alt / PH.ASC.goalAlt, `ALT ${(A.alt / 1000).toFixed(1)} / ${(PH.ASC.goalAlt / 1000).toFixed(1)} KM`);
    this.bar(hud, W - 190, 160, 150, 10, A.vx / PH.ASC.goalVx, `HORIZ ${Math.round(A.vx)} / ${PH.ASC.goalVx} M/S`);
    // pitch dial
    const dx = W - 96, dy = H - 150, dr = 44;
    hud.lineStyle(1, NOIR.rule, 0.9).strokeCircle(dx, dy, dr);
    for (let a = 0; a <= 90; a += 15) { const r = a * Math.PI / 180; hud.lineBetween(dx + Math.sin(r) * (dr - 5), dy - Math.cos(r) * (dr - 5), dx + Math.sin(r) * dr, dy - Math.cos(r) * dr); }
    const pr = A.pitch * Math.PI / 180;
    hud.lineStyle(2, NOIR.paper, 1).lineBetween(dx, dy, dx + Math.sin(pr) * (dr - 6), dy - Math.cos(pr) * (dr - 6));
    hud.lineStyle(1, NOIR.red, 1).lineBetween(dx, dy, dx + Math.sin(ideal) * dr, dy - Math.cos(ideal) * dr);
    this.nextLab(`PITCH ${Math.round(A.pitch)}° · GUIDE ${Math.round(ideal * 180 / Math.PI)}°`, dx, dy + dr + 6, PAPER_CSS, 0.5);
    this.readout.setText(`ALT ${Math.round(A.alt)} M\nVV ${Math.round(A.vy)} M/S\nVH ${Math.round(A.vx)} M/S`);
  }

  renderRdv(g, hud, W, H) {
    const R = this.R;
    const sc = Math.min(1, (W * 0.56 - 20) / 340, (H * 0.36) / 210);
    const px = W * 0.62, py = H * 0.52;
    this.moonImg.setPosition(W * 0.2, H * 1.0).setScale(1.6).setAlpha(0.55);
    this.earthImg.setPosition(W * 0.9, H * 0.28).setScale(0.28).setAlpha(0.9);
    this.orbiter.setPosition(px, py).setScale(sc);
    const sx = px + R.x * sc, sy = py + R.y * sc;
    this.rcsShip.setPosition(sx, sy).setAngle(R.ang).setScale(sc * 0.9);
    // approach cone and axis
    const tolA = Math.tan(PH.clamp(PH_ANG(this.noTimer), 1, 60) * Math.PI / 180);
    g.lineStyle(1, NOIR.red, 0.55);
    g.lineBetween(px, py, px - 330 * sc, py - 330 * sc * tolA).lineBetween(px, py, px - 330 * sc, py + 330 * sc * tolA);
    for (let x = 0; x < 330; x += 14) g.fillStyle(NOIR.paper, 0.5).fillRect(px - x * sc, py, 1.5, 1.5);
    const tolR = PH.RDV.portTol * (this.noTimer ? 1.5 : 1) * sc;
    g.lineStyle(1, NOIR.red, 1).strokeCircle(px, py, tolR);
    const speed = Math.hypot(R.vx, R.vy);
    const angErr = Math.abs(PH.wrap180(R.ang));
    const dist = Math.hypot(R.x, R.y);
    const tolM = this.noTimer ? 1.5 : 1;
    const bad = speed > PH.RDV.speedMax * tolM;
    g.lineStyle(1, bad ? NOIR.red : NOIR.paper, 0.9).lineBetween(sx, sy, sx + R.vx * 1.4 * sc, sy + R.vy * 1.4 * sc);
    g.lineStyle(1, NOIR.rule, 0.5).lineBetween(sx, sy, px, py);
    // RCS puffs
    const cmd = this.rcsCmd;
    if (cmd) this.rcsPuffs(sx, sy, R.ang, cmd, sc);
    this.bar(hud, 22, 172, 150, 10, speed / (PH.RDV.speedMax * 2), `REL RATE ${(speed / 80).toFixed(2)} M/S (MAX ${(PH.RDV.speedMax * tolM / 80).toFixed(2)})`, { limit: 0.5 * tolM, danger: bad });
    this.bar(hud, 22, 206, 150, 10, angErr / 60, `ALIGN ${angErr.toFixed(0)}° (MAX ${(PH.RDV.angMax * tolM).toFixed(0)}°)`, { limit: (PH.RDV.angMax * tolM) / 60, danger: angErr > PH.RDV.angMax * tolM });
    this.bar(hud, 22, 240, 150, 10, R.fuel / PH.RDV.fuel, "RCS", { danger: R.fuel < 20 && !this.noTimer });
    this.bar(hud, W - 190, 128, 150, 10, 1 - PH.clamp(speed / 60, 0, 1), `ORBIT MATCH ${Math.round((1 - PH.clamp(speed / 60, 0, 1)) * 100)}%`);
    this.readout.setText(`RANGE ${(dist / 10).toFixed(1)} M\nROLL ${(R.w * 57.3).toFixed(0)}°/S\nCONTACTS ${R.collisions}`);
    this.rcsCmd = null;
    const inp = this.read();
    this.rcsCmd = this.assist || this.auto ? PH.rdvAutopilot(R) : { fwd: inp.y, side: inp.side, rot: inp.x };
  }

  rcsPuffs(sx, sy, angDeg, cmd, sc) {
    if (this.frame % 2) return;
    const a = angDeg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const emit = (lx, ly, dx, dy) => {
      const wx = sx + (lx * ca - ly * sa) * sc, wy = sy + (lx * sa + ly * ca) * sc;
      const vx = (dx * ca - dy * sa) * 70, vy = (dx * sa + dy * ca) * 70;
      this.emit(wx, wy, vx + (Math.random() - 0.5) * 20, vy + (Math.random() - 0.5) * 20, 0.35, NOIR.paper, 2);
    };
    if (Math.abs(cmd.fwd) > 0.15) emit(cmd.fwd > 0 ? -60 : -4, 0, -Math.sign(cmd.fwd), 0);
    if (Math.abs(cmd.side) > 0.15) emit(-30, cmd.side > 0 ? -12 : 12, 0, -Math.sign(cmd.side));
    if (Math.abs(cmd.rot) > 0.15) { emit(-4, cmd.rot > 0 ? -10 : 10, 0, -Math.sign(cmd.rot) * -1); emit(-56, cmd.rot > 0 ? 10 : -10, 0, Math.sign(cmd.rot) * -1); }
  }

  renderTei(g, hud, W, H) {
    const T = this.T;
    const sc = PH.clamp(H / 560, 0.8, 1.5);
    const mx = W * 0.27, my = H * 0.6;
    const dEarth = Math.min(W * 0.56, (my - 150) / Math.sin(-PH.TEI.earthAng) * 0.95);
    const ex = mx + Math.cos(PH.TEI.earthAng) * dEarth, ey = my + Math.sin(PH.TEI.earthAng) * dEarth;
    this.moonImg.setPosition(mx, my).setScale((44 * sc) / 124).setAlpha(1);
    this.earthImg.setPosition(ex, ey).setScale((60 * sc) / 140).setAlpha(1);
    // earth direction guide
    g.lineStyle(1, NOIR.rule, 0.45);
    for (let d = 60; d < dEarth - 70; d += 16) g.fillStyle(NOIR.dim, 0.5).fillRect(mx + Math.cos(PH.TEI.earthAng) * d, my + Math.sin(PH.TEI.earthAng) * d, 1.5, 1.5);
    // orbit ring (stipple)
    for (let a = 0; a < 90; a++) { const t = (a / 90) * Math.PI * 2; g.fillStyle(NOIR.paper, 0.35).fillRect(mx + Math.cos(t) * PH.TEI.R * sc, my + Math.sin(t) * PH.TEI.R * sc, 1.5, 1.5); }
    g.lineStyle(1, NOIR.rule, 0.4).strokeCircle(mx, my, PH.TEI.exitR * sc);
    // flown trail
    for (let i = 0; i < this.trail.length; i++) { const [x, y] = this.trail[i]; g.fillStyle(NOIR.paper, 0.15 + 0.7 * (i / this.trail.length)).fillRect(mx + x * sc, my + y * sc, 2, 2); }
    // prediction
    if (T.status === "run") {
      const pr = PH.teiPredict(T);
      g.lineStyle(1, NOIR.red, 0.9);
      for (let i = 1; i < pr.pts.length; i += 1) {
        if (i % 2) g.lineBetween(mx + pr.pts[i - 1][0] * sc, my + pr.pts[i - 1][1] * sc, mx + pr.pts[i][0] * sc, my + pr.pts[i][1] * sc);
      }
      const label = pr.exit ? `PREDICTED MISS ${pr.errDeg.toFixed(0)}° OFF EARTH` : "PREDICTED: STAYS BOUND";
      this.nextLab(label, W / 2, H - 110, pr.exit ? PAPER_CSS : RED_CSS, 0.5);
    }
    // ship
    const sxp = mx + T.x * sc, syp = my + T.y * sc;
    const hv = Math.atan2(T.vy, T.vx);
    g.fillStyle(NOIR.black, 1).lineStyle(1, NOIR.paper, 1);
    const tri = [[10, 0], [-7, -6], [-7, 6]].map(([x, y]) => [sxp + (x * Math.cos(hv) - y * Math.sin(hv)), syp + (x * Math.sin(hv) + y * Math.cos(hv))]);
    g.fillTriangle(tri[0][0], tri[0][1], tri[1][0], tri[1][1], tri[2][0], tri[2][1]).strokeTriangle(tri[0][0], tri[0][1], tri[1][0], tri[1][1], tri[2][0], tri[2][1]);
    if (T.burning) {
      const n = this.reduced ? 1 : 3;
      for (let i = 0; i < n; i++) {
        const sp = 80 + Math.random() * 90, a = hv + Math.PI + (Math.random() - 0.5) * 0.4;
        this.emit(sxp - Math.cos(hv) * 8, syp - Math.sin(hv) * 8, Math.cos(a) * sp, Math.sin(a) * sp, 0.3 + Math.random() * 0.3, Math.random() < 0.2 ? NOIR.red : NOIR.paper, 2);
      }
    }
    // transfer arc (live drawing after the burn)
    if (this.arc) {
      const a = this.arc;
      const ang = Math.atan2(T.y, T.x);
      const p0 = [mx + Math.cos(ang) * PH.TEI.exitR * sc, my + Math.sin(ang) * PH.TEI.exitR * sc];
      const missSign = Math.sign(PH.wrap180((ang - PH.TEI.earthAng) * 180 / Math.PI)) || 1;
      const miss = missSign * Math.min(160, (a.err ?? 0) * 6);
      const perp = [-Math.sin(PH.TEI.earthAng), Math.cos(PH.TEI.earthAng)];
      const p2 = [ex + perp[0] * miss, ey + perp[1] * miss];
      const c1 = [(p0[0] + p2[0]) / 2 + perp[0] * miss * 0.2, (p0[1] + p2[1]) / 2 + perp[1] * miss * 0.2];
      const upto = PH.clamp(a.t, 0, 1);
      g.lineStyle(1, NOIR.red, 0.95);
      let prev = p0;
      for (let k = 1; k <= 60; k++) {
        const u = (k / 60) * upto;
        const x = (1 - u) * (1 - u) * p0[0] + 2 * (1 - u) * u * c1[0] + u * u * p2[0];
        const y = (1 - u) * (1 - u) * p0[1] + 2 * (1 - u) * u * c1[1] + u * u * p2[1];
        if (k % 2) g.lineBetween(prev[0], prev[1], x, y);
        g.fillStyle(NOIR.paper, 0.8).fillRect(x, y + (hash(k) - 0.5) * 6, 1.6, 1.6);
        prev = [x, y];
      }
      this.nextLab(`INJECTION QUALITY ${a.q}`, W / 2, H - 126, PAPER_CSS, 0.5);
    }
    const esc = Math.SQRT2 * PH.TEI.vc;
    const spd = Math.hypot(T.vx, T.vy);
    this.bar(hud, 22, 150, 150, 10, T.fuel / PH.TEI.fuel, `BURN TIME ${T.fuel.toFixed(1)} S`, { danger: T.fuel < 0.6 });
    this.bar(hud, 22, 184, 150, 10, spd / (esc * 1.4), `SPEED ${(spd / PH.TEI.vc * 1.6).toFixed(2)} KM/S · ESCAPE ▏`, { limit: 1 / 1.4 });
    this.readout.setText(`${T.burning ? "BURNING" : "COASTING"}\nORBIT ${(Math.hypot(T.x, T.y) / PH.TEI.R * 100).toFixed(0)}%`);
    if (this.noTimer) this.nextLab("ASSIST · BURN TIME UNLIMITED", W / 2, H - 140, PAPER_CSS, 0.5);
  }

  renderEntry(g, hud, shade, W, H) {
    const E = this.E;
    this.moonImg.setVisible(false); this.earthImg.setVisible(false);
    const capY = H * 0.30;
    const pxPerP = (H * 0.62) / 0.26;
    const xScale = Math.min(W * 0.34, 380);
    const cxm = W / 2;
    const hwPx = PH.ENT.hw * (this.noTimer ? 1.5 : 1) * xScale;
    const black = E.p > 0.38 && E.p < 0.66;
    const t = this.time.now;
    const flick = this.reduced ? 0.4 : (hash(Math.floor(t / 70)) < 0.5 ? 0.25 : 0.7);
    const corridorAlpha = black ? flick * 0.8 + 0.2 : 1;
    // atmosphere layers
    for (let k = 0; k < 7; k++) { const y = ((k * 120 + (this.reduced ? 0 : -E.p * 900)) % (H * 0.9) + H * 0.9) % (H * 0.9) + 100; for (let x = 0; x < W; x += 16) g.fillStyle(NOIR.paper, 0.06 + 0.12 * E.heat).fillRect(x + hash(k * 91 + x) * 10, y + hash(x) * 4, 1.5, 1.5); }
    // corridor
    const pts = [];
    for (let q = E.p - 0.07; q <= Math.min(1.02, E.p + 0.27); q += 0.006) pts.push([q, cxm + PH.centerline(PH.clamp(q, 0, 1)) * xScale, capY + (q - E.p) * pxPerP]);
    for (const [w, a] of [[hwPx * 2.6, 0.05], [hwPx * 2.0, 0.07], [hwPx * 1.2, 0.08]]) {
      g.lineStyle(w, black ? NOIR.red : NOIR.paper, a * corridorAlpha);
      g.beginPath(); pts.forEach(([, x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.strokePath();
    }
    g.lineStyle(1.5, NOIR.red, 0.95 * corridorAlpha);
    for (const sgn of [-1, 1]) { g.beginPath(); pts.forEach(([, x, y], i) => (i ? g.lineTo(x + sgn * hwPx, y) : g.moveTo(x + sgn * hwPx, y))); g.strokePath(); }
    for (let k = Math.floor((E.p - 0.07) / 0.004); k < (E.p + 0.27) / 0.004; k++) {
      const q = k * 0.004; if (q < 0 || q > 1) continue;
      const x = cxm + PH.centerline(q) * xScale + (hash(k * 3 + 1) - 0.5) * 2 * hwPx;
      g.fillStyle(NOIR.paper, (0.25 + hash(k * 5) * 0.6) * corridorAlpha).fillRect(x, capY + (q - E.p) * pxPerP, 1.6, 1.6);
    }
    // capsule
    const capX = cxm + E.x * xScale;
    this.capsule.setPosition(capX, capY).setAngle(E.vx * 14 + E.u * -6).setScale(1.1);
    g.fillStyle(NOIR.red, 0.12 + 0.2 * E.heat).fillCircle(capX, capY + 10, 40 + 30 * E.heat);
    g.lineStyle(1, E.insideNow ? NOIR.paper : NOIR.red, 0.8).strokeCircle(capX, capY, 34);
    // plasma
    const n = this.reduced ? 1 : 1 + Math.floor(E.heat * 5);
    for (let i = 0; i < n; i++) this.emit(capX + (Math.random() - 0.5) * 36, capY + 22, (Math.random() - 0.5) * 50, -90 - Math.random() * 120 * (0.4 + E.heat), 0.4 + Math.random() * 0.4, Math.random() < 0.4 ? NOIR.red : NOIR.paper, 2);
    if (!this.reduced) for (let i = 0; i < 2; i++) this.emit(Math.random() * W, H * 0.2, 0, -300 - Math.random() * 300, 0.25, NOIR.dim, 1.5);
    // blackout
    if (black) {
      shade.fillStyle(NOIR.black, this.reduced ? 0.4 : 0.15 + (hash(Math.floor(t / 90) + 7) < 0.5 ? 0.45 : 0.05)).fillRect(0, 0, W, H);
      this.nextLab("PLASMA BLACKOUT · COMMS LOST · HOLD THE LINE", W / 2, H * 0.17 + 80, RED_CSS, 0.5);
    }
    // bars
    const bh = Math.max(140, H * 0.46);
    this.bar(hud, 22, 150, 14, bh, E.heat, "HEAT", { vertical: true, danger: E.heat > 0.7 });
    this.bar(hud, 52, 150, 14, bh, E.g / 10, `G ${E.g.toFixed(1)}`, { vertical: true, limit: PH.ENT.gLimit / 10, danger: E.g > PH.ENT.gLimit });
    this.bar(hud, W - 190, 128, 150, 10, E.p, `ALT ${Math.round(120 * (1 - E.p))} KM`);
    this.bar(hud, W - 190, 160, 150, 10, (E.inside) / Math.max(0.1, E.total), "CORRIDOR TIME");
    this.readout.setText(`LIFT ${(E.u * 100).toFixed(0)}%\n${E.insideNow ? "IN CORRIDOR" : "OFF CORRIDOR"}`);
  }

  renderRecovery(g, hud, W, H) {
    const F = this.F;
    this.moonImg.setVisible(false); this.earthImg.setVisible(false);
    const seaY = H * 0.74;
    this.sea.setPosition(0, seaY - 3);
    this.sea.tilePositionX = this.reduced ? 0 : F.t * 14;
    g.fillStyle(NOIR.black, 1).fillRect(0, seaY + 167, W, H);
    // horizon stipple haze
    for (let x = 0; x < W; x += 6) { const d = hash(x * 3) * 40; g.fillStyle(NOIR.paper, 0.08 + 0.25 * (1 - d / 40)).fillRect(x, seaY - 4 - d * 0.5, 1.5, 1.5); }
    const drogue = F.t > 2.0, mains = F.t > 5.2;
    const splashT = 11.4;
    const fall = F.t < splashT ? PH.clamp(F.t / splashT, 0, 1) : 1;
    const ease = 1 - Math.pow(1 - fall, 1.8);
    const capX = W * (0.5 + F.x * 0.3) + (this.reduced ? 0 : Math.sin(F.t * 1.3) * 10 * (mains ? 1 : 0.4));
    let capY = H * 0.18 + ease * (seaY - 26 - H * 0.18);
    if (F.t >= splashT) capY = seaY - 22 + Math.sin((F.t - splashT) * 2.4) * 3 + Math.min(10, (F.t - splashT) * 6);
    this.capsule.setPosition(capX, capY).setAngle(F.t < splashT ? Math.sin(F.t * 1.1) * (mains ? 4 : 10) : 8).setScale(1.0);
    this.chute.setVisible(drogue && F.t < splashT + 1.2);
    if (drogue) {
      const sz = mains ? 1.2 : 0.38;
      const lift = mains ? 100 : 70;
      this.chute.setPosition(capX, capY - lift + 10).setScale(sz).setAlpha(F.t > splashT ? Math.max(0, 1 - (F.t - splashT) / 1.2) : 1);
      g.lineStyle(1, NOIR.paper, 0.6 * this.chute.alpha);
      g.lineBetween(capX - 30 * sz, capY - lift + 10, capX - 6, capY - 28).lineBetween(capX + 30 * sz, capY - lift + 10, capX + 6, capY - 28);
    }
    const vx = W * 0.72 - PH.clamp((F.t - 11.4) / 2.8, 0, 1) * (W * 0.72 - (capX + 120));
    this.vessel.setPosition(vx, seaY + 18).setScale(0.8);
    g.lineStyle(1, NOIR.red, 0.8).strokeRect(vx - 60, seaY + 4, 120, 4);
    // streaks while falling fast
    if (!this.reduced && F.t < 5.2 && this.frame % 2 === 0) this.emit(capX + (Math.random() - 0.5) * 30, capY - 20, 0, -260, 0.3, NOIR.paper, 1.5);
    const caption = F.t < 2 ? "ENTRY INTERFACE CLEARED" : F.t < 5.2 ? "DROGUES DEPLOYED" : F.t < splashT ? "MAIN PARACHUTES · STEER A/D" : F.t < splashT + 1.8 ? "SPLASHDOWN" : "RECOVERY TEAM ALONGSIDE";
    this.nextLab(caption, W / 2, 160, PAPER_CSS, 0.5);
    const alt = Math.max(0, Math.round(7600 * (1 - ease)));
    this.readout.setText(`ALT ${alt} M\nRATE ${F.t < 2 ? 380 : mains ? 9 : 70} M/S`);
    this.bar(hud, W - 190, 128, 150, 10, F.t / RECOVERY_SECONDS, "RECOVERY");
    if (this.noTimer && F.t > 3 && F.t < RECOVERY_SECONDS - 3) this.nextLab("HOLD SPACE TO SKIP AHEAD", W / 2, 176, PAPER_CSS, 0.5);
  }

  /* ---------------- ledger strip ---------------- */
  updateLedger() {
    const r = this.S.resources;
    const crew = Math.round(r.crewBp / 100);
    const cond = crew >= 90 ? "FIT" : crew >= 65 ? "WEARY" : crew >= 35 ? "STRAINED" : "CRITICAL";
    const hull = Math.round(r.hardwareBp / 100);
    const mass = (g) => (g >= 1000 ? `${(g / 1000).toFixed(1)}kg` : `${g}g`);
    this.ledger.setText(`DAY ${r.scheduleDays}  ·  GAS ${mass(r.reserveGasG)}  ·  PROP ${mass(r.propellantG)}  ·  POWER ${r.energyWh}Wh  ·  HULL ${hull}%  ·  CREW ${cond} ${crew}%`);
  }

  updateAbortHint() {
    const legal = this.controller.isLegal("mission.abort_objective");
    this.abortText.setText(legal ? "X · ABORT MENU" : "");
    if (this.lastLegal !== legal) { this.lastLegal = legal; this.refreshAccessible(); }
  }
}

function PH_ANG(noTimer) { return PH.RDV.angMax * (noTimer ? 1.5 : 1); }
