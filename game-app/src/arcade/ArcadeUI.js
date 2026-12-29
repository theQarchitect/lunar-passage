import Phaser from "phaser";
import { NOIR, PAPER_CSS, RED_CSS } from "../game/art.js";
import { clamp, PHASE_NAMES, formatMass } from "./constants.js";

const FONT = "ui-monospace, SFMono-Regular, Menlo, monospace";

export class ArcadeUI {
  constructor(scene, controller, { title = "", hint = "", showAbort = true } = {}) {
    this.scene = scene;
    this.controller = controller;
    this.title = title;
    this.hint = hint;
    this.showAbort = showAbort;
    this.objects = [];
    this.live = document.querySelector("#arcade-live");
    this.alert = document.querySelector("#arcade-alert");
    this.drawer = document.querySelector("#arcade-actions");
    this.drawerList = document.querySelector("#arcade-action-list");
    this.unsubscribe = controller.on("announce", ({ message, assertive }) => {
      const target = assertive ? this.alert : this.live;
      if (target) { target.textContent = ""; requestAnimationFrame(() => { target.textContent = message; }); }
    });
    scene.events.once("shutdown", () => this.destroy());
    this.build();
  }

  build() {
    const { width, height } = this.scene.scale;
    const top = this.scene.add.graphics().setScrollFactor(0).setDepth(2000);
    top.fillStyle(NOIR.black, 0.88);
    top.fillRect(0, 0, width, 54);
    top.lineStyle(1, NOIR.rule, 0.65);
    top.lineBetween(0, 54, width, 54);
    this.objects.push(top);

    this.phaseText = this.text(18, 12, PHASE_NAMES[this.controller.state.phaseCode] ?? "MISSION", 12, PAPER_CSS).setDepth(2001);
    this.titleText = this.text(18, 30, this.title.toUpperCase(), 14, PAPER_CSS).setDepth(2001);
    // The HTML chrome buttons (Home/Pause/Mute) sit in the top-right corner, so keep the HUD text clear of them.
    this.chromeW = width < 720 ? 18 : 204;
    this.revText = this.text(width - this.chromeW, 14, "", 11, "#aaa59a").setOrigin(1, 0).setDepth(2001);
    this.hintText = this.text(width - this.chromeW, 32, this.hint, 11, "#aaa59a").setOrigin(1, 0).setDepth(2001);
    this.hintText.setWordWrapWidth(Math.max(160, width - this.chromeW - 280));
    this.revText.setVisible(width >= 720);
    this.hintText.setVisible(width >= 720);

    this.barBack = this.scene.add.graphics().setScrollFactor(0).setDepth(2001);
    this.barFill = this.scene.add.graphics().setScrollFactor(0).setDepth(2002);
    this.barLabel = this.text(18, 64, "", 11, "#aaa59a").setDepth(2002);
    this.secondary = this.text(width - 18, 64, "", 11, "#aaa59a").setOrigin(1, 0).setDepth(2002);
    this.feedback = this.text(width / 2, height - 42, "", 13, PAPER_CSS, "center").setOrigin(0.5).setDepth(2002);
    this.objects.push(this.phaseText, this.titleText, this.revText, this.hintText, this.barBack, this.barFill, this.barLabel, this.secondary, this.feedback);

    const home = document.querySelector("#arcade-home");
    if (home) home.onclick = () => this.scene.scene.start("ArcadeTitleScene");
    const pause = document.querySelector("#arcade-pause");
    if (pause) pause.onclick = () => this.controller.setPaused(!this.controller.paused);
    const mute = document.querySelector("#arcade-mute");
    if (mute) {
      mute.textContent = this.controller.settings.muted ? "Unmute" : "Mute";
      mute.onclick = () => {
        this.controller.setSettings({ muted: !this.controller.settings.muted });
        mute.textContent = this.controller.settings.muted ? "Unmute" : "Mute";
      };
    }
    this.update();
  }

  text(x, y, value, size, color, align = "left") {
    return this.scene.add.text(x, y, value, {
      fontFamily: FONT,
      fontSize: `${size}px`,
      color,
      align,
      wordWrap: { width: Math.max(240, this.scene.scale.width - 36) },
    }).setScrollFactor(0);
  }

  setHint(hint) {
    this.hint = hint;
    this.hintText?.setText(hint);
  }

  setFeedback(message, danger = false) {
    this.feedback?.setText(message).setColor(danger ? RED_CSS : PAPER_CSS);
  }

  setAccessibleActions(actions = []) {
    if (!this.drawerList) return;
    this.drawerList.replaceChildren();
    for (const action of actions) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = action.label;
      button.disabled = Boolean(action.disabled);
      button.dataset.actionId = action.id ?? "";
      button.addEventListener("click", () => action.run());
      this.drawerList.append(button);
    }
  }

  resourceTuple() {
    const state = this.controller.state;
    if (state.phaseCode <= 2 && !this.controller.adapter.actionIds().includes("planning.commit")) return null;
    const phase = state.phaseCode;
    if (phase === 6 || phase === 7) {
      return {
        value: state.resources.suitOxygenG,
        max: 6000,
        label: `SUIT O₂ ${formatMass(state.resources.suitOxygenG)}`,
        secondary: `ENERGY ${state.resources.suitEnergyWh} Wh · DUST ${(state.resources.dustPpm / 1000).toFixed(1)}%`,
      };
    }
    if (phase === 5) {
      return {
        value: state.resources.propellantG,
        max: 20000,
        label: `DESCENT PROPELLANT ${formatMass(state.resources.propellantG)}`,
        secondary: `ALT ${state.descent.altitudeM} m · V/S ${(state.descent.verticalSpeedCmS / 100).toFixed(1)} m/s`,
      };
    }
    return {
      value: state.resources.reserveGasG,
      max: 14000,
      label: `RESERVE GAS ${formatMass(state.resources.reserveGasG)}`,
      secondary: `POWER ${state.resources.energyWh} Wh · HULL ${(state.resources.hardwareBp / 100).toFixed(0)}%`,
    };
  }

  update() {
    if (!this.phaseText) return;
    const state = this.controller.state;
    this.phaseText.setText(`${PHASE_NAMES[state.phaseCode] ?? "MISSION"} / ${this.title.toUpperCase()}`);
    this.revText.setText(`REV ${state.revision} · ${this.controller.seedDecimal}`);
    const resource = this.resourceTuple();
    const width = Math.min(330, this.scene.scale.width * 0.4);
    this.barBack.clear();
    this.barFill.clear();
    if (resource) {
      this.barBack.fillStyle(NOIR.raised, 0.9).fillRoundedRect(18, 64, width, 12, 3);
      this.barFill.fillStyle(resource.value / resource.max < 0.25 ? NOIR.red : NOIR.paper, 0.9)
        .fillRoundedRect(18, 64, width * clamp(resource.value / resource.max, 0, 1), 12, 3);
      this.barLabel.setText(resource.label).setPosition(18, 82);
      this.secondary.setText(resource.secondary);
    } else {
      this.barLabel.setText("SELECT A FLIGHT MANIFEST").setPosition(18, 72);
      this.secondary.setText("");
    }
    this.feedback.setPosition(this.scene.scale.width / 2, this.scene.scale.height - 42);
  }

  resize() {
    const width = this.scene.scale.width;
    this.chromeW = width < 720 ? 18 : 204;
    this.revText?.setPosition(width - this.chromeW, 14).setVisible(width >= 720);
    this.hintText?.setPosition(width - this.chromeW, 32).setVisible(width >= 720);
    this.hintText?.setWordWrapWidth(Math.max(160, width - this.chromeW - 280));
    this.update();
  }

  destroy() {
    this.unsubscribe?.();
    for (const object of this.objects) object.destroy();
  }
}

export function arcadeButton(scene, x, y, label, handler, { width = 240, accent = NOIR.paper, key = null } = {}) {
  const container = scene.add.container(x, y).setDepth(2100);
  const bg = scene.add.graphics();
  const draw = (hover = false) => {
    bg.clear();
    bg.fillStyle(hover ? NOIR.raised : NOIR.black, 0.94);
    bg.fillRoundedRect(-width / 2, -24, width, 48, 5);
    bg.lineStyle(2, hover ? NOIR.red : accent, 1);
    bg.strokeRoundedRect(-width / 2, -24, width, 48, 5);
  };
  draw();
  const text = scene.add.text(0, 0, label, {
    fontFamily: FONT,
    fontSize: "14px",
    color: PAPER_CSS,
    align: "center",
  }).setOrigin(0.5);
  container.add([bg, text]);
  container.setSize(width, 48);
  container.setInteractive({ useHandCursor: true });
  container.on("pointerover", () => draw(true));
  container.on("pointerout", () => draw(false));
  container.on("pointerdown", () => { scene.audio?.play("confirm"); handler(); });
  if (key) scene.input.keyboard?.on(`keydown-${key}`, handler);
  container.disable = () => {
    container.disableInteractive();
    text.setColor("#66625a");
    bg.setAlpha(0.45);
  };
  return container;
}

export function addScanlines(scene, alpha = 0.05) {
  const graphics = scene.add.graphics().setScrollFactor(0).setDepth(1900).setAlpha(alpha);
  for (let y = 0; y < scene.scale.height; y += 4) graphics.fillStyle(NOIR.paper, 0.12).fillRect(0, y, scene.scale.width, 1);
  return graphics;
}
