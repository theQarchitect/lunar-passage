import Phaser from "phaser";
import { NOIR, PAPER_CSS, RED_CSS } from "../../game/art.js";
import { ArcadeUI } from "../ArcadeUI.js";
import { createMenu } from "../menu.js";
import { clamp, formatMass } from "../constants.js";
import { routeByPhase } from "../route.js";
import { drawStippleAstronaut, rng } from "../eva/stipple.js";

const FONT = "ui-monospace, SFMono-Regular, Menlo, monospace";
const SEGMENTS = ["TOP SEAL", "RIGHT SEAL", "BOTTOM SEAL", "LEFT SEAL"];
const DOTS_PER_SEGMENT = 150;
const ALTERNATIVES = [
  { id: "airlock.isolate", label: "ISOLATE AIRLOCK", done: "Airlock isolated. The contaminated volume is sealed off." },
  { id: "airlock.use_reserve_gas", label: "USE RESERVE GAS", done: "Reserve gas flushes the chamber." },
  { id: "airlock.shorten_surface_ops", label: "SHORTEN SURFACE OPS", done: "Surface operations cut short." },
];
const PRIMARY = { id: "airlock.clean_and_inspect", label: "CLEAN + INSPECT" };

export class ArcadeAirlockScene extends Phaser.Scene {
  constructor() { super("ArcadeAirlockScene"); }

  create() {
    this.controller = this.registry.get("controller");
    this.audio = this.registry.get("audio");
    this.alive = true;
    this.locked = false;
    this.promptOpen = false; // must be a real boolean: menu.js treats undefined as 'navigation on' and would swallow SPACE/arrows
    this.held = new Set();
    this.selected = 0;
    this.dirt = [1, 1, 1, 1]; // presentation-only contamination per seal segment (1 dirty .. 0 clean)
    this.leaks = [];
    this.lastPointer = null;
    this.buttons = [];
    this.timers = [];
    this.buttonSignature = "";
    window.__LP_ARCADE_SCENE__ = this;

    this.ui = new ArcadeUI(this, this.controller, { title: "Airlock Contamination", hint: "DRAG seals to scrub · ◄ ► select seal · hold SPACE scrub · ENTER choose resolution" });
    this.cameras.main.setBackgroundColor(NOIR.field);
    const rand = rng(0x41a10c);
    this.dots = SEGMENTS.map(() => Array.from({ length: DOTS_PER_SEGMENT }, () => [rand(), rand(), rand()])); // [along, across, threshold]
    this.bg = this.add.graphics().setDepth(0);
    this.g = this.add.graphics().setDepth(10);
    this.fg = this.add.graphics().setDepth(20);
    this.hudText = this.add.text(0, 0, "", { fontFamily: FONT, fontSize: "12px", color: "#aaa59a", lineSpacing: 5, backgroundColor: "rgba(7,8,10,0.78)", padding: { x: 6, y: 4 } }).setDepth(30);
    this.statusText = this.add.text(0, 0, "", { fontFamily: FONT, fontSize: "13px", color: PAPER_CSS, align: "center", backgroundColor: "rgba(2,3,4,0.8)", padding: { x: 10, y: 6 } }).setOrigin(0.5).setDepth(31);
    this.segLabel = this.add.text(0, 0, "", { fontFamily: FONT, fontSize: "11px", color: RED_CSS }).setOrigin(0.5).setDepth(31);
    this.layout();
    this.onResize = () => { this.layout(); this.rebuildButtons(true); };
    this.scale.on("resize", this.onResize);
    this.bindInput();
    this.events.once("shutdown", () => this.cleanup());
    this.events.once("destroy", () => this.cleanup());

    if (this.controller.state.phaseCode !== 7) { routeByPhase(this); }
    this.statusText.setText(this.introText());
    this.rebuildButtons(true);
    this.refreshActions();
  }

  introText() {
    const s = this.controller.state;
    return s.pendingEvent === "airlock_seal_contamination"
      ? "Dust on the seals. Scrub all four segments, then inspect."
      : "Airlock cycle. Inspect the seals before pressurising.";
  }

  layout() {
    const { width, height } = this.scale;
    this.cx = width * 0.5;
    this.cy = height * 0.5 + 6;
    this.R = Math.min(width * 0.26, height * 0.31, 190);
    this.hudText.setPosition(18, 104);
    this.statusText.setPosition(this.cx, height - 150).setWordWrapWidth(Math.min(640, width - 40));
    this.drawBackground();
  }

  // -------------------------------------------------------------- input
  bindInput() {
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
        if (key === "arrowleft" || key === "a") this.selected = (this.selected + 3) % 4;
        if (key === "arrowright" || key === "d") this.selected = (this.selected + 1) % 4;
        if (key === "enter") this.openPrompt();
      }
    };
    this.onKeyUp = (event) => { if (!editable(event.target)) this.held.delete(norm(event.key)); };
    window.addEventListener("keydown", this.onKeyDown, true);
    window.addEventListener("keyup", this.onKeyUp, true);
    this.input.addPointer(3);
    this.input.on("pointerdown", (p) => { this.lastPointer = { x: p.x, y: p.y }; this.scrubAt(p, 0.04); });
    this.input.on("pointermove", (p) => {
      if (!p.isDown || this.controller.paused || this.locked) { return; }
      const last = this.lastPointer ?? { x: p.x, y: p.y };
      const moved = Math.hypot(p.x - last.x, p.y - last.y);
      this.lastPointer = { x: p.x, y: p.y };
      this.scrubAt(p, moved / 420);
    });
    const up = () => { this.lastPointer = null; };
    this.input.on("pointerup", up);
    this.input.on("pointerupoutside", up);
  }

  cleanup() {
    if (!this.alive) return;
    this.alive = false;
    window.removeEventListener("keydown", this.onKeyDown, true);
    window.removeEventListener("keyup", this.onKeyUp, true);
    this.scale?.off("resize", this.onResize);
    for (const t of this.timers) t.remove?.();
    if (window.__LP_ARCADE_SCENE__ === this) window.__LP_ARCADE_SCENE__ = null;
  }

  segmentAt(x, y) {
    const dx = x - this.cx;
    const dy = y - this.cy;
    const r = Math.hypot(dx, dy);
    if (r < this.R * 0.55 || r > this.R * 1.3) return -1;
    const k = Math.round(Math.atan2(dy, dx) / (Math.PI / 2));
    return (k + 1 + 4) % 4;
  }

  scrubAt(pointer, amount) {
    if (this.controller.paused || this.locked) return;
    const index = this.segmentAt(pointer.x, pointer.y);
    if (index < 0) return;
    this.selected = index;
    this.scrub(index, amount);
  }

  scrub(index, amount) {
    if (amount <= 0) return;
    const before = this.dirt[index];
    this.dirt[index] = clamp(before - amount, 0, 1);
    if (before > 0 && this.dirt[index] === 0) {
      this.audio?.play?.("confirm");
      this.statusText.setText(`${SEGMENTS[index]} clean.`);
    }
  }

  // -------------------------------------------------------------- blood
  quality() {
    return Math.round(100 * (1 - this.dirt.reduce((a, b) => a + b, 0) / this.dirt.length));
  }

  act(action, parameter = 0) {
    const result = this.controller.dispatch(action, parameter);
    if (result.accepted) {
      this.ui.update();
      this.rebuildButtons();
      this.refreshActions();
    }
    return result;
  }

  settle(message) {
    // Blood already accepted; show the beat, then route (same call the contract requires).
    this.locked = true;
    this.statusText.setText(message);
    const delay = this.controller.checkpointDuration ? this.controller.checkpointDuration(700) : 700;
    return new Promise((resolve) => {
      const go = () => { this.locked = false; if (this.alive) routeByPhase(this); resolve(); };
      if (delay <= 0) go(); else this.timers.push(this.time.delayedCall(delay, go));
    });
  }

  inspect() {
    if (this.locked || this.controller.state.phaseCode !== 7) return null;
    const quality = this.quality();
    if (!this.controller.isLegal(PRIMARY.id, quality)) { this.ui.setFeedback("Inspection is not available right now.", true); return null; }
    const result = this.act(PRIMARY.id, quality);
    if (result.accepted) return this.settle(`Seals inspected · cleanliness ${quality}%.`);
    this.ui.setFeedback("Inspection not accepted. Scrub again and retry.", true);
    this.statusText.setText("Inspection not accepted. Scrub again and retry.");
    return null;
  }

  alternative(index) {
    const alt = ALTERNATIVES[index];
    if (!alt || this.locked || !this.controller.isLegal(alt.id)) return null;
    const result = this.act(alt.id);
    if (result.accepted) return this.settle(alt.done);
    this.ui.setFeedback(`${alt.label} not accepted.`, true);
    return null;
  }

  // ------------------------------------------------------------ resolution prompt
  openPrompt() {
    if (this.locked || this.promptOpen || this.controller.paused) return;
    this.promptOpen = true;
    this.held.clear();
    this.statusText.setText("Choose a resolution: ◄ ► then ENTER.");
    this.rebuildButtons(true);
  }
  closePrompt() {
    this.promptOpen = false;
    this.held.clear();
    this.statusText.setText(this.introText());
    this.rebuildButtons(true);
  }
  // ------------------------------------------------------------ buttons
  rebuildButtons(force = false) {
    const legal = [PRIMARY, ...ALTERNATIVES].filter((a) => this.controller.isLegal(a.id, a === PRIMARY ? this.quality() : 0));
    const signature = `${this.scale.width}x${this.scale.height}:${this.promptOpen}:${legal.map((a) => a.id).join(",")}`;
    if (!force && signature === this.buttonSignature) return;
    this.buttonSignature = signature;
    const focus = this.menu?.focusIndex ?? 0;
    this.menu?.destroy();
    const { width, height } = this.scale;
    const items = legal.map((alt) => ({
      id: alt.id,
      label: alt.label,
      ariaLabel: alt === PRIMARY ? `Clean and inspect (current quality ${this.quality()})` : alt.label.toLowerCase(),
      keys: alt === PRIMARY ? [] : [String(ALTERNATIVES.indexOf(alt) + 1)],
      onSelect: () => {
        const done = alt === PRIMARY ? this.inspect() : this.alternative(ALTERNATIVES.indexOf(alt));
        if (this.promptOpen) { this.promptOpen = false; this.rebuildButtons(true); }
        return done;
      },
    }));
    if (this.promptOpen) items.push({ id: "airlock.back", label: "BACK TO SCRUBBING", onSelect: () => this.closePrompt() });
    const n = Math.max(1, items.length);
    this.menu = createMenu(this, {
      items, x: width / 2, y: height - 100, layout: "horizontal", width: Math.min(width - 20, 215 * n), navigation: Boolean(this.promptOpen),
      hintPlacement: "below", extraActions: this.extraActions(),
    });
    if (this.promptOpen) this.menu.setFocus(Math.min(focus, items.length - 1), { silent: true });
  }
  extraActions() {
    return [
      { id: "scrub", label: "Scrub selected seal", disabled: false, run: () => this.scrub(this.selected, 0.34) },
      { id: "next-seal", label: "Select next seal", disabled: false, run: () => { this.selected = (this.selected + 1) % 4; } },
    ];
  }
  refreshActions() {
    if (this.menu && !this.menu.destroyed) return; // the menu mirrors the resolutions itself
    const actions = [PRIMARY, ...ALTERNATIVES].map((a) => ({
      id: a.id,
      label: a === PRIMARY ? `Clean and inspect (current quality ${this.quality()})` : a.label.toLowerCase(),
      disabled: !this.controller.isLegal(a.id, a === PRIMARY ? this.quality() : 0),
      run: () => (a === PRIMARY ? this.inspect() : this.alternative(ALTERNATIVES.indexOf(a))),
    }));
    this.ui.setAccessibleActions?.([
      { id: "scrub", label: "Scrub selected seal", disabled: false, run: () => this.scrub(this.selected, 0.34) },
      { id: "next-seal", label: "Select next seal", disabled: false, run: () => { this.selected = (this.selected + 1) % 4; } },
      ...actions,
    ]);
  }

  getStageInfo() {
    const phase = this.controller.state.phaseCode;
    return { stage: "airlock", progress0to1: phase > 7 ? 1 : clamp(this.quality() / 100, 0, 1) * 0.9 };
  }

  // ------------------------------------------------------------ autoplay
  async testAutoplay() {
    if (!this.alive || this.auto) return { ok: false, reason: "busy" };
    this.auto = true;
    try {
      for (let i = 0; i < 4; i += 1) {
        this.selected = i;
        const steps = this.controller.motionDuration?.(240) ? 6 : 1;
        for (let s = 0; s < steps; s += 1) {
          this.scrub(i, 1 / steps);
          if (steps > 1) await new Promise((r) => setTimeout(r, 40));
        }
      }
      if (this.controller.state.phaseCode !== 7) return { ok: this.controller.state.phaseCode > 7, phase: this.controller.state.phaseCode };
      const pending = this.inspect();
      if (pending) await pending;
      else if (this.controller.state.phaseCode === 7) return { ok: false, reason: "inspect_rejected", phase: 7 };
      return { ok: this.controller.state.phaseCode > 7, phase: this.controller.state.phaseCode, quality: this.quality() };
    } finally {
      this.auto = false;
    }
  }

  // ------------------------------------------------------------- render
  update(time, delta) {
    if (!this.alive) return;
    const dt = Math.min(delta, 50) / 1000;
    if (this.controller.paused) return;
    if (!this.locked && !this.auto) {
      if (this.held.has("space") || this.held.has("arrowdown") || this.held.has("s")) this.scrub(this.selected, dt * 0.45);
    }
    this.spawnLeaks(dt);
    this.draw(time, dt);
    if ((this.tick = (this.tick ?? 0) + delta) > 250) { this.tick = 0; this.rebuildButtons(); }
  }

  segmentAngles(i) {
    const mid = (i - 1) * (Math.PI / 2);
    return [mid - Math.PI / 4 + 0.05, mid + Math.PI / 4 - 0.05];
  }

  spawnLeaks(dt) {
    if (this.controller.reduceMotion) { this.leaks.length = 0; return; }
    this.dirt.forEach((d, i) => {
      if (d < 0.12 || Math.random() > d * dt * 22) return;
      const [a0, a1] = this.segmentAngles(i);
      const a = a0 + Math.random() * (a1 - a0);
      this.leaks.push({ x: this.cx + Math.cos(a) * this.R, y: this.cy + Math.sin(a) * this.R, vx: Math.cos(a) * (30 + Math.random() * 50), vy: Math.sin(a) * (30 + Math.random() * 50), life: 1 });
    });
    for (const l of this.leaks) { l.x += l.vx * dt; l.y += l.vy * dt; l.life -= dt * 1.1; }
    this.leaks = this.leaks.filter((l) => l.life > 0).slice(-160);
  }

  drawBackground() {
    const g = this.bg;
    const { width, height } = this.scale;
    g.clear();
    g.fillStyle(NOIR.field, 1).fillRect(0, 0, width, height);
    // chamber walls in section: hatched noir plates
    const rand = rng(0x77aa);
    g.fillStyle(NOIR.dossier, 1).fillRect(0, 96, width, height - 96);
    g.lineStyle(1, NOIR.rule, 0.5);
    for (let x = 0; x < width; x += 46) g.lineBetween(x, 96, x, height);
    for (let i = 0; i < 2600; i += 1) {
      g.fillStyle(NOIR.paper, 0.04 + rand() * 0.14);
      g.fillRect(rand() * width, 96 + rand() * (height - 96), 1.4, 1.4);
    }
    // ceiling and floor sections
    g.fillStyle(NOIR.raised, 1).fillRect(0, 96, width, 36);
    g.fillRect(0, height - 190, width, 190);
    g.lineStyle(2, NOIR.paper, 0.7);
    g.lineBetween(0, 132, width, 132);
    g.lineBetween(0, height - 190, width, height - 190);
    // ceiling lamp cone
    for (let i = 0; i < 3; i += 1) {
      g.fillStyle(NOIR.paper, 0.04);
      g.fillTriangle(this.cx, 132, this.cx - 280 + i * 60, height - 190, this.cx + 280 - i * 60, height - 190);
    }
    // outer hatch frame at left
    g.lineStyle(3, NOIR.paper, 0.85);
    g.strokeRect(24, 150, 70, height - 360);
    g.lineStyle(1, NOIR.dim, 0.6);
    for (let y = 170; y < height - 230; y += 18) g.lineBetween(30, y, 88, y + 8);
    // hatch ring body
    g.fillStyle(NOIR.black, 1).fillCircle(this.cx, this.cy, this.R * 1.06);
    g.lineStyle(3, NOIR.paper, 0.9).strokeCircle(this.cx, this.cy, this.R * 1.08);
    g.lineStyle(1, NOIR.rule, 0.8).strokeCircle(this.cx, this.cy, this.R * 0.6);
    g.fillStyle(NOIR.dossier, 1).fillCircle(this.cx, this.cy, this.R * 0.58);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      g.lineStyle(2, NOIR.dim, 0.8);
      g.lineBetween(this.cx + Math.cos(a) * this.R * 0.16, this.cy + Math.sin(a) * this.R * 0.16, this.cx + Math.cos(a) * this.R * 0.56, this.cy + Math.sin(a) * this.R * 0.56);
    }
    g.lineStyle(3, NOIR.paper, 0.9).strokeCircle(this.cx, this.cy, this.R * 0.14);
  }

  draw(time) {
    const g = this.g;
    const fg = this.fg;
    g.clear();
    fg.clear();
    const { width, height } = this.scale;
    const state = this.controller.state;
    const R = this.R;
    // waiting astronaut silhouette near the outer hatch
    drawStippleAstronaut(g, 140, height - 196, { facing: 1, walk: 0, moving: false, scale: 1.5 });
    // seal segments: gasket arc + stippled contamination
    this.dirt.forEach((d, i) => {
      const [a0, a1] = this.segmentAngles(i);
      const selected = i === this.selected;
      g.lineStyle(selected ? 6 : 4, d < 0.08 ? NOIR.paper : NOIR.dim, d < 0.08 ? 0.95 : 0.7);
      g.beginPath();
      g.arc(this.cx, this.cy, R * 0.84, a0, a1, false);
      g.strokePath();
      for (const [along, across, threshold] of this.dots[i]) {
        if (threshold > d) continue;
        const a = a0 + along * (a1 - a0);
        const r = R * (0.72 + across * 0.24);
        g.fillStyle(NOIR.paper, 0.4 + threshold * 0.5);
        g.fillRect(this.cx + Math.cos(a) * r, this.cy + Math.sin(a) * r, 2, 2);
      }
      if (selected) {
        g.lineStyle(2, NOIR.redHigh, 0.95);
        g.beginPath();
        g.arc(this.cx, this.cy, R * 1.0, a0, a1, false);
        g.strokePath();
      }
    });
    // Fixed slot above the ring: placed next to the bottom/side seals the label ran into the status line and buttons.
    this.segLabel.setText(`${SEGMENTS[this.selected]} · ${Math.round((1 - this.dirt[this.selected]) * 100)}% CLEAN`)
      .setPosition(this.cx, Math.max(112, this.cy - R * 1.3));
    // leak puffs
    for (const l of this.leaks) {
      fg.fillStyle(NOIR.paper, l.life * 0.55);
      fg.fillRect(l.x, l.y, 2, 2);
    }
    // pointer brush
    const pointer = this.input.activePointer;
    if (pointer?.isDown) { fg.lineStyle(1.5, NOIR.redHigh, 0.9).strokeCircle(pointer.x, pointer.y, 14); }
    // gauges
    this.drawGauge(fg, width - 150, 190, 62, state.airlock.pressureKpa, 110, "PRESSURE", `${state.airlock.pressureKpa} kPa`, time);
    const gasMax = Math.max(14000, state.resources.reserveGasG);
    this.drawGauge(fg, width - 150, 350, 48, state.resources.reserveGasG, gasMax, "RESERVE GAS", formatMass(state.resources.reserveGasG), time);
    // warning lamp
    const blink = this.controller.reduceMotion ? 1 : (Math.sin(time / 260) > 0 ? 1 : 0.25);
    const dirty = this.dirt.some((d) => d > 0.15);
    fg.fillStyle(NOIR.red, dirty ? blink : 0.15).fillCircle(width - 40, 124, 6);
    this.hudText.setText([
      `SEAL CLEANLINESS  ${this.quality()} %`,
      `PRESSURE          ${state.airlock.pressureKpa} kPa`,
      `RESERVE GAS       ${formatMass(state.resources.reserveGasG)}`,
      `SUIT O2           ${formatMass(state.resources.suitOxygenG)}`,
      `DUST ON SUIT      ${(state.resources.dustPpm / 10000).toFixed(2)} %`,
    ].join("\n"));
  }

  drawGauge(g, x, y, r, value, max, label, text, time) {
    g.fillStyle(NOIR.black, 0.85).fillCircle(x, y, r + 6);
    g.lineStyle(2, NOIR.paper, 0.85).strokeCircle(x, y, r + 6);
    const start = Math.PI * 0.8;
    const sweep = Math.PI * 1.4;
    for (let i = 0; i <= 28; i += 1) {
      const a = start + (i / 28) * sweep;
      g.fillStyle(i / 28 > 0.82 ? NOIR.redHigh : NOIR.dim, 0.9);
      g.fillRect(x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86, i % 4 === 0 ? 3 : 1.6, i % 4 === 0 ? 3 : 1.6);
    }
    const jitter = this.controller.reduceMotion ? 0 : Math.sin(time / 90) * 0.015 * (this.dirt.reduce((a, b) => a + b, 0) / 4);
    const a = start + clamp(value / max, 0, 1) * sweep + jitter;
    g.lineStyle(2, NOIR.redHigh, 1);
    g.lineBetween(x, y, x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82);
    g.fillStyle(NOIR.paper, 1).fillCircle(x, y, 3);
    this.gaugeLabels ??= {};
    if (!this.gaugeLabels[label]) this.gaugeLabels[label] = this.add.text(x, y + r + 18, "", { fontFamily: FONT, fontSize: "10px", color: "#aaa59a", align: "center" }).setOrigin(0.5).setDepth(31);
    this.gaugeLabels[label].setPosition(x, y + r + 20).setText(`${label}\n${text}`);
  }
}
