import Phaser from "phaser";
import { BaseScene } from "./BaseScene.js";
import { addDust, addFilmTreatment, addSpaceBackground, EASE, NOIR, updateParallax } from "../art.js";

export class LaunchScene extends BaseScene {
  constructor() { super("LaunchScene"); }

  create() {
    const controller = this.registry.get("controller");
    const startPhase = controller.state.phaseCode;
    if (startPhase === 3) {
      this.scene.start("TransitScene");
      return;
    }
    if (startPhase !== 2 && startPhase !== 3) {
      this.scene.start(controller.sceneForState);
      return;
    }
    this.baseCreate({
      title: "Launch checkout",
      kicker: "ASCENT · IGNITION · STAGE SEPARATION · TLI HANDOFF",
      objective: "Complete the Blood launch checkout, then ride the ascent cinematic to the translunar injection handoff.",
      help: "Launch checkout is the only Blood action in this scene. The cinematic is skippable and never gates the accepted state.",
      ambient: "launch",
    });
    const width = this.scale.width;
    const height = this.scale.height;
    this.starLayers = addSpaceBackground(this, { near: false, far: true });
    this.ground = this.add.graphics();
    this.ground.fillStyle(NOIR.black, 1);
    this.ground.fillRect(0, height * 0.80, width, height * 0.2);
    this.ground.lineStyle(2, NOIR.paper, 0.65);
    this.ground.lineBetween(0, height * 0.80, width, height * 0.80);
    this.ground.lineStyle(1, NOIR.rule, 0.8);
    for (let x = 0; x < width; x += 44) this.ground.lineBetween(x, height * 0.80, x + 22, height * 0.84);
    const padX = width * 0.5;
    const padY = height * 0.75;
    this.tower = this.add.graphics();
    this.tower.lineStyle(3, NOIR.rule, 0.9);
    this.tower.lineBetween(padX - 72, padY + 30, padX - 72, padY - 180);
    this.tower.lineBetween(padX - 72, padY - 180, padX - 38, padY - 152);
    for (let y = padY - 160; y < padY + 20; y += 24) this.tower.lineBetween(padX - 72, y, padX - 48, y + 18);
    this.rocket = this.createRocket(padX, padY - 74);
    this.rocket.container.setDepth(12);
    this.status = this.add.text(width * 0.5, height * 0.14, "VEHICLE ON INTERNAL POWER · CHECKOUT PENDING", {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "13px", color: "#f0eadc", letterSpacing: 2,
    }).setOrigin(0.5).setDepth(10);
    this.tlLabel = this.add.text(width * 0.5, height * 0.20, "TLI HANDOFF · INERTIAL SOLUTION NOT YET COMMITTED", {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "11px", color: "#aaa59a",
    }).setOrigin(0.5).setDepth(10);
    addFilmTreatment(this, { grain: 0.04 });
    this.cinematicRunning = false;
    this.cinematicDone = false;
    this.ui.setContent(`
      <div class="checkout-grid">
        <div><span>Protocol</span><strong>v3</strong></div>
        <div><span>Expected revision</span><strong>${this.controller.revision}</strong></div>
        <div><span>Action</span><strong>launch.checkout</strong></div>
        <div><span>Animation authority</span><strong>Presentation only</strong></div>
      </div>
      <p class="lede">Checkout releases the clamps and hands the accepted mission to ascent. Skip the visual sequence at any time; Blood has already recorded the command.</p>`);
    this.renderActions();
    this.bindDomKey("s", () => { if (this.cinematicRunning) this.finishCinematic(); });
    this.bindDomKey("escape", () => { if (this.cinematicRunning) this.finishCinematic(); });
    this.events.on("update", (_time, delta) => {
      if (this.cinematicRunning && !this.controller.reduceMotion) updateParallax(this.starLayers, delta, [0.01, 0.04]);
    });
  }

  createRocket(x, y) {
    const container = this.add.container(x, y);
    const lower = this.add.graphics();
    lower.fillStyle(NOIR.dossier, 1);
    lower.lineStyle(2, NOIR.paper, 0.9);
    lower.fillRect(-22, 10, 44, 86);
    lower.strokeRect(-22, 10, 44, 86);
    lower.lineStyle(1, NOIR.rule, 1);
    for (let lineY = 28; lineY < 90; lineY += 18) lower.lineBetween(-22, lineY, 22, lineY);
    const upper = this.add.graphics();
    upper.fillStyle(NOIR.black, 1);
    upper.lineStyle(2, NOIR.paper, 1);
    upper.beginPath();
    upper.moveTo(-22, 12);
    upper.lineTo(-18, -58);
    upper.lineTo(0, -94);
    upper.lineTo(18, -58);
    upper.lineTo(22, 12);
    upper.closePath();
    upper.fillPath();
    upper.strokePath();
    upper.fillStyle(NOIR.red, 1);
    upper.fillRect(-3, -52, 6, 42);
    const flame = this.add.graphics();
    flame.fillStyle(NOIR.paper, 0.9);
    flame.fillTriangle(-15, 96, 15, 96, 0, 146);
    flame.fillStyle(NOIR.red, 0.9);
    flame.fillTriangle(-7, 96, 7, 96, 0, 126);
    flame.setVisible(false);
    const engine = this.add.graphics();
    engine.fillStyle(NOIR.rule, 1);
    engine.fillTriangle(-15, 94, 15, 94, 9, 106);
    engine.fillTriangle(-15, 94, 15, 94, -9, 106);
    container.add([flame, lower, upper, engine]);
    return { container, lower, upper, flame, engine };
  }

  renderActions() {
    if (!this.cinematicRunning) {
      const checkoutAction = this.actionButton("launch.checkout", { primary: true, label: "Complete launch checkout" });
      checkoutAction.onSelect = () => this.checkout(false);
      this.ui.setActions([
        checkoutAction,
        {
          id: "checkout-and-skip", label: "Checkout and skip cinematic",
          onSelect: () => this.checkout(true),
        },
      ]);
    } else {
      this.ui.setActions([
        { id: "skip-launch", label: "Skip cinematic · S / Esc", primary: true, onSelect: () => this.finishCinematic() },
      ]);
    }
  }

  checkout(skipAfter = false) {
    if (this.cinematicRunning || this.cinematicDone) return;
    const result = this.act("launch.checkout");
    if (!result.accepted) return;
    this.acceptedFeedback(result, "Ascent visual sequence started; it does not gate state.");
    this.cinematicRunning = true;
    this.audio.play("ignition");
    this.renderActions();
    if (skipAfter || this.controller.reduceMotion || this.duration(1000) === 0) {
      this.finishCinematic();
      return;
    }
    this.playCinematic();
  }

  playCinematic() {
    const duration = (value) => this.duration(value);
    this.rocket.flame.setVisible(true);
    this.status.setText("IGNITION · HOLDDOWN RELEASE");
    this.cameras.main.shake(duration(900), 0.0035, true);
    addDust(this, this.rocket.container.x, this.rocket.container.y + 100, { quantity: 45, speed: 85, alpha: 0.45, depth: 8 });
    this.tweens.add({
      targets: this.rocket.container,
      y: this.scale.height * 0.48,
      duration: duration(2800),
      delay: duration(700),
      ease: EASE,
    });
    this.tweens.add({
      targets: this.rocket.flame,
      scaleY: 1.35,
      scaleX: 0.82,
      duration: duration(180),
      yoyo: true,
      repeat: Math.max(1, Math.floor(2600 / Math.max(180, duration(180)))),
      ease: "Sine.easeInOut",
    });
    this.time.delayedCall(duration(3500), () => {
      if (!this.cinematicRunning) return;
      this.status.setText("STAGING · ASCENT BUS SEPARATION");
      this.audio.play("stage");
      this.tweens.add({
        targets: this.rocket.lower,
        x: -45,
        y: 170,
        rotation: -0.18,
        alpha: 0,
        duration: duration(1800),
        ease: EASE,
      });
      this.tweens.add({
        targets: this.rocket.container,
        y: this.scale.height * 0.18,
        duration: duration(2100),
        ease: EASE,
      });
      this.tweens.add({
        targets: this.rocket.upper,
        x: 22,
        duration: duration(1600),
        ease: EASE,
      });
    });
    this.time.delayedCall(duration(5700), () => {
      if (!this.cinematicRunning) return;
      this.status.setText("STARFIELD TRANSFER · TLI SOLUTION READY FOR COMMIT");
      this.tlLabel.setText("HANDOFF TO TRANSLUNAR TRANSIT · ACTION 11 AVAILABLE THERE");
      this.tlLabel.setColor("#ff7567");
      this.cameras.main.flash(duration(500), 240, 234, 220, false);
    });
    this.time.delayedCall(duration(6900), () => this.finishCinematic());
  }

  finishCinematic() {
    if (this.cinematicDone && this.tliReady) return;
    this.cinematicDone = true;
    this.cinematicRunning = false;
    this.tliReady = true;
    this.status.setText("ASCENT BUS IN TRANSFER · TLI SOLUTION READY");
    this.tlLabel.setText("COMMIT ACTION 11 TO BEGIN THE TRANSLUNAR COAST");
    this.tlLabel.setColor("#ff7567");
    this.renderTliActions();
  }

  renderTliActions() {
    this.ui.setContent(`
      <div class="checkout-grid">
        <div><span>Ascent</span><strong>Complete</strong></div>
        <div><span>Stage separation</span><strong>Confirmed</strong></div>
        <div><span>TLI action</span><strong>transit.commit_tli</strong></div>
        <div><span>Expected revision</span><strong>${this.controller.revision}</strong></div>
      </div>
      <p class="lede">The ascent cinematic has handed the vehicle to the translunar coast. Commit TLI to draw the first transit watch from Blood.</p>`);
    const tli = this.actionButton("transit.commit_tli", { primary: true, label: "Commit translunar injection" });
    tli.onSelect = () => {
      const result = this.act("transit.commit_tli");
      if (result.accepted) {
        this.acceptedFeedback(result, "TLI accepted; the transit watch is now active.");
        this.audio.play("commit");
        this.go("TransitScene");
      }
    };
    this.ui.setActions([tli]);
  }
}

export { Phaser };