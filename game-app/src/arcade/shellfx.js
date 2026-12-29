import Phaser from "phaser";
import { NOIR } from "../game/art.js";
// Pointillist helpers shared by the shell scenes: white stipple on black, thin red accent.
function rng(seed) {
  let v = seed >>> 0;
  return () => { v = (Math.imul(v, 1664525) + 1013904223) >>> 0; return v / 0x100000000; };
}
// A stippled sphere lit from `light` (radians). Dot density follows Lambert shading.
export function stippleDisc(scene, key, radius, { seed = 7, light = -0.9, dots = 2600, rim = true, craters = 0, bands = 0 } = {}) {
  const size = Math.ceil(radius * 2 + 6);
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.createCanvas(key, size, size);
    const c = tex.getContext();
    const r = rng(seed);
    const lx = Math.cos(light), ly = Math.sin(light), lz = 0.55;
    const norm = Math.hypot(lx, ly, lz);
    c.fillStyle = "#0b0c0e";
    c.beginPath(); c.arc(size / 2, size / 2, radius, 0, Math.PI * 2); c.fill();
    for (let i = 0; i < dots; i += 1) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * radius;
      const nx = (d * Math.cos(a)) / radius, ny = (d * Math.sin(a)) / radius;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      let lam = Math.max(0, (nx * lx + ny * ly + nz * lz) / norm);
      if (bands) lam *= 0.75 + 0.25 * Math.sin(ny * bands + nx * 2);
      if (r() < lam * lam * 0.95 + 0.02) {
        c.fillStyle = `rgba(240,234,220,${0.35 + lam * 0.6})`;
        c.fillRect(Math.round(size / 2 + nx * radius), Math.round(size / 2 + ny * radius), lam > 0.7 ? 2 : 1, lam > 0.7 ? 2 : 1);
      }
    }
    for (let i = 0; i < craters; i += 1) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * radius * 0.8, cr = 2 + r() * radius * 0.09;
      c.strokeStyle = "rgba(240,234,220,0.28)"; c.lineWidth = 1;
      c.beginPath(); c.arc(size / 2 + Math.cos(a) * d, size / 2 + Math.sin(a) * d, cr, 0, Math.PI * 2); c.stroke();
    }
    if (rim) { c.strokeStyle = "rgba(240,234,220,0.22)"; c.lineWidth = 1; c.beginPath(); c.arc(size / 2, size / 2, radius - 0.5, 0, Math.PI * 2); c.stroke(); }
    tex.refresh();
  }
  return key;
}
// Layered twinkling star dots + slow drift. Returns an object with update(delta).
export function stipplefield(scene, { density = 1, depth = -50 } = {}) {
  const w = scene.scale.width, h = scene.scale.height;
  const r = rng(0xc0ffee);
  const layers = [];
  [[0.05, 0.5, 0.012], [0.12, 0.8, 0.026], [0.22, 1, 0.05]].forEach(([parallax, alpha, speed], li) => {
    const g = scene.add.graphics().setDepth(depth + li).setAlpha(alpha);
    const n = Math.floor(((w * h) / 5200) * density * (li + 1) * 0.7);
    for (let i = 0; i < n; i += 1) {
      g.fillStyle(NOIR.paper, 0.25 + r() * 0.7);
      const s = r() > 0.97 ? 2 : 1;
      g.fillRect(Math.floor(r() * (w + 80)) - 40, Math.floor(r() * (h + 80)) - 40, s, s);
    }
    if (li === 2) { g.fillStyle(NOIR.red, 0.9); g.fillRect(Math.floor(w * 0.82), Math.floor(h * 0.18), 2, 2); }
    layers.push({ g, parallax, speed });
  });
  const twinkle = scene.add.graphics().setDepth(depth + 4);
  const stars = Array.from({ length: Math.floor(30 * density) }, () => ({ x: r() * w, y: r() * h, p: r() * 6.28 }));
  let t = 0;
  return {
    layers,
    update(delta, { still = false, px = 0, py = 0 } = {}) {
      t += delta / 1000;
      for (const l of layers) {
        l.g.x = still ? 0 : -px * l.parallax * 24 - ((t * l.speed * 40) % 40);
        l.g.y = still ? 0 : -py * l.parallax * 24 - ((t * l.speed * 10) % 40);
      }
      twinkle.clear();
      for (const s of stars) { twinkle.fillStyle(NOIR.paper, still ? 0.6 : 0.25 + 0.5 * Math.abs(Math.sin(t * 1.3 + s.p))); twinkle.fillRect(s.x, s.y, 2, 2); }
    },
  };
}
// Film vignette + very light stipple grain over everything.
export function noirOverlay(scene, { alpha = 0.55, depth = 3000 } = {}) {
  const w = scene.scale.width, h = scene.scale.height;
  const g = scene.add.graphics().setScrollFactor(0).setDepth(depth);
  const steps = 14;
  for (let i = 0; i < steps; i += 1) {
    const t = i / steps;
    g.lineStyle(Math.max(w, h) / steps / 1.6, 0x000000, alpha * Math.pow(1 - t, 2.4) * 0.5);
    const inset = (Math.max(w, h) / steps / 1.6) * i * 0.8 - 8;
    g.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
  }
  return g;
}
export function fadeThen(scene, go) {
  const controller = scene.registry.get("controller");
  const ms = controller.motionDuration(220);
  if (!ms) { go(); return; }
  scene.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, go);
  scene.cameras.main.fadeOut(ms, 7, 8, 10);
}
export function restartOnResize(scene, canRestart = () => true) {
  let timer = null;
  const handler = () => { clearTimeout(timer); timer = setTimeout(() => { if (scene.scene.isActive() && canRestart()) scene.scene.restart(); }, 150); };
  scene.scale.on("resize", handler);
  scene.events.once("shutdown", () => { clearTimeout(timer); scene.scale.off("resize", handler); });
}
export function setActions(list) {
  const root = document.querySelector("#arcade-action-list");
  if (!root) return;
  root.replaceChildren();
  for (const a of list) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = a.label; b.disabled = Boolean(a.disabled); b.dataset.actionId = a.id ?? "";
    b.addEventListener("click", () => a.run());
    root.append(b);
  }
}
export function downloadText(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const FONT = { mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", serif: "ui-serif, Georgia, serif" };
