import { BaseScene } from "./BaseScene.js";
import { addFilmTreatment, addSpaceBackground, EASE, updateParallax } from "../art.js";

export class BriefingScene extends BaseScene {
  constructor() { super("BriefingScene"); }

  create() {
    this.baseCreate({
      title: "The crew before the corridor",
      kicker: "MISSION DOSSIER · CREW AND OBJECTIVE",
      objective: "Understand the crew, the mission bargain, and the return-first objective before building the manifest.",
      help: "Read the dossier, then begin planning. No Blood resources are committed during the briefing.",
      ambient: "briefing",
    });
    const width = this.scale.width;
    const height = this.scale.height;
    this.starLayers = addSpaceBackground(this, { near: false, far: true });
    const dossier = this.add.graphics();
    dossier.fillStyle(0x0d0f12, 0.96);
    dossier.fillRect(width * 0.07, height * 0.12, width * 0.86, height * 0.68);
    dossier.lineStyle(1, 0x66625a, 0.8);
    dossier.strokeRect(width * 0.07, height * 0.12, width * 0.86, height * 0.68);
    dossier.lineStyle(2, 0xd9483b, 1);
    dossier.lineBetween(width * 0.07, height * 0.18, width * 0.35, height * 0.18);
    const crew = [
      { x: 0.25, name: "MARA VOSS", role: "Commander" },
      { x: 0.50, name: "ELI RENN", role: "Flight engineer" },
      { x: 0.75, name: "SABLE OKAFOR", role: "Science officer" },
    ];
    for (const [index, member] of crew.entries()) {
      const x = width * member.x;
      const y = height * 0.34;
      this.add.circle(x, y, 38, 0x07080a).setStrokeStyle(2, 0xf0eadc, 0.8);
      this.add.circle(x, y - 9, 14, 0x141619).setStrokeStyle(1, 0xaaa59a, 0.8);
      this.add.rectangle(x, y + 28, 46, 24, 0x141619).setStrokeStyle(1, 0xaaa59a, 0.8);
      this.add.text(x, y + 65, member.name, {
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "13px", color: "#f0eadc",
      }).setOrigin(0.5);
      this.add.text(x, y + 84, member.role, {
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "11px", color: "#aaa59a",
      }).setOrigin(0.5);
      if (!this.controller.reduceMotion) {
        const portrait = this.add.rectangle(x, y, 96, 120, 0xf0eadc, 0).setStrokeStyle(1, 0xd9483b, 0);
        this.tweens.add({ targets: portrait, alpha: 0.18, duration: this.duration(350), delay: this.duration(index * 180), yoyo: true, ease: EASE });
      }
    }
    const routeStart = { x: width * 0.19, y: height * 0.67 };
    const routeEnd = { x: width * 0.81, y: height * 0.67 };
    const route = this.add.graphics();
    route.lineStyle(1, 0x66625a, 1);
    route.beginPath();
    route.moveTo(routeStart.x, routeStart.y);
    route.lineTo(routeEnd.x, routeEnd.y);
    route.strokePath();
    const marker = this.add.circle(routeStart.x, routeStart.y, 6, 0xd9483b);
    if (!this.controller.reduceMotion) this.tweens.add({ targets: marker, x: routeEnd.x, duration: this.duration(2600), ease: EASE });
    addFilmTreatment(this, { grain: 0.03 });
    const content = this.ui.clearContent();
    content.innerHTML = `
      <div class="briefing-grid">
        <article><h3>Mara Voss · Commander</h3><p>Protects the return corridor and treats an abort as a decision, not a disgrace.</p></article>
        <article><h3>Eli Renn · Flight engineer</h3><p>Owns the pressure boundary, consumables, and every mechanical consequence.</p></article>
        <article><h3>Sable Okafor · Science officer</h3><p>Defends the sample, relay, and volatile objectives without hiding their costs.</p></article>
      </div>
      <div class="mission-order">
        <p class="eyebrow">SCENE OBJECTIVE</p>
        <p>Build a four-part manifest, then carry the crew through transit, landing, surface work, and recovery. Blood decides every cost and outcome.</p>
      </div>`;
    this.ui.setActions([
      { id: "begin-planning", label: "Begin planning", primary: true, onSelect: () => this.go("PlanningScene") },
    ]);
    this.events.on("update", (_time, delta) => updateParallax(this.starLayers, delta, [0.002]));
  }
}