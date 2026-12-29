// Presentation-side toy physics for the return sequence. Nothing here touches
// Blood resources or outcomes: each stage only yields a bounded 0..100 quality.
export const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const DEG = Math.PI / 180;
export const wrap180 = (a) => { a = (a + 180) % 360; if (a < 0) a += 360; return a - 180; };

/* ---------------- Stage 0: ascent ---------------- */
export const ASC = { timeScale: 13, gm: 1.62, aMax: 4.6, orbitV: 1680, goalAlt: 9500, goalVx: 1580, fuelRate: 0.0145, pitchRate: 34 };
export function idealPitch(alt) { return 6 + 86 * Math.pow(clamp(alt / 7000, 0, 1), 0.5); }
export function ascentInit() {
  return { alt: 0, vy: 0, vx: 0, dist: 0, pitch: 0, throttle: 0, fuel: 1, t: 0, errSum: 0, burnT: 0, airborne: false, status: "run" };
}
export function ascentStep(s, inp, dt, o = {}) {
  if (s.status !== "run") return s;
  const k = (o.timeScale ?? ASC.timeScale) * (o.slow ?? 1);
  const sdt = dt * k;
  s.t += dt;
  s.throttle = inp.full ? 1 : clamp(s.throttle + (inp.throttleDelta ?? 0) * 0.9 * dt, 0, 1);
  s.pitch = clamp(s.pitch + (inp.pitchCmd ?? 0) * ASC.pitchRate * dt, -10, 95);
  const thr = (s.fuel > 0 || o.infinite) ? s.throttle : 0;
  const a = ASC.aMax * thr;
  const rad = s.pitch * DEG;
  const gEff = Math.max(0, ASC.gm * (1 - (s.vx / ASC.orbitV) ** 2));
  s.vy += (a * Math.cos(rad) - gEff) * sdt;
  s.vx += a * Math.sin(rad) * sdt;
  s.alt += s.vy * sdt;
  s.dist += s.vx * sdt;
  if (!o.infinite) s.fuel = Math.max(0, s.fuel - thr * ASC.fuelRate * dt);
  if (thr > 0.05) { s.errSum += Math.abs(s.pitch - idealPitch(s.alt)) * dt; s.burnT += dt; }
  if (s.alt > 30) s.airborne = true;
  if (s.alt <= 0) {
    if (s.airborne && s.vy < -8) { s.status = "crash"; }
    s.alt = 0; if (s.vy < 0) s.vy = 0;
  }
  const gAlt = o.goalAlt ?? ASC.goalAlt, gVx = o.goalVx ?? ASC.goalVx;
  if (s.alt >= gAlt && s.vx >= gVx && Math.abs(s.vy) < 150) s.status = "orbit";
  else if (s.fuel <= 0 && !o.infinite && thr === 0 && s.status === "run") s.status = "fuel";
  return s;
}
export function ascentQuality(s) {
  const err = s.errSum / Math.max(1, s.burnT);
  return Math.round(clamp(100 - err * 1.8 - Math.max(0, 0.45 - s.fuel) * 70));
}
export function ascentAutopilot(s) {
  const err = idealPitch(s.alt) - s.pitch;
  return { full: true, pitchCmd: clamp(err / 4, -1, 1) };
}

/* ---------------- Stage 1: rendezvous ---------------- */
export const RDV = { portTol: 15, speedMax: 24, angMax: 12, rateMax: 0.35, accel: 38, rot: 3.2, fuel: 100 };
export function rdvInit() {
  return { x: -270, y: 96, vx: 14, vy: -7, ang: 38, w: 0, fuel: RDV.fuel, t: 0, collisions: 0, fuelUsed: 0, status: "run", worstSpeed: 0, worstAng: 0, quality: null };
}
// inp: fwd (-1..1 along nose), side (-1..1 starboard), rot (-1..1 CW on screen), damp bool
export function rdvStep(s, inp, dt, o = {}) {
  if (s.status !== "run") return s;
  s.t += dt;
  const tol = o.tol ?? 1;
  const infinite = o.infinite;
  let fwd = inp.fwd ?? 0, side = inp.side ?? 0, rot = inp.rot ?? 0;
  if (inp.damp) {
    const sp = Math.hypot(s.vx, s.vy);
    const ang = s.ang * DEG;
    const lf = s.vx * Math.cos(ang) + s.vy * Math.sin(ang);
    const ls = -s.vx * Math.sin(ang) + s.vy * Math.cos(ang);
    fwd = clamp(-lf / 6, -1, 1); side = clamp(-ls / 6, -1, 1); rot = clamp(-s.w / 0.6, -1, 1);
    if (sp < 0.2) { fwd = 0; side = 0; }
  }
  const cost = (Math.abs(fwd) + Math.abs(side)) * 5 + Math.abs(rot) * 1.5;
  if (s.fuel <= 0 && !infinite) { fwd = side = rot = 0; }
  else if (!infinite) { s.fuel = Math.max(0, s.fuel - cost * dt); s.fuelUsed += cost * dt; }
  const a = s.ang * DEG;
  const ax = (Math.cos(a) * fwd - Math.sin(a) * side) * RDV.accel;
  const ay = (Math.sin(a) * fwd + Math.cos(a) * side) * RDV.accel;
  s.vx += ax * dt; s.vy += ay * dt;
  s.w += rot * RDV.rot * dt;
  s.ang = wrap180(s.ang + s.w * (180 / Math.PI) * dt);
  s.x += s.vx * dt; s.y += s.vy * dt;
  const speed = Math.hypot(s.vx, s.vy);
  const angErr = Math.abs(wrap180(s.ang - 0));
  const dist = Math.hypot(s.x, s.y);
  // Orbiter hull: keep-out box behind the port, solid at x>0.
  if (s.x > -4 && dist > RDV.portTol * 1.6) { s.x = -4; s.vx = -Math.abs(s.vx) * 0.5; s.collisions++; }
  const lim = 330;
  if (Math.abs(s.x) > lim) { s.x = Math.sign(s.x) * lim; s.vx *= -0.3; }
  if (Math.abs(s.y) > 200) { s.y = Math.sign(s.y) * 200; s.vy *= -0.3; }
  if (dist < RDV.portTol * tol) {
    const ok = speed < RDV.speedMax * tol && angErr < RDV.angMax * tol && Math.abs(s.w) < RDV.rateMax * tol * 1.4 && s.x < 2;
    if (ok) {
      s.status = "docked";
      s.worstSpeed = speed; s.worstAng = angErr;
      s.quality = Math.round(clamp(100 - speed * 1.1 - angErr * 1.4 - Math.abs(s.w) * 18 - s.collisions * 9 - Math.min(20, s.fuelUsed * 0.12)));
    } else if (dist < RDV.portTol * tol * 0.7) {
      // Hard contact: bounce back.
      s.collisions++;
      const nx = s.x / (dist || 1), ny = s.y / (dist || 1);
      s.vx = nx * 22 + s.vx * 0.2; s.vy = ny * 22 + s.vy * 0.2; s.w *= 0.3;
      s.bump = 1;
    }
  }
  if (s.fuel <= 0 && !infinite && speed < 0.5 && s.status === "run" && dist > RDV.portTol) s.status = "fuel";
  return s;
}
export function rdvAutopilot(s) {
  const a = s.ang * DEG;
  // Latch the final approach so the autopilot never backs out again once it is lined up.
  if (!s.apprch && s.x >= -90 && Math.abs(s.y) <= 12) s.apprch = true;
  const far = !s.apprch;
  const tx = far ? -70 : -2;
  let dax = 1.1 * (tx - s.x) - 2.2 * s.vx;
  let day = 1.1 * (0 - s.y) - 2.2 * s.vy;
  const m = Math.hypot(dax, day), lim = RDV.accel * 0.9;
  if (m > lim) { dax *= lim / m; day *= lim / m; }
  const fwd = clamp((dax * Math.cos(a) + day * Math.sin(a)) / RDV.accel, -1, 1);
  const side = clamp((-dax * Math.sin(a) + day * Math.cos(a)) / RDV.accel, -1, 1);
  const rot = clamp(-(wrap180(s.ang) * DEG) * 1.2 - s.w * 1.5, -1, 1);
  return { fwd, side, rot };
}

/* ---------------- Stage 2: TEI ---------------- */
export const TEI = { R: 70, vc: 60, burn: 18, fuel: 3.0, earthAng: -14 * DEG, exitR: 4 * 70 };
TEI.gm = TEI.vc * TEI.vc * TEI.R;
export function teiInit() {
  return { x: -TEI.R * Math.cos(0.5), y: TEI.R * Math.sin(0.5), vx: 0, vy: 0, fuel: TEI.fuel, t: 0, burning: false, burned: 0, status: "run", quality: null, init: false };
}
export function teiOrbitState(s, angle) {
  // Counter-clockwise (on screen: y down, so clockwise visually is +angle) circular orbit.
  s.x = TEI.R * Math.cos(angle); s.y = TEI.R * Math.sin(angle);
  s.vx = -TEI.vc * Math.sin(angle); s.vy = TEI.vc * Math.cos(angle);
  s.init = true;
  return s;
}
function grav(x, y) { const r2 = x * x + y * y, r = Math.sqrt(r2); const k = -TEI.gm / (r2 * r); return [k * x, k * y]; }
export function teiStep(s, burn, dt) {
  if (s.status !== "run") return s;
  s.t += dt;
  const r = Math.hypot(s.x, s.y);
  if (r < TEI.R * 0.55) { s.status = "crash"; return s; }
  let [ax, ay] = grav(s.x, s.y);
  s.burning = false;
  if (burn && s.fuel > 0) {
    const sp = Math.hypot(s.vx, s.vy) || 1;
    ax += TEI.burn * s.vx / sp; ay += TEI.burn * s.vy / sp;
    s.fuel = Math.max(0, s.fuel - dt); s.burned += dt; s.burning = true;
  }
  s.vx += ax * dt; s.vy += ay * dt; s.x += s.vx * dt; s.y += s.vy * dt;
  if (Math.hypot(s.x, s.y) >= TEI.exitR) {
    s.status = "exit";
    s.errDeg = Math.abs(wrap180((Math.atan2(s.y, s.x) - TEI.earthAng) / DEG));
    s.quality = Math.round(clamp(100 - s.errDeg * 1.9 - Math.max(0, s.burned - 1.9) * 8));
  } else if (s.fuel <= 0 && Math.hypot(s.vx, s.vy) < Math.SQRT2 * TEI.vc * 0.92 && !s.burning && r < TEI.R * 3.5 && s.t > 1) {
    // Out of fuel and still bound: only a clean failure if energy is negative.
    const energy = 0.5 * (s.vx * s.vx + s.vy * s.vy) - TEI.gm / r;
    if (energy < -50) s.status = "bound";
  }
  return s;
}
export function teiPredict(s, steps = 900, dt = 1 / 60) {
  const p = { x: s.x, y: s.y, vx: s.vx, vy: s.vy };
  const pts = [[p.x, p.y]];
  for (let i = 0; i < steps; i++) {
    const [ax, ay] = grav(p.x, p.y);
    p.vx += ax * dt; p.vy += ay * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (i % 3 === 0) pts.push([p.x, p.y]);
    const r = Math.hypot(p.x, p.y);
    if (r < TEI.R * 0.55) break;
    if (r >= TEI.exitR) { pts.push([p.x, p.y]); return { pts, exit: true, errDeg: Math.abs(wrap180((Math.atan2(p.y, p.x) - TEI.earthAng) / DEG)) }; }
  }
  return { pts, exit: false, errDeg: null };
}
// Offline search (test autoplay only): best burn delay/duration from a given state.
export const TEI_DT = 1 / 120;
function teiTrial(start, delay, dur, maxT = 24) {
  const s = { ...start };
  const t0 = s.t;
  for (let i = 0; i * TEI_DT < maxT && s.status === "run"; i++) {
    const t = i * TEI_DT;
    teiStep(s, t >= delay && t < delay + dur, TEI_DT);
  }
  s.t -= t0;
  return s;
}
export function teiPlan(start) {
  const base = start ?? teiOrbitState(teiInit(), 0.5);
  let best = null;
  const consider = (delay, dur) => {
    const r = teiTrial(base, delay, dur);
    if (r.status === "exit" && (!best || r.quality > best.quality)) best = { delay, dur, quality: r.quality };
  };
  for (let delay = 0; delay < 7.6; delay += 0.1) {
    for (let dur = 0.8; dur <= 2.4; dur += 0.1) consider(delay, dur);
  }
  if (best) {
    const c = { ...best };
    for (let d = -0.1; d <= 0.1; d += 0.02) for (let u = -0.1; u <= 0.1; u += 0.02) consider(Math.max(0, c.delay + d), Math.max(0.5, c.dur + u));
  }
  return best;
}

/* ---------------- Stage 3: entry ---------------- */
export const ENT = { duration: 22, hw: 0.15, gLimit: 6.5 };
export const gBase = (p) => 1.5 + 7 * Math.exp(-(((p - 0.5) / 0.17) ** 2));
export const heatProfile = (p) => 0.3 + Math.exp(-(((p - 0.42) / 0.2) ** 2));
export const centerline = (p) => 0.7 * Math.sin(p * 12.2 + 0.4) * (0.55 + 0.45 * Math.sin(p * 3.1 + 1)) ;
export function entryInit() {
  return { p: 0, x: centerline(0), vx: 0, u: 0, heat: 0, g: 1.5, maxG: 0, inside: 0, total: 0, overG: 0, t: 0, status: "run", quality: null };
}
export function entryStep(s, inp, dt, o = {}) {
  if (s.status !== "run") return s;
  const hw = ENT.hw * (o.tol ?? 1);
  s.t += dt;
  s.u += (clamp(inp.lift ?? 0, -1, 1) - s.u) * Math.min(1, dt * 4);
  const wind = (0.35 * Math.sin(s.t * 1.7) + 0.2 * Math.sin(s.t * 4.1)) * (o.wind ?? 1);
  s.vx += (2.8 * (inp.x ?? 0) - 1.9 * s.vx + wind) * dt;
  s.x = clamp(s.x + s.vx * dt, -1.05, 1.05);
  const rate = (1 / ENT.duration) * (1 - 0.25 * s.u) * (o.slow ?? 1);
  s.p = Math.min(1, s.p + rate * dt);
  const c = centerline(s.p);
  const inside = Math.abs(s.x - c) <= hw;
  s.inside += inside ? dt : 0; s.total += dt; s.insideNow = inside;
  s.g = gBase(s.p) * (1 - 0.5 * s.u) + 0.6 * Math.abs(s.vx);
  s.maxG = Math.max(s.maxG, s.g);
  if (s.g > ENT.gLimit) s.overG += dt;
  s.heat = clamp(s.heat + heatProfile(s.p) * (inside ? 0.011 : 0.05) * (1 + 0.3 * s.u) * dt * (o.heatK ?? 1), 0, 1);
  if (s.p >= 1) {
    const inFrac = s.inside / Math.max(0.1, s.total);
    s.quality = Math.round(clamp(100 * (0.65 * inFrac + 0.2 * (1 - s.heat) + 0.15 * (1 - clamp((s.overG / Math.max(1, s.total)) * 5, 0, 1)))));
    s.status = "done";
  }
  return s;
}
export function entryAutopilot(s) {
  const c = centerline(Math.min(1, s.p + 0.02));
  const x = clamp(3.2 * (c - s.x) - 1.0 * s.vx, -1, 1);
  const gb = gBase(s.p);
  const lift = clamp((1 - ENT.gLimit * 0.92 / gb) / 0.5, -0.3, 1);
  return { x, lift };
}
