// The finished list of all furniture that the placing rows make: public/data/props.bin (written by tools/bake_props.mjs).
// The rows still run, because lights, signs and animations need their handles. Afterwards settle() compares the result with the list:
// what the list has and the row lost is put back, what the list does not know is taken away with its collider. If nothing changed, nothing is done.
// So a change of streets, heights or houses no longer moves a post, a lamp or a wire. Heights always follow the ground of today.
// NOT in the list: trees and plants (flora has its own), parked vehicles (their module), pools whose number depends on the quality (litter, birds), and all fixed places in spots.js, which come after it.
// NEW FURNITURE: give it a fixed place in spots.js. If a row itself is changed on purpose: node tools/in_slot.mjs node tools/bake_props.mjs, then a dump and node tools/arcade_bot.mjs verify.
import { BASE } from '../../core/load.js';
import { each } from './kit.js';

const MAGIC = 0x31504a55, ROT = [0, 1, 2, 4, 5, 6, 8, 9, 10], IW = 16, SW = 9, HW = 7, WW = 8, EPS = 0.002, TALL = 0.3, OUT = /^(veh_|leafLitter$)/;
/** item: x, z, height above the ground there, 9 values of the turned and scaled axes, u, v, t, w */
const itemRow = (P, i, o, k) => { const m = i.m; o[k] = m[12]; o[k + 1] = m[14]; o[k + 2] = m[13] - P.y(m[12], m[14]); ROT.forEach((r, j) => { o[k + 3 + j] = m[r]; }); o[k + 12] = i.u; o[k + 13] = i.v; o[k + 14] = i.t; o[k + 15] = i.w; };
const mid = o => o.t ? [o.x, o.z] : [(o.ax + o.bx) / 2, (o.az + o.bz) / 2];
/** all that is not a place: kind, breakable, mass ... as text, few different ones */
const klass = o => { const q = {}; for (const [k, v] of Object.entries(o)) if (!['x', 'z', 'r', 'ax', 'az', 'bx', 'bz', 'y0', 'y1', 'mark', 'prop', 'off'].includes(k) && typeof v !== 'object') q[k] = v; return JSON.stringify(q); };
/** colliders of the furniture: everything that was not there before the placer, without trees and without what `others` holds */
export function ownSolids(ctx, P, others) { const s = new Set(); for (const l of ctx.colliders.grid.values()) for (const o of l) if (!P.foreign.has(o) && !others.has(o) && o.kind !== 'tree') s.add(o); return [...s]; }

/** what stands there now, as one plain object (for the bake) */
export function record(ctx, P, pools, heads, spans, others) {
  const list = pools.filter(p => !OUT.test(p.name)), at = new Map(list.map((p, i) => [p, i])), cls = [], solids = [], refs = [];
  const items = list.map(p => { const a = new Float32Array(p.items.length * IW); p.items.forEach((q, i) => itemRow(P, q, a, i * IW)); return { name: p.name, rows: [...a] }; });
  for (const o of ownSolids(ctx, P, others)) { const [x, z] = mid(o), y = P.y(x, z), c = klass(o); let k = cls.indexOf(c); if (k < 0) k = cls.push(c) - 1; solids.push(k, ...(o.t ? [o.x, o.z, o.r, 0] : [o.ax, o.az, o.bx, o.bz]), o.y0 - y, o.y1 - y, o.prop ? o.prop.y - y : 0, o.prop ? 1 : 0); refs.push(o.prop ? { r: (o.prop.refs ?? []).map(([p, id]) => [at.get(p) ?? -1, id]), g: o.prop.glow ?? null } : null); }
  return { items, cls, solids, refs, heads: heads.flatMap(h => { const y = P.y(h[0], h[2]); return [h[0], h[1] - y, h[2], h[3] - y, h[4] ?? 1, h[6] ?? h[0], h[7] ?? h[2]]; }), headKind: heads.map(h => h[5] ?? ''), moved: heads.map(h => h[6] !== undefined ? 1 : 0), spans: spans.flatMap(([a, b, s, r]) => [a[0], a[1] - P.y(a[0], a[2]), a[2], b[0], b[1] - P.y(b[0], b[2]), b[2], s, r]) };
}

/** steps per unit of every column: places in millimetres, turned axes in 1/10000 (the same table stands in tools/bake_props.mjs) */
const STEP = { items: [1e3, 1e3, 1e3, ...Array(9).fill(1e4), 65536, 65536, 1, 1e3], solids: [1, ...Array(8).fill(1e3)], heads: Array(7).fill(1e3), spans: [...Array(7).fill(1e3), 1e4] };
/** file: magic, length of the text, text (JSON, padded), then column after column as whole steps: difference to the row before, in four byte planes. Packed with gzip */
export async function loadPlaced() {
  try { const r = await fetch(`${BASE}data/props.bin`); if (!r.ok) throw new Error(`status ${r.status}`); let b = new Uint8Array(await r.arrayBuffer()); if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    const h = new Uint32Array(b.buffer, 0, 2); if (h[0] !== MAGIC) throw new Error('wrong file'); const J = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + h[1]))); let p = 8 + h[1];
    const take = (n, st) => { const w = st.length, a = new Float32Array(n * w); for (let j = 0; j < w; j++, p += n * 4) { let v = 0; for (let i = 0; i < n; i++) { v = (v + (b[p + i] | b[p + n + i] << 8 | b[p + 2 * n + i] << 16 | b[p + 3 * n + i] << 24)) | 0; a[i * w + j] = v / st[j]; } } return a; };
    for (const q of J.items) q.rows = take(q.n, STEP.items); J.solids = take(J.ns, STEP.solids); J.heads = take(J.nh, STEP.heads); J.spans = take(J.nw, STEP.spans); return J;
  } catch (e) { console.error('[props] props.bin: furniture stands where the rows put it today', e); return null; }
}

/** pairs up live things and list rows: first in order, then by place. xl(i), xs(j) -> [x, z]; same(i, j) = may they be the same thing? Returns j -> i and the live ones left over */
function pair(n, m, xl, xs, same) {
  const to = new Int32Array(m).fill(-1), left = [], close = (a, b) => Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS; let j = 0; const rest = [];
  for (let i = 0; i < n; i++) { if (j < m && close(xl(i), xs(j)) && same(i, j)) { to[j++] = i; continue; } if (j + 1 < m && close(xl(i), xs(j + 1)) && same(i, j + 1)) { to[j + 1] = i; j += 2; continue; } rest.push(i); }
  if (rest.length) { const G = new Map(), key = (a, b) => a * 65536 + b; for (let k = 0; k < m; k++) if (to[k] < 0) { const q = xs(k), c = key(Math.floor(q[0]), Math.floor(q[1])); let l = G.get(c); if (!l) G.set(c, l = []); l.push(k); }
    for (const i of rest) { const q = xl(i), a = Math.floor(q[0]), b = Math.floor(q[1]); let hit = -1; for (let u = -1; u < 2 && hit < 0; u++) for (let v = -1; v < 2 && hit < 0; v++) for (const k of G.get(key(a + u, b + v)) ?? []) if (to[k] < 0 && close(q, xs(k)) && same(i, k)) { hit = k; break; } if (hit < 0) left.push(i); else to[hit] = i; } }
  return { to, left };
}

/** brings pools, colliders and lamp heads to the state of the list L; returns what it did and the wires of the list */
export function* settle(ctx, P, L, pools, heads, others) {
  const Q = ctx.colliders, T = { back: 0, away: 0, solidBack: 0, solidAway: 0, lampBack: 0, lampAway: 0, at: [] }, by = new Map(pools.map(p => [p.name, p])), ids = []; const note = (s, x, z) => { if (T.at.length < 60) T.at.push([s, +x.toFixed(1), +z.toFixed(1)]); };
  yield* each(L.items, (q, k) => { const p = by.get(q.name), R = q.rows; if (!p) { ids[k] = null; return; } const I = p.items, a = [0, 0], c = [0, 0], { to, left } = pair(I.length, q.n, i => { a[0] = I[i].m[12]; a[1] = I[i].m[14]; return a; }, j => { c[0] = R[j * IW]; c[1] = R[j * IW + 1]; return c; }, (i, j) => { const m = I[i].m, h = m[13] - P.y(m[12], m[14]); return Math.abs(h - R[j * IW + 2]) < TALL; }); // the height counts: stacked containers
    for (const i of left) { note(`- ${q.name}`, I[i].m[12], I[i].m[14]); I[i].m.fill(0, 0, 11); T.away++; }
    for (let j = 0; j < q.n; j++) { const o = j * IW, i = to[j]; let it = I[i]; if (!it) { const x = R[o], z = R[o + 1], m = new Float32Array(16); m[12] = x; m[13] = R[o + 2] + P.y(x, z); m[14] = z; m[15] = 1; to[j] = I.push(it = { m, u: 0, v: 0, t: 0, w: 0 }) - 1; T.back++; note(`+ ${q.name}`, x, z); } ROT.forEach((r, n) => { if (Math.abs(it.m[r] - R[o + 3 + n]) > 1e-3) it.m[r] = R[o + 3 + n]; }); if (Math.abs(it.u - R[o + 12]) > 1e-4) it.u = R[o + 12]; if (Math.abs(it.v - R[o + 13]) > 1e-4) it.v = R[o + 13]; it.t = R[o + 14]; if (Math.abs(it.w - R[o + 15]) > 2e-3) it.w = R[o + 15]; }
    ids[k] = to; });
  yield 1; const H = L.heads, nh = L.headKind.length, ha = [0, 0], hc = [0, 0], hp = pair(heads.length, nh, i => { ha[0] = heads[i][0]; ha[1] = heads[i][2]; return ha; }, j => { hc[0] = H[j * HW]; hc[1] = H[j * HW + 2]; return hc; }, (i, j) => (heads[i][5] ?? '') === L.headKind[j]);
  for (const i of hp.left) { heads[i][1] = -60; T.lampAway++; } for (let j = 0; j < nh; j++) if (hp.to[j] < 0) { const o = j * HW, y = P.y(H[o], H[o + 2]), h = [H[o], H[o + 1] + y, H[o + 2], H[o + 3] + y, H[o + 4], L.headKind[j]]; if (L.moved[j]) h.push(H[o + 5], H[o + 6]); hp.to[j] = heads.push(h) - 1; T.lampBack++; }
  yield 2; const known = new Set(L.items.map(q => by.get(q.name))), own = ownSolids(ctx, P, others), nr = own.map(o => (o.prop?.refs ?? []).filter(q => known.has(q[0])).length), C = L.cls.map(c => JSON.parse(c)), S = L.solids, ns = L.refs.length, sa = [0, 0], sc = [0, 0], kl = own.map(o => L.cls.indexOf(klass(o))), eq = (a, b) => Math.abs(a - b) < EPS;
  yield 3; const sp = pair(own.length, ns, i => { const o = own[i]; sa[0] = o.t ? o.x : o.ax; sa[1] = o.t ? o.z : o.az; return sa; }, j => { sc[0] = S[j * SW + 1]; sc[1] = S[j * SW + 2]; return sc; }, (i, j) => { const o = own[i], k = j * SW; return kl[i] === S[k] && nr[i] === (L.refs[j]?.r.length ?? 0) && Math.abs(o.y1 - o.y0 - S[k + 6] + S[k + 5]) < TALL && (o.t ? eq(o.r, S[k + 3]) : eq(o.bx, S[k + 3]) && eq(o.bz, S[k + 4])); });
  yield 4; if (sp.left.length) { const gone = new Set(sp.left.map(i => own[i])); for (const l of Q.grid.values()) for (let i = l.length - 1; i >= 0; i--) if (gone.has(l[i])) l.splice(i, 1); Q.count -= gone.size; T.solidAway = gone.size; for (const o of gone) note(`- ${o.kind}`, ...mid(o)); }
  yield 5; for (let j = 0; j < ns; j++) if (sp.to[j] < 0) { yield 0; const k = j * SW, { kind, t, ...rest } = C[S[k]], o = t ? { t, x: S[k + 1], z: S[k + 2] } : { t, ax: S[k + 1], az: S[k + 2], bx: S[k + 3], bz: S[k + 4] }, [x, z] = mid(o), y = P.y(x, z), r = L.refs[j]; T.solidBack++; note(`+ ${kind}`, x, z);
    if (!t) { Object.assign(Q.addSegment(o.ax, o.az, o.bx, o.bz, S[k + 5] + y, S[k + 6] + y, kind), rest); continue; } if (r) rest.prop = { x, y: S[k + 7] + y, z, refs: r.r.filter(([p, id]) => ids[p]?.[id] >= 0).map(([p, id]) => [by.get(L.items[p].name), ids[p][id]]), ...(r.g ? { glow: r.g.map(g => hp.to[g]) } : {}) }; Q.addCircle(x, z, S[k + 3], S[k + 5] + y, S[k + 6] + y, kind, rest); }
  yield 6; if (!T.at.length) delete T.at; const W = L.spans, spans = []; for (let k = 0; k < W.length; k += WW) spans.push([[W[k], W[k + 1] + P.y(W[k], W[k + 2]), W[k + 2]], [W[k + 3], W[k + 4] + P.y(W[k + 3], W[k + 5]), W[k + 5]], W[k + 6], W[k + 7]]);
  return { stats: T, spans };
}
