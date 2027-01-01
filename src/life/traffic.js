// The moving traffic (docs/LIFE.md): cars, vans and city buses that keep to their lanes, to the limit, to lights and to right of way, and that brake for the player and for people.
// Only the thinking: no three.js, no DOM. cars_view.js draws what stands in `cars`. Positions: x, z = front axle; rx, rz = rear axle, which is towed as on a real car.
import { at, rank, busy, BRAKE } from './lanes.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, hypot = Math.hypot;
/** half width, front and rear end from the middle of the wheelbase, height, half wheelbase, wheel radius, kg, share of the traffic. As in vehicles.bin */
export const TYPES = {
  hatch: { w: 0.88, zf: 2.17, zr: 2.06, h: 1.45, ax: 1.31, R: 0.315, kg: 1300, n: 26 }, mini: { w: 0.80, zf: 1.83, zr: 1.76, h: 1.48, ax: 1.16, R: 0.288, kg: 1050, n: 16 }, sedan: { w: 0.86, zf: 2.15, zr: 2.05, h: 1.42, ax: 1.29, R: 0.302, kg: 1450, n: 13 },
  estate: { w: 0.895, zf: 2.22, zr: 2.42, h: 1.45, ax: 1.35, R: 0.32, kg: 1500, n: 11 }, suv: { w: 0.905, zf: 2.15, zr: 2.13, h: 1.585, ax: 1.31, R: 0.345, kg: 1700, n: 12 }, cross: { w: 0.895, zf: 2.13, zr: 2.10, h: 1.53, ax: 1.30, R: 0.345, kg: 1500, n: 9 },
  van: { w: 0.90, zf: 2.18, zr: 2.22, h: 1.82, ax: 1.36, R: 0.315, kg: 1600, n: 5 }, transit: { w: 0.99, zf: 2.62, zr: 2.90, h: 2.47, ax: 1.72, R: 0.345, kg: 2300, n: 5 }, old: { w: 0.79, zf: 1.82, zr: 1.75, h: 1.39, ax: 1.17, R: 0.274, kg: 900, n: 2 },
  bus: { w: 1.275, zf: 5.625, zr: 6.375, h: 3.05, ax: 2.975, R: 0.48, kg: 11500, n: 3, mid: -0.375 }, // mid: its axles do not lie even about the middle of the shape
};
const PAINT = [[18, 0xdcdcd8], [9, 0xe2e1dc], [16, 0xa9adb0], [9, 0x8b8f93], [11, 0x55595e], [16, 0x17181c], [6, 0x18233a], [5, 0x1b3557], [4, 0x6a0a0c], [2, 0x7c0d0e], [2, 0x2a4763], [2, 0xb3a78e], [2, 0x24402f], [1, 0xb8501c]];
const pick = (L, R) => { let r = R() * L.reduce((s, l) => s + l[0], 0); for (const l of L) if ((r -= l[0]) < 0) return l[1]; return L[0][1]; };
let ids = 0;

export class Traffic {
  /** world: { ground, colliders, lanes }; o: { most, near, far, gone, R } = how many, where new ones appear, where they go */
  constructor(world, o) { this.w = world; this.L = world.lanes; this.o = o; this.R = o.R ?? Math.random; this.cars = []; this.nodes = new Map(); this.zebras = []; this.horns = []; this.used = []; this.obst = []; this.t = 0; this.want = 0; this.wantAt = null; this.mass = 1; this.kinds = Object.keys(TYPES); }
  clear() { for (const c of this.cars) this._free(c); this.cars.length = 0; this.nodes.clear(); this.wantAt = null; }
  _free(c) { c.gone = true; for (const h of c.holds) this._release(h); c.holds.length = 0; if (c.box) { for (const o of c.box) this.w.colliders.lift(o); c.box = null; } }
  _node(n) { let q = this.nodes.get(n); if (!q) this.nodes.set(n, q = { hold: [], near: [] }); return q; }
  _release(h) { const l = this.nodes.get(h.turn.node)?.hold; if (l) { const i = l.indexOf(h); if (i >= 0) l.splice(i, 1); } }

  // ---------------------------------------------------------------- how many, and where
  /** how many vehicles belong within `far` metres of here: length of the streets times how busy they are */
  _count(p) {
    const { grid } = this.L.roads, C = 40, r = this.o.far, a = Math.floor((p.x - r) / C), b = Math.floor((p.x + r) / C), c = Math.floor((p.z - r) / C), d = Math.floor((p.z + r) / C), cells = this.cells = []; let sum = 0; const seen = new Set();
    for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const l = grid.get(i * 4096 + j); if (!l || hypot((i + 0.5) * C - p.x, (j + 0.5) * C - p.z) > r + 20) continue; const o = []; let g = 0;
      for (const [id, k] of l) { const go = this.L.go[id]; if (!go) continue; const e = this.L.E[id], A = e.pts[k], B = e.pts[k + 1], q = hypot(B[0] - A[0], B[2] - A[2]) / 1000 * busy(e) * this.L.count(e) * (go === 3 ? 2 : 1) * (this.boost?.(A[0], A[2]) ?? 1); const w = q / Math.max(1, Math.ceil(q * 1000 / busy(e) / C)); o.push([w, id, k]); g += w; const key = id * 4096 + k; if (!seen.has(key)) { seen.add(key); sum += q; } }
      if (o.length) cells.push({ x: (i + 0.5) * C, z: (j + 0.5) * C, o, g }); }
    this.wantAt = { x: p.x, z: p.z }; this.sum = sum; this.top = cells.reduce((m, c) => Math.max(m, c.g), 0) * 0.7;
  }
  /** one more vehicle somewhere on the streets around p. first: everywhere, else only far away or out of sight. eye: { x, z, fx, fz } */
  _spawn(p, eye, first) {
    const { L, R, o } = this, cells = this.cells; if (!cells?.length) return null; let c = null;
    for (let i = 0; i < 40; i++) { const q = cells[R() * cells.length | 0], d = hypot(q.x - p.x, q.z - p.z), dx = q.x - eye.x, dz = q.z - eye.z, l = hypot(dx, dz) || 1, seen = (dx * eye.fx + dz * eye.fz) / l > 0.35; if (d > o.far || !first && d < (seen ? o.near : o.near * 0.5) || q.g < R() * this.top) continue; /* in fast driving most are wanted ahead */ if (!first && p.v > 12 && (dx * p.vx + dz * p.vz) < 0 && R() < 0.75) continue; c = q; break; }
    if (!c) return null; let r = R() * c.g, s = c.o[0]; for (const q of c.o) { s = q; if ((r -= q[0]) < 0) break; } const [, id, k] = s, go = L.go[id], fwd = go === 3 ? R() < 0.5 : go === 1, e = L.E[id], n = L.count(e), w = L.lane(id, fwd, n > 1 && R() < 0.6 ? n - 1 : R() * n | 0), S = e.cum[k] + R() * (e.cum[k + 1] - e.cum[k]); return this.put(w, (fwd ? S : e.cum.at(-1) - S) - w.c0, null, p, first ? 16 : 0);
  }
  /** puts a vehicle on lane w at s, if there is room. gap: least distance from the player */
  put(w, s, name = null, p = null, gap = 0) {
    const { R } = this; if (s < 1 || s > w.len - 1) return null; name ??= pick(this.kinds.filter(k => (k !== 'bus' || rank(w.e) >= 3 && rank(w.e) < 7 && w.i === this.L.count(w.e) - 1) && (k !== 'transit' || rank(w.e) > 1)).map(k => [TYPES[k].n * (k === 'bus' ? 1.6 : 1), k]), R);
    const T = TYPES[name], q = at(w, s, {}), v = Math.min(q.lim, 25) * 0.85; if (p && hypot(q.x - p.x, q.z - p.z) < gap + T.zf) return null; for (const c of this.cars) { const d = hypot(c.x - q.x, c.z - q.z); if (d < 9 + T.zf + c.T.zr && Math.abs(c.y - q.y) < 5 && (d < 7 + (T.zf + c.T.zr) / 2 || c.way.id === w.id && c.way.fwd === w.fwd && c.way.i === w.i || !c.way.lane)) return null; }
    const van = name === 'transit' || name === 'van', tint = name === 'bus' ? 0xd4591a /* all orange below, as in Rijeka; the cream white is in the shape */ : van && R() < 0.6 ? 0xe9e9e6 : pick(PAINT, R), c = { n: ++ids, name, T, w: T.w, f: T.zf - T.ax, r: T.zr + T.ax, way: w, s, k: q.k, ahead: [], holds: [], v, a: 0, x: q.x, y: q.y, z: q.z, dx: q.dx, dz: q.dz, rx: q.x - q.dx * 2 * T.ax, rz: q.z - q.dz * 2 * T.ax, ry: q.y, oy: 0, or: 0, spin: 0, steer: 0, pitch: 0, roll: 0, fade: 0, brake: 0, blink: 0, wait: 0, dwell: 0, served: null, horn: 1.5 + R() * 3, bold: 0.9 + R() * 0.17, gapT: 0.95 + R() * 0.5, polite: R(), tint, plate: R() * 56 | 0, dirt: 0.2 + R() * 0.5, seed: R(), hit: null, lost: 0, box: null, d: 1e3 };
    this._look(c); let D = w.len - s; for (const q of c.ahead) { if (D > 60) break; c.v = Math.min(c.v, Math.sqrt(q.lim[0] ** 2 + 2 * BRAKE * Math.max(0, D - 1))); D += q.len; } D = -s; for (const q of [w, ...c.ahead]) { for (const { s: S, q: Q } of q.stops ?? []) if (Q.kind === 'signal' && D + S > c.f && Q.state() !== 'green') c.v = Math.min(c.v, Math.sqrt(3.4 * Math.max(0, D + S - c.f - 1.5))); D += q.len; } if (gap && (this.L.arms[c.ahead[0]?.node]?.length ?? 0) > 2) c.v = Math.min(c.v, Math.sqrt(4 * Math.max(0, w.len - s - c.f - 2))); /* all placed at once: everybody can still give way at the next junction */ this.cars.push(c); return c; // no faster than he could have come here
  }
  /** keeps enough of the way ahead known */
  _look(c) { let D = c.way.len - c.s; for (const w of c.ahead) D += w.len; const need = 45 + c.v * 5; let last = c.ahead.at(-1) ?? c.way; if (!last.lane) { c.ahead.push(last = last.b); D += last.len; } while (D < need && c.ahead.length < 14) { const t = this.L.next(last, this.R); if (!t) { c.end = true; return; } c.ahead.push(t, t.b); D += t.len + t.b.len; last = t.b; } }

  // ---------------------------------------------------------------- one step
  /** dt s; p: the player { x, y, z, vx, vz, v, fx, fz, on } (on = false: he flies); eye: the camera; obst: other things on the road [{ x, y, z, r, vx, vz }] */
  step(dt, p, eye, obst = []) {
    this.t += dt; this.p = p; const { cars, o } = this; if (!this.wantAt || hypot(p.x - this.wantAt.x, p.z - this.wantAt.z) > 60) this._count(p); this.want = Math.min(o.most, Math.round(this.sum * this.mass));
    for (let i = cars.length - 1; i >= 0; i--) { const c = cars[i]; c.d = hypot(c.x - eye.x, c.z - eye.z); const behind = (c.x - eye.x) * eye.fx + (c.z - eye.z) * eye.fz < 0, far = c.d > o.gone || behind && c.d > o.gone * 0.6 && p.v > 10; if (far || c.end && c.d > 60 && (behind || c.d > o.near) || c.lost > 25 && (behind && c.d > 40 || c.d > o.near)) { this._free(c); cars.splice(i, 1); } else if (c.out) { c.fade -= dt * 1.5; if (c.fade <= 0) { this._free(c); cars.splice(i, 1); } } }
    if (cars.length > this.want + 3) { let b = null; for (const c of cars) if (!c.out && c.d > (b?.d ?? o.near * 0.8)) b = c; if (b) b.out = true; } else for (let k = 0; k < 3 && cars.length < this.want; k++) this._spawn(p, eye, false);
    // the player as three circles, so that his length counts
    const O = this.obst; O.length = 0; if (p.on) for (const u of [-1.45, 0, 1.45]) O.push({ x: p.x + p.fx * u, y: p.y, z: p.z + p.fz * u, r: 0.92, vx: p.vx, vz: p.vz, me: true }); for (const q of obst) O.push(q);
    // who is where: per way, front first
    for (const w of this.used) { w.cars.length = 0; if (w.leave) w.leave.length = 0; if (w.kids) w.kids.length = 0; } this.used.length = 0; for (const n of this.nodes.values()) n.near.length = 0; const use = w => { if (!w.cars) w.cars = []; if (!w.used) { w.used = true; this.used.push(w); } return w.cars; };
    for (const c of cars) { if (c.hit) continue; use(c.way).push(c); if (!c.way.lane) { const a = c.way.a; use(a); const all = a.i ? this.L.lane(a.id, a.fwd, 0) : a; use(all); (all.kids ??= []).push(c); /* all lanes of a street side by side share this list */ if (c.s < c.r + 1) (a.leave ??= []).push([c, 0]); } else if (c.from && c.s < c.r + 1) { use(c.from.a); (c.from.a.leave ??= []).push([c, c.from.len]); } }
    for (const w of this.used) { w.used = false; if (w.cars.length > 1) w.cars.sort((a, b) => a.s - b.s); }
    for (const c of cars) { c.x1 = null; if (c.hit) continue; let D = c.way.len - c.s - c.f; for (const w of c.ahead) { if (D > 70) break; if (!w.lane && w.cross && !c.holds.some(h => h.turn === w)) { c.x1 = w; c.xD = D; this._node(w.node).near.push(c); break; } D += w.len; } }
    this.clock = (this.clock ?? 0) + dt; this.turnOf = (this.turnOf ?? 0) ^ 1; for (const c of cars) if (c.hit) this._slide(c, dt); else if (c.d < 170 || !c.set) this._drive(c, dt); else if ((c.n & 1) === this.turnOf) this._drive(c, dt * 2); // far away every other step is enough
    this._boxes(p);
  }
  /** the most a car may speed up when something at `gap` metres moves with u: intelligent driver model */
  _idm(c, gap, u, s0 = 1.9) { const v = c.v, want = s0 + Math.max(0, v * c.gapT + v * (v - u) / (2 * Math.sqrt(1.7 * BRAKE))); return gap < 0.15 ? -9 : 1.7 * (1 - (want / gap) ** 2); }
  _drive(c, dt) {
    const { L } = this, v = c.v; let a = 2.2, D = 0, lead = false, why = ''; const set = (x, w) => { if (x < a) { a = x; why = w; } }, halt = d => d < 0.05 ? -6 : v < 0.4 && d < 0.9 ? -2 : this._idm(c, d + 0.9, 0, 0.9);
    const q = at(c.way, c.s, c.p ??= {}, c.k); c.k = q.k; const big = c.name === 'bus', top = Math.min(q.lim * c.bold, big ? 14 : 99); if (v > top) set(-BRAKE * (1 + (v - top) * 0.25), 'limit'); else set((big ? 1.1 : 1.9) * (1 - (v / Math.max(top, 0.5)) ** 4), 'limit');
    let w = c.way, i = 0, s = c.s; const see = 14 + v * v / (2 * 1.7) + v * 1.2;
    for (;;) { // along the way ahead, piece by piece
      const skip = c.back && w === c.back.lane ? c.back.s : 0, base = D - (w === c.way ? s : skip); // skip: after a hit he comes back into the middle of a lane
      if (w !== c.way) { const u = w.lim[0] * c.bold; if (v > u) { const need = (v * v - u * u) / (2 * Math.max(0.5, D)); if (need > BRAKE * 0.8) set(-need * 1.05, 'bend'); } }
      if (w.stops) for (const { s: S, q: Q } of w.stops) { const d = base + S - c.f - 0.5; if (w === c.way && S < s + c.f - 1.2 || S < skip || d > see + 6) continue; const can = v * v / (2 * Math.max(0.3, d)) < 3.6;
        if (Q.kind === 'signal') { const st = Q.state(); if (st === 'red' || st === 'redyellow' || st === 'yellow' && can) { if (d > -1.5 && (can || st === 'red' && v * v / (2 * Math.max(0.3, d)) < 7)) { set(halt(d), 'red'); } } }
        else if (Q.kind === 'zebra') { const z = Q.z, on = z.on > 0 || z.want > 0 && c.polite < 0.8 && d > 3; if (on && can && d > -0.8 && !this._free4(z, w, S)) set(halt(d - 0.8), 'people'); }
        else if (Q.kind === 'bus' && big && c.served !== Q) { if (d < 0.8 && v < 0.5) { c.dwell += dt; if (c.dwell > 7 + c.seed * 6) { c.served = Q; c.dwell = 0; } } if (c.served !== Q) set(halt(Math.max(0.06, d)), 'stop'); } }
      // the one in front, also when he has just turned off this lane
      if (!lead && w.cars) { for (const o of w.cars) { if (o === c || o.s < skip || w === c.way && (o.s < s || o.s === s && o.n > c.n)) continue; lead = true; set(this._idm(c, base + o.s - o.r - c.f, o.v), 'car'); break; } }
      const kids = w.lane ? null : (w.a.i ? this.L.lane(w.a.id, w.a.fwd, 0) : w.a).kids; if (kids?.length) for (const o of kids) if (o !== c && o.way !== w && (w === c.way ? o.s > s : true)) { const S = o.s - o.r; if (S > w.len) continue; const one = o.way.a === w.a; if (S < 0 && !one) continue; let same = S < 0; /* his tail is still in the lane both come from */ if (!same) { const p = at(w, S, this._k ??= {}), x = o.x - o.dx * o.r, z = o.z - o.dz * o.r; same = Math.abs((x - p.x) * p.dz - (z - p.z) * p.dx) < c.w + o.w + (one ? 0.35 : 0.15); /* sideways only: the two bends are not equally long */ } if (same) set(this._idm(c, Math.max(0.1, base + S - c.f), o.v), 'car'); } // from the same lane, but he goes another way
      if (!lead && w.leave) for (const [o, l] of w.leave) if (o !== c) { const g = base + w.len + l + o.s - o.r - c.f; if (g < 40 && !(o.from === c.from && o.s < c.s)) { set(this._idm(c, Math.max(0.2, g), o.v), 'car'); } }
      D = base + w.len; if (D > see) break; const n = c.ahead[i++]; if (!n) { if (c.end) set(halt(D - c.f - 1), 'end'); break; }
      if (!n.lane && n.cross && !c.holds.some(h => h.turn === n)) { const d = D - c.f - 0.4 - (n.a.lane ? L.shy(n.a, true) : 0); if (d < 6 + v * v / (2 * 1.8) && this._enter(c, n, d)) { const h = { car: c, turn: n }; c.holds.push(h); this._node(n.node).hold.push(h); } else if (d > -2.5 || v < 0.5) set(halt(d), 'way'); else set(-6, 'way'); }
      w = n;
    }
    // player, other players, people in the way
    let me = false; for (const o of this.obst) { const dx = o.x - c.x, dz = o.z - c.z, d = hypot(dx, dz); if (d > see + 12 || Math.abs(o.y - c.y) > 3.2 || dx * c.dx + dz * c.dz < -1) continue; const g = this._onWay(c, o, Math.min(see + 8, 60)); if (g !== null) { const b = a; set(this._idm(c, Math.max(0.05, g.d - c.f - o.r), Math.max(0, o.vx * g.dx + o.vz * g.dz), o.me ? 2 : 1.6), 'obst'); if (a < b && o.me) me = true; } }
    a = clamp(a, -8.5, 2.2); if (a > c.a) a = Math.min(a, c.a + dt * 5); c.a = a; c.v = Math.max(0, v + a * dt); if (c.v < 0.05 && a <= 0.05) c.v = 0; c.why = why;
    if (c.v < 0.3) { c.wait += dt; if (why !== 'red' && why !== 'stop' && why !== 'people') c.lost += dt; } else { c.wait = 0; c.lost = Math.max(0, c.lost - dt * 3); }
    if (me && c.v < 1.2) { if ((c.horn -= dt) < 0) { c.horn = 5 + this.R() * 9; if (c.polite < 0.75) this.horns.push(c); } } else if (me && a < -6 && c.horn < 4) { c.horn = 6; this.horns.push(c); }
    this._move(c, dt); c.fade = Math.min(1, c.fade + dt * 1.6);
  }
  /** nobody on the crossing is near this lane or walks towards it */
  _free4(z, w, S) { if (z.want > 0 && !z.on || !z.near) return false; const q = at(w, S, this._z ??= {}); return !z.near(q.x, q.z); }
  /** distance along the way of a car at which something stands in it, or null */
  _onWay(c, o, far) { let w = c.way, s = c.s, D = 0, i = 0, k = c.k; const q = this._q ??= {}, r = c.w + o.r + 0.22; for (;;) { for (; s <= w.len; s += 1.7, D += 1.7) { if (D > far) return null; at(w, s, q, k); k = q.k; const dx = o.x - q.x, dz = o.z - q.z; if (Math.abs(dx * q.dx + dz * q.dz) < 1.7 && Math.abs(dz * q.dx - dx * q.dz) < r && Math.abs(o.y - q.y) < 3) return { d: D + dx * q.dx + dz * q.dz, dx: q.dx, dz: q.dz }; } s -= w.len; w = c.ahead[i++]; k = 0; if (!w) return null; } }
  /** may car c go into the crossing now? Nobody whose way crosses may be in it, nobody with priority may be near, and there must be room behind it */
  _enter(c, turn, d) {
    const N = this._node(turn.node), L = this.L; for (const h of N.hold) if (h.car !== c && L.conflict(turn, h.turn)) return false;
    const b = turn.b, last = b.cars?.[0]; if (last && last.v < 1.5 && last.s - last.r < c.f + c.r - 0.5 && turn.len > 4) return false;
    const t = (Math.max(0, d) + turn.len + c.r) / Math.max(3, c.v + 1.5), mine = this._prio(turn), bold = c.wait > 6 + c.seed * 4;
    if (!bold) for (const o of N.near) { if (o === c || !o.x1 || !L.conflict(turn, o.x1)) continue; if (o.why === 'red' && o.v < 6 || o.why === 'stop') continue; const his = this._prio(o.x1); if (his < mine || his === mine && !this._first(o.x1, turn, o, c)) continue; if (o.xD / Math.max(2, o.v + 0.5) < t + 0.7 && !(o.v < 0.3 && o.wait > 1.5)) return false; }
    const p = this.p; if (p?.on && p.v > 1.5) for (let k = 0; k <= 5; k++) { const x = p.x + p.vx * k * 0.4, z = p.z + p.vz * k * 0.4; if (Math.abs(p.y - c.y) < 4 && hypot(x - c.x, z - c.z) > 3) for (const q of turn.pts) if (hypot(q[0] - x, q[2] - z) < 2.6 && (p.x - c.x) * c.dx + (p.z - c.z) * c.dz > -2) return false; }
    return true;
  }
  _prio(t) { return t.prio ??= Math.round(rank(t.a.e)) * 2 - (this.minor?.has(t.a.id * 2 + (t.a.fwd ? 1 : 0)) ? 20 : 0); }
  /** of equal roads: who comes from the right goes first, and who turns left lets oncoming traffic pass */
  _first(his, my, o, c) { const f = c.dx * o.dx + c.dz * o.dz, right = o.dx * -c.dz + o.dz * c.dx; if (f < -0.5) return my.side < -0.5 && his.side > -0.5 || (my.side < -0.5) === (his.side < -0.5) && o.n < c.n; return Math.abs(f) > 0.8 ? o.n < c.n : right < 0; }

  // ---------------------------------------------------------------- moving
  _move(c, dt) {
    c.s += c.v * dt; while (c.s > c.way.len && c.ahead.length) { c.s -= c.way.len; if (!c.way.lane) c.from = c.way; c.way = c.ahead.shift(); c.k = 0; if (c.back && c.way === c.back.lane) { c.s += c.back.s; c.back = c.from = null; } if (c.way.lane && c.from?.b !== c.way) c.from = null; } if (c.s > c.way.len) c.s = c.way.len;
    if (c.holds.length) { const t = c.way.lane ? c.s > c.r + 0.3 + (c.from?.cross ? this.L.shy(c.way, false) : 0) ? null : c.from : c.way; for (let i = c.holds.length - 1; i >= 0; i--) { const h = c.holds[i]; if (h.turn !== t && !c.ahead.includes(h.turn)) { this._release(h); c.holds.splice(i, 1); } } }
    this._look(c); const q = at(c.way, c.s, c.p, c.k); c.k = q.k; c.vx = (q.x - c.x) / (dt || 1); c.vz = (q.z - c.z) / (dt || 1); c.x = q.x; c.z = q.z; this._tow(c, dt, q.y);
    const turn = c.way.lane ? c.ahead[0] : c.way, D = c.way.lane ? c.way.len - c.s : 0; c.blink = turn && !turn.lane && turn.cross && D < 32 && Math.abs(turn.side) > 0.5 ? Math.sign(turn.side) : c.dwell > 0 ? 1 : 0;
  }
  /** height of the real road s metres along way w: measured every 3 m when somebody needs it, and again after a second, because a phone gets the map in pieces and the ground is coarse until then */
  _road(w, s) {
    const G = w.gy ??= new Float32Array(Math.ceil(w.len / 3) + 1).fill(NaN), t = this.clock ?? 0; if (!(t - w.gt < 1)) { G.fill(NaN); w.gt = t; }
    const get = i => { if (G[i] === G[i]) return G[i]; const q = at(w, Math.min(i * 3, w.len), this._q ??= {}), y = this.w.ground.sample(q.x, q.z, q.y + 0.6, this._S ??= {}).y; return G[i] = Math.abs(y - q.y) < 1.6 ? y : q.y; };
    const u = clamp(s, 0, w.len), k = Math.min(u / 3 | 0, G.length - 2), a = get(k); if (k < 0) return get(0); const b = get(k + 1), d = Math.min(k * 3 + 3, w.len) - k * 3; return a + (b - a) * clamp((u - k * 3) / Math.max(d, 0.01), 0, 1);
  }
  /** the rear axle follows, wheels turn, the body leans, and all four corners find the ground */
  _tow(c, dt, wy) {
    const l = 2 * c.T.ax; let ux = c.x - c.rx, uz = c.z - c.rz; const m = hypot(ux, uz) || 1; ux /= m; uz /= m; const yaw = c.dx * uz - c.dz * ux; c.dx = ux; c.dz = uz; c.rx = c.x - ux * l; c.rz = c.z - uz * l; const q = c.p, st = Math.atan2(ux * q.dz - uz * q.dx, ux * q.dx + uz * q.dz); c.steer += (clamp(st, -0.6, 0.6) - c.steer) * Math.min(1, dt * 10); c.spin = (c.spin + c.v * dt / c.T.R) % 6283.185;
    const g = this.w.ground, S = this._S ??= {}; if (c.d > 55 || !c.set) { // from the stored heights of the lane: right at any distance and on every slope
      const w = c.way, y = this._road(w, c.s), b = c.s - l, f = w.lane ? c.from : w.a, r = b >= 0 ? this._road(w, b) : f && f.len + b >= 0 ? this._road(f, f.len + b) : g.sample(c.rx, c.rz, y + 0.6, S).y;
      c.oy += (y - wy - c.oy) * (c.set ? Math.min(1, dt * 5) : 1); c.ry = wy + c.oy + (Math.abs(r - y) < 2 ? r - y : 0); c.or *= 0.9; c.set = true;
    } else {
      const y = g.sample(c.x, c.z, wy + 0.6, S).y, o = Math.abs(y - wy) < 1.6 ? y - wy : 0, r = g.sample(c.rx, c.rz, c.ry + 0.6, S).y, w = c.w * 0.85; c.oy += (o - c.oy) * Math.min(1, dt * 12); c.ry = Math.abs(r - wy) < 3 ? c.ry + (r - c.ry) * Math.min(1, dt * 14) : wy;
      const L1 = g.sample(c.x + uz * w, c.z - ux * w, wy + 0.6, S).y, R1 = g.sample(c.x - uz * w, c.z + ux * w, wy + 0.6, S).y; c.or += (clamp((R1 - L1) / (2 * w), -0.12, 0.12) - c.or) * Math.min(1, dt * 8);
    }
    c.y = wy + c.oy; const k = Math.min(1, dt * 5); c.pitch += (clamp(-c.a * 0.004, -0.012, 0.022) - c.pitch) * k; c.roll += (clamp(yaw / (dt || 1) * c.v * 0.0045, -0.03, 0.03) - c.roll) * k; const b = c.a < -0.7 && c.why !== 'limit' || c.v < 0.2 ? 1 : 0; c.brake += (b - c.brake) * Math.min(1, dt * 14);
  }

  // ---------------------------------------------------------------- when the player drives into one
  /** four walls round every car near the player, which move with it (core/collide.js) */
  _boxes(p) {
    const C = this.w.colliders; for (const c of this.cars) { const near = p.on !== null && hypot(c.x - p.x, c.z - p.z) < 26 + p.v * 0.25 && Math.abs(c.y - p.y) < 12; if (!near) { if (c.box) { for (const o of c.box) C.lift(o); c.box = null; } continue; }
      if (!c.box) { const all = { x: 0, z: 0 }; c.box = [0, 1, 2, 3].map(() => ({ all, t: 0, ax: 0, az: 0, bx: 0, bz: 0, y0: 0, y1: 0, kind: 'traffic car', mark: 0, vx: 0, vz: 0, kg: c.T.kg, push: (j, nx, nz, x, z) => this._bump(c, j, nx, nz, x, z) })); }
      const mx = (c.x + c.rx) / 2, mz = (c.z + c.rz) / 2, X = c.w - 0.03, F = c.T.zf - 0.05, B = c.T.zr - 0.05, P = [[F, X], [F, -X], [-B, -X], [-B, X]].map(([a, b]) => [mx + c.dx * a - c.dz * b, mz + c.dz * a + c.dx * b]); for (let i = 0; i < 4; i++) { const o = c.box[i], q = P[i], r = P[(i + 1) % 4]; C.lift(o); o.ax = q[0]; o.az = q[1]; o.bx = r[0]; o.bz = r[1]; o.y0 = Math.min(c.y, c.ry) - 0.6; o.y1 = Math.max(c.y, c.ry) + c.T.h; o.vx = c.hit ? c.hit.vx : c.vx ?? 0; o.vz = c.hit ? c.hit.vz : c.vz ?? 0; C.drop(o); } }
  }
  /** a push of j (kg m/s) at x, z along -n: small ones only make him stop, larger ones throw him off his lane */
  _bump(c, j, nx, nz, x, z) {
    const dv = j / c.T.kg; if (dv < 0.02) return; if (!c.hit) { if (dv < 0.5) { const v = Math.max(0, c.v - (nx * c.dx + nz * c.dz) * dv), k = v - c.v; c.v = v; c.shock = 1; for (const o of c.box ?? []) { o.vx += c.dx * k; o.vz += c.dz * k; } return; } for (const h of c.holds) this._release(h); c.holds.length = 0; c.hit = { vx: c.vx ?? 0, vz: c.vz ?? 0, w: 0, t: 0, rest: 0 }; }
    const h = c.hit, mx = (c.x + c.rx) / 2, mz = (c.z + c.rz) / 2, rx = x - mx, rz = z - mz, I = (c.T.zf + c.T.zr) ** 2 / 10; h.vx -= nx * dv; h.vz -= nz * dv; h.w = clamp(h.w + (rz * -nx - rx * -nz) * dv / I, -5, 5); h.t = 0; h.rest = 0; for (const o of c.box ?? []) { o.vx = h.vx; o.vz = h.vz; }
  }
  /** sliding after a hit: tyres hold it, walls stop it. After a few seconds with the hazard lights on he drives on, if his lane is still in front of him */
  _slide(c, dt) {
    const h = c.hit; h.t += dt; let mx = (c.x + c.rx) / 2, mz = (c.z + c.rz) / 2; const along = h.vx * c.dx + h.vz * c.dz, side = -h.vx * c.dz + h.vz * c.dx, slow = (v, a) => Math.sign(v) * Math.max(0, Math.abs(v) - a * dt), l1 = slow(along, 4.2), s1 = slow(side, 7.5); h.vx = c.dx * l1 - c.dz * s1; h.vz = c.dz * l1 + c.dx * s1; h.w = slow(h.w, 4.5); mx += h.vx * dt; mz += h.vz * dt; const a = h.w * dt, cs = Math.cos(a), sn = Math.sin(a), ux = c.dx * cs + c.dz * sn, uz = c.dz * cs - c.dx * sn;
    for (const o of this.w.colliders.query(mx, mz, c.T.zf + 0.3, c.y + 0.3, c.y + 1.4, this._near ??= [])) { if (o.push || /cone|light/.test(o.kind)) continue; for (const u of [-1, 0, 1]) { const px = mx + ux * u * (c.T.zf - c.w), pz = mz + uz * u * (c.T.zf - c.w); let qx = o.x, qz = o.z, R = c.w + (o.r ?? 0); if (o.t === 0) { const ex = o.bx - o.ax, ez = o.bz - o.az, t = clamp(((px - o.ax) * ex + (pz - o.az) * ez) / (ex * ex + ez * ez || 1), 0, 1); qx = o.ax + ex * t; qz = o.az + ez * t; } const dx = px - qx, dz = pz - qz, d = hypot(dx, dz); if (d < R && d > 1e-3) { const n = [dx / d, dz / d], v = h.vx * n[0] + h.vz * n[1]; mx += n[0] * (R - d); mz += n[1] * (R - d); if (v < 0) { h.vx -= n[0] * v * 1.2; h.vz -= n[1] * v * 1.2; h.w *= 0.6; } } } }
    c.dx = ux; c.dz = uz; c.x = mx + ux * c.T.ax; c.z = mz + uz * c.T.ax; c.rx = mx - ux * c.T.ax; c.rz = mz - uz * c.T.ax; c.v = along; c.spin += along * dt / c.T.R; const g = this.w.ground, S = this._S ??= {}; c.y += (g.sample(c.x, c.z, c.y + 0.6, S).y - c.y) * Math.min(1, dt * 14); c.ry += (g.sample(c.rx, c.rz, c.ry + 0.6, S).y - c.ry) * Math.min(1, dt * 14); c.brake = 1; c.blink = 2; c.pitch *= 0.9; c.roll *= 0.9;
    if (hypot(h.vx, h.vz) < 0.15 && Math.abs(h.w) < 0.05) h.rest += dt; if (h.rest > 3 + c.seed * 3) this._rejoin(c);
  }
  _rejoin(c) {
    c.hit.rest = 1; c.lost += 2; let w = c.way.lane ? c.way : c.way.b, b = null; const q = {}; for (const l of [w, ...c.ahead.filter(a => a.lane).slice(0, 2)]) { for (let s = 1; s < l.len; s += 1.5) { at(l, s, q); const dx = q.x - c.x, dz = q.z - c.z, f = dx * c.dx + dz * c.dz, d = hypot(dx, dz); if (f < 5 || d > 16 || Math.abs(dz * c.dx - dx * c.dz) > f * 0.55 || q.dx * c.dx + q.dz * c.dz < 0.55) continue; b = { l, s, x: q.x, y: q.y, z: q.z, dx: q.dx, dz: q.dz, d }; break; } if (b) break; }
    if (!b) return; if (this.p?.on && hypot(this.p.x - (c.x + b.x) / 2, this.p.z - (c.z + b.z) / 2) < 5) return; const h = b.d * 0.4, pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8, r = 1 - t, A = r * r * r, B = 3 * r * r * t, C = 3 * r * t * t, E = t * t * t; pts.push([A * c.x + B * (c.x + c.dx * h) + C * (b.x - b.dx * h) + E * b.x, c.y + (b.y - c.y) * t, A * c.z + B * (c.z + c.dz * h) + C * (b.z - b.dz * h) + E * b.z]); }
    const cum = [0]; for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + hypot(pts[k][0] - pts[k - 1][0], pts[k][2] - pts[k - 1][2])); // a way of its own back into the lane, which from there on is a copy that starts at b.s
    c.way = { pts, cum: new Float32Array(cum), lim: new Float32Array(pts.length).fill(3.5), top: 3.5, len: cum.at(-1), a: b.l, b: b.l, node: -1, side: 0, cross: false, key: -c.n }; c.back = { lane: b.l, s: b.s }; c.ahead = []; c.s = 0; c.k = 0; c.v = 0; c.a = 0; c.hit = null; c.lost = 0; c.from = null; c.set = false; c.p = at(c.way, 0, {});
  }
}
