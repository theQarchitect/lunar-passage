import { NOIR, PAPER_CSS } from "../../game/art.js";

const FONT = "ui-monospace, SFMono-Regular, Menlo, monospace";

/**
 * Compact on-canvas button supporting press-and-hold (touch or mouse).
 * `held` is true while a pointer is down on it; `onPress` fires on pointerdown.
 */
export class CanvasButton {
  constructor(scene, x, y, label, { width = 190, height = 44, depth = 2100, onPress = null, accent = NOIR.paper } = {}) {
    this.scene = scene;
    this.width = width;
    this.height = height;
    this.accent = accent;
    this.held = false;
    this.enabled = true;
    this.onPress = onPress;
    this.container = scene.add.container(x, y).setScrollFactor(0).setDepth(depth);
    this.bg = scene.add.graphics();
    this.text = scene.add.text(0, 0, label, { fontFamily: FONT, fontSize: "12px", color: PAPER_CSS, align: "center" }).setOrigin(0.5);
    this.container.add([this.bg, this.text]);
    this.container.setSize(width, height);
    this.container.setInteractive({ useHandCursor: true });
    this.container.on("pointerdown", (pointer, _x, _y, event) => {
      event?.stopPropagation?.();
      if (!this.enabled) return;
      this.held = true;
      this.draw();
      this.onPress?.();
    });
    const release = () => { this.held = false; this.draw(); };
    this.container.on("pointerup", release);
    this.container.on("pointerout", release);
    this.draw();
  }

  draw() {
    const { width, height } = this;
    this.bg.clear();
    this.bg.fillStyle(this.held ? NOIR.red : NOIR.black, this.enabled ? 0.9 : 0.45);
    this.bg.fillRoundedRect(-width / 2, -height / 2, width, height, 5);
    this.bg.lineStyle(2, this.held ? NOIR.redHigh : this.accent, this.enabled ? 1 : 0.4);
    this.bg.strokeRoundedRect(-width / 2, -height / 2, width, height, 5);
  }

  setLabel(label) { this.text.setText(label); }
  setPosition(x, y) { this.container.setPosition(x, y); }
  setVisible(visible) {
    this.container.setVisible(visible);
    if (visible) this.container.setInteractive(); else { this.container.disableInteractive(); this.held = false; }
  }
}
