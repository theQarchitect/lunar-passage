import Phaser from "phaser";
import { NOIR, PAPER_CSS, RED_CSS, addFilmTreatment, addSpaceBackground, drawLander } from "../../game/art.js";
import { ArcadeUI, arcadeButton } from "../ArcadeUI.js";
import { clamp } from "../constants.js";
import { createMenu } from "../menu.js";
import { routeByPhase } from "../route.js";
import { createButtons, createStick } from "../touch.js";
import {
  BAND, BEAT_COPY, DescentSim, PADS, autopilotInput, lerp, safeSpeed, terrainHeight,
} from "../descent/sim.js";
import { chooseAction } from "../descent/choose.js";

const FONT = "ui-monospace, SFMono-Regular, Menlo, monospace";
const LANDING_TEXT = { precision: "PRECISION LANDING", safe: "SAFE LANDING", hard: "HARD LANDING" };
const hash = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

export class ArcadeDescentScene extends Phaser.Scene {
  constructor() { super("ArcadeDescentScene"); }

  create() {
    this.controller = this.registry.get("controller");
    this.audio = this.registry.get("audio");
    this.controller.setScene?.(this.scene.key, { objective: "Fly the lander through six Blood checkpoints and set it down.", help: "Arrows/WASD steer · W/↑/Space thrust · E scan · X scan/abort menu" });
    this.controller.setArcadeStage?.("descent", { stage: "descent" });
    this.audio?.setAmbience?.("descent");
    this.cameras.main.setBackgroundColor(NOIR.field);
    window.__LP_ARCADE_SCENE__ = this;
    this.events.once("shutdown", () => { if (window.__LP_ARCADE_SCENE__ === this) window.__LP_ARCADE_SCENE__ = null; });

    this.sim = new DescentSim();
    this.finished = false;
    this.advancing = false;
    this.autoplaying = false;
    this.retryAt = 0;
    this.scanUntil = 0;
    this.assistOverride = null;
    this.lastQuality = null;
    this.particles = [];
    this.keys = new Set();
    this.uiClock = 0;

    this.bg = addSpaceBackground(this);
    this.terrainG = this.add.graphics().setDepth(10);
    this.boulderG = this.add.graphics().setDepth(11);
    this.dustG = this.add.graphics().setDepth(14);
    this.landerGfx = drawLander(this, 0, 0, 1).setDepth(20);
    this.flameG = this.add.graphics().setDepth(19);
    this.hudG = this.add.graphics().setScrollFactor(0).setDepth(1500);
    addFilmTreatment(this);

    this.ui = new ArcadeUI(this, this.controller, { title: "Powered Descent", hint: "◄ ► / A D rotate · ▲ / W / SPACE thrust · E scan · X menu" });
    this.unsubscribe = this.controller.on?.("change", () => this.ui.update());
    this.events.once("shutdown", () => this.unsubscribe?.());

    const label = (size, color, align = "left") => this.add.text(0, 0, "", { fontFamily: FONT, fontSize: `${size}px`, color, align }).setScrollFactor(0).setDepth(1600);
    this.telemetry = label(12, PAPER_CSS).setPosition(18, 104);
    this.banner = label(15, RED_CSS, "center").setOrigin(0.5, 0);
    this.subBanner = label(11, "#aaa59a", "center").setOrigin(0.5, 0);
    this.tapeLabel = label(10, "#aaa59a", "center").setOrigin(0.5, 1);
    this.padLabels = Object.values(PADS).map(() => this.add.text(0, 0, "", { fontFamily: FONT, fontSize: "11px", color: PAPER_CSS }).setOrigin(0.5, 1).setDepth(12));
    this.bigText = this.add.text(0, 0, "", { fontFamily: FONT, fontSize: "30px", color: PAPER_CSS, align: "center" }).setOrigin(0.5).setScrollFactor(0).setDepth(1800).setVisible(false);
    this.bigSub = this.add.text(0, 0, "", { fontFamily: FONT, fontSize: "13px", color: "#aaa59a", align: "center" }).setOrigin(0.5).setScrollFactor(0).setDepth(1800).setVisible(false);

    this.stick = createStick(this);
    this.buttons = createButtons(this, [{ label: "BURN", key: "space" }, { label: "SCAN", key: "e" }]);
    this.abortButton = arcadeButton(this, this.scale.width - 110, 128, "OPTIONS (X)", () => this.openPrompt(), { width: 160, accent: NOIR.red, key: "X" });

    const normalize = (key) => (key === " " || key === "Spacebar" ? "space" : String(key).toLowerCase());
    const editable = (t) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t?.isContentEditable;
    const down = (event) => {
      if (editable(event.target)) return;
      const key = normalize(event.key);
      if (["space", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) event.preventDefault();
      if (event.repeat) return;
      this.keys.add(key);
      if (key === "e") this.scan();
    };
    const up = (event) => { this.keys.delete(normalize(event.key)); };
    const blur = () => this.keys.clear();
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", blur);
    this.events.once("shutdown", () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", blur);
    });

    this.resumeFromBlood();
    this.refreshAccessibleActions();
    if (!this.controller.reduceMotion) this.cameras.main.fadeIn(this.controller.motionDuration(220), 7, 8, 10);
  }

  // ---- Blood-derived state -------------------------------------------------
  padFromHistory() {
    try {
      const records = this.controller.history();
      for (let i = records.length - 1; i >= 0; i -= 1) {
        if (records[i].actionId === "descent.target.alternate") return "alternate";
        if (records[i].actionId === "descent.target.primary") return "primary";
      }
    } catch { /* history is advisory; fall back to primary */ }
    return "primary";
  }

  resumeFromBlood() {
    const state = this.controller.state;
    if (state.phaseCode !== 5) { this.finished = true; this.leave(); return; }
    const beat = state.substate >= 1 && state.substate <= 6 ? state.substate : 1;
    const seedOffset = Number(BigInt(this.controller.seedDecimal ?? "0") % 97n);
    this.sim.init({ beat, padKey: this.padFromHistory(), seedOffset });
    this.finished = false;
    this.advancing = false;
    this.announceBeat();
  }

  syncBeat() {
    const state = this.controller.state;
    if (state.phaseCode !== 5) { if (!this.finished) { this.finished = true; this.leave(); } return; }
    if (this.advancing || this.finished || this.sim.contact) return;
    if (state.substate >= 1 && state.substate <= 6 && state.substate !== this.sim.beat) {
      this.sim.init({ beat: state.substate, padKey: this.padFromHistory() });
      this.announceBeat();
    }
  }

  leave() {
    const target = routeByPhase(this);
    if (!target) this.ui.setFeedback("Descent is complete. Waiting for the next scene.", false);
  }

  assistOn() {
    if (this.assistOverride !== null) return this.assistOverride;
    // Generous default: auto-stabilize (attitude damping + overspeed brake) is on unless the player turns it off.
    return true;
  }

  announceBeat() {
    const beat = this.sim.beat;
    const [name, help] = BEAT_COPY[beat];
    this.banner.setText(`CHECKPOINT ${beat}/6 · ${name}`);
    this.subBanner.setText(help);
    this.controller.announce?.(`Checkpoint ${beat} of 6, ${name}. ${help}`, false);
    this.controller.setPerformance?.({ checkpoint: `descent-${beat}` });
    this.refreshAccessibleActions();
  }

  getStageInfo() {
    return {
      stage: "descent",
      progress0to1: this.finished ? 1 : this.sim.overallProgress(),
      beat: this.sim.beat,
      phaseCode: this.controller.state.phaseCode,
    };
  }

  // ---- Input ---------------------------------------------------------------
  readInput() {
    const h = this.keys;
    const rot = (h.has("arrowright") || h.has("d") ? 1 : 0) - (h.has("arrowleft") || h.has("a") ? 1 : 0) + (this.stick?.x ?? 0);
    const thrust = h.has("w") || h.has("arrowup") || h.has("space");
    return { rot: clamp(rot, -1, 1), thrust };
  }

  scan() {
    if (this.finished || this.controller.paused) return;
    this.scanUntil = this.time.now + 5000;
    if (this.sim.beat === 3) this.sim.scanned = true;
    this.audio?.play?.("servo");
    this.ui.setFeedback("SCAN: boulder field highlighted on the radar strip", false);
  }

  refreshAccessibleActions() {
    this.ui.setAccessibleActions([
      { id: "descent-scan", label: "Scan landing hazards", run: () => this.scan() },
      { id: "descent-assist", label: this.assistOn() ? "Auto-stabilize: on (toggle)" : "Auto-stabilize: off (toggle)", run: () => { this.assistOverride = !this.assistOn(); this.refreshAccessibleActions(); } },
      { id: "descent-abort", label: "Abort descent", disabled: !this.controller.isLegal("descent.abort"), run: () => this.abort() },
    ]);
  }

  // ---- Blood checkpoints ---------------------------------------------------
  // Returns true when Blood accepted the checkpoint.
  onZone({ immediate = false } = {}) {
    this.syncBeat();
    if (this.finished || this.controller.state.phaseCode !== 5) return false;
    if (this.sim.beat !== this.controller.state.substate) { this.sim.hold = false; return false; }
    const metrics = this.sim.metrics();
    const choice = chooseAction(this.controller, metrics);
    if (!choice) {
      this.ui.setFeedback("Blood offers no legal checkpoint action yet. Holding position.", true);
      this.retryAt = this.time.now + 1000;
      return false;
    }
    let result;
    try { result = this.controller.dispatch(choice.id, choice.parameter); } catch (error) { result = { accepted: false, code: String(error?.message ?? error) }; }
    if (!result.accepted) {
      this.ui.setFeedback(`Blood rejected the checkpoint (${result.code ?? "unknown"}). Retrying.`, true);
      this.retryAt = this.time.now + 1000;
      return false;
    }
    if (choice.id.startsWith("descent.target.")) this.sim.padKey = choice.id.endsWith("alternate") ? "alternate" : "primary";
    this.lastQuality = choice.parameter;
    this.controller.setPerformance?.({ lastQuality: choice.parameter, lastAction: choice.id, quality: choice.parameter });
    this.ui.setFeedback(`${result.action?.label ?? choice.id} · input ${choice.parameter}/100`, false);
    this.audio?.play?.("confirm");
    this.retryAt = 0;
    this.ui.update();
    if (this.controller.state.phaseCode !== 5) { this.finished = true; this.leave(); return true; }
    const next = () => {
      this.advancing = false;
      if (this.controller.state.phaseCode !== 5) { this.finished = true; this.leave(); return; }
      const beat = this.controller.state.substate;
      this.sim.beginBeat(beat >= 1 && beat <= 6 ? beat : this.sim.beat + 1);
      this.announceBeat();
    };
    if (immediate) next();
    else { this.advancing = true; this.time.delayedCall(this.controller.motionDuration(650) || 60, next); }
    return true;
  }

  onContact({ immediate = false } = {}) {
    if (this.finished) return false;
    const score = this.sim.touchdown;
    const q = Math.round(clamp(score.quality));
    if (this.controller.isLegal("descent.commit.final_correction", q)) {
      try { this.controller.dispatch("descent.commit.final_correction", q); } catch { /* touchdown below still decides */ }
    }
    let result;
    try { result = this.controller.dispatch("descent.commit.touchdown", q); } catch (error) { result = { accepted: false, code: String(error?.message ?? error) }; }
    if (!result.accepted) {
      this.ui.setFeedback(`Touchdown not accepted (${result.code ?? "unknown"}). Burn up and retry.`, true);
      this.sim.contact = false;
      this.sim.alt = 60;
      this.sim.vy = -2;
      return false;
    }
    this.lastQuality = q;
    this.controller.setPerformance?.({ lastQuality: q, lastAction: "descent.commit.touchdown", quality: q });
    this.finished = true;
    this.ui.update();
    this.landingCinematic(immediate);
    return true;
  }

  landingCinematic(immediate) {
    const state = this.controller.state;
    const landing = state.descent.landingQuality;
    const text = LANDING_TEXT[landing] ?? "TOUCHDOWN";
    const bad = landing === "hard";
    this.audio?.play?.("touchdown");
    this.bigText.setText(text).setColor(bad ? RED_CSS : PAPER_CSS).setVisible(true);
    this.bigSub.setText(`BLOOD LANDING QUALITY · ${String(landing).toUpperCase()}`).setVisible(true);
    this.controller.announce?.(`Touchdown. Blood reports a ${landing} landing.`, bad);
    this.ui.setFeedback(`BLOOD: ${String(landing).toUpperCase()} LANDING`, bad);
    const W = this.scale.width;
    const H = this.scale.height;
    const bars = this.add.graphics().setScrollFactor(0).setDepth(1700);
    bars.fillStyle(NOIR.black, 1);
    bars.fillRect(0, 0, W, H * 0.11).fillRect(0, H * 0.89, W, H * 0.11);
    // Dust burst scaled by Blood's landing label, never by JS physics.
    const puffs = landing === "hard" ? 120 : landing === "safe" ? 70 : 40;
    for (let i = 0; i < puffs; i += 1) {
      const dir = i % 2 ? 1 : -1;
      this.particles.push({ x: W / 2 + dir * 10, y: this.groundScreenY ?? H * 0.5, vx: dir * (30 + hash(i) * 190), vy: -(8 + hash(i + 40) * 60), life: 1.2 + hash(i + 80) * 1.6, max: 2.8, size: hash(i + 9) > 0.8 ? 2 : 1 });
    }
    if (!this.controller.reduceMotion) this.cameras.main.shake(this.controller.motionDuration(bad ? 420 : 200), bad ? 0.012 : 0.004);
    const wait = immediate ? 0 : this.controller.settings.test_mode ? 220 : this.controller.reduceMotion ? 1800 : 2800;
    if (immediate) return;
    this.time.delayedCall(wait, () => this.leave());
  }

  // Choice prompt: while open, arrows navigate it and the lander sim is frozen.
  openPrompt() {
    if (this.finished || this.promptOpen || this.controller.paused) return;
    this.promptOpen = true;
    this.keys.clear();
    const { width: W, height: H } = this.scale;
    const closeThen = (fn) => () => { this.closePrompt(); fn?.(); };
    this.menu = createMenu(this, {
      title: "DESCENT OPTIONS · FLIGHT HELD", panel: true, layout: "vertical", x: W / 2, y: H / 2 - 70, width: 300, depth: 2300,
      items: [
        { id: "descent-scan", label: "SCAN LANDING HAZARDS", keys: ["e"], onSelect: closeThen(() => this.scan()) },
        { id: "descent-abort", label: "ABORT DESCENT", detail: "Blood decides the outcome", disabled: !this.controller.isLegal("descent.abort"), onBlocked: () => this.ui.setFeedback("Abort is not legal in the current Blood state.", true), keys: ["x"], onSelect: closeThen(() => this.abort()) },
        { id: "descent-resume", label: "KEEP FLYING", onSelect: closeThen() },
      ],
    });
  }
  closePrompt() {
    this.menu?.destroy();
    this.menu = null;
    this.promptOpen = false;
    this.keys.clear();
    this.refreshAccessibleActions();
  }
  abort() {
    if (this.finished) return;
    if (!this.controller.isLegal("descent.abort")) { this.ui.setFeedback("Abort is not legal in the current Blood state.", true); return; }
    const result = this.controller.dispatch("descent.abort");
    if (!result.accepted) { this.ui.setFeedback(`Abort rejected (${result.code ?? "unknown"}).`, true); return; }
    this.finished = true;
    this.ui.setFeedback("DESCENT ABORTED", true);
    this.time.delayedCall(this.controller.motionDuration(700) || 50, () => this.leave());
  }

  // ---- Test hook -------------------------------------------------------------
  // Flies the remaining beats with perfect input (fixed 30 Hz steps). Tests only.
  async testAutoplay() {
    if (this.autoplaying) return { ok: false, reason: "already running" };
    this.autoplaying = true;
    const dt = 1 / 30;
    let steps = 0;
    let rejected = 0;
    while (this.controller.state.phaseCode === 5 && !this.finished && steps < 12000 && rejected < 4) {
      steps += 1;
      this.syncBeat();
      const event = this.sim.step(dt, autopilotInput(this.sim, this.sim.padKey), false);
      if (event === "zone") { if (this.onZone({ immediate: true })) rejected = 0; else { rejected += 1; this.sim.hold = false; this.sim.alt += 5; } }
      else if (event === "contact") { if (!this.onContact({ immediate: true })) rejected += 1; }
    }
    this.autoplaying = false;
    const state = this.controller.state;
    if (state.phaseCode !== 5 || this.finished) routeByPhase(this);
    return { ok: state.phaseCode !== 5, steps, phaseCode: state.phaseCode, landing: state.descent.landingQuality, revision: state.revision };
  }

  // ---- Frame ---------------------------------------------------------------
  update(_time, delta) {
    if (!this.sim || this.autoplaying) return;
    const paused = this.controller.paused;
    const dt = Math.min(delta, 50) / 1000;
    if (!paused && !this.finished && !this.promptOpen) {
      this.syncBeat();
      const event = this.sim.step(dt, this.readInput(), this.assistOn());
      if (event === "zone") this.onZone();
      else if (event === "contact") this.onContact();
      else if (this.sim.hold && !this.advancing && this.retryAt && this.time.now >= this.retryAt) { this.retryAt = this.time.now + 1000; this.onZone(); }
    }
    if (!paused) this.updateParticles(dt);
    this.uiClock += delta;
    if (this.uiClock > 250) {
      this.uiClock = 0;
      this.ui.update();
      const legal = this.controller.isLegal("descent.abort");
      this.abortButton.setVisible(legal && !this.finished);
    }
    this.render();
  }

  updateParticles(dt) {
    const sim = this.sim;
    if (!this.finished && sim.thrustNow > 0 && sim.alt < 650 && this.particles.length < 240) {
      const intensity = (1 - sim.alt / 650) * sim.thrustNow;
      const count = Math.round(intensity * 90 * dt + (Math.random() < intensity * 90 * dt % 1 ? 1 : 0));
      for (let i = 0; i < count; i += 1) {
        const dir = Math.random() < 0.5 ? -1 : 1;
        this.particles.push({ x: this.scale.width / 2 + (Math.random() - 0.5) * 24, y: (this.groundScreenY ?? this.scale.height) - 2, vx: dir * (40 + Math.random() * 150), vy: -(5 + Math.random() * 35), life: 0.8 + Math.random() * 1.0, max: 1.8, size: Math.random() > 0.8 ? 2 : 1 });
      }
    }
    const scroll = -sim.vx * (this.xs ?? 1) * dt;
    for (const p of this.particles) {
      p.life -= dt;
      p.x += (p.vx + 0) * dt + scroll;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.5, dt);
      p.vy += 12 * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  render() {
    const W = this.scale.width;
    const H = this.scale.height;
    const sim = this.sim;
    const near = Math.exp(-sim.alt / 900);
    const xs = lerp(0.3, 2.4, near);
    this.xs = xs;
    const scaleUi = clamp(W / 1100, 0.75, 1.1);
    const ls = lerp(0.65, 1.35, near) * scaleUi;
    const landerY = H * 0.36;
    const groundY = landerY + 36 * ls + H * 0.5 * (1 - Math.exp(-sim.alt / 1200));
    this.groundScreenY = groundY;
    const surfaceAt = (wx) => groundY - terrainHeight(wx, sim.seedOffset) * xs * 0.5;
    const centerX = W / 2;

    // stars
    this.bg.forEach((layer, i) => { layer.tilePositionX = sim.x * 0.03 * (i + 1); layer.tilePositionY = -sim.alt * 0.004 * (i + 1); });

    // terrain with rim light and stipple
    const g = this.terrainG;
    g.clear();
    const step = 6;
    const pts = [];
    for (let sx = -step; sx <= W + step; sx += step) pts.push([sx, surfaceAt(sim.x + (sx - centerX) / xs)]);
    if (pts.some((p) => p[1] < H + 4)) {
      g.fillStyle(NOIR.black, 1);
      g.beginPath();
      g.moveTo(pts[0][0], H + 4);
      for (const [px, py] of pts) g.lineTo(px, py);
      g.lineTo(pts[pts.length - 1][0], H + 4);
      g.closePath();
      g.fillPath();
      for (let i = 0; i < pts.length - 1; i += 1) {
        const lit = pts[i + 1][1] - pts[i][1] <= 0.4;
        g.lineStyle(lit ? 2 : 1, lit ? NOIR.paper : NOIR.dim, lit ? 0.92 : 0.38);
        g.lineBetween(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
        if (!lit) { g.lineStyle(1, NOIR.red, 0.55); g.lineBetween(pts[i][0], pts[i][1] + 2, pts[i + 1][0], pts[i + 1][1] + 2); }
      }
      const cell = 5;
      for (let sx = 0; sx < W; sx += cell) {
        const wx = sim.x + (sx - centerX) / xs;
        const key = Math.floor(wx / (cell / xs));
        const sy = surfaceAt(wx);
        if (sy > H) continue;
        const maxDepth = Math.min(H - sy, 230);
        for (let j = 0; j < 4; j += 1) {
          const r = hash(key * 4 + j);
          const depth = Math.pow(hash(key * 4 + j + 0.5), 2.3) * maxDepth;
          g.fillStyle(NOIR.paper, clamp(0.85 - (depth / Math.max(1, maxDepth)) * 0.6, 0.15, 1));
          g.fillRect(sx + Math.floor(r * 3), sy + 3 + depth, r > 0.8 ? 2 : 1, 1);
        }
      }
      // landing pads
      Object.values(PADS).forEach((pad, i) => {
        const chosen = sim.beat > 1 ? sim.padKey === pad.key : false;
        const near1 = sim.beat === 1 && sim.nearestPad().key === pad.key;
        const hot = chosen || near1;
        const px0 = centerX + (pad.x - pad.width / 2 - sim.x) * xs;
        const px1 = centerX + (pad.x + pad.width / 2 - sim.x) * xs;
        const py = surfaceAt(pad.x);
        const label = this.padLabels[i];
        if (px1 < -20 || px0 > W + 20 || py > H) { label.setVisible(false); return; }
        g.lineStyle(3, hot ? NOIR.red : NOIR.paper, 1);
        g.lineBetween(px0, py, px1, py);
        g.lineStyle(1, hot ? NOIR.redHigh : NOIR.dim, 0.9);
        g.lineBetween(px0, py - 9, px0, py + 3);
        g.lineBetween(px1, py - 9, px1, py + 3);
        if (sim.beat >= 5 && Math.floor(this.time.now / 350) % 2 === 0) { g.fillStyle(NOIR.redHigh, 1); g.fillRect(px0 - 1, py - 11, 3, 3); g.fillRect(px1 - 1, py - 11, 3, 3); }
        label.setVisible(py < H - 90).setPosition((px0 + px1) / 2, py - 14).setText(pad.label).setColor(hot ? RED_CSS : PAPER_CSS);
      });
    } else {
      this.padLabels.forEach((l) => l.setVisible(false));
    }

    // boulders
    const bg = this.boulderG;
    bg.clear();
    const scanning = this.time.now < this.scanUntil;
    if (sim.beat >= 3) {
      for (const b of sim.field.boulders) {
        const cx = centerX + (b.x - sim.x) * xs;
        const rad = Math.max(1.5, b.r * xs * 0.6);
        const cy = surfaceAt(b.x) - rad * 0.55;
        if (cx < -30 || cx > W + 30 || cy > H + 20) continue;
        bg.fillStyle(NOIR.black, 1);
        bg.fillCircle(cx, cy, rad);
        bg.lineStyle(1, scanning ? NOIR.redHigh : NOIR.dim, scanning ? 1 : 0.5);
        bg.strokeCircle(cx, cy, rad);
        bg.lineStyle(2, NOIR.paper, 0.95);
        bg.beginPath();
        bg.arc(cx, cy, rad, -2.7, -1.3, false);
        bg.strokePath();
        bg.lineStyle(1, NOIR.red, 0.7);
        bg.beginPath();
        bg.arc(cx, cy, rad, 0.3, 1.1, false);
        bg.strokePath();
        bg.fillStyle(NOIR.paper, 0.6);
        for (let d = 0; d < 4; d += 1) bg.fillRect(cx - rad * 0.3 + hash(b.seed * 5 + d) * rad * 0.7, cy - rad * 0.1 + hash(b.seed * 7 + d) * rad * 0.7, 1, 1);
      }
    }

    // lander + flame
    const th = sim.th;
    const landing = this.finished && this.controller.state.descent.landingQuality;
    const shownTh = landing === "hard" ? th + 0.12 : th;
    this.landerGfx.setPosition(centerX, landerY).setRotation(shownTh).setScale(ls);
    const f = this.flameG;
    f.clear();
    const dirX = -Math.sin(shownTh);
    const dirY = Math.cos(shownTh);
    const perpX = Math.cos(shownTh);
    const perpY = Math.sin(shownTh);
    if (sim.thrustNow > 0 && !this.finished) {
      const bx = centerX + dirX * 22 * ls;
      const by = landerY + dirY * 22 * ls;
      const len = (20 + Math.random() * 14) * ls * (0.5 + sim.thrustNow * 0.5) * (1 + near * 0.6);
      f.fillStyle(NOIR.paper, 0.85);
      f.fillTriangle(bx - perpX * 8 * ls, by - perpY * 8 * ls, bx + perpX * 8 * ls, by + perpY * 8 * ls, bx + dirX * len, by + dirY * len);
      f.fillStyle(NOIR.red, 0.9);
      f.fillTriangle(bx - perpX * 4 * ls, by - perpY * 4 * ls, bx + perpX * 4 * ls, by + perpY * 4 * ls, bx + dirX * len * 0.6, by + dirY * len * 0.6);
    }
    // rim accent on the shadow side of the hull
    f.lineStyle(1, NOIR.red, 0.9);
    f.lineBetween(centerX + perpX * 27 * ls + dirX * -22 * ls, landerY + perpY * 27 * ls + dirY * -22 * ls, centerX + perpX * 32 * ls + dirX * 4 * ls, landerY + perpY * 32 * ls + dirY * 4 * ls);

    // dust
    const d = this.dustG;
    d.clear();
    for (const p of this.particles) {
      d.fillStyle(NOIR.paper, clamp((p.life / p.max) * 0.8, 0, 0.8));
      d.fillRect(p.x, p.y, p.size, p.size);
    }

    this.renderHud(W, H, xs);
  }

  renderHud(W, H, xs) {
    const sim = this.sim;
    const state = this.controller.state;
    const assist = this.assistOn();
    const h = this.hudG;
    h.clear();

    // checkpoint pips
    const pipW = 26;
    const compact = W < 720;
    const px = W / 2 - (pipW * 6 + 5 * 6) / 2;
    for (let i = 1; i <= 6; i += 1) {
      const done = i < sim.beat || this.finished;
      h.fillStyle(done ? NOIR.paper : i === sim.beat ? NOIR.red : NOIR.raised, done || i === sim.beat ? 0.95 : 0.9);
      h.fillRect(px + (i - 1) * (pipW + 6), compact ? 226 : 100, pipW, 4);
    }
    // Narrow screens: telemetry (top-left, ~110 px tall) would cover the checkpoint banner, so stack the banner below it.
    this.banner.setPosition(W / 2, compact ? 234 : 108);
    this.subBanner.setPosition(W / 2, compact ? 254 : 128).setWordWrapWidth(compact ? W - 40 : Math.max(260, W * 0.5));
    this.bigText.setPosition(W / 2, H * 0.3);
    this.bigSub.setPosition(W / 2, H * 0.3 + 34);
    this.abortButton.setPosition(compact ? W - 92 : W - 110, compact ? 128 : 150);

    const pad = sim.pad;
    const dx = Math.round(sim.x - pad.x);
    const guidance = (state.descent.guidanceBp / 100).toFixed(1);
    this.telemetry.setText([
      `RADAR ALT  ${String(Math.max(0, Math.round(sim.alt))).padStart(6)} m`,
      `V/S        ${sim.vy.toFixed(1).padStart(6)} m/s`,
      `H/S        ${sim.vx.toFixed(1).padStart(6)} m/s`,
      `ATTITUDE   ${((sim.th * 180) / Math.PI).toFixed(0).padStart(6)} deg`,
      `PAD ${sim.beat === 1 ? "(nearest)" : pad.label} ${dx >= 0 ? "+" : ""}${dx} m`,
      `GUIDANCE   ${guidance}%   BLOOD`,
      `AUTO-STAB  ${assist ? "ON" : "OFF"}${this.lastQuality === null ? "" : `   LAST ${this.lastQuality}/100`}`,
    ].join("\n"));

    // vertical speed tape
    const tx = W - 40;
    const top = 190;
    const bottom = Math.max(top + 120, H - 190);
    const range = 180;
    const toY = (v) => top + (clamp(v, 0, range) / range) * (bottom - top);
    h.lineStyle(1, NOIR.rule, 1);
    h.strokeRect(tx - 8, top, 16, bottom - top);
    const band = BAND[sim.beat];
    if (band) { h.fillStyle(NOIR.paper, 0.28); h.fillRect(tx - 8, toY(band[0]), 16, toY(band[1]) - toY(band[0])); }
    if (sim.beat === 6) { const sy = toY(safeSpeed(sim.alt)); h.lineStyle(2, NOIR.paper, 1); h.lineBetween(tx - 14, sy, tx + 14, sy); }
    const my = toY(sim.vy);
    h.fillStyle(NOIR.red, 1);
    h.fillTriangle(tx - 12, my - 6, tx - 12, my + 6, tx - 2, my);
    this.tapeLabel.setPosition(tx, top - 4).setText(sim.beat === 6 ? "V/S\nSAFE" : "V/S");

    // radar strip
    const sw = Math.min(520, W * 0.7);
    const sx0 = W / 2 - sw / 2;
    const sy = H - 92;
    const span = 800;
    const toX = (wx) => sx0 + ((wx - sim.x) / span + 0.5) * sw;
    h.fillStyle(NOIR.black, 0.78);
    h.fillRect(sx0, sy - 14, sw, 28);
    h.lineStyle(1, NOIR.rule, 1);
    h.strokeRect(sx0, sy - 14, sw, 28);
    for (const p of Object.values(PADS)) {
      const x = toX(p.x);
      if (x < sx0 || x > sx0 + sw) continue;
      const hot = sim.beat > 1 ? sim.padKey === p.key : sim.nearestPad().key === p.key;
      h.lineStyle(3, hot ? NOIR.red : NOIR.paper, 1);
      h.lineBetween(x - (p.width * sw) / (span * 2), sy + 8, x + (p.width * sw) / (span * 2), sy + 8);
    }
    if (sim.beat >= 3) {
      const scanning = this.time.now < this.scanUntil || sim.scanned;
      h.fillStyle(scanning ? NOIR.redHigh : NOIR.dim, scanning ? 1 : 0.35);
      for (const b of sim.field.boulders) {
        const x = toX(b.x);
        if (x >= sx0 && x <= sx0 + sw) h.fillRect(x - 1, sy - 3, 3, 6);
      }
    }
    h.lineStyle(2, NOIR.paper, 1);
    h.lineBetween(W / 2, sy - 12, W / 2, sy + 10);
    h.fillStyle(NOIR.paper, 1);
    h.fillTriangle(W / 2 - 4, sy - 14, W / 2 + 4, sy - 14, W / 2, sy - 7);
    // horizontal speed bar inside the strip (drift)
    const hv = clamp(sim.vx, -30, 30) / 30;
    h.fillStyle(Math.abs(sim.vx) < 3 ? NOIR.paper : NOIR.red, 0.9);
    h.fillRect(W / 2, sy - 1, hv * (sw / 2 - 6), 2);
  }
}

