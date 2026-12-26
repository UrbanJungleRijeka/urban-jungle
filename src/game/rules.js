// Traffic rules: watches the car against the road graph, signals, signs and surfaces, and calls hit(type, params).
import { FINES } from './data.js';
import { headingOf } from './nav.js';
const wrap = a => ((a + 540) % 360) - 180, PED = new Set(['pedestrian', 'sidewalk', 'steps']);
const COOL = { speed: 12, red: 6, stop: 6, oneway: 14, pedestrian: 14, lights: 45, indicator: 8, impact: 6 };
const BUF = 64, SIGNAL = 65;   // the indicator must have been on within the last 65 m: the turn itself takes up to 26 m, the rest is the approach

export class Rules {
  constructor(ctx, nav, hit) {
    this.ctx = ctx; this.nav = nav; this.hit = hit; this.cool = {}; this.t = 0; this.info = null; this.limit = 50; this.level = 0; this.wrongWay = false; this.warned = {};
    this.stops = []; const E = nav.edges, sig = (ctx.city.points ?? []).filter(p => p.type === 'traffic_signals');
    for (const p of ctx.city.points ?? []) {
      if (p.type !== 'stop' || p.edge === undefined) continue; const e = E[p.edge]; if (!e || e.cls === 'service' && !e.name) continue;
      if (sig.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 18)) continue;             // lights rule the junction, the sign is a fallback
      const L = e.cum[e.cum.length - 1], fwd = e.one ? true : p.direction ? p.direction !== 'backward' : p.s > L / 2, s = nav.point(p.edge, p.s, fwd);
      this.stops.push({ x: s.x, y: s.y, z: s.z, fwd, edge: p.edge, dx: Math.sin(s.heading * Math.PI / 180), dz: -Math.cos(s.heading * Math.PI / 180), min: 99, prev: -1, w: e.w });
    }
    this.hx = new Float32Array(BUF); this.hz = new Float32Array(BUF); this.hh = new Float32Array(BUF); this.he = new Int32Array(BUF).fill(-1); this.reset();
  }
  reset() { this.n = 0; this.trav = 0; this.last = null; this.over = 0; this.grace = 0; this.ped = 0; this.wrong = 0; this.wrongD = 0; this.dark = 0; this.odo = 0; this.freeTurn = 0; this.pend = null; this.indL = this.indR = -999; this.turnAt = -99; this.stopPassed = 0; this.signals = null; this.near = []; this.nearT = 0; this.level = 0; this.wrongWay = false; for (const s of this.stops) { s.min = 99; s.prev = -1; } this.sigPrev = new Map(); }
  _hit(type, p, key = type) { if ((this.cool[key] ?? -1) > this.t) return false; this.cool[key] = this.t + (COOL[key] ?? 8); this.hit(type, p ?? {}); return true; }

  /** street under the car, refreshed a few times per second */
  _road(v) {
    const r = this.ctx.roads.nearest(v.pos.x, v.pos.z, v.pos.y, 22, e => this.nav.public(e) || e.access === 'private'); if (!r) { this.info = null; return; }
    // on a dual carriageway prefer the side we are travelling along
    if (r.edge.one && r.edge.cls !== 'service') { const a = this._along(v, r); if (a < -0.3) { const h = v.heading * Math.PI / 180, q = this.ctx.roads.nearest(v.pos.x, v.pos.z, v.pos.y, 12, e => this.nav.public(e) && e !== r.edge); if (q && q.dist < q.edge.w / 2 + 1.2 && (!q.edge.one || q.dirx * Math.sin(h) - q.dirz * Math.cos(h) > 0.4)) { this._set(q); return; } } }
    this._set(r);
  }
  _set(r) { const old = this.info?.edge; this.info = r; if (old !== r.edge) { const l = this.free?.[r.edge.name] ?? (r.edge.speed || 50); if (l < this.limit) this.grace = 2.5; this.limit = l; } }
  _along(v, r) { const h = v.heading * Math.PI / 180; return r.dirx * Math.sin(h) - r.dirz * Math.cos(h); }

  update(dt, v, signals) {
    this.t += dt; const sp = Math.abs(v.speed), kmh = sp * 3.6;
    this.nearT -= dt; if (this.nearT <= 0) { this.nearT = 0.12; this._road(v); this.nearStops = this.stops.filter(s => Math.abs(s.x - v.pos.x) < 45 && Math.abs(s.z - v.pos.z) < 45); this.nearSig = Array.isArray(signals) ? signals.filter(s => Math.abs(s.x - v.pos.x) < 60 && Math.abs(s.z - v.pos.z) < 60) : null; }
    this.grace -= dt; const r = this.info;
    this.odo += sp * dt; if (v.indicators === -1) this.indL = this.odo; if (v.indicators === 1) this.indR = this.odo; // where, not when: waiting at a light does not use the signal up
    // ---- speed
    const lim = this.limit; this.level = r && kmh > lim * 1.1 ? 2 : r && kmh > lim + 1 ? 1 : 0;
    if (this.level === 2 && this.grace <= 0) { this.over += dt; this.peak = Math.max(this.peak ?? 0, kmh); if (this.over > 1.4) { const d = this.peak - lim, k = d <= 10 ? 1 : d <= 20 ? 2 : d <= 30 ? 3 : d <= 50 ? 4 : 5; this._hit(`speed${k}`, { v: Math.round(this.peak), l: lim }, 'speed'); this.over = 0; this.peak = 0; } } else { this.over = Math.max(0, this.over - dt * 2); if (!this.over) this.peak = 0; }
    // ---- surfaces people walk on
    const kerb = r && r.edge.cls !== 'pedestrian' && r.dist < r.edge.w / 2 + 1.2; // clipping a corner on a 4 m street is not driving through a pedestrian zone
    if (PED.has(v.surface) && sp > 1 && !v.onDeck && !kerb && !(this.yard && Math.hypot(v.pos.x - this.yard.x, v.pos.z - this.yard.z) < this.yard.r)) { this.ped += dt; if (this.ped > 1.5) { this._hit('pedestrian'); this.ped = 0; } } else this.ped = Math.max(0, this.ped - dt);
    // ---- wrong way
    const L = r ? r.edge.cum[r.edge.cum.length - 1] : 0, on = r && r.edge.one && r.edge.cls !== 'service' && r.dist < r.edge.w / 2 + 0.8 && v.speed > 2 && this._along(v, r) < -0.6, exempt = r && (this.nav.opened.has(r.id) || !this.nav.usable(r.edge)); // two-way by order of the map: streets whose loop closes outside it, and stubs at the rim
    if (on && !exempt) { this.wrong += dt; this.wrongD += sp * dt; if (this.wrong > 1.6 && this.wrongD > Math.min(16, L * 0.6)) this._hit('oneway'); } else { this.wrong = Math.max(0, this.wrong - dt * 3); if (!this.wrong) this.wrongD = 0; }
    this.wrongWay = this.wrong > 0.8; this.onExit = !!(on && exempt);
    // ---- lights
    const night = (this.ctx.shared?.uNight?.value ?? 0) > 0.55 || (() => { const h = this.ctx.mods.environment?.time; return h !== undefined && (h < 5.2 || h > 21.2); })();
    if (night && !v.headlights && sp > 3) { this.dark += dt; if (this.dark > 3 && !this.warned.lights) { this.warned.lights = this.t; this.hit('lightswarn', {}); } if (this.dark > 18) { this._hit('lights'); this.dark = 3.5; } } else if (v.headlights) { this.dark = 0; this.warned.lights = 0; }
    this.night = night;
    // ---- stop signs: s < 0 before the line, crossing it needs a standstill within the last 9 m
    const fx = Math.sin(v.heading * Math.PI / 180), fz = -Math.cos(v.heading * Math.PI / 180), nose = 1.9, px = v.pos.x + fx * nose, pz = v.pos.z + fz * nose;
    for (const s of this.nearStops ?? []) {
      const ox = px - s.x, oz = pz - s.z, a = ox * s.dx + oz * s.dz, lat = ox * -s.dz + oz * s.dx, ok = Math.abs(lat) < s.w / 2 + 1.5 && fx * s.dx + fz * s.dz > 0.6 && Math.abs(v.pos.y - s.y) < 3;
      if (ok && a > -9 && a < 3) s.min = Math.min(s.min, sp); if (ok && s.prev <= 2.5 && a > 2.5 && s.prev > -6) { this.stopPassed++; if (s.min > 0.45) this._hit('stop'); s.min = 99; } if (a < -14 || a > 8) s.min = 99; s.prev = ok ? a : 99;
    }
    // ---- red lights
    if (this.nearSig) for (const s of this.nearSig) {
      const p = this._line(s); if (!p) continue; const ox = px - p.x, oz = pz - p.z, a = ox * p.dx + oz * p.dz, lat = Math.abs(ox * -p.dz + oz * p.dx), ok = lat < p.w && fx * p.dx + fz * p.dz > 0.5 && Math.abs(v.pos.y - p.y) < 4, prev = this.sigPrev.get(s) ?? 99;
      if (ok && prev <= 0.6 && prev > -6 && a > 0.6 && sp > 0.8) { this.lightsPassed = (this.lightsPassed ?? 0) + 1; if (s.state?.() === 'red') this._hit('red'); }
      this.sigPrev.set(s, ok ? a : 99);
    }
    // ---- turning without indicator: compare heading and street now with 24 m ago
    this.trav += sp * dt; if (this.trav > 1 && r && v.speed > 0) {
      this.trav = 0; const i = this.n++ % BUF; this.hx[i] = v.pos.x; this.hz[i] = v.pos.z; this.hh[i] = v.heading; this.he[i] = r.id;
      if (this.n > 26 && this.n - this.turnAt > 26) { const j = (this.n - 25 + BUF * 4) % BUF, turn = wrap(v.heading - this.hh[j]); if (Math.abs(turn) > 58 && Math.abs(turn) < 150) { this.turnAt = this.n; this.pend = { n: this.n + 9, used: this.odo - (turn < 0 ? this.indL : this.indR), free: this.odo < this.freeTurn }; } }
      if (this.pend && this.n >= this.pend.n) { const p = this.pend; this.pend = null; this._turn(p, r); } // judged 9 m later, when it is clear which street the car really took
    }
  }
  /** did the last 34 m of driving take a turn at a junction (as the GPS would announce it), or was it only a bend? */
  _turn({ used, free }, r) {
    const E = this.nav.edges, N = this.ctx.city.nodes, ord = []; for (let k = 33; k >= 0; k--) { const id = this.he[(this.n - 1 - k + BUF * 4) % BUF]; if (id >= 0 && !ord.includes(id)) ord.push(id); } if (!ord.includes(r.id)) ord.push(r.id);
    const near = c => { for (let k = 0; k < 34; k++) { const q = (this.n - 1 - k + BUF * 4) % BUF; if (Math.hypot(this.hx[q] - c[0], this.hz[q] - c[2]) < 9) return true; } return false; }, big = id => E[id].cls !== 'service';
    const at = (id, n, d) => { const e = E[id], L = e.cum[e.cum.length - 1], f = e.a === n; return this.nav.point(id, f ? Math.min(d, L) : Math.max(0, L - d), f); };
    for (const n of new Set(ord.flatMap(id => [E[id].a, E[id].b]))) {
      if (this.nav.at_[n].filter(a => big(a.id)).length < 3 || !near(N[n])) continue; const T = ord.filter(id => E[id].a === n || E[id].b === n), x = T[0], y = T[T.length - 1]; if (x === y || !big(x) || !big(y) || (E[x].name && E[x].name === E[y].name)) continue;
      const o = N[n], a = at(x, n, 13), c = at(y, n, 13); if (Math.abs(wrap(headingOf(c.x - o[0], c.z - o[2]) - headingOf(o[0] - a.x, o[2] - a.z))) < 40) continue;
      if (free) return; this.turns = (this.turns ?? 0) + 1; if (used > SIGNAL) this._hit('indicator'); return;
    }
  }
  /** stop line of a signal as {x,y,z,dx,dz (travel direction), w}. Accepts a line on an edge or a plain position. */
  _line(s) {
    if (s._l !== undefined) return s._l; const e = this.nav.edges[s.edge]; let x = s.x, z = s.z, y = s.y, dx = s.stopDir?.x ?? 0, dz = s.stopDir?.z ?? 0, w = 5; const l = Math.hypot(dx, dz);
    if (e && s.s !== undefined) { const p = this.nav.point(s.edge, s.s, true), h = p.heading * Math.PI / 180, ex = Math.sin(h), ez = -Math.cos(h), k = l ? Math.sign(dx * ex + dz * ez) || 1 : 1; x = p.x; y = p.y; z = p.z; dx = ex * k; dz = ez * k; w = e.w / 2 + 1; } else if (l) { dx /= l; dz /= l; } else return s._l = null;
    return s._l = { x, y, z, dx, dz, w };
  }
}
export const fineOf = type => FINES[type]; void headingOf;
