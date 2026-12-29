// Deck (bridge/tunnel) corridors: shared by ground cutting, markings, quay gaps and the deck builder.
import { resample, rights } from './soup.js';
import { GALLERY } from '../../core/ground.js';
const C = 24;
export class Decks {
  constructor(city, ground) {
    this.city = city; this.ground = ground; this.list = []; this.grid = new Map(); this.byEdge = new Map(); this.cuts = new Map();
    const at = new Map(); city.edges.forEach((e, id) => { for (const [n, end] of [[e.a, 0], [e.b, 1]]) { if (!at.has(n)) at.set(n, []); at.get(n).push({ id, end }); } }); this.at = at;
    const dirAt = (e, end) => { const p = e.pts, n = p.length, a = end ? p[n - 2] : p[1], b = end ? p[n - 1] : p[0], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [(b[0] - a[0]) / L, (b[2] - a[2]) / L]; }; // pointing out of the edge at that end
    this.dirAt = dirAt;
    city.edges.forEach((e, id) => {
      if (!e.layer) return;
      const joint = end => { // continue the lateral direction of the road we join, so decks and roads meet without a wedge
        const d = dirAt(e, end); let best = null, bc = 0.965;
        for (const o of at.get(end ? e.b : e.a)) { if (o.id === id) continue; const q = dirAt(city.edges[o.id], o.end), c = -(q[0] * d[0] + q[1] * d[1]); if (c > bc) { bc = c; best = q; } }
        if (!best) return null; const v = end ? [-best[0], -best[1]] : best; return [-v[1], v[0]];
      };
      const src = e.pts.filter((p, i, A) => i === 0 || i === A.length - 1 || (Math.hypot(p[0] - A[i - 1][0], p[2] - A[i - 1][2]) > 0.9 && Math.hypot(p[0] - A[A.length - 1][0], p[2] - A[A.length - 1][2]) > 0.9)); // near-duplicate points would twist the corridor quads
      const P = resample(src, e.tunnel ? 2 : 4), R = rights(P, joint(0), joint(1)), hw = e.w / 2 + (e.bridge ? 0.6 : 0.4), dk = { id, e, P, R, hw, tunnel: e.tunnel, over: [], kerb: e.way === GALLERY.way ? GALLERY.w : 0 };
      let mx = 0; for (const p of P) { dk.over.push(ground.heightAt(p[0], p[2]) - p[1]); mx = Math.max(mx, dk.over[dk.over.length - 1]); } dk.maxOver = mx;
      this.list.push(dk); this.byEdge.set(id, dk);
      for (let k = 0; k < P.length - 1; k++) {
        const a = P[k], b = P[k + 1], q = this.quad(dk, k, hw + dk.kerb), s = { dk, k, a, b, hw, q };
        const x0 = Math.min(...q.map(v => v[0])), x1 = Math.max(...q.map(v => v[0])), z0 = Math.min(...q.map(v => v[1])), z1 = Math.max(...q.map(v => v[1])); s.bb = [x0, z0, x1, z1];
        let lo = 1e9, hi = -1e9; const y = Math.min(a[1], b[1]), Y = Math.max(a[1], b[1]);
        for (const v of [...q, [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2]]) { const h = ground.heightAt(v[0], v[1]); lo = Math.min(lo, h); hi = Math.max(hi, h); }
        let road = false; if (e.tunnel && lo > y + 3 && lo < y + 5.5) for (let u = 0; u <= 1; u += 0.5) for (let v = 0; v <= 1; v += 0.25) { const m2 = (i, j) => q[i].map((w, t) => w + (q[j][t] - w) * u), A = m2(0, 1), B = m2(3, 2); if (ground.surfaceAt(A[0] + (B[0] - A[0]) * v, A[1] + (B[1] - A[1]) * v) === 'road') road = true; }
        s.open = e.tunnel && !e.roof && ((e.levels && e.way !== 1219513451) /* the ramps of the underpass have no roof: what the surface map calls road above them is their own old carriageway */ || (lo < y + (e.levels ? 4.7 : 5.5) && !road)); s.ceil = e.roof ? 4.75 : Math.min(4.75, lo - Y - 0.3); // a street passing low over the tunnel stays whole: lower ceiling instead of an open cut
        s.cut = e.tunnel ? s.open && hi > Y - 0.3 : hi > y - 0.55; (dk.segs ??= []).push(s);
        for (let i = Math.floor((x0 - 1) / C); i <= Math.floor((x1 + 1) / C); i++) for (let j = Math.floor((z0 - 1) / C); j <= Math.floor((z1 + 1) / C); j++) { const key = i * 4096 + j; if (!this.grid.has(key)) this.grid.set(key, []); this.grid.get(key).push(s); }
      }
    });
  }
  /** corners counter-clockwise in (x, z) maths orientation */
  quad(dk, k, hw) { const { P, R } = dk, f = (i, s) => [P[i][0] + R[i][0] * hw * s, P[i][2] + R[i][1] * hw * s]; const q = [f(k, -1), f(k + 1, -1), f(k + 1, 1), f(k, 1)]; let A = 0; q.forEach((p, i) => { const n = q[(i + 1) % 4]; A += p[0] * n[1] - n[0] * p[1]; }); return A < 0 ? q.reverse() : q; }
  near(x, z) { return this.grid.get(Math.floor(x / C) * 4096 + Math.floor(z / C)) ?? []; }
  /** Deck under/over a point: {dk, y, d (signed lateral), s} or null. filter(dk). pad widens the corridor. */
  hit(x, z, pad = 0, filter = null) {
    let best = null, bd = 1e9;
    for (const s of this.near(x, z)) {
      const B = s.bb; if (x < B[0] - pad - 0.9 || x > B[2] + pad + 0.9 || z < B[1] - pad - 0.9 || z > B[3] + pad + 0.9 || (filter && !filter(s.dk))) continue; const { a, b } = s, dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz || 1e-9, raw = ((x - a[0]) * dx + (z - a[2]) * dz) / L2;
      const past = (raw < 0 ? -raw : raw > 1 ? raw - 1 : 0) * Math.sqrt(L2); if (past > ((raw < 0 ? s.k === 0 : s.k === s.dk.P.length - 2) ? 0.02 : 0.9) + Math.max(0, pad)) continue; const t = Math.min(1, Math.max(0, raw)), ex = x - a[0] - dx * t, ez = z - a[2] - dz * t, d = Math.hypot(ex, ez);
      if (d > s.hw + pad || d > bd) continue; bd = d; best = { dk: s.dk, y: a[1] + (b[1] - a[1]) * t, d: Math.sign(ex * -dz + ez * dx) * d, s: a[3] + (b[3] - a[3]) * t, k: s.k, cut: s.cut };
    }
    return best;
  }
  /** is the terrain here removed by a deck corridor? */
  isCut(x, z) { const h = this.hit(x, z) ?? this.hit(x, z, GALLERY.w, dk => dk.kerb); return !!h && h.cut; }
}
