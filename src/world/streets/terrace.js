// Steep yards between houses become terraced gardens: stone retaining walls (podzidi) along contour lines, soil and grass behind them.
import { STEP, shelf, WALL } from './zones.js';
import { normalAt } from './normal.js';
const COL = [0.74, 0.72, 0.66, 1], CAP = [0.86, 0.84, 0.78, 1], NEAR = { road: 1, sidewalk: 1, parking: 1, pedestrian: 1 };
/** clip [x, z, h, f] polygon where component c is >= v (keep 1) or <= v (keep -1) */
function clip(P, c, v, keep) { const out = []; if (!P.length) return out; let p = P[P.length - 1], dp = (p[c] - v) * keep; for (const q of P) { const dq = (q[c] - v) * keep; if ((dp > 1e-6 && dq < -1e-6) || (dp < -1e-6 && dq > 1e-6)) { const t = dp / (dp - dq), r = [0, 1, 2, 3].map(k => p[k] + (q[k] - p[k]) * t); r[c] = v; out.push(r); } if (dq >= -1e-6) out.push(q); p = q; dp = dq; } return out; }

/** > 0 where a car park of the map is a bank and not asphalt. Never at Trg brace Mazuranica (854..890, 110..146): asphalt although it slopes by 20 % (ground.js carPark). Car park below Rackoga (842, -645): its outline in the map runs on up the steep bank to the wall; it ends at the foot, where the level ground ends in our terrain model */
export const lotBank = (steep, x, z) => x > 854 && x < 890 && z > 110 && z < 146 ? -1 : Math.max(steep.at(x, z) + 0.05, x > 834 && x < 848 && z > -657 && z < -638 ? Math.max(-647.8 - z, x - 842.2) * 0.3 : -1);
/** Car parks drawn over a slope (soup key 'pk'): from about 18 % on it is a bank, not asphalt. No walls: the car drives on the bare terrain here, and it has to look like it. The real terraces need other heights. */
function bank(G, S, s, [, ti, tj], steep) {
  const flat = S.get('asphalt', ti, tj), so = S.get('soft', ti, tj), F = i => lotBank(steep, s.P[i * 3], s.P[i * 3 + 2]), re = new Int32Array(s.n).fill(-1);
  const old = i => re[i] >= 0 ? re[i] : re[i] = flat.vert(s.P[i * 3], s.P[i * 3 + 1], s.P[i * 3 + 2], s.N[i * 4] / 32767, s.N[i * 4 + 1] / 32767, s.N[i * 4 + 2] / 32767, s.U[i * 2], s.U[i * 2 + 1], s.C[i * 4] / 255, s.C[i * 4 + 1] / 255, s.C[i * 4 + 2] / 255, s.C[i * 4 + 3] / 255);
  for (let t = 0; t < s.m; t += 3) {
    const I = [s.I[t], s.I[t + 1], s.I[t + 2]], f = I.map(F); if (f[0] <= 0 && f[1] <= 0 && f[2] <= 0) { flat.tri(...I.map(old)); continue; }
    const T = I.map((i, k) => [s.P[i * 3], s.P[i * 3 + 2], s.P[i * 3 + 1], f[k]]), n = [0, 1, 2].map(k => (s.N[I[0] * 4 + k] + s.N[I[1] * 4 + k] + s.N[I[2] * 4 + k]) / 98301), i0 = I[0];
    for (const [P, soup, soft] of [[clip(T, 3, 0, -1), flat, 0], [clip(T, 3, 0, 1), so, 1]]) { if (P.length < 3) continue; const v = P.map(p => soft ? so.vert(p[0], p[2], p[1], ...normalAt(G, p[0], p[1]) /* smooth: with one normal per triangle rock and grass met in a row of spikes */, 1, 0, 0, 0.5, 0, 1) : flat.vert(p[0], p[2], p[1], ...n, s.U[i0 * 2], s.U[i0 * 2 + 1], s.C[i0 * 4] / 255, s.C[i0 * 4 + 1] / 255, s.C[i0 * 4 + 2] / 255, 1)); for (let i = 1; i < v.length - 1; i++) soup.tri(v[0], v[i], v[i + 1]); }
  }
}

/** Takes the finished 'paved' triangles (soup key 'pv') apart: flat parts go to asphalt, steep parts become terraces. */
export function buildTerraces(ctx, S, steep) {
  const { ground: G, colliders } = ctx, stats = { area: 0, walls: 0, colliders: 0 };
  for (const [name, s] of [...S.map]) if (name.startsWith('pk|')) { S.map.delete(name); bank(G, S, s, name.split('|'), steep); }
  for (const [name, s] of [...S.map]) {
    const [key, ti, tj] = name.split('|'); if (key !== 'pv') continue; S.map.delete(name); const flat = S.get('asphalt', ti, tj), F = new Float32Array(s.n), re = new Int32Array(s.n).fill(-1); for (let i = 0; i < s.n; i++) F[i] = steep.at(s.P[i * 3], s.P[i * 3 + 2]);
    const low = p => flat.vert(p[0], p[2] + 0.02, p[1], 0, 1, 0, G.flush(p[0], p[1]) > 0.5 ? 1 : 2, 0, 0, 0, 0, 1), edges = new Map(), ek = p => `${Math.round(p[0] * 200)},${Math.round(p[1] * 200)}`;
    const wall = (p, q, y0, y1, y2, y3, inward) => { // p, q: [x, z]; bottom y0/y1, top y2/y3; inward = point on the filled side
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 0.002 /* 0.03 left open gaps where several short pieces lie in a row */ || Math.max(y2 - y0, y3 - y1) < 0.05) return; const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2; let nx = (q[1] - p[1]) / L, nz = -(q[0] - p[0]) / L; if ((inward[0] - mx) * nx + (inward[1] - mz) * nz > 0) { [p, q, y0, y1, y2, y3] = [q, p, y1, y0, y3, y2]; nx = -nx; nz = -nz; } // n points out
      const w = S.get('terrace', ti, tj), u = Math.abs(nx) > Math.abs(nz) ? p[1] : p[0], a = [p[0], y0, p[1]], b = [q[0], y1, q[1]], c = [q[0], y3, q[1]], d = [p[0], y2, p[1]], out = [nx, nz]; void out; stats.walls += L;
      const v = (o, ux, uy, n, col) => w.vert(o[0], o[1], o[2], n[0], n[1], n[2], ux, uy, ...col), N = [nx, 0, nz], A = v(a, u, a[1], N, COL), B = v(b, u + L, b[1], N, COL), C = v(c, u + L, c[1], N, COL), D = v(d, u, d[1], N, COL); w.quad(B, A, D, C);
      if (Math.min(y2 - y0, y3 - y1) > 0.35) { const i3 = o => [o[0] - nx * 0.3, o[1] + 0.03, o[2] - nz * 0.3], U = [0, 1, 0], up = o => [o[0], o[1] + 0.03, o[2]]; const e = up(c), f = up(d), A2 = v(f, u, 0, U, CAP), B2 = v(e, u + L, 0, U, CAP), C2 = v(i3(c), u + L, 0.3, U, CAP), D2 = v(i3(d), u, 0.3, U, CAP); w.quad(B2, A2, D2, C2); }
      for (const o of [0.8, 2.5, 5]) if (NEAR[(ctx.before ?? ((x, z) => G.surfaceAt(x, z)))(mx + nx * o, mz + nz * o)]) { if (Math.max(y2 - y0, y3 - y1) > 0.45 && L > 0.2) { colliders.addSegment(p[0], p[1], q[0], q[1], Math.min(y0, y1) - 0.4, Math.max(y2, y3), 'wall'); stats.colliders++; } break; }
    };
    for (let t = 0; t < s.m; t += 3) {
      const I = [s.I[t], s.I[t + 1], s.I[t + 2]], f = I.map(i => F[i]); if (f[0] <= 0 && f[1] <= 0 && f[2] <= 0) { flat.tri(...I.map(i => (re[i] >= 0 ? re[i] : re[i] = low([s.P[i * 3], s.P[i * 3 + 2], s.P[i * 3 + 1] - 0.02])))); continue; }
      const T = I.map((i, k) => [s.P[i * 3], s.P[i * 3 + 2], s.P[i * 3 + 1] - 0.02, f[k]]), lo = clip(T, 3, 0, -1), hi = clip(T, 3, 0, 1); if (lo.length > 2) { const v = lo.map(low); for (let i = 1; i < v.length - 1; i++) flat.tri(v[0], v[i], v[i + 1]); } if (hi.length < 3) continue;
      const cen = [hi.reduce((a, p) => a + p[0], 0) / hi.length, hi.reduce((a, p) => a + p[1], 0) / hi.length]; for (let i = 0; i < hi.length; i++) { const p = hi[i], q = hi[(i + 1) % hi.length], a = ek(p), b = ek(q), k = a < b ? a + b : b + a; edges.set(k, edges.get(k) ? null : [p, q, cen]); /* an odd count is a border: a sliver brings its two long sides under one key */ }
      const so = S.get('soft', ti, tj), hs = hi.map(p => p[2]), l0 = Math.floor(Math.min(...hs) / STEP), l1 = Math.floor(Math.max(...hs) / STEP);
      for (let l = l0; l <= l1; l++) {
        const L0 = l * STEP, P = clip(clip(hi, 2, L0, 1), 2, L0 + STEP, -1); if (P.length < 3) continue; const Y = P.map(p => L0 + WALL + (p[2] - L0) * (1 - WALL / STEP));
        let nx = 0, ny = 0, nz = 0; for (let i = 1; i < P.length - 1; i++) { const ax = P[i][0] - P[0][0], ay = Y[i] - Y[0], az = P[i][1] - P[0][1], bx = P[i + 1][0] - P[0][0], by = Y[i + 1] - Y[0], bz = P[i + 1][1] - P[0][1]; nx += ay * bz - az * by; ny += az * bx - ax * bz; nz += ax * by - ay * bx; } const n = Math.hypot(nx, ny, nz); if (n < 1e-5) continue; stats.area += Math.abs(ny) / 2;
        const v = P.map((p, i) => so.vert(p[0], Y[i], p[1], nx / n, ny / n, nz / n, 1, 0, 0, 0.5, 0, 1)); for (let i = 1; i < v.length - 1; i++) so.tri(v[0], v[i], v[i + 1]);
        if (l > l0) for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; if (Math.abs(p[2] - L0) < 1e-4 && Math.abs(q[2] - L0) < 1e-4) wall(p, q, L0 - 0.3, L0 - 0.3, L0 + WALL, L0 + WALL, [P.reduce((a, o) => a + o[0], 0) / P.length, P.reduce((a, o) => a + o[1], 0) / P.length]); }
      }
    }
    for (const e of edges.values()) { // outer border of the terraces
      if (!e) continue; const [p, q, cen] = e, cut = [0, 1], d = q[2] - p[2]; if (Math.abs(d) > 1e-5) for (let l = Math.ceil(Math.min(p[2], q[2]) / STEP); l * STEP < Math.max(p[2], q[2]); l++) cut.push((l * STEP - p[2]) / d); cut.sort((a, b) => a - b);
      for (let i = 0; i < cut.length - 1; i++) { if (cut[i + 1] - cut[i] < 1e-4) continue; const at = t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + d * t], a = at(cut[i]), b = at(cut[i + 1]), l = Math.floor((a[2] + b[2]) / 2 / STEP) * STEP, top = h => l + WALL + (h - l) * (1 - WALL / STEP); wall(a, b, a[2] - 0.15, b[2] - 0.15, top(a[2]), top(b[2]), cen); }
    }
  }
  return stats;
}
/** Height the terraces add above the terrain at a point (0 where there are none). For planting. */
export const terraceLift = (G, steep, x, z) => { if (G.surfaceAt(x, z) !== 'paved' || steep.at(x, z) <= 0) return 0; const h = G.heightAt(x, z); return shelf(h) - h; };
