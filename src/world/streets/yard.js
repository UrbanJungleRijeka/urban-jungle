// The wide ground of the harbour (Delta and the east port) has a material of its own (YARD in ground_glsl.js). Here its triangles are told apart and taken out of the asphalt when the batches are filled.
// Surface code 2 (paved) alone is not enough, squares and courtyards have it too; so a border as well. It runs through the gaps between paved areas: x > west(z) and z > north(x). Every bend lies in a gap, so that all three levels of detail are cut along the same line. Look only: no vertex moves, nothing here is used by the ground the car drives on.
const WEST = [[372, 541], [382, 282], [392, 285], [438, 352.4], [452, 372], [471, 407.5], [474, 411], [476, 415], [478, 417.5], [482.4, 416], [487, 412.6], [492, 409.6], [652, 328]];
const NORTH = [[290, 882], [299, 504], [308, 309], [344, 380], [488, 432], [497, 262], [551, 366], [560, 366], [569, 388], [578, 562], [587, 389], [623, 448], [636, 401], [641, 400], [650, 405], [704, 408], [713, 448], [722, 356], [740, 338], [767, 356], [835, 379], [903, 365], [1073, 391], [1107, 353], [1209, 376], [1243, 399], [1277, 367], [1345, 355], [1379, 377], [1413, 451]];
const at = (K, v) => { let i = 0; while (i < K.length - 2 && v > K[i + 1][0]) i++; const [a, b] = [K[i], K[i + 1]], f = Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0]))); return a[1] + (b[1] - a[1]) * f; };
const X0 = 230, X1 = 1420, Z0 = 250, Z1 = 960, table = (K, a, b) => Float32Array.from({ length: (b - a) * 2 + 1 }, (_, i) => at(K, a + i / 2)); let west = null, north = null; // every half metre, made when the first tile asks
export const inYard = (x, z) => { if (!(x > X0 && x < X1 && z > Z0 && z < Z1)) return false; west ??= table(WEST, Z0, Z1); north ??= table(NORTH, X0, X1); return x > west[Math.round((z - Z0) * 2)] && z > north[Math.round((x - X0) * 2)]; };
/** can the yard reach into this box at all? */
const reach = ({ min, max }) => { if (max[0] < X0 || max[2] < Z0 || min[0] > X1 || min[2] > Z1) return false; inYard(X0 + 1, Z0 + 1); const lo = (T, a, b, o) => { let v = 1e9; for (let i = Math.max(0, Math.floor((a - o) * 2)), n = Math.min(T.length - 1, Math.ceil((b - o) * 2)); i <= n; i++) if (T[i] < v) v = T[i]; return v; }; return max[0] > lo(west, min[2], max[2], Z0) && max[2] > lo(north, min[0], max[0], X0); };
let mark = new Uint8Array(0), own = new Uint8Array(0), re = new Int32Array(0); // used again for every tile: fewer big arrays, less work for the collector while loading
/** arrays of one tile -> [the rest | null, the yard | null], in steps. A tile without yard comes back as it is; otherwise the rest stays in the arrays it came in (their first part) and only the yard gets new ones */
export function* divide(a, inside) {
  if (!reach(a)) return [a, null]; const { P, U, I } = a, nv = P.length / 3, nt = I.length / 3; let n = 0, some = 0; if (mark.length < nv) { mark = new Uint8Array(nv * 1.5); re = new Int32Array(nv * 1.5); } if (own.length < nt) own = new Uint8Array(nt * 1.5);
  for (let v = 0; v < nv; v++) some |= mark[v] = U[v * 2] > 1.99 && U[v * 2] < 2.01 ? 1 : 0; if (!some) return [a, null];
  for (let t = 0, k = 0; k < nt; t += 3, k++) { const p = I[t], q = I[t + 1], r = I[t + 2]; n += own[k] = mark[p] & mark[q] & mark[r] && inside((P[p * 3] + P[q * 3] + P[r * 3]) / 3, (P[p * 3 + 2] + P[q * 3 + 2] + P[r * 3 + 2]) / 3) ? 1 : 0; }
  if (!n) return [a, null]; if (n === nt) return [null, a]; yield; const yard = part(a, 1, n, nt, nv, false); yield; return [part(a, 0, nt - n, nt, nv, true), yard];
}
function part({ P, N, U, C, I }, want, n, nt, nv, here) {
  let m = 0, j = 0; for (let v = 0; v < nv; v++) mark[v] = 0; for (let k = 0, t = 0; k < nt; k++, t += 3) if (own[k] === want) mark[I[t]] = mark[I[t + 1]] = mark[I[t + 2]] = 1; for (let v = 0; v < nv; v++) if (mark[v]) re[v] = m++;
  const Q = here ? P : new P.constructor(m * 3), M = here ? N : new N.constructor(m * 4), V = here ? U : new U.constructor(m * 2), D = here ? C : new C.constructor(m * 4), J = here ? I : new (m < 65536 ? Uint16Array : Uint32Array)(n * 3); let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (let k = 0, t = 0; k < nt; k++, t += 3) if (own[k] === want) { J[j++] = re[I[t]]; J[j++] = re[I[t + 1]]; J[j++] = re[I[t + 2]]; }
  for (let v = 0; v < nv; v++) { if (!mark[v]) continue; const w = re[v], p = v * 3, q = w * 3, f = v * 4, g = w * 4, x = P[p], y = P[p + 1], z = P[p + 2]; Q[q] = x; Q[q + 1] = y; Q[q + 2] = z; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    M[g] = N[f]; M[g + 1] = N[f + 1]; M[g + 2] = N[f + 2]; M[g + 3] = N[f + 3]; D[g] = C[f]; D[g + 1] = C[f + 1]; D[g + 2] = C[f + 2]; D[g + 3] = C[f + 3]; V[w * 2] = U[v * 2]; V[w * 2 + 1] = U[v * 2 + 1]; }
  const o = { P: Q, N: M, U: V, C: D, I: J, min: [x0, y0, z0], max: [x1, y1, z1] }; if (here) { o.P = P.subarray(0, m * 3); o.N = N.subarray(0, m * 4); o.U = U.subarray(0, m * 2); o.C = C.subarray(0, m * 4); o.I = I.subarray(0, n * 3); } return o;
}
