// The thread that builds the houses, see thread.js. It makes its own map, ground and roads from the same bytes, runs plan() of buildings.js and hands over finished buffers.
import { Ground } from '../../core/ground.js';
import { RoadGraph } from '../../core/roads.js';
import { stampOf } from '../../core/load.js';
import { loadProfile } from '../streets/profile.js';
import { plan } from '../buildings.js';
/** A canvas that only writes down what signs.js draws; letters are measured on a real one. thread.js draws the list on the canvas of the game: a picture drawn here would have slightly different edges on the letters */
class Pen {
  constructor() { this.width = this.height = 1; this.names = []; this.ops = []; this.fills = 0; }
  put(name, ...a) { let k = this.names.indexOf(name); if (k < 0) k = this.names.push(name) - 1; this.ops.push(k, a.length, ...a); }
  getContext() {
    const real = new OffscreenCanvas(1, 1).getContext('2d'), KEEP = new Set(['save', 'restore']), calls = {};
    return this.g ??= new Proxy(real, {
      set: (_, k, v) => { if (v?.pen !== undefined) this.put('~' + k, v.pen); else { real[k] = v; this.put('=' + k, v); } return true; },
      get: (_, k) => { if (typeof real[k] !== 'function') return real[k]; if (k === 'measureText') return t => real.measureText(t); return calls[k] ??= (...a) => { this.put(k, ...a); if (KEEP.has(k)) real[k](); if (!k.endsWith('Gradient')) return undefined; const pen = this.fills++; return { pen, addColorStop: (at, c) => this.put('stop', pen, at, c) }; }; },
    });
  }
}
self.document ??= { createElement: () => new Pen() };

/** ids of the houses that landmarks draws: head of landmarks.bin, format in landmarks/pack.js */
async function skipOf(url) {
  const r = await fetch(url, { cache: 'force-cache' }); if (!r.ok) throw new Error(`landmarks.bin: ${r.status}`); const f = new Uint8Array(await r.arrayBuffer()), n = new DataView(f.buffer, f.length - 8).getUint32(0, true), h = new Uint8Array(await new Response(new Blob([f.subarray(0, n)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  return JSON.parse(new TextDecoder().decode(h.subarray(4, 4 + new DataView(h.buffer).getUint32(0, true)))).skip;
}
/** writes down what colliders.js would enter, in the same order */
class Notes {
  constructor() { this.d = []; this.kinds = []; }
  _put(t, a, kind, extra) { if (extra || a.some(v => typeof v !== 'number')) throw new Error('a solid that the thread cannot hand over'); let k = this.kinds.indexOf(kind); if (k < 0) k = this.kinds.push(kind) - 1; this.d.push(t, ...a, k); }
  addSegment(ax, az, bx, bz, y0, y1, kind = 'wall') { this._put(0, [ax, az, bx, bz, y0, y1], kind); }
  addCircle(x, z, r, y0, y1, kind = 'pole', opts = null) { this._put(1, [x, z, r, y0, y1, 0], kind, opts); }
}
/** renewed windows: emit.js keeps a function on the wall that details.js asks later for each window (column k, storey f). A function cannot be handed over, its answers can */
function answers(B, w) {
  const T = new Map(), F = w.pick; for (const r of w.runs) { if ((r.state !== 'open' && r.state !== 'above') || r.rows <= 0) continue; const f0 = r.state === 'open' ? -r.lv : Math.round((r.y - (B.y1 + B.Hg)) / B.Hf); for (let k = r.i0; k <= r.i1; k++) for (let j = 0; j < r.rows; j++) T.set(`${k},${f0 + j}`, F(k, f0 + j)); }
  delete w.pick; w.picks = T;
}
const lap = {}; let t0 = 0, said = 0; const alive = () => { said = performance.now(); postMessage({ alive: 1 }); }, tick = n => { lap[n] = Math.round(performance.now() - t0); alive(); };
/** plan() asks after every piece whether it should pause (core/slice.js). Here never, but it is the moment for a sign of life */
const pace = { get due() { if (performance.now() - said > 1000) alive(); return false; }, async rest() {}, async run(g) { for (;;) { const r = g.next(); if (r.done) return r.value; this.due; } } };

self.onmessage = async ({ data: m }) => {
  try {
    t0 = performance.now(); alive(); const skip = skipOf(m.landmarks), city = JSON.parse(m.text); city.stamp = stampOf(m.text); await loadProfile(new URL('profile_baked.json', new URL(m.landmarks, self.location.href)).href); const ground = new Ground(city, m.heights, m.wet); ground._setRaster(m.raster, m.rw, m.rh, m.scale); tick('ground');
    const colliders = new Notes(), ids = await skip, ctx = { city, ground, roads: new RoadGraph(city), colliders, slice: pace, quality: m.quality, params: new URLSearchParams(), mods: { landmarks: { skip: new Set(ids) } } }; tick('ready');
    const { list, chunks, details, signs, stats, styles } = await plan(ctx); tick('built');
    const D = Float64Array.from(colliders.d); postMessage({ solids: D, kinds: colliders.kinds }, [D.buffer]); let meshes = 0;
    for (const [k, c] of chunks) for (const p of ['f', 'r', 't']) { const b = c[p]; if (!b.n) continue; const g = b.geometry(), attrs = Object.entries(g.attributes).map(([n, a]) => [n, a.array, a.itemSize, a.normalized]), s = g.boundingSphere, q = g.boundingBox; b.a = null; b.idx = null; meshes++; postMessage({ mesh: p, k, n: g.attributes.position.count, attrs, index: g.index.array, ball: [...s.center.toArray(), s.radius], box: [...q.min.toArray(), ...q.max.toArray()] }, [...attrs.map(a => a[1].buffer), g.index.array.buffer]); }
    tick('meshes'); const where = new Map(); list.forEach((B, i) => { delete B.fp; delete B.r; B.walls?.forEach((w, j) => { where.set(w, [i, j]); if (w.pick) answers(B, w); }); }); // fp: the outlines of all houses, r: the dice of the planning; nobody needs them later
    const cells = [...details.cells].map(([k, c]) => [k, c.x, c.z, c.r, Int32Array.from(c.walls.flatMap(w => where.get(w)))]);
    for (let i = 0; i < list.length; i += 24) postMessage({ houses: list.slice(i, i + 24) }); tick('houses'); // small portions: the game reads one in a few milliseconds
    const pen = signs.c; for (let i = 0; i < pen.ops.length;) { let e = i; while (e < pen.ops.length && e - i < 12000) e += 2 + pen.ops[e + 1]; postMessage({ draw: pen.ops.slice(i, e) }); i = e; }
    const board = { width: pen.width, height: pen.height, names: pen.names, size: pen.ops.length }, F = a => Float32Array.from(a), S = { P: F(signs.P), N: F(signs.N), U: F(signs.U), L: F(signs.L), I: signs.P.length / 3 > 65535 ? Uint32Array.from(signs.I) : Uint16Array.from(signs.I), W: signs.W, H: signs.H, S: signs.S, y: signs.y, count: signs.count, kinds: signs.kinds, full: signs.full };
    const u = styles.u.slice(0, styles.n * 16); postMessage({ rest: { skip: ids, count: list.length, meshes, chunks: [...chunks.keys()], cells, lamps: details.lamps, signs: S, board, stats, styles: { n: styles.n, u }, ms: lap } }, [u.buffer]);
  } catch (e) { postMessage({ error: String(e?.stack ?? e).slice(0, 600) }); }
};
