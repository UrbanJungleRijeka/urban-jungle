// Geometry accumulators: one growing vertex/index buffer per (material key, 96 m tile). Everything static ends up here.
import * as THREE from 'three';
export const TILE = 96;
const grow = (a, n) => { if (n <= a.length) return a; const b = new a.constructor(Math.max(n, a.length * 2)); b.set(a); return b; };

export class Soup {
  constructor() { this.n = 0; this.m = 0; this.P = new Float32Array(768); this.N = new Int16Array(1024); this.U = new Float32Array(512); this.C = new Uint8Array(1024); this.I = new Uint32Array(1536); }
  vert(x, y, z, nx, ny, nz, u, v, r = 1, g = r, b = r, a = 1) {
    const n = this.n++, p = n * 3, q = n * 4;
    if (p + 3 > this.P.length) { this.P = grow(this.P, p + 3); this.N = grow(this.N, q + 4); this.U = grow(this.U, n * 2 + 2); this.C = grow(this.C, q + 4); }
    this.P[p] = x; this.P[p + 1] = y; this.P[p + 2] = z; this.N[q] = nx * 32767; this.N[q + 1] = ny * 32767; this.N[q + 2] = nz * 32767;
    this.U[n * 2] = u; this.U[n * 2 + 1] = v; this.C[q] = Math.min(255, r * 255); this.C[q + 1] = Math.min(255, g * 255); this.C[q + 2] = Math.min(255, b * 255); this.C[q + 3] = a * 255;
    return n;
  }
  tri(a, b, c) { const m = this.m; if (m + 3 > this.I.length) this.I = grow(this.I, m + 3); this.I[m] = a; this.I[m + 1] = b; this.I[m + 2] = c; this.m = m + 3; }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  /** Flat quad from 4 corners, counter-clockwise seen from outside. uv in metres: u along ab, v along ad (or pass uv0 = [u,v]). */
  face(a, b, c, d, col = [1, 1, 1], uv = 1, u0 = 0, v0 = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz);
    if (l < 1e-7) { const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2]; nx = uy * wz - uz * wy; ny = uz * wx - ux * wz; nz = ux * wy - uy * wx; const k = Math.hypot(nx, ny, nz) || 1; nx /= k; ny /= k; nz /= k; } else { nx /= l; ny /= l; nz /= l; }
    const lu = Math.hypot(ux, uy, uz) * uv, lv = Math.hypot(vx, vy, vz) * uv, al = col[3] ?? 1;
    const A = this.vert(...a, nx, ny, nz, u0, v0, ...col.slice(0, 3), al), B = this.vert(...b, nx, ny, nz, u0 + lu, v0, ...col.slice(0, 3), al);
    const C = this.vert(...c, nx, ny, nz, u0 + lu, v0 + lv, ...col.slice(0, 3), al), D = this.vert(...d, nx, ny, nz, u0, v0 + lv, ...col.slice(0, 3), al);
    this.quad(A, B, C, D);
  }
  /** Beam between two points with a rectangular section: half width w (horizontal), from height -h to 0 (or centred). No end caps unless caps. */
  beam(p, q, w, h, col, caps = false, uv = 1, u0 = 0) {
    const dx = q[0] - p[0], dz = q[2] - p[2], L = Math.hypot(dx, dz) || 1e-6, nx = -dz / L * w, nz = dx / L * w;
    const a = [p[0] + nx, p[1], p[2] + nz], b = [q[0] + nx, q[1], q[2] + nz], c = [q[0] - nx, q[1], q[2] - nz], d = [p[0] - nx, p[1], p[2] - nz], lo = v => [v[0], v[1] - h, v[2]];
    this.face(a, b, c, d, col, uv, u0); this.face(lo(a), lo(b), b, a, col, uv, u0); this.face(lo(c), lo(d), d, c, col, uv, u0); this.face(lo(d), lo(c), lo(b), lo(a), col, uv, u0);
    if (caps) { this.face(lo(d), lo(a), a, d, col, uv); this.face(lo(b), lo(c), c, b, col, uv); }
  }
  /** Upright box, centre (x,z), base y, half sizes along direction (dx,dz) and across. */
  box(x, y, z, hl, h, hw, dx, dz, col, uv = 1, bottom = false) {
    const ax = dx * hl, az = dz * hl, bx = -dz * hw, bz = dx * hw, P = (s, t, k) => [x + ax * s + bx * t, y + k, z + az * s + bz * t];
    this.face(P(-1, 1, h), P(1, 1, h), P(1, -1, h), P(-1, -1, h), col, uv); this.face(P(-1, 1, 0), P(1, 1, 0), P(1, 1, h), P(-1, 1, h), col, uv); this.face(P(1, -1, 0), P(-1, -1, 0), P(-1, -1, h), P(1, -1, h), col, uv);
    this.face(P(1, 1, 0), P(1, -1, 0), P(1, -1, h), P(1, 1, h), col, uv); this.face(P(-1, -1, 0), P(-1, 1, 0), P(-1, 1, h), P(-1, -1, h), col, uv);
    if (bottom) this.face(P(-1, -1, 0), P(1, -1, 0), P(1, 1, 0), P(-1, 1, 0), col, uv);
  }
arrays() { const n = this.n, P = this.P.slice(0, n * 3), min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9]; for (let i = 0; i < n * 3; i++) { const k = i % 3; if (P[i] < min[k]) min[k] = P[i]; if (P[i] > max[k]) max[k] = P[i]; } return { P, N: this.N.slice(0, n * 4), U: this.U.slice(0, n * 2), C: this.C.slice(0, n * 4), I: n < 65536 ? new Uint16Array(this.I.subarray(0, this.m)) : this.I.slice(0, this.m), min, max }; }
}
export function geometry({ P, N, U, C, I, min, max }) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere()); return g;
}
export class SoupSet {
  constructor(meta) { this.x0 = meta.x0; this.z0 = meta.z0; this.map = new Map(); }
  at(key, x, z) {
    const k = `${key}|${Math.floor((x - this.x0) / TILE)}|${Math.floor((z - this.z0) / TILE)}`; let s = this.map.get(k);
    if (!s) this.map.set(k, s = new Soup()); return s;
  }
  get(key, i, j) { const k = `${key}|${i}|${j}`; let s = this.map.get(k); if (!s) this.map.set(k, s = new Soup()); return s; }
/** hands every soup to make(name, arrays) and forgets it */
  flush(make) { for (const [k, s] of this.map) if (s.m) make(k, s.arrays()); this.map.clear(); }
}

/** Small deterministic random source. */
export const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export { hash2 } from './hash.js'; import { hash2 } from './hash.js';
export { noise } from './noise.js';

/** Resample [[x,y,z]..] so no step exceeds max; keeps the original vertices. Adds s (metres along) as element 3. */
export function resample(pts, max) {
  const out = []; let s = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k], b = pts[k + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.ceil(L / max - 1e-6)); if (L < 0.02) continue;
    for (let i = 0; i < n; i++) { const t = i / n; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, s + L * t]); }
    s += L;
  }
  const e = pts[pts.length - 1]; out.push([e[0], e[1], e[2], s]); return out;
}
/** Right-hand unit vectors (positive lateral = right of travel) at every point, mitred. */
export function rights(P, first = null, last = null) {
  const seg = []; for (let k = 0; k < P.length - 1; k++) { const dx = P[k + 1][0] - P[k][0], dz = P[k + 1][2] - P[k][2], L = Math.hypot(dx, dz) || 1e-6; seg.push([-dz / L, dx / L]); }
  return P.map((_, k) => {
    const a = seg[k - 1] ?? first ?? seg[k], b = seg[k] ?? last ?? seg[k - 1]; let x = a[0] + b[0], z = a[1] + b[1]; const l = Math.hypot(x, z); if (l < 0.2) return b;
    x /= l; z /= l; const c = Math.max(0.6, x * b[0] + z * b[1]); return [x / c, z / c];
  });
}
