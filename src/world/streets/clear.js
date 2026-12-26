// Collects wall colliders while the streets are built and hands them on only where they leave the carriageways free.
const C = 16, MARGIN = 0.35;
export class ClearColliders {
  constructor(ctx) {
    this.ctx = ctx; this.list = []; this.grid = new Map(); this.stats = { in: 0, out: 0, trimmed: 0 };
    ctx.city.edges.forEach(e => { const r = e.w / 2 + MARGIN; for (let k = 0; k < e.pts.length - 1; k++) { const a = e.pts[k], b = e.pts[k + 1], s = { a, b, r, layer: e.layer }; for (let i = Math.floor((Math.min(a[0], b[0]) - r) / C); i <= Math.floor((Math.max(a[0], b[0]) + r) / C); i++) for (let j = Math.floor((Math.min(a[2], b[2]) - r) / C); j <= Math.floor((Math.max(a[2], b[2]) + r) / C); j++) { const q = i * 4096 + j; if (!this.grid.has(q)) this.grid.set(q, []); this.grid.get(q).push(s); } } });
  }
  addSegment(ax, az, bx, bz, y0, y1, kind = 'wall') { this.list.push([ax, az, bx, bz, y0, y1, kind]); }
  addRing(ring, y0, y1, kind) { ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; this.addSegment(p[0], p[1], q[0], q[1], y0, y1, kind); }); }
  addCircle(x, z, r, y0, y1, kind, opts) { if (!this.onRoad(x, z, y0, y1, r)) this.ctx.colliders.addCircle(x, z, r, y0, y1, kind, opts); }
  /** is (x,z) inside a carriageway (plus margin) whose surface a car would share with heights y0..y1? */
  onRoad(x, z, y0, y1, pad = 0) {
    for (const { a, b, r, layer } of this.grid.get(Math.floor(x / C) * 4096 + Math.floor(z / C)) ?? []) {
      const dx = b[0] - a[0], dz = b[2] - a[2], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1e-9))), ex = x - a[0] - dx * t, ez = z - a[2] - dz * t; if (ex * ex + ez * ez > (r + pad) ** 2) continue;
      const c = a[1] + (b[1] - a[1]) * t, h = layer ? c : this.ctx.ground.heightAt(x, z); if (y0 < Math.max(c, h) + 1.8 && y1 > Math.min(c, h) + 0.1) return true; // height at the wall and at the middle of the road
    }
    return false;
  }
  /** any wall between two points at a car's bumper height? (after flush) */
  blocks(p, q, y) {
    const o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    return this.ctx.colliders.query(q[0], q[1], 3, y + 0.2, y + 1).some(s => { if (s.t) return false; const a = [s.ax, s.az], b = [s.bx, s.bz]; return o(p, q, a) * o(p, q, b) <= 0 && o(a, b, p) * o(a, b, q) <= 0; });
  }
  /** Close every spot where a bridge deck still ends in a drop or a wall without a parapet. Returns the runs that need a visible railing. */
  guardDecks(decks) {
    const { ground: G, colliders } = this.ctx, runs = [];
    for (const d of decks.list) {
      if (d.tunnel) continue;
      for (const g of [-1, 1]) for (let k = 0; k < d.P.length - 1; k++) {
        const a = d.P[k], b = d.P[k + 1], L = b[3] - a[3], n = Math.max(1, Math.round(L / 0.5)), at = (t, q) => [a[0] + (b[0] - a[0]) * t + (d.R[k][0] * (1 - t) + d.R[k + 1][0] * t) * g * q, a[2] + (b[2] - a[2]) * t + (d.R[k][1] * (1 - t) + d.R[k + 1][1] * t) * g * q];
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n, y = a[1] + (b[1] - a[1]) * t, A = at(t, d.e.w / 2 - 0.2), B = at(t, d.hw + 0.9), q = G.sample(B[0], B[1], y + 0.5); if (!G.inBounds(A[0], A[1], 4) || (!q.water && Math.abs(q.y - y) < (Math.hypot(A[0] - 840, A[1] - 340.8) < 1 ? 0.1 : 0.6) /* Cindrića: railing up to where the one round the ochre palace begins (core/ground.js BRIDGE_END) */) || this.blocks(A, B, y)) continue;
          for (const o of [d.hw - 0.06, d.hw + 0.3, d.hw + 0.7, d.hw + 0.9, d.hw + 1.1]) { const p0 = at(i / n - 0.02, o), p1 = at((i + 1) / n + 0.02, o); if (this.onRoad(p0[0], p0[1], y - 0.5, y + 1) || this.onRoad(p1[0], p1[1], y - 0.5, y + 1)) continue; colliders.addSegment(p0[0], p0[1], p1[0], p1[1], y - 0.6, y + 1.05, 'barrier'); this.stats.out++; if (q.water || q.y < y) runs.push(Object.assign([[p0[0], y + 0.02, p0[1]], [p1[0], y + 0.02, p1[1]]], { deck: d, side: g })); break; }
          if (!this.blocks(A, B, y)) { // squeezed between two carriageways: the parapet goes right on the edge of the drop
            const p0 = at(i / n - 0.02, d.hw - 0.06), p1 = at((i + 1) / n + 0.02, d.hw - 0.06); colliders.addSegment(p0[0], p0[1], p1[0], p1[1], y - 0.6, y + 1.05, 'barrier'); this.stats.out++; if (q.water || q.y < y) runs.push(Object.assign([[p0[0], y + 0.02, p0[1]], [p1[0], y + 0.02, p1[1]]], { deck: d, side: g })); }
        }
      }
      // ends: where a wide deck runs into a narrower one, the step beside it needs a parapet across
      for (const end of [0, 1]) {
        const k = end ? d.P.length - 1 : 0, j = end ? k - 1 : 1, L = Math.hypot(d.P[k][0] - d.P[j][0], d.P[k][2] - d.P[j][2]) || 1, dx = (d.P[k][0] - d.P[j][0]) / L, dz = (d.P[k][2] - d.P[j][2]) / L, y = d.P[k][1], at = (o, t) => [d.P[k][0] + d.R[k][0] * o + dx * t, d.P[k][2] + d.R[k][1] * o + dz * t]; if (!G.inBounds(d.P[k][0], d.P[k][2], 6)) continue; let from = null;
        for (let o = -d.hw; o <= d.hw + 0.25; o += 0.2) {
          const A = at(o, -0.5), B = at(o, 1), q = o <= d.hw ? G.sample(B[0], B[1], y + 0.5) : null, open = q && (q.water || q.y < y - 0.6) && !this.blocks(A, B, y); if (open && from === null) from = o;
          if (!open && from !== null) { const a = at(from - 0.1, -0.12), b = at(o - 0.1, -0.12); if (o - from > 0.15) { colliders.addSegment(a[0], a[1], b[0], b[1], y - 0.6, y + 1.05, 'barrier'); this.stats.out++; runs.push(Object.assign([[a[0], y + 0.02, a[1]], [b[0], y + 0.02, b[1]]], { deck: d, side: 0 })); } from = null; }
        }
      }
      // whatever is still open (same walk as tools/check_edges.mjs) gets a short piece of parapet of its own
      const mop = (A, B, y) => { if (!G.inBounds(A[0], A[1], 6)) return; const q = G.sample(B[0], B[1], y + 0.5); if (!(q.water || q.y < y - 0.6) ) return; const ox = (A[1] - B[1]) * 0.02, oz = (B[0] - A[0]) * 0.02; if ([-1, 0, 1].every(k => this.blocks([A[0] + ox * k, A[1] + oz * k], [B[0] + ox * k, B[1] + oz * k], y))) return; const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, nx = -(B[1] - A[1]) / L * 0.5, nz = (B[0] - A[0]) / L * 0.5, x = A[0] + (B[0] - A[0]) * 0.62, z = A[1] + (B[1] - A[1]) * 0.62; colliders.addSegment(x - nx, z - nz, x + nx, z + nz, y - 0.6, y + 1.05, 'barrier'); this.stats.out++; runs.push(Object.assign([[x - nx, y + 0.02, z - nz], [x + nx, y + 0.02, z + nz]], { deck: d, side: 0 })); };
      for (let k = 0; k < d.P.length - 1; k++) for (const g of [-1, 1]) for (let t = 0.05; t < 1; t += 0.1) { const a = d.P[k], b = d.P[k + 1], f = c => [a[0] + (b[0] - a[0]) * t + (d.R[k][0] * (1 - t) + d.R[k + 1][0] * t) * g * c, a[2] + (b[2] - a[2]) * t + (d.R[k][1] * (1 - t) + d.R[k + 1][1] * t) * g * c]; mop(f(d.e.w / 2 - 0.4), f(d.hw + 1.2), a[1] + (b[1] - a[1]) * t); }
      for (const e of [0, 1]) { const k = e ? d.P.length - 1 : 0, j = e ? k - 1 : 1, L = Math.hypot(d.P[k][0] - d.P[j][0], d.P[k][2] - d.P[j][2]) || 1, dx = (d.P[k][0] - d.P[j][0]) / L, dz = (d.P[k][2] - d.P[j][2]) / L; for (let c = -d.hw + 0.1; c < d.hw; c += 0.2) { const f = t => [d.P[k][0] + d.R[k][0] * c + dx * t, d.P[k][2] + d.R[k][1] * c + dz * t]; mop(f(-0.6), f(0.8), d.P[k][1]); } }
    }
    return runs;
  }
  flush() {
    const st = this.stats, out = this.ctx.colliders;
    for (const [ax, az, bx, bz, y0, y1, kind] of this.list) {
      st.in++; const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 0.2)); let from = -1, cut = false; const put = (i, j) => { if ((j - i) / n * L < 0.15 && L > 0.15) return; st.out++; out.addSegment(ax + (bx - ax) * i / n, az + (bz - az) * i / n, ax + (bx - ax) * j / n, az + (bz - az) * j / n, y0, y1, kind); };
      for (let i = 0; i <= n; i++) { const bad = this.onRoad(ax + (bx - ax) * i / n, az + (bz - az) * i / n, y0, y1); if (bad) { cut = true; if (from >= 0) put(from, i - 1); from = -1; } else if (from < 0) from = i; }
      if (from >= 0) put(from, n); if (cut) st.trimmed++;
    }
    this.list.length = 0; return st;
  }
}
