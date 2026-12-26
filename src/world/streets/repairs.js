// Repairs that belong to one place, from docs/review/compare_r.md: that they are there comes from its words, the streets from the map; places inside the street, lengths and widths are our own choice.
// They lie under the paint. Own random numbers, so nothing else in the city moves when a place is added here.
import { OFFSET } from '../../core/ground.js';
import { normalAt, needsSplit } from './surfaces.js';
import { rng } from './soup.js';

/** types for the PATCH shader: below .7 laid later and still dark, 1 = older and paler than the road around it, TAR = fresh and almost black */
const PALE = 1, TAR = 1.5 / 255, dark = k => 0.04 + 0.40 * k;

export function buildRepairs({ E, G, S, decks, bend, kerbAt, pave, inMap }) {
  const R = rng(31), stats = { placedRepairs: 0, placedCracks: 0 }, /* one way of the map can be many edges: the one that passes nearest to x, z */ byWay = (w, x, z) => { let r = null, bd = 25; E.forEach((e, id) => { if (e.way !== w || e.layer) return; for (let i = 0; i < e.pts.length - 1; i++) { const p = e.pts[i], q = e.pts[i + 1], dx = q[0] - p[0], dz = q[2] - p[2], t = Math.min(1, Math.max(0, ((x - p[0]) * dx + (z - p[2]) * dz) / (dx * dx + dz * dz || 1e-6))), d = Math.hypot(p[0] + dx * t - x, p[2] + dz * t - z); if (d < bd) { bd = d; r = { e, id }; } } }); return r; };
  const height = (x, z) => { const k = G.surfaceAt(x, z); return k === 'sidewalk' ? pave(x, z) : G.heightAt(x, z) + (OFFSET[k] ?? 0); };
  /** a piece of asphalt over the points at(u, v), u and v 0..1; half width and half length in metres. Nothing is laid when a part of it would lie on another kind of ground */
  const lay = (at, hw, hl, type, kinds) => {
    const a = at(0, 0), b = at(1, 1), rough = needsSplit(G, a[0], a[1], b[0], b[1], 0.008), nu = Math.max(1, Math.ceil(hw * 2 / 1.1)), nv = Math.max(1, Math.ceil(hl * 2 / (rough ? 1.1 : 1.6))), P = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = at(i / nu, j / nv); if (!inMap(p[0], p[1]) || !kinds.includes(G.surfaceAt(p[0], p[1])) || decks.isCut(p[0], p[1])) return false; P.push(p); }
    const m = P[P.length >> 1], so = S.at('patch', m[0], m[1]), I = P.map((p, k) => { const n = normalAt(G, p[0], p[1]); return so.vert(p[0], height(p[0], p[1]) + 0.019, p[1], n[0], n[1], n[2], k % (nu + 1) / nu * 2 - 1, Math.floor(k / (nu + 1)) / nv * 2 - 1, hw / 4, Math.max(0.01, hl / 32), type, 1); });
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; so.quad(I[k], I[k + 1], I[k + nu + 2], I[k + nu + 1]); }
    stats.placedRepairs++; return true;
  };
  /** along an edge, from s0 to s1, between the offsets d0 and d1 */
  const along = (q, s0, s1, d0, d1, type, kinds = ['road']) => q && s1 - s0 > 0.6 && lay((u, v) => { const p = bend(q.e, q.id, s0 + (s1 - s0) * v, d0 + (d1 - d0) * u); return [p.x, p.z]; }, (d1 - d0) / 2, (s1 - s0) / 2, type, kinds);
  /** a crack through a list of points [x, z], one every 0.7 m */
  const crack = (P, width, strength) => {
    if (P.length < 3) return; const so = S.at('patch', P[0][0], P[0][1]), m = P.length; let A = -1, B = -1; stats.placedCracks++;
    P.forEach((p, i) => { const q = P[Math.max(0, i - 1)], r = P[Math.min(m - 1, i + 1)], dx = r[0] - q[0], dz = r[1] - q[1], L = Math.hypot(dx, dz) || 1, nx = -dz / L * 0.2, nz = dx / L * 0.2, t = Math.min(1, Math.min(i, m - 1 - i) * 0.7 / 1.6), n = normalAt(G, p[0], p[1]), v = g => so.vert(p[0] + nx * g, height(p[0], p[1]) + 0.021, p[1] + nz * g, n[0], n[1], n[2], g, t, width, 0, strength * 0.49, 1), a1 = v(-1), b1 = v(1); if (A >= 0) so.quad(A, B, b1, a1); A = a1; B = b1; });
  };

  // r01b, Riva before and in the first bend: two long dark strips along the right lanes, in pieces as the machine left them
  { const a = byWay(494786017, -75, 178), b = byWay(494786018, -37, 196); if (a && b) for (const [d, w, on, end] of [[1.4, 0.55, 19, 36.8], [4.75, 0.62, 22, 31.5]]) { along(a, 3, 17.5, d - w, d + w, TAR); along(a, 17.5, a.e.len - 0.1, d - w, d + w, TAR); along(b, 0.1, on, d - w * 0.9, d + w * 0.9, TAR); along(b, on, end, d - w * 0.9, d + w * 0.9, TAR); } }

  // d04, Viktora Cara Emina: paler pieces in the lanes before and after the start
  { const a = byWay(147608540, -785, -494), b = byWay(147608115, -824, -530); for (const [q, s0, s1, d0, d1] of [[a, 13, 19.5, 1.9, 4.4], [a, 25, 28, -2.2, 0.1], [a, 38, 45.5, -4.3, -2.0], [b, 9, 12.2, 3.5, 6.0], [b, 17, 26, 0.2, 2.9], [b, 33, 37.5, -3.0, -0.5]]) along(q, s0, s1, d0, d1, PALE); }

  // d05, yard on the Delta: many paler and darker pieces, laid square to the lanes of the yard; none on the road past it
  { const ax = 0.371, az = 0.929, road = byWay(150278673, 408, 270), laid = [], near = (x, z) => { let b = 99; if (road) for (let i = 0; i < road.e.pts.length - 1; i++) { const p = road.e.pts[i], q = road.e.pts[i + 1], dx = q[0] - p[0], dz = q[2] - p[2], t = Math.min(1, Math.max(0, ((x - p[0]) * dx + (z - p[2]) * dz) / (dx * dx + dz * dz))); b = Math.min(b, Math.hypot(x - p[0] - dx * t, z - p[2] - dz * t)); } return b; };
    for (let i = 0; i < 1600 && laid.length < 130; i++) {
      const x = 366 + R() * 86, z = 283 + R() * 92, big = R() < 0.35, hw = big ? 1.5 + R() * 1.6 : 0.5 + R() * 0.9, hl = big ? 2.4 + R() * 3.4 : 0.7 + R() * 1.8, r = Math.hypot(hw, hl), turn = R() < 0.4, cx = turn ? -az : ax, cz = turn ? ax : az, pale = R() < 0.55, k = R();
      if (near(x, z) < 9 || laid.some(q => Math.hypot(q[0] - x, q[1] - z) < (q[2] + r) * 0.86)) continue;
      if (lay((u, v) => { const s = (v * 2 - 1) * hl, d = (u * 2 - 1) * hw; return [x + cx * s - cz * d, z + cz * s + cx * d]; }, hw, hl, pale ? PALE : k < 0.45 ? TAR : dark(k), ['road', 'parking', 'paved'])) laid.push([x, z, r]);
    } stats.yardRepairs = laid.length; }

  // r07b, road up the valley: a long crack runs along the pavement on the valley side, through the first bend
  { const a = byWay(185680427, 925, -699), b = byWay(1353985403, 950, -692); if (a && b) {
    const count = g => { let n = 0; for (let s = a.e.len - 30; s < a.e.len; s += 2) { const p = bend(a.e, a.id, s, g * (a.e.w / 2 + 0.9)); if (G.surfaceAt(p.x, p.z) === 'sidewalk') n++; } return n; }, g = count(1) > count(-1) ? 1 : -1; let o = 0.95, h = 0, P = []; const cut = () => { crack(P, 0.95, 0.95); P = []; };
    for (const [q, s0, s1] of [[a, a.e.len - 24, a.e.len], [b, 0.3, 14]]) for (let s = s0; s < s1; s += 0.7) { h = h * 0.6 + (R() - 0.5) * 0.26; o = Math.min(1.35, Math.max(0.55, o + h)); const p = bend(q.e, q.id, s, g * (q.e.w / 2 + o)); if (G.surfaceAt(p.x, p.z) !== 'sidewalk' || decks.isCut(p.x, p.z) || !inMap(p.x, p.z)) { cut(); continue; } const l = P[P.length - 1]; if (l && Math.hypot(l[0] - p.x, l[1] - p.z) > 1.6) cut(); P.push([p.x, p.z]); }
    cut(); } }

  // l23, Ružićeva: the asphalt between the road and the hall, patched again and again. Lies at the height of a pavement
  { const q = byWay(648276092, 766, -362); if (q) for (const [s0, s1, o0, o1, k] of [[69.2, 74, 0.35, 1.45, 0.25], [75.6, 77.1, 0.35, 1.25, 0.7], [79, 83.4, 0.35, 1.35, 0.1], [85.4, 86.9, 0.3, 1.1, 0.5], [88.3, 91.2, 0.35, 1.45, 0.3], [92.6, 96.4, 0.35, 1.7, 0.1], [97.2, 98.8, 0.35, 1.2, 0.6], [100.2, 106.2, 0.5, 1.8, 0.3], [107.5, 109.3, 0.4, 1.5, 0.8], [111.5, 117.5, 0.35, 1.45, 0.2], [119.6, 122.4, 0.6, 1.7, 0.55], [123.8, 125.8, 0.35, 1.5, 0.15]]) { const p = bend(q.e, q.id, s0, 0), g = (776 - p.x) * -p.dz + (-383 - p.z) * p.dx > 0 ? 1 : -1, a = q.e.w / 2 + o0, b = q.e.w / 2 + o1; along(q, s0, s1, g > 0 ? a : -b, g > 0 ? b : -a, dark(k), ['sidewalk']); } }
  return stats;
}
