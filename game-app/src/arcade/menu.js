// Shared arrow-key menu for every arcade choice (title, loadout, debrief, in-world prompts).
//
//   const menu = createMenu(scene, { items:[{label, detail?, disabled?, onSelect, keys?, rect?}],
//                                    x, y, layout:'vertical'|'horizontal'|'cards', width, onFocus });
//   menu.setItems(items) · menu.destroy() · menu.focusIndex
//
// Keyboard: Up/Left/W/A = previous, Down/Right/S/D = next (disabled items skipped, wraps),
// Enter/Space select. Esc is never consumed (pause owns it). Optional per-item `keys`
// (e.g. ["1"]) are secondary shortcuts and are not shown as the instruction.
// While a menu has navigation on, it swallows those keys in the capture phase so gameplay
// handlers never see them (input is "suspended"); destroy() or setNavigation(false) restores it.
// Pointer hover focuses, click/tap selects. The focus is mirrored to #arcade-action-list.
import { NOIR, RED_CSS } from "../game/art.js";

const FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
export const MENU_HINT = "◄ ► / ▲ ▼ move · ENTER select";
const PREV = new Set(["arrowup", "arrowleft", "w", "a"]);
const NEXT = new Set(["arrowdown", "arrowright", "s", "d"]);
const PICK = new Set(["enter", " ", "spacebar"]);
const GUARD_MS = 140;

const menus = [];
let installed = false;

function editable(t) {
  return t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || Boolean(t?.isContentEditable);
}
function onKeyDown(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const t = event.target;
  if (editable(t)) return;
  const key = String(event.key).toLowerCase();
  // A focused DOM button (accessible drawer, chrome) keeps its native Enter/Space behaviour.
  if (t instanceof HTMLButtonElement && PICK.has(key)) return;
  for (let i = menus.length - 1; i >= 0; i -= 1) {
    if (menus[i].handleKey(event, key)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
  }
}
function install() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("keydown", onKeyDown, true);
}
install();

export function createMenu(scene, options = {}) {
  return new ArcadeMenu(scene, options);
}

class ArcadeMenu {
  constructor(scene, { items = [], x = 0, y = 0, layout = "vertical", width = 280, height = null, onFocus = null, hint = true, hintPlacement = "below", title = "", panel = false, depth = 2100, mirror = true, extraActions = [], navigation = true, itemHeight = null } = {}) {
    this.scene = scene;
    this.layoutMode = layout;
    this.x = x; this.y = y; this.width = width; this.height = height;
    this.onFocus = onFocus;
    this.showHint = hint;
    this.hintPlacement = hintPlacement;
    this.title = title;
    this.panel = panel;
    this.depth = depth;
    this.mirror = mirror;
    this.extraActions = extraActions;
    this.itemHeight = itemHeight;
    this.nav = navigation;
    this.items = [];
    this.rects = [];
    this.objs = [];
    this.zones = [];
    this.focusIndex = -1;
    this.destroyed = false;
    this.readyAt = performance.now();
    this.controller = scene.registry?.get?.("controller") ?? null;
    this.gfx = scene.add.graphics().setScrollFactor(0).setDepth(depth);
    this.fx = scene.add.graphics().setScrollFactor(0).setDepth(depth + 3);
    this.pulse = (time) => { if (!this.destroyed && !this.reduced()) this.fx.setAlpha(0.82 + 0.18 * Math.sin(time / 220)); };
    scene.events.on("update", this.pulse);
    scene.events.once("shutdown", this.onShutdown = () => this.destroy());
    menus.push(this);
    // Gameplay keys held when the prompt opens must not keep steering underneath it.
    scene.held?.clear?.();
    scene.heldKeys?.clear?.();
    if (scene.keys instanceof Set) scene.keys.clear();
    this.setItems(items);
  }
  reduced() { return Boolean(this.controller?.settings?.reduced_motion); }
  get live() { return !this.destroyed && this.scene.sys?.isActive?.() && !this.controller?.paused; }
  isEnabled(i) { return Boolean(this.items[i]) && !this.items[i].disabled; }
  firstEnabled(from = 0, step = 1) {
    const n = this.items.length;
    for (let k = 0; k < n; k += 1) {
      const i = (((from + k * step) % n) + n) % n;
      if (this.isEnabled(i)) return i;
    }
    return -1;
  }
  // ---------------------------------------------------------------- items
  setItems(items) {
    if (this.destroyed) return;
    const previous = this.items[this.focusIndex]?.label;
    this.items = items.map((item) => ({ ...item }));
    const same = previous === undefined ? -1 : this.items.findIndex((it) => it.label === previous && !it.disabled);
    this.focusIndex = same >= 0 ? same : this.firstEnabled(0, 1);
    this.build();
    this.mirrorDom();
  }
  setNavigation(on) {
    this.nav = Boolean(on);
    this.readyAt = performance.now();
    this.build();
  }
  computeRects() {
    const n = this.items.length;
    const out = [];
    const gap = 10;
    if (this.layoutMode === "vertical") {
      let top = this.y + (this.title ? 30 : 0);
      for (const item of this.items) {
        const h = this.itemHeight ?? (item.detail ? 58 : 44);
        out.push({ x: this.x, y: top + h / 2, w: this.width, h });
        top += h + 8;
      }
      this.bottom = top - 8;
    } else {
      const h = this.height ?? (this.layoutMode === "cards" ? 150 : (this.itemHeight ?? (this.items.some((i) => i.detail) ? 58 : 44)));
      const w = n ? Math.min(300, (this.width - gap * (n - 1)) / n) : this.width;
      this.items.forEach((_item, i) => out.push({ x: this.x + (i - (n - 1) / 2) * (w + gap), y: this.y + (this.title ? 30 : 0), w, h }));
      this.bottom = this.y + (this.title ? 30 : 0) + h / 2;
    }
    this.items.forEach((item, i) => { if (item.rect) out[i] = item.rect; });
    for (const r of out) this.bottom = Math.max(this.bottom ?? 0, r.y + r.h / 2);
    return out;
  }
  clearObjects() {
    for (const o of this.objs) o.destroy();
    for (const z of this.zones) z.destroy();
    this.objs = [];
    this.zones = [];
  }
  build() {
    this.clearObjects();
    const s = this.scene;
    this.rects = this.computeRects();
    const own = (o) => { this.objs.push(o); return o; };
    const label = (px, py, text, size, color, extra = {}) => own(s.add.text(px, py, text, { fontFamily: FONT, fontSize: `${size}px`, color, align: "center", ...extra }).setOrigin(0.5).setScrollFactor(0).setDepth(this.depth + 1));
    if (this.title) {
      const top = Math.min(...this.rects.map((r) => r.y - r.h / 2), this.y);
      label(this.x, top - 18, this.title, 13, RED_CSS);
    }
    this.items.forEach((item, i) => {
      const r = this.rects[i];
      if (!item.rect) {
        const color = item.disabled ? "#66625a" : "#f0eadc";
        const wrap = { wordWrap: { width: r.w - 16 } };
        if (item.detail) {
          label(r.x, r.y - 9, item.label, 13, color, wrap);
          label(r.x, r.y + 12, item.detail, 10, item.disabled ? "#4a4740" : "#aaa59a", wrap);
        } else label(r.x, r.y, item.label, 13, color, wrap);
      }
      const zone = s.add.zone(r.x, r.y, r.w, r.h).setScrollFactor(0).setDepth(this.depth + 4).setInteractive({ useHandCursor: !item.disabled });
      zone.on("pointerover", () => { if (this.destroyed || this.controller?.paused || item.disabled) return; this.setFocus(i); });
      zone.on("pointerdown", (_p, _x, _y, event) => {
        event?.stopPropagation?.();
        if (this.destroyed || this.controller?.paused) return;
        if (item.disabled) { item.onBlocked?.(item, i); return; }
        this.setFocus(i, { silent: true });
        this.select(i);
      });
      this.zones.push(zone);
    });
    if (this.showHint && this.nav && this.items.length) {
      const below = this.hintPlacement !== "above";
      const top = Math.min(...this.rects.map((r) => r.y - r.h / 2));
      const hy = below ? this.bottom + 18 : top - (this.title ? 46 : 16);
      this.hintObj = label(this.x, hy, MENU_HINT, 11, "#aaa59a");
    } else this.hintObj = null;
    this.draw();
  }
  // ---------------------------------------------------------------- drawing
  draw() {
    const g = this.gfx;
    const fx = this.fx;
    g.clear();
    fx.clear();
    if (this.panel && this.rects.length) {
      const x0 = Math.min(...this.rects.map((r) => r.x - r.w / 2)) - 24;
      const x1 = Math.max(...this.rects.map((r) => r.x + r.w / 2)) + 24;
      const y0 = Math.min(...this.rects.map((r) => r.y - r.h / 2)) - (this.title ? 52 : 24);
      const y1 = this.bottom + (this.showHint && this.nav ? 40 : 24);
      g.fillStyle(NOIR.black, 0.9).fillRect(x0, y0, x1 - x0, y1 - y0);
      g.lineStyle(1, NOIR.rule, 0.8).strokeRect(x0, y0, x1 - x0, y1 - y0);
    }
    this.items.forEach((item, i) => {
      if (item.rect) return;
      const r = this.rects[i];
      const focused = i === this.focusIndex && this.nav;
      g.fillStyle(focused ? NOIR.raised : NOIR.black, item.disabled ? 0.5 : 0.94).fillRoundedRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, 4);
      g.lineStyle(1, focused ? NOIR.paper : NOIR.rule, item.disabled ? 0.4 : 1).strokeRoundedRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, 4);
    });
    const r = this.rects[this.focusIndex];
    if (!r) return;
    const left = r.x - r.w / 2 - 4, right = r.x + r.w / 2 + 4, top = r.y - r.h / 2 - 4, bottom = r.y + r.h / 2 + 4;
    // Stipple glow around the focused item (deterministic dots, thinning outwards).
    let seed = (this.focusIndex + 1) * 7919;
    const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 0x100000000; };
    for (let k = 0; k < 90; k += 1) {
      const side = Math.floor(rand() * 4);
      const along = rand();
      const out = Math.pow(rand(), 1.6) * 16;
      let px, py;
      if (side === 0) { px = left - out; py = top + along * (bottom - top); }
      else if (side === 1) { px = right + out; py = top + along * (bottom - top); }
      else if (side === 2) { px = left + along * (right - left); py = top - out; }
      else { px = left + along * (right - left); py = bottom + out; }
      fx.fillStyle(k % 3 ? NOIR.red : NOIR.redHigh, 0.75 * (1 - out / 18)).fillRect(Math.round(px), Math.round(py), 1.5, 1.5);
    }
    // Red brackets at the corners and an underline.
    const L = Math.min(14, r.w / 3, r.h / 2);
    fx.lineStyle(2, NOIR.red, 1);
    fx.lineBetween(left, top + L, left, top).lineBetween(left, top, left + L, top);
    fx.lineBetween(right - L, top, right, top).lineBetween(right, top, right, top + L);
    fx.lineBetween(left, bottom - L, left, bottom).lineBetween(left, bottom, left + L, bottom);
    fx.lineBetween(right - L, bottom, right, bottom).lineBetween(right, bottom, right, bottom - L);
    fx.lineStyle(2, NOIR.redHigh, 0.9).lineBetween(left + L, bottom + 3, right - L, bottom + 3);
  }
  // ---------------------------------------------------------------- focus + select
  setFocus(index, { silent = false } = {}) {
    if (this.destroyed || !this.isEnabled(index) || index === this.focusIndex) return;
    this.focusIndex = index;
    this.draw();
    this.syncDomFocus();
    if (!silent) {
      this.audio()?.play?.("servo");
      const it = this.items[index];
      this.controller?.announce?.(`${it.ariaLabel ?? it.label}${it.detail ? `. ${it.detail}` : ""}. ${index + 1} of ${this.items.length}.`);
    }
    this.onFocus?.(this.items[index], index);
  }
  audio() { return this.scene.audio ?? this.scene.registry?.get?.("audio"); }
  move(step) {
    const n = this.items.length;
    if (!n) return;
    const next = this.firstEnabled(this.focusIndex + step, step);
    if (next >= 0) this.setFocus(next);
  }
  select(index = this.focusIndex) {
    const item = this.items[index];
    if (!item || this.destroyed) return;
    if (item.disabled) { item.onBlocked?.(item, index); return; }
    item.onSelect?.(item, index);
  }
  handleKey(event, key) {
    if (!this.live || !this.items.length) return false;
    const shortcut = this.items.findIndex((it) => !it.disabled && it.keys?.some((k) => String(k).toLowerCase() === key));
    if (shortcut >= 0) {
      if (!event.repeat) this.select(shortcut);
      return true;
    }
    if (!this.nav) return false;
    if (PREV.has(key)) { this.move(-1); return true; }
    if (NEXT.has(key)) { this.move(1); return true; }
    if (PICK.has(key)) {
      if (!event.repeat && performance.now() - this.readyAt > GUARD_MS) this.select();
      return true;
    }
    return false;
  }
  // ---------------------------------------------------------------- DOM mirror
  mirrorDom() {
    if (!this.mirror || typeof document === "undefined") return;
    const root = document.querySelector("#arcade-action-list");
    if (!root) return;
    root.replaceChildren();
    root.__menuOwner = this;
    root.setAttribute("role", "group");
    root.setAttribute("aria-label", this.title || "Choices");
    this.items.forEach((item, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = item.ariaLabel ?? (item.detail ? `${item.label}: ${item.detail}` : item.label);
      b.disabled = Boolean(item.disabled);
      b.dataset.actionId = item.id ?? "";
      b.dataset.menuIndex = String(i);
      b.addEventListener("click", () => this.select(i));
      root.append(b);
    });
    for (const a of this.extraActions) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = a.label;
      b.disabled = Boolean(a.disabled);
      b.dataset.actionId = a.id ?? "";
      b.addEventListener("click", () => a.run());
      root.append(b);
    }
    this.syncDomFocus();
  }
  syncDomFocus() {
    if (!this.mirror || typeof document === "undefined") return;
    const root = document.querySelector("#arcade-action-list");
    if (!root || root.__menuOwner !== this) return;
    for (const b of root.querySelectorAll("button[data-menu-index]")) {
      if (Number(b.dataset.menuIndex) === this.focusIndex) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    }
    root.dataset.menuFocus = String(this.focusIndex);
  }
  // ---------------------------------------------------------------- teardown
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    const at = menus.indexOf(this);
    if (at >= 0) menus.splice(at, 1);
    try { this.scene.events.off("update", this.pulse); this.scene.events.off("shutdown", this.onShutdown); } catch { /* scene already gone */ }
    try { this.clearObjects(); this.gfx.destroy(); this.fx.destroy(); } catch { /* scene already gone */ }
    if (typeof document !== "undefined") {
      const root = document.querySelector("#arcade-action-list");
      if (root && root.__menuOwner === this) { root.__menuOwner = null; root.replaceChildren(); root.removeAttribute("role"); root.removeAttribute("aria-label"); delete root.dataset.menuFocus; }
    }
  }
}
