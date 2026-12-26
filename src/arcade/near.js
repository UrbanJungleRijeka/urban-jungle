// Near misses (docs/ARCADE.md 4.6): "Za dlaku", "Uz zid", "Kroz ušicu igle". Reports through hit(kind, side, gap); wall ride also as `ride` while it lasts.
import { besideCar, SOFT } from '../game/gaps.js';
export const N = { hair: 0.55, hairV: 50 / 3.6, again: 4, calm: 0.5, wall: 0.45, wallV: 60 / 3.6, wallD: 12, needle: 0.9, needleD: 10, row: 1.2, line: 10, lineG: 1.6 }; // line: a gap of 10 m ends a parked row; one row counts once
const PARKED = /^parked/, WALL = /wall|building|barrier|quay|rail/, SOLID = o => o.kind !== 'cone';
/** a long railing is a wall to ride along, a short barrier is something to miss */
const small = o => SOFT.test(o.kind ?? '') || (o.kind === 'barrier' && !o.t && Math.hypot(o.bx - o.ax, o.bz - o.az) < 4);

export class Near {
  constructor(colliders, hit) { this.C = colliders; this.hit = hit; this.q = []; this.see = this.see.bind(this); this.reset(); }
  reset() { this.time = 0; this.cur = null; this.wait = []; this.seen = []; this.wallD = 0; this.wallSide = 0; this.ride = false; this.needD = 0; this.needAt = -9; this.rows = [{ d: 99, done: false }, { d: 99, done: false }]; this.pk = [9, 9]; }
  contact() { this.wait.length = 0; if (this.cur) this.cur.bad = true; this.wallD = 0; this.ride = false; this.needD = 0; }
  see(o, side, g) {
    if (!SOLID(o)) return; if (side < 0) this.L = Math.min(this.L, g); else this.R = Math.min(this.R, g);
    if (g < N.lineG && PARKED.test(o.kind ?? '')) this.pk[side < 0 ? 0 : 1] = g;
    if (small(o)) { if (g < this.sg) { this.sg = g; this.so = o; this.ss = side; } } else if (WALL.test(o.kind ?? '')) { if (g < this.wg) { this.wg = g; this.ws = side; } }
  }
  update(dt, v, speed) {
    this.time += dt; const T = this.time; for (let i = this.wait.length - 1; i >= 0; i--) { const w = this.wait[i]; if (T - w.t > N.calm) { this.wait.splice(i, 1); this.hit('hair', w.side, w.g); } }
    if (speed < 8) { this.cur = null; this.wallD = 0; this.ride = false; this.needD = 0; return; }
    this.L = this.R = this.sg = this.wg = 9; this.so = null; this.pk[0] = this.pk[1] = 9; besideCar(this.C, v, this.q, this.see);
    for (let i = 0; i < 2; i++) { const r = this.rows[i]; if (this.pk[i] < 9) r.d = 0; else if ((r.d += speed * dt) > N.line) r.done = false; }
    // ---- parked cars, poles, single barriers: counts once the car is past and half a second went by without a touch
    let c = this.cur; if (this.so && this.sg < N.hair && speed > N.hairV) { const o = this.so, x = o.t ? o.x : (o.ax + o.bx) / 2, z = o.t ? o.z : (o.az + o.bz) / 2; if (!c) c = this.cur = { t0: T, g: this.sg, side: this.ss, x, z, bad: false, row: PARKED.test(o.kind ?? '') ? this.rows[this.ss < 0 ? 0 : 1] : null }; c.last = T; c.x = x; c.z = z; if (this.sg < c.g) { c.g = this.sg; c.side = this.ss; } if (T - c.t0 > N.row) { this._pass(c); this.cur = null; } }
    else if (c && T - c.last > 0.12) { this._pass(c); this.cur = null; }
    // ---- wall ride
    if (this.wg < N.wall && speed > N.wallV) { if (this.ws !== this.wallSide) this.wallD = 0; this.wallSide = this.ws; const was = this.ride; this.wallD += speed * dt; this.ride = this.wallD > N.wallD; if (this.ride && !was) this.hit('wall', this.ws, this.wg); } else { this.wallD = 0; this.ride = false; }
    // ---- the eye of the needle
    if (this.L < N.needle && this.R < N.needle && speed > N.hairV) { this.needD += speed * dt; if (this.needD > N.needleD && T - this.needAt > 6) { this.needAt = T; this.needD = 0; this.hit('needle', 0, Math.max(this.L, this.R)); } } else this.needD = 0;
  }
  _pass(c) {
    if (c.bad || c.g < 0.02) return; const T = this.time, S = this.seen; for (let i = S.length - 1; i >= 0; i--) if (T - S[i].t > N.again) S.splice(i, 1);
    if (c.row) { if (c.row.done) return; c.row.done = true; }
    if (S.some(q => Math.hypot(q.x - c.x, q.z - c.z) < 2.5)) return; S.push({ x: c.x, z: c.z, t: T }); this.wait.push({ t: T, side: c.side, g: c.g });
  }
}
