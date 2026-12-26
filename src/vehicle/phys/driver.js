// Test drivers for the arcade car: a fast one and a drifting one. Pure logic, no DOM: tools/bot.mjs, tools/arcade_bot.mjs and the page can all use them.
//   const d = new Racer(B, { k: 0.9 });          B = buildCircuit(def, ctx) of src/game/circuits.js (or lineOf(points))
//   every frame: input.override(d.drive(vehicle.state, circuitWet))   -> {throttle, brake, steer, handbrake, boost}; d.s = metres along the lap, d.off = metres right of the racing line
// k = how much of the car the driver uses: 1 = close to the limit, 0.9 = a good player, 0.75 = careful. boost: () => bar 0..1, or false.
import { ARCADE, REAL, REAL_DRIFT, spec } from './spec.js'; import { lockAt } from './race.js';
/** how the drifter handles the two slides: DRIFT on drift circuits (ARCADE.show), RACE everywhere else. grip, lo, hi = sideways grip of a slide at a touch of the wheel and at full lock; keep = holds the slide while the corner lasts; hand = no handbrake above this angle; l0, l1 = where the slide starts before a corner; a0, a1 = how far ahead it looks while sliding; room = metres to the walls */
const slideOf = (D, o) => { const angle = D.angle ?? 0.7, wheel = D.wheel ?? 0.4, hi = angle + wheel, lo = angle * D.min * 0.01745 / 0.6 + wheel * 0.12; return { grip: D.grip, hi, lo, lat: hi / 1.1, l0: 4, l1: 0.42, ...o }; };
const RACE = slideOf(ARCADE.drift, { keep: 0, hand: 99, tap: false, a0: 3, a1: 0.42, room: 2.3 }), DRIFT = ARCADE.show ? slideOf(ARCADE.show, { keep: 0.15, hand: 12, tap: true, a0: 2.5, a1: 0.2, room: 2.3 }) : RACE;
const G = 9.81, clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/** what the arcade car can do, measured with `node src/vehicle/phys/node.mjs arcade`: m/s^2 sideways, braking, slide; the engine as a share of v */
export const HANDS = { lat: 13, brake: 14, slide: 8.2, acc: v => v < 14 ? 7.2 : v < 28 ? 5.6 : v < 40 ? 4.4 : v < 58 ? 3.2 : 0.5 };
/** speed along the line in m/s: corner speed, then the engine forwards and the brakes backwards. from = speed at the start, null = flying lap; engine = 99: what the bends and the brakes alone allow */
export function pace(B, { lat = HANDS.lat, brake = HANDS.brake * 0.72, vmax = 60, grip = 1, from = null, engine = 1 } = {}) {
  const { n, p, k, loop } = B, v = new Float32Array(n), J = i => loop ? (i % n + n) % n : clamp(i, 0, n - 1), seg = i => { const a = J(i) * 3, b = J(i + 1) * 3; return Math.hypot(p[b] - p[a], p[b + 2] - p[a + 2]) || 1e-3; };
  for (let i = 0; i < n; i++) { let c = 0; for (let j = -1; j <= 1; j++) c = Math.max(c, Math.abs(k[J(i + j)])); const slope = Math.abs(p[J(i + 3) * 3 + 1] - 2 * p[i * 3 + 1] + p[J(i - 3) * 3 + 1]) / (9 * B.step * B.step), dip = p[J(i + 3) * 3 + 1] + p[J(i - 3) * 3 + 1] < 2 * p[i * 3 + 1]; v[i] = Math.min(vmax, Math.sqrt(lat * grip / Math.max(1e-4, c)), dip && slope > 0.004 ? Math.sqrt(15 / slope) : 99); }        // over a crest the car must keep its feet on the ground
  let u = from ?? 15; for (let a = 0; a < (from === null ? 2 : 1); a++) for (let i = 0; i < n; i++) { u = Math.min(u, v[i]); if (from === null || a === 0) v[i] = Math.min(v[i], a === 0 && from === null ? v[i] : u); u = Math.sqrt(u * u + 2 * HANDS.acc(u) * engine * grip * seg(i)); }
  for (let a = 0; a < (loop ? 2 : 1); a++) for (let i = n - 1; i >= 0; i--) { if (!loop && i === n - 1) continue; const e = J(i + 1), g = (p[J(i + 2) * 3 + 1] - p[J(i - 2) * 3 + 1]) / (4 * B.step); const use = Math.min(1, v[e] * v[e] * Math.abs(k[e]) / (lat * grip)), a = brake * grip * Math.max(0.35, Math.sqrt(1 - use * use)); v[i] = Math.min(v[i], Math.sqrt(v[e] ** 2 + 2 * Math.max(3, a + G * g) * seg(i)));  /* what the bend uses the brakes cannot have */ } return v;
}
class Driver {
  constructor(B, opt = {}) { this.B = B; this.H = opt.H; this.k = opt.k ?? 0.9; this.boost = opt.boost ?? false; this.wet = opt.wet ?? 0; this.grip = 1 - ARCADE.wetLoss * this.wet; this.i = -1; this.s = 0; this.off = 0; this.lap = 0; this.held = 0; this.tries = 0; this.inp = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0 }; this.target = this.plan(); }
  plan() { return pace(this.B, { lat: HANDS.lat * this.k * this.k, brake: HANDS.brake * 0.8 * this.k, grip: this.grip, vmax: 72, engine: 99 }); }
  J(i) { const n = this.B.n; return this.B.loop ? (i % n + n) % n : clamp(i, 0, n - 1); }
  /** nearest point of the racing line, searched near the last one */
  locate(st) {
    const { p, n } = this.B, x = st.pos.x, z = st.pos.z; let m = -1, md = 1e9; const see = i => { const j = this.J(i), d = (p[j * 3] - x) ** 2 + (p[j * 3 + 2] - z) ** 2 + (Math.abs(p[j * 3 + 1] - st.pos.y) > 4 ? 900 : 0); if (d < md) { md = d; m = j; } };
    if (this.i >= 0) for (let i = this.i - 6; i <= this.i + 14; i++) see(i); if (m < 0 || md > 400) for (let i = 0; i < n; i++) see(i); if (this.i > n * 0.8 && m < n * 0.2) this.lap++; this.i = m; const a = this.J(m - 1) * 3, b = this.J(m + 1) * 3, dx = p[b] - p[a], dz = p[b + 2] - p[a + 2], l = Math.hypot(dx, dz) || 1, ox = x - p[m * 3], oz = z - p[m * 3 + 2]; this.hx = dx / l; this.hz = dz / l; this.off = -ox * this.hz + oz * this.hx; this.s = m * this.B.step + ox * this.hx + oz * this.hz;
  }
  at(d) { const { p, step } = this.B, u = this.i + d / step, i = Math.floor(u), f = u - i, a = this.J(i) * 3, b = this.J(i + 1) * 3; return [p[a] + (p[b] - p[a]) * f, p[a + 2] + (p[b + 2] - p[a + 2]) * f]; }
  /** curvature (1/m, + = right) that leads from the way the car travels to the line `look` metres ahead */
  bend(st, look, along) { const [x, z] = this.at(look), dx = x - st.pos.x, dz = z - st.pos.z, a = wrap(Math.atan2(dx, -dz) - along); return 2 * Math.sin(clamp(a, -1.5, 1.5)) / Math.max(3, Math.hypot(dx, dz)); }
  steerFor(c, v) { const aMax = G * ARCADE.muy * this.grip * 0.93 * (1 + ARCADE.down * v * v / G), most = Math.min(Math.tan(ARCADE.lock) / spec.wheelbase, aMax / Math.max(9, v * v)); return clamp(c / most, -1, 1); }
  pedals(st, want, o) { const e = want - st.speed; if (e > 0) o.throttle = clamp(0.25 + e * 0.5, 0, 1); else if (e < -0.6) o.brake = clamp(-e * 0.28, 0, 1); else o.throttle = 0.2; }
  stuck(st, o) { this.held = this.held > 60 || Math.abs(st.speed) < 1 ? this.held + 1 : 0; if (Math.abs(st.speed) > 12) this.tries = 0; if (this.held <= 60) return false; o.throttle = o.handbrake = o.boost = 0; o.brake = 1; o.steer = -o.steer; if (this.held > 120 + 40 * Math.min(4, this.tries)) { this.held = 0; this.tries++; } return true; }
}
/** follows the racing line as fast as the car allows */
export class Racer extends Driver {
  drive(st) {
    const o = this.inp; o.throttle = o.brake = o.steer = o.handbrake = o.boost = 0; this.locate(st); const v = Math.max(0, st.speed), a = st.heading * Math.PI / 180, look = 3.5 + v * 0.3, c = this.bend(st, look, a), T = this.target; o.steer = clamp(this.steerFor(c, v) + clamp((c * v - st.yawRate) * 0.08, -0.15, 0.15), -1, 1);
    const near = T[this.J(this.i + 1 + Math.round(v * 0.06 / this.B.step))], late = Math.max(0, Math.abs(this.off) - 0.7); this.pedals(st, Math.max(Math.min(near, 5), near - late * 1.5), o); if (st.drifting) { o.steer = Math.sign(st.driftAngle) * 0.35; o.throttle = Math.min(o.throttle, 0.4); }
    if (this.stuck(st, o)) return o; let free = 99; for (let d = 1; d < v * 1.3 / this.B.step; d++) free = Math.min(free, T[this.J(this.i + d)] - v); const bar = this.boost ? this.boost() : 0; this.on = bar > (this.on ? 0.02 : 0.2) && v > 8 && free > (this.on ? 1 : 5) && Math.abs(o.steer) < 0.6; if (this.on && o.throttle > 0.9) o.boost = 1; return o;
  }
}
/** what the realistic car can do, for a driver who uses all of it: m/s2 sideways and on the brakes, share of both lost in the wet, extra angle of the front wheels at the limit (rad), Nm of the engine, N on the driven tyres. First the sports car of the races, then the car of the drift circuits */
export const REAL_HANDS = { car: REAL, lat: 12, brake: 11.2, wet: REAL.wetLoss, down: REAL.down, under: 0.035, engine: 222, load: 5700 }, DRIFT_HANDS = { car: REAL_DRIFT, lat: 10.6, brake: 10.6, wet: REAL_DRIFT.wetLoss, down: REAL_DRIFT.down, under: 0.05, engine: 280, load: 6000 };
/** drives the racing car along the line: brakes late and in a straight line first, eases off the brake while turning in, waits with the throttle until the wheel opens. k = share of the grip used: 0.97 = near the limit, 0.9 = a good driver, 0.8 = careful */
export class RealRacer extends Driver {
  get can() { return this.B.kind === 'drift' ? DRIFT_HANDS : REAL_HANDS; }
  constructor(B, opt = {}) { super(B, opt); /** seconds the eyes are ahead of the car */ this.far = opt.far ?? 0.12; /** how firmly they come back to the line, 1/s */ this.firm = opt.firm ?? 3; /** 1 = the wheel is turned by keys (body.js: other lock) */ this.keys = opt.keys ?? 0; /** without traction control: share of the grip left over by the bend that the right foot asks for, 0 = never thinks of it */ this.feather = opt.feather ?? 0; this.grip = 1 - this.can.wet * this.wet; this.target = this.plan(); }
  /** corner speed, then braking backwards inside the friction circle, both with the slope of the road and what a crest takes away */
  plan() {
    const { n, p, k, loop, step } = this.B, v = new Float32Array(n), J = i => this.J(i), y = i => p[J(i) * 3 + 1], q = this.k ?? 0.9, grip = this.grip ?? 1, can = this.can, lat = can.lat * q * grip, brk = can.brake * q * grip, kv = new Float32Array(n), c = new Float32Array(n);
    for (let i = 0; i < n; i++) { for (let j = -1; j <= 1; j++) c[i] = Math.max(c[i], Math.abs(k[J(i + j)])); kv[i] = (y(i + 4) + y(i - 4) - 2 * y(i)) / (16 * step * step); }     // kv < 0: over a crest the tyres carry less
    for (let i = 0; i < n; i++) { const s = c[i] - lat * (kv[i] + can.down / G) / G; v[i] = Math.min(72, Math.sqrt(lat / Math.max(1e-4, s)), kv[i] < -0.004 ? Math.sqrt(8 / -kv[i]) : 99); }
    for (let a = 0; a < (loop ? 2 : 1); a++) for (let i = n - 1; i >= 0; i--) { if (!loop && i === n - 1) continue; const e = J(i + 1), use = Math.min(1, v[e] * v[e] * c[e] / lat), up = (y(i + 2) - y(i - 2)) / (4 * step); v[i] = Math.min(v[i], Math.sqrt(v[e] ** 2 + 2 * step * Math.max(1.5, brk * Math.sqrt(1 - use * use) * 0.92 + G * up))); } return v;
  }
  /** curvature to drive now: the bend of the line a moment ahead, averaged over a few metres, plus the way back onto it */
  follow(v, way) {
    const { k, step } = this.B, a = this.i + (1 + v * this.far) / step, n = Math.max(1, Math.round((2 + v * 0.1) / step)); let c = 0; for (let j = -n; j <= n; j++) c += k[this.J(Math.round(a) + j)]; c /= 2 * n + 1;
    const u = Math.max(5, v), e = wrap(way - Math.atan2(this.hx, -this.hz)), w = this.firm; return c - clamp(w * w * clamp(this.off, -2.5, 2.5) / (u * u) + 1.7 * w * Math.sin(clamp(e, -1, 1)) / u, -0.12, 0.12);
  }
  drive(st) {
    const o = this.inp; o.throttle = o.brake = o.steer = o.handbrake = o.boost = 0; this.locate(st); const v = Math.max(0, st.speed), L = spec.wheelbase, T = this.target, way = v > 2 ? Math.atan2(st.vel.x, -st.vel.z) : st.heading * Math.PI / 180, c = this.follow(v, way), can = this.can, top = can.lat * this.grip * (1 + can.down * v * v / G);
    // wheel angle for that bend: geometry, plus what the front tyres need more than the rear ones, plus a correction by the turn the car really makes
    const use = clamp(c * v * v / top, -1, 1), lim = lockAt(v, this.grip, can.car, this.keys), tail = v > 3 ? Math.atan2(Math.tan(st.driftAngle * Math.PI / 180) * v - st.yawRate * spec.axleRear, v) : 0; o.steer = this.wheel ? this.wheel(c, v, st) : clamp((L * c + can.under * use + (c * v - st.yawRate) * clamp(1.2 / Math.max(6, v), 0.03, 0.12)) / lim, -1, 1); if (Math.abs(tail) > 0.12) o.steer = clamp(o.steer + tail * 1.5, -1, 1);
    const want = T[this.J(this.i + 1 + Math.round(v * 0.05 / this.B.step))] - Math.max(0, Math.abs(this.off) - 0.6) * 1.2, e = Math.max(want, 4) - v; if (e > 0) o.throttle = clamp(0.2 + e * 0.6, 0, 1) * (Math.abs(tail) > 0.12 ? 0.4 : 1); else if (e < -0.4) o.brake = clamp(-e * 0.4, 0, 1); else o.throttle = 0.15; if (this.feather && v > 1) { const N = can.car, g = Math.max(1, st.gear || 1), full = can.engine * N.ratios[g] / spec.wheelRadius * 0.92, most = this.feather * can.load * N.mux * this.grip * Math.sqrt(Math.max(0.04, 1 - use * use)) * (Math.abs(tail) > 0.1 ? 0.5 : 1); o.throttle = Math.min(o.throttle, Math.pow(Math.min(1, most / full), 1.25)); o.brake = Math.min(o.brake, 0.72 * this.grip); } this.stuck(st, o); return o;
  }
}
/** the racing line moved off the walls: a car at 40 degrees is 4 m wide */
function roomy(B, need = 2.3) {
  if (!B.l || !B.nx) return B; const { n, c, l, r, nx, nz, loop } = B, J = i => loop ? (i % n + n) % n : clamp(i, 0, n - 1), p = new Float32Array(B.p), k = new Float32Array(n), o = new Float32Array(n);
  for (let i = 0; i < n; i++) { let L = 99, R = 99; for (let j = -2; j <= 2; j++) { L = Math.min(L, l[J(i + j)]); R = Math.min(R, r[J(i + j)]); } const at = (B.p[i * 3] - c[i * 3]) * nx[i] + (B.p[i * 3 + 2] - c[i * 3 + 2]) * nz[i]; o[i] = L + R < 2 * need ? (R - L) / 2 : clamp(at, need - L, R - need); }
  for (let q = 0; q < 12; q++) { const a = o.slice(); for (let i = 0; i < n; i++) o[i] = (a[J(i - 1)] + 2 * a[i] + a[J(i + 1)]) / 4; } for (let i = 0; i < n; i++) { p[i * 3] = c[i * 3] + nx[i] * o[i]; p[i * 3 + 2] = c[i * 3 + 2] + nz[i] * o[i]; }
  const h = i => { const a = J(i - 1) * 3, b = J(i + 1) * 3; return Math.atan2(p[b] - p[a], -(p[b + 2] - p[a + 2])); }; for (let i = 0; i < n; i++) k[i] = wrap(h(J(i + 2)) - h(J(i - 2))) / (4 * B.step); return { ...B, p, k };
}
/** slides through every corner worth it (B.corners over `angle` degrees), links opposite corners, drives the rest like Racer */
export class Drifter extends Driver {
  constructor(B, opt = {}) { const H = opt.show ? DRIFT : RACE; super(roomy(B, H.room), { ...opt, H }); this.angle = opt.angle ?? 32; this.early = opt.early ?? 1; this.glide = opt.glide ?? 0; /* 1 = keeps the slide alive from bend to bend */ this.list = B.corners.filter(c => c.angle >= this.angle && c.radius < 90); if ((B.kind === 'drift' || opt.sweeps) && B.sweeps?.length) this.list = [...this.list, ...B.sweeps].sort((p, q) => p.s - q.s); this.kick = 0; }
  plan() { return pace(this.B, { lat: HANDS.slide * this.k * this.H.lat, brake: HANDS.brake * 0.62 * this.k, vmax: 44, grip: this.grip }); }
  /** no bend and no braking within the next second and a half */
  calm(v) { for (let i = 1; i < Math.max(12, v * 1.5) / this.B.step; i++) { const j = this.J(this.i + i); if (Math.abs(this.B.k[j]) > 1 / 90 || this.target[j] < v - 1) return false; } return true; }
  ahead() { const L = this.B.length; let q = null, m = 1e9; for (const c of this.list) { let a = c.s0 - this.s; if (this.B.loop) a = ((a % L) + L) % L; if (a > 0 && a < m) { m = a; q = c; } } return q; }
  /** the corner we are in or about to enter */
  next(v) { const L = this.B.length; for (const c of this.list) { let a = this.s - c.s0, w = c.s1 - c.s0; if (this.B.loop) { if (w < 0) w += L; if (a > L / 2) a -= L; if (a < -L / 2) a += L; } if (a > -(this.H.l0 + v * this.H.l1) * this.early && a < w - 2) return c; } return null; }
  drive(st) {
    const o = this.inp; o.throttle = o.brake = o.steer = o.handbrake = o.boost = 0; this.locate(st); const v = Math.hypot(st.vel.x, st.vel.z), c = this.next(v), T = this.target, want = T[this.J(this.i + 1 + Math.round(v * 0.08 / this.B.step))], way = v > 2 ? Math.atan2(st.vel.x, -st.vel.z) : st.heading * Math.PI / 180;
    if (!st.drifting) {
      const h = st.heading * Math.PI / 180, b = this.bend(st, 3.5 + v * 0.3, h); o.steer = clamp(this.steerFor(b, v) + clamp((b * v - st.yawRate) * 0.08, -0.15, 0.15), -1, 1); this.pedals(st, Math.max(Math.min(want, 5), want - Math.max(0, Math.abs(this.off) - 0.8) * 1.5), o); this.kick = 0; if (this.H.tap && c !== this.was) { this.was = c; this.tap = 0; } /* every corner starts its slide in the same way */
      if (this.glide > 1 && !c && v > 11 && v < 30 && want > v - 1 && Math.abs(this.off) < 1.2 && this.calm(v) && this.wait-- <= 0) { const n = this.ahead(); if (n) { o.steer = (n.dir === 'R' ? 1 : -1) * 0.6; o.handbrake = 1; o.throttle = 1; o.brake = 0; } return this.stuck(st, o), o; }
      if (c && v > 8 && v < want + 5 && this.wait-- <= 0) { const d = c.dir === 'R' ? 1 : -1; o.steer = d * Math.max(0.75, Math.abs(o.steer)); o.handbrake = !this.H.tap || (this.tap = (this.tap ?? 0) + 1) % 20 === 1 ? 1 : 0; o.brake = 0; o.throttle = 0.6; } return this.stuck(st, o), o;
    }
    // sliding: the wheel sets the bend (0.47 g at a touch, 1.1 g at full lock), the pedals keep the speed that fits it
    const H = this.H; this.wait = 12; const b = this.bend(st, H.a0 + v * H.a1, way), need = b * v * v / (G * this.grip * H.grip), side = -Math.sign(st.driftAngle) || 1, r = need * side; if (r > H.lo * 0.64) o.steer = side * clamp((r - H.lo) / (H.hi - H.lo) * 0.88 + 0.14, 0.13, 1); else if (r > 0.1 || (H.keep && c && r > -H.keep)) o.steer = side * (H.keep ? 0.13 : 0.05); else o.steer = side * clamp(r * 1.6 - 0.08, -1, 0); if (this.glide && !c) o.steer = side * (this.glide > 1 && Math.abs(st.driftAngle) < 20 && this.kick < 25 && this.kick >= 0 ? 0.5 : clamp(r / 1.1, -0.4, 0.5));
    const e = want - v; o.throttle = clamp(0.75 + e * 0.25, 0.2, 1); if (e < -2.5) { o.throttle = 0; o.brake = clamp(-e * 0.12, 0, 0.8); } if (this.glide && !o.brake) o.throttle = Math.max(0.6, o.throttle); this.kick += 1; if (this.kick < 14 && r > 0.6 && Math.abs(st.driftAngle) < H.hand) o.handbrake = 1; if (e > 4 && this.boost && this.boost() > 0.3 && o.throttle === 1) o.boost = 1; return this.stuck(st, o), o;
  }
}
Drifter.prototype.wait = 0;
/** a line from plain points [[x, y, z], ...] every 2 m, for places without a circuit: {n, step, p, k, corners, loop, length} */
export function lineOf(pts, loop = false) {
  const P = [], step = 2; let c = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[2] - a[2]); while (c <= L && L > 0) { const t = c / L; P.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); c += step; } c -= L; }
  const n = P.length, J = i => loop ? (i % n + n) % n : clamp(i, 0, n - 1); for (let q = 0; q < 20; q++) { const O = P.map(p => [...p]); for (let i = loop ? 0 : 1; i < (loop ? n : n - 1); i++) for (let d = 0; d < 3; d++) P[i][d] = (O[J(i - 1)][d] + 2 * O[i][d] + O[J(i + 1)][d]) / 4; }
  const p = new Float32Array(n * 3), k = new Float32Array(n); P.forEach((q, i) => p.set(q, i * 3)); const h = i => Math.atan2(P[J(i + 1)][0] - P[J(i - 1)][0], -(P[J(i + 1)][2] - P[J(i - 1)][2])); for (let i = 0; i < n; i++) k[i] = wrap(h(J(i + 2)) - h(J(i - 2))) / (4 * step);
  const corners = []; for (let i = 0; i < n;) { if (Math.abs(k[i]) < 1 / 70) { i++; continue; } const s = Math.sign(k[i]), a = i; let sum = 0, top = 0; while (i < n && k[i] * s > 1 / 120) { sum += k[i] * step; top = Math.max(top, Math.abs(k[i])); i++; } corners.push({ s0: a * step, s: (a + i) / 2 * step, s1: i * step, angle: Math.abs(sum) * 57.3, dir: s > 0 ? 'R' : 'L', radius: 1 / top }); } return { n, step, p, k, corners, loop, length: n * step };
}
/** turns the smooth wishes of a driver into key presses and those into the ramps of input.js: what a keyboard player can do with the same line. tick = how often the fingers move, s */
export function onKeys(tick = 0.05) {
  let thr = 0, brk = 0, st = 0, wait = 0; const key = { up: 0, down: 0, side: 0 }, to = (v, t, d) => v < t ? Math.min(t, v + d) : Math.max(t, v - d), out = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0 };
  return (w, s, dt) => { if ((wait -= dt) <= 0) { wait = tick; key.up = w.throttle > (key.up ? 0.3 : 0.5) ? 1 : 0; key.down = w.brake > (key.down ? 0.12 : 0.3) ? 1 : 0; const e = w.steer - st; key.side = Math.abs(w.steer) > 0.92 ? Math.sign(w.steer) : Math.abs(w.steer) > 0.05 && e * w.steer > 0 && Math.abs(e) > 0.06 ? Math.sign(e) : w.steer * st < 0 ? Math.sign(w.steer) : 0; }
    const f = clamp((Math.abs(s.speed) - 5) / 25, 0, 1), g = key.side; thr = to(thr, key.up, dt * 9); brk = to(brk, key.down, dt * 8); st = to(st, g, dt * (g === 0 || g * st < 0 ? (s.drifting ? 9 : 8 - 1.5 * f) : s.drifting ? 7 : 5.5 - 2 * f)); out.throttle = thr; out.brake = brk; out.steer = st; out.handbrake = w.handbrake > 0.5 ? 1 : 0; out.boost = w.boost; return out; };
}
/** Drives one circuit from a standing start and measures it. sim = {ctx, frame(dt)}; Kind = Racer or Drifter. keys: true = through onKeys(). bar: 'model' = a rough boost bar (11/s in a slide, 7 every 200 m), false = no boost.
 *  -> {ok, t, laps: [s], length, vmax, vavg, hits: [m/s], resets, spots, slide: {s, share, mean, n, base}, boost: share of the time, off: metres}. base = points of docs/ARCADE.md 5.1 before chain and zones */
export function run(sim, B, Kind = Racer, { k = 0.9, laps = B.laps ?? 1, max = 400, bar = 'model', wet = 0, keys = false, kind = Kind === Drifter ? 'drift' : 'race', dt = 1 / 60, each = null } = {}) {
  const { ctx } = sim, V = ctx.mods.vehicle, I = ctx.mods.input, st = V.state, was = ctx.arcade, hits = [], offs = [ctx.events.on('impact', e => { if (e.kind !== 'ground') { hits.push(+e.speed.toFixed(1)); if (e.speed > 7) mark(`hit${e.speed.toFixed(0)} ${e.kind}`); } })]; let meter = 0.2, resets = 0; const spots = [], mark = k => spots.push(`${k} ${Math.round(st.pos.x)},${Math.round(st.pos.z)}`); const d = new Kind(B, { k, wet, show: kind === 'drift', boost: bar ? () => meter : false });
  ctx.arcade = { ...was, active: true, kind }; V.arcade(true); const p = B.p, s0 = B.start ?? { x: p[0], y: p[1], z: p[2], heading: Math.atan2(p[6] - p[0], -(p[8] - p[2])) * 180 / Math.PI }; V.reset(s0); const goal = B.loop ? B.length * laps : B.length - 14, lapT = [];
  let t = 0, last = 0, s = B.loop ? -12 : 0, dist = s, hands = keys ? onKeys() : null, vmax = 0, slide = 0, sum = 0, n = 0, base = 0, boosted = 0, off = 0, held = 0, air = 0, wasDrift = false, prev = null; try {
    for (; t < max && dist < goal; t += dt) {
      const want = d.drive(st), i = hands ? hands(want, st, dt) : want; I.override(i); if (st.boosting) { boosted += dt; meter = Math.max(0, meter - 0.31 * dt); } sim.frame(dt); const q = d.s; if (prev !== null) { let e = q - prev; if (B.loop) { if (e < -B.length / 2) e += B.length; if (e > B.length / 2) e -= B.length; } if (Math.floor((dist + e) / 200) > Math.floor(dist / 200)) meter = Math.min(1, meter + 0.07); dist += e; } prev = q; if (B.loop && lapT.length < laps && dist >= B.length * (lapT.length + 1)) { lapT.push(+(t - last).toFixed(2)); last = t; }
      const v = Math.hypot(st.vel.x, st.vel.z), a = Math.abs(st.driftAngle); vmax = Math.max(vmax, v); off = Math.max(off, Math.abs(d.off)); if (st.drifting) { slide += dt; sum += a * dt; if (!wasDrift) n++; meter = Math.min(1, meter + 0.11 * dt); } wasDrift = st.drifting; if (v > 7 && a > 12 && a < 100) base += dt * 100 * (a < 35 ? 0.4 + 0.6 * (a - 12) / 23 : a < 55 ? 1 : a < 80 ? 1 - 0.6 * (a - 55) / 25 : 0.4 * (100 - a) / 20) * Math.min(2, v / 11);
      held = v < 0.7 ? held + dt : 0; if (held > 4 || Math.abs(d.off) > 25) { held = 0; resets++; mark('stuck'); const j = d.J(d.i) * 3, j2 = d.J(d.i + 1) * 3; V.reset({ x: p[j], y: p[j + 1], z: p[j + 2], heading: Math.atan2(p[j2] - p[j], -(p[j2 + 2] - p[j + 2])) * 180 / Math.PI, speed: 8 }); } air = st.airborne ? air + dt : 0; if (air > 0.35 && air - dt <= 0.35) mark('air'); each?.(st, t, d, i); }
  } finally { I.override(null); offs.forEach(f => f?.()); ctx.arcade = was; V.arcade(false); }
  return { ok: dist >= goal, t: +t.toFixed(2), laps: lapT, length: Math.round(B.length), vmax: Math.round(vmax * 3.6), vavg: Math.round(Math.max(0, dist) / t * 3.6), hits, resets, spots, slide: { s: +slide.toFixed(1), share: +(slide / t).toFixed(2), mean: Math.round(sum / (slide || 1)), n, base: Math.round(base) }, boost: +(boosted / t).toFixed(2), off: +off.toFixed(1) };
}