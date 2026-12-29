import Phaser from "phaser";
import { ArcadeBaseScene } from "../ArcadeBaseScene.js";
import { addVignette, clamp, drawStarfield, lerp, makeButton, MONO, TouchRig, updateStarfield } from "../kit.js";
import { drawLander, NOIR } from "../../game/art.js";
import { LANDING_LABELS } from "../format.js";

const BEAT_DURATIONS = { 1: 5, 2: 11, 3: 10, 4: 9, 5: 9 };
const BEAT_COPY = {
  1: ["TARGET ACQUISITION", "STEER TO THE PRIMARY OR ALTERNATE PAD · 1 / 2 SELECTS"],
  2: ["BRAKING BURN", "FEATHER MAIN THRUST · HOLD VERTICAL SPEED IN THE GREEN BAND"],
  3: ["BOULDER FIELD", "STEER CLEAR OF THE ROCKS · CLEARANCE SETS CHECKPOINT QUALITY"],
  4: ["DRIFT CORRECTION", "NULL LATERAL VELOCITY BEFORE THE DUST LAYER"],
  5: ["DUST LAYER", "HOLD A SLOW DESCENT RATE INSIDE THE CLEAR BAND"],
  6: ["TOUCHDOWN", "KILL VERTICAL SPEED OVER THE PAD · SPACE / UP TO BURN"],
};

export class ArcadeDescentScene extends ArcadeBaseScene {
  constructor() { super("ArcadeDescentScene"); }
  create() {
    this.arcadeCreate({
      stage: "descent",
      objective: "Fly the lander through six Blood checkpoints and set it down intact.",
      controls: "ARROWS / WASD · STEER + THRUST     SPACE / UP · MAIN BURN     A · ABORT     T · TEST ASSIST",
      ambient: "descent",
    });
    const width = this.scale.width;
    const height = this.scale.height;
    this.starLayers = drawStarfield(this, { density: 0.8 });
    this.terrain = this.add.graphics().setDepth(8);
    this.lander = drawLander(this, width * 0.5, height * 0.44, Math.max(0.9, Math.min(1.2, width / 1100))).setDepth(20);
    this.engine = this.add.graphics().setDepth(19);
    this.dustGraphics = this.add.graphics().setDepth(17);
    this.bandGraphics = this.add.graphics().setDepth(30).setScrollFactor(0);
    this.beatText = this.add.text(width / 2, 92, "", { fontFamily: MONO, fontSize: "15px", color: "#ff7567", letterSpacing: 2 }).setOrigin(0.5).setScrollFactor(0).setDepth(31);
    this.beatSubtext = this.add.text(width / 2, 118, "", { fontFamily: MONO, fontSize: "11px", color: "#f0eadc", align: "center", wordWrap: { width: width * 0.85 } }).setOrigin(0.5).setScrollFactor(0).setDepth(31);
    this.touch = new TouchRig(this, { thrustLabel: "BURN", actionLabel: "LOCK" });
    this.beat = 0;
    this.beatClock = 0;
    this.beatDuration = 1;
    this.submitting = false;
    this.landed = false;
    this.altitude = 12000;
    this.vy = 0;
    this.vx = 0;
    this.landerX = width * 0.5;
    this.landerY = height * 0.44;
    this.inBandTime = 0;
    this.sampleTime = 0;
    this.driftSum = 0;
    this.dustBandTime = 0;
    this.hazardHits = 0;
    this.boulders = [];
    this.selectedTarget = "primary";
    this.assist = this.controller.settings.test_mode;
    this.abortButton = makeButton(this, width - 96, 96, 128, 38, "ABORT", () => this.abort(), { danger: true, fontSize: 12, depth: 40 });
    this.abortButton.container.setScrollFactor(0);
    this.bindPress("1", () => { this.selectedTarget = "primary"; this.hud.message("PRIMARY PAD SELECTED", { duration: 900 }); });
    this.bindPress("2", () => { if (this.beat === 1) { this.selectedTarget = "alternate"; this.hud.message("ALTERNATE PAD SELECTED", { duration: 900 }); } });
    this.bindPress("a", () => this.abort());
    this.bindPress("t", () => {
      if (!this.controller.settings.test_mode) return;
      this.assist = !this.assist;
      this.hud.message(`TEST STABILIZATION ${this.assist ? "ON" : "OFF"}`, { duration: 900 });
    });
    this.setupBeat(this.controller.state.substate);
    this.events.on("update", (_time, delta) => this.updateDescent(delta));
    addVignette(this, { alpha: 0.46 });
  }
  setupBeat(beat) {
    if (beat === this.beat && !this.submitting) return;
    this.beat = beat;
    this.beatClock = 0;
    this.submitting = false;
    this.inBandTime = 0;
    this.sampleTime = 0;
    this.driftSum = 0;
    this.dustBandTime = 0;
    this.hazardHits = 0;
    this.boulders = [];
    const state = this.controller.state;
    this.altitude = state.descent.altitudeM;
    this.vy = state.descent.verticalSpeedCmS / 100;
    this.vx = state.descent.horizontalSpeedCmS / 100;
    this.beatDuration = BEAT_DURATIONS[beat] ?? 8;
    if (this.controller.settings.test_mode) this.beatDuration = Math.min(2.6, this.beatDuration * 0.26);
    const copy = BEAT_COPY[beat] ?? ["DESCENT", ""];
    this.beatText.setText(`BEAT ${beat} / 6 · ${copy[0]}`);
    this.beatSubtext.setText(copy[1]);
    this.hud.setObjective(`Descent beat ${beat}/6 · ${copy[0]}`);
    this.hud.setControls(beat === 6 ? "SPACE / UP · MAIN BURN     ARROWS · STEER     A · ABORT" : "ARROWS / WASD · STEER + THRUST     SPACE · BURN     T · TEST ASSIST");
    this.hud.message(`CHECKPOINT ${beat} · ${copy[0]}`, { duration: 1200 });
    this.abortButton.setEnabled(this.controller.isLegal("descent.abort"));
    this.abortButton.container.setVisible(this.controller.isLegal("descent.abort"));
  }
  inputVector() {
    const touch = this.touch?.enabled ? this.touch.vector : { x: 0, y: 0 };
    const x = (this.isDown("arrowright", "d") ? 1 : 0) - (this.isDown("arrowleft", "a") ? 1 : 0) + touch.x;
    const y = (this.isDown("arrowdown", "s") ? 1 : 0) - (this.isDown("arrowup", "w") ? 1 : 0) + touch.y;
    const thrust = this.isDown("space", "arrowup", "w") || Boolean(this.touch?.thrust);
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1), thrust };
  }
  updateDescent(delta) {
    if (this.controller.paused || this.submitting || this.landed) return;
    const dt = Math.min(50, delta) / 1000;
    if (!this.controller.reduceMotion) updateStarfield(this.starLayers, delta, 0.35);
    const state = this.controller.state;
    if (state.phaseCode !== 5) { this.routeToState(); return; }
    if (state.substate !== this.beat && !this.submitting) this.setupBeat(state.substate);
    const input = this.inputVector();
    const timeScale = this.controller.settings.test_mode ? 18 : 8;
    const simDt = dt * timeScale;
    this.beatClock += dt;
    this.sampleTime += dt;
    const thrustAccel = input.thrust ? 5.2 : 0;
    if (this.assist && this.beat >= 2) {
      const target = this.beat === 5 ? 8 : this.beat === 6 ? 7 : 24;
      if (this.vy > target) this.vy -= 9.5 * simDt;
      this.vx = lerp(this.vx, 0, Math.min(1, dt * 2.5));
    }
    this.vy += (1.62 - thrustAccel) * simDt;
    this.vy = clamp(this.vy, -8, 90);
    this.vx += input.x * 4.8 * simDt;
    this.vx *= Math.pow(0.96, simDt * 8);
    this.vx = clamp(this.vx, -22, 22);
    this.landerX += this.vx * simDt * 2.2;
    this.landerX = clamp(this.landerX, this.scale.width * 0.12, this.scale.width * 0.88);
    this.altitude = clamp(this.altitude - this.vy * simDt, 0, 12000);
    if (this.beat === 2 && this.vy >= 18 && this.vy <= 38) this.inBandTime += dt;
    if (this.beat === 4) this.driftSum += Math.abs(this.vx) * dt;
    if (this.beat === 5 && this.vy >= 5 && this.vy <= 18) this.dustBandTime += dt;
    if (this.beat === 3 || this.beat === 6) this.updateBoulders(dt);
    this.drawDescent(input.thrust);
    const quality = this.currentPerformance();
    this.hud.update(state, `ALT ${Math.round(this.altitude)} M · V/S ${this.vy.toFixed(1)} · FUEL ${state.resources.propellantG} G · PERF ${quality}`);
    this.controller.setPerformance({ quality, checkpoint: `descent-${this.beat}` });
    if (this.beat === 6) {
      if (this.altitude <= 0) this.touchdown(quality);
      return;
    }
    if (this.beatClock >= this.beatDuration) this.completeBeat(quality);
  }
  currentPerformance() {
    if (this.beat === 1) return this.selectedTarget === "alternate" ? 92 : 88;
    if (this.beat === 2) return clamp(Math.round((this.inBandTime / Math.max(0.1, this.sampleTime)) * 130));
    if (this.beat === 3) return clamp(100 - this.hazardHits * 28);
    if (this.beat === 4) {
      const average = this.driftSum / Math.max(0.1, this.sampleTime);
      return clamp(Math.round(100 - average * 8));
    }
    if (this.beat === 5) return clamp(Math.round((this.dustBandTime / Math.max(0.1, this.sampleTime)) * 125));
    return 100;
  }
  updateBoulders(dt) {
    const width = this.scale.width;
    const height = this.scale.height;
    const interval = this.beat === 3 ? 0.85 : 1.2;
    this.debrisClock = (this.debrisClock ?? 0) + dt;
    if (this.debrisClock > (this.controller.settings.test_mode ? interval * 0.6 : interval)) {
      this.debrisClock = 0;
      const lane = 0.2 + Math.random() * 0.6;
      this.boulders.push({ x: width * lane, y: height * 0.78, radius: 18 + Math.random() * 20, passed: false });
    }
    for (const boulder of [...this.boulders]) {
      boulder.y -= (50 + (90 - this.vy) * 1.5) * dt;
      if (boulder.y < height * 0.22) this.boulders = this.boulders.filter((entry) => entry !== boulder);
      else if (!boulder.passed && Math.abs(boulder.x - this.landerX) < boulder.radius + 34 && Math.abs(boulder.y - this.landerY) < 54) {
        boulder.passed = true;
        this.hazardHits += 1;
        if (!this.controller.reduceMotion) this.cameras.main.shake(this.duration(140), 0.008);
        this.hud.message("BOULDER STRIKE · CHECKPOINT QUALITY REDUCED", { color: "#ff7567", duration: 900 });
      }
    }
  }
  drawDescent(thrust) {
    const width = this.scale.width;
    const height = this.scale.height;
    const maxAltitude = 12000;
    const groundY = this.landerY + 50 + (this.altitude / maxAltitude) * height * 0.9;
    const zoom = 1 + clamp(1 - this.altitude / maxAltitude, 0, 1) * 0.30;
    this.cameras.main.setZoom(zoom);
    this.lander.setPosition(this.landerX, this.landerY);
    this.engine.clear();
    if (thrust || (this.assist && this.vy > 10)) {
      const flame = 26 + Math.sin(this.time.now * 0.04) * 8;
      this.engine.fillStyle(NOIR.paper, 0.78);
      this.engine.fillTriangle(this.landerX - 10, this.landerY + 24, this.landerX + 10, this.landerY + 24, this.landerX, this.landerY + 24 + flame);
      this.engine.fillStyle(NOIR.red, 0.85);
      this.engine.fillTriangle(this.landerX - 5, this.landerY + 25, this.landerX + 5, this.landerY + 25, this.landerX, this.landerY + 25 + flame * 0.65);
    }
    const terrain = this.terrain;
    terrain.clear();
    if (groundY < height + 240) {
      terrain.fillStyle(NOIR.black, 1);
      terrain.beginPath();
      terrain.moveTo(0, height);
      terrain.lineTo(0, groundY);
      for (let x = 0; x <= width; x += 40) {
        const y = groundY + Math.sin((x + this.landerX * 3) * 0.015) * 16 + Math.sin(x * 0.041) * 7;
        terrain.lineTo(x, y);
      }
      terrain.lineTo(width, height);
      terrain.closePath();
      terrain.fillPath();
      terrain.lineStyle(2, NOIR.paper, 0.72);
      terrain.beginPath();
      for (let x = 0; x <= width; x += 20) {
        const y = groundY + Math.sin((x + this.landerX * 3) * 0.015) * 16 + Math.sin(x * 0.041) * 7;
        if (x === 0) terrain.moveTo(x, y); else terrain.lineTo(x, y);
      }
      terrain.strokePath();
      const pads = [{ x: width * 0.34, label: "PRIMARY", selected: this.selectedTarget === "primary" }, { x: width * 0.70, label: "ALTERNATE", selected: this.selectedTarget === "alternate" }];
      for (const pad of pads) {
        terrain.lineStyle(3, pad.selected ? NOIR.red : NOIR.rule, 1);
        terrain.lineBetween(pad.x - 72, groundY, pad.x + 72, groundY);
        terrain.lineStyle(1, pad.selected ? NOIR.red : NOIR.rule, 0.9);
        terrain.lineBetween(pad.x - 72, groundY - 10, pad.x - 72, groundY + 10);
        terrain.lineBetween(pad.x + 72, groundY - 10, pad.x + 72, groundY + 10);
      }
    }
    this.dustGraphics.clear();
    for (const boulder of this.boulders) {
      this.dustGraphics.fillStyle(NOIR.black, 1);
      this.dustGraphics.lineStyle(2, NOIR.paper, 0.8);
      this.dustGraphics.fillCircle(boulder.x, boulder.y, boulder.radius);
      this.dustGraphics.strokeCircle(boulder.x, boulder.y, boulder.radius);
      this.dustGraphics.lineStyle(1, NOIR.rule, 0.8);
      this.dustGraphics.strokeCircle(boulder.x - boulder.radius * 0.2, boulder.y - 4, boulder.radius * 0.3);
    }
    if (this.beat === 5) {
      this.dustGraphics.fillStyle(NOIR.dim, 0.08 + Math.sin(this.time.now * 0.004) * 0.03);
      for (let index = 0; index < 12; index += 1) {
        const x = (index * 173 + this.time.now * 0.08) % width;
        const y = height * 0.32 + (index * 53) % (height * 0.45);
        this.dustGraphics.fillEllipse(x, y, 120, 22);
      }
    }
    this.drawBand();
  }
  drawBand() {
    const g = this.bandGraphics;
    g.clear();
    if (![2, 4, 5].includes(this.beat)) return;
    const width = this.scale.width;
    const x = width * 0.36;
    const y = this.scale.height * 0.84;
    const w = width * 0.28;
    g.fillStyle(NOIR.black, 0.75);
    g.fillRect(x - 10, y - 24, w + 20, 48);
    g.lineStyle(1, NOIR.rule, 1);
    g.strokeRect(x, y - 10, w, 20);
    let low = 0;
    let high = 0;
    let value = 0;
    let label = "";
    if (this.beat === 2) { low = 18; high = 38; value = this.vy; label = "VERTICAL SPEED BAND"; }
    else if (this.beat === 5) { low = 5; high = 18; value = this.vy; label = "CLEAR-RATE BAND"; }
    else { low = -3; high = 3; value = this.vx; label = "LATERAL DRIFT BAND"; }
    const min = this.beat === 4 ? -22 : 0;
    const max = this.beat === 4 ? 22 : 60;
    const toX = (v) => x + ((v - min) / (max - min)) * w;
    g.fillStyle(NOIR.paper, 0.22);
    g.fillRect(toX(low), y - 9, toX(high) - toX(low), 18);
    g.lineStyle(2, NOIR.red, 1);
    const marker = toX(clamp(value, min, max));
    g.lineBetween(marker, y - 18, marker, y + 18);
    g.fillStyle(NOIR.paper, 1);
    g.fillTriangle(marker, y - 18, marker - 5, y - 26, marker + 5, y - 26);
    this.beatSubtext.setText(`${BEAT_COPY[this.beat][1]} · ${label} ${low}…${high}`);
  }
  completeBeat(quality) {
    if (this.submitting) return;
    this.submitting = true;
    const beat = this.beat;
    let actionId = null;
    let parameter = quality;
    if (beat === 1) {
      actionId = this.selectedTarget === "alternate" ? "descent.target.alternate" : "descent.target.primary";
      parameter = 0;
    } else if (beat === 2) {
      actionId = this.controller.isLegal("descent.braking.conservative", quality) ? "descent.braking.conservative"
        : this.controller.isLegal("descent.braking.balanced", quality) ? "descent.braking.balanced" : "descent.braking.efficient";
    } else if (beat === 3) {
      actionId = this.controller.isLegal("descent.hazard.divert", quality) ? "descent.hazard.divert" : "descent.hazard.continue_primary";
    } else if (beat === 4) {
      actionId = this.controller.isLegal("descent.approach.vertical_priority", quality) ? "descent.approach.vertical_priority" : "descent.approach.correct_drift";
    } else if (beat === 5) {
      actionId = this.controller.isLegal("descent.dust.reduce_rate", quality) ? "descent.dust.reduce_rate" : "descent.dust.trust_inertial";
    }
    if (!actionId) { this.submitting = false; return; }
    if (ACTION_PARAM_ZERO.has(actionId)) parameter = 0;
    const result = this.controller.dispatch(actionId, parameter);
    this.hud.bloodResult(result, `${BEAT_COPY[beat][0]} · INPUT ${parameter}`);
    if (!result.accepted) {
      this.submitting = false;
      this.beatClock = 0;
      this.hud.message("CHECKPOINT REJECTED · ADJUST AND RETRY", { color: "#ff7567" });
      return;
    }
    this.controller.setPerformance({ lastQuality: parameter, lastAction: actionId });
    this.audio.play("commit");
    if (!this.controller.reduceMotion) this.cameras.main.shake(this.duration(120), 0.004);
    this.time.delayedCall(this.checkpointDuration(700), () => {
      this.submitting = false;
      if (this.controller.state.phaseCode === 5) this.setupBeat(this.controller.state.substate);
      else this.routeToState();
    });
  }
  touchdown(quality) {
    if (this.landed) return;
    this.landed = true;
    const padX = this.selectedTarget === "alternate" ? this.scale.width * 0.70 : this.scale.width * 0.34;
    const padError = Math.min(100, Math.abs(this.landerX - padX) / 4);
    const performance = clamp(Math.round(quality * 0.45 + (100 - Math.min(100, this.vy * 4 + Math.abs(this.vx) * 5)) * 0.35 + (100 - padError) * 0.20));
    const result = this.controller.dispatch("descent.commit.touchdown", performance);
    this.hud.bloodResult(result, `TOUCHDOWN INPUT ${performance}`);
    if (!result.accepted) {
      this.landed = false;
      this.altitude = 1;
      this.hud.message("TOUCHDOWN REJECTED · BURN AND RETRY", { color: "#ff7567" });
      return;
    }
    this.controller.setPerformance({ lastQuality: performance, lastAction: "descent.commit.touchdown" });
    this.audio.play("touchdown");
    if (!this.controller.reduceMotion) this.cameras.main.shake(this.duration(380), 0.014);
    const state = this.controller.state;
    const label = LANDING_LABELS[state.descent.landingQuality] ?? state.descent.landingQuality;
    this.beatText.setText(`TOUCHDOWN · ${String(label).toUpperCase()}`);
    this.beatSubtext.setText(`BLOOD LANDING QUALITY · ${String(label).toUpperCase()} · ${state.descent.verticalSpeedCmS} CM/S VERTICAL`);
    this.hud.message(`BLOOD: ${String(label).toUpperCase()} LANDING`, { duration: 2200 });
    this.time.delayedCall(this.checkpointDuration(2200), () => this.routeToState());
  }
  abort() {
    if (!this.controller.isLegal("descent.abort")) {
      this.hud.message("ABORT NOT LEGAL IN CURRENT BLOOD STATE", { color: "#ff7567" });
      return;
    }
    const result = this.controller.dispatch("descent.abort");
    this.hud.bloodResult(result, "DESCENT ABORT");
    if (result.accepted) this.time.delayedCall(this.checkpointDuration(900), () => this.routeToState());
  }
}

const ACTION_PARAM_ZERO = new Set(["descent.target.primary", "descent.target.alternate"]);
export { Phaser };