// Cuts the region into squares for phones: node tools/expansion/squares.mjs [--check]
// Run it after every change of the files in public/data/expansion. Each square holds all that reaches into it from its
// neighbours, so src/world/expansion/squares.js can build and drop it alone. far.bin: heights, coarse shore and green of
// the whole region. net.bin: the streets with fewer points and without driveways, for the map and the route.
// tunnel_facts.json: what only the whole of a long tunnel decides (see .shots/phone/region/facts.mjs; ways that are missing decide for themselves).
import fs from 'node:fs'; import { gunzipSync, gzipSync } from 'node:zlib'; import { createHash } from 'node:crypto';
const D = 'public/data/expansion/', OUT = D + 'sq/', T = 384, check = process.argv.includes('--check');
const raw = n => { const b = fs.readFileSync(D + n); return b[0] === 31 ? gunzipSync(b) : b; }, read = n => JSON.parse(raw(n));
const SRC = ['region.json', 'terrain.bin', 'roads.bin', 'buildings.bin', 'flora.bin', 'parking.bin', 'controls.bin', 'structures.bin', 'observed.bin'], stamp = createHash('sha256');
for (const n of SRC) stamp.update(fs.readFileSync(D + n)); for (const n of ['tools/expansion/squares.mjs', 'tools/expansion/tunnel_facts.json']) stamp.update(fs.readFileSync(n)); const id = stamp.digest('hex').slice(0, 12);
if (check) { const have = fs.existsSync(OUT + 'index.json') ? JSON.parse(fs.readFileSync(OUT + 'index.json')).stamp : 'none'; console.log(have === id ? `squares fit (${id})` : `squares are out of date: ${have}, wanted ${id}. Run node tools/expansion/squares.mjs`); process.exit(have === id ? 0 : 1); }
const meta = read('region.json'), roads = read('roads.bin'), houses = read('buildings.bin'), flora = read('flora.bin'), parking = read('parking.bin'), controls = read('controls.bin'), structures = read('structures.bin'), notes = read('observed.bin'), facts = JSON.parse(fs.readFileSync('tools/expansion/tunnel_facts.json'));
const city = JSON.parse(fs.readFileSync('public/data/city.json')).meta, r2 = v => Math.round(v * 100) / 100;
const hit = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1], grown = (b, m) => [b[0]-m, b[1]-m, b[2]+m, b[3]+m];
const box = pts => { let b = [1e9, 1e9, -1e9, -1e9]; for (const [x, z] of pts) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); } return b; }, join = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
// everything once with its rectangle, filed by square
const file = size => { const m = new Map(); return { add(b, v) { for (let i = Math.floor(b[0]/size); i <= Math.floor(b[2]/size); i++) for (let j = Math.floor(b[1]/size); j <= Math.floor(b[3]/size); j++) { const k = i+','+j; (m.get(k) ?? m.set(k, []).get(k)).push(v); } }, get(b) { const s = new Set(); for (let i = Math.floor(b[0]/size); i <= Math.floor(b[2]/size); i++) for (let j = Math.floor(b[1]/size); j <= Math.floor(b[3]/size); j++) for (const v of m.get(i+','+j) ?? []) s.add(v); return [...s].filter(v => hit(v.b, b)).sort((p, q) => p.n - q.n); } }; };
let n = 0; const R = file(T), H = file(T), N = file(T), C = file(T), V = file(T), ways = new Map(), parts = new Map();
for (const [k, rows] of Object.entries(roads)) for (const row of rows) { const o = { n: n++, k, row, b: grown(box(row[6].map(p => [p[0], p[2]])), row[0]/2) }; R.add(o.b, o); if (row[1] > 0) (ways.get(row[7]) ?? ways.set(row[7], []).get(row[7])).push(o); }
for (const [k, rows] of Object.entries(houses)) for (const row of rows) { const P = []; for (const ring of row.slice(10)) for (let i = 0; i < ring.length; i += 2) P.push([ring[i]/10, ring[i+1]/10]); const L = parts.get(row[0]) ?? parts.set(row[0], []).get(row[0]), o = { n: n++, k, row, part: L.length, b: box([...P, [row[8]/10, row[9]/10]]) }; L.push(o); H.add(o.b, o); }
for (const t of notes.things) { const p = t.pts ?? t.ring ?? [[t.x, t.z]], q = p.filter(v => Number.isFinite(v[0])), rad = t.pts ? (t.width ?? 0) : Math.max(t.r ?? 0, t.length ?? 0, t.width ?? 0, t.type === 'model' ? 60 : 0, 1), o = { n: n++, t, b: grown(box(q), rad) }, at = t.pts?.[0] ?? [t.x, t.z]; o.k = Math.floor(at[0]/T)+','+Math.floor(at[1]/T); N.add(o.b, o); }
for (const c of notes.clear) C.add(grown([c[0], c[1], c[0], c[1]], c[2]), { n: n++, c, b: grown([c[0], c[1], c[0], c[1]], c[2]) }); for (const c of notes.covers) V.add(grown([c[0], c[1], c[0], c[1]], c[2]), { n: n++, c, b: grown([c[0], c[1], c[0], c[1]], c[2]) });
const said = new Map(); for (const h of notes.houses) (said.get(h.id) ?? said.set(h.id, []).get(h.id)).push(h);
const spans = (structures.spans ?? []).map(s => { const p = []; for (let k = 0; k < s.p.length; k += 2) p.push([s.p[k], s.p[k+1]]); return { s, b: box(p) }; }), paint = new Map(controls.paint.map(p => [String(p[0]), p]));
// heights and shore
const ter = raw('terrain.bin'), { nx, nz, width, height, unit, x0, z0 } = meta, shore = new Int8Array(ter.buffer, ter.byteOffset + nx*nz*2, width*height), seen = [];
function crop(b) { const i0 = Math.max(0, Math.floor((b[0]-x0)/unit)), j0 = Math.max(0, Math.floor((b[1]-z0)/unit)), i1 = Math.min(width-1, Math.ceil((b[2]-x0)/unit)+1), j1 = Math.min(height-1, Math.ceil((b[3]-z0)/unit)+1), w = i1-i0+1, h = j1-j0+1, a = Buffer.alloc(w*h); let same = true; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = shore[(j0+j)*width+i0+i]; a.writeInt8(v, j*w+i); if (v !== shore[j0*width+i0]) same = false; } return { x0: x0+i0*unit, z0: z0+j0*unit, w, h, a: same ? shore[j0*width+i0] : a.toString('base64') }; }
// of a neighbour only the strip along the border counts
function strip(pack, di, dj, b) {
  const cut = (s, cells, per) => { if (!s) return s; const a = Buffer.from(s, 'base64'), edge = Math.ceil(48/(T/cells)), o = Buffer.alloc(a.length); for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) { if ((di > 0 ? i < edge : di < 0 ? i >= cells-edge : true) && (dj > 0 ? j < edge : dj < 0 ? j >= cells-edge : true)) { const k = j*cells+i; if (per === .5) o[k>>1] |= a[k>>1] & (k&1 ? 240 : 15); else for (let q = 0; q < per; q++) o[k*per+q] = a[k*per+q]; } } return o.toString('base64'); };
  const m = []; for (let k = 0; k < pack[1].length; k += 3) if (pack[1][k] > b[0] && pack[1][k] < b[2] && pack[1][k+1] > b[1] && pack[1][k+1] < b[3]) m.push(pack[1][k], pack[1][k+1], pack[1][k+2]);
  return [cut(pack[0], 24, 2), m, cut(pack[2], 48, .5), cut(pack[3], 48, 1)];
}
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true }); let total = 0, most = 0;
const group = (list, f) => { const o = {}; for (const v of list) (o[v.k] ??= []).push(f(v)); return o; };
for (const [i, j, land] of meta.cells) {
  const own = [i*T, j*T, (i+1)*T, (j+1)*T], key = i+','+j; if (!land || own[0] >= city.x0 && own[2] <= city.x1 && own[1] >= city.z0 && own[3] <= city.z1) continue;
  const near = grown(own, 64); let area = near;                                            // where streets and shore must be known
  const things = N.get(grown(own, 48)); for (const o of things) if (o.k === key) area = join(area, [Math.max(o.b[0], own[0]-250), Math.max(o.b[1], own[1]-250), Math.min(o.b[2], own[2]+250), Math.min(o.b[3], own[3]+250)]);
  const over = spans.filter(s => hit(s.b, near)); for (const s of over) area = join(area, grown(s.b, 16));
  let rows = R.get(area); const all = new Set(rows); for (const o of rows) if (o.row[1] > 0) for (const q of ways.get(o.row[7])) all.add(q); rows = [...all].sort((p, q) => p.n - q.n); // a bridge is always whole: its piers are shared out over its length
  for (const o of rows) if (o.row[1] > 0) area = join(area, [Math.max(o.b[0], own[0]-300), Math.max(o.b[1], own[1]-300), Math.min(o.b[2], own[2]+300), Math.min(o.b[3], own[3]+300)]);
  const homes = H.get(near), rank = new Map(), told = []; for (const o of homes) { const p = rank.get(o.row[0]) ?? 0; rank.set(o.row[0], p+1); for (const h of said.get(o.row[0]) ?? []) if (h.part == null || h.part === o.part) told.push({ ...h, part: p }); }
  const wayset = new Set(rows.map(o => String(o.row[7]))), known = {}, styles = {}; for (const w of wayset) { if (facts[w]) known[w] = facts[w]; if (structures.ways?.[w] != null) styles[w] = structures.ways[w]; }
  const plants = {}, signs = {}, cars = {}; for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) {
    const k = (i+u)+','+(j+v), mine = !u && !v, reach = grown(own, 40); if (flora[k]) plants[k] = mine ? flora[k] : strip(flora[k], u, v, grown(own, 32));
    const s = (controls.tiles[k] ?? []).filter(q => mine || q[1] > reach[0] && q[1] < reach[2] && q[2] > reach[1] && q[2] < reach[3]); if (s.length) signs[k] = s;
    const c = (parking[k] ?? []).filter(q => mine || q[0]/100 > own[0]-8 && q[0]/100 < own[2]+8 && q[1]/100 > own[1]-8 && q[1]/100 < own[3]+8); if (c.length) cars[k] = c; }
  const data = { stamp: id, shore: crop(grown(area, 24)), roads: group(rows, o => o.row), houses: group(homes, o => o.row), plants, parking: cars, controls: { paint: [...wayset].map(w => paint.get(w)).filter(Boolean), tiles: signs },
    structures: { styles: structures.styles, ways: styles, spans: over.map(s => s.s), facts: known }, notes: { houses: told, things: things.map(o => o.t), clear: C.get(near).map(o => o.c), covers: V.get(near).map(o => o.c) } };
  const b = gzipSync(JSON.stringify(data), { level: 9 }); fs.writeFileSync(OUT + i + '_' + j + '.bin', b); total += b.length; most = Math.max(most, b.length); seen.push([i, j]);
}
{ // the far view: all heights, the shore every 16 m, how green it is every 48 m
  const w = Math.ceil(width/4), h = Math.ceil(height/4), s = Buffer.alloc(w*h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) s.writeInt8(shore[Math.min(height-1, j*4)*width+Math.min(width-1, i*4)], j*w+i);
  const g = Math.ceil((nx-1)*16/48), q = Math.ceil((nz-1)*16/48), green = Buffer.alloc(g*q), packs = new Map(Object.entries(flora).map(([k, p]) => [k, Buffer.from(p[0], 'base64')]));
  for (let b = 0; b < q; b++) for (let a = 0; a < g; a++) { let t = 0; for (let v = 0; v < 3; v++) for (let u = 0; u < 3; u++) { const x = Math.floor((x0+a*48+u*16+8)/16), z = Math.floor((z0+b*48+v*16+8)/16), i = Math.floor(x/24), j = Math.floor(z/24), f = packs.get(i+','+j); if (f) t += f[((z-j*24)*24+x-i*24)*2] >>> 6; } green[b*g+a] = Math.round(t/27*255); }
  fs.writeFileSync(OUT + 'far.bin', gzipSync(Buffer.concat([ter.subarray(0, nx*nz*2), s, green]), { level: 9 })); fs.writeFileSync(OUT + 'index.json', JSON.stringify({ stamp: id, far: [w, h], green: [g, q], squares: seen }));
}
{ // streets for map and route: the bends stay within 0.3 m, junctions stay exactly
  let before = 0, after = 0; const net = {}; for (const [k, rows] of Object.entries(roads)) net[k] = rows.filter(row => row[4] !== 'service').map(row => { const p = row[6], keep = new Set([0, p.length-1]); p.forEach((v, i) => { if (v[3] === 0) keep.add(i); });
    const thin = (a, b) => { let m = 0, at = 0; const A = p[a], B = p[b], L = Math.hypot(B[0]-A[0], B[2]-A[2]) || 1e-6; for (let i = a+1; i < b; i++) { const t = ((p[i][0]-A[0])*(B[0]-A[0])+(p[i][2]-A[2])*(B[2]-A[2]))/L/L, d = Math.max(Math.abs((p[i][0]-A[0])*(B[2]-A[2])-(p[i][2]-A[2])*(B[0]-A[0]))/L, Math.abs(A[1]+(B[1]-A[1])*t-p[i][1])*.6); if (d > m) { m = d; at = i; } } if (m > .3) { keep.add(at); thin(a, at); thin(at, b); } };
    const fix = [...keep].sort((a, b) => a-b); for (let i = 1; i < fix.length; i++) thin(fix[i-1], fix[i]); const path = [...keep].sort((a, b) => a-b).map(i => [p[i][0], r2(p[i][1]), p[i][2], p[i][3] === 0 ? 0 : 9]); before += p.length; after += path.length; return [row[0], row[1], row[2], row[3], row[4], row[5], path, row[7]]; });
  const b = gzipSync(JSON.stringify(net), { level: 9 }); fs.writeFileSync(OUT + 'net.bin', b); console.log(`net: ${before} points, now ${after}, ${(b.length/1e6).toFixed(2)} MB`);
}
console.log(`${seen.length} squares, ${(total/1e6).toFixed(1)} MB, largest ${(most/1e3).toFixed(0)} KB, stamp ${id}`);
