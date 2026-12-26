// "Gušt": watches how the car is driven and names what was done well. Tricks build a chain, the chain multiplies, and is banked after a while.
// Losing it takes a knock, an offence or a jolt; only the part that is not banked yet is lost.
import { besideCar, SOFT } from './gaps.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => ((a + 540) % 360) - 180;
export const HOLD = 14, JOLT = 0.74;             // seconds of driving a chain survives without a new trick; g that breaks it
export const MULT = [1, 1.5, 2, 2.5, 3, 3.5, 4]; // one step per two tricks

export class Style {
  constructor(ctx, game) {
    this.ctx = ctx; this.game = game; this.q = []; this.view = { smooth: 1, pts: 0, mult: 1, n: 0, left: 0, g: 0, gx: 0, gz: 0, total: 0 }; this.reset(true);
    const E = ctx.events; E.on('violation', () => this.lose('violation')); E.on('impact', e => { if (e?.kind !== 'ground' && Math.abs(e?.speed ?? 0) > 1.2) this.lose('impact'); });
  }
  /** all = also the running total of the session or job */
  reset(all = false) {
    this.pts = 0; this.n = 0; this.t = 0; this.smooth = 1; this.oil = 0; this.bend = null; this.stop = null; this.hill = null; this.pull = null; this.wave = 0; this.near = null; this.gap = 0; this.gapD = 0; this.cool = {}; this.time = 0; this.jolt = 0; this.pg = 0; this.wasMoving = 0; this.lights = this.stops = this.turns = null;
    if (all) { this.total = 0; this.best = 0; this.tricks = 0; this.counts = {}; this.lost = 0; }
  }
  get mult() { return MULT[Math.min(MULT.length - 1, this.n >> 1)]; }
  /** kind: text key style.<kind>; again = seconds before the same trick counts again */
  hit(kind, pts, again = 2, p = null) {
    if ((this.cool[kind] ?? -1) > this.time) return false; this.cool[kind] = this.time + again; const c = this.counts[kind] = (this.counts[kind] ?? 0) + 1, worth = Math.round(pts * (c > 6 ? 0.6 : 1)); // the seventh of the same kind is worth less: variety pays
    this.n++; this.tricks++; this.pts += worth; this.t = HOLD; this.ctx.events.emit('style', { kind, pts: worth, mult: this.mult, n: this.n, p }); return true;
  }
  bank() { if (!this.n) return 0; const got = Math.round(this.pts * this.mult); this.total += got; this.best = Math.max(this.best, got); const n = this.n; this.pts = 0; this.n = 0; this.t = 0; this.ctx.events.emit('chain', { state: 'bank', pts: got, n }); this.game.onGust?.(got); return got; }
  lose(why) { if (this.off) return; this.smooth = Math.min(this.smooth, 0.25); this.oil = 0; this.bend = null; this.wave = 0; if (!this.n) return; const pts = Math.round(this.pts * this.mult), n = this.n; this.lost += pts; this.pts = 0; this.n = 0; this.t = 0; this.ctx.events.emit('chain', { state: 'lost', pts, n, why }); }

  update(dt, v, lon, lat, rules) {
    const V = this.view; this.time += dt; const sp = Math.abs(v.speed), kmh = sp * 3.6, G = Math.hypot(lon, lat), jerk = Math.abs(G - this.pg) / Math.max(dt, 1e-3); this.pg = G; const legal = rules.level < 2 && !rules.wrongWay;
    // smoothness needle: falls at once, comes back slowly
    const want = clamp(1.12 - Math.max(0, G - 0.26) / 0.42 - Math.max(0, jerk - 1.6) / 9, 0, 1); this.smooth += (want - this.smooth) * Math.min(1, dt * (want < this.smooth ? 5 : 0.7));
    if (G > JOLT && sp > 1.5) { this.jolt += dt; if (this.jolt > 0.12) { this.jolt = -1.2; this.lose(lon < -0.5 ? 'brake' : 'bend'); this.game.onJolt?.(lon < -0.5 ? 'brake' : 'bend', G); } } else this.jolt = Math.min(0, this.jolt + dt);
    // ---- bends: one arc, no brakes in the middle, inside the comfort window
    const yaw = this.h === undefined ? 0 : wrap(v.heading - this.h); this.h = v.heading;
    if (Math.abs(lat) > 0.09 && sp > 3.5) { const s = Math.sign(lat); let b = this.bend; if (!b || b.s !== s) b = this.bend = { s, turn: 0, peak: 0, brake: 0, t: 0, calm: 0 }; b.turn += yaw; b.peak = Math.max(b.peak, G); b.brake = Math.max(b.brake, -lon); b.t += dt; b.calm = 0; }
    else if (this.bend && (this.bend.calm += dt) > 0.35) { const b = this.bend, a = Math.abs(b.turn); this.bend = null; if (legal && a > 38 && b.t > 1 && b.peak > 0.16 && b.peak < 0.56 && b.brake < 0.27) this.hit('bend', 30 + Math.min(90, a) * 0.35 + (b.peak > 0.34 ? 20 : 0), 2.5); }
    // ---- pulling away: the first thing anybody does, so the first thing that can be done well
    if (sp < 0.3) this.pull = { peak: 0, t: 0 }; else if (this.pull) { this.pull.peak = Math.max(this.pull.peak, G); if ((this.pull.t += dt) > 9) this.pull = null; else if (sp > 6.6) { const p = this.pull; this.pull = null; if (p.peak < 0.52) this.hit('start', 25, 40); } }
    // ---- stops: soft to the end; on a line or a marker is worth more
    if (sp > 5.5) { this.stop ??= { peak: 0, end: 0, v0: 0 }; this.stop.v0 = Math.max(this.stop.v0, sp); }
    if (this.stop) { const s = this.stop; if (lon < -0.05) { s.peak = Math.max(s.peak, -lon); if (sp < 1.6) s.end = Math.max(s.end, -lon); } else if (sp > 4) { s.peak = Math.max(0, s.peak - dt * 0.4); } if (sp < 0.12) { this.stop = null; if (s.peak < 0.42 && s.peak > 0.04) { const line = this._line(rules), tgt = this._target(v); if (tgt) this.hit('sridu', 90, 6); else if (line) this.hit('line', 70, 5); else if (s.end < 0.17) this.hit('soft', 25, 9); } } }
    // ---- hill start: this is Rijeka
    const q = v.quat, up = q ? 2 * (q.w * q.x - q.y * q.z) : 0; if (sp < 0.08) { this.still = (this.still ?? 0) + dt; if (this.still > 0.6 && up > 0.075) this.hill = { back: 0 }; } else { this.still = 0; if (this.hill) { this.hill.back = Math.min(this.hill.back, v.speed); if (this.hill.back < -0.25) this.hill = null; else if (v.speed > 3.2) { this.hill = null; this.hit('hill', 35, 8); } } }
    // ---- lights, STOP signs, turns: counted by the rules, so an offence never pays
    if (this.lights === null) { this.lights = rules.lightsPassed ?? 0; this.stops = rules.stopPassed ?? 0; this.turns = rules.turns ?? 0; }
    if ((rules.lightsPassed ?? 0) > this.lights) { this.lights = rules.lightsPassed; if (this.redT === undefined || this.time - this.redT > 4) { this.wave++; if (this.wave >= 2) this.hit('wave', Math.min(80, 20 * this.wave), 1, { n: this.wave }); } } if (sp < 0.5) { this.redT = this.time; this.wave = 0; } if (rules.stopPassed < this.stops) this.stops = rules.stopPassed;
    if ((rules.stopPassed ?? 0) > this.stops) { this.stops = rules.stopPassed; if ((rules.cool.stop ?? -1) < rules.t) this.hit('stopsign', 40, 3); }
    if ((rules.turns ?? 0) > this.turns) { this.turns = rules.turns; if ((rules.cool.indicator ?? -1) < rules.t) this.hit('signal', 15, 6); }
    // ---- like oil: 400 m without disturbing the coffee
    if (this.smooth > 0.62 && sp > 3) { this.oil += sp * dt; if (this.oil > 400) { this.oil = 0; this.hit('oil', 60, 5); } } else if (this.smooth < 0.45) this.oil = 0;
    this._gaps(dt, v, sp, kmh, legal);
    // ---- the chain lives on driving time; a red light does not eat it
    if (this.n && sp > 1.2) { this.t -= dt; if (this.t <= 0) this.bank(); }
    V.smooth = this.smooth; V.pts = this.pts; V.mult = this.mult; V.n = this.n; V.left = this.n ? clamp(this.t / HOLD, 0, 1) : 0; V.g = G; V.gx = lat; V.gz = lon; V.total = this.total;
  }
  /** nose within 1.8 m before a STOP or signal line */
  _line(r) { for (const s of r.nearStops ?? []) if (s.prev > -1.9 && s.prev < 0.7) return true; for (const s of r.nearSig ?? []) { const a = r.sigPrev.get(s); if (a > -1.9 && a < 0.7) return true; } return false; }
  _target(v) { const m = this.game.mission, s = m && !m.done && m.stages[m.i]; return !!s && s.type !== 'pass' && s.type !== 'bay' && Math.hypot(s.x - v.pos.x, s.z - v.pos.z) < 1.1; }
  /** close passes: distance from the car's side to poles and parked cars on both sides */
  _gaps(dt, v, sp, kmh, legal) {
    if (sp < 5) { this.near = null; this.gapD = 0; return; } let L = 9, R = 9, soft = null;
    besideCar(this.ctx.colliders, v, this.q, (o, side, g) => { if (side < 0) L = Math.min(L, g); else R = Math.min(R, g); if (SOFT.test(o.kind ?? '') && g < (soft?.g ?? 0.5)) soft = { g, o }; });
    if (soft && legal && kmh > 27) { if (!this.near) this.near = { g: soft.g, t: 0 }; this.near.g = Math.min(this.near.g, soft.g); this.near.t = 0; }
    else if (this.near && (this.near.t += dt) > 0.12) { const n = this.near; this.near = null; if (n.g > 0.02 && legal && (this.game.time - (this.game._hitT ?? -9)) > 1) this.hit('hair', n.g < 0.25 ? 55 : 35, 4, { n: Math.max(5, Math.round(n.g * 20) * 5) }); }
    if (L < 0.95 && R < 0.95 && kmh > 18 && legal) { this.gapD += sp * dt; if (this.gapD > 22) { this.gapD = 0; this.hit('needle', 70, 8); } } else this.gapD = 0;
  }
}
