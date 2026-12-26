// Road paint and road furniture that lies flat: lane lines, stop lines, zebras, arrows, bus boxes, parking bays, manholes, drains, patches, cracks.
import { at as mouth } from './hospital.js';
import { atUV } from './materials.js';
import { normalAt, needsSplit } from './surfaces.js';
import { rng, hash2 } from './soup.js';
import { streetAge } from './field.js';
import { BAYS, BAY } from './zones.js';
import { buildRepairs } from './repairs.js';
import { paintPlaces, yellowKerb } from './paint_places.js';
const MAJOR = { trunk: 1, primary: 1, secondary: 1, tertiary: 1, trunk_link: 1, primary_link: 1, secondary_link: 1, tertiary_link: 1 };
const WHITE = [0.93, 0.93, 0.9, 1], YELLOW = [0.95, 0.68, 0.08, 1], BLUE = [0.21, 0.40, 0.74, 1], // paid zones in town are marked blue
  LIFT = 0.026;

/** right lane for buses: Jadranski trg (compare_e/h G2) with letters, Trpimirova (G3) only the yellow line. CHECK: that it is the right lane is our reading of the note */
const BUSWAY = e => e.one && e.lanes === 3 && (e.way === 494786002 ? 2 : e.way === 124785086 && e.name === 'Trpimirova ulica' ? 1 : 0);

export function buildMarkings(ctx, S, decks) {
  const { city, ground: G, roads } = ctx, m = city.meta, E = city.edges, R = rng(5), at = decks.at, zebras = [], stopLines = [], stats = { zebra: 0, stop: 0, arrows: 0, bays: 0, bus: 0, manholes: 0, lines: 0 };
  const minor = e => e.cls === 'service' || e.cls === 'living_street';

  // ---- helpers along an edge
  const pos = (e, s) => { const c = e.cum; let k = 0, hi = c.length - 2; s = Math.min(Math.max(s, 0), c[c.length - 1]); while (k < hi) { const mid = (k + hi + 1) >> 1; if (c[mid] <= s) k = mid; else hi = mid - 1; } const a = e.pts[k], b = e.pts[k + 1], L = c[k + 1] - c[k] || 1e-6, t = (s - c[k]) / L, dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L; return { x: a[0] + (b[0] - a[0]) * t, z: a[2] + (b[2] - a[2]) * t, y: a[1] + (b[1] - a[1]) * t, dx, dz }; };
  const lat = (e, id, s, d) => { // point at lateral offset; smooth normal over +-1 m so lines do not kink
    const p = pos(e, s), a = pos(e, s - 1.2), b = pos(e, s + 1.2); let dx = b.x - a.x, dz = b.z - a.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; return { x: p.x - dz * d, z: p.z + dx * d, y: p.y, dx, dz };
  };
  // smoothed centre line (1 m samples, running on into the road that continues ours), so offset lines bend instead of kinking
  const curves = new Map(), partner = (id, end) => { const e = E[id], n = end ? e.b : e.a, d = decks.dirAt(e, end); let best = null, bc = 0.8; for (const o of at.get(n)) { if (o.id === id || (minor(E[o.id]) && !minor(e))) continue; const q = decks.dirAt(E[o.id], o.end), c = -(q[0] * d[0] + q[1] * d[1]) + E[o.id].w * 0.004; if (c > bc) { bc = c; best = o; } } return best; };
  const curve = id => {
    let c = curves.get(id); if (c) return c; const e = E[id], len = e.cum[e.cum.length - 1], n = Math.max(2, Math.round(len)), h = len / n, X = [], W = 5, pa = partner(id, 0), pb = partner(id, 1), out = (o, t) => { const g = E[o.id], l = g.cum[g.cum.length - 1]; return pos(g, o.end ? l - Math.min(t, l) : Math.min(t, l)); };
    const raw = s => { if (s < 0) { if (pa) return out(pa, -s); const p = pos(e, 0); return { x: p.x + p.dx * s, z: p.z + p.dz * s }; } if (s > len) { if (pb) return out(pb, s - len); const p = pos(e, len); return { x: p.x + p.dx * (s - len), z: p.z + p.dz * (s - len) }; } return pos(e, s); };
    for (let i = -3; i <= n + 3; i++) { let x = 0, z = 0, w = 0; for (let k = -W; k <= W; k++) { const q = raw(i * h + k * 0.9), g = Math.exp(-k * k / 9); x += q.x * g; z += q.z * g; w += g; } X.push([x / w, z / w]); }
    const N = X.map((_, i) => { const a = X[Math.max(0, i - 2)], b = X[Math.min(X.length - 1, i + 2)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; }); curves.set(id, c = { X, N, h, n }); return c;
  };
  const bend = (e, id, s, d) => { const c = curve(id), u = Math.min(Math.max(s / c.h, 0), c.n) + 3, i = Math.min(Math.floor(u), c.X.length - 2), t = u - i, a = c.X[i], b = c.X[i + 1], p = c.N[i], q = c.N[i + 1]; let dx = p[0] + (q[0] - p[0]) * t, dz = p[1] + (q[1] - p[1]) * t; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; return { x: a[0] + (b[0] - a[0]) * t - dz * d, z: a[1] + (b[1] - a[1]) * t + dx * d, dx, dz }; };
  const inMap = (x, z) => x > m.x0 + 1 && x < m.x1 - 1 && z > m.z0 + 1 && z < m.z1 - 1;
  /** quad strip on the road: pts = [[xL,zL,xR,zR,v],..] ; e != null and layer: height from the deck */
  const strip = (rows, region, col, e = null, sOf = null, top = null) => {
    const uv = atUV(region), n = rows.length, mid = rows[n >> 1], x = (mid[0] + mid[2]) / 2, z = (mid[1] + mid[3]) / 2; if (!inMap(x, z)) return; const thin = region === 'fill' && Math.hypot(rows[0][2] - rows[0][0], rows[0][3] - rows[0][1]) < 0.62, so = S.at(thin ? 'line' : 'decal', x, z); let A = -1, B = -1; const th = e?.tunnel ? decks.hit(x, z, 0, d => d.tunnel && d.maxOver > 3.6) : null, tube = !!th && !th.dk.segs[th.k].open; // tinted paint = lit by tunnel lamps, not in open cuts
    rows.forEach((r, i) => {
      const y = (px, pz) => (e && e.layer ? (e.flat ? G.heightAt(px, pz) : e.tunnel && !e.levels ? pos(e, sOf(i)).y : G.deckY(px, pz, pos(e, sOf(i)).y)) : top ? top(px, pz) : G.heightAt(px, pz)) + LIFT, nn = e && e.layer ? [0, 1, 0] : normalAt(G, x, z), v = uv[1] + (uv[3] - uv[1]) * r[4], c = tube ? [col[0] * 0.4, col[1] * 0.34, col[2] * 0.25, col[3]] : col;
      const hx = (r[2] - r[0]) / 2, hz = (r[3] - r[1]) / 2, a = so.vert(r[0], y(r[0], r[1]), r[1], nn[0], nn[1], nn[2], thin ? -hx : uv[0], thin ? -hz : v, ...c), b = so.vert(r[2], y(r[2], r[3]), r[3], nn[0], nn[1], nn[2], thin ? hx : uv[2], thin ? hz : v, ...c); if (A >= 0) so.quad(A, B, b, a); A = a; B = b;
    });
  };
  /** line along the edge from s0 to s1 at lateral d, width w */
  const along = (e, id, s0, s1, d, w, col = WHITE, region = 'fill') => {
    const n = Math.max(1, Math.ceil((s1 - s0) / 1.5)), rows = [], at2 = []; let last = null;
    for (let i = 0; i <= n; i++) { const s = s0 + (s1 - s0) * i / n, p = bend(e, id, s, d); if (last && (p.x - last.x) * p.dx + (p.z - last.z) * p.dz < 0.12) continue; last = p; rows.push([p.x + p.dz * w / 2, p.z - p.dx * w / 2, p.x - p.dz * w / 2, p.z + p.dx * w / 2, i / n]); at2.push(s); } // inner side of a tight bend: never step backwards
    if (rows.length > 1) strip(rows, region, col, e, i => at2[i]);
  };
  /** free rectangle: centre, direction (dx,dz) = "up" of the picture, half length, half width */
  const rect = (x, z, dx, dz, hl, hw, region, col = WHITE, e = null, s = 0, sgn = 1, top = null, fine = 1.6) => { const n = Math.max(1, Math.ceil(hl * 2 / fine)), rows = []; for (let i = 0; i <= n; i++) { const t = -hl + 2 * hl * i / n; rows.push([x + dx * t + dz * hw, z + dz * t - dx * hw, x + dx * t - dz * hw, z + dz * t + dx * hw, i / n]); } strip(rows, region, col, e, i => s + sgn * (-hl + 2 * hl * i / n), top); };

  // ---- conflicts: is this spot inside a crossing road (so no paint)?
  const C = 40, GR = roads.grid;
  const blocked = (e, id, x, z, dx, dz, own, edgeLine) => {
    const ci = Math.floor(x / C), cj = Math.floor(z / C), fx = x / C - ci, fz = z / C - cj;
    for (let i = ci - (fx < 0.25 ? 1 : 0); i <= ci + (fx > 0.75 ? 1 : 0); i++) for (let j = cj - (fz < 0.25 ? 1 : 0); j <= cj + (fz > 0.75 ? 1 : 0); j++) for (const [f, k] of GR.get(i * 4096 + j) ?? []) {
      if (f === id) continue; const o = E[f]; if (o.layer !== e.layer && !(o.bridge && e.bridge)) { if (o.layer && e.layer) continue; if (o.layer < 0 || e.layer < 0) continue; } if (o.cls === 'service' && !edgeLine) continue; if (o.cls === 'service' && o.w < 2.9) continue;
      const a = o.pts[k], b = o.pts[k + 1], ex = b[0] - a[0], ez = b[2] - a[2], L = Math.hypot(ex, ez) || 1e-6, raw = ((x - a[0]) * ex + (z - a[2]) * ez) / (L * L), t = Math.min(1, Math.max(0, raw)), d = Math.hypot(x - a[0] - ex * t, z - a[2] - ez * t), hw = o.w / 2;
      if (d > hw + 0.25) continue; const cos = Math.abs((ex * dx + ez * dz) / L); const share = o.a === e.a || o.a === e.b || o.b === e.a || o.b === e.b, end = (k === 0 && raw < 0) || (k === o.pts.length - 2 && raw > 1);
      if (cos < 0.9) { if (end && share && d > hw - 0.2) continue; return true; }          // crossing road
      if (share && end) continue;                                                            // our own continuation
      if (edgeLine ? d < hw - 0.05 : d + 0.15 < own) return true;                           // overlapping parallel carriageway owns this strip
    }
    return false;
  };

  // ---- zebras first (other lines stop at them)
  const REDS = [[291, -5, 14], [327.8, 13.1, 3], [-134.4, -405.1, 4], [-282.8, -579.4, 4], [960, 67, 4], [-309.5, -308, 3]]; // x, z, radius: zebras on red ground (H9, H20, E45; compare_n.md N5; Pomerio, compare_r.md d04)
  const zeb = new Map(); // edge id -> [[s, halfLen]]
  const noteZebra = (id, s, h) => { if (!zeb.has(id)) zeb.set(id, []); zeb.get(id).push([s, h]); };
  const seen = p => E[p.edge]?.way === 1376889854 && Math.hypot(p.x - 12.28, p.z + 188.46) < 1; // compare_r.md r08s: a zebra on the mapped crossing before the forecourt, though the map calls it unmarked
  const crossings = city.points.filter(p => p.kind === 'highway' && p.type === 'crossing' && p.edge != null && (seen(p) || p.crossing !== 'unmarked' && p['crossing:markings'] !== 'no'));
  for (const p of crossings) {
    const e = E[p.edge]; if (!seen(p) && e.cls === 'service' && e.w < 4 && !p['crossing:markings'] && p.crossing !== 'zebra' && p.crossing !== 'marked' && p.crossing !== 'traffic_signals') continue;
    const q = pos(e, p.s), big = MAJOR[e.cls], half = big ? 2 : 1.5, rx = -q.dz, rz = q.dx; if (!inMap(q.x, q.z)) continue;
    const reach = sgn => { let d = 0.5; const max = e.w / 2 + 1.6; while (d < max) { const x = q.x + rx * d * sgn, z = q.z + rz * d * sgn; if (!e.layer && G.surfaceAt(x, z) !== 'road') break; d += 0.1; } return d - 0.05; };
    const l = -reach(-1), r = reach(1), n = Math.max(2, Math.round((r - l - 0.3) / 1.0)), pitch = (r - l) / n; if (r - l < 2) continue;
    if (zebras.some(o => Math.hypot(o.x - q.x, o.z - q.z) < 3.2)) continue;
    if (REDS.some(o => Math.hypot(q.x - o[0], q.z - o[1]) < o[2])) rect(q.x + rx * (l + r) / 2, q.z + rz * (l + r) / 2, q.dx, q.dz, half + 0.25, (r - l) / 2, 'fill', [0.55, 0.13, 0.085, 1], e, p.s); // red ground under this one
    for (let i = 0; i < n; i++) { const d = l + (i + 0.5) * pitch, x = q.x + rx * d, z = q.z + rz * d; rect(x, z, q.dx, q.dz, half, 0.25, 'fill', WHITE, e, p.s); }
    zebras.push({ x: q.x, z: q.z, y: e.layer ? q.y : G.heightAt(q.x, q.z), edge: p.edge, s: p.s, width: r - l, half, dir: { x: q.dx, z: q.dz } }); stats.zebra++; noteZebra(p.edge, p.s, half + 0.6);
    for (const end of [0, 1]) if ((end ? e.len - p.s : p.s) < half + 1.5) for (const o of at.get(end ? e.b : e.a)) if (o.id !== p.edge) { const f = E[o.id], dd = decks.dirAt(f, o.end), c = Math.abs(dd[0] * q.dx + dd[1] * q.dz); if (c > 0.85) noteZebra(o.id, o.end ? f.len + (end ? e.len - p.s : p.s) : -(end ? e.len - p.s : p.s), half + 0.6); }
  }
  const inZebra = (id, s) => zeb.get(id)?.some(z => Math.abs(s - z[0]) < z[1]);

  // ---- lanes
  const layout = e => { const n = Math.max(1, e.lanes); if (e.one) return { n, c: -e.w / 2, F: n, B: 0, lw: e.w / n }; let F = e.lanesF, B = e.lanesB; if (!F && !B) { F = Math.ceil(n / 2); B = n - F; } else if (!F) F = Math.max(n - B, 1); else if (!B) B = Math.max(n - F, 1); if (n === 1) return { n: 1, c: 0, F: 1, B: 1, lw: e.w, single: true }; const lw = e.w / (F + B); return { n: F + B, c: -e.w / 2 + B * lw, F, B, lw }; };
  // At a junction of three or more real streets the straightest, widest pair runs through; paint of the others ends where it enters that pair, and paint of the pair ends where a real side street opens.
  const through = new Map(), mains = n => { let r = through.get(n); if (r) return r; const L = at.get(n).filter(o => !minor(E[o.id])); r = { L, pair: null }; if (L.length > 2) { let bs = -9; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = decks.dirAt(E[L[i].id], L[i].end), b = decks.dirAt(E[L[j].id], L[j].end), c = -(a[0] * b[0] + a[1] * b[1]), k = c * 3 + (MAJOR[E[L[i].id].cls] ? 0.4 : 0) + (MAJOR[E[L[j].id].cls] ? 0.4 : 0) + Math.min(E[L[i].id].w, E[L[j].id].w) * 0.04; if (c > 0.6 && k > bs) { bs = k; r.pair = [L[i].id, L[j].id]; } } } through.set(n, r); return r; };
  const dist = (o, x, z) => { let d = 1e9; for (let k = 0; k < o.pts.length - 1; k++) { const a = o.pts[k], b = o.pts[k + 1], ex = b[0] - a[0], ez = b[2] - a[2], t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[2]) * ez) / (ex * ex + ez * ez || 1e-9))); d = Math.min(d, Math.hypot(x - a[0] - ex * t, z - a[2] - ez * t)); } return d; };
  const inJunction = (e, id, s, len, x, z) => {
    for (const [n, far] of [[e.a, s], [e.b, len - s]]) {
      if (far > 45) continue; const M = mains(n); if (!M.pair) continue; const main = M.pair.includes(id);
      for (const o of M.L) { if (o.id === id) continue; const g = E[o.id], mate = M.pair.includes(o.id); if (main && (mate || g.cls.endsWith('_link') || g.w < 5)) continue; if (dist(g, x, z) < g.w / 2 + (main ? -0.6 : 0.2)) return true; }
    }
    return false;
  };
  const isJunction = n => { const L = at.get(n).filter(o => !minor(E[o.id])); return L.length > 2; };
  // ---- stop lines
  const placed = new Set();
  const stopAt = (id, s, fwd, kind) => { // s = where traffic must stop
    const e = E[id]; if (!fwd && e.one) return; const L = layout(e), d0 = L.single ? (fwd ? 0 : -e.w / 2) : fwd ? L.c : -e.w / 2, d1 = L.single ? (fwd ? e.w / 2 : 0) : fwd ? e.w / 2 : L.c, key = `${id}|${fwd}`; if (placed.has(key)) return;
    for (const z of zeb.get(id) ?? []) if (Math.abs(z[0] - s) < 6.5) s = fwd ? Math.min(s, z[0] - z[1] - 0.6) : Math.max(s, z[0] + z[1] + 0.6);
    if (s < 0.6 || s > e.len - 0.6) return; placed.add(key); const q = pos(e, s), g = fwd ? 1 : -1; if (!inMap(q.x, q.z)) return;
    const a = d0 + 0.12, b = d1 - 0.12; if (b - a < 1) return;
    const c0 = lat(e, id, s, (a + b) / 2); stopLines.push({ edge: id, s, fwd, kind, x: c0.x, z: c0.z, dir: { x: q.dx * g, z: q.dz * g }, half: (b - a) / 2 });
  };
  const drawStop = ({ edge: id, s, fwd, kind }) => {
    const e = E[id], L = layout(e), g = fwd ? 1 : -1, d0 = L.single ? (fwd ? 0 : -e.w / 2) : fwd ? L.c : -e.w / 2, d1 = L.single ? (fwd ? e.w / 2 : 0) : fwd ? e.w / 2 : L.c, a = d0 + 0.12, b = d1 - 0.12;
    if (kind === 'give_way') { const n = Math.round((b - a) / 0.75); for (let i = 0; i < n; i++) { const p = lat(e, id, s, a + (i + 0.5) * (b - a) / n); rect(p.x, p.z, -p.dz, p.dx, 0.25, 0.2, 'fill', WHITE, e, s, 0); } }
    else { const p = lat(e, id, s, (a + b) / 2); rect(p.x, p.z, -p.dz, p.dx, (b - a) / 2, 0.25, 'fill', WHITE, e, s, 0); }
    if (kind === 'stop' && (fwd ? s : e.len - s) > 7) { const w = Math.min(1.3, (b - a) / 2 - 0.3), p = lat(e, id, s - g * 2.6, (a + b) / 2); rect(p.x, p.z, p.dx * g, p.dz * g, 1.05, w, 'STOP', WHITE, e, s - g * 2.6, g); }
    stats.stop++;
  };
  const trim = (id, end) => { const e = E[id], L = layout(e), max = Math.min(26, e.len - 1); for (let t = 0.5; t < max; t += 0.4) { const s = end ? e.len - t : t; let bad = false; for (const d of e.one ? [-e.w / 2 + 0.6, 0, e.w / 2 - 0.6] : [end ? L.c + 0.6 : -e.w / 2 + 0.6, end ? e.w / 2 - 0.6 : L.c - 0.6]) { const q = lat(e, id, s, d); if (blocked(e, id, q.x, q.z, q.dx, q.dz, Math.abs(d), false)) { bad = true; break; } } if (!bad) return t; } return null; };
  for (const p of city.points) {
    if (p.kind !== 'highway' || p.edge == null || !['traffic_signals', 'stop', 'give_way'].includes(p.type)) continue; const e = E[p.edge], dirs = (p['traffic_signals:direction'] ?? p.direction ?? '').split(';'), node = p.s < 0.6 ? e.a : p.s > e.len - 0.6 ? e.b : null;
    if (node != null && at.get(node).filter(o => !minor(E[o.id])).length > 2) { for (const o of at.get(node)) { const f = E[o.id]; if (minor(f) && p.type === 'traffic_signals') continue; if (f.one && !o.end) continue; const t = trim(o.id, o.end); if (t != null) stopAt(o.id, o.end ? f.len - t - 0.8 : t + 0.8, !!o.end, p.type); } continue; }
    let f = dirs.includes('forward'), b = dirs.includes('backward'); if (!f && !b) { if (e.one) f = true; else if (p.type === 'traffic_signals') f = b = true; else if (p.s > e.len / 2) f = true; else b = true; }
    if (node != null) { for (const o of at.get(node)) { const g = E[o.id]; if (minor(g) && !minor(e)) continue; const same = o.id === p.edge || decks.dirAt(g, o.end).reduce((a, v, i) => a + v * decks.dirAt(e, node === e.b ? 1 : 0)[i], 0) < 0; if (!same) continue; if (o.end && (f || g.one)) stopAt(o.id, g.len - 1, true, p.type); else if (!o.end && b && !g.one) stopAt(o.id, 1, false, p.type); } continue; }
    if (f) stopAt(p.edge, p.s, true, p.type); if (b) stopAt(p.edge, p.s, false, p.type);
  }

  // two lines for the same stream within 20 m (split junction nodes): keep the one drivers meet first
  for (let i = stopLines.length - 1; i >= 0; i--) { const p = stopLines[i]; if (stopLines.some(q => { if (q === p) return false; const c = q.dir.x * p.dir.x + q.dir.z * p.dir.z, dx = p.x - q.x, dz = p.z - q.z, al = dx * q.dir.x + dz * q.dir.z; return c > 0.85 && al > 0.5 && al < 20 && Math.abs(dx * -q.dir.z + dz * q.dir.x) < 4.5; })) stopLines.splice(i, 1); }
  stopLines.forEach(drawStop);

  // ---- m26 Riva (compare_m.md): reddish strip and yellow zigzag in the bus lane, between the stop and the zebra. The lane comes from the map; lengths, widths and the tone are our own choice
  E.forEach((e, id) => { if (e.way !== 465021289) return; const lw = e.w / (e.lanes || 4), d = e.w / 2 - lw / 2, s1 = Math.min(e.len - 12.5, 80), s0 = s1 - 19; for (let s = s0; s < s1 - 0.1; s += 4.75) along(e, id, s, Math.min(s1, s + 4.75), d, lw - 0.75, [0.27, 0.165, 0.14, 0.62]); const z = []; for (let s = s0, i = 0; s <= s1 + 0.01; s += 1.9, i++) z.push(lat(e, id, s, e.w / 2 - (i % 2 ? 1.0 : 0.4))); for (let i = 1; i < z.length; i++) { const p = z[i - 1], q = z[i], L = Math.hypot(q.x - p.x, q.z - p.z); rect((p.x + q.x) / 2, (p.z + q.z) / 2, (q.x - p.x) / L, (q.z - p.z) / L, L / 2 + 0.05, 0.065, 'fill', YELLOW); } });

  // ---- lane, centre and edge lines. Past the stop line or the zebra at a junction only the edge lines go on.
  const limits = (e, id, len) => { let lo = 0, hi = len; const jn = [isJunction(e.a), isJunction(e.b)]; for (const q of stopLines) if (q.edge === id) { if (q.fwd && len - q.s < 26) hi = Math.min(hi, q.s); if (!q.fwd && q.s < 26) lo = Math.max(lo, q.s); } for (const z of zeb.get(id) ?? []) { if (jn[1] && len - z[0] < 18) hi = Math.min(hi, z[0] - z[1]); else if (jn[0] && z[0] < 18) lo = Math.max(lo, z[0] + z[1]); } return [lo, hi]; };
  const BARE = new Set(['Bošket', 'Put Vinka Valkovića - Poleta', 'Šetalište Vladimira Nazora', 'Trinajstićeva', 'Vidikovac', 'Brajšina']); // lanes on the hill: no centre line (compare_d.md D26, D27, D34, D36, D38; compare_m.md m23)
const SOLID = new Set(['Krešimirova ulica', 'Ulica Nikole Tesle', 'Pomerio', 'Ulica žrtava fašizma', 'Laginjina ulica']), ONE_LINE = e => (e.name === 'Ulica Franje Račkoga' && e.pts.some(p => p[2] < -400)) || SOLID.has(e.name); // one unbroken line (compare_c.md P30, P31, P40; compare_d.md D20)
  E.forEach((e, id) => {
    if (minor(e) || (/^(Vidikovac|Školjić|Kumičićeva ulica|Švalbina ulica)$/.test(e.name ?? '') && !MAJOR[e.cls]) || e.surface === 'gravel' || e.surface === 'dirt' || e.surface === 'sett' || e.surface === 'paving_stones') return;
    const maj = MAJOR[e.cls], L = layout(e), len = e.cum[e.cum.length - 1]; if (len < 1.5) return; const jA = isJunction(e.a), jB = isJunction(e.b), fast = e.speed >= 70, on = fast ? 5 : 3, per = fast ? 10 : 6, lw = 0.13;
    const [lo, hi] = limits(e, id, len), bus = e.name === 'Riva' && e.one && L.n > 2 && !/right/.test(e.turn ?? '') || BUSWAY(e) === 2, tram = e.name === 'Ulica Ivana Zajca' && e.one && L.n === 3 || BUSWAY(e) === 1, emit = (d, style, w, col = WHITE, only = null) => { // style: dash | solid | centre ; pieces are tested one by one so paint stops cleanly at junctions
      const pieces = []; const push = (a, b) => { const l = pieces[pieces.length - 1]; if (l && a - l[1] < 0.02) l[1] = b; else pieces.push([a, b]); };
      const N = Math.max(1, Math.round(len / per)), P = len / N, solidZone = style === 'solid' ? 1e9 : 20, step = 0.75;
      for (let s = 0; s < len - 0.05; s += step) { const s1 = Math.min(len, s + step), c = (s + s1) / 2, nearJ = (jB && len - c < solidZone && (e.one || d >= L.c - 0.1 || style === 'centre')) || (jA && !e.one && c < solidZone && d <= L.c + 0.1); const ph = ((c + P / 4) % P) / P; if (style !== 'solid' && !nearJ && ph > on / per) continue; if (inZebra(id, c)) continue; const q = bend(e, id, c, d); if (only && !only(q)) continue; if (q.x > 410 && q.z < -226 && e.name === 'Vodovodna ulica') continue; /* P46 and compare_o.md n29 to n34: the old street in the valley has no painted middle line */ const rim = style === 'solid' && Math.abs(d) > e.w / 2 - 0.4; if (!inMap(q.x, q.z)) continue; if (!rim && (c < lo || c > hi)) continue; if (!rim && inJunction(e, id, c, len, q.x, q.z)) continue; if (blocked(e, id, q.x, q.z, q.dx, q.dz, Math.abs(d), style === 'solid' && Math.abs(d) > e.w / 2 - 0.4)) continue; push(s, s1); }
      if (style === 'solid') for (let i = pieces.length - 1; i > 0; i--) if (pieces[i][0] - pieces[i - 1][1] < 2.3 && !inZebra(id, (pieces[i][0] + pieces[i - 1][1]) / 2)) { pieces[i - 1][1] = pieces[i][1]; pieces.splice(i, 1); } // close pinholes
      for (const [a, b] of pieces) if (style !== 'solid' || b - a > Math.min(3.5, len * 0.6)) if (b - a > 1.1) { along(e, id, a, b, d, w, col); stats.lines++; }
    };
    if (L.n > 1 && e.way !== 144817051 /* q09: one lane beside parking bays */) for (let k = 1; k < L.n; k++) { const d = -e.w / 2 + k * L.lw; if (!e.one && k === L.B) { if (e.way === 1303749089 && !e.layer /* drawn below, with the fork */ || BARE.has(e.name) || (e.name === 'Brajdica' && !e.layer) || !(maj || e.cls === 'unclassified' || (e.cls === 'residential' && e.w >= 5.8 && len > 25))) continue; if (ONE_LINE(e) || e.way === 352143520 /* l17 */ || e.way === 48420627 /* q04 */) emit(d, 'solid', lw); else if (e.way === 147608540) { emit(d - 0.13, 'solid', lw); emit(d + 0.13, 'dash', lw); } /* compare_r.md d04 */ else if (maj && (L.n >= 4 || e.name === 'Krešimirova ulica' || e.name === 'Fiumara')) { emit(d - 0.13, 'solid', lw); emit(d + 0.13, 'solid', lw); } else emit(d, 'centre', lw); } else if (e.way === 494786007) { emit(d, 'dash', lw, WHITE, q => q.x >= -231); emit(d, 'solid', lw, WHITE, q => q.x < -231); } /* compare_s.md s06 Adamićeva: unbroken before the stop line */ else if (e.way === 351179744 && k === 2) emit(d, 'solid', lw); /* compare_r.md r01s Riva */ else if (e.way === 500255677 && k === 1 || e.way === 494786011 && k === 2) emit(d, 'dash', lw, WHITE, q => q.x > -426 || q.x < -471); /* r04b Pomerio: one lane each way beside the wedge */ else emit(d, 'dash', (bus || tram) && k === L.n - 1 ? 0.18 : lw, (bus || tram) && k === L.n - 1 ? YELLOW : WHITE); } // tram: the lane with the harbour rails belongs to buses (compare_d.md D9)
    if (bus) for (let n = Math.max(1, Math.round(len / 45)), i = 0; i < n; i++) { const s = len * (i + 0.5) / n, d = e.w / 2 - L.lw / 2, p = lat(e, id, s, d); if (len > 12 && !inZebra(id, s) && inMap(p.x, p.z) && !blocked(e, id, p.x, p.z, p.dx, p.dz, Math.abs(d), false)) rect(p.x, p.z, p.dx, p.dz, 1.7, 1.15, 'BUS', YELLOW, e, s, 1); } // the sea-side lane belongs to buses
    if (maj && e.w > 6.4 && !e.cls.startsWith('tertiary') && e.way !== 99477634 /* the ramps have only the middle line (compare_t.md) */) for (const g of [-1, 1]) if (!yellowKerb(e, g)) emit(g * (e.w / 2 - 0.22), 'solid', 0.13, WHITE, e.way === 1303749089 ? q => q.x < -683 : null);
    if (e.name === 'Trinajstićeva') for (const g of [-1, 1]) emit(g * (e.w / 2 - 0.2), 'solid', 0.12, YELLOW, q => q.x > 17 && q.x < 38 && q.z > -319 && q.z < -287 && -q.dz * g < 0); // m43: yellow edge line at the pavement
    if (e.name === 'Šetalište Ivana Gorana Kovačića') for (const g of [-1, 1]) emit(g * (e.w / 2 - 0.22), 'solid', 0.13, YELLOW, q => q.x > 1262 && q.x < 1307.6 && q.z > 262 && q.z < 285 && q.dx * g > 0); // E46 yellow edge line on the sea side, as long as the parapet (lines.js)
  });


  // ---- turn arrows
  const GL = { left: 'L', right: 'R', through: 'T', slight_left: 'LT', slight_right: 'TR', sharp_left: 'L', sharp_right: 'R', 'left;through': 'LT', 'through;left': 'LT', 'through;right': 'TR', 'left;right': 'LR', 'left;through;right': 'LTR', merge_to_left: 'L', merge_to_right: 'R', reverse: 'L' };
  E.forEach((e, id) => {
    if (!e.turn || e.len < 9) return; const arr = e.turn.split('|'), L = layout(e), lw = (e.w / 2 - L.c) / arr.length, st = stopLines.find(q => q.edge === id && q.fwd), t = trim(id, 1), end = st ? st.s : e.len - (t ?? 4);
    for (const back of [6.5, 31]) { let s = end - back; if (back > 10 && s < 8) continue; s = Math.max(3.2, s); if (inZebra(id, s) || inZebra(id, s + 2.4) || inZebra(id, s - 2.4)) { const s1 = s; s -= 5.5; if (s < 2.7 && back < 10) { s = s1; while (s < end - 2.6 && (inZebra(id, s) || inZebra(id, s - 2.6))) s += 0.25; if (s >= end - 2.6 || inZebra(id, s + 2.6)) continue; } } if (s < 2.7) continue; arr.forEach((k, i) => { const g = GL[k.trim()]; if (!g || BUSWAY(e) === 2 && i === arr.length - 1) return; const d = L.c + (i + 0.5) * lw, p = lat(e, id, s, d); if (!inMap(p.x, p.z) || blocked(e, id, p.x, p.z, p.dx, p.dz, Math.abs(d), false)) return; rect(p.x, p.z, p.dx, p.dz, 2.5, 1.0, g, WHITE, e, s, 1); stats.arrows++; }); }
  });

  // ---- Krešimirova by the railway halls: arrows on all four lanes (compare_i.md u02). OpenStreetMap has no turn tags there: straight on and every 40 m are our own choice
  E.forEach((e, id) => {
    if (![1303749089, 171774007, 96751047].includes(e.way) || e.len < 40) return; const L = layout(e);
    for (let s = 24; s < e.len - 16; s += 40) for (const g of e.one ? [1] : [1, -1]) { const d = e.one ? 0 : L.c + g * L.lw / 2, p = lat(e, id, s, d); if (p.x > -545 || p.x < -690 || !inMap(p.x, p.z) || inZebra(id, s) || inZebra(id, s + 2.6) || inZebra(id, s - 2.6) || blocked(e, id, p.x, p.z, p.dx, p.dz, Math.abs(d), false)) continue; rect(p.x, p.z, p.dx * g, p.dz * g, 2.5, 1.0, 'T', WHITE, e, s, 1); stats.arrows++; }
  });

  // ---- single arrows that OpenStreetMap does not know (words from Street View, Jul to Sep 2026). d: metres from the axis, g: 1 with the way, -1 against it. Lanes from the map, places along them our own choice
  const arrow = (way, s, g, k, glyph) => { const id = E.findIndex(e => e.way === way); if (id < 0) return; const e = E[id], L = layout(e), p = lat(e, id, s, L.c + g * (k + 0.5) * L.lw); if (!inMap(p.x, p.z) || inZebra(id, s) || inZebra(id, s + 2.6) || inZebra(id, s - 2.6)) return; rect(p.x, p.z, p.dx * g, p.dz * g, 2.5, 1.0, glyph, WHITE, e, s, g); stats.arrows++; }; // k: lane counted from the middle line
  arrow(494786007, 59.7, 1, 1, 'TR'); // compare_s.md s06 Adamićeva, right lane, before the stop line
  for (const g of [1, -1]) for (const k of [0, 1]) arrow(150393211, 36, g, k, 'T'); // compare_s.md s16 Krešimirova at (-749,-287), all four lanes
  arrow(99430128, 3.6, -1, 0, 'LT'); // compare_r.md r09s Titov trg, the lane to the east

  // ---- painted wedges: two outlines and slanted bars between them. M: middle line [x, z, width]
  const wedge = (M, col = WHITE, every = 1.9, bar = 0.4) => {
    const cum = [0]; for (let k = 1; k < M.length; k++) cum.push(cum[k - 1] + Math.hypot(M[k][0] - M[k - 1][0], M[k][1] - M[k - 1][1])); const len = cum[cum.length - 1];
    const at2 = (s, g) => { s = Math.min(len, Math.max(0, s)); let k = 1; while (k < M.length - 1 && cum[k] < s) k++; const a = M[k - 1], b = M[k], L = cum[k] - cum[k - 1], t = (s - cum[k - 1]) / L, dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, w = (a[2] + (b[2] - a[2]) * t) / 2 * g; return [a[0] + dx * L * t - dz * w, a[1] + dz * L * t + dx * w]; };
    const seg = (p, q, w) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L > 0.12) rect((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (q[0] - p[0]) / L, (q[1] - p[1]) / L, L / 2, w / 2, 'fill', col); };
    for (const g of [-1, 1]) { const n = Math.ceil(len / 1.5); for (let i = 0; i < n; i++) seg(at2(len * i / n, g), at2(len * (i + 1) / n + 0.02, g), 0.14); }
    for (let s = 0.6; s < len - 0.2; s += every) { const a = at2(s, -1), c = at2(s, 1), W = Math.hypot(a[0] - c[0], a[1] - c[1]); if (W < 0.55) continue; const b = at2(s + Math.min(0.8, W * 0.7), 1), L = Math.hypot(b[0] - a[0], b[1] - a[1]), e = Math.min(0.12, L / 5) / L, m = (p, q) => [p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e]; seg(m(a, b), m(b, a), Math.min(bar, W * 0.28)); } /* a narrow tip has only its two lines */ stats.wedges = (stats.wedges ?? 0) + 1;
  };
  { // compare_r.md r04b Pomerio: hatched wedge between the two directions, over the joint of two streets of the map
    const i1 = E.findIndex(e => e.way === 500255677 && Math.hypot(e.pts[e.pts.length - 1][0] + 449, e.pts[e.pts.length - 1][2] + 297) < 3), i2 = E.findIndex(e => e.way === 494786011 && Math.hypot(e.pts[0][0] + 449, e.pts[0][2] + 297) < 3);
    if (i1 >= 0 && i2 >= 0) { const M = [], a = E[i1], b = E[i2], lw = a.w / 3, T = 23, P = (e, id, s, d, w) => { const p = lat(e, id, s, d); M.push([p.x, p.z, w]); }; for (const u of [0, 0.25, 0.5, 0.75, 0.97]) P(a, i1, a.len - T + T * u, lw / 2 * (1 - u), 0.12 + (lw - 0.12) * u); for (const u of [0.03, 0.25, 0.5, 0.75, 1]) P(b, i2, T * u, -lw / 2 * u, lw - (lw - 0.12) * u); wedge(M); }
  }
  wedge([[509.1, 11.7, 0.12], [511.2, 12.7, 0.8], [513.3, 13.6, 1.6], [514, 13.9, 1.6]], WHITE, 1, 0.34); // Titov trg, before the nose of the traffic island (compare_r.md r09s): the ground that neither of the two carriageways of the map covers
  wedge([[278.7, 222.5, 1.1], [275.7, 230, 0.7], [273.85, 235, 0.42], [272.4, 239, 0.12]]); // Ribarska, before the island (zones.js; compare_k.md k12): between the two axes of the map; widths our own choice

  // ---- Krešimirova, both forks before the underpass (report 6 of a player: the ramp was not to be recognised). Lanes from the map; widths and lengths of the paint are our own choice.
  // q: metres east of the east portal along the ramp, a: metres to its sea side
  if (E.some(e => e.way === 1219513451 && e.levels)) {
    const W = (q, a) => [-527.3 + 0.796 * q - 0.605 * a, -140.6 + 0.605 * q + 0.796 * a];
    const line = (P, on = 0, off = 0, w = 0.13) => { let run = 0; for (let k = 1; k < P.length; k++) { const p = W(...P[k - 1]), r = W(...P[k]), L = Math.hypot(r[0] - p[0], r[1] - p[1]), dx = (r[0] - p[0]) / L, dz = (r[1] - p[1]) / L, st = on ? 0.25 : L / Math.ceil(L / 3); for (let s = 0; s < L - 0.01; s += st) { const l = Math.min(st, L - s), m = s + l / 2, x = p[0] + dx * m, z = p[1] + dz * m; if (on && (run + m) % (on + off) > on || G.surfaceAt(x, z) !== 'road') continue; rect(x, z, dx, dz, l / 2 + 0.01, w / 2, 'fill'); } run += L; } stats.lines++; };
    const arrow = (g, q, a, dq, da) => { const [x, z] = W(q, a), o = W(q + dq, a + da), L = Math.hypot(o[0] - x, o[1] - z); rect(x, z, (o[0] - x) / L, (o[1] - z) / L, 2.5, 1.0, g); stats.arrows++; };
    const solid = (o, q0, q1) => { const P = []; for (let q = q0; q > q1; q -= 6) P.push([q, o]); P.push([q1, o]); line(P); };
    // east, towards the ramp (compare_t.md): two lanes with a straight arrow each, the line between them becomes one broad solid line up to the head of the wall
    line([[89.6, -4.12], [75, -3.75], [60, -3.65]], 0, 0, 0.25);
    for (const [q, a, dq, da] of [[131, -6.85, -0.974, 0.224], [130.2, -10.35, -0.974, 0.224], [102, -3.1, -28.7, 1.7], [102, -6.7, -28.7, 1.7], [73, -1.2, -1, 0.02], [73, -6.6, -1, 0]]) arrow('T', q, a, dq, da);
    // the flower island: a filled triangle at each end; the western one runs into the middle line of the ramp
    const fill = (M, d = 0.4) => { for (let k = 1; k < M.length; k++) { const [q0, a0, w0] = M[k - 1], [q1, a1, w1] = M[k], n = Math.ceil(Math.abs(q1 - q0) / d); for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, [x, z] = W(q0 + (q1 - q0) * u, a0 + (a1 - a0) * u); rect(x, z, 0.796, 0.605, Math.abs(q1 - q0) / n / 2 + 0.01, (w0 + (w1 - w0) * u) / 2, 'fill'); } } };
    fill([[68.6, 0.66, 0.13], [81.4, 0.5, 1.7]]); fill([[110.8, -1.95, 0.1], [105.8, -0.75, 1.9]]);
    // east, coming up: two thin lines in a V at the other head, then the outer lane joins from the right
    line([[46.2, 4.72], [66, 4.7]]); line([[46.2, 5.35], [66, 4.76]]); line([[66, 4.73], [72, 4.7]]); line([[73, 4.75], [76, 5.1], [81, 6.3], [86, 8.4], [89.2, 9.9]], 3, 3);
    // the outer lanes have a solid line on both edges, none over the track
    solid(-8.35, 51, 2); /* before it the kerb line is yellow and broken: paint_places.js */ solid(-4.3, 58, 2); solid(-7.75, -34, -122); solid(-4.3, -34, -104); solid(7.6, 44, 2); solid(4.98, 44, 2); solid(7.6, -34, -90); solid(4.98, -34, -90);
    // painted signs (compare_t.md t1, t5): 3.5 t in the lane of the ramp before the arrow; triangle and VLAK in the outer lane before the track. Which lane and which order: from the words; the metres are our own choice
    const sign = (g, q, a, dq, hl, hw) => { const [x, z] = W(q, a); if (G.surfaceAt(x, z) === 'road') rect(x, z, 0.796 * dq, 0.605 * dq, hl, hw, g, WHITE); };
    sign('T35', 85, -2.2, -1, 1.75, 0.7); sign('DANGER', -62, 6.3, 1, 1.75, 0.7); sign('VLAK', -44, 6.3, 1, 1.7, 1.15);
    // west, towards the ramp: one solid middle line, two lanes from q -172 on (there our road gets wide enough), a V at the head of the wall
    line([[-198, 2.45], [-189, 2.0], [-173.9, 1.3], [-161.4, 1.1], [-145.7, 0.8], [-133.8, 0.6], [-114.1, 0.5]]); line([[-172, 3.9], [-160, 4.05], [-150, 4.0]], 3, 3); line([[-150, 4.0], [-130, 4.2]]);
    line([[-130, 4.17], [-114, 4.5], [-91.6, 4.5]]); line([[-130, 4.23], [-91.6, 5.4]]);
    // west, coming up: the V at the other head, then a broken line
    line([[-106.6, -3.7], [-116, -3.65], [-141, -2.97]]); line([[-106.6, -4.6], [-141, -3.03]]); line([[-142, -2.9], [-150, -2.75], [-160, -2.45], [-170, -1.85], [-178, -1.3]], 3, 3);
  }
  { // ---- mouth of the hospital road at Cambierieva (hospital.js; compare_t.md t6): zebra over the whole mouth, arrow straight and right in the entry
    const o = mouth(4.9, 0), f = mouth(5.9, 0), dx = f[0] - o[0], dz = f[1] - o[1]; if (G.surfaceAt(...mouth(10, 5)) === 'road') { for (let d = -1.05; d < 6.4; d += 1) { const [x, z] = mouth(4.9, d); if (G.surfaceAt(x, z) === 'road') rect(x, z, dx, dz, 1.2, 0.25, 'fill'); } stats.zebra++; const [x, z] = mouth(11.5, 0.2); rect(x, z, dx, dz, 2.5, 1.0, 'TR'); stats.arrows++; }
  }
  // ---- yellow bus stop boxes
  for (const p of city.points) {
    if (p.type !== 'bus_stop' || p.edge == null) continue; const e = E[p.edge]; if (minor(e) || e.layer || e.len < 16) continue; const near = roads.nearest(p.x, p.z, null, 14, q => q === e); if (!near) continue;
    const g = e.one ? (near.d < 0 && e.lanes > 1 && Math.abs(near.d) > e.w / 2 ? -1 : 1) : near.d >= 0 ? 1 : -1, half = Math.min(9, e.len / 2 - 2), s = Math.min(Math.max(p.s, half + 1), e.len - half - 1), o = e.w / 2 - 0.12, w = Math.min(2.7, e.w / 2 - 0.4);
    let bad = false; for (const q of [-1, 0, 1]) { const c = lat(e, p.edge, s + q * half, g * (o - w / 2)); if (blocked(e, p.edge, c.x, c.z, c.dx, c.dz, 0.5, false) || inZebra(p.edge, s + q * half) || !inMap(c.x, c.z)) bad = true; } if (bad) continue;
    along(e, p.edge, s - half, s + half, g * o, 0.14, YELLOW); along(e, p.edge, s - half, s + half, g * (o - w), 0.14, YELLOW);
    for (const q of [-1, 1]) { const c = lat(e, p.edge, s + q * half, g * (o - w / 2)); rect(c.x, c.z, -c.dz, c.dx, w / 2, 0.07, 'fill', YELLOW); }
    for (const q of [-0.5, 0.5]) { const c = lat(e, p.edge, s + q * half, g * (o - w / 2)), f = e.one ? 1 : g; rect(c.x, c.z, c.dx * f, c.dz * f, 1.3, w * 0.42, 'BUS', YELLOW); } stats.bus++;
  }

  // ---- Žabica bus station: two numbered bays along each platform
  let bay = 0; for (const ids of [[810], [819, 1308], [809, 1309], [808, 1306]]) {
    const at3 = E[ids[0]]; if (!at3 || at3.cls !== 'service' || Math.hypot(at3.pts[0][0] + 437, at3.pts[0][2] + 50) > 45) continue; // edge numbers are only valid for this map
    const L = ids.map(i => E[i].pts).flat().sort((a, b) => b[2] - a[2]), A = L[0], B = L[L.length - 1], len = Math.hypot(B[0] - A[0], B[2] - A[2]), dx = (B[0] - A[0]) / len, dz = (B[2] - A[2]) / len, rx = -dz, rz = dx, sidew = (x, z) => G.surfaceAt(x, z) === 'sidewalk' || G.surfaceAt(x, z) === 'paved';
    let t0 = -1, t1 = -1; for (let t = 0; t < len; t += 0.5) { let hit = 0; for (let o = 1; o < 5; o += 0.25) if (sidew(A[0] + dx * t + rx * o, A[2] + dz * t + rz * o)) { hit = 1; break; } if (hit) { if (t0 < 0) t0 = t; t1 = t; } } t0 += 2.5; t1 -= 3; const bl = Math.min(15, (t1 - t0 - 1.2) / 2); if (bl < 8) continue;
    for (const k of [0, 1]) {
      const c = t0 + bl / 2 + k * (bl + 1.2), edge = t => { let o = 0.5; while (o < 5.5 && !sidew(A[0] + dx * t + rx * o, A[2] + dz * t + rz * o)) o += 0.05; return o; }, o1 = Math.min(edge(c - bl / 2 + 0.5), edge(c), edge(c + bl / 2 - 0.5)) - 0.2, w = 2.8, P = (t, o) => [A[0] + dx * t + rx * o, A[2] + dz * t + rz * o]; bay++;
      for (const o of [o1, o1 - w]) { const p = P(c, o); rect(p[0], p[1], dx, dz, bl / 2, 0.07, 'fill', YELLOW); } for (const t of [c - bl / 2, c + bl / 2]) { const p = P(t, o1 - w / 2); rect(p[0], p[1], rx, rz, w / 2, 0.07, 'fill', YELLOW); }
      const p = P(c - bl / 2 + 2.4, o1 - w / 2), q = P(c + bl / 2 - 3, o1 - w / 2); rect(p[0], p[1], dx, dz, 1.5, 0.75, `D${bay}`, YELLOW); rect(q[0], q[1], dx, dz, 1.3, 1.1, 'BUS', YELLOW);
    }
  } stats.busBays = bay;

  // ---- parking bays: comb along every side that touches a driving lane
  const tilted = (x, z) => Math.hypot(G.heightAt(x + 2, z) - G.heightAt(x - 2, z), G.heightAt(x, z + 2) - G.heightAt(x, z - 2)) / 4 > 0.12; // nobody parks on that
  const bayGrid = new Set(), bk = (x, z) => `${Math.round(x / 1.6)},${Math.round(z / 1.6)}`;
  // the two outside stairs at Exportdrvo (landmarks/city.js) stand on the car park: no bay line runs under them, 0.3 m of air around
  const STAIRS = [[[276.13, 404.09], [271.59, 402], [272.24, 400.6], [276.78, 402.68]], [[248.44, 392.36], [245.94, 396.69], [244.6, 395.91], [247.09, 391.58]]].map(B => ({ B, x: B.reduce((s, p) => s + p[0], 0) / 4, z: B.reduce((s, p) => s + p[1], 0) / 4 }));
  const underStairs = (x, z) => STAIRS.some(({ B, x: cx, z: cz }) => Math.hypot(x - cx, z - cz) < 5 && B.every((p, i) => { const q = B[(i + 1) % 4], L = Math.hypot(q[0] - p[0], q[1] - p[1]), side = (u, v) => ((q[0] - p[0]) * (v - p[1]) - (q[1] - p[1]) * (u - p[0])) / L; return side(x, z) * Math.sign(side(cx, cz)) > -0.3; }));
  const ON = new Set(['parking', 'paved', 'rail']); // rows along the lane at Demetrova: people park on the old track and on the strip before the warehouse too
  for (const poly of city.surfaces.parking) { if (poly.bare) continue;
    const rings = [poly.ring, ...poly.holes], sides = []; for (const r of rings) r.forEach((a, i) => { const b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 5) return; const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, nx = -dz, nz = dx, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; sides.push({ a, L, dx, dz, nx, nz, road: G.surfaceAt(mx - nx * 0.8, mz - nz * 0.8) === 'road' }); });
    const ink = poly.row || Math.hypot(poly.ring[0][0] - 40, poly.ring[0][1] - 60) < 650 && hash2(poly.ring[0][0], poly.ring[0][1]) < 0.7 ? BLUE : WHITE, use = sides.some(s => s.road) ? sides.filter(s => s.road) : sides.sort((a, b) => b.L - a.L).slice(0, 2); use.sort((a, b) => b.L - a.L);
    for (const s of use) {
      const depth = t => { let d = 0.3; while (d < 5.05 && (G.surfaceAt(s.a[0] + s.dx * t + s.nx * d, s.a[1] + s.dz * t + s.nz * d) === 'parking' || poly.row && ON.has(G.surfaceAt(s.a[0] + s.dx * t + s.nx * d, s.a[1] + s.dz * t + s.nz * d)))) d += 0.25; return Math.min(5, d); }, mid = Math.max(depth(s.L * 0.5), depth(s.L * 0.3)); if (mid < 1.7) continue;
      const par = mid < 3.9 || !!poly.row, step = par ? 5.6 : 2.5, D = par ? Math.min(poly.row ? 2.1 : 2.3, mid) : mid, n = Math.floor((s.L - 0.4) / step), t0 = (s.L - n * step) / 2; let prev = false; const cells = [];
      for (let i = 0; i <= n; i++) {
        const t = t0 + i * step; let ok = depth(t) > D - 0.6; for (const d of [0.4, D / 2, D]) if (tilted(s.a[0] + s.dx * t + s.nx * d, s.a[1] + s.dz * t + s.nz * d)) ok = false; for (let d = 1; ok && d < D; d += 1.5) if (bayGrid.has(bk(s.a[0] + s.dx * t + s.nx * d, s.a[1] + s.dz * t + s.nz * d))) ok = false; for (let d = 0; ok && d <= D; d += 0.2) if (underStairs(s.a[0] + s.dx * t + s.nx * d, s.a[1] + s.dz * t + s.nz * d)) { ok = false; stats.underStairs = (stats.underStairs ?? 0) + 1; }
        if (ok) { const x = s.a[0] + s.dx * t + s.nx * D / 2, z = s.a[1] + s.dz * t + s.nz * D / 2; if (inMap(x, z)) { rect(x, z, s.nx, s.nz, D / 2, 0.06, 'fill', ink); stats.bays++; for (let d = 1; d < D; d += 0.8) for (let u = -1; u <= 1; u++) cells.push(bk(x + s.nx * (d - D / 2) + s.dx * u, z + s.nz * (d - D / 2) + s.dz * u)); } if (prev && !par) { const x2 = x - s.dx * step / 2 + s.nx * D / 2, z2 = z - s.dz * step / 2 + s.nz * D / 2; if (G.surfaceAt(x2, z2) === 'parking' && G.surfaceAt(x2 + s.nx, z2 + s.nz) === 'parking') rect(x2, z2, s.dx, s.dz, step / 2, 0.06, 'fill', ink); } } prev = ok;
      }
      cells.forEach(c => bayGrid.add(c));
    }
  }

  // ---- angled bays on the right of Frana Kurelca (zones.js, compare_q.md q08)
  for (const g of BAYS) for (let k = 0; k <= g.n; k++) { const [a, b] = BAY.line(g, k), L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L; rect((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dx, dz, L / 2 - 0.04, 0.06, 'fill', g.yellow ? YELLOW : WHITE); stats.bays++; }

  // ---- repairs and ironwork
  /** asphalt laid later: from s0 to s1 along the edge, between lateral d0 and d1. type < .7 = trench or patch (darker when small), above = resurfaced over the full width */
  const patch = (e, id, s0, s1, d0, d1, type) => {
    const full = type > 0.7, cutAt = (s, d) => { const q = bend(e, id, Math.min(e.len - 0.05, Math.max(0.05, s)), d); return decks.isCut(q.x, q.z); }, clear = (s, d) => { for (let t = 0; t <= Math.abs(d) - 0.2; t += 0.1) { const v = Math.sign(d) * (Math.abs(d) - t); if (!cutAt(s, v)) return t ? v - Math.sign(d) * 0.05 : v; } return null; }, reach = (s, d) => { const c = clear(s, d); return c === null ? 0 : Math.abs(c) < Math.abs(d) - 1e-6 ? c : reach0(s, d); }, reach0 = (s, d) => { if (!full || Math.abs(d) < e.w / 2 - 0.1) return d; const g = Math.sign(d), k = kerbAt(e, id, Math.min(e.len - 0.1, Math.max(0.1, s)), g); return k == null ? d : g * (k + 0.06); };
    const hl = (s1 - s0) / 2, hw = (d1 - d0) / 2, a = bend(e, id, s0, (d0 + d1) / 2), b = bend(e, id, s1, (d0 + d1) / 2), c = bend(e, id, s0, d0), d = bend(e, id, s1, d1), rough = needsSplit(G, a.x, a.z, b.x, b.z, 0.008) || needsSplit(G, c.x, c.z, d.x, d.z, 0.008), turn = a.dx * b.dx + a.dz * b.dz < 0.998, m2 = bend(e, id, (s0 + s1) / 2, (d0 + d1) / 2); if (!inMap(a.x, a.z) || !inMap(b.x, b.z) || !inMap(m2.x, m2.z)) return false; const cut = decks.near(m2.x, m2.z).length > 0 || decks.near(a.x, a.z).length > 0 || decks.near(b.x, b.z).length > 0; if (cut) for (let s = s0; s <= s1; s += 0.5) if (cutAt(s, 0) || cutAt(s, (d0 + d1) / 2)) return true;
    const nu = Math.max(1, Math.ceil(hw * 2 / (rough ? 1.1 : 3))), nv = Math.max(1, Math.ceil(hl * 2 / (cut ? 0.5 : rough ? 1.1 : turn ? 1.8 : 4))), so = S.at('patch', m2.x, m2.z), I = []; stats.patches = (stats.patches ?? 0) + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const v = j / nv, u = i / nu, s = s0 + (s1 - s0) * v, lim = d => { if (e.name !== 'Brajdica' || Math.abs(d) < e.w / 2 - 0.6) return d; const g = Math.sign(d), o = bend(e, id, Math.min(e.len - 0.05, Math.max(0.05, s)), g * (e.w / 2 + 0.8)); return G.flush(o.x, o.z) > 0.9 ? g * (e.w / 2 - 0.6) : d; }, D0 = lim(reach(s, d0)), D1 = lim(reach(s, d1)), q = bend(e, id, s, D0 + (D1 - D0) * u), n = normalAt(G, q.x, q.z); I.push(so.vert(q.x, G.heightAt(q.x, q.z) + 0.018, q.z, n[0], n[1], n[2], u * 2 - 1, v * 2 - 1, hw / 4, hl / 32, type, 1)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; so.quad(I[k], I[k + 1], I[k + nu + 2], I[k + nu + 1]); } return true;
  };
  /** one crack or tar line, walked over the street: start (s0, d0), heading a (0 along, +-PI/2 across), length, width 0..1, strength 0..1 */
  const crack = (e, id, s0, d0, a, len, width, tar, strength, fork = true) => {
    const P = []; let s = s0, d = d0, h = a; const st2 = 0.7, n = Math.ceil(len / st2); for (let i = 0; i <= n; i++) { if (s < 0.3 || s > e.len - 0.3 || Math.abs(d) > e.w / 2 - 0.05) break; const p = bend(e, id, s, d); if (!inMap(p.x, p.z) || G.surfaceAt(p.x, p.z) !== 'road') break; P.push([p.x, p.z, s, d]); s += Math.cos(h) * st2; d += Math.sin(h) * st2; h += (R() - 0.5) * 0.75 + (a - h) * 0.35; } if (P.length < 3) return;
    const so = S.at('patch', P[0][0], P[0][1]), m = P.length; let A = -1, B = -1; stats.cracks = (stats.cracks ?? 0) + 1;
    const off = P.map(p => [-0.2, 0, 0.2].some(q => decks.isCut(p[0] + q, p[1]) || decks.isCut(p[0], p[1] + q))); P.forEach((p, i) => { if (off[i]) { A = B = -1; return; } const q = P[Math.max(0, i - 1)], r = P[Math.min(m - 1, i + 1)], dx = r[0] - q[0], dz = r[1] - q[1], L = Math.hypot(dx, dz) || 1, nx = -dz / L * 0.2, nz = dx / L * 0.2, t = Math.min(1, Math.min(i, m - 1 - i) * st2 / 1.6), nn = normalAt(G, p[0], p[1]), v = g => so.vert(p[0] + nx * g, G.heightAt(p[0] + nx * g, p[1] + nz * g) + 0.021, p[1] + nz * g, nn[0], nn[1], nn[2], g, t, width, 0, tar ? 0.5 + strength * 0.49 : strength * 0.49, 1), a1 = v(-1), b1 = v(1); if (A >= 0) so.quad(A, B, b1, a1); A = a1; B = b1; });
    if (fork && R() < 0.35) { const p = P[1 + Math.floor(R() * (m - 2))]; crack(e, id, p[2], p[3], a + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.7), 1.4 + R() * 2.4, width * 0.6, false, strength * 0.8, false); }
  };
  const onRoad = (e, id, s, d) => { const p = bend(e, id, s, d); return G.surfaceAt(p.x, p.z) === 'road'; }, free = (e, id, s0, s1, d0, d1) => { for (const s of [s0, (s0 + s1) / 2, s1]) for (const d of [d0, d1]) if (!onRoad(e, id, s, d)) return false; return true; };
  const kerbAt = (e, id, s, g) => { let d = e.w / 2 - 1.2; while (d < e.w / 2 + 2.5) { const p = lat(e, id, s, g * d); if (G.surfaceAt(p.x, p.z) !== 'road') return d; d += 0.08; } return null; };
  const covers = [], iron = (x, z, dx, dz, hl, hw, reg, top = null) => { const cut = top ? null : decks.hit(x, z); if (cut && cut.dk.tunnel && cut.cut && G.heightAt(x, z) - cut.y > 0.15) return false; /* no cover floats over the open ramp of an underpass */ if (!inMap(x, z) || covers.some(c => Math.abs(c[0] - x) + Math.abs(c[1] - z) < 1.3)) return false; covers.push([x, z]); if (covers.length > 60) covers.shift(); rect(x, z, dx, dz, hl, hw, reg, [1, 1, 1, 1], null, 0, 1, top); stats.manholes++; return true; };
  const pave = (x, z) => G.heightAt(x, z) + 0.13 - G.kerbDrop(x, z);
  E.forEach((e, id) => {
    if (e.layer || e.len < 6) return; const tarmac = e.surface === 'asphalt', main = !minor(e), age = streetAge(e, id), hw = e.w / 2, L = layout(e), len = e.len;
    // resurfaced lengths, one side of the street or all of it
    if (tarmac && len > 34) for (let s = 6 + R() * 50; s < len - 12; s += 50 + R() * 90) { const s1 = Math.min(len - 4, s + 10 + R() * R() * 60); if (s1 - s < 7 || R() < (age < 0.3 ? 0.6 : 0.4)) continue; const half = !L.single && L.n > 1 && R() < 0.4, d0 = half ? L.c : -hw, d1 = hw; patch(e, id, s, s1, d0, d1, 0.71 + 0.29 * R()); }
    // a sewer runs under one line of the street, its shafts are 25 to 40 m apart; connections are cut across to the houses
    const sew = L.single ? (R() - 0.5) * 0.8 : L.c + (R() < 0.5 ? -0.5 : 0.5) * L.lw + (R() - 0.5) * 0.7, reg = 'kanal';
    for (let s = 5 + R() * 18; s < len - 3; s += (main ? 24 : 30) + R() * 16) {
      const p = lat(e, id, s, sew); if (inZebra(id, s) || G.surfaceAt(p.x, p.z) !== 'road') continue; const a = R() * 6.28;
      if (tarmac && R() < 0.30 + age * 0.4 && free(e, id, s - 0.8, s + 0.8, sew - 0.8, sew + 0.8)) patch(e, id, s - 0.62 - R() * 0.3, s + 0.62 + R() * 0.3, sew - 0.62 - R() * 0.25, sew + 0.62 + R() * 0.25, 0.1 + R() * 0.5);
      if (tarmac && R() < 0.30 + age * 0.35) { const g = R() < 0.5 ? -1 : 1, w = 0.28 + R() * 0.22, o = s + (R() - 0.5) * 1.2, k = kerbAt(e, id, o, g); if (k != null && k > Math.abs(sew) + 0.5) { const d = g * (k + 0.1); patch(e, id, o - w, o + w, Math.min(sew, d), Math.max(sew, d), R() * 0.68); } }
      iron(p.x, p.z, Math.cos(a), Math.sin(a), 0.4, 0.4, reg);
    }
    for (let s = 9 + R() * 30; s < len - 3; s += (main ? 38 : 60) + R() * 40) { const d = (R() - 0.5) * (e.w - 1.8), p = lat(e, id, s, d); if (inZebra(id, s) || G.surfaceAt(p.x, p.z) !== 'road' || Math.abs(d - sew) < 1) continue; const k = R(), c = Math.floor(R() * 4) * Math.PI / 2, dx = p.dx * Math.cos(c) - p.dz * Math.sin(c), dz = p.dz * Math.cos(c) + p.dx * Math.sin(c); k < 0.45 ? iron(p.x, p.z, dx, dz, 0.4, 0.4, 'voda') : k < 0.72 ? iron(p.x, p.z, dx, dz, 0.36, 0.36, 'cover') : iron(p.x, p.z, dx, dz, 0.15, 0.15, 'valve'); }
    // gutter grates against the kerb
    if (main || (e.cls === 'residential' && e.w > 5)) for (let s = 4 + R() * 10; s < len - 2; s += 20 + R() * 12) for (const g of [-1, 1]) { if (inZebra(id, s) || L.n < 2 && g < 0 && R() < 0.5) continue; const k = kerbAt(e, id, s, g); if (k == null) continue; const p = lat(e, id, s, g * (k - 0.25)); if (blocked(e, id, p.x, p.z, p.dx, p.dz, 0, true)) continue; iron(p.x, p.z, p.dx, p.dz, 0.24, 0.2, 'drain'); }
    // covers in the pavement: telephone, power, water meters
    for (let s = 6 + R() * 25; s < len - 2; s += 17 + R() * 30) { const g = R() < 0.5 ? -1 : 1, p = lat(e, id, s, g * (hw + 1 + R() * 0.8)); if (G.flush(p.x, p.z, false) > 0 || G._rampDrop(p.x, p.z) > 0 || G.surfaceAt(p.x, p.z) !== 'sidewalk' || G.surfaceAt(p.x + p.dz * 0.5, p.z - p.dx * 0.5) !== 'sidewalk' || G.surfaceAt(p.x - p.dz * 0.5, p.z + p.dx * 0.5) !== 'sidewalk') continue; const k = R(); k < 0.5 ? iron(p.x, p.z, p.dx, p.dz, 0.36, 0.36, k < 0.3 ? 'lid' : 'cover', pave) : iron(p.x, p.z, p.dx, p.dz, 0.15, 0.15, 'valve', pave); }
    if (!tarmac) return;
    // cracks: along the seams and wheel paths, or across the street; few, long and broken off. The worst ones have been closed with tar
    if (age > 0.34) { let tarAt = -30; for (let s = R() * 14; s < len - 3; s += (7 + R() * 22) / (0.25 + age) * (e.cls === 'service' ? 1.7 : 1)) { const along2 = R() < 0.62, tar = s - tarAt > 24 && R() < 0.42 * age; if (tar) tarAt = s; const lane = L.c + (Math.floor(R() * L.F) + 0.5) * L.lw, d = along2 ? (R() < 0.45 && L.n > 1 ? L.c + (R() - 0.5) * 0.5 : Math.min(hw - 0.5, lane + (R() < 0.5 ? -0.95 : 0.95) + (R() - 0.5) * 0.4)) : R() < 0.7 ? (R() < 0.5 ? -1 : 1) * (hw - 0.1) : (R() - 0.5) * hw; crack(e, id, s, d, along2 ? (R() - 0.5) * 0.25 : (d > 0 ? -1 : 1) * (Math.PI / 2 + (R() - 0.5) * 0.7), along2 ? 3 + R() * R() * 13 : 1.6 + R() * e.w * 0.8, 0.35 + 0.65 * R(), tar, 0.3 + 0.7 * R()); } }
    // long service trenches, and pothole repairs where the street is old
    if (len > 30 && R() < 0.42 + age * 0.35) { const g = R() < 0.5 ? -1 : 1, d = g * (hw - 0.9 - R() * Math.max(0.2, hw - 2)), s0 = 3 + R() * len * 0.3, s1 = Math.min(len - 3, s0 + 14 + R() * 60), w = 0.26 + R() * 0.2; let from = s0; for (let s = s0; s <= s1 + 0.01; s += 2) { if (s < s1 - 2 && free(e, id, s, s + 2, d - w, d + w)) continue; if (s - from > 5) for (let q = from; q < s - 1; q += 30) patch(e, id, q, Math.min(s, q + 30), d - w, d + w, 0.15 + 0.5 * ((id * 0.618) % 1)); from = s + 2; } }
    for (let s = R() * 20; s < len - 2; s += 9 + R() * 34 / (0.2 + age)) { const l = 0.3 + R() * R() * 1.6, w = 0.25 + R() * 0.65, d = (R() < 0.7 ? (R() < 0.5 ? -1 : 1) * 0.78 + L.c + (Math.floor(R() * L.F) + 0.5) * L.lw : (R() - 0.5) * (e.w - 2)); if (R() < age && free(e, id, s - l, s + l, d - w, d + w)) patch(e, id, s - l, s + l, d - w, d + w, R() * 0.6); }
  });
  Object.assign(stats, buildRepairs({ E, G, S, decks, bend, kerbAt, pave, inMap }));
  // yellow no-parking lines along some kerbs in town
  E.forEach((e, id) => {
    if (e.layer || e.cls === 'service' || e.len < 24 || Math.hypot(e.pts[0][0] - 40, e.pts[0][2] - 60) > 700 || hash2(id, 3) > 0.34) return; const g = e.one && hash2(id, 5) < 0.5 ? -1 : 1, s0 = 4 + hash2(id, 7) * e.len * 0.3, s1 = Math.min(e.len - 5, s0 + 14 + hash2(id, 9) * 40), K = []; for (let s = s0; s <= s1; s += 1.5) { const k = kerbAt(e, id, s, g), p = k == null ? null : lat(e, id, s, g * (k - 0.4)); K.push(k == null || inZebra(id, s) || blocked(e, id, p.x, p.z, p.dx, p.dz, 0, true) || (K.length && K[K.length - 1] != null && Math.abs(K[K.length - 1] - k) > 0.4) ? null : k); }
    let row = []; const put = () => { if (row.length > 4) { const w = 0.055, R2 = row.map(([s, k], i) => { const a = row.slice(Math.max(0, i - 2), i + 3).reduce((q, r) => q + r[1], 0) / Math.min(row.length, Math.min(i + 3, row.length) - Math.max(0, i - 2)), p = lat(e, id, s, g * (a - 0.22)); return [p.x + p.dz * w, p.z - p.dx * w, p.x - p.dz * w, p.z + p.dx * w, i / (row.length - 1)]; }); strip(R2, 'fill', YELLOW); } row = []; }; K.forEach((k, i) => { if (k == null) put(); else row.push([s0 + i * 1.5, k]); }); put();
  });
  // ---- single places of compare_k.md. That the paint is there and beside what comes from its words, the street from the map; lengths and widths are our own choice
  const spot = (way, x, z) => { let b = null, bd = 1e9; E.forEach((e, id) => { if (e.way !== way) return; for (let s = 0; s <= e.len; s += 0.5) { const p = pos(e, s), d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; b = { e, id, s }; } } }); return bd < 15 ? b : null; };
  const frame = (e, id, s0, s1, d0, d1, w, col, cross) => { for (const d of [d0, d1]) along(e, id, s0, s1, d, w, col); for (const s of [s0, s1]) { const p = lat(e, id, s, (d0 + d1) / 2); rect(p.x, p.z, -p.dz, p.dx, (d1 - d0) / 2 + w / 2, w / 2, 'fill', col); } if (cross) for (const [a, b] of [[d0, d1], [d1, d0]]) { const p = lat(e, id, s0, a), q = lat(e, id, s1, b), L = Math.hypot(q.x - p.x, q.z - p.z); rect((p.x + q.x) / 2, (p.z + q.z) / 2, (q.x - p.x) / L, (q.z - p.z) / L, L / 2, w / 2, 'fill', col); } stats.frames = (stats.frames ?? 0) + 1; };
  { const q = spot(465021289, -406, -1); if (q) { const L = layout(q.e); frame(q.e, q.id, q.s, q.s + 10.5, q.e.w / 2 - L.lw + 0.3, q.e.w / 2 - 0.45, 0.16, YELLOW, true); } } // k02 Riva: yellow box with a cross in the bus lane
  { const q = spot(494786007, -207, 34); if (q) { const k = Math.min(...[1, 5, 9, 13].map(o => kerbAt(q.e, q.id, q.s + o, 1) ?? 99)); if (k < 9) frame(q.e, q.id, q.s + 1, q.s + 13, k - 2.3, k - 0.2, 0.12, YELLOW, false); } } // k05 Adamićeva: loading bay on the right
  wedge([[-466.35, -70.45, 2.5], [-465.75, -71.7, 1.5], [-465.05, -73.2, 0.25]], WHITE, 0.95, 0.3); // k15 Žabica: before the nose of the island where the lane to the west leaves
  { const q = spot(437259146, 207, -50); if (q) for (const g of [-1, 1]) { const M = []; for (let i = 0; i <= 4; i++) { const s = 11.4 + i * 1.5, w = 0.25 + i * 0.27, k = kerbAt(q.e, q.id, s, g); if (k == null) break; const p = lat(q.e, q.id, s, g * (k - 0.15 - w / 2)); M.push([p.x, p.z, w]); } if (M.length === 5) wedge(M, WHITE, 1.2, 0.3); } } // k29 Žrtava fašizma: at both kerbs, before the parked rows
  { // compare_q.md q09 Rudolfa Strohala: parking bays with yellow lines on the left, one lane with straight arrows beside them. q04 Ivana Pavla II: turn arrows before the garage, a stop line where its lane meets the street. That they are there comes from its words, the streets from the map; places, lengths and widths are our own choice
    const arrow = (e, id, s, d, k) => { const p = lat(e, id, s, d); if (inMap(p.x, p.z) && !inZebra(id, s - 2.6) && !inZebra(id, s) && !inZebra(id, s + 2.6)) { rect(p.x, p.z, p.dx, p.dz, 2.5, 1.0, k, WHITE, e, s, 1); stats.arrows++; } };
    E.forEach((e, id) => {
      if ((e.way === 1305613248 || e.way === 453825625) && e.len > 30) for (let s = 4, k = 0; s < e.len - 5; k++) { const h = i => hash2(id * 7 + k, 31 + i), l = 0.8 + h(1) * 2.6, w = 0.5 + h(2) * 0.6, d = (h(3) - 0.5) * (e.w - 1.2 - w), all = h(4) < 0.3; patch(e, id, s, s + l, all ? -e.w / 2 + 0.1 : d - w, all ? e.w / 2 - 0.1 : d + w, h(5) * 0.62); s += l + 1 + h(6) * 5; } // report 10, Demetrova: worn asphalt with many repairs; places and sizes are our own choice
      if (e.way === 834333266 && e.len > 30) { const q = spot(834333266, -901, -314); if (q && q.id === id) { for (const g of [-1, 1]) for (let s = 5; s < q.s - 8; s += 2.6) along(e, id, s, s + 1.3, g * (e.w / 2 - 0.1), 0.12, YELLOW); if (q.s > 24) { frame(e, id, q.s - 7, q.s + 5, -e.w / 2 + 0.1, e.w / 2 - 0.1, 0.13, YELLOW, true); const p = lat(e, id, q.s - 13, 0); rect(p.x, p.z, p.dx, p.dz, 1.5, 1.15, 'BUS', YELLOW); } } } // report 8, bus lane before the station: yellow letters, box with a cross, broken lines; places and sizes are our own choice
      if (e.way === 351179744) { const L = layout(e); for (const s of e.len > 60 ? [18, 58] : [12]) for (const i of [0, 1]) arrow(e, id, s, L.c + (i + 0.5) * L.lw, 'T'); } // compare_r.md r01s: straight arrows in the left lanes
      if (e.way === 494786017 && e.len > 40) { const L = layout(e); for (const [i, g] of [[1, -1], [2, 1]]) { const p = lat(e, id, 29, L.c + (i + 0.5) * L.lw), c = Math.cos(0.3), s = Math.sin(0.3) * g; if (inMap(p.x, p.z) && ![-3, 0, 3].some(o => inZebra(id, 29 + o))) { rect(p.x, p.z, p.dx * c - p.dz * s, p.dz * c + p.dx * s, 3.1, 1.2, 'T', WHITE, e, 29, 1); stats.arrows++; } } } // compare_r.md r01b: lane-change arrows, slanted; the lanes come from the map, places, size and direction are our own choice
      if ((e.way === 147608540 || e.way === 147608115) && e.len > 45) { const L = layout(e); for (const s of e.way === 147608540 ? [43] : [16, 40]) for (let i = 0; i < L.F; i++) { const p = lat(e, id, s, L.c + (i + 0.5) * L.lw); if (inMap(p.x, p.z) && ![-3.6, 0, 3.6].some(o => inZebra(id, s + o))) { rect(p.x, p.z, p.dx, p.dz, 3.5, 1.3, 'T', WHITE, e, s, 1); stats.arrows++; } } } // compare_r.md d04: very large arrows; that they are there comes from its words, lanes from the map, size, form and places are our own choice
    if (e.way === 494786011 && e.len > 35) { const L = layout(e); for (let i = 0; i < L.F; i++) arrow(e, id, 31, L.c + (i + 0.5) * L.lw, 'T'); } // r04b: in the lanes after the wedge
    if (e.way === 144817051) { const d0 = -e.w / 2 + 0.12, d1 = d0 + 2; for (let s = 17; s + 5.2 < e.len - 11; s += 5.2) frame(e, id, s, s + 5.2, d0, d1, 0.1, YELLOW, false); for (const s of [24, 54]) arrow(e, id, s, (d1 + e.w / 2) / 2, 'T'); }
      if (e.way === 48420627 && e.len > 40) { const L = layout(e); for (const s of [e.len - 13, e.len - 38]) for (let i = 0; i < L.F; i++) arrow(e, id, s, L.c + (i + 0.5) * L.lw, i ? 'T' : 'L'); { const p = lat(e, id, e.len - 43.6, L.c + 0.5 * L.lw); if (inMap(p.x, p.z)) rect(p.x, p.z, p.dx, p.dz, 1.6, 1.2, 'GARAZA', WHITE, e, e.len - 43.6, 1); } /* q02, comparison 24 December: the middle lane turns left into the garage, the word stands before the arrow; its size and distance are our own choice */ const s1 = e.len - 1.2; for (let o = 0.35; o < L.lw - 0.3; o += 0.8) { const p = lat(e, id, s1, L.c + o + 0.12); if (inMap(p.x, p.z) && !inZebra(id, s1)) rect(p.x, p.z, -p.dz, p.dx, 0.25, 0.15, 'fill', WHITE, e, s1, 0); } } // short broken line across the middle lane before the garage (compare_q.md q04, second look); its place along the street and the size of the dashes are our own choice
      if (e.way === 1380063749 && e.len > 10) { const road = []; for (const o of E) if (o.way === 48420627 || o.way === 1234304843) for (let k = 0; k <= o.len; k += 0.5) road.push(pos(o, k)); let s = 0; while (s < e.len - 1 && road.some(r => { const p = pos(e, s); return Math.hypot(p.x - r.x, p.z - r.z) < 5.6; })) s += 0.25; const p = lat(e, id, s, 0), r = road.reduce((a, b) => Math.hypot(p.x - b.x, p.z - b.z) < Math.hypot(p.x - a.x, p.z - a.z) ? b : a); rect(p.x + r.dx * 0.3, p.z + r.dz * 0.3, r.dx, r.dz, e.w / 2 - 0.12, 0.25, 'fill', WHITE, e, s, 0); stats.stop++; }
    });
  }
  { // k10 Zajca, north kerb: slanted bays with blue lines; centres, 4.6 x 2.5 m and direction are those of the parked cars (list of 23 Dec 2026), no bay between the 5th and the 6th
    const F = [0.9588, -0.2828], Q = [0.2828, 0.9588], top = (x, z) => { const k = G.surfaceAt(x, z); return k === 'sidewalk' || k === 'pedestrian' ? pave(x, z) : G.heightAt(x, z) + 0.01; }, line = (x, z, o) => rect(x + Q[0] * o, z + Q[1] * o, F[0], F[1], 2.3, 0.05, 'fill', BLUE, null, 0, 1, top, 0.25);
    [[119.40, 272.39], [122.50, 274.08], [125.60, 275.77], [128.71, 277.46], [131.81, 279.15], [138.02, 282.53], [141.12, 284.22], [144.23, 285.91], [147.33, 287.60], [150.44, 289.29]].forEach(([x, z], i) => { line(x, z, -1.25); if (i === 4 || i === 9) line(x, z, 1.25); });
  }
  // dropped kerbs of the busier crossings: warning slabs with studs
  for (const c of G.ramps ?? []) { if (!c.major && hash2(c.x, c.z) < 0.6) continue; const n = Math.round(c.half * 2 / 0.8); for (let i = 0; i < n; i++) for (const q of [0.68]) { const a = (i - (n - 1) / 2) * 0.8, x = c.x + c.dx * a + c.nx * q, z = c.z + c.dz * a + c.nz * q, k = G.surfaceAt(x, z); if (!inMap(x, z) || (k !== 'sidewalk' && k !== 'pedestrian') || G.surfaceAt(x + c.nx * 0.4, z + c.nz * 0.4) !== k) continue; rect(x, z, c.nx, c.nz, 0.4, 0.4, 'tactile', [1, 1, 1, 1], null, 0, 1, pave, 0.27); } }
  paintPlaces({ E, G, lat, along, rect, frame, pave, inMap, stats, WHITE, YELLOW, BLUE });
  return { zebras, stopLines, stats };
}
