import Phaser from "phaser";
import { NOIR, PAPER_CSS, RED_CSS } from "../game/art.js";

export const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
export const SERIF = "ui-serif, Georgia, serif";
export const clamp = (value, low = 0, high = 100) => Math.max(low, Math.min(high, value));
export const lerp = (from, to, amount) => from + (to - from) * amount;

export function makeButton(scene, x, y, width, height, label, onSelect, options = {}) {
  const { primary = false, danger = false, fontSize = 15, depth = 1000, disabled = false } = options;
  const container = scene.add.container(x, y).setDepth(depth);
  const bg = scene.add.graphics();
  const text = scene.add.text(0, 0, label, {
    fontFamily: MONO,
    fontSize: `${fontSize}px`,
    color: primary ? "#fff8ef" : danger ? RED_CSS : PAPER_CSS,
    align: "center",
    wordWrap: { width: width - 20 },
  }).setOrigin(0.5);
  const draw = (hover = false) => {
    bg.clear();
    const fill = primary ? (hover ? 0xeb5a49 : NOIR.red) : (hover ? 0x1d2025 : NOIR.dossier);
    bg.fillStyle(fill, disabled ? 0.45 : 0.96);
    bg.fillRoundedRect(-width / 2, -height / 2, width, height, 7);
    bg.lineStyle(primary ? 2 : 1, danger ? NOIR.red : primary ? NOIR.redHigh : hover ? NOIR.paper : NOIR.rule, disabled ? 0.4 : 1);
    bg.strokeRoundedRect(-width / 2, -height / 2, width, height, 7);
    if (danger) {
      bg.lineStyle(1, NOIR.red, 0.7);
      bg.lineBetween(-width / 2 + 10, height / 2 - 8, width / 2 - 10, height / 2 - 8);
    }
  };
  draw(false);
  container.add([bg, text]);
  container.setSize(width, height);
  let enabled = !disabled;
  let hovered = false;
  let pressedPointer = null;
  const contains = (pointer) => Math.abs(pointer.x - x) <= width / 2 && Math.abs(pointer.y - y) <= height / 2;
  const onMove = (pointer) => {
    if (!enabled) return;
    const next = contains(pointer);
    if (next !== hovered) { hovered = next; draw(hovered); }
  };
  const onDown = (pointer) => {
    if (!enabled || pressedPointer !== null || !contains(pointer)) return;
    pressedPointer = pointer.id;
    scene.audio?.unlock?.();
    scene.audio?.play("accept");
    onSelect?.();
  };
  const onUp = (pointer) => {
    if (pointer.id !== pressedPointer) return;
    pressedPointer = null;
    draw(hovered);
  };
  scene.input.on("pointermove", onMove);
  scene.input.on("pointerdown", onDown);
  scene.input.on("pointerup", onUp);
  scene.input.on("pointerupoutside", onUp);
  container.once("destroy", () => {
    scene.input.off("pointermove", onMove);
    scene.input.off("pointerdown", onDown);
    scene.input.off("pointerup", onUp);
    scene.input.off("pointerupoutside", onUp);
  });
  const api = {
    container,
    text,
    setLabel(value) { text.setText(value); return api; },
    setEnabled(value) {
      enabled = Boolean(value);
      container.setAlpha(enabled ? 1 : 0.5);
      draw(false);
      return api;
    },
    destroy() { container.destroy(); },
  };
  if (disabled) api.setEnabled(false);
  return api;
}

export class TouchRig {
  constructor(scene, { thrustLabel = "THRUST", actionLabel = "ACT", showThrust = true } = {}) {
    this.scene = scene;
    this.vector = { x: 0, y: 0 };
    this.thrust = false;
    this.action = false;
    this.activePointer = null;
    this.actionPointer = null;
    this.thrustPointer = null;
    this.enabled = isTouchAvailable(scene);
    this.objects = [];
    if (!this.enabled) return;
    const width = scene.scale.width;
    const height = scene.scale.height;
    this.base = scene.add.circle(96, height - 96, 62, NOIR.black, 0.38).setStrokeStyle(2, NOIR.rule, 0.8).setScrollFactor(0).setDepth(1200);
    this.knob = scene.add.circle(96, height - 96, 27, NOIR.paper, 0.34).setStrokeStyle(2, NOIR.paper, 0.8).setScrollFactor(0).setDepth(1201);
    this.objects.push(this.base, this.knob);
    this.thrustButton = showThrust ? this.roundButton(width - 80, height - 96, 54, thrustLabel, 0xd9483b) : null;
    this.actionButton = this.roundButton(width - 80, height - 200, 42, actionLabel, 0x141619);
    if (this.thrustButton) this.objects.push(this.thrustButton.container);
    this.objects.push(this.actionButton.container);
    const inside = (pointer, x, y, radius) => Math.hypot(pointer.x - x, pointer.y - y) <= radius;
    const updateVector = (pointer) => {
      const dx = pointer.x - this.base.x;
      const dy = pointer.y - this.base.y;
      const distance = Math.hypot(dx, dy);
      const scale = distance > 48 ? 48 / distance : 1;
      this.knob.setPosition(this.base.x + dx * scale, this.base.y + dy * scale);
      this.vector.x = clamp(dx / 48, -1, 1);
      this.vector.y = clamp(dy / 48, -1, 1);
    };
    this.onDown = (pointer) => {
      if (this.activePointer === null && inside(pointer, this.base.x, this.base.y, 86)) {
        this.activePointer = pointer.id;
        updateVector(pointer);
        return;
      }
      if (this.actionButton && this.actionPointer === null
        && inside(pointer, this.actionButton.container.x, this.actionButton.container.y, 58)) {
        this.actionPointer = pointer.id;
        this.action = true;
        this.actionButton.circle.setFillStyle(NOIR.red, 0.9);
        return;
      }
      if (this.thrustButton && this.thrustPointer === null
        && inside(pointer, this.thrustButton.container.x, this.thrustButton.container.y, 68)) {
        this.thrustPointer = pointer.id;
        this.thrust = true;
        this.thrustButton.circle.setFillStyle(NOIR.redHigh, 0.95);
      }
    };
    this.onMove = (pointer) => {
      if (pointer.id === this.activePointer) updateVector(pointer);
    };
    this.onUp = (pointer) => {
      if (pointer.id === this.activePointer) {
        this.activePointer = null;
        this.vector.x = 0;
        this.vector.y = 0;
        this.knob.setPosition(this.base.x, this.base.y);
      }
      if (pointer.id === this.actionPointer) {
        this.actionPointer = null;
        this.action = false;
        this.actionButton.circle.setFillStyle(NOIR.raised, 0.9);
      }
      if (pointer.id === this.thrustPointer) {
        this.thrustPointer = null;
        this.thrust = false;
        this.thrustButton.circle.setFillStyle(NOIR.red, 0.9);
      }
    };
    scene.input.on("pointerdown", this.onDown);
    scene.input.on("pointermove", this.onMove);
    scene.input.on("pointerup", this.onUp);
    scene.input.on("pointerupoutside", this.onUp);
    scene.events.once("shutdown", () => this.destroy());
  }
  roundButton(x, y, radius, label, color) {
    const container = this.scene.add.container(x, y).setScrollFactor(0).setDepth(1202);
    const circle = this.scene.add.circle(0, 0, radius, color, 0.82).setStrokeStyle(2, NOIR.paper, 0.85);
    const text = this.scene.add.text(0, 0, label, { fontFamily: MONO, fontSize: radius > 48 ? "12px" : "11px", color: PAPER_CSS, align: "center" }).setOrigin(0.5);
    container.add([circle, text]);
    container.setSize(radius * 2, radius * 2);
    return { container, circle, text };
  }
  destroy() {
    this.scene.input.off("pointerdown", this.onDown);
    this.scene.input.off("pointermove", this.onMove);
    this.scene.input.off("pointerup", this.onUp);
    this.scene.input.off("pointerupoutside", this.onUp);
    for (const object of this.objects) object?.destroy?.();
    this.objects = [];
  }
}

export function isTouchAvailable(scene) {
  const search = new URLSearchParams(globalThis.location?.search ?? "");
  return search.get("touch") === "1" || Boolean(scene.sys.game.device.input.touch);
}

export function drawStarfield(scene, { density = 1 } = {}) {
  const width = scene.scale.width;
  const height = scene.scale.height;
  const layers = [];
  const textureKey = `arcade-stars-${Math.round(width)}-${Math.round(height)}-${density}`;
  if (!scene.textures.exists(textureKey)) {
    const texture = scene.textures.createCanvas(textureKey, 512, 512);
    const context = texture.getContext();
    let seed = 0x9e3779b9 ^ Math.floor(density * 1000);
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    for (let index = 0; index < Math.floor(240 * density); index += 1) {
      const bright = random();
      context.fillStyle = `rgba(240,234,220,${0.2 + bright * 0.75})`;
      const size = bright > 0.96 ? 2 : 1;
      context.fillRect(Math.floor(random() * 512), Math.floor(random() * 512), size, size);
    }
    texture.refresh();
  }
  for (const [depth, scroll, alpha] of [[-40, 0.05, 0.55], [-30, 0.12, 0.8], [-20, 0.25, 1]]) {
    const layer = scene.add.tileSprite(0, 0, width, height, textureKey).setOrigin(0).setScrollFactor(scroll).setDepth(depth).setAlpha(alpha);
    layers.push(layer);
  }
  return layers;
}

export function updateStarfield(layers, delta, speed = 1) {
  layers.forEach((layer, index) => {
    layer.tilePositionX += delta * (0.004 + index * 0.008) * speed;
    layer.tilePositionY += delta * (0.001 + index * 0.001) * speed;
  });
}

export function addVignette(scene, { alpha = 0.5, depth = 800 } = {}) {
  const width = scene.scale.width;
  const height = scene.scale.height;
  const key = "arcade-vignette";
  if (!scene.textures.exists(key)) {
    const texture = scene.textures.createCanvas(key, 256, 256);
    const context = texture.getContext();
    const gradient = context.createRadialGradient(128, 128, 42, 128, 128, 180);
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(0.65, "rgba(0,0,0,0.16)");
    gradient.addColorStop(1, `rgba(0,0,0,${alpha})`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 256, 256);
    texture.refresh();
  }
  return scene.add.image(width / 2, height / 2, key).setDisplaySize(width, height).setScrollFactor(0).setDepth(depth);
}

export class ArcadeHUD {
  constructor(scene, { stage, objective, controls = "", accent = RED_CSS } = {}) {
    this.scene = scene;
    this.stage = stage;
    this.objective = objective;
    this.controls = controls;
    this.messages = [];
    const width = scene.scale.width;
    this.bar = scene.add.graphics().setScrollFactor(0).setDepth(1500);
    this.bar.fillStyle(NOIR.black, 0.72);
    this.bar.fillRect(0, 0, width, 54);
    this.bar.lineStyle(1, NOIR.rule, 0.6);
    this.bar.lineBetween(0, 54, width, 54);
    this.stageText = scene.add.text(18, 10, stage.toUpperCase(), { fontFamily: MONO, fontSize: "13px", color: accent, letterSpacing: 2 }).setScrollFactor(0).setDepth(1501);
    this.objectiveText = scene.add.text(18, 30, objective, { fontFamily: MONO, fontSize: width < 600 ? "9px" : "11px", color: PAPER_CSS, wordWrap: { width: width - 36 } }).setScrollFactor(0).setDepth(1501);
    this.resourceText = scene.add.text(width / 2, width < 600 ? 8 : 18, "", { fontFamily: MONO, fontSize: width < 600 ? "9px" : "12px", color: PAPER_CSS, align: "center", wordWrap: { width: width * 0.62 } }).setOrigin(0.5, 0).setScrollFactor(0).setDepth(1501);
    this.revisionText = scene.add.text(width < 600 ? width - 10 : width - 178, width < 600 ? 32 : 10, "", { fontFamily: MONO, fontSize: "10px", color: "#aaa59a", align: "right" }).setOrigin(1, 0).setScrollFactor(0).setDepth(1501);
    this.controlsText = scene.add.text(width / 2, scene.scale.height - 22, controls, { fontFamily: MONO, fontSize: "10px", color: "#aaa59a", align: "center", wordWrap: { width: width - 24 } }).setOrigin(0.5).setScrollFactor(0).setDepth(1501);
    this.pauseButton = makeButton(scene, width - 98, 27, 72, 30, "PAUSE", () => scene.togglePause?.(), { fontSize: 11, depth: 1502 });
    this.muteButton = makeButton(scene, width - 42, 27, 44, 30, "M", () => scene.toggleMute?.(), { fontSize: 12, depth: 1502 });
    this.pauseText = scene.add.text(width / 2, scene.scale.height / 2, "PAUSED\nBlood state unchanged", { fontFamily: MONO, fontSize: "24px", color: PAPER_CSS, align: "center", backgroundColor: "#07080a" }).setOrigin(0.5).setScrollFactor(0).setDepth(1600).setVisible(false);
    this.unsubscribers = [
      scene.controller.on("pause", ({ paused }) => { this.pauseText.setVisible(paused); this.pauseButton.setLabel(paused ? "RESUME" : "PAUSE"); }),
      scene.controller.on("settings", (settings) => this.muteButton.setLabel(settings.muted ? "×" : "M")),
    ];
    scene.events.once("shutdown", () => this.destroy());
  }
  setStage(stage, objective) {
    this.stage = stage;
    this.stageText.setText(stage.toUpperCase());
    if (objective) this.setObjective(objective);
  }
  setObjective(objective) {
    this.objective = objective;
    this.objectiveText.setText(objective);
  }
  setControls(controls) {
    this.controls = controls;
    this.controlsText.setText(controls);
  }
  update(state, extra = "") {
    const resources = state.resources;
    const hull = `${Math.round(resources.hardwareBp / 100)}%`;
    const crew = `${Math.round(resources.crewBp / 100)}%`;
    this.resourceText.setText(`HULL ${hull}  ·  CREW ${crew}${extra ? `  ·  ${extra}` : ""}`);
    this.revisionText.setText(`REV ${state.revision}\nBLOOD V3`);
    this.muteButton.setLabel(this.scene.controller.settings.muted ? "×" : "M");
  }
  message(text, { color = PAPER_CSS, duration = 2200, y = 92 } = {}) {
    const scene = this.scene;
    const width = scene.scale.width;
    const label = scene.add.text(width / 2, y, text, {
      fontFamily: MONO,
      fontSize: "14px",
      color,
      align: "center",
      backgroundColor: "rgba(2,3,4,0.78)",
      padding: { x: 14, y: 9 },
      wordWrap: { width: Math.min(width - 40, 900) },
    }).setOrigin(0.5).setScrollFactor(0).setDepth(1700);
    this.messages.push(label);
    const hold = scene.controller.settings.test_mode ? Math.min(700, duration * 0.35) : duration;
    scene.time.delayedCall(hold, () => {
      if (!label.active) return;
      if (scene.controller.reduceMotion) { label.destroy(); return; }
      scene.tweens.add({ targets: label, alpha: 0, y: y - 14, duration: scene.controller.motionDuration(420), onComplete: () => label.destroy() });
    });
    return label;
  }
  bloodResult(result, extra = "") {
    if (!result) return;
    if (result.accepted) {
      this.message(`BLOOD ✓ ${result.action.label.toUpperCase()} · REV ${result.revision}${extra ? ` · ${extra}` : ""}`, { color: PAPER_CSS });
      this.scene.controller.announce(`${result.action.label}. ${extra || "accepted"}`);
    } else {
      this.message(`NOT ACCEPTED · ${String(result.code).replaceAll("_", " ").toUpperCase()}`, { color: RED_CSS, duration: 3000 });
    }
  }
  destroy() {
    for (const unsubscribe of this.unsubscribers ?? []) unsubscribe();
    for (const message of this.messages) message.destroy();
  }
}

export function addObjectiveBeacon(scene, x, y, label, { color = NOIR.red, depth = 20 } = {}) {
  const container = scene.add.container(x, y).setDepth(depth);
  const ring = scene.add.circle(0, 0, 30, color, 0.08).setStrokeStyle(2, color, 0.9);
  const inner = scene.add.circle(0, 0, 8, color, 0.85);
  const text = scene.add.text(0, 44, label, { fontFamily: MONO, fontSize: "11px", color: PAPER_CSS, align: "center" }).setOrigin(0.5);
  container.add([ring, inner, text]);
  if (!scene.controller.reduceMotion) {
    scene.tweens.add({ targets: ring, scale: 1.35, alpha: 0.25, duration: scene.controller.motionDuration(1200), yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
  }
  return { container, ring, inner, text };
}

export function drawNoirPanel(scene, x, y, width, height, { fill = NOIR.dossier, alpha = 0.94, stroke = NOIR.rule, depth = 100 } = {}) {
  const graphics = scene.add.graphics().setDepth(depth);
  graphics.fillStyle(fill, alpha);
  graphics.fillRoundedRect(x, y, width, height, 8);
  graphics.lineStyle(1, stroke, 0.9);
  graphics.strokeRoundedRect(x, y, width, height, 8);
  return graphics;
}