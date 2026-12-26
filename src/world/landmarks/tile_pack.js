// Landmarks of a phone as pieces that come and go (docs/TILES.md): what tools/bake_landmark_tiles.mjs writes and the worker reads. No three.js and no page in here.
// One piece = the middle level of one landmark, never cut. A file holds the landmarks whose middle lies in the same 2 x 2 tiles. The numbers are those of landmarks.bin; only the index list is packed in another way, so that no meshopt decoder has to run in the worker.
import { TILE } from './tile.js';
export const MAGIC = 0x31544a55, SIDE = 2, CELL = 96, STRIDE = 24; // "UJT1"
export const fileOf = (I, J) => `data/tiles/l_${I}_${J}.bin`, BASE_FILE = 'data/landmarks_base.bin';
/** what the sun can throw a shadow with: these come first in a piece, so that one run of the index list is the shadow caster */
export const CASTS = ['solid', 'masonry', 'brick', 'opeka', 'rubble', 'stripeB', 'stripeR', 'tiles', 'copper', 'lead'];
/** not on phones: the carved ornament (448 points in the whole middle level) would need its height map */
export const LEFT_OUT = new Set(['orn', 'grime', 'caster']);
/** attributes on the card, for Room in core/tiles.js: position, normal, uv, colour, aux (height above the ground and look, or size of the pane) */
export const FORM = { position: ['FLOAT', 3, 4, false, 'P'], normal: ['BYTE', 4, 1, true, 'N'], uv: ['SHORT', 2, 2, true, 'U'], color: ['UNSIGNED_BYTE', 4, 1, true, 'C'], aux: ['UNSIGNED_SHORT', 2, 2, true, 'A'] }, BYTES = 28;
/** uv on the card: 16 bits for -span..span, multiplied out again in the vertex shader (materialSteps). Walls: 1/512 of a picture, 6 to 8 mm; panes, signs and jets: 1/16384 */
export const span = key => key === 'glass' || key === 'shop' || key === 'sign' || key === 'jet' ? 2 : 64;
/** the coarse stand-in of the whole city, one run per landmark; drawn with farMaterial() of buildings/far.js: rgb = square root of the linear colour, alpha 255 = glass */
export const FAR_FORM = { position: ['FLOAT', 3, 4, false, 'P'], normal: ['BYTE', 4, 1, true, 'N'], color: ['UNSIGNED_BYTE', 4, 1, true, 'C'] }, FAR_BYTES = 20;

/** list: [{ name, ..., gz }] -> bytes of a file */
export function writeBlock(stamp, list) {
  let at = 0; const dir = list.map(({ gz, ...e }) => { const o = { ...e, at, n: gz.length }; at += gz.length; return o; }), h = new TextEncoder().encode(JSON.stringify(dir)), out = new Uint8Array(12 + h.length + at), v = new DataView(out.buffer);
  v.setUint32(0, MAGIC, true); v.setUint32(4, stamp, true); v.setUint32(8, h.length, true); out.set(h, 12); let o = 12 + h.length; for (const { gz } of list) { out.set(gz, o); o += gz.length; } return out;
}
export function readBlock(buf, stamp) {
  const v = new DataView(buf); if (buf.byteLength < 12 || v.getUint32(0, true) !== MAGIC) throw new Error('not a tile file'); if (v.getUint32(4, true) !== stamp) throw new Error('tile of another version');
  const n = v.getUint32(8, true); if (12 + n > buf.byteLength) throw new Error('tile file cut short'); const dir = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, n))); if (dir.some(e => 12 + n + e.at + e.n > buf.byteLength)) throw new Error('tile file cut short'); return { buf, base: 12 + n, dir };
}
/** index list as distance to the highest number so far, 7 bits a byte */
export function packIndex(ix) { const out = []; let top = 0; for (const i of ix) { let d = top - i; if (d < 0) throw new Error('points are not in the order of their use'); if (!d) top++; while (d > 127) { out.push(d & 127 | 128); d >>>= 7; } out.push(d); } return Uint8Array.from(out); }
function readIndex(src, o, I, at, k, v0) { let top = 0; for (let j = 0; j < k; j++) { let d = 0, s = 0, b; do { b = src[o++]; d |= (b & 127) << s; s += 7; } while (b > 127); I[at + j] = v0 + top - d; if (!d) top++; } return o; }
/** columns of differences back to points of 24 bytes (written by planes() in pack.js) */
function columns(src, o, mask, n) {
  const w = new Uint16Array(n * STRIDE / 2), raw = new Uint8Array(w.buffer);
  for (let c = 0; c < 8; c++) if (mask & 1 << c) { const e = o + n; for (let i = 0, j = c, a = 0; i < n; i++, j += 12) { const z = src[o + i] | src[e + i] << 8; a = a + ((z >>> 1) ^ -(z & 1)) & 65535; w[j] = a; } o += 2 * n; }
  for (let c = 0; c < 8; c++) if (mask & 256 << c) { for (let i = 0, j = 16 + c; i < n; i++, j += STRIDE) raw[j] = src[o + i]; o += n; }
  return [w, o];
}
/** Faces whose uv lie beyond -R..R move by whole pictures, all faces that hang together by the same step: nothing of it can be seen. -> how many cannot fit (the bake then stops) */
function shift(t, I, s, k, v0, R) {
  let out = false; for (let i = 0; i < t.length && !out; i++) out = Math.abs(t[i]) > R; if (!out) return 0; const n = t.length / 2, p = new Int32Array(n).map((_, i) => i), top = i => { while (p[i] !== i) i = p[i] = p[p[i]]; return i; }; let bad = 0;
  for (let j = s; j < s + k; j += 3) { const a = top(I[j] - v0); p[top(I[j + 1] - v0)] = a; p[top(I[j + 2] - v0)] = a; }
  for (let f = 0; f < 2; f++) { const lo = new Float32Array(n).fill(1e9), hi = new Float32Array(n).fill(-1e9); for (let i = 0; i < n; i++) { const r = top(i), v = t[i * 2 + f]; if (v < lo[r]) lo[r] = v; if (v > hi[r]) hi[r] = v; } for (let i = 0; i < n; i++) if (p[i] === i && hi[i] - lo[i] > 2 * R - 1) bad++; for (let i = 0; i < n; i++) { const r = top(i); if (lo[r] < -R || hi[r] > R) t[i * 2 + f] -= Math.round((lo[r] + hi[r]) / 2); } }
  return bad;
}
/** raw = the unpacked part, e = its entry { a, c, o, s (frame of the landmark), q: [[material, points, indices, columns, u0, v0, uv scale] ...] } -> { nv, ni, P, N, U, C, A, I, subs: [{ key, v, n, s, m, min, max }], cast: the same for the shadow or null } */
export function decode(raw, e, G) {
  let nv = 0, ni = 0; for (const q of e.q) { nv += q[1]; ni += q[2]; } const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), U = new Int16Array(nv * 2), C = new Uint8Array(nv * 4), A = new Uint16Array(nv * 2), I = new Uint32Array(ni), subs = [], ca = Math.cos(e.a), sa = Math.sin(e.a), H = new Map(); let o = 0, v0 = 0, s0 = 0, wide = 0;
  for (const [key, n, k, mask, u0, w0, us] of e.q) {
    let w; [w, o] = columns(raw, o, mask, n); o = readIndex(raw, o, I, s0, k, v0); const b = new Int8Array(w.buffer), c = new Uint8Array(w.buffer), T = 1 / TILE[key], solid = key !== 'glass' && key !== 'shop', min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9], t = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const j = i * 12, m = i * STRIDE + 16, v = v0 + i, x = e.o[0] + w[j] * e.s, y = e.o[1] + w[j + 1] * e.s, z = e.o[2] + w[j + 2] * e.s, X = e.c[0] + ca * x - sa * z, Z = e.c[1] + sa * x + ca * z, nx = b[m], nz = b[m + 2];
      P[v * 3] = X; P[v * 3 + 1] = y; P[v * 3 + 2] = Z; N[v * 4] = Math.round(ca * nx - sa * nz); N[v * 4 + 1] = b[m + 1]; N[v * 4 + 2] = Math.round(sa * nx + ca * nz); for (let f = 0; f < 4; f++) C[v * 4 + f] = c[m + 4 + f];
      if (b[m + 3]) { t[i * 2] = u0 + w[j + 6] * us; t[i * 2 + 1] = w0 + w[j + 7] * us; } else { const lx = nx / 127, lz = nz / 127, h = Math.hypot(lx, lz); if (h < 0.35) { t[i * 2] = x * T; t[i * 2 + 1] = z * T; } else { t[i * 2] = (x * lz - z * lx) / h * T; t[i * 2 + 1] = y / h * T; } }
      A[v * 2] = w[j + 4]; A[v * 2 + 1] = w[j + 5]; if (solid) { const gx = Math.round(X), gz = Math.round(Z), q = (gx + 4096) * 8192 + gz + 4096; let g = H.get(q); if (g === undefined) H.set(q, g = G.heightAt(gx, gz)); A[v * 2] = Math.max(0, Math.min(65535, (y - g + 2) * 1024)); }
      for (let f = 0; f < 3; f++) { const p = P[v * 3 + f]; if (p < min[f]) min[f] = p; if (p > max[f]) max[f] = p; }
    }
    const R = span(key); wide += shift(t, I, s0, k, v0, R); for (let i = 0; i < n * 2; i++) U[v0 * 2 + i] = Math.max(-32767, Math.min(32767, Math.round(t[i] / R * 32767)));
    subs.push({ key, v: v0, n, s: s0, m: k, min, max }); v0 += n; s0 += k;
  }
  const L = subs.filter(s => CASTS.includes(s.key)), z = L.at(-1), cast = z ? { v: 0, n: z.v + z.n, s: 0, m: z.s + z.m, min: [0, 1, 2].map(f => Math.min(...L.map(s => s.min[f]))), max: [0, 1, 2].map(f => Math.max(...L.map(s => s.max[f]))) } : null;
  return { nv, ni, P, N, U, C, A, I, subs, cast, wide };
}
const inflate = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
/** the memory of a whole array goes back at once (as core/free.js, which the worker does not load) */
const drop = u => { try { u.buffer.transfer?.(0); } catch { /* the collector comes later */ } };
/** one landmark of a file that readBlock() has opened */
export async function unpack(B, name, G) { const e = B.dir.find(e => e.name === name); if (!e) throw new Error('no such landmark'); const raw = await inflate(new Uint8Array(B.buf, B.base + e.at, e.n)), q = decode(raw, e, G); drop(raw); return q; }
export const arrays = q => [q.P, q.N, q.U, q.C, q.A, q.I];
/** landmarks_base.bin: gzip of (u32 length of the list, the list, far version). -> the list, with far = { nv, ni, P, N, C, I, runs: [{ name, v, n, s, m, min, max }] } */
export async function readBase(buf) {
  const raw = await inflate(new Uint8Array(buf)), n = new DataView(raw.buffer).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + n))), F = h.far, P = new Float32Array(F.nv * 3), N = new Int8Array(F.nv * 4), C = new Uint8Array(F.nv * 4), I = new Uint32Array(F.ni), runs = []; let o = 4 + n, v = 0, s = 0;
  for (const [name, k, m, x, y, z, u] of F.q) {
    const at = [x, y, z], min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9]; for (let f = 0; f < 3; f++) { let a = 0; for (let i = 0; i < k; i++) { const d = raw[o + i] | raw[o + k + i] << 8; a = a + ((d >>> 1) ^ -(d & 1)) & 65535; const p = P[(v + i) * 3 + f] = at[f] + a * u; if (p < min[f]) min[f] = p; if (p > max[f]) max[f] = p; } o += 2 * k; }
    for (let f = 0; f < 3; f++) { for (let i = 0; i < k; i++) N[(v + i) * 4 + f] = raw[o + i]; o += k; } for (let f = 0; f < 4; f++) { for (let i = 0; i < k; i++) C[(v + i) * 4 + f] = raw[o + i]; o += k; } o = readIndex(raw, o, I, s, m, v); runs.push({ name, v, n: k, s, m, min, max }); v += k; s += m;
  }
  h.far = { nv: F.nv, ni: F.ni, P, N, C, I, runs }; drop(raw); return h;
}
