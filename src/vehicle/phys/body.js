// The car as a rigid body: suspension, tyres, wall and ground contact. One call of step() = 1/240 s. No allocation per step.
// Signs: steer, lateral g and yaw reported to the outside are positive to the RIGHT. Internally y-rotation is positive to the left (three.js).
import { spec, tune } from './spec.js';
import { Powertrain } from './powertrain.js';
import { groundAt, wallNormal, ROLL, SLICK } from './surface.js';
import { CarContacts, CORNER } from './collision.js';
import { Arcade } from './arcade.js';
import { Race } from './race.js';
export const H = 1 / 240;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, G = 9.81, R = spec.wheelRadius;
const ENV = [0.1, 0.18, 0.25], DROP = ENV.map(d => R - Math.sqrt(R * R - d * d));
// chassis points that may touch the ground: underbody, bumpers, then flanks and roof (only looked at when the car leans)
const POINTS = [[-0.78, 0.2, -1.96], [0.78, 0.2, -1.96], [-0.78, 0.23, 1.96], [0.78, 0.23, 1.96], [-0.6, 0.15, 0], [0.6, 0.15, 0],
  [-0.87, 0.6, -1.5], [0.87, 0.6, -1.5], [-0.87, 0.6, 1.6], [0.87, 0.6, 1.6], [-0.87, 0.75, 0], [0.87, 0.75, 0], [-0.7, 0.93, -1.75], [0.7, 0.93, -1.75], [-0.55, 1.44, -0.3], [0.55, 1.44, -0.3], [-0.55, 1.42, 1.1], [0.55, 1.42, 1.1], [-0.6, 1.0, 1.95], [0.6, 1.0, 1.95]];

const wheel = (x, z, front) => ({
  x, z, front, F0: 0, R0: 0, q: R, wv: 0, w: 0, spin: 0, sx: 0, sy: 0, steer: 0, load: 0, slip: 0, contact: false, abs: 1, h: NaN, offs: 0, lx: 0, lz: 0, ly: 0, lnx: 0, lny: 1, lnz: 0,
  fx: 0, comp: 0, wall: false, surface: 'road', deck: false, water: false, edge: -1, g: {}, kappa: 0, px: 0, py: 0, pz: 0, gripMul: 1,
});

/** dampers that give way: K = [speed in m/s up to which they are firm, share of that firmness beyond it in compression, in rebound]. Firm for roll and dive, soft for the blow of a kerb */
const soften = (v, K) => v > K[0] ? K[0] + (v - K[0]) * K[1] : v < -K[0] ? (v + K[0]) * K[2] - K[0] : v;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** walls that give a little, and the time in s in which a lean on a wall is forgotten (racing car) */
const METAL = /rail|barrier|parked|fence/, PRESS = 1.5;
export class CarBody {
  constructor(ctx) {
    this.ctx = ctx; this.tn = this.A = null; this.arcade = new Arcade(this); this.race = new Race(this); this.Q = null; this.pt = new Powertrain(); this.contacts = new CarContacts(); const t = spec.track / 2;
    this.wheels = [wheel(-t, spec.axleFront, true), wheel(t, spec.axleFront, true), wheel(-t, spec.axleRear, false), wheel(t, spec.axleRear, false)];
    this.p = [0, 0, 0]; this.o = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.m = new Float64Array(9); matrixFromQuat(this.q, this.m);
    this.F = [0, 0, 0]; this.T = [0, 0, 0]; this.box = {}; this.g = {}; this.wn = {}; this.ped = { throttle: 0, brake: 0, pedal: 0 };
    this.hit = { speed: 0, x: 0, y: 0, z: 0, nx: 0, nz: 0, obj: null, kind: '' }; this.brokenList = []; this.pullSide = 1;
    this.I = [0, 0, 0]; this.setTune(tune); this.reset();
  }
  /** Change the handling numbers, also while driving: the body stays where it is, only the centre of mass, springs, tyres and drive change. */
  setTune(N) {
    if (N === this.tn) return; this.tn = this.pt.tn = N; const M = this.M = N.mass ?? spec.mass; this.A = N.arcade ? this.arcade : null; this.Q = N.real ? this.race : null; this.arcade.reset(); this.race.reset(); this.contacts.corner = N.corner ?? CORNER; this.contacts.smooth = !!this.Q; const c = N.com, m = this.m, front = 0.5 - c[2] / spec.wheelbase;     // front = share of the weight on the front axle
    for (let i = 0; i < 3; i++) { this.I[i] = N.inertia[i]; this.p[i] = this.o[i] + m[i] * c[0] + m[3 + i] * c[1] + m[6 + i] * c[2]; } for (const w of this.wheels) { w.F0 = M * G * (w.front ? front : 1 - front) / 2; w.R0 = R + w.F0 / N.tyreK; }
  }
  reset() {
    this.pt.reset(); this.arcade.reset(); this.race.reset(); this.delta = 0; this.steerNorm = 0; this.gLat = this.gLon = 0; this.scrape = 0; this.sink = 0; this.water = false; this.absOn = false; this.escT = [0, 0, 0, 0]; this.fuelBurn = 0; this.upsideT = 0;
    this.v.fill(0); this.w.fill(0); this.hit.speed = 0; this.press = 0;
    for (const w of this.wheels) { w.q = R; w.wv = w.w = w.sx = w.sy = w.steer = w.load = w.slip = w.fx = w.kappa = 0; w.abs = 1; w.h = NaN; w.offs = 0; w.deck = false; w.edge = -1; w.wall = false; w.comp = 0; }
  }
  /** Put the body origin (ground, mid wheelbase) at x,y,z with forward f and up u. */
  place(x, y, z, heading, nx, ny, nz) {
    const a = heading * Math.PI / 180; let fx = Math.sin(a), fz = -Math.cos(a), fy = -(fx * nx + fz * nz) / ny; const l = Math.hypot(fx, fy, fz); fx /= l; fy /= l; fz /= l;
    const m = this.m; // columns: right, up, back
    m[0] = fy * nz - fz * ny; m[1] = fz * nx - fx * nz; m[2] = fx * ny - fy * nx; m[3] = nx; m[4] = ny; m[5] = nz; m[6] = -fx; m[7] = -fy; m[8] = -fz;
    quatFromMatrix(m, this.q); const c = this.tn.com; for (let i = 0; i < 3; i++) this.p[i] = [x, y, z][i] + m[i] * c[0] + m[3 + i] * c[1] + m[6 + i] * c[2];
    this.pose();
  }
  /** set the car rolling along its nose at v m/s, wheels, gear and engine to match */
  roll(v) { const m = this.m; for (let i = 0; i < 3; i++) this.v[i] = -m[6 + i] * v; for (const w of this.wheels) w.w = v / R; const pt = this.pt; pt.hold = 0; let g = 1; while (g < 5 && v / R * pt.ratio(g) * 9.549 > 4800 * (this.tn.revs ?? 1)) g++; pt.gear = g; pt.w = Math.max(90, v / R * pt.ratio(g)); }
  pose() { matrixFromQuat(this.q, this.m); const m = this.m, c = this.tn.com; for (let i = 0; i < 3; i++) this.o[i] = this.p[i] - m[i] * c[0] - m[3 + i] * c[1] - m[6 + i] * c[2]; }
  force(fx, fy, fz, rx, ry, rz) { const F = this.F, T = this.T; F[0] += fx; F[1] += fy; F[2] += fz; T[0] += ry * fz - rz * fy; T[1] += rz * fx - rx * fz; T[2] += rx * fy - ry * fx; }
  /** world angular velocity change for a world angular impulse */
  spinBy(tx, ty, tz) { const m = this.m, I = this.I, a = (m[0] * tx + m[1] * ty + m[2] * tz) / I[0], b = (m[3] * tx + m[4] * ty + m[5] * tz) / I[1], c = (m[6] * tx + m[7] * ty + m[8] * tz) / I[2], w = this.w; w[0] += m[0] * a + m[3] * b + m[6] * c; w[1] += m[1] * a + m[4] * b + m[7] * c; w[2] += m[2] * a + m[5] * b + m[8] * c; }
  impulse(jx, jy, jz, rx, ry, rz) { const v = this.v, M = this.M; v[0] += jx / M; v[1] += jy / M; v[2] += jz / M; this.spinBy(ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx); }
  /** 1 / effective mass at r along unit direction d */
  invMass(rx, ry, rz, dx, dy, dz) { const cx = ry * dz - rz * dy, cy = rz * dx - rx * dz, cz = rx * dy - ry * dx, m = this.m, I = this.I, a = m[0] * cx + m[1] * cy + m[2] * cz, b = m[3] * cx + m[4] * cy + m[5] * cz, c = m[6] * cx + m[7] * cy + m[8] * cz; return 1 / this.M + a * a / I[0] + b * b / I[1] + c * c / I[2]; }
  energy() { const v = this.v, w = this.w, m = this.m, I = this.I, a = m[0] * w[0] + m[1] * w[1] + m[2] * w[2], b = m[3] * w[0] + m[4] * w[1] + m[5] * w[2], c = m[6] * w[0] + m[7] * w[1] + m[8] * w[2]; return 0.5 * (this.M * (v[0] ** 2 + v[1] ** 2 + v[2] ** 2) + I[0] * a * a + I[1] * b * b + I[2] * c * c); }

  /** Largest road-wheel angle for full steering input at speed v: just past the grip limit, plus the drift angle for countersteer. */
  steerTarget(inp, v, lat) {
    const max = spec.steeringLock, s = Math.abs(v), lim = Math.min(max, Math.atan(spec.wheelbase * 8.4 / Math.max(4, s * s)) + 0.105), a = clamp(inp, -1, 1);
    const drift = s > 4 && v > 0 ? Math.atan2(lat, s) : 0;                 // + = the car slides to the right
    if (a > 0) return a * Math.min(max, lim + Math.max(0, drift)); return a * Math.min(max, lim + Math.max(0, -drift));
  }

  step(inp, opt) {
    const dt = H, { ground, colliders, shared } = this.ctx, m = this.m, v = this.v, om = this.w, F = this.F, T = this.T, W = this.wheels, pt = this.pt, N = this.tn, A = this.A, Q = this.Q, M = this.M, d0 = N.driven ?? 0;       // d0 = first driven wheel
    const rxw = m[0], ryw = m[1], rzw = m[2], ux = m[3], uy = m[4], uz = m[5], fx = -m[6], fy = -m[7], fz = -m[8];
    const rainy = clamp(shared?.uWet?.value ?? 0, 0, 1), wet = 1 - N.wetLoss * rainy, speed = v[0] * fx + v[1] * fy + v[2] * fz, lat = v[0] * rxw + v[1] * ryw + v[2] * rzw, aspd = Math.abs(speed), yawR = -(om[0] * ux + om[1] * uy + om[2] * uz);
    F[0] = 0; F[1] = -M * G; F[2] = 0; T[0] = T[1] = T[2] = 0; const v0x = v[0], v0y = v[1], v0z = v[2];

    // --- damage above half: up to 30 % less power and bent steering that pulls to the side of the last hard hit
    const hurt = A || Q ? 0 : clamp(((opt.damage || 0) - 0.5) * 2, 0, 1);
    // --- steering rack and Ackermann
    const steer = A ? A.steer(inp.steer, speed, N, spec.wheelbase, lat)
      : Q ? Q.steer(clamp(inp.steer, -1, 1), speed, lat, yawR, N, dt, inp.handbrake > 0.1, inp.throttle)
      : this.steerTarget(inp.steer, speed, lat);
    const target = clamp(steer + (speed > 0.5 ? hurt * this.pullSide * 0.009 / (1 + speed * speed / 225) : 0), -spec.steeringLock, spec.steeringLock);
    let rate = N.steerRate ? N.steerRate[0] + (N.steerRate[1] - N.steerRate[0]) * clamp(aspd / 40, 0, 1) : 1.7 - 0.8 * clamp(aspd / 30, 0, 1);
    if (Q?.show && Q.save) rate += (N.drift.rack - rate) * Q.save * smooth(0.16, 0.32, Math.abs(Q.beta));
    this.delta += clamp(target - this.delta, -rate * dt, rate * dt);
    this.steerNorm = this.delta / spec.steeringLock;
    if (Math.abs(this.delta) > 1e-4) { const r = spec.wheelbase / Math.tan(this.delta), h = spec.track / 2; W[0].steer = Math.atan(spec.wheelbase / (r + h)); W[1].steer = Math.atan(spec.wheelbase / (r - h)); } else W[0].steer = W[1].steer = this.delta;

    // --- pedals, gears
    const ped = this.ped; pt.pedals(dt, inp, speed, opt.auto, opt.assists, ped); if (this.water) { ped.throttle = 0; ped.brake = 0; }
    if (opt.auto) {
      // In a powered slide forward speed falls even when road speed barely changes.
      // Leave headroom for wheelspin instead of dropping into first at the limiter.
      const skipFirst = Q?.show && Q.save && pt.gear === 2 && speed > 4 && ped.throttle > 0.25
        && Math.abs(Q.beta) > 0.12 && Math.hypot(speed, lat) > 48 / 3.6;
      pt.autoShift(dt, speed, ped.throttle, ped.pedal, Math.abs(this.gLat), skipFirst);
    }
    const hb = inp.handbrake > 0.1 ? inp.handbrake : 0;
    let own = 1, sumF = 0, sumMu = 0; if (A) { A.plan(dt, inp, ped, speed, lat, v[0] * ux + v[1] * uy + v[2] * uz, this.grounded ?? 4, N); own = 1 - A.k; }          // own = share of the tyre forces that reaches the body

    // --- wheels: ground, tyre deflection, slip
    let grounded = 0, wetWheels = 0, topG = -1e9, sunk = 0; const soft = !!ground.region?.outside(this.o[0], this.o[2]);      // outside the centre slow tyres dig into soft ground and hold better, enough to climb back to the road
    for (let i = 0; i < 4; i++) {
      const w = W[i], z = w.z, cx = this.o[0] + m[0] * w.x + ux * w.q + m[6] * z, cy = this.o[1] + m[1] * w.x + uy * w.q + m[7] * z, cz = this.o[2] + m[2] * w.x + uz * w.q + m[8] * z;
      const cs = Math.cos(w.steer), sn = Math.sin(w.steer); let ax = fx * cs + rxw * sn, ay = fy * cs + ryw * sn, az = fz * cs + rzw * sn;      // rolling direction
      const hint = cy - R - w.offs, keep = w.deck ? w.edge : -1, g = groundAt(ground, cx, cz, hint, w.g, keep); let nx, ny, nz, y;
      w.wall = g.wall;
      if (w.wall) { nx = w.lnx; ny = w.lny; nz = w.lnz; y = w.ly - ((cx - w.lx) * nx + (cz - w.lz) * nz) / ny; if (!(Math.abs(y - hint) < 1)) y = hint - 0.3; }
      else {
        nx = g.nx; ny = g.ny; nz = g.nz; y = g.y;
        // Where a deck meets the terrain (or another deck) the two heights differ by up to half a metre in the data: carry the difference over and ramp it out over a few metres.
        if (w.h === w.h && (g.deck || w.deck) && !g.water) { const D = w.ly - ((cx - w.lx) * w.lnx + (cz - w.lz) * w.lnz) / w.lny - y; if (Math.abs(D) > 0.03 && Math.abs(D) < 0.9) w.offs = clamp(w.offs + D, -0.9, 0.9); }
        if (w.offs) { const d = ((Math.abs(w.offs) / 5 + 0.01) * Math.hypot(v[0], v[2]) + 0.002) * dt; w.offs = Math.abs(w.offs) <= d ? 0 : w.offs - Math.sign(w.offs) * d; }
        w.lx = cx; w.lz = cz; w.ly = y; w.lnx = nx; w.lny = ny; w.lnz = nz; w.surface = g.surface; w.gripMul = g.grip; w.deck = g.deck; w.edge = g.edge; }
      w.water = g.water; if (g.water) wetWheels++; y += w.offs; if (w.offs < sunk) sunk = w.offs;
      // tyre envelope over kerbs: the round tyre touches an edge before the axle is above it
      const hl = Math.hypot(ax, az); let tilt = 0, edge = 0;
      if (hl > 0.3 && !w.wall) {
        const dx = ax / hl, dz = az / hl, grad = -(nx * dx + nz * dz) / ny; let best = 0.004, base = y;
        for (let s = -1; s <= 1; s += 2) {
          let lo = 0;
          for (let k = 0; k < 3; k++) {
            const d = ENV[k] * s, e = groundAt(ground, cx + dx * d, cz + dz * d, hint, this.g, keep); if (e.wall || e.water || e.deck !== g.deck || e.edge !== g.edge) break;
            const res = e.y + w.offs - base - grad * d;
            if (res - DROP[k] > best || (res > 0.05 && lo < 0.05)) {          // an edge between the last two samples: find it
              let a = k ? ENV[k - 1] : 0, b = ENV[k]; if (res > 0.05 && lo < 0.05) for (let n = 0; n < 4; n++) { const c = (a + b) / 2, f = groundAt(ground, cx + dx * c * s, cz + dz * c * s, hint, this.g, keep); if (!f.wall && f.y + w.offs - base - grad * c * s > 0.05) b = c; else a = c; }
              const h = res - (R - Math.sqrt(R * R - b * b)); if (h > best) { best = h; edge = res; tilt = b * s / R; }
            }
            lo = res;
          }
        }
        if (tilt) { y += best; const kt = N.kerbTilt ?? 0.7; nx -= dx * tilt * kt; nz -= dz * tilt * kt; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; }
      }
      // racing car: a high edge taken at speed costs speed, the energy that goes into tyre and rim. kerbLoss = kg per metre climbed, from this height of the edge on, in full from that, share of the lever arm that turns the car
      if (Q && edge > N.kerbLoss[1] && w.h < y) { const c = N.kerbLoss[0] * smooth(N.kerbLoss[1], N.kerbLoss[2], edge) * Math.min(y - w.h, (1.3 + 0.95 * Math.hypot(v[0], v[2])) * dt) / dt; const l = N.kerbLoss[3]; this.force(-c * v[0], 0, -c * v[2], (cx - this.p[0]) * l, (cy - this.p[1]) * l, (cz - this.p[2]) * l); }
      if (w.h < y) { const up = (1.3 + 0.95 * Math.hypot(v[0], v[2])) * dt; if (y - w.h > up) y = w.h + up; } w.h = y; if (y > topG && !g.water) topG = y;
      const un = ux * nx + uy * ny + uz * nz, defl = w.R0 - (cy - y) * ny;
      if (un < 0.35 || defl <= 0) { w.contact = false; w.load = 0; w.fx = 0; w.sx *= 0.9; w.sy *= 0.9; w.slip = 0; w.Fz = 0; w.kappa = 0; w.un = 0; continue; }
      const arm = w.R0 - defl, rx = cx - nx * arm - this.p[0], ry = cy - ny * arm - this.p[1], rz = cz - nz * arm - this.p[2]; w.px = rx; w.py = ry; w.pz = rz;
      const vx = v[0] + om[1] * rz - om[2] * ry, vy = v[1] + om[2] * rx - om[0] * rz, vz = v[2] + om[0] * ry - om[1] * rx;     // body velocity at the contact patch
      const vb = vx * ux + vy * uy + vz * uz, rel = w.wv - vb, vn = (vx + ux * rel) * nx + (vy + uy * rel) * ny + (vz + uz * rel) * nz;
      const Fz = clamp(N.tyreK * defl - N.tyreC * vn, 0, N.maxLoad); w.Fz = Fz; w.un = un; w.nx = nx; w.ny = ny; w.nz = nz;
      if (Fz <= 0) { w.contact = false; w.load = 0; w.fx = 0; continue; } w.contact = true; grounded++;
      const d = ax * nx + ay * ny + az * nz; ax -= nx * d; ay -= ny * d; az -= nz * d; const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
      const sx = ay * nz - az * ny, sy = az * nx - ax * nz, sz = ax * ny - ay * nx, vl = vx * ax + vy * ay + vz * az, vs = vx * sx + vy * sy + vz * sz, wr = w.w * R, V = Math.max(Math.abs(vl), Math.abs(wr));
      // slip with relaxation length: a spring at rest, a steady slip angle at speed
      w.sx = (w.sx + dt / N.relaxX * (wr - vl)) / (1 + dt * V / N.relaxX); w.sy = (w.sy - dt / N.relaxY * vs) / (1 + dt * V / N.relaxY);
      const kp = N.kPeak, ap = N.aPeak[w.front ? 0 : 1], roMax = 1 + 7 * clamp((Math.hypot(vl, vs) - 0.4) / 3, 0, 1); let ex = w.sx / kp, ey = w.sy / ap, ro = Math.hypot(ex, ey);
      if (ro > roMax) { const s = roMax / ro; w.sx *= s; w.sy *= s; ex *= s; ey *= s; ro = roMax; }
      const slow = clamp(1.5 - Math.abs(vl) / 3, 0, 1); ey -= slow * 0.07 * vs / ap; ex += slow * (w.w === 0 ? 0.05 : 0.012) * (wr - vl) / kp; ro = Math.hypot(ex, ey);
      const top = w.gripMul * wet * (1 - (SLICK[w.surface] ?? 0) * rainy) * (soft && (w.surface === 'wild' || w.surface === 'grass') ? 1 + 0.3 * (1 - smooth(5, 14, aspd)) : 1), mu = top * (N.axle ? N.axle[w.front ? 0 : 1] : 1) * clamp(1 - N.loadSens * (Fz / N.load0 - 1), 0.6, 1.08), sat = clamp((ro - 1) / 3, 0, 1) * (1 - slow);
      let dxn = 0, dyn = 0; if (ro > 1e-6) { dxn = ex / ro; dyn = ey / ro; if (sat > 0) { const l = Math.hypot(w.sx, w.sy) || 1; dxn += (w.sx / l - dxn) * sat; dyn += (w.sy / l - dyn) * sat; const k = Math.hypot(dxn, dyn) || 1; dxn /= k; dyn /= k; } }
      w.ro = ro; w.top = top;
      const f = (N.curve ? Math.sin(N.curve[0] * Math.atan(N.curve[1] * ro)) : Math.sin(1.4 * Math.atan(2.08 * ro))) * Fz * mu, Fx = f * dxn * N.mux, Fy = f * dyn * N.muy; w.fx = Fx; w.load = Fz;
      w.kappa = (wr - vl) / Math.max(1.2, V); w.slip += (clamp((ro - 0.75) / 2.2, 0, 1) * clamp(Math.hypot(wr - vl, vs) / 1.2, 0, 1) - w.slip) * 0.15;
      // the share along the strut goes through the suspension, the rest straight into the body
      let tx = Fz * nx + Fx * ax + Fy * sx, ty = Fz * ny + Fx * ay + Fy * sy, tz = Fz * nz + Fx * az + Fy * sz;
      if (A) { sumF += Fz; sumMu += Fz * top; if (own < 1) { const q = A.k * Math.min(Fz, 2 * w.F0) / G; tx = Fz * nx + own * (tx - Fz * nx) + q * A.ax; ty = Fz * ny + own * (ty - Fz * ny) + q * A.ay; tz = Fz * nz + own * (tz - Fz * nz) + q * A.az; } }
      const a = tx * ux + ty * uy + tz * uz; w.Fup = a;
      this.force(tx - a * ux, ty - a * uy, tz - a * uz, rx, ry, rz);
    }

    if (A) {
      if (sumF > 500) A.grip += (sumMu / sumF - A.grip) * 0.05; const t = A.yaw(yawR, speed, spec.wheelbase, N, grounded) * this.I[1], dn = grounded ? M * N.down * speed * speed : 0, fw = grounded > 1 ? M * A.thrust(N, speed) : 0; T[0] -= ux * t; T[1] -= uy * t; T[2] -= uz * t; F[0] += fx * fw - ux * dn; F[1] += fy * fw - uy * dn; F[2] += fz * fw - uz * dn;
      // in the air it falls faster than a stone and pitch and roll settle: short flights, down on its wheels
      if (grounded < 2 && uy > 0.3) { F[1] -= M * G * (grounded ? 0.4 : 0.8); const c = grounded ? 1.5 : 3.5, wr = om[0] * rxw + om[1] * ryw + om[2] * rzw, wf = om[0] * fx + om[1] * fy + om[2] * fz, tr = -this.I[0] * c * wr, tf = -this.I[2] * c * wf; T[0] += rxw * tr + fx * tf; T[1] += ryw * tr + fy * tf; T[2] += rzw * tr + fz * tf; }
    }

    if (Q && grounded) { let g = 0, n = 0; for (const w of W) if (w.contact) { g += w.top * w.Fz; n += w.Fz; } if (n > 500) Q.grip += (g / n - Q.grip) * 0.05; const dn = M * N.down * speed * speed, z = N.downAt; this.force(-ux * dn, -uy * dn, -uz * dn, m[6] * z, m[7] * z, m[8] * z); }      // a little air pressed on the car, slightly behind the middle

    // --- suspension: spring, damper, bump stop, anti-roll bar; unsprung mass between it and the tyre
    for (let i = 0; i < 4; i++) {
      const w = W[i], f = w.front ? 0 : 1, c = w.q - R, other = W[i ^ 1].q - R, rx = m[0] * w.x + ux * (w.q - N.com[1]) + m[6] * (w.z - N.com[2]), ry = m[1] * w.x + uy * (w.q - N.com[1]) + m[7] * (w.z - N.com[2]), rz = m[2] * w.x + uz * (w.q - N.com[1]) + m[8] * (w.z - N.com[2]);
      const vb = (v[0] + om[1] * rz - om[2] * ry) * ux + (v[1] + om[2] * rx - om[0] * rz) * uy + (v[2] + om[0] * ry - om[1] * rx) * uz, cd = w.wv - vb;
      const s = Math.max(0, w.F0 + N.k[f] * c + N.arb[f] * (c - other)) + (cd > 0 ? N.bump[f] : N.rebound[f]) * (N.knee ? soften(clamp(cd, -2.5, 2.5), N.knee) : clamp(cd, -2.5, 2.5)) + (c > N.bumpAt ? N.bumpStop * (c - N.bumpAt) : 0);
      this.force(ux * s, uy * s, uz * s, rx, ry, rz); w.wv += dt * ((w.contact ? w.Fup : 0) - s) / N.wheelMass; w.q += dt * (w.wv - vb);
      if (w.q < R - N.travelDown) { w.q = R - N.travelDown; w.wv = Math.max(w.wv, vb); } else if (w.q > R + N.travelUp) { w.q = R + N.travelUp; const j = N.wheelMass * Math.max(0, w.wv - vb); w.wv = Math.min(w.wv, vb); this.impulse(ux * j, uy * j, uz * j, rx, ry, rz); }
      w.comp = c;
    }

    // --- driveline, brakes, ABS / traction / stability
    if (Q) { Q.aid = opt.assists ? opt.aid ?? 1 : 0; let ex = 0, ey = 0; for (let i = d0; i < d0 + 2; i++) if (W[i].contact) { ex = Math.max(ex, W[i].sx / N.kPeak); ey = Math.max(ey, Math.abs(W[i].sy) / N.aPeak[1]); } pt.tc = Q.drive(pt.tc, ex, ey, dt, ped.throttle > 0, N, speed); this.escT.fill(0); const e = grounded > 2 ? Q.hold(yawR, speed, this.delta, N) : 0; if (e) this.escT[e > 0 ? 0 : 1] = Math.abs(e); }
    else if (opt.assists || A) {
      const slipV = Math.max(W[d0].w, W[d0 + 1].w) * R * Math.sign(pt.ratio(pt.gear) || 1), over = (slipV - Math.max(0, speed * Math.sign(pt.ratio(pt.gear) || 1)) - 0.45) / Math.max(3, aspd);
      pt.tc = clamp(pt.tc + dt * (ped.throttle > 0 ? clamp((0.12 + (A ? 0.35 * A.k : 0) - over) * 20, -5, 2.5) : 3), 0.5, 1);
      const ref = speed * Math.tan(this.delta) / (spec.wheelbase + 0.0028 * speed * speed), cap = 8.8 * wet / Math.max(3, aspd), want = clamp(ref, -cap, cap), err = yawR - want; this.escT.fill(0);
      if (!A && speed > 7 && !hb && grounded > 2) { const e = Math.abs(err) - 0.1; if (e > 0 && Math.abs(yawR) > Math.abs(want) && yawR * err > 0) { this.escT[yawR > 0 ? 0 : 1] = Math.min(1100, e * 5500); pt.tc = Math.min(pt.tc, 0.5); } }
    } else { pt.tc = 1; this.escT.fill(0); }
    const on = opt.ignition && !this.water, Iw = N.wheelInertia, Td = pt.step(dt, ped.throttle, W[d0].w - dt * W[d0].fx * R / Iw, W[d0 + 1].w - dt * W[d0 + 1].fx * R / Iw, Q && hb ? 1 : inp.clutch || 0, on, A ? N.power * A.power(N) : Q ? N.power : 1 - 0.3 * hurt); this.fuelBurn += pt.fuelRate * dt; this.absOn = false;
    // limited-slip differential: holds the two driven wheels together, the more the harder the engine pulls or brakes
    let lock = 0; if (N.lsd) { const most = N.lsd[0] + (Td > 0 ? N.lsd[1] : N.lsd[2]) * Math.abs(2 * Td); lock = clamp((W[d0].w - W[d0 + 1].w) * 45, -most, most); }
    for (let i = 0; i < 4; i++) {
      const w = W[i]; let b = ped.brake * (w.front ? N.brakeF : N.brakeR);
      if (Q && opt.assists && aspd > 2 && (w.front || !hb)) { const top = Q.abs(w, N) * N.kPeak, k = w.kappa * Math.sign(speed); if (b > 0 && k < -top) { w.abs = Math.max(0.1, w.abs - dt * 16); this.absOn = true; } else if (k > -top * 0.8) w.abs = Math.min(1, w.abs + dt * 7); b *= w.abs; }
      else if (!Q && (opt.assists || A) && aspd > 2 && (w.front || !hb)) { if (b > 0 && w.kappa * Math.sign(speed) < -N.kPeak * 1.25) { w.abs = Math.max(0.12, w.abs - dt * 16); this.absOn = true; } else if (w.kappa * Math.sign(speed) > -N.kPeak * 0.95) w.abs = Math.min(1, w.abs + dt * 7); b *= w.abs; } else w.abs = 1;
      b += this.escT[i] + (w.front ? 0 : hb * N.handbrake) + w.load * R * (ROLL[w.surface] ?? 0.0125);
      w.w += dt * (((i & 2) === d0 ? lock ? Td - (i & 1 ? -lock : lock) : Td : 0) - w.fx * R) / Iw; const db = dt * b / Iw; w.w = Math.abs(w.w) <= db ? 0 : w.w - Math.sign(w.w) * db; w.spin += w.w * dt;
    }

    // --- air
    const sp = Math.hypot(v[0], v[1], v[2]), dr = -0.5 * 1.205 * N.cda * sp; F[0] += dr * v[0]; F[1] += dr * v[1]; F[2] += dr * v[2];

    // --- water: slows and sinks
    const depth = this.waterDepth(wetWheels); if (depth > 0.5) this.water = true;
    if (this.water) { this.sink += dt; const k = 3.2; F[0] -= M * k * v[0]; F[2] -= M * k * v[2]; F[1] -= M * k * 1.6 * (v[1] + 0.75) - M * G; T[0] -= 3000 * om[0] + 1500 * (uz + 0.12 * fz); T[1] -= 3000 * om[1]; T[2] -= 3000 * om[2] - 1500 * (ux + 0.12 * fx); }

    // --- integrate velocity
    for (let k = 0; k < 3; k++) v[k] += dt * F[k] / M;
    { const I = this.I, a = m[0] * om[0] + m[1] * om[1] + m[2] * om[2], b = m[3] * om[0] + m[4] * om[1] + m[5] * om[2], c = m[6] * om[0] + m[7] * om[1] + m[8] * om[2], gx = b * c * (I[2] - I[1]), gy = c * a * (I[0] - I[2]), gz = a * b * (I[1] - I[0]);
      this.spinBy(dt * (T[0] - m[0] * gx - m[3] * gy - m[6] * gz), dt * (T[1] - m[1] * gx - m[4] * gy - m[7] * gz), dt * (T[2] - m[2] * gx - m[5] * gy - m[8] * gz)); const wl = Math.hypot(om[0], om[1], om[2]); if (wl > 9) { const s = 9 / wl; om[0] *= s; om[1] *= s; om[2] *= s; } }

    if (this.press > 0) this.limp(dt); this.walls(colliders, dt); this.edges(dt); this.sunk = sunk; this.scrapeGround(topG, wet, uy < 0.86 || grounded < 2);

    // --- integrate pose
    for (let k = 0; k < 3; k++) this.p[k] += dt * v[k];
    const q = this.q, hx = om[0] * dt / 2, hy = om[1] * dt / 2, hz = om[2] * dt / 2, [qx, qy, qz, qw] = q;
    q[0] = qx + hx * qw + hy * qz - hz * qy; q[1] = qy + hy * qw + hz * qx - hx * qz; q[2] = qz + hz * qw + hx * qy - hy * qx; q[3] = qw - hx * qx - hy * qy - hz * qz; const ql = Math.hypot(q[0], q[1], q[2], q[3]); for (let k = 0; k < 4; k++) q[k] /= ql;
    this.pose();
    const kx = (v[0] - v0x) / dt / G, ky = (v[1] - v0y) / dt / G, kz = (v[2] - v0z) / dt / G, s = 0.06;       // felt acceleration, smoothed over about 70 ms
    this.gLat += (clamp(kx * rxw + ky * ryw + kz * rzw + ryw, -4, 4) - this.gLat) * s; this.gLon += (clamp(kx * fx + ky * fy + kz * fz + fy, -4, 4) - this.gLon) * s;
    this.grounded = grounded; this.uy = uy; this.scrape *= 0.97; this.speed = speed;
  }

  waterDepth(wetWheels) {
    if (this.water) return 1; if (!wetWheels) return 0; const c = this.ctx.ground.sample(this.o[0], this.o[2], this.o[1], this.g); if (!c.water && wetWheels < 3) return 0;
    const level = this.waterLevel(this.o[0], this.o[2]); return level - this.o[1];
  }
  waterLevel(x, z) {
    const R = this.ctx.city?.river; if (R) for (const s of R) { let zmin = 1e9, zmax = -1e9, xmin = 1e9, xmax = -1e9; if (!s.bb) { for (const p of s.ring) { zmin = Math.min(zmin, p[1]); zmax = Math.max(zmax, p[1]); xmin = Math.min(xmin, p[0]); xmax = Math.max(xmax, p[0]); } s.bb = [xmin, zmin, xmax, zmax]; } const b = s.bb; if (x > b[0] - 1 && x < b[2] + 1 && z > b[1] - 1 && z < b[3] + 1) return Math.min(s.y0, s.y1); }
    return 0;
  }

  footprint(dt) {
    const m = this.m, b = this.box; let fx = -m[6], fz = -m[8], l = Math.hypot(fx, fz); if (l < 0.25) { fx = m[3]; fz = m[5]; l = Math.hypot(fx, fz) || 1; } fx /= l; fz /= l; const rx = -fz, rz = fx, ex = spec.width / 2, ey = spec.height / 2 - 0.05, ez = spec.length / 2;
    const ext = (dx, dz) => Math.abs(m[0] * dx + m[2] * dz) * ex + Math.abs(m[3] * dx + m[5] * dz) * ey + Math.abs(m[6] * dx + m[8] * dz) * ez, lean = 1 - Math.abs(m[4]);
    b.x = this.o[0] + m[3] * ey * (lean > 0.05 ? 1 : 0); b.z = this.o[2] + m[5] * ey * (lean > 0.05 ? 1 : 0); b.fx = fx; b.fz = fz;
    // when upright use the true size, so that small roll and pitch do not make the car wider
    b.hl = lean > 0.05 ? Math.min(ext(fx, fz), ez) : ez; b.hw = lean > 0.05 ? Math.min(ext(rx, rz), 1.1) : ex; b.ylo = this.o[1] + 0.22; b.yhi = this.o[1] + 1.35; return b;
  }
  walls(colliders, dt) {
    const v = this.v, om = this.w, C = this.contacts, A = this.A, M = this.M, was = Math.hypot(v[0], v[2]), reach = Math.hypot(v[0], v[2]) * dt + Math.abs(om[1]) * 2.2 * dt + 0.02; C.dx = v[0] * dt; C.dz = v[2] * dt; if (!colliders || !C.collect(colliders, this.footprint(dt), reach)) return;
    let n = C.n; const P = C.pool, hit = this.hit;
    for (let i = 0; i < n; i++) {
      const c = P[i], rx = c.x - this.p[0], rz = c.z - this.p[2]; c.rx = rx; c.rz = rz; if (A && c.tip && was > 4) this.brush(c, was); const T = c.o.push ? c.o : null, q = T ? T.all : null; if (q) q.x = q.z = 0; /* a car of the traffic: it has a speed and a weight of its own; all its sides share them */ c.ot = T ? -T.vx * c.nz + T.vz * c.nx : 0; c.vn = (v[0] + om[1] * rz) * c.nx + (v[2] - om[1] * rx) * c.nz - (T ? T.vx * c.nx + T.vz * c.nz : 0);
      if (c.o.breakable && (!A || c.o.mass) && c.vn < -1.2 && c.gap + c.vn * dt < 0) {           // light pole: takes a little momentum and is gone
        const me = 1 / this.invMass(rx, 0, rz, c.nx, 0, c.nz), mo = c.o.mass ?? 35, j = -c.vn * me * mo / (me + mo); this.impulse(c.nx * j, 0, c.nz * j, rx, 0, rz);
        c.o.off = true; this.brokenList.push(c.o, -c.vn); if (-c.vn > hit.speed) this.setHit(c, -c.vn); c.dead = true; continue;
      }
      if ((A || this.Q) && this.snaps(c, was) && c.gap + c.vn * dt < 0) {                 // arcade: thin things break off for 5 to 15 % of the speed, whatever the angle
        const k = 1 - clamp(0.05 + ((c.o.r ?? 0.1) - 0.05) * 0.9, 0.05, 0.15); v[0] *= k; v[2] *= k; om[1] *= 0.9; c.o.off = true; this.brokenList.push(c.o, -c.vn); c.dead = true; continue;
      }
      c.dead = false; c.mn = 1 / this.invMass(rx, 0, rz, c.nx, 0, c.nz); c.mt = 1 / this.invMass(rx, 0, rz, -c.nz, 0, c.nx); c.lev = 1; c.mu = 0.32; c.gl = 0; if (this.Q) { const D = this.tn.wall, gl = 1 - smooth(D.from, D.to, -c.vn / Math.max(1, was)), I0 = 1 / M; c.lev = 1 - D.ease * gl; c.mu = D.rub; c.mn = 1 / (I0 + c.lev * (1 / c.mn - I0)); c.mt = 1 / (I0 + c.lev * (1 / c.mt - I0)); }      // racing car: a brush along a wall rubs a little speed off and does not spin it round; what a lean costs: rub()
      // arcade: a glancing hit (up to about 35 degrees) pushes the car aside instead of turning or holding it
      if (A) { const gl = c.gl = A.turnT > 0 ? 1 : 1 - smooth(0.68, 0.92, -c.vn / Math.max(1, was)), I0 = 1 / M; c.lev = 1 - 0.85 * gl; c.mu = 0.32 - 0.29 * gl; c.mn = 1 / (I0 + c.lev * (1 / c.mn - I0)); c.mt = 1 / (I0 + c.lev * (1 / c.mt - I0)); }
      if (T) { c.mn = 1 / (1 / c.mn + 1 / T.kg); c.mt = 1 / (1 / c.mt + 1 / T.kg); }
      c.target = c.gap > 0 ? -c.gap / dt : 0; if (c.vn < -1.5 && c.gap + c.vn * dt < 0) c.target = Math.max(c.target, -c.vn * (0.05 + 0.2 * Math.exp(c.vn / 7)));
    }
    for (let it = 0; it < 6; it++) for (let i = 0; i < n; i++) {
      const c = P[i]; if (c.dead) continue; const px = v[0] + om[1] * c.rz, pz = v[2] - om[1] * c.rx, T = c.o.push ? c.o : null, vn = px * c.nx + pz * c.nz - (T ? (T.vx + T.all.x) * c.nx + (T.vz + T.all.z) * c.nz : 0), j = Math.max(0, c.jn + (c.target - vn) * c.mn), dj = j - c.jn; c.jn = j; if (dj && T) { T.all.x -= c.nx * dj / T.kg; T.all.z -= c.nz * dj / T.kg; } if (dj) this.impulse(c.nx * dj, 0, c.nz * dj, c.rx * c.lev, 0, c.rz * c.lev);
      if (c.jn > 0) { const vt = -(v[0] + om[1] * c.rz) * c.nz + (v[2] - om[1] * c.rx) * c.nx - c.ot, lim = c.mu * c.jn, t = clamp(c.jt - vt * c.mt, -lim, lim), d = t - c.jt; c.jt = t; if (d) this.impulse(-c.nz * d, 0, c.nx * d, c.rx * c.lev, 0, c.rz * c.lev); }
    }
    if (this.Q) for (let i = 0; i < n; i++) { const c = P[i]; if (!c.dead && c.jn > 0) this.rub(c.nx, c.nz, c.jn / M, METAL.test(c.o.kind) ? this.tn.wall.metal : 1); }
    if (A) this.deflect(P, n, was, dt);
    for (let i = 0; i < n; i++) {
      const c = P[i]; if (c.dead) continue; if (c.jn > 0) { if (c.o.push) c.o.push(c.jn, c.nx, c.nz, c.x, c.z); if (-c.vn > hit.speed) this.setHit(c, -c.vn); const vt = Math.abs(-(v[0]) * c.nz + v[2] * c.nx); if (vt > 0.5) this.scrape = Math.min(1, Math.max(this.scrape, vt / 12)); }
      if (A && c.jn > 0 && c.gl > 0.2 && !c.o.push) this.slide(c, was, dt);
      if (c.gap < -0.004) { const s = Math.min(0.06, (-c.gap - 0.004) * 0.35); this.p[0] += c.nx * s; this.p[2] += c.nz * s; }
    }
  }
  /** arcade: does this one give way? Everything marked breakable, reaks: true, and posts up to 15 cm radius (lamps, traffic lights, flag poles) unless reaks: false */
  snaps(c, was) { const o = c.o; if (o.breakable) return c.vn < -1.2; const b = o.breaks ?? (o.t === 1 && o.kind === 'pole' && o.r <= 0.15); return b && was > 3 && c.vn < -1.2; }
  /** arcade: a steep hit on something solid. The car keeps a good third of its speed, goes off along the surface to the side where the road goes on, and Arcade.turn brings the nose round. Pressed against a wall with the throttle down it gets away the same way, slowly. */
  deflect(P, n, was, dt) {
    const A = this.A, v = this.v; let c = null; for (let i = 0; i < n; i++) if (!P[i].dead && P[i].jn > 0 && !P[i].o.push && (!c || P[i].vn < c.vn)) c = P[i];
    const nose = c ? -(this.box.fx * c.nx + this.box.fz * c.nz) : 0; A.pinT = c && was < 2.5 && nose > 0.5 && this.ped.throttle > 0.4 && this.pt.gear > 0 ? A.pinT + dt : 0; if (!c) return;
    const share = -c.vn / Math.max(1, was), pinned = A.pinT > 0.3 && !!A.guide; if (!pinned && (was < 5 || share < 0.72 || A.turnT > 0.25)) return;
    const g = A.guide, tx = -c.nz, tz = c.nx, along = v[0] * tx + v[2] * tz, side = g && Math.abs(g[0] * tx + g[1] * tz) > 0.15 ? g[0] * tx + g[1] * tz : Math.abs(along) > 0.1 * was ? along : this.box.fx * tx + this.box.fz * tz, s = side < 0 ? -1 : 1, D = this.tn.bounce;
    const keep = D.keep + (D.glance - D.keep) * (1 - smooth(0.72, 0.94, share)), out = pinned ? 3.5 : Math.max(Math.min(was, 4.5), was * keep), a = pinned ? 0.5 : D.off, dx = tx * s * Math.cos(a) + c.nx * Math.sin(a), dz = tz * s * Math.cos(a) + c.nz * Math.sin(a);
    v[0] = dx * out; v[2] = dz * out; v[1] = Math.min(v[1], 1); A.turn(dx, dz, D.time); A.daze = pinned ? 0 : D.daze * smooth(12, 30, was) * smooth(0.72, 0.94, share);
  }
  /** arcade: an edge or a post that only catches the outer third of a metre of the nose steers the car round it instead of stopping it */
  brush(c, was) {
    const b = this.box, wide = this.arcade.k > 0.5, x = c.x - b.x, z = c.z - b.z, u = x * b.fx + z * b.fz, l = -x * b.fz + z * b.fx, s = l > 0 ? -1 : 1, v = this.v, ahead = v[0] * b.fx + v[2] * b.fz; if (Math.abs(l) < b.hw - (wide ? 0.62 : 0.36) || u * ahead < 0 || Math.abs(ahead) < (wide ? 0.6 : 0.8) * was || v[0] * c.nx + v[2] * c.nz > -0.45 * was) return;
    const d = ahead > 0 ? -0.45 : 0.45, q = 0.893 * s; c.nx = -b.fz * q + b.fx * d; c.nz = b.fx * q + b.fz * d;
  }
  /** arcade: after a glancing hit most of the speed goes on along the wall, and the nose turns along it. Never faster than before the hit. */
  slide(c, was, dt) {
    const v = this.v, m = this.m, om = this.w, now = Math.hypot(v[0], v[2]), l = Math.hypot(m[6], m[8]) || 1, fx = -m[6] / l, fz = -m[8] / l; let tx = -c.nz, tz = c.nx; if (v[0] * tx + v[2] * tz < 0) { tx = -tx; tz = -tz; }
    if (now > 3 && was > now) { const k = 1 + (was / now - 1) * 0.85 * c.gl; v[0] *= k; v[2] *= k; }
    if (fx * tx + fz * tz < 0.3 || this.speed < 3 || this.arcade.k > 0.5) return; const off = Math.asin(clamp(fz * tx - fx * tz, -1, 1)), into = fx * c.nx + fz * c.nz < 0 ? 1 : 0.3; om[1] += (off * 5 - om[1]) * Math.min(1, dt * 14 * into) * c.gl;
  }
  setHit(c, s) { const h = this.hit; h.speed = s; h.x = c.x; h.z = c.z; h.y = this.o[1] + 0.5; h.nx = c.nx; h.nz = c.nz; h.obj = c.o; h.kind = c.o?.kind ?? 'wall'; }
  /** Vertical ground faces without a collider (tunnel sides, the rim of the map) also stop the car. */
  edges(dt) {
    const v = this.v, om = this.w, g = this.ctx.ground;
    for (const w of this.wheels) if (w.wall && wallNormal(g, w.lx + (this.p[0] + w.px - w.lx) * 0.5, w.lz + (this.p[2] + w.pz - w.lz) * 0.5, w.ly, this.wn, w.deck ? w.edge : -1)) this.push(this.wn.x, this.wn.z, w.px, w.pz, 0.02, 'wall');
    const M = g.meta; if (!M) return; const x = this.p[0], z = this.p[2], pad = 8;
    if (g.region) {
      if (g.region.distance(x, z, this.wn) < pad) this.push(this.wn.x, this.wn.z, 0, 0, 0.01, 'edge');
      return;
    }
    if (x < M.x0 + pad) this.push(1, 0, 0, 0, 0.01, 'edge'); else if (x > M.x1 - pad) this.push(-1, 0, 0, 0, 0.01, 'edge'); if (z < M.z0 + pad) this.push(0, 1, 0, 0, 0.01, 'edge'); else if (z > M.z1 - pad) this.push(0, -1, 0, 0, 0.01, 'edge'); void v; void om; void dt;
  }
  /** Racing car: a brush costs the friction of the contact and nothing more. Whoever leans on a wall scrapes with the whole flank, wing and wheel against it: the more sideways speed the walls took lately (press, m/s), the more speed every further push costs. dv = m/s this push took across the wall */
  rub(nx, nz, dv, soft, base = 0) {
    const v = this.v, D = this.tn.wall, was = this.press; this.press += dv; const mu = base + D.lean * soft * smooth(D.press[0], D.press[1], was + dv * D.own) * smooth(3, 10, Math.hypot(v[0], v[2])); if (!(mu > 0)) return;
    const vt = v[2] * nx - v[0] * nz, d = clamp(vt, -mu * dv, mu * dv); v[0] += nz * d; v[2] -= nx * d;
  }
  /** the pressed-in wing drags on the tyre for a moment after a lean, then it is free again */
  limp(dt) {
    const v = this.v, D = this.tn.wall, s = Math.hypot(v[0], v[2]); this.press = this.press < 0.01 ? 0 : this.press * (1 - dt / PRESS); if (s < 3 || !D) return;
    const k = 1 - Math.min(0.5, Math.min(D.most, D.drag * Math.max(0, this.press - D.press[0]) * s / 25) * smooth(3, 10, s) * dt / s); v[0] *= k; v[2] *= k;
  }
  push(nx, nz, rx, rz, corr, kind) {
    const v = this.v, om = this.w, vn = (v[0] + om[1] * rz) * nx + (v[2] - om[1] * rx) * nz; this.p[0] += nx * corr; this.p[2] += nz * corr; if (vn >= 0) return;
    const j = -vn * 1.05 / this.invMass(rx, 0, rz, nx, 0, nz); this.impulse(nx * j, 0, nz * j, rx, 0, rz); if (this.Q && kind === 'wall') this.rub(nx, nz, j / this.M, 1, this.tn.wall.rub); const h = this.hit; if (-vn > h.speed) { h.speed = -vn; h.x = this.p[0] + rx; h.y = this.o[1] + 0.4; h.z = this.p[2] + rz; h.nx = nx; h.nz = nz; h.obj = null; h.kind = kind; }
  }
  /** Bumpers and sills glide over a kerb (tune.scrape). A car on its side or roof digs in with pillars and mirrors and stops. */
  scrapeGround(topG, wet, all) {
    const m = this.m, o = this.o, v = this.v, om = this.w, g = this.g;
    for (let i = 0, n = all ? POINTS.length : 6; i < n; i++) {
      const P = POINTS[i], x = o[0] + m[0] * P[0] + m[3] * P[1] + m[6] * P[2], y = o[1] + m[1] * P[0] + m[4] * P[1] + m[7] * P[2], z = o[2] + m[2] * P[0] + m[5] * P[1] + m[8] * P[2]; if (!all && y > topG + 0.6) continue;
      groundAt(this.ctx.ground, x, z, y - this.sunk, g, this.wheels[i & 1 ? 1 : 0].deck ? this.wheels[i & 1].edge : -1); const pen = (g.y + this.sunk - y) * g.ny; if (pen < 0 || g.water) continue;
      if (pen > 0.55) continue;
      const nx = g.nx, ny = g.ny, nz = g.nz, rx = x - this.p[0], ry = y - this.p[1], rz = z - this.p[2], vx = v[0] + om[1] * rz - om[2] * ry, vy = v[1] + om[2] * rx - om[0] * rz, vz = v[2] + om[0] * ry - om[1] * rx, vn = vx * nx + vy * ny + vz * nz;
      const s = Math.min(0.012, pen * 0.15); this.p[0] += nx * s; this.p[1] += ny * s; this.p[2] += nz * s; if (vn >= 0) continue;
      const j = -vn * (vn < -2 ? 1.1 : 1) / this.invMass(rx, ry, rz, nx, ny, nz); this.impulse(nx * j, ny * j, nz * j, rx, ry, rz);
      let tx = vx - nx * vn, ty = vy - ny * vn, tz = vz - nz * vn; const tl = Math.hypot(tx, ty, tz);
      if (tl > 1e-3) { tx /= tl; ty /= tl; tz /= tl; const mu = this.tn.scrape ?? 0.42, k = Math.min((mu + (Math.max(mu, 0.85) - mu) * (1 - smooth(0.3, 0.6, m[4]))) * wet * j, tl / this.invMass(rx, ry, rz, tx, ty, tz)); this.impulse(-tx * k, -ty * k, -tz * k, rx, ry, rz); if (tl > 1) this.scrape = Math.min(1, Math.max(this.scrape, tl / 14)); }
      if (-vn > 2 && -vn > this.hit.speed) { const h = this.hit; h.speed = -vn; h.x = x; h.y = y; h.z = z; h.nx = nx; h.nz = nz; h.obj = null; h.kind = 'ground'; }
    }
  }
}

export function matrixFromQuat(q, m) {
  const [x, y, z, w] = q, xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  m[0] = 1 - 2 * (yy + zz); m[1] = 2 * (xy + wz); m[2] = 2 * (xz - wy); m[3] = 2 * (xy - wz); m[4] = 1 - 2 * (xx + zz); m[5] = 2 * (yz + wx); m[6] = 2 * (xz + wy); m[7] = 2 * (yz - wx); m[8] = 1 - 2 * (xx + yy);
}
export function quatFromMatrix(m, q) {
  const t = m[0] + m[4] + m[8];
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q[3] = s / 4; q[0] = (m[5] - m[7]) / s; q[1] = (m[6] - m[2]) / s; q[2] = (m[1] - m[3]) / s; }
  else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; q[3] = (m[5] - m[7]) / s; q[0] = s / 4; q[1] = (m[3] + m[1]) / s; q[2] = (m[6] + m[2]) / s; }
  else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; q[3] = (m[6] - m[2]) / s; q[0] = (m[3] + m[1]) / s; q[1] = s / 4; q[2] = (m[7] + m[5]) / s; }
  else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; q[3] = (m[1] - m[3]) / s; q[0] = (m[6] + m[2]) / s; q[1] = (m[7] + m[5]) / s; q[2] = s / 4; }
}
