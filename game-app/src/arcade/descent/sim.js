// Presentation-only lander integrator for ArcadeDescentScene.
// It never computes resources or outcomes. It only produces bounded 0..100
// performance numbers and behavior tags; Blood decides everything else.
export const clamp = (value, low = 0, high = 100) => Math.max(low, Math.min(high, value));
export const lerp = (a, b, t) => a + (b - a) * t;
export const GRAVITY = 8;
export const THRUST = 26;
export const MAX_VY = 170;
export const PADS = Object.freeze({
  primary: Object.freeze({ key: "primary", x: -380, width: 90, label: "PRIMARY" }),
  alternate: Object.freeze({ key: "alternate", x: 470, width: 70, label: "ALTERNATE" }),
});
// Simulated radar altitude at which each Blood beat's flight zone begins.
export const ZONE_TOP = Object.freeze({ 1: 12000, 2: 11400, 3: 9000, 4: 6600, 5: 3600, 6: 1200 });
export const ZONE_FLOOR = Object.freeze({ 1: 11400, 2: 9000, 3: 6600, 4: 3600, 5: 1200, 6: 0 });
export const START_VY = Object.freeze({ 1: 45, 2: 115, 3: 125, 4: 120, 5: 95, 6: 60 });
export const BAND = Object.freeze({ 2: [110, 150], 5: [70, 110] });
export const BEAT_COPY = Object.freeze({
  1: ["TARGET", "Fly over a landing pad. The pad you reach is the one you commit."],
  2: ["BRAKING", "Hold vertical speed in the lit band. Low end = conservative, high end = efficient."],
  3: ["HAZARD", "A boulder field lies under your track. Divert, or press E to scan."],
  4: ["APPROACH DRIFT", "Null your horizontal speed and line up with the pad."],
  5: ["DUST", "Hold a slow, steady descent rate inside the lit band. Slower = reduce rate."],
  6: ["TOUCHDOWN", "Follow the safe-speed marker down. Land level on the pad."],
});
const hash = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
function noise(x) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u;
}
export function terrainHeight(x, seedOffset = 0) {
  let h = (noise(x / 90 + seedOffset) - 0.5) * 40 + (noise(x / 23 + 50 + seedOffset) - 0.5) * 10;
  for (const pad of Object.values(PADS)) {
    const d = Math.abs(x - pad.x) - pad.width / 2;
    if (d < 28) {
      const t = clamp(d / 28, 0, 1);
      h = lerp(0, h, t * t * (3 - 2 * t));
    }
  }
  return h;
}
export function makeField(centerX, seedOffset = 0) {
  const boulders = [];
  for (let i = 0; i < 11; i += 1) {
    const jitter = hash(i * 7 + seedOffset * 3 + 1);
    const bx = centerX - 70 + i * 14 + (jitter - 0.5) * 4;
    const radius = 7 + hash(i * 13 + 5 + seedOffset) * 5;
    if (Object.values(PADS).some((pad) => Math.abs(bx - pad.x) < pad.width / 2 + 12)) continue;
    boulders.push({ x: bx, r: radius, seed: i });
  }
  return { center: centerX, half: 70, boulders };
}
export function safeSpeed(alt) {
  if (alt < 40) return 1.5 + alt * 0.05;
  return 3.5 + 0.9 * Math.sqrt((alt - 40) * 20);
}
export class DescentSim {
  constructor() { this.seedOffset = 0; this.init({ beat: 1, padKey: "primary" }); }
  // Start (or resume) at a Blood beat. All state is rebuilt from the beat + chosen pad.
  init({ beat, padKey = "primary", seedOffset = this.seedOffset }) {
    this.seedOffset = seedOffset;
    this.padKey = padKey;
    const pad = PADS[padKey];
    const behind = { 1: null, 2: 300, 3: 260, 4: 120, 5: 40, 6: 8 }[beat];
    this.x = behind === null ? lerp(PADS.primary.x, PADS.alternate.x, 0.5) : pad.x - behind;
    this.alt = ZONE_TOP[beat];
    this.vx = 0;
    this.vy = START_VY[beat];
    this.th = 0;
    this.hold = false;
    this.contact = false;
    this.thrustNow = 0;
    this.touchdown = null;
    this.beginBeat(beat);
  }
  get pad() { return PADS[this.padKey]; }
  beginBeat(beat) {
    this.beat = beat;
    this.hold = false;
    this.t = 0;
    this.bandT = 0;
    this.thrustT = 0;
    this.rotT = 0;
    this.driftSum = 0;
    this.vySum = 0;
    this.minClear = Infinity;
    this.startX = this.x;
    this.maxDisp = 0;
    this.field = beat === 3 ? makeField(this.x + 15, this.seedOffset) : (this.field ?? makeField(this.x + 15, this.seedOffset));
    this.scanned = false;
  }
  // Fraction 0..1 of the current beat's altitude zone already flown.
  zoneProgress() {
    const top = ZONE_TOP[this.beat];
    const floor = ZONE_FLOOR[this.beat];
    return clamp((top - this.alt) / (top - floor), 0, 1) / 1;
  }
  overallProgress() { return clamp((12000 - this.alt) / 12000, 0, 1) / 1; }
  limit() {
    if (this.beat === 6) return safeSpeed(this.alt) + 3;
    return { 1: 90, 2: BAND[2][1], 3: 165, 4: 140, 5: BAND[5][1] }[this.beat] ?? 150;
  }
  step(dt, input, assist) {
    if (this.hold || this.contact) { this.thrustNow = 0; return null; }
    let thr = input.thrust ? 1 : 0;
    const rot = input.rot ?? 0;
    if (assist) {
      if (Math.abs(rot) < 0.05) this.th -= this.th * Math.min(1, 2.8 * dt);
      if (!input.thrust && this.vy > this.limit()) thr = 0.7;
    }
    this.th = clamp(this.th + rot * 2.1 * dt, -1.1, 1.1);
    this.vy = clamp(this.vy + (GRAVITY - THRUST * Math.cos(this.th) * thr) * dt, -15, MAX_VY);
    this.vx += THRUST * Math.sin(this.th) * thr * dt;
    if (assist && this.beat >= 4) this.vx *= Math.exp(-0.25 * dt);
    this.x += this.vx * dt;
    this.alt -= this.vy * dt;
    this.thrustNow = thr;
    this.t += dt;
    this.thrustT += thr * dt;
    this.rotT += Math.abs(rot) * dt;
    this.driftSum += Math.abs(this.vx) * dt;
    this.vySum += this.vy * dt;
    this.maxDisp = Math.max(this.maxDisp, Math.abs(this.x - this.startX));
    const band = BAND[this.beat];
    if (band && this.vy >= band[0] && this.vy <= band[1]) this.bandT += dt;
    if (this.beat === 3 && this.zoneProgress() > 0.7) {
      for (const b of this.field.boulders) this.minClear = Math.min(this.minClear, Math.abs(this.x - b.x) - b.r - 5);
    }
    const floor = ZONE_FLOOR[this.beat];
    if (this.beat === 6) {
      if (this.alt <= 0) {
        this.alt = 0;
        this.contact = true;
        this.touchdown = this.landingScore();
        return "contact";
      }
    } else if (this.alt <= floor) {
      this.alt = floor;
      this.hold = true;
      return "zone";
    }
    return null;
  }
  landingScore() {
    const padErr = Math.abs(this.x - this.pad.x);
    const soft = clamp(100 * (1 - Math.max(0, this.vy - 3) / 17));
    const side = clamp(100 * (1 - Math.max(0, Math.abs(this.vx) - 1) / 9));
    const tilt = clamp(100 * (1 - Math.max(0, Math.abs(this.th) - 0.08) / 0.4));
    const accuracy = clamp(100 * (1 - Math.max(0, padErr - 8) / 70));
    return {
      soft, side, tilt, accuracy,
      quality: Math.round(clamp(0.45 * soft + 0.2 * accuracy + 0.15 * side + 0.2 * tilt)),
    };
  }
  // Per-beat summary used to pick a Blood action and its 0..100 quality.
  metrics() {
    const t = Math.max(0.1, this.t);
    const band = clamp((this.bandT / Math.max(0.1, this.t - 6)) * 100);
    const padKey = this.nearestPad().key;
    const clearance = Number.isFinite(this.minClear) ? this.minClear : 0;
    return {
      beat: this.beat,
      padKey,
      bandQuality: Math.round(band),
      duty: this.thrustT / t,
      avgVy: this.vySum / t,
      activity: this.rotT / t,
      avgDrift: this.driftSum / t,
      displacement: this.maxDisp,
      scanned: this.scanned,
      clearance,
      clearanceQuality: Math.round(clamp((clearance / 30) * 100)),
      driftQuality: Math.round(clamp(100 - (this.driftSum / t) * 6 - Math.min(30, Math.abs(this.x - this.pad.x) * 0.15))),
    };
  }
  nearestPad() {
    return Math.abs(this.x - PADS.primary.x) <= Math.abs(this.x - PADS.alternate.x) ? PADS.primary : PADS.alternate;
  }
}
// Perfect input for testAutoplay(): reads the sim only, never Blood.
export function autopilotInput(sim, aimPad = "primary") {
  const pad = PADS[aimPad];
  let aimX = pad.x;
  if (sim.beat === 3) {
    const side = Math.sign(pad.x - sim.field.center) || 1;
    aimX = sim.field.center + side * (sim.field.half + 70);
  }
  const vyd = sim.beat === 6 ? safeSpeed(sim.alt) : { 1: 95, 2: 114, 3: 125, 4: 120, 5: 76 }[sim.beat];
  const close = sim.beat === 6 && sim.alt < 120;
  const cap = close ? 3 : sim.beat === 5 ? 9 : sim.beat === 3 ? 30 : 22;
  const vxd = clamp((aimX - sim.x) * (close ? 0.1 : 0.12), -cap, cap);
  let thd = clamp((vxd - sim.vx) * 0.18, -0.45, 0.45);
  if (sim.beat === 6 && sim.alt < 60 && Math.abs(sim.vx) < 1.5) thd = 0;
  const rot = clamp((thd - sim.th) * 4, -1, 1);
  const aligned = Math.abs(sim.th - thd) < 0.2;
  const needLateral = Math.abs(vxd - sim.vx) > 1.5 && Math.sign(thd) === Math.sign(vxd - sim.vx) && Math.abs(sim.th) > 0.12;
  const thrust = aligned && (sim.vy > vyd || (needLateral && sim.vy > vyd - (sim.beat === 3 ? 45 : 15)));
  return { rot, thrust };
}
