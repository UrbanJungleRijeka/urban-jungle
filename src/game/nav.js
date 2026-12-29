// GPS on top of the road graph: heading-aware, one-way + turn restrictions, exact geometry, turn instructions.
// Pure logic (no DOM, no three) so it can be tested in node.
const D2R = Math.PI / 180, wrap = a => ((a + 540) % 360) - 180;
const CLEAR = 1.6;    // wanted metres from the driving line to walls and poles (the car is 0.87 m wide to each side, more in a bend); where both sides are closer, the line runs in the middle
const segDist = (o, x, z) => { const dx = o.bx - o.ax, dz = o.bz - o.az, t = Math.min(1, Math.max(0, ((x - o.ax) * dx + (z - o.az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(o.ax + dx * t - x, o.az + dz * t - z); };
export const headingOf = (dx, dz) => (Math.atan2(dx, -dz) / D2R + 360) % 360;

export class Nav {
  constructor(city, roads) {
    this.city = city; this.roads = roads; this.edges = city.edges; this.colliders = null; // set once every module has added its walls
    const E = this.edges, N = city.nodes.length, M = city.meta, WALL = 8 + 5;                    // the car is stopped 8 m inside the rim (vehicle/phys/body.js); roads must stay 5 m clear of that
    const inside = city.region ? p => city.region.distance(p[0], p[2]) > WALL :
      p => p[0] > M.x0 + WALL && p[0] < M.x1 - WALL && p[2] > M.z0 + WALL && p[2] < M.z1 - WALL;
    this.public = e => e.access !== 'no' && e.access !== 'private'; const ok = new Set(E.filter(e => this.public(e) && e.pts.every(inside))); this.usable = e => ok.has(e); // a road that touches the rim is not part of the network at all
    this.at_ = Array.from({ length: N }, () => []);           // node -> [{id,fwd}] every usable arm
    E.forEach((e, id) => { if (!this.usable(e)) return; this.at_[e.a].push({ id, fwd: true }); this.at_[e.b].push({ id, fwd: false }); });
    this._components(N); this._restrictions();
  }
  /**
   * main = nodes of the connected road network around the centre. Some streets there are one-way towards a loop that closes outside our map (Trsat, Pecine, the port).
   * `opened` is the smallest set of one-way edges that must count as two-way so that every road in `main` can be reached and left again.
   */
  _components(N) {
    const E = this.edges, weak = new Int32Array(N).fill(-1); let best = -1, bn = 0;
    for (let s = 0; s < N; s++) { if (weak[s] >= 0 || !this.at_[s].length) continue; const q = [s]; weak[s] = s; let n = 0; while (q.length) { const u = q.pop(); n++; for (const a of this.at_[u]) { const v = a.fwd ? E[a.id].b : E[a.id].a; if (weak[v] < 0) { weak[v] = s; q.push(v); } } } if (n > bn) { bn = n; best = s; } }
    this.main = new Uint8Array(N); for (let i = 0; i < N; i++) this.main[i] = weak[i] === best ? 1 : 0;
    // Keep the original exceptions in the centre. Do not solve an exponential
    // set of extra reversals or allow wrong-way driving on regional motorways.
    if (this.city.region) { this.opened = new Set(this.city.opened); return; }
    const scc = (n, arcs) => { // Kosaraju, iterative. arcs = [from, to]
      const out = Array.from({ length: n }, () => []), inn = Array.from({ length: n }, () => []), id = new Int32Array(n).fill(-1), seen = new Uint8Array(n), ord = []; for (const [a, b] of arcs) { out[a].push(b); inn[b].push(a); }
      for (let s = 0; s < n; s++) { if (seen[s]) continue; const st = [s], at = [0]; seen[s] = 1; while (st.length) { const u = st[st.length - 1], k = at[at.length - 1]++; if (k < out[u].length) { const v = out[u][k]; if (!seen[v]) { seen[v] = 1; st.push(v); at.push(0); } } else { ord.push(u); st.pop(); at.pop(); } } }
      let c = 0; for (let k = ord.length - 1; k >= 0; k--) { if (id[ord[k]] >= 0) continue; const q = [ord[k]]; id[ord[k]] = c; while (q.length) for (const v of inn[q.pop()]) if (id[v] < 0) { id[v] = c; q.push(v); } c++; } return [id, c];
    };
    const arcs = []; E.forEach((e, id) => { if (!this.usable(e) || !this.main[e.a]) return; arcs.push([e.a, e.b, id]); if (!e.one) arcs.push([e.b, e.a, id]); });
    const [id] = scc(N, arcs), nr = new Map(), num = k => { if (!nr.has(k)) nr.set(k, nr.size); return nr.get(k); }, X = arcs.filter(a => id[a[0]] !== id[a[1]]).map(a => [num(id[a[0]]), num(id[a[1]]), a[2]]), n = nr.size; // condensed: only streets between components matter
    const cost = i => E[X[i][2]].len + 25; let win = null, wc = Infinity, seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let k = 0; k < 80 && X.length; k++) { // drop streets while the rest still connects everything; several orders, keep the cheapest (matches the exact optimum, 25 edges)
      const open = new Uint8Array(X.length).fill(1), ord = X.map((_, i) => [i, cost(i) * (k ? 0.2 + 1.6 * rnd() : 1)]).sort((a, b) => b[1] - a[1]); let c = 0;
      for (const [i] of ord) { open[i] = 0; if (scc(n, [...X, ...X.filter((_, j) => open[j]).map(a => [a[1], a[0]])])[1] > 1) { open[i] = 1; c += cost(i); } } if (c < wc) { wc = c; win = open; }
    }
    this.opened = new Set(X.filter((_, i) => win[i]).map(a => a[2]));   // edge ids; the sign module reads this, so that no "no entry" sign stands there
  }
  _restrictions() {
    this.banned = new Set(); const byWay = new Map();
    this.edges.forEach((e, id) => { if (!byWay.has(e.way)) byWay.set(e.way, []); byWay.get(e.way).push(id); });
    for (const r of this.city.restrictions ?? []) {
      const m = r.only; if (!m || m.length < 3) continue; const F = byWay.get(m[0]) ?? [], T = byWay.get(m[m.length - 1]) ?? [];
      for (const f of F) for (const t of T) { if (f === t) continue; const A = this.edges[f], B = this.edges[t], n = [A.a, A.b].find(k => k === B.a || k === B.b); if (n === undefined) continue;
        if (/^no_/.test(r.type)) this.banned.add(`${f},${n},${t}`); else if (/^only_/.test(r.type)) for (const a of this.at_[n]) if (a.id !== t && a.id !== f) this.banned.add(`${f},${n},${a.id}`); }
    }
  }
  /** can a player legally drive to this edge from the city */
  reachable(e) { return this.usable(e) && !!this.main[e.a]; }
  /** nearest reachable road point. opts {y, maxD, service: allow service roads (default only when nothing else is near)} */
  snap(x, z, { y = null, maxD = 60, service = null } = {}) {
    const f = s => e => this.reachable(e) && !e.tunnel && (s || e.cls !== 'service');
    let r = service ? null : this.roads.nearest(x, z, y, maxD, f(false)); if (!r && service !== false) r = this.roads.nearest(x, z, y, maxD, f(true));
    return r ? { id: r.id, s: r.s, edge: r.edge, ...this.point(r.id, r.s), dist: r.dist } : null;
  }
  /** point on edge at s; fwd = travel direction, lat = metres to the right of travel */
  point(id, s, fwd = true, lat = 0) {
    const e = this.edges[id], c = e.cum; s = Math.min(c[c.length - 1], Math.max(0, s)); let k = 0; while (k < c.length - 2 && c[k + 1] < s) k++;
    const a = e.pts[k], b = e.pts[k + 1], L = c[k + 1] - c[k] || 1e-6, t = (s - c[k]) / L, m = fwd ? 1 : -1, dx = (b[0] - a[0]) / L * m, dz = (b[2] - a[2]) / L * m;
    return { x: a[0] + (b[0] - a[0]) * t - dz * lat, y: a[1] + (b[1] - a[1]) * t, z: a[2] + (b[2] - a[2]) * t + dx * lat, heading: headingOf(dx, dz) };
  }
  laneOffset(id) { const e = this.edges[id]; return e.one ? 0 : Math.min(e.w / 4, 1.9); }
  /**
   * Room for the car at (x,z): the sideways interval [lo, hi] (metres, + = right of heading) that keeps CLEAR metres to every wall and pole. cx,cz = road centre there: walls right of it push left.
   * reach = half length of road this sample stands for.
   */
  room(x, y, z, heading, cx, cz, reach = 0) {
    let lo = -9, hi = 9; const C = this.colliders; if (!C) return [lo, hi]; const h = heading * D2R, fx = Math.sin(h), fz = -Math.cos(h), rx = -fz, rz = fx, mid = (cx - x) * rx + (cz - z) * rz;
    for (const o of C.query(x, z, 5 + reach, y + 0.25, y + 1.4, this._q ??= [])) {
      if (o.kind === 'quay' || o.kind === 'rail' || o.breakable || o.mass) continue; const n = o.t ? 0 : Math.min(60, Math.ceil(Math.hypot(o.bx - o.ax, o.bz - o.az) / 0.3)), R = CLEAR + (o.t ? o.r : 0);
      for (let k = 0; k <= n; k++) { const qx = o.t ? o.x : o.ax + (o.bx - o.ax) * k / (n || 1), qz = o.t ? o.z : o.az + (o.bz - o.az) * k / (n || 1), ex = qx - x, ez = qz - z, al = Math.max(0, Math.abs(ex * fx + ez * fz) - reach); if (al >= R) continue; const la = ex * rx + ez * rz, need = Math.sqrt(R * R - al * al); if (la > mid) hi = Math.min(hi, la - need); else lo = Math.max(lo, la + need); }
    } return [lo, hi];
  }
  /** moves a pose sideways, inside its road, until the whole car (and `ahead` metres in front of it) has room */
  clearPose(p, ahead = 0) {
    if (!this.colliders || p.id === undefined) return p; const e = this.edges[p.id], h = p.heading * D2R, fx = Math.sin(h), fz = -Math.cos(h), c = this.point(p.id, p.s, p.fwd), lat = (p.x - c.x) * -fz + (p.z - c.z) * fx, half = Math.max(0, e.w / 2 - 0.9); let lo = -9, hi = 9;
    for (let d = -2; d <= 2 + ahead; d += 1) { const r = this.room(p.x + fx * d, p.y, p.z + fz * d, p.heading, c.x + fx * d, c.z + fz * d, 0.5); lo = Math.max(lo, r[0]); hi = Math.min(hi, r[1]); }
    let q = lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, 0)); const m = Math.max(half, Math.abs(lat)); q = Math.min(m - lat, Math.max(-m - lat, q)); return { ...p, x: p.x - fz * q, z: p.z + fx * q };
  }
  /** how far a car can roll straight on from a pose before something stands in the way (max 30 m) */
  straight(p) { const h = p.heading * D2R, fx = Math.sin(h), fz = -Math.cos(h); if (!this.colliders) return 30; for (let d = 3; d < 30; d += 1.5) { const x = p.x + fx * d, z = p.z + fz * d; if (this.colliders.query(x, z, 1, p.y + 0.25, p.y + 1.6, this._q ??= []).some(o => (o.t ? Math.hypot(o.x - x, o.z - z) - o.r : segDist(o, x, z)) < 1)) return d; } return 30; }
  /** spot d metres before a position when arriving legally in direction fwd */
  upstream(id, s, fwd, d) {
    let guard = 0;
    while (guard++ < 12) {
      const e = this.edges[id], L = e.cum[e.cum.length - 1], room = fwd ? s : L - s; if (room >= d + 3) { const q = s + (fwd ? -d : d); return { id, s: q, fwd, ...this.point(id, q, fwd, this.laneOffset(id, fwd)) }; }
      const n = fwd ? e.a : e.b, h = this.point(id, fwd ? 2 : L - 2, fwd).heading; let best = null, bs = 1e9;
      for (const a of this.at_[n]) { if (a.id === id) continue; const q = this.edges[a.id], inF = !a.fwd; if ((q.one && !inF) || !this.reachable(q) || q.tunnel) continue; const l = q.cum[q.cum.length - 1], t = Math.abs(wrap(this.point(a.id, inF ? l - 2 : 2, inF).heading - h)) + (q.cls === 'service' ? 60 : 0); if (t < bs) { bs = t; best = { id: a.id, fwd: inF, s: inF ? l : 0 }; } }
      if (!best || bs > 120) { const q = fwd ? Math.min(3, L / 2) : Math.max(L - 3, L / 2); return { id, s: q, fwd, ...this.point(id, q, fwd, this.laneOffset(id, fwd)) }; }
      d -= room; id = best.id; fwd = best.fwd; s = best.s;
    }
    return null;
  }
  /**
   * from {x,z,y?,heading?}, to {x,z,y?} or a snap {id,s}. Returns Route or null.
   */
  route(from, to, { turn = 30 } = {}) { // turn = seconds a start against the car's heading is worth; missions ask for more, so that no stage begins with a U-turn
    const A = from.id !== undefined ? from : this._any(from), B = to.id !== undefined ? to : this._any(to); if (!A || !B) return null;
    return this._search(A, B, from, true, turn) ?? this._search(A, B, from, false, turn);
  }
  /** nearest road at any distance (slow; roads.nearest only looks at the neighbouring cells) */
  far(x, z) { let best = null, bd = Infinity; this.edges.forEach((e, id) => { if (!this.reachable(e) || e.tunnel) return; e.pts.forEach((p, k) => { const d = Math.hypot(p[0] - x, p[2] - z); if (d < bd) { bd = d; best = { id, s: e.cum[k], edge: e, dist: d }; } }); }); return best; }
  /** road the car is on or near. A road that runs out over the rim counts too: from there the way leads back in, whatever its direction */
  _any(p) {
    const inner = e => this.main[e.a] || this.main[e.b], n = (d, f) => this.roads.nearest(p.x, p.z, p.y ?? null, d, f), r = n(25, e => this.public(e) && inner(e)) ?? n(60, e => this.reachable(e)) ?? this.far(p.x, p.z); return r && { id: r.id, s: r.s, edge: r.edge };
  }
  _search(A, B, from, restrict, back) {
    const E = this.edges, v = e => Math.max(10, e.speed) / 3.6 * (e.cls === 'service' ? 0.45 : e.cls === 'living_street' ? 0.6 : 1), full = e => e.cum[e.cum.length - 1];
    const open = [], G = new Map(), P = new Map(), T = this.point(B.id, B.s), can = (id, fwd) => fwd || !E[id].one || this.opened.has(id), off = !this.usable(E[A.id]);
    const push = (k, g, p, n) => { if (g >= (G.get(k) ?? Infinity)) return; G.set(k, g); P.set(k, p); const c = this.city.nodes[n]; heapPush(open, [g + Math.hypot(c[0] - T.x, c[2] - T.z) / 20, k, g]); };
    let done = null, doneG = Infinity; const goal = (g, k) => { if (g < doneG) { doneG = g; done = k; } };
    for (const fwd of [true, false]) {
      const e = E[A.id]; if (off ? !this.main[fwd ? e.b : e.a] : !can(A.id, fwd)) continue; let pen = 0;
      if (from.heading !== undefined && Math.abs(wrap(this.point(A.id, A.s, fwd).heading - from.heading)) > 100) pen = back;
      if (A.id === B.id && (fwd ? B.s >= A.s : B.s <= A.s)) goal(pen + Math.abs(B.s - A.s) / v(e), `D${fwd ? 1 : 0}`);
      push(A.id * 2 + (fwd ? 1 : 0), pen + (fwd ? full(e) - A.s : A.s) / v(e), null, fwd ? e.b : e.a);
    }
    while (open.length) {
      const [f, k, g] = heapPop(open); if (g > G.get(k)) continue; if (f >= doneG) break;
      const id = k >> 1, fwd = !!(k & 1), n = fwd ? E[id].b : E[id].a, arms = this.at_[n];
      for (const a of arms) {
        if (a.id === A.id && off || !can(a.id, a.fwd) || (restrict && this.banned.has(`${id},${n},${a.id}`))) continue;
        const e = E[a.id]; let c = g; if (a.id === id) { if (arms.length > 1) continue; c += 20; }
        const L = full(e), turn = Math.abs(wrap(this.point(a.id, a.fwd ? 0 : L, a.fwd).heading - this.point(id, fwd ? full(E[id]) : 0, fwd).heading)); c += turn > 40 ? 4 : 0; if (turn > 145) c += 60; // hairpins between two carriageways: the car needs more room than there is
        if (!a.fwd && e.one) c += L / v(e) * 0.5; const nk = a.id * 2 + (a.fwd ? 1 : 0); // opened one-way streets only when they help
        if (a.id === B.id) { const gg = c + (a.fwd ? B.s : L - B.s) / v(e); if (gg < doneG) { goal(gg, `G${nk}`); P.set(`G${nk}`, k); } }
        push(nk, c + L / v(e), k, a.fwd ? e.b : e.a);
      }
    }
    if (done === null) return null;
    const hops = []; // {id,fwd,s0,s1}
    if (done[0] === 'D') hops.push({ id: A.id, fwd: done === 'D1', s0: A.s, s1: B.s });
    else {
      const last = +done.slice(1), lf = !!(last & 1); hops.push({ id: last >> 1, fwd: lf, s0: lf ? 0 : full(E[last >> 1]), s1: B.s });
      for (let k = P.get(done); k !== null && k !== undefined; k = P.get(k)) { const id = k >> 1, fwd = !!(k & 1), L = full(E[id]), first = P.get(k) === null; hops.unshift({ id, fwd, s0: first ? A.s : fwd ? 0 : L, s1: fwd ? L : 0 }); }
    }
    return new Route(this, hops, doneG);
  }
}
function heapPush(h, v) { h.push(v); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } }
function heapPop(h) { const r = h[0], l = h.pop(); if (h.length) { h[0] = l; let i = 0; for (;;) { let m = i; const a = 2 * i + 1, b = a + 1; if (a < h.length && h[a][0] < h[m][0]) m = a; if (b < h.length && h[b][0] < h[m][0]) m = b; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return r; }

const STEP = 3;
export class Route {
  constructor(nav, hops, time) {
    this.nav = nav; this.hops = hops; this.time = time; const E = nav.edges, raw = []; let len = 0;
    for (const h of hops) {
      const e = E[h.id], c = e.cum; h.start = len; const lo = Math.min(h.s0, h.s1), hi = Math.max(h.s0, h.s1), L = hi - lo, list = [lo]; for (let k = 0; k < c.length; k++) if (c[k] > lo + 0.05 && c[k] < hi - 0.05) list.push(c[k]); list.push(hi); if (!h.fwd) list.reverse();
      for (const s of list) { const p = nav.point(h.id, s, h.fwd); raw.push([p.x, p.y, p.z, len + Math.abs(s - h.s0), nav.laneOffset(h.id, h.fwd), e.layer ? 1 : 0, e.w]); }
      len += L; h.end = len;
    }
    this.length = len; const n = Math.max(2, Math.ceil(len / STEP) + 1); this.step = len / (n - 1) || 1; this.n = n;
    this.c = new Float32Array(n * 3); const off = new Float32Array(n), wid = new Float32Array(n), deck = this.deck = new Uint8Array(n); let k = 0; // centreline, resampled
    for (let i = 0; i < n; i++) { const d = i * this.step; while (k < raw.length - 2 && raw[k + 1][3] < d) k++; const a = raw[k], b = raw[k + 1] ?? a, w = b[3] - a[3], t = w > 1e-4 ? Math.min(1, Math.max(0, (d - a[3]) / w)) : 0; this.c[i * 3] = a[0] + (b[0] - a[0]) * t; this.c[i * 3 + 1] = a[1] + (b[1] - a[1]) * t; this.c[i * 3 + 2] = a[2] + (b[2] - a[2]) * t; off[i] = a[4]; wid[i] = Math.min(a[6], b[6]); deck[i] = a[5] | b[5]; }
    // driving line: right-hand lane, smoothed so that it flows through junctions
    this.p = new Float32Array(n * 3); const S = 3;
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), dx = this.c[b * 3] - this.c[a * 3], dz = this.c[b * 3 + 2] - this.c[a * 3 + 2], l = Math.hypot(dx, dz) || 1; let o = 0, m = 0; for (let j = Math.max(0, i - S); j <= Math.min(n - 1, i + S); j++) { o += off[j]; m++; } o /= m; this.p[i * 3] = this.c[i * 3] - dz / l * o; this.p[i * 3 + 1] = this.c[i * 3 + 1]; this.p[i * 3 + 2] = this.c[i * 3 + 2] + dx / l * o; }
    for (let pass = 0; pass < 2; pass++) for (let i = 1; i < n - 1; i++) for (const q of [0, 2]) this.p[i * 3 + q] = (this.p[i * 3 - 3 + q] + 2 * this.p[i * 3 + q] + this.p[i * 3 + 3 + q]) / 4;
    if (nav.colliders) this._clear(wid); this.turns = this._turns(); this.i = 0; this.back = false;
  }
  /** slides the driving line sideways, inside the road, until the car has room past every wall */
  _clear(wid) {
    const { n, p, c, nav } = this, lo = new Float32Array(n), hi = new Float32Array(n), nx = new Float32Array(n), nz = new Float32Array(n), d = new Float32Array(n); let any = false;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), h = headingOf(p[b * 3] - p[a * 3], p[b * 3 + 2] - p[a * 3 + 2]), x = p[i * 3], z = p[i * 3 + 2]; nx[i] = Math.cos(h * D2R); nz[i] = Math.sin(h * D2R); const lat = (x - c[i * 3]) * nx[i] + (z - c[i * 3 + 2]) * nz[i], m = Math.max(wid[i] / 2 - 0.9, Math.abs(lat)), r = nav.room(x, p[i * 3 + 1], z, h, c[i * 3], c[i * 3 + 2], this.step / 2);
      lo[i] = r[0]; hi[i] = r[1]; if (lo[i] > hi[i]) lo[i] = hi[i] = (lo[i] + hi[i]) / 2; lo[i] = Math.min(m - lat, Math.max(-m - lat, lo[i])); hi[i] = Math.min(m - lat, Math.max(-m - lat, hi[i])); if (lo[i] > 0 || hi[i] < 0) any = true;
    } if (!any) return;
    for (let k = 0; k < 14; k++) { if (k) for (let i = 1, q = d[0]; i < n - 1; i++) { const v = (q + 2 * d[i] + d[i + 1]) / 4; q = d[i]; d[i] = v; } for (let i = 0; i < n; i++) d[i] = Math.min(hi[i], Math.max(lo[i], d[i])); }
    for (let i = 0; i < n; i++) { p[i * 3] += nx[i] * d[i]; p[i * 3 + 2] += nz[i] * d[i]; }
  }
  get pts() { const o = []; for (let i = 0; i < this.n; i++) o.push([this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]]); return o; }
  _head(d0, d1) { const f = d => { const u = Math.min(this.n - 1, Math.max(0, d / this.step)), i = Math.min(this.n - 2, u | 0), t = u - i; return [this.c[i * 3] * (1 - t) + this.c[i * 3 + 3] * t, this.c[i * 3 + 2] * (1 - t) + this.c[i * 3 + 5] * t]; }, a = f(d0), b = f(d1); return headingOf(b[0] - a[0], b[1] - a[1]); }
  _turns() {
    const out = [], E = this.nav.edges;
    for (let k = 1; k < this.hops.length; k++) {
      const h = this.hops[k], p = this.hops[k - 1], d = h.start, n = p.fwd ? E[p.id].b : E[p.id].a; if (h.id === p.id) { out.push({ d, a: 180, k }); continue; }
      const arms = this.nav.at_[n].length; if (arms < 3 || d < 4 || this.length - d < 6) continue;
      const a = wrap(this._head(d + 2, d + 13) - this._head(d - 13, d - 2)), same = E[h.id].name && E[h.id].name === E[p.id].name && E[h.id].way === E[p.id].way;
      if (Math.abs(a) < (same ? 60 : 33)) continue; const l = out[out.length - 1];
      if (l && d - l.d < 16) { const s = wrap(this._head(d + 2, d + 13) - this._head(l.d - 13, l.d - 2)); if (Math.abs(s) < 33) out.pop(); else { l.a = Math.abs(l.a + a) > 180 ? 180 : s; l.k = k; } } else out.push({ d, a, k });
    }
    for (const t of out) { t.street = ''; for (let j = t.k; j < this.hops.length && this.hops[j].start < t.d + 80; j++) if (E[this.hops[j].id].name) { t.street = E[this.hops[j].id].name; break; } t.dir = Math.abs(t.a) > 150 ? 'U' : t.a < 0 ? 'L' : 'R'; }
    out.push({ d: this.length, a: 0, dir: 'arrive', street: '' }); return out;
  }
  /** project a position; advances this.i. returns distance off the line */
  track(x, z, heading) {
    const near = (a, b) => { let m = -1, md = 1e9; for (let i = Math.max(0, a); i <= Math.min(this.n - 1, b); i++) { const d = Math.hypot(this.p[i * 3] - x, this.p[i * 3 + 2] - z); if (d < md) { md = d; m = i; } } return [m, md]; };
    let [m, md] = near(this.i - 6, this.i + 25); if (md > 18) { const q = near(0, this.n); if (q[1] < md - 5) [m, md] = q; }
    this.i = m; this.d = m * this.step;
    if (heading !== undefined) { const a = Math.min(m, this.n - 2), w = Math.abs(wrap(headingOf(this.p[a * 3 + 3] - this.p[a * 3], this.p[a * 3 + 5] - this.p[a * 3 + 2]) - heading)); this.back = md < 25 && this.left > 12 && w > (this.back ? 80 : 120); } return md;
  }
  get left() { return this.length - this.i * this.step; }
  next() { if (this.back) return { dir: 'U', angle: 180, dist: 0, street: '', now: true }; const d = this.i * this.step; for (const t of this.turns) if (t.d > d + 1 || t.dir === 'arrive') return { dir: t.dir, angle: t.a, dist: Math.max(0, t.d - d), street: t.street }; return null; }
}
