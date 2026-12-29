import { BaseScene } from "./BaseScene.js";
import { addDust, addFilmTreatment, addSpaceBackground, EASE, NOIR } from "../art.js";
import { formatBp, formatInteger, outcomeCopy } from "../content.js";
import { TimingMinigame } from "../ui/SkillMinigames.js";

export class AirlockScene extends BaseScene {
  constructor() { super("AirlockScene"); }

  create() {
    const controller = this.registry.get("controller");
    if (controller.state.phaseCode !== 7) {
      this.scene.start(controller.sceneForState);
      return;
    }
    this.baseCreate({
      title: "Airlock event",
      kicker: "QOMPUTEAI DIAGNOSTICS · PRESSURE BOUNDARY",
      objective: "Resolve the post-EVA seal contamination without hiding its gas, hardware, schedule, or science consequences.",
      help: "Clean and inspect uses a procedure-quality input. The other Blood responses are immediate. The cutaway is presentation only.",
      ambient: "airlock",
    });
    const width = this.scale.width;
    const height = this.scale.height;
    this.starLayers = addSpaceBackground(this, { near: false, far: true });
    this.cutaway = this.add.graphics().setDepth(10);
    this.pressureText = this.add.text(width * 0.17, height * 0.17, "", {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "13px", color: "#ff7567", lineSpacing: 6,
    }).setDepth(12);
    this.leakParticles = addDust(this, width * 0.47, height * 0.47, { quantity: 24, speed: 38, alpha: 0.4, depth: 14 });
    addFilmTreatment(this, { grain: 0.05 });
    this.procedure = null;
    this.resolved = false;
    this.resolutionResult = null;
    this.unsubscribers.push(this.controller.on("blood:accepted", (result) => {
      if (result.action.code >= 47 && result.action.code <= 50) {
        this.resolved = true;
        this.resolutionResult = result;
        this.procedure?.destroy();
        this.procedure = null;
        this.leakParticles?.destroy();
        this.leakParticles = null;
        this.acceptedFeedback(result);
        this.drawCutaway();
        this.render();
      }
    }));
    this.drawCutaway();
    this.render();
  }

  drawCutaway() {
    const g = this.cutaway;
    g.clear();
    const width = this.scale.width;
    const height = this.scale.height;
    const x = width * 0.16;
    const y = height * 0.25;
    const w = width * 0.62;
    const h = height * 0.48;
    g.fillStyle(NOIR.dossier, 0.98);
    g.fillRect(x, y, w, h);
    g.lineStyle(2, NOIR.paper, 0.9);
    g.strokeRect(x, y, w, h);
    g.lineStyle(3, NOIR.paper, 0.9);
    g.lineBetween(x + w * 0.48, y, x + w * 0.48, y + h);
    g.lineBetween(x + w * 0.74, y, x + w * 0.74, y + h);
    g.lineStyle(1, NOIR.rule, 0.6);
    for (let offset = 26; offset < w; offset += 42) {
      g.lineBetween(x + offset, y, x + offset, y + h);
      g.lineBetween(x, y + offset * 0.45, x + w, y + offset * 0.45);
    }
    // Crew inside the pressure shell.
    for (const [cx, cy] of [[0.20, 0.66], [0.31, 0.66], [0.59, 0.66]]) {
      g.fillStyle(NOIR.black, 1);
      g.fillCircle(x + w * cx, y + h * cy, 16);
      g.lineStyle(2, NOIR.paper, 0.9);
      g.strokeCircle(x + w * cx, y + h * cy, 16);
      g.fillStyle(NOIR.paper, 0.8);
      g.fillRect(x + w * cx - 9, y + h * cy + 18, 18, 30);
    }
    // Outer hatch, inner hatch, and the failed seal boundary.
    g.lineStyle(3, NOIR.dim, 1);
    g.strokeRect(x + w * 0.54, y + h * 0.18, w * 0.14, h * 0.62);
    g.strokeRect(x + w * 0.80, y + h * 0.18, w * 0.14, h * 0.62);
    g.lineStyle(4, this.resolved ? NOIR.paper : NOIR.red, 1);
    g.lineBetween(x + w * 0.74, y + h * 0.20, x + w * 0.74, y + h * 0.80);
    if (!this.resolved) {
      g.lineStyle(2, NOIR.red, 0.9);
      for (let index = 0; index < 6; index += 1) {
        const ly = y + h * (0.22 + index * 0.105);
        g.lineBetween(x + w * 0.74, ly, x + w * 0.79 + index * 2, ly - 10);
      }
    }
    g.fillStyle(NOIR.paper, 0.8);
    g.fillTriangle(x + w * 0.92, y + h * 0.18, x + w * 0.96, y + h * 0.30, x + w * 0.89, y + h * 0.30);
    this.pressureText.setText([
      `CABIN PRESSURE ${this.controller.state.airlock.pressureKpa} kPa`,
      `DUST LOAD ${this.controller.state.resources.dustPpm} ppm`,
      `HARDWARE ${formatBp(this.controller.state.resources.hardwareBp)}`,
      `SEAL ${this.resolved ? "BOUNDARY RESTORED" : "CONTAMINATION PATH"}`,
    ]);
  }

  startProcedure() {
    this.procedure?.destroy();
    this.procedure = new TimingMinigame(this, {
      x: this.scale.width * 0.62,
      y: this.scale.height * 0.65,
      width: Math.min(390, this.scale.width * 0.42),
      label: "SEAL INSPECTION",
      onChange: (quality) => {
        const readout = document.querySelector("#airlock-procedure-quality");
        if (readout) readout.textContent = `Inspection input ${quality}/100`;
      },
    });
    this.procedure.startSweep();
    this.render();
  }

  render() {
    const state = this.controller.state;
    if (![7, 8, 9].includes(state.phaseCode)) return;
    if ((state.phaseCode === 8 || state.phaseCode === 9) && !this.resolved) {
      this.go("ReturnScene");
      return;
    }
    this.drawCutaway();
    const content = this.ui.clearContent();
    const result = this.resolutionResult;
    content.innerHTML = `
      <div class="telemetry-strip">
        <div><span>Pressure</span><strong>${state.airlock.pressureKpa} kPa</strong></div>
        <div><span>Reserve gas</span><strong>${formatInteger(state.resources.reserveGasG)} g</strong></div>
        <div><span>Dust</span><strong>${formatInteger(state.resources.dustPpm)} ppm</strong></div>
        <div><span>Hardware</span><strong>${formatBp(state.resources.hardwareBp)}</strong></div>
        <div><span>Crew</span><strong>${formatBp(state.resources.crewBp)}</strong></div>
      </div>
      ${this.resolved ? `<section class="consequence-panel">
        <p class="eyebrow">BLOOD RESOLUTION · OUTCOME ${result.state.latestOutcomeCode}</p>
        <h3>${outcomeCopy(result.state.latestOutcomeCode)}</h3>
        <p>Pressure ${state.airlock.pressureKpa} kPa · reserve gas ${formatInteger(state.resources.reserveGasG)} g · hardware ${formatBp(state.resources.hardwareBp)} · science ${formatInteger(state.resources.sciencePoints)} points · schedule ${state.resources.scheduleDays} days.</p>
      </section>` : `<section class="danger-panel">
        <p class="eyebrow">SEAL CONTAMINATION · UNRESOLVED</p>
        <h3>The outer seal did not hold its pressure boundary</h3>
        <p>Choose a measured inspection or an immediate containment response. Every response is legal only if Blood currently allows it.</p>
        ${this.procedure ? `<p id="airlock-procedure-quality" class="quality-readout">Inspection input ${this.procedure.quality()}/100</p>` : ""}
      </section>`}`;
    if (this.resolved) {
      this.ui.setActions([
        { id: "continue-return", label: "Continue to ascent and return", primary: true, onSelect: () => this.go("ReturnScene") },
      ]);
      return;
    }
    const actions = [];
    if (!this.procedure) {
      actions.push({ id: "start-airlock-procedure", label: "Start clean-and-inspect procedure", primary: true, disabled: !this.legal("airlock.clean_and_inspect", 0), onSelect: () => this.startProcedure() });
    } else {
      actions.push(
        { id: "procedure-step-back", label: "Procedure step −5", onSelect: () => this.procedure.nudge(-5) },
        { id: "procedure-step-forward", label: "Procedure step +5", onSelect: () => this.procedure.nudge(5) },
        { id: "focus-procedure", label: "Focus inspection timing", onSelect: () => { this.procedure.focus(); this.render(); } },
        {
          id: "airlock.clean_and_inspect", bloodAction: "airlock.clean_and_inspect", bloodParameter: 0,
          label: "Lock inspection and clean seal", primary: true, disabled: !this.legal("airlock.clean_and_inspect", 0),
          onSelect: () => this.act("airlock.clean_and_inspect", this.procedure.quality()),
        },
      );
    }
    for (const actionId of ["airlock.isolate", "airlock.use_reserve_gas", "airlock.shorten_surface_ops"]) {
      if (this.legal(actionId)) actions.push(this.actionButton(actionId));
    }
    this.ui.setActions(actions);
    if (!this.controller.reduceMotion && !this.resolved) {
      this.tweens.add({ targets: this.cutaway, alpha: 0.82, duration: this.duration(700), yoyo: true, repeat: 2, ease: EASE });
    }
  }
}

export { NOIR as AIRLOCK_NOIR };