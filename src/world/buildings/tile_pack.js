// The houses as tiles: what tools/bake_houses.mjs writes and the worker unpacks (contract: docs/TILES.md). No three.js and no page here, it also runs in the worker and in Node.
// A part holds the finished near houses of one 96 m tile: walls and mouldings (one run of vertices), roofs, the rows of the wall styles they use (numbered from 0) and the relief parts of details.js, cell by cell.
// Lengths are kept in 1/1024 m, everything else bit for bit. A polygon is written once: its corners as steps from corner to corner, its normal and its style only once.
export const Q = 1024;
class Out { constructor() { this.b = new Uint8Array(4096); this.n = 0; } u(v) { v >>>= 0; if (this.n + 5 > this.b.length) { const b = new Uint8Array(this.b.length * 2); b.set(this.b); this.b = b; } while (v > 127) { this.b[this.n++] = v & 127 | 128; v >>>= 7; } this.b[this.n++] = v; } z(v) { this.u(v << 1 ^ v >> 31); } get done() { return this.b.slice(0, this.n); } }
class In { constructor(b) { this.b = b; this.n = 0; } u() { let v = 0, k = 0, c; do { c = this.b[this.n++]; v |= (c & 127) << k; k += 7; } while (c > 127); return v >>> 0; } z() { const v = this.u(); return v >>> 1 ^ -(v & 1); } }
/** polygons of a buffer whose triangles are fans (facade.js Buf): the number of corners of each */
function fans(idx, n) { const K = []; let v = 0, i = 0; while (v < n) { let k = 2; while (i < idx.length && idx[i] === v && idx[i + 1] === v + k - 1 && idx[i + 2] === v + k) { i += 3; k++; } if (k < 3) throw new Error('not a fan'); K.push(k); v += k; } if (i !== idx.length || v !== n) throw new Error('triangles left'); return K; }
/** one run of polygons -> streams. P positions, N normals (nk numbers each, one normal per polygon), extra: whole numbers per corner [array, how many], per: whole numbers per polygon */
function writeRun({ P, N, nk, idx, n, extra, per }, o) {
  const [ox, oy, oz] = o, shape = new Out(), pos = new Out(), norm = new Out(), ex = extra.map(() => new Out()), pe = per.map(() => new Out()), q = v => Math.round(v * Q), last = [0, 0, 0], le = extra.map(([, k]) => new Array(k).fill(0)), lp = per.map(() => 0), le0 = extra.map(([, k]) => new Array(k).fill(0)), first = [0, 0, 0]; let v = 0;
  for (const k of fans(idx, n)) {
    shape.u(k); for (let c = 0; c < 3; c++) norm.u(N[v * nk + c] & 255); for (let i = 1; i < k; i++) for (let c = 0; c < 3; c++) if (N[(v + i) * nk + c] !== N[v * nk + c]) throw new Error('a polygon with two normals'); per.forEach((a, j) => { pe[j].z(a[v] - lp[j]); lp[j] = a[v]; for (let i = 1; i < k; i++) if (a[v + i] !== a[v]) throw new Error('a polygon with two styles'); });
    for (let i = 0; i < k; i++) { const a = (v + i) * 3, w = [q(P[a] - ox), q(P[a + 1] - oy), q(P[a + 2] - oz)], from = i ? last : first; for (let c = 0; c < 3; c++) pos.z(w[c] - from[c]); for (let c = 0; c < 3; c++) { last[c] = w[c]; if (!i) first[c] = w[c]; } extra.forEach(([A, m], j) => { const f = i ? le[j] : le0[j]; for (let c = 0; c < m; c++) { const x = A[(v + i) * m + c]; ex[j].z(x - f[c]); le[j][c] = x; if (!i) le0[j][c] = x; } }); }
    v += k; }
  return [shape, pos, norm, ...ex, ...pe].map(s => s.done);
}
/** into: { P, N, extra: [[array, how many]], per: [array], I }, filled from vertex v and index s on; returns the smallest and largest corner */
function readRun(S, nv, o, into, v, s) {
  const [shape, pos, norm, ...rest] = S.map(b => new In(b)), { P, N, I, extra, per } = into, [ox, oy, oz] = o, ne = extra.length, lp = per.map(() => 0), le = extra.map(([, k]) => new Array(k).fill(0)), le0 = extra.map(([, k]) => new Array(k).fill(0)), end = v + nv, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let fx = 0, fy = 0, fz = 0;
  while (v < end) {
    const k = shape.u(), n0 = norm.u() << 24 >> 24, n1 = norm.u() << 24 >> 24, n2 = norm.u() << 24 >> 24; let x = fx, y = fy, z = fz; for (let j = 0; j < per.length; j++) lp[j] += rest[ne + j].z();
    for (let i = 0; i < k; i++) { x += pos.z(); y += pos.z(); z += pos.z(); if (!i) { fx = x; fy = y; fz = z; } const a = (v + i) * 3, X = ox + x / Q, Y = oy + y / Q, Z = oz + z / Q; P[a] = X; P[a + 1] = Y; P[a + 2] = Z; if (X < lo[0]) lo[0] = X; if (X > hi[0]) hi[0] = X; if (Y < lo[1]) lo[1] = Y; if (Y > hi[1]) hi[1] = Y; if (Z < lo[2]) lo[2] = Z; if (Z > hi[2]) hi[2] = Z;
      const m = (v + i) * 4; N[m] = n0; N[m + 1] = n1; N[m + 2] = n2; for (let j = 0; j < ne; j++) { const [A, c, d] = extra[j], f = le[j], g = le0[j]; for (let e = 0; e < c; e++) { const w = (i ? f[e] : g[e]) + rest[j].z(); f[e] = w; if (!i) g[e] = w; A[(v + i) * c + e] = d ? w / d : w; } } for (let j = 0; j < per.length; j++) per[j][v + i] = lp[j]; }
    for (let i = 2; i < k; i++) { I[s++] = v; I[s++] = v + i - 1; I[s++] = v + i; } v += k; }
  return { v, s, min: lo, max: hi };
}
const flip = (b, w, back) => { const n = b.length / w, o = new Uint8Array(b.length); for (let i = 0; i < n; i++) for (let c = 0; c < w; c++) if (back) o[i * w + c] = b[c * n + i]; else o[c * n + i] = b[i * w + c]; return o; };      // the same byte of all rows side by side: packs better
/** runs: { wall, trim, roof } as buffers of facade.js (small form), styles: Uint32Array of all styles of the city, cells: [{ x, z, r, d: { kind: Float32Array(8 n) } }] -> { data: [Uint8Array ...] } */
export function writeTile({ wall, trim, roof, styles, cells, o }) {
  const rows = new Map(), own = b => { const S = new Int32Array(b.n); for (let i = 0; i < b.n; i++) { const id = b.a[3][i]; let k = rows.get(id); if (k === undefined) rows.set(id, k = rows.size); S[i] = k; } return S; }, W = b => writeRun({ P: b.a[0], N: b.a[1], nk: 4, idx: b.idx, n: b.n, extra: [[b.a[2], 4], [b.a[4], 2]], per: [own(b)] }, o), data = [], head = { o, nv: [wall.n, trim.n, roof.n], ni: [wall.idx.length, trim.idx.length, roof.idx.length], cells: [], kinds: [] };
  data.push(...W(wall), ...W(trim)); const uv = new Int32Array(roof.n * 2), C = roof.a[3], col = new Int32Array(roof.n); for (let i = 0; i < roof.n * 2; i++) uv[i] = Math.round(roof.a[2][i] * Q); for (let i = 0; i < roof.n; i++) col[i] = C[i * 4] | C[i * 4 + 1] << 8 | C[i * 4 + 2] << 16 | (C[i * 4 + 3] >> 1) << 24;      // the fourth byte is the kind, kind / 4 * 255: halved it still tells all five apart
  const cols = [...new Set(col)], at = new Map(cols.map((c, i) => [c, i])); head.cols = cols; data.push(...writeRun({ P: roof.a[0], N: roof.a[1], nk: 3, idx: roof.idx, n: roof.n, extra: [[uv, 2]], per: [col.map(c => at.get(c))] }, o));
  const st = new Uint32Array(rows.size * 16); for (const [id, k] of rows) st.set(styles.subarray(id * 16, id * 16 + 16), k * 16); head.styles = rows.size; data.push(flip(new Uint8Array(st.buffer), 64));
  // relief parts: place in 1/1024 m, the other five numbers out of a list of all that occur
  const kinds = head.kinds, vals = new Map(), F = new Float32Array(1), pos = new Out(), num = new Out(), last = [0, 0, 0], q = v => Math.round(v * Q); for (const c of cells) { const L = []; for (const [k, a] of Object.entries(c.d)) { let n = kinds.indexOf(k); if (n < 0) n = kinds.push(k) - 1; L.push(n, a.length / 8); for (let i = 0; i < a.length; i += 8) { const w = [q(a[i] - o[0]), q(a[i + 1] - o[1]), q(a[i + 2] - o[2])]; for (let e = 0; e < 3; e++) { pos.z(w[e] - last[e]); last[e] = w[e]; } for (let e = 3; e < 8; e++) { F[0] = a[i + e]; let id = vals.get(F[0]); if (id === undefined) vals.set(F[0], id = vals.size); num.u(id); } } } head.cells.push([+c.x.toFixed(2), +c.z.toFixed(2), +c.r.toFixed(2), L]); }
  data.push(pos.done, num.done, flip(new Uint8Array(Float32Array.from(vals.keys()).buffer), 4)); const h = new TextEncoder().encode(JSON.stringify(head)); return { data: [h, ...data], styles: rows.size };
}
/** the opposite: { walls: { nv, ni, P, N, U, S, E, I, subs }, roof: { nv, ni, P, N, U, C, I, subs }, styles: Uint32Array, cells } */
export function readTile(D) {
  const h = JSON.parse(new TextDecoder().decode(D[0])), o = h.o, [a, b, c] = h.nv, [ia, ib, ic] = h.ni, walls = { nv: a + b, ni: ia + ib, P: new Float32Array((a + b) * 3), N: new Int8Array((a + b) * 4), U: new Int16Array((a + b) * 4), S: new Float32Array(a + b), E: new Int16Array((a + b) * 2), I: new Uint32Array(ia + ib), subs: [] }, into = { P: walls.P, N: walls.N, I: walls.I, extra: [[walls.U, 4], [walls.E, 2]], per: [walls.S] };
  const r1 = readRun(D.slice(1, 7), a, o, into, 0, 0), r2 = b ? readRun(D.slice(7, 13), b, o, into, a, ia) : null; if (a) walls.subs.push({ key: 'wall', v: 0, n: a, s: 0, m: ia, min: r1.min, max: r1.max }); if (b) walls.subs.push({ key: 'trim', v: a, n: b, s: ia, m: ib, min: r2.min, max: r2.max });
  const roof = { nv: c, ni: ic, P: new Float32Array(c * 3), N: new Int8Array(c * 4), U: new Float32Array(c * 2), C: new Uint8Array(c * 4), I: new Uint32Array(ic), subs: [] }, col = new Int32Array(c); if (c) { const r = readRun(D.slice(13, 18), c, o, { P: roof.P, N: roof.N, I: roof.I, extra: [[roof.U, 2, Q]], per: [col] }, 0, 0); roof.subs.push({ key: 'roof', v: 0, n: c, s: 0, m: ic, min: r.min, max: r.max }); } for (let i = 0; i < c; i++) { const k = h.cols[col[i]]; roof.C[i * 4] = k & 255; roof.C[i * 4 + 1] = k >> 8 & 255; roof.C[i * 4 + 2] = k >> 16 & 255; roof.C[i * 4 + 3] = Math.round(Math.round((k >>> 24) * 2 / 255 * 4) / 4 * 255); }
  const styles = new Uint32Array(flip(D[18], 64, true).buffer), pos = new In(D[19]), num = new In(D[20]), F = new Float32Array(flip(D[21], 4, true).buffer), l = [0, 0, 0], cells = h.cells.map(([x, z, r, L]) => { const d = {}; for (let i = 0; i < L.length; i += 2) { const n = L[i + 1], A = d[h.kinds[L[i]]] = new Float32Array(n * 8); for (let k = 0; k < n * 8; k += 8) { for (let e = 0; e < 3; e++) { l[e] += pos.z(); A[k + e] = o[e] + l[e] / Q; } for (let e = 3; e < 8; e++) A[k + e] = F[num.u()]; } } return { x, z, r, d }; });
  return { walls, roof, styles, cells };
}
/** the far version (far_build.js FarBuf) and back */
export const writeFar = (f, o) => writeRun({ P: f.P, N: f.N, nk: 4, idx: f.I, n: f.n, extra: [[f.UV, 2]], per: [f.col, f.foot, f.box, f.id] }, o);
export function readFar(S, n, ni, o) {
  const a = () => new Int32Array(n), UV = new Uint16Array(n * 2), per = [a(), a(), a(), a()], r = { P: new Float32Array(n * 3), N: new Int8Array(n * 4), C: null, W: new Uint16Array(n * 4), B: new Uint8Array(per[2].buffer), F: new Uint8Array(per[1].buffer), I: new Uint32Array(ni) }; readRun(S, n, o, { P: r.P, N: r.N, I: r.I, extra: [[UV, 2]], per }, 0, 0);
  r.C = new Uint8Array(per[0].buffer); const id = new Uint16Array(per[3].buffer); for (let i = 0; i < n; i++) { r.W[i * 4] = UV[i * 2]; r.W[i * 4 + 1] = UV[i * 2 + 1]; r.W[i * 4 + 2] = id[i * 2]; r.W[i * 4 + 3] = id[i * 2 + 1]; } return r;
}
const inflate = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
/** one tile of a block that readBlock() of streets/tile_pack.js has opened */
export async function unpackHouses(B, i, j) { const e = B.dir.find(e => e.i === i && e.j === j); if (!e) throw new Error('no such tile'); return readTile(cutStreams(await inflate(new Uint8Array(B.buf, B.base + e.at, e.n)), e.l)); }
/** every buffer of a tile once: to hand it over, or to count it */
export function buffersOf(d) { const L = [d.styles.buffer]; for (const q of [d.walls, d.roof]) for (const k of ['P', 'N', 'U', 'S', 'E', 'C', 'I']) if (q[k]) L.push(q[k].buffer); for (const c of d.cells) for (const k in c.d) L.push(c.d[k].buffer); return L; }
/** data/houses_base.bin, unpacked: length of the head, head (JSON), then the streams */
export const writeBase = (head, data) => { const h = new TextEncoder().encode(JSON.stringify({ ...head, l: data.map(a => a.length) })), out = new Uint8Array(4 + h.length + data.reduce((s, a) => s + a.length, 0)); new DataView(out.buffer).setUint32(0, h.length, true); out.set(h, 4); let o = 4 + h.length; for (const a of data) { out.set(a, o); o += a.length; } return out; };
export function readBase(raw) { const n = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + n))); return { head, data: cutStreams(raw.subarray(4 + n), head.l) }; }
/** gzip part (already unpacked) -> tile. l: the lengths out of the list of the block */
export const cutStreams = (raw, l) => { let o = 0; return l.map(n => { const a = raw.subarray(o, o + n); o += n; return a; }); };
export const fileOf = (i, j) => `data/tiles/h_${i}_${j}.bin`;
