// The skirt seals the join with the surrounding terrain in either map mode.
import { resample, Soup } from './soup.js';
export function buildApron(ctx, S) {
  const { city, ground: G } = ctx, m = city.meta, STEP = 4, IN = 0.02;
  const side = (x0, z0, dx, dz, L, nx, nz) => { const n = Math.round(L / STEP), at = i => { const x = x0 + dx * L * i / n, z = z0 + dz * L * i / n; return [x, G.heightAt(x, z), z, G.isWater(Math.min(m.x1 - 3, Math.max(m.x0 + 3, x)), Math.min(m.z1 - 3, Math.max(m.z0 + 3, z)))]; }; for (let i = 0; i < n; i++) { const a = at(i), b = at(i + 1); if (a[3] || b[3]) continue; const so = S.at('soft', a[0] - nx, a[2] - nz), v = (p, o, y) => so.vert(p[0] + nx * o, p[1] + y, p[2] + nz * o, 0, 1, 0, 1, 0, 0, 0.5, 0, 1); so.quad(v(a, -0.05, -IN), v(b, -0.05, -IN), v(b, 3, -1.4), v(a, 3, -1.4)); } };
  side(m.x0, m.z0, 1, 0, m.x1 - m.x0, 0, -1); side(m.x1, m.z0, 0, 1, m.z1 - m.z0, 1, 0); side(m.x1, m.z1, -1, 0, m.x1 - m.x0, 0, 1); side(m.x0, m.z1, 0, -1, m.z1 - m.z0, -1, 0);
  return { barriers: 0 };
}

// The original planting uses the perimeter in its placement fingerprint.
// Register it before props load, but leave it out of collision queries.
export function reservePerimeter({ city: { meta: m }, colliders }) {
  const p = 3.5, ring = [[m.x0 + p, m.z0 + p], [m.x1 - p, m.z0 + p], [m.x1 - p, m.z1 - p], [m.x0 + p, m.z1 - p]];
  return ring.map(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length];
    const segment = colliders.addSegment(x, z, u, v, -50, 500, 'barrier');
    segment.off = true;
    return segment;
  });
}

// Only close these exits after startup confirms the city is the entire map.
export function closeCore({ city, ground: G }, perimeter) {
  if (G.region) return null;
  for (const segment of perimeter) segment.off = false;
  const so = new Soup();
  let barriers = 0; const RED = [0.62, 0.05, 0.04, 1], WHT = [0.82, 0.81, 0.78, 1];
  for (const e of city.edges) {
    if (e.layer > 0) continue; const P = resample(e.pts, 4), inn = p => G.inBounds(p[0], p[2], 0);
    // red-white concrete barriers where the drivable world ends
    for (let k = 0; k < P.length - 1; k++) {
      const a = P[k], b = P[k + 1]; if (inn(a) === inn(b)) continue; const L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L, sg = inn(a) ? -1 : 1; let t = 0; while (t < 1 && G.inBounds(a[0] + dx * L * t, a[2] + dz * L * t, 0) === inn(a)) t += 0.05; const cx = a[0] + dx * (L * t + sg * 4.5), cz = a[2] + dz * (L * t + sg * 4.5), n = Math.max(1, Math.ceil((e.w + 1.2) / 2)); barriers++;
      for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 2, x = cx - dz * o, z = cz + dx * o, y = e.layer ? a[1] + (b[1] - a[1]) * t : G.heightAt(x, z), c = i % 2 ? RED : WHT, sec = [[-0.3, -0.05], [-0.3, 0.12], [-0.13, 0.36], [-0.09, 0.86], [0.09, 0.86], [0.13, 0.36], [0.3, 0.12], [0.3, -0.05]], hl = 0.97, V = (q, s) => [x - dz * s * hl + dx * q[0], y + q[1], z + dx * s * hl + dz * q[0]]; for (let j = 0; j < 7; j++) so.face(V(sec[j], 1), V(sec[j], -1), V(sec[j + 1], -1), V(sec[j + 1], 1), c); for (const s of [-1, 1]) for (const [p, q] of [[0, 7], [1, 6], [2, 5]]) { const f = [V(sec[p], s), V(sec[q], s), V(sec[q - 1], s), V(sec[p + 1], s)]; s < 0 ? so.face(...f, c) : so.face(f[1], f[0], f[3], f[2], c); } }
    }
  }
  return { barriers, geometry: so.arrays() };
}
