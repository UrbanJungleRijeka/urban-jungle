// Big arrays that nobody reads any more: their memory goes back at once. Dropping the last reference is not enough: the collector counts only the small object, not the megabytes
// behind it, and may leave them lying for seconds; on a phone that decides whether the page lives. transfer(0) detaches the buffer: every view of it has length 0 afterwards.
// Browsers without it (Safari before 17.4) do nothing here, the collector comes later. ?free=0 switches it off, for comparisons.
import { RUN } from './device.js';
const can = typeof ArrayBuffer.prototype.transfer === 'function' && !(typeof location !== 'undefined' && /[?&]free=0(&|$)/.test(location.search)), SMALL = 1 << 12;
/** free(array, buffer, [arrays] ...) -> bytes given back. Only for arrays that own their whole buffer: a view of a part of a bigger one is left alone, because others may read the rest (to free a shared buffer on purpose pass the buffer itself).
 *  Never for: data that was handed to three.js and is not on the card yet, that is read while driving, or that two objects share */
export function free(...list) {
  let n = 0; if (!can) return n;
  for (const a of list) { if (Array.isArray(a)) { n += free(...a); continue; } const view = ArrayBuffer.isView(a), b = view ? a.buffer : a; if (!(b instanceof ArrayBuffer) || b.byteLength < SMALL || (view && a.byteLength !== b.byteLength)) continue; const l = b.byteLength; try { b.transfer(0); n += l; } catch { /* memory of WebAssembly: not ours to free */ } }
  freed.bytes += n; freed.count += n ? 1 : 0; return n;
}
/** phones: the bytes of a picture (array or canvas) go as soon as the card has them, not when the whole city is there. For a texture that alone owns its picture and is never sent again; a new picture put into it needs the call again */
export function sendOnce(t) {
  if (!RUN.small || !can || !t) return t;
  t.onUpdate = () => { const i = t.source.data, d = i?.data, c = typeof HTMLCanvasElement !== 'undefined' && i instanceof HTMLCanvasElement; if (!c && !ArrayBuffer.isView(d)) return; t.onUpdate = null; t.source.data = { width: i.width, height: i.height, depth: i.depth, data: null }; if (c) { freed.bytes += i.width * i.height * 4; i.width = i.height = 1; } else free(d); }; return t;
}
/** the same, and the picture goes to the card now, not with the first drawn frame: while a phone builds the city that is up to ten seconds later. For pictures that are finished (size, filters, colour space) */
export function sendNow(renderer, ...list) { if (RUN.small) for (const t of list) { sendOnce(t); renderer.initTexture(t); } return list[0]; }
/** phones: canvases that nobody draws on or reads any more */
export function wipe(...list) { if (RUN.small) for (const c of list) { freed.bytes += c.width * c.height * 4; c.width = c.height = 0; } }
/** unzips a Blob or a Uint8Array (one gzip member) into one array of the right size; every piece, packed or unpacked, goes back as soon as it is used. new Response(blob.stream().pipeThrough(...)).arrayBuffer() holds all pieces and the joined result, and leaves
 *  the pieces to the collector. An array is read as it is, a Blob made of it would be one more copy; whoever made it gives it back afterwards. The size stands in the last four bytes. In a broken file it can be anything: above 4 MB, more than 40 times the
 *  packed size is not believed (small parts of props_phone.bin do reach 40). If a browser stumbles over the pieces, the simple way takes over: `from` is still whole then, only copies of its parts were given back */
export async function unzip(from) {
  const own = from instanceof Uint8Array, len = own ? from.length : from.size, tail = len < 18 ? null : own ? from.slice(-4) : new Uint8Array(await from.slice(-4).arrayBuffer()), size = tail ? new DataView(tail.buffer).getUint32(0, true) : 0;
  if (!size || size > Math.max(4e6, len * 40)) throw new Error('unzip: broken file');
  try { return await pieces(from, own, len, size); } catch (e) {
    freed.again++; const b = new Uint8Array(await new Response((own ? new Blob([from]) : from).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); if (b.length !== size) throw new Error('unzip: wrong length'); console.warn('unzip: in one piece,', String(e?.message ?? e)); return b;
  }
}
async function pieces(from, own, len, size) {
  const out = new Uint8Array(size), Z = new DecompressionStream('gzip'), w = Z.writable.getWriter(), r = Z.readable.getReader(); let at = 0, over = false;
  const feed = async () => { for (let k = 0; k < len && !over; k += 65536) { const e = Math.min(len, k + 65536), a = own ? from.subarray(k, e) : new Uint8Array(await from.slice(k, e).arrayBuffer()); await w.write(a); /* in a browser it has been read now, Node may still be reading */ if (!own && typeof document !== 'undefined') free(a); } if (!over) await w.close(); }, fed = feed(); fed.catch(e => { over = true; w.abort(e).catch(() => {}); }); // ends the stream: otherwise the reader below would wait for ever
  try { for (;;) { const { done, value } = await r.read(); if (done) break; if (at + value.length > size) throw new Error('wrong length'); out.set(value, at); at += value.length; free(value); } if (at !== size) throw new Error('wrong length'); await fed; return out; } catch (e) { over = true; free(out); w.abort(e).catch(() => {}); r.cancel(e).catch(() => {}); throw e; }
}
/** what was given back so far; again: how often unzip() had to take the simple way */
export const freed = { bytes: 0, count: 0, again: 0 };
