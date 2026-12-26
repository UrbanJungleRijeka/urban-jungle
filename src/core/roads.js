// Road graph queries: nearest edge (HUD street name, rules), and A* routing (GPS, missions).
const C = 40;
export class RoadGraph {
  constructor(city) {
    const m = city.meta;
    this.edges = city.edges; this.nodes = city.nodes; this.grid = new Map(); this.adj = city.nodes.map(() => []);
    city.edges.forEach((e, id) => {
      this.adj[e.a].push({ to: e.b, id, fwd: true }); if (!e.one) this.adj[e.b].push({ to: e.a, id, fwd: false });
      e.inside = e.pts.every(p => p[0] > m.x0 + 8 && p[0] < m.x1 - 8 && p[2] > m.z0 + 8 && p[2] < m.z1 - 8);   // streets cut by the map edge lead nowhere: never route over them
      e.cum = [0];
      for (let k = 1; k < e.pts.length; k++) {
        const a = e.pts[k - 1], b = e.pts[k]; e.cum.push(e.cum[k - 1] + Math.hypot(b[0] - a[0], b[2] - a[2]));
        for (let i = Math.floor(Math.min(a[0], b[0]) / C); i <= Math.floor(Math.max(a[0], b[0]) / C); i++) for (let j = Math.floor(Math.min(a[2], b[2]) / C); j <= Math.floor(Math.max(a[2], b[2]) / C); j++) {
          const key = i * 4096 + j; if (!this.grid.has(key)) this.grid.set(key, []); this.grid.get(key).push([id, k - 1]);
        }
      }
    });
  }
  /** {id, edge, s (m along), d (signed lateral, + = right of travel a->b), y, dirx, dirz} or null. filter(edge) optional. */
  nearest(x, z, y = null, maxD = 40, filter = null) {
    let best = null, bs = Infinity; const ci = Math.floor(x / C), cj = Math.floor(z / C);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) { const cell = this.grid.get(i * 4096 + j); if (cell) for (let q = 0; q < cell.length; q++) {
      const id = cell[q][0], k = cell[q][1], e = this.edges[id], a = e.pts[k], b = e.pts[k + 1], dx = b[0] - a[0], dz = b[2] - a[2];
      { // most pieces are too far away to win: found out without a root, with a margin, so that whatever could count goes through the exact lines below
        const ox = x - a[0], oz = z - a[2], t = Math.min(1, Math.max(0, (ox * dx + oz * dz) / (dx * dx + dz * dz || 1e-12))), u = ox - dx * t, v = oz - dz * t, m = maxD < bs ? maxD : bs; if (u * u + v * v > m * m * 1.000001 + 1e-6) continue; }
      if (filter && !filter(e)) continue; const L = Math.hypot(dx, dz) || 1e-6;
      const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (L * L))), px = a[0] + dx * t, pz = a[2] + dz * t, d = Math.hypot(x - px, z - pz);
      if (d > maxD) continue;
      const yy = a[1] + (b[1] - a[1]) * t, score = d + (y === null ? 0 : Math.max(0, Math.abs(y - yy) - 2) * 4) + (e.cls === 'service' ? 1.5 : 0);
      if (score < bs) { bs = score; best = { id, edge: e, s: e.cum[k] + L * t, d: ((x - px) * -dz + (z - pz) * dx) / L, y: yy, dirx: dx / L, dirz: dz / L, dist: d }; }
    } }
    return best;
  }
  /** A* by travel time, respecting one-way. from/to = {x,z}. Returns {pts:[[x,y,z]...], length, edges:[ids]} or null. */
  route(from, to) {
    const ok = e => e.inside && !['no', 'private'].includes(e.access), A = this.nearest(from.x, from.z, from.y ?? null, 60, ok), B = this.nearest(to.x, to.z, to.y ?? null, 60, ok);
    if (!A || !B) return null;
    const cost = e => e.len / (Math.max(10, e.speed) / 3.6 * (e.cls === 'service' ? 0.5 : 1)), N = this.nodes, goal = new Map([[B.edge.a, B.edge.one ? B.s : B.s], ...(B.edge.one ? [] : [[B.edge.b, B.edge.len - B.s]])]);
    const g = new Map(), prev = new Map(), open = [], h = n => Math.hypot(N[n][0] - to.x, N[n][2] - to.z) / 25, push = (n, c, p) => { if (c < (g.get(n) ?? Infinity)) { g.set(n, c); prev.set(n, p); open.push([c + h(n), n]); } };
    push(A.edge.b, (A.edge.len - A.s) / 10, null); if (!A.edge.one) push(A.edge.a, A.s / 10, null);
    let end = null; const closed = new Set();
    while (open.length) {
      let m = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i;
      const [, n] = open.splice(m, 1)[0]; if (closed.has(n)) continue; closed.add(n);
      if (goal.has(n)) { end = n; break; }
      for (const q of this.adj[n]) if (ok(this.edges[q.id])) push(q.to, g.get(n) + cost(this.edges[q.id]), { from: n, ...q });
    }
    if (end === null) return null;
    const hops = []; for (let n = end; prev.get(n); n = prev.get(n).from) hops.unshift(prev.get(n));
    const pts = [[from.x, A.y, from.z]]; for (const q of hops) { const p = this.edges[q.id].pts; pts.push(...(q.fwd ? p : [...p].reverse())); } pts.push([to.x, B.y, to.z]);
    let length = 0; for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
    return { pts, length, edges: hops.map(q => q.id) };
  }
}
