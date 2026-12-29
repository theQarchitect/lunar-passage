import Phaser from "phaser";
import { BaseScene } from "./BaseScene.js";
import { addDust, addFilmTreatment, addSpaceBackground, drawEarth, drawMoon, drawSpacecraft, EASE, NOIR, updateParallax } from "../art.js";
import { formatInteger, INPUT_HELP } from "../content.js";
import { ReticleMinigame, TimingMinigame } from "../ui/SkillMinigames.js";

const MODE_COPY = Object.freeze({
  tli: ["Trans-Earth coast", "Commit translunar injection"],
  anomaly_nav: ["Navigation residual", "Resolve the navigation anomaly"],
  anomaly_seal: ["Seal contamination", "Resolve the seal anomaly"],
  watch: ["Transit watch", "Advance to the next watch"],
  coast: ["Lunar coast", "Continue toward lunar capture"],
  approach_capture: ["Lunar approach", "Capture lunar orbit"],
  approach_commit: ["Lunar orbit", "Commit to powered descent"],
});

export class TransitScene extends BaseScene {
  constructor() { super("TransitScene"); }

  create() {
    const controller = this.registry.get("controller");
    if (![3, 4].includes(controller.state.phaseCode)) {
      this.scene.start(controller.sceneForState);
      return;
    }
    this.baseCreate({
      title: "Translunar transit",
      kicker: "QOMPUTEAI GUIDANCE · EARTH–MOON PASSAGE",
      objective: "Commit TLI, resolve both transit watches, protect the trajectory, and capture lunar orbit.",
      help: INPUT_HELP.reticle,
      ambient: "transit",
    });
    const width = this.scale.width;
    const height = this.scale.height;
    this.starLayers = addSpaceBackground(this);
    this.earth = drawEarth(this, width * 0.13, height * 0.38, Math.min(86, width * 0.09), { alpha: 0.92 });
    this.moon = drawMoon(this, width * 0.88, height * 0.28, Math.min(58, width * 0.06), { alpha: 0.95 });
    this.craft = drawSpacecraft(this, width * 0.43, height * 0.53, Math.max(0.8, Math.min(1.25, width / 1100)), { red: true });
    this.craft.setDepth(8);
    this.path = this.add.graphics().setDepth(2);
    this.path.lineStyle(1, NOIR.rule, 0.75);
    const curve = new Phaser.Curves.CubicBezier(
      new Phaser.Math.Vector2(width * 0.17, height * 0.44),
      new Phaser.Math.Vector2(width * 0.32, height * 0.14),
      new Phaser.Math.Vector2(width * 0.68, height * 0.16),
      new Phaser.Math.Vector2(width * 0.86, height * 0.30),
    );
    curve.draw(this.path, 64);
    this.pathMarker = this.add.circle(width * 0.17, height * 0.44, 5, NOIR.red).setDepth(4);
    this.sealGraphics = this.add.graphics().setDepth(20).setVisible(false);
    this.leakParticles = null;
    this.sealLabel = null;
    addFilmTreatment(this, { grain: 0.04 });
    this.mode = null;
    this.alignment = null;
    this.capture = null;
    this.sealTiming = null;
    this.lockedQuality = null;
    this.sealStarted = false;
    this.unsubscribers.push(this.controller.on("blood:accepted", (result) => {
      this.acceptedFeedback(result);
      this.render();
    }));
    this.events.on("update", (_time, delta) => {
      if (!this.controller.reduceMotion) updateParallax(this.starLayers, delta, [0.003, 0.012]);
    });
    this.render();
  }

  currentMode() {
    const state = this.controller.state;
    if (state.phaseCode === 4) return state.substate === 0 ? "approach_capture" : "approach_commit";
    if (state.substate === 0) return "tli";
    if (state.substate === 1) return state.pendingEventCode === 1 ? "anomaly_nav" : "anomaly_seal";
    if (this.legal("transit.advance_watch")) return "watch";
    return "coast";
  }

  cleanupMinigames() {
    this.alignment?.destroy();
    this.capture?.destroy();
    this.sealTiming?.destroy();
    this.alignment = null;
    this.capture = null;
    this.sealTiming = null;
    this.leakParticles?.destroy();
    this.leakParticles = null;
    this.sealLabel?.destroy();
    this.sealLabel = null;
  }

  setupMode(mode) {
    if (mode === this.mode) return;
    this.cleanupMinigames();
    this.mode = mode;
    this.lockedQuality = null;
    this.sealStarted = false;
    this.sealGraphics.setVisible(mode === "anomaly_seal");
    if (mode === "anomaly_nav") {
      this.alignment = new ReticleMinigame(this, {
        x: this.scale.width * 0.72, y: this.scale.height * 0.48, radius: Math.min(112, this.scale.width * 0.12),
        onChange: (quality) => {
          const readout = document.querySelector("#alignment-quality");
          if (readout) readout.textContent = `Current alignment ${quality}/100`;
        },
      });
    } else if (mode === "approach_capture") {
      this.capture = new ReticleMinigame(this, {
        x: this.scale.width * 0.70, y: this.scale.height * 0.50, radius: Math.min(118, this.scale.width * 0.13),
        onChange: (quality) => {
          const readout = document.querySelector("#alignment-quality");
          if (readout) readout.textContent = `Current capture solution ${quality}/100`;
        },
      });
    } else if (mode === "anomaly_seal") {
      this.drawSealCutaway();
      this.leakParticles = addDust(this, this.scale.width * 0.30, this.scale.height * 0.50, { quantity: 10, speed: 22, alpha: 0.28 });
    }
    this.updateVisualBeat(mode);
  }

  updateVisualBeat(mode) {
    const xByMode = {
      tli: 0.26, anomaly_nav: 0.40, anomaly_seal: 0.43, watch: 0.52, coast: 0.60,
      approach_capture: 0.72, approach_commit: 0.80,
    };
    if (!this.controller.reduceMotion) {
      this.tweens.add({
        targets: this.pathMarker,
        x: this.scale.width * (xByMode[mode] ?? 0.5),
        y: this.scale.height * (mode.startsWith("approach") ? 0.27 : 0.38),
        duration: this.duration(1400),
        ease: EASE,
      });
      this.tweens.add({
        targets: this.craft,
        x: this.scale.width * (xByMode[mode] ?? 0.45),
        y: this.scale.height * (mode.startsWith("approach") ? 0.46 : 0.53),
        duration: this.duration(1400),
        ease: EASE,
      });
    }
  }

  drawSealCutaway() {
    const g = this.sealGraphics;
    g.clear();
    const x = this.scale.width * 0.14;
    const y = this.scale.height * 0.28;
    const w = this.scale.width * 0.34;
    const h = this.scale.height * 0.37;
    g.fillStyle(NOIR.dossier, 0.96);
    g.fillRect(x, y, w, h);
    g.lineStyle(2, NOIR.paper, 0.85);
    g.strokeRect(x, y, w, h);
    g.lineBetween(x + w * 0.52, y, x + w * 0.52, y + h);
    g.lineStyle(1, NOIR.rule, 1);
    for (let offset = 22; offset < w; offset += 34) g.lineBetween(x + offset, y, x + offset, y + h);
    g.fillStyle(NOIR.paper, 0.8);
    g.fillCircle(x + w * 0.30, y + h * 0.66, 10);
    g.fillCircle(x + w * 0.40, y + h * 0.66, 10);
    g.lineStyle(2, NOIR.dim, 0.9);
    g.strokeRect(x + w * 0.62, y + h * 0.24, w * 0.22, h * 0.48);
    g.lineStyle(3, NOIR.red, 1);
    const leakX = x + w * 0.52;
    for (let index = 0; index < 4; index += 1) {
      g.lineBetween(leakX, y + h * (0.20 + index * 0.16), leakX + 18 + index * 4, y + h * (0.16 + index * 0.16));
    }
    this.sealLabel?.destroy();
    this.sealLabel = this.add.text(x, y - 22, "SEAL BOUNDARY · DUST PATH", {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "12px", color: "#ff7567",
    }).setDepth(21);
  }

  qualityAction(actionId, label, primary = false) {
    const action = this.actionButton(actionId, { label, primary, disabled: this.lockedQuality === null });
    action.onSelect = () => {
      if (this.lockedQuality === null) return;
      const result = this.act(actionId, this.lockedQuality);
      if (result.accepted) this.lockedQuality = null;
    };
    return action;
  }

  reticleActions(lockId = "lock-alignment") {
    const minigame = this.alignment ?? this.capture;
    const invalidate = () => {
      this.lockedQuality = null;
      this.render();
    };
    return [
      { id: "reticle-left", label: "Reticle left", onSelect: () => { minigame.nudge(-14, 0); invalidate(); } },
      { id: "reticle-right", label: "Reticle right", onSelect: () => { minigame.nudge(14, 0); invalidate(); } },
      { id: "reticle-up", label: "Reticle up", onSelect: () => { minigame.nudge(0, -14); invalidate(); } },
      { id: "reticle-down", label: "Reticle down", onSelect: () => { minigame.nudge(0, 14); invalidate(); } },
      {
        id: "focus-reticle", label: "Focus reticle on target",
        onSelect: () => { this.lockedQuality = null; minigame.focus(); this.lockedQuality = minigame.quality(); this.render(); },
      },
      {
        id: lockId, label: "Lock alignment quality",
        onSelect: () => { this.lockedQuality = minigame.quality(); this.render(); },
      },
    ];
  }

  render() {
    const state = this.controller.state;
    if (![3, 4].includes(state.phaseCode)) {
      if (state.phaseCode === 5) this.go("DescentScene");
      return;
    }
    const mode = this.currentMode();
    this.setupMode(mode);
    const [title, objective] = MODE_COPY[mode];
    this.setObjective(objective);
    const content = this.ui.clearContent();
    const readout = this.lockedQuality === null ? "No solution locked" : `Locked solution ${this.lockedQuality}/100`;
    const commonTelemetry = `
      <div class="telemetry-strip">
        <div><span>Route waypoint</span><strong>${state.routeWaypoint}</strong></div>
        <div><span>Watch state</span><strong>${state.substate}</strong></div>
        <div><span>Propellant</span><strong>${formatInteger(state.resources.propellantG)} g</strong></div>
        <div><span>Energy</span><strong>${formatInteger(state.resources.energyWh)} Wh</strong></div>
      </div>`;
    if (mode === "anomaly_nav" || mode === "approach_capture") {
      content.innerHTML = `${commonTelemetry}
        <section class="skill-panel" aria-labelledby="alignment-heading">
          <p class="eyebrow">${mode === "anomaly_nav" ? "NAVIGATION RESIDUAL" : "CAPTURE SOLUTION"}</p>
          <h3 id="alignment-heading">${mode === "anomaly_nav" ? "Close the star-tracker residual" : "Match the lunar capture corridor"}</h3>
          <p id="alignment-quality" class="quality-readout">Current solution ${this.alignment?.quality() ?? this.capture.quality()}/100</p>
          <p>${readout}. Pointer hover or the reticle buttons move the solution. Focus centers it; Lock freezes the bounded input before a Blood action.</p>
        </section>`;
      const actions = this.reticleActions(mode === "anomaly_nav" ? "lock-navigation" : "lock-capture");
      if (mode === "anomaly_nav") {
        actions.push(
          this.qualityAction("transit.navigation.correct_now", "Correct navigation now"),
          this.qualityAction("transit.navigation.gather_observation", "Gather another observation"),
          this.actionButton("transit.navigation.protect_free_return", { label: "Protect free-return corridor" }),
        );
      } else {
        actions.push(this.qualityAction("approach.capture_lunar_orbit", "Capture lunar orbit", true));
      }
      this.ui.setActions(actions.filter((action) => action.bloodAction ? this.legal(action.bloodAction, action.bloodParameter) || action.id.startsWith("lock") || action.id.startsWith("reticle") || action.id.startsWith("focus") : true));
    } else if (mode === "anomaly_seal") {
      content.innerHTML = `${commonTelemetry}
        <section class="danger-panel" aria-labelledby="seal-heading">
          <p class="eyebrow">SEALED ANOMALY · TRANSIT</p>
          <h3 id="seal-heading">Dust has crossed the cabin seal boundary</h3>
          <p>Cabin pressure ${state.airlock.pressureKpa} kPa · reserve gas ${formatInteger(state.resources.reserveGasG)} g · dust ${formatInteger(state.resources.dustPpm)} ppm.</p>
          <p>Clean and inspect uses a bounded procedure quality. Isolate, reserve gas, and shortened operations are immediate Blood alternatives.</p>
          <div id="seal-procedure-readout" class="quality-readout">${this.sealStarted ? `Procedure marker ${this.sealTiming?.quality() ?? 0}/100` : "Procedure not started"}</div>
        </section>`;
      const actions = [
        { id: "start-seal-procedure", label: this.sealStarted ? "Restart seal procedure" : "Start seal cleaning procedure", onSelect: () => this.startSealProcedure() },
      ];
      if (this.sealStarted) {
        actions.push(
          { id: "procedure-step-back", label: "Step marker −5", onSelect: () => this.sealTiming.nudge(-5) },
          { id: "procedure-step-forward", label: "Step marker +5", onSelect: () => this.sealTiming.nudge(5) },
          { id: "focus-procedure", label: "Focus procedure timing", onSelect: () => { this.sealTiming.focus(); this.render(); } },
          {
            id: "airlock.clean_and_inspect", bloodAction: "airlock.clean_and_inspect", bloodParameter: 0,
            label: "Lock procedure and clean seal", primary: true, disabled: !this.legal("airlock.clean_and_inspect", 0),
            onSelect: () => this.act("airlock.clean_and_inspect", this.sealTiming.quality()),
          },
        );
      }
      for (const actionId of ["airlock.isolate", "airlock.use_reserve_gas", "airlock.shorten_surface_ops"]) {
        if (this.legal(actionId)) actions.push(this.actionButton(actionId));
      }
      this.ui.setActions(actions);
    } else {
      const copy = {
        tli: ["The vehicle is configured for departure. Commit translunar injection to draw the first transit event from Blood.", ["transit.commit_tli"]],
        watch: ["One anomaly is closed. Advance the watch to reveal the second transit event.", ["transit.advance_watch"]],
        coast: ["Both transit watches are resolved. Continue the lunar coast to the capture interface.", ["transit.continue_lunar_coast"]],
        approach_capture: ["Capture quality is bounded input; propellant cost comes only from Blood.", ["approach.capture_lunar_orbit"]],
        approach_commit: ["The capture solution is accepted. Commit the landing to initialize the six descent beats.", ["approach.commit_landing"]],
      }[mode];
      content.innerHTML = `${commonTelemetry}<p class="lede">${copy[0]}</p>`;
      this.ui.setActions(copy[1].filter((id) => this.legal(id)).map((id) => this.actionButton(id, { primary: true })));
    }
  }

  startSealProcedure() {
    this.sealTiming?.destroy();
    this.sealTiming = new TimingMinigame(this, {
      x: this.scale.width * 0.67,
      y: this.scale.height * 0.48,
      width: Math.min(390, this.scale.width * 0.42),
      label: "SEAL PROCEDURE",
      onChange: () => {
        const readout = document.querySelector("#seal-procedure-readout");
        if (readout) readout.textContent = `Procedure marker ${this.sealTiming?.quality() ?? 0}/100`;
      },
    });
    this.sealStarted = true;
    this.sealTiming.startSweep();
    this.render();
  }
}

export { Phaser as TransitPhaser };