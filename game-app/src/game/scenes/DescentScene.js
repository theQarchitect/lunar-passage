import Phaser from "phaser";
import { BaseScene } from "./BaseScene.js";
import { addDust, addFilmTreatment, addSpaceBackground, drawLander, EASE, ensureNoirTextures, NOIR } from "../art.js";
import { DESCENT_BEATS, formatBp, formatInteger, INPUT_HELP, LANDING_LABELS } from "../content.js";
import { TimingMinigame } from "../ui/SkillMinigames.js";

export class DescentScene extends BaseScene {
  constructor() { super("DescentScene"); }

  create() {
    const controller = this.registry.get("controller");
    if (controller.state.phaseCode !== 5) {
      this.scene.start(controller.sceneForState);
      return;
    }
    this.baseCreate({
      title: "Powered descent",
      kicker: "QOMPUTEAI GUIDANCE · SIX DESCENT BEATS",
      objective: "Fly six interactive descent beats. Blood alone sets resources, landing quality, abort, and outcome.",
      help: INPUT_HELP.global,
      ambient: "descent",
    });
    ensureNoirTextures(this);
    const width = this.scale.width;
    const height = this.scale.height;
    this.starLayers = addSpaceBackground(this, { near: false, far: true });
    this.terrain = this.add.image(width / 2, height * 0.88, "lp-terrain").setDisplaySize(width, height * 0.34).setDepth(4);
    this.lander = drawLander(this, width * 0.50, height * 0.34, Math.max(0.9, Math.min(1.35, width / 1000)));
    this.lander.setDepth(12);
    this.engineGlow = this.add.graphics().setDepth(11);
    this.beatLayer = this.add.container(0, 0).setDepth(15);
    this.instrumentText = this.add.text(width * 0.06, height * 0.12, "", {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "12px", color: "#f0eadc", lineSpacing: 6,
    }).setDepth(20);
    this.beatLabel = this.add.text(width * 0.5, height * 0.10, "", {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "13px", color: "#ff7567", letterSpacing: 3,
    }).setOrigin(0.5).setDepth(20);
    addFilmTreatment(this, { grain: 0.045 });
    this.beat = null;
    this.timing = null;
    this.descentQuality = null;
    this.lane = 1;
    this.thrustHeld = false;
    this.dustEmitter = null;
    this.unsubscribers.push(this.controller.on("blood:accepted", (result) => {
      this.acceptedFeedback(result);
      this.render();
    }));
    this.bindDomKey("space", (event) => this.spaceDown(event), { preventDefault: false, allowButtonTarget: false });
    this.bindDomKeyUp("space", (event) => this.spaceUp(event), { preventDefault: false, allowButtonTarget: false });
    this.bindDomKey("arrowleft", () => this.lateral(-1));
    this.bindDomKey("arrowright", () => this.lateral(1));
    this.bindDomKey("arrowup", () => this.vertical(-1));
    this.bindDomKey("arrowdown", () => this.vertical(1));
    this.events.on("update", (_time, delta) => {
      if (this.controller.reduceMotion) return;
      this.starLayers.forEach((layer) => { layer.tilePositionX += delta * 0.002; });
      if (this.thrustHeld && this.timing && this.beat === 2) {
        this.timing.setPosition(this.timing.position + delta * 0.035);
        this.descentQuality = this.timing.quality();
      }
      if (this.lander && this.beat >= 2) {
        this.engineGlow.clear();
        const flame = this.thrustHeld ? 26 : 12;
        this.engineGlow.fillStyle(NOIR.paper, this.thrustHeld ? 0.75 : 0.28);
        this.engineGlow.fillTriangle(this.lander.x - 9, this.lander.y + 28, this.lander.x + 9, this.lander.y + 28, this.lander.x, this.lander.y + 28 + flame);
        this.engineGlow.fillStyle(NOIR.red, 0.7);
        this.engineGlow.fillTriangle(this.lander.x - 4, this.lander.y + 29, this.lander.x + 4, this.lander.y + 29, this.lander.x, this.lander.y + 28 + flame * 0.65);
      }
    });
    this.render();
  }

  cleanupBeat() {
    this.timing?.destroy();
    this.timing = null;
    this.beatLayer?.removeAll(true);
    this.dustEmitter?.destroy();
    this.dustEmitter = null;
  }

  setupBeat(beat) {
    if (beat === this.beat) return;
    this.cleanupBeat();
    this.beat = beat;
    this.descentQuality = null;
    this.thrustHeld = false;
    this.lane = 1;
    const width = this.scale.width;
    const height = this.scale.height;
    const y = height * 0.60;
    if (beat === 1) {
      for (const [target, x, actionId] of [["PRIMARY", width * 0.40, "descent.target.primary"], ["ALTERNATE", width * 0.66, "descent.target.alternate"]]) {
        const zone = this.add.zone(x, height * 0.76, 170, 82).setInteractive({ useHandCursor: true });
        const graphics = this.add.graphics();
        graphics.lineStyle(2, target === "PRIMARY" ? NOIR.paper : NOIR.red, 0.85);
        graphics.strokeEllipse(x, height * 0.76, 145, 44);
        graphics.lineStyle(1, NOIR.rule, 0.8);
        graphics.strokeEllipse(x, height * 0.76, 105, 28);
        const label = this.add.text(x, height * 0.76 - 42, `${target} TARGET`, {
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "11px", color: target === "PRIMARY" ? "#f0eadc" : "#ff7567",
        }).setOrigin(0.5);
        zone.on("pointerdown", () => {
          if (this.legal(actionId)) this.act(actionId);
        });
        this.beatLayer.add([graphics, label, zone]);
      }
    } else if (beat === 2) {
      this.timing = new TimingMinigame(this, {
        x: width * 0.50, y, width: Math.min(430, width * 0.56), label: "THROTTLE BAND", band: 22,
        onChange: (quality) => this.updateQualityReadout("throttle", quality),
      });
      this.timing.setPosition(8);
      this.timing.setTarget(64, 22);
      this.timing.startTargetDrift({ from: 54, to: 74, duration: 3000 });
    } else if (beat === 3) {
      this.drawBoulders();
    } else if (beat === 4) {
      this.timing = new TimingMinigame(this, {
        x: width * 0.50, y, width: Math.min(430, width * 0.56), label: "LATERAL DRIFT", band: 18,
        onChange: (quality) => this.updateQualityReadout("drift", quality),
      });
      this.timing.setPosition(20);
      this.timing.setTarget(50, 18);
    } else if (beat === 5) {
      this.timing = new TimingMinigame(this, {
        x: width * 0.50, y, width: Math.min(430, width * 0.56), label: "DESCENT RATE IN DUST", band: 24,
        onChange: (quality) => {
          this.updateQualityReadout("dust", quality);
          this.dustEmitter?.setAlpha?.(1);
        },
      });
      this.timing.setPosition(78);
      this.timing.setTarget(48, 24);
      this.dustEmitter = addDust(this, width * 0.50, height * 0.73, { quantity: 70, speed: 90, alpha: 0.55, depth: 18 });
    } else if (beat === 6) {
      this.timing = new TimingMinigame(this, {
        x: width * 0.50, y, width: Math.min(430, width * 0.56), label: "TOUCHDOWN WINDOW", band: 20,
        onChange: (quality) => this.updateQualityReadout("touchdown", quality),
      });
      this.timing.setTarget(72, 20);
      this.timing.startSweep({ from: 5, to: 96, duration: 2100 });
    }
    if (!this.controller.reduceMotion) {
      this.tweens.add({
        targets: this.lander,
        y: height * (0.28 + beat * 0.045),
        duration: this.duration(900),
        ease: EASE,
      });
    }
  }

  updateQualityReadout(kind, quality) {
    const element = document.querySelector(`#${kind}-quality`);
    if (element) element.textContent = `Current ${kind} input ${quality}/100`;
  }

  qualityAction(actionId, label, primary = false) {
    const action = this.actionButton(actionId, { label, primary, disabled: this.descentQuality === null });
    action.onSelect = () => {
      if (this.descentQuality === null) return;
      this.act(actionId, this.descentQuality);
    };
    return action;
  }

  drawBoulders() {
    const width = this.scale.width;
    const height = this.scale.height;
    const laneX = [width * 0.34, width * 0.50, width * 0.66];
    const boulders = [0, 2];
    for (const lane of boulders) {
      const graphics = this.add.graphics();
      const x = laneX[lane];
      const y = height * 0.72;
      graphics.fillStyle(NOIR.black, 1);
      graphics.lineStyle(2, NOIR.paper, 0.85);
      graphics.beginPath();
      graphics.moveTo(x - 36, y + 14);
      graphics.lineTo(x - 24, y - 17);
      graphics.lineTo(x - 4, y - 29);
      graphics.lineTo(x + 27, y - 12);
      graphics.lineTo(x + 38, y + 16);
      graphics.closePath();
      graphics.fillPath();
      graphics.strokePath();
      this.beatLayer.add(graphics);
    }
    for (let lane = 0; lane < 3; lane += 1) {
      const zone = this.add.zone(laneX[lane], height * 0.62, 130, 180).setInteractive({ useHandCursor: true });
      zone.on("pointerdown", () => { this.lane = lane; this.descentQuality = this.laneQuality(); this.render(); });
      this.beatLayer.add(zone);
    }
    this.laneMarker = this.add.graphics();
    this.beatLayer.add(this.laneMarker);
    this.drawLaneMarker();
  }

  drawLaneMarker() {
    if (!this.laneMarker) return;
    const width = this.scale.width;
    const laneX = [width * 0.34, width * 0.50, width * 0.66];
    this.laneMarker.clear();
    this.laneMarker.lineStyle(2, NOIR.red, 1);
    this.laneMarker.strokeCircle(laneX[this.lane], this.scale.height * 0.57, 28);
    this.lander.x = laneX[this.lane];
    const quality = this.laneQuality();
    const readout = document.querySelector("#hazard-quality");
    if (readout) readout.textContent = `${quality >= 80 ? "Clear corridor" : quality >= 40 ? "Near-miss projected" : "Boulder intercept projected"} · clearance input ${quality}/100`;
  }

  laneQuality() {
    return this.lane === 1 ? 100 : 35;
  }

  lateral(direction) {
    if (this.beat === 3) {
      this.lane = Math.max(0, Math.min(2, this.lane + direction));
      this.descentQuality = this.laneQuality();
      this.audio.play("servo");
      this.drawLaneMarker();
      this.render();
    } else if (this.beat === 4 && this.timing) {
      this.timing.nudge(direction * 8);
      this.descentQuality = this.timing.quality();
      this.render();
    }
  }

  vertical(direction) {
    if (this.beat === 5 && this.timing) {
      this.timing.nudge(direction * 6);
      this.descentQuality = this.timing.quality();
      this.render();
    }
  }

  spaceDown(event) {
    if (this.beat === 2 && this.timing) {
      event?.preventDefault();
      this.thrustHeld = true;
      this.descentQuality = this.timing.quality();
    } else if (this.beat === 6) {
      event?.preventDefault();
      this.commitTouchdown();
    }
  }

  spaceUp(event) {
    if (this.beat === 2 && this.thrustHeld) {
      event?.preventDefault();
      this.thrustHeld = false;
      this.descentQuality = this.timing.quality();
      this.audio.play("servo");
      this.render();
    }
  }

  commitTouchdown() {
    if (!this.timing || !this.legal("descent.commit.touchdown")) return;
    this.act("descent.commit.touchdown", this.timing.quality());
  }

  bindHoldButton(id, onDown, onUp) {
    const entry = this.ui.actions.get(id);
    if (!entry) return;
    const button = entry.button;
    button.addEventListener("pointerdown", (event) => { event.preventDefault(); onDown(); });
    button.addEventListener("pointerup", (event) => { event.preventDefault(); onUp(); });
    button.addEventListener("pointerleave", () => { if (this.thrustHeld) onUp(); });
  }

  render() {
    const state = this.controller.state;
    if (state.phaseCode === 6) { this.go("EvaScene"); return; }
    if (state.phaseCode === 8 || state.phaseCode === 9) { this.go("ReturnScene"); return; }
    if (state.phaseCode !== 5) return;
    const beat = state.substate;
    const copy = DESCENT_BEATS[beat];
    if (!copy) return;
    this.setupBeat(beat);
    this.setObjective(`Beat ${beat}/6 · ${copy.name}: ${copy.objective}`);
    this.setHelp(copy.help);
    const content = this.ui.clearContent();
    const measured = this.descentQuality === null
      ? "No control input locked"
      : beat === 3
        ? `${this.descentQuality >= 80 ? "Clear corridor" : this.descentQuality >= 40 ? "Near-miss projected" : "Boulder intercept projected"} · clearance input ${this.descentQuality}/100`
        : `Measured control input ${this.descentQuality}/100`;
    content.innerHTML = `
      <div class="telemetry-strip descent-telemetry">
        <div><span>Altitude</span><strong>${formatInteger(state.descent.altitudeM)} m</strong></div>
        <div><span>Vertical speed</span><strong>${(state.descent.verticalSpeedCmS / 100).toFixed(2)} m/s</strong></div>
        <div><span>Horizontal speed</span><strong>${(state.descent.horizontalSpeedCmS / 100).toFixed(2)} m/s</strong></div>
        <div><span>Guidance</span><strong>${formatBp(state.descent.guidanceBp)}</strong></div>
        <div><span>Target quality</span><strong>${formatBp(state.descent.targetQualityBp)}</strong></div>
        <div><span>Leg load</span><strong>${formatBp(state.descent.legLoadBp)}</strong></div>
      </div>
      <section class="skill-panel">
        <p class="eyebrow">DESCENT BEAT ${beat} / 6 · ${copy.name.toUpperCase()}</p>
        <p id="${["", "target", "throttle", "hazard", "drift", "dust", "touchdown"][beat]}-quality" class="quality-readout">${measured}</p>
        <p>${copy.objective}</p>
      </section>`;
    let actions = [];
    if (beat === 1) {
      actions = [
        this.actionButton("descent.target.primary", { primary: true }),
        this.actionButton("descent.target.alternate"),
      ];
    } else if (beat === 2) {
      actions = [
        { id: "hold-thrust", label: "Hold thrust · Space", primary: true, onSelect: () => {} },
        { id: "thrust-step-down", label: "Step thrust −5", onSelect: () => { this.timing.nudge(-5); this.descentQuality = this.timing.quality(); this.render(); } },
        { id: "thrust-step-up", label: "Step thrust +5", onSelect: () => { this.timing.nudge(5); this.descentQuality = this.timing.quality(); this.render(); } },
        { id: "focus-throttle", label: "Focus throttle band", onSelect: () => { this.descentQuality = this.timing.focus(); this.render(); } },
        this.qualityAction("descent.braking.efficient", "Efficient braking"),
        this.qualityAction("descent.braking.balanced", "Balanced braking"),
        this.qualityAction("descent.braking.conservative", "Conservative braking"),
      ];
    } else if (beat === 3) {
      actions = [
        { id: "lane-left", label: "Move left", onSelect: () => this.lateral(-1) },
        { id: "lane-right", label: "Move right", onSelect: () => this.lateral(1) },
        { id: "focus-lane", label: "Plot clear lane", onSelect: () => { this.lane = 1; this.descentQuality = 100; this.drawLaneMarker(); this.render(); } },
        this.qualityAction("descent.hazard.divert", "Divert around field", true),
        this.actionButton("descent.hazard.scan", { label: "Scan hazards" }),
        this.qualityAction("descent.hazard.continue_primary", "Continue primary corridor"),
      ];
    } else if (beat === 4) {
      actions = [
        { id: "drift-left", label: "Correct left", onSelect: () => this.lateral(-1) },
        { id: "drift-right", label: "Correct right", onSelect: () => this.lateral(1) },
        { id: "focus-drift", label: "Focus zero drift", onSelect: () => { this.descentQuality = this.timing.focus(); this.render(); } },
        this.qualityAction("descent.approach.correct_drift", "Correct lateral drift", true),
        this.qualityAction("descent.approach.vertical_priority", "Prioritize vertical speed"),
        this.actionButton("descent.approach.preserve_propellant", { label: "Preserve propellant" }),
      ];
    } else if (beat === 5) {
      actions = [
        { id: "rate-down", label: "Reduce rate", onSelect: () => this.vertical(-1) },
        { id: "rate-up", label: "Increase rate", onSelect: () => this.vertical(1) },
        { id: "focus-dust", label: "Focus clear-rate band", onSelect: () => { this.descentQuality = this.timing.focus(); this.render(); } },
        this.qualityAction("descent.dust.trust_inertial", "Trust inertial guidance"),
        this.qualityAction("descent.dust.reduce_rate", "Reduce descent rate", true),
        this.qualityAction("descent.dust.shift_clear", "Shift to clear terrain"),
      ];
    } else if (beat === 6) {
      actions = [
        { id: "touchdown-step-back", label: "Step marker −5", onSelect: () => { this.timing.nudge(-5); this.descentQuality = this.timing.quality(); this.render(); } },
        { id: "touchdown-step-forward", label: "Step marker +5", onSelect: () => { this.timing.nudge(5); this.descentQuality = this.timing.quality(); this.render(); } },
        { id: "focus-touchdown", label: "Stabilize and focus touchdown", onSelect: () => { this.descentQuality = this.timing.focus(); this.render(); } },
        {
          id: "descent.commit.touchdown", bloodAction: "descent.commit.touchdown", bloodParameter: this.timing.quality(),
          label: "Touchdown · Space", primary: true, disabled: !this.legal("descent.commit.touchdown"),
          onSelect: () => this.commitTouchdown(),
        },
        this.qualityAction("descent.commit.final_correction", "Make final correction"),
      ];
    }
    if (this.legal("descent.abort")) actions.push(this.actionButton("descent.abort", { danger: true }));
    this.ui.setActions(actions);
    this.instrumentText.setText([
      `ALT ${String(state.descent.altitudeM).padStart(5, "0")} M`,
      `V/S ${(state.descent.verticalSpeedCmS / 100).toFixed(2)} M/S`,
      `H/S ${(state.descent.horizontalSpeedCmS / 100).toFixed(2)} M/S`,
      `GUIDE ${formatBp(state.descent.guidanceBp)}`,
      `LANDING ${LANDING_LABELS[state.descent.landingQuality] ?? state.descent.landingQuality}`,
    ]);
    this.beatLabel.setText(`BEAT ${beat} / 6 · ${copy.name.toUpperCase()}`);
    if (beat === 2) {
      this.bindHoldButton("hold-thrust", () => { this.thrustHeld = true; }, () => this.spaceUp());
    }
  }
}

export { Phaser as DescentPhaser };