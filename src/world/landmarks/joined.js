// Middle and far level of all landmarks, joined: one mesh per material and part of town instead of one per landmark and material (about 485 meshes become 40).
// Every mesh holds both levels of all its landmarks; which of them are drawn is decided by the index list, written anew when a landmark changes its level.
// Whole parts of town behind the camera are left out as before: the bounding sphere covers only what is drawn. The street level stays apart (landmarks.js).
import * as THREE from 'three';
import { unpackSteps } from './pack.js';
/** west (station, harbour), centre with the old town, Sušak and Trsat */
const TOWN = [[-352, -71], [144, 237], [706, -113]];
/** moving water keeps its own meshes */
export const SOLO = new Set(['jet', 'water']);
export const ORDER = { orn: 1, grime: 2, sign: 3 };
const STEP = 8192;

export class Joined {
  constructor(parts, M, group) {
    this.sets = new Map(); this.dirty = new Set(); this.group = group; this.M = M;
    for (const p of parts) { const t = this._town(p); for (const l of [1, 2]) for (const q of p.lv[l] ?? []) { if (SOLO.has(q.m)) continue; const k = t + q.m; let s = this.sets.get(k); if (!s) this.sets.set(k, s = { m: q.m, t, n: 0, k: 0, vn: 0, vk: 0, list: [] }); s.n += q.n; s.k += q.k; } }
  }
  _town(p) { let b = 0, d = 1e18; TOWN.forEach(([x, z], i) => { const e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < d) { d = e; b = i; } }); return b; }
  /** takes one packed mesh of level l in, turned and scaled to its place in the world */
  *add(it, l, q, data, heightAt) {
    const p = it.p, s = this.sets.get(this._town(p) + q.m), g = yield* unpackSteps(data, q, p, heightAt), A = g.attributes, n = q.n;
    s.a ??= { position: new Float32Array(s.n * 3), normal: new Int16Array(s.n * 4), uv: new Float32Array(s.n * 2), color: new Uint8Array(s.n * 4), aux: new Uint16Array(s.n * 2) }; s.src ??= new (s.n > 65535 ? Uint32Array : Uint16Array)(s.k);
    const ca = Math.cos(p.a), sa = Math.sin(p.a), P = A.position.array, N = A.normal.array, D = s.a, v0 = s.vn, ix = g.index.array, k0 = s.vk;
    for (let from = 0; from < n; from += STEP) {
      for (let i = from, e = Math.min(n, from + STEP); i < e; i++) {
        const x = p.o[0] + P[i * 4] * p.s, z = p.o[2] + P[i * 4 + 2] * p.s, j = (v0 + i) * 3, m = (v0 + i) * 4, nx = N[i * 4], nz = N[i * 4 + 2];
        D.position[j] = p.c[0] + ca * x - sa * z; D.position[j + 1] = p.o[1] + P[i * 4 + 1] * p.s; D.position[j + 2] = p.c[1] + sa * x + ca * z;
        D.normal[m] = Math.round((ca * nx - sa * nz) * 180); D.normal[m + 1] = N[i * 4 + 1] * 180; D.normal[m + 2] = Math.round((sa * nx + ca * nz) * 180); // 127 * sqrt(2) * 180 still fits; the shader makes the length 1
      } yield;
    }
    D.uv.set(A.uv.array, v0 * 2); D.color.set(A.color.array, v0 * 4); D.aux.set(A.aux.array, v0 * 2); for (let i = 0; i < q.k; i++) s.src[k0 + i] = ix[i] + v0;
    const bx = p.o[0] + q.bs[0] * p.s, bz = p.o[2] + q.bs[2] * p.s; s.list.push({ it, l, from: k0, k: q.k, ball: new THREE.Sphere(new THREE.Vector3(p.c[0] + ca * bx - sa * bz, p.o[1] + q.bs[1] * p.s, p.c[1] + sa * bx + ca * bz), q.bs[3] * p.s) }); (it.sets ??= new Set()).add(s);
    s.vn += n; s.vk += q.k; g.dispose(); yield;
  }
  /** all parts are in: make the meshes */
  *build() {
    for (const s of this.sets.values()) {
      const g = new THREE.BufferGeometry(), D = s.a, B = (a, n, u = false) => new THREE.BufferAttribute(a, n, u); g.setAttribute('position', B(D.position, 3)); g.setAttribute('normal', B(D.normal, 4, true)); g.setAttribute('uv', B(D.uv, 2)); g.setAttribute('color', B(D.color, 4, true)); g.setAttribute('aux', B(D.aux, 2, true));
      const ix = B(new s.src.constructor(s.k), 1); ix.setUsage(THREE.DynamicDrawUsage); g.setIndex(ix); g.setDrawRange(0, 0); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); // dynamic: core/lean.js leaves the list in memory
      const me = s.mesh = new THREE.Mesh(g, this.M[s.m]); me.name = `joined:${s.t}:${s.m}`; me.matrixAutoUpdate = false; me.castShadow = false; me.receiveShadow = s.m !== 'grime'; me.renderOrder = ORDER[s.m] ?? 0; me.visible = false; this.group.add(me); s.a = null; this.dirty.add(s); yield;
    }
  }
  /** landmark `it` has changed its level (it.cur) */
  touch(it) { for (const s of it.sets ?? []) this.dirty.add(s); }
  flush() {
    for (const s of this.dirty) {
      const g = s.mesh.geometry, ix = g.index, b = g.boundingSphere; let k = 0; b.makeEmpty();
      for (const e of s.list) if (e.it.cur === e.l) { ix.array.set(s.src.subarray(e.from, e.from + e.k), k); k += e.k; b.union(e.ball); }
      s.mesh.visible = k > 0; g.setDrawRange(0, k); if (k) { ix.clearUpdateRanges(); ix.addUpdateRange(0, k); ix.needsUpdate = true; }
    } this.dirty.clear();
  }
}