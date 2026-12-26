// The numbers are in public/data/park_lines.bin: length of the list (32 bit), list as JSON, then 12 bytes a vertex and 16 bit an index per car.
// Phones: seams, handles, dark rear trim, reflectors and plate frames as flat strips for the simple shape of the parked cars (made by vehicles_r2/lines/bake_lines.mjs from shape.js and vehicles.bin). Joined to that shape when it is loaded: no draw call and no shader more
const COL = [[255,255,255],[24,24,26],[14,14,15],[112,11,13]], MAT = [[107,0,255,2],[204,0,0,0],[204,0,0,0],[46,0,230,0]]; // by kind: seam, dark trim, handle, reflector. Colours as square roots, as the phone keeps them
export function addLines(THREE, D, file) {
  const size = new DataView(file).getUint32(0, true), LINES = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, size)));
  for (const L of LINES) {
    const g = D[L.name]?.[1]; if (!g || g.index.array instanceof Uint32Array) continue; const b = new Uint8Array(file, 4 + size + L.at, L.n), W = new DataView(file, 4 + size + L.at, L.n), A = g.attributes, n = A.position.count, v = n + L.v; if (v > 65535) continue;
    const p = new Float32Array(v * 3), N = new Int8Array(v * 4), c = new Uint8Array(v * 4), a = new Uint8Array(v * 4), u = new Float32Array(v * 2), I = new Uint16Array(g.index.count + L.t * 3); p.set(A.position.array); N.set(A.normal.array); c.set(A.color.array); a.set(A.aMat.array); u.set(A.uv.array); I.set(g.index.array);
    for (let i = 0; i < L.v; i++) { const o = i * 12, k = b[o + 9], j = n + i; for (let e = 0; e < 3; e++) { p[j * 3 + e] = L.mn[e] + W.getUint16(o + e * 2, true) * L.sc; N[j * 4 + e] = W.getInt8(o + 6 + e); c[j * 4 + e] = COL[k][e]; } c[j * 4 + 3] = 255; a.set(MAT[k], j * 4); u[j * 2] = W.getInt16(o + 10, true) / 32000; }
    for (let i = 0, o = L.v * 12, k = g.index.count; i < L.t * 3; i++) I[k + i] = n + W.getUint16(o + i * 2, true);
    const at = (k, x, w, norm) => g.setAttribute(k, new THREE.BufferAttribute(x, w, norm)); at('position', p, 3); at('normal', N, 4, true); at('color', c, 4, true); at('aMat', a, 4, true); at('uv', u, 2); g.setIndex(new THREE.BufferAttribute(I, 1));
  }
}
