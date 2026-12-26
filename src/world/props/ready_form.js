// The finished props of a phone in numbers: how tools/bake_props_phone.mjs writes them and ready.js reads them. No imports, no three.js: the tool reads its own file back with the same code.
// Container: u32 magic, u32 stamp, u32 length of the list, the list as packed JSON, then the parts; the list and each part are gzip members of their own. A part is a row of columns; a column is stored byte plane by byte plane, whole numbers as differences.
// Small on purpose (a first visit over a slow line): models as place in the cell, turn and scale instead of 16 numbers; triangles by their neighbours; solids by what is already known of them, those to the last bit.
export const MAGIC = 0x32504a55, KINDS = { f64: Float64Array, f32: Float32Array, u32: Uint32Array, i32: Int32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array, i8: Int8Array };
const name = a => Object.keys(KINDS).find(k => a.constructor === KINDS[k]);

const UNSIGNED = { 1: Uint8Array, 2: Uint16Array, 4: Uint32Array };

/** columns: { name: typed array } or { name: [typed array, numbers per item, asIs] } -> { head, bytes }. asIs: no differences to the item before. Signed numbers are written so that small ones have empty upper bytes */
export function pack(cols) {
  const head = [], parts = []; let n = 0;
  for (const [key, v] of Object.entries(cols)) {
    const [a, w, asIs] = Array.isArray(v) ? v : [v, 1], t = name(a), by = a.BYTES_PER_ELEMENT, whole = t[0] !== 'f', sh = 32 - by * 8; let D = a;
    if (whole && !(asIs && t[0] === 'u')) { D = new UNSIGNED[by](a.length); for (let i = 0; i < a.length; i++) { const d = (asIs || i < w ? a[i] : a[i] - a[i - w]) << sh >> sh; D[i] = d << 1 ^ d >> 31; } }
    const u = new Uint8Array(D.buffer, D.byteOffset, D.byteLength), o = new Uint8Array(u.length), m = a.length / w; if (!Number.isInteger(m)) throw new Error(`${key}: ${a.length} numbers, ${w} per item`); let p = 0; for (let c = 0; c < w; c++) for (let b = 0; b < by; b++) for (let i = 0; i < m; i++) o[p++] = u[(i * w + c) * by + b];
    head.push(asIs ? [key, t, a.length, w, 1] : [key, t, a.length, w]); parts.push(o); n += o.length;
  }
  const bytes = new Uint8Array(n); let p = 0; for (const q of parts) { bytes.set(q, p); p += q.length; } return { head, bytes };
}
/** the columns again, each an array of its own */
export function unpack(head, bytes) {
  const out = {}; let p = 0; for (const [key, t, len, w, asIs] of head) {
    const a = new KINDS[t](len), u = new Uint8Array(a.buffer), by = a.BYTES_PER_ELEMENT, m = len / w; for (let c = 0; c < w; c++) for (let b = 0; b < by; b++) { let q = c * by + b; const step = w * by; for (let i = 0; i < m; i++, q += step) u[q] = bytes[p++]; }
    if (t[0] !== 'f' && !(asIs && t[0] === 'u')) { const z = new UNSIGNED[by](a.buffer); for (let i = 0; i < len; i++) z[i] = z[i] >>> 1 ^ -(z[i] & 1); if (!asIs) for (let i = w; i < len; i++) a[i] += a[i - w]; } out[key] = a;
  } if (p !== bytes.length) throw new Error('wrong length'); return out;
}

/* ---------------------------------------------------------------- models: place in the cell, turn, scale */
const TURN = Math.PI * 2;
/** the matrix of model i from the columns; e: Float32Array, o: where in it. S = { p, y, s, a }: steps per metre sideways, per metre up, of the scale, per turn */
function poseAt(q, i, k, X, Z, S, e, o) {
  const A = q.yaw[i] / S.a * TURN, c = Math.cos(A), s = Math.sin(A), s0 = q.s[i * 3] / S.s, s1 = s0 + q.s[i * 3 + 1] / S.s, s2 = s0 + q.s[i * 3 + 2] / S.s; let ux = 0, uy = 1, uz = 0;
  if (k >= 0) { ux = q.up[k * 2] / 32767; uz = q.up[k * 2 + 1] / 32767; uy = 1 - Math.abs(ux) - Math.abs(uz); if (uy < 0) { const t = (1 - Math.abs(uz)) * (ux < 0 ? -1 : 1); uz = (1 - Math.abs(ux)) * (uz < 0 ? -1 : 1); ux = t; } const l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l; }
  const f = 1 / (1 + uy), a = 1 - ux * ux * f, b = -ux * uz * f, d = 1 - uz * uz * f; // the shortest turn from upright to (ux, uy, uz), after the turn around the upright axis
  e[o] = (a * c - b * s) * s0; e[o + 1] = (-ux * c + uz * s) * s0; e[o + 2] = (b * c - d * s) * s0; e[o + 3] = 0; e[o + 4] = ux * s1; e[o + 5] = uy * s1; e[o + 6] = uz * s1; e[o + 7] = 0; e[o + 8] = (a * s + b * c) * s2; e[o + 9] = (-ux * s - uz * c) * s2; e[o + 10] = (b * s + d * c) * s2; e[o + 11] = 0;
  e[o + 12] = X + q.x[i * 2] / S.p; e[o + 13] = q.y[i] / S.y; e[o + 14] = Z + q.x[i * 2 + 1] / S.p; e[o + 15] = 1;
}
/** mats: Float32Array, 16 per model, sorted by cells of `cell` metres; starts: Set of the first model of each kind -> columns. A matrix that does not come back within `tol` (per metre of the model) is kept as it is */
export function posesIn(mats, cell, S, tol, starts) {
  const n = mats.length / 16, C = [], N = [], x = new Uint16Array(n * 2), y = new Int32Array(n), s = new Int32Array(n * 3), yaw = new Uint16Array(n), kind = new Uint8Array(n), up = [], raw = [], e = new Float32Array(16), info = { raw: 0, turn: 0, place: 0 }; let last = null;
  for (let i = 0; i < n; i++) {
    const m = mats.subarray(i * 16, i * 16 + 16), ci = Math.floor(m[12] / cell), cj = Math.floor(m[14] / cell), key = ci + ',' + cj; if (key !== last || starts.has(i)) { C.push(ci, cj); N.push(0); last = key; } N[N.length - 1]++;
    x[i * 2] = Math.min(65535, Math.round((m[12] - ci * cell) * S.p)); x[i * 2 + 1] = Math.min(65535, Math.round((m[14] - cj * cell) * S.p)); y[i] = Math.round(m[13] * S.y); const l = [0, 4, 8].map(k => Math.hypot(m[k], m[k + 1], m[k + 2])), g = Math.max(...l);
    if (g) { if (m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]) < 0) l[0] = -l[0]; const L0 = Math.round(l[0] * S.s); s[i * 3] = L0; s[i * 3 + 1] = Math.round(l[1] * S.s) - L0; s[i * 3 + 2] = Math.round(l[2] * S.s) - L0;
      const u = l[1] ? [m[4] / l[1], m[5] / l[1], m[6] / l[1]] : [0, 1, 0], f = 1 / (1 + u[1]), flat = Math.abs(u[0]) + Math.abs(u[2]) < 1e-5 && u[1] > 0, X = l[0] ? [m[0] / l[0], m[1] / l[0], m[2] / l[0]] : [m[10] / l[2], m[9] / l[2], -m[8] / l[2]];
      if (!flat) { kind[i] = 1; const t = Math.abs(u[0]) + Math.abs(u[1]) + Math.abs(u[2]); let a = u[0] / t, b = u[2] / t; if (u[1] < 0) { const v = (1 - Math.abs(b)) * (a < 0 ? -1 : 1); b = (1 - Math.abs(a)) * (b < 0 ? -1 : 1); a = v; } up.push(Math.round(a * 32767), Math.round(b * 32767)); }
      const c = flat ? X[0] : (1 - u[0] * u[0] * f) * X[0] - u[0] * X[1] - u[0] * u[2] * f * X[2], d = flat ? X[2] : -u[0] * u[2] * f * X[0] - u[2] * X[1] + (1 - u[2] * u[2] * f) * X[2]; yaw[i] = Math.round((Math.atan2(-d, c) / TURN + 1) * S.a) % S.a; }
    poseAt({ yaw, s, up, x, y }, i, kind[i] ? up.length / 2 - 1 : -1, ci * cell, cj * cell, S, e, 0); let bad = 0; for (let k = 0; k < 12; k++) bad = Math.max(bad, Math.abs(e[k] - m[k]) / Math.max(1, g)); if (!(bad <= tol)) { if (kind[i]) up.length -= 2; kind[i] = 2; yaw[i] = 0; s.fill(0, i * 3, i * 3 + 3); raw.push(...m.subarray(0, 12)); info.raw++; } else info.turn = Math.max(info.turn, bad);
    for (let k = 12; k < 15; k++) info.place = Math.max(info.place, Math.abs(e[k] - m[k]));
  }
  return { info, cols: { c: [Int16Array.from(C), 2], cn: Uint32Array.from(N), x: [x, 2, 1], y, s: [s, 3, 1], yaw: [yaw, 1, 1], kind: [kind, 1, 1], up: [Int16Array.from(up), 2, 1], raw: [Float32Array.from(raw), 12] } };
}
/** reads models one kind after the other: next(n) -> { mats, cells } of the next n */
export function posesOut(q, cell, S) {
  let i = 0, c = 0, k = 0, r = 0; return n => { const mats = new Float32Array(n * 16), cells = []; for (let j = 0; j < n;) { const X = q.c[c * 2] * cell, Z = q.c[c * 2 + 1] * cell, m = q.cn[c++]; cells.push(X + cell / 2, Z + cell / 2, j, j + m); for (const e = j + m; j < e; j++, i++) { poseAt(q, i, q.kind[i] === 1 ? k++ : -1, X, Z, S, mats, j * 16); if (q.kind[i] === 2) for (let v = 0; v < 12; v++) mats[j * 16 + v] = q.raw[r++]; } } return { mats, cells: Float32Array.from(cells) }; };
}
/** steps: furniture half a millimetre, plants 2 mm sideways and half a millimetre up (the planting of computers is in steps as well, flora/planted.js) */
export const FINE = { p: 2047, y: 2048, s: 4096, a: 65536 }, GREEN = { p: 256, y: 2048, s: 512, a: 4096 };
/** far pictures of trees: D 9 numbers each (place, height, row, width, tint, turn, autumn), cells 5 numbers each; tints: the colours that occur */
export function farIn(D, C, tints, cell) {
  const n = D.length / 9, k = C.length / 5, col = (j, by, T) => [T.from({ length: n }, (_, i) => Math.round(D[i * 9 + j] * by)), 1, 1], x = new Uint16Array(n * 2), c = new Int16Array(k * 2), cn = new Uint16Array(k), cm = new Uint16Array(k);
  for (let q = 0; q < k; q++) { const X = C[q * 5] - cell / 2, Z = C[q * 5 + 1] - cell / 2; c[q * 2] = X / cell; c[q * 2 + 1] = Z / cell; cn[q] = C[q * 5 + 3] - C[q * 5 + 2]; cm[q] = C[q * 5 + 4] - C[q * 5 + 2]; for (let i = C[q * 5 + 2]; i < C[q * 5 + 3]; i++) { x[i * 2] = Math.round((D[i * 9] - X) * GREEN.p); x[i * 2 + 1] = Math.round((D[i * 9 + 2] - Z) * GREEN.p); } }
  return { c: [c, 2], cn: [cn, 1, 1], cm: [cm, 1, 1], x: [x, 2, 1], y: Int32Array.from({ length: n }, (_, i) => Math.round(D[i * 9 + 1] * 256)), h: col(3, 256, Uint16Array), row: col(4, 1, Uint8Array), w: col(5, 256, Uint16Array), tint: [Uint8Array.from({ length: n }, (_, i) => tints.indexOf(D[i * 9 + 6])), 1, 1], yaw: col(7, 128, Uint16Array), aut: col(8, 255, Uint8Array) };
}
export function farOut(q, tints, cell) {
  const n = q.y.length, k = q.cn.length, D = new Float32Array(n * 9), C = new Float32Array(k * 5); let i = 0;
  for (let c = 0; c < k; c++) { const X = q.c[c * 2] * cell, Z = q.c[c * 2 + 1] * cell; C.set([X + cell / 2, Z + cell / 2, i, i + q.cn[c], i + q.cm[c]], c * 5); for (const e = i + q.cn[c]; i < e; i++) D.set([X + q.x[i * 2] / GREEN.p, q.y[i] / 256, Z + q.x[i * 2 + 1] / GREEN.p, q.h[i] / 256, q.row[i], q.w[i] / 256, tints[q.tint[i]], q.yaw[i] / 128, q.aut[i] / 255], i * 9); } return { D, cells: C };
}

/* ---------------------------------------------------------------- solids: every number to the last bit, but not written down again when it follows from others */
const f8 = new Float64Array(1), l4 = new Int32Array(f8.buffer);
/** a number is one of the guesses (code = which one), a guess some last places off (code 100 + which one), one that single precision holds, or itself */
class Writer {
  constructor() { this.q = {}; this.tab = {}; } col(k) { return this.q[k] ??= []; }
  num(k, v, g) { const c = this.col(k + '_c'); for (let i = 0; i < g.length; i++) if (Object.is(g[i], v)) { c.push(i); return v; } for (let i = 0; i < g.length; i++) { const d = apart(g[i], v); if (d !== null) { c.push(100 + i); this.col('off').push(d); return v; } } if (Math.fround(v) === v) { c.push(254); this.col(k + '_4').push(v); } else { c.push(255); this.col(k + '_8').push(v); } return v; }
 
  /** a table of the steps that come up most; the caller fills it before */
  table(k, l) { const n = new Map(); for (const v of l) n.set(v, (n.get(v) ?? 0) + 1); return this.tab[k] = Float64Array.from([...n].sort((a, b) => b[1] - a[1]).slice(0, 255).filter(v => v[1] > 2).map(v => v[0])); }
  /** base + a step of the table */
  step(k, v, base, g) { const T = this.tab[k]; let at = T.indexOf(+(v - base).toFixed(6)); this.col(k + '_t').push(at < 0 ? 255 : at); return this.num(k, v, at < 0 ? g : [base + T[at], Math.fround(base + T[at]), ...g]); }
}
class Reader { constructor(q) { this.q = q; this.at = {}; } next(k) { const i = this.at[k] ?? 0; this.at[k] = i + 1; return this.q[k][i]; } num(k, _, g) { const c = this.next(k + '_c'); return c === 254 ? this.next(k + '_4') : c === 255 ? this.next(k + '_8') : c < 100 ? g[c] : shift(g[c - 100], this.next('off')); } step(k, _, base, g) { const t = this.next(k + '_t'); return this.num(k, 0, t === 255 ? g : [base + this.q['T_' + k][t], Math.fround(base + this.q['T_' + k][t]), ...g]); } }
function apart(g, v) { if (!Number.isFinite(g) || !Number.isFinite(v) || !g) return null; f8[0] = g; const a = l4[0], h = l4[1]; f8[0] = v; const d = (l4[0] >>> 0) - (a >>> 0); return l4[1] === h && Math.abs(d) < 32000 ? d : null; }
function shift(g, d) { f8[0] = g; l4[0] = (l4[0] >>> 0) + d | 0; return f8[0]; }
/** the numbers of all solids, circles first; the same steps for writing and reading. s: { x, z, r, y0, y1, r0, prop: 1 if a model belongs to the circle, px, py, pz, ax, az, bx, bz, ly0, ly1 } */
function numbers(W, s, nc, nl) {
  for (let i = 0, m = 0; i < nc; i++) { const x = s.x[i] = W.num('x', s.x[i], [s.x[i - 1]]), z = s.z[i] = W.num('z', s.z[i], [s.z[i - 1]]), y = s.y0[i] = W.num('y0', s.y0[i], [s.y0[i - 1]]); s.r[i] = W.step('r', s.r[i], 0, [s.r[i - 1]]); s.y1[i] = W.step('y1', s.y1[i], y, []); s.r0[i] = W.num('r0', s.r0[i], [NaN, s.r[i]]); if (s.prop[i]) { s.px[m] = W.num('px', s.px[m], [x]); s.pz[m] = W.num('pz', s.pz[m], [z]); s.py[m] = W.step('py', s.py[m], y, [y]); m++; } }
  const { ax, az, bx, bz, ly0, ly1 } = s; for (let i = 0; i < nl; i++) { ax[i] = W.num('ax', ax[i], [bx[i - 1], ax[i - 1]]); az[i] = W.num('az', az[i], [bz[i - 1], az[i - 1]]); bx[i] = W.num('bx', bx[i], [ax[i - 3], ax[i] + (ax[i - 2] - bx[i - 2]), ax[i], ax[i - 1]]); bz[i] = W.num('bz', bz[i], [az[i - 3], az[i] + (az[i - 2] - bz[i - 2]), az[i], az[i - 1]]); ly0[i] = W.num('ly0', ly0[i], [ly0[i - 1]]); ly1[i] = W.step('ly1', ly1[i], ly0[i], [ly1[i - 1]]); }
}
export function solidsIn(s) {
  const W = new Writer(), d = (a, b) => Array.from(a, (v, i) => +(v - (b?.[i] ?? 0)).toFixed(6)), at = []; for (let i = 0; i < s.x.length; i++) if (s.prop[i]) at.push(s.y0[i]); W.table('r', d(s.r)); W.table('y1', d(s.y1, s.y0)); W.table('py', d(s.py, at)); W.table('ly1', d(s.ly1, s.ly0)); numbers(W, s, s.x.length, s.ax.length);
  const o = {}; for (const k in W.tab) o['T_' + k] = W.tab[k]; for (const [k, l] of Object.entries(W.q)) o[k] = k === 'off' ? [Int16Array.from(l), 1, 1] : /_[ct]$/.test(k) ? [Uint8Array.from(l), 1, 1] : /_4$/.test(k) ? Float32Array.from(l) : Float64Array.from(l); return o;
}
export function solidsOut(q, prop, nl) { const nc = prop.length, a = n => new Float64Array(n), np = prop.reduce((t, v) => t + v, 0), s = { prop, x: a(nc), z: a(nc), r: a(nc), y0: a(nc), y1: a(nc), r0: a(nc), px: a(np), py: a(np), pz: a(np), ax: a(nl), az: a(nl), bx: a(nl), bz: a(nl), ly0: a(nl), ly1: a(nl) }; numbers(new Reader(q), s, nc, nl); return s; }

/* ---------------------------------------------------------------- shapes: what goes to the card */
/** half precision */
const F = new Float32Array(1), I = new Uint32Array(F.buffer);
export function half(v) { F[0] = v; const x = I[0], s = x >>> 16 & 0x8000, e = (x >>> 23 & 255) - 112, m = x & 0x7fffff; if (e >= 31) return s | 0x7bff; if (e <= 0) { if (e < -10) return s; const k = (m | 0x800000) >>> (1 - e); return s | (k + 0x1000 >>> 13); } return s | ((e << 10 | m >>> 13) + (m >>> 12 & 1)); }
export const FORMS = {
  /** furniture: position f32 x 3, normal i8 x 4, uv u16 x 2 (0..1), colour u16 x 4, the fourth is the opacity for three.js and always 1, aMat half x 4, for thin rods: half x 2 */
  kit: { normal: ['i8', 4, 1], uv: ['u16', 2, 1], color: ['u16', 4, 1], aMat: ['u16', 4, 'half'], thin: ['u16', 2, 'half'] },
  /** parked cars: uv in full (plates and letters), aMat stays bytes */
  car: { normal: ['i8', 4, 1], uv: ['f32', 2, 0], color: ['u16', 4, 1], aMat: ['u8', 4, 1] },
  /** the simple ones for phones: colours as bytes, squared in the shader (vehicles/index.js) */
  park: { normal: ['i8', 4, 1], uv: ['f32', 2, 0], color: ['u8', 4, 1], aMat: ['u8', 4, 1] },
};
/** a normal as two numbers (folded octahedron), and back into bytes for the card */
export function octIn(x, y, z) { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= s; y /= s; if (z < 0) { const t = (1 - Math.abs(y)) * (x < 0 ? -1 : 1); y = (1 - Math.abs(x)) * (y < 0 ? -1 : 1); x = t; } return [Math.round(x * 127), Math.round(y * 127)]; }
export function octOut(a) { const n = a.length / 2, o = new Int8Array(n * 4); for (let i = 0; i < n; i++) { let x = a[i * 2] / 127, y = a[i * 2 + 1] / 127; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const t = (1 - Math.abs(y)) * (x < 0 ? -1 : 1); y = (1 - Math.abs(x)) * (y < 0 ? -1 : 1); x = t; } const l = 127 / Math.hypot(x, y, z); o[i * 4] = Math.round(x * l); o[i * 4 + 1] = Math.round(y * l); o[i * 4 + 2] = Math.round(z * l); } return o; }

/* ---------------------------------------------------------------- shapes, small: each triangle leans on an edge of one before it, each new corner on its neighbours */
const NEAR = 15; // so many edges are remembered
/** ix: corners of the triangles, cols: { name: [array, per corner] }, p (u16 x 3) among them. keep: the order of the triangles matters (glass) -> columns for pack() */
export function meshIn(ix, cols, keep = false) {
  const nt = ix.length / 3, nv = cols.p[0].length / 3, E = new Map(), key = (a, b) => a * nv + b, done = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const k = key(ix[t * 3 + e], ix[t * 3 + (e + 1) % 3]); let l = E.get(k); if (!l) E.set(k, l = []); l.push(t); }
  const code = [], back = [], to = new Int32Array(nv).fill(-1), from = [], ref = [], F = []; let left = 0, seq = 0;
  const corner = (v, a, b, d) => { if (to[v] >= 0) { back.push(from.length - to[v]); return; } back.push(0); to[v] = from.length; from.push(v); ref.push(a, b, d); };
  const push = (x, y, o) => { F.unshift([x, y, o]); if (F.length > NEAR) F.pop(); };
  for (let k = 0; k < nt; k++) {
    let hit = -1, t = -1, c = -1; if (keep) t = seq++;
    for (let f = 0; f < F.length && hit < 0; f++) { const [x, y] = F[f]; for (const q of E.get(key(y, x)) ?? []) if (keep ? q === t : !done[q]) { hit = f; t = q; for (let e = 0; e < 3; e++) if (ix[q * 3 + e] === y && ix[q * 3 + (e + 1) % 3] === x) c = ix[q * 3 + (e + 2) % 3]; break; } }
    if (hit >= 0) { const [x, y, o] = F[hit]; code.push(hit); corner(c, x, y, o); push(x, c, y); push(c, y, x); done[t] = 1; continue; }
    if (!keep) { while (done[left]) left++; t = left; } done[t] = 1; const a = ix[t * 3], b = ix[t * 3 + 1], d = ix[t * 3 + 2]; code.push(NEAR); corner(a, -1, -1, -1); corner(b, a, -1, -1); corner(d, a, -1, -1); push(a, b, d); push(b, d, a); push(d, a, b);
  }
  const n = from.length, out = { code: Uint8Array.from(code), back: back.some(v => v > 65535) ? Uint32Array.from(back) : Uint16Array.from(back) };
  for (const [name, [a, w]] of Object.entries(cols)) {
    const o = new a.constructor(n * w); for (let i = 0; i < n; i++) {
      const r = ref[i * 3], s = ref[i * 3 + 1], u = ref[i * 3 + 2], v = from[i] * w;
      for (let c = 0; c < w; c++) { let g = 0; if (r >= 0) g = name === 'p' && s >= 0 ? a[r * w + c] + a[s * w + c] - a[u * w + c] : a[r * w + c]; else if (i) g = a[from[i - 1] * w + c]; o[i * w + c] = a[v + c] - g; }
    } out[name] = [o, w];
  }
  return { n, cols: out };
}
/** the same back: q[name] turns from differences into values in place; the corners stand in the order of their first use */
export function meshOut(q, names) {
  const T = q.code, B = q.back, nt = T.length; let all = 0; for (let i = 0; i < B.length; i++) if (!B[i]) all++; // a 0 is a new corner: so the kind of the list is known before, and no second list is left over
  const ix = new (all > 65535 ? Uint32Array : Uint16Array)(nt * 3), F = new Int32Array(NEAR * 3), A = names.map(([name, w]) => [q[name], w, name === 'p']); let head = 0, held = 0, m = 0, k = 0;
  const corner = (r, s, u) => {
    const d = B[k++]; if (d) return m - d; for (const [a, w, p] of A) { const o = m * w; if (r >= 0) { if (p && s >= 0) for (let c = 0; c < w; c++) a[o + c] += a[r * w + c] + a[s * w + c] - a[u * w + c]; else for (let c = 0; c < w; c++) a[o + c] += a[r * w + c]; } else if (m) for (let c = 0; c < w; c++) a[o + c] += a[o - w + c]; } return m++;
  };
  const push = (x, y, o) => { head = (head + NEAR - 1) % NEAR; F[head * 3] = x; F[head * 3 + 1] = y; F[head * 3 + 2] = o; if (held < NEAR) held++; };
  for (let t = 0, i = 0; t < nt; t++, i += 3) {
    if (T[t] < NEAR) { const f = (head + T[t]) % NEAR * 3, x = F[f], y = F[f + 1], o = F[f + 2], c = corner(x, y, o); ix[i] = y; ix[i + 1] = x; ix[i + 2] = c; push(x, c, y); push(c, y, x); }
    else { const a = corner(-1, -1, -1), b = corner(a, -1, -1), d = corner(a, -1, -1); ix[i] = a; ix[i + 1] = b; ix[i + 2] = d; push(a, b, d); push(b, d, a); push(d, a, b); }
  }
  return { ix, n: m };
}
/** the columns of a shape as they lie in the file: triangles by their neighbours, the rest as differences to them */
const SMALL = { kit: { p: ['u16', 3], normal: ['i8', 2], uv: ['u16', 2], color: ['u16', 3], aMat: ['u16', 4], thin: ['u16', 2] }, car: { p: ['u16', 3], normal: ['i8', 2], uv: ['i16', 2], color: ['u16', 3], aMat: ['u8', 4] }, park: { p: ['u16', 3], normal: ['i8', 2], uv: ['i16', 2], color: ['u8', 3], aMat: ['u8', 4] } }, SIGNED = { u16: Int16Array, i16: Int16Array, u8: Int8Array, i8: Int8Array };
export function shapeIn(form, ix, o, keep) { const F = SMALL[form], c = {}; for (const k in F) if (o[k]) { if (o[k].constructor !== KINDS[F[k][0]]) throw new Error(`${k}: wrong kind`); c[k] = [o[k], F[k][1]]; } const { code, back, ...r } = meshIn(ix, c, keep).cols, out = { code: [code, 1, 1], back: [back, 1, 1] }; for (const k in r) out[k] = [new SIGNED[F[k][0]](r[k][0].buffer), r[k][1], 1]; return out; }
/** -> { p, i, normal i8 x 4, color u16 x 4, ... } as the card wants them; a car's uv in steps of 1/8192 */
export function shapeOut(form, o) {
  const F = SMALL[form], q = { code: o.code, back: o.back }, names = []; for (const k in F) if (o[k]) { q[k] = new KINDS[F[k][0]](o[k].buffer); names.push([k, F[k][1]]); } const m = meshOut(q, names), r = { i: m.ix }; for (const [k] of names) r[k] = q[k];
  if (r.normal) r.normal = octOut(r.normal); if (r.color) { const T = r.color.constructor, c = new T(m.n * 4); for (let i = 0; i < m.n; i++) { for (let j = 0; j < 3; j++) c[i * 4 + j] = r.color[i * 3 + j]; c[i * 4 + 3] = T === Uint8Array ? 255 : 65535; } r.color = c; /* three.js takes a fourth value of the colour for opacity */ } if (form !== 'kit' && r.uv) r.uv = Float32Array.from(r.uv, v => v / 8192); return r;
}
