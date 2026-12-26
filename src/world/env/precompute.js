// Number crunching behind the sea and the hills, free of three.js: runs in a worker while the map downloads (see data.js), or in node for tools/bake_shore.mjs.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, smoothstep = (x, a, b) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const F32 = new Float32Array(1), I32 = new Int32Array(F32.buffer), half = v => { F32[0] = v; const x = I32[0], s = x >> 16 & 0x8000, e = (x >> 23 & 255) - 112; return e <= 0 ? s : e > 30 ? s | 0x7bff : s | e << 10 | x >> 13 & 0x3ff; };
function fft(re, im, n, o, s) { // in place, forward sign +, stride s
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const p = o + i * s, q = o + j * s; let t = re[p]; re[p] = re[q]; re[q] = t; t = im[p]; im[p] = im[q]; im[q] = t; } }
  for (let l = 2; l <= n; l <<= 1) { const a = 6.283185307 / l, h = l >> 1; for (let k = 0; k < h; k++) { const c = Math.cos(a * k), d = Math.sin(a * k); for (let i = k; i < n; i += l) { const p = o + i * s, q = p + h * s, x = re[q] * c - im[q] * d, y = re[q] * d + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } } }
}
const fft2 = (re, im, n) => { for (let i = 0; i < n; i++) fft(re, im, n, i * n, 1); for (let i = 0; i < n; i++) fft(re, im, n, i, n); };
/** Animated wave spectrum: N x N slopes in F frames that loop. rg = slope (rms 1), b = height (rms 1), a = |slope|^2; see waves.js */
export function waveData(N, F) {
  let s = 20260922; const R = () => (s = s * 48271 % 2147483647) / 2147483647, gs = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.283185307 * R());
  const NN = N * N, ar = new Float32Array(NN), ai = new Float32Array(NN), KX = new Float32Array(NN), KY = new Float32Array(NN), W = new Float32Array(NN), H = N >> 1;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i, kx = i < H ? i : i - N, ky = j < H ? j : j - N, k = Math.hypot(kx, ky); KX[o] = kx; KY[o] = ky; W[o] = Math.max(1, Math.round(2 * Math.sqrt(k))); const u = gs(), v = gs(); if (k < 2.5 || k > 30) continue;
    const c = kx / k, dir = 0.07 + (c > 0 ? c * c : 0.22 * c * c), taper = Math.min(1, (k - 2.2) / 2) * Math.min(1, (31 - k) / 12), a = Math.sqrt(dir * taper) / (k * k); ar[o] = u * a; ai[o] = v * a;
  }
  const D = new Uint16Array(NN * F * 4),  xr = new Float32Array(NN), xi = new Float32Array(NN), hr = new Float32Array(NN), hi = new Float32Array(NN); let gain = 0, hg = 0;
  for (let f = 0; f < F; f++) {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { // H = h0(k) e^-iwt + conj h0(-k) e^iwt: real field, crests run towards +k
      const o = j * N + i, m = ((N - j) % N) * N + (N - i) % N, t = 6.283185307 * W[o] * f / F, c = Math.cos(t), d = Math.sin(t), re = ar[o] * c + ai[o] * d + ar[m] * c - ai[m] * d, im = ai[o] * c - ar[o] * d + ar[m] * d * 1 - ai[m] * c;
      hr[o] = re; hi[o] = im; const kx = KX[o], ky = KY[o]; xr[o] = -kx * im - ky * re; xi[o] = kx * re - ky * im; } // slope x + i * slope y
    fft2(hr, hi, N); fft2(xr, xi, N);
    if (!f) { let v = 0, w = 0; for (let i = 0; i < NN; i++) { v += xr[i] * xr[i] + xi[i] * xi[i]; w += hr[i] * hr[i]; } gain = Math.sqrt(NN / v); hg = Math.sqrt(NN / w); }
    for (let i = 0, q = f * NN * 4; i < NN; i++, q += 4) { const a = xr[i] * gain, b = xi[i] * gain; D[q] = half(a); D[q + 1] = half(b); D[q + 2] = half(hr[i] * hg); D[q + 3] = half(a * a + b * b); }
  }
  return D;
}
/** distance to the shore (2 m grid, sqrt-coded so the first metre is fine) and how enclosed the water is (0 open sea .. 1 canal). Baked: data/shore.bin */
export function shoreData(city, isWater) {
  const m = city.meta, W = m.nx, H = m.nz, C = m.cell, F = new Float32Array(W * H).fill(1e3), wet = new Uint8Array(W * H);
  for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k++) { wet[k] = isWater(m.x0 + i * C, m.z0 + j * C) ? 1 : 0; if (!wet[k]) F[k] = 0; }
  const a = C, b = C * 1.41421, rl = (k, o, c) => { const v = F[o] + c; if (v < F[k]) F[k] = v; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; if (!wet[k]) continue; if (i) rl(k, k - 1, a); if (j) { rl(k, k - W, a); if (i) rl(k, k - W - 1, b); if (i < W - 1) rl(k, k - W + 1, b); } }
  for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) { const k = j * W + i; if (!wet[k]) continue; if (i < W - 1) rl(k, k + 1, a); if (j < H - 1) { rl(k, k + W, a); if (i < W - 1) rl(k, k + W + 1, b); if (i) rl(k, k + W - 1, b); } }
  // exact distance to the outline for everything within 14 m of it (signed: a little negative on land, so bilinear lookups cross zero on the wall itself)
  const E = new Float32Array(W * H).fill(1e6), R = 14, edge = (p, q) => { const x0 = Math.max(0, Math.floor((Math.min(p[0], q[0]) - R - m.x0) / C)), x1 = Math.min(W - 1, Math.ceil((Math.max(p[0], q[0]) + R - m.x0) / C)), z0 = Math.max(0, Math.floor((Math.min(p[1], q[1]) - R - m.z0) / C)), z1 = Math.min(H - 1, Math.ceil((Math.max(p[1], q[1]) + R - m.z0) / C)), ex = q[0] - p[0], ez = q[1] - p[1], L = ex * ex + ez * ez || 1e-9;
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const wx = m.x0 + i * C - p[0], wz = m.z0 + j * C - p[1], t = Math.min(1, Math.max(0, (wx * ex + wz * ez) / L)), dx = wx - ex * t, dz = wz - ez * t, d = dx * dx + dz * dz, k = j * W + i; if (d < E[k]) E[k] = d; } };
  const border = (p, q) => (Math.abs(p[0] - q[0]) < 0.1 && (Math.abs(p[0] - m.x0) < 0.2 || Math.abs(p[0] - m.x1) < 0.2)) || (Math.abs(p[1] - q[1]) < 0.1 && (Math.abs(p[1] - m.z0) < 0.2 || Math.abs(p[1] - m.z1) < 0.2));
  for (const s of city.sea) for (const r of [s.ring, ...s.holes]) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; if (border(p, q)) continue; const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 24)); for (let k = 0; k < n; k++) edge([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n], [p[0] + (q[0] - p[0]) * (k + 1) / n, p[1] + (q[1] - p[1]) * (k + 1) / n]); }
  // enclosure: 24 rays per 32 m cell, how soon do they meet land?
  const G = 16, w = Math.ceil(W / G) + 1, h = Math.ceil(H / G) + 1, S = new Float32Array(w * h).fill(-1), at = (i, j) => i < 0 || j < 0 || i >= W || j >= H ? 2 : wet[j * W + i];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const ci = Math.min(W - 1, i * G), cj = Math.min(H - 1, j * G); let gi = ci, gj = cj, ok = wet[cj * W + ci]; for (let t = 0; !ok && t < 8; t++) { gi = ci + Math.round(Math.cos(t * 0.785) * 11); gj = cj + Math.round(Math.sin(t * 0.785) * 11); ok = at(gi, gj) === 1; } if (!ok) continue; // cell centre on land: try around it
    let v = 0; for (let a = 0; a < 24; a++) { const c = Math.cos(a * 0.2618), s = Math.sin(a * 0.2618); let t = 3; for (; t < 330; t += 5) { const q = at(Math.round(gi + c * t), Math.round(gj + s * t)); if (q === 0) break; if (q === 2) { t = gi + c * t < 0 && gj < H * 0.42 ? 200 : 330; break; } } v += t >= 330 ? 0 : 1 - Math.max(0, t - 40) / 900; } S[j * w + i] = v / 24; }
  for (let p = 0; p < 3; p++) { const o = S.slice(); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (o[j * w + i] < 0) { let v = 0, n = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const y = j + b, x = i + a; if (x >= 0 && y >= 0 && x < w && y < h && o[y * w + x] >= 0) { v += o[y * w + x]; n++; } } if (n) S[j * w + i] = v / n; } }
  const D = new Uint8Array(W * H * 2); for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k++) { const e = Math.sqrt(E[k]), d = wet[k] ? (e < R - 2 ? e : F[k]) : 0; D[k * 2] = Math.min(255, Math.round(Math.sqrt(Math.min(60, d) / 60) * 255));
    const x = i / G, y = j / G, i0 = x | 0, j0 = y | 0, a = x - i0, b = y - j0, g = (q, r) => Math.max(0, S[Math.min(h - 1, r) * w + Math.min(w - 1, q)]), s = (g(i0, j0) * (1 - a) + g(i0 + 1, j0) * a) * (1 - b) + (g(i0, j0 + 1) * (1 - a) + g(i0 + 1, j0 + 1) * a) * b; const q = Math.min(1, Math.max(0, (s - 0.5) / 0.42)); D[k * 2 + 1] = q * q * (3 - 2 * q) * 255; }
  return D;
}
export const KX = 78396.42, KZ = 111139.35, P = (la, lo) => [(lo - 14.4425) * KX, -(la - 45.3275) * KZ];
export const RN = 768, RS = 78, RX = -29900, RZ = -21000;
export const hsh = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b); return (hsh(i, j) * (1 - s) + hsh(i + 1, j) * s) * (1 - t) + (hsh(i, j + 1) * (1 - s) + hsh(i + 1, j + 1) * s) * t; };
// settlements: lat, lon, radius (m), how dense
export const TOWNS = [[45.335, 14.405, 2600, 1], [45.349, 14.385, 2300, 0.9], [45.352, 14.43, 1900, 0.8], [45.318, 14.475, 1900, 1], [45.325, 14.462, 1500, 0.9], [45.3728, 14.349, 1100, 0.8], [45.363, 14.323, 1500, 0.75], [45.378, 14.387, 1900, 0.5], [45.352, 14.306, 900, 0.9], [45.336, 14.306, 1200, 1], [45.318, 14.292, 900, 0.8], [45.291, 14.276, 1000, 0.9], [45.268, 14.272, 700, 0.6], [45.226, 14.248, 700, 0.6], [45.19, 14.235, 700, 0.5], [45.33, 14.266, 700, 0.45], [45.303, 14.503, 1500, 0.6], [45.36, 14.487, 1500, 0.55], [45.345, 14.50, 1300, 0.6],
  [45.309, 14.534, 900, 0.6], [45.274, 14.568, 900, 0.7], [45.213, 14.553, 800, 0.8], [45.168, 14.545, 800, 0.7], [45.125, 14.53, 1100, 0.7], [45.08, 14.675, 1200, 0.5], [45.16, 14.355, 500, 0.3], [45.04, 14.37, 350, 0.3], [44.96, 14.41, 900, 0.5], [45.175, 14.69, 1200, 0.7]].map(t => [...P(t[0], t[1]), t[2], t[3]]);
export const town = (x, z) => { let v = 0; for (const t of TOWNS) { const dx = x - t[0], dz = z - t[1], q = (dx * dx + dz * dz) / (t[2] * t[2]); if (q < 5) v = Math.max(v, t[3] * Math.exp(-q * 0.9)); } return v; };
/** per 78 m cell: slope x, slope z, valley (0.5 = even, dark below), settlement density */
export function reliefData(RELIEF) {
  const n = RN * RN, D = new Uint8Array(n * 4), B = new Float32Array(n), T = new Float32Array(n), R = 7; {
    for (let j = 0; j < RN; j++) { let s = 0; const g = i => RELIEF[j * RN + clamp(i, 0, RN - 1)]; for (let i = -R; i <= R; i++) s += g(i); for (let i = 0; i < RN; i++) { T[j * RN + i] = s; s += g(i + R + 1) - g(i - R); } }
    for (let i = 0; i < RN; i++) { let s = 0; const g = j => T[clamp(j, 0, RN - 1) * RN + i]; for (let j = -R; j <= R; j++) s += g(j); for (let j = 0; j < RN; j++) { B[j * RN + i] = s / (2 * R + 1) ** 2; s += g(j + R + 1) - g(j - R); } }
    T.fill(0); for (const [tx, tz, r, k] of TOWNS) { const q = r * 2.236, i0 = Math.max(0, Math.ceil((tx - q - RX) / RS)), i1 = Math.min(RN - 1, Math.floor((tx + q - RX) / RS)), j0 = Math.max(0, Math.ceil((tz - q - RZ) / RS)), j1 = Math.min(RN - 1, Math.floor((tz + q - RZ) / RS)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = RX + i * RS - tx, dz = RZ + j * RS - tz, e = (dx * dx + dz * dz) / (r * r); if (e < 5) T[j * RN + i] = Math.max(T[j * RN + i], k * Math.exp(-e * 0.9)); } }
    for (let j = 0; j < RN; j++) for (let i = 0; i < RN; i++) { const o = j * RN + i, h = RELIEF[o], sx = (RELIEF[j * RN + Math.min(RN - 1, i + 1)] - RELIEF[j * RN + Math.max(0, i - 1)]) / (4 * RS), sz = (RELIEF[Math.min(RN - 1, j + 1) * RN + i] - RELIEF[Math.max(0, j - 1) * RN + i]) / (4 * RS), x = RX + i * RS, z = RZ + j * RS;
      let t = h > 0 ? T[o] : 0; if (t > 0) { const st = Math.hypot(sx, sz); t *= (1 - smoothstep(st, 0.22, 0.5)) * (0.45 + 0.9 * vn(x / 620, z / 620)); }
      D[o * 4] = clamp(sx / 1.8 + 0.5, 0, 1) * 255; D[o * 4 + 1] = clamp(sz / 1.8 + 0.5, 0, 1) * 255; D[o * 4 + 2] = clamp(0.5 + (h - B[o]) / 2 / 150, 0, 1) * 255; D[o * 4 + 3] = clamp(t, 0, 1) * 255; } }
  return D;
}
const VW = 300, VH = 213, VS = 20, VX = -3060, VZ = -1860;
export const lin = (A, w, h, u, v) => { u = clamp(u, 0, w - 1.001); v = clamp(v, 0, h - 1.001); const i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * w + i; return (A[o] * (1 - a) + A[o + 1] * a) * (1 - b) + (A[o + w] * (1 - a) + A[o + w + 1] * a) * b; };
/** heights(vista, relief)(x, z): ground height anywhere outside the map; below 0 = sea */
export const heights = (VISTA, RELIEF) => (x, z) => {
  if (!RELIEF) return -5; const u = (x - VX) / VS, v = (z - VZ) / VS, e = Math.min(u, v, VW - 1 - u, VH - 1 - v) * VS, far = e < 400 ? lin(RELIEF, RN, RN, (x - RX) / RS, (z - RZ) / RS) / 2 : 0; if (e <= 0) return far;
  let n = lin(VISTA, VW, VH, u, v) / 10; if (n < 0.7) n = (n - 0.7) * 6; return e < 400 ? far + (n - far) * e / 400 : n;
};
/** polar rings around the map, outermost first in the index so they paint back to front without a depth buffer */
export function panorama(lvl, outerHeight) {
  const NAZ = [350, 380, 640, 720][lvl], q = [1.095, 1.08, 1.05, 1.045][lvl], R = []; for (let r = 1500; r < 41000; r *= q) R.push(r); const pos = new Float32Array(NAZ * R.length * 3), idx = new Uint32Array(NAZ * R.length * 6); let n = 0;
  R.forEach((r, j) => { for (let i = 0; i < NAZ; i++) { const a = i / NAZ * 6.2831853, x = Math.sin(a) * r, z = -Math.cos(a) * r, o = (j * NAZ + i) * 3; pos[o] = x; pos[o + 1] = x > -1370 && x < 1370 && z > -832 && z < 776 ? -5 : outerHeight(x, z); pos[o + 2] = z; } });
  for (let j = R.length - 2; j >= 0; j--) for (let i = 0; i < NAZ; i++) { const a = j * NAZ + i, b = j * NAZ + (i + 1) % NAZ, c = a + NAZ, d = b + NAZ; if (Math.max(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1]) > 0) { idx[n++] = a; idx[n++] = b; idx[n++] = c; idx[n++] = b; idx[n++] = d; idx[n++] = c; } }
  return { pos, idx: idx.slice(0, n) };
}
/** all of it for one quality level (0 low .. 3 ultra) */
export function precompute({ relief, vista, level }) { const H = heights(vista, relief); return { level, waves: level ? waveData(128, 64) : waveData(64, 32), slopes: reliefData(relief), rings: panorama(level, H), relief, vista }; }
