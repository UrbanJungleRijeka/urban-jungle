// City bus of the parked vehicle set (bake only), 12 m, low floor, no real maker or operator. Front looks along -z, doors on the right (+x).
// Everything on the skin is a patch that follows the outline: u = way along the outline from the middle of the front, positive to the right; y = height.
// Three levels built directly, without a simplifier: near (under 6,000 triangles), middle, far (under 400). The dim at the end feeds the colliders: do not change it.
import * as THREE from 'three';
import { raw, at, xform, rbox, sweep, circle } from '../../../vehicle/model/sdf.js';

const W = 2.55, H = 3.05, L = 12, HW = W / 2, RF = 0.30, RR = 0.16, AX = [-3.35, 2.6], WR = 0.48, ARCH = 0.59, Y0 = 0.30, BELT = 1.34, TOP = 2.66;
const TINT = 'tint', WHITE = 0xe6e4dd, FRAME = 0x0b0c0e, GLASS = 0x10161a, SEAT = 0x030405, RUBBER = 0x141517, GREY = 0x1c1d20;
const A = HW - RF, QF = RF * Math.PI / 2, QR = RR * Math.PI / 2, SIDE = L - RF - RR, UM = A + QF + SIDE + QR + (HW - RR);
const uS = z => A + QF + z + L / 2 - RF, uR = x => UM - x;
/** point and normal of the outline at u, seen from above */
function outline(u) {
  const s = u < 0 ? -1 : 1; let v = Math.abs(u), x, z, nx, nz;
  if (v <= A) { x = v; z = -L / 2; nx = 0; nz = -1; }
  else if ((v -= A) <= QF) { const a = v / RF; x = A + Math.sin(a) * RF; z = -L / 2 + RF - Math.cos(a) * RF; nx = Math.sin(a); nz = -Math.cos(a); }
  else if ((v -= QF) <= SIDE) { x = HW; z = -L / 2 + RF + v; nx = 1; nz = 0; }
  else if ((v -= SIDE) <= QR) { const a = v / RR; x = HW - RR + Math.cos(a) * RR; z = L / 2 - RR + Math.sin(a) * RR; nx = Math.cos(a); nz = Math.sin(a); }
  else { x = HW - RR - (v - QR); z = L / 2; nx = 0; nz = 1; }
  return [x * s, z, nx * s, nz];
}
const BREAKS = n => { const o = [A, A + QF, A + QF + SIDE, A + QF + SIDE + QR], m = Math.max(2, n >> 1); if (n > 1) o.push(0.5); for (let i = 1; i < n; i++) o.push(A + QF * i / n); if (n > 1) for (let i = 1; i < m; i++) o.push(A + QF + SIDE + QR * i / m); return o.sort((a, b) => a - b); };

class Soup {
  constructor(n) { this.p = []; this.n = []; this.c = []; this.a = []; this.u = []; this.i = []; this.br = BREAKS(n); }
  v(p, n, c, r, me, cc, f, uv) { const z = p[2], k = Math.min(1, Math.max(0, (-z - L / 2 + 0.7) / 0.7)); this.p.push(p[0], p[1], z + k * (0.045 * (p[0] / HW) ** 2 + 0.05 * Math.max(0, p[1] - 1.15))); /* bowed front, windscreen leans back */ this.n.push(...n); this.c.push(c.r, c.g, c.b); this.a.push(r, me, cc, f); this.u.push(...uv); return this.p.length / 3 - 1; }
  tri(a, b, c) { const P = q => new THREE.Vector3(...this.p.slice(q * 3, q * 3 + 3)), o = P(a), g = P(b).sub(o).cross(P(c).sub(o)), N = k => this.n[a * 3 + k] + this.n[b * 3 + k] + this.n[c * 3 + k]; if (g.lengthSq() < 1e-14) return; if (g.x * N(0) + g.y * N(1) + g.z * N(2) >= 0) this.i.push(a, b, c); else this.i.push(a, c, b); }
  add(m, c, r = 0.6, me = 0, cc = 0, f = 0, uv = null) { if (m.isBufferGeometry) m = raw(m); const C = new THREE.Color(c), k = m.p.length / 3, id = []; for (let q = 0; q < k; q++) id.push(this.v(m.p.slice(q * 3, q * 3 + 3), m.n.slice(q * 3, q * 3 + 3), C, r, me, cc, f, uv ? uv(q, m) : [0, 0])); for (const q of m.idx) this.i.push(id[q]); }
  box(w, h, d, x, y, z, c, r = 0.5, cc = 0, rr = 0.02) { this.add(xform(raw(rr ? rbox(w, h, d, rr, 1) : new THREE.BoxGeometry(w, h, d)), at(x, y, z)), c, r, 0, cc); }
  look(c, r, cc, f) { return c === TINT ? [new THREE.Color(0xffffff), Math.max(r, 0.5), 0, Math.min(cc, 0.35), 1, [1, 0]] /* plain bus paint: a full clear coat under a blue sky made orange pink */ : [new THREE.Color(c), r, 0, cc, f, [0, 0]]; }
  us(u0, u1) { const o = [u0]; for (const s of [-1, 1]) for (const b of this.br) if (s * b > u0 + 1e-4 && s * b < u1 - 1e-4) o.push(s * b); if (u0 < -0.4 && u1 > 0.4) o.push(0); o.push(u1); return o.sort((a, b) => a - b); }
  strip(rows, last = null) { for (const r of rows) { if (last) { this.tri(last[0], r[0], r[1]); this.tri(last[0], r[1], last[1]); } last = r; } }
  /** patch on the skin, off metres above it; lo / hi may be functions of u */
  patch(u0, u1, lo, hi, off, c, { r = 0.35, cc = 1, f = 0, uv = null, us = null } = {}) { const K = this.look(c, r, cc, f), g = (h, u) => typeof h === 'function' ? h(u) : h; this.strip((us ?? this.us(u0, u1)).map(u => { const [x, z, nx, nz] = outline(u), P = y => this.v([x + nx * off, y, z + nz * off], [nx, 0, nz], K[0], K[1], K[2], K[3], K[4], uv ? uv(u, y) : K[5]); return [P(g(lo, u)), P(g(hi, u))]; })); }
  /** straight bar on the skin between two points (u, y) */
  bar(u0, y0, u1, y1, w, off, c, o = {}) { const K = this.look(c, o.r ?? 0.7, o.cc ?? 0, 0), dx = u1 - u0, dy = y1 - y0, l = Math.hypot(dx, dy), px = -dy / l * w / 2, py = dx / l * w / 2, n = Math.abs(dx) > 0.3 && Math.max(Math.abs(u0), Math.abs(u1)) < 1.6 ? 4 : 1, R = []; for (let i = 0; i <= n; i++) { const t = i / n, q = s => { const [x, z, nx, nz] = outline(u0 + dx * t + px * s); return this.v([x + nx * off, y0 + dy * t + py * s, z + nz * off], [nx, 0, nz], ...K); }; R.push([q(-1), q(1)]); } this.strip(R); }
  /** ring of the shell between two rows [height, inset, upward part of the normal] all the way round */
  hoop(a, b, c, o = {}) { const K = this.look(c, o.r ?? 0.35, o.cc ?? 1, 0); this.strip(this.us(-UM, UM).map(u => { const [x, z, nx, nz] = outline(u), P = ([y, i, ny = 0]) => { const h = Math.sqrt(1 - ny * ny); return this.v([x - nx * i, y, z - nz * i], [nx * h, ny, nz * h], ...K); }; return [P(a), P(b)]; })); }
  lid(y, inset, c, up = 1, o = {}) { const K = this.look(c, o.r ?? 0.5, o.cc ?? 0, 0), m = this.v([0, y, 0], [0, up, 0], ...K); let last = -1; for (const u of this.us(-UM, UM)) { const [x, z, nx, nz] = outline(u), q = this.v([x - nx * inset, y, z - nz * inset], [0, up, 0], ...K); if (last >= 0) this.tri(m, last, q); last = q; } }
}

/** steel wheel of a bus: tyre, dished rim with holes, hub */
function wheel(S, x, z, d) {
  const sg = Math.sign(x), h = 0.14, R = WR, r = 0.305, seg = [10, 20, 28][d], G = new THREE.Matrix4().compose(new THREE.Vector3(x, R, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, sg > 0 ? -Math.PI / 2 : Math.PI / 2)), new THREE.Vector3(1, 1, 1));
  const T = (pts, c, ro, me = 0) => S.add(raw(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), seg), G), c, ro, me), disc = (rad, n, y, dist, a, tilt = 0) => raw(new THREE.CircleGeometry(rad, n), G.clone().multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeTranslation(0, y, dist)).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2 + tilt)));
  if (!d) { S.add(disc(R, seg, h, 0, 0), 0x17181a, 0.85); S.add(disc(r, 8, h + 0.014, 0, 0), 0x77797b, 0.5, 0.2); return; }
  T(d > 1 ? [[r, -h], [R, -h * 0.85], [R, h * 0.72], [R - 0.022, h * 0.97], [r + 0.012, h]] : [[R, -h], [R, h * 0.75], [R - 0.03, h], [r, h]], 0x17181a, 0.86);
  T(d > 1 ? [[r + 0.012, h], [r - 0.012, h - 0.005], [r - 0.045, h - 0.085], [0.16, h - 0.055], [0.145, h - 0.015], [0.07, h - 0.01], [0.055, h + 0.02], [0, h + 0.02]] : [[r, h], [r - 0.045, h - 0.07], [0.14, h - 0.03], [0, h]], 0x96999b, 0.42, 0.35);
  if (d > 1) for (let k = 0; k < 8; k++) S.add(disc(0.03, 7, h - 0.060, 0.21, k / 8 * 6.2832, 0.28), 0x050505, 0.9);
}

function build(d) {
  const S = new Soup([1, 3, 6][d]), k = [0.012, 0.006, 0.003][d]; // height of one layer above the skin: far away the layers need more distance
  // skirt all round with round arches cut into it
  { const arch = u => { const [, z, nx] = outline(u); let y = Y0; if (Math.abs(nx) > 0.99) for (const a of AX) { const q = Math.abs(z - a); if (q < ARCH) y = Math.max(y, WR + Math.sqrt(ARCH * ARCH - q * q)); } return y; }, n = [4, 8, 14][d], U = S.us(-UM, UM); for (const a of AX) for (const s of [-1, 1]) { for (let i = 0; i <= n; i++) U.push(s * uS(a - ARCH * Math.cos(i / n * Math.PI) * 0.9999)); for (const e of [-1, 1]) U.push(s * uS(a + e * (ARCH + 0.001))); } U.sort((a, b) => a - b); S.patch(-UM, UM, arch, BELT, 0, TINT, { us: U }); }
  S.hoop([BELT, 0], [TOP, 0], FRAME, { r: 0.22 });
  S.hoop([TOP, 0], [2.84, 0], TINT); const RO = d > 1 ? [[2.84, 0, 0.05], [2.93, 0.022, 0.42], [2.99, 0.07, 0.75], [3.02, 0.16, 0.97]] : d ? [[2.84, 0, 0.1], [2.96, 0.04, 0.6], [3.02, 0.16, 0.95]] : [[2.84, 0, 0.3], [3.02, 0.13, 0.9]]; for (let i = 1; i < RO.length; i++) S.hoop(RO[i - 1], RO[i], WHITE, { r: 0.4 }); S.lid(3.02, RO.at(-1)[1], WHITE, 1, { r: 0.55 });
  // underbody, wheel wells, wheels
  S.box(W - 0.66, 0.92, L - 0.5, 0, 0.78, 0, 0x08080a, 0.95, 0, 0); if (d) S.lid(Y0 + 0.03, 0.03, 0x08080a, -1);
  for (const z of AX) for (const s of [-1, 1]) { const ring = (n, P, c, r) => { const C = new THREE.Color(c); S.strip(Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI; return P(Math.cos(a), Math.sin(a), (p, q) => S.v(p, q, C, r, 0, 0, 0, [0, 0])); })); };
    if (d) ring(d > 1 ? 14 : 8, (c, q, v) => [HW - 0.002, HW - 0.36].map(x => v([s * x, WR + q * ARCH, z + c * ARCH], [0, -q, -c])), 0x0a0a0b, 0.95); if (d > 1) ring(14, (c, q, v) => [[ARCH - 0.004, 0.012], [ARCH + 0.045, 0.004]].map(([r, o]) => v([s * (HW + o), WR + q * r, z + c * r], [s, 0, 0])), RUBBER, 0.7);
    wheel(S, s * (HW - 0.165), z, d); }
  // side windows: panes with frames, a sliding vent on top, seats behind
  const doors = d ? [-4.92, -0.35, 3.92] : [], DW = 0.61, pane = (s, z0, z1, seats = true) => { const a = s > 0 ? uS(z0) : -uS(z1), b = s > 0 ? uS(z1) : -uS(z0); S.patch(a, b, BELT + 0.07, TOP - 0.06, k, GLASS, { r: 0.05 }); if (d < 2) return; if (z1 - z0 > 0.9) S.bar(a, 2.28, b, 2.28, 0.022, k * 2, 0x1d1f22); if (seats) for (let z = z0 + 0.2; z < z1 - 0.3; z += 0.78) { const u = s > 0 ? uS(z) : -uS(z + 0.34); S.patch(u, u + 0.34, BELT + 0.07, 1.80, k * 1.7, SEAT, { r: 0.05 }); S.patch(u + 0.07, u + 0.27, 1.80, 1.95, k * 1.7, SEAT, { r: 0.05 }); } };
  if (d) { for (const [z0, z1] of [[-5.42, -4.42], [-4.34, -3.02], [-2.94, -1.62], [-1.54, -0.22], [-0.14, 1.18], [1.26, 2.58], [2.66, 3.98], [4.06, 5.38]]) pane(-1, z0, z1, z0 > -5); for (const [z0, z1] of [[-4.20, -3.14], [-3.06, -2.0], [-1.92, -1.06], [0.36, 1.30], [1.38, 2.32], [2.40, 3.20], [4.62, 5.40]]) pane(1, z0, z1); } else { pane(-1, -5.3, 5.4); pane(1, -5.3, 5.4); }
  // doors: two glazed leaves each
  for (const z of doors) { S.patch(uS(z - DW - 0.04), uS(z + DW + 0.04), 0.36, 2.52, k * 1.4, RUBBER, { r: 0.6, cc: 0 }); for (const e of [-1, 1]) { const z0 = z + (e < 0 ? -DW : 0.015), z1 = z + (e < 0 ? -0.015 : DW); S.patch(uS(z0), uS(z1), 0.40, 2.48, k * 2.4, 0x2b2d30, { r: 0.4, cc: 0.3 }); S.patch(uS(z0 + 0.035), uS(z1 - 0.035), 0.46, 2.44, k * 3.4, GLASS, { r: 0.05 }); if (d > 1) S.bar(uS(z + e * 0.13), 0.95, uS(z + e * 0.13), 1.75, 0.028, k * 5, 0xc2a020, { r: 0.4 }); } }
  // front: black mask with the windscreen in two halves, wipers, display
  S.patch(-1.36, 1.36, 1.10, 2.74, k, FRAME, { r: 0.3 }); if (d) { S.patch(-1.27, -0.012, 1.20, 2.36, k * 2, GLASS, { r: 0.05 }); S.patch(0.012, 1.27, 1.20, 2.36, k * 2, GLASS, { r: 0.05 }); } else S.patch(-1.27, 1.27, 1.20, 2.36, k * 2, GLASS, { r: 0.05 });
  if (d > 1) { S.patch(-1.2, 1.2, 1.20, 1.36, k * 2.6, SEAT, { r: 0.05 }); S.patch(-0.86, -0.40, 1.36, 1.92, k * 2.6, SEAT, { r: 0.05 }); S.patch(-0.76, -0.50, 1.92, 2.10, k * 2.6, SEAT, { r: 0.05 }); // dashboard and seat of the driver
    for (const [a, b] of [[-0.10, -1.02], [1.05, 0.14]]) { S.bar(a, 1.17, (a + b) / 2, 1.27, 0.026, k * 5, 0x060607); S.bar(a, 1.25, b, 1.31, 0.02, k * 6, 0x060607); } }
  if (d) { S.patch(-0.86, 0.86, 2.42, 2.69, k * 2, 0x060607, { r: 0.12 });
    const F = { G: ['01110', '10000', '10111', '10001', '01110'], A: ['01110', '10001', '11111', '10001', '10001'], R: ['11110', '10001', '11110', '10010', '10001'], Ž: ['11111', '00010', '00100', '01000', '11111'] }, px = 0.031, e0 = px * 0.42, dot = (a, b, y) => S.patch(a - e0, b + e0, y - e0, y + e0, k * 3, 0xf0900c, { r: 0.6, cc: 0 }); let u = 6 * px * 6 / 2 - px / 2;
    for (const ch of 'GARAŽA') { F[ch].forEach((row, j) => { for (let i = 0; i < 5; i++) { if (row[i] !== '1') continue; let e = i; while (row[e + 1] === '1') e++; dot(u - e * px, u - i * px, 2.595 - j * px); i = e; } }); if (ch === 'Ž') for (const [i, j] of [[1, -2], [2, -1.2], [3, -2]]) dot(u - i * px, u - i * px, 2.595 - j * px); u -= px * 6; } }
  // lamps: drawn by the shader (flag 4 head, 5 tail), uv in metres
  for (const s of [-1, 1]) { const a = s > 0 ? 0.62 : -1.18, b = a + 0.56; if (d) S.patch(a - 0.03, b + 0.03, 0.70, 0.90, k * 1.5, RUBBER, { r: 0.4 }); S.patch(a, b, 0.725, 0.875, k * 3, 0x9aa0a4, { r: 0.12, f: 4, uv: (u, y) => [Math.abs(u) - 0.62, (y - 0.725) * 0.95] });
    const ra = s > 0 ? uR(1.10) : -uR(0.964); S.patch(ra, ra + 0.136, 0.80, 1.24, k * 2, 0x7a0a0c, { r: 0.2, f: 5, uv: (u, y) => [UM - Math.abs(u) - 0.964, y - 0.80] }); }
  // bumpers, plates, grille, rear window, engine lid
  S.patch(-1.50, 1.50, 0.30, 0.52, 0.02, GREY, { r: 0.65, cc: 0 }); if (d) S.patch(-0.55, 0.55, 0.60, 0.70, k, 0x0a0a0b, { r: 0.7, cc: 0 });
  const back = (x, y0, y1, off, c, o) => { S.patch(uR(x), UM, y0, y1, off, c, o); S.patch(-UM, -uR(x), y0, y1, off, c, o); }; back(1.12, 0.30, 0.50, 0.02, GREY, { r: 0.65, cc: 0 }); back(0.98, 1.72, 2.52, k, GLASS, { r: 0.05 });
  if (d) { back(0.86, 0.60, 1.28, k, FRAME, { r: 0.5, cc: 0 }); back(0.845, 0.615, 1.265, k * 2, TINT); if (d > 1) for (let i = 0; i < 6; i++) back(0.62, 0.86 + i * 0.055, 0.885 + i * 0.055, k * 3, 0x0c0c0d, { r: 0.8, cc: 0 }); }
  if (d) for (const [y, z, ry] of [[0.41, -L / 2 - 0.030, Math.PI], [0.40, L / 2 + 0.030, 0]]) S.add(raw(new THREE.PlaneGeometry(0.52, 0.11), at(0, y, z, 0, ry, 0)), 0xffffff, 0.45, 0, 0, 2, (i, m) => [m.uv[i * 2], m.uv[i * 2 + 1]]);
  // panel joints, side markers, white sweep of the livery behind the rear axle
  if (d) for (const s of [-1, 1]) { const Z = z => s * uS(z), up = u => 0.40 * (Math.abs(u) - uS(4.62)) / 0.93; S.patch(Math.min(Z(4.62), Z(5.55)), Math.max(Z(4.62), Z(5.55)), u => 0.62 + up(u), u => 0.86 + up(u), k, WHITE);
    if (d > 1) { for (const z of [-2.0, -1.25, 0.55, 1.45, 4.62]) S.bar(Z(z), Y0 + 0.02, Z(z), BELT - 0.01, 0.007, k * 0.7, 0x050505); for (const z of [-1.7, 1.0, 5.2]) S.bar(Z(z) - 0.05, 0.56, Z(z) + 0.05, 0.56, 0.035, k * 2.5, 0xb85a10, { r: 0.3, cc: 1 }); } S.bar(Math.min(Z(-5.6), Z(5.7)), BELT, Math.max(Z(-5.6), Z(5.7)), BELT, 0.02, k * 1.2, RUBBER); }
  // mirrors on arms, roof units
  if (d) for (const s of [-1, 1]) { S.add(sweep([[s * 1.12, 2.80, -L / 2 + 0.14], [s * 1.34, 2.80, -L / 2 - 0.12], [s * 1.42, 2.62, -L / 2 - 0.20], [s * 1.42, 2.42, -L / 2 - 0.20]].map(p => new THREE.Vector3(...p)), circle(0.022, d > 1 ? 6 : 4)), 0x0d0e10, 0.5); S.box(0.21, 0.40, 0.11, s * 1.42, 2.24, -L / 2 - 0.20, 0x0d0e10, 0.45, 0, 0.035); if (d > 1) S.add(raw(new THREE.PlaneGeometry(0.17, 0.35), at(s * 1.42, 2.24, -L / 2 - 0.143)), 0x5c666e, 0.05, 0.6); }
  S.box(1.80, 0.24, 2.7, 0, 3.10, -1.9, 0xd8d6cf, 0.55, 0, d ? 0.08 : 0); if (d) { S.box(1.55, 0.18, 1.5, 0, 3.07, 3.5, 0xd8d6cf, 0.55, 0, 0.06); S.box(0.72, 0.07, 0.72, 0, 3.05, 1.2, 0xc4c2bb, 0.6, 0, 0.03); if (d > 1) for (const z of [-2.6, -1.9, -1.2]) S.add(raw(new THREE.CircleGeometry(0.25, 12), at(0, 3.224, z, -Math.PI / 2)), 0x2a2b2d, 0.8); }
  return S;
}
export function bus() { return { hi: build(2), glass: null, lo: build(1), far: build(0), dim: { w: W / 2, zf: -L / 2, zr: L / 2, h: H, ax: 3 } }; }
