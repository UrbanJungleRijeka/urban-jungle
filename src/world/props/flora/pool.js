// Instancing for plants: like the pools in kit.js, plus overlapping detail ranges for the dithered change-over and cheap shadow stand-ins.
import * as THREE from 'three';
import { RUN } from '../../../core/device.js';
import { U } from './material.js'; import { view, cellSeen, shadow, CELL, CR } from '../kit.js';
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), qt = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), ax = new THREE.Vector3();
function grow(q, need) {
  if (q.cap >= q.full) return false; const c = Math.min(q.full, Math.max(need, q.cap * 2)), M = new THREE.InstancedBufferAttribute(new Float32Array(c * 16), 16), a = new THREE.InstancedBufferAttribute(new Float32Array(c * 4), 4); M.setUsage(THREE.DynamicDrawUsage); a.setUsage(THREE.DynamicDrawUsage);
  M.array.set(q.mat.array); a.array.set(q.a.array); for (const m of [q.im, q.pre]) if (m) { m.dispose(); m.instanceMatrix = M; } q.g.setAttribute('aux', a); q.mat = M; q.a = a; q.cap = c; return true;
}
/** the same shape for another mesh: shares all buffers. Not clone(): that copies every one of them first (20 MB on phones) */
const shell = o => { const g = new THREE.BufferGeometry(); g.name = o.name; g.setIndex(o.index); for (const k in o.attributes) g.setAttribute(k, o.attributes[k]); for (const q of o.groups) g.addGroup(q.start, q.count, q.materialIndex); g.boundingBox = o.boundingBox?.clone() ?? null; g.boundingSphere = o.boundingSphere?.clone() ?? null; g.setDrawRange(o.drawRange.start, o.drawRange.count); g.userData = o.userData; return g; };
export class PlantPool {
  /** lods: [{geo, max, share}], nearest first; shadows: [{geo, max, share}] cheap versions that are only drawn into the shadow map */
  constructor(name, lods, mats, { near = 60, shadows = [], pick = null } = {}) { this.name = name; this.pick = pick; /* {h, r}: who casts is chosen in system.js, chosen = numbers of the instances */ this.chosen = []; this.lods = lods; this.casts = shadows; this.mt = mats; this.near = near; this.items = []; this.meshes = []; this.dirty = true; this.range = lods.at(-1).max; this.n = 0; }
  add(x, y, z, yaw, sx, sy, sz, tint = 0xffffff, aut = 0, lean = 0, leanDir = 0, phase = 0) { q4.setFromAxisAngle(UP, yaw); if (lean) q4.premultiply(qt.setFromAxisAngle(ax.set(Math.cos(leanDir), 0, Math.sin(leanDir)), lean)); return this.addM(m4.compose(pv.set(x, y, z), q4, sv.set(sx, sy, sz)), tint, aut, phase); }
  addM(m, tint = 0xffffff, aut = 0, phase = 0) { this.items.push({ m: Float32Array.from(m.elements), tint, aut, phase }); return this.items.length - 1; }
  finalize(scene) {
    const Z = this.ready; if (Z) { this.ready = this.base = this.items = null; this.n = Z.n; if (!Z.n) return; this.mats = Z.mats; this.aux = Z.aux; this.cells = Z.cells; this.slot = Z.slot ?? new Uint32Array(0); return this.build(scene); } /* the final state from a file (system.js restore) */
    this.items = this.items.filter(q => !q.dead); const B = this.base, nb = B?.n ?? 0, ni = this.items.length, n = this.n = nb + ni; if (!n) return; const ks = new Float64Array(ni), order = new Uint32Array(ni); /* base: the finished planting (planted.js), sorted by cell already */ this.items.forEach((q, i) => { ks[i] = Math.floor(q.m[12] / CELL) * 65536 + Math.floor(q.m[14] / CELL); order[i] = i; }); order.sort((a, b) => ks[a] - ks[b]);
    this.mats = nb && !ni ? B.mats : new Float32Array(n * 16); this.aux = nb && !ni ? B.aux : new Float32Array(n * 4); this.slot = new Uint32Array(ni); if (nb && ni) { this.mats.set(B.mats); this.aux.set(B.aux); } const cells = nb ? Array.from(B.cells) : []; let last = null; this.base = null;
    order.forEach((id, i0) => { const i = nb + i0, q = this.items[id]; this.mats.set(q.m, i * 16); this.aux.set([q.tint, q.aut, 0, q.phase], i * 4); this.slot[id] = i; if (ks[id] !== last) { last = ks[id]; cells.push((Math.floor(q.m[12] / CELL) + 0.5) * CELL, (Math.floor(q.m[14] / CELL) + 0.5) * CELL, i, i); } cells[cells.length - 1] = i + 1; });
    this.cells = Float32Array.from(cells); this.items = null; this.build(scene);
  }
  /** the meshes of all levels; how many there are and where they stand is known by now */
  build(scene) {
    const n = this.n; let from = -1, start = -9;
    const mesh = (l, a, b, hw) => { const full = Math.min(n, l.cap), cap = RUN.small ? Math.min(full, 24) : full, g = shell(l.geo);
      const aux = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), mat = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16); aux.setUsage(THREE.DynamicDrawUsage); mat.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aux', aux); g.setAttribute('aLod', new THREE.InstancedBufferAttribute(new Float32Array([a, l.share ?? 2, b, hw]), 4, false, 1e9)); // one value for all instances
      const mk = (m0, name) => { const m = new THREE.InstancedMesh(g, m0, 1); m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.count = 0; m.visible = false; m.castShadow = false; m.receiveShadow = false; m.instanceMatrix = mat; scene.add(m); return m; }; return { a: aux, mat, g, cap, full, n: 0, close: 1e9, mk }; };
    this.lods.forEach((l, j) => {
      const last = j === this.lods.length - 1 && !l.next, q = mesh(l, start, last ? l.max * 0.94 : l.max, last ? l.max * 0.06 : l.next ? 4 : 0.01); q.min = from; q.max = l.max; q.fix = last || !!l.next; q.end = l.end ?? 1e9; q.im = q.mk(l.solo ? this.mt.solo : this.mt.colour, `props:${this.name}`); q.im.receiveShadow = true; if (!l.solo) { q.pre = q.mk(this.mt.depth, `props:${this.name}:z`); q.pre.renderOrder = -6; q.pre.userData.pre = true; } /* solo: far and small, cut out and shaded in one go for half the triangles */ this.meshes.push(q); from = l.max; start = l.max;
    }); from = -1;
    for (const l of this.casts) { const q = mesh(l, -9, 1e6, 0.01); q.min = from; q.max = l.max; q.pre = q.mk(this.mt.depth, `props:${this.name}:s`); q.pre.customDepthMaterial = this.mt.sun; q.pre.castShadow = true; q.pre.onBeforeShadow = () => { q.pre.count = q.n; }; q.pre.onAfterShadow = () => { q.pre.count = 0; }; this.meshes.push(q); from = l.max; }
  }
  /** trees within r metres, counted by cell */
  crowd(r) { const C = this.cells; let s = 0; if (this.n) for (let k = 0; k < C.length; k += 4) { const dx = C[k] - view.x, dz = C[k + 1] - view.z, d = Math.sqrt(dx * dx + dz * dz); if (d < r + CR && cellSeen(C[k], C[k + 1], d, this.near)) s += (C[k + 3] - C[k + 2]) * Math.min(1, (r + CR - d) / (2 * CR)); } return s; }
  fill() {
    this.dirty = false; if (!this.n) return;
    for (const q of this.meshes) { this.gather(q); const N = q.n; if (q.im) { q.im.count = N; q.im.visible = N > 0; if (q.pre) { q.pre.count = N; q.pre.visible = N > 0; } } else q.pre.visible = N > 0 && q.close < shadow.range; if (!N) continue; q.mat.clearUpdateRanges(); q.mat.addUpdateRange(0, N * 16); q.mat.needsUpdate = true; q.a.clearUpdateRanges(); q.a.addUpdateRange(0, N * 4); q.a.needsUpdate = true; }
  }
  gather(q) {
    if (this.pick && !q.im) { if (this.chosen.length > q.cap) grow(q, this.chosen.length); const D = q.mat.array, B = q.a.array, n = Math.min(q.cap, this.chosen.length); q.n = n; q.close = n ? 0 : 1e9; for (let j = 0; j < n; j++) { const i = this.chosen[j]; for (let c = 0; c < 16; c++) D[j * 16 + c] = this.mats[i * 16 + c]; for (let c = 0; c < 4; c++) B[j * 4 + c] = this.aux[i * 4 + c]; } return; }
    let D = q.mat.array, B = q.a.array; const C = this.cells, mats = this.mats, aux = this.aux, pad = q.im ? 5 : 0, K = U.uCrowd.value, min = q.min * K - pad, max = Math.min(q.end ?? 1e9, q.max * (q.fix ? 1 : K)) + pad; const near = q.im ? 0 : this.near, wedge = q.im && !view.all; let n = 0; q.close = 1e9; // the list is refreshed every 5 m, the shader does the exact cut
    for (let k = 0; k < C.length; k += 4) {
      const dx = C[k] - view.x, dz = C[k + 1] - view.z, d = Math.sqrt(dx * dx + dz * dz), lo = d - CR, hi = d + CR; if (lo > max || hi < min || !cellSeen(C[k], C[k + 1], d, near)) continue; if (lo < q.close) q.close = lo; const s = C[k + 2], e = C[k + 3];
      for (let i = s; i < e && (n < q.cap || (grow(q, n + 1) && (D = q.mat.array, B = q.a.array, true))); i++) { const o = i * 16, X = mats[o + 12] - view.x, Z = mats[o + 14] - view.z, r = X * X + Z * Z; if ((min > 0 && r < min * min) || r >= max * max) continue; if (wedge && r > 200) { const e = Math.sqrt(r); if ((X * view.fx + Z * view.fz) / e < Math.cos(Math.min(3.14, view.half + Math.asin(11 / e)))) continue; } /* behind the camera: only the shadow stand-in is drawn */ const t = n * 16, w = n * 4; for (let c = 0; c < 16; c++) D[t + c] = mats[o + c]; for (let c = 0; c < 4; c++) B[w + c] = aux[i * 4 + c]; n++; }
    } q.n = n;
  }
  getM(id, out) { return out.fromArray(this.mats, this.slot[id] * 16); }
  setM(id, m) { m.toArray(this.mats, this.slot[id] * 16); this.dirty = true; }
}
