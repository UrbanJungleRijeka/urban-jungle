// Two places on circuit r05: the long white halls in Vodovodna (two outlines, one row) and the teal glass office block in Ružićeva. Heights are metres above the sea.
import { Builder, edge, offset, arc } from './kit.js';
const PI = Math.PI, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const span = (K, F, a, e) => { let lo = 1e9, hi = -1e9; for (let k = 0; k <= 6; k++) { const p = F(a + (e - a) * k / 6, 0, 0.6), y = K.G.heightAt(p[0], p[2]); lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lo, hi]; };

/** one high storey, rough stone foot, tall steel windows with brick over them, tiled roof on wide timber eaves. Q = back north, front north, front south, back south */
function hala(K, b, Q, { E, RI, top, sill, open, low = 0 }) {
  const WH = '#d9d5c9', L = Builder.level;
  Q.forEach((_, i) => { const F = edge(Q, i, 0), W = F.W, n = Math.max(1, Math.round(W / 4.3)), s = W / n;
    if (!open.includes(i)) { b.set('plaster', WH, false); b.rect(F, 0, W, span(K, F, 0, W)[0] - 1, E); }
    else for (let j = 0; j < n; j++) { const a = s * j, e = a + s, u = a + s / 2, [lo, hi] = span(K, F, a, e), foot = hi + 1.35, v = Math.max(hi + 1.9, sill.find(q => q >= hi + 1.9) ?? 0), h = top - v, w = 2.3; b.set('plaster', WH, false); b.tone = 0.5;
      if (h < 1.7) b.rect(F, a, e, lo - 1, E); else { const rise = w / 2 * 0.3;
        b.cell(F, a, e, lo - 1, E, { uc: u, v, w, h, arch: 0.3, depth: 0.3, frame: '#454d4b', blind: '#0000ff', mull: 3, trans: Math.round(h / 0.75) - 1, ft: 0.05 });
        b.set('opeka', '#7a4f3b', false); b.band(F, arc(u, top - rise, w / 2 + 0.03, rise, L ? 4 : 10, PI, 0), 0.5, 0, 0.035); b.set('dress', '#a9a293', false); b.box(F, u - w / 2 - 0.14, u + w / 2 + 0.14, v - 0.16, v, 0, 0.12, true); b.drip(F, u - w / 2, u + w / 2, v - 0.16, 1.5, 0.8); }
      b.set('rubble', '#a0988a', false); b.box(F, a, e, lo - 1, foot, 0, 0.1, false); b.set('dress', '#aaa394', false); b.box(F, a, e, foot, foot + 0.1, 0, 0.13, false);
      if (i === 1 && j < low) { const v0 = hi + 0.3, sp = hi + 0.88, rs = 0.24, hw = 0.95, A = arc(u, sp, hw, rs, L ? 4 : 10, PI, 0); // wide low windows with bars in the stone foot, southern end of the street front (comparison agent, picture of Sep 2026: two seen, one under each large window). CHECK: the bays further north, all sizes
        b.set('glass', '#0000ff', false); b.uvPoly(F, [[u - hw, v0], [u + hw, v0], ...A.slice().reverse()], 0.105, [u - hw, v0, u + hw, sp + rs]); b.set('dress', '#aaa394', false); b.band(F, A, 0.16, 0.1, 0.17); for (const m of [-1, 1]) b.box(F, u + m * (hw + 0.07) - 0.07, u + m * (hw + 0.07) + 0.07, v0, sp, 0.1, 0.17, false); b.box(F, u - hw - 0.16, u + hw + 0.16, v0 - 0.1, v0, 0.1, 0.2, false);
        b.set('paint', '#2c2f2e', true); for (let q = -3; q <= 3; q++) { const x = q * 0.24; b.box(F, u + x - 0.012, u + x + 0.012, v0, sp + rs * Math.sqrt(1 - (x / hw) ** 2), 0.115, 0.14, false); } b.box(F, u - hw, u + hw, sp - 0.14, sp - 0.115, 0.115, 0.145, false); b.set(null, null, false); }
      b.drip(F, a, e, E - 0.25, 1.5, 0.6); }
    if (i === 1) for (const u of [0.35, W - 0.35]) b.pipe(F, u, span(K, F, Math.max(0, u - 0.5), Math.min(W, u + 0.5))[1], E - 0.2, 0.2); });
  for (const i of [0, 2]) { const F = edge(Q, i, 0); b.set('plaster', WH, false); b.face([F(0, E, 0), F(F.W, E, 0), F(F.W / 2, E + RI, 0)]); }
  // roof: ridge along the road, 1.1 m of eaves on rafters
  const O = offset(Q, 1.1), k = RI / (Math.hypot(Q[0][0] - Q[1][0], Q[0][1] - Q[1][1]) / 2), ye = E - 1.1 * k, N = mid(O[0], O[1]), S = mid(O[2], O[3]), P = (p, y) => [p[0], y, p[1]], R = E + RI, t = 0.16;
  b.set('tiles', '#9a5c44', false); b.face([P(O[2], ye), P(O[1], ye), P(N, R), P(S, R)]); b.face([P(O[0], ye), P(O[3], ye), P(S, R), P(N, R)]);
  b.set('plaster', '#5f4d3d', false); b.face([P(S, R - t), P(N, R - t), P(O[1], ye - t), P(O[2], ye - t)]); b.face([P(N, R - t), P(S, R - t), P(O[3], ye - t), P(O[0], ye - t)]);
  for (const [p, q, y0, y1] of [[O[2], O[1], ye, ye], [O[0], O[3], ye, ye], [O[3], S, ye, R], [S, O[2], R, ye], [O[1], N, ye, R], [N, O[0], R, ye]]) b.face([P(p, y0 - t), P(q, y1 - t), P(q, y1), P(p, y0)]);
  if (!L) { const F = edge(Q, 1, 0), n = Math.round(F.W / 1.1); for (let j = 0; j <= n; j++) { const u = F.W * j / n; b.box(F, u - 0.06, u + 0.06, ye - 0.3, ye - 0.05, 0, 1.0, true); } }
  b.set('tiles', '#a8664a', true); b.face([P(S, R + 0.02), P(N, R + 0.02), P(N, R + 0.12), P(S, R + 0.12)]);
}
export function halaVodovodna(K) {
  const A = K.own(1302145952), B = K.own(1302145951), a = A.ring, r = B.ring, b = K.b('hala-vodovodna', 20); b.flood = () => 0.05;
  hala(K, b, [a[1], a[2], a[3], a[4]], { E: 30.4, RI: 3.4, top: 29.1, sill: [23.8, 25.0], open: [0, 1] });
  hala(K, b, [r[0], r[1], r[2], r[3]], { E: 27.2, RI: 2.4, top: 25.9, sill: [20.7, 22.1], open: [1, 2], low: 2 });
  { const T = 34.4, ring = [a[5], a[6], a[7], a[0]]; b.set('plaster', '#cbc6b9', false); ring.forEach((_, i) => { const F = edge(ring, i, 0); b.rect(F, 0, F.W, span(K, F, 0, F.W)[0] - 1, T); }); b.set('slab', '#8d8a82', false); b.flat(ring, T - 0.02); } // plain wing dug into the hill behind
  K.C.addRing(a, 19, 30.4, 'building'); K.C.addRing(r, 15.6, 27.2, 'building'); b.set(null, null, false); K.done(b);
}

/** four storeys of teal glass that follow the bend of the street */
export function uredRuziceva(K) {
  const o = K.own(1217117594), r = o.ring, E2 = edge(r, 2, 0), Z0 = Math.round((span(K, E2, 0, E2.W)[1] + 0.19) * 10) / 10, low = Math.min(...r.map((_, i) => { const F = edge(r, i, 0); return span(K, F, 0, F.W)[0]; })), b = K.b('ured-ruziceva', Z0 - 0.9), L = Builder.level, Z = [0, 3.6, 7, 10.4, 13.8].map(v => Z0 + v), T = Z0 + 14.7, /* floors count from the ground at the entrance */ TE = ['#2b7d82', '#2f888b', '#27737a'], FR = '#1f4a4e', GR = '#a3aaa8'; b.flood = (x, y) => y < Z0 + 3.1 ? 0.2 : 0.06;
  r.forEach((_, i) => { const F = edge(r, i, 0), W = F.W, [lo, hi] = span(K, F, 0, W), k0 = i === 3 ? 4 : Z.findIndex(z => z >= hi - 0.25), n = Math.max(1, Math.round(W / 1.35)), st = L > 1 ? n : L ? 2 : 1; b.set('slab', i === 3 || i === 4 ? GR : '#59605f', false); b.rect(F, 0, W, lo - 1, i === 3 ? T : Z[k0]); if (i === 3) return;
    for (let k = k0; k < 4; k++) { const z = Z[k], y = Z[k + 1], g = z + (k ? 0.95 : 0.4); for (let j = 0; j < n; j += st) { const u0 = W * j / n, u1 = W * Math.min(n, j + st) / n; b.set('paint', TE[(j * 7 + k * 5 + i * 3) % 3], false); b.rect(F, u0, u1, z, g, 0); b.set('glass', '#0003e0', false); b.uvRect(F, u0, u1, g, y, -0.0); }
      b.set('paint', FR, true); for (let j = 0; j <= n; j++) b.box(F, W * j / n - 0.03, W * j / n + 0.03, z, y, 0, 0.07, false); for (const v of [g, y - 0.75]) b.box(F, 0, W, v - 0.03, v + 0.03, 0, 0.055, true); b.set('paint', FR, false); b.box(F, 0, W, z - 0.07, z + 0.07, 0, 0.09, true); }
    b.set('paint', TE[2], false); b.rect(F, 0, W, Z[4], T - 0.12); b.set('paint', '#c3c8c6', false); b.box(F, -0.05, W + 0.05, T - 0.12, T, -0.3, 0.12, true, true);
    if (i === 2) { const u = W * 0.45, v = Z[0]; b.set('paint', '#c3c8c6', false); b.box(F, u - 1.7, u + 1.7, v + 2.75, v + 2.93, 0, 1.0, true); b.set('paint', '#16292b', false); for (const m of [-1.05, 0, 1.05]) b.box(F, u + m - 0.05, u + m + 0.05, v, v + 2.75, 0, 0.11, false); b.box(F, u - 1.05, u + 1.05, v + 2.3, v + 2.4, 0, 0.11, true); b.set('paint', '#d5d8d6', true); for (const m of [-0.16, 0.16]) b.box(F, u + m - 0.02, u + m + 0.02, v + 0.8, v + 1.7, 0.1, 0.17, true); b.steps(F, u, 2.6, v, 0.9); } });
  b.set('slab', '#8d8a82', false); b.flat(r, T - 0.35); { const F = edge(r, 1, T - 0.35); b.set('paint', '#9aa09e', false); b.box(F, 4, 7, 0, 1.5, -6.5, -4, false, true); }
  K.C.addRing(r, low - 1.1, T, 'building'); b.set(null, null, false); K.done(b);
}