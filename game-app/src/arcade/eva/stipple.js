import { NOIR } from "../../game/art.js";

export function rng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function disc(random, count, cx, cy, rx, ry) {
  const dots = [];
  for (let i = 0; i < count; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random());
    dots.push([cx + Math.cos(angle) * radius * rx, cy + Math.sin(angle) * radius * ry, random()]);
  }
  return dots;
}

// White halftone astronaut, built once from seeded dots (side view, facing right).
const random = rng(0xa57120);
const PARTS = {
  pack: disc(random, 34, -11, -22, 5.5, 10),
  legBack: disc(random, 26, 0, 9, 3.2, 9),
  armBack: disc(random, 18, 0, 0, 2.6, 7),
  torso: disc(random, 70, 0, -20, 9, 12),
  helmet: disc(random, 78, 2, -38, 9.5, 9.5),
  legFront: disc(random, 28, 0, 9, 3.4, 9),
  armFront: disc(random, 20, 0, 0, 2.8, 7.5),
  visor: disc(random, 16, 6, -38, 3.6, 4.6),
};

function plot(g, dots, ox, oy, rot, scale, flip, color, alpha, size, min = 0) {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  g.fillStyle(color, alpha);
  for (const [x, y, tone] of dots) {
    if (tone < min) continue;
    const rx = x * cos - y * sin;
    const ry = x * sin + y * cos;
    g.fillRect(ox + rx * scale * flip, oy + ry * scale, size, size);
  }
}

/** Draws the stippled astronaut. (x,y) is the foot point; walk is a phase in radians. */
export function drawStippleAstronaut(g, x, y, { facing = 1, walk = 0, moving = false, scale = 1.25, bob = true } = {}) {
  const swing = moving ? Math.sin(walk) * 0.55 : 0;
  const lift = moving && bob ? -Math.abs(Math.sin(walk)) * 2.2 * scale : 0;
  const oy = y + lift;
  const size = Math.max(1.4, scale * 1.15);
  const hip = oy - 9 * scale;
  plot(g, PARTS.pack, x, oy, 0, scale, facing, NOIR.dim, 0.9, size);
  plot(g, PARTS.legBack, x, hip + 0, 0.0 - swing, scale, facing, NOIR.dim, 0.75, size);
  plot(g, PARTS.armBack, x, oy - 29 * scale, swing * 0.9, scale, facing, NOIR.dim, 0.7, size);
  plot(g, PARTS.torso, x, oy, 0, scale, facing, NOIR.paper, 0.95, size);
  plot(g, PARTS.legFront, x, hip + 0, swing, scale, facing, NOIR.paper, 0.95, size);
  plot(g, PARTS.helmet, x, oy, 0, scale, facing, NOIR.paper, 0.95, size);
  plot(g, PARTS.visor, x, oy, 0, scale, facing, NOIR.black, 1, size + 0.6);
  plot(g, PARTS.armFront, x, oy - 29 * scale, -swing * 0.9, scale, facing, NOIR.paper, 0.9, size);
  // red tether anchor on the pack
  g.fillStyle(NOIR.red, 1);
  g.fillRect(x - 12 * scale * facing - 1.5, oy - 22 * scale - 1.5, 3, 3);
}

/** Long, hard shadow cast by a standing figure along the sun vector. */
export function drawLongShadow(g, x, y, { sun = { x: 1, y: 0.28 }, length = 64, width = 7, alpha = 0.78 } = {}) {
  g.fillStyle(NOIR.black, alpha);
  const nx = -sun.y;
  const ny = sun.x;
  const mag = Math.hypot(sun.x, sun.y) || 1;
  const ux = sun.x / mag;
  const uy = sun.y / mag;
  const px = (nx / mag) * width;
  const py = (ny / mag) * width;
  g.beginPath();
  g.moveTo(x + px, y + py);
  g.lineTo(x + ux * length + px * 0.3, y + uy * length + py * 0.3);
  g.lineTo(x + ux * length - px * 0.3, y + uy * length - py * 0.3);
  g.lineTo(x - px, y - py);
  g.closePath();
  g.fillPath();
}

/** One-time stippled regolith, boulders and crater walls into a static Graphics. */
export function paintTerrain(g, { cell, gridW, gridH, blocked, sun }) {
  const rand = rng(0x1dad5);
  g.fillStyle(NOIR.dossier, 1);
  g.fillRect(0, 0, gridW * cell, gridH * cell);
  for (let i = 0; i < 9000; i += 1) {
    const x = rand() * gridW * cell;
    const y = rand() * gridH * cell;
    const ridge = 0.5 + 0.5 * Math.sin(x * 0.011 + Math.sin(y * 0.017) * 2);
    g.fillStyle(NOIR.paper, 0.05 + ridge * 0.17 * rand());
    g.fillRect(x, y, 1.4, 1.4);
  }
  g.lineStyle(1, NOIR.rule, 0.16);
  for (let x = 0; x <= gridW; x += 1) g.lineBetween(x * cell, 0, x * cell, gridH * cell);
  for (let y = 0; y <= gridH; y += 1) g.lineBetween(0, y * cell, gridW * cell, y * cell);
  // scattered small craters
  for (let i = 0; i < 26; i += 1) {
    const cx = rand() * gridW * cell;
    const cy = rand() * gridH * cell;
    const r = 8 + rand() * 18;
    for (let a = 0; a < 26; a += 1) {
      const t = (a / 26) * Math.PI * 2;
      g.fillStyle(NOIR.paper, 0.28);
      g.fillRect(cx + Math.cos(t) * r, cy + Math.sin(t) * r * 0.6, 1.5, 1.5);
    }
  }
  const ux = sun.x / (Math.hypot(sun.x, sun.y) || 1);
  const uy = sun.y / (Math.hypot(sun.x, sun.y) || 1);
  for (const [bx, by] of blocked) {
    const cx = bx * cell + cell / 2;
    const cy = by * cell + cell / 2;
    const crater = (bx + by) % 2 === 0;
    // hard shadow first
    g.fillStyle(NOIR.black, 0.92);
    g.beginPath();
    g.moveTo(cx - 8, cy + 10);
    g.lineTo(cx + ux * cell * 0.9, cy + uy * cell * 0.9 + 6);
    g.lineTo(cx + ux * cell * 0.9 + 6, cy + uy * cell * 0.9 + 30);
    g.lineTo(cx + 26, cy + 38);
    g.closePath();
    g.fillPath();
    if (crater) {
      // crater wall: dark bowl with a bright stippled rim
      g.fillStyle(NOIR.black, 1);
      g.fillEllipse(cx, cy, cell * 0.92, cell * 0.74);
      for (let i = 0; i < 150; i += 1) {
        const t = rand() * Math.PI * 2;
        const rr = 0.46 + rand() * 0.07;
        g.fillStyle(NOIR.paper, 0.35 + rand() * 0.55);
        g.fillRect(cx + Math.cos(t) * cell * rr, cy + Math.sin(t) * cell * rr * 0.8, 1.6, 1.6);
      }
    } else {
      // boulder cluster
      for (let k = 0; k < 3; k += 1) {
        const ox = (rand() - 0.5) * cell * 0.34;
        const oy = (rand() - 0.5) * cell * 0.3;
        const r = cell * (0.17 + rand() * 0.12);
        g.fillStyle(NOIR.field, 1);
        g.fillCircle(cx + ox, cy + oy, r);
        for (let i = 0; i < 90; i += 1) {
          const a = rand() * Math.PI * 2;
          const d = Math.sqrt(rand()) * r;
          const lit = 0.5 + 0.5 * ((Math.cos(a) * -ux + Math.sin(a) * -uy) * (d / r)); // lit on the sun-facing side
          if (rand() > lit) continue;
          g.fillStyle(NOIR.paper, 0.45 + lit * 0.5);
          g.fillRect(cx + ox + Math.cos(a) * d, cy + oy + Math.sin(a) * d, 1.6, 1.6);
        }
      }
    }
  }
}
