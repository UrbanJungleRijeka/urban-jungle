// The houses are planned and built in a thread of their own (house_worker.js) while the menu is open and the other modules load. It runs the same plan() of buildings.js on the same map, so the result is the same to the last bit; there is no baked file that could be out of date.
//  * begin(): main.js calls it as soon as the ground is there. Null when the browser cannot do it or does not report more than 4 GB of memory (the map exists twice for a few seconds; Firefox and Safari report nothing): then buildings.js calculates here, as on test pages. ?thread=0 switches it off, ?thread=1 forces it on test pages.
//  * take(): buildings.js asks for the result. Nothing is entered before all of it is here: an error, a thread that gives no sign of life for 5 s (it sends one every second) or another list of landmarks lead to a null and with it to the calculation here, never to half a city.
// What a house, wall or bay keeps must be plain (numbers, texts, lists, Maps), and plan() may use only the map, the ground, roads.nearest, colliders.add... and landmarks.skip.
import * as THREE from 'three';
const QUIET = 10; // half seconds

export function begin(ctx, { text, heights, wet }, small = !(navigator.deviceMemory > 4)) {
  if (small || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return null;
  const G = ctx.ground, asset = globalThis.ujAsset ?? (u => u), got = { solids: null, meshes: [], houses: [], draw: [], rest: null }, me = { ms: 0, longest: 0, state: 'works' }; let w, quiet = 0, end; const all = new Promise(r => { end = r; });
  const stop = why => { if (me.state !== 'works') return; me.state = why ?? 'done'; w?.terminate(); w = null; if (why) { console.warn(`[houses] thread not used, building here: ${why}`); got.solids = got.rest = null; got.meshes.length = got.houses.length = got.draw.length = 0; } end(!why); };
  try {
    w = new Worker(new URL('./house_worker.js', import.meta.url), { type: 'module' });
    w.onerror = e => { e.preventDefault?.(); stop(e.message || 'the thread did not start'); }; w.onmessageerror = () => stop('a message could not be read');
    w.onmessage = e => { const t = performance.now(), m = e.data; quiet = 0; if (m.error) return stop(m.error); if (m.solids) got.solids = m; else if (m.mesh) got.meshes.push(m); else if (m.houses) for (const B of m.houses) { got.houses.push(B); for (const w of B.walls ?? []) if (w.picks) { const T = w.picks; delete w.picks; w.pick = (k, f) => T.get(`${k},${f}`); } } else if (m.draw) got.draw.push(m.draw); else if (m.rest) got.rest = m.rest; const d = performance.now() - t; me.ms += d; me.longest = Math.max(me.longest, d); if (m.rest) { me.at = Math.round(t); stop(); } };
    const raster = G._raster.slice(); w.postMessage({ text, heights, wet, raster, rw: G._rw, rh: G._rh, scale: G._rasterScale, landmarks: asset(new URL(`${import.meta.env?.BASE_URL ?? '/'}data/landmarks.bin`, document.baseURI).href), quality: { name: ctx.quality.name, detailFar: ctx.quality.detailFar, phone: ctx.quality.phone === true } }, [heights.buffer, wet.buffer, raster.buffer]);
  } catch (e) { stop(String(e.message ?? e)); return null; }
  me.take = async (Details, Signs) => {
    const t0 = performance.now(), Z = ctx.slice, rest = async () => { if (Z?.due) await Z.rest(); }; quiet = 0; const watch = setInterval(() => { if (++quiet > QUIET) stop('no sign of life'); }, 500); // counted in ticks: a long block of the game itself is not silence of the thread
    try {
      if (!await all) return null; me.waited = Math.round(performance.now() - t0); const { rest: R, solids: S } = got, skip = ctx.mods.landmarks?.skip ?? new Set(); if (R.skip.length !== skip.size || R.skip.some(i => !skip.has(i))) throw new Error('other landmarks than in the thread'); if (got.houses.length !== R.count || got.meshes.length !== R.meshes || got.draw.reduce((a, o) => a + o.length, 0) !== R.board.size) throw new Error('not everything arrived');
      const details = new Details(ctx), chunks = new Map(), signs = Object.create(Signs.prototype); details.lamps = R.lamps; for (const [k, x, z, r, L] of R.cells) { await rest(); const walls = []; for (let i = 0; i < L.length; i += 2) walls.push(got.houses[L[i]].walls[L[i + 1]]); if (walls.includes(undefined)) throw new Error('a wall is missing'); details.cells.set(k, { walls, x, z, r, d: null }); }
      for (const k of R.chunks) chunks.set(k, { f: NONE, r: NONE, t: NONE }); for (const m of got.meshes) chunks.get(m.k)[m.mesh] = ready(m);
      const c = document.createElement('canvas'); c.width = R.board.width; c.height = R.board.height; await board(c.getContext('2d'), got.draw, R.board.names, rest); Object.assign(signs, R.signs, { c, I: new THREE.BufferAttribute(R.signs.I, 1) });
      const D = S.solids, C = ctx.colliders; for (let i = 0, n = 0; i < D.length; i += 8) { if (++n % 256 === 0) await rest(); const kind = S.kinds[D[i + 7]]; if (D[i] === 0) C.addSegment(D[i + 1], D[i + 2], D[i + 3], D[i + 4], D[i + 5], D[i + 6], kind); else C.addCircle(D[i + 1], D[i + 2], D[i + 3], D[i + 4], D[i + 5], kind); } // last: from here on nothing can go wrong any more
      const now = performance.now(); me.total = Math.round(now - t0); me.inside = R.ms; return { list: got.houses, chunks, details, signs, stats: R.stats, styles: R.styles, T: { t0, plan: now, emit: now } };
    } catch (e) { console.warn(`[houses] result of the thread not used, building here: ${e.message ?? e}`); return null; } finally { clearInterval(watch); got.solids = got.rest = null; got.meshes = []; got.draw = []; if (me.state === 'works') stop('given up'); }
  };
  return me;
}
/** draws what the thread wrote down (Pen in house_worker.js): '=x' sets a value, '~x' sets a gradient, all others are calls */
export async function board(g, parts, names, rest) {
  const fills = []; for (const o of parts) for (let i = 0, n = 0; i < o.length; i += 2 + o[i + 1]) { if (++n % 64 === 0) await rest(); const k = names[o[i]], a = o.slice(i + 2, i + 2 + o[i + 1]); if (k[0] === '=') g[k.slice(1)] = a[0]; else if (k[0] === '~') g[k.slice(1)] = fills[a[0]]; else if (k === 'stop') fills[a[0]].addColorStop(a[1], a[2]); else { const r = g[k](...a); if (k.endsWith('Gradient')) fills.push(r); } }
}
const NONE = { n: 0 };
/** a buffer of a chunk as buildings.js knows it (facade.js Buf), already finished */
const ready = m => ({ n: m.n, idx: { length: m.index.length }, a: null, geometry() { const g = new THREE.BufferGeometry(); for (const [name, a, k, norm] of m.attrs) g.setAttribute(name, new THREE.BufferAttribute(a, k, norm)); g.setIndex(new THREE.BufferAttribute(m.index, 1)); const [x, y, z, r] = m.ball, b = m.box; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), r); g.boundingBox = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])); return g; } });
