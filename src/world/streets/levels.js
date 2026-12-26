// Corrections of height that the coarse terrain model cannot know, all from OpenStreetMap tags. Run by core/ground.js before anything reads a height, so physics, bakes and meshes agree. Plain JS.
//   underpass   Krešimirova: way 1219513451 is a tunnel in layer -1 with maxheight 4.5, between two retaining walls 60 m long on both sides: the main lanes dive under the railway, the slip lanes stay up
//   stairs      highway=steps with step_count: 16 cm per step is how far apart the two ends must be
//   walls       barrier=retaining_wall: the slope is gathered at the wall (higher ground is on the left of the line)
const RISER = 0.16, st = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** main road dives between two retaining walls. Splits the approach edges (new edges go to the end of the list, so every other index stays) */
export function underpass(city) {
  const E = city.edges, t = E.findIndex(e => e.way === 1219513451); if (t < 0 || E[t].levels) return 0; const T = E[t], D = 5.15, other = (n, not) => E.findIndex((e, i) => i !== not && (e.a === n || e.b === n));
  if ([T.a, T.b].some(n => E.filter(e => e.a === n || e.b === n).length !== 2)) return 0; // map changed: leave it alone
  const ease = v => { const a = 0.64, u = Math.min(1, Math.max(0, v)); /* 0 top, 1 bottom: a long soft crest that holds a car at 180 km/h, then a shorter dip */ return u < a ? u * u / a : 1 - (1 - u) ** 2 / (1 - a); }, len2 = P => { let L = 0; for (let k = 1; k < P.length; k++) L += Math.hypot(P[k][0] - P[k - 1][0], P[k][2] - P[k - 1][2]); return +L.toFixed(2); };
  T.levels = 1; for (const [n, want] of [[T.a, 78], [T.b, 62]]) {
    const i = other(n, t), e = E[i], atEnd = e.b === n; let P = e.pts, k = atEnd ? P.length - 1 : 0, L = 0; const d = atEnd ? -1 : 1; while (k + d > 0 && k + d < P.length - 1 && L < want) { L += Math.hypot(P[k + d][0] - P[k][0], P[k + d][2] - P[k][2]); k += d; }
    const cut = P[k].slice(), node = city.nodes.push(cut.slice()) - 1, low = (atEnd ? P.slice(k) : P.slice(0, k + 1)).map(p => p.slice()), keep = (atEnd ? P.slice(0, k + 1) : P.slice(k)).map(p => p.slice()); let s = 0;
    const seq = atEnd ? low : [...low].reverse(); seq.forEach((p, q) => { if (q) s += Math.hypot(p[0] - seq[q - 1][0], p[2] - seq[q - 1][2]); p.s = s; }); for (const p of seq) { p[1] = +(p[1] - D * ease(p.s / L)).toFixed(3); delete p.s; }
    const id = E.push({ ...e, pts: low, len: len2(low), layer: -1, tunnel: true, levels: 1, a: atEnd ? node : e.a, b: atEnd ? e.b : node }) - 1, from = atEnd ? len2(keep) : len2(low); e.pts = keep; e.len = len2(keep); if (atEnd) e.b = node; else e.a = node;
    for (const p of city.points) if (p.edge === i && (atEnd ? p.s > from : p.s < from)) { p.edge = id; p.layer = -1; if (atEnd) p.s = +(p.s - from).toFixed(2); } else if (p.edge === i && !atEnd) p.s = +(p.s - from).toFixed(2);
    city.nodes[n][1] = +(city.nodes[n][1] - D).toFixed(2);
  }
  for (const p of T.pts) p[1] = +(p[1] - D).toFixed(3); return 1;
}

/** cells that must keep their height: carriageways, houses with a margin, water */
function fixed(city, m, wet) {
  const F = new Uint8Array(m.nx * m.nz), put = (x0, z0, x1, z1, f) => { for (let j = Math.max(0, Math.ceil((z0 - m.z0) / m.cell)); j <= Math.min(m.nz - 1, (z1 - m.z0) / m.cell); j++) for (let i = Math.max(0, Math.ceil((x0 - m.x0) / m.cell)); i <= Math.min(m.nx - 1, (x1 - m.x0) / m.cell); i++) if (f(m.x0 + i * m.cell, m.z0 + j * m.cell)) F[j * m.nx + i] = 1; };
  for (const e of city.edges) if (!e.layer) for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], b = e.pts[k], dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz || 1e-9, R = e.w / 2 + 1.6; put(Math.min(a[0], b[0]) - R, Math.min(a[2], b[2]) - R, Math.max(a[0], b[0]) + R, Math.max(a[2], b[2]) + R, (x, z) => { const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / L2)), ox = x - a[0] - dx * t, oz = z - a[2] - dz * t; return ox * ox + oz * oz <= R * R * 1.000000001 && Math.hypot(ox, oz) < R; }); }
  for (const b of city.buildings) {
    if (b.minH >= 3 || b.type === 'roof') continue; const r = b.ring, M = 1.8; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of r) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    put(x0 - M, z0 - M, x1 + M, z1 + M, (x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[j], q = r[i], dx = q[0] - a[0], dz = q[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-9))); const ox = x - a[0] - dx * t, oz = z - a[1] - dz * t; if (ox * ox + oz * oz <= M * M * 1.000000001 && Math.hypot(ox, oz) < M) return true; if ((q[1] > z) !== (a[1] > z) && x < (a[0] - q[0]) * (z - q[1]) / (a[1] - q[1]) + q[0]) c = !c; } return c; });
  }
  for (let i = 0; i < F.length; i++) if (wet[i]) { F[i] = 1; if (i > m.nx) F[i - m.nx] = 1; if (i + m.nx < F.length) F[i + m.nx] = 1; F[i + 1] = 1; F[i - 1] = 1; }
  return F;
}
/** retaining wall as used by the terrain and by streets/lines.js: which side is up (+1 = left of the line) */
export const WALL_K = 3.6, WALL_R = 6;
export function shape(city, h, m, wet) {
  const info = { stairs: 0, walls: 0, cells: 0 }, F = fixed(city, m, wet), src = Uint16Array.from(h), H = (x, z) => { const u = Math.min(m.nx - 1.001, Math.max(0, (x - m.x0) / m.cell)), v = Math.min(m.nz - 1.001, Math.max(0, (z - m.z0) / m.cell)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * m.nx + i; return ((src[k] * (1 - a) + src[k + 1] * a) * (1 - b) + (src[k + m.nx] * (1 - a) + src[k + m.nx + 1] * a) * b) / 200 - 10; };
  const inMap = p => p[0] > m.x0 + 20 && p[0] < m.x1 - 20 && p[2] > m.z0 + 20 && p[2] < m.z1 - 20, set = (i, j, y, w) => { const q = j * m.nx + i; if (F[q] || w < 0.01) return; const o = h[q] / 200 - 10, v = o + Math.max(-3.2, Math.min(3.2, y - o)) * w; h[q] = Math.round((v + 10) * 200); info.cells++; };
  const each = (x0, z0, x1, z1, f) => { for (let j = Math.max(0, Math.ceil((z0 - m.z0) / m.cell)); j <= Math.min(m.nz - 1, (z1 - m.z0) / m.cell); j++) for (let i = Math.max(0, Math.ceil((x0 - m.x0) / m.cell)); i <= Math.min(m.nx - 1, (x1 - m.x0) / m.cell); i++) f(i, j, m.x0 + i * m.cell, m.z0 + j * m.cell); };
  for (const l of city.lines) { // ---- walls
    if (l.type !== 'retaining_wall' || l.layer) continue; const P = l.pts, n = P.length, cum = [0]; for (let k = 1; k < n; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][2] - P[k - 1][2])); const len = cum[n - 1]; if (len < 6) continue; info.walls++;
    const best = new Map(); for (let k = 0; k < n - 1; k++) { const a = P[k], b = P[k + 1], dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz); if (L < 0.05 || !inMap(a) || !inMap(b)) continue; each(Math.min(a[0], b[0]) - WALL_R, Math.min(a[2], b[2]) - WALL_R, Math.max(a[0], b[0]) + WALL_R, Math.max(a[2], b[2]) + WALL_R, (i, j, x, z) => { const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / L / L)), cx = a[0] + dx * t, cz = a[2] + dz * t, d = Math.hypot(x - cx, z - cz); if (d > WALL_R) return; const q = j * m.nx + i, o = best.get(q); if (o && o[0] <= d) return; best.set(q, [d, cx, cz, -((x - a[0]) * -dz + (z - a[2]) * dx) / L, dz / L, -dx / L, cum[k] + L * t, i, j]); }); }
    for (const [d, cx, cz, side, nx, nz, s, i, j] of best.values()) { // n points to the left, the high side. The slope lies behind the wall: the first metre there still counts as low
      const up = side > 1.1, f = Math.min(1, Math.min(s, len - s) / 4), K = WALL_K * f, g = up ? 1 : -1, dd = up ? d : Math.max(0, -side), o = K + dd * (1 - K / WALL_R), lo = H(cx - nx * WALL_R, cz - nz * WALL_R), hi = H(cx + nx * WALL_R, cz + nz * WALL_R); if (hi < lo + 0.35) continue; set(i, j, H(cx + nx * g * o, cz + nz * g * o), f);
    }
  }
  for (const l of city.lines) { // ---- stairs
    if (l.kind !== 'steps' || l.layer || !(l.count > 4)) continue; const P = l.pts, A = P[0], B = P[P.length - 1], ch = Math.hypot(B[0] - A[0], B[2] - A[2]); let len = 0; for (let k = 1; k < P.length; k++) len += Math.hypot(P[k][0] - P[k - 1][0], P[k][2] - P[k - 1][2]); const want = l.count * RISER; if (ch < 2 || len > ch * 1.12 || want > ch * 0.8 || !inMap(A) || !inMap(B)) continue;
    const dx = (B[0] - A[0]) / ch, dz = (B[2] - A[2]) / ch, cx = (A[0] + B[0]) / 2, cz = (A[2] + B[2]) / 2, end = (g, X) => H(cx + dx * g * (ch / 2 + X), cz + dz * g * (ch / 2 + X)), have = end(1, 0) - end(-1, 0), far = end(1, 8) - end(-1, 8), sg = Math.sign(Math.abs(have) > 0.25 ? have : far); if (Math.abs(have) > want - 0.35 || (!sg)) continue;
    let X = 0, dif = Math.abs(have); for (let q = 1; q <= 14; q++) { const v = (end(1, q) - end(-1, q)) * sg; if (v > dif) { dif = v; X = q; } if (dif >= want) break; } if (dif < Math.abs(have) + 0.3) continue; dif = Math.min(dif, want); info.stairs++;
    const mid = (end(1, X) + end(-1, X)) / 2, hl = ch / 2, w = (l.w ?? 2.4) / 2, R = hl + X; each(cx - R - 7, cz - R - 7, cx + R + 7, cz + R + 7, (i, j, x, z) => { const u = (x - cx) * dx + (z - cz) * dz, v = Math.abs((x - cx) * -dz + (z - cz) * dx); if (Math.abs(u) > R || v > w + 6) return; const y = mid + sg * dif / 2 * Math.max(-1, Math.min(1, u / hl)); set(i, j, y, (1 - st(w + 1.6, w + 6, v)) * (1 - st(R - Math.max(1, X * 0.5), R, Math.abs(u)))); });
  }
  info.fixed = F; return info;
}

/** Bridge and tunnel ends of the map data sit up to 0.8 m above or below the street they join: the last metres of the deck are eased onto it. Heights of the terrain stay as they are. */
export function meetGround(city, H) {
  const E = city.edges, decks = new Map(), land = new Set(); for (const e of E) for (const n of [e.a, e.b]) if (e.layer) decks.set(n, (decks.get(n) ?? 0) + 1); else land.add(n);
  for (const e of E) if (e.layer) for (const end of [0, 1]) {
    const n = end ? e.b : e.a; if (decks.get(n) !== 1 || !land.has(n)) continue; const P = end ? [...e.pts].reverse() : e.pts, d = H(P[0][0], P[0][2]) - P[0][1]; if (Math.abs(d) < 0.02 || Math.abs(d) > 1) continue;
    const D = Math.min(18, e.len * 0.5); let s = 0; for (let k = 0; k < P.length; k++) { if (k) s += Math.hypot(P[k][0] - P[k - 1][0], P[k][2] - P[k - 1][2]); if (s >= D) break; P[k][1] = +(P[k][1] + d * (1 - st(0, D, s))).toFixed(3); }
  }
}
/** The Rječina is shallow in the dry months: the water stands lower between its walls above the tidal part (compare_b.md 17, 30) */
export function lowWater(city) {
  const M = city.river.map(r => ({ r, x: r.ring.reduce((s, p) => s + p[0], 0) / r.ring.length, za: Math.min(...r.ring.map(p => p[1])), zb: Math.max(...r.ring.map(p => p[1])) })).filter(s => s.x > 400 && s.r.ring.length > 2).sort((p, q) => p.za - q.za), d = v => 0.65 * st(8, -50, v) || 0;
  let lo = 1e9; for (const { r, za, zb } of M) { const a = r.y0 - d(za), b = r.y1 - d(zb), y0 = Math.max(Math.min(lo, a), a - 2.2), y1 = Math.max(Math.min(y0, b), b - 2.2); r.y0 = +y0.toFixed(2); r.y1 = +y1.toFixed(2); lo = Math.min(lo, y1); } // never climbs downstream, as in env/water.js
}
/** Trg Julija Klovića: one flight over the whole width of the lane, long low steps with landings, instead of two narrow ones beside a ramp (compare_a.md 25) */
export function wideSteps(city) {
  const L = city.lines, find = (x, z, u, v) => L.findIndex(l => { const p = l.pts, q = p[p.length - 1]; return l.kind === 'steps' && Math.hypot(p[0][0] - x, p[0][2] - z) < 0.6 && Math.hypot(q[0] - u, q[2] - v) < 0.6; }), b = find(63.4, 25.6, 71.8, 4.4), a = find(58.9, 18.3, 71.1, -0.6); if (a < 0 || b < 0) return;
  L[b] = { ...L[b], pts: [[62.3, 9.6, 21.6], [66.1, 10.3, 12], [71.6, 11.8, -1.2]], w: 7.4, wide: 1 }; L.splice(a, 1);
}
/** The harbour track runs in the right-hand lane of Ulica Ivana Zajca, not along its kerb, and swings to the quay at the Riva junction (docs/review/compare_a.md 4) */
export function laneRails(city) {
  if (city.lines.some(l => l.inLane)) return; const Z = city.edges.filter(e => e.name === 'Ulica Ivana Zajca' && e.one && !e.layer);
  const raw = (x, z) => { let b = null, bd = 1e9; for (const e of Z) for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], c = e.pts[k], dx = c[0] - a[0], dz = c[2] - a[2], L = Math.hypot(dx, dz) || 1e-9, u = ((x - a[0]) * dx + (z - a[2]) * dz) / L; if (u < 0 || u > L) continue; const v = ((x - a[0]) * -dz + (z - a[2]) * dx) / L; if (Math.abs(v) < bd) { bd = Math.abs(v); b = [v, -dz / L, dx / L, e.w / 2, dx / L, dz / L]; } } return b && b[0] > b[3] - 1.6 && b[0] < b[3] + 4 ? [b[3] - 1.8 - b[0], b] : null; };
  for (const l of city.lines) if (l.kind === 'railway' && !l.layer && l.pts.some(p => raw(p[0], p[2]))) { l.inLane = 1;
    const Q = [l.pts[0]]; for (let k = 1; k < l.pts.length; k++) { const a = l.pts[k - 1], b = l.pts[k], n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 4); for (let i = 1; i <= n; i++) Q.push(a.map((v, j) => +(v + (b[j] - v) * i / n).toFixed(3))); }
    l.pts = Q.map((p, k) => { const a = Q[Math.max(0, k - 1)], b = Q[Math.min(Q.length - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, tx = (b[0] - a[0]) / L, tz = (b[2] - a[2]) / L; let sx = 0, sz = 0, w = 0; for (let i = -5; i <= 5; i++) { const g = 6 - Math.abs(i), r = raw(p[0] + tx * i * 2.6, p[2] + tz * i * 2.6); w += g; if (r) { sx += g * r[0] * r[1][1]; sz += g * r[0] * r[1][2]; } } const o = p.slice(); o[0] = +(p[0] + sx / w).toFixed(2); o[2] = +(p[2] + sz / w).toFixed(2); return o; }); }
}
/** Water height next to a bank point */
export function waterAt(city, x, z) {
  for (const r of city.river) { if (r.zb === undefined) { const zs = r.ring.map(p => p[1]); Object.defineProperties(r, { za: { value: Math.min(...zs) }, zb: { value: Math.max(...zs) } }); } if (!(z >= r.za - 0.01 && z <= r.zb + 0.01)) continue; let inside = false; const R = r.ring; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > z) !== (R[j][1] > z) && x < (R[j][0] - R[i][0]) * (z - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) inside = !inside; if (inside) { const t = r.zb > r.za ? (z - r.za) / (r.zb - r.za) : 0; return r.y0 + (r.y1 - r.y0) * t; } }
  return 0;
}
