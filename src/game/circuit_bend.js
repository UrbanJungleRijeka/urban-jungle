// Sharp bends of an arcade circuit: finds a way through a junction with a turning circle a car can drive, inside the free road. Used by circuits.js. Pure logic.
// The street graph turns on one point where two streets meet; a car needs an arc. Search over (x, z, heading) with arcs of a fixed smallest radius (hybrid A*).
const TAU = Math.PI * 2, wrap = a => a - TAU * Math.round(a / TAU);
const CELL = 0.5, STEP = 1.5, TURN = 72;   // m, m, headings

/** distance to the nearest place a car may not be, on a grid round the points P [[x, y, z, ...]]: kerbs, other surfaces, water, other levels, walls, poles, parked cars */
function* field(P, reach, ground, colliders) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
  x0 -= reach; z0 -= reach; const w = Math.ceil((x1 + reach - x0) / CELL) + 1, h = Math.ceil((z1 + reach - z0) / CELL) + 1, D = new Float32Array(w * h), G = {}, q = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!i) yield; const x = x0 + i * CELL, z = z0 + j * CELL; let m = 1e9, y = 0; for (const p of P) { const d = (p[0] - x) ** 2 + (p[2] - z) ** 2; if (d < m) { m = d; y = p[1]; } } if (m > reach * reach) continue;
    const g = ground.sample(x, z, y + 0.6, G); if (g.water || !(g.surface === 'road' || g.surface === 'deck' || g.deck) || Math.abs(g.y - y) > 1.2 + 0.12 * Math.sqrt(m)) continue; D[j * w + i] = 99;
  }
  const S = Math.SQRT2 * CELL, at = (i, j) => i < 0 || j < 0 || i >= w || j >= h ? 0 : D[j * w + i]; // two sweeps: distance to the edge of the road
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i; if (D[k]) D[k] = Math.min(D[k], at(i - 1, j) + CELL, at(i, j - 1) + CELL, at(i - 1, j - 1) + S, at(i + 1, j - 1) + S); }
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { const k = j * w + i; if (D[k]) D[k] = Math.min(D[k], at(i + 1, j) + CELL, at(i, j + 1) + CELL, at(i + 1, j + 1) + S, at(i - 1, j + 1) + S); }
  if (colliders) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!i) yield; const k = j * w + i; if (D[k] < 0.8) continue; const x = x0 + i * CELL, z = z0 + j * CELL, y = ground.sample(x, z, near(P, x, z) + 0.6, G).y;
    for (const o of colliders.query(x, z, 3.5, y + 0.25, y + 1.4, q)) { if (o.kind === 'rail' || o.breakable || o.mass || o.race) continue; let d; if (o.t) d = Math.hypot(o.x - x, o.z - z) - o.r; else { const ex = o.bx - o.ax, ez = o.bz - o.az, t = Math.max(0, Math.min(1, ((x - o.ax) * ex + (z - o.az) * ez) / (ex * ex + ez * ez || 1))); d = Math.hypot(o.ax + ex * t - x, o.az + ez * t - z); } if (d < D[k]) D[k] = Math.max(0, d); }
  }
  return (x, z) => { const u = (x - x0) / CELL, v = (z - z0) / CELL, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; };
}
const near = (P, x, z) => { let m = 1e9, y = 0; for (const p of P) { const d = (p[0] - x) ** 2 + (p[2] - z) ** 2; if (d < m) { m = d; y = p[1]; } } return y; };

/** one search: from pose A to pose B {x, z, a} (a = atan2(dx, -dz)) with radius >= R and `need` metres of air to both sides of the middle of the car. null = no way */
function* search(free, A, B, R, need, limit) {
  const K = [0, 0.5 / R, -0.5 / R, 1 / R, -1 / R], best = new Map(), heap = [], key = (x, z, a) => `${Math.round(x / 0.6)},${Math.round(z / 0.6)},${Math.round((a < 0 ? a + TAU : a) / TAU * TURN) % TURN}`;
  const put = e => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p].f <= e.f) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
  const take = () => { const t = heap[0], e = heap.pop(), n = heap.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && heap[c + 1].f < heap[c].f) c++; if (heap[c].f >= e.f) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return t; };
  const guess = (x, z, a) => { const d = Math.hypot(B.x - x, B.z - z); return Math.max(d, Math.abs(wrap(B.a - a)) * R); };
  put({ x: A.x, z: A.z, a: A.a, k: 0, g: 0, f: guess(A.x, A.z, A.a), up: null }); best.set(key(A.x, A.z, A.a), 0); let seen = 0;
  while (heap.length && seen++ < limit) {
    if (seen % 256 === 0) yield; const e = take(); if (e.g > (best.get(key(e.x, e.z, e.a)) ?? 1e9) + 1e-6) continue; const dx = B.x - e.x, dz = B.z - e.z;
    if (Math.abs(dx * Math.cos(B.a) + dz * Math.sin(B.a)) < 0.45 && Math.abs(dx * Math.sin(B.a) - dz * Math.cos(B.a)) < STEP && Math.abs(wrap(B.a - e.a)) < 0.14) { const out = []; for (let q = e; q; q = q.up) out.unshift([q.x, q.z]); return out; }
    for (const k of K) {
      if (Math.abs(k - e.k) > 1.01 / R) continue; const da = k * STEP, m = e.a + da / 2, x = e.x + Math.sin(m) * STEP, z = e.z - Math.cos(m) * STEP, a = wrap(e.a + da), c = free(x, z); if (c < need) continue;
      const g = e.g + STEP * (1 + Math.max(0, 2.4 - c) * 0.7 + 0.25 * Math.abs(k * R)) + Math.abs(k - e.k) * R * 0.25, id = key(x, z, a); if (g >= (best.get(id) ?? 1e9)) continue; best.set(id, g); put({ x, z, a, k, g, f: g + guess(x, z, a), up: e });
    }
  } return null;
}
/** (a generator: circuits.js pauses the search between two yields) a drivable way for the stretch P (points [x, y, z], about 2 m apart, driven in order): {pts: [[x, y, z, free metres round it]], R} or null. Widest arc first */
export function* bendSteps(P, { ground, colliders }, need = 1.32) {
  const n = P.length, dir = (i, j) => Math.atan2(P[j][0] - P[i][0], -(P[j][2] - P[i][2])), A = { x: P[0][0], z: P[0][2], a: dir(0, 2) }, B = { x: P[n - 1][0], z: P[n - 1][2], a: dir(n - 3, n - 1) }, free = yield* field(P, 15, ground, colliders);
  for (const [R, air] of [[12, need + 0.5], [10, need + 0.4], [9, need + 0.2], [8.4, need], [8, need], [7.6, need], [8, need - 0.2], [7.2, need], [6.8, need], [6.8, need - 0.25], [6.4, need - 0.25]]) {
    const w = yield* search(free, A, B, R, Math.min(air, Math.max(0.9, Math.min(free(A.x, A.z), free(B.x, B.z)))), 90000); if (!w) continue;
    const h = (x, z) => { let m = 1e9, p = P[0]; for (const q of P) { const d = (q[0] - x) ** 2 + (q[2] - z) ** 2; if (d < m) { m = d; p = q; } } return p[4] ? p[1] : p[1] + ground.heightAt(x, z) - ground.heightAt(p[0], p[2]); }; return { R, pts: w.map(([x, z]) => [x, h(x, z), z, Math.min(4, free(x, z))]) };
  } return null;
}
