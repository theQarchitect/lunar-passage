import Phaser from "phaser";
import { BaseScene } from "./BaseScene.js";
import { addFilmTreatment, addSpaceBackground, animateAstronaut, createAstronaut, drawLander, EASE, ensureNoirTextures, NOIR, RED_CSS } from "../art.js";
import { EVA_BLOCKED, EVA_HEIGHT, EVA_LANDMARKS, EVA_WIDTH, findRoute, formatInteger, INPUT_HELP } from "../content.js";
import { TimingMinigame } from "../ui/SkillMinigames.js";
import { BloodV3Adapter } from "../../runtime/BloodV3Adapter.js";

const DIRECTIONS = Object.freeze([
  ["north", "surface.eva.move_north", "North", "↑", 0, -1],
  ["west", "surface.eva.move_west", "West", "←", -1, 0],
  ["east", "surface.eva.move_east", "East", "→", 1, 0],
  ["south", "surface.eva.move_south", "South", "↓", 0, 1],
]);

export class EvaScene extends BaseScene {
  constructor() { super("EvaScene"); }

  create() {
    const controller = this.registry.get("controller");
    if (controller.state.phaseCode !== 6) {
      this.scene.start(controller.sceneForState);
      return;
    }
    this.baseCreate({
      title: "Surface EVA",
      kicker: "QOMPUTEAI SURFACENAV · AUTHORITATIVE 9 × 7 GRID",
      objective: "Leave the lander, complete surface objectives with procedures, and return before Blood rejects the reserve margin.",
      help: INPUT_HELP.eva,
      ambient: "eva",
    });
    ensureNoirTextures(this);
    const width = this.scale.width;
    const height = this.scale.height;
    this.starLayers = addSpaceBackground(this, { near: false, far: true });
    this.cell = Math.max(54, Math.min(86, width / 12, height / 8));
    this.gridWidth = this.cell * EVA_WIDTH;
    this.gridHeight = this.cell * EVA_HEIGHT;
    this.originX = (width - this.gridWidth) / 2;
    this.originY = (height - this.gridHeight) / 2 + 12;
    this.terrain = this.add.graphics().setDepth(1);
    this.routeGraphics = this.add.graphics().setDepth(4);
    this.objectiveGraphics = this.add.graphics().setDepth(5);
    this.landmarkLabels = [];
    this.footprintGraphics = this.add.graphics().setDepth(6);
    this.drawTerrain();
    this.drawLandmarks();
    this.lander = drawLander(this, this.cellCenter(1, 5).x, this.cellCenter(1, 5).y - 10, 0.58).setDepth(9);
    this.astronaut = createAstronaut(this, this.cellCenter(1, 5).x, this.cellCenter(1, 5).y, 0.62).setDepth(12);
    this.astronautCell = { x: this.controller.state.eva.x, y: this.controller.state.eva.y };
    this.rover = this.createRover(this.cellCenter(1, 5).x - 28, this.cellCenter(1, 5).y + 22).setDepth(11);
    this.isMoving = false;
    this.walkBusy = false;
    this.procedure = null;
    this.procedureAction = null;
    this.returnForecastCache = new Map();
    this.forecastRowsCache = new Map();
    this.cameras.main.setBounds(this.originX - 120, this.originY - 100, this.gridWidth + 240, this.gridHeight + 200);
    this.cameras.main.setZoom(Math.max(1, Math.min(1.12, width / 1100)));
    this.cameras.main.startFollow(this.astronaut, true, 0.08, 0.08);
    addFilmTreatment(this, { grain: 0.04 });
    this.unsubscribers.push(this.controller.on("blood:accepted", (result) => {
      this.acceptedFeedback(result);
      if (result.action.code >= 37 && result.action.code <= 40) {
        const from = this.astronautCell;
        const to = { x: result.state.eva.x, y: result.state.eva.y };
        this.cancelProcedure();
        this.walkTo(from, to);
      } else if (result.action.code === 36) {
        this.astronautCell = { x: result.state.eva.x, y: result.state.eva.y };
        this.cancelProcedure();
      } else if ([41, 42, 43].includes(result.action.code)) {
        this.cancelProcedure();
        this.drawLandmarks();
      }
      this.render();
    }));
    for (const [direction, actionId] of DIRECTIONS) {
      const arrow = { north: "arrowup", south: "arrowdown", west: "arrowleft", east: "arrowright" }[direction];
      const wasd = { north: "w", south: "s", west: "a", east: "d" }[direction];
      this.bindDomKey(arrow, () => this.move(actionId));
      this.bindDomKey(wasd, () => this.move(actionId));
    }
    this.events.on("update", (_time, delta) => {
      if (this.isMoving && !this.controller.reduceMotion) animateAstronaut(this.astronaut, delta * 0.012);
      if (!this.controller.reduceMotion) this.starLayers.forEach((layer) => { layer.tilePositionX += delta * 0.001; });
    });
    this.events.once("shutdown", () => this.cleanupTransient());
    this.render();
  }

  cellCenter(x, y) {
    return { x: this.originX + (x + 0.5) * this.cell, y: this.originY + (y + 0.5) * this.cell };
  }

  drawTerrain() {
    const g = this.terrain;
    g.clear();
    g.fillStyle(NOIR.black, 0.62);
    g.fillRect(this.originX - 12, this.originY - 12, this.gridWidth + 24, this.gridHeight + 24);
    for (let y = 0; y < EVA_HEIGHT; y += 1) {
      for (let x = 0; x < EVA_WIDTH; x += 1) {
        const px = this.originX + x * this.cell;
        const py = this.originY + y * this.cell;
        const blocked = EVA_BLOCKED.has(`${x},${y}`);
        g.fillStyle(blocked ? NOIR.black : ((x + y) % 2 ? NOIR.dossier : NOIR.raised), 1);
        g.fillRect(px + 1, py + 1, this.cell - 2, this.cell - 2);
        g.lineStyle(1, NOIR.rule, blocked ? 0.28 : 0.55);
        g.strokeRect(px + 1, py + 1, this.cell - 2, this.cell - 2);
        if (blocked) {
          g.lineStyle(2, NOIR.rule, 0.8);
          g.lineBetween(px + 12, py + 12, px + this.cell - 12, py + this.cell - 12);
          g.lineBetween(px + this.cell - 12, py + 12, px + 12, py + this.cell - 12);
        } else {
          g.fillStyle(NOIR.dim, 0.28);
          for (let dot = 0; dot < 7; dot += 1) {
            const dx = ((x * 31 + y * 17 + dot * 13) % Math.max(8, Math.floor(this.cell - 12))) + 6;
            const dy = ((x * 11 + y * 29 + dot * 19) % Math.max(8, Math.floor(this.cell - 12))) + 6;
            g.fillCircle(px + dx, py + dy, 1);
          }
        }
      }
    }
    this.add.text(this.originX, this.originY - 28, "N ↑  ·  9 × 7 SURFACE GRID  ·  EACH STEP IS A BLOOD ACTION", {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "11px", color: "#aaa59a",
    }).setDepth(3);
  }

  drawLandmarks() {
    const g = this.objectiveGraphics;
    g.clear();
    for (const label of this.landmarkLabels ?? []) label.destroy();
    this.landmarkLabels = [];
    const state = this.controller.state;
    for (const landmark of EVA_LANDMARKS) {
      const { x, y } = this.cellCenter(landmark.x, landmark.y);
      if (landmark.id === "lander") continue;
      const complete = landmark.bit && (state.eva.objectives & landmark.bit) !== 0;
      g.lineStyle(2, complete ? NOIR.dim : NOIR.paper, complete ? 0.4 : 0.9);
      g.strokeCircle(x, y, this.cell * 0.28);
      g.lineStyle(1, complete ? NOIR.rule : NOIR.red, 0.8);
      g.strokeCircle(x, y, this.cell * 0.37);
      g.fillStyle(complete ? NOIR.rule : NOIR.paper, 0.8);
      if (landmark.id === "sample") g.fillTriangle(x, y - 10, x - 9, y + 8, x + 9, y + 8);
      else if (landmark.id === "relay") { g.fillRect(x - 2, y - 12, 4, 24); g.strokeCircle(x, y - 13, 8); }
      else if (landmark.id === "volatiles") g.fillCircle(x, y, 8);
      else g.strokeRect(x - 8, y - 8, 16, 16);
      const label = this.add.text(x, y + this.cell * 0.38, landmark.name.toUpperCase(), {
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "9px", color: complete ? "#aaa59a" : "#f0eadc",
      }).setOrigin(0.5).setDepth(7);
      this.landmarkLabels.push(label);
    }
  }

  createRover(x, y) {
    const rover = this.add.container(x, y);
    const body = this.add.graphics();
    body.fillStyle(NOIR.dossier, 1);
    body.lineStyle(1, NOIR.paper, 0.85);
    body.fillRect(-18, -8, 36, 15);
    body.strokeRect(-18, -8, 36, 15);
    body.lineBetween(-13, -8, -6, -18);
    body.lineBetween(12, -8, 6, -18);
    body.strokeCircle(-12, 11, 6);
    body.strokeCircle(12, 11, 6);
    rover.add(body);
    return rover;
  }

  drawRoute() {
    const g = this.routeGraphics;
    g.clear();
    const state = this.controller.state;
    const route = findRoute({ x: state.eva.x, y: state.eva.y }, { x: 1, y: 5 });
    if (!route.length) return;
    g.lineStyle(2, NOIR.red, 0.65);
    let from = this.cellCenter(state.eva.x, state.eva.y);
    for (const step of route) {
      const to = this.cellCenter(step.x, step.y);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const length = Math.hypot(dx, dy);
      const segments = Math.max(1, Math.floor(length / 10));
      for (let index = 0; index < segments; index += 2) {
        g.lineBetween(
          from.x + (dx * index) / segments,
          from.y + (dy * index) / segments,
          from.x + (dx * Math.min(index + 1, segments)) / segments,
          from.y + (dy * Math.min(index + 1, segments)) / segments,
        );
      }
      from = to;
    }
  }

  walkTo(from, to) {
    this.isMoving = true;
    this.walkBusy = true;
    this.controller.beginBusy();
    const fromPoint = this.cellCenter(from.x, from.y);
    const toPoint = this.cellCenter(to.x, to.y);
    this.footprintGraphics.fillStyle(NOIR.dim, 0.55);
    this.footprintGraphics.fillEllipse(fromPoint.x - 5, fromPoint.y + 19, 5, 10);
    this.footprintGraphics.fillEllipse(fromPoint.x + 6, fromPoint.y + 20, 5, 10);
    const duration = this.duration(520);
    const finish = () => {
      if (!this.walkBusy) return;
      this.walkBusy = false;
      this.astronaut.setPosition(toPoint.x, toPoint.y);
      this.astronautCell = { ...to };
      this.isMoving = false;
      this.controller.endBusy();
      this.footprintGraphics.fillStyle(NOIR.dim, 0.55);
      this.footprintGraphics.fillEllipse(toPoint.x - 5, toPoint.y + 19, 5, 10);
      this.footprintGraphics.fillEllipse(toPoint.x + 6, toPoint.y + 20, 5, 10);
      this.render();
    };
    if (duration === 0) { finish(); return; }
    this.tweens.add({ targets: this.astronaut, x: toPoint.x, y: toPoint.y, duration, ease: EASE, onComplete: finish });
    this.tweens.add({
      targets: this.rover,
      x: toPoint.x - 28,
      y: toPoint.y + 22,
      duration: this.duration(720),
      ease: EASE,
    });
    this.audio.play("servo");
  }

  cancelProcedure() {
    this.procedure?.destroy();
    this.procedure = null;
    this.procedureAction = null;
  }

  cleanupTransient() {
    if (this.walkBusy) {
      this.walkBusy = false;
      this.isMoving = false;
      this.controller.endBusy();
    }
    this.cancelProcedure();
  }

  move(actionId) {
    if (this.isMoving || this.controller.state.substate !== 1) return;
    // Submit even a visually blocked direction: Blood is the authority and its
    // rejection is surfaced without advancing revision or consuming a turn.
    this.act(actionId);
  }

  startProcedure(actionId) {
    this.procedure?.destroy();
    this.procedureAction = actionId;
    this.procedure = new TimingMinigame(this, {
      x: this.scale.width * 0.50,
      y: this.scale.height * 0.60,
      width: Math.min(420, this.scale.width * 0.55),
      label: "PROCEDURE TIMING",
      onChange: (quality) => {
        const readout = document.querySelector("#procedure-quality");
        if (readout) readout.textContent = `Procedure input ${quality}/100`;
      },
    });
    this.procedure.startSweep({ from: 5, to: 96, duration: 1700 });
    this.render();
  }

  completeProcedure() {
    if (!this.procedure || !this.procedureAction) return;
    const quality = this.procedure.quality();
    const actionId = this.procedureAction;
    const result = this.act(actionId, quality);
    if (!result.accepted) {
      this.cancelProcedure();
      this.render();
    }
  }

  returnForecast() {
    const cacheKey = this.controller.state.stateDigest;
    if (this.returnForecastCache.has(cacheKey)) return this.returnForecastCache.get(cacheKey);
    const route = findRoute({ x: this.controller.state.eva.x, y: this.controller.state.eva.y }, { x: 1, y: 5 });
    if (!route.length) {
      const result = { legal: true, steps: 0, resources: this.controller.state.resources };
      this.returnForecastCache.set(cacheKey, result);
      return result;
    }
    // Speculatively replay the entire route through Blood. The BFS helper only
    // supplies topology; every step, protected reserve check, and resulting
    // suit resource value comes from Blood.
    const simulation = new BloodV3Adapter(this.controller.exports, {
      seed: this.controller.seed,
      commands: this.controller.adapter.commandPairs,
    });
    let result = null;
    for (let index = 0; index < route.length; index += 1) {
      const step = route[index];
      const current = simulation.state.eva;
      const dx = step.x - current.x;
      const dy = step.y - current.y;
      const actionId = dx === 1 ? "surface.eva.move_east" : dx === -1 ? "surface.eva.move_west"
        : dy === 1 ? "surface.eva.move_south" : "surface.eva.move_north";
      const stepResult = simulation.dispatch(actionId, 0, simulation.revision);
      if (!stepResult.accepted) {
        result = { legal: false, step: index + 1, code: stepResult.code };
        break;
      }
    }
    result ??= { legal: true, steps: route.length, resources: simulation.state.resources };
    this.returnForecastCache.set(cacheKey, result);
    return result;
  }

  forecastRows() {
    const cacheKey = this.controller.state.stateDigest;
    if (this.forecastRowsCache.has(cacheKey)) return this.forecastRowsCache.get(cacheKey);
    const rows = DIRECTIONS.map(([direction, actionId, label, arrow]) => {
      const forecast = this.controller.preview(actionId);
      if (!forecast.accepted) return `<tr><th scope="row">${arrow} ${label}</th><td colspan="4">Blood rejects this step from the current cell.</td></tr>`;
      const resources = forecast.state.resources;
      return `<tr><th scope="row">${arrow} ${label}</th><td>${formatInteger(resources.suitOxygenG)} g</td><td>${formatInteger(resources.suitEnergyWh)} Wh</td><td>${formatInteger(resources.dustPpm)} ppm</td><td>Blood reserve check passed</td></tr>`;
    }).join("");
    this.forecastRowsCache.set(cacheKey, rows);
    return rows;
  }

  render() {
    const state = this.controller.state;
    if (state.phaseCode === 7) { this.go("AirlockScene"); return; }
    if (state.phaseCode === 8 || state.phaseCode === 9) { this.go("ReturnScene"); return; }
    if (state.phaseCode !== 6) return;
    this.drawRoute();
    this.drawLandmarks();
    const atLander = state.eva.x === 1 && state.eva.y === 5;
    const landmark = EVA_LANDMARKS.find((item) => item.x === state.eva.x && item.y === state.eva.y && item.id !== "lander");
    const returnForecast = state.substate === 1 ? this.returnForecast() : null;
    const objectiveBits = [
      [1, "Ridge sample"], [2, "Relay deployed"], [4, "Volatiles sealed"], [8, "Returned to lander"],
      [16, "Airlock resolved"], [32, "Crew inside"], [64, "Landing complete"],
    ];
    const completed = objectiveBits.filter(([bit]) => (state.eva.objectives & bit) !== 0).map(([, label]) => label);
    const procedureAction = landmark?.action;
    const content = this.ui.clearContent();
    content.innerHTML = `
      <div class="telemetry-strip">
        <div><span>Grid position</span><strong>(${state.eva.x}, ${state.eva.y})</strong></div>
        <div><span>EVA turns</span><strong>${state.eva.turns}</strong></div>
        <div><span>Suit oxygen</span><strong>${formatInteger(state.resources.suitOxygenG)} g</strong></div>
        <div><span>Suit energy</span><strong>${formatInteger(state.resources.suitEnergyWh)} Wh</strong></div>
        <div><span>Dust</span><strong>${formatInteger(state.resources.dustPpm)} ppm</strong></div>
        <div><span>Surface objectives</span><strong>${state.surfaceObjectivesCompleted}</strong></div>
      </div>
      <section class="eva-objective">
        <p class="eyebrow">${state.substate === 0 ? "PRE-EVA" : state.substate === 1 ? "OUTSIDE" : state.substate === 2 ? "AT LANDER" : "CREW INSIDE"}</p>
        <h3>${landmark ? landmark.name : atLander ? "Lander / return point" : "Traverse the surface grid"}</h3>
        <p>Completed: ${completed.length ? completed.join(" · ") : "landing only"}. The dashed line shows a map route home; Blood checks protected return reserve on every step.</p>
        ${returnForecast ? `<p class="return-forecast"><strong>Blood return-route forecast:</strong> ${returnForecast.legal
          ? `${returnForecast.steps} steps · O₂ after ${formatInteger(returnForecast.resources.suitOxygenG)} g · energy after ${formatInteger(returnForecast.resources.suitEnergyWh)} Wh · dust after ${formatInteger(returnForecast.resources.dustPpm)} ppm`
          : `route step ${returnForecast.step} is rejected (${returnForecast.code}); choose another route before returning`}</p>` : ""}
      </section>
      ${state.substate === 1 ? `<div class="table-scroll"><table class="forecast-table">
        <caption>Blood forecasts · each row is a speculative replay, not a JavaScript cost calculation</caption>
        <thead><tr><th scope="col">Step</th><th scope="col">O₂ after</th><th scope="col">Energy after</th><th scope="col">Dust after</th><th scope="col">Return reserve</th></tr></thead>
        <tbody>${this.forecastRows()}</tbody>
      </table></div>` : ""}
      ${this.procedure ? `<section class="skill-panel"><p class="eyebrow">ACTIVE PROCEDURE</p><p id="procedure-quality" class="quality-readout">Procedure input ${this.procedure.quality()}/100</p><p>Lock the marker when ready. Focus provides a non-twitch path.</p></section>` : ""}`;
    const actions = [];
    if (state.substate === 0) {
      const begin = this.actionButton("surface.eva.begin", { primary: true });
      begin.onSelect = () => this.act("surface.eva.begin");
      actions.push(begin);
    } else if (state.substate === 1) {
      for (const [direction, actionId, label, arrow] of DIRECTIONS) {
        actions.push({
          id: actionId, bloodAction: actionId, bloodParameter: 0, label: `${arrow} ${label}`, disabled: this.isMoving,
          onSelect: () => this.move(actionId),
          title: "Submit to Blood; illegal terrain or insufficient protected return reserve is rejected.",
        });
      }
      if (procedureAction && this.legal(procedureAction, 0)) {
        const canDo = this.legal(procedureAction, 0);
        const label = procedureAction === "surface.eva.collect_sample" ? "Begin sample collection"
          : procedureAction === "surface.eva.deploy_relay" ? "Begin relay deployment" : "Begin volatile collection";
        actions.push({ id: `start-${procedureAction}`, label, primary: true, disabled: !canDo || this.isMoving, onSelect: () => this.startProcedure(procedureAction) });
      }
      if (this.procedure) {
        actions.push(
          { id: "procedure-step-back", label: "Procedure step −5", onSelect: () => this.procedure.nudge(-5) },
          { id: "procedure-step-forward", label: "Procedure step +5", onSelect: () => this.procedure.nudge(5) },
          { id: "focus-procedure", label: "Focus procedure timing", onSelect: () => { this.procedure.focus(); this.render(); } },
          {
            id: this.procedureAction, bloodAction: this.procedureAction, bloodParameter: 0, label: "Lock procedure and commit", primary: true,
            disabled: !this.procedureAction || !this.legal(this.procedureAction, 0) || this.isMoving,
            onSelect: () => this.completeProcedure(),
          },
        );
      }
      if (this.legal("surface.eva.clean_suit")) actions.push(this.actionButton("surface.eva.clean_suit", { label: "Clean suit" }));
      if (this.legal("surface.eva.return_to_lander")) actions.push(this.actionButton("surface.eva.return_to_lander", { label: "Complete surface return", primary: true }));
      if (atLander && this.legal("surface.eva.ingress")) actions.push(this.actionButton("surface.eva.ingress", { label: "Ingress and inspect seal" }));
    } else if (state.substate === 2) {
      actions.push(this.actionButton("surface.eva.ingress", { primary: true, label: "Ingress and inspect seal" }));
    }
    this.ui.setActions(actions);
    this.setObjective(state.substate === 0 ? "Begin the surface EVA when the crew is ready."
      : state.substate === 1 ? `Navigate from (${state.eva.x}, ${state.eva.y}), complete objectives, and return to the lander at (1, 5).`
        : state.substate === 2 ? "The crew is at the lander. Ingress to continue to ascent or the airlock event."
          : "The crew is inside. Blood is resolving the next phase.");
  }
}

export { Phaser as EvaPhaser, RED_CSS };