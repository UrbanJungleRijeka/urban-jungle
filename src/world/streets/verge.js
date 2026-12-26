// Town houses stand on the pavement: leftovers of grass between a wall and the pavement in front of it are asphalt (docs/review/compare_b.md G2). Plain JS, shared by the label map and the ground mesh.
import { rasterise } from './raster.js'; // that file imports this one too: nothing of it may be read while loading
const done = new WeakMap(), WILD = 1, GRASS = 3, WALK = [7, 8] /* LABELS index + 1: wild, grass, sidewalk, pedestrian */, DEPTH = 4.5, WIDE = 8, TALL = 8, TOWN = 12; // metres: strip in front of a house of 3 storeys, of 4 and more; heights
const area = p => { let A = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) A += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return A / 2; };
/** list of quads [[x, z] x 4], counter-clockwise */
export function verges(city, ras = null) {
  if (done.has(city)) return done.get(city); if (!ras) { rasterise(city, 2); return done.get(city); }
  const m = city.meta, Q = [], at = (x, z) => { const i = ((x - m.x0) * ras.scale) | 0, j = ((z - m.z0) * ras.scale) | 0; return i < 0 || j < 0 || i >= ras.W || j >= ras.H ? 0 : ras.data[j * ras.W + i]; };
  for (const b of city.buildings) {
    if (b.part || b.minH >= 3 || b.type === 'roof' || b.type === 'ship') continue; const r = b.ring; let tall = b.y1 - b.y0 /* y0, y1: lowest and highest ground at the house; on a slope the front stands on the street */; if (b.h >= 12.5 && (Math.hypot(r[0][0] - 40, r[0][1] - 60) < 720 || (r[0][0] < -380 && r[0][1] < -130 && r[0][1] > -420))) tall = Math.max(tall, b.h); /* town houses of four storeys and more */ if (!(tall >= TALL)) continue; const depth = tall >= TOWN ? WIDE : DEPTH, sg = area(r) > 0 ? 1 : -1;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], c = r[(i + 1) % r.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.8) continue; const dx = (c[0] - a[0]) / L, dz = (c[1] - a[1]) / L, nx = dz * sg, nz = -dx * sg, n = Math.max(1, Math.ceil(L / 3));
      const gap = t => { let soft = 0; for (let d = 0.2; d < depth; d += 0.2) { const v = at(a[0] + dx * t + nx * d, a[1] + dz * t + nz * d); if (v === WILD || v === GRASS) soft = 1; else if (!v) { if (soft || d > 1.2) return 0; } else return soft && WALK.includes(v) ? d : 0; } return 0; };
      let t0 = 0.05, g0 = gap(t0); for (let k = 1; k <= n; k++) { const t1 = k === n ? L - 0.05 : L * k / n, g1 = gap(t1); if (g0 && g1) { const P = (t, d) => [a[0] + dx * t + nx * d, a[1] + dz * t + nz * d], u0 = k === 1 ? -0.25 : t0, u1 = k === n ? L + 0.25 : t1, q = [P(u0, -0.3), P(u1, -0.3), P(u1, g1 + 0.3), P(u0, g0 + 0.3)]; Q.push(area(q) > 0 ? q : q.reverse()); } t0 = t1; g0 = g1; }
    }
  }
  for (const l of city.lines) if (l.apron) for (let k = 1; k < l.pts.length; k++) { // and between the pavement and a garden wall (streets/podzid.js; its low side is on the right)
    const a = l.pts[k - 1], b = l.pts[k], L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L < 0.05) continue; const dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L, p = (q, s, d) => [q[0] + dx * s - dz * d, q[2] + dz * s + dx * d], q = [p(a, -0.05, 0.1), p(b, 0.05, 0.1), p(b, 0.05, l.apron), p(a, -0.05, l.apron)]; q.over = !!l.over; /* also over road areas of the map */ Q.push(area(q) > 0 ? q : q.reverse());
  }
  done.set(city, Q); return Q;
}
/** the label map gets the same strips */
export function paintVerges(city, ras) {
  const m = city.meta, s = ras.scale; for (const q of verges(city, ras)) { const xs = q.map(p => p[0]), zs = q.map(p => p[1]);
    for (let j = Math.max(0, Math.floor((Math.min(...zs) - m.z0) * s)); j <= Math.min(ras.H - 1, (Math.max(...zs) - m.z0) * s); j++) for (let i = Math.max(0, Math.floor((Math.min(...xs) - m.x0) * s)); i <= Math.min(ras.W - 1, (Math.max(...xs) - m.x0) * s); i++) { const k = j * ras.W + i, v = ras.data[k]; if (q.over ? !v || WALK.includes(v) : v !== WILD && v !== GRASS) continue; const x = m.x0 + (i + 0.5) / s, z = m.z0 + (j + 0.5) / s; if (q.every((p, e) => { const o = q[(e + 1) % 4]; return (o[0] - p[0]) * (z - p[1]) - (o[1] - p[1]) * (x - p[0]) >= 0; })) ras.data[k] = WALK[0]; } }
}
