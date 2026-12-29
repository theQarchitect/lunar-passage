import { ArcadeBaseScene } from "../ArcadeBaseScene.js";
import { addVignette, drawStarfield, makeButton, MONO, SERIF, updateStarfield } from "../kit.js";
import { NOIR } from "../../game/art.js";
import { CAUSE_LABELS, ENDING_LABELS, formatBp, formatInteger, outcomeCopy } from "../format.js";

const SCORE_ROWS = [
  ["safety", "SAFETY"],
  ["science", "SCIENCE"],
  ["cost", "COST"],
  ["schedule", "SCHEDULE"],
  ["hardware", "HARDWARE"],
  ["risk", "RISK"],
];

function rankFor(scores) {
  const values = Object.values(scores);
  const average = values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length) / 100;
  if (average >= 88) return "S";
  if (average >= 74) return "A";
  if (average >= 58) return "B";
  if (average >= 42) return "C";
  return "D";
}

export class ArcadeDebriefScene extends ArcadeBaseScene {
  constructor() { super("ArcadeDebriefScene"); }
  preload() {
    if (!this.textures.exists("qompute-lockup")) this.load.image("qompute-lockup", "brand/qompute-lockup-400.png");
  }
  create() {
    this.arcadeCreate({
      stage: "debrief",
      objective: "Review the Blood ending, score, and causal command record.",
      controls: "R · SAME SEED     N · NEW MISSION     TEXT CONTROLS · EXPORT / IMPORT",
      ambient: "debrief",
    });
    const state = this.controller.state;
    const width = this.scale.width;
    const height = this.scale.height;
    this.starLayers = drawStarfield(this, { density: 0.6 });
    this.logo = this.add.image(width / 2, 76, "qompute-lockup").setDisplaySize(48, 48 * (400 / 380)).setOrigin(0.5).setDepth(5);
    const ending = ENDING_LABELS[state.ending] ?? state.ending ?? "NO ENDING";
    const cause = CAUSE_LABELS[state.debriefCause] ?? state.debriefCause ?? "No cause recorded";
    const rank = rankFor(state.scores);
    this.add.text(width / 2, 128, String(ending).toUpperCase(), {
      fontFamily: SERIF, fontSize: `${Math.max(30, Math.min(54, width * 0.045))}px`, color: state.ending === "mission_failure" ? "#ff7567" : "#f0eadc", letterSpacing: 4,
    }).setOrigin(0.5).setDepth(5);
    this.add.text(width / 2, 172, `${String(cause).toUpperCase()} · SEED ${this.controller.seedDecimal} · REVISION ${state.revision} · DIGEST ${state.stateDigest}`, {
      fontFamily: MONO, fontSize: "11px", color: "#aaa59a", align: "center", wordWrap: { width: width * 0.9 },
    }).setOrigin(0.5).setDepth(5);
    const compact = width < 760;
    const rankX = compact ? width * 0.5 : width * 0.14;
    const rankY = compact ? height * 0.24 : height * 0.32;
    this.add.text(rankX, rankY, rank, { fontFamily: SERIF, fontSize: compact ? "64px" : "96px", color: "#ff7567" }).setOrigin(0.5).setDepth(5);
    this.add.text(rankX, rankY + (compact ? 48 : 70), "FLIGHT RANK", { fontFamily: MONO, fontSize: "11px", color: "#aaa59a", letterSpacing: 2 }).setOrigin(0.5).setDepth(5);
    const scoreX = compact ? width * 0.10 : width * 0.28;
    const scoreWidth = compact ? width * 0.80 : Math.max(190, Math.min(420, width * 0.34));
    const scoreStart = compact ? height * 0.36 : height * 0.28;
    const scoreStep = compact ? 36 : 44;
    SCORE_ROWS.forEach(([key, label], index) => {
      const y = scoreStart + index * scoreStep;
      const value = state.scores[key];
      this.add.text(scoreX, y, label, { fontFamily: MONO, fontSize: "11px", color: "#aaa59a" }).setDepth(5);
      const bar = this.add.graphics().setDepth(5);
      bar.fillStyle(NOIR.raised, 1);
      bar.fillRect(scoreX + 96, y + 1, scoreWidth - 170, 12);
      bar.fillStyle(value >= 7000 ? NOIR.paper : value >= 4000 ? NOIR.dim : NOIR.red, 0.9);
      bar.fillRect(scoreX + 96, y + 1, (scoreWidth - 170) * (value / 10000), 12);
      this.add.text(scoreX + scoreWidth - 62, y - 1, formatBp(value), { fontFamily: MONO, fontSize: "11px", color: "#f0eadc" }).setDepth(5);
    });
    const history = this.controller.history();
    const chainX = compact ? width * 0.10 : width * 0.68;
    const chainY = compact ? height * 0.62 : height * 0.25;
    const chainWidth = compact ? width * 0.80 : width * 0.27;
    this.add.text(chainX, chainY, "BLOOD CAUSE CHAIN", { fontFamily: MONO, fontSize: "12px", color: "#ff7567", letterSpacing: 2 }).setDepth(5);
    const visible = compact ? history.slice(-5) : history.slice(-9);
    visible.forEach((record, index) => {
      const y = chainY + 30 + index * (compact ? 26 : 32);
      this.add.text(chainX, y, `${String(record.sequence).padStart(2, "0")} · ${record.actionId.replace("surface.eva.", "eva.").replace("return.", "ret.")}`, {
        fontFamily: MONO, fontSize: "10px", color: index === visible.length - 1 ? "#f0eadc" : "#aaa59a",
        wordWrap: { width: chainWidth },
      }).setDepth(5);
      this.add.text(chainX + chainWidth, y, outcomeCopy(record.outcomeCode).slice(0, 26), {
        fontFamily: MONO, fontSize: "9px", color: "#66625a",
      }).setOrigin(1, 0).setDepth(5);
    });
    const resourceY = compact ? height * 0.82 : height * 0.76;
    this.add.text(width / 2, resourceY, `HULL ${formatBp(state.resources.hardwareBp)} · CREW ${formatBp(state.resources.crewBp)} · SCIENCE ${formatInteger(state.resources.sciencePoints)} · FUNDING ${formatInteger(state.resources.fundingCredits)} · SCHEDULE ${state.resources.scheduleDays} D`, {
      fontFamily: MONO, fontSize: "12px", color: "#f0eadc", align: "center", wordWrap: { width: width * 0.9 },
    }).setOrigin(0.5).setDepth(5);
    const buttonWidth = compact ? Math.min(320, width * 0.44) : Math.min(320, width * 0.36);
    const buttonY = compact ? height * 0.90 : height * 0.86;
    makeButton(this, width / 2 - buttonWidth / 2 - 10, buttonY, buttonWidth, 52, "PLAY AGAIN · SAME SEED", () => this.restart(true), { primary: true, fontSize: 14, depth: 10 });
    makeButton(this, width / 2 + buttonWidth / 2 + 10, buttonY, buttonWidth, 52, "NEW MISSION", () => this.restart(false), { fontSize: 14, depth: 10 });
    this.add.text(width / 2, height - 28, "BLOOD REMAINS THE AUTHORITY · EXPORT / IMPORT IN TEXT CONTROLS", { fontFamily: MONO, fontSize: "10px", color: "#aaa59a" }).setOrigin(0.5).setDepth(5);
    this.bindPress("r", () => this.restart(true));
    this.bindPress("n", () => this.restart(false));
    this.events.on("update", (_time, delta) => { if (!this.controller.paused && !this.controller.reduceMotion) updateStarfield(this.starLayers, delta, 0.2); });
    addVignette(this, { alpha: 0.55 });
  }
  restart(sameSeed) {
    if (this.transitioning) return;
    if (sameSeed) this.controller.restartSameSeed();
    else this.controller.newSeed();
    this.go("ArcadeLoadoutScene");
  }
}
export { NOIR };