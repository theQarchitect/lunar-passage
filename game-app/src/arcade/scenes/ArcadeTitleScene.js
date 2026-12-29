import Phaser from "phaser";
import { NOIR, drawSpacecraft } from "../../game/art.js";
import { createMenu } from "../menu.js";
import { routeByPhase } from "../route.js";
import { restartOnResize, FONT, fadeThen, noirOverlay, setActions, stippleDisc, stipplefield } from "../shellfx.js";
export class ArcadeTitleScene extends Phaser.Scene {
  constructor() { super("ArcadeTitleScene"); }
  preload() {
    if (!this.textures.exists("qompute-lockup")) this.load.image("qompute-lockup", "brand/qompute-lockup-400.png");
  }
  create() {
    this.controller = this.registry.get("controller");
    this.audio = this.registry.get("audio");
    this.controller.setScene?.("ArcadeTitleScene", { objective: "Choose Start with the arrow keys and press Enter." });
    window.__LP_ARCADE_SCENE__ = this;
    this.cameras.main.setBackgroundColor(NOIR.field);
    this.busy = false;
    this.t = 0;
    const { width: w, height: h } = this.scale;
    const reduced = this.controller.settings.reduced_motion;
    const compact = w < 720;
    this.field = stipplefield(this, { density: 1.2 });
    // Earth, upper left, lit from the sun side; Moon large and cropped at lower right.
    const er = Math.min(w, h) * (compact ? 0.13 : 0.16);
    this.earth = this.add.image(w * 0.2, h * 0.27, stippleDisc(this, `title-earth-${Math.round(er)}`, er, { seed: 11, light: -2.2, dots: 5200, bands: 9 })).setDepth(-10);
    const mr = Math.min(w, h) * (compact ? 0.42 : 0.5);
    this.moon = this.add.image(w * 0.78, h * 1.02, stippleDisc(this, `title-moon-${Math.round(mr)}`, mr, { seed: 91, light: -2.6, dots: 16000, craters: 36 })).setDepth(-9);
    this.glint = this.add.graphics().setDepth(-8);
    this.ship = drawSpacecraft(this, w * 0.42, h * 0.45, compact ? 0.9 : 1.5, { red: true }).setDepth(-5);
    this.trail = this.add.graphics().setDepth(-6);
    // Title block.
    const title = this.add.text(w / 2, h * (compact ? 0.15 : 0.19), "LUNAR PASSAGE", {
      fontFamily: FONT.serif, fontSize: `${Math.round(Math.max(30, Math.min(84, w * 0.075)))}px`, color: "#f0eadc",
    }).setOrigin(0.5).setDepth(10);
    title.setStyle({ letterSpacing: 10 });
    this.add.text(w / 2, title.y + title.height * 0.72, "A LUNAR MISSION · BLOOD PROTOCOL v3", { fontFamily: FONT.mono, fontSize: "12px", color: "#aaa59a" }).setOrigin(0.5).setDepth(10);
    const rule = this.add.graphics().setDepth(10);
    rule.lineStyle(1, NOIR.red, 0.9).lineBetween(w / 2 - 70, title.y + title.height * 0.5 + 2, w / 2 + 70, title.y + title.height * 0.5 + 2);
    // Official lockup, untouched, displayed at its natural aspect ratio.
    const logo = this.add.image(16, h - 60, "qompute-lockup").setOrigin(0, 1).setDepth(10).setAlpha(0.95);
    const lw = compact ? 70 : 96;
    logo.setScale(lw / logo.width);
    // Actions.
    const hasSave = this.safeHasSave();
    const by = h * (compact ? 0.64 : 0.7);
    this.prompt = this.add.text(w / 2, by - 84, "CHOOSE YOUR MISSION", { fontFamily: FONT.mono, fontSize: "15px", color: "#f0eadc" }).setOrigin(0.5).setDepth(10);
    this.status = this.add.text(w / 2, by - 62, "", { fontFamily: FONT.mono, fontSize: "12px", color: "#ff7567", align: "center" }).setOrigin(0.5).setDepth(10);
    const items = [
      { id: "arcade.start", label: "START", detail: "Begin the mission", onSelect: () => this.start() },
      { id: "arcade.continue", label: "CONTINUE", detail: hasSave ? "Resume the saved mission" : "No saved mission", disabled: !hasSave, onSelect: () => this.continueSave(), keys: ["c"] },
      { id: "arcade.new", label: "NEW MISSION (RANDOM SEED)", detail: "Discard the current seed", onSelect: () => this.startNew(), keys: ["n"] },
    ];
    this.menu = createMenu(this, { items, x: w / 2, y: by - 44, layout: "vertical", width: 300, itemHeight: 44 });
    const seedParam = new URLSearchParams(globalThis.location?.search ?? "").get("seed");
    if (seedParam !== null) this.add.text(w / 2, h - 50, `SEED ${this.controller.initialSeed ?? seedParam}`, { fontFamily: FONT.mono, fontSize: "11px", color: "#66625a" }).setOrigin(0.5).setDepth(10);
    this.add.text(w / 2, h - 16, "ARROWS MOVE · ENTER SELECT · ESC/P PAUSE · M MUTE", { fontFamily: FONT.mono, fontSize: "10px", color: "#66625a" }).setOrigin(0.5, 1).setDepth(10);
    noirOverlay(this);
    this.controller.announce("Lunar Passage. Use the arrow keys to choose Start, Continue or New mission, then press Enter.");
    this.reduced = reduced;
    restartOnResize(this, ()=>true);
    if (!reduced) this.cameras.main.fadeIn(this.controller.motionDuration(600), 7, 8, 10);
  }
  safeHasSave() {
    try { return this.controller.hasSave(); } catch { return false; }
  }
  getStageInfo() { return { stage: "title", progress0to1: 0 }; }
  update(_time, delta) {
    if (this.controller.paused) return;
    const reduced = this.controller.settings.reduced_motion;
    this.t += delta / 1000;
    const { width: w, height: h } = this.scale;
    const px = reduced ? 0 : Math.sin(this.t * 0.21), py = reduced ? 0 : Math.cos(this.t * 0.17);
    this.field.update(delta, { still: reduced, px, py });
    this.cameras.main.setScroll(px * 7, py * 5);
    this.ship.x = w * 0.42 + (reduced ? 0 : Math.sin(this.t * 0.35) * w * 0.12);
    this.ship.y = h * 0.45 + (reduced ? 0 : Math.sin(this.t * 0.7) * 10);
    this.ship.rotation = reduced ? 0 : Math.cos(this.t * 0.35) * 0.05;
    this.trail.clear();
    if (!reduced) {
      for (let i = 1; i < 60; i += 1) {
        const a = 0.55 * (1 - i / 60);
        this.trail.fillStyle(NOIR.paper, a);
        this.trail.fillRect(this.ship.x - 70 * this.ship.scaleX - i * 3.2, this.ship.y + Math.sin(i * 1.7 + this.t * 3) * 2.5, 1.5, 1.5);
      }
    }
    this.glint.clear();
    if (this.prompt && !this.busy) this.prompt.setAlpha(reduced ? 1 : 0.55 + 0.45 * Math.sin(this.t * 3));
  }
  enter() {
    this.busy = true;
    fadeThen(this, () => { if (!routeByPhase(this)) this.busy = false; });
  }
  start() {
    if (this.busy || this.controller.paused) return;
    this.audio?.unlock?.();
    this.audio?.play("confirm");
    try {
      const c = this.controller;
      const untouched = c.adapter.actionCount === 0;
      if (!untouched || (!c.initialSeed && !c.settings.test_mode)) c.newMission();
    } catch (error) {
      this.status.setText(`Could not start: ${error.message}`);
      return;
    }
    this.enter();
  }
  startNew() {
    if (this.busy || this.controller.paused) return;
    this.audio?.unlock?.();
    this.audio?.play("confirm");
    try { this.controller.newSeed(); }
    catch (error) { this.status.setText(`Could not start: ${error.message}`); return; }
    this.enter();
  }
  continueSave() {
    if (this.busy || this.controller.paused) return;
    this.audio?.unlock?.();
    try { this.controller.continueSavedMission(); }
    catch (error) { this.status.setText(`Save could not be restored: ${error.message}`); this.controller.announce(this.status.text, true); return; }
    this.audio?.play("confirm");
    this.enter();
  }
}
