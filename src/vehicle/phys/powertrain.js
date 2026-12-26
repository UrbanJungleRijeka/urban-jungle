// Engine, clutch, gearbox, open differential. The clutch is solved implicitly, so a locked driveline is stable at any gear ratio.
import { spec, tune, torqueAt } from './spec.js';
const RPM = 30 / Math.PI, clamp = (v, a, b) => v < a ? a : v > b ? b : v, R = spec.wheelRadius;

export class Powertrain {
  constructor() { this.tn = tune; /** free roam with the realistic car (physics.js): shifts like an ordinary automatic. Races and drift keep the sporty one */ this.town = false; this.reset(); }
  reset() {
    this.w = spec.idleRpm / RPM; this.gear = 1; this.next = 1; this.shiftT = 0; this.sinceShift = 9; this.locked = false; this.cut = false; this.tc = 1;
    this.sinceLift = 9; this.sinceBend = 9; this.foot = this.firm = 0; this.revArmed = false; this.revT = 0; this.hold = 1; this.engage = this.bite = 0; this.torque = 0; this.drive = 0; this.fuelRate = 0;
  }
  get rpm() { return this.w * RPM; }
  ratio(g) { const N = this.tn; return N.ratios ? N.ratios[g] : spec.ratios[g] * spec.final; }
  shift(g) { if (g === this.gear && !this.shiftT) return; this.next = g; this.shiftT = this.tn.shift ?? 0.3; this.gear = g; this.locked = false; this.sinceShift = 0; }
  /** Pedals as the car sees them. In the automatic, holding the brake at a standstill selects reverse, where the pedals swap: only when pressed anew: a player holding the brake at a red light must never roll backwards. With the handbrake on it never does. */
  pedals(dt, inp, v, auto, assists, out) {
    let thr = inp.throttle, brk = inp.brake; const still = Math.abs(v) < 0.6;
    if (auto) {
      if (this.gear === 0) this.shift(1);
      if (this.gear > 0) {
        if (!still || inp.handbrake) { this.revArmed = false; this.revT = 0; } else if (brk < 0.08) { this.revArmed = true; this.revT = 0; }
        else if (thr < 0.1 && this.revArmed && brk > 0.3) { this.shift(-1); this.revT = 0; }
        if (v < -0.6 && thr > 0.05) { brk = Math.max(brk, thr); }                     // rolling backwards: throttle stops the roll first
      } else if (thr > 0.05 && v > -0.6) { this.shift(1); this.revArmed = false; } else { const t = thr; thr = brk; brk = t; }
    }
    // hill hold: at rest with no throttle the brakes stay on, and fade as the clutch takes over
    if (assists && still && thr < 0.04 && Math.abs(v) < 0.35) this.hold = Math.min(1, this.hold + dt * 8); else this.hold = Math.max(0, this.hold - dt * (Math.abs(v) > 0.6 ? 20 : 3.5));
    out.throttle = thr; out.brake = Math.max(brk, this.hold * 0.55); out.pedal = brk;
  }
  /** Free roam: revs for the next gear by the pedal of the last moments (half pedal 3400), up 1.3 s after the foot lifts, never while braking or in a bend and 0.5 s after it; down with a pedal that stays firm for 0.4 s or while braking, in a bend only with the pedal almost on the floor */
  townShift(v, thr, brk) {
    const g = this.gear, rpm = Math.abs(v) / R * this.ratio(g) * RPM / (this.tn.revs ?? 1), up = 2150 + 3750 * Math.pow(this.foot, 1.6), hard = brk > 0.25, bend = this.sinceBend < 0.5, down = hard ? 3500 : this.firm < 0.4 || bend && thr < 0.8 ? 1250 : 1250 + 3800 * thr * thr;
    if (g < 5 && this.sinceShift > 0.55 && rpm > up && (rpm > 6000 || (brk < 0.05 && !bend && (thr > 0.15 || this.sinceLift > 1.3)))) this.shift(g + 1);
    else if (g > 1 && this.sinceShift > (hard ? 0.26 : 0.45) && rpm < down) { const most = Math.min(5650, Math.max(up * 0.94, 2100)), fits = n => rpm * this.ratio(n) / this.ratio(g) < most; let n = g; do n--; while (n > 1 && !hard && !bend && thr > 0.8 && fits(n - 1)); if (fits(n)) this.shift(n); }
  }
  autoShift(dt, v, thr, brk, lat, skipFirst = false) {
    if (this.town) { /* quick to follow a firm press, a second to forget it: on keys people hold a speed by tapping */ this.foot += (thr - this.foot) * dt / (thr > this.foot ? 0.3 : 1); this.firm = thr > 0.3 ? this.firm + dt : 0; this.sinceBend = lat > 0.3 ? 0 : this.sinceBend + dt; this.sinceLift = thr > 0.15 ? 0 : this.sinceLift + dt; if (this.gear > 0 && !(this.shiftT > 0)) this.townShift(v, thr, brk); return; }
    this.sinceLift = thr > 0.15 ? 0 : this.sinceLift + dt; if (this.gear < 1 || this.shiftT > 0) return;
    const g = this.gear, rpm = Math.abs(v) / R * this.ratio(g) * RPM / (this.tn.revs ?? 1), /* revs = how much further this engine revs than the one the numbers here were made for */ up = this.tn.sport ? 3000 + 2900 * Math.pow(this.foot = Math.max(thr, this.foot - dt * 0.3), 1.6) : 2150 + 3750 * Math.pow(thr, 1.6), sport = this.tn.sport && brk > 0.25, down = sport ? 3500 : this.tn.sport ? 1800 + 2000 * thr * thr : 1250 + 2550 * thr * thr;      // sport: goes down through the gears while braking, so that the right one is in at the exit
    if (g < 5 && this.sinceShift > 0.55 && rpm > up && (rpm > 6000 || (brk < 0.05 && lat < 0.55 && (thr > 0.15 || this.sinceLift > (this.tn.sport ? 4 : 1.3))))) this.shift(g + 1);
    else if (g > (skipFirst ? 2 : 1) && this.sinceShift > (sport ? 0.26 : 0.45) && rpm < down && rpm * this.ratio(g - 1) / this.ratio(g) < Math.min(5650, Math.max(up * 0.94, 2100))) this.shift(g - 1);
  }
  /** wl, wr = speeds of the driven wheels predicted without the clutch. Returns the drive torque per driven wheel. */
  step(dt, thr, wl, wr, clutchPedal, on, power = 1) {
    const Ie = this.tn.flywheel ?? 0.13, limiter = this.tn.limiter ?? spec.limiter, G = this.ratio(this.gear), rpm = this.w * RPM; this.sinceShift += dt; let open = false, blend = 1;
    const wg = G * (wl + wr) * 0.5, fric = (11 + 0.0052 * rpm) * (this.tn.engineBrake ?? 1);
    if (rpm > limiter) this.cut = true; else if (rpm < limiter - 130) this.cut = false;
    let t = Math.pow(clamp(thr, 0, 1), 0.8) * this.tc;
    let Te = (this.cut ? 0 : t * (torqueAt(rpm, this.tn.torque) * power + fric)) - fric;
    if (rpm < spec.idleRpm + 120) Te = Math.max(Te, clamp((spec.idleRpm - rpm) * 0.5, -40, 70));      // idle control doubles as anti-stall
    if (this.shiftT > 0) { this.shiftT = Math.max(0, this.shiftT - dt); open = this.shiftT > 0.1; blend = 1 - this.shiftT / 0.1; if (open && this.gear) Te = clamp((Math.max(wg, spec.idleRpm / RPM) - this.w) * 2.2, -70, 90); }
    if (!on) Te = rpm > 5 ? -fric : 0;
    let T = 0;
    if (this.gear && !open && on) {
      const slip = this.w - wg, idle = spec.idleRpm / RPM;
      if (this.locked && wg < idle * 1.04) this.locked = false; else if (!this.locked && Math.abs(slip) < 7 && wg > idle * 1.12) this.locked = true;
      // slipping clutch: bites with rising revs when starting, and closes by itself once the gearbox side turns fast enough. Eased, so it never chatters.
      const start = clamp((rpm - 950 - 800 * thr * this.tc) / 1300, 0, 1) * (thr > 0.02 ? 1 : 0), roll = clamp((wg / idle - 1.05) * 1.6, 0, 0.7), want = this.locked ? 1 : Math.max(start, roll);
      const e = this.bite += clamp(want - this.bite, -14 * dt, this.locked ? 1 : 9 * dt);
      this.engage = e * blend * (1 - clamp(clutchPedal, 0, 1)); const cap = (this.tn.clutch ?? 230) * this.engage;
      T = clamp((slip + dt * Te / Ie) / (dt * (1 / Ie + G * G / (2 * this.tn.wheelInertia))), -cap, cap);
    } else this.engage = this.bite = 0;
    this.w = Math.max(0, this.w + dt * (Te - T) / Ie); this.torque = Te;
    this.fuelRate = on ? Math.max(0.00025, Math.max(0, Te + fric) * this.w * 0.27 / 3.6e6 / 0.745) : 0;    // litres per second at about 270 g/kWh
    return this.drive = G * T * 0.5 * (T > 0 ? 0.92 : 1);
  }
}
