// Keeps footprints out of the driving lane. Survey outlines sometimes stand in the carriageway; every wall point closer to
// a street-level centreline than half the road (service roads: 1.3 m) is moved back into its building, so drawn wall and
// collider agree. The strip that becomes free is paved, because the street surfaces were cut to the old outline.
import { ringArea, simplify } from './skeleton.js';

const C = 5, MARGIN = 0.12, MAX = 6, key = (i, j) => (i + 1024) * 4096 + j + 1024;
export const clearance = e => (e.cls === 'service' ? 1.3 : e.w / 2);
export class Lanes {
  constructor(city) {
    this.g = new Map(); this.s = []; const deg = new Uint16Array(city.nodes.length); for (const e of city.edges) { deg[e.a]++; deg[e.b]++; }
    city.edges.forEach((e, id) => {
      if (e.layer) return; const R = clearance(e) + MARGIN;
      for (let k = 1; k < e.pts.length; k++) {
        const p = e.pts[k - 1], q = e.pts[k]; let ax = p[0], az = p[2], bx = q[0], bz = q[2]; const L = Math.hypot(bx - ax, bz - az); if (L < 0.01) continue; const dx = (bx - ax) / L, dz = (bz - az) / L;
        if (e.cls === 'service') { if (k === 1 && deg[e.a] < 2) { const c = Math.min(L, 1.5); ax += dx * c; az += dz * c; } if (k === e.pts.length - 1 && deg[e.b] < 2) { const c = Math.min(L, 1.5); bx -= dx * c; bz -= dz * c; } }   // a drive may end at its garage door
        const n = this.s.push({ ax, az, dx, dz, L: Math.max(0, (bx - ax) * dx + (bz - az) * dz), R, id }) - 1;
        for (let i = Math.floor((Math.min(ax, bx) - R) / C); i <= Math.floor((Math.max(ax, bx) + R) / C); i++) for (let j = Math.floor((Math.min(az, bz) - R) / C); j <= Math.floor((Math.max(az, bz) + R) / C); j++) { const c = key(i, j); if (!this.g.has(c)) this.g.set(c, []); this.g.get(c).push(n); }
      }
    });
  }
  /** deepest intrusion at a point: {s, x, z (closest centreline point), d, over} or null */
  worst(x, z, not, slack = 0) {
    let best = null, over = 1e-3 - slack; for (const n of this.g.get(key(Math.floor(x / C), Math.floor(z / C))) ?? []) { const s = this.s[n]; if (not?.has(s.id)) continue; const t = Math.max(0, Math.min(s.L, (x - s.ax) * s.dx + (z - s.az) * s.dz)), px = s.ax + s.dx * t, pz = s.az + s.dz * t, d = Math.hypot(x - px, z - pz); if (s.R - d > over) { over = s.R - d; best = { s, x: px, z: pz, d, over }; } } return best;
  }
}
const crosses = r => { const n = r.length, o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; const a = r[i], b = r[i + 1], c = r[j], d = r[(j + 1) % n]; if (o(a, b, c) * o(a, b, d) < -1e-9 && o(c, d, a) * o(c, d, b) < -1e-9) return true; } return false; };

/** closed outline without the points that lie closer than tol to the line through their neighbours (Douglas-Peucker: gentle corners stay, which simplify() rounds off on dense points) */
const thin = (R, tol) => { const n = R.length, keep = new Set(), dist = (p, a, c) => { const x = c[0] - a[0], z = c[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * z) / (x * x + z * z || 1e-9))); return Math.hypot(a[0] + x * t - p[0], a[1] + z * t - p[1]); }, far = R.reduce((m, p, i) => (Math.hypot(p[0] - R[0][0], p[1] - R[0][1]) > Math.hypot(R[m][0] - R[0][0], R[m][1] - R[0][1]) ? i : m), 0); const go = (i, j) => { let m = 0, k = -1; for (let q = i + 1; q < j; q++) { const d = dist(R[q], R[i], R[j % n]); if (d > m) { m = d; k = q; } } if (m > tol) { keep.add(k); go(i, k); go(k, j); } }; keep.add(0); keep.add(far); go(0, far); go(far, n); return [...keep].sort((a, c) => a - c).map(i => R[i]); };
/** Returns b, or a copy with a set-back outline and .apron quads for the freed ground. runs = passages through b (left alone). */
export function setBack(b, lanes, runs, stats) {
  const not = runs ? new Set(runs.map(r => r.id)) : null, nearGate = (x, z) => runs?.some(r => [r.pts[0], r.pts.at(-1)].some(p => Math.hypot(p[0] - x, p[2] - z) < r.hw + 1.2)); let touched = false; const apron = [];
  const bad = r => { for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length], m = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.8)); for (let k = 0; k < m; k++) { const x = a[0] + (c[0] - a[0]) * k / m, z = a[1] + (c[1] - a[1]) * k / m, h = lanes.worst(x, z, not); if (h && h.over > MARGIN && !nearGate(x, z)) return h; } } return null; };
  const move = (ring, sign) => {
    const P = []; let hit = false, n = ring.length;
    for (let i = 0; i < n; i++) {
      const o = ring[(i + n - 1) % n], a = ring[i], c = ring[(i + 1) % n], L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, K = Math.hypot(a[0] - o[0], a[1] - o[1]) || 1, nx = -(c[1] - a[1]) / L * sign, nz = (c[0] - a[0]) / L * sign, mx = nx - (a[1] - o[1]) / K * sign, mz = nz + (a[0] - o[0]) / K * sign, ml = Math.hypot(mx, mz) || 1, m = Math.max(1, Math.ceil(L / 0.8));
      P.push([a[0], a[1], mx / ml, mz / ml, a[0], a[1]]); for (let k = 1; k < m; k++) P.push([a[0] + (c[0] - a[0]) * k / m, a[1] + (c[1] - a[1]) * k / m, nx, nz, a[0] + (c[0] - a[0]) * k / m, a[1] + (c[1] - a[1]) * k / m]);
    }
    for (const p of P) for (let it = 0; it < 6; it++) {
      const h = lanes.worst(p[0], p[1], not); if (!h || nearGate(p[4], p[5])) break; hit = true; const { s } = h; let ux = -s.dz, uz = s.dx, k = ux * p[2] + uz * p[3];
      if (Math.abs(k) > 0.3) { if (k < 0) { ux = -ux; uz = -uz; } } else if (h.d > 0.05) { ux = (p[0] - h.x) / h.d; uz = (p[1] - h.z) / h.d; } else { ux = p[2]; uz = p[3]; }
      p[0] = h.x + ux * (s.R + 0.42); p[1] = h.z + uz * (s.R + 0.42); const D = Math.hypot(p[0] - p[4], p[1] - p[5]); stats.maxShift = Math.max(stats.maxShift, Math.min(D, MAX)); if (D > MAX) { p[0] = p[4] + (p[0] - p[4]) * MAX / D; p[1] = p[5] + (p[1] - p[5]) * MAX / D; break; }
    }
    if (!hit) return ring; const raw = P.map(p => [p[0], p[1]]); let r = null, keepR = null, bestOver = 1e9; for (const tol of [0.5, 0.35, 0.2, 0.1]) { r = b.exact ? thin(raw, tol) : simplify(raw, null, tol).ring; const h = bad(r), o = h ? h.over : 0; if (o < bestOver) { bestOver = o; keepR = r; } if (!h) break; } r = keepR;
    if (ringArea(r) * ringArea(ring) <= 0 || Math.abs(ringArea(r)) < Math.abs(ringArea(ring)) * 0.35 || crosses(r)) { // too thin to be cut: slide the whole thing aside
      let q = ring.map(p => [...p]); for (let it = 0; it < 14; it++) { const h = bad(q); if (!h) break; let cx = 0, cz = 0; for (const p of q) { cx += p[0] / q.length; cz += p[1] / q.length; } const { s } = h, k = (cx - h.x) * -s.dz + (cz - h.z) * s.dx < 0 ? -1 : 1, o = Math.min(h.over + 0.05, 1.2); q = q.map(p => [p[0] - s.dz * k * o, p[1] + s.dx * k * o]); }
      if (bad(q)) { stats.failed.push(b.id); return ring; } touched = true; stats.moved++; return q;
    }
    touched = true; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; if (Math.hypot(p[0] - p[4], p[1] - p[5]) + Math.hypot(q[0] - q[4], q[1] - q[5]) > 0.05) apron.push([p, q]); }); return r;
  };
  const ring = move(b.ring, Math.sign(ringArea(b.ring)) || 1); if (!touched) return b; stats.setBack++; return { ...b, ring, area: Math.abs(ringArea(ring)), apron, was: b.ring };
}
/** Pavement under the freed strip, just above the terrain. */
export function emitApron(b, rb, ground) {
  for (const [p, q] of b.apron) { const v = (x, z) => [x, ground.heightAt(x, z) + 0.015, z, x, z], a = v(p[4], p[5]), c = v(q[4], q[5]), d = v(q[0], q[1]), e = v(p[0], p[1]); const s = (c[0] - a[0]) * (d[2] - a[2]) - (c[2] - a[2]) * (d[0] - a[0]) + (d[0] - a[0]) * (e[2] - a[2]) - (d[2] - a[2]) * (e[0] - a[0]); rb.poly(s > 0 ? [e, d, c, a] : [a, c, d, e], [0, 1, 0], [0.2, 0.2, 0.2], 1); }
}
