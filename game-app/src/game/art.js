import Phaser from "phaser";

export const NOIR = Object.freeze({
  field: 0x07080a,
  dossier: 0x0d0f12,
  raised: 0x141619,
  rule: 0x66625a,
  paper: 0xf0eadc,
  dim: 0xaaa59a,
  red: 0xd9483b,
  redHigh: 0xff7567,
  black: 0x020304,
});
export const PAPER_CSS = "#f0eadc";
export const RED_CSS = "#ff7567";
export const EASE = "Cubic.easeInOut";

function seeded(seed = 0x1a2b3c4d) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function canvasTexture(scene, key, width, height, draw) {
  if (scene.textures.exists(key)) return scene.textures.get(key);
  const texture = scene.textures.createCanvas(key, width, height);
  const context = texture.getContext();
  context.clearRect(0, 0, width, height);
  draw(context, width, height);
  texture.refresh();
  return texture;
}

export function ensureNoirTextures(scene) {
  canvasTexture(scene, "lp-stars-near", 512, 512, (context, width, height) => {
    const random = seeded(0x51a7);
    for (let index = 0; index < 230; index += 1) {
      const x = Math.floor(random() * width);
      const y = Math.floor(random() * height);
      const bright = random();
      context.fillStyle = `rgba(240,234,220,${0.25 + bright * 0.7})`;
      const size = bright > 0.94 ? 2 : 1;
      context.fillRect(x, y, size, size);
    }
  });
  canvasTexture(scene, "lp-stars-far", 512, 512, (context, width, height) => {
    const random = seeded(0xfa21);
    for (let index = 0; index < 130; index += 1) {
      const x = Math.floor(random() * width);
      const y = Math.floor(random() * height);
      context.fillStyle = `rgba(170,165,154,${0.15 + random() * 0.35})`;
      context.fillRect(x, y, 1, 1);
    }
  });
  canvasTexture(scene, "lp-grain", 128, 128, (context, width, height) => {
    const random = seeded(0x6a19);
    const image = context.createImageData(width, height);
    for (let index = 0; index < image.data.length; index += 4) {
      const value = Math.floor(random() * 255);
      image.data[index] = value;
      image.data[index + 1] = value;
      image.data[index + 2] = value;
      image.data[index + 3] = Math.floor(random() * 28);
    }
    context.putImageData(image, 0, 0);
  });
  canvasTexture(scene, "lp-dust", 8, 8, (context) => {
    const gradient = context.createRadialGradient(4, 4, 0, 4, 4, 4);
    gradient.addColorStop(0, "rgba(240,234,220,.8)");
    gradient.addColorStop(1, "rgba(240,234,220,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 8, 8);
  });
  canvasTexture(scene, "lp-terrain", 1024, 256, (context, width, height) => {
    const random = seeded(0x7e22a1);
    context.fillStyle = "#090a0c";
    context.beginPath();
    context.moveTo(0, height);
    context.lineTo(0, 118);
    for (let x = 0; x <= width; x += 32) {
      const y = 105 + Math.sin(x * 0.017) * 19 + random() * 20;
      context.lineTo(x, y);
    }
    context.lineTo(width, height);
    context.closePath();
    context.fill();
    context.strokeStyle = "rgba(240,234,220,.62)";
    context.lineWidth = 2;
    context.beginPath();
    for (let x = 0; x <= width; x += 16) {
      const y = 105 + Math.sin(x * 0.017) * 19;
      if (x === 0) context.moveTo(x, y); else context.lineTo(x, y);
    }
    context.stroke();
    for (let index = 0; index < 1700; index += 1) {
      const x = random() * width;
      const y = 125 + random() * (height - 125);
      const alpha = 0.06 + random() * 0.2;
      context.fillStyle = `rgba(240,234,220,${alpha})`;
      context.fillRect(x, y, random() > 0.85 ? 2 : 1, 1);
    }
  });
}

export function addSpaceBackground(scene, { near = true, far = true } = {}) {
  ensureNoirTextures(scene);
  scene.cameras.main.setBackgroundColor(NOIR.field);
  const width = scene.scale.width;
  const height = scene.scale.height;
  const layers = [];
  if (far) layers.push(scene.add.tileSprite(0, 0, width, height, "lp-stars-far").setOrigin(0).setScrollFactor(0.08).setDepth(-30));
  if (near) layers.push(scene.add.tileSprite(0, 0, width, height, "lp-stars-near").setOrigin(0).setScrollFactor(0.18).setDepth(-20));
  return layers;
}

export function updateParallax(layers, delta, multipliers = [0.006, 0.018]) {
  layers.forEach((layer, index) => {
    layer.tilePositionX += delta * (multipliers[index] ?? 0.01);
    layer.tilePositionY += delta * (multipliers[index] ?? 0.004) * 0.35;
  });
}

export function addFilmTreatment(scene, { grain = 0.055, vignette = true } = {}) {
  ensureNoirTextures(scene);
  const width = scene.scale.width;
  const height = scene.scale.height;
  const texture = scene.add.image(width / 2, height / 2, "lp-grain")
    .setDisplaySize(width, height)
    .setAlpha(grain)
    .setScrollFactor(0)
    .setDepth(900);
  if (vignette) {
    const shade = scene.add.graphics().setScrollFactor(0).setDepth(901);
    shade.fillStyle(NOIR.black, 0.18);
    shade.fillRect(0, 0, width, 18);
    shade.fillRect(0, height - 18, width, 18);
    shade.fillStyle(NOIR.black, 0.12);
    shade.fillRect(0, 0, 16, height);
    shade.fillRect(width - 16, 0, 16, height);
  }
  return texture;
}

export function drawEarth(scene, x, y, radius, { alpha = 1 } = {}) {
  const graphics = scene.add.graphics();
  graphics.fillStyle(0x111318, alpha);
  graphics.fillCircle(x, y, radius);
  graphics.lineStyle(2, NOIR.paper, 0.65 * alpha);
  graphics.beginPath();
  graphics.arc(x, y, radius, Phaser.Math.DegToRad(105), Phaser.Math.DegToRad(260), false);
  graphics.strokePath();
  graphics.lineStyle(1, NOIR.rule, 0.5 * alpha);
  for (let offset = -radius * 0.55; offset <= radius * 0.55; offset += radius * 0.22) {
    graphics.beginPath();
    graphics.arc(x + offset * 0.25, y, radius * 0.82, Phaser.Math.DegToRad(80), Phaser.Math.DegToRad(280), false);
    graphics.strokePath();
  }
  graphics.lineStyle(1, NOIR.rule, 0.4 * alpha);
  graphics.strokeCircle(x, y, radius);
  return graphics;
}

export function drawMoon(scene, x, y, radius, { alpha = 1 } = {}) {
  const graphics = scene.add.graphics();
  graphics.fillStyle(0x17181a, alpha);
  graphics.fillCircle(x, y, radius);
  graphics.lineStyle(2, NOIR.paper, 0.5 * alpha);
  graphics.beginPath();
  graphics.arc(x, y, radius, Phaser.Math.DegToRad(195), Phaser.Math.DegToRad(340), false);
  graphics.strokePath();
  const random = seeded(91);
  for (let index = 0; index < 30; index += 1) {
    const angle = random() * Math.PI * 2;
    const distance = Math.sqrt(random()) * radius * 0.85;
    const craterX = x + Math.cos(angle) * distance;
    const craterY = y + Math.sin(angle) * distance;
    graphics.lineStyle(1, NOIR.rule, 0.48 * alpha);
    graphics.strokeCircle(craterX, craterY, 2 + random() * radius * 0.09);
  }
  return graphics;
}

export function drawSpacecraft(scene, x, y, scale = 1, { red = false } = {}) {
  const graphics = scene.add.graphics();
  graphics.setPosition(x, y);
  graphics.setScale(scale);
  graphics.fillStyle(NOIR.black, 1);
  graphics.lineStyle(2, NOIR.paper, 0.9);
  graphics.beginPath();
  graphics.moveTo(-62, 12);
  graphics.lineTo(-35, -12);
  graphics.lineTo(18, -16);
  graphics.lineTo(44, -5);
  graphics.lineTo(66, 0);
  graphics.lineTo(43, 9);
  graphics.lineTo(18, 15);
  graphics.lineTo(-35, 14);
  graphics.closePath();
  graphics.fillPath();
  graphics.strokePath();
  graphics.lineStyle(1, NOIR.dim, 0.8);
  graphics.strokeRect(-27, -23, 30, 10);
  graphics.lineBetween(-44, 14, -56, 28);
  graphics.lineBetween(24, 15, 38, 29);
  graphics.fillStyle(NOIR.paper, 0.85);
  graphics.fillTriangle(66, 0, 82, -4, 82, 4);
  if (red) {
    graphics.fillStyle(NOIR.red, 1);
    graphics.fillRect(-15, -3, 12, 5);
  }
  return graphics;
}

export function drawLander(scene, x, y, scale = 1) {
  const graphics = scene.add.graphics();
  graphics.setPosition(x, y);
  graphics.setScale(scale);
  graphics.fillStyle(NOIR.black, 1);
  graphics.lineStyle(2, NOIR.paper, 0.92);
  graphics.beginPath();
  graphics.moveTo(-26, -24);
  graphics.lineTo(26, -24);
  graphics.lineTo(32, 4);
  graphics.lineTo(18, 20);
  graphics.lineTo(-18, 20);
  graphics.lineTo(-32, 4);
  graphics.closePath();
  graphics.fillPath();
  graphics.strokePath();
  graphics.fillStyle(NOIR.paper, 0.8);
  graphics.fillRect(-18, -16, 36, 6);
  graphics.lineStyle(2, NOIR.dim, 1);
  graphics.lineBetween(-24, 17, -40, 34);
  graphics.lineBetween(24, 17, 40, 34);
  graphics.lineBetween(-44, 35, -34, 35);
  graphics.lineBetween(34, 35, 46, 35);
  graphics.lineStyle(1, NOIR.red, 1);
  graphics.lineBetween(0, -25, 0, -40);
  graphics.strokeCircle(0, -42, 3);
  return graphics;
}

export function createAstronaut(scene, x, y, scale = 1) {
  const container = scene.add.container(x, y);
  const shadow = scene.add.graphics();
  shadow.fillStyle(NOIR.black, 0.55);
  shadow.fillEllipse(0, 28 * scale, 36 * scale, 10 * scale);
  const torso = scene.add.graphics();
  torso.fillStyle(NOIR.dossier, 1);
  torso.lineStyle(2, NOIR.paper, 0.95);
  torso.fillRoundedRect(-12 * scale, -16 * scale, 24 * scale, 32 * scale, 4 * scale);
  torso.strokeRoundedRect(-12 * scale, -16 * scale, 24 * scale, 32 * scale, 4 * scale);
  const helmet = scene.add.graphics();
  helmet.fillStyle(NOIR.black, 1);
  helmet.lineStyle(2, NOIR.paper, 1);
  helmet.fillCircle(0, -27 * scale, 13 * scale);
  helmet.strokeCircle(0, -27 * scale, 13 * scale);
  helmet.lineStyle(2, NOIR.dim, 1);
  helmet.beginPath();
  helmet.arc(0, -27 * scale, 9 * scale, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(340), false);
  helmet.strokePath();
  const backpack = scene.add.graphics();
  backpack.fillStyle(NOIR.raised, 1);
  backpack.lineStyle(1, NOIR.rule, 1);
  backpack.fillRect(-18 * scale, -12 * scale, 6 * scale, 22 * scale);
  backpack.strokeRect(-18 * scale, -12 * scale, 6 * scale, 22 * scale);
  const legLeft = scene.add.graphics();
  legLeft.lineStyle(5 * scale, NOIR.paper, 0.92);
  legLeft.lineBetween(-6 * scale, 14 * scale, -8 * scale, 30 * scale);
  const legRight = scene.add.graphics();
  legRight.lineStyle(5 * scale, NOIR.paper, 0.92);
  legRight.lineBetween(6 * scale, 14 * scale, 8 * scale, 30 * scale);
  const armLeft = scene.add.graphics();
  armLeft.lineStyle(4 * scale, NOIR.paper, 0.9);
  armLeft.lineBetween(-12 * scale, -8 * scale, -21 * scale, 7 * scale);
  const armRight = scene.add.graphics();
  armRight.lineStyle(4 * scale, NOIR.paper, 0.9);
  armRight.lineBetween(12 * scale, -8 * scale, 21 * scale, 7 * scale);
  container.add([shadow, backpack, legLeft, legRight, armLeft, armRight, torso, helmet]);
  container.parts = { shadow, torso, helmet, backpack, legLeft, legRight, armLeft, armRight };
  container.walk = 0;
  return container;
}

export function animateAstronaut(astronaut, amount) {
  astronaut.walk += amount;
  const swing = Math.sin(astronaut.walk) * 0.45;
  astronaut.parts.legLeft.rotation = swing;
  astronaut.parts.legRight.rotation = -swing;
  astronaut.parts.armLeft.rotation = -swing * 0.8;
  astronaut.parts.armRight.rotation = swing * 0.8;
  astronaut.y += Math.abs(Math.sin(astronaut.walk)) * -0.25;
}

export function addDust(scene, x, y, { quantity = 18, speed = 35, alpha = 0.35, depth = 20 } = {}) {
  ensureNoirTextures(scene);
  if (scene.controller?.reduceMotion) return null;
  const particles = scene.add.particles(x, y, "lp-dust", {
    x: { min: -45, max: 45 },
    y: { min: -8, max: 8 },
    speedX: { min: -speed, max: speed },
    speedY: { min: -speed * 0.6, max: -4 },
    lifespan: { min: 500, max: 1300 },
    scale: { start: 0.8, end: 0.1 },
    alpha: { start: alpha, end: 0 },
    quantity,
    frequency: 90,
    blendMode: Phaser.BlendModes.NORMAL,
  });
  particles.setDepth(depth);
  return particles;
}

export function drawDossierRule(scene, x, y, width, label) {
  const graphics = scene.add.graphics();
  graphics.lineStyle(1, NOIR.rule, 0.8);
  graphics.lineBetween(x, y, x + width, y);
  graphics.fillStyle(NOIR.red, 1);
  graphics.fillRect(x, y - 2, 46, 4);
  if (label) {
    scene.add.text(x, y - 25, label, {
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: "12px",
      color: PAPER_CSS,
      letterSpacing: 2,
    });
  }
  return graphics;
}