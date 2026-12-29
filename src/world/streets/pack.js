// Compact file format for finished street geometry. tools/bake_streets.mjs writes it, streets.js reads it.
// Vertices are stored in first-use order as small differences to a prediction; heights are relative to the heightfield where that is shorter; normals are recomputed where possible.
import { normalAt } from './normal.js';
import { unpackField } from './field.js';
import { now, rest } from './pieces.js';
import { RUN } from '../../core/device.js';
export const VERSION = 5;
// q: steps per metre in x,z and in y; uv: 0 none, else steps per unit; m: uv runs in metres along the faces; rel: y relative to the heightfield
export const KINDS = {
  asphalt: { q: 128, y: 256, uv: 128, rel: 1 }, patch: { q: 256, y: 512, uv: 512, rel: 1 }, paving: { q: 128, y: 256, uv: 1024, rel: 1 }, soft: { q: 128, y: 256, uv: 8, rel: 1 }, kerb: { q: 128, y: 256, uv: 64, m: 1, rel: 1 }, line: { q: 256, y: 512, uv: 1024, rel: 1 }, decal: { q: 256, y: 512, uv: 4096, rel: 1 },
  concreteN: { q: 128, y: 256, uv: 64, m: 1 }, metalN: { q: 256, y: 512, uv: 0 }, metalT: { q: 256, y: 512, uv: 0 }, metalB: { q: 256, y: 512, uv: 0 }, concreteS: { q: 128, y: 256, uv: 64, m: 1 }, shadow: { q: 128, y: 128, uv: 0 },
  terrace: { q: 128, y: 128, uv: 64, m: 1 }, concrete: { q: 128, y: 256, uv: 64, m: 1 }, tunnel: { q: 256, y: 256, uv: 64, m: 1 }, stone: { q: 128, y: 128, uv: 64, m: 1 }, wall: { q: 128, y: 128, uv: 64, m: 1 }, rock: { q: 128, y: 128, uv: 64, m: 1 }, metal: { q: 256, y: 512, uv: 0 }, lamp: { q: 256, y: 256, uv: 0 }, fence: { q: 256, y: 256, uv: 64 }, far: { q: 64, y: 64, uv: 1, rel: 1 },
};
/** Distance levels per material: e0 = error (m) allowed close up with all borders kept, e1/e2 = errors of the two coarser levels; no entry = not drawn at that level. keep(vertex) filters what a level still shows, near(vertex) what level 0 shows (metalB: upright bars close up, two thin tubes behind that and on phones) */
export const LODS = {
  asphalt: { e0: 0.005, e1: 0.035, e2: 0.14 }, paving: { e0: 0.005, e1: 0.035, e2: 0.14 }, soft: { e0: 0.012, e1: 0.06, e2: 0.2 }, kerb: { e0: 0.003, free: 1, e1: 0.03 }, terrace: { e0: 0.004, e1: 0.05, e2: 0.2 }, stone: { e0: 0.002, e1: 0.05, e2: 0.2 }, wall: { e0: 0.002, e1: 0.05, e2: 0.2 }, rock: { e0: 0.005, e1: 0.08, e2: 0.3 },
  concrete: { e0: 0.002, e1: 0.03, e2: 0.15 }, concreteN: { e1: 0.05 }, concreteS: {}, metal: { e1: 0.012 }, metalT: {}, metalB: { near: v => v[8] > 254, e1: 0.0005, keep: v => v[8] < 255 }, metalN: { e0: 0.004, e1: 0.02 }, tunnel: { e1: 0.02, e2: 0.02 }, lamp: { e1: 0.02 }, fence: { e1: 0.02 }, line: { e0: 0.004, e1: 0.02, e2: 0.09, free: 1 },
  decal: { e0: 0.004, free: 1, e1: 0.02, e2: 0.08, keep: (v, K) => v[4] / K.uv > 0.2857 }, // paint only: covers and tactile slabs are close-up detail
  patch: { e0: 0.004, free: 1, e1: 0.03, keep: v => v[6] > 0 }, // trenches without the cracks
};
/** [x0, z0, x1, z1]: places where the coarser level of asphalt, paving and grass may not pull their common edge apart (a light gap on phones) */
export const TIGHT = [[44, -146, 74, -114]]; // tools/bake_streets.mjs adds the places along the circuits
/** what throws a shadow, and how exactly (m) */
const CAST = { stone: 0.03, wall: 0.03, terrace: 0.03, rock: 0.06, concrete: 0.03, metal: -1 };
const zig = v => (v << 1) ^ (v >> 31);
/** drop vertex data the shaders never read, so equal vertices can be merged */
function canon(key, u, v, c) {
  if (key === 'asphalt' && u > 3.9) return [u, v, c[0], c[1], c[2], c[3]];
  if (key === 'asphalt') return [u, c[3] < 254 ? v : 0, 0, 0, 0, c[3]];
  if (key === 'soft') return [u, 0, 0, u === 3 ? c[1] : 0, 0, c[3]];
  if (key === 'paving') return [u, v, c[0] > 114 ? 255 : 0, u > 12.5 ? c[1] : 0, u > 12.5 ? c[2] : 0, c[3]]; // 13, 14: direction of the street and distance to the kerb (tree_strips.js)
  if (key === 'shadow') return [0, 0, 255, 255, 255, 255];
  if (key === 'lamp') return [0, 0, 255, 255, 255, 255];
  return [u, v, c[0], c[1], c[2], c[3]];
}
const unit = (P, a, b, c, out) => { const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z); if (l < 1e-9) { out[0] = 0; out[1] = 1; out[2] = 0; return; } out[0] = x / l; out[1] = y / l; out[2] = z / l; };

/** order triangles so that each one mostly shares an edge with the one before */
function reorder(I) {
  const T = I.length / 3, E = new Map(), key = (a, b) => a * 4194304 + b; for (let t = 0; t < T; t++) for (let e = 0; e < 3; e++) E.set(key(I[t * 3 + e], I[t * 3 + (e + 1) % 3]), t * 3 + e);
  const done = new Uint8Array(T), out = new Uint32Array(I.length); let o = 0;
  for (let s = 0; s < T; s++) {
    if (done[s]) continue; const st = [s * 3 + 2];
    while (st.length) { // corner code: rotate so that the shared edge comes first
      const c = st.pop(), t = Math.floor(c / 3); if (done[t]) continue; done[t] = 1; const k = c % 3, a = I[t * 3 + (k + 1) % 3], b = I[t * 3 + (k + 2) % 3], d = I[t * 3 + k]; out[o++] = a; out[o++] = b; out[o++] = d;
      for (const [p, q] of [[b, d], [d, a]]) { const f = E.get(key(q, p)); if (f !== undefined && !done[Math.floor(f / 3)]) st.push(Math.floor(f / 3) * 3 + (f % 3 + 2) % 3); }
    }
  }
  return out;
}
export class Writer {
  constructor(meta, ground, simplifier = null) { this.simp = simplifier; this.shadow = null; this.m = meta; this.G = ground; this.s = { idx: [], pos: [], y: [], nf: [], nn: [], uv: [], cf: [], cc: [] }; this.head = []; this.cuts = []; this.err = { xz: 0, y: 0, n: 0 }; }
  int(st, v) { let z = zig(v) >>> 0; while (z > 127) { st.push(z & 127 | 128); z >>>= 7; } st.push(z); }
  add(name, soup) {
    const key = name.split('|')[0], K = KINDS[key], { m, G, s } = this, x0 = m.x0, z0 = m.z0; if (!soup.m) return;
    if (key === 'shadow' && this.shadow && this.shadow.map.get(name) !== soup) { // hill.js: goes into the caster of its block, flat parts with few triangles
      const [, i, j] = name.split('|'), sh = this.shadow.get('shadow', +i, +j), P = soup.P.slice(0, soup.n * 3), I = this.simp ? this.simp.simplify(soup.I.slice(0, soup.m), P, 3, 0, 0.2, ['ErrorAbsolute'])[0] : soup.I.slice(0, soup.m), map = new Map(), at = k => { let v = map.get(k); if (v === undefined) map.set(k, v = sh.vert(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], 0, 1, 0, 0, 0)); return v; }; for (let t = 0; t < I.length; t += 3) sh.tri(at(I[t]), at(I[t + 1]), at(I[t + 2])); this.hill = (this.hill ?? 0) + I.length / 3; return;
    }
    // quantise and merge
    const M = new Map(), re = new Uint32Array(soup.n), q = [], ground = ['asphalt', 'paving', 'soft', 'far'].includes(key);
    for (let i = 0; i < soup.n; i++) {
      const X = Math.round((soup.P[i * 3] - x0) * K.q), Z = Math.round((soup.P[i * 3 + 2] - z0) * K.q), h = K.rel ? G.heightAt(x0 + X / K.q, z0 + Z / K.q) : 0, own = K.rel && (ground || key === 'kerb') ? G.heightAt(soup.P[i * 3], soup.P[i * 3 + 2]) : h, flip = key === 'kerb' && Math.abs(own - h) > 6 /* rounding moved the point across the foot of a wall: against the ground there it would jump up or down by the height of the wall */, Y = Math.round((soup.P[i * 3 + 1] - (flip ? h : own)) * K.y); if (flip && globalThis.FLIPS) globalThis.FLIPS.push([key, x0 + X / K.q, z0 + Z / K.q, own - h]);
      const [u, v, r, g, b, a] = canon(key, soup.U[i * 2], soup.U[i * 2 + 1], soup.C.subarray(i * 4, i * 4 + 4)), t = [X, Y, Z, Math.round(u * K.uv), Math.round(v * K.uv), r, g, b, a, Math.round(soup.N[i * 4] / 1638), Math.round(soup.N[i * 4 + 1] / 1638), Math.round(soup.N[i * 4 + 2] / 1638)], k = t.join();
      let j = M.get(k); if (j === undefined) { M.set(k, j = q.length); t.nx = soup.N[i * 4] / 32767; t.ny = soup.N[i * 4 + 1] / 32767; t.nz = soup.N[i * 4 + 2] / 32767; q.push(t); } re[i] = j;
    }
    let I = []; for (let t = 0; t < soup.m; t += 3) { const a = re[soup.I[t]], b = re[soup.I[t + 1]], c = re[soup.I[t + 2]], A = q[a], B = q[b], C = q[c]; if (a === b || b === c || a === c) continue; const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2]; if (!K.rel && Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) === 0) continue; if (ground && ux * vz - uz * vx === 0 && uy === 0 && vy === 0) continue; I.push(a, b, c); }
    if (key === 'shadow' || !this.simp) { this.emit(name, key, K, q, ground ? reorder(I) : I, ground); return; }
    // ---- detail levels: 0 = as built, minus triangles that flat ground does not need; 1 and 2 = coarser, for the distance (see LODS)
    const pos = new Float32Array(q.length * 3); q.forEach((v, i) => { const x = v[0] / K.q, z = v[2] / K.q; pos[i * 3] = x; pos[i * 3 + 1] = v[1] / K.y + (K.rel ? G.heightAt(x0 + x, z0 + z) : 0); pos[i * 3 + 2] = z; });
    const simp = (J, err, lock) => { if (!J.length) return J; const r = this.simp.simplify(Uint32Array.from(J), pos, 3, 0, err, lock ? ['LockBorder', 'ErrorAbsolute'] : ['ErrorAbsolute'])[0]; return Array.from(r); }, L = LODS[key] ?? {}, day = ground && key !== 'far' && q.some(v => v[8] < 254);
    const near = L.near ? I.filter((_, t) => L.near(q[I[t - t % 3]])) : I, lod0 = L.e0 && !day ? simp(near, L.e0, !L.free) : near; let last = lod0.length; this.emit(name, key, K, q, ground ? reorder(lod0) : lod0, ground);
    // phones draw level 1 close up (THIN): where asphalt, paving and grass meet in these places, all keep the points of their common edge
    const tight = key === 'paving' || key === 'soft' || key === 'asphalt' ? TIGHT.filter(b => q.some(v => { const x = x0 + v[0] / K.q, z = z0 + v[2] / K.q; return x > b[0] && x < b[2] && z > b[1] && z < b[3]; })) : [], held = new Uint8Array(q.length);
    if (tight.length) { const E = new Map(), k2 = (a, b) => { const p = i => `${q[i][0]},${q[i][2]}`, s = p(a), t = p(b); return s < t ? `${s}|${t}` : `${t}|${s}`; }, each = f => { for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) f(I[t + e], I[t + (e + 1) % 3]); }; each((a, b) => E.set(k2(a, b), (E.get(k2(a, b)) ?? 0) + 1)); each((a, b) => { if (E.get(k2(a, b)) === 1) for (const i of [a, b]) { const x = x0 + q[i][0] / K.q, z = z0 + q[i][2] / K.q; if (tight.some(o => x > o[0] && x < o[2] && z > o[1] && z < o[3])) held[i] = 1; } }); }
    for (const n of [1, 2]) { if (!L[`e${n}`]) continue; let J = I; if (L.keep) { J = []; for (let t = 0; t < I.length; t += 3) if (L.keep(q[I[t]], K, n)) J.push(I[t], I[t + 1], I[t + 2]); } if (!J.length) continue; J = tight.length && n === 1 ? this.simp.simplifyWithAttributes(Uint32Array.from(J), pos, 3, new Float32Array(q.length), 1, [0], held, 0, L.e1, ['ErrorAbsolute'])[0] : simp(J, L[`e${n}`], false); J = Array.from(J); if (!J.length || (!L.keep && J.length > last * 0.82)) continue; last = J.length; this.emit(`${name}|${n}`, key, K, q, ground ? reorder(J) : J, ground); } // hardly any gain: the game keeps showing the finer one
    if (CAST[key] && this.shadow) { const J = CAST[key] > 0 ? simp(I, CAST[key], false) : I, [, i, j] = name.split('|'), sh = this.shadow.get('shadow', i >> 1, j >> 1), b = sh.n, map = new Map(), at = i => { let k = map.get(i); if (k === undefined) map.set(i, k = sh.vert(x0 + pos[i * 3], pos[i * 3 + 1], z0 + pos[i * 3 + 2], 0, 1, 0, 0, 0)); return k; }; void b; for (let t = 0; t < J.length; t += 3) sh.tri(at(J[t]), at(J[t + 1]), at(J[t + 2])); }
  }
  emit(name, key, K, q, I, ground) {
    const { m, G, s } = this, x0 = m.x0, z0 = m.z0; if (!I.length) return;
    { const c = this.cuts[this.cuts.length - 1]; if (!c || s.idx.length - c[1] > 1.2e6) this.cuts.push([this.head.length, s.idx.length, s.pos.length, s.y.length, s.nf.length, s.nn.length, s.uv.length, s.cf.length, s.cc.length]); } // points where a decode worker can start
    const id = new Int32Array(q.length).fill(-1), D = [], P = new Float32Array(q.length * 3), N = [0, 0, 0]; let hw = 0; const J = new Uint32Array(I.length);
    for (let t = 0; t < I.length; t += 3) {
      const fresh = [];
      for (let e = 0; e < 3; e++) {
        let i = id[I[t + e]]; if (i >= 0) { this.int(s.idx, hw - i); J[t + e] = i; continue; } s.idx.push(0); i = id[I[t + e]] = J[t + e] = hw++; const v = q[I[t + e]]; fresh.push([i, v]); D.push(v);
        const pr = predict(J, t, e, i, D, K, []); const w = v.slice(0, 5); if (K.m) for (const c of [3, 4]) if (Math.abs(w[c] - pr[c]) <= 1) w[c] = pr[c]; D[i] = Object.assign([...w, ...v.slice(5)], { nx: v.nx, ny: v.ny, nz: v.nz });
        this.int(s.pos, w[0] - pr[0]); this.int(s.pos, w[2] - pr[2]); this.int(s.y, w[1] - pr[1]); if (K.uv) { this.int(s.uv, w[3] - pr[3]); this.int(s.uv, w[4] - pr[4]); }
        const x = x0 + v[0] / K.q, z = z0 + v[2] / K.q; P[i * 3] = x; P[i * 3 + 1] = v[1] / K.y + (K.rel ? G.heightAt(x, z) : 0); P[i * 3 + 2] = z;
        const p = i ? D[i - 1] : [0, 0, 0, 0, 0, 0, 0, 0, 0]; if (p[5] === v[5] && p[6] === v[6] && p[7] === v[7] && p[8] === v[8]) s.cf.push(0); else { s.cf.push(1); s.cc.push(v[5], v[6], v[7], v[8]); }
      }
      if (!fresh.length) continue; unit(P, J[t], J[t + 1], J[t + 2], N); const f = [...N];
      for (const [i, v] of fresh) { const n = normalAt(G, P[i * 3], P[i * 3 + 2]), a = n[0] * v.nx + n[1] * v.ny + n[2] * v.nz, b = f[0] * v.nx + f[1] * v.ny + f[2] * v.nz; if (ground && a > 0.9995) s.nf.push(0); else if (b > 0.996) s.nf.push(1); else { s.nf.push(2); s.nn.push(Math.round(v.nx * 100) + 100, Math.round(v.ny * 100) + 100, Math.round(v.nz * 100) + 100); } }
    }
    this.head.push([name, hw, I.length]);
  }
  /** -> Uint8Array: length-prefixed JSON head, then the streams */
  finish(extra) {
    const S = Object.values(this.s).map(a => Uint8Array.from(a)), head = new TextEncoder().encode(JSON.stringify({ version: VERSION, soups: this.head, cuts: this.cuts, streams: S.map(a => a.length), ...extra })), out = new Uint8Array(4 + head.length + S.reduce((a, b) => a + b.length, 0)); new DataView(out.buffer).setUint32(0, head.length, true); out.set(head, 4); let o = 4 + head.length; for (const a of S) { out.set(a, o); o += a.length; } return out;
  }
}
function predict(J, t, e, i, D, K, o) {
  if (e === 2 && t >= 3) { // second triangle on a shared edge: complete the parallelogram
    const a = J[t], b = J[t + 1], p = J[t - 3], q = J[t - 2], r = J[t - 1]; let c = -1; if ((a === p || a === q || a === r) && (b === p || b === q || b === r)) c = p + q + r - a - b;
    if (c >= 0) { const A = D[a], B = D[b], C = D[c]; for (let k = 0; k < 5; k++) o[k] = A[k] + B[k] - C[k]; if (!K.m) { o[3] = A[3]; o[4] = A[4]; } return o; }
  }
  const j = e ? J[t + e - 1] : i - 1; if (j < 0) { o[0] = o[1] = o[2] = o[3] = o[4] = 0; return o; } const A = D[j]; for (let k = 0; k < 5; k++) o[k] = A[k]; return o;
}

/** Reads the head only. */
export function open(buf) { const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); let o = 4 + n; head.data = head.streams.map(l => { const a = new Uint8Array(buf, o, l); o += l; return a; }); return head; }

/** Calls each(name, {position, normal, uv, color, index, min, max}) for every soup; awaits pause() between them. */
/** whole arrays that nobody reads any more: their memory goes back now, not when the collector comes (as core/free.js, but this file also runs in the worker and in Node) */
export const giveBack = (...l) => { if (ArrayBuffer.prototype.transfer) for (const a of l) if (a.byteLength > 4096 && a.byteLength === a.buffer.byteLength) a.buffer.transfer(0); };
export async function decode(head, meta, G, each, pause) {
  const [idx, pos, ys, nf, nn, uvs, cf, cc] = head.data; let pi = 0, pp = 0, py = 0, pf = 0, pn = 0, pu = 0, pc = 0, pk = 0, shift, b, z;
  const { x0, z0 } = meta;
  for (const [name, n, m] of head.soups) {
    const key = name.split('|')[0], K = KINDS[key], I = n < 65536 ? new Uint16Array(m) : new Uint32Array(m), Q = new Int32Array(n * 5), P = new Float32Array(n * 3), N = new Int16Array(n * 4), U = new Float32Array(n * 2), C = new Uint8Array(n * 4), iq = 1 / K.q, iy = 1 / K.y, iu = K.uv ? 1 / K.uv : 0, rel = K.rel, km = K.m, f = [0, 0, 0]; let hw = 0, c0 = 0, c1 = 0, c2 = 0, c3 = 0;
    let ax = 1e9, ay = 1e9, az = 1e9, bx = -1e9, by = -1e9, bz = -1e9;
    for (let t = 0; t < m; t += 3) {
      const h0 = hw;
      for (let e = 0; e < 3; e++) {
        z = 0; shift = 0; do { b = idx[pi++]; z |= (b & 127) << shift; shift += 7; } while (b > 127); z = (z >>> 1) ^ -(z & 1);
        if (z) { I[t + e] = hw - z; continue; }
        const i = hw++, o = i * 5; I[t + e] = i; let A = -1, B = 0, c = -1;
        if (e === 2 && t >= 3) { A = I[t]; B = I[t + 1]; const p = I[t - 3], q = I[t - 2], r = I[t - 1]; if ((A === p || A === q || A === r) && (B === p || B === q || B === r)) c = p + q + r - A - B; }
        if (c >= 0) { A *= 5; B *= 5; c *= 5; Q[o] = Q[A] + Q[B] - Q[c]; Q[o + 1] = Q[A + 1] + Q[B + 1] - Q[c + 1]; Q[o + 2] = Q[A + 2] + Q[B + 2] - Q[c + 2]; if (km) { Q[o + 3] = Q[A + 3] + Q[B + 3] - Q[c + 3]; Q[o + 4] = Q[A + 4] + Q[B + 4] - Q[c + 4]; } else { Q[o + 3] = Q[A + 3]; Q[o + 4] = Q[A + 4]; } }
        else { A = e ? I[t + e - 1] : i - 1; if (A >= 0) { A *= 5; Q[o] = Q[A]; Q[o + 1] = Q[A + 1]; Q[o + 2] = Q[A + 2]; Q[o + 3] = Q[A + 3]; Q[o + 4] = Q[A + 4]; } }
        z = 0; shift = 0; do { b = pos[pp++]; z |= (b & 127) << shift; shift += 7; } while (b > 127); Q[o] += (z >>> 1) ^ -(z & 1);
        z = 0; shift = 0; do { b = pos[pp++]; z |= (b & 127) << shift; shift += 7; } while (b > 127); Q[o + 2] += (z >>> 1) ^ -(z & 1);
        z = 0; shift = 0; do { b = ys[py++]; z |= (b & 127) << shift; shift += 7; } while (b > 127); Q[o + 1] += (z >>> 1) ^ -(z & 1);
        if (iu) { z = 0; shift = 0; do { b = uvs[pu++]; z |= (b & 127) << shift; shift += 7; } while (b > 127); Q[o + 3] += (z >>> 1) ^ -(z & 1); z = 0; shift = 0; do { b = uvs[pu++]; z |= (b & 127) << shift; shift += 7; } while (b > 127); Q[o + 4] += (z >>> 1) ^ -(z & 1); U[i * 2] = Q[o + 3] * iu; U[i * 2 + 1] = Q[o + 4] * iu; }
        const x = x0 + Q[o] * iq, zz = z0 + Q[o + 2] * iq, y = Q[o + 1] * iy + (rel ? G.heightAt(x, zz) : 0); P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = zz; if (x < ax) ax = x; if (x > bx) bx = x; if (y < ay) ay = y; if (y > by) by = y; if (zz < az) az = zz; if (zz > bz) bz = zz;
        if (cf[pc++]) { c0 = cc[pk++]; c1 = cc[pk++]; c2 = cc[pk++]; c3 = cc[pk++]; } const k = i * 4; C[k] = c0; C[k + 1] = c1; C[k + 2] = c2; C[k + 3] = c3;
      }
      for (let i = h0, have = false; i < hw; i++) {
        const k = i * 4, w = nf[pf++]; if (w === 0) { const v = normalAt(G, P[i * 3], P[i * 3 + 2]); N[k] = v[0] * 32767; N[k + 1] = v[1] * 32767; N[k + 2] = v[2] * 32767; } else if (w === 1) { if (!have) { unit(P, I[t], I[t + 1], I[t + 2], f); have = true; } N[k] = f[0] * 32767; N[k + 1] = f[1] * 32767; N[k + 2] = f[2] * 32767; } else { const X = nn[pn++] - 100, Y = nn[pn++] - 100, Z = nn[pn++] - 100, l = 32767 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1); N[k] = X * l; N[k + 1] = Y * l; N[k + 2] = Z * l; }
      }
    }
    giveBack(Q); each(name, { P, N, U, C, I, min: [ax, ay, az], max: [bx, by, bz] }); await pause();
  }
}

/** Fingerprint of everything in the city file and the heightfield, so an outdated bake is never used. Only fields known to the bake are read (modules add their own at run time). */
export const fingerprint = (city, heights, fields = null) => now(fingerprintSteps(city, heights, fields));
/** the same in pieces */
export function* fingerprintSteps(city, heights, fields = null) {
  let h = 0x811c9dc5; const F = new Float64Array(1), W = new Uint32Array(F.buffer), mix = v => { h = Math.imul(h ^ v, 0x01000193); h ^= h >>> 15; }, out = {};
  const keys = (v, path) => { if (fields) return fields[path] ?? []; out[path] ??= []; const ks = Object.keys(v); for (const k of ks) if (!out[path].includes(k)) out[path].push(k); return ks; };
  const walk = (v, path) => {
    if (typeof v === 'number') { F[0] = v; mix(W[0]); mix(W[1]); } else if (typeof v === 'string') { for (let i = 0; i < v.length; i++) mix(v.charCodeAt(i)); mix(7); } else if (v === null || v === undefined || typeof v === 'boolean') mix(v ? 3 : 5);
    else if (Array.isArray(v)) { mix(v.length); for (const x of v) walk(x, path); }
    else { for (const k of keys(v, path)) { if (v[k] === undefined) continue; for (let i = 0; i < k.length; i++) mix(k.charCodeAt(i)); walk(v[k], `${path}.${k}`); } }
  };
  // the outer three levels of the city file with pauses: file, lists, entries
  const outer = function* (v, path, d) {
    if (!d || v === null || typeof v !== 'object') { walk(v, path); return; } let c = 0;
    if (Array.isArray(v)) { mix(v.length); for (const x of v) { yield* outer(x, path, d - 1); if ((++c & 31) === 0) yield; } return; }
    for (const k of keys(v, path)) { if (v[k] === undefined) continue; for (let i = 0; i < k.length; i++) mix(k.charCodeAt(i)); yield* outer(v[k], `${path}.${k}`, d - 1); if (d === 3) yield; }
  };
  yield* outer(city, '', 3); for (let i = 0; i < heights.length; i++) { mix(heights[i]); if ((i & 65535) === 65535) yield; } return { hash: h >>> 0, fields: out };
}

/** phones: these surfaces start with their second level (at most 6 cm off the first one; the wheels stand on core/ground.js, which stays as it is). It saves 117 MB on the card, and as much in memory while loading */
const THIN = /^(asphalt|paving|soft|kerb|line|patch)\|/;
function thinner(head) { if (!RUN.small) return () => true; const has = new Set(head.soups.map(s => s[0])); return n => { const [k, i, j, l] = n.split('|'); return +(l ?? 0) !== 0 || !THIN.test(n) || !has.has(`${k}|${i}|${j}|1`); }; }
/** Decodes in a few workers at once; each(name, arrays) is called on this thread. Resolves to the road field. Falls back to decode() when workers are not available. */
export async function decodeParallel(head, meta, G, give, pause, ctx = {}) {
  const want = thinner(head), each = (n, a) => { if (want(n)) give(n, a); };
  const fieldHere = () => unpackField(head.data[head.data.length - 1], head.field[0], head.field[1]), C = head.cuts, n = Math.min(C?.length ?? 0, 6, Math.max(1, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1)); if (n < 2 || typeof Worker === 'undefined') { await decode(head, meta, G, each, pause); return fieldHere(); }
  const size = c => c[1], end = size(C[C.length - 1]) + 1.2e6, groups = []; { let g = 0; for (let i = 0; i < C.length; i++) { const w = Math.min(n - 1, Math.floor(size(C[i]) / end * n)); if (w !== g || !groups.length) groups.push(i); g = w; } }
  const workers = [], got = []; let good = true, field = null; try {
    const jobs = [], add = p => { p.catch(() => {}); jobs.push(p); }; add(new Promise((ok, no) => { const w = new Worker(new URL('./decode_worker.js', import.meta.url), { type: 'module' }), f = head.data[head.data.length - 1].slice(); workers.push(w); w.onerror = e => no(new Error(e.message || 'field worker')); w.onmessage = e => { field = e.data; ok(); }; w.postMessage({ field: f, W: head.field[0], H: head.field[1] }, [f.buffer]); })); for (let k = 0; k < groups.length; k++) { if (RUN.lite) { await jobs[jobs.length - 1]; workers.pop()?.terminate(); } /* phones: one after another, each holds a copy of its part */ await rest(ctx); const c = groups[k]; add(new Promise((ok, no) => {
      const a = C[c], b = C[groups[k + 1]], data = head.data.slice(0, 8).map((d, i) => d.slice(a[i + 1], b ? b[i + 1] : d.length)), w = new Worker(new URL('./decode_worker.js', import.meta.url), { type: 'module' }); workers.push(w);
      w.onerror = e => no(new Error(e.message || 'decode worker')); w.onmessage = e => { got.push(...e.data.filter(q => want(q[0]))); ok(); };
      w.postMessage({ soups: head.soups.slice(a[0], b ? b[0] : undefined), data, meta, h: G.h, steps: G.steps ? { ...G.steps } : null }, data.map(d => d.buffer));
    })); } await Promise.all(jobs);
  } catch (e) { console.warn('[streets] decoding without workers:', e.message); good = false; } finally { for (const w of workers) w.terminate(); }
  if (!good) { await decode(head, meta, G, each, pause); return fieldHere(); } for (const [name, a] of got) each(name, a); return field;
}
