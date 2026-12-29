import { BaseScene } from "./BaseScene.js";
import { addFilmTreatment, addSpaceBackground, EASE, NOIR } from "../art.js";
import { BloodV3Adapter } from "../../runtime/BloodV3Adapter.js";
import { CAUSE_LABELS, ENDING_LABELS, formatBp, formatInteger, outcomeCopy } from "../content.js";

const SCORE_LABELS = Object.freeze([
  ["safety", "Safety"], ["science", "Science"], ["cost", "Cost"],
  ["schedule", "Schedule"], ["hardware", "Hardware"], ["risk", "Risk"],
]);

export class DebriefScene extends BaseScene {
  constructor() { super("DebriefScene"); }

  create() {
    const controller = this.registry.get("controller");
    if (controller.state.phaseCode !== 10) {
      this.scene.start(controller.sceneForState);
      return;
    }
    this.baseCreate({
      title: "Mission debrief",
      kicker: "BLOOD CAUSAL RECORD · ENDING AND SCORE",
      objective: "Read the Blood ending, score dimensions, resources, and the exact causal command history. Replay is deterministic.",
      help: "Step through the command replay, export a bounded save, or import a save validated by Blood. Restart actions require confirmation.",
      ambient: "debrief",
    });
    this.starLayers = addSpaceBackground(this, { near: false, far: true });
    this.timeline = this.add.graphics().setDepth(10);
    this.timelineMarker = this.add.circle(0, 0, 8, NOIR.red).setDepth(12).setVisible(false);
    this.timelineLabels = [];
    this.history = this.controller.history();
    this.timelineIndex = Math.max(0, this.history.length - 1);
    this.replayAdapter = null;
    this.replayIndex = this.history.length;
    addFilmTreatment(this, { grain: 0.035 });
    this.render();
  }

  drawTimeline() {
    const g = this.timeline;
    g.clear();
    for (const label of this.timelineLabels) label.destroy();
    this.timelineLabels = [];
    const width = this.scale.width;
    const height = this.scale.height;
    const left = width * 0.10;
    const top = height * 0.16;
    const bottom = height * 0.82;
    const count = Math.max(1, this.history.length);
    const visible = 14;
    const start = Math.max(0, Math.min(this.timelineIndex - Math.floor(visible / 2), count - visible));
    const end = Math.min(count, start + visible);
    g.lineStyle(2, NOIR.rule, 0.9);
    g.lineBetween(left, top, left, bottom);
    const rows = Math.max(1, end - start - 1);
    for (let index = start; index < end; index += 1) {
      const y = top + ((index - start) / rows) * (bottom - top);
      const record = this.history[index];
      const current = index === this.timelineIndex;
      g.fillStyle(current ? NOIR.red : NOIR.paper, current ? 1 : 0.75);
      g.fillCircle(left, y, current ? 7 : 4);
      const label = this.add.text(left + 22, y - 8, `${String(record.sequence).padStart(2, "0")} · ${record.actionId.replaceAll(".", " / ")}`, {
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: current ? "12px" : "10px",
        color: current ? "#ff7567" : "#aaa59a",
      }).setDepth(11);
      this.timelineLabels.push(label);
      if (current) {
        this.timelineMarker.setVisible(true);
        if (this.controller.reduceMotion) this.timelineMarker.setPosition(left, y);
        else this.tweens.add({ targets: this.timelineMarker, x: left, y, duration: this.duration(280), ease: EASE });
      }
    }
    this.add.text(left, top - 34, `CAUSAL TIMELINE · ${this.timelineIndex + 1} / ${count}`, {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "12px", color: "#f0eadc", letterSpacing: 2,
    }).setDepth(11);
    this.timelineLabels.push(this.children.list.at(-1));
  }

  setTimelineIndex(index) {
    this.timelineIndex = Math.max(0, Math.min(this.history.length - 1, index));
    this.drawTimeline();
    this.render();
  }

  setReplayIndex(index) {
    const commands = this.controller.adapter.commandPairs;
    this.replayIndex = Math.max(0, Math.min(commands.length, index));
    const prefix = commands.slice(0, this.replayIndex).map((pair) => [...pair]);
    this.replayAdapter = new BloodV3Adapter(this.controller.exports, { seed: this.controller.seed, commands: prefix });
    this.timelineIndex = Math.max(0, this.replayIndex - 1);
    this.drawTimeline();
    this.render();
  }

  exportFile() {
    const text = this.controller.exportText();
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `lunar-passage-${this.controller.seedDecimal}-r${this.controller.revision}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.ui.announce("Bounded mission save exported.");
  }

  async importFile(file) {
    if (!file) return;
    if (file.size > 32 * 1024) {
      this.ui.announce("Import rejected: save exceeds 32 KiB.", true);
      return;
    }
    const text = await file.text();
    const textarea = document.querySelector("#save-import-text");
    if (textarea) textarea.value = text;
    this.importText(text);
  }

  importText(text) {
    const status = document.querySelector("#import-status");
    try {
      const candidate = this.controller.validateImportText(text);
      const confirmedState = candidate.state;
      this.controller.importText(text, { apply: true });
      if (status) {
        status.textContent = `Import accepted and applied · revision ${confirmedState.revision} · digest ${confirmedState.stateDigest}`;
        status.dataset.error = "false";
      }
      this.ui.announce("Save validated by Blood and applied.");
      this.go(this.controller.sceneForState);
    } catch (error) {
      if (status) {
        status.textContent = `Import rejected · ${error.message} · current mission unchanged`;
        status.dataset.error = "true";
      }
      this.ui.announce(`Import rejected. ${error.message}`, true);
    }
  }

  async restart(mode) {
    const same = mode === "same";
    const confirmed = await this.ui.confirm({
      title: same ? "Restart with the same seed?" : "Start a new random seed?",
      body: "The current command log will be cleared after confirmation. Export it first if you need this mission record.",
      confirmLabel: same ? "Restart same seed" : "Start new seed",
      danger: true,
    });
    if (!confirmed) return;
    if (same) this.controller.restartSameSeed(); else this.controller.newSeed();
    this.go("BriefingScene");
  }

  render() {
    const state = this.controller.state;
    const history = this.history;
    const record = history[this.timelineIndex] ?? null;
    const replay = this.replayAdapter?.state ?? null;
    const content = this.ui.clearContent();
    const endingLabel = ENDING_LABELS[state.ending] ?? state.ending;
    const causeLabel = CAUSE_LABELS[state.debriefCause] ?? state.debriefCause ?? "No cause recorded";
    content.innerHTML = `
      <section class="ending-panel" data-ending="${state.ending}">
        <p class="eyebrow">BLOOD ENDING · ${state.endingCode}</p>
        <h2>${endingLabel}</h2>
        <p><strong>${causeLabel}</strong> · seed ${this.controller.seedDecimal} · revision ${state.revision} · digest ${state.stateDigest}</p>
      </section>
      <section class="score-grid" aria-label="Blood score dimensions">
        ${SCORE_LABELS.map(([key, label]) => `<div class="score-row"><span>${label}</span><progress max="10000" value="${state.scores[key]}">${formatBp(state.scores[key])}</progress><strong>${formatBp(state.scores[key])}</strong></div>`).join("")}
      </section>
      <section class="debrief-resources">
        <h3>Final Blood resources</h3>
        <dl class="forecast-grid">
          <div><dt>Reserve gas</dt><dd>${formatInteger(state.resources.reserveGasG)} g</dd></div>
          <div><dt>Propellant</dt><dd>${formatInteger(state.resources.propellantG)} g</dd></div>
          <div><dt>Electrical</dt><dd>${formatInteger(state.resources.energyWh)} Wh</dd></div>
          <div><dt>Hardware</dt><dd>${formatBp(state.resources.hardwareBp)}</dd></div>
          <div><dt>Crew</dt><dd>${formatBp(state.resources.crewBp)}</dd></div>
          <div><dt>Science</dt><dd>${formatInteger(state.resources.sciencePoints)} points</dd></div>
          <div><dt>Schedule</dt><dd>${state.resources.scheduleDays} days</dd></div>
          <div><dt>Funding</dt><dd>${formatInteger(state.resources.fundingCredits)} credits</dd></div>
        </dl>
      </section>
      <section class="replay-panel" aria-labelledby="replay-heading">
        <p class="eyebrow">DETERMINISTIC REPLAY · BLOOD PREFIX</p>
        <h3 id="replay-heading">Command ${this.replayIndex} / ${history.length}</h3>
        <p>${replay ? `Replay state: ${replay.phase} · revision ${replay.revision} · digest ${replay.stateDigest}` : "Select a replay step to reconstruct a prefix through Blood."}</p>
        <p>${record ? `Timeline record ${record.sequence}: ${record.actionId} · ${outcomeCopy(record.outcomeCode)} · gas ${formatInteger(record.gasAfter)} g · propellant ${formatInteger(record.propellantAfter)} g · digest ${record.digestLow.toString(16).padStart(8, "0")}` : "No commands recorded."}</p>
      </section>
      <div class="table-scroll debrief-history"><table>
        <caption>lp_v3_history · ${history.length} records · gas and propellant are Blood post-action values</caption>
        <thead><tr><th scope="col">Seq</th><th scope="col">Phase</th><th scope="col">Action</th><th scope="col">Event</th><th scope="col">Outcome</th><th scope="col">Gas</th><th scope="col">Propellant</th><th scope="col">Digest low</th></tr></thead>
        <tbody>${history.map((item) => `<tr data-current="${item.sequence === record?.sequence}"><td>${item.sequence}</td><td>${item.phaseBefore}</td><td><code>${item.actionCode} ${item.actionId}</code></td><td>${item.eventCode}</td><td>${item.outcomeCode}</td><td>${formatInteger(item.gasAfter)}</td><td>${formatInteger(item.propellantAfter)}</td><td><code>${item.digestLow.toString(16).padStart(8, "0")}</code></td></tr>`).join("")}</tbody>
      </table></div>
      <section class="save-panel" aria-labelledby="save-heading">
        <h3 id="save-heading">Bounded save · seed + commands + settings</h3>
        <p>Export is limited to 32 KiB and 160 commands. Import is replayed through Blood before the current mission can change.</p>
        <div class="save-actions">
          <button type="button" class="mission-button" id="export-save">Download save</button>
          <label class="file-label">Import save file<input id="import-save-file" type="file" accept="application/json,.json"></label>
        </div>
        <label for="save-import-text">Save JSON</label>
        <textarea id="save-import-text" rows="5" spellcheck="false"></textarea>
        <button type="button" class="mission-button" id="import-save-text">Validate and import save</button>
        <p id="import-status" role="status" aria-live="polite"></p>
      </section>`;
    document.querySelector("#export-save")?.addEventListener("click", () => this.exportFile());
    document.querySelector("#import-save-file")?.addEventListener("change", (event) => this.importFile(event.target.files?.[0]));
    document.querySelector("#import-save-text")?.addEventListener("click", () => {
      const text = document.querySelector("#save-import-text")?.value ?? "";
      this.importText(text);
    });
    this.ui.setActions([
      { id: "timeline-prev", label: "Previous history record", disabled: this.timelineIndex === 0, onSelect: () => this.setTimelineIndex(this.timelineIndex - 1) },
      { id: "timeline-next", label: "Next history record", disabled: this.timelineIndex >= history.length - 1, onSelect: () => this.setTimelineIndex(this.timelineIndex + 1) },
      { id: "replay-first", label: "Replay from start", primary: true, onSelect: () => this.setReplayIndex(0) },
      { id: "replay-prev", label: "Previous replay action", disabled: this.replayIndex === 0, onSelect: () => this.setReplayIndex(this.replayIndex - 1) },
      { id: "replay-next", label: "Next replay action", disabled: this.replayIndex >= history.length, onSelect: () => this.setReplayIndex(this.replayIndex + 1) },
      { id: "restart-same", label: "Restart same seed", onSelect: () => this.restart("same") },
      { id: "new-seed", label: "New random seed", onSelect: () => this.restart("new") },
    ]);
    this.drawTimeline();
  }
}

export { NOIR as DEBRIEF_NOIR };