// Facade atlases (drawn by tools/bake_facades.mjs) and the tiling noise map. Both atlases are premultiplied and stay gamma encoded:
// the shaders divide by alpha first and square afterwards, which keeps cut-out edges clean at every mip level.
import * as THREE from 'three';
import { RUN } from '../../core/device.js';
import { KTX, ktx } from '../../core/ktx.js';
const cache = new Map();
export function atlasTex(ctx, name) {
  const file = `${name}${ctx.quality.name === 'low' ? '_low' : ''}.webp`; if (cache.has(file)) return cache.get(file);
  if (KTX.on) { const c = ktx(name, { aniso: ctx.quality.aniso, repeat: false }); cache.set(file, c); jobs.push(c.ready); /* the city waits for it, as for the others */ return c; } // its colours are multiplied by alpha already
  const t = new THREE.TextureLoader().load(`${import.meta.env?.BASE_URL ?? '/'}textures/${file}`, undefined, undefined, () => console.error('missing texture', file));
  t.premultiplyAlpha = true; t.anisotropy = ctx.quality.aniso; cache.set(file, t); return t;
}
/** decal rects in px of the 2048 sheet (y from the top) + size in metres */
export const DECAL = {
  intercom: [1800, 0, 120, 200, 0.2, 0.33], hours: [1924, 0, 120, 200, 0.2, 0.33], power: [1800, 210, 244, 200, 0.6, 0.5], gas: [1800, 420, 244, 200, 0.55, 0.46],
  tag0: [0, 650, 508, 250, 2.6, 1.27], tag1: [512, 650, 508, 250, 2.6, 1.27], tag2: [1024, 650, 508, 250, 2.4, 1.17], tag3: [1536, 650, 508, 250, 2.2, 1.07], tag4: [0, 905, 508, 250, 1.9, 0.93], tag5: [512, 905, 508, 250, 2.6, 1.27], tag6: [1024, 905, 508, 250, 2.4, 1.17], tag7: [1536, 905, 508, 250, 1.6, 0.78],
  post0: [0, 1165, 250, 350, 0.7, 1], post1: [254, 1165, 250, 350, 0.7, 1], post2: [508, 1165, 250, 350, 0.7, 1], post3: [762, 1165, 250, 350, 0.7, 1], post4: [1016, 1165, 250, 350, 0.7, 1],
  cellar: [1280, 1165, 340, 200, 0.85, 0.5], vent: [1624, 1165, 200, 200, 0.28, 0.28], hole: [1828, 1165, 200, 200, 0.22, 0.22], drip: [1280, 1370, 180, 360, 0.9, 1.9], rust: [1464, 1370, 180, 360, 0.8, 1.5], buff: [1648, 1370, 390, 200, 2.6, 1.3],
  laundry: [0, 1525, 760, 254, 3, 1], laundry2: [0, 1785, 760, 254, 3, 1], pots: [764, 1525, 510, 254, 1.05, 0.52],
  plates: [764, 1790, 250, 250, 0.7, 0.7], meters: [1020, 1790, 262, 160, 1.05, 0.64], sobe: [1290, 1905, 100, 130, 0.26, 0.34],
};
let noise = null;
/** 256 px tiling RGBA: r soft clouds, g fine clouds, b vertical-streak friendly grain, a independent soft clouds */
export function noiseTex() { if (!noise) for (const _ of noiseSteps()); return noise; }
/** the same in steps of 32 rows */
export function* noiseSteps() {
  if (noise) return; const N = 256, d = new Uint8Array(N * N * 4); let s = 91; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) / 16777216; };
  const layer = f => { const g = new Float32Array(f * f); for (let i = 0; i < g.length; i++) g[i] = rnd(); return (x, y) => { const u = x * f / N, v = y * f / N, i = Math.floor(u), j = Math.floor(v); let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const q = (p, r) => g[((r % f) + f) % f * f + ((p % f) + f) % f]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; }; };
  for (const [c, fs] of [[4, 8, 16, 32, 64], [16, 32, 64, 128], [64, 128, 256], [3, 7, 15, 31, 63]].entries()) {
    const L = fs.map(layer), o = new Float32Array(N * N); let lo = 9, hi = -9; for (let y = 0; y < N; y++) { if (y % 32 === 0) yield; for (let x = 0; x < N; x++) { let v = 0, a = 0.5; for (const l of L) { v += l(x, y) * a; a *= c === 2 ? 0.8 : 0.52; } o[y * N + x] = v; if (v < lo) lo = v; if (v > hi) hi = v; } }
    for (let i = 0; i < o.length; i++) d[i * 4 + c] = (o[i] - lo) / (hi - lo) * 255;
  }
  noise = new THREE.DataTexture(d, N, N); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.anisotropy = 4; noise.needsUpdate = true;
}

/** Scanned surfaces (tools/fetch_facades.mjs) as texture arrays: c = warm/cool, lightness, roughness; n = normal x, y, height. Decoded off the main thread, uploaded straight from the bitmap. */
export const SCAN = { plasterA: 0, plasterB: 1, stone: 2, peel: 0, paint: 1, concrete: 2, brickPlaster: 3, tiles: 4 };
/** phones: main.js asks for the material of the fronts right after the car, to have its program compiled. The files come then too, but they are unpacked (44 to 55 MB together) only when the houses are being built: open(), called by scanTex(ctx, true) */
let open = null; const gate = RUN.lite ? new Promise(r => { open = r; }) : null;
let scans = null, rooms = null, row = Promise.resolve(); const jobs = [], inTurn = f => RUN.lite ? row = row.then(f, f) : f(); // phones: one after another
export const scansReady = () => Promise.all(jobs);
const stack = (ctx, name, layers) => {
  if (KTX.on) { const t = ktx(name, { layers, aniso: ctx.quality.aniso }); jobs.push(t.ready); return t; }
  const low = ctx.quality.name === 'low' || ctx.quality.name === 'medium' ? '_low' : '', t = new THREE.DataArrayTexture(null, 1, 1, 1); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = ctx.quality.aniso; t.name = name;
  const file = () => fetch(`${import.meta.env?.BASE_URL ?? '/'}textures/${name}${low}.webp`).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); });
  if (globalThis.createImageBitmap) { const early = gate && file(); early?.catch(() => {}); /* reported below */ jobs.push(inTurn(() => (gate ? gate.then(() => early) : file()).then(b => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })).then(b => { const I = t.image = { data: b, width: b.width, height: b.height / layers, depth: layers }; t.needsUpdate = true; if (RUN.lite) { t.onUpdate = () => { t.onUpdate = null; b.close(); t.source.data = { ...I, data: null }; }; /* the card has it */ ctx.renderer.initTexture(t); /* now, before the next one is unpacked */ } }).catch(e => console.error('missing texture', name, e)))); }
  return t;
};
/** pictures of the rooms behind the windows, one layer each (shops.js) */
export const roomTex = ctx => rooms ??= { value: stack(ctx, 'facade_rooms', 34) };
/** houses: true when the houses themselves ask, see open */
export function scanTex(ctx, houses) { if (houses) open?.(); return scans ??= { tAc: { value: stack(ctx, 'facade_2kc', 3) }, tAn: { value: stack(ctx, 'facade_2kn', 3) }, tBc: { value: stack(ctx, 'facade_matc', 10) }, tBn: { value: stack(ctx, 'facade_matn', 10) } }; }
