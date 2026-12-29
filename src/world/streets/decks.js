// Bridges, viaducts, footbridges and road tunnels.
import * as THREE from 'three';
import { resample, rights, noise } from './soup.js';
import { laneOf, streetAge } from './field.js';
import { GALLERY, OFFSET } from '../../core/ground.js';
import * as UNDER from './underpass.js';

const CON = [0.60, 0.585, 0.55, 1], CONL = [0.72, 0.70, 0.66, 1], GRAN = [0.70, 0.69, 0.66, 0.5], STEEL = [0.34, 0.38, 0.40], RAILC = [0.20, 0.27, 0.26], ORANGE = [0.74, 0.17, 0.025], CANAL = new Set([144814766, 99480767, 494771274, 494771275, 575899967]), RAILD = [0.075, 0.078, 0.076], /* bridge over the canal: thin dark railing (compare_c.md P28) */ ST = [0.9, 0.88, 0.84], STONE = ST, DARK = [0.215, 0.195, 0.168, 0.6]; // walls of the underpass, black-brown with soot and water

/** Steel railing along points [[x,y,z],..]: posts every 2 m, top rail and two thinner rails. */
export function railing(S, P, h = 1.05, col = RAILC, posts = 2) {
  let next = 0, s = 0;
  for (let k = 0; k < P.length - 1; k++) {
    const a = P[k], b = P[k + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L < 0.05) continue; const so = S.at('metal', (a[0] + b[0]) / 2, (a[2] + b[2]) / 2), up = (p, y) => [p[0], p[1] + y, p[2]];
    so.beam(up(a, h), up(b, h), 0.035, 0.05, col); const th = S.at('metalT', (a[0] + b[0]) / 2, (a[2] + b[2]) / 2); th.beam(up(a, h * 0.66), up(b, h * 0.66), 0.014, 0.028, col); th.beam(up(a, h * 0.33), up(b, h * 0.33), 0.014, 0.028, col);
    while (next <= s + L) { const t = (next - s) / L; so.box(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.05, a[2] + (b[2] - a[2]) * t, 0.022, h + 0.05, 0.03, (b[0] - a[0]) / L, (b[2] - a[2]) / L, col); next += posts; } s += L;
  }
}
/** railing with upright bars between two rails and a thicker post at every point; close up only: further away and on phones two thin tubes instead (pack.js metalB, told apart by the fourth colour value) */
export function barRailing(S, P, h, col) {
  for (let k = 0; k < P.length; k++) {
    const i = Math.min(k, P.length - 2), dir = [P[i + 1][0] - P[i][0], P[i + 1][2] - P[i][2]], L = Math.hypot(...dir) || 1, dx = dir[0] / L, dz = dir[1] / L, a = P[k]; S.at('metal', a[0], a[2]).box(a[0], a[1] - 0.3, a[2], 0.03, h + 0.33, 0.03, dx, dz, col); if (k > i) break;
    const b = P[k + 1], n = Math.max(1, Math.round(L / 0.13)), at = (f, y) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f + y, a[2] + (b[2] - a[2]) * f], m = S.at('metal', a[0], a[2]), t = S.at('metalB', a[0], a[2]), tube = [...col.slice(0, 3), 0.99];
    m.beam(at(0, h - 0.05), at(1, h - 0.05), 0.02, 0.045, col); t.beam(at(0, 0.1), at(1, 0.1), 0.02, 0.045, col); for (const f of [0.33, 0.66]) t.beam(at(0, h * f), at(1, h * f), 0.014, 0.028, tube); for (let j = 1; j < n; j++) t.box(...at(j / n, 0.12), 0.009, h - 0.15, 0.009, dx, dz, col);
  }
}
/** W-beam guard rail on posts, face towards +side (right vector n) */
export function guardRail(S, P, side = 1, paint = null) {
  const R = rights(P), prof = [[0, 0.42], [0.05, 0.47], [0.05, 0.53], [0, 0.58], [0.05, 0.63], [0.05, 0.69], [0, 0.74]], c = paint ?? [0.36, 0.39, 0.40] /* galvanised steel, the same grey as the barriers of props/extra_models.js */; let next = 0;
  for (let k = 0; k < P.length - 1; k++) {
    const a = P[k], b = P[k + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L < 0.05) continue; const so = S.at('metal', a[0], a[2]); let A, B;
    for (const [o, y] of prof) { const n = R[k], n2 = R[k + 1], t = o === 0 ? 0.5 : 1, l = Math.hypot(t, 0.4), A1 = so.vert(a[0] + n[0] * o * side, a[1] + y, a[2] + n[1] * o * side, n[0] * side * t / l, 0.4 / l, n[1] * side * t / l, 0, y, ...c), B1 = so.vert(b[0] + n2[0] * o * side, b[1] + y, b[2] + n2[1] * o * side, n2[0] * side * t / l, 0.4 / l, n2[1] * side * t / l, L, y, ...c); if (A !== undefined) side > 0 ? so.quad(A, B, B1, A1) : so.quad(B, A, A1, B1); A = A1; B = B1; }
    next -= L; if (next <= 0) { next += 2.8; so.box(a[0] - R[k][0] * 0.07 * side, a[1] - 0.3, a[2] - R[k][1] * 0.07 * side, 0.04, 0.98, 0.05, (b[0] - a[0]) / L, (b[2] - a[2]) / L, c); }
  }
}

/** bridges with orange railings behind a crash barrier */
export { ORANGE };
export const VIADUCT = new Set(['Ulica Slavka Cindrića', 'Šetalište Trinaeste divizije']);
const FORK = { id: 798, y: 17.75, q: [[776.9, 325.1], [778.2, 325.1], [778.2, 324.0], [776.9, 324.0]] };
/** bridge on slanted legs: way, [metres along the deck at the foot, at the top] per pair of legs, stretch without box piers */
const STRUT = { way: 171708638, legs: [[101, 119], [166, 148]], from: 98, to: 180 };
export function buildDecks(ctx, S, decks, foot) {
  const { ground: G, colliders, city } = ctx, m = city.meta, stats = { bridges: 0, tunnels: 0, piers: 0, portals: 0 };
  const segs = new Map(); for (const L of G.deckGrid.values()) for (const s of L) { if (s.gA !== null) segs.set(s.id * 2, s); if (s.gB !== null) segs.set(s.id * 2 + 1, s); } const apronSeg = (id, end) => segs.get(id * 2 + end);
  for (const dk of decks.list) {
    const { P, R, hw, e } = dk, n = P.length, w2 = e.w / 2, at = (k, d, y = 0) => { const x = P[k][0] + R[k][0] * d, z = P[k][2] + R[k][1] * d; if (e.flat) return [x, G.heightAt(x, z) + y, z]; if (dk.tunnel && !e.levels) return [x, P[k][1] + y, z]; const c = Math.sign(d) * Math.min(Math.abs(d), hw - 0.03), j = k === 0 ? 0.03 : k === n - 1 ? -0.03 : 0, a = P[Math.max(0, k - 1)], b = P[Math.min(n - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [x, G.deckY(P[k][0] + R[k][0] * c + (b[0] - a[0]) / l * j, P[k][2] + R[k][1] * c + (b[2] - a[2]) / l * j, P[k][1]) + y, z]; };
    const far = k => P[k][0] < m.x0 - 60 || P[k][0] > m.x1 + 60 || P[k][2] < m.z0 - 60 || P[k][2] > m.z1 + 60;
    // state per segment: tunnel -> tube | trench | flat
    const open = dk.segs.map(s => s.open), tube = open.map(o => dk.tunnel && !o && dk.maxOver > 3.6);
    let day = new Float32Array(n).fill(1); if (dk.tunnel) { let d = 1e9; const f = new Float32Array(n).fill(1e9); for (let k = 0; k < n; k++) { if ((k && !tube[k - 1]) || (k < n - 1 && !tube[k])) d = 0; else if (k) d += P[k][3] - P[k - 1][3]; f[k] = d; } d = 1e9; for (let k = n - 1; k >= 0; k--) { if ((k && !tube[k - 1]) || (k < n - 1 && !tube[k])) d = 0; else if (k < n - 1) d += P[k + 1][3] - P[k][3]; day[k] = Math.max(0.02, Math.exp(-Math.min(f[k], d) / 7)); } }
    const slopeN = k => { const a = P[Math.max(0, k - 1)], b = P[Math.min(n - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, g = (b[1] - a[1]) / L, l = Math.hypot(g, 1); return [-g * (b[0] - a[0]) / L / l, 1 / l, -g * (b[2] - a[2]) / L / l]; };
    // carriageway: vertices carry lane coordinates (kind 4 even, 5 odd number of lanes + age; colour = offset from a lane centre, lane width, half width), see ground_glsl.js
    const { n: nl, lw } = laneOf(e), odd = nl % 2, c0 = odd ? 0 : lw / 2, code = 4 + odd + Math.min(0.9, streetAge(e, dk.id) * 0.9), along = s => dk.kerb ? -1 - s : s; // negative = under the gallery roof, the shader keeps it dry (ground_glsl.js LANES)
    // heights across the deck at point j: where they are not on one line from edge to edge, one wide quad would leave an open step to its neighbour
    const bent = j => { const l = at(j, -hw)[1], r = at(j, hw)[1]; return [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75].some(q => Math.abs(at(j, q * hw)[1] - (l + (r - l) * (q + 1) / 2)) > 0.006); };
    for (let k = 0; k < n - 1; k++) {
      if (far(k)) continue; const so = S.at('asphalt', P[k][0], P[k][2]), v = (i, d, y = 0) => { const N = slopeN(i), p = at(i, d, y); return so.vert(...p, ...N, code, along(P[i][3]), (d - c0 + 12) / 24, lw / 6, w2 / 12, day[i]); };
      
      // where two decks overlap (slip roads joining on a bridge) each strip belongs to the nearer centre line, exactly as in ground.sample
      const mine = (d, t = 0.5) => { const q = [P[k][0] + (P[k + 1][0] - P[k][0]) * t + (R[k][0] * (1 - t) + R[k + 1][0] * t) * d, P[k][2] + (P[k + 1][2] - P[k][2]) * t + (R[k][1] * (1 - t) + R[k + 1][1] * t) * d], h = decks.hit(q[0], q[1], 0, o => o.tunnel === dk.tunnel); return !h || h.dk === dk || Math.abs(h.y - P[k][1]) > 3; }, shared = e.flat || !!e.levels /* the whole underpass alike: where a fine piece met a coarse one, a hairline of bright background showed across the road */ || (!dk.tunnel && w2 > 2 && (P[k][3] < 14 || P[n - 1][3] - P[k + 1][3] < 14)) || [-1, -0.5, 0, 0.5, 1].some(t => !mine(t * (hw - 0.05))) || bent(k) || bent(k + 1);
      const mix = (t, d) => { const a = P[k], b = P[k + 1], q = i => a[i] + (b[i] - a[i]) * t, rx = R[k][0] + (R[k + 1][0] - R[k][0]) * t, rz = R[k][1] + (R[k + 1][1] - R[k][1]) * t, x = q(0) + rx * d, z = q(2) + rz * d, c = Math.sign(d) * Math.min(Math.abs(d), hw - 0.03); return [x, G.deckY(q(0) + rx * c, q(2) + rz * c, q(1)), z]; };
      const long = shared && !e.flat && (!dk.tunnel || e.levels) && [-0.98, -0.6, -0.2, 0.2, 0.6, 0.98].some(q => { const y0 = at(k, q * hw)[1], y1 = at(k + 1, q * hw)[1]; return [0.15, 0.3, 0.5, 0.7, 0.85].some(t => Math.abs(mix(t, q * hw)[1] - y0 - (y1 - y0) * t) > 0.012); }), M = long ? 8 : 1; if (long) stats.long = (stats.long ?? 0) + 1;
      const w = (t, d, y) => { if (t === 0) return v(k, d, y); if (t === 1) return v(k + 1, d, y); const p = mix(t, d), N = slopeN(k), n2 = slopeN(k + 1); return so.vert(p[0], p[1] + y, p[2], N[0] + (n2[0] - N[0]) * t, N[1] + (n2[1] - N[1]) * t, N[2] + (n2[2] - N[2]) * t, code, along(P[k][3] + (P[k + 1][3] - P[k][3]) * t), (d - c0 + 12) / 24, lw / 6, w2 / 12, day[k] + (day[k + 1] - day[k]) * t); };
      if (!shared) so.quad(v(k, -hw), v(k, hw), v(k + 1, hw), v(k + 1, -hw));
      else { const N = Math.ceil(hw * 2 / 0.4); for (let i = 0; i < N; i++) { const d0 = -hw + 2 * hw * i / N, d1 = -hw + 2 * hw * (i + 1) / N; const dm = (d0 + d1) / 2, own = mine(dm, 0.02) || mine(dm) || mine(dm, 0.98); if (!own && ![d0, dm, d1].some(d => [0.02, 0.12, 0.25, 0.38, 0.5, 0.62, 0.75, 0.88, 0.98].some(t => mine(d, t)))) continue; const dy = own ? 0 : -0.008; for (let j = 0; j < M; j++) so.quad(w(j / M, d0, dy), w(j / M, d1, dy), w((j + 1) / M, d1, dy), w((j + 1) / M, d0, dy)); if (!own) { stats.wedges = (stats.wedges ?? 0) + 1; continue; } for (const [d, g, o] of [[d0, -1, d0 - 0.2], [d1, 1, d1 + 0.2]]) if (!mine(o) && Math.abs(o) < hw) g > 0 ? so.quad(v(k + 1, d), v(k, d), v(k, d, -0.6), v(k + 1, d, -0.6)) : so.quad(v(k, d), v(k + 1, d), v(k + 1, d, -0.6), v(k, d, -0.6)); } }
      const kb = S.at('kerb', P[k][0], P[k][2]), g2 = [GRAN[0], GRAN[1], GRAN[2], 0.5 - 0.4 * (1 - day[k])]; // alpha .1 .. .5 = daylight in tunnels

      for (const g of [-1, 1]) for (let j = 0; j < M; j++) { if (e.flat || (shared && !mine(g * (hw - 0.3)))) continue; const pt = (i, o, y) => { if (i === 0) return at(k, o, y); if (i === M) return at(k + 1, o, y); const q = mix(i / M, o); return [q[0], q[1] + y, q[2]]; }, a = pt(j, g * w2, 0.0), b = pt(j + 1, g * w2, 0.0), c = pt(j + 1, g * w2, 0.025), d = pt(j, g * w2, 0.025), o1 = pt(j, g * hw, 0.025), o2 = pt(j + 1, g * hw, 0.025); if (g > 0) { kb.face(b, a, d, c, g2, 1, P[k][3]); kb.face(o1, o2, c, d, g2, 1, P[k][3]); } else { kb.face(a, b, c, d, g2, 1, P[k][3]); kb.face(d, c, o2, o1, g2, 1, P[k][3]); } }
    }
    if (dk.id === FORK.id) { const so = S.at('asphalt', FORK.q[0][0], FORK.q[0][1]), I = FORK.q.map(([x, z]) => so.vert(x, G.deckY(x, z, FORK.y) - 0.015, z, 0, 1, 0, 0, 0, 1, 0.5, 0, 1)); so.quad(...I); } // a gap of 1 x 0.4 m where the slip road leaves the viaduct
    // is another deck at about this height here? Then the end of this one lies inside it and shows nothing of its own
    const under = p => { const h = decks.hit(p[0], p[2], 0, o => o !== dk && !o.tunnel); return !!h && Math.abs(h.y - p[1]) < 1.2 && Math.abs(h.d) < h.dk.hw - 0.1; };
    // flanges at both ends dive under the adjoining road
    for (const end of [0, 1]) { const k = end ? n - 1 : 0; if (far(k)) continue; const o = decks.at.get(end ? e.b : e.a); if (o.some(q => q.id !== dk.id && city.edges[q.id].layer) || under(P[k])) continue; const j = end ? n - 2 : 1, L = Math.hypot(P[k][0] - P[j][0], P[k][2] - P[j][2]) || 1, dx = (P[k][0] - P[j][0]) / L, dz = (P[k][2] - P[j][2]) / L, so = S.at('asphalt', P[k][0], P[k][2]), f = (p, t, y) => so.vert(p[0] + dx * t, p[1] + y, p[2] + dz * t, 0, 1, 0, 0, 0, 1, 0.5, 0, 1); const N = bent(k) ? Math.ceil(hw * 2 / 0.4) : 1; for (let i = 0; i < N; i++) { const a = at(k, -hw + 2 * hw * i / N), b = at(k, -hw + 2 * hw * (i + 1) / N), q = [f(a, 0, 0), f(b, 0, 0), f(b, 0.5, -0.35), f(a, 0.5, -0.35)]; end ? so.quad(...q) : so.quad(q[1], q[0], q[3], q[2]); } }
    // the wedge between the square end of the deck and the bank that runs at an angle to it: road on it, railings along its open sides
    if (!dk.tunnel) for (const end of [0, 1]) { const s = apronSeg(dk.id, end); if (!s) continue; const A = G.apron(s, !!end); if (!A || !A.some(t => t > 0.03)) continue; const N = A.length - 1, w = 2 * s.hw / N, so = S.at('asphalt', A.p[0], A.p[2]), pt = (o, t, y = 0) => [A.p[0] + A.dx * t - A.dz * o, A.p[1] + A.g * t + G._meet(s, end ? Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]) : 0, end ? o : -o) + y, A.p[2] + A.dz * t + A.dx * o], v = (o, t, y) => so.vert(...pt(o, t, y), -A.g * A.dx, 1, -A.g * A.dz, 0, 0, 1, 0.5, 0, 1), co = S.at('concrete', A.p[0], A.p[2]);
      for (let i = 0; i <= N; i++) { const t = A[i]; if (t <= 0.03) continue; const o = -s.hw + w * i; if (under(pt(o, 0)) || under(pt(o, t / 2))) continue; const a = Math.max(-s.hw, o - w / 2), b = Math.min(s.hw, o + w / 2); so.quad(v(a, -0.3, -0.004), v(b, -0.3, -0.004), v(b, t + 0.12, 0.004), v(a, t + 0.12, 0.004)); co.face(pt(b, 0, -0.5), pt(a, 0, -0.5), pt(a, t + 0.3, -0.5), pt(b, t + 0.3, -0.5), CON);
        for (const g of [-1, 1]) { const q = A[i + g]; if (q !== undefined && q >= 0) continue; const e1 = g < 0 ? a : b, r = e1 - g * 0.06, p0 = pt(r, -0.1), p1 = pt(r, t + 0.1); g > 0 ? co.face(pt(e1, 0, -0.5), pt(e1, t + 0.2, -0.5), pt(e1, t + 0.2, 0.02), pt(e1, 0, 0.02), CONL) : co.face(pt(e1, t + 0.2, -0.5), pt(e1, 0, -0.5), pt(e1, 0, 0.02), pt(e1, t + 0.2, 0.02), CONL); if (t > 0.25) { VIADUCT.has(dk.e.name) ? barRailing(S, [p0, p1], 1.05, ORANGE) : railing(S, [p0, p1], 0.95, STEEL, 1.95); colliders.addSegment(p0[0], p0[2], p1[0], p1[2], Math.min(p0[1], p1[1]) - 0.6, Math.max(p0[1], p1[1]) + 1.05, 'barrier'); } } } }
    // expansion joints where a bridge meets the land: rubber between two steel edges
    if (!dk.tunnel) for (const end of [0, 1]) { const k = end ? n - 1 : 0, j = end ? n - 2 : 1; if (far(k) || decks.at.get(end ? e.b : e.a).some(q => q.id !== dk.id && city.edges[q.id].layer)) continue; const L = Math.hypot(P[k][0] - P[j][0], P[k][2] - P[j][2]) || 1, dx = (P[j][0] - P[k][0]) / L, dz = (P[j][2] - P[k][2]) / L, gr = (P[j][1] - P[k][1]) / L, mt = S.at('metalN', P[k][0], P[k][2]), f = (d, t) => { const q = at(k, d); return [q[0] + dx * t, q[1] + gr * t + 0.011, q[2] + dz * t]; };
      for (const [t0, t1, col] of [[0.10, 0.17, [0.085, 0.08, 0.075]], [0.17, 0.33, [0.035, 0.034, 0.033]], [0.33, 0.40, [0.085, 0.08, 0.075]]]) for (let i = 0, N = Math.max(1, Math.round(w2 * 4)); i < N; i++) { const a = -w2 + 2 * w2 * i / N, b = -w2 + 2 * w2 * (i + 1) / N; if ([a, (a + b) / 2, b].some(x => under(f(x, 0.1)) || under(f(x, 0.4)))) continue; const q = [f(a, t0), f(b, t0), f(b, t1), f(a, t1)]; end ? mt.face(q[1], q[0], q[3], q[2], col) : mt.face(...q, col); } }
    const pave = q => { const s = G.surfaceAt(q[0], q[2]); return s === 'sidewalk' || s === 'pedestrian' ? OFFSET[s] - G.kerbDrop(q[0], q[2]) : 0; };
    const step = (a, b, h0, h1, flip, u, sg, k) => { const v = (p, y) => [p[0], p[1] + y, p[2]], q = [v(a, -0.3), v(b, -0.3), v(b, Math.max(0, h1) + 0.004), v(a, Math.max(0, h0) + 0.004)], kb = S.at('kerb', a[0], a[2]); stats.steps = (stats.steps ?? 0) + Math.hypot(b[0] - a[0], b[2] - a[2]); flip ? kb.face(q[1], q[0], q[3], q[2], GRAN, 1, u) : kb.face(...q, GRAN, 1, u);
      // a strip below the pavement: through the open end of a kerb one would look under the city
      const ox = sg ? R[k][0] * sg : k[0], oz = sg ? R[k][1] * sg : k[1], hid = d => [a, b].every(p => G.heightAt(p[0] + ox * d, p[2] + oz * d) > p[1] - 0.02), W = hid(1.2) && hid(0.7) ? 1.2 : 0.3, y = -0.03, f = [[a[0], a[1] + y, a[2]], [b[0], b[1] + y, b[2]], [b[0] + ox * W, b[1] + y, b[2] + oz * W], [a[0] + ox * W, a[1] + y, a[2] + oz * W]]; if ((f[1][2] - f[0][2]) * (f[2][0] - f[0][0]) - (f[1][0] - f[0][0]) * (f[2][2] - f[0][2]) < 0) f.reverse(); kb.face(...f, [0.3, 0.3, 0.3, 0.5], 1, u); };
    // pavement behind the square end of the deck
    for (const end of [0, 1]) { const k = end ? n - 1 : 0, j = end ? n - 2 : 1; if (far(k) || !dk.segs[end ? n - 2 : 0].cut) continue; const l = Math.hypot(P[k][0] - P[j][0], P[k][2] - P[j][2]) || 1, dx = (P[k][0] - P[j][0]) / l, dz = (P[k][2] - P[j][2]) / l, N = Math.ceil(hw * 4), pt = i => at(k, -hw + 2 * hw * i / N), hgt = p => { const q = [p[0] + dx * 0.12, 0, p[2] + dz * 0.12]; return decks.hit(q[0], q[2], 0.02, o => o !== dk && !o.tunnel) || !pave(q) ? 0 : G.heightAt(q[0], q[2]) + pave(q) - p[1]; };
      for (let i = -2; i < N + 2; i++) { const a = pt(i), b = pt(i + 1), h0 = hgt(a), h1 = hgt(b), h = Math.max(h0, h1), low = i < 0 || i >= N ? 0.02 : 0; /* a little wider than the deck, just below the pavement: closes the open end of the next kerb */ if (h > 0.03 && h < 0.3) step(a, b, (h0 || h1) - low, (h1 || h0) - low, !end, 0, 0, [dx, dz]); } }
    // low step from the deck up to pavement or ground beside it, in half-metre pieces
    const lowEdge = (k, g) => { const A = at(k, g * hw), B = at(k + 1, g * hw), a = at(k, g * (hw + 0.12)), b = at(k + 1, g * (hw + 0.12)), L = P[k + 1][3] - P[k][3], N = Math.max(1, Math.ceil(L / 0.5)), m = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t), top = q => decks.hit(q[0], q[2], 0.1, o => o !== dk && !o.tunnel) ? -9 : G.heightAt(q[0], q[2]); for (let i = 0; i < N; i++) { const p0 = m(A, B, i / N), p1 = m(A, B, (i + 1) / N), f = pave(m(a, b, (i + 0.5) / N)), h0 = top(m(a, b, i / N)) + f - p0[1], h1 = top(m(a, b, (i + 1) / N)) + f - p1[1], h = Math.max(h0, h1); if (h > 0.02 && h < 0.3) step(p0, p1, h0, h1, g > 0, P[k][3] + L * i / N, g, k);
      else if (dk.tunnel && h <= 0.02 && h > -1.5) { const d0 = Math.min(0, h0) - 0.3, d1 = Math.min(0, h1) - 0.3, v = (p, y) => [p[0], p[1] + y, p[2]], q = [v(p0, d0), v(p1, d1), v(p1, 0.025), v(p0, 0.025)], kb = S.at('kerb', p0[0], p0[2]); g > 0 ? kb.face(...q, GRAN, 1, P[k][3] + L * i / N) : kb.face(q[1], q[0], q[3], q[2], GRAN, 1, P[k][3] + L * i / N); } } }; // the road stands above the ground: outer side
    if (dk.tunnel) { if (!e.flat) tunnel(dk, tube, day, far, lowEdge); continue; }
    stats.bridges++;
    // ---------- bridge body
    const thick = e.w > 6 ? 0.95 : 0.6, big = e.cls !== 'service', edge = [new Float32Array(n), new Float32Array(n)], mode = [[], []];
    for (const g of [0, 1]) { const sg = g ? 1 : -1; for (let k = 0; k < n - 1; k++) {
      const s = dk.segs[k], c = d => [(P[k][0] + P[k + 1][0]) / 2 + (R[k][0] + R[k + 1][0]) / 2 * d * sg, (P[k][2] + P[k + 1][2]) / 2 + (R[k][1] + R[k + 1][1]) / 2 * d * sg], y = (P[k][1] + P[k + 1][1]) / 2; void s;
      const o = c(hw + 0.5), other = decks.hit(o[0], o[1], 0.2, d => d !== dk && !d.tunnel && true), srf = (ctx.before ?? ((x, z) => G.surfaceAt(x, z)))(o[0], o[1]) /* as it was before pavements were taken out: the railing stays as it is */, gy = G.heightAt(o[0], o[1]);
      let md = 'open', ext = hw; if (other && Math.abs(other.y - y) < 1.5) md = 'deck'; else if (srf && Math.abs(gy - y) < 0.75) md = 'land';
      if (md === 'open' && big) { const f = foot.lateral(c, hw, y); if (f != null) { md = 'foot'; ext = Math.max(hw, f); } else { const q = c(hw + 2.6), oo = decks.hit(q[0], q[1], 0, d => d !== dk && !d.tunnel); ext = oo && Math.abs(oo.y - y) < 3 ? hw : hw + 1.7; } }
      mode[g][k] = [md, ext];
    } }
    for (let k = 0; k < n - 1; k++) {
      if (far(k)) continue; const px = (P[k][0] + P[k + 1][0]) / 2, pz = (P[k][2] + P[k + 1][2]) / 2, co = S.at('concrete', px, pz), s0 = P[k][3], y = (P[k][1] + P[k + 1][1]) / 2, gap = y - G.heightAt(px, pz), water = G.isWater(px, pz);
      const dark = CANAL.has(e.way), orange = !dark && VIADUCT.has(e.name), eL = mode[0][k][1], eR = mode[1][k][1]; if (gap > 0.4 || water) co.face(at(k, eR, -thick), at(k, -eL, -thick), at(k + 1, -eL, -thick), at(k + 1, eR, -thick), CON, 1, 0, s0);
      if ((gap > 2 || water) && e.w > 5) for (let d = -w2 + 0.6; d <= w2 - 0.5; d += (e.w - 1.2) / Math.max(2, Math.round(e.w / 2.6))) co.beam(at(k, d, -thick), at(k + 1, d, -thick), 0.22, 0.55, CON);
      for (const g of [0, 1]) {
        const sg = g ? 1 : -1, [md, ex] = mode[g][k], F = (a, b, c, d, so, col, u, v) => (sg > 0 ? so.face(a, b, c, d, col, 1, u, v) : so.face(b, a, d, c, col, 1, u, v)), pr = k ? mode[g][k - 1] : null, nx = k < n - 2 ? mode[g][k + 1] : null;
        if (md === 'deck') continue;
        const lift = ex > hw + 0.01 ? 0.13 : 0.025, dn = gap > 0.4 && gap < 2.9 && !water ? Math.max(thick, gap + 0.6) : thick, wallMat = dn > thick + 0.01;
        F(at(k, sg * ex, -thick), at(k + 1, sg * ex, -thick), at(k + 1, sg * ex, lift), at(k, sg * ex, lift), co, CONL, s0, 0);
        if (wallMat) F(at(k, sg * (ex - 0.12), -dn), at(k + 1, sg * (ex - 0.12), -dn), at(k + 1, sg * (ex - 0.12), -thick), at(k, sg * (ex - 0.12), -thick), S.at('stone', px, pz), ST, s0, 0);
        if (ex > hw + 0.01) { // raised footway outside the traffic railing
          const so = S.at('paving', px, pz), ang = Math.atan2(P[k + 1][2] - P[k][2], P[k + 1][0] - P[k][0]), q = [at(k, sg * hw, 0.13), at(k + 1, sg * hw, 0.13), at(k + 1, sg * ex, 0.13), at(k, sg * ex, 0.13)].map(p => so.vert(...p, 0, 1, 0, e.name === 'Ulica Hinka Bačića' && at(k, sg * ex, 0)[2] > pz + 3 ? 1 : 0, ang, 0.8, 0.5, 0, 1)); /* south side of Bačića: reddish (compare_h.md H24) */ sg > 0 ? so.quad(q[0], q[3], q[2], q[1]) : so.quad(q[0], q[1], q[2], q[3]);
          const kb = S.at('kerb', px, pz), z = -sg; void z; sg > 0 ? kb.face(at(k + 1, hw, 0), at(k, hw, 0), at(k, hw, 0.13), at(k + 1, hw, 0.13), GRAN, 1, s0) : kb.face(at(k, -hw, 0), at(k + 1, -hw, 0), at(k + 1, -hw, 0.13), at(k, -hw, 0.13), GRAN, 1, s0);
          for (const [q2, j, dir] of [[pr, k, -1], [nx, k + 1, 1]]) if (!q2 || q2[1] < ex - 0.05) { const a = at(j, sg * hw, 0.13), b = at(j, sg * ex, 0.13), c = at(j, sg * ex, -thick), d = at(j, sg * hw, -thick); (dir > 0) === (sg > 0) ? co.face(c, d, a, b, CONL) : co.face(d, c, b, a, CONL); }
          if (md === 'open') (orange ? barRailing : railing)(S, [at(k, sg * (ex - 0.1), 0.13), at(k + 1, sg * (ex - 0.1), 0.13)], 1.05, orange ? ORANGE : dark ? RAILD : RAILC, 1.9); // D21, m16: the orange one has upright bars
        }
        if (md !== 'land') { if (orange) guardRail(S, [at(k, sg * (hw - 0.13), 0.02), at(k + 1, sg * (hw - 0.13), 0.02)], -sg); if (!orange || md !== 'open') (orange ? barRailing : railing)(S, [at(k, sg * (hw - 0.06), 0.02), at(k + 1, sg * (hw - 0.06), 0.02)], orange ? 1.05 : 0.95, orange ? ORANGE : dark ? RAILD : big ? STEEL : RAILC, 1.95); const a = at(k, sg * (hw - 0.06)), b = at(k + 1, sg * (hw - 0.06)); colliders.addSegment(a[0], a[2], b[0], b[2], Math.min(a[1], b[1]) - 0.6, Math.max(a[1], b[1]) + 1.05, 'barrier'); }
      }
      // ground beside the deck that is higher than the deck: a stone face, or one looks under the land
      if (dk.segs[k].cut) for (const sg of [-1, 1]) { lowEdge(k, sg); const L = P[k + 1][3] - s0, N = Math.max(1, Math.round(L)), f = (t, d) => { const a = at(k, d), b = at(k + 1, d); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }, rise = t => { const p = f(t, sg * (hw - 0.02)), q = f(t, sg * (hw + 0.12)); return decks.hit(q[0], q[2], 0.1, o => o !== dk && !o.tunnel) ? 0 : G.heightAt(q[0], q[2]) + pave(q) - p[1]; };
        for (let i = 0; i < N; i++) { const h0 = rise(i / N), h1 = rise((i + 1) / N); const a = f(i / N, sg * hw), b = f((i + 1) / N, sg * hw), up = (p, y) => [p[0], p[1] + y, p[2]], low = Math.max(h0, h1) < 0.3; if (low || Math.max(h0, h1) > 9) continue; const so = S.at('stone', a[0], a[2]), q = [up(a, -0.3), up(b, -0.3), up(b, Math.max(0, h1) + 0.03), up(a, Math.max(0, h0) + 0.03)], u = s0 + L * i / N; sg > 0 ? so.face(q[1], q[0], q[3], q[2], ST, 1, u) : so.face(...q, ST, 1, u); } }
      if (e.way === STRUT.way) for (const [foot0, head] of STRUT.legs) if (s0 <= foot0 && foot0 < P[k + 1][3]) {
        const on = s => { let i = 0; while (i < n - 2 && P[i + 1][3] < s) i++; const q = (s - P[i][3]) / (P[i + 1][3] - P[i][3]); return [0, 1, 2].map(j => P[i][j] + (P[i + 1][j] - P[i][j]) * q); };
        const A = on(foot0), B = on(head), l = Math.hypot(B[0] - A[0], B[2] - A[2]), ux = (B[0] - A[0]) / l, uz = (B[2] - A[2]) / l, y0 = G.heightAt(A[0], A[2]) - 1, y1 = B[1] - thick;
        for (const g of [-1, 1]) { const q = (a, c, h) => { const w = h ? 0.62 : 0.95, z = g * w2 * 0.55 + c * (h ? 0.45 : 0.6), X = h ? B : A; return [X[0] + ux * a * w - uz * z, h ? y1 : y0, X[2] + uz * a * w + ux * z]; };
          co.face(q(-1, 1, 0), q(1, 1, 0), q(1, 1, 1), q(-1, 1, 1), CONL); co.face(q(1, -1, 0), q(-1, -1, 0), q(-1, -1, 1), q(1, -1, 1), CONL); co.face(q(1, 1, 0), q(1, -1, 0), q(1, -1, 1), q(1, 1, 1), CONL); co.face(q(-1, -1, 0), q(-1, 1, 0), q(-1, 1, 1), q(-1, -1, 1), CONL);
          const low = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => { const p = q(a, c, 0); return [p[0], p[2]]; }); colliders.addRing(low, y0, y0 + 4, 'wall'); }
        co.box(B[0], y1 - 0.75, B[2], 0.8, 0.8, w2 * 0.95, ux, uz, CONL, 1, true); stats.piers++;
      }
      // piers
      if (gap > 2.8 && !water && !(e.way === STRUT.way && s0 > STRUT.from && s0 < STRUT.to) && Math.floor(s0 / 22) !== Math.floor((P[k + 1][3]) / 22) && s0 > 5 && G.surfaceAt(px, pz) !== 'road') {
        const dx = (P[k + 1][0] - P[k][0]) / (P[k + 1][3] - s0), dz = (P[k + 1][2] - P[k][2]) / (P[k + 1][3] - s0), by = G.heightAt(px, pz) - 0.6, hs = w2 * 0.62; co.box(px, by, pz, 0.45, y - thick - 0.95 - by, hs, dx, dz, CON); co.box(px, y - thick - 1, pz, 0.7, 0.5, w2 * 0.95, dx, dz, CONL, 1, true); stats.piers++;
        const X = (s, t) => [px + dx * 0.45 * s - dz * hs * t, pz + dz * 0.45 * s + dx * hs * t]; colliders.addRing([X(-1, -1), X(1, -1), X(1, 1), X(-1, 1)], by, y - 1.2, 'wall');
      }
    }
  }

  function tunnel(dk, tube, day, far, lowEdge) {
    const { P, R, hw, e } = dk, n = P.length, at = (k, d, y = 0) => [P[k][0] + R[k][0] * d, P[k][1] + y, P[k][2] + R[k][1] * d]; if (tube.some(Boolean)) stats.tunnels++;
    const H = P.map((_, k) => Math.min(tube[k - 1] ? dk.segs[k - 1].ceil : 4.75, tube[k] ? dk.segs[k].ceil : 4.75)), PRo = [[-hw, -0.1], [-hw, -1.25], [-hw + 0.9, 0], [hw - 0.9, 0], [hw, -1.25], [hw, -0.1]], PR = (i, j) => [PRo[i][0], i === 0 || i === 5 ? -0.1 : H[j] + PRo[i][1]];
    for (let k = 0; k < n - 1; k++) {
      if (far(k)) continue; const px = P[k][0], pz = P[k][2], s0 = P[k][3], L = P[k + 1][3] - s0;
      if (e.levels) for (const g of [-1, 1]) { const o = at(k, g * (hw + 0.4)); if (tube[k] || G.heightAt(o[0], o[2]) - P[k][1] >= 0.45) UNDER.strip(S, { at, P, hw }, k, g, day); } // no railing at the road (compare_t.md t3)
      if (tube[k]) {
        const so = S.at('tunnel', px, pz); let u = 0; if (e.levels) { UNDER.section(S, { at, P, R, hw }, k, H[k], H[k + 1], day); UNDER.lights(S, { at, P, hw }, k, Math.min(H[k], H[k + 1])); }
        else for (let i = 0; i < 5; i++) { const [d0, y0] = PR(i, k), [d1, y1] = PR(i + 1, k), l = Math.hypot(d1 - d0, y1 - y0), a = at(k, d0, y0), b = at(k + 1, d0, PR(i, k + 1)[1]), c = at(k + 1, d1, PR(i + 1, k + 1)[1]), d = at(k, d1, y1); const nd = (y1 - y0) / l, ny = -(d1 - d0) / l, N = [R[k][0] * nd, ny, R[k][1] * nd], v = (p, j, uu) => so.vert(...p, ...N, P[j][3], uu, ...(i === 0 || i === 4 ? [1.0, 0.98, 0.9] : [0.62, 0.6, 0.55]), day[j]); const A = v(a, k, u), B = v(b, k + 1, u), C = v(c, k + 1, u + l), D = v(d, k, u + l); so.quad(A, B, C, D); u += l; }
        for (const g of [-1, 1]) { const a = at(k, g * (hw - 0.08)), b = at(k + 1, g * (hw - 0.08)); colliders.addSegment(a[0], a[2], b[0], b[2], Math.min(a[1], b[1]) - 0.6, Math.max(a[1], b[1]) + 4.6, 'wall'); }
        if (!e.levels) for (let q = Math.ceil((s0 - 4.5) / 9) * 9 + 4.5; q < s0 + L; q += 9) { const t = (q - s0) / L; if (t < 0) continue; const f = d => { const a = at(k, d, H[k] - 0.05), b = at(k + 1, d, H[k + 1] - 0.05); return a.map((v, i) => v + (b[i] - v) * t); }, dx = (P[k + 1][0] - px) / L, dz = (P[k + 1][2] - pz) / L; for (const d of e.w > 6 ? [-hw * 0.45, hw * 0.45] : [0]) { const c = f(d); S.at('lamp', px, pz).box(c[0], c[1] - 0.12, c[2], 0.65, 0.12, 0.13, dx, dz, [1, 1, 1], 1, true); } }
      } else {
        if (dk.kerb) { galleryKerb(k); continue; }
        for (const g of [-1, 1]) { // open cut: retaining walls up to the ground beside it
          const o = (j, d) => { const q = at(j, g * d); return G.heightAt(q[0], q[2]) - P[j][1]; }, h0 = o(k, hw + 0.4), h1 = o(k + 1, hw + 0.4); if (Math.max(h0, h1) < (e.levels ? 0.45 : 0.9)) { if (Math.max(h0, h1) >= 0.3) skirt(k, g, h0, h1); lowEdge(k, g); continue; }
          const conc = !!e.levels, so = S.at(conc ? 'concrete' : 'stone', px, pz), ST = conc ? DARK : STONE, T = j => Math.max(0.2, (j === k ? h0 : h1) + (conc ? 0.22 : 0.7)), a = at(k, g * hw, -0.1), b = at(k + 1, g * hw, -0.1), c = at(k + 1, g * hw, T(k + 1)), d = at(k, g * hw, T(k)), a2 = at(k, g * (hw + 0.45), h0 - 0.5), b2 = at(k + 1, g * (hw + 0.45), h1 - 0.5), c2 = at(k + 1, g * (hw + 0.45), T(k + 1)), d2 = at(k, g * (hw + 0.45), T(k));
          if (g > 0) { so.face(b, a, d, c, ST, 1, s0); so.face(a2, b2, c2, d2, ST, 1, s0); so.face(d2, c2, c, d, ST, 1, s0); } else { so.face(a, b, c, d, ST, 1, s0); so.face(b2, a2, d2, c2, ST, 1, s0); so.face(d, c, c2, d2, ST, 1, s0); }
          if (conc) { const top = (q, t) => [q[0], t[1], q[2]], m0 = at(k, g * (hw + 0.22)), m1 = at(k + 1, g * (hw + 0.22)); UNDER.crash(S, [top(m0, d), top(m1, c)]); // the upper street is railed off
            for (let q = Math.ceil(s0 / 0.8) * 0.8; q < s0 + L; q += 0.8) { const t = (q - s0) / L, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, y0 = a[1] + (b[1] - a[1]) * t, y1 = d[1] + (c[1] - d[1]) * t; if (y1 - y0 > 1.2) so.box(x, y0, z, 0.2, y1 - y0 - 0.12, 0.05, (b[0] - a[0]) / L, (b[2] - a[2]) / L, ST); } } // ribs of the grooved concrete
          (conc ? colliders.ctx?.colliders ?? colliders : colliders).addSegment(a[0], a[2], b[0], b[2], Math.min(a[1], b[1]) - 0.5, Math.max(c[1], d[1]) + (conc ? 0.9 : 0), 'wall'); // the wall between the ramp and the slip lane stays, although the lane reaches 0.4 m over it: behind it is a drop of up to 5 m
        }
      }
      // portals where the tube starts or ends
      for (const [j, other, dir] of [[k, k - 1, -1], [k + 1, k + 1, 1]]) {
        if (!tube[k] || (other >= 0 && other < n - 1 && tube[other])) continue; if (other < 0 || other >= n - 1) { const o = decks.at.get(other < 0 ? e.a : e.b); if (o.length < 2) { const so = S.at('stone', px, pz), a = at(j, -hw, -0.2), b = at(j, hw, -0.2), c = at(j, hw, 4.8), d = at(j, -hw, 4.8); dir > 0 ? so.face(a, b, c, d, [0.35, 0.33, 0.3]) : so.face(b, a, d, c, [0.35, 0.33, 0.3]); colliders.addSegment(a[0], a[2], b[0], b[2], a[1] - 1, a[1] + 5, 'wall'); continue; } }
        portal(j, dir);
      }
    }
    /** raised kerb with a chamfer on both sides of the gallery road; its outer face goes down to the ground at the foot of the wall that landmarks builds there */
    function galleryKerb(k) {
      const kb = S.at('kerb', P[k][0], P[k][2]), co = S.at('concrete', P[k][0], P[k][2]), hgt = () => GALLERY.h, o = hw + dk.kerb, low = (j, g) => { const q = at(j, g * o); return Math.min(-0.5, G.heightAt(q[0], q[2]) - P[j][1] - 0.4); };
      for (const g of [-1, 1]) {
        const strip = (so, d0, y0, d1, y1, c) => { const a = at(k, g * d0, y0(k)), b = at(k + 1, g * d0, y0(k + 1)), e1 = at(k + 1, g * d1, y1(k + 1)), f = at(k, g * d1, y1(k)); g > 0 ? so.face(b, a, f, e1, c, 1, P[k][3]) : so.face(a, b, e1, f, c, 1, P[k][3]); }, edge = j => Math.max(0, hgt(j) - 0.06);
        strip(kb, hw, () => -0.05, hw, edge, GRAN); strip(kb, hw, edge, hw + GALLERY.bevel, hgt, GRAN); strip(kb, hw + GALLERY.bevel, hgt, o, hgt, GRAN);
        const a = at(k, g * o, hgt(k)), b = at(k + 1, g * o, hgt(k + 1)), c = at(k + 1, g * o, low(k + 1, g)), d = at(k, g * o, low(k, g)); g > 0 ? co.face(d, c, b, a, CONL, 1, P[k][3]) : co.face(c, d, a, b, CONL, 1, P[k][3]);
        for (const j of [k, k + 1]) if (j === 0 || j === n - 1) { const e0 = at(j, g * (e.w / 2 - 0.06), -0.3), e1 = at(j, g * o, -0.3), e2 = at(j, g * o, 0.128), e3 = at(j, g * (e.w / 2 - 0.06), 0.128); kb.face(e0, e1, e2, e3, GRAN); kb.face(e1, e0, e3, e2, GRAN);
          // slanted pieces on both sides of that end, or its shaded face looks like a gap
          const i = j ? n - 2 : 1, l = Math.hypot(P[j][0] - P[i][0], P[j][2] - P[i][2]) || 1, dx = (P[j][0] - P[i][0]) / l, dz = (P[j][2] - P[i][2]) / l, gr = (P[j][1] - P[i][1]) / l, pt = (d, s, y) => { const q = at(j, g * d); return [q[0] + dx * s, P[j][1] + gr * s + y, q[2] + dz * s]; }, tri3 = (a, b, c) => { const up = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]) < 0; up ? kb.face(a, b, c, c, GRAN) : kb.face(a, c, b, b, GRAN); }, quad4 = (a, b, c, d) => { tri3(a, b, c); tri3(a, c, d); };
          quad4(pt(e.w / 2 - 0.06, 0, 0.126), pt(hw + 0.02, 0, 0.126), pt(hw + 0.02, -1.1, 0.02), pt(hw, -1.1, 0.0)); quad4(pt(e.w / 2 - 0.06, 0, 0.126), pt(hw, -1.1, 0.0), pt(hw - 0.02, -1.1, 0.0), pt(e.w / 2 - 0.08, 0, 0.0)); // towards the road inside the gallery
          quad4(pt(e.w / 2 - 0.06, 0, 0.126), pt(o, 0, 0.126), pt(o, 0.9, -0.06), pt(e.w / 2 - 0.06, 0.9, -0.06)); } // the kerb of the next street ends here: close its cut end
      }
    }
    function skirt(k, g, h0, h1) { const so = S.at('kerb', P[k][0], P[k][2]), a = at(k, g * hw, -0.1), b = at(k + 1, g * hw, -0.1), c = at(k + 1, g * hw, Math.max(h1, 0) + 0.02), d = at(k, g * hw, Math.max(h0, 0) + 0.02); g > 0 ? so.face(b, a, d, c, GRAN) : so.face(a, b, c, d, GRAN); }
    function portal(j, dir) { // dir: which way the mouth faces along the edge
      stats.portals++; const lev = !!e.levels, wing = lev ? 0.45 : 2.6, cl = H[j], top = lev ? Math.max(cl + 0.3, ...[-hw, 0, hw].map(d => { const q = at(j, d); return G.heightAt(q[0], q[2]) - P[j][1] + 0.2; })) : Math.max(cl + 0.8, Math.min(9, Math.max(...[-hw, 0, hw].map(d => { const q = at(j, d), i = e.roof ? Math.min(n - 1, Math.max(0, j - dir)) : j, l = i === j ? 1 : Math.hypot(P[i][0] - P[j][0], P[i][2] - P[j][2]); return G.heightAt(q[0] + (P[i][0] - P[j][0]) / l * 0.8, q[2] + (P[i][2] - P[j][2]) / l * 0.8) - P[j][1]; })) + 0.7)), out = [[-hw - wing, -0.6], [hw + wing, -0.6], [hw + wing, top], [-hw - wing, top]];
      const arch = []; for (let i = 0; i <= 12; i++) { const t = Math.PI * (1 - i / 12); arch.push([Math.cos(t) * (hw - 0.02), cl - 1.45 + Math.sin(t) * 1.7]); } // round opening in front of the box section
      const shape = [[-hw - wing, -0.6], [-hw + 0.02, -0.6], ...arch, [hw - 0.02, -0.6], [hw + wing, -0.6], [hw + wing, top], [-hw - wing, top]], tri = THREE.ShapeUtils.triangulateShape(shape.map(p => new THREE.Vector2(p[0], p[1])), []);
      const a = P[Math.max(0, j - 1)], b = P[Math.min(n - 1, j + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, fx = (b[0] - a[0]) / L * dir, fz = (b[2] - a[2]) / L * dir, rx = -(b[2] - a[2]) / L, rz = (b[0] - a[0]) / L, T = 0.55, ST = lev ? DARK : STONE, so = S.at(lev ? 'concrete' : 'stone', P[j][0], P[j][2]), v = (d, y, t) => [P[j][0] + rx * d + fx * t, P[j][1] + y, P[j][2] + rz * d + fz * t];
      if (lev) { const o = Math.min(cl, 4.56); UNDER.front(S, v, o, top, hw + wing, T, rx, rz); for (const g of [-1, 1]) { const c = v(g * (hw + wing / 2 - 0.01), -0.6, T / 2 - 0.1); so.box(c[0], c[1], c[2], wing / 2 + 0.01, Math.max(o + 0.34, top - 0.34) + 0.6, T / 2 + 0.1, rx, rz, ST); } }
      else { const I = shape.map(p => so.vert(...v(p[0], p[1], T), fx, 0, fz, p[0], p[1], ...ST)); for (const t of tri) { const A = (shape[t[1]][0] - shape[t[0]][0]) * (shape[t[2]][1] - shape[t[0]][1]) - (shape[t[2]][0] - shape[t[0]][0]) * (shape[t[1]][1] - shape[t[0]][1]); (A > 0) === (dir < 0) ? so.tri(I[t[0]], I[t[1]], I[t[2]]) : so.tri(I[t[0]], I[t[2]], I[t[1]]); }
      const Q = (p, q, r, s, c) => (dir < 0 ? so.face(p, q, r, s, c) : so.face(q, p, s, r, c));
      const inner = [[-hw + 0.02, -0.6], ...arch, [hw - 0.02, -0.6]]; for (let i = 0; i < inner.length - 1; i++) { const [d0, y0] = inner[i], [d1, y1] = inner[i + 1]; Q(v(d1, y1, T), v(d0, y0, T), v(d0, y0, -0.05), v(d1, y1, -0.05), [0.62, 0.6, 0.56]); } if (e.roof) for (let i = 0; i < arch.length - 1; i++) { const low = d => cl - Math.max(0, Math.abs(d) - hw + 0.9) / 0.9 * 1.25 - 0.03, [d0, y0] = arch[i], [d1, y1] = arch[i + 1]; if (y0 <= low(d0) && y1 <= low(d1)) continue; const p = [v(d0, Math.min(y0, low(d0)), -0.04), v(d1, Math.min(y1, low(d1)), -0.04), v(d1, y1 + 0.05, -0.04), v(d0, y0 + 0.05, -0.04)]; so.face(...p, [0.4, 0.39, 0.37]); so.face(p[1], p[0], p[3], p[2], [0.4, 0.39, 0.37]); } /* the ground is cut open here: without it the sky shows between the arch and the ceiling of the tube */
      Q(v(-out[1][0], top, T), v(out[1][0], top, T), v(out[1][0], top, -0.4), v(-out[1][0], top, -0.4), ST); for (const g of [-1, 1]) { const d = g * out[1][0]; const p = [v(d, -0.6, T), v(d, -0.6, -0.4), v(d, top, -0.4), v(d, top, T)]; g > 0 ? Q(...p, ST) : Q(p[1], p[0], p[3], p[2], ST); } }
      const cop = S.at('concrete', P[j][0], P[j][2]), c0 = v(0, top + 0.28, T / 2); if (lev) { UNDER.crash(S, [v(-hw - wing, top, T / 2), v(hw + wing, top, T / 2)]); const p = v(-hw - wing, 0, T / 2), q = v(hw + wing, 0, T / 2); colliders.addSegment(p[0], p[2], q[0], q[2], P[j][1] + top - 0.5, P[j][1] + top + 1, 'wall'); }
      else cop.box(c0[0], c0[1] - 0.28, c0[2], hw + wing + 0.15, 0.3, 0.62, rx, rz, CONL, 1, true);
      for (const g of [-1, 1]) { const p = v(g * (hw + 0.02), 0, T), q = v(g * (hw + wing), 0, T); colliders.addSegment(p[0], p[2], q[0], q[2], P[j][1] - 1, P[j][1] + top, 'wall'); }
    }
  }
  return stats;
}

/** Pedestrian bridges: solved heights (follow a neighbouring road deck, clear roads below) and a slab with railings. */
export class FootBridges {
  constructor(ctx, decks) {
    const { city, ground: G } = ctx; this.ctx = ctx; this.decks = decks; this.runs = []; this.pts = [];
    const lines = city.lines.filter(l => l.kind === 'footbridge' && l.layer > 0), ends = new Map(), key = p => `${Math.round(p[0] * 5)},${Math.round(p[2] * 5)}`; void ends; const Y = new Map(); this.Y = Y;
    for (const l of lines) {
      const P = resample(l.pts, 2.5); if (P.length < 2 || P[P.length - 1][3] < 3) continue; const n = P.length, len = P[n - 1][3], T = P.map(p => { const d = decks.hit(p[0], p[2], 6, q => !q.tunnel); if (d) return d.y + 0.13; const srf = G.surfaceAt(p[0], p[2]); return srf && srf !== 'road' ? G.heightAt(p[0], p[2]) + 0.13 : null; });
      const y0 = Y.get(key(P[0])) ?? T[0] ?? G.heightAt(P[0][0], P[0][2]) + 0.1, y1 = Y.get(key(P[n - 1])) ?? T[n - 1] ?? G.heightAt(P[n - 1][0], P[n - 1][2]) + 0.1;
      const follow = T.filter((t, i) => t != null && decks.hit(P[i][0], P[i][2], 6, q => !q.tunnel)).length > n * 0.5; const lin = P.map(p => y0 + (y1 - y0) * p[3] / len); let lift = 0; // clearance over roads passing below
      if (!follow) P.forEach((p, i) => { if (G.surfaceAt(p[0], p[2]) === 'road') lift = Math.max(lift, G.heightAt(p[0], p[2]) + 4.6 - lin[i]); });
      let y = P.map((p, i) => follow ? T[i] ?? lin[i] : Math.max(lin[i] + (lift > 0 ? lift * Math.min(1, Math.min(p[3], len - p[3]) / Math.min(9, len * 0.3)) : Math.sin(Math.PI * p[3] / len) * Math.min(0.5, len / 60)), G.surfaceAt(p[0], p[2]) ? G.heightAt(p[0], p[2]) + 0.05 : -9)); for (let it = 0; it < 4; it++) y = y.map((v, i) => (i && i < n - 1 ? (y[i - 1] + v * 2 + y[i + 1]) / 4 : v));
      P.forEach((p, i) => { p[1] = y[i]; }); Y.set(key(P[0]), y[0]); Y.set(key(P[n - 1]), y[n - 1]); const w = l.w && l.w < 7 ? l.w : 2.2; const hide = P.map(p => { const h = decks.hit(p[0], p[2], 0.9, q => !q.tunnel); return !!h && Math.abs(h.y - p[1]) < 1.5; }); this.runs.push({ P, w, hide }); for (const [i, p] of P.entries()) if (!hide[i]) this.pts.push([p[0], p[2], w / 2, p[1]]);
    }
  }
  /** nearest footbridge edge beside a deck: lateral distance to fill, or null */
  lateral(c, hw, y) { let best = null; for (let d = hw - 0.4; d < hw + 5; d += 0.7) { const q = c(d); for (const p of this.pts) if (Math.abs(p[0] - q[0]) < 1.3 && Math.abs(p[1] - q[1]) < 1.3 && Math.abs(p[3] - y) < 1.2) { best = d - p[2]; break; } if (best != null) break; } return best; }
  build(S) {
    const { ground: G } = this.ctx, decks = this.decks; let count = 0;
    for (const { P, w, hide } of this.runs) {
      const R = rights(P), n = P.length, h = w / 2, at = (k, d, y = 0) => [P[k][0] + R[k][0] * d, P[k][1] + y, P[k][2] + R[k][1] * d]; let any = false;
      for (let k = 0; k < n - 1; k++) {
        const mx = (P[k][0] + P[k + 1][0]) / 2, mz = (P[k][2] + P[k + 1][2]) / 2, y = (P[k][1] + P[k + 1][1]) / 2, _ = 0; void _; if (hide[k] && hide[k + 1]) continue; const srf = G.surfaceAt(mx, mz), gy = G.heightAt(mx, mz); if (srf && srf !== 'road' && Math.abs(gy + 0.13 - y) < 0.25) continue;
        any = true; const co = S.at('concrete', mx, mz), so = S.at('paving', mx, mz), ang = Math.atan2(P[k + 1][2] - P[k][2], P[k + 1][0] - P[k][0]), q = [at(k, -h), at(k, h), at(k + 1, h), at(k + 1, -h)].map(p => so.vert(...p, 0, 1, 0, 0, ang, 0.2, 0.5, 0, 1)); so.quad(...q); const s0 = P[k][3], t = -0.38;
        co.face(at(k, h, t), at(k, -h, t), at(k + 1, -h, t), at(k + 1, h, t), CON, 1, 0, s0); co.face(at(k, h, t), at(k + 1, h, t), at(k + 1, h, 0.02), at(k, h, 0.02), CONL, 1, s0); co.face(at(k + 1, -h, t), at(k, -h, t), at(k, -h, 0.02), at(k + 1, -h, 0.02), CONL, 1, s0);
        for (const g of [-1, 1]) { const o = at(k, g * (h + 0.6)), hit = decks.hit(o[0], o[2], 1.2, d => !d.tunnel); if (hit && Math.abs(hit.y - y) < 1.4) continue; if (Math.hypot(mx - 320, mz - 208) > 21) railing(S, [at(k, g * (h - 0.06)), at(k + 1, g * (h - 0.06))], 1.1, RAILC, 2.4); /* white bridge over the Mrtvi kanal: glass balustrade from props */ }
        if (srf && srf !== 'road' && y - gy > 2.4 && k % 7 === 3) { const L = P[k + 1][3] - s0 || 1; co.box(mx, gy - 0.5, mz, 0.22, y - 0.38 - gy + 0.5, 0.3, (P[k + 1][0] - P[k][0]) / L, (P[k + 1][2] - P[k][2]) / L, CON); }
      }
      if (any) count++;
    } void noise; return count;
  }
}
