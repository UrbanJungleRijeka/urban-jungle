// landmarks.bin: one gzip block with ( u32 header length, JSON header ), one for the ornament heights, then two per landmark: the street level, and the other levels with the shadow caster. Last 12 bytes: zeros (so that a plain gunzip stops here), length of the first block, mark.
// Only the packed file stays in memory; a landmark's block is unpacked when it is needed and let go afterwards. Vertices lie column by column as differences to the one before (zigzag, low bytes then high bytes), columns of zeros are left out; indices are a meshopt stream.
// Geometry lies in a frame turned to the main facade. One 24-byte vertex: position u16 x 3, spare, aux u16 x 2, uv u16 x 2, normal i8 x 3 + 1 if the uv is stored (flat faces get theirs from position and normal), colour u8 x 4.
import * as THREE from 'three';
import { TILE, drain } from './tile.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { gunzipSync } from '../../../node_modules/three/examples/jsm/libs/fflate.module.js'; // by path: a new package import would make the running dev servers bundle again and reload open pages
export const VERSION = 5, MARK = 0x354d4c55, STRIDE = 24, RELIEF = 1024;

/** cheap fingerprint of what the models stand on */
export function stamp(city, ground) { let h = 2166136261; const f = v => { h = Math.imul(h ^ (v | 0), 16777619) >>> 0; }; for (const b of city.buildings) { f(b.id); f(b.ring.length); f(b.ring[0][0] * 50); f(b.ring[0][1] * 50); f(b.y0 * 50); } for (let x = -1300; x < 1300; x += 97) for (let z = -800; z < 760; z += 97) f(Math.round(ground.heightAt(x, z) * 10)); return h; }

const inflate = async u => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
export async function loadPack(url, ctx) {
  const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); const file = new Uint8Array(await r.arrayBuffer()), end = new DataView(file.buffer, file.length - 8); if (end.getUint32(4, true) !== MARK) throw new Error('old format');
  const hd = await inflate(file.subarray(0, end.getUint32(0, true))), h = JSON.parse(new TextDecoder().decode(hd.subarray(4, 4 + new DataView(hd.buffer).getUint32(0, true)))); if (h.v !== VERSION) throw new Error('old format'); if (h.stamp !== stamp(ctx.city, ctx.ground)) throw new Error('made for another map');
  await MeshoptDecoder.ready; h.file = file; h.base = end.getUint32(0, true); const q = await inflate(blob(h, h.relief)), N = RELIEF * RELIEF, H = new Float32Array(N), S = ctx.slice;
  for (let y = 0; y < RELIEF; y++) { if (y % 32 === 31 && S?.due) await S.rest(); let a = 0; for (let x = 0, i = y * RELIEF; x < RELIEF; x++, i++) { a = (a + (q[i] | q[N + i] << 8)) & 65535; H[i] = a / 8000; } } return [h, H];
}
const blob = (h, [o, l]) => h.file.subarray(h.base + o, h.base + o + l);
/** unpack block c of landmark p ahead of time (0 street level, 1 the rest); closePart lets it go again */
export async function openPart(h, p, c) { if (isOpen(p, c)) return; const w = p.wait ??= []; w[c] ??= inflate(blob(h, p.box[c])).then(u => { (p.raw ??= [])[c] = u; }).finally(() => { w[c] = null; }); await w[c]; }
export const closePart = (p, c) => { if (p.raw) p.raw[c] = null; }, isOpen = (p, c) => !p.box?.[c]?.[1] || !!p.raw?.[c];
/** one vertex buffer as columns: [which columns are there, bytes] */
export function planes(V, n) {
  const w = new Uint16Array(V.buffer, V.byteOffset, n * STRIDE / 2), out = []; let mask = 0;
  for (let c = 0; c < 8; c++) { const lo = new Uint8Array(n), hi = new Uint8Array(n); let a = 0, any = 0; for (let i = 0; i < n; i++) { const v = w[i * 12 + c], d = (v - a) & 65535, z = ((d << 1) ^ (d & 32768 ? 65535 : 0)) & 65535; a = v; any |= v; lo[i] = z; hi[i] = z >> 8; } if (any) { mask |= 1 << c; out.push(lo, hi); } }
  for (let c = 0; c < 8; c++) { const p = new Uint8Array(n); let any = 0; for (let i = 0; i < n; i++) any |= p[i] = V[i * STRIDE + 16 + c]; if (any) { mask |= 256 << c; out.push(p); } }
  const u = new Uint8Array(out.length * n); out.forEach((p, i) => u.set(p, i * n)); return [mask, u];
}
function* columns(src, o, mask, n, raw) {
  const w = new Uint16Array(raw.buffer);
  for (let c = 0; c < 8; c++) if (mask & 1 << c) { const e = o + n; for (let i = 0, j = c, a = 0; i < n; i++, j += 12) { const z = src[o + i] | src[e + i] << 8; a = a + ((z >>> 1) ^ -(z & 1)) & 65535; w[j] = a; } o += 2 * n; if (n > 16384) yield; }
  for (let c = 0; c < 8; c++) if (mask & 256 << c) { for (let i = 0, j = 16 + c; i < n; i++, j += STRIDE) raw[j] = src[o + i]; o += n; } yield;
}
/** geometry of one packed mesh q = {m, n, k, c: block, v: [offset, columns], i: [offset, length], uo: [u0, v0], us: uv scale} */
export const unpack = (...a) => drain(unpackSteps(...a));
export function* unpackSteps(h, q, p0, heightAt) {
  const { n, k } = q, raw = q.V ? q.V.slice() : new Uint8Array(n * STRIDE), g = new THREE.BufferGeometry(); let src = null; if (!q.V) { src = p0.raw?.[q.c]; if (!src) (p0.raw ??= [])[q.c] = src = gunzipSync(blob(h, p0.box[q.c])); yield* columns(src, q.v[0], q.v[1], n, raw); } const w = new Uint16Array(raw.buffer), W = STRIDE / 2, b8 = new Int8Array(raw.buffer); yield;
  const p = new Uint16Array(n * 4), ax = new Uint16Array(n * 2), uv = new Float32Array(n * 2), nc = new Uint32Array(raw.buffer), no = new Uint32Array(n), co = new Uint32Array(n);
  const spread = (a, e) => { for (let i = a, j = a * W; i < e; i++, j += W) { p[i * 4] = w[j]; p[i * 4 + 1] = w[j + 1]; p[i * 4 + 2] = w[j + 2]; ax[i * 2] = w[j + 4]; ax[i * 2 + 1] = w[j + 5]; uv[i * 2] = q.uo[0] + w[j + 6] * q.us; uv[i * 2 + 1] = q.uo[1] + w[j + 7] * q.us; no[i] = nc[i * 6 + 4]; co[i] = nc[i * 6 + 5]; } };
  for (let i = 0; i < n; i += 16384) { spread(i, Math.min(n, i + 16384)); yield; }
  if (q.m !== 'caster') { const C = new Map(); for (let i = 0; i < n; i += 2048) { derive(q, p0, i, Math.min(n, i + 2048), w, b8, uv, ax, heightAt, C); yield; } }
  g.setAttribute('position', new THREE.BufferAttribute(p, 4)); if (q.m !== 'caster') { g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(no.buffer), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(co.buffer), 4, true)); g.setAttribute('aux', new THREE.BufferAttribute(ax, 2, true)); }
  const s = n > 65535 || q.I ? 4 : 2, ib = q.I ? new Uint8Array(new Uint32Array(q.I).buffer) : new Uint8Array(k * s); if (!q.I) MeshoptDecoder.decodeIndexBuffer(ib, k, s, src.subarray(q.i[0], q.i[0] + q.i[1])); g.setIndex(new THREE.BufferAttribute(s === 4 ? new Uint32Array(ib.buffer) : new Uint16Array(ib.buffer), 1)); bounds(g, q); return g;
}
/** uv of flat faces and the height above the ground (aux.x), both left out of the file */
function derive(q, p0, from, to, w, b8, uv, ax, heightAt, C) {
  const s = p0.s, T = 1 / TILE[q.m], ca = Math.cos(p0.a), sa = Math.sin(p0.a), solid = q.m !== 'glass' && q.m !== 'shop' && q.m !== 'grime', W = STRIDE / 2;
  for (let i = from; i < to; i++) { const j = i * W, x = p0.o[0] + w[j] * s, y = p0.o[1] + w[j + 1] * s, z = p0.o[2] + w[j + 2] * s;
    if (!b8[i * STRIDE + 19]) { const nx = b8[i * STRIDE + 16] / 127, nz = b8[i * STRIDE + 18] / 127, h = Math.hypot(nx, nz); if (h < 0.35) { uv[i * 2] = x * T; uv[i * 2 + 1] = z * T; } else { uv[i * 2] = (x * nz - z * nx) / h * T; uv[i * 2 + 1] = y / h * T; } }
    if (solid) { const X = Math.round(p0.c[0] + ca * x - sa * z), Z = Math.round(p0.c[1] + sa * x + ca * z), k = (X + 4096) * 8192 + Z + 4096; let g = C.get(k); if (g === undefined) C.set(k, g = heightAt(X, Z)); ax[i * 2] = Math.max(0, Math.min(65535, (y - g + 2) * 1024)); } }
}
const bounds = (g, q) => { g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...q.bs), q.bs[3]); };

/** weld equal vertices and quantise: shared by the bake and by modelling at run time */
export function quantise(built) {
  const parts = []; for (const b of built.parts) { if (!b.lv[0]?.length) { console.warn('[landmarks] nothing modelled for', b.name); continue; } b.lv = Array.from({ length: 4 }, (_, l) => b.lv[l] ?? []);
    const bin = new Float64Array(360), c = [0, 0]; let cn = 0; for (const q of b.lv[0]) if (q.m === 'solid' || q.m === 'masonry' || q.m === 'brick' || q.m === 'opeka' || q.m === 'rubble') for (let i = 0; i < q.k; i += 3) { const a = q.ix[i], e = q.ix[i + 1], f = q.ix[i + 2], P = q.p, ux = P[e * 3] - P[a * 3], uy = P[e * 3 + 1] - P[a * 3 + 1], uz = P[e * 3 + 2] - P[a * 3 + 2], vx = P[f * 3] - P[a * 3], vy = P[f * 3 + 1] - P[a * 3 + 1], vz = P[f * 3 + 2] - P[a * 3 + 2], nx = uy * vz - uz * vy, nz = ux * vy - uy * vx, l = Math.hypot(nx, nz); if (l > 1e-4) bin[Math.floor((Math.atan2(nz, nx) / (Math.PI / 2) % 1 + 1) % 1 * 360) % 360] += l; c[0] += P[a * 3]; c[1] += P[a * 3 + 2]; cn++; }
    let bi = 0; bin.forEach((v, i) => { if (v > bin[bi]) bi = i; }); let sw = 0, sa2 = 0; for (const q of b.lv[0]) if (q.m === 'solid' || q.m === 'masonry') for (let i = 0; i < q.k; i += 3) { const a = q.ix[i], e = q.ix[i + 1], f = q.ix[i + 2], P = q.p, ux = P[e * 3] - P[a * 3], uy = P[e * 3 + 1] - P[a * 3 + 1], uz = P[e * 3 + 2] - P[a * 3 + 2], vx = P[f * 3] - P[a * 3], vy = P[f * 3 + 1] - P[a * 3 + 1], vz = P[f * 3 + 2] - P[a * 3 + 2], nx = uy * vz - uz * vy, nz = ux * vy - uy * vx, l = Math.hypot(nx, nz), t = (Math.atan2(nz, nx) / (Math.PI / 2) % 1 + 1) % 1 * 360; if (l > 0.02 && Math.floor(t) === bi) { sw += l; sa2 += l * t; } }
    const ang = sw ? sa2 / sw / 360 * Math.PI / 2 : 0, ca = Math.cos(ang), sa = Math.sin(ang), ctr = [Math.round(c[0] / Math.max(1, cn)), Math.round(c[1] / Math.max(1, cn))]; // local = R(-ang) (world - ctr)
    for (const L of b.lv) for (const q of L ?? []) for (let i = 0; i < q.n; i++) { const x = q.p[i * 3] - ctr[0], z = q.p[i * 3 + 2] - ctr[1]; q.p[i * 3] = ca * x + sa * z; q.p[i * 3 + 2] = -sa * x + ca * z; if (q.no) { const nx = q.no[i * 4], nz = q.no[i * 4 + 2]; q.no[i * 4] = Math.round(ca * nx + sa * nz); q.no[i * 4 + 2] = Math.round(-sa * nx + ca * nz); } }
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const L of b.lv) for (const q of L ?? []) for (let i = 0; i < q.n * 3; i++) { const v = q.p[i], a = i % 3; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
    const s = Math.max(0.004, Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 65535), mx = (lo[0] + hi[0]) / 2, mz = (lo[2] + hi[2]) / 2, out = { name: b.name, a: ang, c: ctr, x: ctr[0] + ca * mx - sa * mz, z: ctr[1] + sa * mx + ca * mz, r: Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) / 2, o: lo, s, lv: [] };
    b.lv.forEach((L, l) => { if (l === 3) L = L.length ? [merge(L)] : []; out.lv[l] = L.map(q => pack(q, lo, s)); }); parts.push(out);
  } return parts;
}
function merge(L) { let n = 0, k = 0; for (const q of L) { n += q.n; k += q.k; } const p = new Float32Array(n * 3), ix = new Uint32Array(k); n = k = 0; for (const q of L) { p.set(q.p.subarray(0, q.n * 3), n * 3); for (let i = 0; i < q.k; i++) ix[k++] = q.ix[i] + n; n += q.n; } return { m: 'caster', n, k, p, ix, no: null }; }
function pack(q, lo, s) {
  let u0 = 1e9, v0 = 1e9, u1 = -1e9, v1 = -1e9; if (q.no) for (let i = 0; i < q.n; i++) if (q.no[i * 4 + 3]) { const u = q.uv[i * 2], v = q.uv[i * 2 + 1]; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; } if (u0 > 1e8) u0 = v0 = u1 = v1 = 0;
  const us = Math.max(u1 - u0, v1 - v0, 1e-6) / 65535, W = STRIDE / 2, w = new Uint16Array(W), d = new Uint32Array(w.buffer), b8 = new Int8Array(w.buffer), c8 = new Uint8Array(w.buffer), out = new Uint32Array(q.n * 6), size = 1 << Math.ceil(Math.log2(q.n * 2 + 2)), tab = new Int32Array(size).fill(-1), map = new Uint32Array(q.n); let n = 0;
  for (let i = 0; i < q.n; i++) {
    for (let a = 0; a < 3; a++) w[a] = Math.round((q.p[i * 3 + a] - lo[a]) / s); if (q.no) { const xu = q.no[i * 4 + 3], pn = q.m === 'glass' || q.m === 'shop'; w[4] = pn ? q.ax[i * 2] : 0; w[5] = q.ax[i * 2 + 1]; w[6] = xu ? Math.round((q.uv[i * 2] - u0) / us) : 0; w[7] = xu ? Math.round((q.uv[i * 2 + 1] - v0) / us) : 0; b8[19] = xu; for (let a = 0; a < 3; a++) b8[16 + a] = q.no[i * 4 + a]; for (let a = 0; a < 4; a++) c8[20 + a] = q.c[i * 4 + a]; }
    let h = 0; for (let a = 0; a < 6; a++) { h = Math.imul(h ^ d[a], 0x5bd1e995); h ^= h >>> 15; } h = Math.imul(h ^ h >>> 13, 0x9E3779B1); h = (h ^ h >>> 16) & (size - 1);
    for (;; h = (h + 1) & (size - 1)) { const e = tab[h]; if (e < 0) { tab[h] = n; out.set(d, n * 6); map[i] = n++; break; } let a = 0; while (a < 6 && out[e * 6 + a] === d[a]) a++; if (a === 6) { map[i] = e; break; } }
  }
  const ix = new Uint32Array(q.k); let k = 0; for (let i = 0; i < q.k; i += 3) { const a = map[q.ix[i]], b = map[q.ix[i + 1]], c = map[q.ix[i + 2]]; if (a !== b && b !== c && a !== c) { ix[k++] = a; ix[k++] = b; ix[k++] = c; } }
  const V = new Uint16Array(out.buffer, 0, n * W), mn = [65535, 65535, 65535], mx = [0, 0, 0]; for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { const v = V[i * W + a]; if (v < mn[a]) mn[a] = v; if (v > mx[a]) mx[a] = v; } const c = mn.map((v, a) => (v + mx[a]) / 2);
  return { m: q.m, n, k, V: new Uint8Array(out.buffer, 0, n * STRIDE), I: ix.subarray(0, k), uo: [u0, v0], us, bs: [...c, Math.hypot(...mx.map((v, a) => (v - mn[a]) / 2))] };
}
/** modelled at run time: same data without compression */
export function fromBuild(built) { return { parts: quantise(built), skip: built.skip, list: built.list, colliders: built.colliders, lamps: built.lamps }; }
