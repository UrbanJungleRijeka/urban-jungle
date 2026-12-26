// Drift points, chain and zones (docs/ARCADE.md 5). Pure: fed with angle, speed and contacts, so tools/arcade_bot.mjs can test the numbers alone.
import { HALF_W, HALF_L } from '../game/gaps.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
export const D = { min: 12, vmin: 7, rate: 100, zone: 1.5, hold: 2.2, link: 1.2, step: 0.25, max: 4, swing: 18, swingT: 1.4, swingPts: 60, wall: 150, wallT: 3, near: 50, spin: 100, slow: 4, clean: 300, wide: 2, pow: 2, fast: 3, push: 1.5, keep: 0.25, free: 2, fade: 0.5, b0: 8, sw0: 10, sw1: 26, mem: 2, i0: 1.2, i1: 2.8, join: 0.5, joinP: 6, joinT: 9.5, joinGap: 0.4, joinOver: 2.5, grades: [['S', 1], ['A', 0.7], ['B', 0.45], ['C', 0]] };
/** how much an angle (degrees) is worth, 0..1 */
export function angleFactor(b) { b = Math.abs(b); if (b < D.min || b > D.spin) return 0; if (b < 35) return lerp(0.4, 1, (b - D.min) / (35 - D.min)); if (b <= 55) return 1; if (b <= 80) return lerp(1, 0.4, (b - 55) / 25); return lerp(0.4, 0, (b - 80) / 20); }
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
/** the same without a step at the lower end: starts at 0 */
export function softAngle(b) { b = Math.abs(b); return b >= 35 ? angleFactor(b) : ease((b - D.b0) / (35 - D.b0)); }
/** squared: per metre of slide a fast one is worth more than a slow one */
export const speedFactor = v => Math.min(D.fast, (v / 11) ** D.pow);
export const gradeOf = (pts, par) => D.grades.find(g => pts >= par * g[1])[0];

export class Drift {
  /** emit(data): the `drift` events. loud = false (race circuits): only slides and zones are announced */
  constructor(emit, loud = true) { this.out = emit; this.loud = loud; this.soft = false; this.pay = [1, 1]; /* what a slide to the left and to the right is worth at this place */ /* drift circuits: every bonus grows smoothly (_soft) */ this.reset(); }
  reset() { this.total = 0; this.best = 0; this.pts = 0; this.links = 0; this.idle = 0; this.sliding = false; this.side = 0; this.quiet = 0; this.linkT = 0; this.swingAt = -9; this.swingSide = 0; this.time = 0; this.kissAt = -9; this.chain = 0; this.broke = 0; this.slideT = 0; this.longest = 0; this.zonePts = 0; this.inZone = false; this.a = 0; this.count = {}; this.bend = this.bendWas = -1; this.snake = 0; this.mem = [0, 0]; this.sw = [0, 0]; this.lv = 0; this.f = 0; this.paid = 0; this.top = 1; this.step = 0; this.flow = 0; this._apart(); }
  get mult() { return Math.min(D.max, 1 + D.step * this.links); }
  get left() { if (this.soft) return this.pts > 0 ? clamp(1 - this.idle / D.i1, 0, 1) : 0; return this.pts > 0 ? clamp(1 - this.idle / D.hold, 0, 1) : 0; }
  _emit(phase, p) { this.out({ phase, ...p }); }
  add(p) { this.pts += p; if (this.inZone) this.zonePts += p; this.idle = 0; }
  link(kind, pts = 0, n = 1) { if (pts) this.add(pts); this.links += n; this.count[kind] = (this.count[kind] ?? 0) + 1; if (this.loud && kind !== 'clean') this._emit('link', { kind, links: this.links, mult: this.mult, pts: Math.round(pts), side: this.side }); }
  /** beta in degrees (+ = moves right of the nose), v in m/s, wheels on the ground; valid = false gives no points (wrong way) */
  update(dt, beta, v, wheels, valid = true, boost = false) {
    if (this.soft) return this._soft(dt, beta, v, wheels, valid, boost);
    this.time += dt; const on = v > D.vmin && wheels >= 2 && valid, a = this.a = on ? angleFactor(beta) : 0, s = Math.sign(beta);
    if (v > D.slow && wheels >= 2 && Math.abs(beta) > D.spin) { this.breakUp('spin'); this._end(); return; }
    if (a > 0) {
      if (!this.sliding) { this.sliding = true; this.side = s; this.linkT = 0; this.slideT = 0; this._emit('start', { side: s }); } else if (this.quiet > 0.15) this.linkT = 0;
      this.quiet = 0; this.side = s; this.slideT += dt; this.longest = Math.max(this.longest, this.slideT); this.add(D.rate * a * speedFactor(v) * (this.inZone ? D.zone : 1) * (boost ? D.push : 1) * dt);
      if ((this.linkT += dt) >= D.link) { this.linkT -= D.link; this.link('hold'); }
      if (Math.abs(beta) >= D.swing) { if (this.swingSide && s !== this.swingSide && this.time - this.swingAt < D.swingT) this.link('switch', D.swingPts); this.swingSide = s; this.swingAt = this.time; }
    } else {
      if (this.sliding && (this.quiet += dt) > (Math.abs(beta) < D.min && this.time - this.swingAt < 0.8 ? 0.5 : 0.15)) this._end(); // swinging from side to side is one slide
      if (this.pts > 0) { this.idle += dt; if (this.idle >= D.hold) this.bank(); else if (v < D.slow) this.breakUp('slow'); }
    }
  }
  /** the same rules without a threshold that a few millimetres decide: the multiplier grows with every metre of slide, a change of side counts by how far the car swings, and a chain that pauses goes into the bank bit by bit */
  _soft(dt, beta, v, wheels, valid, boost) {
    this.time += dt; const b = Math.abs(beta), up = v > D.slow && wheels >= 2; if (up && b > D.spin) { this.breakUp('spin'); this._end(); return; }
    const raw = up && valid ? softAngle(b) * ease((v - 5.5) / 3) : 0, here = this.pay[beta < 0 ? 1 : 0], a = this.a = raw * here, s = beta < 0 ? 0 : 1, o = 1 - s; if (this.bend >= 0 && this.bend !== this.bendWas) { this.bendWas = this.bend; this.snake = 0; } const w = D.fade ** Math.max(0, this.snake - D.free);
    if (b >= D.min && a > 0) { if (!this.sliding) { this.sliding = true; this.slideT = 0; this._emit('start', { side: s ? 1 : -1 }); } this.quiet = 0; this.side = s ? 1 : -1; this.slideT += dt; this.longest = Math.max(this.longest, this.slideT); } else if (this.sliding && (this.quiet += dt) > 0.4) this._end();
    this.lv = Math.max(Math.min(1, a / 0.4), this.lv - dt / 0.8); const on = this._join(dt, raw, here, v, boost, b, s);
    if (a > 0) {
      const p = D.rate * a * speedFactor(v) * (this.inZone ? D.zone : 1) * (boost ? D.push : 1) * w * dt; this.pts += p; if (this.inZone) this.zonePts += p; this.links += Math.min(1, a / 0.4) * w * dt / D.link;
      // a change of side: as much as the smaller of the two swings; the last swing to the other side is forgotten within two seconds
      const q = ease((b - D.sw0) / (D.sw1 - D.sw0)) * Math.min(1, a / 0.2); this.mem[s] = Math.max(this.mem[s], q); this.sw[o] = Math.min(this.sw[o], 1 - q); const n = Math.min(q, clamp(this.mem[o] * 1.5, 0, 1)) - this.sw[s];
      if (n > 0) { const was = this.sw[s]; this.sw[s] += n; this.snake += n; this.links += n * w; this.pts += D.swingPts * n * w; if (this.inZone) this.zonePts += D.swingPts * n * w; if (was < 0.5 && this.sw[s] >= 0.5) { this.count.switch = (this.count.switch ?? 0) + 1; if (w > 0.5 && this.loud) this._emit('link', { kind: 'switch', links: Math.floor(this.links), mult: this.mult, pts: D.swingPts, side: this.side }); } }
    }
    this.mem[0] = Math.max(0, this.mem[0] - dt / D.mem); this.mem[1] = Math.max(0, this.mem[1] - dt / D.mem); this.top = Math.max(this.top, this.mult);
    if (Math.floor(this.links) > this.step) { this.step = Math.floor(this.links); this.count.hold = (this.count.hold ?? 0) + 1; if (this.loud) this._emit('link', { kind: 'hold', links: this.step, mult: this.mult, pts: 0, side: this.side }); }
    if (!(this.pts > 0)) return; this.idle = clamp(this.idle + dt * (on && a <= 0 ? 0 : 1 - 5 * Math.min(1, a / 0.2)), 0, D.i1); if (on) { const e = this.way / D.joinT, w = 0.6; this.idle = Math.max(this.idle, e < w ? D.i0 * e / w : D.i0 + (D.i1 - D.i0) * (e - w) / (1 - w)); } const f = ease((this.idle - D.i0) / (D.i1 - D.i0));
    if (f > this.f) { const was = this.pts * this.mult, rest = f >= 1 ? 0 : (1 - f) / (1 - this.f); this.pts *= rest; this.links *= rest; this._pay(was - this.pts * this.mult); this.step = Math.min(this.step, Math.floor(this.links)); } this.f = f;
    if (f >= 1) this.bank(); else if (v < D.slow && this.idle > 0) this.breakUp('slow');
  }
  /** from one bend sideways into the next: on the way the slide earns D.join of its normal pay, but only on paper. It is paid when the car arrives in ANOTHER bend, still sideways, at most D.joinT seconds later; the pay for the way fades out over D.joinP seconds. One change of side on the way is free, every further one makes the way D.joinOver seconds longer, so weaving loses the chain and holding one slide keeps it. Swinging on a straight that leads nowhere pays nothing. Returns true on the way: the chain ages more slowly meanwhile and is over with the time */
  _join(dt, raw, here, v, boost, b, s) {
    if (this.bend >= 0 && here > 0.5 && raw > 0.2) { if (this.from >= 0 && this.from !== this.bend && this.held > 0) { const p = this.held, n = Math.min(1, this.way / D.link); this.pts += p; if (this.inZone) this.zonePts += p; this.links += n; this.count.flow = (this.count.flow ?? 0) + 1; this.flow++; if (this.loud && p >= 25) this._emit('link', { kind: 'flow', n: this.flow + 1, links: Math.floor(this.links), mult: this.mult, pts: Math.round(p), side: this.side }); } this._apart(); this.from = this.bend; this.ws[s] = 1; return false; }
    if (this.from < 0) return false; const o = 1 - s, q = raw > 0.1 ? ease((b - D.sw0) / (D.sw1 - D.sw0)) : 0, was = Math.max(0, this.over - 1); this.ws[o] = Math.min(this.ws[o], 1 - q); if (q > this.ws[s]) { this.over += q - this.ws[s]; this.ws[s] = q; } this.way += dt + D.joinOver * (Math.max(0, this.over - 1) - was); this.gap = raw > 0.1 ? 0 : this.gap + dt; if (this.gap > D.joinGap || this.way > D.joinT) { this._apart(); return false; }
    this.held += D.rate * raw * speedFactor(v) * (this.inZone ? D.zone : 1) * (boost ? D.push : 1) * D.join * (1 - Math.min(1, here * 2)) * ease(D.joinP - this.way) * dt; return true;
  }
  _apart() { this.from = -1; this.held = this.way = this.gap = this.over = 0; this.ws = [0, 0]; }
  _pay(p) { this.paid += p; this.total += p; }
  _end() { if (this.sliding) { this.sliding = false; this.quiet = 0; this._emit('end', {}); } }
  near(g = 0) { if (this.soft) { const q = ease((0.55 - g) / 0.4) * this.lv; if (q > 0.05) this.link('near', D.near * q, q); return; } if (this.sliding) this.link('near', D.near); }
  /** rear corner touches a wall softly while sliding */
  kiss(beta) { if (Math.abs(beta) <= 15 || this.time - this.kissAt < D.wallT) return false; this.kissAt = this.time; this.link('wall', D.wall); return true; }
  bank() { if (this.soft) { if (!(this.pts > 0 || this.paid > 0)) return 0; this._pay(this.pts * this.mult); const sum = this.paid, m = Math.round(this.top * 20) / 20; this.best = Math.max(this.best, sum); this._clear(); if (this.loud && sum >= 25) this._emit('bank', { pts: Math.round(sum / m), mult: m, total: Math.round(this.total) }); return sum; }
    if (!(this.pts > 0)) return 0; const base = Math.round(this.pts), mult = this.mult, pts = Math.round(this.pts * mult); this.total += pts; this.best = Math.max(this.best, pts); this._clear(); if (this.loud && pts >= 25) this._emit('bank', { pts: base, mult, total: this.total }); return pts; }
  /** knock, spin, standstill, put back: the multiplier goes and only a quarter of the points stays, so a clean run beats a wild one. pts = what still counts, gone = what the player loses. The total never falls */
  breakUp(why) { this._apart(); if (this.soft) { if (!(this.pts > 0 || this.paid > 0)) return; const all = this.pts, keep = all * D.keep; this.total += keep; this.best = Math.max(this.best, this.paid + keep); this._clear(); this.broke++; if (this.loud && all >= 25) this._emit('lost', { pts: Math.round(keep), gone: Math.round(all - keep), why, total: Math.round(this.total) }); return; }
    if (!(this.pts > 0)) return; const all = Math.round(this.pts), pts = Math.round(all * D.keep); this.total += pts; this.best = Math.max(this.best, pts); this._clear(); if (this.loud && all >= 25) this._emit('lost', { pts, gone: all - pts, why, total: this.total }); }
  _clear() { this.flow = 0; /* bends joined in this chain */ this.pts = 0; this.links = 0; this.idle = 0; this.linkT = 0; this.chain++; this.paid = 0; this.top = 1; this.f = 0; this.step = 0; }
}

/** zones and clipping points of one circuit; works in both modes */
export class Zones {
  constructor(built, drift, hooks) { this.Z = (built.zones ?? []).filter(z => z.at); this.L = built.length; this.loop = built.loop; this.drift = drift; this.on = hooks; this.reset(); }
  reset() { this.cur = null; this.done = []; this.prev = null; this.drift.inZone = false; }
  /** put back, restart: the last corner positions are no longer a path */
  jump(back = false) { this.prev = null; const c = this.cur; if (back && c) { c.void = true; this.drift.zonePts = 0; } }
  /** a knock of 3 m/s or more: one leaves a B at best, more than two a C */
  hit() { if (this.cur) this.cur.hits++; }
  _in(z, s) { const [a, b] = z.at; return a <= b ? s >= a && s <= b : s >= a || s <= b; }
  /** s = metres in the lap, lap from 0 */
  update(s, lap, v, beta, speed) {
    const D0 = this.drift; let c = this.cur;
    if (c && !this._in(c.z, s)) { let past = s - c.z.at[1]; if (this.loop) past = ((past % this.L) + this.L * 1.5) % this.L - this.L / 2; if (past > 0) this._leave(true); else if (past < -((c.z.at[1] - c.z.at[0] + this.L) % this.L) - 30) this._leave(false); c = this.cur; }
    if (!c) for (const z of this.Z) if (this._in(z, s) && !this.done.includes(`${z.id}.${lap}`)) { c = this.cur = { z, lap, clips: (z.clips ?? []).map(q => ({ q, min: 9, on: false, hit: false, val: 0 })), chain: D0.chain, broke: D0.broke, hits: 0, void: false }; D0.zonePts = 0; this.on.zone?.({ on: true, id: z.id, name: z.name, par: z.par }); break; }
    D0.inZone = !!c && this._in(c.z, s);
    // swept corners of the car against the points: the nearest distance over the pass counts
    const h = v.heading * Math.PI / 180, fx = Math.sin(h), fz = -Math.cos(h), now = this._now ??= new Float64Array(8), was = this.prev; let k = 0;
    for (const u of [HALF_L, -HALF_L]) for (const w of [-HALF_W, HALF_W]) { now[k++] = v.pos.x + fx * u - fz * w; now[k++] = v.pos.z + fz * u + fx * w; }
    if (c && was) for (const p of c.clips) {
      if (p.hit) continue; const q = p.q, r = (q.r ?? (q.kind === 'in' ? 1.6 : 1.8)) + D.wide, o = q.kind === 'in' ? 0 : 4; let d = 9; if (Math.abs((q.y ?? v.pos.y) - v.pos.y) < 3) for (const i of [o, o + 2]) d = Math.min(d, seg(q.x, q.z, was[i], was[i + 1], now[i], now[i + 1]));
      if (D0.soft) { if (d < r) { p.on = true; p.min = Math.min(p.min, d); p.val = Math.max(p.val, clamp((r - d) / (r - 0.3), 0, 1) * D0.lv); } else if (p.on) this._soft(p); continue; }
      if (d < r && (Math.abs(beta) > D.min || (D.wide > 0 && D0.sliding)) && speed > 3) p.on = true; if (d < p.min) p.min = d; else if (p.on && (d > p.min + 0.05 || d > r)) this._clip(p, r);
      if (p.on && d > r && !p.hit) this._clip(p, r);
    }
    if (!this.prev) this.prev = new Float64Array(8); this.prev.set(now);
  }
  /** soft scoring: a point counts by how near and how sideways the car passed it */
  _soft(p) {
    p.hit = true; const D0 = this.drift, c = this.cur, q = p.near = p.val; if (q > 0.1) { D0.link('clip', 300 * q, q); this.on.clip?.({ pts: Math.round(300 * q), kind: p.q.kind, side: p.q.side, id: c.z.id }); } else if (q > 0) { D0.links += q; D0.add(300 * q); }
    if (c.clips.length > 1 && c.clips.every(e => e.hit) && c.broke === D0.broke) { const m = c.clips.reduce((a, e) => Math.min(a, e.near), 1); if (m > 0.15) c.clean = true; if (m > 0) D0.link('clean', D.clean * m, m); }
  }
  _clip(p, r) {
    p.hit = true; const D0 = this.drift, c = this.cur, near = clamp((r - p.min) / (r - 0.3), 0, 1), pts = D.wide > 0 ? Math.round(300 * near) : Math.round(100 + 200 * near); p.near = near; D0.link('clip', pts); this.on.clip?.({ pts, kind: p.q.kind, side: p.q.side, id: c.z.id });
    if (c.clips.length > 1 && c.clips.every(q => q.hit) && c.chain === D0.chain) { c.clean = true; D0.link('clean', D.wide > 0 ? Math.round(D.clean * c.clips.reduce((a, q) => Math.min(a, q.near), 1)) : D.clean, D.wide > 0 ? 1 : 2); }
  }
  _leave(fwd) {
    const c = this.cur, D0 = this.drift; this.cur = null; D0.inZone = false; this.on.zone?.({ on: false, id: c.z.id }); if (!fwd) return; this.done.push(`${c.z.id}.${c.lap}`);
    const pts = c.void ? 0 : Math.round(D0.zonePts), par = c.z.par || 1, g = gradeOf(pts, par), most = c.hits > 2 ? 'C' : c.hits ? 'B' : 'S', L = 'SABC'; this.on.grade?.({ id: c.z.id, name: c.z.name, pts, par, grade: L[Math.max(L.indexOf(g), L.indexOf(most))], clean: !!c.clean && !c.hits, hits: c.hits });
  }
}
function seg(x, z, ax, az, bx, bz) { const ex = bx - ax, ez = bz - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1); return Math.hypot(ax + ex * t - x, az + ez * t - z); }
