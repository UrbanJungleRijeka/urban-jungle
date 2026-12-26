// The city from a distance: one coarse mesh per tile. Ground colour comes from a map of the surfaces; bridges, viaducts and big walls keep their shape.
import * as THREE from 'three';
import { resample, rights, TILE } from './soup.js';
import { clipLine, area, normalAt } from './surfaces.js';
const CELL = 32, TOL = 0.3, MINL = 7, LOW = 0.06;
const ASPH = [0.135, 0.134, 0.131], CONC = [0.27, 0.262, 0.243];
/** quad in the far soup with a fixed colour (a..d counter-clockwise from outside) */
export function farQuad(S, a, b, c, d, col) { S.at('far', (a[0] + c[0]) / 2, (a[2] + c[2]) / 2).face(a, b, c, d, col, 0, 1, 0); }
export { ASPH, CONC };

export function buildFar(ctx, S, decks) {
  const { city, ground: G } = ctx, m = city.meta;
  const split = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az); if (L < MINL) return false; const n = Math.min(12, Math.ceil(L / 2)), ha = G.heightAt(ax, az), hb = G.heightAt(bx, bz); for (let i = 1; i < n; i++) { const t = i / n; if (Math.abs(G.heightAt(ax + (bx - ax) * t, az + (bz - az) * t) - ha - (hb - ha) * t) > TOL) return true; } return false; };
  let so, V; const vert = (x, z) => { const k = `${Math.round(x * 100)},${Math.round(z * 100)}`; let i = V.get(k); if (i === undefined) { const n = normalAt(G, x, z, 3); V.set(k, i = so.vert(x, G.heightAt(x, z) - LOW, z, n[0], n[1], n[2], 0, 0, 0, 0, 0, 1)); } return i; };
  const tri = (p, q, r, d) => { // conforming: the decision depends on the edge alone
    const x = d < 7 && split(...ord(p, q)), y = d < 7 && split(...ord(q, r)), z = d < 7 && split(...ord(r, p)), n = x + y + z, M = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (!n) { so.tri(vert(...p), vert(...r), vert(...q)); return; } const a = x && M(p, q), b = y && M(q, r), c = z && M(r, p);
    if (n === 3) { tri(p, a, c, d + 1); tri(a, q, b, d + 1); tri(c, b, r, d + 1); tri(a, b, c, d + 1); }
    else if (n === 1) { if (x) { tri(p, a, r, d + 1); tri(a, q, r, d + 1); } else if (y) { tri(p, q, b, d + 1); tri(p, b, r, d + 1); } else { tri(p, q, c, d + 1); tri(c, q, r, d + 1); } }
    else if (!x) { tri(p, q, b, d + 1); tri(p, b, c, d + 1); tri(c, b, r, d + 1); } else if (!y) { tri(q, r, c, d + 1); tri(q, c, a, d + 1); tri(a, c, p, d + 1); } else { tri(r, p, a, d + 1); tri(r, a, b, d + 1); tri(b, a, q, d + 1); }
  };
  const ord = (a, b) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? [a[0], a[1], b[0], b[1]] : [b[0], b[1], a[0], a[1]]);
  const cells = new Map(), v2 = r => r.map(p => new THREE.Vector2(p[0], p[1]));
  for (const poly of city.land) {
    const all = [poly.ring, ...poly.holes].flat();
    for (const t of THREE.ShapeUtils.triangulateShape(v2(poly.ring), poly.holes.map(v2))) {
      let p = t.map(i => all[i]); const A = area(p); if (Math.abs(A) < 1e-4) continue; if (A < 0) p.reverse();
      const xs = p.map(q => q[0]), zs = p.map(q => q[1]), i0 = Math.floor((Math.min(...xs) - m.x0) / CELL), i1 = Math.floor((Math.max(...xs) - m.x0) / CELL), j0 = Math.floor((Math.min(...zs) - m.z0) / CELL), j1 = Math.floor((Math.max(...zs) - m.z0) / CELL);
      for (let i = i0; i <= i1; i++) { let a = clipLine(p, 1, 0, m.x0 + i * CELL, 1); a = clipLine(a, 1, 0, m.x0 + (i + 1) * CELL, -1); if (a.length < 3) continue; for (let j = j0; j <= j1; j++) { let b = clipLine(a, 0, 1, m.z0 + j * CELL, 1); b = clipLine(b, 0, 1, m.z0 + (j + 1) * CELL, -1); if (b.length < 3 || Math.abs(area(b)) < 1e-3) continue; const k = i * 4096 + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(b); } }
    }
  }
  const soups = new Map();
  for (const [k, polys] of cells) {
    const i = Math.floor(k / 4096), j = k % 4096, cx = m.x0 + (i + 0.5) * CELL, cz = m.z0 + (j + 0.5) * CELL, full = polys.reduce((s, p) => s + Math.abs(area(p)), 0) > CELL * CELL - 0.5; so = S.at('far', cx, cz); if (!soups.has(so)) soups.set(so, new Map()); V = soups.get(so);
    const x0 = m.x0 + i * CELL, z0 = m.z0 + j * CELL, sq = [[x0, z0], [x0 + CELL, z0], [x0 + CELL, z0 + CELL], [x0, z0 + CELL]];
    for (const p of full ? [sq] : polys) for (let q = 1; q < p.length - 1; q++) if (Math.abs(area([p[0], p[q], p[q + 1]])) > 1e-3) tri(p[0], p[q], p[q + 1], 0);
  }
  // skirts along the tile borders: whatever is on the other side, no crack shows
  for (const [soup] of soups) {
    const cnt = new Map(), P = soup.P, I = soup.I; for (let t = 0; t < soup.m; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3], k = a < b ? a * 1e6 + b : b * 1e6 + a; cnt.has(k) ? cnt.set(k, null) : cnt.set(k, [a, b]); }
    for (const e of cnt.values()) { if (!e) continue; const [a, b] = e, on = (v, o) => { const q = (v - o) / TILE; return Math.abs(q - Math.round(q)) < 1e-4; }, ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2]; if (!(on(ax, m.x0) && on(bx, m.x0) && Math.abs(ax - bx) < 0.01) && !(on(az, m.z0) && on(bz, m.z0) && Math.abs(az - bz) < 0.01)) continue; const ay = P[a * 3 + 1], by = P[b * 3 + 1]; const c = [0, 1, 0, 0, 0, 0, 0, 0, 1], q = [soup.vert(ax, ay, az, ...c), soup.vert(bx, by, bz, ...c), soup.vert(bx, by - 2.5, bz, ...c), soup.vert(ax, ay - 2.5, az, ...c)]; soup.quad(q[1], q[0], q[3], q[2]); }
  }
  // bridges
  for (const d of decks.list) {
    if (d.tunnel) continue; const P = resample(d.e.pts, 14), R = rights(P), w = d.hw + (d.e.cls === 'service' ? 0 : 1.2), at = (k, o, y) => [P[k][0] + R[k][0] * o, P[k][1] + y, P[k][2] + R[k][1] * o];
    for (let k = 0; k < P.length - 1; k++) {
      if (!G.inBounds(P[k][0], P[k][2], -30)) continue; const a = at(k, -w, 0), b = at(k, w, 0), c = at(k + 1, w, 0), e = at(k + 1, -w, 0), dn = v => [v[0], v[1] - 1, v[2]], up = v => [v[0], v[1] + 0.35, v[2]];
      farQuad(S, a, b, c, e, ASPH); farQuad(S, dn(b), dn(a), dn(e), dn(c), CONC); farQuad(S, dn(c), up(c), up(b), dn(b), CONC); farQuad(S, dn(a), up(a), up(e), dn(e), CONC); // sides stand for fascia and railing
    }
  }
}
/** Copies the few big structures into the far mesh, in plain colours. Call when everything else is built. */
export function farStructures(S) {
  const TONE = { stone: [0.30, 0.285, 0.25], wall: [0.21, 0.20, 0.18], rock: [0.225, 0.205, 0.18] };
  for (const [k, s] of [...S.map]) {
    const [key, i, j] = k.split('|'), t = TONE[key]; if (!t) continue; const f = S.get('far', i, j), base = f.n;
    for (let v = 0; v < s.n; v++) f.vert(s.P[v * 3], s.P[v * 3 + 1], s.P[v * 3 + 2], s.N[v * 4] / 32767, s.N[v * 4 + 1] / 32767, s.N[v * 4 + 2] / 32767, 1, 0, t[0] * s.C[v * 4] / 230, t[1] * s.C[v * 4 + 1] / 230, t[2] * s.C[v * 4 + 2] / 230, 1);
    for (let v = 0; v < s.m; v += 3) f.tri(base + s.I[v], base + s.I[v + 1], base + s.I[v + 2]);
  }
}
