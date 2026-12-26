// Changes public/data/flora.bin in place: the evergreen oaks (oak_*, avenue_*) get thinner and darker trunks. Only positions and shade of the wood change: same points, same triangles, same leaves. A file that has it already is left alone.
//   node tools/bake_flora/oakwood.mjs [folder of the data]      once after a new flora.bin of tools/bake_flora.mjs, before shapes_h.mjs and shapes_s.mjs
// The trunk radius for the solids (r in the head) stays: they are part of the recorded best times.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const DATA = process.argv[2] ?? path.resolve(import.meta.dirname, '../../public/data'), file = path.join(DATA, 'flora.bin'); let raw = fs.readFileSync(file); const was = raw.length; if (raw[0] === 0x1f) raw = zlib.gunzipSync(raw);
const n = raw.readUInt32LE(0), head = JSON.parse(raw.subarray(4, 4 + n).toString()), D = Buffer.from(raw.subarray(4 + n)), DARK = .62;
/** share of its radius a branch keeps: all below 3 cm, .76 from 8 cm on (oak_c .79: two very large trees of it would otherwise stand further inside their solids than before) */
const keep = (r, less) => { const t = Math.min(1, Math.max(0, (r - .03) / .05)); return 1 - less * t * t * (3 - 2 * t); };
const un = (o, n, st, by) => { const to = new Int32Array(n * st); for (let c = 0; c < st; c++) { let last = 0; for (let i = 0; i < n; i++) { let q = 0; for (let b = 0; b < by; b++) q |= D[o + (c * by + b) * n + i] << (8 * b); if (by > 1) q = q & 1 ? -((q + 1) >> 1) : q >> 1; q += last; last = by > 1 ? q : q & 255; to[i * st + c] = last; } } return to; };
const put = (o, v, n, st, by) => { for (let c = 0; c < st; c++) { let last = 0; for (let i = 0; i < n; i++) { const d = v[i * st + c] - last; last = v[i * st + c]; const q = by > 1 ? d < 0 ? -2 * d - 1 : 2 * d : d; for (let b = 0; b < by; b++) D[o + (c * by + b) * n + i] = (q >>> (8 * b)) & 255; } } };
let trees = 0; for (const k of head) {
  if (!/^(oak|avenue)_/.test(k.name) || k.thin) continue;
  for (const S of k.sets) {
    if (!S.w) continue; const w = S.v - S.nc * 4, p = un(S.w[0], w, 3, 3), uv = un(S.w[2], w, 2, 3), a = un(S.w[3], w, 4, 1);
    // the solid is a circle round the foot, but these trunks lean: on one side it stood up to .3 m before the bark. Up to about 1.2 m the trunk now stands in the middle of it, from there to its first branches it goes over into its old lean
    const tall = /^avenue/.test(k.name), low = tall ? 1000 : 1300, high = tall ? 4300 : 3000, mid = []; for (let i = 0; i < w && mid.length < 60;) { let e = i + 1; while (e < w && uv[e * 2] !== 0) e++; const c = [0, 0, 0]; for (let j = i; j < e - 1; j++) for (let q = 0; q < 3; q++) c[q] += p[j * 3 + q] / (e - i - 1); if (mid.length && c[1] <= mid.at(-1)[1]) break; mid.push(c); i = e; } // rings of the trunk, the first branch in the list, from the foot up
    const lean = h => { let i = 1; while (i < mid.length - 1 && mid[i][1] < h) i++; const a = mid[i - 1], b = mid[i], t = Math.min(1, Math.max(0, (h - a[1]) / (b[1] - a[1]))); const u = Math.min(1, Math.max(0, (h - low) / (high - low))), f = 1 - u * u * (3 - 2 * u); return [(a[0] + (b[0] - a[0]) * t) * f, (a[2] + (b[2] - a[2]) * t) * f]; };
    for (let i = 0; i < w; i++) { const h = p[i * 3 + 1]; if (h < high) { const [x, z] = lean(h); p[i * 3] -= Math.round(x); p[i * 3 + 2] -= Math.round(z); } }
    for (let i = 0; i < w;) { // one ring after the other: its first point has u = 0, its last lies on the first
      let e = i + 1; while (e < w && uv[e * 2] !== 0) e++; const m = e - i - 1; if (m < 3) throw new Error(k.name + ': ring of ' + m); const c = [0, 0, 0]; let r = 0;
      for (let j = i; j < e - 1; j++) for (let q = 0; q < 3; q++) c[q] += p[j * 3 + q] / m; for (let j = i; j < e - 1; j++) r += Math.hypot(p[j * 3] - c[0], p[j * 3 + 1] - c[1], p[j * 3 + 2] - c[2]) / m / 1000;
      const f = keep(r, k.name === 'oak_c' ? .21 : .24); for (let j = i; j < e; j++) { for (let q = 0; q < 3; q++) p[j * 3 + q] = Math.round(c[q] + (p[j * 3 + q] - c[q]) * f); a[j * 4] = Math.round(a[j * 4] * DARK); } i = e;
    }
    put(S.w[0], p, w, 3, 3); put(S.w[3], a, w, 4, 1);
  }
  k.thin = 1; trees++;
}
if (!trees) { console.log('flora.bin has the thin oaks already'); process.exit(0); }
const j = Buffer.from(JSON.stringify(head)), pad = Buffer.alloc((4 - (j.length + 4) % 4) % 4, 32), hl = Buffer.alloc(4); hl.writeUInt32LE(j.length + pad.length); const all = Buffer.concat([hl, j, pad, D]), z = zlib.gzipSync(all, { level: 9 }); fs.writeFileSync(file, z);
console.log('flora.bin', trees, 'oaks thinner and darker,', was, '->', z.length, 'bytes packed,', raw.length, '->', all.length, 'unpacked');
