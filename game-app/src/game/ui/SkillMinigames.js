import Phaser from "phaser";
import { EASE, NOIR, PAPER_CSS, RED_CSS } from "../art.js";

const clamp = (value, low = 0, high = 100) => Math.max(low, Math.min(high, value));

export class ReticleMinigame {
  constructor(scene, { x, y, radius = 118, onChange = null } = {}) {
    this.scene = scene;
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.onChange = onChange;
    this.reticle = { x, y };
    this.target = { x: x + radius * 0.42, y: y - radius * 0.26 };
    this.motion = { angle: 0 };
    this.tween = null;
    this.staticGraphics = scene.add.graphics().setDepth(30);
    this.dynamicGraphics = scene.add.graphics().setDepth(31);
    this.label = scene.add.text(x, y + radius + 18, "ALIGNMENT SOLUTION 0", {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: "13px",
      color: PAPER_CSS,
    }).setOrigin(0.5).setDepth(31);
    this.pointerHandler = (pointer) => {
      const px = pointer.worldX;
      const py = pointer.worldY;
      if (Math.hypot(px - this.x, py - this.y) <= this.radius + 24) this.setReticle(px, py);
    };
    scene.input.on("pointermove", this.pointerHandler);
    scene.input.on("pointerdown", this.pointerHandler);
    this.drawStatic();
    this.drawDynamic();
    this.setMotion(!scene.controller.reduceMotion && !scene.controller.noTimer);
    this.settingsUnsubscribe = scene.controller.on("settings", () => {
      this.setMotion(!scene.controller.reduceMotion && !scene.controller.noTimer);
    });
    scene.events.once("shutdown", () => this.destroy());
  }

  drawStatic() {
    const g = this.staticGraphics;
    g.clear();
    g.fillStyle(NOIR.black, 0.74);
    g.fillCircle(this.x, this.y, this.radius + 12);
    g.lineStyle(1, NOIR.rule, 0.9);
    g.strokeCircle(this.x, this.y, this.radius);
    g.strokeCircle(this.x, this.y, this.radius * 0.66);
    g.strokeCircle(this.x, this.y, this.radius * 0.33);
    g.lineStyle(1, NOIR.rule, 0.55);
    g.lineBetween(this.x - this.radius - 18, this.y, this.x + this.radius + 18, this.y);
    g.lineBetween(this.x, this.y - this.radius - 18, this.x, this.y + this.radius + 18);
    for (let index = 0; index < 24; index += 1) {
      const angle = (index / 24) * Math.PI * 2;
      const inner = this.radius - (index % 2 === 0 ? 8 : 4);
      g.lineBetween(
        this.x + Math.cos(angle) * inner,
        this.y + Math.sin(angle) * inner,
        this.x + Math.cos(angle) * this.radius,
        this.y + Math.sin(angle) * this.radius,
      );
    }
  }

  drawDynamic() {
    const g = this.dynamicGraphics;
    g.clear();
    g.lineStyle(2, NOIR.paper, 0.95);
    g.strokeCircle(this.target.x, this.target.y, 13);
    g.lineBetween(this.target.x - 20, this.target.y, this.target.x + 20, this.target.y);
    g.lineBetween(this.target.x, this.target.y - 20, this.target.x, this.target.y + 20);
    g.lineStyle(2, NOIR.red, 1);
    g.strokeCircle(this.reticle.x, this.reticle.y, 9);
    g.lineBetween(this.reticle.x - 17, this.reticle.y, this.reticle.x + 17, this.reticle.y);
    g.lineBetween(this.reticle.x, this.reticle.y - 17, this.reticle.x, this.reticle.y + 17);
    g.lineStyle(1, NOIR.dim, 0.45);
    g.lineBetween(this.reticle.x, this.reticle.y, this.target.x, this.target.y);
    this.label.setText(`ALIGNMENT SOLUTION ${String(this.quality()).padStart(3, "0")}`);
    this.onChange?.(this.quality());
  }

  setMotion(enabled) {
    this.tween?.stop();
    this.tween = null;
    if (!enabled || this.scene.controller.reduceMotion || this.scene.controller.noTimer) return;
    this.tween = this.scene.tweens.add({
      targets: this.motion,
      angle: Math.PI * 2,
      duration: this.scene.controller.motionDuration(7200),
      repeat: -1,
      ease: "Linear",
      onUpdate: () => {
        this.target.x = this.x + Math.cos(this.motion.angle) * this.radius * 0.46;
        this.target.y = this.y + Math.sin(this.motion.angle * 1.37) * this.radius * 0.34;
        this.drawDynamic();
      },
    });
  }

  setReticle(x, y) {
    const dx = x - this.x;
    const dy = y - this.y;
    const distance = Math.hypot(dx, dy);
    const scale = distance > this.radius ? this.radius / distance : 1;
    this.reticle.x = this.x + dx * scale;
    this.reticle.y = this.y + dy * scale;
    this.drawDynamic();
  }

  nudge(dx, dy) {
    this.setReticle(this.reticle.x + dx, this.reticle.y + dy);
    this.scene.audio.play("servo");
  }

  focus() {
    this.reticle.x = this.target.x;
    this.reticle.y = this.target.y;
    this.drawDynamic();
    this.scene.audio.play("servo");
    return this.quality();
  }

  quality() {
    const distance = Math.hypot(this.reticle.x - this.target.x, this.reticle.y - this.target.y);
    return clamp(Math.round(100 - (distance / this.radius) * 100));
  }

  destroy() {
    this.scene.input.off("pointermove", this.pointerHandler);
    this.scene.input.off("pointerdown", this.pointerHandler);
    this.tween?.stop();
    this.settingsUnsubscribe?.();
    this.staticGraphics?.destroy();
    this.dynamicGraphics?.destroy();
    this.label?.destroy();
  }
}

export class TimingMinigame {
  constructor(scene, { x, y, width = 360, label = "TIMING SOLUTION", band = 24, onChange = null } = {}) {
    this.scene = scene;
    this.x = x;
    this.y = y;
    this.width = width;
    this.band = band;
    this.position = 10;
    this.target = 62;
    this.onChange = onChange;
    this.sweep = null;
    this.targetTween = null;
    this.baseLabel = label;
    this.graphics = scene.add.graphics().setDepth(30);
    this.text = scene.add.text(x, y - 42, label, {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: "13px",
      color: PAPER_CSS,
    }).setOrigin(0.5).setDepth(31);
    this.qualityText = scene.add.text(x, y + 42, "", {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: "13px",
      color: RED_CSS,
    }).setOrigin(0.5).setDepth(31);
    this.pointerHandler = (pointer) => {
      if (Math.abs(pointer.worldX - this.x) <= this.width / 2 + 30 && Math.abs(pointer.worldY - this.y) <= 48) {
        this.position = clamp(((pointer.worldX - (this.x - this.width / 2)) / this.width) * 100);
        this.draw();
      }
    };
    scene.input.on("pointermove", this.pointerHandler);
    scene.input.on("pointerdown", this.pointerHandler);
    this.draw();
    this.settingsUnsubscribe = scene.controller.on("settings", () => {
      if (scene.controller.reduceMotion || scene.controller.noTimer) {
        this.sweep?.stop();
        this.targetTween?.stop();
      }
    });
    scene.events.once("shutdown", () => this.destroy());
  }

  draw() {
    const g = this.graphics;
    g.clear();
    const left = this.x - this.width / 2;
    g.fillStyle(NOIR.black, 0.85);
    g.fillRect(left - 12, this.y - 18, this.width + 24, 36);
    g.lineStyle(1, NOIR.rule, 1);
    g.strokeRect(left, this.y - 10, this.width, 20);
    const bandLeft = left + ((this.target - this.band / 2) / 100) * this.width;
    const bandWidth = (this.band / 100) * this.width;
    g.fillStyle(NOIR.paper, 0.2);
    g.fillRect(bandLeft, this.y - 9, bandWidth, 18);
    g.lineStyle(2, NOIR.paper, 0.9);
    g.lineBetween(bandLeft, this.y - 14, bandLeft, this.y + 14);
    g.lineBetween(bandLeft + bandWidth, this.y - 14, bandLeft + bandWidth, this.y + 14);
    const markerX = left + (this.position / 100) * this.width;
    g.lineStyle(3, NOIR.red, 1);
    g.lineBetween(markerX, this.y - 24, markerX, this.y + 24);
    g.fillStyle(NOIR.red, 1);
    g.fillTriangle(markerX, this.y - 24, markerX - 6, this.y - 32, markerX + 6, this.y - 32);
    this.qualityText.setText(`${this.baseLabel} ${String(this.quality()).padStart(3, "0")}`);
    this.onChange?.(this.quality());
  }

  nudge(amount) {
    this.position = clamp(this.position + amount);
    this.draw();
    this.scene.audio.play("servo");
  }

  setPosition(position) {
    this.position = clamp(position);
    this.draw();
  }

  setTarget(target, band = this.band) {
    this.target = clamp(target);
    this.band = band;
    this.draw();
  }

  startSweep({ from = 4, to = 96, duration = 1800 } = {}) {
    this.sweep?.stop();
    this.position = from;
    if (this.scene.controller.reduceMotion || this.scene.controller.noTimer) {
      this.draw();
      return;
    }
    this.sweep = this.scene.tweens.add({
      targets: this,
      position: to,
      duration: this.scene.controller.motionDuration(duration),
      yoyo: true,
      repeat: -1,
      ease: EASE,
      onUpdate: () => this.draw(),
    });
  }

  startTargetDrift({ from = 48, to = 74, duration = 2800 } = {}) {
    this.targetTween?.stop();
    if (this.scene.controller.reduceMotion || this.scene.controller.noTimer) return;
    this.targetTween = this.scene.tweens.add({
      targets: this,
      target: { from, to },
      duration: this.scene.controller.motionDuration(duration),
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
      onUpdate: () => this.draw(),
    });
  }

  focus() {
    this.sweep?.stop();
    this.targetTween?.stop();
    this.position = this.target;
    this.draw();
    this.scene.audio.play("servo");
    return this.quality();
  }

  quality() {
    return clamp(Math.round(100 - Math.abs(this.position - this.target) * 2.5));
  }

  destroy() {
    this.scene.input.off("pointermove", this.pointerHandler);
    this.scene.input.off("pointerdown", this.pointerHandler);
    this.sweep?.stop();
    this.targetTween?.stop();
    this.settingsUnsubscribe?.();
    this.graphics?.destroy();
    this.text?.destroy();
    this.qualityText?.destroy();
  }
}