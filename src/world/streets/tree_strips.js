// Pavements with a strip for the trees along the kerb (ground_places.js, STRIPS). Runs over the finished ground, after the weld: the paving of these 16 m squares gets kind 13 (grid pavers) or 14 (earth),
// and two colour values that pavements do not use otherwise: second = direction of the street, third = distance to the kerb. The shader (wear_glsl.js) draws the strip from them.
// Only values: no point moves, kinds of ground, heights and solids stay as they are. By position, on the grid of pack.js, so that points it merges have the same values.
import { stripAt, stripCode, stripDir } from './ground_places.js';
import { TILE } from './soup.js';
const CELL = 16, GRID = 128;

export function markStrips(ctx, S) {
  const { x0, z0 } = ctx.city.meta, stats = { triangles: 0, points: 0 }, cells = new Map(), cell = (x, z) => { const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL), k = i * 4096 + j; let c = cells.get(k); if (c === undefined) { const X = x0 + (i + 0.5) * CELL, Z = z0 + (j + 0.5) * CELL, code = stripCode(X, Z), dir = Math.round(stripDir(X, Z) * 255); cells.set(k, c = code ? { id: code * 256 + dir, code, dir } : null); } return c; };
  for (const [name, s] of S.map) {
    const [key, i, j] = name.split('|'); if (key !== 'paving' || !s.m) continue; let near = false; for (let a = 0.5; a < TILE / CELL && !near; a++) for (let b = 0.5; b < TILE / CELL && !near; b++) near = !!cell(x0 + i * TILE + a * CELL, z0 + j * TILE + b * CELL); if (!near) continue;
    // every point keeps its place in the list for the first square that uses it; only where two kinds meet it is there twice (no unused points: the thinning in pack.js would hold their edges)
    const n0 = s.n, first = new Int32Array(n0).fill(-1), twin = new Map(), red = new Uint8Array(n0); for (let v = 0; v < n0; v++) red[v] = s.U[v * 2] !== 0; // red paving, asphalt from wall to wall: as they are
    for (let t = 0; t < s.m; t += 3) {
      const I = [s.I[t], s.I[t + 1], s.I[t + 2]]; if (red[I[0]] || red[I[1]] || red[I[2]]) continue; const c = cell((s.P[I[0] * 3] + s.P[I[1] * 3] + s.P[I[2] * 3]) / 3, (s.P[I[0] * 3 + 2] + s.P[I[1] * 3 + 2] + s.P[I[2] * 3 + 2]) / 3), id = c?.id ?? 0; if (c) stats.triangles++;
      for (let e = 0; e < 3; e++) {
        const v = I[e]; let n = v; if (first[v] === id) continue;
        if (first[v] >= 0) { const k = `${v}|${id}`; n = twin.get(k); if (n !== undefined) { s.I[t + e] = n; continue; } n = s.vert(s.P[v * 3], s.P[v * 3 + 1], s.P[v * 3 + 2], 0, 1, 0, 0, s.U[v * 2 + 1]); for (let q = 0; q < 4; q++) { s.N[n * 4 + q] = s.N[v * 4 + q]; s.C[n * 4 + q] = s.C[v * 4 + q]; } twin.set(k, n); s.I[t + e] = n; stats.points++; } else first[v] = id;
        if (c) { const x = s.P[v * 3], z = s.P[v * 3 + 2]; s.U[n * 2] = c.code; s.C[n * 4 + 1] = c.dir; s.C[n * 4 + 2] = Math.round(stripAt(x0 + Math.round((x - x0) * GRID) / GRID, z0 + Math.round((z - z0) * GRID) / GRID) * 255); }
      }
    }
  }
  return stats;
}
