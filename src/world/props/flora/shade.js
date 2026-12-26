// The shadow a tree throws on the small settings: a closed round body inside the crown, loose sprays around it and a plain trunk. A tenth of the sprays alone, cut out leaf by leaf into a coarse shadow map, lay on the road like splinters.
import * as THREE from 'three';
const RINGS = 5, ROUND = 10, SIDES = 4, EDGE = 120, BODY = RINGS * ROUND + 2 + SIDES * 2, N = BODY + EDGE * 4;
/** what all kinds have in common: which corners make the triangles, and the values of the shadow shader that are nought here: no flutter, no thinning */
let all = null; const common = () => {
  if (all) return all; const X = [], at = (j, i) => 1 + j * ROUND + (i % ROUND), top = RINGS * ROUND + 1, foot = top + 1;
  for (let i = 0; i < ROUND; i++) { X.push(0, at(0, i), at(0, i + 1), top, at(RINGS - 1, i + 1), at(RINGS - 1, i)); for (let j = 0; j + 1 < RINGS; j++) { const a = at(j, i), b = at(j, i + 1), c = at(j + 1, i), d = at(j + 1, i + 1); if (j & 1) X.push(a, c, d, a, d, b); else X.push(a, c, b, b, c, d); } }
  for (let i = 0; i < SIDES; i++) { const a = foot + i, b = foot + (i + 1) % SIDES; X.push(a, a + SIDES, b, b, a + SIDES, b + SIDES); }
  for (let k = 0; k < EDGE; k++) { const a = BODY + k * 4; X.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const nought = new THREE.BufferAttribute(new Uint8Array(N * 4), 4, true), kind = new Uint8Array(N * 4); for (let i = BODY; i < N; i++) kind[i * 4 + 2] = 7; // layer 7: leaves, cut out
  return all = { index: new THREE.BufferAttribute(new Uint16Array(X), 1), at: { aA: new THREE.BufferAttribute(kind, 4, true), aB: nought, aC: nought, normal: nought /* not read, but without normals three compiles a second shader */ } };
};
/** g: the plant (first its sprays: layer 7 in aA.z, four corners each), r: trunk radius -> {geo}. null: too few sprays for a round crown (palms), the plant itself throws the shadow */
const made = new Map(); export const shadeOf = (g, r) => { if (!made.has(g)) made.set(g, body(g, r)); return made.get(g); };
function body(g, r) {
  const P = g.attributes.position.array, A = g.attributes.aA.array, U = g.attributes.uv.array, I = g.index.array, S = []; for (let i = 0; i < I.length && A[I[i] * 4 + 2] === 7; i += 6) S.push(I[i]); // first corner of every spray
  const n = S.length * 4; if (S.length < EDGE) return null; const q = S.flatMap(s => [0, 1, 2, 3].map(k => [P[(s + k) * 3], P[(s + k) * 3 + 1], P[(s + k) * 3 + 2]])), low = Math.min(...q.map(p => p[1]));
  const M = [0, 1, 2].map(c => { const a = q.map(p => p[c]).sort((x, y) => x - y), u = a[Math.floor(n * 0.06)], v = a[Math.floor(n * 0.94)]; return [(u + v) / 2, Math.max(0.2, (v - u) / 2)]; }), D = q.map(p => { const v = p.map((x, c) => (x - M[c][0]) / M[c][1]), l = Math.max(0.05, Math.hypot(...v)); return [v[0] / l, v[1] / l, v[2] / l, l]; });
  // a wide flat crown with next to nothing in its middle (umbrella pines): hardly any body, larger sprays, and light falls through between them
  const loose = M[1][1] < 0.6 * Math.max(M[0][1], M[2][1]) && D.filter(e => e[3] < 0.5).length < n * 0.03, H = loose ? 0.16 : 0.92, size = loose ? 4 : 2.6;
  const dirs = [[0, -1, 0]]; for (let j = 0; j < RINGS; j++) { const b = ((j + 1) / (RINGS + 1) - 0.5) * Math.PI; for (let i = 0; i < ROUND; i++) { const a = (i + (j & 1) / 2) / ROUND * Math.PI * 2; dirs.push([Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)]); } } dirs.push([0, 1, 0]);
  /** how far the body reaches in a direction (1 = the edge of the crown on average): as far as a good part of the sprays there do */
  const V = new Float32Array(N * 3), T = new Uint16Array(N * 2), edge = d => { const f = []; for (const e of D) { const c = e[0] * d[0] + e[1] * d[1] + e[2] * d[2]; if (c > 0.88) f.push(e[3] * c); } f.sort((a, b) => a - b); return H * Math.min(1.1, Math.max(0.3, f.length > 3 ? f[Math.floor(f.length * 0.4)] : 0.3)); };
  let o = 0; for (const d of dirs) { const s = edge(d); for (let c = 0; c < 3; c++) V[o++] = c === 1 ? Math.max(low, M[1][0] + d[1] * s * M[1][1]) : M[c][0] + d[c] * s * M[c][1]; }
  for (const [x, y, z, w] of [[0, 0, 0, r], [M[0][0] * 0.8, M[1][0], M[2][0] * 0.8, r * 0.6]]) for (let i = 0; i < SIDES; i++) { const a = i / SIDES * Math.PI * 2; V[o++] = x + Math.cos(a) * w; V[o++] = y; V[o++] = z + Math.sin(a) * w; }
  // the sprays: in turns the outermost one and one from just inside, in directions spread evenly over it, as large as few sprays grow at a distance (thinned in material.js)
  const used = new Set(); for (let k = 0; k < EDGE; k++) { const y = 1 - 2 * (k + 0.5) / EDGE, w = Math.sqrt(1 - y * y), a = k * 2.39996, d = [Math.cos(a) * w, y, Math.sin(a) * w]; let b = -1, best = -1e9; S.forEach((s, i) => { if (used.has(i)) return; const e = D[i * 4], h = D[i * 4 + 3]; let v = (e[0] * e[3] + h[0] * h[3]) / 2 * d[0] + (e[1] * e[3] + h[1] * h[3]) / 2 * d[1] + (e[2] * e[3] + h[2] * h[3]) / 2 * d[2]; if (k & 1) v = -Math.abs(v - (loose ? 0.8 : 0.95)) - Math.hypot(e[0] - d[0], e[1] - d[1], e[2] - d[2]); if (v > best) { best = v; b = i; } }); used.add(b);
    const m = [0, 1, 2].map(c => (q[b * 4][c] + q[b * 4 + 1][c] + q[b * 4 + 2][c] + q[b * 4 + 3][c]) / 4), v = m.map((x, c) => (x - M[c][0]) / M[c][1]), l = Math.max(0.05, Math.hypot(...v)), near = loose ? 0.92 : Math.min(0.92, (edge(v.map(x => x / l)) + 0.25) / l); /* a single spray far out would lie on the road on its own: it moves in to the body */ for (let i = 0; i < 4; i++) { for (let c = 0; c < 3; c++) V[o++] = M[c][0] + (m[c] - M[c][0]) * near + (q[b * 4 + i][c] - m[c]) * size; for (let c = 0; c < 2; c++) T[(BODY + k * 4 + i) * 2 + c] = Math.round(U[(S[b] + i) * 2 + c] * 65535); } }
  const G = new THREE.BufferGeometry(), { index, at } = common(); G.setAttribute('position', new THREE.Float16BufferAttribute(Array.from(V, THREE.DataUtils.toHalfFloat), 3)); /* to a centimetre */ G.setAttribute('uv', new THREE.BufferAttribute(T, 2, true)); for (const k in at) G.setAttribute(k, at[k]); G.setIndex(index); G.userData = g.userData; return { geo: G };
}
