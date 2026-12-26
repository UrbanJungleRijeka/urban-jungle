// Smaller downloads without any loss. The build writes a second, filtered copy of a few binary files (version-assets.mjs calls this); src/core/packed.js turns it back into exactly the same bytes.
// The files themselves stay as they are: all tools read them, and the game falls back to them. The copy is made from them in every build, so it cannot be out of date.
// Format, all of it in gzip: 'UJP1', uint32 length of the original, one byte per block of 64 KB (stride * 4 + mode), then the blocks.
// A block is read as rows of `stride` bytes and written column by column; mode 1: as differences of bytes to the row before, 2: of 16 bit numbers (sign in the lowest bit). A rest shorter than a row follows as it is.
import zlib from 'node:zlib'; import fs from 'node:fs'; import path from 'node:path'; import { unfilter, BLOCK } from '../../src/core/packed.js';
const CHOICES = [[0, 0]]; for (const s of [2, 3, 4, 6, 8, 12, 16]) for (const m of s % 2 ? [0, 1] : [0, 1, 2]) CHOICES.push([s, m]);
function filter(b, s, mode) {
  if (!s) return b; const r = Math.floor(b.length / s), o = Buffer.allocUnsafe(b.length); let p = 0; b.copy(o, r * s, r * s);
  if (mode === 2) { for (let k = 0; k < s; k += 2) for (let i = 0; i < r; i++) { const q = i * s + k, x = b[q] | b[q + 1] << 8, d = i ? x - (b[q - s] | b[q + 1 - s] << 8) << 16 >> 16 : 0, z = i ? (d << 1 ^ d >> 15) & 65535 : x; o[k * r + i] = z & 255; o[(k + 1) * r + i] = z >> 8; } return o; }
  for (let k = 0; k < s; k++) for (let i = 0; i < r; i++) o[p++] = mode && i ? b[i * s + k] - b[i * s + k - s] & 255 : b[i * s + k]; return o;
}
export function pack(file) {
  const raw = fs.readFileSync(file), b = raw[0] === 0x1f && raw[1] === 0x8b ? zlib.gunzipSync(raw) : raw, n = Math.ceil(b.length / BLOCK), head = Buffer.alloc(8 + n), out = [head]; head.write('UJP1', 0, 'latin1'); head.writeUInt32LE(b.length, 4);
  for (let i = 0; i < n; i++) { const x = b.subarray(i * BLOCK, (i + 1) * BLOCK); let best = null; for (const [s, m] of CHOICES) { const f = filter(x, s, m), l = zlib.deflateRawSync(f, { level: 4 }).length; if (!best || l < best.l) best = { l, f, c: s * 4 + m }; } head[8 + i] = best.c; out.push(best.f); }
  const all = Buffer.concat(out), back = Buffer.from(unfilter(new Uint8Array(all.buffer, all.byteOffset, all.length))); if (!back.equals(b)) throw new Error(`${path.basename(file)}: not the same after unpacking`); // the build stops rather than publish it
  return zlib.gzipSync(all, { level: 9 });
}
/** name in the build -> source file */
export const PACKED = { 'data/heights_p.bin': 'public/data/heights.bin', 'data/car_p.bin': 'src/vehicle/model/car.bin' };
