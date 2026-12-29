// The A7 passes under Kozala (user report, 28 Dec 2026). The coarse terrain model knows neither the cutting nor the junction above it, so motorway and street met at one height.
// Measured (DGU, ground heights every 12 to 15 m along both carriageways): the motorway lies 8 to 9 m below the street. Here the two tubes go down to that depth, the approaches lie in a cutting between the walls
// that OpenStreetMap has on both sides, and the junction above stays as it was. Runs last of all shaping (core/ground.js), so not one height outside this cutting changes. Plain JS.
/** measured heights [x, metres above sea]; both lines run west to east here. Points under the junction are left out: there the survey sees the junction, not the motorway */
const N = [[199, 107.1], [209, 106.7], [219, 106.2], [230, 105.9], [242, 105.4], [254, 105], [267, 104.6], [280, 104.3], [294, 103.8], [308, 103.4], [323, 103], [338, 102.6], [405, 101.4], [420, 101.1], [434, 101], [448, 100.9], [475, 100.8], [500, 100.9], [524, 101.1], [536, 101.2]],
  S = [[188, 106], [199, 105.6], [209, 105.2], [220, 104.8], [232, 104.4], [245, 103.9], [258, 103.5], [272, 103.2], [286, 102.8], [301, 102.4], [316, 102], [331, 101.5], [401, 99.8], [416, 99.3], [430, 98.9], [445, 98.6], [459, 98.1], [473, 97.7], [486, 97.3], [498, 96.9], [511, 96.5], [524, 96.1], [536, 95.6], [549, 95.3], [562, 95]];
/** carriageways: ways from west to east, the middle one is the tunnel */
const ROADS = [{ ways: [171708609, 171708635, 171708619], at: N }, { ways: [255273364, 171708634, 171708620], at: S }];
/** the two sides of the junction. Each is one edge with the high ground on its left: a wall of the map, the two tunnel mouths, a wall of the map. [first point of the wall on the map, turn it round] */
const SIDES = [{ walls: [[353, -759, 1], [346, -734, 0]], mouths: [0, 1], end: 0 }, { walls: [[465, -760, 0], [404, -763, 0]], mouths: [1, 0], end: 1 }];
/** shoulder beside the carriageway, rise of the slope behind it, how far the floor is known behind a mouth, half the opening beyond the carriageway, how far inside the mouth the ground is cut */
const EDGE = 1.5, RISE = 1.1, INTO = 6, OPEN = 1.6, FACE = 0.2;
const pick = (T, x) => { let k = 1; while (k < T.length - 1 && T[k][0] < x) k++; const a = T[k - 1], b = T[k]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); };
/** nearest point of a line [[x, z, ...]] */
function near(P, x, z) {
  let b = null; for (let k = 1; k < P.length; k++) { const a = P[k - 1], c = P[k], dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz) || 1e-9, u = ((x - a[0]) * dx + (z - a[1]) * dz) / L / L, t = Math.min(1, Math.max(0, u)), px = a[0] + dx * t, pz = a[1] + dz * t, d = Math.hypot(x - px, z - pz), side = ((x - a[0]) * dz - (z - a[1]) * dx) / L; if (!b || d < b.d - 1e-6 || (d < b.d + 1e-6 && Math.abs(side) > Math.abs(b.side))) /* at a corner two pieces are equally near: the one it lies further beside tells the side, as in podzid.js */ b = { d, k, t, px, pz, side, left: side > 0, past: (k === 1 && u < 0) || (k === P.length - 1 && u > 1) }; } return b;
}
export function kozala(ground, city, h, m) {
  const E = city.edges, inside = p => p[2] > m.z0 && p[0] > m.x0 && p[0] < m.x1, roads = [];
  for (const { ways, at } of ROADS) {
    const L = []; ways.forEach((w, part) => { const e = E.find(e => e.way === w); if (!e) return; const P = e.pts[0][0] < e.pts.at(-1)[0] ? e.pts : [...e.pts].reverse(); P.forEach((p, k) => { const put = (x, z) => { if (!(L.length && Math.hypot(L.at(-1).x - x, L.at(-1).z - z) < 0.05)) L.push({ x, z, tube: part === 1, w: e.w / 2 }); }, o = P[k - 1]; if (o && inside(o) !== inside(p)) { const t = (m.z0 - o[2]) / (p[2] - o[2]); put(o[0] + (p[0] - o[0]) * t, m.z0); } if (inside(p)) put(p[0], p[2]); }); });
    if (L.length < 60 || !L.some(p => p.tube)) { console.warn('[kozala] motorway not found'); return; }
    // even points along it, the measured heights moved so that they meet the old ones at both edges of the centre
    let s = 0; L.forEach((p, k) => { if (k) s += Math.hypot(p.x - L[k - 1].x, p.z - L[k - 1].z); p.s = s; }); const a = L[0], b = L.at(-1), old = p => ground.heightAt(p.x, p.z), da = old(a) - pick(at, a.x), db = old(b) - pick(at, b.x);
    const Q = []; for (let d = 0, k = 1; d <= s; d += 1) { while (k < L.length - 1 && L[k].s < d) k++; const p = L[k - 1], q = L[k], t = (d - p.s) / (q.s - p.s || 1), x = p.x + (q.x - p.x) * t, z = p.z + (q.z - p.z) * t; Q.push({ x, z, s: d, y: pick(at, x) + da + (db - da) * d / s }); }
    let y = Q.map(q => q.y); for (let r = 0; r < 3; r++) y = y.map((_, i) => { const n = Math.min(12, i, y.length - 1 - i); let v = 0; for (let k = -n; k <= n; k++) v += y[i + k]; return v / (2 * n + 1); });
    Q.forEach((q, i) => { q.y = y[i]; });
    const t1 = L.findLast(p => p.tube).s, Y = d => { const i = Math.min(Q.length - 2, Math.max(0, Math.floor(d))), t = Math.min(1, Math.max(0, d - i)); return Q[i].y + (Q[i + 1].y - Q[i].y) * t; };
    const from = L[Math.max(0, L.findIndex(p => p.tube) - 1)].s, on = (p, q) => { const l = Math.hypot(p.x - q.x, p.z - q.z) || 1; return [p.x + (p.x - q.x) / l * 12, p.z + (p.z - q.z) / l * 12, p.s]; }; /* the road crosses the edge of the centre at an angle: the line goes on past it, or the outer lane would count as ground beside the road there */ roads.push({ Q, Y, w: L[0].w, from, to: t1, a: [on(Q[0], Q[3]), ...Q.filter(q => q.s <= from + INTO).map(q => [q.x, q.z, q.s])], b: [...Q.filter(q => q.s >= t1 - INTO).map(q => [q.x, q.z, q.s]), on(Q.at(-1), Q.at(-4))] });
    const e = E.find(e => e.way === ways[1]); delete e.flat; e.roof = 1; /* covered from mouth to mouth (decks_data.js, decks.js) */ const line = Q.map(q => [q.x, q.z, q.s]); for (const p of e.pts) { const n = near(line, p[0], p[2]); p[1] = +Y(line[n.k - 1][2] + (line[n.k][2] - line[n.k - 1][2]) * n.t).toFixed(3); }
  }
  // ---- the edge of the high ground on both sides of the junction
  const chains = []; for (const { walls, mouths, end } of SIDES) {
    const W = walls.map(([x, z, turn]) => { const l = city.lines.find(l => (l.type === 'wall' || l.type === 'retaining_wall') && !l.layer && Math.hypot(l.pts[0][0] - x, l.pts[0][2] - z) < 1.5); if (l && turn) l.pts = [...l.pts].reverse(); return l; }); if (W.some(l => !l)) { console.warn('[kozala] wall not found'); return; }
    const M = []; for (const i of mouths) { const e = E.find(e => e.way === ROADS[i].ways[1]), T = e.pts[0][0] < e.pts.at(-1)[0] ? e.pts : [...e.pts].reverse(), p = end ? T.at(-1) : T[0], q = end ? T.at(-2) : T[1], L = Math.hypot(q[0] - p[0], q[2] - p[2]), dx = (q[0] - p[0]) / L, dz = (q[2] - p[2]) / L, w = e.w / 2 + OPEN; /* d points into the tube; the tube is on the left of the edge */ M.push([w, -w].map(o => [p[0] + dx * FACE + dz * o, p[2] + dz * FACE - dx * o])); }
    const flat = l => l.pts.map(p => [p[0], p[2]]), A = flat(W[0]), B = flat(W[1]); chains.push({ W, P: [...A, ...M[0], ...M[1], ...B] });
    const line = (a, b, more) => city.lines.push({ kind: 'barrier', type: 'retaining_wall', layer: 0, step: 1, join: 0.16, ...more, pts: [a, b].map(p => [+p[0].toFixed(3), 0, +p[1].toFixed(3)]) });
    line(A.at(-1), M[0][0]); line(M[0][1], M[1][0]); line(M[1][1], B[0]); for (const m of M) line(m[0], m[1], { kind: 'cut', type: 'cut' }); // the openings: the ground is cut there too, but nothing is built
  }
  // ---- the cutting
  const top = Uint16Array.from(h), high = (x, z) => { const u = (x - m.x0) / m.cell, v = (z - m.z0) / m.cell, i = Math.min(m.nx - 2, Math.max(0, u | 0)), j = Math.min(m.nz - 2, Math.max(0, v | 0)), a = u - i, b = v - j, k = j * m.nx + i; return ((top[k] * (1 - a) + top[k + 1] * a) * (1 - b) + (top[k + m.nx] * (1 - a) + top[k + m.nx + 1] * a) * b) / 200 - 10; };
  /** wanted floor or slope at a point, null outside. free: do not stop at the walls */
  const floor = (x, z, free) => {
    if (!free) for (const { P } of chains) { const n = near(P, x, z); if (!n.past && n.left && n.d < 40) return null; }
    const c = []; for (const r of roads) for (const side of [r.a, r.b]) { if (side.length < 2) continue; const n = near(side, x, z), last = side === r.a ? side.length - 1 : 1; if (n.d > 26 || (n.past && n.k === last)) continue; const s = side[n.k - 1][2] + (side[n.k][2] - side[n.k - 1][2]) * n.t; c.push({ r, y: r.Y(s), e: Math.max(0, n.d - r.w - EDGE), vx: x - n.px, vz: z - n.pz, on: n.d < r.w + 0.6 }); }
    if (!c.length) return null; c.sort((a, b) => a.e - b.e); const A = c[0], B = c.find(q => q.r !== A.r); if (B && A.vx * B.vx + A.vz * B.vz < 0) return { y: A.e + B.e < 1e-6 ? (A.y + B.y) / 2 : (A.y * B.e + B.y * A.e) / (A.e + B.e), on: true, road: A.on }; // between the carriageways: from one to the other
    return { y: A.y + A.e * RISE, on: A.on, road: A.on };
  };
  for (let j = 0; j <= Math.ceil((-690 - m.z0) / m.cell); j++) for (let i = Math.floor((170 - m.x0) / m.cell); i <= (600 - m.x0) / m.cell; i++) { const x = m.x0 + i * m.cell, z = m.z0 + j * m.cell, q = j * m.nx + i, f = floor(x, z); if (!f) continue; const edge = Math.min(1, (z - m.z0) / 8), y = f.road ? f.y : h[q] / 200 - 10 + (f.y - h[q] / 200 + 10) * edge /* beside the road the ground of the generated region joins at the old height */, v = Math.round((y + 10) * 200); if (f.on || v < h[q]) h[q] = v; }
  // ---- the step in the walls: ground.steps knows both heights, the mesh is cut open there (podzid.js slits)
  const St = ground.steps; for (const { W, P } of chains) {
    const cum = [0]; for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1])); const put = [], X = P.map(p => p[0]), Z = P.map(p => p[1]);
    for (let j = Math.max(0, Math.floor((Math.min(...Z) - 4 - m.z0) / m.cell)); j <= (Math.max(...Z) + 4 - m.z0) / m.cell; j++) for (let i = Math.floor((Math.min(...X) - 4 - m.x0) / m.cell); i <= (Math.max(...X) + 4 - m.x0) / m.cell; i++) {
      const x = m.x0 + i * m.cell, z = m.z0 + j * m.cell, q = j * m.nx + i, n = near(P, x, z); if (n.past || n.d > 3.2 || St.lu.has(q)) continue; const f = floor(x, z, true); if (!f) continue; const hi = Math.round((high(x, z) + 10) * 200), lo = Math.min(hi, Math.round((f.y + 10) * 200)); put.push([q, [lo, hi], n.left]);
    }
    for (const [q, lu, left] of put) { St.lu.set(q, lu); h[q] = left ? lu[1] : lu[0]; } St._cells(P, cum); for (const l of W) { l.type = 'retaining_wall'; l.step = 1; l.join = 0.16; }
  }
  // ---- asphalt and pavement ended in a half circle at each mouth: it would lie on top of the tunnel now. Cut straight at the mouth, the ground above takes its place
  for (const { ways } of ROADS) { const T = E.find(e => e.way === ways[1]).pts; for (const [p, q] of [[T[0], T[1]], [T.at(-1), T.at(-2)]]) {
    const L = Math.hypot(q[0] - p[0], q[2] - p[2]), dx = (q[0] - p[0]) / L, dz = (q[2] - p[2]) / L, along = r => (r[0] - p[0]) * dx + (r[1] - p[2]) * dz, cap = r => { const d = Math.hypot(r[0] - p[0], r[1] - p[2]); return along(r) > 0.3 && (Math.abs(d - 3.7) < 0.2 || Math.abs(d - 5.8) < 0.2); };
    for (const k of ['road', 'sidewalk', 'wild']) for (const s of city.surfaces[k]) for (const R of [s.ring, ...s.holes]) { const C = R.filter(cap); if (C.length > 7) for (const r of C) { const a = along(r) - 0.25; r[0] = +(r[0] - dx * a).toFixed(2); r[1] = +(r[1] - dz * a).toFixed(2); } }
  } }
}
