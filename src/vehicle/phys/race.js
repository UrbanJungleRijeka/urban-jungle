// The racing car (?drive=real): what a driver has between the hands and the tyres. No force and no yaw moment comes from here: only the angle of the front wheels, the brake of a single wheel and a softer throttle.
// body.js owns the tyres, weight and springs; the numbers are REAL in spec.js. `aid` 0..1 = how much the electronics help (settings.assists off = 0).
//   steer()  a full key or stick asks for a little more than the front tyres can give, never for a ploughing 34 degrees at speed; wheels let go turn by themselves towards where the car really goes, as in any car with caster
//   abs()    how much brake slip a wheel may have: less for the rear axle in a bend, so that braking into a corner turns the car in and does not swap its ends
//   drive()  traction control: takes throttle away when the driven tyres are past their best, never more than needed
//   hold()   stability control: brakes one front wheel when the car turns clearly more than the wheel asks for; asleep after a pull at the handbrake
// Drift circuits let the driven wheels spin. Drift help adjusts the front wheels once
// the driver starts a slide. Power cuts and braking are reserved for a possible spin.
import { spec, REAL } from './spec.js';
const RAD = Math.PI / 180;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, G = 9.81;
/** road-wheel angle of full lock at speed v: what the bend at the limit of the grip needs, and a little more, so that full lock runs wide a bit and never ploughs */
export const lockAt = (v, grip, N, keys) => { const top = G * N.muy * grip * 0.94 * (1 + N.down * v * v / G); return Math.min(N.lock, Math.atan(spec.wheelbase * top / Math.max(9, v * v)) + N.over[keys ? 0 : 1] * (1 - N.overWet * (1 - grip))); };
export class Race {
  constructor(body) { this.b = body; this.aid = 1; this.keys = 0; /** steering help 0..1 (settings.steerHelp): how firmly the hands keep the turn that key or stick ask for */ this.help = 0.4; /** unit vector [x, z] from the car to the line ahead, only for keys and only in a race (physics.js), else null */ this.guide = null; /** 0..1 how much of the way to that turn the help goes (settings.lineHelp) */ this.line = 0; /** drift mode, and in it the drift help 0..1 */ this.show = false; this.always = false; this.save = 0; this.reset(); }
  reset() { this.grip = 1; this.beta = 0; this.front = 0; this.lim = 0.5; this.hbT = 9; this.esc = 0; this.last = 0; this.turn = 0; this.launch = false; }
  /** road-wheel angle for steering input s (+ = right). yawR = yaw rate to the right, lat = speed to the right */
  steer(s, v, lat, yawR, N, dt, hb, throttle = 0) {
    const a = Math.abs(v), lim = this.lim = lockAt(a, this.grip, N, this.keys); this.hbT = hb ? 0 : this.hbT + dt;
    // below town speed the first part of the way of stick, thumb or key turns the wheel less and the steering help is gentler, so that hands with a late answer do not weave. Full stick or key is full lock as before
    const slow = N.soft ? 1 - smooth(N.soft.from, N.soft.to, a) : 0; if (slow) s *= 1 - N.soft.mid * slow * (1 - Math.abs(s));
    // keys know only all or nothing: in a race the help rounds the wish off towards the turn that the road asks for, a limited step and never the whole way. Without a key it does next to nothing: the car does not drive itself
    const g = this.guide; if (g && this.line > 0 && v > 5 && !(this.show && this.save)) { const m = this.b.m, fx = -m[6], fz = -m[8], e = clamp(Math.atan2(-g[0] * fz + g[1] * fx, g[0] * fx + g[1] * fz) - Math.atan2(lat, v), -1.2, 1.2), need = clamp(2 * Math.sin(e) / (6 + a * 0.55) * a * a / (G * N.muy * this.grip * 0.94 * (1 + N.down * a * a / G)), -1, 1); s = clamp(s + clamp(need - s, -N.line[0], N.line[0]) * this.line * (N.line[2] + (1 - N.line[2]) * Math.min(1, Math.abs(s) * 4)) * smooth(5, 12, v), -1, 1); }
    // where the two axles travel, seen from the nose. tail = the slide: a car that only rolls round a bend has none at the rear axle
    const go = v > 3 ? Math.atan2(lat - yawR * spec.axleFront, a) : 0, tail = this.beta = v > 3 ? Math.atan2(lat - yawR * spec.axleRear, a) : 0, k = tail * go > 0 ? smooth(0.05, 0.15, Math.abs(tail)) * smooth(3, 8, v) : 0, h = Math.abs(s), caster = this.show ? N.drift.caster : N.caster; this.turn += ((tail - this.last) / dt - this.turn) * Math.min(1, dt * 25); this.last = tail;
    // in a slide: wheels let go turn by themselves the way the car goes (caster), and a key against the slide counts from there, so the same press catches a small slide and a big one
    // steering help: a key is a wish for a turn, not a wheel angle. The wheel is moved a few degrees at most so that the car turns as much as asked and stops turning when the key is let go. Only the front wheels do it, with the grip they have
    let fix = 0; if (this.help > 0 && v > 6) { const top = G * N.muy * this.grip * 0.94 * (1 + N.down * a * a / G), want = s * Math.min(top / a, a * Math.tan(lim) / spec.wheelbase); fix = clamp((want - yawR) * N.hands[0] * (slow ? 1 - N.soft.help * slow : 1) * this.help * Math.min(1, 14 / a), -N.hands[1], N.hands[1]) * smooth(6, 11, v) * (1 - k); }
    let d = s * lim + fix + go * k * (s * go >= 0 ? this.show ? caster + (1 - caster) * h : Math.max(h, (1 - h) * caster) : (1 - h) * caster);
    // the hands feel the wheel go light when the front tyres are past their best and turn it no further: a key held down stops at N.feel times the best slip. Not in a slide, not at walking pace, not in drift mode
    if (N.feel && this.keys && this.help > 0 && !this.show && s && v > 3) { const most = N.feel * N.aPeak[0] + 1 - smooth(3, 5, v) + k; d = s > 0 ? Math.min(d, Math.max(0, go + most)) : Math.max(d, Math.min(0, go - most)); }
    d = clamp(d, -N.lock, N.lock);
    if (this.show) {
      // Limit wheelspin only while leaving the grid. A flick or handbrake
      // releases this immediately, and it stays off through transitions.
      if (a < 0.5 && Math.abs(lat) < 0.5) this.launch = true;
      else if (hb || h > 0.55 || a >= 16 || Math.abs(tail) > 0.16) this.launch = false;
    }
    if (!this.show || !this.save || hb || v <= 4 || this.b.grounded < 2) return d;
    return this.balance(d, s, throttle, go, Math.atan2(lat, v), v, N);
  }
  /** Steer relative to where the front axle is moving. The sign of rear slip
   * gives a common frame for both directions: positive input deepens the drift.
   * At small angles give the wheel back so a held countersteer can change sides. */
  balance(wheel, steer, throttle, front, slip, speed, N) {
    const D = N.drift, side = -Math.sign(this.beta), angle = -side * slip;
    // At half strength the rack still needs enough travel to catch the slide.
    // The emergency brake and throttle cut scale linearly with the setting.
    const mix = this.save * (2 - this.save) * smooth(D.start * RAD, D.full * RAD, angle) * smooth(4, 8, speed);
    if (!mix) return wheel;
    const input = side * steer;
    // Reserve the last quarter of opposite lock for a deliberate change of direction.
    const trim = input * (input < 0 ? D.counter : D.turnIn) - D.transfer * smooth(0.75, 1, -input);
    const aim = D.goal - D.lift * (1 - throttle) + trim;
    // Dampen the measured rate of rotation into the slide, so a quick flick
    // gets caught earlier than a steady turn at the same angle.
    const delta = D.frontSlip * RAD + D.gain * (aim * RAD - angle) + D.damping * side * this.turn;
    const target = clamp(front + side * clamp(delta, -D.limit * RAD, D.limit * RAD), -N.lock, N.lock);
    return wheel + (target - wheel) * mix;
  }
  /** drift help: 0 up to the angle where it wakes, 1 where it does all it can. An angle that still grows counts as larger, one that shrinks as smaller */
  far(N) { const D = N.drift, b = Math.abs(this.beta) + this.turn * Math.sign(this.beta) * D.ahead; return this.save * smooth(D.from, D.to, b); }
  /** largest brake slip of a wheel, as a share of its peak */
  abs(w, N) { if (w.front) return 1.1; const y = Math.min(1, Math.abs(w.sy) / N.aPeak[1]); return 1.05 - (0.35 + 0.35 * this.aid) * y; }
  /** throttle share. ex, ey = how far the busier driven tyre is towards its best (1) along and across. In a bend only what the bend leaves over may go into drive, but always some: the throttle must be able to move the tail */
  drive(tc, ex, ey, dt, on, N, speed = 0) {
    if (this.show) {
      const power = clamp(tc + dt * clamp((1 - N.drift.cut * this.far(N) - tc) * 20, -8, 5), 0.1, 1);
      if (!this.launch || !this.save || !this.aid || speed <= 0) return power;
      const limit = clamp(tc + dt * (on ? clamp((0.95 + 0.1 * speed - ex) * 6, -6, 4) : 4), 0.15, 1);
      return power + (limit - power) * this.save * (1 - smooth(11, 16, speed));
    }
    if (!this.aid) return 1;
    const goal = (N.tcSlip + 0.5 * (1 - this.aid)) * (this.hbT < 1.5 ? 2.5 : 1), left = ey > 1.15 ? Math.max(0.15, 0.42 - (ey - 1.15) * 0.6) : Math.max(0.42, Math.sqrt(Math.max(0, 1 - ey * ey)));
    return clamp(tc + dt * (on ? clamp((goal * left - ex) * 6, -6, 4) : 4), 0.15, 1);
  }
  /** brake torque for the outer front wheel, + = the car turns too much to the right */
  hold(yawR, v, delta, N) {
    this.esc = 0; if (this.show) { const f = v > 4 ? this.far(N) : 0; return this.esc = -Math.sign(this.beta) * f * N.drift.brake; }
    if (!this.aid || v < 7 || this.hbT < 1.5) return 0; const cap = G * N.muy * this.grip / v, want = clamp(v * Math.tan(delta) / (spec.wheelbase * (1 + v * v / 900)), -cap, cap), e = yawR - want, over = Math.abs(yawR) > Math.abs(want) && yawR * e > 0 ? Math.abs(e) - N.escAt : 0;
    if (over > 0) this.esc = Math.sign(yawR) * Math.min(N.esc, over * 6000) * this.aid * smooth(0.07, 0.2, Math.abs(this.beta)); return this.esc;
  }
}
/** full locks per second: pressing at walking pace and at 130 km/h, letting go, going through the middle */
export const KEY = { slow: 3.4, fast: 1.8, back: 6, cross: 8 };
/** how the arrow keys turn the wheel: calm at speed, always quicker back to the middle, quickest through it to the other side */
export function keyRamp(steer, key, dt, v) {
  const f = clamp((Math.abs(v.speed) - 6) / 30, 0, 1), K = v.driftMode ? KEY : REAL.key ?? KEY, rate = key === 0 ? K.back : key * steer < 0 ? K.cross : K.slow + (K.fast - K.slow) * f, d = dt * rate; return steer < key ? Math.min(key, steer + d) : Math.max(key, steer - d);
}
