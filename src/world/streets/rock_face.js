// The rock face at the kerb of Ulica Franje Račkoga (compare_c.md P30): its points, for the mesh (lines.js) and for the plants on it.
import { resample, rights, noise, hash2 } from './soup.js';
import { rockAt, rockEdge } from '../../core/ground.js';
const soft01 = v => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); }, ledge1 = s => 0.24 + 0.2 * noise(s * 0.045 + 2, 1), ledge2 = s => 0.56 + 0.22 * noise(s * 0.05 + 19, 4); // share of the height where the ledges run
const rows0 = 15;
/** columns of the face along the street, from the foot to the top; null where there is none. s: metres along, axis: point on the middle of the street, nx, nz: from the street to the rock, foot: x, z, y, height */
export function rockColumns(city, G) {
  const e = rockEdge(city); if (!e) return []; const P = resample(e.pts, 1.7), Q = rights(P), hw = e.w / 2, rows = 15;
  const out = P.map((p, k) => { const r = rockAt(p[0]); if (!r || r[2] < 0.7) return null;
    const g = Q[k][1] > 0 ? 1 : -1, nx = Q[k][0] * g, nz = Q[k][1] * g, [f, w, H] = r, s = P[k][3], row = [];
    for (let i = 0; i <= rows; i++) { const t = i / rows, big = noise(s * 0.16 + 3, i * 0.3 + 2) - 0.5, small = noise(s * 0.55 + 40, i * 0.87) - 0.5, size = Math.min(1, H / 6), bench = (at, d) => d * size * soft01((t - at) / 0.05 + 0.5), rock = Math.floor((s + t * 3.5) / 6.4 + 0.5 * noise(s * 0.05, 8)), block = (hash2(rock, t > ledge1(s) ? 5 : 2) - 0.5) * 0.9 * size,
        o = Math.max(1.75, t * H < 2.5 ? f - 0.6 : 0, f - 0.7 + bench(ledge1(s), 0.55) + bench(ledge2(s), 0.65) + block * Math.min(1, t * 6) * Math.min(1, (1 - t) * 6) + (w + 0.7) * t ** 1.15 - (big * 1.5 + small * 0.55) * Math.min(1, H / 5) * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.85))), x = p[0] + nx * (hw + o), z = p[2] + nz * (hw + o), gy = G.heightAt(x, z), u = Math.min(1, Math.max(0, (o + 1.0 - f) / w)); // the same curve as the hill, one metre in front of it
      row.push([x, i === 0 ? Math.min(gy, p[1]) - 0.4 : i === rows ? gy - 0.35 : Math.max(gy + 0.12, p[1] + H * u * u * (3 - 2 * u) + small * 0.5, row[i - 1][1] + 0.08), z]); } // never lower than the row below: the sheet would fold

    const o0 = Math.max(1.75, f - 0.35); return { s, axis: p, nx, nz, front: g, foot: [p[0] + nx * (hw + o0), p[2] + nz * (hw + o0), p[1], H], p: row }; });
  // both ends run out into the slope, broken and not in one straight cut (comparison of 25 December): towards the end the face sinks behind the ground, the higher rows first
  for (let k = 0; k < out.length; k++) { const c = out[k]; if (!c) continue; let a = k, b = k; while (out[a - 1]) a--; while (out[b + 1]) b++; const d = Math.min(c.s - out[a].s, out[b].s - c.s); if (d > 11) continue; c.p = c.p.map(([x, y, z], i) => { const f = soft01((d - 5.2 * i / rows0 * (0.6 + 0.8 * noise(c.s * 0.5 + 4, i * 0.45))) / 4.2), low = G.heightAt(x, z) - 0.3; return [x, Math.min(y, low) * (1 - f) + y * f, z]; }); if (Math.max(...c.p.slice(0, 9).map(([x, y, z]) => y - G.heightAt(x, z))) < 0.35) c.foot = [...c.foot.slice(0, 3), 0]; /* nothing to see: nothing to hit */ }
  return out;
}
/** -> (x, h) => { x, y, z, nx, ny, nz } | null: the point of the face at this x, h metres above the middle of the street, and the direction it faces (away from the rock, length 1) */
export function rockFace(city, G) {
  const C = rockColumns(city, G);
  const at = (c, h) => { const y = c.axis[1] + h; for (let i = 1; i < c.p.length; i++) { const a = c.p[i - 1], b = c.p[i]; if (y >= a[1] && y <= b[1]) { const t = (y - a[1]) / (b[1] - a[1] || 1); return { q: [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t], up: [b[0] - a[0], b[1] - a[1], b[2] - a[2]] }; } } return null; };
  return (x, h) => {
    for (let k = 1; k < C.length; k++) {
      const a = C[k - 1], b = C[k]; if (!a || !b) continue; const u = at(a, h), v = at(b, h); if (!u || !v || (u.q[0] - x) * (v.q[0] - x) > 0) continue;
      const t = (x - u.q[0]) / (v.q[0] - u.q[0] || 1), T = [0, 1, 2].map(i => v.q[i] - u.q[i]), U = [0, 1, 2].map(i => u.up[i] + (v.up[i] - u.up[i]) * t);
      const n = [T[1] * U[2] - T[2] * U[1], T[2] * U[0] - T[0] * U[2], T[0] * U[1] - T[1] * U[0]], l = Math.hypot(...n) || 1, g = n[0] * a.nx + n[2] * a.nz > 0 ? -1 / l : 1 / l;
      return { x, y: u.q[1] + T[1] * t, z: u.q[2] + T[2] * t, nx: n[0] * g, ny: n[1] * g, nz: n[2] * g };
    }
    return null;
  };
}
