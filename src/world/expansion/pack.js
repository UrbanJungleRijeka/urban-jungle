// Phones: the shapes of a tile in less room, and only on the graphics card.
// Directions take 4 bytes instead of 12, colours 4 (or 8 where they are brighter
// than white). Every entry stays on 4 bytes: Apple's chips read nothing else directly.
// Once the card has an array the page lets it go. So nobody may read a packed shape
// later: its size is worked out here.
import * as THREE from 'three';
import { free } from '../../core/free.js';

const half = THREE.DataUtils.toHalfFloat;
function slim(name, a) {
  const from = a.array, n = a.count;
  if (name === 'normal') {
    const to = new Int8Array(n * 4);
    for (let i = 0, k = 0, j = 0; i < n; i++, j += 4) for (let c = 0; c < 3; c++) to[j + c] = Math.round(from[k++] * 127);
    return new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(to, 4), 3, 0, true);
  }
  let most = 0;
  for (let k = 0; k < from.length; k++) if (from[k] > most) most = from[k];
  const small = most <= 1, to = small ? new Uint8Array(n * 4) : new Uint16Array(n * 4);
  // Dark colours need finer steps than 1/255: they go as half floats too, if they are all dark.
  if (small && most < .25) return slimHalf(from, n);
  for (let i = 0, k = 0, j = 0; i < n; i++, j += 4) for (let c = 0; c < 3; c++) { const v = Math.max(0, from[k++]); to[j + c] = small ? Math.round(v * 255) : half(v); }
  const b = new THREE.InterleavedBuffer(to, 4);
  if (!small) b.isFloat16BufferAttribute = true;
  return new THREE.InterleavedBufferAttribute(b, 3, 0, small);
}
function slimHalf(from, n) {
  const to = new Uint16Array(n * 4);
  for (let i = 0, k = 0, j = 0; i < n; i++, j += 4) for (let c = 0; c < 3; c++) to[j + c] = half(Math.max(0, from[k++]));
  const b = new THREE.InterleavedBuffer(to, 4); b.isFloat16BufferAttribute = true;
  return new THREE.InterleavedBufferAttribute(b, 3, 0, false);
}
// Quads made one by one repeat the points they share. Points that are the same in
// everything, to the last bit of what the card gets, become one.
let table = new Int32Array(1 << 12);
function weld(g) {
  const index = g.index, n = g.attributes.position.count; if (!index || n < 64) return;
  const L = Object.entries(g.attributes).map(([name, a]) => { const r = a.data ?? a, s = r.stride ?? r.itemSize, A = r.array; return A.byteOffset % 4 || s * A.BYTES_PER_ELEMENT % 4 ? null : { name, a, r, s, A, w: s * A.BYTES_PER_ELEMENT / 4, u: new Uint32Array(A.buffer, A.byteOffset, A.byteLength / 4 | 0) }; });
  if (L.includes(null)) return;
  let size = 1 << 12; while (size < n * 2) size <<= 1;
  if (table.length < size) table = new Int32Array(size); const slot = table.subarray(0, size).fill(-1), to = new Uint32Array(n), keep = new Uint32Array(n); let m = 0;
  for (let i = 0; i < n; i++) {
    let h = 17; for (const { u, w } of L) for (let k = i * w, e = k + w; k < e; k++) h = Math.imul(h ^ u[k], 0x9E3779B1) ^ h >>> 15;
    for (h &= size - 1; ; h = h + 1 & size - 1) {
      const o = slot[h]; if (o < 0) { slot[h] = m; keep[m] = i; to[i] = m++; break; }
      const j = keep[o]; let same = true; for (const { u, w } of L) { for (let k = 0; same && k < w; k++) same = u[i * w + k] === u[j * w + k]; if (!same) break; }
      if (same) { to[i] = o; break; }
    }
  }
  if (m > n * .85) { free(to, keep); return; }           // not worth a second list
  for (const { name, a, r, s, A } of L) {
    const B = new A.constructor(m * s); for (let i = 0; i < m; i++) for (let k = 0, p = i * s, q = keep[i] * s; k < s; k++) B[p + k] = A[q + k];
    let c; if (a.isInterleavedBufferAttribute) { const d = new THREE.InterleavedBuffer(B, s); if (r.isFloat16BufferAttribute) d.isFloat16BufferAttribute = true; c = new THREE.InterleavedBufferAttribute(d, a.itemSize, a.offset, a.normalized); } else { c = new a.constructor(B, a.itemSize, a.normalized); c.gpuType = a.gpuType; }
    g.setAttribute(name, c); free(A);
  }
  const old = index.array, I = new (m > 65535 ? Uint32Array : Uint16Array)(old.length); for (let i = 0; i < I.length; i++) I[i] = to[old[i]];
  g.setIndex(new THREE.BufferAttribute(I, 1)); free(old, to, keep);
}
function sent() { const a = this.array; this.onUploadCallback = () => {}; free(a); }

/** The PC: the shapes stay exactly as they are, but the copy in the page goes once the card has it. */
export function lend(root) {
  root.traverse(o => {
    const g = o.geometry;
    if (!g?.userData.tile || g.userData.packed || o.isInstancedMesh || g.isInstancedBufferGeometry) return;
    g.userData.packed = true;
    if (!g.boundingSphere && g.attributes.position) g.computeBoundingSphere();
    for (const a of [...Object.values(g.attributes), g.index]) if (a && !a.isInterleavedBufferAttribute) a.onUploadCallback = sent;
  });
}

/** all: also shapes that outlive their tile (what was noted on the spot) */
export function pack(root, all = false) { for (const _ of packing(root, all)); }
/** the same with a pause after every shape: a long stretch of road takes 10 ms on a phone */
export function* packing(root, all = false) {
  const list = []; root.traverse(o => list.push(o));
  for (const o of list) {
    const g = o.geometry;
    if (!g || !(all || g.userData.tile) || g.userData.packed || o.isInstancedMesh) continue;
    g.userData.packed = true;
    if (!g.boundingSphere && g.attributes.position) g.computeBoundingSphere();
    if (g.isInstancedBufferGeometry) continue;             // plants: their list is read while driving
    for (const name of ['normal', 'color']) {
      const a = g.attributes[name];
      if (a?.itemSize === 3 && a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) { g.setAttribute(name, slim(name, a)); free(a.array); }
    }
    // Lines and lamps of a road: near ones exact, far ones roughly, which is what half floats are.
    for (const name of ['paint', 'bore']) {
      const a = g.attributes[name];
      if (a?.array instanceof Float32Array) g.setAttribute(name, new THREE.Float16BufferAttribute(Uint16Array.from(a.array, v => half(Math.max(-6e4, Math.min(6e4, v)))), a.itemSize)), free(a.array);
    }
    yield;
    if (!g.groups.length && !g.morphAttributes.position) weld(g);
    for (const a of [...Object.values(g.attributes), g.index]) if (a) (a.isInterleavedBufferAttribute ? a.data : a).onUploadCallback = sent;
    yield;
  }
}
