import Phaser from "phaser";
import { ArcadeBaseScene } from "../ArcadeBaseScene.js";
import { addVignette, clamp, drawStarfield, lerp, makeButton, MONO, TouchRig, updateStarfield } from "../kit.js";
import { drawEarth, drawLander, drawMoon, drawSpacecraft, NOIR } from "../../game/art.js";

const STEP_COPY = [
  ["ASCENT BURN", "HOLD SPACE / UP TO BURN · REACH THE ORBITAL INSERTION LINE"],
  ["RENDEZVOUS", "STEER THE ASCENT CRAFT TO THE TARGET · HOLD E / ACT TO LOCK"],
  ["TRANS-EARTH INJECTION", "BURN WHEN THE MARKER CROSSES THE TEI WINDOW"],
  ["EARTH ENTRY", "STEER THE CAPSULE INSIDE THE MOVING ENTRY CORRIDOR"],
  ["RECOVERY", "GUIDE THE PARACHUTE TO THE RECOVERY VESSEL"],
];

export class ArcadeReturnScene extends ArcadeBaseScene {
  constructor() { super("ArcadeReturnScene"); }
  create() {
    this.arcadeCreate({
      stage: "return",
      objective: "Fly ascent, rendezvous, TEI, entry, and recovery to close the mission.",
      controls: "ARROWS / WASD · STEER     SPACE / UP · BURN     E · LOCK     X · SAFE ABORT",
      ambient: "return",
    });
    const width = this.scale.width;
    const height = this.scale.height;
    this.starLayers = drawStarfield(this, { density: 1.0 });
    this.graphics = this.add.graphics().setDepth(10);
    this.craft = drawSpacecraft(this, width * 0.5, height * 0.72, 0.85, { red: true }).setDepth(20);
    this.targetCraft = drawSpacecraft(this, width * 0.72, height * 0.34, 0.85).setDepth(19);
    this.lander = drawLander(this, width * 0.28, height * 0.70, 0.7).setDepth(18);
    this.earth = drawEarth(this, width * 0.86, height * 0.18, 56, { alpha: 0.85 }).setDepth(-4);
    this.moon = drawMoon(this, width * 0.12, height * 0.20, 44, { alpha: 0.85 }).setDepth(-4);
    this.titleText = this.add.text(width / 2, 96, "", { fontFamily: MONO, fontSize: "16px", color: "#ff7567", letterSpacing: 2 }).setOrigin(0.5).setScrollFactor(0).setDepth(40);
    this.subText = this.add.text(width / 2, 124, "", { fontFamily: MONO, fontSize: "11px", color: "#f0eadc", align: "center", wordWrap: { width: width * 0.85 } }).setOrigin(0.5).setScrollFactor(0).setDepth(40);
    this.touch = new TouchRig(this, { thrustLabel: "BURN", actionLabel: "LOCK" });
    this.step = -1;
    this.busy = false;
    this.local = {};
    this.actionButton = makeButton(this, width / 2, height - 90, 260, 48, "BURN · SPACE", () => this.stepAction(), { primary: true, fontSize: 15, depth: 50 });
    this.abortButton = makeButton(this, width - 100, 96, 140, 38, "SAFE ABORT", () => this.safeAbort(), { danger: true, fontSize: 11, depth: 50 });
    this.bindPress("e", () => this.stepAction());
    this.bindPress("space", () => this.stepAction());
    this.bindPress("x", () => this.safeAbort());
    this.setupStep(this.controller.state.returnStep);
    this.events.on("update", (_time, delta) => this.updateReturn(delta));
    addVignette(this, { alpha: 0.48 });
  }
  setupStep(step) {
    if (step === this.step && !this.busy) return;
    this.step = step;
    this.busy = false;
    this.requireActionRelease = true;
    const width = this.scale.width;
    const height = this.scale.height;
    const copy = STEP_COPY[step] ?? ["RETURN", ""];
    this.titleText.setText(copy[0]);
    this.subText.setText(copy[1]);
    this.hud.setObjective(`Return ${step + 1}/5 · ${copy[0]}`);
    this.hud.setControls(step === 1 ? "ARROWS / WASD · ALIGN     HOLD E / ACT · LOCK" : step === 2 ? "SPACE / E / TAP BURN · TIME THE WINDOW" : "ARROWS / WASD · STEER     SPACE / UP · BURN     X · SAFE ABORT");
    this.actionButton.container.setVisible((step === 1 || step === 2) && !this.touch?.enabled);
    this.actionButton.setLabel(step === 1 ? "LOCK ALIGNMENT · E" : "BURN · SPACE");
    this.craft.setVisible(step < 4);
    this.targetCraft.setVisible(step === 1);
    this.lander.setVisible(step === 0);
    this.local = {
      time: 0,
      x: width * 0.5,
      y: height * 0.72,
      vx: 0,
      vy: 0,
      heat: 0,
      inCorridor: 0,
      samples: 0,
      marker: 0,
      markerDirection: 1,
      locked: false,
      quality: null,
      progress: 0,
    };
    if (step === 0) {
      this.local.x = width * 0.5;
      this.local.y = height * 0.74;
    } else if (step === 1) {
      this.local.x = width * 0.42;
      this.local.y = height * 0.58;
    } else if (step === 2) {
      this.local.marker = 0;
    } else if (step === 3) {
      this.local.x = width * 0.5;
      this.local.y = height * 0.24;
    } else if (step === 4) {
      this.local.x = width * 0.5;
      this.local.y = height * 0.20;
    }
    this.abortButton.container.setVisible(this.controller.isLegal("mission.abort_objective"));
    this.abortButton.setEnabled(this.controller.isLegal("mission.abort_objective"));
  }
  inputVector() {
    const touch = this.touch?.enabled ? this.touch.vector : { x: 0, y: 0 };
    const x = (this.isDown("arrowright", "d") ? 1 : 0) - (this.isDown("arrowleft", "a") ? 1 : 0) + touch.x;
    const y = (this.isDown("arrowdown", "s") ? 1 : 0) - (this.isDown("arrowup", "w") ? 1 : 0) + touch.y;
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1), thrust: this.isDown("space", "arrowup", "w") || Boolean(this.touch?.thrust) };
  }
  updateReturn(delta) {
    if (this.controller.paused || this.busy) return;
    const dt = Math.min(50, delta) / 1000;
    const state = this.controller.state;
    if (state.phaseCode === 10) { this.go("ArcadeDebriefScene"); return; }
    if (state.returnStep !== this.step && !this.busy) this.setupStep(state.returnStep);
    if (!this.controller.reduceMotion) updateStarfield(this.starLayers, delta, this.step === 3 ? 1.8 : 0.7);
    this.local.time += dt;
    const actionHeld = this.isDown("e", "space") || Boolean(this.touch?.action);
    if (this.requireActionRelease) {
      if (!actionHeld) this.requireActionRelease = false;
    } else if (this.touch?.action && !this.touchActionLatched) {
      this.touchActionLatched = true;
      this.stepAction();
    } else if (!this.touch?.action) {
      this.touchActionLatched = false;
    }
    if (this.step === 0) this.updateAscent(dt);
    else if (this.step === 1) this.updateRendezvous(dt);
    else if (this.step === 2) this.updateTei(dt);
    else if (this.step === 3) this.updateEntry(dt);
    else if (this.step === 4) this.updateRecovery(dt);
    this.drawReturn();
    const extra = this.step === 0 ? `ALT ${Math.round((this.scale.height * 0.74 - this.local.y) * 12)} M`
      : this.step === 1 ? `ALIGN ${this.local.quality ?? "--"}`
        : this.step === 2 ? `WINDOW ${Math.round(this.local.marker)}`
          : this.step === 3 ? `CORRIDOR ${Math.round(this.local.inCorridor / Math.max(0.1, this.local.samples) * 100)}%`
            : `RECOVERY ${Math.round(this.local.progress * 100)}%`;
    this.hud.update(state, `${extra} · PROP ${state.resources.propellantG} G · ENERGY ${state.resources.energyWh} WH`);
  }
  updateAscent(dt) {
    const input = this.inputVector();
    const assist = this.controller.settings.test_mode;
    const thrust = input.thrust || assist;
    this.local.vy += (1.35 - (thrust ? 3.1 : 0)) * dt * 5.5;
    this.local.vy = clamp(this.local.vy, -145, 90);
    this.local.vx = lerp(this.local.vx, input.x * 110, Math.min(1, dt * 3));
    this.local.x = clamp(this.local.x + this.local.vx * dt, this.scale.width * 0.18, this.scale.width * 0.82);
    this.local.y = clamp(this.local.y + this.local.vy * dt, this.scale.height * 0.18, this.scale.height * 0.74);
    if (this.local.y <= this.scale.height * 0.20) {
      const quality = clamp(Math.round(100 - Math.abs(this.local.vx) * 0.25 - Math.max(0, this.local.vy) * 0.2));
      this.completeStep("return.departure.commit", quality);
    }
  }
  updateRendezvous(dt) {
    const input = this.inputVector();
    const width = this.scale.width;
    const height = this.scale.height;
    const targetX = width * 0.70 + Math.cos(this.local.time * 0.9) * width * 0.06;
    const targetY = height * 0.34 + Math.sin(this.local.time * 1.3) * height * 0.06;
    this.local.x = clamp(this.local.x + input.x * 210 * dt, width * 0.20, width * 0.88);
    this.local.y = clamp(this.local.y + input.y * 180 * dt, height * 0.22, height * 0.76);
    this.targetCraft.setPosition(targetX, targetY);
    const distance = Math.hypot(this.local.x - targetX, this.local.y - targetY);
    this.local.quality = clamp(Math.round(100 - distance / 3));
    if (this.isDown("e") || this.isDown("space") || this.touch?.action) {
      this.local.hold = (this.local.hold ?? 0) + dt;
      if (this.local.hold > (this.controller.settings.test_mode ? 0.25 : 0.7)) {
        this.completeStep("return.ascent_rendezvous.commit", this.local.quality);
      }
    } else this.local.hold = 0;
  }
  updateTei(dt) {
    this.local.marker += dt * 95 * this.local.markerDirection;
    if (this.local.marker > 100) { this.local.marker = 100; this.local.markerDirection = -1; }
    if (this.local.marker < 0) { this.local.marker = 0; this.local.markerDirection = 1; }
    this.actionButton.setLabel(`BURN · WINDOW 60–85 · NOW ${Math.round(this.local.marker)}`);
  }
  stepAction() {
    if (this.busy || this.requireActionRelease) return;
    if (this.step === 1) {
      this.local.hold = 1;
      this.completeStep("return.ascent_rendezvous.commit", this.local.quality);
    } else if (this.step === 2) {
      const quality = clamp(Math.round(100 - Math.abs(this.local.marker - 72) * 2.4));
      this.completeStep("return.tei.commit", quality);
    }
  }
  updateEntry(dt) {
    const input = this.inputVector();
    const width = this.scale.width;
    const height = this.scale.height;
    this.local.x = clamp(this.local.x + input.x * 260 * dt, width * 0.15, width * 0.85);
    const corridor = width * 0.5 + Math.sin(this.local.time * 1.15) * width * 0.22;
    this.local.y = height * (0.24 + Math.min(0.46, this.local.time * 0.04));
    this.local.samples += dt;
    if (Math.abs(this.local.x - corridor) < width * 0.075) this.local.inCorridor += dt;
    else this.local.heat += dt;
    this.local.corridor = corridor;
    const duration = this.controller.settings.test_mode ? 2.4 : 11;
    if (this.local.time >= duration) {
      const quality = clamp(Math.round((this.local.inCorridor / Math.max(0.1, this.local.samples)) * 110));
      this.completeStep("return.entry.commit", quality);
    }
  }
  updateRecovery(dt) {
    const input = this.inputVector();
    const width = this.scale.width;
    this.local.x = clamp(this.local.x + input.x * 160 * dt, width * 0.15, width * 0.85);
    this.local.progress += dt / (this.controller.settings.test_mode ? 1.6 : 8);
    this.local.y = this.scale.height * (0.20 + Math.min(0.50, this.local.progress * 0.50));
    if (this.local.progress >= 1) {
      const target = width * 0.68;
      const quality = clamp(Math.round(100 - Math.abs(this.local.x - target) / 4));
      this.completeStep("return.recover", quality);
    }
  }
  completeStep(actionId, parameter) {
    if (this.busy) return;
    const bounded = clamp(Math.round(parameter));
    const action = this.controller.adapter.resolveAction(actionId);
    const bloodParameter = action?.parameter === "quality" ? bounded : 0;
    const result = this.controller.dispatch(actionId, bloodParameter);
    this.hud.bloodResult(result, `INPUT ${bloodParameter}`);
    if (!result.accepted) {
      this.hud.message("BLOOD GATE NOT SATISFIED · REVIEW SAFE ABORT", { color: "#ff7567", duration: 2200 });
      this.busy = true;
      this.time.delayedCall(1000, () => { this.busy = false; });
      return;
    }
    this.busy = true;
    this.controller.setPerformance({ lastQuality: bounded, lastAction: actionId });
    this.audio.play(actionId === "return.recover" ? "success" : "commit");
    if (!this.controller.reduceMotion) this.cameras.main.shake(this.duration(150), 0.005);
    this.time.delayedCall(this.checkpointDuration(actionId === "return.recover" ? 2200 : 800), () => {
      this.busy = false;
      if (this.controller.state.phaseCode === 10) this.go("ArcadeDebriefScene");
      else this.setupStep(this.controller.state.returnStep);
    });
  }
  drawReturn() {
    const g = this.graphics;
    g.clear();
    const width = this.scale.width;
    const height = this.scale.height;
    if (this.step === 0) {
      g.fillStyle(NOIR.black, 1);
      g.fillRect(0, height * 0.78, width, height * 0.22);
      g.lineStyle(2, NOIR.paper, 0.7);
      g.lineBetween(0, height * 0.78, width, height * 0.78);
      g.lineStyle(2, NOIR.red, 0.8);
      g.lineBetween(width * 0.18, height * 0.20, width * 0.82, height * 0.20);
      for (let x = 0.2; x < 0.82; x += 0.06) {
        g.fillStyle(NOIR.red, 0.8);
        g.fillTriangle(width * x, height * 0.20, width * x + 8, height * 0.20 - 6, width * x + 8, height * 0.20 + 6);
      }
      this.craft.setPosition(this.local.x, this.local.y);
    } else if (this.step === 1) {
      g.lineStyle(1, NOIR.rule, 0.8);
      g.strokeEllipse(width * 0.55, height * 0.45, width * 0.55, height * 0.40);
      this.craft.setPosition(this.local.x, this.local.y);
      const distance = Math.hypot(this.craft.x - this.targetCraft.x, this.craft.y - this.targetCraft.y);
      g.lineStyle(2, distance < 80 ? NOIR.paper : NOIR.red, 0.9);
      g.strokeCircle(this.targetCraft.x, this.targetCraft.y, 62);
      g.lineBetween(this.craft.x, this.craft.y, this.targetCraft.x, this.targetCraft.y);
    } else if (this.step === 2) {
      const x = width * 0.30;
      const y = height * 0.58;
      const w = width * 0.40;
      this.craft.setPosition(width * 0.5, height * 0.36);
      g.fillStyle(NOIR.black, 0.85);
      g.fillRect(x - 12, y - 26, w + 24, 52);
      g.lineStyle(1, NOIR.rule, 1);
      g.strokeRect(x, y - 10, w, 20);
      g.fillStyle(NOIR.paper, 0.22);
      g.fillRect(x + w * 0.60, y - 10, w * 0.25, 20);
      const markerX = x + (this.local.marker / 100) * w;
      g.lineStyle(3, NOIR.red, 1);
      g.lineBetween(markerX, y - 22, markerX, y + 22);
      g.fillStyle(NOIR.red, 1);
      g.fillTriangle(markerX, y - 22, markerX - 6, y - 30, markerX + 6, y - 30);
    } else if (this.step === 3) {
      g.fillStyle(NOIR.dossier, 1);
      g.fillCircle(width * 0.5, height * 1.10, width * 0.62);
      g.lineStyle(3, NOIR.paper, 0.7);
      g.beginPath();
      g.arc(width * 0.5, height * 1.10, width * 0.62, Phaser.Math.DegToRad(205), Phaser.Math.DegToRad(335), false);
      g.strokePath();
      const corridor = this.local.corridor ?? width * 0.5;
      g.lineStyle(2, NOIR.red, 0.65);
      g.lineBetween(corridor - width * 0.075, height * 0.16, corridor - width * 0.075, height * 0.78);
      g.lineBetween(corridor + width * 0.075, height * 0.16, corridor + width * 0.075, height * 0.78);
      g.fillStyle(NOIR.black, 1);
      g.lineStyle(2, NOIR.paper, 1);
      g.fillTriangle(this.local.x - 16, this.local.y - 12, this.local.x + 16, this.local.y - 12, this.local.x, this.local.y + 22);
      g.strokeTriangle(this.local.x - 16, this.local.y - 12, this.local.x + 16, this.local.y - 12, this.local.x, this.local.y + 22);
      g.fillStyle(NOIR.red, 0.20 + Math.sin(this.time.now * 0.02) * 0.08);
      g.fillCircle(this.local.x, this.local.y, 44);
    } else if (this.step === 4) {
      const seaY = height * 0.74;
      g.fillStyle(NOIR.black, 1);
      g.fillRect(0, seaY, width, height - seaY);
      g.lineStyle(1, NOIR.rule, 0.9);
      for (let y = seaY + 12; y < height; y += 20) g.lineBetween(0, y, width, y);
      const target = width * 0.68;
      g.lineStyle(2, NOIR.red, 0.9);
      g.strokeRect(target - 70, seaY - 8, 140, 8);
      g.fillStyle(NOIR.dossier, 1);
      g.fillRect(target - 44, seaY - 44, 88, 36);
      g.lineStyle(2, NOIR.paper, 1);
      g.strokeRect(target - 44, seaY - 44, 88, 36);
      const y = this.local.y;
      g.lineStyle(2, NOIR.paper, 0.9);
      g.beginPath();
      g.arc(this.local.x, y - 46, 58, Phaser.Math.DegToRad(180), Phaser.Math.DegToRad(360), false);
      g.strokePath();
      g.lineBetween(this.local.x - 42, y - 46, this.local.x - 12, y);
      g.lineBetween(this.local.x + 42, y - 46, this.local.x + 12, y);
      g.fillStyle(NOIR.dossier, 1);
      g.lineStyle(2, NOIR.paper, 1);
      g.fillTriangle(this.local.x - 18, y, this.local.x + 18, y, this.local.x, y + 28);
      g.strokeTriangle(this.local.x - 18, y, this.local.x + 18, y, this.local.x, y + 28);
    }
  }
  safeAbort() {
    if (!this.controller.isLegal("mission.abort_objective")) {
      this.hud.message("SAFE ABORT NOT LEGAL IN CURRENT BLOOD STATE", { color: "#ff7567" });
      return;
    }
    const result = this.controller.dispatch("mission.abort_objective");
    this.hud.bloodResult(result, "SAFE ABORT");
    if (result.accepted) this.time.delayedCall(this.checkpointDuration(900), () => this.go("ArcadeDebriefScene"));
  }
}
export { Phaser };