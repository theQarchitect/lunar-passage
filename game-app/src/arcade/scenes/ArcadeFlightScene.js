import Phaser from "phaser";
import { NOIR, PAPER_CSS, RED_CSS, drawEarth, drawMoon, drawSpacecraft } from "../../game/art.js";
import { outcomeCopy } from "../../game/content.js";
import { ArcadeUI } from "../ArcadeUI.js";
import { createMenu } from "../menu.js";
import { clamp } from "../constants.js";
import { routeByPhase } from "../route.js";
import { createButtons, createStick, touchEnabled } from "../touch.js";
import { Particles, PART_CENTER, Starfield, drawRock, drawRocketPart, makeRock, seeded } from "../flight/FlightArt.js";

// Blood phases 2 (launch), 3 (transit), 4 (lunar approach).
// Gameplay only yields bounded 0..100 performance parameters; Blood decides everything else.

const FONT = "ui-monospace, SFMono-Regular, Menlo, monospace";
const WAYPOINTS = [
  { short: "EARTH", label: "EARTH", note: "The pad falls away behind the crew." },
  { short: "PARK", label: "PARKING ORBIT", note: "Low Earth orbit. The crew checks every system before the burn." },
  { short: "TLI", label: "TRANSLUNAR INJECTION", note: "The burn is done. The Moon is now the only way forward." },
  { short: "F-RET", label: "FREE-RETURN CORRIDOR", note: "Gravity alone can still bring the crew home." },
  { short: "SOI", label: "MOON SPHERE OF INFLUENCE", note: "The Moon now pulls harder than Earth." },
  { short: "LLO", label: "LUNAR ORBIT", note: "The crew circles the Moon, eyes on the landing site." },
];
const EVENT_COPY = {
  navigation_residual: { title: "NAVIGATION RESIDUAL", body: "The star tracker disagrees with the ground solution. Hold the reticle on the guide star to measure the error." },
  airlock_seal_contamination: { title: "AIRLOCK SEAL ALERT", body: "Pressure is bleeding past the hatch seal. Move the wrench to each lit bolt and torque it into the green band." },
};
const NAV_CHOICES = [
  { id: "transit.navigation.correct_now", key: "1", short: "CORRECT NOW", quality: true },
  { id: "transit.navigation.gather_observation", key: "2", short: "GATHER OBSERVATION", quality: true },
  { id: "transit.navigation.protect_free_return", key: "3", short: "PROTECT FREE-RETURN", quality: false },
];
const SEAL_CHOICES = [
  { id: "airlock.clean_and_inspect", key: "E", short: "CLEAN + INSPECT", quality: true, hot: ["E", "ENTER"] },
  { id: "airlock.isolate", key: "1", short: "ISOLATE", quality: false },
  { id: "airlock.use_reserve_gas", key: "2", short: "USE RESERVE GAS", quality: false },
  { id: "airlock.shorten_surface_ops", key: "3", short: "SHORTEN SURFACE OPS", quality: false },
];
const EVENT_ACTION_CODES = [13, 14, 15, 47, 48, 49, 50];
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

export class ArcadeFlightScene extends Phaser.Scene {
  constructor() { super("ArcadeFlightScene"); }

  // ------------------------------------------------------------------ setup
  create() {
    this.controller = this.registry.get("controller");
    this.audio = this.registry.get("audio");
    window.__LP_ARCADE_SCENE__ = this;
    this.dead = false;
    this.busy = false;
    this.auto = false;
    this.clock = 0;
    this.hudClock = 0;
    this.seen = new Set();
    this.rng = seeded(((this.controller.state.revision ?? 0) * 7919 + 17) >>> 0);
    this.tscale = this.controller.settings.test_mode ? 0.12 : 1;
    this.reduced = Boolean(this.controller.settings.reduced_motion);
    this.noTimer = Boolean(this.controller.settings.no_timer);
    this.ptrHeld = false;
    this.pressQueued = false;
    this.pilot = { x: 0, y: 0 };
    this.offset = { x: 0, y: 0 };
    this.strikes = 0;
    this.damage = [];
    this.obstacles = [];
    this.falling = [];
    this.choiceButtons = [];
    this.stage = "none";
    this.S = null;
    this.stripPos = 0;
    this.stripTarget = 0;

    this.cameras.main.setBackgroundColor(NOIR.field);
    this.layout();
    this.buildWorld();
    this.buildInput();

    this.ui = new ArcadeUI(this, this.controller, { title: "Flight", hint: "ARROWS / WASD steer · SPACE thrust · ◄ ► ENTER choose" });
    try { this.stick = createStick(this); } catch { this.stick = null; }
    try { createButtons(this, [{ label: "THRUST", key: "SPACE" }, { label: "ACT", key: "E" }]); } catch { /* touch helpers optional */ }

    this.scale.on("resize", this.onResize, this);
    this.events.once("shutdown", () => this.teardown());
    this.events.once("destroy", () => this.teardown());
    this.enterStage(true);
  }

  layout() {
    this.W = this.scale.width;
    this.H = this.scale.height;
    this.playTop = 104;
    // Touch: keep the choice row and waypoint strip above the virtual stick / buttons (bottom ~170 px).
    this.touch = touchEnabled(this);
    this.playBottom = this.H - (this.touch ? 236 : 118);
    this.midY = (this.playTop + this.playBottom) / 2;
    this.sc = clamp(this.W / 1200, 0.65, 1) * 0.9;
  }

  onResize() {
    if (this.dead) return;
    this.layout();
    this.stars?.resize(this.W, this.H);
    this.layoutStrip();
    this.ui?.resize();
  }

  teardown() {
    if (this.dead && this.tornDown) return;
    this.dead = true;
    this.tornDown = true;
    this.scale.off("resize", this.onResize, this);
    this.input.off("pointerdown", this.onPointerDown, this);
    this.input.off("pointerup", this.onPointerUp, this);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    try { this.input.keyboard?.removeCapture("UP,DOWN,LEFT,RIGHT,SPACE"); } catch { /* scene already gone */ }
    this.clearChoices();
    if (window.__LP_ARCADE_SCENE__ === this) window.__LP_ARCADE_SCENE__ = null;
  }

  buildWorld() {
    const { W, H } = this;
    this.stars = new Starfield(this, W, H, 0);
    this.haze = this.add.graphics().setDepth(1);
    this.hazeDots = Array.from({ length: 150 }, () => ({ x: this.rng() * W, y: this.rng() * H }));
    this.earth = drawEarth(this, 0, 0, 120, { alpha: 0.9 }).setDepth(2);
    this.moon = drawMoon(this, 0, 0, 60, { alpha: 0.95 }).setDepth(2);
    this.ground = this.add.graphics().setDepth(3);
    this.obsG = this.add.graphics().setDepth(12);
    this.gateG = this.add.graphics().setDepth(11);
    this.gateText = this.add.text(0, 0, "", { fontFamily: FONT, fontSize: "12px", color: PAPER_CSS, align: "center" }).setOrigin(0.5).setDepth(11);
    this.flame = this.add.graphics().setDepth(18);
    this.ship = drawSpacecraft(this, 0, 0, this.sc, { red: true }).setDepth(20);
    this.damageG = this.add.graphics().setDepth(21);
    this.rocket = this.add.container(0, 0).setDepth(20);
    this.parts = {};
    for (const kind of ["s1", "s2", "sm", "cap", "tower"]) {
      const g = this.add.graphics();
      drawRocketPart(g, kind);
      this.parts[kind] = g;
      this.rocket.add(g);
    }
    this.rocket.setScale(this.sc * 0.8);
    this.rocket.setVisible(false);
    this.particles = new Particles(this, 30);
    this.gameG = this.add.graphics().setDepth(14);
    this.gameText = this.add.text(this.W / 2, this.playTop + 14, "", { fontFamily: FONT, fontSize: "14px", color: PAPER_CSS, align: "center", wordWrap: { width: Math.min(720, this.W - 40) } }).setOrigin(0.5, 0).setDepth(15);
    this.gameSub = this.add.text(this.W / 2, this.playTop + 56, "", { fontFamily: FONT, fontSize: "11px", color: "#aaa59a", align: "center", wordWrap: { width: Math.min(720, this.W - 40) } }).setOrigin(0.5, 0).setDepth(15);
    this.centerText = this.add.text(this.W / 2, this.midY, "", { fontFamily: FONT, fontSize: "44px", color: PAPER_CSS, align: "center" }).setOrigin(0.5).setDepth(16);
    this.banner = null;
    this.buildStrip();
  }

  buildStrip() {
    this.stripG = this.add.graphics().setDepth(60);
    this.stripLabels = WAYPOINTS.map((wp) => this.add.text(0, 0, wp.short, { fontFamily: FONT, fontSize: "10px", color: "#aaa59a" }).setOrigin(0.5, 0).setDepth(61));
    this.stripCaption = this.add.text(0, 0, "", { fontFamily: FONT, fontSize: "10px", color: "#aaa59a" }).setOrigin(0, 1).setDepth(61);
    this.layoutStrip();
  }

  layoutStrip() {
    this.stripY = this.H - (this.touch ? 200 : 84);
    this.stripX0 = 64;
    this.stripX1 = this.W - 64;
    this.stripLabels.forEach((label, i) => label.setPosition(this.nodeX(i), this.stripY + 10));
    this.stripCaption.setPosition(18, this.stripY - 12);
  }

  nodeX(i) { return this.stripX0 + (this.stripX1 - this.stripX0) * (i / (WAYPOINTS.length - 1)); }

  buildInput() {
    const kb = this.input.keyboard;
    this.keys = kb.addKeys("W,A,S,D,UP,DOWN,LEFT,RIGHT");
    kb.addCapture("UP,DOWN,LEFT,RIGHT,SPACE");
    this.input.on("pointerdown", this.onPointerDown, this);
    this.input.on("pointerup", this.onPointerUp, this);
    // Window-level key tracking also sees the synthetic events from touch buttons.
    this.heldKeys = new Set();
    this.edgeKeys = new Set();
    const norm = (key) => (key === " " ? "space" : String(key).toLowerCase());
    this.onKeyDown = (event) => {
      const key = norm(event.key);
      if (!event.repeat && !this.heldKeys.has(key)) this.edgeKeys.add(key);
      this.heldKeys.add(key);
    };
    this.onKeyUp = (event) => { this.heldKeys.delete(norm(event.key)); };
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
  }

  onPointerDown(pointer, over) {
    if (over && over.length) return;
    this.ptrHeld = true;
    this.pressQueued = true;
  }

  onPointerUp() { this.ptrHeld = false; }

  readInput() {
    const k = this.keys;
    let x = (k.RIGHT.isDown || k.D.isDown ? 1 : 0) - (k.LEFT.isDown || k.A.isDown ? 1 : 0);
    let y = (k.DOWN.isDown || k.S.isDown ? 1 : 0) - (k.UP.isDown || k.W.isDown ? 1 : 0);
    if (this.stick?.active) { x += this.stick.x; y += this.stick.y; }
    const edge = (key) => this.edgeKeys.delete(key);
    const spaceHeld = this.heldKeys.has("space");
    const space = edge("space"); const e = edge("e");
    const press = space || e || this.pressQueued;
    this.pressQueued = false;
    const out = {
      x: clamp(x, -1, 1), y: clamp(y, -1, 1),
      thrust: spaceHeld || this.ptrHeld,
      hold: spaceHeld || this.ptrHeld,
      press,
      one: edge("1"), two: edge("2"), three: edge("3"), e, enter: edge("enter"),
    };
    this.edgeKeys.clear();
    return out;
  }

  // ------------------------------------------------------------- stage logic
  resolvedEvents() {
    try {
      return this.controller.history().filter((r) => EVENT_ACTION_CODES.includes(r.actionCode ?? r.action)).length;
    } catch { return 0; }
  }

  deriveStage() {
    const c = this.controller;
    const s = c.state;
    if (s.phaseCode < 2 || s.phaseCode > 4) return { kind: "route" };
    if (s.phaseCode === 2) return c.isLegal("launch.checkout") ? { kind: "launch" } : { kind: "wait" };
    if (s.phaseCode === 3) {
      if (s.pendingEvent === "navigation_residual") return { kind: "nav" };
      if (s.pendingEvent === "airlock_seal_contamination") return { kind: "seal" };
      if (s.pendingEvent) return { kind: "wait" };
      if (c.isLegal("transit.commit_tli")) return { kind: "tli" };
      const resolved = this.resolvedEvents();
      if (resolved < 2 && c.isLegal("transit.advance_watch")) return { kind: "leg", leg: "advance", resolved };
      if (c.isLegal("transit.continue_lunar_coast")) return { kind: "leg", leg: "continue", resolved };
      if (c.isLegal("transit.advance_watch")) return { kind: "leg", leg: "advance", resolved };
      return { kind: "wait" };
    }
    if (c.isLegal("approach.capture_lunar_orbit", 50)) return { kind: "capture" };
    if (c.isLegal("approach.commit_landing")) return { kind: "leg", leg: "landing", resolved: 0 };
    return { kind: "wait" };
  }

  legConfig(info) {
    const t = this.tscale;
    if (info.leg === "advance") {
      const from = 2 + 0.45 * Math.min(info.resolved, 2);
      return { action: "transit.advance_watch", label: "WATCH CHECKPOINT", field: "MICROMETEOROID FIELD", from, to: from + 0.45, dist: 6200 * t, density: 0.45 };
    }
    if (info.leg === "continue") {
      return { action: "transit.continue_lunar_coast", label: "MOON SPHERE OF INFLUENCE", field: "DEBRIS CORRIDOR", from: 2.9, to: 4, dist: 8400 * t, density: 0.75 };
    }
    return { action: "approach.commit_landing", label: "LANDING COMMIT", field: "ORBITAL DEBRIS LANE", from: 4.8, to: 5, dist: 6000 * t, density: 0.9 };
  }

  enterStage(first = false) {
    if (this.dead) return;
    this.busy = false;
    this.clearChoices();
    this.gateG.clear();
    this.gateText.setText("");
    this.gameG.clear();
    this.gameText.setText("");
    this.gameSub.setText("");
    this.centerText.setText("");
    this.ui?.setAccessibleActions([]);
    const info = this.deriveStage();
    if (info.kind === "route") { routeByPhase(this); this.stage = "route"; return; }
    this.stage = info.kind;
    this.S = {};
    this.obstacles.length = 0;
    const W = this.W;
    this.rocket.setVisible(info.kind === "launch");
    this.ship.setVisible(info.kind !== "launch");
    this.damageG.setVisible(info.kind !== "launch");

    let target;
    if (info.kind === "launch") target = 0;
    else if (info.kind === "tli") target = 1;
    else if (info.kind === "nav" || info.kind === "seal") target = 2 + 0.45 * Math.min(this.resolvedEvents(), 2);
    else if (info.kind === "capture") target = 4;
    else if (info.kind === "leg") target = this.legConfig(info).from;
    else target = this.stripTarget;
    this.stripTarget = target;
    if (first) { this.stripPos = target; this.lastWp = Math.floor(target + 1e-6); }

    const idle = { x: W * 0.28, y: this.midY };
    if (info.kind !== "launch") {
      if (first || this.pilot.x === 0) { this.pilot.x = idle.x; this.pilot.y = idle.y; }
      this.offset.x = 0; this.offset.y = 0;
    }

    if (info.kind === "launch") this.initLaunch();
    else if (info.kind === "tli") this.initSweep();
    else if (info.kind === "leg") this.initLeg(info);
    else if (info.kind === "nav") this.initNav();
    else if (info.kind === "seal") this.initSeal();
    else if (info.kind === "capture") this.initCapture();
    else this.initWait();
    this.ui?.update();
  }

  // After any accepted Blood action.
  afterAccepted(id, resultLabel) {
    const state = this.controller.state;
    const title = (resultLabel ?? id).toUpperCase();
    this.showBanner(title, outcomeCopy(state.latestOutcomeCode), { ms: 4200 });
    this.audio?.play("commit");
    this.ui?.update();
    const target = routeByPhase(this);
    if (target) { this.dead = true; return; }
    this.busy = true;
    this.time.delayedCall(this.controller.checkpointDuration?.(900) ?? 900, () => { this.busy = false; this.enterStage(); });
  }

  commit(id, parameter = 0, label = null) {
    if (this.busy || this.dead) return false;
    if (!this.controller.isLegal(id, parameter)) {
      this.ui.setFeedback("Blood does not allow that action right now.", true);
      return false;
    }
    let result;
    try { result = this.controller.dispatch(id, parameter); } catch (error) {
      this.ui.setFeedback(`Dispatch failed: ${error.message ?? error}`, true);
      return false;
    }
    if (!result?.accepted) {
      this.ui.setFeedback(`Not accepted: ${String(result?.code ?? "unknown").replaceAll("_", " ")}. Try again.`, true);
      return false;
    }
    this.afterAccepted(id, label ?? result.action?.label);
    return true;
  }

  // -------------------------------------------------------------- banners
  showBanner(title, body, { danger = false, ms = 3600 } = {}) {
    this.banner?.destroy();
    const w = Math.min(640, this.W - 36);
    const c = this.add.container(this.W / 2, this.playTop + 6).setDepth(50);
    const t = this.add.text(0, 10, title, { fontFamily: FONT, fontSize: "15px", color: danger ? RED_CSS : PAPER_CSS, align: "center", wordWrap: { width: w - 30 } }).setOrigin(0.5, 0);
    const b = this.add.text(0, 12 + t.height + 6, body ?? "", { fontFamily: FONT, fontSize: "12px", color: "#aaa59a", align: "center", wordWrap: { width: w - 30 } }).setOrigin(0.5, 0);
    const h = 22 + t.height + b.height + 6;
    const g = this.add.graphics();
    g.fillStyle(NOIR.black, 1).fillRect(-w / 2, 0, w, h);
    g.lineStyle(2, danger ? NOIR.red : NOIR.paper, 0.9).strokeRect(-w / 2, 0, w, h);
    g.lineStyle(1, NOIR.rule, 0.8).strokeRect(-w / 2 + 4, 4, w - 8, h - 8);
    c.add([g, t, b]);
    this.banner = c;
    if (!this.reduced) { c.setAlpha(0); this.tweens.add({ targets: c, alpha: 1, duration: 160 }); }
    this.time.delayedCall(ms, () => {
      if (this.banner !== c) return;
      if (this.reduced) { c.destroy(); this.banner = null; } else this.tweens.add({ targets: c, alpha: 0, duration: 300, onComplete: () => { c.destroy(); if (this.banner === c) this.banner = null; } });
    });
    this.controller.announce?.(`${title}. ${body ?? ""}`, danger);
  }

  shake(ms = 180, intensity = 0.004) {
    if (this.reduced) return;
    this.cameras.main.shake(ms, intensity);
  }

  // ------------------------------------------------------------ backdrop
  updateBackdrop(dt, { dirX = -1, dirY = 0, speed = 40, starAlpha = 1 } = {}) {
    const s = this.reduced ? speed * 0.25 : speed;
    this.stars.draw(dt, dirX, dirY, s, starAlpha, !this.reduced);
    const pos = this.stripPos;
    const earthVis = clamp((pos - 0.85) / 0.4, 0, 1, 0);
    this.earth.setVisible(earthVis > 0).setAlpha(earthVis);
    const es = lerp(2.0, 0.12, clamp((pos - 1) / 3, 0, 1));
    this.earth.setPosition(lerp(this.W * 0.1, -20, clamp((pos - 1) / 3.2, 0, 1)), lerp(this.H * 0.85, this.H * 0.45, clamp((pos - 1) / 3, 0, 1)));
    this.earth.setScale(es);
    const ms = lerp(0.12, 2.3, ease(clamp((pos - 1) / 4, 0, 1)));
    this.moon.setVisible(pos > 0.9).setAlpha(clamp((pos - 0.9) / 0.5, 0, 1));
    this.moon.setPosition(lerp(this.W * 0.9, this.W * 0.82, clamp(pos / 5, 0, 1)), lerp(this.H * 0.22, this.midY - 30, clamp((pos - 3) / 2, 0, 1)));
    this.moon.setScale(ms);
  }

  // ---------------------------------------------------------- pilot helpers
  pilotPoints() {
    const rot = this.stage === "launch" ? this.rocket.rotation : 0;
    const cos = Math.cos(rot); const sin = Math.sin(rot);
    const span = this.stage === "launch" ? [-70, -10, 50] : [-34, 0, 40];
    const k = this.stage === "launch" ? this.rocket.scaleX : this.sc;
    return span.map((d) => ({ x: this.pilot.x + cos * d * k, y: this.pilot.y + sin * d * k, r: (this.stage === "launch" ? 11 : 15) * k * 1.1 }));
  }

  flyPilot(inp, dt) {
    const sp = 260;
    this.pilot.x = clamp(this.pilot.x + inp.x * sp * dt, this.W * 0.1, this.W * 0.5);
    this.pilot.y = clamp(this.pilot.y + inp.y * sp * 0.9 * dt, this.playTop + 24, this.playBottom - 24);
    this.placeShip(inp.thrust, dt, inp.y);
  }

  placeShip(thrust, dt, tilt = 0) {
    const bob = this.reduced ? 0 : Math.sin(this.clock * 2) * 2;
    this.ship.setPosition(this.pilot.x, this.pilot.y + bob).setRotation(tilt * 0.08);
    this.damageG.clear();
    this.damageG.setPosition(this.pilot.x, this.pilot.y + bob);
    this.damageG.lineStyle(1, NOIR.redHigh, 0.9);
    for (const d of this.damage) {
      this.damageG.lineBetween(d.x * this.sc, d.y * this.sc, (d.x + d.dx) * this.sc, (d.y + d.dy) * this.sc);
      this.damageG.lineBetween((d.x + d.dx) * this.sc, (d.y + d.dy) * this.sc, (d.x + d.dx * 1.6) * this.sc, (d.y + d.dy * 0.3) * this.sc);
    }
    if (this.invuln > 0 && Math.floor(this.clock * 16) % 2 === 0) this.ship.setAlpha(0.35); else this.ship.setAlpha(1);
    const g = this.flame;
    g.clear();
    const len = (thrust ? 34 : 12) + (this.reduced ? 0 : Math.random() * 8);
    const fx = this.pilot.x - 64 * this.sc; const fy = this.pilot.y + bob;
    g.fillStyle(NOIR.paper, 0.9);
    g.fillTriangle(fx, fy - 4 * this.sc, fx, fy + 4 * this.sc, fx - len * this.sc, fy);
    g.fillStyle(NOIR.red, 0.8);
    g.fillTriangle(fx, fy - 2, fx, fy + 2, fx - len * 0.6 * this.sc, fy);
    if (thrust && dt > 0 && Math.random() < 0.6) this.particles.emit(fx - 6, fy, { count: 1, angle: Math.PI, spread: 0.5, speed: 160, life: 0.5, size: 1, color: NOIR.paper });
  }

  // --------------------------------------------------------- obstacles
  spawnObstacle(density, dirX, dirY) {
    const r = this.rng();
    let kind = "rock"; let radius = 14 + this.rng() * 22; let own = 20 + this.rng() * 50;
    if (r > 0.72) { kind = "micro"; radius = 5; own = 260 + this.rng() * 160; }
    else if (r > 0.52) { kind = "junk"; radius = 20 + this.rng() * 12; own = 10 + this.rng() * 30; }
    const shape = kind === "micro" ? { kind: "micro", dots: [], verts: [] } : makeRock(this.rng, radius, kind);
    let x; let y;
    if (Math.abs(dirY) > Math.abs(dirX)) { x = lerp(this.W * 0.12, this.W - 20, this.rng()); y = this.playTop - 40; }
    else { x = this.W + 50; y = lerp(this.playTop + 20, this.playBottom - 20, this.rng()); }
    const drift = kind === "micro" && Math.abs(dirX) > Math.abs(dirY) ? (this.rng() - 0.5) * 90 : 0;
    this.obstacles.push({ x, y, rot: this.rng() * 6, spin: (this.rng() - 0.5) * 2, own, kind, radius, shape, dirX, dirY, vx: 0, vy: 0, drift });
    void density;
  }

  updateObstacles(dt, scroll, dirX, dirY, density, active) {
    if (active) {
      this.spawnClock = (this.spawnClock ?? 0) - dt;
      if (this.spawnClock <= 0) {
        this.spawnClock = lerp(1.6, 0.7, density) * (0.7 + this.rng() * 0.6) * (this.tscale < 1 ? 1.4 : 1);
        this.spawnObstacle(density, dirX, dirY);
      }
    }
    const g = this.obsG;
    g.clear();
    const pts = this.pilotPoints();
    for (let i = this.obstacles.length - 1; i >= 0; i -= 1) {
      const o = this.obstacles[i];
      const speed = scroll + o.own;
      o.vx = dirX * speed; o.vy = dirY * speed + o.drift;
      o.x += o.vx * dt; o.y += o.vy * dt;
      o.rot += o.spin * dt;
      if (o.x < -80 || o.y > this.H + 80 || o.y < this.playTop - 90 || o.x > this.W + 120) { this.obstacles.splice(i, 1); continue; }
      drawRock(g, { x: o.x, y: o.y, rot: o.rot, shape: o.shape, vx: o.vx, vy: o.vy });
      if (active && this.invuln <= 0 && !this.auto) {
        for (const p of pts) {
          const dx = p.x - o.x; const dy = p.y - o.y; const rr = p.r + o.radius * 0.85;
          if (dx * dx + dy * dy < rr * rr) { this.onHit(o); this.obstacles.splice(i, 1); break; }
        }
      }
    }
  }

  onHit(o) {
    this.strikes += 1;
    this.invuln = 1.1;
    this.slow = 0.9;
    this.shake(220, 0.006);
    this.particles.emit(o.x, o.y, { count: this.reduced ? 6 : 22, speed: 200, life: 0.7, size: 2, color: NOIR.redHigh });
    this.particles.emit(o.x, o.y, { count: this.reduced ? 4 : 14, speed: 140, life: 0.9, size: 1, color: NOIR.paper });
    if (this.stage === "leg") this.damage.push({ x: Phaser.Math.Between(-30, 30), y: Phaser.Math.Between(-10, 10), dx: Phaser.Math.Between(-10, 10), dy: Phaser.Math.Between(6, 16) });
    if (this.damage.length > 8) this.damage.shift();
    if (!this.reduced) this.cameras.main.flash(90, 217, 72, 59, false);
    this.audio?.play("alarm");
    this.ui.setFeedback(o.kind === "micro" ? "MICROMETEOROID STRIKE" : "DEBRIS IMPACT · hold steady", true);
  }

  // ------------------------------------------------------------ WAIT stage
  initWait() {
    this.gameText.setText("AWAITING CLEARANCE");
    this.gameSub.setText("Blood has no flight action available for this state. Re-checking.");
    this.S = { t: 0 };
  }
  updateWait(dt) {
    this.S.t += dt;
    this.placeShip(false, dt);
    if (this.S.t > 1) { this.S.t = 0; const next = this.deriveStage(); if (next.kind !== "wait") this.enterStage(); }
  }

  // -------------------------------------------------------------- LAUNCH
  initLaunch() {
    const { W } = this;
    this.rocket.setPosition(0, 0);
    for (const k of Object.keys(this.parts)) this.parts[k].setVisible(true);
    this.S = { count: this.tscale < 1 ? 1.6 : 4.5, p: 0, sep1: false, sep2: false, fair: false, done: false, shakeT: 0, tail: -130 };
    this.pilot.x = W * 0.22;
    this.offset.x = 0; this.offset.y = 0;
    this.invuln = 0; this.slow = 0;
    this.spawnClock = 4;
    this.ui.setHint("SPACE hold = throttle up · steer around debris");
    this.gameText.setText("LAUNCH ASCENT");
    this.gameSub.setText("Hold SPACE to push the throttle. Steer clear of debris. Stages separate on their own.");
    this.stripCaption.setText("PAD → PARKING ORBIT");
    this.ui.setAccessibleActions([{ id: "launch-assist", label: "Skip to orbit insertion", run: () => { this.S.p = 1; } }]);
  }

  updateLaunch(dt, inp) {
    const S = this.S;
    const { W } = this;
    const padY = this.playBottom - 12;
    if (S.count > 0) {
      const before = Math.ceil(S.count);
      S.count -= dt;
      const after = Math.ceil(Math.max(0, S.count));
      this.centerText.setText(S.count > 0 ? `T-${after}` : "IGNITION");
      if (after !== before && S.count > 0) this.audio?.play("servo");
      if (S.count <= 0) { this.audio?.play("ignition"); this.shake(500, 0.008); }
    } else if (this.centerText.text) {
      this.centerText.setText("");
    }
    const lit = S.count < 1.2;
    const lifted = S.count <= 0;
    if (lifted && !S.done) {
      const spd = (inp.thrust || this.auto ? 1.35 : 0.9) * (this.slow > 0 ? 0.55 : 1);
      S.p = Math.min(1, S.p + (dt / (30 * this.tscale)) * spd);
      if (this.auto) S.p = Math.min(1, S.p + dt * 0.5);
    }
    const p = S.p;
    const vert = clamp(1 - ease(clamp((p - 0.22) / 0.62, 0, 1)), 0, 1);
    const rot = -Math.PI / 2 * vert;
    const sc = this.rocket.scaleX;
    const padLocal = 130 * sc;
    const baseY = lerp(padY - padLocal, this.midY, ease(clamp(p / 0.3, 0, 1)));
    const baseX = lerp(W * 0.22, W * 0.3, ease(clamp(p / 0.8, 0, 1)));
    const move = lifted && !S.done;
    this.offset.x = clamp(this.offset.x + (move ? inp.x * 220 * dt : 0), -W * 0.09, W * 0.2);
    this.offset.y = clamp(this.offset.y + (move && p > 0.08 ? inp.y * 200 * dt : 0), -(this.midY - this.playTop - 40), this.playBottom - this.midY - 60);
    this.pilot.x = baseX + this.offset.x; this.pilot.y = baseY + this.offset.y;
    this.rocket.setPosition(this.pilot.x, this.pilot.y).setRotation(rot + (move ? inp.y * 0.05 : 0));
    this.invuln = Math.max(0, (this.invuln ?? 0) - dt);
    this.slow = Math.max(0, (this.slow ?? 0) - dt);

    // stage separation
    const cos = Math.cos(this.rocket.rotation); const sin = Math.sin(this.rocket.rotation);
    const worldAt = (lx) => ({ x: this.pilot.x + cos * lx * sc, y: this.pilot.y + sin * lx * sc });
    if (!S.sep1 && p >= 0.36) { S.sep1 = true; this.separate("s1", worldAt, "STAGE 1 SEPARATION", "The booster drops away. Second stage ignition."); S.tail = -40; }
    if (!S.sep2 && p >= 0.7) { S.sep2 = true; this.separate("s2", worldAt, "STAGE 2 SEPARATION", "Upper stage shut down. Service module takes over."); S.tail = 10; }
    if (!S.fair && p >= 0.9) { S.fair = true; this.separate("tower", worldAt, "ESCAPE TOWER JETTISON", "Orbit insertion in seconds."); }

    // exhaust
    const nozzle = worldAt(S.tail - 10);
    const gl = this.flame; gl.clear();
    if (lit && !S.done) {
      const burn = clamp(1.2 - S.count, 0, 1) * (inp.thrust || this.auto ? 1.25 : 1);
      const len = (30 + 55 * burn + (this.reduced ? 0 : Math.random() * 14)) * sc;
      const ax = -cos; const ay = -sin;
      const nx = -ay * 8 * sc; const ny = ax * 8 * sc;
      gl.fillStyle(NOIR.paper, 0.9);
      gl.fillTriangle(nozzle.x + nx, nozzle.y + ny, nozzle.x - nx, nozzle.y - ny, nozzle.x + ax * len, nozzle.y + ay * len);
      gl.fillStyle(NOIR.red, 0.85);
      gl.fillTriangle(nozzle.x + nx * 0.5, nozzle.y + ny * 0.5, nozzle.x - nx * 0.5, nozzle.y - ny * 0.5, nozzle.x + ax * len * 0.62, nozzle.y + ay * len * 0.62);
      const a = Math.atan2(ay, ax);
      this.particles.emit(nozzle.x, nozzle.y, { count: this.reduced ? 1 : 3, angle: a, spread: 0.7, speed: 220, life: 0.8, size: 2, color: NOIR.paper, drag: 0.8 });
      this.particles.emit(nozzle.x, nozzle.y, { count: 1, angle: a, spread: 0.5, speed: 180, life: 0.5, size: 2, color: NOIR.redHigh });
      if (p < 0.18) this.particles.emit(nozzle.x, padY + 4 - this.groundDrop(p), { count: this.reduced ? 1 : 4, angle: Math.random() < 0.5 ? 0 : Math.PI, spread: 0.6, speed: 160, life: 1.1, size: 2, color: NOIR.dim, gravity: -20, drag: 1.2 });
      if (!this.reduced && p < 0.25) { S.shakeT -= dt; if (S.shakeT <= 0) { S.shakeT = 0.12; this.cameras.main.shake(120, 0.0016); } }
    }

    this.drawGround(p, padY, lifted);
    const scroll = lifted ? 200 + 320 * p : 0;
    const dirX = -(1 - vert); const dirY = vert;
    const norm = Math.hypot(dirX, dirY) || 1;
    this.updateBackdrop(dt, { dirX: dirX / norm, dirY: dirY / norm, speed: scroll * 0.7, starAlpha: clamp((p - 0.04) / 0.3, 0.12, 1) });
    this.drawHaze(p, vert, scroll, dt);
    this.updateObstacles(dt, scroll, dirX / norm, dirY / norm, 0.35, lifted && p > 0.1 && p < 0.97 && !S.done);
    this.stripTarget = p;

    if (p >= 1 && !S.done) {
      S.done = true;
      this.gameText.setText("PARKING ORBIT REACHED");
      this.gameSub.setText("");
      if (!this.reduced) this.cameras.main.flash(180, 240, 234, 220, false);
      this.commit("launch.checkout", 0, "Launch checkout");
      if (!this.busy) this.time.delayedCall(1500, () => { if (this.S === S) S.done = false; }); // rejected: retry later
    }
  }

  groundDrop(p) { return ease(clamp(p / 0.5, 0, 1)) * this.H * 1.2; }

  separate(kind, worldAt, title, body) {
    this.parts[kind].setVisible(false);
    const c = PART_CENTER[kind];
    const at = worldAt(c);
    const g = this.add.graphics().setDepth(19);
    drawRocketPart(g, kind);
    g.setScale(this.rocket.scaleX).setRotation(this.rocket.rotation).setPosition(this.pilot.x, this.pilot.y);
    const back = this.rocket.rotation + Math.PI;
    this.falling.push({ g, vx: Math.cos(back) * 70 + (this.rng() - 0.5) * 30, vy: Math.sin(back) * 70 + 60, om: (this.rng() - 0.5) * 1.2, life: 3.2 });
    this.particles.emit(at.x, at.y, { count: this.reduced ? 8 : 34, speed: 240, life: 0.8, size: 2, color: NOIR.paper });
    this.particles.emit(at.x, at.y, { count: this.reduced ? 4 : 16, speed: 160, life: 0.6, size: 2, color: NOIR.redHigh });
    this.shake(260, 0.006);
    if (!this.reduced) this.cameras.main.flash(90, 240, 234, 220, false);
    this.audio?.play("servo");
    this.showBanner(title, body, { ms: 2600 });
  }

  updateFalling(dt) {
    for (let i = this.falling.length - 1; i >= 0; i -= 1) {
      const f = this.falling[i];
      f.life -= dt;
      f.g.x += f.vx * dt; f.g.y += f.vy * dt; f.g.rotation += f.om * dt;
      f.vy += 40 * dt;
      f.g.setAlpha(clamp(f.life / 1.2, 0, 1));
      if (f.life <= 0) { f.g.destroy(); this.falling.splice(i, 1); }
    }
  }

  drawGround(p, padY, lifted) {
    const g = this.ground; g.clear();
    const drop = this.groundDrop(p);
    if (drop > this.H * 1.15) return;
    const y = padY + drop;
    const rng = seeded(99);
    g.fillStyle(NOIR.black, 1).fillRect(0, y, this.W, this.H);
    g.lineStyle(2, NOIR.paper, 0.9).lineBetween(0, y, this.W, y);
    g.fillStyle(NOIR.paper, 0.5);
    for (let i = 0; i < 260; i += 1) g.fillRect(Math.round(rng() * this.W), Math.round(y + 3 + Math.pow(rng(), 2) * 110), 1, 1);
    // gantry
    const gx = this.W * 0.22 - 70;
    g.lineStyle(2, NOIR.paper, 0.85);
    g.lineBetween(gx, y, gx, y - 190); g.lineBetween(gx + 18, y, gx + 18, y - 190);
    for (let i = 0; i < 9; i += 1) g.lineBetween(gx, y - i * 21, gx + 18, y - i * 21 - 21);
    g.lineStyle(2, NOIR.red, 0.9).lineBetween(gx + 18, y - 150, gx + 52, y - 150);
    if (lifted) g.lineStyle(1, NOIR.paper, 0.3);
    g.lineStyle(1, NOIR.rule, 0.8).strokeRect(this.W * 0.22 - 60, y - 6, 120, 6);
  }

  drawHaze(p, vert, scroll, dt) {
    const g = this.haze; g.clear();
    const density = clamp(1 - p / 0.45, 0, 1);
    if (density <= 0) return;
    const n = Math.floor(this.hazeDots.length * density);
    g.fillStyle(NOIR.paper, 0.18 * density);
    for (let i = 0; i < n; i += 1) {
      const d = this.hazeDots[i];
      d.x -= scroll * (1 - vert) * dt * 0.5; d.y += scroll * vert * dt * 0.5;
      if (d.x < 0) d.x += this.W; if (d.y > this.H) d.y -= this.H;
      g.fillRect(Math.round(d.x), Math.round(d.y), 2, 1);
    }
  }

  // ------------------------------------------------------ TLI sweep mini-game
  initSweep() {
    const w = this.noTimer ? 0.16 : 0.1;
    this.S = { pos: 0, dir: 1, speed: this.noTimer ? 0.3 : 0.5, center: lerp(0.62, 0.82, this.rng()), half: w, tries: 0, lock: 0, hit: false };
    this.invuln = 0;
    this.gameText.setText("TRANSLUNAR INJECTION BURN");
    this.gameSub.setText("Press SPACE (or tap) when the marker is inside the burn window.");
    this.stripCaption.setText("PARKING ORBIT → TLI");
    this.ui.setHint("SPACE / tap = fire burn at the window");
    this.ui.setAccessibleActions([{ id: "tli-assist", label: "Fire burn at nominal time", run: () => { this.S.pos = this.S.center; this.fireSweep(); } }]);
  }

  fireSweep() {
    const S = this.S;
    if (S.lock > 0 || this.busy) return;
    const off = Math.abs(S.pos - S.center);
    S.tries += 1;
    if (off <= S.half) {
      S.lock = 99; S.hit = true;
      this.audio?.play("ignition");
      this.shake(500, 0.006);
      this.burnFx();
      this.gameSub.setText("BURN GO · TLI committed");
      const ok = this.commit("transit.commit_tli", 0, "Translunar injection");
      if (!ok) { S.lock = 0; S.hit = false; }
    } else {
      S.lock = 1;
      S.center = lerp(0.3, 0.85, this.rng());
      this.gameSub.setText(off < S.half * 3 ? "CLOSE — burn aborted. Recycle the window and try again." : "BURN OFF-NOMINAL — recycling. Try again.");
      this.ui.setFeedback("Missed the burn window", true);
    }
  }

  burnFx() {
    const fx = this.pilot.x - 64 * this.sc; const fy = this.pilot.y;
    this.particles.emit(fx, fy, { count: this.reduced ? 10 : 70, angle: Math.PI, spread: 0.8, speed: 420, life: 1.2, size: 2, color: NOIR.paper });
    this.particles.emit(fx, fy, { count: this.reduced ? 5 : 30, angle: Math.PI, spread: 0.5, speed: 300, life: 1, size: 2, color: NOIR.redHigh });
  }

  updateSweep(dt, inp) {
    const S = this.S;
    if (S.lock > 0 && !S.hit) S.lock = Math.max(0, S.lock - dt);
    if (!S.hit && S.lock <= 0) {
      S.pos += S.dir * S.speed * dt;
      if (S.pos >= 1) { S.pos = 1; S.dir = -1; } else if (S.pos <= 0) { S.pos = 0; S.dir = 1; }
      if (this.auto) { S.pos = S.center; this.fireSweep(); }
      else if (inp.press) this.fireSweep();
    }
    const w = Math.min(560, this.W - 80); const x0 = this.W / 2 - w / 2; const y = this.midY;
    const g = this.gameG; g.clear();
    g.lineStyle(2, NOIR.paper, 0.9).strokeRect(x0, y - 14, w, 28);
    for (let i = 1; i < 20; i += 1) g.lineBetween(x0 + (w * i) / 20, y + 14, x0 + (w * i) / 20, y + (i % 5 === 0 ? 6 : 10));
    g.fillStyle(NOIR.red, 0.25).fillRect(x0 + w * (S.center - S.half), y - 14, w * S.half * 2, 28);
    g.lineStyle(2, NOIR.red, 1).strokeRect(x0 + w * (S.center - S.half), y - 14, w * S.half * 2, 28);
    const mx = x0 + w * S.pos;
    g.lineStyle(3, NOIR.paper, 1).lineBetween(mx, y - 22, mx, y + 22);
    g.fillStyle(NOIR.paper, 1).fillTriangle(mx - 6, y - 28, mx + 6, y - 28, mx, y - 20);
    this.placeShip(S.hit, dt);
    this.updateBackdrop(dt, { speed: S.hit ? 260 : 20 });
    this.updateObstacles(dt, 0, -1, 0, 0, false);
    this.stripTarget = S.hit ? 2 : 1;
  }

  // ------------------------------------------------------------- flight legs
  initLeg(info) {
    const cfg = this.legConfig(info);
    this.S = { cfg, travelled: 0, speed: 300, done: false, warned: false };
    this.invuln = 0; this.slow = 0; this.spawnClock = 2.5;
    this.gameText.setText(cfg.field);
    this.gameSub.setText(`Fly to the ${cfg.label.toLowerCase()}. WASD / arrows steer · hold SPACE for thrust.`);
    this.stripCaption.setText(`NEXT: ${cfg.label}`);
    this.ui.setHint("Dodge debris · SPACE thrust");
    this.ui.setAccessibleActions([{ id: "leg-assist", label: `Skip to ${cfg.label.toLowerCase()}`, run: () => { this.S.travelled = this.S.cfg.dist; } }]);
    this.time.delayedCall(3200, () => { if (this.S?.cfg === cfg) { this.gameText.setText(""); this.gameSub.setText(""); } });
    this.showBanner(cfg.field, "Micrometeoroids and drifting debris ahead. The hull will take a hit if you are careless.", { danger: true, ms: 3000 });
  }

  updateLeg(dt, inp) {
    const S = this.S;
    this.invuln = Math.max(0, (this.invuln ?? 0) - dt);
    this.slow = Math.max(0, (this.slow ?? 0) - dt);
    const target = (inp.thrust || this.auto ? 420 : 300) * (this.slow > 0 ? 0.6 : 1);
    S.speed = lerp(S.speed, target, Math.min(1, dt * 2.5));
    if (this.auto) { S.speed = 520; this.invuln = 1; }
    if (!S.done) S.travelled += S.speed * dt;
    this.flyPilot(inp, dt);
    this.updateBackdrop(dt, { speed: S.speed });
    this.updateObstacles(dt, S.speed * 0.55, -1, 0, S.cfg.density, !S.done && S.cfg.dist - S.travelled > 500);
    const frac = clamp(S.travelled / S.cfg.dist, 0, 1);
    this.stripTarget = lerp(S.cfg.from, S.cfg.to, frac);
    // checkpoint gate
    const gx = this.pilot.x + (S.cfg.dist - S.travelled) * 0.75 + 60;
    const gg = this.gateG; gg.clear();
    if (gx < this.W + 80 && !S.done) {
      const top = this.playTop + 6; const bot = this.playBottom - 4;
      gg.lineStyle(3, NOIR.red, 0.95).lineBetween(gx, top, gx, bot);
      gg.lineStyle(1, NOIR.paper, 0.8);
      for (let y = top; y < bot; y += 14) gg.lineBetween(gx - 6, y, gx + 6, y);
      gg.fillStyle(NOIR.red, 1).fillTriangle(gx - 10, top, gx + 10, top, gx, top + 14);
      this.gateText.setText(S.cfg.label).setPosition(clamp(gx, 90, this.W - 90), top + 26);
    } else this.gateText.setText("");
    if (gx <= this.pilot.x + 30 || S.travelled >= S.cfg.dist) {
      if (!S.done) {
        S.done = true;
        gg.clear(); this.gateText.setText("");
        this.ui.setFeedback(`${S.cfg.label} reached`);
        this.audio?.play("confirm");
        const ok = this.commit(S.cfg.action, 0);
        if (!ok) this.time.delayedCall(1500, () => { if (!this.dead && !this.busy) this.enterStage(); });
      }
    }
  }

  // ------------------------------------------------------- choice buttons
  clearChoices() {
    this.menu?.destroy();
    this.menu = null;
    for (const b of this.choiceButtons) b.destroy?.();
    this.choiceButtons = [];
  }
  buildChoices(defs, qualityReady, quality) {
    this.clearChoices();
    const legal = defs.filter((d) => this.controller.isLegal(d.id, d.quality ? 50 : 0));
    this.choices = legal;
    const n = Math.max(1, legal.length);
    const bw = Math.min(260, (this.W - 30) / n - 10);
    const y = this.playBottom - 26;
    const items = legal.map((d) => {
      const locked = d.quality && !qualityReady;
      return {
        id: d.id,
        label: locked ? `${d.short} (finish task)` : `${d.short}${d.quality ? ` · ${quality}` : ""}`,
        ariaLabel: `${d.short}${d.quality ? ` (quality ${quality ?? "pending"})` : ""}${locked ? ", finish the task first" : ""}`,
        disabled: locked,
        onBlocked: () => this.ui.setFeedback("Finish the task first, then choose.", true),
        keys: [d.key],
        onSelect: () => this.pick(d),
      };
    });
    // Arrows steer the task until a resolution is ready; then they navigate the prompt.
    this.menu = createMenu(this, { items, x: this.W / 2, y, layout: "horizontal", width: (bw + 10) * n - 10, depth: 55, hint: false, hintPlacement: "below", navigation: qualityReady, itemHeight: 44 });
    if (!legal.length) this.gameSub.setText("No legal resolution right now. Re-checking.");
  }
  pick(d) {
    if (this.busy || !this.S) return;
    if (d.quality && !this.S.done) { this.ui.setFeedback("Finish the task first, then choose.", true); return; }
    const q = d.quality ? this.S.quality : 0;
    this.commit(d.id, q);
  }

  // -------------------------------------------------------------- NAV event
  initNav() {
    const cx = this.W / 2; const cy = this.midY + 10;
    this.S = { cx, cy, cur: { x: cx - 120, y: cy + 60 }, vel: { x: 0, y: 0 }, t: 0, T: 8, sum: 0, done: false, quality: 0, lead: 1.5, recheck: 0 };
    this.invuln = 0;
    this.stripCaption.setText("NAVIGATION RESIDUAL");
    this.ui.setHint("Hold the reticle on the guide star (arrows/WASD) · then ◄ ► choose, ENTER select");
    const e = EVENT_COPY.navigation_residual;
    this.showBanner(`ALERT · ${e.title}`, e.body, { danger: true, ms: 5000 });
    this.gameText.setText("");
    this.gameSub.setText("");
    this.buildChoices(NAV_CHOICES, false, 0);
  }

  updateNav(dt, inp) {
    const S = this.S;
    const slow = this.noTimer ? 0.55 : 1;
    if (!S.done) {
      S.lead -= dt;
      S.t += S.lead > 0 ? 0 : dt;
    }
    const t = this.clock * slow;
    const tx = S.cx + Math.cos(t * 0.8 + 0.5) * 170 + Math.cos(t * 1.9) * 40;
    const ty = S.cy + Math.sin(t * 1.1) * 80 + Math.sin(t * 2.3) * 22;
    if (this.auto) { S.cur.x = tx; S.cur.y = ty; }
    else {
      S.vel.x = lerp(S.vel.x, inp.x * 260, Math.min(1, dt * 7));
      S.vel.y = lerp(S.vel.y, inp.y * 260, Math.min(1, dt * 7));
      S.cur.x = clamp(S.cur.x + S.vel.x * dt, S.cx - 260, S.cx + 260);
      S.cur.y = clamp(S.cur.y + S.vel.y * dt, this.playTop + 60, this.playBottom - 70);
    }
    const d = Math.hypot(S.cur.x - tx, S.cur.y - ty);
    const close = clamp(1 - d / 150, 0, 1);
    if (!S.done && S.lead <= 0) S.sum += close * dt;
    if (!S.done && S.t >= S.T) {
      S.done = true;
      S.quality = Math.round(clamp((S.sum / S.T) * 100 * 1.05, 0, 100));
      if (this.auto) S.quality = 100;
      this.audio?.play("confirm");
      this.gameSub.setText(`SOLUTION LOCKED · QUALITY ${S.quality}/100 — choose a resolution.`);
      this.buildChoices(NAV_CHOICES, true, S.quality);
      if (this.auto) this.autoChoose();
    }
    if (!S.done) this.gameSub.setText(S.lead > 0 ? "Get ready…" : `Hold the reticle on the star · ${Math.max(0, S.T - S.t).toFixed(1)}s`);
    const g = this.gameG; g.clear();
    g.lineStyle(1, NOIR.rule, 0.6).strokeCircle(S.cx, S.cy, 190).strokeCircle(S.cx, S.cy, 95);
    g.lineBetween(S.cx - 200, S.cy, S.cx + 200, S.cy); g.lineBetween(S.cx, S.cy - 130, S.cx, S.cy + 130);
    // guide star
    g.fillStyle(NOIR.paper, 1).fillRect(Math.round(tx) - 2, Math.round(ty) - 2, 5, 5);
    g.fillStyle(NOIR.paper, 0.6);
    for (const [dx, dy] of [[-8, 0], [8, 0], [0, -8], [0, 8], [-14, 0], [14, 0], [0, -14], [0, 14]]) g.fillRect(Math.round(tx + dx), Math.round(ty + dy), 1, 1);
    // reticle
    const color = close > 0.7 ? NOIR.paper : NOIR.red;
    g.lineStyle(2, color, 1).strokeCircle(S.cur.x, S.cur.y, 22);
    g.lineBetween(S.cur.x - 32, S.cur.y, S.cur.x - 12, S.cur.y); g.lineBetween(S.cur.x + 12, S.cur.y, S.cur.x + 32, S.cur.y);
    g.lineBetween(S.cur.x, S.cur.y - 32, S.cur.x, S.cur.y - 12); g.lineBetween(S.cur.x, S.cur.y + 12, S.cur.x, S.cur.y + 32);
    // progress
    const bw = Math.min(320, this.W - 80); const bx = this.W / 2 - bw / 2; const by = this.playBottom - 66;
    g.lineStyle(1, NOIR.paper, 0.8).strokeRect(bx, by, bw, 8);
    g.fillStyle(S.done ? NOIR.paper : NOIR.red, 0.9).fillRect(bx, by, bw * clamp(S.done ? S.quality / 100 : S.t / S.T, 0, 1), 8);
    this.placeShip(false, dt);
    this.updateBackdrop(dt, { speed: 30 });
    this.updateObstacles(dt, 0, -1, 0, 0, false);
    this.S.recheck += dt;
    if (S.recheck > 1.5 && !this.busy) { S.recheck = 0; if (this.deriveStage().kind !== "nav") this.enterStage(); }
  }

  autoChoose() {
    this.time.delayedCall(60, () => {
      const q = this.choices?.find((c) => c.quality) ?? this.choices?.[0];
      if (q && !this.dead) this.pick(q);
    });
  }

  // ------------------------------------------------------------- SEAL event
  initSeal() {
    const cx = this.W / 2; const cy = this.midY - 6; const R = Math.min(120, (this.playBottom - this.playTop) * 0.3);
    const bolts = Array.from({ length: 4 }, (_, i) => ({ x: cx + Math.cos(-Math.PI / 2 + (i * Math.PI) / 2) * R, y: cy + Math.sin(-Math.PI / 2 + (i * Math.PI) / 2) * R, score: null }));
    this.S = { cx, cy, R, bolts, idx: 0, cur: { x: cx, y: cy }, hold: 0, target: lerp(55, 85, this.rng()), done: false, quality: 0, wasHold: false, recheck: 0 };
    this.invuln = 0;
    this.stripCaption.setText("AIRLOCK SEAL ALERT");
    this.ui.setHint("Arrows/WASD move wrench to the lit bolt · hold SPACE to torque · then ◄ ► choose, ENTER select");
    const e = EVENT_COPY.airlock_seal_contamination;
    this.showBanner(`ALERT · ${e.title}`, e.body, { danger: true, ms: 5000 });
    this.gameText.setText("");
    this.gameSub.setText("");
    this.buildChoices(SEAL_CHOICES, false, 0);
  }

  updateSeal(dt, inp) {
    const S = this.S;
    if (!S.done) {
      const bolt = S.bolts[S.idx];
      if (this.auto) {
        S.cur.x = bolt.x; S.cur.y = bolt.y;
        S.hold = S.target; bolt.score = 100; S.idx += 1;
        S.target = lerp(55, 85, this.rng());
        S.hold = 0;
      } else {
        S.cur.x = clamp(S.cur.x + inp.x * 240 * dt, S.cx - 200, S.cx + 200);
        S.cur.y = clamp(S.cur.y + inp.y * 240 * dt, this.playTop + 50, this.playBottom - 60);
        const near = Math.hypot(S.cur.x - bolt.x, S.cur.y - bolt.y) < 30;
        const holding = inp.hold;
        const band = this.noTimer ? 12 : 8;
        if (holding && near) {
          S.hold = Math.min(100, S.hold + (this.noTimer ? 26 : 38) * dt);
          S.wasHold = true;
          if (S.hold >= 100) this.releaseBolt(bolt, band);
        } else if (holding && !near && S.hold > 0) {
          S.hold = 0; S.wasHold = false;
          this.ui.setFeedback("Wrench slipped off the bolt", true);
        } else if (!holding && S.wasHold) {
          this.releaseBolt(bolt, band);
        }
      }
      if (S.idx >= S.bolts.length) {
        S.done = true;
        S.quality = Math.round(S.bolts.reduce((a, b) => a + (b.score ?? 0), 0) / S.bolts.length);
        this.gameSub.setText(`SEAL TORQUED · QUALITY ${S.quality}/100 — choose a resolution.`);
        this.audio?.play("confirm");
        this.buildChoices(SEAL_CHOICES, true, S.quality);
        if (this.auto) this.autoChoose();
      } else this.gameSub.setText(`Bolt ${Math.min(S.idx + 1, 4)}/4 · move the wrench to the lit bolt, hold SPACE, release in the green band.`);
    }
    const g = this.gameG; g.clear();
    g.lineStyle(2, NOIR.paper, 0.9).strokeCircle(S.cx, S.cy, S.R + 36).strokeCircle(S.cx, S.cy, S.R - 40);
    g.fillStyle(NOIR.paper, 0.25);
    for (let i = 0; i < 120; i += 1) { const a = i * 2.4; const rr = S.R - 36 + ((i * 37) % 70); g.fillRect(Math.round(S.cx + Math.cos(a) * rr), Math.round(S.cy + Math.sin(a) * rr), 1, 1); }
    S.bolts.forEach((b, i) => {
      const active = !S.done && i === S.idx;
      g.lineStyle(2, active ? NOIR.red : NOIR.paper, 1).strokeCircle(b.x, b.y, 14);
      if (b.score !== null) g.fillStyle(NOIR.paper, 0.8).fillCircle(b.x, b.y, 9);
      else if (active) { g.fillStyle(NOIR.red, 0.4 + 0.3 * Math.sin(this.clock * 8)).fillCircle(b.x, b.y, 11); }
      g.lineBetween(b.x - 8, b.y, b.x + 8, b.y);
    });
    // wrench cursor
    g.lineStyle(3, NOIR.paper, 1).lineBetween(S.cur.x - 16, S.cur.y + 16, S.cur.x + 6, S.cur.y - 6).strokeCircle(S.cur.x + 10, S.cur.y - 10, 7);
    // torque gauge
    const bw = Math.min(300, this.W - 80); const bx = this.W / 2 - bw / 2; const by = this.playBottom - 64;
    const band = this.noTimer ? 12 : 8;
    g.lineStyle(1, NOIR.paper, 0.9).strokeRect(bx, by, bw, 12);
    g.fillStyle(NOIR.paper, 0.25).fillRect(bx + (bw * (S.target - band)) / 100, by, (bw * band * 2) / 100, 12);
    g.lineStyle(1, NOIR.paper, 1).strokeRect(bx + (bw * (S.target - band)) / 100, by, (bw * band * 2) / 100, 12);
    g.fillStyle(NOIR.red, 0.9).fillRect(bx, by, (bw * S.hold) / 100, 12);
    this.placeShip(false, dt);
    this.updateBackdrop(dt, { speed: 24 });
    this.updateObstacles(dt, 0, -1, 0, 0, false);
    S.recheck += dt;
    if (S.recheck > 1.5 && !this.busy) { S.recheck = 0; if (this.deriveStage().kind !== "seal") this.enterStage(); }
  }

  releaseBolt(bolt, band) {
    const S = this.S;
    const off = Math.abs(S.hold - S.target);
    const score = off <= band ? Math.round(100 - (off / band) * 10) : Math.round(clamp(90 - (off - band) * 3, 0, 90));
    bolt.score = score;
    S.idx += 1; S.hold = 0; S.wasHold = false;
    S.target = lerp(55, 85, this.rng());
    this.ui.setFeedback(off <= band ? `Bolt seated · ${score}` : `Bolt ${S.hold < S.target ? "under" : "over"}-torqued · ${score}`, off > band);
    this.particles.emit(bolt.x, bolt.y, { count: this.reduced ? 3 : 10, speed: 90, life: 0.4, size: 1, color: off <= band ? NOIR.paper : NOIR.redHigh });
  }

  // ------------------------------------------------------------ capture burn
  initCapture() {
    const band = this.noTimer ? 12 : 7;
    this.S = { value: 0, target: lerp(58, 82, this.rng()), band, holding: false, done: false, quality: 0, lockT: 0 };
    this.invuln = 0;
    this.stripCaption.setText("MOON SOI → LUNAR ORBIT");
    this.gameText.setText("LUNAR ORBIT CAPTURE BURN");
    this.gameSub.setText("Hold SPACE (or press and hold) to burn. Release inside the green band to circularize.");
    this.ui.setHint("Hold SPACE to burn · release in the band");
    this.ui.setAccessibleActions([{ id: "capture-assist", label: "Capture burn at nominal (quality 80)", run: () => this.fireCapture(80) }]);
  }

  fireCapture(q) {
    const S = this.S;
    if (S.done || this.busy) return;
    S.done = true; S.quality = q;
    this.burnFx();
    this.shake(400, 0.005);
    const ok = this.commit("approach.capture_lunar_orbit", q, "Capture lunar orbit");
    if (!ok) { this.gameSub.setText("Capture not accepted. Burn again."); this.time.delayedCall(1200, () => { if (this.S === S) { S.done = false; S.value = 0; S.holding = false; } }); }
  }

  updateCapture(dt, inp) {
    const S = this.S;
    if (!S.done) {
      if (this.auto) { S.value = S.target; this.fireCapture(100); }
      else if (inp.hold) {
        S.holding = true;
        S.value = Math.min(100, S.value + (this.noTimer ? 24 : 34) * dt);
        if (S.value >= 100) this.fireCapture(this.captureQuality());
        if (Math.random() < 0.5) this.burnTrickle();
      } else if (S.holding) {
        S.holding = false;
        if (S.value > 5) this.fireCapture(this.captureQuality());
      }
    }
    const w = Math.min(520, this.W - 80); const x0 = this.W / 2 - w / 2; const y = this.midY;
    const g = this.gameG; g.clear();
    g.lineStyle(2, NOIR.paper, 0.9).strokeRect(x0, y - 16, w, 32);
    g.fillStyle(NOIR.paper, 0.22).fillRect(x0 + (w * (S.target - S.band)) / 100, y - 16, (w * S.band * 2) / 100, 32);
    g.lineStyle(2, NOIR.paper, 1).strokeRect(x0 + (w * (S.target - S.band)) / 100, y - 16, (w * S.band * 2) / 100, 32);
    g.fillStyle(S.holding ? NOIR.red : NOIR.paper, 0.9).fillRect(x0 + 2, y - 14, Math.max(0, (w - 4) * S.value / 100), 28);
    this.placeShip(S.holding || S.done, dt);
    this.updateBackdrop(dt, { speed: S.holding ? 160 : 22 });
    this.updateObstacles(dt, 0, -1, 0, 0, false);
    this.stripTarget = S.done ? 4.8 : 4 + 0.8 * (S.value / 100) * 0.4;
  }

  captureQuality() {
    const S = this.S;
    const off = Math.abs(S.value - S.target);
    return Math.round(off <= S.band ? 100 - (off / S.band) * 12 : clamp(88 - (off - S.band) * 2.8, 0, 88));
  }

  burnTrickle() {
    const fx = this.pilot.x - 64 * this.sc; const fy = this.pilot.y;
    this.particles.emit(fx, fy, { count: this.reduced ? 1 : 3, angle: Math.PI, spread: 0.5, speed: 300, life: 0.7, size: 2, color: NOIR.paper });
  }

  // ---------------------------------------------------------------- strip
  updateStrip(dt) {
    this.stripPos = lerp(this.stripPos, this.stripTarget, Math.min(1, dt * 3));
    const cross = Math.floor(this.stripPos + 0.02);
    if (cross > (this.lastWp ?? 0) && cross < WAYPOINTS.length) {
      this.lastWp = cross;
      const wp = WAYPOINTS[cross];
      this.showBanner(`LANDMARK · ${wp.label}`, wp.note, { ms: 3000 });
    }
    const g = this.stripG; g.clear();
    const y = this.stripY;
    g.fillStyle(NOIR.black, 0.88).fillRect(0, y - 26, this.W, 62);
    g.lineStyle(1, NOIR.rule, 0.7).lineBetween(0, y - 26, this.W, y - 26);
    const x1 = this.nodeX(WAYPOINTS.length - 1);
    const px = this.stripX0 + (x1 - this.stripX0) * (this.stripPos / (WAYPOINTS.length - 1));
    g.fillStyle(NOIR.paper, 0.5);
    for (let x = this.stripX0; x < x1; x += 8) g.fillRect(x, y, x < px ? 4 : 2, x < px ? 2 : 1);
    WAYPOINTS.forEach((wp, i) => {
      const nx = this.nodeX(i);
      const passed = this.stripPos >= i - 0.01;
      g.lineStyle(2, passed ? NOIR.paper : NOIR.rule, 1).strokeCircle(nx, y, 6);
      if (passed) g.fillStyle(NOIR.paper, 1).fillCircle(nx, y, 3);
      this.stripLabels[i].setColor(passed ? PAPER_CSS : "#66625a");
    });
    g.fillStyle(NOIR.red, 1).fillTriangle(px - 7, y - 20, px + 7, y - 20, px, y - 9);
    g.lineStyle(1, NOIR.red, 0.8).lineBetween(px, y - 9, px, y);
  }

  // ----------------------------------------------------------------- update
  update(_time, delta) {
    if (this.dead || !this.controller || this.controller.paused) return;
    const dt = Math.min(delta, 50) / 1000;
    this.clock += dt;
    const inp = this.readInput();
    switch (this.stage) {
      case "launch": this.updateLaunch(dt, inp); break;
      case "tli": this.updateSweep(dt, inp); break;
      case "leg": this.updateLeg(dt, inp); break;
      case "nav": this.updateNav(dt, inp); break;
      case "seal": this.updateSeal(dt, inp); break;
      case "capture": this.updateCapture(dt, inp); break;
      case "wait": this.updateWait(dt); break;
      default: break;
    }
    this.particles.update(dt);
    this.updateFalling(dt);
    this.updateStrip(dt);
    this.hudClock += dt;
    if (this.hudClock > 0.4) { this.hudClock = 0; this.ui?.update(); }
  }

  // ------------------------------------------------------ test + contract
  getStageInfo() {
    const S = this.S ?? {};
    let progress = 0;
    switch (this.stage) {
      case "launch": progress = S.p ?? 0; break;
      case "leg": progress = S.cfg ? clamp(S.travelled / S.cfg.dist, 0, 1) : 0; break;
      case "nav": progress = S.done ? 1 : clamp((S.t ?? 0) / (S.T || 1), 0, 1); break;
      case "seal": progress = S.done ? 1 : (S.idx ?? 0) / 4; break;
      case "capture": progress = S.done ? 1 : clamp((S.value ?? 0) / 100, 0, 1); break;
      case "tli": progress = S.hit ? 1 : 0; break;
      default: progress = 0;
    }
    return {
      stage: this.stage,
      progress0to1: clamp(progress, 0, 1),
      phaseCode: this.controller?.state?.phaseCode,
      missionProgress0to1: clamp(this.stripPos / (WAYPOINTS.length - 1), 0, 1),
      strikes: this.strikes,
    };
  }

  testAutoplay() {
    if (!window.__LP_TEST_ASSIST__) return Promise.reject(new Error("testAutoplay requires window.__LP_TEST_ASSIST__"));
    this.auto = true;
    const started = performance.now();
    return new Promise((resolve, reject) => {
      const timer = setInterval(() => {
        const phase = this.controller.state.phaseCode;
        if (phase > 4 || this.dead) { clearInterval(timer); this.auto = false; resolve({ phaseCode: phase, revision: this.controller.state.revision }); }
        else if (performance.now() - started > 300000) { clearInterval(timer); this.auto = false; reject(new Error(`testAutoplay timed out in stage ${this.stage}`)); }
      }, 50);
    });
  }
}

export default ArcadeFlightScene;
