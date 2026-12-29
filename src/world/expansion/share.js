import { tex } from '../../core/textures.js';
import * as THREE from 'three';
import { free, sendOnce } from '../../core/free.js';
// On phones every square of the region is built by itself (squares.js). What all
// squares have in common, materials above all, is then made only once. The PC
// builds the region in one piece and has no such store.
export const once = (ctx, name, make) => {
  const store = ctx.regionShared;
  if (!store) return make();
  if (!store.has(name)) store.set(name, make());
  return store.get(name);
};

/** Phones: pictures only the region asks for, at half the size on the way in (core/small.js halves them once more on the card). */
const LIGHT = new Set(['brick', 'planks', 'concrete_floor', 'pavers', 'asphalt_worn']), seen = new Set();
export function picture(ctx, name, part = 'diff') {
  const file = name + '_' + part + '.jpg', t = tex(file, part === 'diff');
  if (!ctx.quality?.phone || !(LIGHT.has(name) || part === 'rough') || seen.has(file) || t.ktx) return t;
  seen.add(file);
  if (t.source.data) return t;                           // it has come already
  Object.defineProperty(t, 'image', { configurable: true, get() { return this.source.data; }, set(i) {
    const c = document.createElement('canvas'); c.width = i.width >> 1; c.height = i.height >> 1;
    c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); this.source.data = c;
  } });
  return sendOnce(t);
}

/** A growing row of numbers for the card. An ordinary list leaves a copy behind each time it grows, and a phone keeps those for seconds; here the old one goes back at once. */
export class List {
  constructor(Type = Float32Array) { this.a = new Type(3072); this.length = 0; }
  room(n) { if (this.length + n > this.a.length) { const old = this.a; this.a = new old.constructor(Math.max(old.length * 2, this.length + n)); this.a.set(old); free(old); } }
  two(x, y) { this.room(2); const a = this.a; a[this.length++] = x; a[this.length++] = y; }
  three(x, y, z) { this.room(3); const a = this.a; a[this.length++] = x; a[this.length++] = y; a[this.length++] = z; }
  four(x, y, z, w) { this.room(4); const a = this.a; a[this.length++] = x; a[this.length++] = y; a[this.length++] = z; a[this.length++] = w; }
  all(v) { const n = v.length; this.room(n); const a = this.a; for (let i = 0; i < n; i++) a[this.length++] = v[i]; }
  /** the finished numbers as an attribute; the list is empty afterwards */
  attribute(size) { const v = this.a.slice(0, this.length); this.drop(); return new THREE.BufferAttribute(v, size); }
  index() {
    let wide = false; for (let i = this.length; i-- && !wide;) wide = this.a[i] >= 65535;
    const v = new (wide ? Uint32Array : Uint16Array)(this.length); for (let i = 0; i < v.length; i++) v[i] = this.a[i];
    this.drop(); return new THREE.BufferAttribute(v, 1);
  }
  drop() { free(this.a); this.a = new this.a.constructor(0); this.length = 0; }
}
