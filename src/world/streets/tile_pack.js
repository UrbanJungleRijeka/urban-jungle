// One block of the streets as a file of its own: what tools/bake_tiles.mjs writes and tile_worker.js reads. No three.js here, it also runs in the worker and in Node.
// A block is 2 x 2 tiles of 96 m (one file for four neighbours, so a fast drive asks for about one file per second). Inside: a small list, then one gzip part per tile and one for what throws shadows.
// The bytes of a part are cut out of streets.bin as they are, so a tile unpacks to exactly the same numbers as before.
import { KINDS, decode, giveBack } from './pack.js';
export const SIDE = 2, MAGIC = 0x31544a55; // "UJT1"
/** metres. The tiles of a phone are drawn up to quality.streetFar = 260: loaded before that, dropped well behind it. ahead: the middle of the circle lies this far in front of the car. The bake works out from these how much room the card needs at the worst place */
export const REACH = { load: 310, drop: 370, ahead: 40 };
export const JOIN = { terrace: 'wall', concreteN: 'concrete', metalN: 'metal', metalT: 'metal', metalB: 'metal', concreteS: 'concrete' }; // different level rules in the bake, same material in the game
export const joined = key => JOIN[key] ?? key;
/** phones start these surfaces with their second level */
export const THIN = /^(asphalt|paving|soft|kerb|line|patch|metalB)\|/;
/** kinds without texture coordinates: four small zeros instead of two floats */
export const FLAT = new Set(['metal', 'lamp']);
/** materials with the same attributes share one place on the card */
export const formOf = mk => mk === 'asphalt' ? 'fine' : FLAT.has(mk) ? 'flat' : 'rest';
export const fileOf = (i, j) => `data/tiles/s_${i}_${j}.bin`;
/** bytes per vertex as they lie on the card */
export const FORMS = { fine: 32, rest: 28, flat: 24 };

/** where every soup of a streets.bin begins in its eight streams (idx pos y nf nn uv cf cc): [[8 offsets] ...], one more at the end */
export function offsets(head) {
  const [idx, pos, ys, nf, , uvs, cf] = head.data, o = [0, 0, 0, 0, 0, 0, 0, 0], out = []; const skip = (s, k) => { while (s[o[k]++] > 127); };
  for (const [name, , m] of head.soups) {
    out.push(o.slice()); const uv = KINDS[name.split('|')[0]].uv;
    for (let t = 0; t < m; t += 3) { let fresh = 0; for (let e = 0; e < 3; e++) { if (idx[o[0]] !== 0) { skip(idx, 0); continue; } o[0]++; fresh++; skip(pos, 1); skip(pos, 1); skip(ys, 2); if (uv) { skip(uvs, 5); skip(uvs, 5); } if (cf[o[6]++]) o[7] += 4; } while (fresh--) if (nf[o[3]++] === 2) o[4] += 3; }
  }
  out.push(o.slice()); return out;
}
/** list: [{ i, j, soups: [[name, nv, ni] ...], data: [8 arrays], gz }], shadow: the same or null -> Uint8Array */
export function writeBlock(stamp, list, shadow) {
  const parts = shadow ? [...list, shadow] : list; let at = 0; const dir = parts.map(p => { const e = { i: p.i, j: p.j, s: p.soups, l: p.data.map(a => a.length), at, n: p.gz.length, ...(p === shadow ? { shadow: 1 } : {}) }; at += p.gz.length; return e; });
  const h = new TextEncoder().encode(JSON.stringify(dir)), out = new Uint8Array(12 + h.length + at), v = new DataView(out.buffer); v.setUint32(0, MAGIC, true); v.setUint32(4, stamp, true); v.setUint32(8, h.length, true); out.set(h, 12); let o = 12 + h.length; for (const p of parts) { out.set(p.gz, o); o += p.gz.length; } return out;
}
export function readBlock(buf, stamp) {
  const v = new DataView(buf); if (buf.byteLength < 12 || v.getUint32(0, true) !== MAGIC) throw new Error('not a tile file'); if (v.getUint32(4, true) !== stamp) throw new Error('tile of another version'); const n = v.getUint32(8, true), dir = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, n))); if (dir.some(e => 12 + n + e.at + e.n > buf.byteLength)) throw new Error('tile file cut short'); return { buf, base: 12 + n, dir };
}
export const streams = (raw, l) => { let o = 0; return l.map(n => { const a = raw.subarray(o, o + n); o += n; return a; }); };
/** what the wall material writes into its unused alpha: the height above the ground, half a metre in front of the face (wallPrep in materials.js says why) */
export function wallPrep(G, { P, N, C }) { const K = new Float64Array(12).fill(NaN); for (let i = 0, n = P.length / 3, q = 0; i < n; i++) { const nx = N[i * 4], nz = N[i * 4 + 2], l = Math.hypot(nx, nz), k = l > 9000 ? 0.5 / l : 0, x = P[i * 3] + nx * k, z = P[i * 3 + 2] + nz * k; let h = NaN; for (let j = 0; j < 12; j += 3) if (Math.abs(K[j] - x) < 0.02 && Math.abs(K[j + 1] - z) < 0.02) { h = K[j + 2]; break; } if (h !== h) { h = G.heightAt(x, z); K[q] = x; K[q + 1] = z; K[q + 2] = h; q = (q + 3) % 12; } C[i * 4 + 3] = Math.max(0, Math.min(255, Math.round((P[i * 3 + 1] - h + 1) * 255 / 16))); } }
/** All soups of one tile whose materials have the same attributes lie in one run: { form, nv, ni, P, N, U, C, I, subs: [{ key, l, v, n, s, m, min, max }] }. Indices count from the start of the run */
export function pool(soups, G) {
  const by = new Map(); for (const [name, a] of soups) { const [key, , , l] = name.split('|'), form = formOf(joined(key)); if (key === 'wall') wallPrep(G, a); let q = by.get(form); if (!q) by.set(form, q = { form, nv: 0, ni: 0, L: [] }); q.L.push([key, +(l ?? 0), a]); q.nv += a.P.length / 3; q.ni += a.I.length; }
  return [...by.values()].map(({ form, nv, ni, L }) => {
    const fine = form === 'fine', flat = form === 'flat', P = new Float32Array(nv * 3), N = new (fine ? Int16Array : Int8Array)(nv * 4), U = flat ? new Uint8Array(nv * 4) : new Float32Array(nv * 2), C = new Uint8Array(nv * 4), I = new Uint32Array(ni), subs = []; let v = 0, s = 0;
    for (const [key, l, a] of L) { const n = a.P.length / 3, m = a.I.length; P.set(a.P, v * 3); if (fine) N.set(a.N, v * 4); else for (let i = 0; i < n * 4; i++) N[v * 4 + i] = Math.round(a.N[i] / 258.01); if (!flat) U.set(a.U, v * 2); C.set(a.C, v * 4); for (let i = 0; i < m; i++) I[s + i] = a.I[i] + v; subs.push({ key, l, v, n, s, m, min: a.min, max: a.max }); v += n; s += m; }
    return { form, nv, ni, P, N, U, C, I, subs };
  });
}
const inflate = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
/** one tile (or the shadow part) of a block that readBlock() has opened */
export async function unpack(B, i, j, shadow, meta, G) {
  const e = B.dir.find(e => e.i === i && e.j === j && !e.shadow === !shadow); if (!e) throw new Error('no such tile');
  const raw = await inflate(new Uint8Array(B.buf, B.base + e.at, e.n)), got = []; await decode({ soups: e.s, data: streams(raw, e.l) }, meta, G, (name, a) => got.push([name, a]), () => {}); giveBack(raw); if (shadow) return got.map(([, a]) => { giveBack(a.N, a.U, a.C); return { P: a.P, I: a.I }; });
  const out = pool(got, G); for (const [, a] of got) giveBack(a.P, a.N, a.U, a.C, a.I); return out; // pool() has copied everything
}
