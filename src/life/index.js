// Life in the city (docs/LIFE.md): moving traffic and people on foot, in free roam. Loaded after the start, so the game opens as fast as before.
// Everything here belongs to one player alone: others see their own cars and people.
import { Lanes, rank } from './lanes.js'; import { Traffic } from './traffic.js'; import { CarsView } from './cars_view.js';
import { People } from './people.js'; import { PeopleView, cast } from './people_view.js'; import { look, move } from './look.js';
/** share of the usual number of cars at each hour */
const HOURS = [0.16, 0.1, 0.08, 0.08, 0.12, 0.3, 0.65, 1, 1, 0.9, 0.9, 0.95, 1, 1, 1, 1.05, 1.1, 1.05, 0.95, 0.85, 0.7, 0.55, 0.4, 0.26];
const LEVEL = { off: 0, few: 0.5, normal: 1, many: 1.6 }, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const hour = (H, t) => { const a = Math.floor(t) % 24, f = t - Math.floor(t); return H[a] * (1 - f) + H[(a + 1) % 24] * f; };

export class Life {
  constructor(ctx) {
    this.ctx = ctx; const q = ctx.quality, PH = q.phone === true; this.PH = PH; this.o = PH ? { most: 24, near: 110, far: 200, gone: 235 } : q.name === 'low' ? { most: 34, near: 150, far: 260, gone: 310 } : q.name === 'medium' ? { most: 60, near: 165, far: 320, gone: 380 } : { most: 100, near: 180, far: 360, gone: 420 };
    this.eye = { x: 0, y: 0, z: 0, fx: 0, fz: -1 }; this.p = { x: 0, y: 0, z: 0, vx: 0, vz: 0, v: 0, fx: 0, fz: -1, on: true }; this.obst = []; this.zebras = []; this.work = null; this.halts = []; this.folk = []; this.po = PH ? { most: 40, near: 42, far: 75 } : q.name === 'low' ? { most: 45, near: 48, far: 85 } : q.name === 'medium' ? { most: 110, near: 55, far: 105 } : { most: 200, near: 60, far: 120 }; this.rows = []; this.seen = new Set();
  }
  /** the traffic runs in free roam only: jobs, races and the crowd race stay as they are */
  get here() { const c = this.ctx, G = c.mods.game; return c.state.city && c.state.started && G?.mode === 'free' && !G.mission && !c.mods.arcade?.session && (!c.auto || c.params.has('life')); }
  get level() { return LEVEL[this.ctx.settings.life ?? 'normal'] ?? 1; }

  // ---------------------------------------------------------------- the net of lanes, built in small steps
  *_net(roads) {
    const { ctx } = this, L = new Lanes(roads, ctx.mods.game?.nav); yield* L.prepare(); this.minor = new Set(); this.zebras = []; this.halts = []; this.rows = []; this.seen.clear(); this.cross = new Map();
    const own = roads.edges; for (const s of ctx.mods.props?.signals ?? []) { const e = own[s.edge]; if (!e) continue; const p = roads.nearest(s.x, s.z, s.y, 9, q => q === e); if (p) L.stop(s.edge, p.s, p.dirx * s.stopDir.x + p.dirz * s.stopDir.z > 0 ? 1 : -1, { kind: 'signal', state: s.state }); } yield;
    for (const c of ctx.city.points) { if (c.edge === undefined || !own[c.edge]) continue; if (c.type === 'crossing' && own[c.edge].cls !== 'service') this._zebra(L, c.edge, c.s, c.x, c.y, c.z, c.crossing === 'traffic_signals'); else if (c.type === 'bus_stop') this._bus(L, roads, c.edge, c.x, c.y, c.z); else if (c.type === 'stop' || c.type === 'give_way') { const e = own[c.edge], f = c.direction === 'backward' ? false : true; this.minor.add(c.edge * 2 + (f ? 1 : 0)); void e; } } yield;
    this.traffic?.clear(); this.lanes = L; this.traffic = new Traffic({ ground: ctx.ground, colliders: ctx.colliders, lanes: L }, this.o); this.traffic.minor = this.minor; this.traffic.boost = null; this.fresh = true; yield;
    this.places = this._seats(); this._folks();
  }
  /** the people start as soon as the net is there and the first of them have arrived over the line */
  _folks() { const C = this.cast; if (!C || !this.lanes || !this.people && C.ready.reduce((a, v) => a + v, 0) < (performance.now() - this.asked > 9000 ? Math.min(12, C.who.length) : C.who.length)) return; /* everybody's pictures first, or they would all be the same few */ const n = !this.people; this.people ??= new People(this.ctx, this.po, this.places, C); if (!n) { this.people.cells.clear(); this.people.clear(); } else this.people.restart?.(); this.people.zebras = this.zebras; this.people.stops = this.halts; }
  /** where one can sit: benches and the chairs of the terraces, from the shapes that stand there already */
  _seats() {
    const o = [], P = this.ctx.mods.props?.pools ?? []; for (const p of P) { const m = /^(bench|benchP|benchStone|busBench)$/.test(p.name) ? [-0.42, 0.42] : /^chair(Wicker|Bistro|Shell)$/.test(p.name) ? [0] : null; if (!m || !p.mats) continue;
      for (let i = 0; i < p.n; i++) { const M = p.mats.subarray(i * 16, i * 16 + 16), l = Math.hypot(M[8], M[10]); if (!(l > 0.5) || M[5] < 0.5) continue; for (const u of m) o.push({ x: M[12] + M[0] * u, y: M[13], z: M[14] + M[2] * u, h: Math.atan2(-M[8], M[10]), high: 0.45 * M[5], table: m.length === 1 }); } } return o;
  }
  _zebra(L, id, s, x, y, z, lights) { const e = L.E[id], k = Math.round(x / 4) * 8192 + Math.round(z / 4); if (this.cross.has(k)) return; let i = 0; while (i < e.cum.length - 2 && e.cum[i + 1] < s) i++; const a = e.pts[i], b = e.pts[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, q = { x, y, z, dx: (b[0] - a[0]) / l, dz: (b[2] - a[2]) / l, w: e.w, edge: id, s, lights, on: 0, want: 0, who: new Set() }; q.near = (cx, cz) => { for (const p of q.who) if (Math.hypot(p.x - cx, p.z - cz) < 3.6 || (cx - p.x) * p.vx + (cz - p.z) * p.vz > 0 && Math.hypot(p.x - cx, p.z - cz) < 7) return true; return false; }; this.cross.set(k, q); this.zebras.push(q); if (lights) { const l = (L.stops.get(id) ?? []).filter(o => o.kind === 'signal' && Math.abs(o.s - s) < 16)[0]; if (l) q.lamp = l.state; else lights = q.lights = false; } if (!lights) L.stop(id, Math.max(0.5, s - 2.4), 1, { kind: 'zebra', z: q }), L.stop(id, Math.min(e.len - 0.5, s + 2.4), -1, { kind: 'zebra', z: q }); }
  _bus(L, roads, id, x, y, z) { const e = roads.edges[id], p = roads.nearest(x, z, y, 20, q => q === e); if (!p) return; const r = (x - this._at(e, p.s)[0]) * -p.dirz + (z - this._at(e, p.s)[1]) * p.dirx; L.stop(id, Math.min(e.len - 1, p.s + (r > 0 || e.one ? 5 : -5)), e.one || r > 0 ? 1 : -1, { kind: 'bus', right: true, x, y, z }); this.halts.push({ x, y, z }); }
  _at(e, s) { let i = 0; while (i < e.cum.length - 2 && e.cum[i + 1] < s) i++; const a = e.pts[i], b = e.pts[i + 1], t = clamp((s - e.cum[i]) / (e.cum[i + 1] - e.cum[i] || 1)); return [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t]; }
  /** the region: lights, crossings, stops and signs, as controls.js lists them per square. Only what is near is looked up */
  *_rules() {
    const R = this.ctx.roadRules; if (!R || !this.lanes || this.ctx.roads.edges.length < 2000) return; const C = this.eye, roads = this.ctx.roads, L = this.lanes, t = this.ctx.state;
    for (const [key, rows] of R) { if (this.seen.has(key) || !rows.length) continue; const r0 = rows[0]; if (Math.hypot(r0[1] - C.x, r0[2] - C.z) > 900) continue; this.seen.add(key); let n = 0;
      for (const r of rows) { if (!(++n & 3)) yield; const [kind, x, z, dx, dz, w, info] = r, y = this.ctx.ground.heightAt(x, z), p = roads.nearest(x, z, y, 9, e => e.cls !== 'service' && !e.hidden); if (!p) continue; const id = p.id, e = roads.edges[id], along = p.dirx * dx + p.dirz * dz, f = along >= 0 ? 1 : -1; if (Math.abs(along) < 0.6) continue;
        if (kind === 'lights') { const [, off, side] = info; L.stop(id, p.s - f * 0.4, f, { kind: 'signal', state: () => { let u = (t.time + off % 64) % 56; u = (u - 35 * side + 56) % 56; const g = 30 - 14 * side; return u < 2 ? 'redyellow' : u < g ? 'green' : u < g + 3 ? 'yellow' : 'red'; } }); }
        else if (kind === 'zebra') this._zebra(L, id, p.s, x, y, z, false); else if (kind === 'bus') { L.stop(id, p.s, f, { kind: 'bus', right: true, x, y, z }); this.halts.push({ x: x - dz * (e.w / 2 + 1), y, z: z + dx * (e.w / 2 + 1) }); } else if (kind === 'stop' || kind === 'give_way') this.minor.add(id * 2 + (f > 0 ? 1 : 0)); } yield; }
  }
  _step(ms) { if (!this.work) return; const t = performance.now(); do { if (this.work.next().done) { this.work = null; return; } } while (performance.now() - t < ms); }

  // ---------------------------------------------------------------- every frame
  update(step, dt) {
    const { ctx } = this, S = ctx.mods.vehicle?.state; if (!S || !ctx.state.city) return; const on = this.here && this.level > 0;
    if (!on) { if (this.live) { this.live = false; this.traffic?.clear(); this.people?.clear(); this.view?.fill([], this.eye, 0, 0, 0); this.crowd?.fill([], this.eye); } return; }
    if (!this.live) { this.live = true; this.fresh = true; if (!this.asked) { this.asked = performance.now(); cast(ctx).then(C => { this.cast = C; }, e => console.warn('[people]', e)); } } if (this.cast && !this.people && this.lanes && !this.work) this._folks(); const { eye, p } = this, c = ctx.camera, E = c.matrixWorld.elements, l = Math.hypot(E[8], E[10]) || 1; eye.x = c.position.x; eye.y = c.position.y; eye.z = c.position.z; eye.fx = -E[8] / l; eye.fz = -E[10] / l;
    const h = (S.heading ?? 0) * Math.PI / 180, far = Math.hypot(S.pos.x - p.x, S.pos.z - p.z); p.x = S.pos.x; p.y = S.pos.y; p.z = S.pos.z; p.vx = S.vel.x; p.vz = S.vel.z; p.v = Math.hypot(p.vx, p.vz); p.fx = Math.sin(h); p.fz = -Math.cos(h); p.on = !S.flying; if (far > 60) this.fresh = true; // moved with the map
    if (this.roads !== ctx.roads) { this.roads = ctx.roads; this.work = this._net(ctx.roads); } if (!this.work && ctx.roadRules && (this.tick = (this.tick ?? 0) + 1) % 40 === 1) this.work = this._rules(); this._step(this.fresh && !this.lanes ? 8 : this.PH ? 1 : 1.5); if (!this.traffic) return; const T = this.traffic;
    const env = ctx.mods.environment, night = ctx.shared.uNight.value, wet = ctx.shared.uRain.value; T.mass = this.level * hour(HOURS, env?.time ?? 12) * (1 - 0.15 * wet); T.o.most = Math.round(this.o.most * (this.level > 1 ? 1.5 : 1));
    if (this.fresh && !this.work) { this.fresh = false; T.clear(); T._count(p); T.want = Math.min(T.o.most, Math.round(T.sum * T.mass)); for (let i = 0; i < T.want * 5 && T.cars.length < T.want; i++) { const q = T._spawn(p, eye, true); if (q) q.fade = 1; } this.people?.restart?.(); }
    const O = this.obst; O.length = 0; const now = performance.now(), link = ctx.mods.ui?.others?.link; if (link?.cars.size) for (const q of link.cars.values()) { const o = q.at?.(now, {}); if (o && Math.hypot(o.x - p.x, o.z - p.z) < 200) O.push({ x: o.x, y: o.y, z: o.z, r: 1.6, vx: o.vx ?? 0, vz: o.vz ?? 0 }); } this.people?.onRoad?.(O);
    if (step > 0) { const n = Math.ceil(step / 0.034); for (let i = 0; i < n; i++) T.step(step / n, p, eye, O); if (this.people && !this.off?.people) { this.people.level = this.level; this.people.step(step, p, eye, T); } }
    this.view ??= new CarsView(ctx, Math.round(this.o.most * 1.5)); this.view.fill(T.cars, eye, night, Math.max(wet, ctx.mods.environment?.night > 0.2 ? 1 : 0), ctx.state.time); this._folk(T, eye); void dt; void rank;
  }
  /** everybody who is drawn: the people on foot, and whoever sits behind a wheel near by */
  _folk(T, eye) {
    const P = this.people; if (!P) return; this.crowd ??= new PeopleView(this.ctx, Math.round(this.po.most * 1.6), this.cast); const L = this.folk; L.length = 0; for (const q of P.list) L.push(q);
    if (!this.PH) for (const c of T.cars) { if (c.d > 26 || c.name === 'bus' || c.fade < 0.9) continue; let w = c.who; if (!w) { w = c.who = { ...look(Math.random, this.cast, { warm: 0.6, sit: true }), fade: 1, car: true, sit: true, seed: Math.random(), clip: '', at: 0, mix: 0, yb: 0, head: 0 }; w.size *= 0.93; move(w, this.cast, 'drive', 0); } const mx = (c.x + c.rx) / 2, mz = (c.z + c.rz) / 2, van = c.name === 'transit' ? 0.42 : c.name === 'van' ? 0.14 : 0, f = c.name === 'transit' ? 0.92 : 0.06, s = -c.T.w * 0.42; w.x = mx + c.dx * f - c.dz * s; w.z = mz + c.dz * f + c.dx * s; w.y = (c.y + c.ry) / 2; w.h = Math.atan2(c.dx, -c.dz); w.lift = 0.40 + van - (this.cast.sets[w.sex].clips.drive.hip - 0.115) * w.size; w.head = c.steer * 0.9; L.push(w); }
    this.crowd.fill(L, eye);
  }
}
export async function create(ctx) { return new Life(ctx); }
