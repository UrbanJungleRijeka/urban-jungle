// Phones: the finished props from a file. Placing them live takes 11 s there, 8 s of it in one piece, and keeps 157 MB alive; here nothing is placed or drawn. public/data/props_phone.bin holds what create() in props.js
// has made at quality low, recorded by tools/bake_props_phone.mjs: solids, lamps, signals, shapes, places, wires, plants. Computers do not read it: they place everything as before.
//  * Same solids as on a computer, to the last bit and in the same order: ghosts and best times hold.
//  * Part by part: unpack, send to the card, give the numbers back, then the next. Between the parts the page gets the thread. The file itself is asked for by ready_file.js, from the start on.
//  * The file belongs to one state of the city. STAMP is written by the tool; `node tools/bake_props_phone.mjs --check` says whether it still fits. After any change of props, houses, streets, ground or plants: bake again.
import * as THREE from 'three';
import { RUN } from '../../core/device.js';
import { free, unzip } from '../../core/free.js';
import { cardBuffer } from '../../core/tiles.js';
import { CELL, Placer, Pool, paintMaterial, rng, sent, sliced } from './kit.js';
import { weathered } from './furn_kit.js';
import { harbourMaterial } from './boats.js';
import { wireMaterial } from './details.js';
import { ropeMaterial, ropesSeen } from './harbour.js';
import { runSignals } from './signals.js';
import { birdMaterial, flagMaterial, flyingGulls, laundryMaterial, runLife, steamMesh } from './life.js';
import { opener } from './signs.js';
import { createFlora } from './flora.js';
import { lettering, material as carMaterial, plates } from './vehicles/index.js';
import { FINE, FORMS, GREEN, MAGIC, farOut, posesOut, shapeOut, solidsOut, unpack } from './ready_form.js';
import { ask, drop } from './ready_file.js';
export const STAMP = '2c05150c69b2'; // written by tools/bake_props_phone.mjs
const BUILT = typeof __PROPS_STAMP__ === 'undefined' ? STAMP : __PROPS_STAMP__; // the sources as they were when this page was built (vite.config.js); the dev server does not know it

/** the file, or null: then the props are placed live */
export async function openReady(ctx) {
  if (!RUN.small || STAMP === 'none' || globalThis.__recordProps || globalThis.__dump || ctx.params?.get('props') === 'live') { drop(); return null; }
  if (BUILT !== STAMP) { console.error(`[props] props_phone.bin belongs to ${STAMP}, this build to ${BUILT}: placed live. Run: node tools/bake_props_phone.mjs <recording>`); drop(); return null; }
  try {
    const blob = await ask(), h = new Uint32Array(await blob.slice(0, 12).arrayBuffer()); if (h[0] !== MAGIC) throw new Error('wrong file');
    const raw = await unzip(blob.slice(12, 12 + h[2])), list = JSON.parse(new TextDecoder().decode(raw)); free(raw); if (list.stamp !== STAMP) throw new Error(`stamp ${list.stamp}, not ${STAMP}`); return { blob, at: 12 + h[2], list };
  } catch (e) { console.error('[props] props_phone.bin: placed live', e); return null; } finally { drop(); }
}

/** lap: notes the time of a step */
export async function createReady(ctx, file, lap) {
  const { list } = file, gl = ctx.renderer.getContext(), rest = async () => { if (ctx.slice?.due) await ctx.slice.rest(); };
  const part = async name => { const q = list.parts[name]; if (!q) throw new Error(`no part ${name}`); const b = await unzip(file.blob.slice(file.at + q.at, file.at + q.at + q.n)); if (!q.head) { const j = JSON.parse(new TextDecoder().decode(b)); free(b); return j; } const o = unpack(q.head, b); free(b); await rest(); return o; };

  const P = new Placer(ctx); await sliced(ctx, P._edges()); P.foreign = P.late = null; // ground and roads only: nothing is placed here
  /* ---- pictures, one after the other */
  const maps = []; for (const m of list.maps) { maps.push(m ? await picture(ctx, file.blob.slice(file.at + m.at, file.at + m.at + m.n, 'image/webp')) : null); await rest(); }
  const mats = list.mats.map(m => made(ctx, m, maps)); await lap('ready: pictures');

  /* ---- shapes: straight to the card */
  const geos = []; for (const name of list.shapes) {
    const o = await part(name), all = list.geos[name]; for (const [k, g] of all.entries()) { const c = {}; for (const n of ['code', 'back', 'p', 'normal', 'uv', 'color', 'aMat', 'thin']) if (o[k + n]) c[n] = o[k + n]; const q = shapeOut(g.form, c); geos[g.id] = shape(gl, g, q); free([...Object.values(c), ...Object.values(q)]); } await rest();
  }
  await lap('ready: shapes');
  /* ---- places */
  const pl = await part('places'), next = posesOut(pl, CELL, FINE), pools = []; let at = 0, sa = 0; for (const p of list.pools) {
    const lods = p.lods.map(l => ({ geo: geos[l.geo], max: l.max, cast: l.cast, receive: l.receive, ...(l.cap ? { cap: l.cap } : {}) })), q = new Pool(p.name, lods.length ? lods : [{ geo: null, max: 0 }] /* none of it stands anywhere */, mats[p.mat], { near: p.near, cap: p.cap ?? 1e9 }); q.pad = p.pad; pools.push(q); const n = p.n;
    q.take({ n, ...next(n), aux: pl.aux.slice(at * 4, (at + n) * 4), slot: p.slot ? Uint32Array.from(pl.slot.subarray(sa, sa + n)) : null }); at += n; if (p.slot) sa += n;
  } free(Object.values(pl)); await rest(); await lap('ready: places');

  /* ---- plants */
  const flora = await createFlora(ctx, P, { restored: true }); { const far = await part('far'), d = { pools: {}, imp: farOut(far, list.flora.tints, CELL), count: list.flora.count, dropped: list.flora.dropped }, g = await part('plants'), more = posesOut(g, CELL, GREEN); let a = 0, b = 0;
    for (const p of list.flora.pools) { const n = p.n, aux = new Float32Array(n * 4); for (let i = 0; i < n; i++, a++) { aux[i * 4] = list.flora.tones[g.tint[a]]; aux[i * 4 + 1] = g.aut[a] / 255; aux[i * 4 + 3] = g.phase[a] / 255; } d.pools[p.name] = { n, ...more(n), aux, ...(p.slot ? { slot: g.slot.slice(b, b += n) } : {}) }; await rest(); } free([...Object.values(far), ...Object.values(g)]); flora.restore(d); await rest(); await lap('ready: plants'); }

  /* ---- solids: put in the same order as on a computer */
  const lens = { name: 'lens', getM: (i, m) => (sig.lens.getMatrixAt(i, m), m), setM: (i, m) => { sig.lens.setMatrixAt(i, m); sig.lens.instanceMatrix.needsUpdate = true; } }, who = i => i < 1000 ? pools[i] : list.outside[i - 1000] === 'lens' ? lens : flora.pools[list.outside[i - 1000].slice(2)];
  const packed = await part('solids'), circles = packed.flag.filter(f => f & 1), s = { ...packed, ...solidsOut(packed, circles.map(f => f >> 3 & 1), packed.flag.length - circles.length) }, Q = ctx.colliders; file.solid = true; /* from here on there is no way back to placing them live */ const all = [], num = (k, v) => Number.isNaN(v) ? {} : { [k]: v }; { let c = 0, l = 0, m = 0, r = 0, g = 0, t = 0; const mates = []; for (let i = 0; i < s.flag.length; i++) {
    const f = s.flag[i], kind = list.kinds[s.kind[i]]; let o; if (f & 1) { const X = { ...num('r0', s.r0[c]) }; if (f & 66) X.breakable = !!(f & 2); if (f & 16) X.breaks = !!(f & 32); if (f & 8) { const p = X.prop = { x: s.px[m], y: s.py[m], z: s.pz[m], refs: [] }; for (let k = s.nref[m]; k--; r++) p.refs.push([who(s.rp[r]), s.ri[r]]); if (s.nglow[m]) { p.glow = []; for (let k = s.nglow[m]; k--; g++) p.glow.push(s.glow[g]); } if (s.nmate[m]) { const w = []; for (let k = s.nmate[m]; k--; t++) w.push(s.mate[t]); mates.push([p, w]); } m++; } o = Q.addCircle(s.x[c], s.z[c], s.r[c], s.y0[c], s.y1[c], kind, X); c++; if (f & 4) o.off = true; }
    else { o = Q.addSegment(s.ax[l], s.az[l], s.bx[l], s.bz[l], s.ly0[l], s.ly1[l], kind); l++; if (f & 4) o.off = true; if (f & 16) o.breaks = !!(f & 32); } all.push(o); if (!(i & 4095)) await rest();
  } for (const [p, w] of mates) p.mates = w.map(j => all[j]); } free(Object.values(s)); await rest(); await lap('ready: solids');

  /* ---- signals, signs, lamps, parked cars */
  const D = await part('data'), J = await part('more'), raw = J.signals.map(([x, y, z, edge, S, sx, sz, phase, off, g0, cycle, wave]) => ({ x, y, z, edge, s: S, stopDir: { x: sx, z: sz }, phase, off, g0, cycle, wave })), M4 = Array.from({ length: D.lens.length / 16 }, (_, i) => new THREE.Matrix4().fromArray(D.lens, i * 16));
  const sig = runSignals(ctx, raw, J.heads.map(i => raw[i]), M4); const wrongWay = J.wrongWay.map(([edge, co, ...r]) => ({ edge, co: all[co], refs: pairs(r).map(([p, i]) => [who(p), i]) })), statsS = {}, sheets = J.signs.map(q => q.slice());
  const heads = []; for (let i = 0; i < D.lamps.length; i += 3) heads.push([D.lamps[i], D.lamps[i + 1], D.lamps[i + 2]]);
  const cars = []; { let r = 0, w = 0; for (let i = 0; i < D.carN.length / 2; i++) { const refs = [], ring = []; for (let k = D.carN[i * 2]; k--; r++) refs.push([who(D.carP[r]), D.carI[r]]); for (let k = D.carN[i * 2 + 1]; k--; w++) ring.push(D.carR[w] < 0 ? null : all[D.carR[w]]); cars.push({ x: D.carX[i * 2], z: D.carX[i * 2 + 1], refs, ring, base: null }); } }
  const NONE = new THREE.Matrix4().makeScale(0, 0, 0); // the same as hide() in vehicles/index.js
  const hide = (x, z, on = true) => { let ok = false; for (const c of cars) { if (Math.abs(c.x - x) > 0.5 || Math.abs(c.z - z) > 0.5) continue; ok = true; if (!!c.base === on) continue; if (on) { c.base = c.refs.map(([p, id]) => p.getM(id, new THREE.Matrix4())); c.refs.forEach(([p, id], i) => p.setM(id, NONE.clone().setPosition(c.base[i].elements[12], c.base[i].elements[13], c.base[i].elements[14]))); } else { c.refs.forEach(([p, id], i) => p.setM(id, c.base[i])); c.base = null; } for (const o of c.ring) if (o) o.off = on; } return ok; };

  /* ---- wires, ropes, laundry, birds, steam */
  const W = await part('lines'), wm = wireMaterial(ctx), rm = ropeMaterial(ctx), still = [], ropes = []; let wash = null; for (const [i, m] of list.lines.entries()) {
    const g = new THREE.BufferGeometry(); for (const [k, w, by] of m.a) g.setAttribute(k, new THREE.BufferAttribute(by ? Float32Array.from(W[i + k], v => v / by) : W[i + k], w)); g.setIndex(new THREE.BufferAttribute(W[`${i}i`], 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...m.c), m.r); for (const a of [...Object.values(g.attributes), g.index]) a.onUpload(function () { const n = this.array.BYTES_PER_ELEMENT; free(this.array); this.array = { BYTES_PER_ELEMENT: n, byteLength: 0, length: 0 }; });
    const o = new THREE.Mesh(g, m.what === 'wires' ? wm : m.what === 'ropes' ? rm : laundryMaterial(ctx)); o.name = `props:${m.what}`; o.matrixAutoUpdate = false; if (m.what === 'wires') { o.renderOrder = 2; o.onBeforeRender = wm.ujSize; o.userData.far = m.far; still.push(o); } else if (m.what === 'ropes') { o.receiveShadow = true; o.visible = false; ropes.push(o); } else { o.castShadow = o.receiveShadow = true; wash = o; }
  }
  const dens = ctx.quality.props, gulls = flyingGulls(ctx, rng(4242), Math.round(36 * dens)), steam = J.vents.length ? steamMesh(ctx, J.vents, rng(4343)) : null, V = () => new THREE.Vector3(), flocks = J.flocks.map(f => ({ x: f.x, z: f.z, spots: f.spots, near: false, fly: 0, birds: f.birds.map(([x, y, z, yaw, ph, col]) => ({ x, y, z, yaw, pitch: 0, roll: 0, ph, t: -1, dur: 1, delay: 0, a: V(), b: V(), c: V(), d: V(), ty: 0, col })) }));
  const life = runLife(ctx, P, rng(4444), { flocks, sit: pools.find(p => p.name === 'gullSit') ?? { meshes: [] }, gulls, steam, wash, vents: J.vents }), lively = [gulls, life.pig, wash, steam].filter(Boolean); file.blob = null; await lap('ready: rest');
  return {
    P, flora, pools, heads, mine: all, stats: { ready: STAMP },
    signals: { ...sig, signals: raw.map(a => ({ x: a.x, y: a.y, z: a.z, edge: a.edge, s: a.s, stopDir: a.stopDir, wave: a.wave, state: () => sig.stateOf(a) })), waves: J.waves, stats: { heads: J.heads.length } }, signs: { placed: sheets, openStreets: opener(ctx, wrongWay, statsS), stats: statsS },
    details: { meshes: still }, harbour: { meshes: ropes, update: ropesSeen(ctx, ropes) }, life: { ...life, pools: [], meshes: lively }, parking: { placed: J.parked, raw: J.parkedRaw, hide, stats: { cars: cars.length } },
  };
}
const pairs = l => Array.from({ length: l.length / 2 }, (_, i) => [l[i * 2], l[i * 2 + 1]]);

/** one shape: its columns are on the card when this returns */
function shape(gl, g, q) {
  const o = new THREE.BufferGeometry(), pos = new Float32Array(q.p.length); for (let i = 0; i < pos.length; i++) pos[i] = q.p[i] * g.sc + g.lo[i % 3];
  const put = (n, data, type, size, each, normalized) => { const a = cardBuffer(gl, { data, type, size, each, normalized }); o.setAttribute(n, a); }; put('position', pos, gl.FLOAT, 3, 4, false); free(pos);
  for (const [n, [t, w, how]] of Object.entries(FORMS[g.form])) if (q[n]) put(n, q[n], how === 'half' ? gl.HALF_FLOAT : t === 'f32' ? gl.FLOAT : t === 'i8' ? gl.BYTE : t === 'u8' ? gl.UNSIGNED_BYTE : gl.UNSIGNED_SHORT, w, t === 'f32' ? 4 : t === 'u16' ? 2 : 1, how === 1);
  if (q.i) { const big = q.i.constructor === Uint32Array; o.setIndex(cardBuffer(gl, { data: q.i, type: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, size: 1, each: big ? 4 : 2, index: true })); }
  o.boundingBox = new THREE.Box3(new THREE.Vector3(...g.lo), new THREE.Vector3(...g.hi)); o.boundingSphere = o.boundingBox.getBoundingSphere(new THREE.Sphere()); return o;
}

/** a picture that is already as small as phones want it. core/small.js halves what three sends, so it goes to the card by hand */
async function picture(ctx, blob) {
  const gl = ctx.renderer.getContext(), im = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), S = ctx.renderer.state, h = gl.createTexture(); S.activeTexture(gl.TEXTURE0); S.bindTexture(gl.TEXTURE_2D, h);
  for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE], [gl.UNPACK_ALIGNMENT, 4]]) S.pixelStorei(k, v); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, im.width, im.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const an = ctx.renderer.extensions.get('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(ctx.quality.aniso, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); S.unbindTexture(); im.close();
  const t = new THREE.ExternalTexture(h); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** the material a recipe asks for: the same functions as when the props are placed live */
let cars = null; function made(ctx, m, maps) {
  const map = m.map >= 0 ? maps[m.map] : null; switch (m.kind) {
    case 'weathered': return weathered(ctx, map, { ground: m.ground, ...m.opt }); case 'paint': return paintMaterial(ctx, map, m.opt); case 'flag': return flagMaterial(ctx, map); case 'harbour': return harbourMaterial(ctx, map); case 'gull': return birdMaterial(ctx, true);
    case 'car': case 'glass': cars ??= { map: sent(ctx, plates(ctx)), sign: sent(ctx, lettering(ctx)) }; return carMaterial(ctx, cars.map, m.kind === 'glass', m.kind === 'glass' ? null : cars.sign);
    case 'caster': return new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); case 'shader': return new THREE.ShaderMaterial({ ...m.opt, vertexShader: m.vs, fragmentShader: m.fs }); } throw new Error(`unknown material ${m.kind}`);
}
