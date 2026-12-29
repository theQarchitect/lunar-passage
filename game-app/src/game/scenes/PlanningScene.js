import { BaseScene } from "./BaseScene.js";
import { addFilmTreatment, addSpaceBackground, drawSpacecraft, NOIR, updateParallax } from "../art.js";
import { formatBp, formatInteger } from "../content.js";

const STEPS = Object.freeze([
  {
    id: "profile", title: "Mission profile", eyebrow: "STEP 1 / 4 · COMMAND PRIORITIES",
    options: [
      ["planning.profile.margin_first", "Margin first", "Larger reserve gas, propellant, and electrical margins. The conservative manifest."],
      ["planning.profile.science_forward", "Science forward", "Leaner margins and additional science return. More of the mission rides on execution."],
    ],
  },
  {
    id: "pressure", title: "Pressure evidence", eyebrow: "STEP 2 / 4 · SEAL EVIDENCE",
    options: [
      ["planning.pressure.repeat_cycle_test", "Repeat cycle test", "Spend schedule and funding to repeat the pressure cycle before flight."],
      ["planning.pressure.accept_operating_limit", "Accept operating limit", "Keep more schedule and funding while accepting the measured seal boundary."],
    ],
  },
  {
    id: "cargo", title: "Cargo", eyebrow: "STEP 3 / 4 · MASS AND CAPABILITY",
    options: [
      ["planning.cargo.seal_kit", "Seal kit", "Carry the inspection and cleaning kit for the pressure boundary."],
      ["planning.cargo.volatiles_instrument", "Volatiles instrument", "Carry the instrument required to work the Volatiles Outcrop."],
    ],
  },
  {
    id: "return", title: "Return policy", eyebrow: "STEP 4 / 4 · PROTECTED MARGINS",
    options: [
      ["planning.return_policy.protected", "Protected return", "Hold larger reserves for departure, rendezvous, and entry."],
      ["planning.return_policy.extended", "Extended operations", "Permit more surface work with a leaner return gate."],
    ],
  },
]);

export class PlanningScene extends BaseScene {
  constructor() { super("PlanningScene"); }

  create() {
    this.baseCreate({
      title: "Mission planning",
      kicker: "QOMPUTEAI FLIGHTCORE · MANIFEST DOSSIER",
      objective: "Select profile, pressure evidence, cargo, and return policy. Every selection is a Blood action.",
      help: "Choose one option per step. Back and Next only change the wizard view; selections and commit are Blood commands. Forecast values come from a Blood preview.",
      ambient: "planning",
    });
    this.starLayers = addSpaceBackground(this, { near: false, far: true });
    const width = this.scale.width;
    const height = this.scale.height;
    this.assembly = drawSpacecraft(this, width * 0.72, height * 0.34, Math.max(1.1, Math.min(1.9, width / 850)), { red: true });
    this.assembly.setDepth(8);
    this.assemblyExtras = this.add.graphics().setDepth(9);
    this.assemblyLabel = this.add.text(width * 0.72, height * 0.52, "MANIFEST ASSEMBLY", {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "12px", color: "#aaa59a", letterSpacing: 3,
    }).setOrigin(0.5).setDepth(9);
    addFilmTreatment(this, { grain: 0.028 });
    // Rebuild the wizard position from the Blood command history so a resumed
    // planning session opens on the first step without an explicit selection.
    const selectedSteps = new Set(this.controller.history()
      .map((record) => record.actionCode)
      .filter((code) => code >= 1 && code <= 8)
      .map((code) => Math.floor((code - 1) / 2)));
    let resumedStep = 0;
    while (resumedStep < 3 && selectedSteps.has(resumedStep)) resumedStep += 1;
    this.wizardStep = resumedStep;
    this.unsubscribers.push(this.controller.on("blood:accepted", (result) => {
      if (result.action.code >= 1 && result.action.code <= 8) {
        if (this.wizardStep < 3) this.wizardStep += 1;
        this.render();
      }
    }));
    this.events.on("update", (_time, delta) => updateParallax(this.starLayers, delta, [0.002]));
    this.render();
  }

  render() {
    const state = this.controller.state;
    if (state.phaseCode !== 1) {
      this.go("LaunchScene");
      return;
    }
    const step = STEPS[this.wizardStep];
    this.setObjective(`Step ${this.wizardStep + 1} of 4: ${step.title}. The current selection is authoritative Blood state.`);
    const forecast = this.controller.preview("planning.commit");
    const forecastResources = forecast.accepted ? forecast.state.resources : null;
    const content = this.ui.clearContent();
    content.innerHTML = `
      <div class="wizard-progress" aria-label="Planning steps">
        ${STEPS.map((item, index) => `<span class="wizard-step" data-active="${index === this.wizardStep}" data-complete="${index < this.wizardStep}"><b>${index + 1}</b>${item.title}</span>`).join("")}
      </div>
      <p class="eyebrow">${step.eyebrow}</p>
      <div class="selection-grid">
        ${step.options.map(([id, label, description]) => {
          const action = this.controller.adapter.resolveAction(id);
          const selected = this.isSelected(id);
          return `<article class="selection-card" data-selected="${selected}">
            <span class="selection-state">${selected ? "BLOOD ACCEPTED" : "AVAILABLE"}</span>
            <h3>${label}</h3><p>${description}</p>
            <span class="action-code">ACTION ${action.code} · ${id}</span>
          </article>`;
        }).join("")}
      </div>
      <section class="forecast-panel" aria-labelledby="forecast-heading">
        <div><p class="eyebrow">BLOOD PREVIEW · NOT YET ACTIVE</p><h3 id="forecast-heading">Commit forecast</h3></div>
        ${forecastResources ? `<dl class="forecast-grid">
          <div><dt>Reserve gas</dt><dd>${formatInteger(forecastResources.reserveGasG)} g</dd></div>
          <div><dt>Propellant</dt><dd>${formatInteger(forecastResources.propellantG)} g</dd></div>
          <div><dt>Electrical</dt><dd>${formatInteger(forecastResources.energyWh)} Wh</dd></div>
          <div><dt>Science</dt><dd>${formatInteger(forecastResources.sciencePoints)} points</dd></div>
          <div><dt>Hardware</dt><dd>${formatBp(forecastResources.hardwareBp)}</dd></div>
          <div><dt>Crew</dt><dd>${formatBp(forecastResources.crewBp)}</dd></div>
        </dl>` : `<p>Blood cannot preview a commit from this state.</p>`}
        <p class="field-hint">Forecast only. The five active margins remain pending until the commit action is accepted.</p>
      </section>`;
    this.drawAssembly();
    const actions = step.options.map(([id, label]) => {
      const action = this.actionButton(id, { label: `Select ${label.toLowerCase()}`, primary: this.isSelected(id) });
      action.onSelect = () => {
        const result = this.act(id);
        if (result.accepted) this.acceptedFeedback(result);
        this.render();
      };
      return action;
    });
    actions.push(
      { id: "wizard-back", label: "Back", disabled: this.wizardStep === 0, onSelect: () => { this.wizardStep -= 1; this.render(); } },
      { id: "wizard-next", label: "Next", disabled: this.wizardStep === 3, onSelect: () => { this.wizardStep += 1; this.render(); } },
      {
        id: "planning.commit", bloodAction: "planning.commit", bloodParameter: 0,
        label: "Blood commit · launch manifest", primary: true, disabled: !this.legal("planning.commit"),
        onSelect: () => {
          const result = this.act("planning.commit");
          if (result.accepted) {
            this.acceptedFeedback(result, "Margins are now active.");
            this.go("LaunchScene");
          }
        },
      },
    );
    this.ui.setActions(actions);
  }

  isSelected(actionId) {
    const state = this.controller.state;
    return (actionId === "planning.profile.margin_first" && state.plan.profileCode === 1)
      || (actionId === "planning.profile.science_forward" && state.plan.profileCode === 2)
      || (actionId === "planning.pressure.repeat_cycle_test" && state.plan.pressureCode === 1)
      || (actionId === "planning.pressure.accept_operating_limit" && state.plan.pressureCode === 2)
      || (actionId === "planning.cargo.seal_kit" && state.plan.cargoCode === 1)
      || (actionId === "planning.cargo.volatiles_instrument" && state.plan.cargoCode === 2)
      || (actionId === "planning.return_policy.protected" && state.plan.returnPolicyCode === 1)
      || (actionId === "planning.return_policy.extended" && state.plan.returnPolicyCode === 2);
  }

  drawAssembly() {
    const g = this.assemblyExtras;
    g.clear();
    const state = this.controller.state;
    const x = this.assembly.x;
    const y = this.assembly.y;
    const scale = this.assembly.scaleX;
    g.lineStyle(2, NOIR.paper, 0.8);
    if (state.plan.cargoCode === 2) {
      g.fillStyle(NOIR.raised, 1);
      g.fillRect(x - 45 * scale, y + 22 * scale, 28 * scale, 20 * scale);
      g.strokeRect(x - 45 * scale, y + 22 * scale, 28 * scale, 20 * scale);
      g.lineBetween(x - 31 * scale, y + 22 * scale, x - 31 * scale, y + 9 * scale);
    } else {
      g.fillStyle(NOIR.raised, 1);
      g.fillCircle(x - 34 * scale, y + 28 * scale, 13 * scale);
      g.strokeCircle(x - 34 * scale, y + 28 * scale, 13 * scale);
    }
    if (state.plan.profileCode === 1) {
      g.fillStyle(NOIR.paper, 0.7);
      g.fillRect(x + 22 * scale, y + 20 * scale, 20 * scale, 7 * scale);
      g.fillRect(x + 22 * scale, y + 31 * scale, 20 * scale, 7 * scale);
    } else {
      g.lineStyle(1, NOIR.red, 1);
      g.strokeCircle(x + 33 * scale, y + 28 * scale, 12 * scale);
      g.lineBetween(x + 21 * scale, y + 28 * scale, x + 45 * scale, y + 28 * scale);
    }
    this.assemblyLabel.setText(`PROFILE ${state.plan.profileCode || "—"} · PRESSURE ${state.plan.pressureCode || "—"} · CARGO ${state.plan.cargoCode || "—"} · RETURN ${state.plan.returnPolicyCode || "—"}`);
  }
}

export { STEPS as PLANNING_STEPS };