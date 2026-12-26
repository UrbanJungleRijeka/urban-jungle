// Weighted straight skeleton by wavefront simulation. Every roof is swept out of its footprint: all edges move inwards
// at speed w (1 = roof slope, 0 = vertical gable / party wall) and each edge leaves a planar strip behind, so faces
// can never spike or cross. Rings are [[x,z]...] with the interior on the LEFT of a->b (outer ring area > 0, holes < 0).
const EPS = 1e-3;
export const ringArea = r => { let s = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };

/** Drops duplicate and collinear points; weights (optional) follow their edges (the longer edge wins). */
export function simplify(ring, w = null, tol = 0.06) {
  let P = ring.map((p, i) => ({ x: p[0], z: p[1], w: w ? w[i] : 1, L: 0 }));
  for (let pass = 0, hit = true; hit && pass < ring.length + 9 && P.length > 3; pass++) {
    hit = false; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length]; P[i].L = Math.hypot(q.x - P[i].x, q.z - P[i].z); }
    for (let i = 0; i < P.length && P.length > 3; i++) {
      const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length], L = Math.hypot(c.x - a.x, c.z - a.z);
      const d = L < 1e-6 ? 0 : Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / L;
      if (b.L < 0.05 || d < tol) { if (b.L > a.L) a.w = b.w; P.splice(i, 1); hit = true; break; }
    }
  }
  return { ring: P.map(p => [p.x, p.z]), w: P.map(p => p.w) };
}

/** Exact ties (symmetrical plans) can stall the simulation; a 1-2 % speed jitter breaks them. */
export function* skeleton(rings, weights, tMax = 1e9) {
  let r = null;
  for (let k = 0; k < 5; k++) { r = yield* simulate(rings, k ? weights.map(w => w.map((q, i) => q * (1 + 0.012 * k * Math.sin(i * 12.9 + k * 4.1)))) : weights, tMax); if (r.ok) return r; }
  return r;
}
function* simulate(rings, weights, tMax) {
  const edges = [], faces = []; let loops = [];
  rings.forEach((r, k) => {
    const E = r.map((p, i) => { const q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1e-9, dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L; const e = { dx, dz, nx: -dz, nz: dx, w: weights[k][i], id: edges.length }; edges.push(e); return e; });
    loops.push(r.map((p, i) => ({ x: p[0], z: p[1], i: E[(i + r.length - 1) % r.length], o: E[i] })));
  });
  const area = rings.reduce((s, r) => s + ringArea(r), 0);
  const clean = l => {
    for (let hit = true; hit && l.length > 2;) {
      hit = false;
      for (let i = 0; i < l.length && l.length > 2; i++) {
        const n = l.length, a = l[(i + n - 1) % n], v = l[i], b = l[(i + 1) % n];
        const al = (b.x - v.x) * v.o.dx + (b.z - v.z) * v.o.dz, D = Math.hypot(b.x - v.x, b.z - v.z);
        if (D < 0.004 || (al < 1e-4 && D < 0.4)) { // vanished or already inverted edge
          b.i = v.i; l.splice(i, 1); hit = true; break; }
        if (v.i.dx * v.o.dx + v.i.dz * v.o.dz < -0.9999995) { // spur: two opposite edges met in a ridge
          if (Math.hypot(a.x - v.x, a.z - v.z) < Math.hypot(b.x - v.x, b.z - v.z)) a.o = v.o; else b.i = v.i;
          l.splice(i, 1); hit = true; break;
        }
      }
    }
    return l;
  };
  const alive = l => l.length > 2 && Math.abs(ringArea(l.map(v => [v.x, v.z]))) > 2e-3;
  let t = 0, it = 0, swept = 0; loops = loops.map(clean).filter(alive);
  while (loops.length && t < tMax - 1e-6) {
    yield; if (++it > 300) return { ok: false, faces, caps: [], t };
    for (const l of loops) for (const v of l) {
      const a = v.i, b = v.o, det = a.nx * b.nz - a.nz * b.nx;
      if (Math.abs(det) < 1e-5) { const w = Math.max(a.w, b.w); v.vx = a.nx * w; v.vz = a.nz * w; v.r = false; }
      else { v.vx = (a.w * b.nz - b.w * a.nz) / det; v.vz = (b.w * a.nx - a.w * b.nx) / det; v.r = a.dx * b.dz - a.dz * b.dx < -1e-3; }
    }
    let dt = tMax - t, ev = null;
    for (const l of loops) for (let i = 0; i < l.length; i++) {
      const v = l[i], b = l[(i + 1) % l.length], e = v.o, s = (v.vx - b.vx) * e.dx + (v.vz - b.vz) * e.dz;
      if (s > 1e-7) { const q = Math.max(0, ((b.x - v.x) * e.dx + (b.z - v.z) * e.dz) / s); if (q < dt) { dt = q; ev = null; } }
      if (!v.r) continue;
      for (const m of loops) for (let j = 0; j < m.length; j++) {
        const p = m[j], q = m[(j + 1) % m.length], E = p.o; if (E === v.i || E === v.o || p === v || q === v) continue;
        const d0 = (v.x - p.x) * E.nx + (v.z - p.z) * E.nz, c = E.w - (v.vx * E.nx + v.vz * E.nz); if (d0 < -EPS || c < 1e-7) continue;
        const h = Math.max(0, d0 / c); if (h >= dt) continue;
        const x = v.x + v.vx * h, z = v.z + v.vz * h, u0 = (x - p.x - p.vx * h) * E.dx + (z - p.z - p.vz * h) * E.dz, u1 = (q.x + q.vx * h - x) * E.dx + (q.z + q.vz * h - z) * E.dz;
        if (u0 < -EPS || u1 < -EPS) continue; dt = h; ev = { l, i, m, j, E };
      }
    }
    if (!(dt < 1e8)) return { ok: false, faces, caps: [], t };
    for (const l of loops) {
      const A = l.map(v => [v.x, v.z]); for (const v of l) { v.x += v.vx * dt; v.z += v.vz * dt; }
      if (dt > 1e-6) for (let i = 0; i < l.length; i++) {
        const j = (i + 1) % l.length, f = { e: l[i].o.id, a: A[i], b: A[j], c: [l[j].x, l[j].z], d: [l[i].x, l[i].z], t0: t, t1: t + dt };
        faces.push(f); swept += ringArea([f.a, f.b, f.c, f.d]);
      }
    }
    t += dt;
    if (ev) {
      const { l, i, m, j, E } = ev, v = l[i], n = l.length, k = m.length, seq = (a, s, c) => Array.from({ length: c }, (_, q) => a[(s + q) % a.length]);
      const v1 = { x: v.x, z: v.z, i: v.i, o: E }, v2 = { x: v.x, z: v.z, i: E, o: v.o }; loops = loops.filter(q => q !== l && q !== m);
      if (l === m) loops.push([v1, ...seq(l, j + 1, (i - j - 1 + n) % n)], [v2, ...seq(l, i + 1, (j - i + n) % n)]);
      else loops.push([v1, ...seq(m, j + 1, k), v2, ...seq(l, i + 1, n - 1)]);
    }
    loops = loops.map(clean).filter(alive);
  }
  const caps = loops.map(l => l.map(v => [v.x, v.z])), rest = caps.reduce((s, l) => s + ringArea(l), 0);
  return { ok: Math.abs(swept + rest - area) < Math.max(0.5, area * 0.02), faces, caps, t, edges, err: swept + rest - area, area };
}
