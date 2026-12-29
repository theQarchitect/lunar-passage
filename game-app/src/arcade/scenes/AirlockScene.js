import { ArcadeBaseScene } from "../ArcadeBaseScene.js";
import { addVignette, clamp, makeButton, MONO, TouchRig } from "../kit.js";
import { NOIR } from "../../game/art.js";
import { ACTION_BY_ID, outcomeCopy } from "../format.js";

const SEGMENTS = [
  { x: 0.64, y: 0.34, label: "SEAL 1" },
  { x: 0.78, y: 0.34, label: "SEAL 2" },
  { x: 0.64, y: 0.58, label: "SEAL 3" },
  { x: 0.78, y: 0.58, label: "SEAL 4" },
];

export class ArcadeAirlockScene extends ArcadeBaseScene {
  constructor() { super("ArcadeAirlockScene"); }
  create() {
    this.arcadeCreate({
      stage: "airlock",
      objective: "Clean four contaminated seal segments, then close the pressure boundary.",
      controls: "1–4 · SELECT SEGMENT     HOLD E · CLEAN     POINTER · SCRUB     5–7 · ALTERNATES",
      ambient: "airlock",
    });
    const width = this.scale.width;
    const height = this.scale.height;
    this.segments = SEGMENTS.map((segment) => ({ ...segment, clean: 0, marker: 0, direction: 1, quality: null }));
    this.selected = 0;
    this.pointerCleaning = -1;
    this.resolved = false;
    this.graphics = this.add.graphics().setDepth(10);
    this.labels = this.segments.map((segment, index) => this.add.text(width * segment.x, height * segment.y - 66, `${index + 1} · ${segment.label}`, {
      fontFamily: MONO, fontSize: "11px", color: "#aaa59a",
    }).setOrigin(0.5).setDepth(12));
    this.titleText = this.add.text(width * 0.64, height * 0.18, "AIRLOCK PRESSURE BOUNDARY", { fontFamily: MONO, fontSize: "16px", color: "#ff7567", letterSpacing: 2 }).setOrigin(0.5).setDepth(12);
    this.statusText = this.add.text(width * 0.64, height * 0.76, "", { fontFamily: MONO, fontSize: "12px", color: "#f0eadc", align: "center", wordWrap: { width: width * 0.45 } }).setOrigin(0.5).setDepth(12);
    this.touch = new TouchRig(this, { thrustLabel: "CLEAN", actionLabel: "HOLD" });
    this.touch.thrust = false;
    this.zones = this.segments.map((segment, index) => {
      const zone = this.add.zone(width * segment.x, height * segment.y, width * 0.17, height * 0.20).setInteractive({ useHandCursor: true }).setDepth(13);
      zone.on("pointerdown", (_pointer, _x, _y, event) => { event?.stopPropagation?.(); this.selected = index; this.pointerCleaning = index; });
      zone.on("pointerover", (pointer) => { if (pointer.isDown) { this.selected = index; this.pointerCleaning = index; } });
      zone.on("pointerup", () => { this.pointerCleaning = -1; });
      zone.on("pointerout", (pointer) => { if (pointer.isDown && this.pointerCleaning === index) this.pointerCleaning = -1; });
      return zone;
    });
    this.alternativeButtons = [];
    this.bindPress("1", () => { this.selected = 0; });
    this.bindPress("2", () => { this.selected = 1; });
    this.bindPress("3", () => { this.selected = 2; });
    this.bindPress("4", () => { this.selected = 3; });
    this.bindPress("5", () => this.resolveAlternative(0));
    this.bindPress("6", () => this.resolveAlternative(1));
    this.bindPress("7", () => this.resolveAlternative(2));
    this.buildAlternatives();
    this.events.on("update", (_time, delta) => this.updateAirlock(delta));
    addVignette(this, { alpha: 0.55 });
  }
  buildAlternatives() {
    for (const button of this.alternativeButtons) button.destroy();
    this.alternativeButtons = [];
    const ids = ["airlock.isolate", "airlock.use_reserve_gas", "airlock.shorten_surface_ops"].filter((id) => this.controller.isLegal(id));
    const width = this.scale.width;
    const buttonWidth = Math.min(240, (width - 60) / Math.max(1, ids.length) - 10);
    ids.forEach((id, index) => {
      const action = ACTION_BY_ID[id];
      const x = width / 2 + (index - (ids.length - 1) / 2) * (buttonWidth + 10);
      const button = makeButton(this, x, this.scale.height - 78, buttonWidth, 42, `[${index + 5}] ${action.label.toUpperCase()}`, () => this.resolveAlternative(index), { fontSize: 10, danger: id === "airlock.isolate", depth: 60 });
      this.alternativeButtons.push(button);
    });
    this.alternatives = ids;
  }
  resolveAlternative(index) {
    if (this.resolved) return;
    const id = this.alternatives?.[index];
    if (!id) return;
    this.resolve(id, 0);
  }
  resolve(actionId, parameter) {
    const result = this.controller.dispatch(actionId, parameter);
    this.hud.bloodResult(result, actionId === "airlock.clean_and_inspect" ? `PROCEDURE ${parameter}` : "ALTERNATE RESOLUTION");
    if (!result.accepted) return;
    this.resolved = true;
    this.controller.setPerformance({ lastQuality: parameter, lastAction: actionId });
    this.audio.play("hatch");
    this.titleText.setText("PRESSURE BOUNDARY CLOSED");
    this.statusText.setText(`${outcomeCopy(result.state.latestOutcomeCode)} Pressure ${result.state.airlock.pressureKpa} kPa.`);
    this.buildAlternatives();
    this.time.delayedCall(this.checkpointDuration(2200), () => this.routeToState());
  }
  updateAirlock(delta) {
    if (this.controller.paused) return;
    const dt = Math.min(50, delta) / 1000;
    const state = this.controller.state;
    if (state.phaseCode !== 7) {
      if (!this.resolved) this.routeToState();
      return;
    }
    if (this.resolved) return;
    const keyboardClean = this.isDown("e") || this.isDown("space") || Boolean(this.touch?.action) || this.touch?.thrust;
    this.segments.forEach((segment, index) => {
      if (segment.clean >= 1) return;
      const active = index === this.selected && (keyboardClean || this.pointerCleaning === index);
      if (!active) return;
      const rate = this.controller.settings.test_mode ? 1.4 : 0.62;
      segment.clean = clamp(segment.clean + dt * rate);
      if (!this.controller.noTimer && !this.controller.reduceMotion) {
        segment.marker += dt * 105 * segment.direction;
        if (segment.marker > 100) { segment.marker = 100; segment.direction = -1; }
        if (segment.marker < 0) { segment.marker = 0; segment.direction = 1; }
      } else segment.marker = 75;
      if (segment.clean >= 1) segment.quality = clamp(Math.round(100 - Math.abs(segment.marker - 75) * 2));
    });
    this.drawAirlock();
    const cleaned = this.segments.filter((segment) => segment.clean >= 1).length;
    this.hud.update(state, `PRESSURE ${state.airlock.pressureKpa} KPA · GAS ${state.resources.reserveGasG} G · SEALS ${cleaned}/4`);
    this.statusText.setText(cleaned < 4 ? `SCRUB THE CONTAMINATED SEALS · ${cleaned}/4 CLEAN` : "ALL SEGMENTS CLEAN · LOCKING BLOOD PROCEDURE");
    if (cleaned === 4 && !this.autoSubmitting) {
      this.autoSubmitting = true;
      const quality = clamp(Math.round(this.segments.reduce((sum, segment) => sum + (segment.quality ?? 0), 0) / 4));
      if (this.controller.isLegal("airlock.clean_and_inspect", quality)) {
        this.time.delayedCall(this.checkpointDuration(500), () => this.resolve("airlock.clean_and_inspect", quality));
      } else {
        this.statusText.setText("CLEAN-AND-INSPECT NOT LEGAL · CHOOSE A BLOOD ALTERNATIVE");
      }
    }
  }
  drawAirlock() {
    const g = this.graphics;
    g.clear();
    const width = this.scale.width;
    const height = this.scale.height;
    g.fillStyle(NOIR.dossier, 0.97);
    g.fillRect(width * 0.08, height * 0.22, width * 0.84, height * 0.52);
    g.lineStyle(2, NOIR.paper, 0.85);
    g.strokeRect(width * 0.08, height * 0.22, width * 0.84, height * 0.52);
    g.lineStyle(3, NOIR.paper, 0.8);
    g.lineBetween(width * 0.40, height * 0.22, width * 0.40, height * 0.74);
    g.lineBetween(width * 0.55, height * 0.22, width * 0.55, height * 0.74);
    g.lineStyle(1, NOIR.rule, 0.6);
    for (let x = 0.10; x < 0.9; x += 0.055) g.lineBetween(width * x, height * 0.22, width * x, height * 0.74);
    for (const [index, crew] of [[0.18, 0.55], [0.28, 0.58], [0.47, 0.56]].entries()) {
      g.fillStyle(NOIR.black, 1);
      g.fillCircle(width * crew[0], height * crew[1], 22);
      g.lineStyle(2, NOIR.paper, 0.9);
      g.strokeCircle(width * crew[0], height * crew[1], 22);
      g.fillStyle(NOIR.paper, 0.75);
      g.fillRect(width * crew[0] - 12, height * crew[1] + 24, 24, 44);
      void index;
    }
    g.lineStyle(3, NOIR.dim, 1);
    g.strokeRect(width * 0.60, height * 0.28, width * 0.22, height * 0.38);
    g.lineStyle(4, this.resolved ? NOIR.paper : NOIR.red, 1);
    g.lineBetween(width * 0.71, height * 0.28, width * 0.71, height * 0.66);
    this.segments.forEach((segment, index) => {
      const x = width * segment.x;
      const y = height * segment.y;
      const w = width * 0.115;
      const h = height * 0.13;
      g.fillStyle(segment.clean >= 1 ? 0x141619 : 0x1b0d0c, 0.95);
      g.fillRect(x - w / 2, y - h / 2, w, h);
      g.lineStyle(index === this.selected ? 3 : 1, index === this.selected ? NOIR.red : NOIR.rule, 1);
      g.strokeRect(x - w / 2, y - h / 2, w, h);
      g.fillStyle(NOIR.red, 0.65 * (1 - segment.clean));
      for (let dot = 0; dot < 10; dot += 1) {
        const dx = ((dot * 29 + index * 17) % Math.max(20, w - 16)) + 8;
        const dy = ((dot * 41 + index * 11) % Math.max(20, h - 16)) + 8;
        g.fillCircle(x - w / 2 + dx, y - h / 2 + dy, 3 + (dot % 3));
      }
      g.fillStyle(NOIR.black, 0.85);
      g.fillRect(x - w / 2, y + h / 2 + 8, w, 9);
      g.fillStyle(segment.clean >= 1 ? NOIR.paper : NOIR.red, 0.95);
      g.fillRect(x - w / 2, y + h / 2 + 8, w * segment.clean, 9);
      if (segment.clean > 0 && segment.clean < 1) {
        g.lineStyle(2, NOIR.paper, 0.9);
        const markerX = x - w / 2 + (segment.marker / 100) * w;
        g.lineBetween(markerX, y + h / 2 + 3, markerX, y + h / 2 + 22);
      }
      this.labels[index].setColor(segment.clean >= 1 ? "#f0eadc" : index === this.selected ? "#ff7567" : "#aaa59a");
      this.labels[index].setText(`${index + 1} · ${segment.label} · ${segment.clean >= 1 ? `CLEAN ${segment.quality}` : `${Math.round(segment.clean * 100)}%`}`);
    });
  }
}
export { NOIR };