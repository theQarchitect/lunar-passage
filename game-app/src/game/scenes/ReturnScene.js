import Phaser from "phaser";
import { BaseScene } from "./BaseScene.js";
import { addDust, addFilmTreatment, addSpaceBackground, drawEarth, drawLander, drawMoon, drawSpacecraft, EASE, NOIR, updateParallax } from "../art.js";
import { formatBp, formatInteger, INPUT_HELP, outcomeCopy, RETURN_BEATS } from "../content.js";
import { ReticleMinigame, TimingMinigame } from "../ui/SkillMinigames.js";

export class ReturnScene extends BaseScene {
  constructor() { super("ReturnScene"); }

  create() {
    const controller = this.registry.get("controller");
    const phase = controller.state.phaseCode;
    if (phase === 10) { this.scene.start("DebriefScene"); return; }
    if (![8, 9].includes(phase)) { this.scene.start(controller.sceneForState); return; }
    this.baseCreate({
      title: "Ascent and Earth return",
      kicker: "QOMPUTEAI GUIDANCE · RETURN CORRIDOR",
      objective: "Fly departure, rendezvous, trans-Earth injection, entry, and recovery as distinct Blood-gated beats.",
      help: INPUT_HELP.reticle,
      ambient: "return",
    });
    this.starLayers = addSpaceBackground(this);
    this.beatLayer = this.add.container(0, 0).setDepth(10);
    this.reticle = null;
    this.timing = null;
    this.lockedQuality = null;
    this.beat = null;
    this.recovery = false;
    this.recoveryDone = false;
    addFilmTreatment(this, { grain: 0.04 });
    this.unsubscribers.push(this.controller.on("blood:accepted", (result) => {
      this.acceptedFeedback(result);
      if (result.action.code === 55) {
        this.recovery = true;
        this.playRecovery();
      } else {
        this.render();
      }
    }));
    this.events.on("update", (_time, delta) => {
      if (!this.controller.reduceMotion) updateParallax(this.starLayers, delta, [0.002, 0.007]);
    });
    this.render();
  }

  beatIndex() {
    return this.controller.state.returnStep;
  }

  cleanupBeat() {
    this.reticle?.destroy();
    this.timing?.destroy();
    this.plasma?.destroy();
    this.reticle = null;
    this.timing = null;
    this.plasma = null;
    this.beatLayer.removeAll(true);
  }

  setupBeat(index) {
    if (index === this.beat) return;
    this.cleanupBeat();
    this.beat = index;
    this.lockedQuality = null;
    const width = this.scale.width;
    const height = this.scale.height;
    if (index === 0) {
      const moon = this.add.graphics();
      moon.fillStyle(NOIR.black, 1);
      moon.fillRect(0, height * 0.78, width, height * 0.22);
      moon.lineStyle(2, NOIR.paper, 0.7);
      moon.lineBetween(0, height * 0.78, width, height * 0.78);
      const lander = drawLander(this, width * 0.30, height * 0.67, 0.8);
      const ascent = drawSpacecraft(this, width * 0.30, height * 0.52, 0.8, { red: true });
      this.beatLayer.add([moon, lander, ascent]);
      if (!this.controller.reduceMotion) {
        this.tweens.add({ targets: ascent, y: height * 0.20, x: width * 0.46, duration: this.duration(3200), ease: EASE });
      }
    } else if (index === 1) {
      const orbit = this.add.graphics();
      orbit.lineStyle(1, NOIR.rule, 0.9);
      orbit.strokeEllipse(width * 0.47, height * 0.44, width * 0.58, height * 0.38);
      orbit.lineStyle(1, NOIR.red, 0.6);
      orbit.strokeEllipse(width * 0.47, height * 0.44, width * 0.40, height * 0.25);
      const returnCraft = drawSpacecraft(this, width * 0.32, height * 0.38, 0.85);
      const ascent = drawSpacecraft(this, width * 0.58, height * 0.56, 0.65, { red: true });
      this.beatLayer.add([orbit, returnCraft, ascent]);
      if (!this.controller.reduceMotion) this.tweens.add({ targets: ascent, x: width * 0.43, y: height * 0.43, duration: this.duration(2600), ease: EASE });
      this.reticle = new ReticleMinigame(this, {
        x: width * 0.75, y: height * 0.48, radius: Math.min(112, width * 0.12),
        onChange: (quality) => this.updateReadout(quality, "RENDEZVOUS"),
      });
    } else if (index === 2) {
      const earth = drawEarth(this, width * 0.13, height * 0.38, 70, { alpha: 0.9 });
      const moon = drawMoon(this, width * 0.88, height * 0.27, 46, { alpha: 0.9 });
      const transfer = this.add.graphics();
      transfer.lineStyle(1, NOIR.rule, 0.8);
      transfer.beginPath();
      transfer.moveTo(width * 0.82, height * 0.32);
      transfer.lineTo(width * 0.18, height * 0.43);
      transfer.strokePath();
      const marker = this.add.circle(width * 0.82, height * 0.32, 6, NOIR.red);
      this.beatLayer.add([earth, moon, transfer, marker]);
      if (!this.controller.reduceMotion) this.tweens.add({ targets: marker, x: width * 0.18, y: height * 0.43, duration: this.duration(3600), ease: EASE });
      this.timing = new TimingMinigame(this, {
        x: width * 0.60, y: height * 0.62, width: Math.min(400, width * 0.48), label: "TEI BURN WINDOW",
        onChange: (quality) => this.updateReadout(quality, "TEI"),
      });
      this.timing.startSweep();
    } else if (index === 3) {
      const earth = this.add.graphics();
      earth.fillStyle(NOIR.dossier, 1);
      earth.fillCircle(width * 0.50, height * 1.02, width * 0.56);
      earth.lineStyle(3, NOIR.paper, 0.8);
      earth.beginPath();
      earth.arc(width * 0.50, height * 1.02, width * 0.56, Phaser.Math.DegToRad(205), Phaser.Math.DegToRad(335), false);
      earth.strokePath();
      const capsule = this.add.graphics();
      capsule.fillStyle(NOIR.black, 1);
      capsule.lineStyle(2, NOIR.paper, 1);
      capsule.fillTriangle(width * 0.46, height * 0.26, width * 0.54, height * 0.26, width * 0.50, height * 0.38);
      capsule.strokeTriangle(width * 0.46, height * 0.26, width * 0.54, height * 0.26, width * 0.50, height * 0.38);
      this.beatLayer.add([earth, capsule]);
      this.plasma = addDust(this, width * 0.50, height * 0.38, { quantity: 55, speed: 120, alpha: 0.55, depth: 15 });
      this.timing = new TimingMinigame(this, {
        x: width * 0.62, y: height * 0.62, width: Math.min(400, width * 0.46), label: "ENTRY CORRIDOR",
        onChange: (quality) => this.updateReadout(quality, "ENTRY"),
      });
      this.timing.startSweep({ from: 8, to: 94, duration: 1900 });
    } else if (index === 4) {
      this.drawRecoveryScene();
    }
  }

  drawRecoveryScene() {
    const width = this.scale.width;
    const height = this.scale.height;
    const sea = this.add.graphics();
    sea.fillStyle(NOIR.black, 1);
    sea.fillRect(0, height * 0.72, width, height * 0.28);
    sea.lineStyle(1, NOIR.rule, 0.9);
    for (let y = height * 0.75; y < height; y += 18) sea.lineBetween(0, y, width, y);
    const capsule = this.add.graphics();
    capsule.fillStyle(NOIR.dossier, 1);
    capsule.lineStyle(2, NOIR.paper, 1);
    capsule.fillTriangle(width * 0.45, height * 0.48, width * 0.55, height * 0.48, width * 0.50, height * 0.60);
    capsule.strokeTriangle(width * 0.45, height * 0.48, width * 0.55, height * 0.48, width * 0.50, height * 0.60);
    const chute = this.add.graphics();
    chute.lineStyle(2, NOIR.paper, 0.8);
    chute.beginPath();
    chute.arc(width * 0.50, height * 0.34, 62, Phaser.Math.DegToRad(180), Phaser.Math.DegToRad(360), false);
    chute.strokePath();
    chute.lineBetween(width * 0.44, height * 0.34, width * 0.48, height * 0.48);
    chute.lineBetween(width * 0.56, height * 0.34, width * 0.52, height * 0.48);
    this.beatLayer.add([sea, capsule, chute]);
    this.recoveryObjects = { capsule, chute };
  }

  updateReadout(quality, label) {
    const element = document.querySelector("#return-quality");
    if (element) element.textContent = `${label} solution ${quality}/100 · ${this.lockedQuality === null ? "not locked" : `locked ${this.lockedQuality}`}`;
  }

  lockQuality() {
    this.lockedQuality = this.reticle ? this.reticle.quality() : this.timing.quality();
    this.render();
  }

  focusQuality() {
    const minigame = this.reticle ?? this.timing;
    this.lockedQuality = minigame.focus();
    this.render();
  }

  nudge(dx, dy) {
    if (this.reticle) this.reticle.nudge(dx, dy);
    else this.timing?.nudge(dy || dx);
    this.lockedQuality = null;
    this.render();
  }

  qualityAction(actionId, label, primary = false) {
    const action = this.actionButton(actionId, { label, primary, disabled: this.lockedQuality === null });
    action.onSelect = () => {
      if (this.lockedQuality === null) return;
      this.act(actionId, this.lockedQuality);
    };
    return action;
  }

  render() {
    const state = this.controller.state;
    if (state.phaseCode === 10) {
      if (!this.recovery) this.go("DebriefScene");
      return;
    }
    if (![8, 9].includes(state.phaseCode)) return;
    const index = this.beatIndex();
    const copy = RETURN_BEATS[index] ?? RETURN_BEATS[0];
    this.setupBeat(index);
    this.setObjective(`Return beat · ${copy.name}: ${copy.objective}`);
    this.setHelp(copy.help);
    const content = this.ui.clearContent();
    content.innerHTML = `
      <div class="telemetry-strip">
        <div><span>Return step</span><strong>${index} / 4</strong></div>
        <div><span>Propellant</span><strong>${formatInteger(state.resources.propellantG)} g</strong></div>
        <div><span>Reserve gas</span><strong>${formatInteger(state.resources.reserveGasG)} g</strong></div>
        <div><span>Energy</span><strong>${formatInteger(state.resources.energyWh)} Wh</strong></div>
        <div><span>Hardware</span><strong>${formatBp(state.resources.hardwareBp)}</strong></div>
        <div><span>Crew</span><strong>${formatBp(state.resources.crewBp)}</strong></div>
      </div>
      <section class="skill-panel">
        <p class="eyebrow">RETURN BEAT · ${copy.name.toUpperCase()}</p>
        <p id="return-quality" class="quality-readout">${this.lockedQuality === null ? "No solution locked" : `Locked solution ${this.lockedQuality}/100`}</p>
        <p>${copy.objective}</p>
      </section>
      ${index === 0 && !this.legal("return.departure.commit") ? `<p class="inline-warning">Blood's departure gate is not satisfied. Review the margins or use the legal safe-abort path.</p>` : ""}`;
    const actions = [];
    if (index === 0) {
      actions.push(this.actionButton("return.departure.commit", { primary: true, disabled: !this.legal("return.departure.commit") }));
    } else if (index === 1) {
      actions.push(
        { id: "reticle-left", label: "Reticle left", onSelect: () => this.nudge(-14, 0) },
        { id: "reticle-right", label: "Reticle right", onSelect: () => this.nudge(14, 0) },
        { id: "reticle-up", label: "Reticle up", onSelect: () => this.nudge(0, -14) },
        { id: "reticle-down", label: "Reticle down", onSelect: () => this.nudge(0, 14) },
        { id: "focus-return", label: "Focus rendezvous solution", onSelect: () => this.focusQuality() },
        { id: "lock-return", label: "Lock rendezvous quality", onSelect: () => this.lockQuality() },
        this.qualityAction("return.ascent_rendezvous.commit", "Commit ascent rendezvous", true),
      );
    } else if (index === 2) {
      actions.push(
        { id: "tei-step-back", label: "Step burn −5", onSelect: () => this.nudge(0, -5) },
        { id: "tei-step-forward", label: "Step burn +5", onSelect: () => this.nudge(0, 5) },
        { id: "focus-return", label: "Focus TEI window", onSelect: () => this.focusQuality() },
        { id: "lock-return", label: "Lock TEI quality", onSelect: () => this.lockQuality() },
        this.qualityAction("return.tei.commit", "Commit trans-Earth injection", true),
      );
    } else if (index === 3) {
      actions.push(
        { id: "entry-step-back", label: "Step corridor −5", onSelect: () => this.nudge(0, -5) },
        { id: "entry-step-forward", label: "Step corridor +5", onSelect: () => this.nudge(0, 5) },
        { id: "focus-return", label: "Focus entry corridor", onSelect: () => this.focusQuality() },
        { id: "lock-return", label: "Lock entry quality", onSelect: () => this.lockQuality() },
        this.qualityAction("return.entry.commit", "Commit Earth entry", true),
      );
    } else if (index === 4) {
      actions.push(this.actionButton("return.recover", { primary: true, label: "Recover crew and close mission" }));
    }
    if (this.legal("mission.abort_objective")) {
      actions.push(this.actionButton("mission.abort_objective", { danger: true, label: "Safe abort / orbital abort" }));
    }
    this.ui.setActions(actions);
  }

  playRecovery() {
    this.cleanupBeat();
    this.beat = null;
    this.drawRecoveryScene();
    this.audio.play("success");
    this.setObjective("Recovery: the crew is aboard the recovery vessel. The Blood debrief is already authoritative.");
    this.ui.setContent(`
      <section class="consequence-panel">
        <p class="eyebrow">RECOVERY · BLOOD OUTCOME ${this.controller.state.latestOutcomeCode}</p>
        <h3>${outcomeCopy(this.controller.state.latestOutcomeCode)}</h3>
        <p>The recovery visual is skippable and does not delay or alter the debrief.</p>
      </section>`);
    this.ui.setActions([{ id: "skip-recovery", label: "Skip to debrief", primary: true, onSelect: () => this.finishRecovery() }]);
    if (!this.controller.reduceMotion && this.recoveryObjects) {
      this.tweens.add({
        targets: [this.recoveryObjects.capsule, this.recoveryObjects.chute],
        y: this.scale.height * 0.20,
        duration: this.duration(3000),
        ease: EASE,
      });
    }
    this.time.delayedCall(this.duration(3400), () => this.finishRecovery());
  }

  finishRecovery() {
    if (this.recoveryDone) return;
    this.recoveryDone = true;
    this.go("DebriefScene");
  }
}

export { Phaser as ReturnPhaser };