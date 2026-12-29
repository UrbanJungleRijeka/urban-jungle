// Compressed pictures for phones (made by tools/bake_ktx.py), in the size phones had before. On for phones since 29 Dec 2026, but not with the plain picture (chosen, or after a start that died). ?ktx=0 leaves them out, ?ktx=1 forces them.
// They stay compressed on the card: a quarter of the memory of a plain picture of the same size. An iPhone reads ASTC; a PC does not, it gets the same picture as BC7 from .shots/ktx, only on the source server, for tests.
// The files are ready for the card. An unpacker in the page (three's KTX2Loader) was tried first: its worker took 50 MB of page memory while starting.
import * as THREE from 'three';
import { free, unzip } from './free.js';
const ask = new URLSearchParams(globalThis.location?.search ?? '').get('ktx'), base = import.meta.env?.BASE_URL ?? '/';
export const KTX = { on: false, ms: 0, count: 0, kind: '' };
let card = null, row = Promise.resolve();
/** the pictures of core/textures.js that exist in this form, and the files nobody needs then (main.js, ahead) */
export const KTX_SETS = /^((concrete|stone_wall|plaster|roof_tiles|rock|asphalt)_(diff|nor|rough)|(grass|gravel)_(diff|nor)|(roof_metal|plaster_worn|pavers|brick|planks|asphalt_worn|concrete_floor)_diff|fabric_nor|street_craze)\.(jpg|webp)$/;
export const instead = f => KTX.on && (KTX_SETS.test(f) || /^facade_/.test(f));
/** main.js, right after the renderer is made. A card that knows neither kind keeps the plain pictures */
export const ktxCard = (r, phone) => { KTX.on = ask === '1' || (phone && ask !== '0'); if (!KTX.on) return; card = r; KTX.kind = r.extensions.has('WEBGL_compressed_texture_astc') ? 'astc' : import.meta.env?.DEV && r.extensions.has('EXT_texture_compression_bptc') ? 'bc7' : ''; if (!KTX.kind) KTX.on = false; };
/** a texture that can be used at once and gets its picture later. layers > 1: a texture array. ready: its promise */
export function ktx(name, { srgb = false, layers = 1, aniso = 1, repeat = true } = {}) {
  const F = KTX.kind === 'astc' ? THREE.RGBA_ASTC_4x4_Format : THREE.RGBA_BPTC_Format, t = layers > 1 ? new THREE.CompressedArrayTexture([], 1, 1, layers, F) : new THREE.CompressedTexture([], 1, 1, F); t.name = name; t.ktx = true; t.generateMipmaps = false; t.anisotropy = aniso;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  const file = fetch(`${base}${KTX.kind === 'bc7' ? '.shots/' : ''}ktx/${name}.${KTX.kind}.bin`).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }); file.catch(() => {});
  t.ready = row = row.then(async () => {
    const q = await file, zip = new Uint8Array(await q.slice(0, 2).arrayBuffer())[0] === 31 /* some hosts have unpacked it already */, b = zip ? (await unzip(q)).buffer : await q.arrayBuffer(), t0 = performance.now(), [w, h, d, n] = new Uint32Array(b, 0, 4), m = []; let o = 16; if (d !== layers) throw new Error('layers');
    for (let k = 0; k < n; k++) { const W = Math.max(1, w >> k), H = Math.max(1, h >> k), s = ((W + 3) >> 2) * ((H + 3) >> 2) * 16 * d; m.push({ data: new Uint8Array(b, o, s), width: W, height: H }); o += s; } if (o !== b.byteLength) throw new Error('length');
    t.mipmaps = m; t.image = d > 1 ? { width: w, height: h, depth: d } : { width: w, height: h }; t.needsUpdate = true; t.onUpdate = () => { t.onUpdate = null; t.mipmaps = m.map(q => ({ width: q.width, height: q.height, data: null })); m.length = 0; free(b); /* the pictures are views of it: it goes back now, not when the collector comes */ }; card.initTexture(t); KTX.ms += performance.now() - t0; KTX.count++;
  }).catch(e => console.error('missing texture', name, e));
  return t;
}
