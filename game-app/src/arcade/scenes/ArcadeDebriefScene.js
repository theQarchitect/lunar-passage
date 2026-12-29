import Phaser from "phaser";
import { NOIR } from "../../game/art.js";
import { CAUSE_LABELS, ENDING_LABELS, formatBp, formatInteger, outcomeCopy } from "../format.js";
import { routeByPhase } from "../route.js";
import { restartOnResize, FONT, downloadText, fadeThen, noirOverlay, setActions, stipplefield } from "../shellfx.js";
import { createMenu } from "../menu.js";
const SCORES = [["safety", "SAFETY"], ["science", "SCIENCE"], ["cost", "COST"], ["schedule", "SCHEDULE"], ["hardware", "HARDWARE"], ["risk", "RISK"]];
export class ArcadeDebriefScene extends Phaser.Scene {
  constructor() { super("ArcadeDebriefScene"); }
  preload() {
    if (!this.textures.exists("qompute-lockup")) this.load.image("qompute-lockup", "brand/qompute-lockup-400.png");
  }
  create() {
    const c = this.controller = this.registry.get("controller");
    this.audio = this.registry.get("audio");
    c.setScene?.("ArcadeDebriefScene", { objective: "Review the mission result." });
    window.__LP_ARCADE_SCENE__ = this;
    this.cameras.main.setBackgroundColor(NOIR.field);
    this.t = 0;
    this.busy = false;
    this.reveal = 0;
    const state = c.state;
    const { width: w, height: h } = this.scale;
    const compact = w < 820;
    const reduced = c.settings.reduced_motion;
    const dur = (ms) => c.motionDuration(ms);
    this.field = stipplefield(this, { density: 0.8 });
    const logo = this.add.image(14, 14, "qompute-lockup").setOrigin(0).setDepth(10);
    logo.setScale((compact ? 52 : 68) / logo.width);
    const failed = state.ending === "mission_failure";
    const ending = String(ENDING_LABELS[state.ending] ?? state.ending ?? "Mission record").toUpperCase();
    const cause = CAUSE_LABELS[state.debriefCause] ?? state.debriefCause ?? "No cause recorded";
    const title = this.add.text(w / 2, compact ? 96 : 104, ending, { fontFamily: FONT.serif, fontSize: `${Math.round(Math.max(26, Math.min(60, w * 0.05)))}px`, color: failed ? "#ff7567" : "#f0eadc", align: "center" }).setOrigin(0.5).setDepth(10).setAlpha(0).setStyle({ letterSpacing: 6 });
    const sub = this.add.text(w / 2, title.y + title.height / 2 + 14, `${String(cause).toUpperCase()}  ·  SEED ${c.seedDecimal}  ·  REV ${state.revision}`, { fontFamily: FONT.mono, fontSize: "11px", color: "#aaa59a", align: "center", wordWrap: { width: w - 32 } }).setOrigin(0.5, 0).setDepth(10).setAlpha(0);
    this.tweens.add({ targets: [title, sub], alpha: 1, duration: dur(700) });
    this.tweens.add({ targets: title, y: { from: title.y + 12, to: title.y }, duration: dur(700), ease: "Cubic.easeOut" });
    // Blood scores as bars (fill is animated; values are Blood basis points).
    const colX = compact ? 24 : w * 0.07;
    const colW = compact ? w - 48 : w * 0.4;
    const y0 = sub.y + 38;
    const step = compact ? 30 : 40;
    this.add.text(colX, y0, "BLOOD SCORES", { fontFamily: FONT.mono, fontSize: "12px", color: "#ff7567" }).setDepth(10);
    const bars = this.add.graphics().setDepth(10);
    const labels = SCORES.map(([key, label], i) => {
      const y = y0 + 26 + i * step;
      this.add.text(colX, y, label, { fontFamily: FONT.mono, fontSize: "11px", color: "#aaa59a" }).setDepth(10);
      const val = this.add.text(colX + colW, y, formatBp(state.scores[key] ?? 0), { fontFamily: FONT.mono, fontSize: "11px", color: "#f0eadc" }).setOrigin(1, 0).setDepth(10);
      return { key, y, val };
    });
    const anim = { p: reduced ? 1 : 0 };
    this.tweens.add({ targets: anim, p: 1, duration: dur(1400), delay: dur(300), ease: "Cubic.easeOut" });
    this.drawBars = () => {
      bars.clear();
      const bx = colX + 90, bw = colW - 90 - 70;
      for (const { key, y } of labels) {
        const v = Math.max(0, Math.min(10000, state.scores[key] ?? 0)) / 10000;
        bars.fillStyle(NOIR.raised, 1).fillRect(bx, y + 1, bw, 11);
        const fill = bw * v * anim.p;
        bars.fillStyle(v >= 0.7 ? NOIR.paper : v >= 0.4 ? NOIR.dim : NOIR.red, 0.92).fillRect(bx, y + 1, fill, 11);
        // stipple edge on the fill
        for (let i = 0; i < 14; i += 1) { bars.fillStyle(NOIR.paper, 0.5 - i * 0.035).fillRect(bx + fill + i * 2 + ((i * 7) % 3), y + 2 + ((i * 5) % 9), 1, 1); }
      }
    };
    // Cause chain: last Blood commands with their outcome copy.
    let history = [];
    try { history = c.history(); } catch { history = []; }
    const rx = compact ? 24 : w * 0.55;
    const rw = compact ? w - 48 : w * 0.38;
    const ry = compact ? y0 + 26 + SCORES.length * step + 12 : y0;
    this.add.text(rx, ry, "CAUSE CHAIN", { fontFamily: FONT.mono, fontSize: "12px", color: "#ff7567" }).setDepth(10);
    const rows = Math.max(3, Math.min(history.length, compact ? 4 : Math.floor((h - ry - 190) / 38)));
    const chainG = this.add.graphics().setDepth(10);
    history.slice(-rows).forEach((rec, i, arr) => {
      const y = ry + 26 + i * (compact ? 32 : 38);
      const last = i === arr.length - 1;
      const id = String(rec.actionId ?? rec.action ?? "").replace("surface.eva.", "eva.");
      const a = this.add.text(rx + 18, y, `${String(rec.sequence ?? "").toString().padStart(2, "0")} ${id}`, { fontFamily: FONT.mono, fontSize: "11px", color: last ? "#f0eadc" : "#aaa59a", wordWrap: { width: rw - 18 } }).setDepth(10).setAlpha(0);
      const b = this.add.text(rx + 18, y + 14, outcomeCopy(rec.outcomeCode).slice(0, compact ? 48 : 64), { fontFamily: FONT.mono, fontSize: "10px", color: "#66625a" }).setDepth(10).setAlpha(0);
      chainG.fillStyle(last ? NOIR.red : NOIR.paper, last ? 1 : 0.5).fillRect(rx + 4, y + 4, 4, 4);
      if (i > 0) chainG.fillStyle(NOIR.rule, 0.8).fillRect(rx + 5, y - (compact ? 22 : 28), 1, compact ? 22 : 28);
      this.tweens.add({ targets: [a, b], alpha: 1, duration: dur(300), delay: dur(800 + i * 150) });
    });
    const res = state.resources;
    this.add.text(w / 2, h - (compact ? 118 : 102), `HULL ${formatBp(res.hardwareBp)} · CREW ${formatBp(res.crewBp)} · SCIENCE ${formatInteger(res.sciencePoints)} · FUNDING ${formatInteger(res.fundingCredits)} · SCHEDULE ${res.scheduleDays} D`, { fontFamily: FONT.mono, fontSize: "11px", color: "#aaa59a", align: "center", wordWrap: { width: w - 24 } }).setOrigin(0.5).setDepth(10);
    // Actions.
    const bw = compact ? Math.min(200, (w - 40) / 3) : 250;
    const by = h - (compact ? 56 : 52);
    this.menu = createMenu(this, {
      layout: "horizontal", x: w / 2, y: by, width: bw * 3 + 20,
      items: [
        { id: "arcade.again", label: compact ? "AGAIN" : "PLAY AGAIN · SAME SEED", ariaLabel: "Play again, same seed", onSelect: () => this.restart(true), keys: ["r"] },
        { id: "arcade.new", label: compact ? "NEW" : "NEW MISSION", ariaLabel: "New mission", onSelect: () => this.restart(false), keys: ["n"] },
        { id: "arcade.export", label: compact ? "SAVE" : "EXPORT SAVE", ariaLabel: "Export save", onSelect: () => this.exportSave(), keys: ["e"] },
      ],
    });
    this.note = this.add.text(w / 2, h - (compact ? 100 : 84), "", { fontFamily: FONT.mono, fontSize: "11px", color: "#aaa59a" }).setOrigin(0.5).setDepth(10);
    noirOverlay(this);
    c.announce(`${ending}. ${cause}. Use the arrow keys to choose Play again, New mission or Export save, then press Enter.`);
    this.anim = anim;
    this.drawBars();
    restartOnResize(this, () => !this.busy);
    if (!reduced) this.cameras.main.fadeIn(dur(500), 7, 8, 10);
  }
  getStageInfo() { return { stage: "debrief", progress0to1: this.reveal ?? 0 }; }
  update(_time, delta) {
    if (this.controller.paused) return;
    const reduced = this.controller.settings.reduced_motion;
    this.t += delta / 1000;
    this.reveal = this.anim.p;
    this.drawBars();
    this.field.update(delta, { still: reduced, px: reduced ? 0 : Math.sin(this.t * 0.2), py: 0 });
    if (!reduced) this.cameras.main.setScroll(Math.sin(this.t * 0.2) * 3, Math.cos(this.t * 0.15) * 2);
  }
  restart(same) {
    if (this.busy || this.controller.paused) return;
    this.busy = true;
    try { if (same) this.controller.restartSameSeed(); else this.controller.newSeed(); }
    catch (error) { this.busy = false; this.note.setText(`Could not start: ${error.message}`); return; }
    this.audio?.play("confirm");
    fadeThen(this, () => { if (!routeByPhase(this)) this.busy = false; });
  }
  exportSave() {
    try {
      const text = this.controller.exportText();
      downloadText(`lunar-passage-${this.controller.seedDecimal}-r${this.controller.revision}.json`, text);
      this.note.setText("SAVE EXPORTED");
      this.controller.announce("Save exported.");
    } catch (error) { this.note.setText(`Export failed: ${error.message}`); }
  }
}
