import Phaser from "phaser";
import { ArcadeBaseScene } from "../ArcadeBaseScene.js";
import { addObjectiveBeacon, addVignette, clamp, makeButton, MONO, TouchRig } from "../kit.js";
import { animateAstronaut, createAstronaut, drawLander, NOIR } from "../../game/art.js";
import { EVA_BLOCKED, EVA_HEIGHT, EVA_LANDMARKS, EVA_WIDTH } from "../format.js";

const CELL = 180;
const MOVE_ACTIONS = {
  "0,-1": "surface.eva.move_north",
  "1,0": "surface.eva.move_east",
  "0,1": "surface.eva.move_south",
  "-1,0": "surface.eva.move_west",
};

export class ArcadeEvaScene extends ArcadeBaseScene {
  constructor() { super("ArcadeEvaScene"); }
  create() {
    this.arcadeCreate({
      stage: "eva",
      objective: "Traverse the 9×7 surface grid, work the objectives, and return to the lander.",
      controls: "WASD / ARROWS · MOVE     HOLD E · INTERACT     C · CLEAN SUIT",
      ambient: "eva",
    });
    const width = this.scale.width;
    const height = this.scale.height;
    this.worldWidth = EVA_WIDTH * CELL;
    this.worldHeight = EVA_HEIGHT * CELL;
    this.add.rectangle(this.worldWidth / 2, this.worldHeight / 2, this.worldWidth, this.worldHeight, NOIR.field).setDepth(-10);
    this.terrain = this.add.graphics().setDepth(1);
    this.footprintGraphics = this.add.graphics().setDepth(3);
    this.drawTerrain();
    this.beacons = new Map();
    this.drawLandmarks();
    const lander = this.cellCenter(1, 5);
    this.lander = drawLander(this, lander.x, lander.y - 6, 0.72).setDepth(8);
    this.astronaut = createAstronaut(this, lander.x, lander.y, 0.82).setDepth(20);
    const state = this.controller.state;
    this.authCell = { x: state.eva.x, y: state.eva.y };
    const start = this.cellCenter(this.authCell.x, this.authCell.y);
    this.px = { x: start.x, y: start.y };
    this.astronaut.setPosition(start.x, start.y);
    this.moving = null;
    this.rejectUntil = 0;
    this.rejectVector = null;
    this.hold = null;
    this.pointerHold = false;
    this.footprintClock = 0;
    this.cameras.main.setBounds(-160, -160, this.worldWidth + 320, this.worldHeight + 320);
    this.cameras.main.startFollow(this.astronaut, true, 0.10, 0.10);
    this.cameras.main.setZoom(clamp(Math.min(width / 1000, height / 700), 0.85, 1.15));
    this.light = this.add.image(start.x, start.y, this.lightTexture()).setDisplaySize(720, 720).setDepth(45).setAlpha(0.92);
    this.interactionGraphics = this.add.graphics().setDepth(46);
    this.interactionText = this.add.text(start.x, start.y - 92, "", { fontFamily: MONO, fontSize: "12px", color: "#f0eadc", align: "center", backgroundColor: "rgba(2,3,4,0.72)", padding: { x: 8, y: 5 } }).setOrigin(0.5).setDepth(47);
    this.touch = new TouchRig(this, { actionLabel: "HOLD", showThrust: false });
    this.contextButton = makeButton(this, width * 0.5, height - 92, 210, 46, "HOLD E · INTERACT", () => {}, { primary: true, fontSize: 12, depth: 60 });
    this.contextButton.container.setScrollFactor(0);
    this.contextButton.container.on("pointerdown", (pointer, _x, _y, event) => { event?.stopPropagation?.(); this.pointerHold = true; });
    this.contextButton.container.on("pointerup", () => { this.pointerHold = false; });
    this.contextButton.container.on("pointerout", () => { this.pointerHold = false; });
    this.bindPress("c", () => this.cleanSuit());
    this.bindPress("e", () => { this.interactRequested = true; });
    this.events.on("update", (_time, delta) => this.updateEva(delta));
    addVignette(this, { alpha: 0.42 });
  }
  lightTexture() {
    const key = "arcade-eva-light";
    if (!this.textures.exists(key)) {
      const texture = this.textures.createCanvas(key, 256, 256);
      const context = texture.getContext();
      const gradient = context.createRadialGradient(128, 128, 36, 128, 128, 128);
      gradient.addColorStop(0, "rgba(0,0,0,0)");
      gradient.addColorStop(0.45, "rgba(0,0,0,0.06)");
      gradient.addColorStop(1, "rgba(0,0,0,0.72)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 256, 256);
      texture.refresh();
    }
    return key;
  }
  cellCenter(x, y) {
    return { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL };
  }
  drawTerrain() {
    const g = this.terrain;
    g.clear();
    for (let y = 0; y < EVA_HEIGHT; y += 1) {
      for (let x = 0; x < EVA_WIDTH; x += 1) {
        const px = x * CELL;
        const py = y * CELL;
        const blocked = EVA_BLOCKED.has(`${x},${y}`);
        g.fillStyle(blocked ? NOIR.black : (x + y) % 2 ? NOIR.dossier : NOIR.raised, 1);
        g.fillRect(px + 2, py + 2, CELL - 4, CELL - 4);
        g.lineStyle(1, NOIR.rule, blocked ? 0.25 : 0.45);
        g.strokeRect(px + 2, py + 2, CELL - 4, CELL - 4);
        if (blocked) {
          g.lineStyle(2, NOIR.rule, 0.8);
          g.lineBetween(px + 30, py + 30, px + CELL - 30, py + CELL - 30);
          g.lineBetween(px + CELL - 30, py + 30, px + 30, py + CELL - 30);
        } else {
          g.fillStyle(NOIR.dim, 0.24);
          for (let dot = 0; dot < 16; dot += 1) {
            const dx = ((x * 47 + y * 23 + dot * 31) % (CELL - 24)) + 12;
            const dy = ((x * 17 + y * 61 + dot * 19) % (CELL - 24)) + 12;
            g.fillCircle(px + dx, py + dy, dot % 4 === 0 ? 2 : 1);
          }
        }
      }
    }
    this.add.text(16, 14, "N ↑ · 9 × 7 AUTHORITATIVE GRID · EACH CELL CROSSING IS A BLOOD ACTION", { fontFamily: MONO, fontSize: "12px", color: "#aaa59a" }).setDepth(4);
  }
  drawLandmarks() {
    for (const beacon of this.beacons.values()) beacon.container.destroy();
    this.beacons.clear();
    const state = this.controller.state;
    for (const landmark of EVA_LANDMARKS) {
      if (landmark.id === "lander") continue;
      const complete = landmark.bit && (state.eva.objectives & landmark.bit) !== 0;
      const { x, y } = this.cellCenter(landmark.x, landmark.y);
      const beacon = addObjectiveBeacon(this, x, y, landmark.name.toUpperCase(), { color: complete ? NOIR.dim : NOIR.red, depth: 12 });
      beacon.ring.setAlpha(complete ? 0.25 : 1);
      beacon.inner.setFillStyle(complete ? NOIR.dim : NOIR.red, complete ? 0.4 : 0.85);
      this.beacons.set(landmark.id, beacon);
    }
  }
  inputVector() {
    const touch = this.touch?.enabled ? this.touch.vector : { x: 0, y: 0 };
    const x = (this.isDown("arrowright", "d") ? 1 : 0) - (this.isDown("arrowleft", "a") ? 1 : 0) + touch.x;
    const y = (this.isDown("arrowdown", "s") ? 1 : 0) - (this.isDown("arrowup", "w") ? 1 : 0) + touch.y;
    const length = Math.hypot(x, y);
    return length > 1 ? { x: x / length, y: y / length } : { x, y };
  }
  interactActive() {
    return this.isDown("e") || this.isDown("space") || Boolean(this.touch?.action) || this.pointerHold;
  }
  updateEva(delta) {
    if (this.controller.paused) return;
    const dt = Math.min(50, delta) / 1000;
    const state = this.controller.state;
    if (state.phaseCode !== 6) { this.routeToState(); return; }
    if (state.eva.x !== this.authCell.x || state.eva.y !== this.authCell.y) {
      this.authCell = { x: state.eva.x, y: state.eva.y };
      if (!this.moving) {
        const center = this.cellCenter(this.authCell.x, this.authCell.y);
        this.px.x = center.x;
        this.px.y = center.y;
      }
      this.drawLandmarks();
    }
    if (state.substate === 1 && !this.moving) this.updateMovement(dt);
    this.updateMoving(dt);
    this.updateInteraction(dt);
    this.astronaut.setPosition(this.px.x, this.px.y);
    this.light.setPosition(this.px.x, this.px.y);
    if (this.moving && !this.controller.reduceMotion) animateAstronaut(this.astronaut, delta * 0.018);
    if (this.moving) {
      this.footprintClock += dt;
      if (this.footprintClock > 0.16) {
        this.footprintClock = 0;
        this.footprintGraphics.fillStyle(NOIR.dim, 0.45);
        this.footprintGraphics.fillEllipse(this.px.x - 6, this.px.y + 22, 5, 10);
        this.footprintGraphics.fillEllipse(this.px.x + 6, this.px.y + 22, 5, 10);
      }
    }
    const objectives = [1, 2, 4].filter((bit) => (state.eva.objectives & bit) !== 0).length;
    this.hud.update(state, `O2 ${state.resources.suitOxygenG} G · ENERGY ${state.resources.suitEnergyWh} WH · DUST ${state.resources.dustPpm} PPM · OBJ ${objectives}/3`);
    this.hud.setObjective(state.substate === 0 ? "Exit the lander and begin surface operations"
      : state.substate === 1 ? `Surface grid (${state.eva.x}, ${state.eva.y}) · complete objectives and return to the lander`
        : state.substate === 2 ? "At the lander · hold E to ingress" : "Crew inside · Blood resolving the next phase");
    this.controller.setPerformance({ checkpoint: `eva-${state.eva.x}-${state.eva.y}`, lastQuality: this.hold?.quality ?? this.controller.performance.lastQuality });
  }
  updateMovement(dt) {
    const input = this.inputVector();
    const magnitude = Math.hypot(input.x, input.y);
    if (this.rejectVector) {
      const sameDirection = Math.sign(input.x) === this.rejectVector.dx && Math.sign(input.y) === this.rejectVector.dy;
      if (magnitude < 0.2 || !sameDirection) this.rejectVector = null;
    }
    if (magnitude < 0.15) return;
    if (this.time.now < this.rejectUntil) return;
    const center = this.cellCenter(this.authCell.x, this.authCell.y);
    const minX = center.x - CELL / 2 + 22;
    const maxX = center.x + CELL / 2 - 22;
    const minY = center.y - CELL / 2 + 22;
    const maxY = center.y + CELL / 2 - 22;
    const speed = 150;
    const nx = this.px.x + input.x * speed * dt;
    const ny = this.px.y + input.y * speed * dt;
    const horizontal = Math.abs(input.x) >= Math.abs(input.y);
    if (horizontal && nx < minX) { this.tryCross(-1, 0); return; }
    if (horizontal && nx > maxX) { this.tryCross(1, 0); return; }
    if (!horizontal && ny < minY) { this.tryCross(0, -1); return; }
    if (!horizontal && ny > maxY) { this.tryCross(0, 1); return; }
    this.px.x = clamp(nx, minX, maxX);
    this.px.y = clamp(ny, minY, maxY);
  }
  tryCross(dx, dy) {
    const actionId = MOVE_ACTIONS[`${dx},${dy}`];
    if (!actionId) return;
    if (this.rejectVector && this.rejectVector.dx === dx && this.rejectVector.dy === dy) return;
    const target = { x: this.authCell.x + dx, y: this.authCell.y + dy };
    if (target.x < 0 || target.x >= EVA_WIDTH || target.y < 0 || target.y >= EVA_HEIGHT) {
      this.rejectMove(dx, dy, "GRID BOUNDARY");
      return;
    }
    const result = this.controller.dispatch(actionId);
    if (!result.accepted) {
      this.rejectMove(dx, dy, result.code);
      return;
    }
    const from = { x: this.px.x, y: this.px.y };
    const to = this.cellCenter(target.x, target.y);
    this.moving = { from, to, elapsed: 0, duration: this.controller.checkpointDuration(340) / 1000 };
    this.rejectVector = null;
    this.hud.bloodResult(result, `CELL ${target.x},${target.y}`);
    this.audio.play("servo");
  }
  rejectMove(dx, dy, code) {
    this.rejectVector = { dx, dy };
    this.rejectUntil = this.time.now + 420;
    const center = this.cellCenter(this.authCell.x, this.authCell.y);
    this.px.x = clamp(this.px.x, center.x - CELL / 2 + 22, center.x + CELL / 2 - 22);
    this.px.y = clamp(this.px.y, center.y - CELL / 2 + 22, center.y + CELL / 2 - 22);
    this.hud.message(`MOVE STOPPED · ${String(code).replaceAll("_", " ").toUpperCase()}`, { color: "#ff7567", duration: 1200 });
    this.controller.announce(`Move rejected. ${String(code).replaceAll("_", " ")}.`, true);
  }
  updateMoving(dt) {
    if (!this.moving) return;
    this.moving.elapsed += dt;
    const t = clamp(this.moving.elapsed / Math.max(0.016, this.moving.duration));
    const eased = t * t * (3 - 2 * t);
    this.px.x = this.moving.from.x + (this.moving.to.x - this.moving.from.x) * eased;
    this.px.y = this.moving.from.y + (this.moving.to.y - this.moving.from.y) * eased;
    if (t >= 1) {
      this.px.x = this.moving.to.x;
      this.px.y = this.moving.to.y;
      this.authCell = { x: this.controller.state.eva.x, y: this.controller.state.eva.y };
      this.moving = null;
    }
  }
  currentLandmark() {
    const state = this.controller.state;
    return EVA_LANDMARKS.find((landmark) => landmark.id !== "lander" && landmark.x === state.eva.x && landmark.y === state.eva.y) ?? null;
  }
  interactionContext() {
    const state = this.controller.state;
    if (state.substate === 0) return { kind: "begin", label: "HOLD E · BEGIN EVA", action: "surface.eva.begin" };
    if (state.substate === 2) return { kind: "ingress", label: "HOLD E · INGRESS", action: "surface.eva.ingress" };
    if (state.substate !== 1) return null;
    const atLander = state.eva.x === 1 && state.eva.y === 5;
    if (atLander) {
      if (this.controller.isLegal("surface.eva.return_to_lander")) return { kind: "return", label: "HOLD E · RETURN TO LANDER", action: "surface.eva.return_to_lander" };
      return { kind: "none", label: "OBJECTIVE REQUIRED BEFORE RETURN", action: null };
    }
    const landmark = this.currentLandmark();
    if (landmark?.action) {
      const complete = landmark.bit && (state.eva.objectives & landmark.bit) !== 0;
      if (!complete && this.controller.isLegal(landmark.action, 0)) {
        const label = landmark.action === "surface.eva.collect_sample" ? "HOLD + RELEASE E · SAMPLE"
          : landmark.action === "surface.eva.deploy_relay" ? "HOLD + RELEASE E · DEPLOY RELAY" : "HOLD + RELEASE E · VOLATILES";
        return { kind: "procedure", label, action: landmark.action, landmark };
      }
      if (!complete) return { kind: "none", label: "OBJECTIVE NOT LEGAL IN CURRENT BLOOD STATE", action: null };
    }
    return null;
  }
  updateInteraction(dt) {
    const context = this.interactionContext();
    const active = this.interactActive();
    const state = this.controller.state;
    this.interactionGraphics.clear();
    if (!context) {
      this.interactionText.setText("");
      this.contextButton.container.setVisible(false);
      if (!active) this.hold = null;
      return;
    }
    this.contextButton.container.setVisible(Boolean(context.action) && !this.touch?.enabled);
    this.contextButton.setLabel(context.label);
    const labelPosition = this.cellCenter(state.eva.x, state.eva.y);
    this.interactionText.setPosition(labelPosition.x, labelPosition.y - 100);
    this.interactionText.setText(context.label);
    if (!context.action) { this.hold = null; return; }
    if (active && !this.hold) {
      this.hold = { ...context, progress: 0, marker: this.controller.noTimer ? 72 : 0, direction: 1 };
    } else if (!active && this.hold) {
      const released = this.hold;
      this.hold = null;
      if (released.kind === "procedure" && released.progress > 0.22) this.completeProcedure(released);
      return;
    }
    if (!this.hold) return;
    const duration = this.controller.settings.test_mode ? 0.45 : context.kind === "procedure" ? 1.35 : 0.8;
    this.hold.progress = clamp(this.hold.progress + dt / duration);
    if (this.hold.kind === "procedure") {
      if (!this.controller.noTimer && !this.controller.reduceMotion) {
        this.hold.marker += dt * 110 * this.hold.direction;
        if (this.hold.marker > 100) { this.hold.marker = 100; this.hold.direction = -1; }
        if (this.hold.marker < 0) { this.hold.marker = 0; this.hold.direction = 1; }
      } else this.hold.marker = 72;
      this.hold.quality = clamp(Math.round(100 - Math.abs(this.hold.marker - 72) * 2.2));
    }
    this.drawHoldRing(this.hold);
    if (this.hold.progress >= 1) {
      const completed = this.hold;
      this.hold = null;
      if (completed.kind === "procedure") this.completeProcedure(completed);
      else this.completeSimple(completed);
    }
  }
  drawHoldRing(hold) {
    const g = this.interactionGraphics;
    const center = this.cellCenter(this.controller.state.eva.x, this.controller.state.eva.y);
    g.lineStyle(3, NOIR.rule, 0.8);
    g.strokeCircle(center.x, center.y, 58);
    g.lineStyle(4, NOIR.red, 1);
    g.beginPath();
    g.arc(center.x, center.y, 58, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hold.progress, false);
    g.strokePath();
    if (hold.kind === "procedure") {
      const x = center.x - 64;
      const y = center.y + 76;
      g.fillStyle(NOIR.black, 0.85);
      g.fillRect(x, y, 128, 12);
      g.fillStyle(NOIR.paper, 0.22);
      g.fillRect(x + 54, y, 28, 12);
      g.fillStyle(NOIR.red, 1);
      g.fillRect(x + clamp(hold.marker, 0, 100) * 1.28 - 2, y - 5, 4, 22);
      this.interactionText.setText(`${hold.label} · QUALITY ${hold.quality ?? 0}`);
    }
  }
  completeSimple(hold) {
    const result = this.controller.dispatch(hold.action);
    this.hud.bloodResult(result, hold.kind.toUpperCase());
    if (result.accepted) {
      this.audio.play(hold.kind === "ingress" ? "hatch" : "accept");
      if (hold.kind === "begin") this.hud.message("EVA STARTED · BLOOD GRID ACTIVE", { duration: 1000 });
      this.time.delayedCall(this.checkpointDuration(600), () => {
        if (this.controller.state.phaseCode !== 6) this.routeToState();
      });
    }
  }
  completeProcedure(hold) {
    const parameter = clamp(Math.round(hold.quality ?? 0));
    const result = this.controller.dispatch(hold.action, parameter);
    this.hud.bloodResult(result, `PROCEDURE QUALITY ${parameter}`);
    if (result.accepted) {
      this.controller.setPerformance({ lastQuality: parameter, lastAction: hold.action });
      this.audio.play("commit");
      this.drawLandmarks();
    }
  }
  cleanSuit() {
    if (!this.controller.isLegal("surface.eva.clean_suit")) {
      this.hud.message("SUIT CLEANING NOT LEGAL HERE", { color: "#ff7567", duration: 1000 });
      return;
    }
    const result = this.controller.dispatch("surface.eva.clean_suit");
    this.hud.bloodResult(result, "SUIT CLEANING");
  }
}
export { Phaser };