import Phaser from "phaser";
import { ArcadeBaseScene } from "../ArcadeBaseScene.js";
import { addVignette, clamp, drawStarfield, lerp, makeButton, MONO, TouchRig, updateStarfield } from "../kit.js";
import { drawEarth, drawMoon, drawSpacecraft, NOIR } from "../../game/art.js";
import { ACTION_BY_ID } from "../format.js";

const SIMPLE_CHECKPOINTS = {
  2: { action: "launch.checkout", label: "LAUNCH CHECKOUT", distance: 1300 },
  11: { action: "transit.commit_tli", label: "TRANSLUNAR INJECTION", distance: 1500 },
  12: { action: "transit.advance_watch", label: "ADVANCE WATCH", distance: 1300 },
  16: { action: "transit.continue_lunar_coast", label: "LUNAR COAST", distance: 1500 },
  18: { action: "approach.commit_landing", label: "COMMIT LANDING", distance: 1300 },
};

export class ArcadeTransitScene extends ArcadeBaseScene {
  constructor() { super("ArcadeTransitScene"); }
  create() {
    this.arcadeCreate({
      stage: "transit",
      objective: "Fly the corridor. Clear debris, hit the checkpoints, resolve anomalies.",
      controls: "ARROWS / WASD · STEER     HOLD SPACE · THRUST     E · INTERACT",
      ambient: "transit",
    });
    const width = this.scale.width;
    const height = this.scale.height;
    this.starLayers = drawStarfield(this, { density: 1.15 });
    this.earth = drawEarth(this, width * 0.08, height * 0.74, Math.min(110, width * 0.1), { alpha: 0.7 }).setDepth(-4);
    this.moon = drawMoon(this, width * 0.91, height * 0.20, Math.min(52, width * 0.05), { alpha: 0.85 }).setDepth(-4);
    this.player = drawSpacecraft(this, width * 0.27, height * 0.55, Math.max(0.8, Math.min(1.15, width / 1200)), { red: true }).setDepth(20);
    this.playerX = width * 0.27;
    this.playerY = height * 0.55;
    this.player.setPosition(this.playerX, this.playerY);
    this.flame = this.add.graphics().setDepth(19);
    this.debris = [];
    this.debrisClock = 0;
    this.collisionCooldown = 0;
    this.speed = 270;
    this.scroll = 0;
    this.quality = 100;
    this.collisions = 0;
    this.gate = null;
    this.event = null;
    this.choiceButtons = [];
    this.eventGraphics = this.add.graphics().setDepth(40);
    this.eventText = this.add.text(width / 2, height * 0.20, "", { fontFamily: MONO, fontSize: "15px", color: "#f0eadc", align: "center", wordWrap: { width: width * 0.82 } }).setOrigin(0.5).setDepth(41);
    this.eventSubtext = this.add.text(width / 2, height * 0.20 + 32, "", { fontFamily: MONO, fontSize: "11px", color: "#aaa59a", align: "center", wordWrap: { width: width * 0.82 } }).setOrigin(0.5).setDepth(41);
    this.touch = new TouchRig(this, { thrustLabel: "THRUST", actionLabel: "LOCK" });
    addVignette(this, { alpha: 0.5 });
    this.bindPress("e", () => this.interact());
    this.bindPress("1", () => this.chooseResolution(0));
    this.bindPress("2", () => this.chooseResolution(1));
    this.bindPress("3", () => this.chooseResolution(2));
    this.bindPress("4", () => this.chooseResolution(3));
    this.setCheckpoint();
    this.events.on("update", (_time, delta) => this.updateFlight(delta));
    this.events.on("shutdown", () => this.clearChoices());
  }
  flightInput() {
    const touch = this.touch?.enabled ? this.touch.vector : { x: 0, y: 0 };
    let x = (this.isDown("arrowright", "d") ? 1 : 0) - (this.isDown("arrowleft", "a") ? 1 : 0) + touch.x;
    let y = (this.isDown("arrowdown", "s") ? 1 : 0) - (this.isDown("arrowup", "w") ? 1 : 0) + touch.y;
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1), thrust: this.isDown("space") || Boolean(this.touch?.thrust) };
  }
  updateFlight(delta) {
    if (this.controller.paused) return;
    const dt = Math.min(50, delta) / 1000;
    const input = this.flightInput();
    if (!this.controller.reduceMotion) updateStarfield(this.starLayers, delta, this.speed / 260);
    this.collisionCooldown = Math.max(0, this.collisionCooldown - delta);
    if (this.event) {
      this.updateEvent(dt, input);
      this.drawPlayer(input.thrust);
      return;
    }
    const targetSpeed = input.thrust ? 410 : 270;
    this.speed = lerp(this.speed, targetSpeed, Math.min(1, dt * 2.4));
    const width = this.scale.width;
    const height = this.scale.height;
    this.playerX = clamp(this.playerX + input.x * 250 * dt, width * 0.12, width * 0.55);
    this.playerY = clamp(this.playerY + input.y * 230 * dt, height * 0.24, height * 0.78);
    this.player.setPosition(this.playerX, this.playerY);
    this.scroll += this.speed * dt;
    this.debrisClock += delta;
    const spawnEvery = this.controller.settings.test_mode ? 520 : 720;
    if (this.debrisClock > spawnEvery) {
      this.debrisClock = 0;
      this.spawnDebris();
    }
    for (const rock of [...this.debris]) {
      rock.x -= (this.speed + rock.drift) * dt;
      rock.y += rock.vy * dt;
      rock.rotation += rock.spin * dt;
      rock.graphics.setPosition(rock.x, rock.y).setRotation(rock.rotation);
      if (rock.x < -100 || rock.y < -120 || rock.y > height + 120) this.removeDebris(rock);
      else if (this.collisionCooldown <= 0 && Math.hypot(rock.x - this.playerX, rock.y - this.playerY) < rock.radius + 30) {
        this.hitDebris(rock);
      }
    }
    if (this.gate) {
      this.gate.x -= this.speed * dt;
      this.gate.container.setX(this.gate.x);
      if (this.gate.x <= this.playerX + 24) this.reachGate();
    }
    this.drawPlayer(input.thrust);
    const state = this.controller.state;
    const next = this.gate?.label ?? (this.event ? this.event.kind.toUpperCase() : "CHECKPOINT");
    this.hud.setObjective(`${state.phase === "launch" ? "Launch" : state.phase === "lunar_approach" ? "Lunar approach" : "Transit"} · ${next}`);
    this.hud.update(state, `VEL ${Math.round(this.speed / 10)} · PERF ${Math.round(this.quality)}`);
    this.controller.setPerformance({ quality: this.quality, collisions: this.collisions, checkpoint: this.gate?.label ?? null });
  }
  drawPlayer(thrust) {
    this.flame.clear();
    const length = thrust ? 44 : 22;
    this.flame.fillStyle(NOIR.red, 0.85);
    this.flame.fillTriangle(this.playerX - 54, this.playerY - 7, this.playerX - 54, this.playerY + 7, this.playerX - 54 - length, this.playerY);
    this.flame.fillStyle(NOIR.paper, 0.7);
    this.flame.fillTriangle(this.playerX - 54, this.playerY - 3, this.playerX - 54, this.playerY + 3, this.playerX - 54 - length * 0.55, this.playerY);
  }
  spawnDebris() {
    const width = this.scale.width;
    const height = this.scale.height;
    const radius = 10 + Math.random() * 24;
    const graphics = this.add.graphics().setDepth(18);
    graphics.fillStyle(NOIR.black, 1);
    graphics.lineStyle(1.5, NOIR.dim, 0.9);
    graphics.beginPath();
    const points = 7;
    for (let index = 0; index < points; index += 1) {
      const angle = (index / points) * Math.PI * 2;
      const r = radius * (0.72 + Math.random() * 0.35);
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r;
      if (index === 0) graphics.moveTo(x, y); else graphics.lineTo(x, y);
    }
    graphics.closePath();
    graphics.fillPath();
    graphics.strokePath();
    graphics.lineStyle(1, NOIR.rule, 0.7);
    graphics.strokeCircle(-radius * 0.2, -radius * 0.1, radius * 0.25);
    const rock = {
      graphics,
      radius,
      x: width + radius + 30,
      y: height * (0.24 + Math.random() * 0.56),
      vy: (Math.random() - 0.5) * 40,
      drift: (Math.random() - 0.5) * 60,
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 1.4,
    };
    graphics.setPosition(rock.x, rock.y);
    this.debris.push(rock);
  }
  removeDebris(rock) {
    rock.graphics.destroy();
    this.debris = this.debris.filter((entry) => entry !== rock);
  }
  hitDebris(rock) {
    this.collisionCooldown = 900;
    this.collisions += 1;
    this.quality = clamp(this.quality - 8);
    this.speed *= 0.78;
    this.removeDebris(rock);
    if (!this.controller.reduceMotion) this.cameras.main.shake(this.duration(180), 0.012);
    this.hud.message(`IMPACT · PERFORMANCE ${Math.round(this.quality)}`, { color: "#ff7567", duration: 1000 });
    this.audio.play("warning");
    this.controller.setPerformance({ quality: this.quality, collisions: this.collisions });
  }
  spawnGate(label, distance) {
    this.clearGate();
    const width = this.scale.width;
    const x = this.controller.settings.test_mode
      ? this.playerX + Math.max(320, distance * 0.34)
      : width + Math.max(260, distance * 0.42);
    const container = this.add.container(x, 0).setDepth(16);
    const graphics = this.add.graphics();
    graphics.lineStyle(2, NOIR.red, 0.9);
    graphics.lineBetween(0, this.scale.height * 0.20, 0, this.scale.height * 0.80);
    graphics.lineStyle(1, NOIR.paper, 0.6);
    graphics.lineBetween(18, this.scale.height * 0.24, 18, this.scale.height * 0.76);
    for (let y = this.scale.height * 0.24; y < this.scale.height * 0.78; y += 42) {
      graphics.fillStyle(NOIR.red, 0.8);
      graphics.fillTriangle(0, y, 12, y + 7, 0, y + 14);
    }
    const text = this.add.text(0, this.scale.height * 0.16, label, { fontFamily: MONO, fontSize: "12px", color: "#ff7567", letterSpacing: 2 }).setOrigin(0.5);
    container.add([graphics, text]);
    this.gate = { x, label, container, distance };
  }
  clearGate() {
    this.gate?.container?.destroy();
    this.gate = null;
  }
  setCheckpoint() {
    if (this.controller.paused) return;
    const state = this.controller.state;
    if (state.phaseCode === 10) { this.go("ArcadeDebriefScene"); return; }
    if (state.phaseCode === 5) { this.go("ArcadeDescentScene"); return; }
    if (state.phaseCode === 2) {
      const checkpoint = SIMPLE_CHECKPOINTS[2];
      this.spawnGate(checkpoint.label, this.checkpointDistance(checkpoint.distance));
      return;
    }
    if (state.phaseCode === 3 && state.substate === 0) {
      this.spawnGate(SIMPLE_CHECKPOINTS[11].label, this.checkpointDistance(SIMPLE_CHECKPOINTS[11].distance));
      return;
    }
    if (state.phaseCode === 3 && state.substate === 1) {
      this.startAnomaly(state.pendingEventCode === 2 ? "seal" : "nav");
      return;
    }
    if (state.phaseCode === 3 && state.substate === 2) {
      const transitResolved = this.controller.history().filter((record) => [13, 14, 15, 47, 48, 49, 50].includes(record.actionCode)).length;
      if (transitResolved < 2 && this.controller.isLegal("transit.advance_watch")) {
        this.spawnGate(SIMPLE_CHECKPOINTS[12].label, this.checkpointDistance(SIMPLE_CHECKPOINTS[12].distance));
      } else {
        this.spawnGate(SIMPLE_CHECKPOINTS[16].label, this.checkpointDistance(SIMPLE_CHECKPOINTS[16].distance));
      }
      return;
    }
    if (state.phaseCode === 4 && state.substate === 0) {
      this.startAnomaly("capture");
      return;
    }
    if (state.phaseCode === 4 && state.substate === 1) {
      this.spawnGate(SIMPLE_CHECKPOINTS[18].label, this.checkpointDistance(SIMPLE_CHECKPOINTS[18].distance));
      return;
    }
    this.routeToState();
  }
  checkpointDistance(base) {
    return this.controller.settings.test_mode ? Math.min(420, base * 0.3) : base;
  }
  reachGate() {
    if (!this.gate || this.event) return;
    const label = this.gate.label;
    const code = Object.entries(SIMPLE_CHECKPOINTS).find(([, checkpoint]) => checkpoint.label === label)?.[0];
    this.clearGate();
    const action = {
      [SIMPLE_CHECKPOINTS[2].label]: "launch.checkout",
      [SIMPLE_CHECKPOINTS[11].label]: "transit.commit_tli",
      [SIMPLE_CHECKPOINTS[12].label]: "transit.advance_watch",
      [SIMPLE_CHECKPOINTS[16].label]: "transit.continue_lunar_coast",
      [SIMPLE_CHECKPOINTS[18].label]: "approach.commit_landing",
    }[label];
    if (!action) return;
    const result = this.controller.dispatch(action);
    this.hud.bloodResult(result, action === "approach.commit_landing" ? "DESCENT INTERFACE" : "CHECKPOINT");
    if (result.accepted) {
      this.audio.play(action === "launch.checkout" ? "ignition" : "commit");
      if (!this.controller.reduceMotion) this.cameras.main.flash(this.duration(150), 240, 234, 220, false);
      this.time.delayedCall(this.checkpointDuration(500), () => this.setCheckpoint());
    } else {
      this.hud.message("CHECKPOINT REJECTED · USE TEXT CONTROLS TO REVIEW", { color: "#ff7567", duration: 3000 });
      this.time.delayedCall(1200, () => this.setCheckpoint());
    }
    void code;
  }
  startAnomaly(kind) {
    this.clearGate();
    this.event = {
      kind,
      quality: null,
      locked: false,
      hold: 0,
      target: { x: this.scale.width * 0.62, y: this.scale.height * 0.52 },
      reticle: { x: this.scale.width * 0.62, y: this.scale.height * 0.52 + 130 },
      time: 0,
      nodes: [0, 0, 0, 0],
      cleaned: 0,
    };
    const copy = {
      nav: ["NAVIGATION RESIDUAL · ALIGN THE STAR TRACKER", "STEER THE RETICLE INTO THE MOVING TARGET · HOLD E / ACT TO LOCK"],
      seal: ["SEAL CONTAMINATION · REPAIR THE PRESSURE BOUNDARY", "HOLD E / ACT OVER EACH LEAK NODE · FOUR SEGMENTS"],
      capture: ["LUNAR ORBIT CAPTURE · ALIGN THE INSERTION SOLUTION", "STEER THE RETICLE INTO THE MOVING TARGET · HOLD E / ACT TO LOCK"],
    }[kind];
    this.eventText.setText(copy[0]);
    this.eventSubtext.setText(copy[1]);
    this.hud.setControls("ARROWS / WASD · MOVE RETICLE     HOLD E / ACT · LOCK OR CLEAN");
    this.audio.play("warning");
  }
  updateEvent(dt, input) {
    const event = this.event;
    if (!event) return;
    event.time += dt;
    const width = this.scale.width;
    const height = this.scale.height;
    const centerX = width * 0.62;
    const centerY = height * 0.52;
    if (event.kind === "nav" || event.kind === "capture") {
      const motion = this.controller.noTimer || this.controller.reduceMotion ? 0 : 1;
      event.target.x = centerX + Math.cos(event.time * 1.1) * width * 0.11 * motion;
      event.target.y = centerY + Math.sin(event.time * 1.6) * height * 0.12 * motion;
    }
    event.reticle.x = clamp(event.reticle.x + input.x * 260 * dt, centerX - width * 0.20, centerX + width * 0.20);
    event.reticle.y = clamp(event.reticle.y + input.y * 220 * dt, centerY - height * 0.20, centerY + height * 0.20);
    const distance = Math.hypot(event.reticle.x - event.target.x, event.reticle.y - event.target.y);
    const active = this.isDown("e") || this.isDown("space") || Boolean(this.touch?.action);
    if (event.kind === "seal") {
      let cleanedNow = 0;
      for (let index = 0; index < 4; index += 1) {
        if (event.nodes[index] >= 1) { cleanedNow += 1; continue; }
        const node = this.sealNodePosition(index);
        if (active && Math.hypot(event.reticle.x - node.x, event.reticle.y - node.y) < 48) {
          event.nodes[index] = clamp(event.nodes[index] + dt / (this.controller.settings.test_mode ? 0.35 : 0.85), 0, 1);
        }
        if (event.nodes[index] >= 1) cleanedNow += 1;
      }
      event.cleaned = cleanedNow;
      if (cleanedNow === 4 && !event.locked) {
        event.quality = clamp(Math.round(70 + this.quality * 0.3));
        event.locked = true;
        this.showResolutions();
      }
    } else if (active && !event.locked) {
      event.hold += dt;
      if (event.hold > (this.controller.settings.test_mode ? 0.25 : 0.65)) {
        event.quality = clamp(Math.round(100 - (distance / (Math.min(width, height) * 0.26)) * 100));
        event.locked = true;
        if (event.kind === "capture") this.resolveCapture();
        else this.showResolutions();
      }
    } else if (!active) {
      event.hold = Math.max(0, event.hold - dt * 2);
    }
    this.drawEvent();
  }
  sealNodePosition(index) {
    const width = this.scale.width;
    const height = this.scale.height;
    const positions = [[0.52, 0.38], [0.72, 0.38], [0.52, 0.66], [0.72, 0.66]];
    return { x: width * positions[index][0], y: height * positions[index][1] };
  }
  drawEvent() {
    const event = this.event;
    const g = this.eventGraphics;
    g.clear();
    if (!event) return;
    const width = this.scale.width;
    const height = this.scale.height;
    if (event.kind === "seal") {
      g.fillStyle(NOIR.dossier, 0.95);
      g.fillRect(width * 0.46, height * 0.30, width * 0.32, height * 0.44);
      g.lineStyle(2, NOIR.paper, 0.85);
      g.strokeRect(width * 0.46, height * 0.30, width * 0.32, height * 0.44);
      g.lineStyle(1, NOIR.rule, 0.8);
      g.lineBetween(width * 0.62, height * 0.30, width * 0.62, height * 0.74);
      for (let index = 0; index < 4; index += 1) {
        const node = this.sealNodePosition(index);
        const progress = event.nodes[index];
        g.lineStyle(3, progress >= 1 ? NOIR.paper : NOIR.red, 1);
        g.strokeCircle(node.x, node.y, 25);
        g.fillStyle(progress >= 1 ? NOIR.paper : NOIR.red, 0.25 + progress * 0.6);
        g.fillCircle(node.x, node.y, 9 + progress * 12);
        g.lineStyle(2, NOIR.dim, 0.8);
        g.beginPath();
        g.arc(node.x, node.y, 33, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress, false);
        g.strokePath();
      }
    } else {
      g.lineStyle(1, NOIR.rule, 0.8);
      g.strokeCircle(event.target.x, event.target.y, 70);
      g.strokeCircle(event.target.x, event.target.y, 42);
      g.lineStyle(2, NOIR.paper, 0.9);
      g.strokeCircle(event.target.x, event.target.y, 14);
      g.lineBetween(event.target.x - 24, event.target.y, event.target.x + 24, event.target.y);
      g.lineBetween(event.target.x, event.target.y - 24, event.target.x, event.target.y + 24);
    }
    g.lineStyle(2, NOIR.red, 1);
    g.strokeCircle(event.reticle.x, event.reticle.y, 12);
    g.lineBetween(event.reticle.x - 22, event.reticle.y, event.reticle.x + 22, event.reticle.y);
    g.lineBetween(event.reticle.x, event.reticle.y - 22, event.reticle.x, event.reticle.y + 22);
    const progress = event.kind === "seal" ? event.cleaned / 4 : clamp(event.hold / 0.65);
    g.fillStyle(NOIR.black, 0.8);
    g.fillRect(width * 0.37, height * 0.82, width * 0.26, 12);
    g.fillStyle(event.locked ? NOIR.paper : NOIR.red, 0.9);
    g.fillRect(width * 0.37, height * 0.82, width * 0.26 * progress, 12);
  }
  interact() {
    if (!this.event || this.event.locked) return;
    this.event.hold = Math.max(this.event.hold, 0.1);
  }
  showResolutions() {
    this.clearChoices();
    const event = this.event;
    const ids = event.kind === "nav"
      ? ["transit.navigation.correct_now", "transit.navigation.gather_observation", "transit.navigation.protect_free_return"]
      : ["airlock.clean_and_inspect", "airlock.isolate", "airlock.use_reserve_gas", "airlock.shorten_surface_ops"];
    const legal = ids.filter((id) => {
      const parameter = ACTION_BY_ID[id].parameter === "quality" ? (event.quality ?? 0) : 0;
      return this.controller.isLegal(id, parameter);
    });
    event.choices = legal;
    this.eventSubtext.setText(`SOLUTION ${event.quality}/100 · CHOOSE ${legal.length > 1 ? `1–${legal.length}` : "1"} OR TAP A RESOLUTION`);
    const width = this.scale.width;
    const y = this.touch?.enabled ? this.scale.height * 0.78 : this.scale.height * 0.88;
    const buttonWidth = Math.min(250, (width - 40) / Math.max(1, legal.length) - 10);
    legal.forEach((id, index) => {
      const action = ACTION_BY_ID[id];
      const x = width / 2 + (index - (legal.length - 1) / 2) * (buttonWidth + 10);
      const button = makeButton(this, x, y, buttonWidth, 46, `[${index + 1}] ${action.label.toUpperCase()}`, () => this.chooseResolution(index), { primary: index === 0, fontSize: 11, depth: 60 });
      this.choiceButtons.push(button);
    });
    if (!legal.length) this.eventSubtext.setText("NO LEGAL RESOLUTION · REVIEW TEXT CONTROLS");
  }
  chooseResolution(index) {
    const event = this.event;
    if (!event?.locked || !event.choices?.length) return;
    const id = event.choices[index];
    if (!id) return;
    const parameter = ACTION_BY_ID[id].parameter === "quality" ? event.quality : 0;
    const result = this.controller.dispatch(id, parameter);
    this.hud.bloodResult(result, `INPUT ${parameter}`);
    if (result.accepted) {
      this.controller.setPerformance({ lastQuality: parameter, lastAction: id });
      this.audio.play("commit");
      this.clearChoices();
      this.event = null;
      this.eventGraphics.clear();
      this.eventText.setText("");
      this.eventSubtext.setText("");
      this.hud.setControls("ARROWS / WASD · STEER     HOLD SPACE · THRUST     E · INTERACT");
      this.time.delayedCall(this.checkpointDuration(650), () => this.setCheckpoint());
    } else {
      this.eventSubtext.setText(`NOT ACCEPTED · ${result.code} · CHOOSE ANOTHER LEGAL RESOLUTION`);
    }
  }
  resolveCapture() {
    const event = this.event;
    const quality = clamp(Math.round(event.quality * 0.8 + this.quality * 0.2));
    const result = this.controller.dispatch("approach.capture_lunar_orbit", quality);
    this.hud.bloodResult(result, `CAPTURE ${quality}`);
    if (result.accepted) {
      this.controller.setPerformance({ lastQuality: quality, lastAction: "approach.capture_lunar_orbit" });
      this.audio.play("commit");
      this.event = null;
      this.eventGraphics.clear();
      this.eventText.setText("");
      this.eventSubtext.setText("");
      this.hud.setControls("ARROWS / WASD · STEER     HOLD SPACE · THRUST");
      this.time.delayedCall(this.checkpointDuration(650), () => this.setCheckpoint());
    } else {
      event.locked = false;
      event.hold = 0;
      this.eventSubtext.setText(`CAPTURE REJECTED · ${result.code}`);
    }
  }
  clearChoices() {
    for (const button of this.choiceButtons) button.destroy();
    this.choiceButtons = [];
  }
}