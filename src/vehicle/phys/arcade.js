// The arcade profile: what turns the rigid body of body.js into a car that is fun within five seconds. body.js calls it once per 1/240 s step and stays the only integrator:
//   steer()  speed-sensitive lock: the keys ask for a share of the grip there is, never for more
//   plan()   drift state machine and boost, before the wheels are looked at. Sets `k` (0 = the tyres steer the car, 1 = the slide is planned) and the acceleration a slide asks for
//   yaw()    yaw moment: tracks the wanted turn when gripping, holds the slide angle when drifting
// Angles in rad, right-hand positive: th = where the nose points relative to where the car travels. Slide forces go in at the contact patches in proportion to their load, so the car leans, and nothing pushes it in the air.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, toward = (v, t, d) => v < t ? Math.min(t, v + d) : Math.max(t, v - d), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const G = 9.81, RAD = Math.PI / 180;
export class Arcade {
  constructor(body) { this.b = body; /** how willingly the tail steps out: 0 racing (a slide needs the handbrake, a brake tap or a clear lift at full lock), 0.5 free roam (easier), 1 drift (full throttle at full lock is enough) */ this.loose = 0.5; /** free roam only: the car's own small boost, fills by itself. In a session the bar belongs to src/arcade and arrives as input.boost */ this.own = true; this.meter = 1; /** unit vector [x, z] from the car to the line ahead, set by physics.js in a session, else null */ this.guide = null; /** steering help 0..1, only for keys */ this.aid = 0; this.reset(); }
  reset() { this.k = 0; this.on = false; this.dir = 0; this.ref = 0; this.th = 0; this.time = 0; this.angle = 0; this.ax = this.ay = this.az = 0; this.aR = 0; this.grip = 1; this.brkT = this.liftT = this.powT = this.flipT = this.hbT = this.airT = 9; this.stab = 9; this.wasBrk = this.wasThr = 0; this.push = 0; this.spun = 0; this.boosting = false; this.seen = 0; this.v = 0; this.sn = 0; this.lim = 0.5; this.force = 0; this.jolt = 0; this.kick = 0; this.count = 0; this.clean = 1; this.brkMax = 0; this.stuck = false; this.lowT = 0; this.turnT = this.pinT = this.daze = this.tx = this.tz = this.help = 0; }
  /** after a hit: the nose comes round to (dx, dz), meanwhile the tyres do not hold the car */
  turn(dx, dz, time) { this.tx = dx; this.tz = dz; this.turnT = time; this.pinT = 0; this.end(false); this.push = 0; }
  /** angle from the nose to a direction, + = right */
  to(x, z) { const b = this.b.m, fx = -b[6], fz = -b[8]; return Math.atan2(-x * fz + z * fx, x * fx + z * fz); }
  /** a key knows only all or nothing: this moves its wish a little towards the turn the road ahead needs. Full lock held against it still wins. */
  assist(s, speed, lat, N) {
    this.help = 0; const g = this.guide; if (!this.aid || !g || speed < 5 || this.turnT > 0) return s; const V = Math.hypot(speed, lat), e = clamp(this.to(g[0], g[1]) - Math.atan2(lat, speed), -1.2, 1.2), look = 6 + V * 0.55, aMax = G * N.muy * this.grip * 0.93 * (1 + N.down * V * V / G);
    const need = clamp(2 * Math.sin(e) / look * V * V / aMax, -1, 1); this.help = clamp(need - s, -N.aid, N.aid) * this.aid * smooth(5, 12, speed); return clamp(s + this.help, -1, 1);
  }
  /** road-wheel angle for steering input s */
  steer(s, speed, N, L, lat = 0) {
    s = this.assist(s, speed, lat, N); const v = Math.abs(speed), lock = N.lock, aMax = G * N.muy * this.grip * 0.93 * (1 + N.down * v * v / G);
    if (this.k > 0.02 && speed > 2) { const c = clamp(-this.th * 0.9 + s * 0.16, -lock, lock), f = Math.min(1, this.k * 1.5); return c * f + s * Math.min(lock, Math.atan(L * aMax / Math.max(9, v * v)) + 0.09) * (1 - f); }
    // the slip the front tyres need for that force comes on top; a sliding car also gets the angle to catch it
    const lim = this.lim = Math.min(lock, Math.atan(L * aMax / Math.max(9, v * v)) + 0.1), over = speed > 5 ? -this.th : 0, a = Math.abs(s), turn = Math.min(lock, lim - 0.1 * (0.85 - 0.85 * a * a * a * a) * (lim < lock ? 1 : 0)); return clamp(s * turn + (Math.abs(over) > 0.1 ? over - Math.sign(over) * 0.1 : 0), -lock, lock);
  }
  begin(dir, kick) { this.on = true; this.dir = dir; this.time = this.seen = 0; this.ref = this.th; this.flipT = 0; this.kick = kick; this.hbT = 0; this.count++; }
  end(push) { if (!this.on) return; this.on = false; if (push && this.time > 0.6) { this.push = Math.min(0.75, 0.3 + 0.12 * this.time); } this.stab = this.liftT = 9; this.powT = 0; }
  /** One step: what starts and ends a slide, its angle, and the forces. The sideways grip of a slide comes from its angle and from the wheel: 0.7 and 0.4 in races and free roam (N.drift), 0.2 and 0.9 in drift sessions (N.show in spec.js). */
  plan(dt, inp, ped, speed, lat, vup, grounded, N) {
    const b = this.b, m = b.m, v = b.v, s = clamp(inp.steer, -1, 1), hb = inp.handbrake > 0.1, thr = ped.throttle, brk = ped.brake, V = this.v = Math.hypot(speed, lat), aS = Math.abs(s), sg = Math.sign(s), D = this.loose >= 1 && N.show ? N.show : N.drift;
    this.th = V > 1.5 ? Math.atan2(-lat, speed) : 0; const th = this.th, deg = Math.abs(th) / RAD;
    const s2 = clamp(s + this.help, -1, 1); this.sn = toward(this.sn, s2, dt * (s2 * this.sn < 0 || !s2 ? 12 : 8));
    // ---- what starts a slide
    if (brk > 0.3) this.brkT = this.wasBrk > 0.3 ? this.brkT + dt : 0; this.brkMax = this.wasBrk > 0.3 ? Math.max(this.brkMax, brk) : brk; const tapped = this.wasBrk > 0.3 && brk <= 0.3 && this.brkT < 0.35 && this.brkMax > 0.6; this.wasBrk = brk;
    const was = this.clean; if (brk > 0.15) this.clean = 0; else if (thr >= 0.15) this.clean = 1;       // clean = the lift was not followed by the brakes: braking into a corner and opening up again is no reason to slide
    if (thr < 0.15) this.liftT = this.wasThr >= 0.15 ? 0 : this.liftT + dt; const shy = this.loose < 0.5, stab = this.wasThr < 0.15 && thr >= 0.15 && was && this.liftT > 0.06 && this.liftT < 0.6; this.wasThr = thr; this.stab = stab ? 0 : this.stab + dt;
    // out of the circle after a spin: with key and throttle held, full lock on grip never gets past 22 km/h, so there the slide may start slower. Normal slow corners stay as they are
    this.lowT = V < 8 && thr > 0.9 && aS > 0.9 ? this.lowT + dt : 0; if (V > 8) this.stuck = false; else if ((V < 3 && thr > 0.9 && aS > 0.9) || this.spun > 0 || this.lowT > 2.5) this.stuck = true; const slow = this.stuck && this.loose >= 1 && D === N.show;
    this.powT = thr > 0.9 && aS > 0.9 && V > (slow ? 4.6 : 8) && V < 24 ? this.powT + dt : 0; this.spun = Math.max(0, this.spun - dt); this.push = Math.max(0, this.push - dt); this.airT = grounded > 1 ? 0 : this.airT + dt;
    if (!this.on && !this.spun && !this.turnT && speed > (slow ? 4.6 : 6.5) && grounded > 2) {
      if (hb && aS > 0.2) this.begin(sg, 1); else if (tapped && aS > 0.5 && speed > 10) this.begin(sg, 0.8); else if (this.stab < 0.25 && aS > (shy ? 0.85 : 0.6) && speed > 10) this.begin(sg, 0.7);
      else if (thr < 0.15 && brk < 0.1 && this.clean && this.liftT > (shy ? 0.22 : 0.14) && this.liftT < 0.7 && aS > (shy ? 0.92 : 0.75) && speed > (shy ? 15 : 13)) this.begin(sg, 0.6);
      else if (this.powT > (this.loose >= 1 ? 0.35 : b.pt.gear < 4 && this.boosting ? 0.25 : 9e9)) this.begin(sg, 0.6);
    }
    // ---- the slide: which side, which angle
    if (this.on) {
      const rel = s * this.dir; this.time += dt; this.hbT = hb ? this.hbT + dt : 0; this.kick = Math.max(0, this.kick - dt * 1.6);
      this.flipT = rel < -0.45 ? this.flipT + dt : 0; if (this.flipT > (D.flip ?? 0.07)) { this.dir = -this.dir; this.flipT = 0; }
      let goal, rate; const r = s * this.dir;
      if (r > 0.12) { goal = (D.min + (D.max - D.min) * clamp((r - 0.12) / 0.88, 0, 1)) * (thr > 0.15 || this.kick > 0 ? 1 : 0.72) + (hb ? 12 : 0); rate = this.ref * this.dir < 0 ? D.flick : 2.3 + 1.2 * this.kick; if (this.ref * this.dir > goal * RAD) rate = 1.2; }
      else { const keep = D.hold && !hb && (thr > 0.5 || brk > 0.3), a = this.ref * this.dir / RAD; goal = 0; rate = r < -0.1 ? (keep ? D.soft + (2.8 - D.soft) * Math.min(1, -r) : 2.8) : thr > 0.5 ? 0.95 : 1.7; if (keep && r >= -0.1) { if (a > D.hold) goal = D.hold; else if (a > 9) rate = D.fade; } }   // drift sessions: a pedal keeps the slide, letting go of both ends it
      if (this.hbT > 1 && r > 0.6) { goal = 60 + (this.hbT - 1) * 130; rate = 3; }                 // the handbrake held on and on: asked for a spin
      this.ref = toward(this.ref, goal * RAD * this.dir, rate * dt);
      if (deg > 82) { this.end(false); this.spun = 1.1; } else if (V < 4.5 || speed < 1 || this.airT > 0.7) this.end(false); else if (goal === 0 && Math.abs(this.ref) < 0.05 && deg < 7) this.end(true);
    }
    this.k = toward(this.k, this.on ? 1 : 0, dt * (this.on ? 9 : 7)); this.angle = deg; if (this.daze > 0 && !this.turnT) this.daze = Math.max(0, this.daze - dt); if (this.turnT > 0) { this.turnT = Math.max(0, this.turnT - dt); this.k = 1; if (this.turnT < 0.3 && Math.abs(this.to(this.tx, this.tz)) < 0.06) this.turnT = 0; }
    // ---- the path of the slide: the wider the angle and the more you steer in, the tighter; sliding rubs speed off, the throttle puts it back
    this.ax = this.ay = this.az = 0; this.aR = 0;
    if (this.k > 0 && V > 1 && !this.turnT) {
      const mu = this.grip, tight = 1 + D.tight * (1 - smooth(8, 17, V)), aR = this.aR = G * mu * D.grip * tight * ((D.angle ?? 0.7) * clamp(th / 0.6, -1, 1) * (D.hold ? smooth(0, 0.3, s * this.dir) : 1) + (D.wheel ?? 0.4) * s2) * (D.radius ? Math.min(1, V * V / (D.radius * G * mu * D.grip * tight * ((D.angle ?? 0.7) + (D.wheel ?? 0.4)))) : 1), T = thr * Math.min(D.pull, D.power * (1 + 0.35 * this.force) / V) * (0.2 + 0.8 * mu), S = G * mu * D.scrub * (1 - 0.12 * this.force) * Math.pow(Math.sin(Math.min(1.5, Math.abs(th))), 1.15) + brk * 7 * mu + (hb ? 1.6 * mu : 0), aT = T - S;
      let dx = v[0] - vup * m[3], dy = v[1] - vup * m[4], dz = v[2] - vup * m[5]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; const ex = dy * m[5] - dz * m[4], ey = dz * m[3] - dx * m[5], ez = dx * m[4] - dy * m[3], q = aR + G * ey;   // e = right of the direction of travel; cross fall is held
      this.ax = dx * aT + ex * q; this.ay = dy * aT + ey * q; this.az = dz * aT + ez * q;
    }
    // ---- boost: `force` is the strength really applied, 0..1
    let want = inp.boost > 0.5 && speed > -0.5 && brk < 0.3; if (this.own) { want = want && this.meter > (this.boosting ? 0 : 0.15); this.meter = clamp(this.meter + dt * (want ? -1 / N.boost.time : N.boost.own * (this.on && deg > 12 ? 3 : 1)), 0, 1); }
    if (want && !this.boosting && this.force < 0.2) this.jolt = 0.1; this.jolt = Math.max(0, this.jolt - dt); this.boosting = want; this.force = toward(this.force, want ? 1 : 0, dt * (want ? 12 : 5));
  }
  /** factor on the engine's torque */
  power(N) { const weak = this.daze > 0 && !this.turnT ? 0.1 : 1, top = N.top * (1 + N.boost.top * this.force); return weak * (1 + N.boost.power * this.force) * (1 + N.surge * smooth(16, 40, this.v)) * clamp((top - this.v) / 3, 0, 1); }
  /** push along the nose, m/s^2: boost, the first tenth of a second of it, and the small one at the end of a good slide */
  thrust(N, speed) { return this.turnT > 0 || this.daze > 0 ? 0 : this.force * N.boost.push * clamp((N.top * (1 + N.boost.top) - speed) / 4, 0, 1) + (this.jolt > 0 ? 7 : 0) + (this.push > 0 ? 3.2 : 0); }
  /** angular acceleration to the right about the car's up axis */
  yaw(yawR, speed, L, N, grounded) {
    const V = Math.max(3, this.v), th = this.th; let grip = 0; if (this.turnT > 0) return grounded ? clamp(100 * this.to(this.tx, this.tz) - 17 * yawR, -30, 30) : 0;
    if (grounded > 2 && speed > 3 && !this.spun) {
      const aMax = G * N.muy * this.grip * (1 + N.down * V * V / G), ref = this.sn * Math.min(aMax / V, speed * Math.tan(this.lim) / L), e = Math.abs(th) - 0.07;
      grip = clamp(6 * smooth(3, 9, speed) * (ref - yawR), -7, 7) + (e > 0 ? -Math.sign(th) * Math.min(12, e * 45) : 0);
    } else if (this.spun && grounded) grip = -yawR * 0.8;
    const w = D_WN; const slide = this.k > 0 && grounded > 1 ? clamp(w * w * (this.ref - th) - 1.7 * w * (yawR - this.aR / V), -26, 26) : 0; return grip * (1 - this.k) + slide * this.k;
  }
}
const D_WN = 9;
