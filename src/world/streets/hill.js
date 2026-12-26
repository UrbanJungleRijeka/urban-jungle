// Shadow of the hills. The drawn ground throws none (it would cost every triangle twice), only walls and rock pieces do; behind a cliff the sun therefore shone through the hill.
// This is a coarse surface that only the shadow camera sees, 4 m grid, everywhere at least SINK below the ground, so it can never darken the ground it stands for. Only where the ground close by lies DROP lower.
const CELL = 4, SINK = 0.3, DROP = 3.5, REACH = 14, SUB = 4;
export function buildHills(ctx, S, decks) {
  const { ground: G, city } = ctx, m = city.meta, nx = Math.floor((m.x1 - m.x0) / CELL), nz = Math.floor((m.z1 - m.z0) / CELL), W = nx + 1, H = new Float32Array(W * (nz + 1)), sx = nx * SUB + 1, sz = nz * SUB + 1, h = new Float32Array(sx * sz), d = CELL / SUB;
  for (let j = 0; j < sz; j++) for (let i = 0; i < sx; i++) h[j * sx + i] = G.heightAt(m.x0 + i * d, m.z0 + j * d);
  const cellLow = new Float32Array(nx * nz).fill(1e9); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let v = 1e9; for (let b = 0; b <= SUB; b++) for (let a = 0; a <= SUB; a++) v = Math.min(v, h[(j * SUB + b) * sx + i * SUB + a]); cellLow[j * nx + i] = v; }
  const R = Math.ceil(REACH / CELL), use = new Uint8Array(nx * nz); let n = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let top = -1e9, low = 1e9; for (let b = 0; b <= SUB; b += 2) for (let a = 0; a <= SUB; a += 2) top = Math.max(top, h[(j * SUB + b) * sx + i * SUB + a]); if (top < 1.5) continue; for (let v = Math.max(0, j - R); v <= Math.min(nz - 1, j + R); v++) for (let u = Math.max(0, i - R); u <= Math.min(nx - 1, i + R); u++) low = Math.min(low, cellLow[v * nx + u]); if (top - low > DROP) use[j * nx + i] = 1; }
  // not over cuts in the ground (tunnel mouths, ramps under the street)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (use[j * nx + i]) { const x = m.x0 + i * CELL, z = m.z0 + j * CELL; if (decks.near(x + CELL / 2, z + CELL / 2).length) for (let b = -1; b <= SUB + 1 && use[j * nx + i]; b++) for (let a = -1; a <= SUB + 1; a++) if (decks.isCut(x + a * d, z + b * d)) { use[j * nx + i] = 0; break; } }
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) H[j * W + i] = h[j * SUB * sx + i * SUB] - SINK;
  // lower the corners until no point of the used cells is above the ground
  for (let t = 0; t < 40; t++) { let bad = 0; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { if (!use[j * nx + i]) continue; const k = j * W + i, A = H[k], B = H[k + 1], C = H[k + W + 1], D = H[k + W]; let e = 0; for (let b = 0; b <= SUB; b++) for (let a = 0; a <= SUB; a++) { const u = a / SUB, v = b / SUB, y = u > v ? A + (B - A) * u + (C - B) * v : A + (C - D) * u + (D - A) * v; e = Math.max(e, y - (h[(j * SUB + b) * sx + i * SUB + a] - SINK)); } if (e > 0.02) { bad++; H[k] -= e; H[k + 1] -= e; H[k + W] -= e; H[k + W + 1] -= e; } } if (!bad) break; }
  const ids = new Map(), at = (so, key, i, j) => { const q = key + '|' + i + '|' + j; let v = ids.get(q); if (v === undefined) ids.set(q, v = so.vert(m.x0 + i * CELL, H[j * W + i], m.z0 + j * CELL, 0, 1, 0, 0, 0)); return v; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { if (!use[j * nx + i]) continue; const I = Math.floor((i + 0.5) * CELL / 192), J = Math.floor((j + 0.5) * CELL / 192), so = S.get('shadow', I, J), key = I + ',' + J, a = at(so, key, i, j), b = at(so, key, i + 1, j), c = at(so, key, i + 1, j + 1), e = at(so, key, i, j + 1); so.tri(a, c, b); so.tri(a, e, c); n++; }
  return { cells: n, tris: n * 2 };
}
