import { ArcadeBaseScene } from "../ArcadeBaseScene.js";
import { addVignette, drawStarfield, makeButton, MONO, SERIF, updateStarfield } from "../kit.js";
import { drawEarth, drawMoon, drawSpacecraft, NOIR } from "../../game/art.js";

export class ArcadeTitleScene extends ArcadeBaseScene {
  constructor() { super("ArcadeTitleScene"); }
  preload() {
    if (!this.textures.exists("qompute-lockup")) this.load.image("qompute-lockup", "brand/qompute-lockup-400.png");
  }
  create() {
    this.arcadeCreate({
      stage: "title",
      objective: "Fly the passage. Preserve the crew. Bring the return home.",
      controls: "ENTER / TAP · LAUNCH     C · CONTINUE SAVE     M · MUTE",
      ambient: "title",
      hud: false,
    });
    const width = this.scale.width;
    const height = this.scale.height;
    this.starLayers = drawStarfield(this, { density: 1.1 });
    this.earth = drawEarth(this, width * 0.12, height * 0.70, Math.min(150, width * 0.14), { alpha: 0.85 }).setDepth(-5);
    this.moon = drawMoon(this, width * 0.86, height * 0.24, Math.min(70, width * 0.07), { alpha: 0.85 }).setDepth(-5);
    this.craft = drawSpacecraft(this, width * 0.5, height * 0.66, Math.max(1.1, Math.min(1.8, width / 850)), { red: true }).setDepth(4);
    this.engine = this.add.graphics().setDepth(3);
    this.logo = this.add.image(width / 2, height * 0.17, "qompute-lockup")
      .setDisplaySize(74, 74 * (400 / 380)).setOrigin(0.5).setDepth(6);
    this.add.text(width / 2, height * 0.31, "LUNAR PASSAGE", {
      fontFamily: SERIF, fontSize: `${Math.max(34, Math.min(72, width * 0.062))}px`, color: "#f0eadc", letterSpacing: 10,
    }).setOrigin(0.5).setDepth(6);
    this.add.text(width / 2, height * 0.39, "A R C A D E   F L I G H T   ·   B L O O D   P R O T O C O L   V 3", {
      fontFamily: MONO, fontSize: "12px", color: "#aaa59a", letterSpacing: 3,
    }).setOrigin(0.5).setDepth(6);
    this.tagline = this.add.text(width / 2, height * 0.46, "THE RETURN IS THE MISSION", {
      fontFamily: MONO, fontSize: "15px", color: "#ff7567", letterSpacing: 6,
    }).setOrigin(0.5).setDepth(6);
    const buttonWidth = Math.min(340, width * 0.64);
    this.launchButton = makeButton(this, width / 2, height * 0.76, buttonWidth, 58, "LAUNCH MISSION", () => this.startNew(), { primary: true, fontSize: 18 });
    this.continueButton = null;
    if (this.controller.hasSave()) {
      try {
        const saved = this.controller.loadSavedAdapter();
        this.continueButton = makeButton(this, width / 2, height * 0.76 + 70, buttonWidth, 46,
          `CONTINUE · REV ${saved.revision} · ${saved.state.phase.replaceAll("_", " ").toUpperCase()}`,
          () => this.continueSaved(), { fontSize: 13 });
      } catch {
        this.add.text(width / 2, height * 0.86, "LOCAL SAVE COULD NOT BE VERIFIED", { fontFamily: MONO, fontSize: "11px", color: "#ff7567" }).setOrigin(0.5);
      }
    }
    this.add.text(width / 2, height - 34, "ARROWS / WASD · SPACE · E     TOUCH JOYSTICK + BUTTONS     NO NETWORK · PROCEDURAL AUDIO", {
      fontFamily: MONO, fontSize: "10px", color: "#aaa59a", align: "center",
    }).setOrigin(0.5).setDepth(6);
    addVignette(this, { alpha: 0.58 });
    this.bindPress("enter", () => this.startNew());
    this.bindPress("c", () => { if (this.continueButton) this.continueSaved(); });
    this.events.on("update", (_time, delta) => {
      if (!this.controller.paused) updateStarfield(this.starLayers, delta, 0.7);
      if (this.controller.reduceMotion) return;
      const flicker = 18 + Math.sin(this.time.now * 0.02) * 6;
      this.engine.clear();
      this.engine.fillStyle(NOIR.red, 0.7);
      this.engine.fillTriangle(this.craft.x - 70, this.craft.y + 2, this.craft.x - 70, this.craft.y + 12, this.craft.x - 70 - flicker, this.craft.y + 7);
      this.engine.fillStyle(NOIR.paper, 0.55);
      this.engine.fillTriangle(this.craft.x - 70, this.craft.y + 4, this.craft.x - 70, this.craft.y + 10, this.craft.x - 70 - flicker * 0.55, this.craft.y + 7);
    });
    if (!this.controller.reduceMotion) {
      this.tweens.add({ targets: this.craft, y: height * 0.64, x: width * 0.54, duration: this.duration(5200), yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      this.tweens.add({ targets: this.tagline, alpha: 0.45, duration: this.duration(1500), yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    }
  }
  startNew() {
    if (this.transitioning) return;
    this.controller.newMission();
    this.audio.play("commit");
    this.go("ArcadeLoadoutScene");
  }
  continueSaved() {
    if (this.transitioning) return;
    try {
      const target = this.controller.continueSavedMission();
      this.go(target);
    } catch (error) {
      this.announce(error.message, true);
    }
  }
}