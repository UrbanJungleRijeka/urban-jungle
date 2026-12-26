// Tileable noise and wave textures, generated once at load.
import * as THREE from 'three';
const N = 256;
function rng(s) { return () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; let t = s ^ (s >>> 13); t = Math.imul(t, 3266489917); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; }; }
function gradField(cells, r) { const g = new Float32Array(cells * cells * 2); for (let i = 0; i < cells * cells; i++) { const a = r() * 6.2831853; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); } return g; }
function addPerlin(out, cells, amp, r) {
  const g = gradField(cells, r), k = cells / N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x * k, v = y * k, i = u | 0, j = v | 0, a = u - i, b = v - j, i1 = (i + 1) % cells, j1 = (j + 1) % cells;
    const s = a * a * a * (a * (a * 6 - 15) + 10), t = b * b * b * (b * (b * 6 - 15) + 10), p = (p0, q0, dx, dy) => { const n = (q0 * cells + p0) * 2; return g[n] * dx + g[n + 1] * dy; };
    const l = p(i, j, a, b), m = p(i1, j, a - 1, b), n = p(i, j1, a, b - 1), o = p(i1, j1, a - 1, b - 1);
    out[y * N + x] += amp * ((l + (m - l) * s) * (1 - t) + (n + (o - n) * s) * t);
  }
}
function addWorley(out, cells, amp, r) {
  const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells); for (let i = 0; i < px.length; i++) { px[i] = r(); py[i] = r(); }
  const k = cells / N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x * k, v = y * k, i = u | 0, j = v | 0; let d = 9;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const n = ((j + b + cells) % cells) * cells + (i + a + cells) % cells, dx = i + a + px[n] - u, dy = j + b + py[n] - v; d = Math.min(d, dx * dx + dy * dy); }
    out[y * N + x] += amp * (1 - Math.min(1, Math.sqrt(d)));
  }
}
function norm(a) { let lo = 1e9, hi = -1e9; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; } for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) / (hi - lo); return a; }
/** r = soft large fbm, g = billows, b = fine detail, a = second fbm. t: the texture, at once; fill: a generator that computes its content */
export function noiseTexture() {
  const d = new Uint8Array(N * N * 4), t = finish(new THREE.DataTexture(d, N, N));
  const fill = function* () {
    const r = rng(7919), c = [0, 0, 0, 0].map(() => new Float32Array(N * N)), P = addPerlin, V = addWorley; // the order matters: all draw from the same row of random numbers
    for (const [f, k, cells, amp] of [[P, 0, 4, 1], [P, 0, 8, 0.5], [P, 0, 16, 0.25], [P, 0, 32, 0.12], [V, 1, 7, 1], [V, 1, 15, 0.5], [V, 1, 31, 0.25], [P, 2, 16, 1], [P, 2, 32, 0.6], [P, 2, 64, 0.35], [P, 3, 5, 1], [P, 3, 11, 0.5], [P, 3, 23, 0.3], [P, 3, 47, 0.15]]) { f(c[k], cells, amp, r); yield; }
    c.forEach(norm); yield; for (let i = 0; i < N * N; i++) for (let k = 0; k < 4; k++) d[i * 4 + k] = c[k][i] * 255; t.needsUpdate = true;
  };
  return { t, fill };
}
/** rg = slope (0.5 = flat), b = height, a = slope variance (survives in the mip levels, so distant water gets rougher instead of flatter) */
export function waveTexture() {
  const r = rng(4242), sx = new Float32Array(N * N), sy = new Float32Array(N * N), h = new Float32Array(N * N), T = new Float32Array(N), Cs = new Float32Array(N);
  for (let i = 0; i < N; i++) { T[i] = Math.sin(i / N * 6.2831853); Cs[i] = Math.cos(i / N * 6.2831853); }
  for (let w = 0; w < 46; w++) {
    const f = 2 + Math.pow(r(), 1.7) * 24, a = (r() - 0.5) * 3.6, kx = Math.round(f * Math.cos(a)), ky = Math.round(f * Math.sin(a)), k = Math.hypot(kx, ky); if (!k) continue;
    const ph = (r() * N) | 0, amp = Math.pow(k, -1.35);
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const p = (kx * x + ky * y + ph) & 255, c = Cs[p] * amp; h[i] += T[p] * amp; sx[i] += c * kx; sy[i] += c * ky; }
  }
  let m = 0; for (let i = 0; i < N * N; i++) m += sx[i] * sx[i] + sy[i] * sy[i]; m = 0.32 / Math.sqrt(m / (N * N)); norm(h);
  const d = new Uint8Array(N * N * 4), q = v => Math.max(0, Math.min(255, v * 255));
  for (let i = 0; i < N * N; i++) { const a = sx[i] * m, b = sy[i] * m; d[i * 4] = q(a * 0.5 + 0.5); d[i * 4 + 1] = q(b * 0.5 + 0.5); d[i * 4 + 2] = q(h[i]); d[i * 4 + 3] = q(a * a + b * b); }
  const t = finish(new THREE.DataTexture(d, N, N)); t.anisotropy = 4; return t;
}
function finish(t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }
