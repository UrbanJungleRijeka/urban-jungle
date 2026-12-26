// Small modelling kernel: signed distance fields -> smooth meshes (surface nets + Newton projection), clipping by 2D outlines, lips, merging.
import * as THREE from 'three';

// ---------- scalar helpers ----------
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
export const smin = (a, b, k) => -smax(-a, -b, k);
/** natural cubic spline through [[t, v], ...]; linear outside */
export function spline(pts) {
  const n = pts.length, x = pts.map(p => p[0]), y = pts.map(p => p[1]), m = new Float64Array(n), u = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) { const s = (x[i] - x[i - 1]) / (x[i + 1] - x[i - 1]), p = s * m[i - 1] + 2; m[i] = (s - 1) / p; u[i] = (6 * ((y[i + 1] - y[i]) / (x[i + 1] - x[i]) - (y[i] - y[i - 1]) / (x[i] - x[i - 1])) / (x[i + 1] - x[i - 1]) - s * u[i - 1]) / p; }
  for (let i = n - 2; i >= 0; i--) m[i] = m[i] * m[i + 1] + u[i];
  const s0 = (y[1] - y[0]) / (x[1] - x[0]) - m[1] * (x[1] - x[0]) / 6, s1 = (y[n - 1] - y[n - 2]) / (x[n - 1] - x[n - 2]) + m[n - 2] * (x[n - 1] - x[n - 2]) / 6;
  const f = t => {
    if (t <= x[0]) return y[0] + s0 * (t - x[0]); if (t >= x[n - 1]) return y[n - 1] + s1 * (t - x[n - 1]);
    let i = 1; while (x[i] < t) i++;
    const h = x[i] - x[i - 1], a = (x[i] - t) / h, b = 1 - a;
    return a * y[i - 1] + b * y[i] + ((a * a * a - a) * m[i - 1] + (b * b * b - b) * m[i]) * h * h / 6;
  };
  const N = 2048, T = new Float64Array(N + 1), k = N / (x[n - 1] - x[0]); for (let i = 0; i <= N; i++) T[i] = f(x[0] + i / k); // dense table: many times faster, error below a micron
  return t => { const u = (t - x[0]) * k; if (u <= 0 || u >= N) return f(t); const i = u | 0, a = u - i; return T[i] + (T[i + 1] - T[i]) * a; };
}

// ---------- primitives: f(x, y, z) ----------
export const box = (cx, cy, cz, hx, hy, hz, r = 0.01) => (x, y, z) => {
  const a = Math.abs(x - cx) - hx + r, b = Math.abs(y - cy) - hy + r, c = Math.abs(z - cz) - hz + r;
  const A = a > 0 ? a : 0, B = b > 0 ? b : 0, C = c > 0 ? c : 0; return Math.sqrt(A * A + B * B + C * C) + Math.min(Math.max(a, b, c), 0) - r;
};
export const cap = (ax, ay, az, bx, by, bz, r, r2 = r) => { const dx = bx - ax, dy = by - ay, dz = bz - az, L = dx * dx + dy * dy + dz * dz; return (x, y, z) => { const t = clamp(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / L); return Math.hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - lerp(r, r2, t); }; };
export const ell = (cx, cy, cz, rx, ry, rz) => (x, y, z) => { const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k = Math.sqrt(a * a + b * b + c * c); if (k < 1e-6) return -Math.min(rx, ry, rz); const g = Math.sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rz) ** 2); return k * (k - 1) / g; };
/** cylinder along axis 'x' | 'y' | 'z' */
export const cyl = (axis, cx, cy, cz, R, h, r = 0.003) => (x, y, z) => {
  const a = x - cx, b = y - cy, c = z - cz, ax = axis === 'x' ? a : axis === 'y' ? b : c, rr = axis === 'x' ? Math.hypot(b, c) : axis === 'y' ? Math.hypot(a, c) : Math.hypot(a, b);
  const u = rr - R + r, v = Math.abs(ax) - h + r, U = u > 0 ? u : 0, V = v > 0 ? v : 0; return Math.sqrt(U * U + V * V) + Math.min(Math.max(u, v), 0) - r;
};
/** evaluate f in a frame rotated by angle about axis through c: the solid itself appears rotated by +ang */
export const rot = (f, axis, ang, cx, cy, cz) => {
  const c = Math.cos(ang), s = Math.sin(ang);
  if (axis === 'x') return (x, y, z) => { const b = y - cy, d = z - cz; return f(x, cy + b * c + d * s, cz - b * s + d * c); };
  if (axis === 'y') return (x, y, z) => { const a = x - cx, d = z - cz; return f(cx + a * c - d * s, y, cz + a * s + d * c); };
  return (x, y, z) => { const a = x - cx, b = y - cy; return f(cx + a * c + b * s, cy - a * s + b * c, z); };
};
export const uni = (k, ...fs) => (x, y, z) => { let d = fs[0](x, y, z); for (let i = 1; i < fs.length; i++) d = smin(d, fs[i](x, y, z), k); return d; };
export const sub = (k, f, ...gs) => (x, y, z) => { let d = f(x, y, z); for (const g of gs) d = smax(d, -g(x, y, z), k); return d; };
export const mirX = f => (x, y, z) => f(Math.abs(x), y, z);

// ---------- 2D outlines ----------
/** closed polygon with rounded corners: [[u, v, r?], ...] -> dense points */
export function rpoly(pts, r = 0.02, n = 6) {
  const out = [], N = pts.length;
  for (let i = 0; i < N; i++) {
    const p = pts[i], a = pts[(i + N - 1) % N], b = pts[(i + 1) % N], R = p[2] ?? r;
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const ua = [(a[0] - p[0]) / la, (a[1] - p[1]) / la], ub = [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb], cosA = clamp(ua[0] * ub[0] + ua[1] * ub[1], -0.9999, 0.9999);
    if (R <= 0) { out.push([p[0], p[1]]); continue; }
    const d = Math.min(R / Math.tan(Math.acos(cosA) / 2), la * 0.48, lb * 0.48);
    const A = [p[0] + ua[0] * d, p[1] + ua[1] * d], B = [p[0] + ub[0] * d, p[1] + ub[1] * d];
    if (d < R * 0.12) { out.push([p[0], p[1]]); continue; }
    for (let k = 0; k <= n; k++) { const t = k / n, q = 1 - t; out.push([q * q * A[0] + 2 * q * t * p[0] + t * t * B[0], q * q * A[1] + 2 * q * t * p[1] + t * t * B[1]]); }
  }
  return out;
}
/** signed distance to a closed polygon (negative inside) */
export function sdPoly(P) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const n = P.length, F = new Float64Array(n * 5); P.forEach((p, i) => { const q = P[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1]; F.set([p[0], p[1], dx, dy, 1 / (dx * dx + dy * dy || 1e-12)], i * 5); });
  return (u, v) => {
    const ox = Math.max(x0 - u, u - x1), oy = Math.max(y0 - v, v - y1), o = Math.max(ox, oy); if (o > 0.06) return o;
    let d = 1e9, w = false;
    for (let i = 0; i < n * 5; i += 5) {
      const ex = u - F[i], ey = v - F[i + 1], dx = F[i + 2], dy = F[i + 3]; let t = (ex * dx + ey * dy) * F[i + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const a = ex - dx * t, b = ey - dy * t, q = a * a + b * b; if (q < d) d = q;
      if ((ey >= 0) !== (ey - dy >= 0) && (ex - dx * ey / dy < 0)) w = !w;
    }
    return w ? -Math.sqrt(d) : Math.sqrt(d);
  };
}

// ---------- mesher ----------
/** mesh = { p: number[], n: number[], idx: number[] } */
export function net(f, min, max, c, { L = 1.35, sym = false, iter = 3 } = {}) {
  const ox = sym ? -c / 2 : min[0], oy = min[1], oz = min[2], nx = Math.ceil((max[0] - ox) / c), ny = Math.ceil((max[1] - oy) / c), nz = Math.ceil((max[2] - oz) / c);
  const sx = nx + 1, sxy = sx * (ny + 1), val = new Float32Array(sxy * (nz + 1)).fill(NaN), cell = new Int32Array(nx * ny * nz).fill(-1), B = 5, p = [], n = [], idx = [], active = [];
  const V = (i, j, k) => { const a = k * sxy + j * sx + i; let v = val[a]; if (v !== v) v = val[a] = f(ox + i * c, oy + j * c, oz + k * c); return v; };
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], g = [0, 0, 0], v = new Float64Array(8), h = c * 0.08;
  const grad = (x, y, z) => { g[0] = f(x + h, y, z) - f(x - h, y, z); g[1] = f(x, y + h, z) - f(x, y - h, z); g[2] = f(x, y, z + h) - f(x, y, z - h); };
  for (let K = 0; K < nz; K += B) for (let J = 0; J < ny; J += B) for (let I = 0; I < nx; I += B) {
    if (Math.abs(f(ox + (I + B / 2) * c, oy + (J + B / 2) * c, oz + (K + B / 2) * c)) > L * B * c * 0.87) continue;
    for (let k = K; k < Math.min(nz, K + B); k++) for (let j = J; j < Math.min(ny, J + B); j++) for (let i = I; i < Math.min(nx, I + B); i++) {
      let neg = 0; for (let q = 0; q < 8; q++) { v[q] = V(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2)); if (v[q] < 0) neg++; }
      if (!neg || neg === 8) continue;
      let X = 0, Y = 0, Z = 0, m = 0;
      for (const [a, b] of E) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); X += (a & 1) + ((b & 1) - (a & 1)) * t; Y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; Z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; m++; }
      let x = ox + (i + X / m) * c, y = oy + (j + Y / m) * c, z = oz + (k + Z / m) * c; const mid = sym && i === 0; if (mid) x = 0;
      for (let it = 0; it < iter; it++) { const d = f(x, y, z); grad(x, y, z); if (mid) g[0] = 0; const q = (g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) / (4 * h * h) || 1, s = clamp(d / q, -c * 0.4, c * 0.4) / (2 * h); x -= g[0] * s; y -= g[1] * s; z -= g[2] * s; }
      grad(x, y, z); if (mid) g[0] = 0; const l = Math.hypot(g[0], g[1], g[2]) || 1;
      cell[(k * ny + j) * nx + i] = p.length / 3; p.push(x, y, z); n.push(g[0] / l, g[1] / l, g[2] / l); active.push(i, j, k);
    }
  }
  const C = (i, j, k) => i < 0 || j < 0 || k < 0 ? -1 : cell[(k * ny + j) * nx + i];
  const quad = (a, b, c2, d, flip) => {
    if (a < 0 || b < 0 || c2 < 0 || d < 0) return; if (flip) { const t = b; b = d; d = t; }
    const D = (s, t) => (p[s * 3] - p[t * 3]) ** 2 + (p[s * 3 + 1] - p[t * 3 + 1]) ** 2 + (p[s * 3 + 2] - p[t * 3 + 2]) ** 2;
    if (D(a, c2) <= D(b, d)) idx.push(a, b, c2, a, c2, d); else idx.push(b, c2, d, b, d, a);
  };
  for (let q = 0; q < active.length; q += 3) {
    const i = active[q], j = active[q + 1], k = active[q + 2], s = V(i, j, k) < 0;
    if (s !== V(i + 1, j, k) < 0) quad(C(i, j - 1, k - 1), C(i, j, k - 1), C(i, j, k), C(i, j - 1, k), !s);
    if (s !== V(i, j + 1, k) < 0) quad(C(i - 1, j, k - 1), C(i - 1, j, k), C(i, j, k), C(i, j, k - 1), !s);
    if (s !== V(i, j, k + 1) < 0) quad(C(i - 1, j - 1, k), C(i, j - 1, k), C(i, j, k), C(i - 1, j, k), !s);
  }
  return { p, n, idx };
}

// ---------- mesh surgery; parts are index lists into one vertex pool ----------
/** split idx by scalar g(x,y,z,nx,ny,nz): returns [inside (g<0), outside]. New vertices are welded along the cut. */
export function split(m, idx, g) {
  const { p, n } = m, G = new Map(), cut = new Map(), neg = [], pos = [];
  const val = i => { let v = G.get(i); if (v === undefined) { v = g(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], n[i * 3], n[i * 3 + 1], n[i * 3 + 2]); if (Math.abs(v) < 1e-5) v = 1e-5; G.set(i, v); } return v; };
  const mid = (a, b) => {
    const key = a < b ? a * 4194304 + b : b * 4194304 + a; let v = cut.get(key); if (v !== undefined) return v;
    let t = val(a) / (val(a) - val(b)); v = p.length / 3;
    { // the outline is curved: find the true crossing along the edge, otherwise cut lines come out scalloped
      let lo = 0, hi = 1, fl = val(a), fh = val(b); const A = a * 3, B = b * 3; for (let k = 0; k < 4; k++) { const w = g(lerp(p[A], p[B], t), lerp(p[A + 1], p[B + 1], t), lerp(p[A + 2], p[B + 2], t), lerp(n[A], n[B], t), lerp(n[A + 1], n[B + 1], t), lerp(n[A + 2], n[B + 2], t)); if (Math.abs(w) < 2e-5) break; if ((w < 0) === (fl < 0)) { lo = t; fl = w; } else { hi = t; fh = w; } t = k & 1 ? (lo + hi) / 2 : lo + (hi - lo) * fl / (fl - fh); } t = clamp(t, 0.02, 0.98); }
    let nx = lerp(n[a * 3], n[b * 3], t), ny = lerp(n[a * 3 + 1], n[b * 3 + 1], t), nz = lerp(n[a * 3 + 2], n[b * 3 + 2], t); const l = Math.hypot(nx, ny, nz) || 1;
    p.push(lerp(p[a * 3], p[b * 3], t), lerp(p[a * 3 + 1], p[b * 3 + 1], t), lerp(p[a * 3 + 2], p[b * 3 + 2], t)); n.push(nx / l, ny / l, nz / l); cut.set(key, v); return v;
  };
  for (let q = 0; q < idx.length; q += 3) {
    const a = idx[q], b = idx[q + 1], c = idx[q + 2], A = val(a) < 0, B = val(b) < 0, C = val(c) < 0;
    if (A === B && B === C) { (A ? neg : pos).push(a, b, c); continue; }
    let u, v, w; if (B === C) { u = a; v = b; w = c; } else if (A === C) { u = b; v = c; w = a; } else { u = c; v = a; w = b; } // u is alone
    const one = val(u) < 0 ? neg : pos, two = one === neg ? pos : neg, e = mid(u, v), f = mid(u, w); one.push(u, e, f); two.push(e, v, w, e, w, f);
  }
  return [neg, pos];
}
/** split only triangles whose centroid passes ok(x,y,z,nx,ny,nz) */
export function splitIf(m, idx, ok, g) {
  const a = [], rest = [], { p, n } = m;
  for (let q = 0; q < idx.length; q += 3) { const [i, j, k] = [idx[q] * 3, idx[q + 1] * 3, idx[q + 2] * 3], s = o => (p[i + o] + p[j + o] + p[k + o]) / 3, t = o => (n[i + o] + n[j + o] + n[k + o]) / 3; (ok(s(0), s(1), s(2), t(0), t(1), t(2)) ? a : rest).push(idx[q], idx[q + 1], idx[q + 2]); }
  const [x, y] = split(m, a, g); return [x, y.concat(rest)];
}
/** compact copy of a part; off = displacement along the normal; map(x,y,z,nx,ny,nz)->[x,y,z] optional */
export function take(m, idx, off = 0) {
  const map = new Map(), p = [], n = [], n0 = m.n0 ? [] : undefined, out = new Array(idx.length);
  for (let q = 0; q < idx.length; q++) { const i = idx[q]; let v = map.get(i); if (v === undefined) { v = p.length / 3; map.set(i, v); const a = i * 3; p.push(m.p[a] + m.n[a] * off, m.p[a + 1] + m.n[a + 1] * off, m.p[a + 2] + m.n[a + 2] * off); n.push(m.n[a], m.n[a + 1], m.n[a + 2]); if (n0) n0.push(m.n0[a], m.n0[a + 1], m.n0[a + 2]); } out[q] = v; }
  return { p, n, n0, idx: out };
}
/** open boundary edges [a, b] in triangle order; edges on the symmetry plane are ignored */
export function boundary(m, idx, keep = null) {
  const S = new Set(), out = [], K = (a, b) => a * 4194304 + b;
  for (let q = 0; q < idx.length; q += 3) for (let e = 0; e < 3; e++) S.add(K(idx[q + e], idx[q + (e + 1) % 3]));
  for (let q = 0; q < idx.length; q += 3) for (let e = 0; e < 3; e++) {
    const a = idx[q + e], b = idx[q + (e + 1) % 3]; if (S.has(K(b, a))) continue;
    const A = a * 3, B = b * 3; if (Math.abs(m.p[A]) < 1e-4 && Math.abs(m.p[B]) < 1e-4) continue;
    if (keep && !keep((m.p[A] + m.p[B]) / 2, (m.p[A + 1] + m.p[B + 1]) / 2, (m.p[A + 2] + m.p[B + 2]) / 2)) continue; out.push(a, b);
  }
  return out;
}
/** wall from the boundary of a part inward by depth along -normal (dir overrides direction). Rounded look: top normals are blended. */
export function lip(m, idx, depth, { keep = null, round = 0.5, dir = null, hole = false } = {}) {
  const e = boundary(m, idx, keep), p = [], n = [], n0 = m.n0 ? [] : undefined, out = [], side = new Map(), P = m.p, N = m.n;
  for (let q = 0; q < e.length; q += 2) {
    const a = e[q] * 3, b = e[q + 1] * 3, tx = P[b] - P[a], ty = P[b + 1] - P[a + 1], tz = P[b + 2] - P[a + 2];
    const X = ty * N[a + 2] - tz * N[a + 1], Y = tz * N[a] - tx * N[a + 2], Z = tx * N[a + 1] - ty * N[a];
    for (const i of [e[q], e[q + 1]]) { const s = side.get(i) ?? side.set(i, [0, 0, 0, -1]).get(i); s[0] += X; s[1] += Y; s[2] += Z; }
  }
  for (const [i, s] of side) {
    const a = i * 3, l = Math.hypot(s[0], s[1], s[2]) || 1, nx = s[0] / l, ny = s[1] / l, nz = s[2] / l; s[3] = p.length / 3;
    const d = dir ? dir(P[a], P[a + 1], P[a + 2]) : [-N[a], -N[a + 1], -N[a + 2]], k = Math.hypot(nx + N[a] * round, ny + N[a + 1] * round, nz + N[a + 2] * round) || 1;
    p.push(P[a], P[a + 1], P[a + 2], P[a] + d[0] * depth, P[a + 1] + d[1] * depth, P[a + 2] + d[2] * depth); n.push((nx + N[a] * round) / k, (ny + N[a + 1] * round) / k, (nz + N[a + 2] * round) / k, nx, ny, nz); if (n0) for (let q = 0; q < 2; q++) n0.push(m.n0[a], m.n0[a + 1], m.n0[a + 2]);
  }
  for (let q = 0; q < e.length; q += 2) { const a = side.get(e[q])[3], b = side.get(e[q + 1])[3]; out.push(b, a, a + 1, b, a + 1, b + 1); }
  if (hole) { for (let i = 0; i < n.length; i += 6) for (let j = 0; j < 3; j++) n[i + j] = n[i + 3 + j] = -n[i + 3 + j]; for (let q = 0; q < out.length; q += 3) { const t = out[q]; out[q] = out[q + 1]; out[q + 1] = t; } for (let i = 0; i < p.length; i++) p[i] += n[i] * 0.0007; } // stand proud of the painted lip
  return { p, n, n0, idx: out };
}
/** same mesh mirrored to -x and joined */
export function mirror(m) {
  const k = m.p.length / 3, p = m.p.slice(), n = m.n.slice(), idx = m.idx.slice(), n0 = m.n0?.slice(); if (n0) for (let i = 0; i < k * 3; i += 3) n0.push(-m.n0[i], m.n0[i + 1], m.n0[i + 2]); for (let i = 0; i < k * 3; i += 3) { p.push(-m.p[i], m.p[i + 1], m.p[i + 2]); n.push(-m.n[i], m.n[i + 1], m.n[i + 2]); }
  for (let q = 0; q < m.idx.length; q += 3) idx.push(m.idx[q] + k, m.idx[q + 2] + k, m.idx[q + 1] + k); return { p, n, n0, idx, uv: m.uv ? m.uv.concat(m.uv) : undefined };
}
/** half-edge collapse on smooth parts; borders stay put, so cut lines and lips keep fitting. Used by the bake only. */
export function decimate(m, { err = 0.0003, len = 0.09, ang = 9 } = {}) {
  const { p, n } = m, T = m.idx.slice(), nt = T.length / 3, nv = p.length / 3; if (nt < 60) return m;
  const VT = Array.from({ length: nv }, () => []), dead = new Uint8Array(nt), Q = new Float64Array(nv * 10), lock = new Uint8Array(nv), ver = new Uint32Array(nv), ca = Math.cos(ang * Math.PI / 180), cf = Math.cos((ang + 14) * Math.PI / 180);
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) VT[T[t * 3 + e]].push(t);
  const S = new Set(); for (let q = 0; q < T.length; q += 3) for (let e = 0; e < 3; e++) S.add(T[q + e] * 4194304 + T[q + (e + 1) % 3]); for (let q = 0; q < T.length; q += 3) for (let e = 0; e < 3; e++) { const a = T[q + e], b = T[q + (e + 1) % 3]; if (!S.has(b * 4194304 + a)) lock[a] = lock[b] = 1; }
  if (m.n0) for (let q = 0; q < T.length; q++) { const a = T[q] * 3; if (n[a] * m.n0[a] + n[a + 1] * m.n0[a + 1] + n[a + 2] * m.n0[a + 2] < 0.98) for (let e = 0; e < 3; e++) lock[T[q - q % 3 + e]] = 1; } // the inner edge of a bevel stays too, or the highlight along it would wobble
  const N = [0, 0, 0, 0], nrm = (a, b, c) => { a *= 3; b *= 3; c *= 3; const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1e-20; N[0] = x / l; N[1] = y / l; N[2] = z / l; N[3] = l; };
  for (let t = 0; t < nt; t++) { nrm(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]); const a = T[t * 3] * 3, d = -(N[0] * p[a] + N[1] * p[a + 1] + N[2] * p[a + 2]), v = [N[0], N[1], N[2], d]; for (let e = 0; e < 3; e++) { let k = T[t * 3 + e] * 10; for (let i = 0; i < 4; i++) for (let j = i; j < 4; j++) Q[k++] += v[i] * v[j]; } }
  const cost = (u, v) => { const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2], w = [x, y, z, 1]; let k = u * 10, s = 0; for (let i = 0; i < 4; i++) for (let j = i; j < 4; j++) s += Q[k++] * w[i] * w[j] * (i === j ? 1 : 2); return Math.max(0, s); };
  const mark = new Uint32Array(nv); let mk = 0; const nb = u => { const r = [], L = VT[u]; mk++; for (let i = 0; i < L.length; i++) { const t = L[i]; if (dead[t]) continue; for (let e = 0; e < 3; e++) { const w = T[t * 3 + e]; if (w !== u && mark[w] !== mk) { mark[w] = mk; r.push(w); } } } return r; };
  const H = [], push = h => { H.push(h); let i = H.length - 1; while (i) { const j = (i - 1) >> 1; if (H[j][0] <= H[i][0]) break; [H[i], H[j]] = [H[j], H[i]]; i = j; } }, pop = () => { const r = H[0], l = H.pop(); if (H.length) { H[0] = l; let i = 0; for (;;) { let a = i * 2 + 1; if (a >= H.length) break; if (a + 1 < H.length && H[a + 1][0] < H[a][0]) a++; if (H[i][0] <= H[a][0]) break; [H[i], H[a]] = [H[a], H[i]]; i = a; } } return r; };
  const max = err * err, cand = u => { if (lock[u]) return; let b = null; for (const v of nb(u)) { const d = n[u * 3] * n[v * 3] + n[u * 3 + 1] * n[v * 3 + 1] + n[u * 3 + 2] * n[v * 3 + 2]; if (d < ca) continue; const l = Math.hypot(p[u * 3] - p[v * 3], p[u * 3 + 1] - p[v * 3 + 1], p[u * 3 + 2] - p[v * 3 + 2]); if (l > len) continue; const c = cost(u, v); if (c < max) { const k = c + l * l * 1e-6; if (!b || k < b[0]) { if (ok(u, v)) b = [k, u, v, ver[u]]; } } } if (b) push(b); };
  const len2 = len * len, d2 = (i, j) => (p[i] - p[j]) ** 2 + (p[i + 1] - p[j + 1]) ** 2 + (p[i + 2] - p[j + 2]) ** 2, q3 = [0, 0, 0];
  const ok = (u, v) => {
    nb(u); const m0 = mk; let c = 0; { const L = VT[v]; for (let i = 0; i < L.length; i++) { const t = L[i]; if (dead[t]) continue; for (let e = 0; e < 3; e++) { const w = T[t * 3 + e]; if (w !== v && mark[w] === m0) { c++; mark[w] = 0; } } } } if (c !== 2) return false;
    const L = VT[u]; for (let i = 0; i < L.length; i++) { const t = L[i]; if (dead[t]) continue; const a = T[t * 3], b = T[t * 3 + 1], d = T[t * 3 + 2]; if (a === v || b === v || d === v) continue; q3[0] = a === u ? v : a; q3[1] = b === u ? v : b; q3[2] = d === u ? v : d;
      let M = 0; for (let e = 0; e < 3; e++) { const l = d2(q3[e] * 3, q3[(e + 1) % 3] * 3); if (l > len2) return false; if (l > M) M = l; } nrm(q3[0], q3[1], q3[2]); if (N[3] < M * 0.10) return false; for (let e = 0; e < 3; e++) { const k = q3[e] * 3; if (N[0] * n[k] + N[1] * n[k + 1] + N[2] * n[k + 2] < cf) return false; } }
    return true; };
  for (let u = 0; u < nv; u++) cand(u);
  while (H.length) { const [, u, v, k] = pop(); if (ver[u] !== k || !VT[u].length) continue; if (!ok(u, v)) { ver[u]++; continue; } const around = nb(u);
    for (const t of VT[u]) { if (dead[t]) continue; const o = t * 3; if (T[o] === v || T[o + 1] === v || T[o + 2] === v) { dead[t] = 1; continue; } for (let e = 0; e < 3; e++) if (T[o + e] === u) T[o + e] = v; VT[v].push(t); } VT[u] = []; for (let i = 0; i < 10; i++) Q[v * 10 + i] += Q[u * 10 + i];
    for (const w of around) { ver[w]++; VT[w] = VT[w].filter(t => !dead[t]); } for (const w of around) cand(w); }
  const idx = []; for (let t = 0; t < nt; t++) if (!dead[t]) idx.push(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]); return take({ p, n, n0: m.n0 }, idx);
}
/** box-projected uv in metres / s; vertices are duplicated where the projection axis changes */
export function boxUV(m, s = 1) {
  const p = [], n = [], uv = [], idx = [], map = new Map();
  for (let q = 0; q < m.idx.length; q += 3) {
    let X = 0, Y = 0, Z = 0; for (let e = 0; e < 3; e++) { const a = m.idx[q + e] * 3; X += m.n[a]; Y += m.n[a + 1]; Z += m.n[a + 2]; } X = Math.abs(X); Y = Math.abs(Y); Z = Math.abs(Z); const ax = X > Y && X > Z ? 0 : Y > Z ? 1 : 2;
    for (let e = 0; e < 3; e++) { const i = m.idx[q + e], k = i * 3 + ax; let v = map.get(k); if (v === undefined) { v = p.length / 3; map.set(k, v); const a = i * 3, x = m.p[a], y = m.p[a + 1], z = m.p[a + 2]; p.push(x, y, z); n.push(m.n[a], m.n[a + 1], m.n[a + 2]); uv.push(...(ax === 0 ? [z / s, y / s] : ax === 1 ? [x / s, z / s] : [x / s, y / s])); } idx.push(v); }
  }
  return { p, n, uv, idx };
}
/** three.js geometry -> raw mesh */
export function raw(g, matrix = null) {
  g = g.clone(); if (matrix) g.applyMatrix4(matrix); const n = g.attributes.position.count, idx = g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, i) => i);
  if (matrix && matrix.determinant() < 0) for (let q = 0; q < idx.length; q += 3) { const t = idx[q + 1]; idx[q + 1] = idx[q + 2]; idx[q + 2] = t; }
  return { p: Array.from(g.attributes.position.array), n: Array.from(g.attributes.normal.array), uv: g.attributes.uv ? Array.from(g.attributes.uv.array) : undefined, idx };
}
export const at = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));

/** unit vector -> whole number 1..2^20 (octahedral, 10 bits each); 0 = none */
export function pack(x, y, z) { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let a = x / s, b = y / s; if (z < 0) { const t = a; a = (1 - Math.abs(b)) * (t < 0 ? -1 : 1); b = (1 - Math.abs(t)) * (b < 0 ? -1 : 1); } return 1 + Math.round((a * 0.5 + 0.5) * 1023) + 1024 * Math.min(1022, Math.round((b * 0.5 + 0.5) * 1023)); }
/** collects parts that share one material -> one draw call */
export class Bag {
  p = []; n = []; uv = []; c = []; id = []; idx = [];
  /** m raw mesh or BufferGeometry; o: matrix, color (hex/Color, linear tint), id, uv(x,y,z,i)->[u,v] */
  add(m, o = {}) {
    if (m.isBufferGeometry) m = raw(m, o.matrix); else if (o.matrix) m = xform(m, o.matrix);
    const k = this.p.length / 3, N = m.p.length / 3, fn = typeof o.color === 'function' ? o.color : null, c = fn ? new THREE.Color() : o.color === undefined ? null : new THREE.Color(o.color);
    for (let i = 0; i < m.p.length; i++) { this.p.push(m.p[i]); this.n.push(m.n[i]); } for (let i = 0; i < m.idx.length; i++) this.idx.push(m.idx[i] + k);
    for (let i = 0; i < N; i++) { const q = o.uv ? o.uv(m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2], i, m) : m.uv ? [m.uv[i * 2], m.uv[i * 2 + 1]] : [0, 0]; this.uv.push(q[0], q[1]); if (fn) c.set(fn(m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2], m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2])); if (c) this.c.push(c.r, c.g, c.b); else this.c.push(1, 1, 1); this.id.push(typeof o.id === 'function' ? o.id(m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2], m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2]) : o.id ?? (m.n0 && m.n[i * 3] * m.n0[i * 3] + m.n[i * 3 + 1] * m.n0[i * 3 + 1] + m.n[i * 3 + 2] * m.n0[i * 3 + 2] < 0.998 ? pack(m.n0[i * 3], m.n0[i * 3 + 1], m.n0[i * 3 + 2]) : 0)); }
    return this;
  }
  build({ color = true, id = false, uv = true } = {}) {
    const g = new THREE.BufferGeometry(), F = a => new Float32Array(a); g.setAttribute('position', new THREE.BufferAttribute(F(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(F(this.n), 3));
    if (uv) g.setAttribute('uv', new THREE.BufferAttribute(F(this.uv), 2)); if (color) g.setAttribute('color', new THREE.BufferAttribute(F(this.c), 3)); if (id) g.setAttribute('aId', new THREE.BufferAttribute(F(this.id), 1));
    g.setIndex(new THREE.BufferAttribute(this.p.length / 3 > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1)); g.computeBoundingSphere(); return g;
  }
}
const _v = new THREE.Vector3(), _m3 = new THREE.Matrix3();
export function xform(m, M) {
  const p = new Array(m.p.length), n = new Array(m.n.length); _m3.getNormalMatrix(M);
  for (let i = 0; i < p.length; i += 3) { _v.set(m.p[i], m.p[i + 1], m.p[i + 2]).applyMatrix4(M).toArray(p, i); _v.set(m.n[i], m.n[i + 1], m.n[i + 2]).applyMatrix3(_m3).normalize().toArray(n, i); }
  let idx = m.idx; if (M.determinant() < 0) { idx = idx.slice(); for (let q = 0; q < idx.length; q += 3) { const t = idx[q + 1]; idx[q + 1] = idx[q + 2]; idx[q + 2] = t; } } return { p, n, uv: m.uv, idx };
}
/** rounded box geometry, cheap: 3 segments per edge */
export function rbox(w, h, d, r = 0.004, seg = Math.max(w, h, d) < 0.07 || r < 0.003 ? 1 : 2) {
  r = Math.min(r, w / 2, h / 2, d / 2); const N = seg * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, N, N, N), P = g.attributes.position, Q = g.attributes.normal, hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  for (let i = 0; i < P.count; i++) {
    const s = [P.getX(i), P.getY(i), P.getZ(i)], S = s.map(t => Math.round((t + 0.5) * N)), ang = S.map(t => t <= seg ? -(1 - t / seg) : (t - seg - 1) / seg); // -1..0 | 0..1
    const c = S.map((t, a) => (t <= seg ? -1 : 1) * [hx, hy, hz][a]); let v = new THREE.Vector3(...ang.map(a => Math.tan(a * Math.PI / 4))); v.normalize();
    P.setXYZ(i, c[0] + v.x * r, c[1] + v.y * r, c[2] + v.z * r); Q.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
/** sweep of a closed 2D section along a polyline/curve of THREE.Vector3; up fixes the frame */
export function sweep(pts, sec, { closed = false, up = new THREE.Vector3(0, 1, 0), scale = null, caps = true } = {}) {
  const N = pts.length, S = sec.length, p = [], n = [], uv = [], idx = [], T = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(); let len = 0;
  for (let i = 0; i < N; i++) {
    const a = pts[closed ? (i + N - 1) % N : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % N : Math.min(N - 1, i + 1)]; T.subVectors(b, a).normalize(); X.crossVectors(up, T); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); Y.crossVectors(T, X); if (i) len += pts[i].distanceTo(pts[i - 1]);
    const k = scale ? scale(i / (N - 1)) : 1;
    for (let j = 0; j < S; j++) { const s = sec[j], u = sec[(j + S - 1) % S], w = sec[(j + 1) % S], tx = w[0] - u[0], ty = w[1] - u[1], l = Math.hypot(tx, ty) || 1; p.push(pts[i].x + (X.x * s[0] + Y.x * s[1]) * k, pts[i].y + (X.y * s[0] + Y.y * s[1]) * k, pts[i].z + (X.z * s[0] + Y.z * s[1]) * k); const a1 = ty / l, b1 = -tx / l; n.push(X.x * a1 + Y.x * b1, X.y * a1 + Y.y * b1, X.z * a1 + Y.z * b1); uv.push(len, j / S); }
  }
  const M = closed ? N : N - 1; for (let i = 0; i < M; i++) for (let j = 0; j < S; j++) { const a = i * S + j, b = i * S + (j + 1) % S, c = ((i + 1) % N) * S + j, d = ((i + 1) % N) * S + (j + 1) % S; idx.push(a, b, d, a, d, c); }
  if (caps && !closed) for (const [o, f] of [[0, 1], [(N - 1) * S, 0]]) for (let j = 1; j < S - 1; j++) idx.push(o, o + (f ? j + 1 : j), o + (f ? j : j + 1));
  return { p, n, uv, idx };
}
export const circle = (r, n = 10, ry = r) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 2 * Math.PI) * r, Math.sin(i / n * 2 * Math.PI) * ry]);
