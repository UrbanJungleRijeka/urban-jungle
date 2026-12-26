// All street geometry of one material lives in one BatchedMesh: one draw call however many tiles are in view, culled tile by tile, each tile at its own level of detail.
import * as THREE from 'three';
import { geometry } from './soup.js';
import { LODS } from './pack.js';
import { RUN } from '../../core/device.js';
import { free } from '../../core/free.js';
import { divide } from './yard.js';
const JOIN = { terrace: 'wall', concreteN: 'concrete', metalN: 'metal', metalT: 'metal', metalB: 'metal', concreteS: 'concrete' }; // different level rules in the bake, same material here
/** the same geometry in fewer bytes. The road itself keeps its fine normals: wet asphalt shows every step */
function slim(a, mk, flat) { const n = a.P.length / 3, o = { ...a }; if (!mk.startsWith('asphalt') && a.N instanceof Int16Array) { const N = o.N = new Int8Array(n * 4); for (let i = 0; i < N.length; i++) N[i] = Math.round(a.N[i] / 258.01); } const g = geometry(o); if (flat) g.setAttribute('uv', new THREE.BufferAttribute(new Uint8Array(n * 4), 4)); return g; }
export class Batches {
  constructor(group, mats) { this.group = group; this.mats = mats; this.lists = new Map(); this.parts = []; this.stats = {}; }
  /** name = key|i|j or key|i|j|level, arrays as decoded */
  add(name, a) {
    const [key, i, j, l] = name.split('|'), mk = JOIN[key] ?? key; if (key === 'shadow') { this.caster(a, name); return; } if (!this.mats[mk]) throw new Error(`no material ${key}`); this.mats[mk].prep?.(a); // a material may write into channels the bake leaves empty
    this._put(mk, key, i, j, l, a);
  }
  _put(mk, key, i, j, l, a) {
    if (!this.lists.has(mk)) this.lists.set(mk, new Map()); const L = this.lists.get(mk), id = `${key}|${i}|${j}`; let p = L.get(id); if (!p) L.set(id, p = { key, i: +i, j: +j, a: [null, null, null] }); p.a[+(l ?? 0)] = a; const s = this.stats[mk] ??= { tris: [0, 0, 0] }; s.tris[+(l ?? 0)] += a.I.length / 3;
  }
  /** the harbour ground goes into a batch of its own (computers only: phones and low have no material with `split`) */
  *split() {
    for (const [mk, L] of [...this.lists]) { const cut = this.mats[mk].split; if (!cut) continue; for (const [id, p] of [...L]) { for (let l = 0; l < 3; l++) { const a = p.a[l]; if (!a) continue; const [rest, own] = yield* divide(a, cut[1]); if (!own) continue; p.a[l] = rest; this.stats[mk].tris[l] -= own.I.length / 3; this._put(cut[0], p.key, p.i, p.j, l, own); yield; } if (!p.a.some(Boolean)) L.delete(id); } }
  }
  /** seen by the shadow camera only: layer 0 is off, environment/csm adds its own layers */
  caster(a, name) { const g = geometry(a), o = new THREE.Mesh(g, this.mats.wall.material); g.deleteAttribute('uv'); g.deleteAttribute('color'); g.deleteAttribute('normal'); o.name = `streets:shadow:${name}`; o.castShadow = true; o.receiveShadow = false; o.matrixAutoUpdate = false; o.layers.disable(0); this.group.add(o); }
  /** builds the batches. Returns the parts [{i, j, top, far, set(level | -1)}]; levels = the arrays carry coarser levels (false when built without a bake) */
  *build(levels = true) { // generator: yields between the tiles
    yield* this.split();
    const I4 = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4000);
    for (const [mk, L] of this.lists) {
      let nv = 0, ni = 0; for (const p of L.values()) for (const a of p.a) if (a) { nv += a.P.length / 3; ni += a.I.length; } const d = this.mats[mk], b = new THREE.BatchedMesh(L.size, nv, ni, d.material); yield;
      b.name = `streets:${mk}`; b.castShadow = false; b.receiveShadow = d.receive !== false; b.renderOrder = d.order ?? 0; b.matrixAutoUpdate = false; b.frustumCulled = false; b.sortObjects = d.order > 5; b.userData.kind = mk; // the ground shaders are the costly ones: near tiles first
      const flat = RUN.small && [...L.values()].every(p => p.a.every(a => !a || a.U.every(v => v === 0)));
      for (const p of L.values()) {
        const ids = p.a.map(a => { if (!a) return -1; const g = RUN.small ? slim(a, mk, flat) : geometry(a), id = b.addGeometry(g), inf = b._geometryInfo?.[id]; if (inf) { inf.boundingBox = g.boundingBox; inf.boundingSphere = g.boundingSphere; } g.dispose(); return id; }), R = LODS[p.key] ?? {}; if (RUN.small && ids[0] < 0) ids[0] = ids[1]; /* pack.js thinner() */ for (const n of [1, 2]) if (ids[n] < 0 && R[`e${n}`] && !R.keep) ids[n] = ids[n - 1]; // level not stored because it saved nothing
        const first = ids.find(q => q >= 0), inst = b.addInstance(first); b.setMatrixAt(inst, I4); let now = 0, top = -1e9; for (const a of p.a) if (a) top = Math.max(top, a.max[1]);
        this.parts.push({ i: p.i, j: p.j, top, far: mk === 'far', set: lv => { const q = lv < 0 ? -1 : levels ? ids[lv] : ids[0]; if (q === now) return; if (q < 0) b.setVisibleAt(inst, false); else { if (now < 0 || now === 0) b.setVisibleAt(inst, true); b.setGeometryIdAt(inst, q); } now = q; } }); now = -2; for (const a of p.a) if (a) free(a.P, a.N, a.U, a.C, a.I); /* the batch has its own copy */ p.a = null; yield;
      }
      b.geometry.boundingSphere = ball; b.boundingSphere = ball.clone(); this.group.add(b);
    }
    this.lists.clear(); return this.parts;
  }
}
