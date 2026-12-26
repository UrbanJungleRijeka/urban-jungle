// Road paint of single places from docs/review/queue.md: Trpimirova and Žabica (compare_t.md t1, compare_o.md n07, compare_s.md s08), Zajca (s22), Žrtava fašizma (n28), Krešimirova at the station (compare_o.md n10).
// What is there and in which lane: the words of the comparisons. Streets, lanes and kerbs: our map. Metres along the street, sizes and the number on the round sign (the limit of the map) are our own choice: CHECK.
// Called by markings.js as its last step. No random numbers, so nothing else moves when a place is added here.
import { OFFSET } from '../../core/ground.js';

const RED = [0.55, 0.13, 0.085, 1];
/** kerb line that is yellow and broken in this file instead of white and solid: right side of the lanes past the church at Žabica */
export const yellowKerb = (e, g) => e.way === 1314227714 && g > 0;
/** Zajca, north kerb: middles of the parked cars (list ZAJCA in props/spots.js, version 36); every blue bay is drawn round one of them */
const ZAJCA = [[4.34, 209], [9.08, 211.65], [13.85, 214.33], [18.32, 216.83], [23.28, 219.61], [27.66, 222.07], [40.08, 229.03], [45, 231.78], [49.69, 234.41], [54.46, 237.09], [60.76, 240.62], [65.61, 243.34], [70.5, 246.05], [75.16, 248.59], [79.88, 251.18], [84.24, 253.57], [89.13, 256.24], [93.96, 258.88], [98.62, 261.43], [105.56, 265.23], [110.18, 267.75]];

export function paintPlaces({ E, G, lat, along, rect, frame, pave, inMap, stats, WHITE, YELLOW, BLUE }) {
  const by = (way, x, z) => { let r = null, bd = 6; E.forEach((e, id) => { if (e.way !== way || e.layer) return; const p = lat(e, id, 0, 0), d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; r = { e, id }; } }); return r; }; // the edge of this way that begins at x, z
  const seg = (a, b, w, col, top = null, fine = 1.6) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.05 || !inMap(a[0], a[1]) || !inMap(b[0], b[1])) return; rect((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / L, (b[1] - a[1]) / L, L / 2, w / 2, 'fill', col, null, 0, 1, top, fine); stats.placed = (stats.placed ?? 0) + 1; };
  const sign = (x, z, dx, dz, hl, hw, k) => { if (G.surfaceAt(x, z) !== 'road') return; rect(x, z, dx, dz, hl, hw, k, WHITE); stats.placed = (stats.placed ?? 0) + 1; };
  const at = (q, s, d) => { const p = lat(q.e, q.id, s, d); return [p.x, p.z]; };

  // Trpimirova, behind the zebra: box of red ground with a yellow frame and slanted yellow bars, right lane (s08)
  { const q = by(1316165683, -405.1, -62.5), s0 = 3.4, s1 = 8.8, d0 = 0.35, d1 = 3.2, W = d1 - d0; if (q && q.e.len > s1) {
    along(q.e, q.id, s0, s1, (d0 + d1) / 2, W, RED); frame(q.e, q.id, s0, s1, d0, d1, 0.13, YELLOW, false);
    for (let s = s0 - W + 0.9; s < s1 - 0.3; s += 1.15) { const a = Math.max(0, s0 - s), b = Math.min(W, s1 - s); if (b - a > 0.5) seg(at(q, s + a, d0 + a), at(q, s + b, d0 + b), 0.13, YELLOW); } } }
  // before the fork: warning triangle of the level crossing in the right lane (n07)
  { const q = by(1316165683, -421.8, -70); if (q) { const p = lat(q.e, q.id, 4, 1.8); sign(p.x, p.z, p.dx, p.dz, 1.75, 0.7, 'DANGER'); } }
  // Žabica to Krešimirova: round sign in the right lane beside the 3,5 t of the left one, broken yellow line at the right kerb, box with a cross at the stop (t1). q, a as in markings.js: metres along the ramp and to its sea side
  if (E.some(e => e.way === 1219513451 && e.levels)) {
    const W = (q, a) => [-527.3 + 0.796 * q - 0.605 * a, -140.6 + 0.605 * q + 0.796 * a], on = 1.5, off = 1.5, [x, z] = W(85, -5.75); sign(x, z, -0.796, -0.605, 1.75, 0.7, 'LIMIT');
    const k = by(1314227714, -429.5, -73.6); if (k) for (let s = 2; s + on < k.e.len - 0.5; s += on + off) along(k.e, k.id, s, s + on, k.e.w / 2 - 0.22, 0.13, YELLOW);
    const P = [[89, -7.05], [80, -7.7], [76, -8.35], [52, -8.35]]; for (let i = 1; i < P.length; i++) { const [q0, a0] = P[i - 1], [q1, a1] = P[i], L = q0 - q1; for (let s = 0; s + on <= L + 0.6; s += on + off) { const t = s / L, u = Math.min(1, (s + on) / L); seg(W(q0 - L * t, a0 + (a1 - a0) * t), W(q0 - L * u, a0 + (a1 - a0) * u), 0.13, YELLOW); } }
    const b0 = 67, b1 = 56.5, c0 = -8.1, c1 = -5.7; for (const c of [c0, c1]) seg(W(b0, c), W(b1, c), 0.14, YELLOW); for (const b of [b0, b1]) seg(W(b, c0), W(b, c1), 0.14, YELLOW); seg(W(b0, c0), W(b1, c1), 0.14, YELLOW); seg(W(b0, c1), W(b1, c0), 0.14, YELLOW);
  }
  // Zajca: blue bays round the parked cars, a line on the road side and one between two cars; a gap in the row stays open (s22)
  { const u = [0.8743, 0.4854], n = [-0.4854, 0.8743], top = (x, z) => { const k = G.surfaceAt(x, z); return k === 'sidewalk' || k === 'pedestrian' ? pave(x, z) : G.heightAt(x, z) + (OFFSET[k] ?? 0) + 0.005; }, M = ZAJCA.map(p => [p[0] * u[0] + p[1] * u[1], p[0] * n[0] + p[1] * n[1]]);
    const pt = (t, o) => [u[0] * t + n[0] * o, u[1] * t + n[1] * o], bar = (t, o) => seg(pt(t, o - 1.05), pt(t, o + 1.2), 0.1, BLUE, top, 0.3);
    M.forEach(([t, o], i) => { const p = M[i - 1], q = M[i + 1], open = d => !d || Math.abs(d[0] - t) > 6.6, t0 = open(p) ? t - 2.7 : (p[0] + t) / 2, t1 = open(q) ? t + 2.7 : (q[0] + t) / 2; seg(pt(t0, (open(p) ? o : (p[1] + o) / 2) + 1.2), pt(t1, (open(q) ? o : (q[1] + o) / 2) + 1.2), 0.1, BLUE, top, 1.2); if (open(p)) bar(t0, o); bar(t1, open(q) ? o : (q[1] + o) / 2); }); }
  // Žrtava fašizma before the school: the word over both lanes, in a gap of the broken middle line (n28)
  { const q = by(437259146, 236.7, -34.6); if (q && q.e.len > 40) { const len = q.e.cum.at(-1), P = len / Math.round(len / 6), p = lat(q.e, q.id, P / 2 + P * 4, 0); sign(p.x, p.z, p.dx, p.dz, 1.4, 2.75, 'SKOLA'); } }
  // Krešimirova at the station, mouth of Nikole Tesle: broken guide lines across the junction (n10, Sep 2026: "many dashed lines"). Led plainly from the lanes before it to the lanes after it; courses, dashes and ends are our own choice: CHECK
  { const w = by(438365392, -993.26, -350.53), e = by(150277349, -944.38, -339.93), t = by(1170808120, -930.71, -397); if (w && e && t) {
    const K = 3.45, T = 3.35, W = d => at(w, w.e.len - 18, d), O = d => at(e, 8, d), N = d => at(t, t.e.len - 14, d), dir = (q, a, b) => { const p = at(q, a, 0), r = at(q, b, 0), l = Math.hypot(r[0] - p[0], r[1] - p[1]); return [(r[0] - p[0]) / l, (r[1] - p[1]) / l]; };
    const dash = P => { let left = 1, on = true, p = P[0]; for (let i = 1; i < P.length; i++) for (;;) { const L = Math.hypot(P[i][0] - p[0], P[i][1] - p[1]); if (L < 1e-3) break; const k = Math.min(L, left), q = [p[0] + (P[i][0] - p[0]) * k / L, p[1] + (P[i][1] - p[1]) * k / L]; if (on) seg(p, q, 0.12, WHITE); left -= k; p = q; if (left < 1e-3) { on = !on; left = on ? 1 : 1.2; } if (k === L) break; } };
    // both ends keep the direction of their lanes: u, v = driving direction at the start and at the end
    const lead = (A, u, B, v) => { const h = Math.hypot(B[0] - A[0], B[1] - A[1]) * 0.42, C = [A[0] + u[0] * h, A[1] + u[1] * h], D = [B[0] - v[0] * h, B[1] - v[1] * h]; dash(Array.from({ length: 17 }, (_, k) => { const x = k / 16, y = 1 - x; return [0, 1].map(j => y * y * y * A[j] + 3 * y * y * x * C[j] + 3 * y * x * x * D[j] + x * x * x * B[j]); })); };
    const wIn = dir(w, w.e.len - 19, w.e.len - 17), eOut = dir(e, 7, 9), nIn = dir(t, t.e.len - 15, t.e.len - 13), nOut = nIn.map(k => -k);
    for (const d of [-K, 0, K]) lead(W(d), wIn, O(d), eOut); // straight on
    { const q0 = at(w, w.e.len - 12, 0), q1 = at(w, w.e.len - 12, -1), slant = wIn.map((k, j) => k * 0.94 + (q1[j] - q0[j]) * 0.34), in2 = eOut.map((k, j) => k * 0.94 - (q1[j] - q0[j]) * 0.34); // they begin and end 0.7 m beside a straight line, or two dashes would lie side by side
      lead(N(-T), nIn, at(e, 6.5, -0.7), in2); lead(N(0), nIn, at(e, 6.5, K - 0.7), in2); lead(at(w, w.e.len - 11.5, -0.7), slant, at(t, t.e.len - 11.5, -T - 0.8), nOut.map((k, j) => k * 0.94 + wIn[j] * 0.34)); } } } // left turns out of Tesle and into it
}
