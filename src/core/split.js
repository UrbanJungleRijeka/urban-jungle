// Cuts one big scattered mesh (suburb houses, woods, far streets) into square cells, so that every camera draws only the cells it can see.
// The picture stays the same; a view needs about a quarter of the triangles, for a handful of draw calls more.
import * as THREE from 'three';

/** me: InstancedMesh whose instances stand still, or an indexed Mesh; both in world coordinates (identity matrix). Replaces me in its parent and returns the pieces */
export function split(me, cell = 1200) {
  const parent = me.parent, cells = new Map(), put = (x, z, i) => { const k = `${Math.floor(x / cell)},${Math.floor(z / cell)}`; let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(i); }, out = [];
  if (me.isInstancedMesh) { const A = me.instanceMatrix.array; for (let i = 0; i < me.count; i++) put(A[i * 16 + 12], A[i * 16 + 14], i); }
  else { const I = me.geometry.index.array, P = me.geometry.attributes.position.array; for (let i = 0; i < I.length; i += 3) put(P[I[i] * 3], P[I[i] * 3 + 2], i); }
  if (cells.size < 2) return [me];
  for (const ids of cells.values()) {
    let p; if (me.isInstancedMesh) {
      const M = me.instanceMatrix.array, C = me.instanceColor?.array; p = new THREE.InstancedMesh(me.geometry, me.material, ids.length); if (C) p.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(ids.length * 3), 3);
      ids.forEach((i, k) => { p.instanceMatrix.array.set(M.subarray(i * 16, i * 16 + 16), k * 16); if (C) p.instanceColor.array.set(C.subarray(i * 3, i * 3 + 3), k * 3); }); p.computeBoundingSphere();
    } else {
      const g0 = me.geometry, I = g0.index.array, P = g0.attributes.position.array, J = new I.constructor(ids.length * 3), b = new THREE.Box3(), v = new THREE.Vector3(); ids.forEach((i, k) => { for (let j = 0; j < 3; j++) { const n = J[k * 3 + j] = I[i + j]; b.expandByPoint(v.set(P[n * 3], P[n * 3 + 1], P[n * 3 + 2])); } });
      const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(g0.attributes)) g.setAttribute(n, a); g.setIndex(new THREE.BufferAttribute(J, 1)); g.boundingBox = b; g.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); p = new THREE.Mesh(g, me.material);
    }
    p.name = me.name; p.matrixAutoUpdate = false; p.renderOrder = me.renderOrder; p.castShadow = me.castShadow; p.receiveShadow = me.receiveShadow; p.layers.mask = me.layers.mask; p.visible = me.visible; p.frustumCulled = true; parent?.add(p); out.push(p);
  }
  parent?.remove(me); if (me.isInstancedMesh) me.dispose(); return out;
}
