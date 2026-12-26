// Breaks up what a driver recognises from house to house. Looks only: no geometry, no solids, nothing drawn from the shared random rows. Called once per house after planShops, in the order of the list.
import { cellHash } from './facade.js';
const lum = c => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1, mul = (c, m) => c.map((v, i) => v * (m[i] ?? m)), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), far = (a, b) => Math.hypot(...a.map((v, i) => Math.sqrt(v) - Math.sqrt(b[i])));
// the same paint after other years of sun and dirt; the hue of the street stays
const AGED = c => { const y = lum(c); return y > 0.3 ? [c, mul(c, [0.8, 0.77, 0.7]), mul(c, [0.62, 0.62, 0.6]), mul(c, [0.9, 0.84, 0.68]), mul(c, [0.68, 0.74, 0.7])] : [c, mix(mul(c, 1.35), [y * 1.6, y * 1.55, y * 1.45], 0.35), mul(c, 0.68), mix(c, [0.2, 0.19, 0.17], 0.22), mul(c, [1.25, 1.1, 0.95])]; };
export const PIPES = [[0.3, 0.3, 0.29], [0.12, 0.075, 0.05], null /* as the wall */, [0.46, 0.44, 0.39], [0.075, 0.08, 0.08], [0.2, 0.2, 0.19]];
// pictures that suit an unsigned front just as well; a shop with a name keeps its own
const ALSO = { 4: [23, 18, 4], 23: [18, 4, 23], 18: [4, 23, 18], 3: [26, 3], 26: [3, 26], 2: [27, 2], 27: [2, 27], 0: [23, 0], 20: [15, 20], 17: [3, 17] };
const POLISHED = new Set([7, 8]);      // polished stucco and stone slabs: nobody has looked at them worn
export class Variety {
  constructor(low = false) { this.low = low; this.g = new Map(); this.count = { houses: 0, shutters: 0, pipes: 0, ages: 0, shops: 0 }; }
  near(x, z, r) { const C = 70, i = Math.floor(x / C), j = Math.floor(z / C), out = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const o of this.g.get(`${i + a},${j + b}`) ?? []) if (Math.hypot(o.x - x, o.z - z) < 9 + r + o.r) out.push(o); return out; }      // next door, whatever its size
  add(B) { B.lowq = this.low;
    if (!B.walls || B.canopy || !B.W?.up) return; const r = Math.min(30, Math.max(...B.walls.map(w => w.L)) / 2), N = this.near(B.cx, B.cz, r), h = cellHash(B.seed & 65535, 31, 7), seen = Object.keys(B.spec ?? {}).length > 0, wing = seen ? N.find(o => o.seen && o.id === B.b.id) : null /* another wing of the same real building */, me = { x: B.cx, z: B.cz, r, id: B.b.id, seen, acc: null, pipe: -1 }; this.count.houses++;
    if (B.W.up.shut) { let c = B.acc; if (!B.spec?.acc && !wing) { const l = N.filter(o => o.acc), gap = q => l.reduce((m, o) => Math.min(m, far(q, o.acc)), 9); if (gap(c) < 0.09) { const A = AGED(c), k = h & 7; let g = gap(c); for (let n = 0; n < A.length; n++) { const q = A[(k + n) % A.length], e = gap(q); if (e > g + 0.02) { g = e; c = q; if (e > 0.13) break; } } } }
      if (c !== B.acc) { const old = B.acc; for (const k in B.W) if (B.W[k]?.acc === old) B.W[k].acc = c; B.acc = c; this.count.shutters++; } me.acc = c; }
    { // plaster of three ages in turn, where nobody has looked at the real house
      const w0 = B.W.up.wear ?? 0.2, age = v => (v < 0.15 ? 0 : v < 0.4 ? 1 : 2); let v = w0; me.age = wing ? wing.age : age(w0);
      if (!seen && !B.old && !POLISHED.has(B.W.up.tex) && w0 < 0.6 /* sooty streets were seen like that */ && N.filter(o => o.age === me.age).length > N.length / 2 && N.length) { const n = [0, 1, 2].map(k => N.filter(o => o.age === k).length + (k === me.age ? 0.5 : 0) + (k === 0 ? 0.25 : 0)), k = n.indexOf(Math.min(...n)), f = (h >>> 24) / 255; v = k === 0 ? 0.05 + 0.09 * f : k === 1 ? 0.18 + 0.18 * f : 0.42 + 0.3 * f; me.age = k; for (const q in B.W) if (B.W[q]?.wear === w0 && !POLISHED.has(B.W[q].tex)) B.W[q].wear = v; this.count.ages++; } }
    { const used = new Set(N.map(o => o.pipe)); let k = (h >>> 8) % PIPES.length; for (let n = 0; n < PIPES.length && used.has(k); n++) k = (k + 1) % PIPES.length; if (wing) k = wing.pipe; me.pipe = k; B.pipe = { tone: PIPES[k], right: (h >>> 16 & 255) < 105 }; this.count.pipes++; }
    if (!B.spec?.cafe && !B.spec?.counter) for (const w of B.walls) { let last = null, grp = []; const done = () => { if (!grp.length) return; const q = grp[0], fixed = grp.some(o => o.sign || o.text); if (last && last.at === q.i - 1 && !fixed) { if (last.kind === q.kind) { const k = (ALSO[q.kind] ?? [q.kind]).find(v => v !== last.kind); if (k !== undefined) { for (const o of grp) o.kind = k; this.count.shops++; } } if (last.mir === q.mir) for (const o of grp) o.mir = !last.mir; } last = { at: grp.at(-1).i, kind: grp.at(-1).kind, mir: grp[0].mir }; grp = []; };
      for (const q of w.bays) { if ((q.draw ?? q.use) !== 'shop') { done(); last = null; continue; } if (!(q.ri > 0)) done(); grp.push(q); } done(); }
    const k = `${Math.floor(B.cx / 70)},${Math.floor(B.cz / 70)}`; if (!this.g.has(k)) this.g.set(k, []); this.g.get(k).push(me);
  }
}
