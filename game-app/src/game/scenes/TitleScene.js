import Phaser from "phaser";
import { BaseScene } from "./BaseScene.js";
import { addFilmTreatment, addSpaceBackground, drawEarth, drawMoon, drawSpacecraft, EASE, updateParallax } from "../art.js";

export class TitleScene extends BaseScene {
  constructor() { super("TitleScene"); }

  preload() {
    if (!this.textures.exists("qompute-lockup")) this.load.image("qompute-lockup", "brand/qompute-lockup-400.png");
  }

  create() {
    this.baseCreate({
      title: "Lunar Passage",
      kicker: "A NOIR LUNAR MISSION · BLOOD PROTOCOL V3",
      objective: "Preserve the crew, the return corridor, and the science that justifies the risk.",
      help: "Start a new mission or continue a Blood-verified local save. A mission seed can be entered for deterministic replay.",
      ambient: "title",
    });
    const width = this.scale.width;
    const height = this.scale.height;
    this.starLayers = addSpaceBackground(this);
    this.earth = drawEarth(this, width * 0.16, height * 0.35, Math.min(105, width * 0.11), { alpha: 0.92 });
    this.moon = drawMoon(this, width * 0.84, height * 0.30, Math.min(72, width * 0.075), { alpha: 0.9 });
    this.craft = drawSpacecraft(this, width * 0.50, height * 0.32, Math.max(0.8, Math.min(1.4, width / 1100)), { red: true });
    this.craft.setDepth(5);
    this.logo = this.add.image(width * 0.5, height * 0.13, "qompute-lockup")
      .setDisplaySize(80, 80 * (400 / 380))
      .setOrigin(0.5)
      .setDepth(10);
    this.add.text(width * 0.5, height * 0.51, "LUNAR PASSAGE", {
      fontFamily: "ui-serif, Georgia, serif",
      fontSize: `${Math.max(32, Math.min(66, width * 0.055))}px`,
      color: "#f0eadc",
      letterSpacing: 8,
    }).setOrigin(0.5).setDepth(8);
    this.add.text(width * 0.5, height * 0.58, "THE RETURN IS THE MISSION", {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: "13px",
      color: "#aaa59a",
      letterSpacing: 4,
    }).setOrigin(0.5).setDepth(8);
    addFilmTreatment(this, { grain: 0.035 });
    if (!this.controller.reduceMotion) {
      this.tweens.add({ targets: this.earth, x: -8, duration: this.duration(9000), yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      this.tweens.add({ targets: this.moon, y: 7, duration: this.duration(11000), yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      this.tweens.add({ targets: this.craft, x: width * 0.54, y: height * 0.31, duration: this.duration(6500), yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    }
    const content = this.ui.clearContent();
    content.innerHTML = `
      <div class="title-lockup">
        <img src="brand/qompute-lockup-400.png" width="95" height="100" alt="QomputeAI">
        <p class="eyebrow">QOMPUTEAI FLIGHTCORE · OFFLINE MISSION</p>
      </div>
      <p class="lede">A pressure trend, a compromised seal, and one narrow corridor home. Plan the manifest, fly the passage, and bring the crew back.</p>
      <div class="seed-field">
        <label for="mission-seed">Mission seed <span>(decimal u64, optional)</span></label>
        <input id="mission-seed" name="seed" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" placeholder="Random seed">
        <p class="field-hint">The seed and ordered commands are the complete deterministic mission record.</p>
      </div>`;
    let saved = null;
    if (this.controller.hasSave()) {
      try {
        saved = this.controller.loadSavedAdapter();
      } catch (error) {
        const warning = document.createElement("p");
        warning.className = "inline-warning";
        warning.textContent = `The local save cannot be validated: ${error.message}`;
        content.append(warning);
      }
    }
    const startNew = async () => {
      if (saved) {
        const confirmed = await this.ui.confirm({
          title: "Replace the saved mission?",
          body: "Starting a new mission replaces the current autosave. Export it first if you need to keep it.",
          confirmLabel: "Start new mission",
          danger: true,
        });
        if (!confirmed) return;
      }
      const input = document.querySelector("#mission-seed");
      const raw = input.value.trim();
      if (raw && !/^(0|[1-9][0-9]*)$/.test(raw)) {
        this.ui.announce("Seed must be a non-negative decimal integer.", true);
        input.setAttribute("aria-invalid", "true");
        input.focus();
        return;
      }
      try {
        this.controller.newMission(raw ? BigInt(raw) : undefined);
        this.go("BriefingScene");
      } catch (error) {
        this.ui.announce(error.message, true);
      }
    };
    const actions = [
      { id: "start-new", label: "Start new mission", primary: true, onSelect: startNew },
    ];
    if (saved) {
      actions.push({
        id: "continue-save",
        label: `Continue saved mission · revision ${saved.revision}`,
        onSelect: () => {
          try { this.go(this.controller.continueSavedMission()); } catch (error) { this.ui.announce(error.message, true); }
        },
      });
    }
    this.ui.setActions(actions);
    this.events.on("update", (_time, delta) => updateParallax(this.starLayers, delta, [0.003, 0.009]));
  }

  update(_time, delta) {
    if (!this.controller.reduceMotion) updateParallax(this.starLayers, delta, [0.0015, 0.004]);
  }
}
