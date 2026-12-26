// Low stone domes that keep cars off doors in the old town and off the walkway along the parking places on Riva Boduli (docs/REFERENCES.md 1 and 6).
import { hash2 } from './hash.js';
const COL = [0.80, 0.78, 0.72, 0.9];
function dome(S, colliders, x, y, z, r) {
  const so = S.at('kerb', x, z), N = 12, M = 4, h = r * 1.05; let last = null;
  for (let i = 0; i <= M; i++) { const a = i / M * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), row = []; for (let k = 0; k <= N; k++) { const t = k / N * Math.PI * 2, cx = Math.cos(t), sz = Math.sin(t), rr = i === 0 ? r * 1.02 : r * c; row.push(so.vert(x + cx * rr, y + (i === 0 ? -0.12 : h * s), z + sz * rr, cx * c, Math.max(0.05, s), sz * c, t * r, i * 0.1 + 1, ...COL)); } if (last) for (let k = 0; k < N; k++) so.quad(last[k], row[k], row[k + 1], last[k + 1]); last = row; }
  const q = r * 0.8; colliders.addRing([[x - q, z - q], [x + q, z - q], [x + q, z + q], [x - q, z + q]], y - 0.2, y + h, 'barrier');
}
export function buildDomes(ctx, S) {
  const { city, ground: G, colliders } = ctx, put = []; let n = 0; const high = (x, z) => { const s = G.surfaceAt(x, z); return G.heightAt(x, z) + (s === 'sidewalk' || s === 'pedestrian' ? 0.13 - G.kerbDrop(x, z) : 0.02); };
  const add = (x, z, r) => { if (put.some(p => Math.hypot(p[0] - x, p[1] - z) < 0.8)) return; put.push([x, z]); dome(S, colliders, x, high(x, z), z, r); n++; };
  city.edges.forEach((e, id) => { // three in a row in front of a door, against the wall
    if (e.layer) return; for (let k = 2, s = 6 + 9 * hash2(id, 3); k < e.pts.length - 1; k++) { const a = e.pts[k], b = e.pts[k + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; if (G.flush(a[0], a[2]) < 0.9 || G.hill(a[0], a[2]) > 0) continue; s -= L; if (s > 0) continue; s = 13 + 14 * hash2(k, id);
      const g = hash2(id, k + 7) < 0.5 ? -1 : 1, dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L, wall = (x, z) => { let d = e.w / 2; while (d < 9 && G.surfaceAt(x - dz * g * d, z + dx * g * d) !== null) d += 0.1; return d; }; const spots = [-1.15, 0, 1.15].map(t => { const x = a[0] + dx * t, z = a[2] + dz * t, d = wall(x, z); return d < 9 && d - 0.55 > e.w / 2 + 0.25 ? [x - dz * g * (d - 0.55), z + dx * g * (d - 0.55)] : null; }); if (spots.every(Boolean) && spots.every(p => G.surfaceAt(p[0], p[1]) !== 'road')) spots.forEach((p, i) => add(p[0], p[1], 0.2 + 0.03 * hash2(i, id))); }
  });
  for (const poly of city.surfaces.parking) { // edge of the harbour car parks towards the walkway
    if (poly.bare || poly.row) continue; const r = poly.ring; if (r[0][0] < -175 || r[0][0] > 10 || r[0][1] < 195 || r[0][1] > 400) continue;
    for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 4) continue; const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L; for (let t = 1; t < L - 0.5; t += 2) { const x = a[0] + dx * t + dz * 0.45, z = a[1] + dz * t - dx * 0.45, s = G.surfaceAt(x, z); if ((s === 'pedestrian' || s === 'sidewalk') && !G.nearRamp(x, z)) add(x, z, 0.24); } }
  }
  return n;
}
