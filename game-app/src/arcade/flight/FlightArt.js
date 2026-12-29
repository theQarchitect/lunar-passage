// Procedural, asset-free art helpers for ArcadeFlightScene.
// White stipple on black with a thin red accent. Presentation only.
import { NOIR } from "../../game/art.js";

export function seeded(seed = 1) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function body(g, rng, x0, x1, h, { dots = 70, taper = 0 } = {}) {
  g.fillStyle(NOIR.black, 1);
  g.fillRect(x0, -h, x1 - x0, h * 2);
  g.lineStyle(2, NOIR.paper, 0.9);
  g.strokeRect(x0, -h, x1 - x0, h * 2);
  g.fillStyle(NOIR.paper, 0.55);
  for (let i = 0; i < dots; i += 1) {
    const x = x0 + 2 + rng() * (x1 - x0 - 4);
    const y = h - 2 - Math.pow(rng(), 1.6) * h * 1.7 + taper;
    g.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
}

// Parts point along +x. Local origin sits near the second-stage joint.
export function drawRocketPart(g, kind) {
  const rng = seeded(kind.length * 977 + kind.charCodeAt(0));
  g.clear();
  if (kind === "s1") {
    body(g, rng, -130, -40, 13, { dots: 110 });
    g.fillStyle(NOIR.red, 1);
    g.fillRect(-122, -13, 6, 26);
    g.lineStyle(2, NOIR.paper, 0.9);
    for (const dy of [-8, 0, 8]) {
      g.beginPath(); g.moveTo(-130, dy - 3); g.lineTo(-141, dy - 5); g.lineTo(-141, dy + 5); g.lineTo(-130, dy + 3); g.closePath(); g.strokePath();
    }
    g.fillStyle(NOIR.black, 1);
    g.fillTriangle(-130, 13, -150, 28, -108, 13);
    g.fillTriangle(-130, -13, -150, -28, -108, -13);
    g.lineStyle(1, NOIR.paper, 0.8);
    g.lineBetween(-130, 13, -150, 28); g.lineBetween(-150, 28, -108, 13);
    g.lineBetween(-130, -13, -150, -28); g.lineBetween(-150, -28, -108, -13);
  } else if (kind === "s2") {
    body(g, rng, -40, 10, 11, { dots: 60 });
    g.lineStyle(1, NOIR.paper, 0.7);
    g.lineBetween(-40, -11, -36, 11);
    g.beginPath(); g.moveTo(-40, -4); g.lineTo(-47, -6); g.lineTo(-47, 6); g.lineTo(-40, 4); g.strokePath();
  } else if (kind === "sm") {
    body(g, rng, 10, 46, 9, { dots: 40 });
    g.fillStyle(NOIR.red, 1);
    g.fillRect(14, -2, 10, 4);
  } else if (kind === "cap") {
    g.fillStyle(NOIR.black, 1);
    g.lineStyle(2, NOIR.paper, 0.9);
    g.beginPath(); g.moveTo(46, -9); g.lineTo(82, -3); g.lineTo(82, 3); g.lineTo(46, 9); g.closePath(); g.fillPath(); g.strokePath();
    g.fillStyle(NOIR.paper, 0.6);
    for (let i = 0; i < 24; i += 1) g.fillRect(Math.round(50 + rng() * 28), Math.round(1 + rng() * 6), 1, 1);
  } else if (kind === "tower") {
    g.lineStyle(2, NOIR.paper, 0.9);
    g.lineBetween(82, 0, 108, 0);
    g.fillStyle(NOIR.red, 1);
    g.fillTriangle(82, -4, 82, 4, 92, 0);
  }
}

export const PART_CENTER = { s1: -85, s2: -15, sm: 28, cap: 64, tower: 95 };

export function makeRock(rng, radius, kind = "rock") {
  const count = 9;
  const verts = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    const r = radius * (kind === "junk" ? 1 : 0.7 + rng() * 0.4);
    verts.push([Math.cos(angle) * r, Math.sin(angle) * r * (kind === "junk" ? 0.45 : 1)]);
  }
  const dots = [];
  for (let i = 0; i < 16; i += 1) {
    const angle = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * radius * 0.7;
    dots.push([Math.cos(angle) * dist - radius * 0.12, Math.sin(angle) * dist - radius * 0.12]);
  }
  return { kind, radius, verts, dots };
}

export function drawRock(g, ob) {
  const cos = Math.cos(ob.rot);
  const sin = Math.sin(ob.rot);
  const tx = (p) => ob.x + p[0] * cos - p[1] * sin;
  const ty = (p) => ob.y + p[0] * sin + p[1] * cos;
  if (ob.shape.kind === "micro") {
    g.lineStyle(1, NOIR.paper, 0.35);
    g.lineBetween(ob.x, ob.y, ob.x - ob.vx * 0.09, ob.y - ob.vy * 0.09);
    g.fillStyle(NOIR.redHigh, 1);
    g.fillRect(Math.round(ob.x) - 2, Math.round(ob.y) - 2, 4, 4);
    return;
  }
  g.fillStyle(NOIR.black, 1);
  g.lineStyle(2, ob.shape.kind === "junk" ? NOIR.dim : NOIR.paper, 0.95);
  g.beginPath();
  ob.shape.verts.forEach((p, i) => (i ? g.lineTo(tx(p), ty(p)) : g.moveTo(tx(p), ty(p))));
  g.closePath();
  g.fillPath();
  g.strokePath();
  g.fillStyle(NOIR.paper, 0.6);
  for (const d of ob.shape.dots) g.fillRect(Math.round(tx(d)), Math.round(ty(d)), 1, 1);
  if (ob.shape.kind === "junk") {
    g.fillStyle(NOIR.red, 0.9);
    g.fillRect(Math.round(ob.x) - 2, Math.round(ob.y) - 1, 4, 2);
  }
}

export class Particles {
  constructor(scene, depth = 30, max = 420) {
    this.g = scene.add.graphics().setDepth(depth);
    this.list = [];
    this.max = max;
  }
  emit(x, y, { count = 8, angle = 0, spread = Math.PI, speed = 120, life = 0.6, size = 2, color = NOIR.paper, gravity = 0, drag = 0.4 } = {}) {
    for (let i = 0; i < count; i += 1) {
      if (this.list.length >= this.max) this.list.shift();
      const a = angle + (Math.random() - 0.5) * spread;
      const s = speed * (0.35 + Math.random() * 0.65);
      this.list.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life * (0.6 + Math.random() * 0.4), size, color, gravity, drag });
    }
  }
  update(dt) {
    const g = this.g;
    g.clear();
    for (let i = this.list.length - 1; i >= 0; i -= 1) {
      const p = this.list[i];
      p.life -= dt;
      if (p.life <= 0) { this.list.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp; p.vy *= damp;
      p.x += p.vx * dt; p.y += p.vy * dt;
      g.fillStyle(p.color, Math.min(1, p.life / p.max));
      g.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
  }
  destroy() { this.g.destroy(); this.list.length = 0; }
}

export class Starfield {
  constructor(scene, width, height, depth = 0) {
    this.g = scene.add.graphics().setDepth(depth);
    this.width = width;
    this.height = height;
    const rng = seeded(4242);
    const specs = [
      { count: 110, speed: 0.12, size: 1, alpha: 0.45 },
      { count: 70, speed: 0.35, size: 1, alpha: 0.7 },
      { count: 34, speed: 0.9, size: 2, alpha: 0.95 },
    ];
    this.layers = specs.map((spec) => ({
      ...spec,
      stars: Array.from({ length: spec.count }, () => ({ x: rng() * width, y: rng() * height, ph: rng() * 6.28 })),
    }));
    this.clock = 0;
  }
  resize(width, height) { this.width = width; this.height = height; }
  // dirX/dirY: unit direction the world moves; speed in px/s.
  draw(dt, dirX, dirY, speed, alpha = 1, twinkle = true) {
    const g = this.g;
    this.clock += dt;
    g.clear();
    for (const layer of this.layers) {
      for (const s of layer.stars) {
        s.x += dirX * speed * layer.speed * dt;
        s.y += dirY * speed * layer.speed * dt;
        if (s.x < 0) s.x += this.width; else if (s.x >= this.width) s.x -= this.width;
        if (s.y < 0) s.y += this.height; else if (s.y >= this.height) s.y -= this.height;
        const tw = twinkle ? 0.75 + 0.25 * Math.sin(this.clock * 2 + s.ph) : 1;
        g.fillStyle(NOIR.paper, layer.alpha * alpha * tw);
        const x = Math.round(s.x);
        const y = Math.round(s.y);
        g.fillRect(x, y, layer.size, layer.size);
        if (layer.size === 2) {
          g.fillStyle(NOIR.paper, 0.4 * alpha * tw);
          g.fillRect(x - 2, y, 2, 1); g.fillRect(x + 2, y, 2, 1);
          g.fillRect(x, y - 2, 1, 2); g.fillRect(x, y + 2, 1, 2);
        }
      }
    }
  }
  destroy() { this.g.destroy(); }
}
