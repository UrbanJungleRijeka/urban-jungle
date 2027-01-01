// The lanes that the traffic uses, worked out from the road graph: which streets can be driven round and round without a dead end,
// where each lane lies, how cars get from one lane into the next, and what they have to stop for (lights, crossings, bus stops).
// No three.js and no DOM: the same file runs in node for the tests.
const RANK = { motorway: 7, trunk: 6, primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 2, living_street: 1 };
/** vehicles per kilometre and lane at the density "normal" */
const BUSY = { motorway: 9, trunk: 11, primary: 17, secondary: 13, tertiary: 10, unclassified: 4, residential: 4.5, living_street: 1.5 };
const kind = cls => cls.replace(/_link$/, ''), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const rank = e => (RANK[kind(e.cls)] ?? 0) - (/_link$/.test(e.cls) ? 0.5 : 0), busy = e => BUSY[kind(e.cls)] ?? 0;
/** comfortable slowing down, m/s2: speed profiles are made with it */
export const BRAKE = 2.1;

/** a way with its length, a speed limit at every point (bends!) and the direction at both ends */
function finish(w, top) {
  w.top = top; const P = w.pts, n = P.length, cum = w.cum = new Float32Array(n), lim = w.lim = new Float32Array(n).fill(top);
  for (let k = 1; k < n; k++) cum[k] = cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][2] - P[k - 1][2]);
  w.len = cum[n - 1];
  for (let k = 1; k < n - 1; k++) { // radius from the turn over the two pieces next to a point; sideways at most 2.6 m/s2
    const a = P[k - 1], b = P[k], c = P[k + 1], ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - b[0], vz = c[2] - b[2], l = Math.hypot(ux, uz), m = Math.hypot(vx, vz); if (l < 0.05 || m < 0.05) continue;
    const turn = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)); if (turn > 0.02) lim[k] = Math.min(top, Math.max(2.4, Math.sqrt(2.6 * Math.max(4, l + m) / 2 / turn)));
  }
  for (let k = n - 2; k >= 0; k--) lim[k] = Math.min(lim[k], Math.sqrt(lim[k + 1] ** 2 + 2 * BRAKE * (cum[k + 1] - cum[k])));
  return w;
}
/** the point at s on a way; from = where the search starts, so that a car going forward finds it at once */
export function at(w, s, out, from = 0) {
  const c = w.cum, n = c.length; let k = clamp(from, 0, n - 2); while (k > 0 && c[k] > s) k--; while (k < n - 2 && c[k + 1] < s) k++;
  const a = w.pts[k], b = w.pts[k + 1], l = c[k + 1] - c[k] || 1e-6, t = clamp((s - c[k]) / l, 0, 1);
  out.k = k; out.x = a[0] + (b[0] - a[0]) * t; out.y = a[1] + (b[1] - a[1]) * t; out.z = a[2] + (b[2] - a[2]) * t; out.dx = (b[0] - a[0]) / l; out.dz = (b[2] - a[2]) / l; out.lim = Math.min(w.top, Math.sqrt(w.lim[k + 1] ** 2 + 2 * BRAKE * (1 - t) * l), t < 0.02 ? w.lim[k] : 1e3); return out;
}

export class Lanes {
  /** roads: the graph (core/roads.js); nav: turn bans and roads that end outside; whole = false on a map without the region */
  constructor(roads, nav) { this.roads = roads; this.nav = nav; this.E = roads.edges; this.N = roads.nodes; this.made = new Map(); this.turns = new Map(); this.stops = new Map(); this.cuts = new Map(); this.ready = false; }
  usable(e) { return e.cls !== 'service' && !e.hidden && e.access !== 'no' && e.access !== 'private' && busy(e) > 0 && e.w >= (e.one ? 2.6 : 4.6) && e.len > 0.5; }
  /** which directions of which streets belong to a network that never ends. In pieces: the whole region has 29,000 streets */
  *prepare() {
    const { E, N, nav } = this, n = N.length, out = Array.from({ length: n }, () => []), back = Array.from({ length: n }, () => []); this.arms = Array.from({ length: n }, () => []);
    for (let id = 0; id < E.length; id++) { if (!(id & 1023)) yield; const e = E[id]; if (e.hidden || e.access === 'no') continue; if (e.cls !== 'service') { this.arms[e.a].push(id); this.arms[e.b].push(id); } if (!this.usable(e) || nav && !nav.usable(e)) continue; out[e.a].push([e.b, id, true]); back[e.b].push(e.a); if (!e.one) { out[e.b].push([e.a, id, false]); back[e.a].push(e.b); } }
    // groups of nodes that all reach each other (Kosaraju, without recursion)
    const seen = new Uint8Array(n), order = [], comp = new Int32Array(n).fill(-1), size = []; let work = 0;
    for (let s = 0; s < n; s++) { if (seen[s] || !out[s].length) continue; const st = [s], ix = [0]; seen[s] = 1; while (st.length) { if (!(++work & 4095)) yield; const u = st.at(-1), k = ix[ix.length - 1]++; if (k < out[u].length) { const v = out[u][k][0]; if (!seen[v]) { seen[v] = 1; st.push(v); ix.push(0); } } else { order.push(u); st.pop(); ix.pop(); } } }
    for (let i = order.length - 1; i >= 0; i--) { if (comp[order[i]] >= 0) continue; const q = [order[i]], c = size.length; let m = 0; comp[order[i]] = c; while (q.length) { if (!(++work & 4095)) yield; const u = q.pop(); m++; for (const v of back[u]) if (comp[v] < 0 && seen[v]) { comp[v] = c; q.push(v); } } size.push(m); }
    this.go = new Uint8Array(E.length); this.out = Array.from({ length: n }, () => []); // go: 1 = along the edge, 2 = against it, 3 = both
    for (let u = 0; u < n; u++) for (const [v, id, f] of out[u]) if (comp[u] === comp[v] && size[comp[u]] >= 25) { this.go[id] |= f ? 1 : 2; this.out[u].push({ id, fwd: f }); }
    // a street with one end is in there too, because one could turn round at its end. Nobody does: whatever leads only into such a street goes, again and again until every way goes on
    const ends = (id, f) => { const e = E[id], P = e.pts, L = P.length, a = f ? P[L - 2] : P[1], b = f ? P[L - 1] : P[0], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; };
    const on = (id, f) => { const e = E[id], n = f ? e.b : e.a, d = ends(id, f); return this.out[n].filter(q => { if (q.id === id || nav?.banned.has(`${id},${n},${q.id}`)) return false; const v = ends(q.id, !q.fwd); return d[0] * -v[0] + d[1] * -v[1] > -0.9; }); };
    const S = new Map(), K = (id, f) => id * 2 + (f ? 1 : 0), before = new Map(), dead = []; for (let u = 0; u < n; u++) { if (!(u & 1023)) yield; for (const q of this.out[u]) { const N = on(q.id, q.fwd); S.set(K(q.id, q.fwd), N.length); if (!N.length) dead.push(q); for (const m of N) { const k = K(m.id, m.fwd); (before.get(k) ?? before.set(k, []).get(k)).push(q); } } }
    while (dead.length) { const q = dead.pop(), k = K(q.id, q.fwd); if (S.get(k) === -1) continue; S.set(k, -1); this.go[q.id] &= ~(q.fwd ? 1 : 2); for (const p of before.get(k) ?? []) { const j = K(p.id, p.fwd), c = S.get(j); if (c > 0) { S.set(j, c - 1); if (c === 1) dead.push(p); } } }
    for (let u = 0; u < n; u++) this.out[u] = this.out[u].filter(q => this.go[q.id] & (q.fwd ? 1 : 2));
    this.ready = true;
  }
  /** number of lanes in one direction and their width */
  count(e) { const all = Math.max(1, Math.round(e.lanes || (e.one ? 1 : 2))); return e.one ? clamp(Math.min(all, Math.round(e.w / 2.7)), 1, 4) : clamp(Math.min(Math.round(all / 2), Math.floor(e.w / 5.2)), 1, 3); }
  width(e) { const n = this.count(e); return Math.min(e.one ? 3.4 : 3.2, e.w / (e.one ? n : n * 2)); }
  /** distance of a lane to the right of the line of the street. 0 = the lane on the left */
  offset(e, i) { const w = this.width(e); return e.one ? (i - (this.count(e) - 1) / 2) * w : (i + 0.5) * w; }
  /** how far before a node the lanes of an edge end: past the corner of every street that crosses */
  cut(n, id) {
    const key = n * 65536 + id, had = this.cuts.get(key); if (had !== undefined) return had; const e = this.E[id], out = (e, n) => { const P = e.pts, f = e.a === n, L = P.length; let k = 1; const o = f ? P[0] : P[L - 1]; while (k < L - 1 && Math.hypot((f ? P[k] : P[L - 1 - k])[0] - o[0], (f ? P[k] : P[L - 1 - k])[2] - o[2]) < 6) k++; const q = f ? P[k] : P[L - 1 - k], l = Math.hypot(q[0] - o[0], q[2] - o[2]) || 1; return [(q[0] - o[0]) / l, (q[2] - o[2]) / l]; };
    const d = out(e, n), arms = this.arms[n]; let c = 0.4;
    for (const o of arms) { if (o === id) continue; const q = this.E[o], v = out(q, n), s = Math.abs(d[0] * v[1] - d[1] * v[0]), t = d[0] * v[0] + d[1] * v[1]; if (arms.length < 3) { c = Math.max(c, t > -0.98 ? Math.min(9, 1.2 + (1 + t) * 7) : 0.4, this.count(q) !== this.count(e) || q.one !== e.one || Math.abs(q.w - e.w) > 0.8 ? 9 : 0); continue; } /* another number of lanes: they shift sideways, not at once */ if (s < 0.35 && t < 0) continue; c = Math.max(c, Math.min(t > 0.6 ? 24 : 15, (q.w / 2 + e.w / 2 * Math.max(0, t)) / Math.max(s, t > 0.6 ? 0.28 : 0.45) + 1.2)); }
    c = Math.min(c, e.len * 0.42); this.cuts.set(key, c); return c;
  }
  /** lane i of an edge in one direction. s runs from 0 at its start behind the last crossing to len before the next one */
  lane(id, fwd, i) {
    const key = id * 16 + (fwd ? 8 : 0) + i, had = this.made.get(key); if (had) return had; const e = this.E[id], from = fwd ? e.a : e.b, to = fwd ? e.b : e.a, P = fwd ? e.pts : [...e.pts].reverse(), o = this.offset(e, i), c0 = this.cut(from, id), c1 = this.cut(to, id), raw = []; let D = 0; const total = e.cum.at(-1), pts = [];
    for (let k = 0; k < P.length; k++) { const a = P[Math.max(0, k - 1)], b = P[k], c = P[Math.min(P.length - 1, k + 1)]; if (k) D += Math.hypot(b[0] - a[0], b[2] - a[2]); let ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - b[0], vz = c[2] - b[2]; const l = Math.hypot(ux, uz), m = Math.hypot(vx, vz); if (l > 1e-3) { ux /= l; uz /= l; } if (m > 1e-3) { vx /= m; vz /= m; } if (l <= 1e-3) { ux = vx; uz = vz; } if (m <= 1e-3) { vx = ux; vz = uz; } let nx = -(uz + vz), nz = ux + vx; const q = Math.hypot(nx, nz) || 1; nx /= q; nz /= q; const mit = 1 / Math.max(0.6, nx * -uz + nz * ux); raw.push([b[0] + nx * o * mit, b[1], b[2] + nz * o * mit, D]); }
    const on = s => { let k = 1; while (k < raw.length - 1 && raw[k][3] < s) k++; const a = raw[k - 1], b = raw[k], t = clamp((s - a[3]) / (b[3] - a[3] || 1e-6), 0, 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
    pts.push(on(c0)); for (const r of raw) if (r[3] > c0 + 0.3 && r[3] < total - c1 - 0.3) pts.push([r[0], r[1], r[2]]); pts.push(on(total - c1));
    const w = finish({ key, id, fwd, i, e, from, to, pts, c0, lane: true }, Math.max(15, e.speed || 40) / 3.6); w.stops = this._stops(w, total); this.made.set(key, w); return w;
  }
  /** what was put on this edge with stop(), in the order in which a car on the lane meets it */
  _stops(w, total) { const l = this.stops.get(w.id); if (!l) return null; const o = []; for (const q of l) { if (q.dir && (q.dir > 0) !== w.fwd || q.right && w.i !== this.count(w.e) - 1) continue; const s = (w.fwd ? q.s : total - q.s) - w.c0; if (s > -3 && s < w.len + 16) o.push({ s: Math.min(Math.max(s, 0.5), w.len), q }); } return o.length ? o.sort((a, b) => a.s - b.s) : null; }
  /** something to stop for: s along the edge a to b, dir 1 / -1 for one direction, 0 for both; q.kind = 'signal' | 'zebra' | 'bus' */
  stop(id, s, dir, q) { let l = this.stops.get(id); if (!l) this.stops.set(id, l = []); l.push({ ...q, s, dir }); for (let k = id * 16; k < id * 16 + 16; k++) this.made.delete(k); }
  /** the way over a node from one lane into another */
  turn(a, b) {
    const key = a.key * 4194304 + b.key, had = this.turns.get(key); if (had) return had; const P = a.pts.at(-1), Q = b.pts[0], a0 = a.pts.at(-2), b1 = b.pts[1], l = Math.hypot(P[0] - a0[0], P[2] - a0[2]) || 1, m = Math.hypot(b1[0] - Q[0], b1[2] - Q[2]) || 1, u = [(P[0] - a0[0]) / l, (P[2] - a0[2]) / l], v = [(b1[0] - Q[0]) / m, (b1[2] - Q[2]) / m], D = Math.hypot(Q[0] - P[0], Q[2] - P[2]), side = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]), h = D * (Math.abs(side) > 0.5 ? 0.42 : 0.34), n = D < 1.5 ? 2 : Math.min(12, 3 + Math.round(D / 2) + Math.round(Math.abs(side) * 2)), pts = [];
    for (let k = 0; k <= n; k++) { const t = k / n, r = 1 - t, A = r * r * r, B = 3 * r * r * t, C = 3 * r * t * t, E = t * t * t; pts.push([A * P[0] + B * (P[0] + u[0] * h) + C * (Q[0] - v[0] * h) + E * Q[0], P[1] + (Q[1] - P[1]) * t, A * P[2] + B * (P[2] + u[1] * h) + C * (Q[2] - v[1] * h) + E * Q[2]]); }
    const w = finish({ key, pts, a, b, node: a.to, side }, Math.min(a.lim.at(-1), b.lim[0]) + 0.1); w.cross = this.arms[a.to].length > 2 || this.count(a.e) !== this.count(b.e); this.turns.set(key, w); return w;
  }
  /** where a car on lane w may go on: the turns that fit its lane, straight on more often than round a corner */
  next(w, R = Math.random) {
    const n = w.to, L = this.count(w.e), P = w.pts, p = P.at(-1), o = P.at(-2), l = Math.hypot(p[0] - o[0], p[2] - o[2]) || 1, u = [(p[0] - o[0]) / l, (p[2] - o[2]) / l], all = this.out[n].filter(q => q.id !== w.id), legal = this.nav ? all.filter(q => !this.nav.banned.has(`${w.id},${n},${q.id}`)) : all, C = [];
    for (const q of legal.length ? legal : all) { const e = this.E[q.id], M = this.count(e), t = this.lane(q.id, q.fwd, 0), a = t.pts[0], b = t.pts[1], m = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, v = [(b[0] - a[0]) / m, (b[2] - a[2]) / m], side = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]), k = side > 0.6 ? 1 : side < -0.6 ? -1 : 0; if (Math.abs(side) > 2.7) continue;
      const fits = L === 1 || !k || (k > 0 ? w.i === L - 1 : w.i === 0), i = k > 0 ? M - 1 : k < 0 ? 0 : L === M ? w.i : w.i === 0 && L > 1 ? 0 : w.i === L - 1 && L > 1 ? M - 1 : R() * M | 0; C.push({ q, i, fits, g: (k ? 0.35 : 1) * (0.25 + busy(e)) }); }
    const F = C.some(c => c.fits) ? C.filter(c => c.fits) : C; if (!F.length) return null; let r = R() * F.reduce((s, c) => s + c.g, 0), c = F[0]; for (const f of F) { c = f; if ((r -= f.g) < 0) break; } return this.turn(w, this.lane(c.q.id, c.q.fwd, c.i));
  }
  /** do two ways over a node come too near to each other? Ways out of the same lane do not count: there one car follows the other */
  conflict(p, q) { if (p === q || p.a === q.a) return false; const c = p.bad ??= new Map(), had = c.get(q); if (had !== undefined) return had; let r = p.b === q.b; if (!r) { const A = this._over(p), B = this._over(q); for (let i = 0; i < A.length && !r; i += 3) for (let k = 0; k < B.length; k += 3) if (Math.abs(A[i] - B[k]) < 2.5 && Math.abs(A[i + 2] - B[k + 2]) < 2.5 && Math.hypot(A[i] - B[k], A[i + 2] - B[k + 2]) < 2.5 && Math.abs(A[i + 1] - B[k + 1]) < 3) { r = true; break; } } c.set(q, r); return r; }
  /** points along a way over a node, with the ends of its two lanes that lie too near to other lanes */
  _over(t) { if (t.over) return t.over; const o = [], d = {}, run = (w, a, b) => { for (let s = a; s <= b; s += 1.2) { at(w, s, d); o.push(d.x, d.y, d.z); } }; run(t.a, t.a.len - this.shy(t.a, true), t.a.len); run(t, 0, t.len); run(t.b, 0, this.shy(t.b, false)); return t.over = o; }
  /** how many metres at the end (or start) of a lane lie so near to the lanes of another street at that node that a car there would stand in their way */
  shy(w, end) {
    const k = end ? 'shyEnd' : 'shyStart'; if (w[k] !== undefined) return w[k]; const n = end ? w.to : w.from, L = [], d = {}, most = Math.min(16, w.len - 7); let r = 0; const near = this.arms[n].length > 2 ? this.arms[n].filter(id => id !== w.id && this.go[id]).map(id => [id, n]) : []; for (const [id, m] of near) { const e = this.E[id], far = e.a === m ? e.b : e.a; if (near.length < 12 && e.len < 30 && this.arms[far].length === 2) for (const q of this.arms[far]) if (q !== id && q !== w.id && this.go[q]) near.push([q, far]); /* a street in short pieces goes on */ for (const f of [true, false]) { if (!(this.go[id] & (f ? 1 : 2))) continue; for (let i = 0; i < this.count(e); i++) { const o = this.lane(id, f, i), a = o.to === m ? Math.max(0, o.len - 30) : 0, b = o.to === m ? o.len : Math.min(o.len, 30); for (let s = a; s <= b; s += 1.5) { at(o, s, d); L.push(d.x, d.y, d.z); } } } }
    if (L.length) for (let s = 0; s <= most; s += 1) { at(w, end ? w.len - s : s, d); for (let i = 0; i < L.length; i += 3) if (Math.abs(L[i] - d.x) < 2.2 && Math.abs(L[i + 2] - d.z) < 2.2 && Math.hypot(L[i] - d.x, L[i + 2] - d.z) < 2.2 && Math.abs(L[i + 1] - d.y) < 3) { r = s + 1; break; } } if (r > most) r = Math.max(0, most); return w[k] = r;
  }
  /** forgets lanes far from here, once there are many */
  trim() { if (this.made.size > 6000) { this.made.clear(); this.turns.clear(); } }
}
