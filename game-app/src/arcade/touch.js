import { NOIR } from "../game/art.js";
export function touchEnabled(scene) {
  const q = new URLSearchParams(globalThis.location?.search ?? "");
  return q.get("touch") === "1" || Boolean(scene.sys.game.device.input.touch);
}
// Floating virtual stick on the left 45% of the canvas. Returns a live {x,y,active} in -1..1.
export function createStick(scene, { radius = 62 } = {}) {
  const stick = { x: 0, y: 0, active: false, enabled: touchEnabled(scene), destroy() {} };
  if (!stick.enabled) return stick;
  scene.input.addPointer(3);
  const g = scene.add.graphics().setScrollFactor(0).setDepth(5000);
  let id = null, ox = 0, oy = 0, px = 0, py = 0;
  const home = () => [Math.max(90, radius + 28), scene.scale.height - Math.max(90, radius + 28)];
  const draw = () => {
    g.clear();
    const [hx, hy] = id === null ? home() : [ox, oy];
    g.lineStyle(2, NOIR.paper, id === null ? 0.25 : 0.55).strokeCircle(hx, hy, radius);
    g.fillStyle(NOIR.paper, id === null ? 0.12 : 0.35).fillCircle(hx + (id === null ? 0 : px), hy + (id === null ? 0 : py), radius * 0.38);
  };
  const down = (p) => {
    if (id !== null || p.x > scene.scale.width * 0.45 || p.y < scene.scale.height * 0.25) return;
    id = p.id; ox = p.x; oy = p.y; px = py = 0; stick.active = true; draw();
  };
  const move = (p) => {
    if (p.id !== id) return;
    let dx = p.x - ox, dy = p.y - oy; const d = Math.hypot(dx, dy);
    if (d > radius) { dx = (dx / d) * radius; dy = (dy / d) * radius; }
    px = dx; py = dy; stick.x = dx / radius; stick.y = dy / radius; draw();
  };
  const up = (p) => { if (p.id !== id) return; id = null; stick.x = stick.y = 0; stick.active = false; draw(); };
  scene.input.on("pointerdown", down); scene.input.on("pointermove", move);
  scene.input.on("pointerup", up); scene.input.on("pointerupoutside", up);
  const onResize = () => draw();
  scene.scale.on("resize", onResize);
  draw();
  stick.destroy = () => {
    scene.input.off("pointerdown", down); scene.input.off("pointermove", move);
    scene.input.off("pointerup", up); scene.input.off("pointerupoutside", up);
    scene.scale.off("resize", onResize); g.destroy();
  };
  scene.events.once("shutdown", stick.destroy);
  return stick;
}
const KEY_NAMES = { space: " ", enter: "Enter", escape: "Escape" };
function fire(type, key) {
  const k = KEY_NAMES[String(key).toLowerCase()] ?? key;
  window.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true }));
}
// Round buttons stacked at the bottom-right. Each press emits keydown/keyup for `key`.
export function createButtons(scene, defs = []) {
  const api = { enabled: touchEnabled(scene), down: new Set(), isDown: (k) => api.down.has(String(k).toLowerCase()), destroy() {} };
  if (!api.enabled || !defs.length) return api;
  scene.input.addPointer(3);
  const r = 38;
  const items = defs.map((def, i) => {
    const g = scene.add.graphics().setScrollFactor(0).setDepth(5000);
    const t = scene.add.text(0, 0, def.label, { fontFamily: "ui-monospace, Menlo, monospace", fontSize: "12px", color: "#f0eadc", align: "center" }).setOrigin(0.5).setScrollFactor(0).setDepth(5001);
    const item = { def, g, t, pressed: false, x: 0, y: 0, id: null };
    item.place = () => {
      const w = scene.scale.width, h = scene.scale.height;
      const col = i % 2, row = Math.floor(i / 2);
      item.x = w - 58 - col * (r * 2 + 12) - (row % 2) * 24; item.y = h - 64 - row * (r * 2 + 10);
      t.setPosition(item.x, item.y); item.draw();
    };
    item.draw = () => {
      g.clear().lineStyle(2, NOIR.paper, item.pressed ? 0.9 : 0.4).strokeCircle(item.x, item.y, r);
      g.fillStyle(NOIR.paper, item.pressed ? 0.3 : 0.08).fillCircle(item.x, item.y, r);
    };
    return item;
  });
  const hit = (p) => items.find((it) => Math.hypot(p.x - it.x, p.y - it.y) <= r + 6);
  const press = (it, p) => { it.pressed = true; it.id = p.id; api.down.add(String(it.def.key).toLowerCase()); fire("keydown", it.def.key); it.draw(); };
  const release = (it) => { it.pressed = false; it.id = null; api.down.delete(String(it.def.key).toLowerCase()); fire("keyup", it.def.key); it.draw(); };
  const down = (p) => { const it = hit(p); if (it && !it.pressed) press(it, p); };
  const up = (p) => { const it = items.find((x) => x.id === p.id); if (it) release(it); };
  scene.input.on("pointerdown", down); scene.input.on("pointerup", up); scene.input.on("pointerupoutside", up);
  const place = () => items.forEach((it) => it.place());
  scene.scale.on("resize", place); place();
  api.destroy = () => {
    scene.input.off("pointerdown", down); scene.input.off("pointerup", up); scene.input.off("pointerupoutside", up);
    scene.scale.off("resize", place);
    for (const it of items) { if (it.pressed) release(it); it.g.destroy(); it.t.destroy(); }
  };
  scene.events.once("shutdown", api.destroy);
  return api;
}
