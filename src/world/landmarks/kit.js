// Architectural kit: a geometry builder that works in facade frames (u = right, v = up, w = out of the wall), merged by material.
import * as THREE from 'three';
import { TILE, REG, RREG } from './materials.js';

const PI = Math.PI, SH = THREE.ShapeUtils, colCache = new Map(), tmpC = new THREE.Color();
export const hex = h => { let c = colCache.get(h); if (!c) { tmpC.set(h); c = [tmpC.r, tmpC.g, tmpC.b].map(v => Math.round(Math.sqrt(Math.min(1, v)) * 255)); colCache.set(h, c); } return c; };
/* Builder.lite = true on quality low: no slats, sparse railings */
let seedN = 1; const rand = () => (seedN = (seedN * 48271) % 2147483647) / 2147483647;

const seedAt = (F, u, v) => { const p = F(u, v, 0), q = Math.sin(Math.round(p[0] * 4) * 12.9898 + Math.round(p[1] * 4) * 78.233 + Math.round(p[2] * 4) * 37.719) * 43758.5453; return q - Math.floor(q); };

/** segments of the half circle over an opening w metres wide: wall, frame, glass and surround all take the same number */
const arcN = w => w > 2.6 ? 24 : w > 1 ? 20 : 10;
/** window seeds that the glass shader shows without a curtain */
const CLEAR = Array.from({ length: 254 }, (_, i) => (i + 1) / 255).filter(s => s * 91.7 % 1 > 0.83), DARK = CLEAR.filter(s => { const x = s * 17.9 % 1; return x > 0.45 && x < 0.97; }), clearSeed = (o, F, bot) => { const L = o.clear === 2 ? DARK : CLEAR; return L[Math.floor(seedAt(F, o.uc, bot) * L.length)]; }; // clear: true = no curtains, 2 = also never lit and at every level of detail

class Buf {
  constructor() { this.n = 0; this.k = 0; this.cap = 2048; this.p = new Float32Array(this.cap * 3); this.no = new Int8Array(this.cap * 4); this.uv = new Float32Array(this.cap * 2); this.c = new Uint8Array(this.cap * 4); this.ax = new Uint16Array(this.cap * 2); this.ix = new Uint32Array(this.cap * 2); }
  room(v, i) {
    if (this.n + v > this.cap) { while (this.n + v > this.cap) this.cap *= 2; const g = (o, s) => { const a = new o.constructor(this.cap * s); a.set(o); return a; }; this.p = g(this.p, 3); this.no = g(this.no, 4); this.uv = g(this.uv, 2); this.c = g(this.c, 4); this.ax = g(this.ax, 2); }
    if (this.k + i > this.ix.length) { let l = this.ix.length; while (this.k + i > l) l *= 2; const a = new Uint32Array(l); a.set(this.ix); this.ix = a; }
  }
  geo() {
    const g = new THREE.BufferGeometry(), n = this.n; g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.no.slice(0, n * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2)); g.setAttribute('color', new THREE.BufferAttribute(this.c.slice(0, n * 4), 4, true)); g.setAttribute('aux', new THREE.BufferAttribute(this.ax.slice(0, n * 2), 2, true)); g.setIndex(new THREE.BufferAttribute(this.ix.slice(0, this.k), 1)); return g;
  }
}

/** several looks share one material: name -> [mesh material, flag]. The flag sits in the upper bits of aux.y */
export const MERGE = { plaster: ['solid', 0], band: ['solid', 1], paint: ['solid', 2], slab: ['solid', 3], ashlar: ['masonry', 0], stone: ['masonry', 1], dress: ['masonry', 2], rustic: ['masonry', 3], rail: ['sign', 1] };
/** soft railing: u = bars / RAIL (below zero: bars without curls), v = 0 at the slab, 1 at the top of the handrail */
export const RAIL = 128;
// slab: thin cladding panels; dress: plain dressed stone without drawn joints, for blocks that are geometry; rustic: rock-faced blocks with a drafted margin
const NUL = new Buf(), PANE = new Set(['glass', 'shop']);
/** Builder.level: 0 street level, 1 from about 120 m, 2 from about 350 m, 3 shadow caster (level 1 with open windows) */
export class Builder {
  static level = 0;
  constructor(name) { this.name = name; this.bufs = new Map(); this.m = 'plaster'; this.d = false; this.fl = 0; this.c = hex('#ffffff'); this.flood = null; this.gain = 0.42; this.tilt = null; this._b = null; this.tone = 0.5; this.pw = 1; this.ph = 1; this.G = null; this.xu = 1; }
  /** floodlit sight: pools of light from the foot of the wall (drawn by the material) plus a second light, f(height above Y) = 0..1. Stored in the range 0.5 to 0.8 of the vertex alpha */
  wash(Y, f) { this.flood = (x, y) => (0.5 + 0.3 * Math.min(1, Math.max(0, f(y - Y)))) / this.gain; }
  /** choose material, colour, detail level: b.set('plaster', '#fff', true) */
  set(m, c, d = this.d) { if (m === 'sign' && !c) c = '#ffffff'; if (c) this.c = typeof c === 'string' ? hex(c) : c; if (m && m !== this.m || d !== this.d) { this.m = m || this.m; this.d = d; this._b = null; } return this; }
  get buf() { const L = Builder.level; if (L && this.d || L === 3 && (PANE.has(this.m) || this.m === 'sign' || this.m === 'orn' || this.m === 'grime' || this.m === 'water' || this.m === 'jet')) { NUL.n = NUL.k = 0; return NUL; } if (!this._b) { this.fl = MERGE[this.m]?.[1] ?? 0; const k = MERGE[this.m]?.[0] ?? this.m; this._b = this.bufs.get(k); if (!this._b) this.bufs.set(k, this._b = new Buf()); } return this._b; }
  _v(B, x, y, z, nx, ny, nz, u, v, a) {
    const t = this.tilt; if (t) { x += (y - t.y) * t.x; z += (y - t.y) * t.z; }
    const i = B.n++, i3 = i * 3, i4 = i * 4, c = this.c, gl = this.m === 'glass' || this.m === 'shop'; B.ax[i * 2] = gl ? Math.min(65535, this.pw * 4096) : 0; B.ax[i * 2 + 1] = gl ? Math.min(65535, this.ph * 4096) : (this.fl + Math.min(0.98, Math.max(0.02, this.tone))) * 16383; B.p[i3] = x; B.p[i3 + 1] = y; B.p[i3 + 2] = z; B.no[i4] = nx * 127; B.no[i4 + 1] = ny * 127; B.no[i4 + 2] = nz * 127; B.no[i4 + 3] = this.xu; B.uv[i * 2] = u; B.uv[i * 2 + 1] = v;
    B.c[i4] = c[0]; B.c[i4 + 1] = c[1]; B.c[i4 + 2] = c[2]; B.c[i4 + 3] = 255 * (a ?? (this.flood ? this.flood(x, y, z) * this.gain : 0)); return i;
  }
  /** planar convex polygon, counter-clockwise seen from the front; world-anchored uv */
  face(P) {
    const n = P.length, B = this.buf; let nx = 0, ny = 0, nz = 0;
    for (let i = 0, a = P[n - 1]; i < n; a = P[i++]) { const b = P[i]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
    const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; nx /= l; ny /= l; nz /= l; B.room(n, (n - 2) * 3);
    const T = 1 / TILE[this.m], h = Math.hypot(nx, nz), s0 = B.n;
    this.xu = 0; for (const p of P) { if (h < 0.35) this._v(B, p[0], p[1], p[2], nx, ny, nz, p[0] * T, p[2] * T); else this._v(B, p[0], p[1], p[2], nx, ny, nz, (p[0] * nz - p[2] * nx) / h * T, p[1] / h * T); }
    this.xu = 1; for (let i = 1; i < n - 1; i++) { B.ix[B.k++] = s0; B.ix[B.k++] = s0 + i; B.ix[B.k++] = s0 + i + 1; }
  }
  rect(F, u0, u1, v0, v1, w = 0) { if (u1 - u0 < 1e-4 || v1 - v0 < 1e-4) return; this.face([F(u0, v0, w), F(u1, v0, w), F(u1, v1, w), F(u0, v1, w)]); }
  /** quad with unit uv (glass, signs). a = window seed or glow */
  uvRect(F, u0, u1, v0, v1, w, r = [0, 0, 1, 1], a = seedAt(F, (u0 + u1) / 2, (v0 + v1) / 2)) {
    const B = this.buf, o = F(0, 0, 0), q = F(0, 0, 1), nx = q[0] - o[0], nz = q[2] - o[2]; B.room(4, 6); this.pw = Math.abs(u1 - u0); this.ph = Math.abs(v1 - v0); const s = B.n; let k = 0;
    for (const [u, v] of [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]) { const p = F(u, v, w); this._v(B, p[0], p[1], p[2], nx, 0, nz, k === 0 || k === 3 ? r[0] : r[2], k < 2 ? r[1] : r[3], a); k++; }
    for (const i of [0, 1, 2, 0, 2, 3]) B.ix[B.k++] = s + i;
  }
  /** any quad, corners as in rect, with its own uv box */
  uvFace(P, r, a = 0) {
    const B = this.buf, [p, q, , s] = P, e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], f = [s[0] - p[0], s[1] - p[1], s[2] - p[2]]; let nx = e[1] * f[2] - e[2] * f[1], ny = e[2] * f[0] - e[0] * f[2], nz = e[0] * f[1] - e[1] * f[0]; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l; B.room(4, 6); const o = B.n;
    P.forEach((c, k) => this._v(B, c[0], c[1], c[2], nx, ny, nz, k === 0 || k === 3 ? r[0] : r[2], k < 2 ? r[1] : r[3], a)); for (const i of [0, 1, 2, 0, 2, 3]) B.ix[B.k++] = o + i;
  }
  uvPoly(F, P, w, box, r = [0, 0, 1, 1], a = seedAt(F, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2)) { // convex fan, uv from box [u0,v0,u1,v1]
    const B = this.buf, o = F(0, 0, 0), q = F(0, 0, 1), nx = q[0] - o[0], nz = q[2] - o[2]; B.room(P.length, P.length * 3); this.pw = Math.abs(box[2] - box[0]); this.ph = Math.abs(box[3] - box[1]); const s = B.n;
    for (const [u, v] of P) { const p = F(u, v, w); this._v(B, p[0], p[1], p[2], nx, 0, nz, r[0] + (r[2] - r[0]) * (u - box[0]) / (box[2] - box[0]), r[1] + (r[3] - r[1]) * (v - box[1]) / (box[3] - box[1]), a); }
    for (let i = 1; i < P.length - 1; i++) { B.ix[B.k++] = s; B.ix[B.k++] = s + i; B.ix[B.k++] = s + i + 1; }
  }
  box(F, u0, u1, v0, v1, w0, w1, bottom = true, back = false) {
    const t0 = this.tone; if (t0 === 0.5) this.tone = this.m === 'ashlar' || this.m === 'dress' ? rand() : 0.36 + 0.28 * rand();
    const a = F(u0, v0, w1), b = F(u1, v0, w1), c = F(u1, v1, w1), d = F(u0, v1, w1), e = F(u0, v0, w0), f = F(u1, v0, w0), g = F(u1, v1, w0), h = F(u0, v1, w0);
    const L = Builder.level, W = Math.abs(u1 - u0), H = Math.abs(v1 - v0), Z = Math.abs(w1 - w0), lim = L === 2 ? 0.9 : L ? 0.14 : this.d ? 0.022 : 0.006; if (L && W * H < lim * 0.5) { this.tone = t0; return; }
    this.face([a, b, c, d]); if (H * Z > lim) { this.face([b, f, g, c]); this.face([e, a, d, h]); } if (W * Z > lim && !(v0 > (this.d ? 2.2 : 9) && Z < 0.8)) this.face([d, c, g, h]); if (bottom && W * Z > lim) this.face([e, f, b, a]); if (back) this.face([f, e, h, g]); this.tone = t0;
  }
  /** moulding along u. pts [[w,v]...] bottom to top, v relative to v0 */
  prof(F, u0, u1, v0, pts, caps = true) {
    if (Builder.level) { pts = slim(pts); caps = false; if (!pts) return; }
    for (let i = 0; i < pts.length - 1; i++) { const [wa, va] = pts[i], [wb, vb] = pts[i + 1]; this.face([F(u0, v0 + va, wa), F(u1, v0 + va, wa), F(u1, v0 + vb, wb), F(u0, v0 + vb, wb)]); }
    if (Math.max(...pts.map(p => p[0])) > 0.28 && u1 - u0 > 1 && !this.nodrip) this.drip(F, u0, u1, v0 + 0.02, 0.8, 0.6);
    if (caps) { const z0 = pts[0][1], z1 = pts.at(-1)[1]; for (const [u, s] of [[u0, 0], [u1, 1]]) { for (let i = 0; i < pts.length - 1; i++) { const [wa, va] = pts[i], [wb, vb] = pts[i + 1]; const q = [F(u, v0 + va, 0), F(u, v0 + va, wa), F(u, v0 + vb, wb), F(u, v0 + vb, 0)]; if (Math.abs(vb - va) > 1e-4) this.face(s ? q.reverse() : q); } void z0; void z1; } }
  }
  /** extruded polygon in the wall plane, P ccw [[u,v]..] */
  poly(F, P, w0, w1, sides = true) {
    if (Builder.level) { sides = sides && Math.abs(w1 - w0) > (Builder.level < 2 ? 0.25 : 2.5); if (P.length > 9 && !(Builder.level === 1 && isRound(P))) P = P.filter((p, i) => i % 2 === 0 || isCorner(P, i)); let x0 = 1e9, x1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); } if (x1 - x0 < (Builder.level > 1 ? 1.5 : 0.5)) return; }
    let A = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; A += p[0] * q[1] - q[0] * p[1]; }); if (A < 0) P = P.slice().reverse();
    const c = P.map(p => new THREE.Vector2(p[0], p[1])); for (const t of SH.triangulateShape(c, [])) this.face(t.map(i => F(P[i][0], P[i][1], w1)));
    if (sides) P.forEach((p, i) => { const q = P[(i + 1) % P.length]; this.face([F(p[0], p[1], w0), F(q[0], q[1], w0), F(q[0], q[1], w1), F(p[0], p[1], w1)]); });
  }
  /** strip of thickness t following path (left to right, thickness grows upward/outward) */
  band(F, path, t, w0, w1, under = true) {
    const L = Builder.level; if (L) { if (t < (L > 1 ? 0.3 : 0.12)) return; if (path.length > 7 && !(L === 1 && Math.hypot(path[0][0] - path.at(-1)[0], path[0][1] - path.at(-1)[1]) < 0.01)) path = path.filter((_, i) => i % 2 === 0 || i === path.length - 1); under = under && L < 2; } const n = path.length, ring = n > 3 && Math.hypot(path[0][0] - path[n - 1][0], path[0][1] - path[n - 1][1]) < 0.01, N = path.map((p, i) => { const a = path[i ? i - 1 : ring ? n - 2 : 0], b = path[i < n - 1 ? i + 1 : ring ? 1 : n - 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [p[0] - dy / l * t, p[1] + dx / l * t]; });
    for (let i = 0; i < n - 1; i++) {
      const a = path[i], b = path[i + 1], c = N[i + 1], d = N[i];
      this.face([F(a[0], a[1], w1), F(b[0], b[1], w1), F(c[0], c[1], w1), F(d[0], d[1], w1)]);
      if (Math.abs(w1 - w0) > 0.12) this.face([F(d[0], d[1], w1), F(c[0], c[1], w1), F(c[0], c[1], w0), F(d[0], d[1], w0)]); if (under) this.face([F(a[0], a[1], w0), F(b[0], b[1], w0), F(b[0], b[1], w1), F(a[0], a[1], w1)]);
    }
    const a = path[0], d = N[0], b = path[n - 1], c = N[n - 1]; this.face([F(a[0], a[1], w0), F(a[0], a[1], w1), F(d[0], d[1], w1), F(d[0], d[1], w0)]); this.face([F(b[0], b[1], w1), F(b[0], b[1], w0), F(c[0], c[1], w0), F(c[0], c[1], w1)]);
  }
  arch(F, uc, vc, r, t, w0, w1, n = 12, a0 = PI, a1 = 0, ry = r) { if (Builder.level > 1 && r < 1.6) return; n = Builder.level ? Math.min(n, Builder.level === 1 && r > 0.25 && Math.abs(a1 - a0) > 4 ? 12 : 5) : n < 7 ? n : Math.abs(a1 - a0) > 4 ? (r < 0.15 ? 8 : r < 0.45 ? 16 : 28) : r < 0.35 ? Math.min(n, 9) : arcN(r * 2); this.band(F, arc(uc, vc, r, ry, n, a0, a1), t, w0, w1); }
  /** wall rectangle with one opening: {uc, v, w, h, arch: 0 | 1 (round) | 0.3 (segmental), depth, glass, blind, frame, none} h = total height incl. arch */
  cell(F, u0, u1, v0, v1, o) {
    if (!o) return this.rect(F, u0, u1, v0, v1);
    let bot = o.v; const uc = o.uc ?? (u0 + u1) / 2, a = uc - o.w / 2, b = uc + o.w / 2, top = o.v + o.h;
    if ((o.shop || o.leaf) && this.G) { const g = this.over(F, uc, o.w); // streets climb along a front: no door or shop window may start below the pavement; where too little is left it becomes a low window or plain wall
      if (g > bot + 0.04) { const left = top - g; if (left > (o.shop ? 1.5 : 1.95)) { bot = g + 0.03; if (o.shop && left < 2.05) o = { ...o, shop: { ...o.shop, door: null, r: 0.2 } }; } else if (left > 1.1) { bot = g + 0.4; o = { ...o, shop: null, leaf: null, frame: '#5a5348' }; } else return this.rect(F, u0, u1, v0, v1); } }
    const rise = o.arch ? Math.min(top - bot, o.w / 2 * o.arch) : 0, spr = top - rise, D = o.depth ?? 0.24;
    const C = this.c, m = this.m, d = this.d, LV = Builder.level;
    if (LV && !(o.none && !o.gk)) { // flush pane in a hole in the wall, so that nothing can flicker
      const P = o.path && LV < 2 ? o.path : rise > 0.3 ? arc(uc, spr, o.w / 2, rise, LV > 1 ? 2 : 4, PI, 0) : [[a, top], [b, top]], B = P === o.path || rise > 0.3 ? P : P;
      this.rect(F, u0, a, v0, v1); this.rect(F, b, u1, v0, v1); this.rect(F, a, b, v0, bot); if (B[0][1] < top - 0.01 || B.length > 2) for (let i = 0; i < B.length - 1; i++) this.face([F(B[i][0], B[i][1], 0), F(B[i + 1][0], B[i + 1][1], 0), F(B[i + 1][0], v1, 0), F(B[i][0], v1, 0)]); else this.rect(F, a, b, top, v1);
      if (LV === 3) return; const Q = B.length > 2 ? [[a, bot], [b, bot], ...B.slice().reverse()] : [[a, bot], [b, bot], [b, top], [a, top]], fan = () => { for (let i = 1; i < Q.length - 1; i++) this.face([F(...Q[0], 0), F(...Q[i], 0), F(...Q[i + 1], 0)]); };
      if (o.leaf) { this.set('paint', o.leaf, false); fan(); } else if (o.fill) { this.set(o.fillMat ?? 'plaster', o.fill, false); fan(); } else { if (o.shop || o.gk) { this.set('shop', null, false); this.c = [o.shop?.k ?? o.gk, o.shop?.of ? 1 : 0, 0]; } else this.set('glass', o.blind ?? '#000000', false); this.uvPoly(F, Q, 0, [a, bot, b, top], undefined, o.clear === 2 ? clearSeed(o, F, bot) : undefined); if (LV === 1 && o.frame !== null && !o.shop) { this.set('paint', o.frame ?? '#e8e4d8', false); const h = spr - bot, t = 0.045; this.rect(F, uc - t, uc + t, bot, spr, 0.05); if (h > 1.4) this.rect(F, a, b, bot + h * 0.68 - t, bot + h * 0.68 + t, 0.05); } }
      this.set(m, null, d); this.c = C; return;
    }
    this.rect(F, u0, a, v0, v1); this.rect(F, b, u1, v0, v1); this.rect(F, a, b, v0, bot);
    const path = o.path ?? (rise ? arc(uc, spr, o.w / 2, rise, arcN(o.w), PI, 0) : [[a, top], [b, top]]), sa = path[0][1], sb = path.at(-1)[1];
    for (let i = 0; i < path.length - 1; i++) { const p = path[i], q = path[i + 1]; this.face([F(p[0], p[1], 0), F(q[0], q[1], 0), F(q[0], v1, 0), F(p[0], v1, 0)]); }
    if (o.reveal) this.c = hex(o.reveal);
    this.face([F(a, bot, 0), F(a, bot, -D), F(a, sa, -D), F(a, sa, 0)]); this.face([F(b, bot, -D), F(b, bot, 0), F(b, sb, 0), F(b, sb, -D)]); if (!o.door) this.face([F(a, bot, 0), F(b, bot, 0), F(b, bot, -D), F(a, bot, -D)]);
    for (let i = 0; i < path.length - 1; i++) { const p = path[i], q = path[i + 1]; this.face([F(p[0], p[1], -D), F(q[0], q[1], -D), F(q[0], q[1], 0), F(p[0], p[1], 0)]); }
    if (!o.none) {
      const P = rise || o.path ? [[a, bot], [b, bot], ...path.slice().reverse()] : [[a, bot], [b, bot], [b, top], [a, top]];
      if (o.shop) this.shopIn(F, a, b, bot, spr, top, P, path, rise, -D, o.shop); else if (o.leaf) this.leaves(F, a, b, bot, spr, top, path, rise, -D, o.leaf);
      else if (o.fill) { this.set(o.fillMat ?? 'plaster', o.fill, false); for (let i = 1; i < P.length - 1; i++) this.face([F(P[0][0], P[0][1], -D), F(P[i][0], P[i][1], -D), F(P[i + 1][0], P[i + 1][1], -D)]); if (o.louv) { this.set('paint', o.louv, false); const n = Math.round((top - bot) / 0.34), rx = o.w / 2; for (let i = 0; i < n; i++) { const y = bot + (top - bot) * (i + 0.2) / n, k = y + 0.2 > spr && rise ? Math.sqrt(Math.max(0, 1 - ((y + 0.2 - spr) / rise) ** 2)) * rx : rx; if (k < 0.12) continue; this.face([F(uc - k, y, -D + 0.24), F(uc + k, y, -D + 0.24), F(uc + k, y + 0.24, -D + 0.03), F(uc - k, y + 0.24, -D + 0.03)]); this.box(F, uc - k, uc + k, y - 0.03, y, -D + 0.2, -D + 0.25, true); } } if (o.frame) this.frame(F, a, b, bot, spr, path, rise, -D, o.frame, o); }
      else { if (o.gk) { this.set('shop', null, false); this.c = [o.gk, 0, 0]; } else this.set('glass', o.blind ?? '#000000', false); this.uvPoly(F, P, -D, [a, bot, b, top], undefined, o.clear ? clearSeed(o, F, bot) : undefined); if (o.frame !== null) this.frame(F, a, b, bot, spr, path, rise, -D, o.frame ?? '#e8e4d8', o); }
    }
    this.set(m, null, d); this.c = C;
  }
  /** shop window or glazed entrance: k = interior (1 bakery 2 clothes 3 cafe 4 bank 5 pharmacy 6 books 7 grocer 8 hairdresser 9 optician or jeweller 10 phones), c = joinery, door = -1 | 0 | 1 | null, r = stall riser height */
  shopIn(F, a, b, bot, spr, top, P, path, rise, w, { k = 8, c = '#3a3f3c', door = null, r = 0.45, rc = null, m = null, aw = 0, of = false }) {
    this.m = 'shop'; this._b = null; this.d = false; this.c = [k, of ? 1 : 0, 0]; /* of = office: lights by the hour, see materials.js */ this.uvPoly(F, P, w, [a, bot, b, top]);
    const W = b - a, t = 0.065, D = w + 0.09, dw = Math.min(1.05, W * 0.6), ud = door === null ? null : door < 0 ? a + dw / 2 + t : door > 0 ? b - dw / 2 - t : (a + b) / 2, B = (p, q, e, f, d = D) => this.box(F, p, q, e, f, w, d, true);
    this.set('paint', c, false); const sp = ud === null ? [[a, b]] : [[a, ud - dw / 2], [ud + dw / 2, b]].filter(q => q[1] - q[0] > 0.12);
    for (const [p, q] of sp) { this.set('paint', rc ?? c, false); B(p, q, bot - 0.05, bot + r); this.set('paint', c, true); if (q - p > 0.4 && r > 0.3) { B(p + 0.1, q - 0.1, bot + 0.1, bot + r - 0.1, D + 0.02); } B(p, q, bot + r, bot + r + 0.05, D + 0.05); this.set('paint', c, false); const n = m ?? Math.max(0, Math.round((q - p) / 1.5) - 1); for (let i = 1; i <= n; i++) { const u = p + (q - p) * i / (n + 1); B(u - t / 2, u + t / 2, bot + r, spr); } }
    B(a, a + t, bot, spr); B(b - t, b, bot, spr); if (rise < 0.05) B(a, b, spr - t, spr); else { B(a, b, spr - t / 2, spr + t / 2); this.band(F, path.map(([u, v]) => [(a + b) / 2 + (u - (a + b) / 2) * 0.95, spr + (v - spr) * 0.95]), 0.06, w, D); }
    const tr = Math.min(bot + 2.35, spr - 0.35); if (spr - bot > 2.75) B(a, b, tr, tr + t);
    if (ud !== null) { const x0 = ud - dw / 2, x1 = ud + dw / 2; for (const u of [x0, x1 - 0.09]) B(u, u + 0.09, bot, Math.min(spr, tr + 0.02), D + 0.02); B(x0, x1, bot, bot + 0.22, D + 0.02); this.set('paint', '#b9b6ae', true); this.box(F, x1 - 0.2, x1 - 0.165, bot + 0.75, bot + 1.45, D + 0.03, D + 0.075, true, true); this.steps(F, ud, x1 - x0 + 0.3, bot + 0.03, w); }
  }
  /** highest ground in front of a piece of wall, measured in the frame's own heights */
  over(F, u, w = 1, d = 0.6) { if (!this.G) return -9; let g = -1e9; for (const k of [-0.5, 0, 0.5]) { const p = F(u + k * w, 0, d); g = Math.max(g, this.G.heightAt(p[0], p[2]) - p[1]); } return g; }
  /** threshold, and stone steps down to the real pavement when the floor stands above it */
  steps(F, u, W, v, w) { if (Builder.level) return; this.set('ashlar', '#a8a294', false); const p = F(u, v, 0.7), g = this.G ? this.G.heightAt(p[0], p[2]) - p[1] : 0, n = Math.min(6, Math.max(0, Math.ceil((-g - 0.12) / 0.17))), r = n ? -g / (n + 1) : 0; this.box(F, u - W / 2, u + W / 2, v - 0.25, v, w, n ? 0.34 : 0.1, false); for (let i = 1; i <= n; i++) this.box(F, u - W / 2 - i * 0.05, u + W / 2 + i * 0.05, v - r * (n + 1) - 0.2, v - r * i, 0, 0.34 + i * 0.27, false); }
  /** panelled double door with a glazed fanlight */
  leaves(F, a, b, bot, spr, top, path, rise, w, col) {
    const W = b - a, uc = (a + b) / 2, th = rise > 0.05 ? spr : bot + (spr - bot) * (spr - bot > 2.9 ? 0.76 : 1), D = w + 0.07, c = hex(col), dk = c.map(q => q * 0.82 | 0);
    if (top - th > 0.1) { this.set('glass', '#000000', false); const P = rise > 0.05 ? [[a, th], [b, th], ...path.slice().reverse()] : [[a, th], [b, th], [b, top], [a, top]]; this.uvPoly(F, P, w, [a, th, b, top], [0, 0, 1, 1], 19 / 255); this.set('paint', null, false); this.c = c; this.box(F, a, b, th - 0.05, th + 0.08, w, D + 0.04); this.box(F, uc - 0.03, uc + 0.03, th, top - 0.03, w, D, false); if (rise > 0.05) { const R = W / 2, k = (R - 0.07) / R; this.band(F, path.map(([u, v]) => [uc + (u - uc) * k, spr + (v - spr) * k]), 0.07, w, D); } this.set(null, null, true); if (rise > 0.3) for (const k of [-1, 1]) this.band(F, [[uc, th + 0.05], [uc + k * W * 0.34, th + rise * 0.72]], 0.04, w, D); this.set(null, null, false); }
    this.set('paint', null, false); this.c = dk; this.face([F(a, bot - 0.05, w), F(b, bot - 0.05, w), F(b, th, w), F(a, th, w)]); this.c = c; for (const [x0, x1] of [[a, uc - 0.012], [uc + 0.012, b]]) { const f = 0.12, H = th - bot, L = [0, 0.14, 0.48, 1].map(k => bot + H * k); for (const [p, q] of [[x0, x0 + f], [x1 - f, x1]]) this.box(F, p, q, bot, th, w, D, false); for (const v of L) this.box(F, x0, x1, Math.max(bot, v - f / 2), Math.min(th, v + f / 2), w, D); this.set(null, null, true); this.c = c; for (let k = 0; k < 3; k++) this.box(F, x0 + f + 0.07, x1 - f - 0.07, L[k] + f / 2 + 0.07, L[k + 1] - f / 2 - 0.07, w, D - 0.02); this.set(null, null, false); }
    this.set('paint', '#c7a55a', true); this.box(F, uc + 0.05, uc + 0.09, bot + 1.0, bot + 1.22, D, D + 0.06, true, true); this.steps(F, uc, b - a + 0.2, bot + 0.02, w);
  }
  /** straight fabric awning with valance and arms */
  awning(F, u0, u1, v, d, col, col2 = null) {
    const k = [this.m, this.c, this.d], n = col2 ? Math.max(3, Math.round((u1 - u0) / 0.32) | 1) : 1, h = d * 0.42; for (let i = 0; i < n; i++) { this.set('plaster', i % 2 ? col2 : col, false); const a = u0 + (u1 - u0) * i / n, b = u0 + (u1 - u0) * (i + 1) / n; this.face([F(a, v - h, d), F(b, v - h, d), F(b, v, 0.05), F(a, v, 0.05)]); this.face([F(a, v, 0.04), F(b, v, 0.04), F(b, v - h - 0.02, d - 0.01), F(a, v - h - 0.02, d - 0.01)]); this.box(F, a, b, v - h - 0.24, v - h, d - 0.012, d + 0.012, true, true); }
    this.set('paint', '#d9d7d0', true); for (const u of [u0 + 0.05, u1 - 0.05]) this.face([F(u - 0.02, v - h - 0.02, d), F(u + 0.02, v - h - 0.02, d), F(u + 0.02, v - 0.75, 0.02), F(u - 0.02, v - 0.75, 0.02)]); this.box(F, u0, u1, v - 0.02, v + 0.12, 0, 0.14); this.set(...k);
  }
  /** fascia board with lettering */
  fascia(F, uc, v, W, H, key, col, glow = 1) { const k = [this.m, this.c, this.d], r = REG[key], as = (r[2] - r[0]) * 2048 / ((r[3] - r[1]) * 2048), h = Math.min(H * 0.86, (W - 0.2) / as); const ink = col?.[0] === '!' ? col.slice(1) : null; if (ink) col = null; if (col) { this.set('paint', col, false); this.box(F, uc - W / 2, uc + W / 2, v, v + H, 0, 0.09); } this.set('sign', ink ?? '#ffffff', false); this.uvRect(F, uc - h * as / 2, uc + h * as / 2, v + H / 2 - h / 2, v + H / 2 + h / 2, col ? 0.105 : 0.05, r, glow); this.set(...k); }
  /** wrought-iron railing around a balcony slab: front at w1, returns to w0. One flat sheet per side; bars, rails and curls are drawn by the sign material with soft edges, so that thin iron fades with distance instead of breaking up into dots */
  iron(F, u0, u1, v, w0, w1, h = 0.95, col = '#26292a', sp = 0.13) { if (Builder.level) return;
    const k = [this.m, this.c, this.d], n = Math.max(2, Math.round((u1 - u0) / sp)), m = Math.max(1, Math.round((w1 - w0) / sp)), top = v + h + 0.045; this.set('rail', col, false);
    this.uvRect(F, u0, u1, v, top, w1, [0, 0, n / RAIL, 1], 0); if (w1 - w0 > 0.05) for (const u of [u0, u1]) this.uvRect((a, y, w) => F(u + w, y, a), w0, w1, v, top, 0, [-m / RAIL, 0, 0, 1], 0); this.set(...k);
  }
  /** rain pipe with brackets and a cast-iron foot */
  pipe(F, u, v0, v1, w = 0.1, col = '#8d8f8c') { if (Builder.level) return; let t = 1, old = false; if (Array.isArray(col)) { [col, t] = col; old = true; } const k = [this.m, this.c, this.d], p = F(u, 0, w), y = F(0, 0, 0)[1]; this.set('paint', col, false); this.lathe(p[0], y + v0 + 1.6, p[2], [[0.055 * t, 0], [0.055 * t, v1 - v0 - 1.6]], 6); this.set('paint', old ? col : '#5a5f5c', false); this.lathe(p[0], y + v0, p[2], [[0.07 * t, 0], [0.07 * t, 1.62], [0.085 * t, 1.62], [0.085 * t, 1.72]], 6); this.set('paint', old ? col : '#6d706d', true); for (let v = v0 + 2.6; v < v1; v += 2.4) this.box(F, u - 0.075, u + 0.075, v, v + 0.05, 0, w + 0.07); this.box(F, u - 0.13, u + 0.13, v1 - 0.28, v1, 0.02, w + 0.13, true); this.set(...k); }
  /** outdoor unit on brackets */
  aircon(F, u, v, w = 0) { if (Builder.level) return; const k = [this.m, this.c, this.d]; this.set('paint', '#dedfda', true); this.box(F, u - 0.4, u + 0.4, v, v + 0.56, w + 0.12, w + 0.42, true, true); this.set('paint', '#4c5053', true); this.arch(F, u - 0.08, v + 0.28, 0.02, 0.2, w + 0.42, w + 0.428, 10, PI, -PI); this.set('paint', '#a9aba6', true); for (const m of [-0.3, 0.3]) this.box(F, u + m - 0.02, u + m + 0.02, v - 0.06, v, w, w + 0.42); this.box(F, u + 0.44, u + 0.47, v - 1.1, v + 0.3, w, w + 0.03); this.set(...k); this.drip(F, u - 0.4, u + 0.4, v - 0.02, 0.9, 0.7); }
  /** carved relief panel from the ornament atlas */
  orn(F, uc, vc, w, W, H, key, col = '#e6e0d0', flip = false, rep = null) { if (Builder.level) return; const k = [this.m, this.c, this.d]; let r = RREG[key]; if (rep) r = [r[0], r[1], r[0] + (r[2] - r[0]) * rep, r[3]]; if (flip) r = [r[2], r[1], r[0], r[3]]; this.set('orn', col, false); this.uvRect(F, uc - W / 2, uc + W / 2, vc - H / 2, vc + H / 2, w, r, this.flood ? this.flood(...F(uc, vc, w)) * this.gain : 0); this.set(...k); }
  /** run-off stain on a wall, starting at v and running len metres down */
  drip(F, u0, u1, v, len = 0.9, a = 0.7, w = 0.014, rust = 0) { if (Builder.level) return;
    if (u1 - u0 < 0.05) return; const k = [this.m, this.c, this.d]; this.set('grime', null, true); const B = this.buf, o = F(0, 0, 0), q = F(0, 0, 1); B.room(4, 6); const s = B.n, g = rand() * 255, U = F(u0, 0, 0), m0 = U[0] + U[2]; let i = 0;
    for (const [u, y, x] of [[u0, v - len, 0], [u1, v - len, 255], [u1, v, 255], [u0, v, 0]]) { const p = F(u, y, w); this.c = [x, g, rust * 255]; this._v(B, p[0], p[1], p[2], q[0] - o[0], 0, q[2] - o[2], m0 + u - u0, i++ < 2 ? 0 : 1, a); } for (const j of [0, 1, 2, 0, 2, 3]) B.ix[B.k++] = s + j; this.set(...k);
  }
  /** dirt splashed up from the pavement: strongest at v, gone after len metres upwards */
  splash(F, u0, u1, v, len = 0.7, a = 0.6, w = 0.016) { if (Builder.level || u1 - u0 < 0.05) return;
    const k = [this.m, this.c, this.d]; this.set('grime', null, true); const B = this.buf, o = F(0, 0, 0), q = F(0, 0, 1); B.room(4, 6); const s = B.n, g = rand() * 255, U = F(u0, 0, 0), m0 = U[0] + U[2]; let i = 0;
    for (const [u, y, x] of [[u0, v, 0], [u1, v, 255], [u1, v + len, 255], [u0, v + len, 0]]) { const p = F(u, y, w); this.c = [x, g, 0]; this._v(B, p[0], p[1], p[2], q[0] - o[0], 0, q[2] - o[2], m0 + u - u0, i++ < 2 ? 1 : 0, a); } for (const j of [0, 1, 2, 0, 2, 3]) B.ix[B.k++] = s + j; this.set(...k);
  }
  /** stone base along a wall: stones of about 1.5 m with a bevelled head, stepping with the street, dirt line at the foot. gaps = [[from, to]] for doors */
  base(F, u0, u1, h = 0.6, { gaps = [], col = '#8f8a7f', d = 0.07, mat = 'dress', len = 1.5, dirt = 0.7 } = {}) {
    const k = [this.m, this.c, this.d], cut = gaps.slice().sort((p, q) => p[0] - q[0]), runs = []; let x = u0; for (const [a, e] of cut) { if (a > x) runs.push([x, Math.min(a, u1)]); x = Math.max(x, e); } if (x < u1) runs.push([x, u1]);
    for (const [a, e] of runs) { if (e - a < 0.12) continue; const n = Math.max(1, Math.round((e - a) / (Builder.level ? 6 : len))); for (let i = 0; i < n; i++) { const p = a + (e - a) * i / n, q = a + (e - a) * (i + 1) / n, y = [p, (p + q) / 2, q].map(u => { const s = F(u, 0, 0.3); return this.G ? this.G.heightAt(s[0], s[2]) - s[1] : 0; }), lo = Math.min(...y) - 0.5, top = Math.ceil((Math.max(...y) + h) / 0.2) * 0.2, g = i < n - 1 ? 0.004 : 0;
      this.set(mat, col, false); this.box(F, p, q - g, lo, top - 0.05, 0, d, false); if (!Builder.level) { this.face([F(p, top - 0.05, d), F(q - g, top - 0.05, d), F(q - g, top, d * 0.35), F(p, top, d * 0.35)]); this.face([F(p, top, d * 0.35), F(q - g, top, d * 0.35), F(q - g, top, 0), F(p, top, 0)]); }
      this.splash(F, p, q - g, Math.min(...y) - 0.02, 0.55 + 0.3 * rand(), dirt, d + 0.014); this.splash(F, p, q, top, 0.35 + 0.3 * rand(), dirt * 0.55); } } this.set(...k);
  }
  frame(F, a, b, bot, spr, path, rise, w, col, o) {
    this.set('paint', col, true); const t = o.ft ?? 0.07, W = w + 0.05, uc = (a + b) / 2, h = spr - bot, nm = o.mull ?? (b - a > 2 ? Math.round((b - a) / 1.1) - 1 : 1), nt = o.trans ?? (h > 1.4 ? 1 : 0);
    this.box(F, a, a + t, bot, spr, w, W, false); this.box(F, b - t, b, bot, spr, w, W, false); this.box(F, a, b, bot, bot + t, w, W, false); this.box(F, a, b, spr - t, spr, w, W, false);
    for (let i = 1; i <= nm; i++) { const u = a + (b - a) * i / (nm + 1); this.box(F, u - t * 0.55, u + t * 0.55, bot, spr, w, W + 0.01, false); }
    for (let i = 1; i <= nt; i++) { const v = nt === 1 ? bot + h * 0.68 : bot + h * i / (nt + 1); this.box(F, a, b, v - t * 0.45, v + t * 0.45, w, W, false); }
    if (rise > 0.05) { const R = (b - a) / 2, k = (R - t) / R; this.band(F, path.map(([u, v]) => [uc + (u - uc) * k, spr + (v - spr) * k]), t, w, W); if (rise > 0.3) for (let i = 1; i <= nm; i++) { const u = a + (b - a) * i / (nm + 1); this.box(F, u - t * 0.5, u + t * 0.5, spr, spr + rise * Math.sqrt(Math.max(0, 1 - ((u - uc) / R) ** 2)) - 0.01, w, W, false); } }
  }
  /** surface of revolution at world x,y,z. pts [[r,y]..] bottom to top; rf(theta) radius factor (lobes, squares) */
  lathe(x, y, z, pts, n = 12, { rf = null, phase = 0, sx = 1, sz = 1, smooth = true, a0 = 0, a1 = 2 * PI, cap = false, uvr = false, du = 0, dv = 0 } = {}) {
    { const L = Builder.level; let r = 0; for (const p of pts) r = Math.max(r, p[0]); r *= Math.max(sx, sz) * (rf ? rf(0.7) : 1); if (L === 3 && smooth && r > 1.5) { const k = Math.cos(PI / Math.min(n, Math.ceil(6 + r))) - 0.005; sx *= k; sz *= k; } /* the coarse caster stays inside the fine wall: its corners threw dark upright stripes */ if (L > 1 && r < 0.6 || L && r < 0.09) return; if (smooth) n = Math.max(L > 1 ? 5 : 4, Math.min(n, L > 1 ? Math.ceil(5 + r) : L ? Math.ceil(6 + r) : r < 0.1 ? 5 : r < 0.2 ? 6 : r < 0.4 ? 9 : r < 0.6 ? 12 : 48)); if (L && pts.length > 5) { const st = L > 1 ? 3 : 2; pts = pts.filter((_, i) => i % st === 0 || i === pts.length - 1); } }
    const B = this.buf, m = pts.length, T = 1 / TILE[this.m]; let cs = this._cs?.[n + ':' + phase + ':' + a0 + ':' + a1]; if (!cs) { cs = []; for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * i / n + phase; cs.push([Math.cos(t), Math.sin(t), t]); } (this._cs ??= {})[n + ':' + phase + ':' + a0 + ':' + a1] = cs; }
    const P = (i, j) => { const k = pts[j][0] * (rf ? rf(cs[i][2]) : 1); return [x + cs[i][0] * k * sx, y + pts[j][1], z + cs[i][1] * k * sz]; };
    if (!smooth) { for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) this.face([P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j)]); if (cap) this.face(cs.slice(0, n).map((_, i) => P(n - 1 - i, m - 1))); return; }
    B.room((n + 1) * m * 2, n * m * 6); let vlen = 0;
    for (let j = 0; j < m - 1; j++) { // each band gets its own normals (crisp mouldings), smooth around
      const [ra, ya] = pts[j], [rb, yb] = pts[j + 1], dr = rb - ra, dy = yb - ya, l = Math.hypot(dr, dy) || 1, s = B.n, soft = pts[j][2] || pts[j + 1][2];
      for (let i = 0; i <= n; i++) {
        const a = P(i, j), b = P(i, j + 1); let cx = cs[i][0] / sx, cz = cs[i][1] / sz;
        if (rf) { const e = 0.02, t = cs[i][2], f0 = rf(t - e), f1 = rf(t + e), tx = (Math.cos(t + e) * f1 - Math.cos(t - e) * f0) * sx, tz = (Math.sin(t + e) * f1 - Math.sin(t - e) * f0) * sz; cx = tz; cz = -tx; }
        const h = Math.hypot(cx, cz) || 1; cx /= h; cz /= h; let na = [dy / l, -dr / l], nb = na;
        if (soft) { na = avg(pts, j, m); nb = avg(pts, j + 1, m); }
        const u = (uvr ? i / n : cs[i][2] * Math.max(pts[0][0], ra) * T) + du * T, v = (vlen + dv) * T; this._v(B, a[0], a[1], a[2], cx * na[0], na[1], cz * na[0], u, v); this._v(B, b[0], b[1], b[2], cx * nb[0], nb[1], cz * nb[0], u, v + l * T); /* du, dv: metres the surface is moved, so that equal bodies side by side do not show equal stains */
      }
      for (let i = 0; i < n; i++) { const q = s + i * 2; B.ix[B.k++] = q; B.ix[B.k++] = q + 1; B.ix[B.k++] = q + 3; B.ix[B.k++] = q; B.ix[B.k++] = q + 3; B.ix[B.k++] = q + 2; }
      vlen += l;
    }
    if (cap) { const t = []; for (let i = n - 1; i >= 0; i--) t.push(P(i, m - 1)); this.face(t); }
  }
  ball(x, y, z, r, n = 10) { const p = [], m = n < 7 ? 4 : 6; for (let i = 0; i <= m; i++) { const a = -PI / 2 + PI * i / m; p.push([Math.cos(a) * r, Math.sin(a) * r, 1]); } this.lathe(x, y, z, p, n); }
  /** leaded church glazing on the wall plane */
  pane(F, P, w) { const k = [this.m, this.c, this.d]; this.set('lead', '#a9b2ba', false); this.poly(F, P, w - 0.02, w, false); this.set(...k); }
  // ---- rings
  ringProf(ring, y, pts, closed = true, from = 0, to = ring.length) {
    if (Builder.level) { pts = slim(pts); if (!pts) return; }
    const R = pts.map(p => offset(ring, p[0])); const n = ring.length; const big = !this.nodrip && pts.length > 5 && Math.max(...pts.map(p => p[0])) > 0.28 && (this.m === 'plaster' || this.m === 'ashlar' || this.m === 'stone');
    for (let e = from; e < to; e++) { const i = e % n, j = (i + 1) % n; if (!closed && e === n - 1) break; if (big) { const F = edge(ring, i, 0); if (F.W > 0.8) this.drip(F, 0, F.W, y + pts[0][1] + 0.02, 0.9, 0.6); } for (let k = 0; k < pts.length - 1; k++) { const a = R[k][j], b = R[k][i], c = R[k + 1][i], d = R[k + 1][j]; this.face([[a[0], y + pts[k][1], a[1]], [b[0], y + pts[k][1], b[1]], [c[0], y + pts[k + 1][1], c[1]], [d[0], y + pts[k + 1][1], d[1]]]); } }
  }
  flat(ring, y, holes = []) {
    const c = ring.map(p => new THREE.Vector2(p[0], p[1])), H = holes.map(h => h.map(p => new THREE.Vector2(p[0], p[1]))), all = [...ring, ...holes.flat()];
    for (const t of SH.triangulateShape(c, H)) { let q = t.map(i => [all[i][0], y, all[i][1]]); const cr = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]); if (cr < 0) q = q.reverse(); this.face(q); }
  }
  walls(ring, y0, y1) { ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; this.face([[q[0], y0, q[1]], [p[0], y0, p[1]], [p[0], y1, p[1]], [q[0], y1, q[1]]]); }); }
  /** roof lofted through inset rings: steps [[inset, dy]...]; closes with a flat top */
  loft(ring, y, steps, top = true) { let prev = ring, py = y; for (const [d, h] of steps) { const nx = offset(ring, -d); prev.forEach((p, i) => { const j = (i + 1) % prev.length; this.face([[prev[j][0], py, prev[j][1]], [p[0], py, p[1]], [nx[i][0], y + h, nx[i][1]], [nx[j][0], y + h, nx[j][1]]]); }); prev = nx; py = y + h; } if (top) this.flat(prev, py); return [prev, py]; }
  /** gable roof over quad frame: ridge along u */
  gable(F, u0, u1, w0, w1, v, h, over = 0.4) { const wc = (w0 + w1) / 2, k = h / ((w1 - w0) / 2), e = v - over * k; this.face([F(u0 - over, e, w1 + over), F(u1 + over, e, w1 + over), F(u1 + over, v + h, wc), F(u0 - over, v + h, wc)]); this.face([F(u1 + over, e, w0 - over), F(u0 - over, e, w0 - over), F(u0 - over, v + h, wc), F(u1 + over, v + h, wc)]); }
  hip(F, u0, u1, w0, w1, v, h, over = 0.5) {
    u0 -= over; u1 += over; w0 -= over; w1 += over; const W = w1 - w0, U = u1 - u0, wc = (w0 + w1) / 2, uc = (u0 + u1) / 2, r = Math.min(W, U) / 2; let a, b; if (U >= W) { a = [u0 + r, wc]; b = [u1 - r, wc]; } else { a = [uc, w1 - r]; b = [uc, w0 + r]; }
    const T = (p) => F(p[0], v + h, p[1]), c = (u, w) => F(u, v, w);
    if (U >= W) { this.face([c(u0, w1), c(u1, w1), T(b), T(a)]); this.face([c(u1, w0), c(u0, w0), T(a), T(b)]); this.face([c(u1, w1), c(u1, w0), T(b)]); this.face([c(u0, w0), c(u0, w1), T(a)]); }
    else { this.face([c(u0, w1), c(u1, w1), T(a)]); this.face([c(u1, w1), c(u1, w0), T(b), T(a)]); this.face([c(u1, w0), c(u0, w0), T(b)]); this.face([c(u0, w0), c(u0, w1), T(a), T(b)]); }
  }
  // ---- orders and ornament
  column(F, u, w, v0, v1, r, { cap = 'cor', n = 12, base = true, col = null, capCol = null } = {}) {
    const keep = this.c; if (col) this.c = hex(col); const p = F(u, 0, w), h = v1 - v0, ch = cap === 'cor' ? r * 2.3 : r * 0.8, x = p[0], z = p[2], Y = v => F(u, v, w)[1];
    if (Builder.level) { const k = this.d; this.set(null, null, false); this.box(F, u - r * 1.3, u + r * 1.3, v0, v0 + r * 0.6, w - r * 1.3, w + r * 1.3, false); this.lathe(x, Y(v0 + r * 0.6), z, [[r, 0, 1], [r * 0.86, h - ch * 0.7, 1]], 7); this.box(F, u - r * 1.25, u + r * 1.25, v1 - ch * 0.8, v1, w - r * 1.25, w + r * 1.25); this.set(null, null, k); this.c = keep; return; }
    if (base) this.box(F, u - r * 1.35, u + r * 1.35, v0, v0 + r * 0.4, w - r * 1.35, w + r * 1.35, false);
    const b = base ? r * 0.4 : 0; this.lathe(x, Y(v0 + b), z, [[r * 1.3, 0], [r * 1.35, r * 0.2], [r * 1.1, r * 0.35], [r * 1.18, r * 0.5], [r, r * 0.62], [r * 0.99, h * 0.35, 1], [r * 0.85, h - ch - b, 1]], n);
    const y = v1 - ch; if (capCol) this.c = hex(capCol);
    if (cap === 'cor') { this.lathe(x, Y(y), z, [[r * 0.98, 0], [r * 0.86, r * 0.12], [r * 0.9, r * 1.1, 1], [r * 1.12, r * 2, 1]], n); const k = this.d; this.set(null, null, true);
      for (let i = 0; i < 16; i++) { const up = i % 2, t = i * PI / 8, cx = Math.cos(t), cz = Math.sin(t), hw = r * 0.24, b0 = up ? r * 0.35 : r * 0.1, b1 = up ? r * 1.5 : r * 0.88, L = [[0.92, b0], [1.02, b0 + (b1 - b0) * 0.6], [1.26, b1], [1.36, b1 - r * 0.14]]; for (let j = 0; j < 3; j++) { const [ra, ya] = L[j], [rb, yb] = L[j + 1], wa = hw * (1 - j * 0.12), wb = hw * (j === 2 ? 0.35 : 0.9 - j * 0.1), P = (q, w, e) => [x + cx * r * q + cz * w, Y(y) + e, z + cz * r * q - cx * w]; this.face([P(ra, wa, ya), P(ra, -wa, ya), P(rb, -wb, yb), P(rb, wb, yb)].reverse()); } }
      for (let i = 0; i < 4; i++) { const t = PI / 4 + i * PI / 2 + Math.atan2(F(1, 0, 0)[2] - F(0, 0, 0)[2], F(1, 0, 0)[0] - F(0, 0, 0)[0]); this.ball(x + Math.cos(t) * r * 1.36, Y(y) + r * 1.66, z + Math.sin(t) * r * 1.36, r * 0.26, 5); } this.set(null, null, k); this.box(F, u - r * 1.25, u + r * 1.25, v1 - r * 0.32, v1, w - r * 1.25, w + r * 1.25); }
    else { this.lathe(x, Y(y), z, [[r * 0.95, 0], [r * 0.95, r * 0.1], [r * 0.86, r * 0.12], [r * 1.2, r * 0.45]], n); this.box(F, u - r * 1.22, u + r * 1.22, v1 - r * 0.36, v1, w - r * 1.22, w + r * 1.22); }
    this.c = keep;
  }
  pilaster(F, uc, v0, v1, W, d = 0.16, { cor = false, ped = 0 } = {}) {
    if (Builder.level) { const k = this.d; this.set(null, null, false); this.box(F, uc - W / 2, uc + W / 2, v0, v1, 0, d + 0.02, false); if (Builder.level !== 2) this.box(F, uc - W * 0.62, uc + W * 0.62, v1 - W * (cor ? 0.9 : 0.3), v1, 0, d + 0.12); this.set(null, null, k); return; }
    const h = W * 0.5; if (ped) { this.box(F, uc - h * 1.25, uc + h * 1.25, v0, v0 + ped, 0, d + 0.1, false); v0 += ped; }
    const ch = cor ? W * 1.05 : W * 0.32, bh = W * 0.35; this.box(F, uc - h * 1.16, uc + h * 1.16, v0, v0 + bh, 0, d + 0.06, false); this.box(F, uc - h, uc + h, v0 + bh, v1 - ch, 0, d, false);
    if (cor) { const k = this.d; for (const [a, b, e] of [[0, 0.42, 1.0], [0.42, 0.8, 1.14]]) this.poly(F, [[uc - h * e * 0.95, v1 - ch + ch * a], [uc + h * e * 0.95, v1 - ch + ch * a], [uc + h * e * 1.12, v1 - ch + ch * b], [uc - h * e * 1.12, v1 - ch + ch * b]], 0, d + 0.05 * e + a * 0.1); this.box(F, uc - h * 1.3, uc + h * 1.3, v1 - ch * 0.16, v1, 0, d + 0.12); this.orn(F, uc, v1 - ch * 0.58, d + 0.13, W * 1.26, ch * 0.84, 'capital', this.c); void k; }
    else { this.box(F, uc - h * 1.1, uc + h * 1.1, v1 - ch, v1 - ch * 0.5, 0, d + 0.04); this.box(F, uc - h * 1.22, uc + h * 1.22, v1 - ch * 0.5, v1, 0, d + 0.09); }
  }
  /** window surround. t: 'flat' | 'tri' | 'seg' | 'arch' | 'plain' | 'bar'; sill + ears always */
  trim(F, uc, v, w, h, t = 'plain', { s = 0.16, d = 0.09, sill = true, rise = 0, key = false, big = 1 } = {}) {
    const a = uc - w / 2, b = uc + w / 2, top = v + h, spr = top - rise, LV = Builder.level;
    if (LV) { if (LV > 1) return; const k = this.d; this.set(null, null, false); this.rect(F, a - s, a, v, spr, d); this.rect(F, b, b + s, v, spr, d); if (rise < 0.3) this.rect(F, a - s, b + s, top, top + s, d); else this.band(F, arc(uc, spr, w / 2, rise, 4), Math.max(s, 0.13), 0, d, false); if (sill) this.box(F, a - s * 1.4, b + s * 1.4, v - 0.14, v, 0, d + 0.1); if (t === 'flat' || t === 'tri' || t === 'seg') { const W = w / 2 + s * 1.5 + 0.08, y = top + s + 0.22; this.box(F, uc - W, uc + W, y, y + 0.16, 0, d + 0.2); if (t !== 'flat') this.poly(F, [[uc - W, y + 0.16], [uc + W, y + 0.16], [uc, y + 0.16 + W * 0.5]], 0, d + 0.12, false); } this.set(null, null, k); return; }
    this.box(F, a - s, a, v, spr, 0, d, false); this.box(F, b, b + s, v, spr, 0, d, false);
    if (rise) this.band(F, arc(uc, spr, w / 2, rise, arcN(w)), s, 0, d); else this.box(F, a - s, b + s, top, top + s, 0, d, true);
    if (sill) { this.box(F, a - s * 1.4, b + s * 1.4, v - 0.14, v, 0, d + 0.1); this.drip(F, a - s * 1.5, b + s * 1.5, v - 0.13, 0.75 + 0.6 * rand(), 0.55 + 0.4 * rand()); }
    if (key) this.poly(F, [[uc - 0.1, top - 0.05], [uc + 0.1, top - 0.05], [uc + 0.17, top + s + 0.14], [uc - 0.17, top + s + 0.14]], 0, d + 0.1);
    const e = top + s, W = w / 2 + s * 1.5;
    if (t === 'flat' || t === 'tri' || t === 'seg') {
      this.box(F, uc - W + 0.05, uc + W - 0.05, e, e + 0.22, 0, d * 0.7, false); const y = e + 0.22; this.prof(F, uc - W - 0.08, uc + W + 0.08, y, [[d, 0], [d + 0.1, 0.05], [d + 0.2, 0.09], [d + 0.2, 0.15], [0, 0.17]]);
      const k = W + 0.08, H = k * 0.42 * big, z = y + 0.15;
      if (t === 'tri') { this.poly(F, [[uc - k, z], [uc + k, z], [uc, z + H]], 0, d, false); this.band(F, [[uc - k - 0.03, z], [uc, z + H], [uc + k + 0.03, z]], 0.12, 0, d + 0.2); }
      if (t === 'seg') { const q = arc(uc, z, k, H, 8, PI, 0); this.poly(F, [...q.slice().reverse()], 0, d, false); this.band(F, q, 0.12, 0, d + 0.2); if (this.d) { this.lathe(...F(uc, z + H * 0.1, d + 0.02), [[0.16, 0], [0.2, 0.12], [0.1, 0.3], [0.02, 0.36]], 6); } }
    } else if (t === 'bar') this.prof(F, uc - W, uc + W, e + 0.02, [[d, 0], [d + 0.12, 0.08], [d + 0.12, 0.15], [0, 0.17]]);
  }
  shutters(F, uc, v, w, h, col, open = true, W = w / 2) {
    if (Builder.level) { if (Builder.level > 2) return; const k = [this.m, this.c, this.d]; this.set('paint', col, false); this.c = this.c.map(q => q * 0.9 | 0); if (open) { this.rect(F, uc - w / 2 - W, uc - w / 2 - 0.02, v, v + h, 0.115); this.rect(F, uc + w / 2 + 0.02, uc + w / 2 + W, v, v + h, 0.115); } else this.rect(F, uc - w / 2, uc + w / 2, v, v + h, 0.04); this.set(...k); return; }
    const keep = [this.m, this.c, this.d]; this.set('paint', col, true); const c0 = this.c, dk = c0.map(q => q * 0.8 | 0), f = (a, b, d) => { this.c = dk; this.box(F, a, b, v, v + h, 0.02, d); this.c = c0; for (const [p, q] of [[a, a + 0.06], [b - 0.06, b]]) this.box(F, p, q, v, v + h, d, d + 0.018, false); for (const y of [v, v + h * 0.48, v + h - 0.08]) this.box(F, a, b, y, y + 0.08, d, d + 0.018, false); const n = Builder.lite ? 0 : Math.min(16, Math.round(h / 0.13)); for (let i = 0; i < n; i++) { const y = v + h * (i + 0.5) / n; this.face([F(a + 0.06, y - h / n * 0.42, d + 0.016), F(b - 0.06, y - h / n * 0.42, d + 0.016), F(b - 0.06, y + h / n * 0.42, d + 0.002), F(a + 0.06, y + h / n * 0.42, d + 0.002)]); } };
    if (open) { f(uc - w / 2 - W - 0.02, uc - w / 2 - 0.02, 0.105); f(uc + w / 2 + 0.02, uc + w / 2 + W + 0.02, 0.105); } else { f(uc - w / 2, uc - 0.01, -0.02); f(uc + 0.01, uc + w / 2, -0.02); }
    this.set(...keep);
  }
  balustrade(F, u0, u1, v, w, { h = 0.95, th = 0.2, sp = 0.3, pier = 2.8 } = {}) {
    if (Builder.level) { const c = this.c; this.c = c.map(q => q * 0.9 | 0); this.box(F, u0, u1, v, v + h, w - th / 2, w + th / 2, false, Builder.level < 2); this.c = c; return; }
    const k = this.d, L = u1 - u0, np = Math.max(1, Math.round(L / pier)); this.box(F, u0, u1, v, v + 0.16, w - th / 2 - 0.03, w + th / 2 + 0.03, false, true); this.box(F, u0, u1, v + h - 0.15, v + h, w - th / 2 - 0.04, w + th / 2 + 0.04, true, true);
    for (let i = 0; i <= np; i++) { const u = Math.min(u1 - 0.15, Math.max(u0 + 0.15, u0 + L * i / np)); this.box(F, u - 0.15, u + 0.15, v + 0.1, v + h + 0.03, w - th / 2 - 0.05, w + th / 2 + 0.05, false, true); }
    this.set(null, null, true); const H = h - 0.31; for (let i = 0; i < np; i++) { const a = u0 + L * i / np + 0.15, b = u0 + L * (i + 1) / np - 0.15, n = Math.max(1, Math.round((b - a) / sp)); for (let j = 0; j < n; j++) { const p = F(a + (b - a) * (j + 0.5) / n, v + 0.16, w); this.lathe(p[0], p[1], p[2], [[0.05, 0], [0.085, H * 0.3], [0.04, H * 0.78], [0.065, H]], 5); } }
    this.set(null, null, k);
  }
  /** robed figure ~h metres, faces +w; weight on one leg, folded drapery, one raised or bent arm */
  statue(F, u, v, w, h = 2.2, pose = 0) {
    if (Builder.level) { if (Builder.level > 1 && h < 2) return; const p = F(u, v, w), s = h / 2.2, k = this.d; this.set(null, null, false); this.lathe(p[0], p[1], p[2], [[0.4, 0, 1], [0.27, 0.8, 1], [0.27, 1.5, 1], [0.13, 1.75, 1], [0.12, 2.1, 1]].map(q => [q[0] * s, q[1] * s, 1]), 6); this.set(null, null, k); return; }
    const s = h / 2.2, k = this.d, L = pose % 2 ? 1 : -1, o = F(0, 0, 0), ux = F(1, 0, 0), wx = F(0, 0, 1), U = [ux[0] - o[0], ux[2] - o[2]], N = [wx[0] - o[0], wx[2] - o[2]], P = (a, b, c) => F(u + a * s, v + b * s, w + c * s), hi = h > 1.9 ? 11 : 8;
    const lean = t => L * 0.05 * Math.sin(t * 3.2), rows = [[0.40, 0, 1], [0.37, 0.12, 1], [0.29, 0.5, 1], [0.27, 0.85, 1], [0.285, 1.05, 1], [0.2, 1.24, 1], [0.25, 1.45, 1], [0.235, 1.6, 1], [0.1, 1.73, 1], [0.075, 1.82, 1]], ph = Math.atan2(U[1], U[0]);
    let p = P(0, 0, 0); this.lathe(p[0], p[1], p[2], rows.map(q => [q[0] * s, q[1] * s, 1]), hi, { rf: t => (1 + 0.085 * Math.cos(t * 7 + pose) + 0.05 * Math.cos(t * 13 + 1)) * (1 - 0.13 * Math.abs(Math.sin(t - ph)) ** 2) }); void lean;
    p = P(L * 0.02, 1.94, 0.02); this.ball(p[0], p[1] + 0.02 * s, p[2], 0.125 * s, 6); this.set(null, null, true); p = P(L * 0.02, 2.0, -0.03); this.ball(p[0], p[1], p[2], 0.135 * s, 5);
    const limb = (A, B, ra, rb) => { const a = P(...A), b = P(...B), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), e = Math.abs(d[1]) / l > 0.9 ? [1, 0, 0] : [0, 1, 0]; let x = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]]; const m = Math.hypot(...x); x = x.map(q => q / m); const y = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]].map(q => q / l), R = (c, r, i) => { const t = i * PI / 3; return c.map((q, j) => q + (x[j] * Math.cos(t) + y[j] * Math.sin(t)) * r * s); }; for (let i = 0; i < 6; i++) this.face([R(a, ra, i), R(a, ra, i + 1), R(b, rb, i + 1), R(b, rb, i)]); };
    limb([L * 0.23, 1.55, 0], [L * 0.44, 1.32, 0.1], 0.08, 0.065); if (pose % 3 === 0) limb([L * 0.44, 1.32, 0.1], [L * 0.5, 1.82, 0.16], 0.065, 0.045); else limb([L * 0.44, 1.32, 0.1], [L * 0.2, 1.22, 0.3], 0.065, 0.045); limb([-L * 0.23, 1.55, 0], [-L * 0.36, 1.2, 0.04], 0.08, 0.065); limb([-L * 0.36, 1.2, 0.04], [-L * 0.24, 0.92, 0.2], 0.065, 0.05);
    limb([L * 0.2, 1.62, 0.12], [-L * 0.26, 1.0, 0.24], 0.07, 0.1); limb([-L * 0.26, 1.0, 0.2], [-L * 0.33, 0.25, 0.12], 0.1, 0.05); limb([L * 0.12, 0.95, 0.16], [L * 0.16, 0.35, 0.28], 0.13, 0.09); this.set(null, null, k);
  }
  urn(F, u, v, w, s = 1) { if (Builder.level > 1) return; const p = F(u, v, w); this.box(F, u - 0.24 * s, u + 0.24 * s, v, v + 0.3 * s, w - 0.24 * s, w + 0.24 * s, false, true); this.lathe(p[0], p[1] + 0.3 * s, p[2], [[0.12, 0], [0.09, 0.12], [0.3, 0.45], [0.33, 0.62], [0.2, 0.68], [0.24, 0.78], [0.08, 0.95], [0.05, 1.1], [0, 1.15]].map(q => [q[0] * s, q[1] * s]), 8); }
  ballOn(F, u, v, w, r) { if (Builder.level > 1) return; const p = F(u, v, w); this.lathe(p[0], p[1], p[2], [[r * 0.6, 0], [r * 0.35, r * 0.4]], 8); this.ball(p[0], p[1] + r * 1.3, p[2], r, 10); }
  scroll(F, u, v, s, dir = 1, w0 = 0, w1 = 0.3) { if (Builder.level > 1) return; // S volute buttress, tall side at u, foot toward dir
    const P = []; for (let i = 0; i <= 8; i++) { const t = i / 8; P.push([u + dir * s * (t * t * 0.9 + 0.08), v + s * 1.5 * (1 - t) ** 1.7 + 0.18 * s]); } const Q = dir > 0 ? [[u, v], [u + dir * s, v], ...P.slice().reverse(), [u, v + s * 1.7]] : [[u, v], [u, v + s * 1.7], ...P, [u + dir * s, v]]; this.poly(F, Q, w0, w1);
    for (const [a, b, r] of [[u + dir * s * 0.88, v + s * 0.2, s * 0.22], [u + dir * s * 0.16, v + s * 1.62, s * 0.18]]) this.arch(F, a, b, r * 0.35, r * 0.65, w0, w1 + 0.06, 8, PI, -PI);
  }
  cross(x, y, z, h = 1.2, F = null) { const G = F ?? frame([x + 1, z], [x, z], y); const u = F ? 0 : 1, f = (a, b, c) => { const q = G(u + a, 0, c), o = G(u, 0, 0); return [x + q[0] - o[0], y + b, z + q[2] - o[2]]; }; this.box(f, -0.04, 0.04, 0, h, -0.04, 0.04, false, true); this.box(f, -h * 0.28, h * 0.28, h * 0.62, h * 0.62 + 0.08, -0.04, 0.04, true, true); }
  /** modillions / dentils below a cornice */
  dentils(F, u0, u1, v, { w = 0.18, h = 0.2, d = 0.3, sp = 0.5, base = 0 } = {}) { if (Builder.level) return; const k = this.d; this.set(null, null, true); const n = Math.max(1, Math.round((u1 - u0) / sp)); for (let i = 0; i < n; i++) { const u = u0 + (u1 - u0) * (i + 0.5) / n; this.box(F, u - w / 2, u + w / 2, v, v + h, base, base + d); } this.set(null, null, k); }
  sign(F, uc, vc, w, W, H, r, glow = 0.8) { const k = [this.m, this.c, this.d]; this.set('sign', '#ffffff', false); this.uvRect(F, uc - W / 2, uc + W / 2, vc - H / 2, vc + H / 2, w, r, glow); this.set(...k); }
  clock(F, uc, vc, w, r, reg) { const k = this.c, d = this.d; this.c = hex('#1b1c1e'); this.arch(F, uc, vc, r * 0.97, r * 0.12, w - 0.1, w + 0.1, 24, PI, -PI); this.c = k; this.set(null, null, d); this.sign(F, uc, vc, w + 0.04, r * 2, r * 2, reg, 1); }
  /** buffers -> plain arrays per material, grouped for packing */
  parts(G) {
    const out = []; for (const [m, B] of this.bufs) { if (!B.k) continue; out.push({ m, n: B.n, k: B.k, p: B.p, no: B.no, uv: B.uv, c: B.c, ax: B.ax, ix: B.ix }); } return out;
  }
}
const avg = (p, j, m) => { const a = p[Math.max(0, j - 1)], b = p[Math.min(m - 1, j + 1)], dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; };
/** moulding reduced to an underside and a front */
/** a full circle: round windows keep their shape at level 1, which is what low quality shows close up */
/** a real corner (more than 35 degrees), not a step of a curve */
const isCorner = (P, i) => { const n = P.length, a = P[(i + n - 1) % n], p = P[i], b = P[(i + 1) % n], x = p[0] - a[0], y = p[1] - a[1], u = b[0] - p[0], v = b[1] - p[1]; return x * u + y * v < 0.82 * Math.hypot(x, y) * Math.hypot(u, v); };
const isRound = P => { const x = P.reduce((a, p) => a + p[0], 0) / P.length, y = P.reduce((a, p) => a + p[1], 0) / P.length, r = Math.hypot(P[0][0] - x, P[0][1] - y); return r > 0.25 && P.every(p => Math.abs(Math.hypot(p[0] - x, p[1] - y) - r) < 0.03 * r); };
/** mouldings of the coarse form: a few points of the profile. What reaches inward (rim of a basin, cap of a parapet, soffit) stays, otherwise one looks behind it */
const slim = p => { const s = slimOut(p), lo = Math.min(...p.map(q => q[0])), i = p.findIndex(q => q[0] === lo), top = Math.max(...p.map(q => q[1])); if (lo > -0.1 || Builder.level > 2) return s; if (!s) return Builder.level < 2 && p[0][0] !== lo || p.length === 2 || top - p[0][1] > 0.8 ? p : null; if (Builder.level > 1 || !i || p[i - 1][1] !== p[i][1]) return s; const a = s.filter(q => q[0] > 0.01 || q[1] < top - 1e-6), e = a.at(-1); if (!e || e[1] < top - 1e-6) a.push([p[i - 1][0], top]); a.push([lo, top]); if (p[i + 1] && top - p[i + 1][1] > 0.5) a.push(p[i + 1]); return a; };
const slimOut = p => { let k = 0; p.forEach((q, i) => { if (q[0] > p[k][0]) k = i; }); const m = p[k][0]; if (m < (Builder.level > 1 ? 0.3 : 0.1) && p[0][0] < 0.12) return null; const top = Math.max(...p.map(q => q[1])); let e = k; while (e + 1 < p.length && p[e + 1][0] >= m - 0.02) e++; return e > k ? [p[0], p[k], p[e], p.at(-1)[1] >= top - 1e-6 ? p.at(-1) : [0, top]].filter((q, i, a) => !i || q[0] !== a[i - 1][0] || q[1] !== a[i - 1][1]) : [p[0], p[k], p.at(-1)]; };
export const arc = (uc, vc, rx, ry, n, a0 = PI, a1 = 0) => Array.from({ length: n + 1 }, (_, i) => { const t = a0 + (a1 - a0) * i / n; return [uc + Math.cos(t) * rx, vc + Math.sin(t) * ry]; });
/** frame of a facade seen from outside: left end L, right end R (= ring edge q -> p for ring edge p -> q), v = 0 at y */
export function frame(L, R, y = 0) { const dx = R[0] - L[0], dz = R[1] - L[1], W = Math.hypot(dx, dz), ux = dx / W, uz = dz / W, wx = -uz, wz = ux; const F = (u, v, w) => [L[0] + ux * u + wx * w, y + v, L[1] + uz * u + wz * w]; F.W = W; F.L = L; F.R = R; F.y = y; return F; }
export const edge = (ring, i, y) => frame(ring[(i + 1) % ring.length], ring[i], y);
/** same frame moved: du along, dw outward, dv up */
export const shift = (F, du, dv, dw) => { const G = (u, v, w) => F(u + du, v + dv, w + dw); G.W = F.W; return G; };
export function offset(ring, d) {
  const n = ring.length; if (!d) return ring; return ring.map((p, i) => { const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1, n1x = (p[1] - a[1]) / l1, n1z = -(p[0] - a[0]) / l1, n2x = (b[1] - p[1]) / l2, n2z = -(b[0] - p[0]) / l2, k = d / Math.max(0.35, 1 + n1x * n2x + n1z * n2z); return [p[0] + (n1x + n2x) * k, p[1] + (n1z + n2z) * k]; });
}
export const superSquare = p => t => 1 / Math.pow(Math.abs(Math.cos(t)) ** p + Math.abs(Math.sin(t)) ** p, 1 / p);
export const CORNICE = (d, h) => [[0.03, 0], [d * 0.25, h * 0.12], [d * 0.3, h * 0.35], [d * 0.8, h * 0.5], [d * 0.85, h * 0.75], [d, h * 0.9], [d, h], [0, h + d * 0.12]];
export const STRING = (d, h) => [[0.02, 0], [d, h * 0.3], [d, h * 0.85], [0, h]];
/** Split a facade into n bays and call fn(i, u0, u1, uc) */
export const bays = (u0, u1, n, fn) => { const s = (u1 - u0) / n; for (let i = 0; i < n; i++) fn(i, u0 + s * i, u0 + s * (i + 1), u0 + s * (i + 0.5)); };
/** Storeys: floors = [{h, o(i,n)->opening rel. to floor, after(F,uc,v,o)}] on bays */
export function storeys(b, F, u0, u1, n, v, floors) {
  const M0 = b.m, C0 = b.c, D0 = b.d;
  for (const f of floors) { bays(u0, u1, n, (i, a, c, uc) => { const o = f.o?.(i, n); if (f.pre) f.pre(i); if (f.mat) b.set(f.mat, null); b.cell(F, a, c, v, v + f.h, o && { uc, ...o, v: v + o.v }); if (o && f.t) { b.set('plaster', f.tc ?? '#efece2', f.td ?? true); f.t(uc, v + o.v, o, i, n); b.set(M0, C0, D0); } }); v += f.h; } return v;
}
