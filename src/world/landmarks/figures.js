// Sculpture in the round: smooth bodies, folded cloth, heads. Used for the giants of Palača Ploech and the reclining figures of Palača Modello.
import { TILE } from './tile.js';
import { Builder } from './kit.js';
const PI = Math.PI, TAU = PI * 2, S = Math.sin, C = Math.cos, mix = (a, b, t) => a + (b - a) * t, gs = (x, s) => Math.exp(-(x * x) / (s * s));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

/** place a figure: local x to its left hand side of the viewer's right, y up, z out of the wall; flip mirrors it */
export const pose = (F, u, v, w, s = 1, flip = false) => { const k = flip ? -s : s, G = (x, y, z) => F(u + x * k, v + y * s, w + z * s); G.flip = flip; return G; };
/** closed skin: fn(i, j) -> [x, y, z, shade], i round the body (0..ni), j along it (0..nj) */
let LEAN = 1; // figures high on a wall need fewer facets
export function skin(b, G, ni, nj, fn) { ni = Math.max(6, Math.round(ni * LEAN)); nj = Math.max(2, Math.round(nj * LEAN));
  const B = b.buf, base = b.c, T = 1 / TILE[b.m], P = []; if (Builder.level) return; for (let j = 0; j <= nj; j++) for (let i = 0; i < ni; i++) { const q = fn(i, j); P.push([G(q[0], q[1], q[2]), q[3] ?? 1]); }
  const at = (i, j) => P[Math.max(0, Math.min(nj, j)) * ni + (i + ni) % ni][0], mid = Array.from({ length: nj + 1 }, (_, j) => { const m = [0, 0, 0]; for (let i = 0; i < ni; i++) for (let k = 0; k < 3; k++) m[k] += at(i, j)[k] / ni; return m; });
  B.room((ni + 1) * (nj + 1), ni * nj * 6); const s = B.n, f = G.flip ? -1 : 1; for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) { const p = at(i, j); let di = sub(at(i + 1, j), at(i - 1, j)), dj = sub(at(i, j + 1), at(i, j - 1)); if (Math.hypot(...di) < 1e-4) di = sub(at(i + 1, j ? j - 1 : j + 1), at(i - 1, j ? j - 1 : j + 1)); let n = cross(dj, di); if (Math.hypot(...n) < 1e-9) n = sub(p, mid[j]); n = unit(n).map(v => v * f);
    const k = P[j * ni + i % ni][1]; b.c = k === 1 ? base : base.map(v => Math.max(0, Math.min(255, v * k)) | 0); b._v(B, p[0], p[1], p[2], n[0], n[1], n[2], i / ni * 1.2 * T, p[1] * T); }
  b.c = base; for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { const a = s + j * (ni + 1) + i, c = a + ni + 1; for (const q of G.flip ? [a, c + 1, c, a, a + 1, c + 1] : [a, c, c + 1, a, c + 1, a + 1]) B.ix[B.k++] = q; }
}
/** limb or cloth along points [x, y, z, r, r2 = r]; mod(theta, t) -> [radius factor, shade] */
export function limb(b, G, pts, { n = 10, m = 4, mod = null, front = [0, 0, 1], cap = true } = {}) {
  const N = pts.length - 1, cr = (k, t) => { const g = i => pts[Math.max(0, Math.min(N, i))], a = g(k - 1), p = g(k), q = g(k + 1), d = g(k + 2); return [0, 1, 2, 3, 4].map(c => { const v = o => o[c] ?? o[3], A = v(a), P = v(p), Q = v(q), D = v(d); return c > 2 ? mix(P, Q, t * t * (3 - 2 * t)) : 0.5 * (2 * P + (Q - A) * t + (2 * A - 5 * P + 4 * Q - D) * t * t + (3 * P - A - 3 * Q + D) * t * t * t); }); };
  const L = []; for (let k = 0; k < N; k++) for (let i = 0; i < m; i++) L.push(cr(k, i / m)); L.push(cr(N - 1, 1)); const e = cap ? 1 : 0, M = L.length - 1 + 2 * e;
  const R = L.map((p, i) => { const t = unit(sub(L[Math.min(L.length - 1, i + 1)], L[Math.max(0, i - 1)])); let e2 = sub(front, t.map(v => v * (front[0] * t[0] + front[1] * t[1] + front[2] * t[2]))); e2 = Math.hypot(...e2) < 0.05 ? [1, 0, 0] : unit(e2); return [cross(t, e2), e2]; });
  skin(b, G, n, M, (i, j) => { const k = Math.max(0, Math.min(L.length - 1, j - e)), p = L[k], a = i / n * TAU, [f, sh] = mod ? mod(a, k / (L.length - 1)) : [1, 1], z = e && (j === 0 || j === M) ? 0.001 : 1, [e1, e2] = R[k]; return [0, 1, 2].map(c => p[c] + e1[c] * C(a) * p[3] * f * z + e2[c] * S(a) * p[4] * f * z).concat(sh); });
}
export const blob = (b, G, x, y, z, rx, ry, rz, { n = 12, m = 8, mod = null } = {}) => skin(b, G, n, m, (i, j) => { const a = i / n * TAU, e = -PI / 2 + PI * j / m, [f, sh] = mod ? mod(a, e) : [1, 1]; return [x + C(a) * C(e) * rx * f, y + S(e) * ry * f, z + S(a) * C(e) * rz * f, sh]; });
/** body in level slices [y, x, z, rx, rz]; bump(theta, y, x) adds to the radius */
const torso = (b, G, R, n, m, bump) => { const N = R.length - 1; skin(b, G, n, N * m, (i, j) => { const k = Math.min(N - 1, j / m | 0), t = j / m - k, e = t * t * (3 - 2 * t), q = R[k].map((v, c) => mix(v, R[k + 1][c], c ? e : t)), a = i / n * TAU, [f, sh] = bump ? bump(a, q[0]) : [1, 1]; return [q[1] + C(a) * q[3] * f, q[0], q[2] + S(a) * q[4] * f, sh]; }); };
const face = (b, G, x, y, z, s, beard) => { // looks down and out
  blob(b, G, x, y, z, 0.105 * s, 0.15 * s, 0.125 * s, { n: 14, m: 10, mod: (a, e) => { const f = Math.max(0, S(a)), eye = f * gs(e - 0.18, 0.2) * gs(Math.abs(C(a)) - 0.42, 0.24); return [1 - 0.12 * eye + 0.05 * f * gs(e - 0.42, 0.16), 1 - 0.42 * eye]; } });
  limb(b, G, [[x, y + 0.045 * s, z + 0.112 * s, 0.014 * s], [x, y + 0.0 * s, z + 0.138 * s, 0.021 * s], [x, y - 0.03 * s, z + 0.128 * s, 0.024 * s]], { n: 6, m: 2 }); blob(b, G, x, y - 0.066 * s, z + 0.108 * s, 0.034 * s, 0.013 * s, 0.018 * s, { n: 8, m: 4 });
  const curl = (k, q) => (a, e) => { const w = S(a * k + e * 5) * C(e * k * 0.8 + a * 2); return [1 + q * w, 0.82 + 0.26 * w]; }; blob(b, G, x, y + 0.062 * s, z - 0.03 * s, 0.135 * s, 0.135 * s, 0.135 * s, { n: 20, m: 10, mod: curl(6, 0.09) });
  if (beard) { for (const m of [-1, 1]) limb(b, G, [[x + m * 0.095 * s, y - 0.01 * s, z + 0.045 * s, 0.03 * s], [x + m * 0.075 * s, y - 0.09 * s, z + 0.09 * s, 0.045 * s], [x + m * 0.03 * s, y - 0.2 * s, z + 0.11 * s, 0.04 * s], [x + m * 0.012 * s, y - 0.29 * s, z + 0.1 * s, 0.014 * s]], { n: 8, m: 3, mod: (a, t) => [1 + 0.16 * S(a * 3 + t * 22), 0.84 + 0.2 * S(a * 3 + t * 22)] }); for (const m of [-1, 1]) limb(b, G, [[x, y - 0.045 * s, z + 0.128 * s, 0.014 * s], [x + m * 0.05 * s, y - 0.06 * s, z + 0.112 * s, 0.018 * s], [x + m * 0.085 * s, y - 0.1 * s, z + 0.08 * s, 0.008 * s]], { n: 6, m: 2 }); }
};
const hand = (b, G, x, y, z, s, dx, dy, dz) => { blob(b, G, x, y, z, 0.05 * s, 0.055 * s, 0.035 * s, { n: 8, m: 5 }); for (let k = 0; k < 4; k++) { const q = (k - 1.5) * 0.024 * s, p = Math.abs(dx) > Math.abs(dy) ? [0, q] : [q, 0]; limb(b, G, [[x + p[0], y + p[1], z, 0.014 * s], [x + p[0] + dx * 0.055 * s, y + p[1] + dy * 0.055 * s, z + dz * 0.05 * s, 0.014 * s], [x + p[0] + dx * 0.10 * s, y + p[1] + dy * 0.10 * s, z + dz * 0.03 * s, 0.009 * s]], { n: 5, m: 1 }); } };

/** bearded giant carrying a basket capital: fluted herm below, cloth round the hips, one arm behind the head, the other hand on the hip. Stands on y = 0, capital ends at 3.62 */
export function giant(b, F, u, v, w, s = 1, flip = false) {
  if (Builder.level) { if (Builder.level === 2) return; const p = F(u, v, w), k = b.d; b.set(null, null, false); b.lathe(p[0], p[1], p[2], [[0.2, 0], [0.3, 1.2], [0.4, 1.7], [0.28, 2.05], [0.4, 2.5], [0.16, 2.75], [0.2, 3.1], [0.34, 3.6]].map(q => [q[0] * s, q[1] * s]), 7); b.set(null, null, k); return; }
  const G = pose(F, u, v, w, s, flip);
  torso(b, G, [[0, 0, 0, 0.2, 0.17], [0.1, 0, 0, 0.215, 0.18], [0.85, 0, 0, 0.265, 0.21], [1.5, 0, 0.01, 0.31, 0.24]], 42, 3, (a, y) => { const f = Math.abs(S(a * 7)), g = y > 0.08 ? 1 : 0; return [1 - g * 0.10 * (1 - f) ** 2, 1 - g * 0.38 * (1 - f) ** 2]; });
  torso(b, G, [[1.02, 0.02, 0.03, 0.30, 0.25], [1.3, 0.03, 0.05, 0.37, 0.31], [1.6, 0.02, 0.05, 0.39, 0.32], [1.86, 0, 0.03, 0.34, 0.27], [1.94, 0, 0.02, 0.30, 0.23]], 44, 5, (a, y) => { const t = (1.94 - y) / 0.92, w1 = S(a * 7 + 4.5 * t * C(a) + 1), w2 = S(a * 15 - 6 * t); return [1 + t * (0.17 * w1 + 0.05 * w2), 0.8 + 0.34 * t * w1]; });
  const fold = (k, q = 0.2) => (a, t) => { const e = S(a * k + t * 2.4); return [1 + q * e, 0.8 + 0.32 * e]; };
  limb(b, G, [[-0.33, 1.93, 0.05, 0.05, 0.07], [-0.12, 1.80, 0.31, 0.075, 0.09], [0.16, 1.56, 0.37, 0.085, 0.10], [0.34, 1.32, 0.22, 0.07, 0.10], [0.36, 1.16, 0.05, 0.03, 0.05]], { n: 20, m: 6, mod: fold(5) });
  limb(b, G, [[-0.34, 1.98, 0.06, 0.055, 0.065], [-0.05, 1.93, 0.27, 0.05, 0.06], [0.22, 1.92, 0.24, 0.05, 0.06], [0.35, 1.99, 0.04, 0.05, 0.06]], { n: 16, m: 5, mod: fold(4) });
  limb(b, G, [[0.36, 2.0, 0.06, 0.05, 0.05], [0.42, 1.8, 0.07, 0.085, 0.07], [0.41, 1.45, 0.08, 0.10, 0.075], [0.39, 1.12, 0.06, 0.075, 0.05], [0.37, 0.98, 0.04, 0.02, 0.02]], { n: 18, m: 5, mod: fold(5, 0.26) });
  torso(b, G, [[1.86, 0, 0.02, 0.27, 0.19], [2.0, 0, 0.03, 0.255, 0.18], [2.14, 0, 0.03, 0.265, 0.18], [2.32, 0, 0.03, 0.315, 0.20], [2.47, 0, 0.03, 0.35, 0.215], [2.6, 0, 0.02, 0.335, 0.185], [2.68, 0, 0.02, 0.21, 0.14], [2.76, 0, 0.03, 0.115, 0.11], [2.86, 0, 0.06, 0.105, 0.105]], 40, 4, (a, y) => { const f = Math.max(0, S(a)), x = C(a), pec = f * gs(y - 2.48, 0.085) * gs(Math.abs(x) - 0.48, 0.3), un = f * gs(y - 2.375, 0.03) * gs(Math.abs(x) - 0.5, 0.36), al = f * gs(x, 0.07) * (y < 2.6 ? 1 : 0), ab = f * gs(Math.abs(x) - 0.26, 0.17) * (y < 2.32 ? 0.5 + 0.5 * C((y - 1.93) * 52) : 0), rib = f * gs(Math.abs(x) - 0.75, 0.2) * gs(y - 2.24, 0.12) * S(y * 60); return [1 + 0.2 * pec - 0.05 * al + 0.05 * ab - 0.06 * un + 0.025 * rib, 1 - 0.5 * un - 0.26 * al - 0.1 * (1 - ab) * (y < 2.32 ? f : 0)]; });
  // raised arm, hand behind the head, cloth falling from it
  limb(b, G, [[0.27, 2.58, 0.02, 0.10], [0.37, 2.66, 0.03, 0.125], [0.45, 2.86, 0.06, 0.105, 0.115], [0.47, 3.04, 0.09, 0.08], [0.36, 3.13, 0.06, 0.085], [0.2, 3.2, 0.0, 0.055], [0.12, 3.22, -0.02, 0.045]], { n: 14, m: 5 });
  limb(b, G, [[0.3, 3.2, -0.05, 0.05], [0.4, 2.95, -0.1, 0.08, 0.05], [0.45, 2.55, -0.1, 0.09, 0.05], [0.43, 2.2, -0.06, 0.08, 0.05], [0.4, 2.0, 0, 0.05, 0.05]], { n: 16, m: 4, mod: fold(4, 0.24) });
  limb(b, G, [[-0.27, 2.55, 0.02, 0.11], [-0.40, 2.52, 0.02, 0.125], [-0.50, 2.34, 0.02, 0.105, 0.11], [-0.56, 2.17, 0.03, 0.08], [-0.49, 2.07, 0.13, 0.082], [-0.37, 2.0, 0.22, 0.056], [-0.31, 1.985, 0.24, 0.045]], { n: 14, m: 5 }); hand(b, G, -0.28, 1.98, 0.26, 1.1, 0.8, -0.35, 0.2);
  face(b, G, -0.02, 2.99, 0.14, 1.22, true);
  { const p = G(0, 3.2, 0.02), q = [G(0, 0, 0), G(1, 0, 0)], ph = Math.atan2(q[1][2] - q[0][2], q[1][0] - q[0][0]); b.lathe(p[0], p[1], p[2], [[0.16, 0, 1], [0.27, 0.05, 1], [0.33, 0.15, 1], [0.31, 0.24, 1], [0.27, 0.27]].map(e => [e[0] * s, e[1] * s, e[2]]), 40, { phase: ph, rf: t => 1 - 0.13 * (1 - Math.abs(S((t - ph) * 6))) ** 2 }); }
}

/** woman reclining on the back of an arch, cloth over her legs. The arch falls away towards +x; the arm at -x reaches for the keystone. About 2.6 high at s = 1 */
export function nymph(...a) { LEAN = 0.72; try { reclining(...a); } finally { LEAN = 1; } }
function reclining(b, F, u, v, w, s = 1, flip = false, kind = 0) {
  if (Builder.level) return; const G = pose(F, u, v, w, s, flip), fold = (k, q) => (a, t) => { const e = S(a * k + t * 5 + kind); return [1 + q * e, 0.82 + 0.3 * e]; };
  limb(b, G, [[0.55, 0.36, 0.16, 0.18, 0.17], [0.49, 0.56, 0.17, 0.135, 0.125], [0.41, 0.78, 0.18, 0.155, 0.13], [0.35, 0.94, 0.18, 0.15, 0.115], [0.31, 1.03, 0.18, 0.075, 0.075], [0.28, 1.13, 0.2, 0.06, 0.06]], { n: 16, m: 4 }); for (const m of [0, 1]) blob(b, G, 0.33 + m * 0.15, 0.83 + m * 0.05, 0.285, 0.062, 0.062, 0.05, { n: 9, m: 6 });
  face(b, G, 0.24, 1.25, 0.2, 0.92, false); blob(b, G, 0.33, 1.33, 0.12, 0.09, 0.08, 0.08, { n: 12, m: 6, mod: (a, e) => [1 + 0.1 * S(a * 6 + e * 4), 0.9] });
  limb(b, G, [[0.27, 0.95, 0.18, 0.075], [0.08, 0.93, 0.26, 0.058], [-0.1, 0.86, 0.32, 0.05], [-0.26, 0.93, 0.3, 0.042], [-0.4, 1.0, 0.27, 0.03]], { n: 9, m: 4 }); hand(b, G, -0.42, 1.01, 0.27, 0.8, -0.9, 0.3, 0.1);
  if (kind % 2) { limb(b, G, [[0.45, 0.97, 0.16, 0.075], [0.64, 1.1, 0.16, 0.058], [0.8, 1.2, 0.18, 0.05], [0.84, 1.4, 0.2, 0.042], [0.82, 1.52, 0.2, 0.03]], { n: 9, m: 4 }); blob(b, G, 0.82, 1.6, 0.2, 0.11, 0.09, 0.1, { n: 12, m: 7, mod: (a, e) => [1 + 0.16 * S(a * 5) * C(e * 4), 0.86] }); }
  else { limb(b, G, [[0.45, 0.96, 0.16, 0.075], [0.66, 0.86, 0.18, 0.06], [0.82, 0.72, 0.22, 0.05], [0.86, 0.54, 0.27, 0.042], [0.84, 0.44, 0.3, 0.032]], { n: 9, m: 4 }); }
  limb(b, G, [[0.56, 0.46, 0.18, 0.17, 0.15], [0.72, 0.26, 0.24, 0.20, 0.17], [0.93, 0.02, 0.25, 0.19, 0.16], [1.06, -0.32, 0.19, 0.16, 0.13], [1.12, -0.66, 0.13, 0.17, 0.10], [1.16, -0.9, 0.09, 0.05, 0.04]], { n: 26, m: 5, mod: fold(6, 0.12) });
  limb(b, G, [[0.52, 0.42, 0.26, 0.09], [0.76, 0.3, 0.38, 0.105], [0.98, 0.16, 0.38, 0.088], [1.04, -0.1, 0.34, 0.072], [1.08, -0.42, 0.28, 0.05], [1.1, -0.56, 0.26, 0.036], [1.06, -0.66, 0.32, 0.03]], { n: 10, m: 4 });
  limb(b, G, [[0.62, 0.62, 0.08, 0.05, 0.04], [0.86, 0.68, 0.08, 0.12, 0.05], [1.12, 0.5, 0.08, 0.15, 0.05], [1.32, 0.16, 0.07, 0.12, 0.05], [1.42, -0.12, 0.05, 0.03, 0.03]], { n: 22, m: 5, mod: fold(5, 0.26) });
}
/** grotesque head on a keystone, facing out */
export function mask(b, F, u, v, w, s = 1, beard = true) { if (Builder.level) return; const G = pose(F, u, v, w, s); face(b, G, 0, 0.03, -0.03, 1, beard); for (const m of [-1, 1]) limb(b, G, [[m * 0.1, 0.12, 0, 0.03], [m * 0.17, 0.06, 0.02, 0.045, 0.03], [m * 0.17, -0.06, 0.02, 0.04, 0.03], [m * 0.11, -0.16, 0.02, 0.02]], { n: 9, m: 3, mod: (a, t) => [1 + 0.2 * S(a * 3 + t * 12), 0.85] }); }
