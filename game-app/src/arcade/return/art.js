// Procedural pointillist (stipple) textures for the return sequence.
// White dots on black, thin red accents. No external assets.
const PAPER = "#f0eadc";
const DIM = "#aaa59a";
const RED = "#d9483b";

export function rngf(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTex(scene, key, w, h, draw) {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  const c = tex.getContext();
  c.clearRect(0, 0, w, h);
  draw(c, w, h);
  tex.refresh();
}

const dot = (c, x, y, s = 1.4) => c.fillRect(Math.round(x), Math.round(y), s, s);

function discStipple(c, cx, cy, r, n, rand, { lx = -0.55, ly = -0.6, color = PAPER, floor = 0.05, power = 1.3, boost = null } = {}) {
  const lz = 0.58;
  const len = Math.hypot(lx, ly, lz);
  const [ux, uy, uz] = [lx / len, ly / len, lz / len];
  c.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const ang = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * r;
    const x = Math.cos(ang) * d;
    const y = Math.sin(ang) * d;
    const nz = Math.sqrt(Math.max(0, 1 - (d / r) ** 2));
    let shade = Math.max(0, (x / r) * ux + (y / r) * uy + nz * uz);
    if (boost) shade *= boost(x, y);
    if (rand() < floor + Math.pow(shade, power)) dot(c, cx + x, cy + y);
  }
}

function inPoly(pts, x, y) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function polyStipple(c, pts, n, rand, shade = () => 0.6, color = PAPER) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  c.fillStyle = color;
  for (let i = 0, tries = 0; i < n && tries < n * 20; tries++) {
    const x = x0 + rand() * (x1 - x0);
    const y = y0 + rand() * (y1 - y0);
    if (!inPoly(pts, x, y)) continue;
    i++;
    if (rand() < shade(x, y)) dot(c, x, y);
  }
}

function outline(c, pts, color = PAPER, alpha = 0.75, close = true) {
  c.save();
  c.globalAlpha = alpha;
  c.strokeStyle = color;
  c.lineWidth = 1;
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  if (close) c.closePath();
  c.stroke();
  c.restore();
}

function line(c, x0, y0, x1, y1, color = RED, alpha = 0.9, w = 1) {
  c.save();
  c.globalAlpha = alpha;
  c.strokeStyle = color;
  c.lineWidth = w;
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.stroke();
  c.restore();
}

export function bakeReturnTextures(scene) {
  // Parallax star tiles (tileable).
  [["rtn_star_a", 120, 1.0, 11], ["rtn_star_b", 70, 1.6, 12], ["rtn_star_c", 34, 2.2, 13]].forEach(([key, count, size, seed]) => {
    canvasTex(scene, key, 512, 512, (c) => {
      const r = rngf(seed);
      for (let i = 0; i < count; i++) {
        c.globalAlpha = 0.35 + r() * 0.6;
        c.fillStyle = r() < 0.06 ? RED : PAPER;
        dot(c, r() * 512, r() * 512, size);
      }
    });
  });
  canvasTex(scene, "rtn_dot", 6, 6, (c) => {
    c.fillStyle = "#fff";
    c.beginPath(); c.arc(3, 3, 2.4, 0, Math.PI * 2); c.fill();
  });
  canvasTex(scene, "rtn_moon", 260, 260, (c) => {
    const r = rngf(21);
    discStipple(c, 130, 130, 124, 9000, r, { floor: 0.07, power: 1.2, boost: (x, y) => 0.75 + 0.5 * Math.sin(x * 0.19) * Math.cos(y * 0.23) });
    for (let k = 0; k < 9; k++) {
      const cx = 130 + (r() - 0.5) * 150, cy = 130 + (r() - 0.5) * 150, rr = 6 + r() * 16;
      c.fillStyle = PAPER;
      for (let a = 0; a < 26; a++) { const t = (a / 26) * Math.PI * 2; dot(c, cx + Math.cos(t) * rr, cy + Math.sin(t) * rr * 0.8); }
    }
    c.save(); c.globalAlpha = 0.5; c.strokeStyle = PAPER; c.lineWidth = 1; c.beginPath(); c.arc(130, 130, 124, 0, Math.PI * 2); c.stroke(); c.restore();
  });
  canvasTex(scene, "rtn_earth", 320, 320, (c) => {
    const r = rngf(31);
    discStipple(c, 160, 160, 140, 15000, r, { floor: 0.04, power: 1.1, boost: (x, y) => (Math.sin(x * 0.05 + 1) + Math.cos(y * 0.07) > 0.5 ? 1.5 : 0.7) });
    c.save(); c.globalAlpha = 0.85; c.strokeStyle = RED; c.lineWidth = 1.2; c.beginPath(); c.arc(160, 160, 146, Math.PI * 1.1, Math.PI * 1.75); c.stroke(); c.restore();
    c.save(); c.globalAlpha = 0.35; c.strokeStyle = PAPER; c.lineWidth = 1; c.beginPath(); c.arc(160, 160, 140, 0, Math.PI * 2); c.stroke(); c.restore();
  });
  canvasTex(scene, "rtn_terrain", 512, 200, (c, w, h) => {
    const r = rngf(41);
    const ridge = (x) => 40 + 12 * Math.sin((x / w) * Math.PI * 2 * 3) + 7 * Math.sin((x / w) * Math.PI * 2 * 7 + 1);
    c.fillStyle = PAPER;
    for (let i = 0; i < 4200; i++) {
      const x = r() * w;
      const y = ridge(x) + -Math.log(1 - r()) * 34;
      if (y < h) { c.globalAlpha = 0.35 + r() * 0.65; dot(c, x, y); }
    }
    c.globalAlpha = 1;
    for (let x = 0; x < w; x += 1) { dot(c, x, ridge(x), 1.6); if (x % 2 === 0) dot(c, x, ridge(x) + 2, 1.2); }
    for (let k = 0; k < 9; k++) {
      const bx = r() * w, by = ridge(bx) + 14 + r() * 80, rr = 3 + r() * 9;
      for (let a = 0; a < 18; a++) { const t = (a / 18) * Math.PI * 2; dot(c, bx + Math.cos(t) * rr, by + Math.sin(t) * rr * 0.45); }
    }
    line(c, 0, ridge(0) - 1, 0, ridge(0) - 1, RED, 0);
  });
  canvasTex(scene, "rtn_ascent", 72, 112, (c) => {
    const r = rngf(51);
    const cabin = [[36, 6], [60, 28], [60, 66], [12, 66], [12, 28]];
    const bell = [[26, 66], [46, 66], [54, 96], [18, 96]];
    const legL = [[12, 60], [4, 84], [8, 86], [18, 64]];
    const legR = [[60, 60], [68, 84], [64, 86], [54, 64]];
    const shade = (x) => 0.25 + 0.7 * (1 - Math.abs(x - 24) / 40);
    polyStipple(c, cabin, 520, r, (x) => shade(x));
    polyStipple(c, bell, 160, r, (x) => 0.55);
    polyStipple(c, legL, 40, r, () => 0.6); polyStipple(c, legR, 40, r, () => 0.6);
    [cabin, bell, legL, legR].forEach((p) => outline(c, p));
    line(c, 14, 48, 58, 48, RED, 0.9);
    c.fillStyle = PAPER; for (let a = 0; a < 14; a++) { const t = (a / 14) * Math.PI * 2; dot(c, 36 + Math.cos(t) * 6, 36 + Math.sin(t) * 6); }
  });
  canvasTex(scene, "rtn_pad", 190, 90, (c) => {
    const r = rngf(61);
    const body = [[40, 8], [150, 8], [160, 52], [30, 52]];
    polyStipple(c, body, 480, r, (x) => 0.4 + 0.4 * (1 - x / 190));
    outline(c, body);
    [[[30, 52], [4, 84]], [[160, 52], [186, 84]], [[62, 52], [48, 84]], [[128, 52], [142, 84]]].forEach(([a, b]) => line(c, a[0], a[1], b[0], b[1], PAPER, 0.8));
    [[-4, 84, 14], [40, 84, 16], [134, 84, 16], [178, 84, 14]].forEach(([x, y, w]) => line(c, x - 8 + 4, y, x + w, y, PAPER, 0.9, 1.5));
    line(c, 40, 30, 150, 30, RED, 0.8);
  });
  canvasTex(scene, "rtn_rcs", 72, 48, (c) => {
    const r = rngf(71);
    const body = [[64, 24], [46, 8], [10, 8], [3, 16], [3, 32], [10, 40], [46, 40]];
    polyStipple(c, body, 380, r, (x, y) => 0.25 + 0.6 * (1 - (y - 8) / 32));
    outline(c, body);
    line(c, 20, 24, 60, 24, RED, 0.9);
    line(c, 64, 24, 70, 24, PAPER, 1, 2);
    [[8, 4], [8, 44], [40, 4], [40, 44]].forEach(([x, y]) => { c.fillStyle = PAPER; dot(c, x, y, 3); });
  });
  canvasTex(scene, "rtn_orbiter", 230, 120, (c) => {
    const r = rngf(81);
    const body = [[8, 40], [120, 34], [172, 46], [172, 74], [120, 86], [8, 80]];
    polyStipple(c, body, 1100, r, (x, y) => 0.25 + 0.55 * (1 - Math.abs(y - 60) / 28));
    outline(c, body);
    const pTop = [[70, 30], [150, 30], [160, 4], [60, 4]];
    const pBot = [[70, 90], [150, 90], [160, 116], [60, 116]];
    polyStipple(c, pTop, 380, r, () => 0.55); polyStipple(c, pBot, 380, r, () => 0.55);
    outline(c, pTop); outline(c, pBot);
    const bell = [[172, 50], [176, 50], [200, 40], [200, 80], [176, 70], [172, 70]];
    polyStipple(c, bell, 120, r, () => 0.6); outline(c, bell);
    [[0, 52, 8, 52], [0, 68, 8, 68], [0, 60, 8, 60]].forEach(([a, b, d, e]) => line(c, a, b, d, e, PAPER, 0.9));
    line(c, 0, 60, 22, 60, PAPER, 1, 2);
    line(c, 20, 44, 160, 44, RED, 0.9);
    line(c, 20, 76, 160, 76, RED, 0.5);
  });
  canvasTex(scene, "rtn_capsule", 60, 70, (c) => {
    const r = rngf(91);
    const cone = [[22, 4], [38, 4], [52, 50], [8, 50]];
    polyStipple(c, cone, 340, r, (x) => 0.3 + 0.5 * (1 - Math.abs(x - 24) / 28));
    outline(c, cone);
    c.fillStyle = PAPER;
    for (let i = 0; i < 160; i++) { const t = Math.PI * (0.05 + r() * 0.9); const d = 22 + r() * 6; dot(c, 30 + Math.cos(t) * d, 50 + Math.sin(t) * 12 * (d / 28)); }
    line(c, 14, 30, 46, 30, RED, 0.9);
  });
  canvasTex(scene, "rtn_chute", 190, 90, (c) => {
    const r = rngf(101);
    const dome = [];
    for (let a = 180; a <= 360; a += 6) dome.push([95 + Math.cos((a * Math.PI) / 180) * 90, 84 + Math.sin((a * Math.PI) / 180) * 74]);
    polyStipple(c, dome, 900, r, (x, y) => 0.25 + 0.6 * Math.max(0, 1 - Math.abs(x - 70) / 100) * (0.6 + 0.4 * ((84 - y) / 74)));
    outline(c, dome, PAPER, 0.8, true);
    for (let k = 1; k < 5; k++) { const x = 5 + k * 36; line(c, x, 84, x, 40 + Math.abs(k - 2.5) * 6, RED, 0.35); }
    line(c, 6, 84, 184, 84, RED, 0.8);
  });
  canvasTex(scene, "rtn_sea", 512, 170, (c, w, h) => {
    const r = rngf(111);
    c.fillStyle = PAPER;
    for (let row = 0; row < 11; row++) {
      const y0 = 6 + row * 14, amp = 2 + row * 0.5, k = 2 + (row % 3);
      const density = Math.max(0.15, 1 - row * 0.08);
      for (let x = 0; x < w; x += 2) {
        if (r() < density * 0.7) { c.globalAlpha = 0.3 + (1 - row / 11) * 0.7; dot(c, x, y0 + Math.sin((x / w) * Math.PI * 2 * k * 2 + row) * amp, 1.4); }
      }
    }
    c.globalAlpha = 1;
    line(c, 0, 3, w, 3, PAPER, 0.8);
  });
  canvasTex(scene, "rtn_vessel", 220, 80, (c) => {
    const r = rngf(121);
    const hull = [[4, 40], [216, 40], [196, 68], [24, 68]];
    const deck = [[120, 40], [196, 40], [196, 16], [130, 16]];
    const mast = [[150, 16], [154, 16], [154, 2], [150, 2]];
    polyStipple(c, hull, 600, r, () => 0.55); polyStipple(c, deck, 260, r, () => 0.5);
    [hull, deck, mast].forEach((p) => outline(c, p));
    line(c, 14, 48, 206, 48, RED, 0.9);
    line(c, 20, 56, 200, 56, RED, 0.4);
  });
}
