import Phaser from "phaser";
import { NOIR, PAPER_CSS, RED_CSS, drawLander } from "../../game/art.js";
import { ArcadeUI } from "../ArcadeUI.js";
import { clamp } from "../constants.js";
import { createMenu } from "../menu.js";
import { createStick } from "../touch.js";
import { routeByPhase } from "../route.js";
import { CanvasButton } from "../eva/canvasButton.js";
import { BLOCKED, GRID_H, GRID_W, LANDER, LANDMARKS, MOVES, MOVE_BY_DELTA, OBJECTIVES, bestTour, bfs, isBlocked, inMap } from "../eva/evaMap.js";
import { drawLongShadow, drawStippleAstronaut, paintTerrain, rng } from "../eva/stipple.js";

const FONT = "ui-monospace, SFMono-Regular, Menlo, monospace";
const CELL = 120;
const SPEED = 215; // px/s presentation speed
const DOOR = CELL * 0.36; // lane half-width for entering a neighbouring cell
const SUN = { x: 1, y: 0.3 };
const MINI_RADIUS = 48;
const MIN_HOLD_MS = 250;
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const center = (cx, cy) => ({ x: cx * CELL + CELL / 2, y: cy * CELL + CELL / 2 });
const bitCount = (v) => (v & 1) + ((v >> 1) & 1) + ((v >> 2) & 1);

export class ArcadeEvaScene extends Phaser.Scene {
  constructor() { super("ArcadeEvaScene"); }

  create() {
    this.controller = this.registry.get("controller");
    this.audio = this.registry.get("audio");
    this.alive = true;
    this.held = new Set();
    this.auto = false;
    this.finishing = false;
    this.mini = null;
    this.needRelease = false;
    this.snap = null;
    this.cooldownUntil = 0;
    this.lastBumpMsg = 0;
    this.shownLandmarks = new Set();
    this.prints = [];
    this.puffs = [];
    this.walk = 0;
    this.aim = 0;
    this.facing = 1;
    this.moving = false;
    this.travel = 0;
    this.puffClock = 0;
    this.hudClock = 0;
    this.peakEnergy = Math.max(1, this.controller.state.resources.suitEnergyWh);
    this.peakOxygen = Math.max(6000, this.controller.state.resources.suitOxygenG);
    window.__LP_ARCADE_SCENE__ = this;

    this.ui = new ArcadeUI(this, this.controller, { title: "Surface EVA", hint: "ARROWS/WASD move · HOLD E work · ENTER suit & lander menu" });
    this.cameras.main.setBackgroundColor(NOIR.field);

    this.buildWorld();
    this.buildHud();
    this.layoutButtons();
    this.buildInput();

    const state = this.controller.state;
    const startCell = state.substate === 0 ? LANDER : { x: state.eva.x, y: state.eva.y };
    this.pos = { ...center(startCell.x, startCell.y) };
    this.followTarget = this.add.zone(this.pos.x, this.pos.y, 4, 4);
    this.cameras.main.setBounds(-200, -200, GRID_W * CELL + 400, GRID_H * CELL + 400);
    this.cameras.main.startFollow(this.followTarget, true, 0.12, 0.12);
    this.cameras.main.centerOn(this.pos.x, this.pos.y);

    this.events.once("shutdown", () => this.cleanup());
    this.events.once("destroy", () => this.cleanup());

    this.refreshState(true);
    // Resume purely from Blood: begin the EVA only when Blood says it has not begun.
    if (this.controller.state.phaseCode === 6 && this.controller.state.substate === 0 && this.controller.isLegal("surface.eva.begin")) {
      const result = this.act("surface.eva.begin");
      if (result.accepted) this.say("Hatch open. Egress to the surface. Tether secure at the lander.");
      else this.reject(result, "The EVA could not begin.");
    } else if (this.controller.state.phaseCode !== 6) {
      routeByPhase(this);
    } else {
      this.arriveAt(this.authCell(), true);
    }
    this.refreshState(true);
  }

  // ---------------------------------------------------------------- world
  buildWorld() {
    const W = GRID_W * CELL;
    const H = GRID_H * CELL;
    this.terrain = this.add.graphics().setDepth(1);
    paintTerrain(this.terrain, { cell: CELL, gridW: GRID_W, gridH: GRID_H, blocked: BLOCKED, sun: SUN });
    // outer dark rim so the world edge reads as unsurveyed
    const rim = this.add.graphics().setDepth(2);
    rim.lineStyle(2, NOIR.red, 0.4);
    rim.strokeRect(0, 0, W, H);
    this.printG = this.add.graphics().setDepth(4);
    this.markerG = this.add.graphics().setDepth(6);
    this.markerText = new Map();
    for (const obj of [...OBJECTIVES, { id: "cache", x: 4, y: 5, name: "RETURN CACHE" }, { id: "lander", x: LANDER.x, y: LANDER.y, name: "LANDER" }]) {
      const c = center(obj.x, obj.y);
      this.markerText.set(obj.id, this.add.text(c.x, c.y + CELL * 0.36, obj.name, { fontFamily: FONT, fontSize: "10px", color: "#aaa59a" }).setOrigin(0.5).setDepth(7));
    }
    const lc = center(LANDER.x, LANDER.y);
    this.landerPos = lc;
    this.landerShadow = this.add.graphics().setDepth(7);
    drawLongShadow(this.landerShadow, lc.x + 6, lc.y + 22, { sun: SUN, length: 130, width: 24, alpha: 0.85 });
    this.lander = drawLander(this, lc.x, lc.y + 14, 0.62).setDepth(9);
    this.tetherG = this.add.graphics().setDepth(14);
    this.shadowG = this.add.graphics().setDepth(12);
    this.fxG = this.add.graphics().setDepth(16);
    this.actorG = this.add.graphics().setDepth(20);
    this.coneG = this.add.graphics().setDepth(30);
    this.miniG = this.add.graphics().setDepth(48);
    this.promptText = this.add.text(0, 0, "", { fontFamily: FONT, fontSize: "12px", color: PAPER_CSS, align: "center", backgroundColor: "rgba(2,3,4,0.78)", padding: { x: 8, y: 4 } }).setOrigin(0.5).setDepth(50).setVisible(false);
    // flashlight stipple, in cone-local coordinates
    const rand = rng(0xf1a5);
    this.coneDots = Array.from({ length: 90 }, () => {
      const d = 30 + Math.sqrt(rand()) * 230;
      const a = (rand() - 0.5) * 0.8 * (0.35 + d / 300);
      return [d, a, rand()];
    });
    // screen vignette
    if (!this.textures.exists("arcade-eva-vignette")) {
      const t = this.textures.createCanvas("arcade-eva-vignette", 256, 256);
      const ctx = t.getContext();
      const g = ctx.createRadialGradient(128, 128, 60, 128, 128, 150);
      g.addColorStop(0, "rgba(2,3,4,0)");
      g.addColorStop(1, "rgba(2,3,4,0.82)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      t.refresh();
    }
    this.vignette = this.add.image(0, 0, "arcade-eva-vignette").setOrigin(0).setScrollFactor(0).setDepth(1500);
    this.layoutScreen();
    this.onResize = () => this.layoutScreen();
    this.scale.on("resize", this.onResize);
  }

  layoutScreen() {
    const { width, height } = this.scale;
    this.vignette?.setDisplaySize(width, height);
    this.layoutButtons?.();
  }

  // ----------------------------------------------------------------- hud
  buildHud() {
    const { width, height } = this.scale;
    this.hudG = this.add.graphics().setScrollFactor(0).setDepth(1800);
    this.hudText = this.add.text(18, 104, "", { fontFamily: FONT, fontSize: "11px", color: "#aaa59a", lineSpacing: 5 }).setScrollFactor(0).setDepth(1801);
    this.warnText = this.add.text(18, 0, "", { fontFamily: FONT, fontSize: "12px", color: RED_CSS }).setScrollFactor(0).setDepth(1801);
    this.eventText = this.add.text(width / 2, height - 150, "", { fontFamily: FONT, fontSize: "13px", color: PAPER_CSS, align: "center", backgroundColor: "rgba(2,3,4,0.82)", padding: { x: 12, y: 8 }, wordWrap: { width: Math.min(620, width - 40) } }).setOrigin(0.5).setScrollFactor(0).setDepth(1802).setVisible(false);
    this.miniMap = this.add.graphics().setScrollFactor(0).setDepth(1800);
    this.workButton = new CanvasButton(this, width / 2, height - 96, "HOLD · WORK (E)", { width: 210 });
    this.cleanButton = new CanvasButton(this, width / 2 - 140, height - 44, "CLEAN SUIT", { width: 170, onPress: () => this.cleanSuit() });
    this.returnButton = new CanvasButton(this, width / 2 + 140, height - 44, "RETURN / INGRESS", { width: 210, accent: NOIR.red, onPress: () => this.finishReturn() });
    this.layoutButtons = () => {
      const w = this.scale.width;
      const h = this.scale.height;
      if (w < 560) {
        // Narrow / touch: one right-hand column, clear of the left virtual stick and the screen edges.
        const x = w - 118;
        this.workButton.setPosition(x, h - 152);
        this.cleanButton.setPosition(x, h - 100);
        this.returnButton.setPosition(x, h - 48);
        this.eventText.setPosition(w / 2, h - 236).setWordWrapWidth(w - 32);
        return;
      }
      this.workButton.setPosition(w / 2, h - 96);
      this.cleanButton.setPosition(w / 2 - 140, h - 44);
      this.returnButton.setPosition(w / 2 + 140, h - 44);
      this.eventText.setPosition(w / 2, h - 156).setWordWrapWidth(Math.min(620, w - 40));
    };
  }

  // --------------------------------------------------------------- input
  buildInput() {
    this.stick = createStick(this);
    const editable = (t) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t?.isContentEditable;
    const norm = (k) => (k === " " ? "space" : k.toLowerCase());
    const prevent = new Set(["arrowup", "arrowdown", "arrowleft", "arrowright", "space"]);
    this.onKeyDown = (event) => {
      if (editable(event.target)) return;
      const key = norm(event.key);
      if (prevent.has(key)) event.preventDefault();
      if (key === "escape") { if (!event.repeat) this.controller.setPaused?.(!this.controller.paused); return; }
      if (this.controller.paused || this.auto) return;
      if (!event.repeat) {
        this.held.add(key);
        if (key === "enter") this.openPrompt();
      }
    };
    this.onKeyUp = (event) => {
      if (editable(event.target)) return;
      this.held.delete(norm(event.key));
    };
    window.addEventListener("keydown", this.onKeyDown, true);
    window.addEventListener("keyup", this.onKeyUp, true);
  }

  cleanup() {
    if (!this.alive) return;
    this.alive = false;
    window.removeEventListener("keydown", this.onKeyDown, true);
    window.removeEventListener("keyup", this.onKeyUp, true);
    this.scale?.off("resize", this.onResize);
    if (window.__LP_ARCADE_SCENE__ === this) window.__LP_ARCADE_SCENE__ = null;
  }

  // Suit / lander choices: while open, arrows navigate the prompt and movement is suspended.
  openPrompt() {
    if (this.promptOpen || this.auto || this.finishing || this.controller.paused || this.controller.state.phaseCode !== 6) return;
    this.promptOpen = true;
    this.held.clear();
    const { width: W, height: H } = this.scale;
    const cell = this.authCell();
    const atLander = cell.x === LANDER.x && cell.y === LANDER.y;
    const close = () => { this.menu?.destroy(); this.menu = null; this.promptOpen = false; this.held.clear(); this.actionSignature = null; };
    this.menu = createMenu(this, {
      title: "SUIT & LANDER · EVA HELD", panel: true, layout: "vertical", x: W / 2, y: H / 2 - 90, width: 320, depth: 2300,
      items: [
        { id: "surface.eva.clean_suit", label: "CLEAN SUIT", detail: "Brush off dust", disabled: !this.controller.isLegal("surface.eva.clean_suit"), onBlocked: () => this.ui.setFeedback("Suit brushing is not available right now."), keys: ["c"], onSelect: () => { close(); this.cleanSuit(); } },
        { id: "surface.eva.return", label: "RETURN TO LANDER · INGRESS", detail: atLander ? "End the EVA" : "Walk to the lander cell first", disabled: !atLander, onBlocked: () => this.ui.setFeedback("Return to the lander cell first.", true), keys: ["r"], onSelect: () => { close(); this.finishReturn(); } },
        { id: "eva.back", label: "BACK TO EVA", onSelect: close },
      ],
    });
  }
  inputVector() {
    if (this.promptOpen) return { x: 0, y: 0 };
    let x = 0;
    let y = 0;
    if (this.held.has("a") || this.held.has("arrowleft")) x -= 1;
    if (this.held.has("d") || this.held.has("arrowright")) x += 1;
    if (this.held.has("w") || this.held.has("arrowup")) y -= 1;
    if (this.held.has("s") || this.held.has("arrowdown")) y += 1;
    if (this.stick && (this.stick.active || this.stick.x || this.stick.y)) {
      if (Math.abs(this.stick.x) > 0.15) x += this.stick.x;
      if (Math.abs(this.stick.y) > 0.15) y += this.stick.y;
    }
    const m = Math.hypot(x, y);
    return m > 1 ? { x: x / m, y: y / m } : { x, y };
  }

  holdActive() {
    if (this.promptOpen) return false;
    return this.held.has("e") || this.workButton.held;
  }

  // -------------------------------------------------------------- blood
  act(action, parameter = 0) {
    const result = this.controller.dispatch(action, parameter);
    if (result.accepted) {
      this.ui.update();
      this.hudDirty = true;
      if (this.alive) routeByPhase(this);
    }
    return result;
  }

  authCell() {
    const { x, y } = this.controller.state.eva;
    return { x, y };
  }

  reject(result, fallback) {
    const reason = result?.code === "presentation_paused" ? "Presentation is paused." : fallback;
    this.ui.setFeedback(reason, true);
    this.say(reason, true);
  }

  tryMove(move) {
    const result = this.act(move.action);
    if (result.accepted) this.arriveAt(this.authCell());
    return result;
  }

  // ----------------------------------------------------------- narrative
  say(text, danger = false, ms = 4600) {
    if (!this.eventText) return;
    this.eventText.setText(text).setColor(danger ? RED_CSS : PAPER_CSS).setVisible(true).setAlpha(1);
    this.eventTimer?.remove?.();
    this.eventTimer = this.time.delayedCall(ms, () => this.eventText?.setVisible(false));
    this.controller.announce?.(text, danger);
  }

  arriveAt(cell, quiet = false) {
    const key = `${cell.x},${cell.y}`;
    const landmark = LANDMARKS[key];
    if (!landmark || this.shownLandmarks.has(key)) return;
    this.shownLandmarks.add(key);
    if (!quiet) this.say(landmark.text);
    this.audio?.play?.("servo");
  }

  currentObjective() {
    const state = this.controller.state;
    if (state.phaseCode !== 6 || state.substate !== 1) return null;
    const cell = this.authCell();
    return OBJECTIVES.find((o) => o.x === cell.x && o.y === cell.y && !(state.eva.objectives & o.bit)) ?? null;
  }

  canWork(obj) {
    return Boolean(obj) && this.controller.isLegal(obj.action, 50);
  }

  // ------------------------------------------------------------ gameplay
  cleanSuit() {
    if (this.auto && !this.autoCleaning) return;
    if (this.controller.state.phaseCode !== 6) return;
    if (!this.controller.isLegal("surface.eva.clean_suit")) { this.ui.setFeedback("Suit brushing is not available right now."); return; }
    const result = this.act("surface.eva.clean_suit");
    if (result.accepted) { this.say("Brush down. Dust comes off in grey sheets."); this.audio?.play?.("servo"); } else this.reject(result, "Suit cleaning refused.");
  }

  finishReturn() {
    const state = this.controller.state;
    if (this.finishing || state.phaseCode !== 6) return false;
    const cell = this.authCell();
    if (cell.x !== LANDER.x || cell.y !== LANDER.y) { this.ui.setFeedback("Return to the lander cell first.", true); return false; }
    // Ending the EVA with nothing done is legal in Blood but easy to trigger by accident: ask for a second press.
    if (!this.auto && (state.eva.objectives & 7) === 0 && !(this.confirmEmptyUntil > performance.now())) {
      this.confirmEmptyUntil = performance.now() + 5000;
      this.say("No surface objectives done yet. Press RETURN again within 5 s to end the EVA anyway.", true);
      return false;
    }
    this.confirmEmptyUntil = 0;
    this.finishing = true;
    try {
      if (this.controller.isLegal("surface.eva.return_to_lander")) {
        const r = this.act("surface.eva.return_to_lander");
        if (!r.accepted) { this.reject(r, "Return refused. Complete a surface objective first."); return false; }
      }
      if (this.controller.state.phaseCode === 6 && this.controller.isLegal("surface.eva.ingress")) {
        const r = this.act("surface.eva.ingress");
        if (!r.accepted) { this.reject(r, "Ingress refused."); return false; }
        this.say("Hatch cycles. Dust follows you in.");
      } else if (this.controller.state.phaseCode === 6) {
        this.ui.setFeedback("Complete at least one surface objective before returning.", true);
        return false;
      }
      if (this.alive) routeByPhase(this);
      return true;
    } finally {
      this.finishing = false;
    }
  }

  startMini(obj, forced = false) {
    const slow = this.controller.settings?.no_timer ? 0.5 : 1;
    this.mini = { obj, angle: 0, held: 0, speed: 2.7 * slow, forced };
    this.audio?.play?.("servo");
  }

  releaseMini() {
    const mini = this.mini;
    this.mini = null;
    if (!mini) return;
    if (mini.held < MIN_HOLD_MS) { this.ui.setFeedback("Hold E until the needle crosses the red arc, then release."); return; }
    const d = Math.abs(wrapAngle(mini.angle - mini.obj.angle));
    const quality = Math.round(clamp(100 * (1 - Math.max(0, d - 0.1) / 1.4), 0, 100));
    this.needRelease = true;
    const result = this.act(mini.obj.action, quality);
    if (result.accepted) {
      this.say(`${mini.obj.verb} · procedure quality ${quality}.`);
      this.audio?.play?.("confirm");
    } else {
      this.reject(result, `${mini.obj.name}: Blood did not accept the procedure. Try again.`);
    }
  }

  // ------------------------------------------------------------- update
  update(time, delta) {
    if (!this.alive || !this.pos) return;
    const dt = Math.min(delta, 50) / 1000;
    if (this.controller.paused) { this.redraw(time, 0); return; }
    this.hudClock += delta;
    const state = this.controller.state;
    if (state.phaseCode !== 6) { this.redraw(time, dt); return; }

    let moved = 0;
    if (this.snap) {
      this.snap.t += delta;
      const k = clamp(this.snap.t / this.snap.d, 0, 1);
      const ease = 1 - (1 - k) ** 3;
      this.pos.x = this.snap.from.x + (this.snap.to.x - this.snap.from.x) * ease;
      this.pos.y = this.snap.from.y + (this.snap.to.y - this.snap.from.y) * ease;
      if (k >= 1) this.snap = null;
    } else if (!this.auto) {
      this.updateMini(delta);
      if (!this.mini) moved = this.updateMovement(dt, time);
    } else if (this.mini) {
      this.mini.held += delta;
    }
    this.moving = moved > 0.05 || this.autoMoving;
    if (this.moving) {
      this.walk += (moved ? moved : SPEED * dt) * 0.085;
      this.travel += moved || SPEED * dt;
      this.puffClock += delta;
      if (this.travel > 26) { this.travel = 0; this.addPrint(); }
      if (this.puffClock > 110 && !this.controller.reduceMotion) { this.puffClock = 0; this.addPuff(); }
    }
    this.followTarget.setPosition(this.pos.x, this.pos.y);
    if (this.hudClock > 120 || this.hudDirty) { this.hudClock = 0; this.hudDirty = false; this.refreshState(); }
    this.redraw(time, dt);
  }

  updateMini(delta) {
    const hold = this.holdActive();
    if (!hold) this.needRelease = false;
    if (this.mini) {
      if (hold) {
        this.mini.held += delta;
        this.mini.angle = (this.mini.angle + this.mini.speed * delta / 1000) % (Math.PI * 2);
      } else this.releaseMini();
      return;
    }
    if (hold && !this.needRelease && performance.now() > this.cooldownUntil) {
      const obj = this.currentObjective();
      if (obj && this.canWork(obj)) this.startMini(obj);
      else if (obj) { this.needRelease = true; this.ui.setFeedback(`${obj.name}: no legal procedure here right now.`, true); }
    }
  }

  updateMovement(dt, now) {
    if (performance.now() < this.cooldownUntil) return 0;
    const v = this.inputVector();
    if (!v.x && !v.y) return 0;
    this.aim = Phaser.Math.Angle.RotateTo(this.aim, Math.atan2(v.y, v.x), 9 * dt);
    if (Math.abs(v.x) > 0.1) this.facing = v.x > 0 ? 1 : -1;
    const before = { x: this.pos.x, y: this.pos.y };
    this.stepAxis("x", v.x * SPEED * dt);
    if (!this.snap) this.stepAxis("y", v.y * SPEED * dt);
    return Math.hypot(this.pos.x - before.x, this.pos.y - before.y);
  }

  /** Moves along one axis inside the authoritative cell; crossing a cell boundary asks Blood. */
  stepAxis(axis, delta) {
    if (!delta) return;
    const other = axis === "x" ? "y" : "x";
    const a = this.authCell();
    const idx = axis === "x" ? a.x : a.y;
    const lo = idx * CELL;
    const hi = lo + CELL;
    const next = this.pos[axis] + delta;
    if (next >= lo + 4 && next <= hi - 4) { this.pos[axis] = next; return; }
    const sign = delta > 0 ? 1 : -1;
    const target = axis === "x" ? { x: a.x + sign, y: a.y } : { x: a.x, y: a.y + sign };
    const clampEdge = () => { this.pos[axis] = sign > 0 ? hi - 4 : lo + 4; };
    const mid = (axis === "x" ? a.y : a.x) * CELL + CELL / 2;
    if (!inMap(target.x, target.y) || isBlocked(target.x, target.y)) {
      clampEdge();
      if (performance.now() - this.lastBumpMsg > 1800) {
        this.lastBumpMsg = performance.now();
        this.ui.setFeedback(inMap(target.x, target.y) ? "Boulders and crater wall block the way." : "The surveyed area ends here.");
      }
      return;
    }
    const off = this.pos[other] - mid;
    if (Math.abs(off) > DOOR) {
      clampEdge();
      this.pos[other] += Math.sign(-off) * Math.min(Math.abs(off) - DOOR * 0.85, Math.abs(delta) * 0.9); // glide toward the lane (overshoot margin avoids stalling on the lane edge)
      return;
    }
    const move = MOVE_BY_DELTA[`${target.x - a.x},${target.y - a.y}`];
    const origin = { x: this.pos.x, y: this.pos.y };
    const result = this.tryMove(move);
    if (result.accepted) {
      // Land inside the new cell: otherwise a short step (slow frame) can re-cross the boundary and spend a second Blood turn.
      const nlo = (idx + sign) * CELL;
      this.pos[axis] = clamp(next, nlo + 6, nlo + CELL - 6);
      this.ui.setFeedback("");
      return;
    }
    // Blood refused: bump against the boundary then snap back to the authoritative cell centre.
    clampEdge();
    const c = center(a.x, a.y);
    const dur = this.controller.motionDuration ? this.controller.motionDuration(220) : 220;
    this.snap = { t: 0, d: Math.max(1, dur), from: { x: this.pos.x + sign * (axis === "x" ? 10 : 0), y: this.pos.y + sign * (axis === "y" ? 10 : 0) }, to: c };
    if (dur === 0) { this.pos.x = c.x; this.pos.y = c.y; this.snap = null; }
    this.cooldownUntil = performance.now() + 350;
    this.bumpShake();
    const low = this.controller.state.resources.suitOxygenG < this.peakOxygen * 0.3;
    this.reject(result, low ? "Step refused. Suit reserve cannot cover the walk home." : "Step refused by Blood. The route home would not stay protected.");
    void origin; void now;
  }

  bumpShake() {
    if (this.controller.reduceMotion || this.controller.settings?.reduced_motion) return;
    this.cameras.main.shake(120, 0.004);
    this.audio?.play?.("alarm");
  }

  addPrint() {
    this.prints.push({ x: this.pos.x - Math.cos(this.aim) * 6, y: this.pos.y + 1, a: this.aim, side: this.prints.length % 2 ? 1 : -1 });
    if (this.prints.length > 70) this.prints.shift();
  }

  addPuff() {
    this.puffs.push({ x: this.pos.x - this.facing * 6, y: this.pos.y, vx: -this.facing * (6 + Math.random() * 14), vy: -4 - Math.random() * 10, life: 1 });
    if (this.puffs.length > 40) this.puffs.shift();
  }

  // ------------------------------------------------------------- render
  redraw(time, dt) {
    const px = this.pos.x;
    const py = this.pos.y;
    // footprints
    this.printG.clear();
    this.prints.forEach((p, i) => {
      const age = i / this.prints.length;
      this.printG.fillStyle(NOIR.black, 0.25 + age * 0.45);
      const ox = -Math.sin(p.a) * 3 * p.side;
      const oy = Math.cos(p.a) * 3 * p.side;
      this.printG.fillEllipse(p.x + ox, p.y + oy, 7, 3.5);
      this.printG.fillStyle(NOIR.paper, 0.08 + age * 0.2);
      this.printG.fillRect(p.x + ox - 2, p.y + oy - 2, 1.4, 1.4);
    });
    // dust puffs
    this.fxG.clear();
    for (const p of this.puffs) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt * 1.6;
      this.fxG.fillStyle(NOIR.dim, Math.max(0, p.life) * 0.5);
      this.fxG.fillRect(p.x, p.y, 2, 2);
      this.fxG.fillRect(p.x + 3, p.y - 2, 1.5, 1.5);
    }
    this.puffs = this.puffs.filter((p) => p.life > 0);
    // markers
    this.drawMarkers(time);
    // shadow, tether, astronaut
    this.shadowG.clear();
    drawLongShadow(this.shadowG, px, py + 1, { sun: SUN, length: 82, width: 9, alpha: 0.8 });
    this.drawTether(px, py);
    this.actorG.clear();
    drawStippleAstronaut(this.actorG, px, py, { facing: this.facing, walk: this.walk, moving: this.moving, scale: 1.1, bob: !this.controller.reduceMotion });
    this.drawCone(px, py - 38);
    this.drawMini(px, py);
    this.drawPrompt(px, py);
    if (this.hudMapDirty !== false) this.drawMiniMap();
  }

  drawTether(px, py) {
    const g = this.tetherG;
    g.clear();
    const ax = this.landerPos.x + 6;
    const ay = this.landerPos.y - 6;
    const bx = px - this.facing * 12 * 1.1;
    const by = py - 22 * 1.1 - 9 * 1.1 * 0 - 4;
    const dist = Math.hypot(bx - ax, by - ay);
    const sag = Math.max(2, 34 - dist * 0.12);
    g.lineStyle(1.2, NOIR.red, 0.95);
    g.beginPath();
    for (let i = 0; i <= 28; i += 1) {
      const t = i / 28;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t + Math.sin(Math.PI * t) * sag;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.strokePath();
  }

  drawCone(x, y) {
    const g = this.coneG;
    g.clear();
    const half = 0.42;
    const len = 270;
    for (let i = 0; i < 3; i += 1) {
      g.fillStyle(NOIR.paper, 0.045);
      g.beginPath();
      g.moveTo(x, y);
      const l = len * (1 - i * 0.22);
      const h = half * (1 - i * 0.2);
      g.lineTo(x + Math.cos(this.aim - h) * l, y + Math.sin(this.aim - h) * l);
      g.lineTo(x + Math.cos(this.aim + h) * l, y + Math.sin(this.aim + h) * l);
      g.closePath();
      g.fillPath();
    }
    for (const [d, a, tone] of this.coneDots) {
      g.fillStyle(NOIR.paper, 0.1 + tone * 0.28 * (1 - d / 330));
      g.fillRect(x + Math.cos(this.aim + a) * d, y + Math.sin(this.aim + a) * d, 1.5, 1.5);
    }
  }

  drawMarkers(time) {
    const g = this.markerG;
    g.clear();
    const bits = this.controller.state.eva.objectives;
    const pulse = this.controller.reduceMotion ? 0.7 : 0.55 + 0.35 * Math.sin(time / 380);
    for (const o of OBJECTIVES) {
      const c = center(o.x, o.y);
      const done = Boolean(bits & o.bit);
      const n = 44;
      for (let i = 0; i < n; i += 1) {
        const t = (i / n) * Math.PI * 2;
        g.fillStyle(done ? NOIR.paper : NOIR.red, done ? 0.5 : pulse);
        g.fillRect(c.x + Math.cos(t) * 30, c.y + Math.sin(t) * 22, 2, 2);
      }
      if (done) { g.lineStyle(2, NOIR.paper, 0.8); g.lineBetween(c.x - 8, c.y, c.x - 2, c.y + 7); g.lineBetween(c.x - 2, c.y + 7, c.x + 10, c.y - 8); }
      this.markerText.get(o.id)?.setColor(done ? "#66625a" : "#f0eadc");
    }
    const cache = center(4, 5);
    for (let i = 0; i < 5; i += 1) { g.fillStyle(NOIR.dim, 0.7); g.fillRect(cache.x - 12 + i * 6, cache.y + (i % 2) * 4, 5, 4); }
  }

  drawMini(px, py) {
    const g = this.miniG;
    g.clear();
    const mini = this.mini;
    const obj = mini?.obj ?? this.currentObjective();
    if (!mini && !(obj && this.canWork(obj) && this.holdActive())) return;
    const cx = px;
    const cy = py - 44;
    const R = MINI_RADIUS;
    g.fillStyle(NOIR.black, 0.55);
    g.fillCircle(cx, cy, R + 8);
    for (let i = 0; i < 96; i += 1) {
      const t = (i / 96) * Math.PI * 2;
      const inArc = Math.abs(wrapAngle(t - obj.angle)) < 0.32;
      g.fillStyle(inArc ? NOIR.redHigh : NOIR.dim, inArc ? 1 : 0.55);
      g.fillRect(cx + Math.cos(t) * R, cy + Math.sin(t) * R, inArc ? 3 : 1.8, inArc ? 3 : 1.8);
    }
    if (!mini) return;
    for (let r = 4; r < R - 2; r += 3) {
      g.fillStyle(NOIR.paper, 0.9 - r / R * 0.4);
      g.fillRect(cx + Math.cos(mini.angle) * r, cy + Math.sin(mini.angle) * r, 2, 2);
    }
    g.fillStyle(NOIR.paper, 1);
    g.fillCircle(cx + Math.cos(mini.angle) * R, cy + Math.sin(mini.angle) * R, 3.5);
  }

  drawPrompt(px, py) {
    const state = this.controller.state;
    let text = "";
    const obj = this.currentObjective();
    const cell = this.authCell();
    if (state.phaseCode === 6) {
      if (this.mini) text = "RELEASE ON THE RED ARC";
      else if (obj && this.canWork(obj)) text = `HOLD E · ${obj.verb}`;
      else if (obj) text = `${obj.name} · NOT AVAILABLE`;
      else if (cell.x === LANDER.x && cell.y === LANDER.y && state.substate >= 1) {
        if (state.substate >= 2 || state.eva.objectives & 7) text = "R · INGRESS";
      }
    }
    this.promptText.setVisible(Boolean(text)).setText(text).setPosition(px, py - 112);
  }

  drawMiniMap() {
    const g = this.miniMap;
    const cs = 15;
    const w = GRID_W * cs;
    const x0 = this.scale.width - w - 18;
    const y0 = 98;
    g.clear();
    g.fillStyle(NOIR.black, 0.78);
    g.fillRect(x0 - 6, y0 - 6, w + 12, GRID_H * cs + 12);
    g.lineStyle(1, NOIR.rule, 0.7);
    g.strokeRect(x0 - 6, y0 - 6, w + 12, GRID_H * cs + 12);
    for (const [bx, by] of BLOCKED) {
      g.fillStyle(NOIR.dim, 0.5);
      for (let i = 0; i < 6; i += 1) g.fillRect(x0 + bx * cs + 2 + (i % 3) * 4, y0 + by * cs + 2 + Math.floor(i / 3) * 6, 2, 2);
    }
    const state = this.controller.state;
    const cell = this.authCell();
    // safe-return path (presentation only; Blood is the legality authority)
    if (state.substate >= 1) {
      const path = bfs(cell, LANDER);
      g.fillStyle(NOIR.paper, 0.55);
      for (const p of path) g.fillRect(x0 + p.x * cs + cs / 2 - 1, y0 + p.y * cs + cs / 2 - 1, 2.5, 2.5);
    }
    for (const o of OBJECTIVES) {
      const done = state.eva.objectives & o.bit;
      g.lineStyle(1.5, done ? NOIR.paper : NOIR.red, 1);
      if (done) g.fillStyle(NOIR.paper, 0.8).fillRect(x0 + o.x * cs + 3, y0 + o.y * cs + 3, cs - 6, cs - 6);
      else g.strokeRect(x0 + o.x * cs + 3, y0 + o.y * cs + 3, cs - 6, cs - 6);
    }
    g.lineStyle(1.5, NOIR.paper, 1);
    g.strokeCircle(x0 + LANDER.x * cs + cs / 2, y0 + LANDER.y * cs + cs / 2, 5);
    const fx = this.pos.x / CELL;
    const fy = this.pos.y / CELL;
    g.fillStyle(NOIR.redHigh, 1);
    g.fillCircle(x0 + fx * cs, y0 + fy * cs, 3);
  }

  // ----------------------------------------------------- state-derived UI
  refreshState() {
    const state = this.controller.state;
    const r = state.resources;
    this.peakEnergy = Math.max(this.peakEnergy, r.suitEnergyWh);
    this.peakOxygen = Math.max(this.peakOxygen, r.suitOxygenG);
    const bits = state.eva.objectives;
    this.hudText.setText([
      `SUIT O2   ${r.suitOxygenG} g`,
      `ENERGY    ${r.suitEnergyWh} Wh`,
      `DUST      ${(r.dustPpm / 10000).toFixed(2)} %`,
      `TURNS     ${state.eva.turns}`,
      `SAMPLE ${bits & 1 ? "■" : "□"}  RELAY ${bits & 2 ? "■" : "□"}  VOLATILES ${bits & 4 ? "■" : "□"}`,
    ].join("\n"));
    const g = this.hudG;
    g.clear();
    const bar = (y, frac, danger) => {
      g.fillStyle(NOIR.raised, 0.9).fillRect(18, y, 150, 5);
      g.fillStyle(danger ? NOIR.red : NOIR.paper, 0.9).fillRect(18, y, 150 * clamp(frac, 0, 1), 5);
    };
    const o2 = r.suitOxygenG / this.peakOxygen;
    const en = r.suitEnergyWh / this.peakEnergy;
    bar(196, o2, o2 < 0.3);
    bar(204, en, en < 0.3);
    bar(212, 1 - clamp(r.dustPpm / 100000, 0, 1), r.dustPpm > 60000);
    const warn = o2 < 0.3 || en < 0.3 ? "SUIT RESERVE LOW · HEAD FOR THE LANDER" : "";
    this.warnText.setText(warn).setPosition(18, 224);
    const obj = this.currentObjective();
    this.workButton.setVisible(Boolean(obj && this.canWork(obj)) && state.phaseCode === 6);
    this.cleanButton.setVisible(state.phaseCode === 6 && this.controller.isLegal("surface.eva.clean_suit"));
    const cell = this.authCell();
    const atLander = cell.x === LANDER.x && cell.y === LANDER.y;
    this.returnButton.setVisible(state.phaseCode === 6 && atLander && (this.controller.isLegal("surface.eva.return_to_lander") || this.controller.isLegal("surface.eva.ingress")));
    const actions = [
      { id: "surface.eva.clean_suit", label: "Clean suit", disabled: !this.controller.isLegal("surface.eva.clean_suit"), run: () => this.cleanSuit() },
      { id: "surface.eva.return", label: "Return to lander and ingress", disabled: !atLander, run: () => this.finishReturn() },
      ...OBJECTIVES.map((o) => ({ id: o.action, label: `${o.verb} (quality 80)`, disabled: !(this.currentObjective() === o && this.canWork(o)), run: () => this.quickWork(o) })),
      ...Object.entries(MOVES).map(([name, m]) => ({ id: m.action, label: `Step ${name}`, disabled: !this.controller.isLegal(m.action), run: () => this.stepCell(m.dx, m.dy) })),
    ];
    const signature = actions.map((a) => `${a.id}:${a.disabled ? 0 : 1}`).join("|");
    if (signature !== this.actionSignature) {
      this.actionSignature = signature;
      this.ui.setAccessibleActions?.(actions);
    }
  }

  quickWork(obj, quality = 80) {
    if (this.currentObjective() !== obj) return;
    const result = this.act(obj.action, quality);
    if (result.accepted) this.say(`${obj.verb} · procedure quality ${quality}.`);
    else this.reject(result, `${obj.name}: Blood did not accept the procedure.`);
  }

  getStageInfo() {
    const state = this.controller.state;
    const done = bitCount(state.eva.objectives) + (state.substate >= 2 || state.phaseCode > 6 ? 1 : 0);
    return { stage: "eva", progress0to1: state.phaseCode > 6 ? 1 : clamp(done / 4, 0, 1) };
  }

  // ------------------------------------------------------------ autoplay
  wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
  }

  /** One cell step with Blood first, then a short walk animation. Returns the dispatch result. */
  async stepCell(dx, dy) {
    const move = MOVE_BY_DELTA[`${dx},${dy}`];
    if (!move || !this.alive) return { accepted: false };
    const result = this.tryMove(move);
    if (!result.accepted) return result;
    const to = center(this.authCell().x, this.authCell().y);
    if (dx) this.facing = dx > 0 ? 1 : -1;
    this.aim = Math.atan2(dy, dx);
    const dur = this.controller.motionDuration ? this.controller.motionDuration(CELL / SPEED * 1000) : 0;
    this.autoMoving = dur > 0;
    if (dur > 0) {
      await new Promise((resolve) => this.tweens.add({ targets: this.pos, x: to.x, y: to.y, duration: dur, onComplete: resolve }));
    } else { this.pos.x = to.x; this.pos.y = to.y; }
    this.autoMoving = false;
    return result;
  }

  /** Perfect-input run over a BFS tour for tests: presentation walks the grid, Blood judges legality. */
  async testAutoplay() {
    if (!this.alive || this.auto) return { ok: false, reason: "busy" };
    this.auto = true;
    this.held.clear();
    const log = [];
    try {
      if (this.controller.state.phaseCode === 6 && this.controller.state.substate === 0 && this.controller.isLegal("surface.eva.begin")) {
        const r = this.act("surface.eva.begin");
        if (!r.accepted) return { ok: false, reason: "begin_rejected", log };
      }
      const walkTo = async (target) => {
        for (let guard = 0; guard < 80; guard += 1) {
          const path = bfs(this.authCell(), target);
          if (!path.length) return true;
          const cell = this.authCell();
          const r = await this.stepCell(path[0].x - cell.x, path[0].y - cell.y);
          if (!r.accepted) { log.push(`move_rejected@${cell.x},${cell.y}`); return false; }
        }
        return false;
      };
      const state = () => this.controller.state;
      const todo = OBJECTIVES.filter((o) => !(state().eva.objectives & o.bit));
      const tour = bestTour(this.authCell(), todo);
      for (const obj of tour.order) {
        if (state().phaseCode !== 6) break;
        if (!(await walkTo(obj))) break;
        if (!this.controller.isLegal(obj.action, 100)) { log.push(`skip_${obj.id}`); continue; }
        this.startMini(obj, true);
        this.mini.angle = obj.angle;
        this.mini.held = MIN_HOLD_MS + 50;
        await this.wait(this.controller.motionDuration ? this.controller.motionDuration(450) : 0);
        const mini = this.mini;
        this.mini = null;
        const result = this.act(obj.action, 100);
        void mini;
        log.push(`${obj.id}:${result.accepted ? "ok" : "rejected"}`);
        if (result.accepted) this.say(`${obj.verb} · procedure quality 100.`);
      }
      if (state().phaseCode === 6) {
        const home = await walkTo(LANDER);
        if (home) this.finishReturn();
      }
      return { ok: this.controller.state.phaseCode > 6, phase: this.controller.state.phaseCode, log };
    } finally {
      this.auto = false;
      this.autoMoving = false;
    }
  }
}
