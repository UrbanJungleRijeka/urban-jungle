// Filtered copies of big binary files, made by the build (tools/deploy/pack-bin.mjs, format there). Same bytes after unpacking, smaller download. No three.js here: the build uses this file too.
import { free, unzip } from './free.js';
export const BLOCK = 65536;
/** Uint8Array (after gzip) -> ArrayBuffer with the original bytes */
export function unfilter(a) {
  const D = new DataView(a.buffer, a.byteOffset, a.byteLength); if (a.length < 8 || D.getUint32(0, true) !== 0x31504a55) throw new Error('not a packed file');
  const len = D.getUint32(4, true), n = Math.ceil(len / BLOCK), out = new Uint8Array(len + (len & 1)), W = new Uint16Array(out.buffer); let p = 8 + n; if (a.length !== p + len) throw new Error('packed file is not whole');
  for (let q = 0; q < n; q++) {
    const o = q * BLOCK, l = Math.min(BLOCK, len - o), s = a[8 + q] >> 2, mode = a[8 + q] & 3; if (!s) { out.set(a.subarray(p, p + l), o); p += l; continue; } const r = Math.floor(l / s);
    if (mode === 2) for (let k = 0; k < s; k += 2) { let lo = p + k * r, hi = lo + r, w = o + k >> 1, v = a[lo++] | a[hi++] << 8; const e = s >> 1; W[w] = v; for (let i = 1; i < r; i++) { const z = a[lo++] | a[hi++] << 8; v += z >>> 1 ^ -(z & 1); W[w += e] = v; } } // numbers in the order of the machine, like everywhere in this game (little-endian)
    else for (let k = 0; k < s; k++) { let f = p + k * r, w = o + k, v = 0; for (let i = 0; i < r; i++, w += s) out[w] = v = mode ? v + a[f++] : a[f++]; }
    out.set(a.subarray(p + r * s, p + l), o + r * s); p += l;
  }
  return len & 1 ? out.buffer.slice(0, len) : out.buffer;
}
/** the packed copy of a file as ArrayBuffer, or null: then the caller reads the file itself. Only builds have copies; their address carries a hash of the content, so an old one in the cache of a browser is never met */
export const PACKED = import.meta.env?.VITE_PACKED === '1';
export const packed = async url => PACKED ? unpack(url) : null;
/** the same for a file that is always packed (data/ground_made.bin) */
export async function unpack(url) {
  try { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); const z = await r.blob(), u = new Uint8Array(await z.slice(0, 2).arrayBuffer()), a = u[0] === 0x1f && u[1] === 0x8b ? await unzip(z) : new Uint8Array(await z.arrayBuffer()), out = unfilter(a); free(a); return out; }
  catch (e) { console.warn('[packed] not usable, the game goes on without it:', url, e.message); return null; }
}
