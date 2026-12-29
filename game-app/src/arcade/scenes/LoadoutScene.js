import { ArcadeBaseScene } from "../ArcadeBaseScene.js";
import { addVignette, clamp, drawNoirPanel, drawStarfield, makeButton, MONO, SERIF, updateStarfield } from "../kit.js";
import { drawSpacecraft, NOIR } from "../../game/art.js";

export const LOADOUT_PRESETS = Object.freeze([
  {
    id: "surveyor",
    key: "1",
    name: "SURVEYOR",
    role: "Balanced science / protected return",
    description: "Volatiles instrument, repeated seal test, protected corridor. The complete mission.",
    traits: ["MARGIN FIRST", "SEAL EVIDENCE", "VOLATILES", "PROTECTED"],
    actions: ["planning.profile.margin_first", "planning.pressure.repeat_cycle_test", "planning.cargo.volatiles_instrument", "planning.return_policy.protected"],
  },
  {
    id: "margin",
    key: "2",
    name: "MARGIN RUNNER",
    role: "Maximum hardware / return reserve",
    description: "Seal kit and conservative manifest. For crews that put the return above science.",
    traits: ["MARGIN FIRST", "SEAL EVIDENCE", "SEAL KIT", "PROTECTED"],
    actions: ["planning.profile.margin_first", "planning.pressure.repeat_cycle_test", "planning.cargo.seal_kit", "planning.return_policy.protected"],
  },
  {
    id: "science",
    key: "3",
    name: "SCIENCE HAWK",
    role: "Science forward / extended operations",
    description: "Lean margins, accepted pressure limit, extended surface time. High return if flown well.",
    traits: ["SCIENCE FORWARD", "ACCEPTED LIMIT", "VOLATILES", "EXTENDED"],
    actions: ["planning.profile.science_forward", "planning.pressure.accept_operating_limit", "planning.cargo.volatiles_instrument", "planning.return_policy.extended"],
  },
]);

export class ArcadeLoadoutScene extends ArcadeBaseScene {
  constructor() { super("ArcadeLoadoutScene"); }
  preload() {
    if (!this.textures.exists("qompute-lockup")) this.load.image("qompute-lockup", "brand/qompute-lockup-400.png");
  }
  create() {
    this.arcadeCreate({
      stage: "loadout",
      objective: "Choose one manifest. Four Blood planning actions and commit are submitted immediately.",
      controls: "1 / 2 / 3 OR TAP A LOADOUT · ENTER · SURVEYOR",
      ambient: "planning",
    });
    const width = this.scale.width;
    const height = this.scale.height;
    this.starLayers = drawStarfield(this, { density: 0.7 });
    this.logo = this.add.image(width / 2, 88, "qompute-lockup").setDisplaySize(48, 48 * (400 / 380)).setOrigin(0.5).setDepth(5);
    this.add.text(width / 2, 138, "SELECT LOADOUT", { fontFamily: SERIF, fontSize: `${Math.max(26, Math.min(44, width * 0.035))}px`, color: "#f0eadc", letterSpacing: 6 }).setOrigin(0.5).setDepth(5);
    this.add.text(width / 2, 174, "ONE DECISION · FOUR BLOOD ACTIONS · COMMIT · FLY", { fontFamily: MONO, fontSize: "11px", color: "#aaa59a", letterSpacing: 2 }).setOrigin(0.5).setDepth(5);
    this.cards = [];
    const compact = width < 760 && height > width;
    const cardWidth = compact ? Math.min(width - 32, 520) : Math.max(190, Math.min(370, (width - 80) / 3));
    const cardHeight = compact ? clamp(height * 0.17, 112, 142) : clamp(height - 250, 140, 284);
    const gap = compact ? 10 : 18;
    const totalWidth = compact ? cardWidth : cardWidth * 3 + gap * 2;
    const startX = (width - totalWidth) / 2 + cardWidth / 2;
    const startY = compact ? Math.min(236, height * 0.28) : height * 0.56;
    LOADOUT_PRESETS.forEach((preset, index) => {
      const x = compact ? width / 2 : startX + index * (cardWidth + gap);
      const y = compact ? startY + index * (cardHeight + 12) + cardHeight / 2 : startY;
      const panel = drawNoirPanel(this, x - cardWidth / 2, y - cardHeight / 2, cardWidth, cardHeight, { depth: 5 });
      const key = this.add.text(x - cardWidth / 2 + 18, y - cardHeight / 2 + 14, `[${preset.key}]`, { fontFamily: MONO, fontSize: "16px", color: "#ff7567" }).setDepth(6);
      const name = this.add.text(x, y - cardHeight / 2 + (compact ? 34 : 44), preset.name, { fontFamily: SERIF, fontSize: compact ? "20px" : "25px", color: "#f0eadc", letterSpacing: 2 }).setOrigin(0.5).setDepth(6);
      const role = this.add.text(x, y - cardHeight / 2 + (compact ? 58 : 76), preset.role, { fontFamily: MONO, fontSize: "11px", color: "#ff7567", align: "center", wordWrap: { width: cardWidth - 26 } }).setOrigin(0.5).setDepth(6);
      const showDescription = !compact && cardHeight >= 230;
      const description = this.add.text(x, y - cardHeight / 2 + 112, preset.description, {
        fontFamily: MONO, fontSize: "11px", color: "#f0eadc", align: "center", lineSpacing: 4, wordWrap: { width: cardWidth - 34 },
      }).setOrigin(0.5, 0).setDepth(6).setVisible(showDescription);
      const traits = this.add.text(x, y + cardHeight / 2 - (compact ? 56 : cardHeight < 230 ? 72 : 96), preset.traits.join(" · "), {
        fontFamily: MONO, fontSize: "9px", color: "#aaa59a", align: "center", wordWrap: { width: cardWidth - 30 },
      }).setOrigin(0.5).setDepth(6);
      const button = makeButton(this, x, y + cardHeight / 2 - (compact ? 22 : 36), cardWidth - 36, compact ? 36 : 44, `FLY ${preset.name}`, () => this.choose(preset), { primary: index === 0, fontSize: compact ? 12 : 14, depth: 8 });
      this.cards.push({ preset, panel, key, name, role, description, traits, button });
    });
    this.statusText = this.add.text(width / 2, height - 24, "BLOOD WILL VERIFY EVERY PLANNING COMMAND BEFORE FLIGHT", { fontFamily: MONO, fontSize: "11px", color: "#aaa59a" }).setOrigin(0.5).setDepth(6);
    addVignette(this, { alpha: 0.5 });
    this.bindPress("1", () => this.choose(LOADOUT_PRESETS[0]));
    this.bindPress("2", () => this.choose(LOADOUT_PRESETS[1]));
    this.bindPress("3", () => this.choose(LOADOUT_PRESETS[2]));
    this.bindPress("enter", () => this.choose(LOADOUT_PRESETS[0]));
    this.events.on("update", (_time, delta) => { if (!this.controller.paused && !this.controller.reduceMotion) updateStarfield(this.starLayers, delta, 0.35); });
  }
  choose(preset) {
    if (this.submitting) return;
    this.submitting = true;
    for (const card of this.cards) card.button.setEnabled(false);
    this.statusText.setText(`COMMITTING ${preset.name} · 4 PLANNING ACTIONS + COMMIT`);
    let revision = this.controller.revision;
    for (const actionId of preset.actions) {
      const result = this.controller.dispatch(actionId);
      revision = this.controller.revision;
      if (!result.accepted) {
        this.statusText.setText(`BLOOD REJECTED ${actionId} · ${result.code}`);
        this.submitting = false;
        for (const card of this.cards) card.button.setEnabled(true);
        return;
      }
    }
    const commit = this.controller.dispatch("planning.commit");
    if (!commit.accepted) {
      this.statusText.setText(`COMMIT REJECTED · ${commit.code}`);
      this.submitting = false;
      for (const card of this.cards) card.button.setEnabled(true);
      return;
    }
    this.audio.play("commit");
    this.hud.message(`MANIFEST COMMITTED · REVISION ${revision}`, { duration: 900 });
    this.time.delayedCall(this.checkpointDuration(650), () => this.go("ArcadeTransitScene"));
  }
}