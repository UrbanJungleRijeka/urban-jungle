// Writes public/data/flora_s.bin out of flora.bin: the plant shapes for phones. Trees are drawn there only with their two coarse levels (system.js, lo), so the cards and the wood of the fine levels stay out. Same format and same numbers; everything else is copied unchanged.
//   node tools/bake_flora/shapes_s.mjs [folder of the data]      after every new flora.bin
//   node tools/bake_flora/shapes_s.mjs --check [folder of the data]      writes nothing; exit code 1 if flora_s.bin is missing, broken or not what this tool makes out of the present flora.bin. Before every release: the stamp of props_phone.bin covers neither of the two
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const CHECK = process.argv.includes('--check'), DATA = process.argv.slice(2).find(a => a !== '--check') ?? path.resolve(import.meta.dirname, '../../public/data'); let raw = fs.readFileSync(path.join(DATA, 'flora.bin')); const was = raw.length; if (raw[0] === 0x1f) raw = zlib.gunzipSync(raw);
const n = raw.readUInt32LE(0), head = JSON.parse(raw.subarray(4, 4 + n).toString()), D = raw.subarray(4 + n), bufs = []; let at = 0; const push = b => { bufs.push(b); at += b.length; return at - b.length; };
const un = (o, n, st, by, delta) => { const to = new Int32Array(n * st); for (let c = 0; c < st; c++) { let last = 0; for (let i = 0; i < n; i++) { let q = 0; for (let b = 0; b < by; b++) q |= D[o + (c * by + b) * n + i] << (8 * b); if (by > 1) q = q & 1 ? -((q + 1) >> 1) : q >> 1; if (delta) { q += last; last = q; } to[i * st + c] = q; } } return to; };
const planes = (v, n, st, by, delta) => { const o = Buffer.alloc(n * st * by); for (let c = 0; c < st; c++) { let last = 0; for (let i = 0; i < n; i++) { let q = v[i * st + c]; if (delta) { const d = q - last; last = q; q = d; } if (by > 1) q = q < 0 ? -2 * q - 1 : 2 * q; for (let b = 0; b < by; b++) o[(c * by + b) * n + i] = (q >>> (8 * b)) & 255; } } return push(o); };
const copy = (o, l) => push(Buffer.from(D.subarray(o, o + l))), CARD = [[3, 2], [12, 1], [12, 1], [4, 1], [3, 1]], WOOD = [[3, 3], [3, 1], [2, 3], [4, 1], [2, 1]]; let cut = 0; // numbers per piece, bytes per number
for (const k of head) {
  if (k.lods.length === 4 && k.sets.length === 1 && k.name !== 'olive_pot' /* small: 1 in system.js, drawn with level 1 */) {
    const S = k.sets[0], nc = Math.max(k.lods[2].c, k.lods[3].c), w = S.v - S.nc * 4, L = [2, 3].map(j => un(k.lods[j].x, k.lods[j].i, 1, 3, 1)), to = new Int32Array(S.v).fill(-1), keep = [];
    for (const x of L) for (const i of x) { if (i < S.nc * 4) throw new Error(k.name + ': wood names a card'); to[i] = 0; } let m = nc * 4; for (let i = S.nc * 4; i < S.v; i++) if (!to[i]) { to[i] = m++; keep.push(i - S.nc * 4); }
    // box of all levels: the ambient light and the mirrors measure the plant with it
    const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], pv = un(S.c[0], S.nc, 3, 2, 0), of = un(S.c[1], S.nc, 12, 1, 0), p = un(S.w[0], w, 3, 3, 1), see = (c, v) => { v = Math.fround(v); box[c] = Math.min(box[c], v); box[c + 3] = Math.max(box[c + 3], v); };
    for (let q = 0; q < S.nc; q++) for (let v = 0; v < 4; v++) for (let c = 0; c < 3; c++) see(c, pv[q * 3 + c] / 1000 + (of[q * 12 + v * 3 + c] << 24 >> 24) / 127); for (let i = 0; i < w; i++) for (let c = 0; c < 3; c++) see(c, p[i * 3 + c] / 1000);
    const pick = (a, st, l) => { const o = new Int32Array(l.length * st); l.forEach((i, q) => { for (let c = 0; c < st; c++) o[q * st + c] = a[i * st + c]; }); return o; }, first = Array.from({ length: nc }, (_, i) => i);
    const T = { v: m, nc, of: S.nc /* the rank of a card is its number / of */, cells: S.cells, fl: S.fl, br: S.br, c: CARD.map(([st, by], j) => planes(pick(un(S.c[j], S.nc, st, by, 0), st, first), nc, st, by, 0)), w: WOOD.map(([st, by], j) => planes(pick(un(S.w[j], w, st, by, 1), st, keep), keep.length, st, by, 1)) };
    const x = L.map(l => planes(l.map(i => to[i]), l.length, 1, 3, 1)); k.plan ??= { h: k.lods[0].h, w: k.lods[0].w }; k.box = box; k.sets = [T]; const old = k.lods; k.lods = old.map((l, j) => { const q = Math.max(2, j); return { s: 0, c: old[q].c, i: old[q].i, h: l.h, w: l.w, x: x[q - 2], ...(j < 2 ? { as: 2 } : {}) }; }); cut++; continue;
  }
  for (const S of k.sets) { const w = S.v - S.nc * 4; if (S.nc) S.c = S.c.map((o, j) => copy(o, S.nc * CARD[j][0] * CARD[j][1])); if (S.w) S.w = S.w.map((o, j) => copy(o, w * WOOD[j][0] * WOOD[j][1])); } for (const l of k.lods) l.x = copy(l.x, l.i * 3);
}
const j = Buffer.from(JSON.stringify(head)), pad = Buffer.alloc((4 - (j.length + 4) % 4) % 4, 32), hl = Buffer.alloc(4); hl.writeUInt32LE(j.length + pad.length); const all = Buffer.concat([hl, j, pad, ...bufs]), file = path.join(DATA, 'flora_s.bin');
if (CHECK) { // unpacked: another version of zlib may pack the same content differently
  let why = ''; try { const b = fs.readFileSync(file), is = b[0] === 0x1f && b[1] === 0x8b ? zlib.gunzipSync(b) : b; if (!is.equals(all)) why = `differs (${is.length} bytes unpacked, ${all.length} expected)`; } catch (e) { why = e.code === 'ENOENT' ? 'is missing' : `cannot be read (${e.message})`; }
  console.log(why ? `CHECK: flora_s.bin ${why}. Phones would show other plants than computers or load the whole file. Run: node tools/bake_flora/shapes_s.mjs` : `CHECK OK: flora_s.bin belongs to flora.bin, ${cut} trees cut down`); process.exit(why ? 1 : 0);
}
const z = zlib.gzipSync(all, { level: 9 }); fs.mkdirSync(process.env.OUTDIR ?? DATA, { recursive: true }); fs.writeFileSync(path.join(process.env.OUTDIR ?? DATA, 'flora_s.bin'), z);
console.log('flora_s.bin', cut, 'trees cut down,', (was / 1e6).toFixed(2), '->', (z.length / 1e6).toFixed(2), 'MB packed,', (raw.length / 1e6).toFixed(1), '->', (all.length / 1e6).toFixed(1), 'MB unpacked');
