import Phaser from "phaser";
import { NOIR } from "../../game/art.js";
import { LOADOUTS } from "../constants.js";
import { createMenu } from "../menu.js";
import { routeByPhase } from "../route.js";
import { restartOnResize, FONT, fadeThen, noirOverlay, setActions, stippleDisc, stipplefield } from "../shellfx.js";
const GLYPH = { pathfinder: { light: -2.0, bands: 0, craters: 0 }, surveyor: { light: -0.6, bands: 0, craters: 14 }, outrider: { light: -1.3, bands: 6, craters: 0 } };
export class ArcadeLoadoutScene extends Phaser.Scene {
  constructor() { super("ArcadeLoadoutScene"); }
  preload() {
    if (!this.textures.exists("qompute-lockup")) this.load.image("qompute-lockup", "brand/qompute-lockup-400.png");
  }
  create() {
    this.controller = this.registry.get("controller");
    this.audio = this.registry.get("audio");
    this.controller.setScene?.("ArcadeLoadoutScene", { objective: "Choose a loadout with the left and right arrow keys, then press Enter." });
    window.__LP_ARCADE_SCENE__ = this;
    this.cameras.main.setBackgroundColor(NOIR.field);
    this.submitting = false;
    this.committed = false;
    this.t = 0;
    const { width: w, height: h } = this.scale;
    const compact = w < 760;
    this.field = stipplefield(this, { density: 0.9 });
    const logo = this.add.image(14, 14, "qompute-lockup").setOrigin(0).setDepth(10);
    logo.setScale((compact ? 52 : 68) / logo.width);
    this.add.text(w / 2, compact ? 86 : 96, "CHOOSE YOUR LOADOUT", { fontFamily: FONT.serif, fontSize: `${compact ? 24 : 36}px`, color: "#f0eadc" }).setOrigin(0.5).setDepth(10).setStyle({ letterSpacing: 6 });
    this.add.text(w / 2, compact ? 114 : 134, compact ? "ARROWS CHOOSE · ENTER CONFIRM · OR TAP" : "ARROW KEYS TO CHOOSE · ENTER TO CONFIRM · OR TAP A CARD", { fontFamily: FONT.mono, fontSize: "12px", color: "#aaa59a", align: "center", wordWrap: { width: w - 24 } }).setOrigin(0.5).setDepth(10);
    this.cards = [];
    const top = compact ? 140 : 170;
    const gap = 14;
    const cw = compact ? Math.min(w - 32, 560) : Math.min(380, (w - 48 - gap * 2) / 3);
    const ch = compact ? Math.min(150, (h - top - 70 - gap * 2) / 3) : Math.min(380, h - top - 70);
    LOADOUTS.forEach((def, i) => {
      const cx = compact ? w / 2 : w / 2 + (i - 1) * (cw + gap);
      const cy = compact ? top + ch / 2 + i * (ch + gap) : top + ch / 2;
      this.cards.push(this.buildCard(def, cx, cy, cw, ch, compact));
    });
    this.status = this.add.text(w / 2, h - 28, "", { fontFamily: FONT.mono, fontSize: "12px", color: "#ff7567", align: "center", wordWrap: { width: w - 40 } }).setOrigin(0.5).setDepth(10);
    noirOverlay(this);
    this.menu = createMenu(this, {
      layout: "cards",
      x: w / 2,
      y: top + ch + 24,
      hintPlacement: "below",
      items: LOADOUTS.map((d, i) => ({
        id: `loadout.${d.id}`,
        label: d.name,
        detail: d.role,
        ariaLabel: `${d.name}: ${d.role}. ${d.detail}`,
        rect: { x: this.cards[i].cx, y: this.cards[i].cy, w: this.cards[i].cw, h: this.cards[i].ch },
        keys: [d.key],
        onSelect: () => this.choose(i),
      })),
      onFocus: (_item, i) => this.cards.forEach((card, k) => { card.focused = k === i; card.draw(); }),
    });
    this.cards.forEach((card, k) => { card.focused = k === this.menu.focusIndex; card.draw(); });
    this.controller.announce("Choose a loadout. Use the left and right arrow keys, then press Enter. Pathfinder, Surveyor and Outrider are available.");
    restartOnResize(this, () => !this.submitting);
    if (!this.controller.settings.reduced_motion) this.cameras.main.fadeIn(this.controller.motionDuration(300), 7, 8, 10);
  }
  buildCard(def, cx, cy, cw, ch, compact) {
    const g = this.add.graphics().setDepth(5);
    const hit = this.add.zone(cx, cy, cw, ch).setDepth(9);
    const left = cx - cw / 2;
    const discR = compact ? Math.min(34, ch * 0.25) : Math.min(60, cw * 0.17);
    const spec = GLYPH[def.id] ?? GLYPH.pathfinder;
    const disc = this.add.image(compact ? left + discR + 18 : cx, compact ? cy - ch / 2 + discR + 36 : cy - ch / 2 + discR + 52, stippleDisc(this, `loadout-${def.id}-${Math.round(discR)}`, discR, { seed: 5 + def.id.length * 13, light: spec.light, dots: 2400, bands: spec.bands, craters: spec.craters })).setDepth(6);
    const textX = compact ? left + discR * 2 + 36 : cx;
    const origin = compact ? 0 : 0.5;
    const tw = compact ? cw - discR * 2 - 52 : cw - 36;
    const key = this.add.text(left + 14, cy - ch / 2 + 10, def.key, { fontFamily: FONT.mono, fontSize: "13px", color: "#ff7567" }).setDepth(7);
    const nameY = compact ? cy - ch / 2 + 34 : cy - ch / 2 + discR * 2 + 74;
    const name = this.add.text(textX, nameY, def.name, { fontFamily: FONT.serif, fontSize: compact ? "20px" : "26px", color: "#f0eadc" }).setOrigin(origin, 0).setDepth(7).setStyle({ letterSpacing: 3 });
    const role = this.add.text(textX, nameY + (compact ? 28 : 38), def.role.toUpperCase(), { fontFamily: FONT.mono, fontSize: "11px", color: "#ff7567", wordWrap: { width: tw }, align: compact ? "left" : "center" }).setOrigin(origin, 0).setDepth(7);
    const detail = this.add.text(textX, role.y + role.height + 8, def.detail, { fontFamily: FONT.mono, fontSize: "11px", color: "#aaa59a", wordWrap: { width: tw }, align: compact ? "left" : "center", lineSpacing: 3 }).setOrigin(origin, 0).setDepth(7).setVisible(!compact || ch > 120);
    const card = { def, g, hit, cx, cy, cw, ch, hover: false, items: [disc, key, name, role, detail] };
    const draw = () => {
      const hot = card.hover || card.focused;
      g.clear();
      g.fillStyle(hot ? 0x141619 : NOIR.dossier, 0.93).fillRoundedRect(cx - cw / 2, cy - ch / 2, cw, ch, 6);
      g.lineStyle(hot ? 2 : 1, hot ? NOIR.paper : NOIR.rule, 1).strokeRoundedRect(cx - cw / 2, cy - ch / 2, cw, ch, 6);
      g.lineStyle(2, NOIR.red, hot ? 1 : 0.7).lineBetween(cx - cw / 2 + 1, cy - ch / 2 + 8, cx - cw / 2 + 1, cy - ch / 2 + 30);
    };
    card.draw = draw; draw();
        
    return card;
  }
  getStageInfo() { return { stage: this.committed ? "committed" : "loadout", progress0to1: this.committed ? 1 : 0 }; }
  update(_time, delta) {
    if (this.controller.paused) return;
    const reduced = this.controller.settings.reduced_motion;
    this.t += delta / 1000;
    this.field.update(delta, { still: reduced, px: reduced ? 0 : Math.sin(this.t * 0.2), py: reduced ? 0 : Math.cos(this.t * 0.15) });
    if (!reduced) this.cameras.main.setScroll(Math.sin(this.t * 0.2) * 4, Math.cos(this.t * 0.15) * 3);
  }
  choose(index) {
    if (this.submitting || this.controller.paused) return;
    const def = LOADOUTS[index];
    if (!def) return;
    this.audio?.unlock?.();
    this.submitting = true;
    const c = this.controller;
    this.status.setColor("#f0eadc").setText(`COMMITTING ${def.name}…`);
    const fail = (id, result) => {
      this.submitting = false;
      this.audio?.play("reject");
      const msg = `Blood did not accept ${id} (${result.code ?? "rejected"}). Pick again.`;
      this.status.setColor("#ff7567").setText(msg);
      c.announce(msg, true);
    };
    for (const id of def.actions) {
      // Planning actions already applied (resume after partial commit) are no longer legal; skip them.
      if (!c.isLegal(id, 0)) continue;
      const result = c.dispatch(id, 0);
      if (!result.accepted) return fail(id, result);
    }
    const commit = c.dispatch("planning.commit", 0);
    if (!commit.accepted) return fail("planning.commit", commit);
    this.committed = true;
    this.audio?.play("commit");
    c.announce(`${def.name} committed. Mission under way.`);
    this.status.setColor("#f0eadc").setText(`${def.name} COMMITTED · REVISION ${c.revision}`);
    for (const card of this.cards) {
      const chosen = card.def === def;
      this.tweens.add({ targets: [card.g, ...card.items], alpha: chosen ? 1 : 0.15, duration: c.motionDuration(300) });
      card.hit.disableInteractive?.();
      this.menu?.destroy();
    }
    this.time.delayedCall(c.motionDuration(550), () => fadeThen(this, () => routeByPhase(this)));
  }
}
