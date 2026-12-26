// Railway on stone arches: one arch over Vodovodna (r05) and the viaduct at Školjić. Rails, sleepers and ballast are drawn by the streets module; this is the masonry under and beside them.
import { Builder, arc } from './kit.js';
import { tag } from './harbour.js';
const PI = Math.PI, mix = (a, b, t) => a + (b - a) * t;

/** path: [[x, z, rail base height]]; arches: [{s, w, spr}] middle along the path, clear width, height where the round part starts */
function masonry(K, name, path, arches, { HW = 2.45, stone = '#a49b88', ring = '#b5ac98', dark = '#6f685b', mat = 'rubble', dress = 'dress', parapet = 0.85, lum = 0.05, key: KEY = 0.12, vault = mat, soot = 0.5 } = {}) {
  const b = K.b(name), G = K.G, cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1])); const L = cum[cum.length - 1]; b.flood = () => lum;
  const on = s => { let i = 0; while (i < path.length - 2 && cum[i + 1] < s) i++; const t = (s - cum[i]) / (cum[i + 1] - cum[i]), a = path[i], c = path[i + 1]; return [mix(a[0], c[0], t), mix(a[1], c[1], t), mix(a[2], c[2], t)]; }, dir = s => { const a = on(Math.max(0, s - 2)), c = on(Math.min(L, s + 2)), l = Math.hypot(c[0] - a[0], c[1] - a[1]); return [(c[0] - a[0]) / l, (c[1] - a[1]) / l]; };
  const P = (s, y, w) => { const p = on(s), d = dir(s); return [p[0] - d[1] * w, y, p[1] + d[0] * w]; }, xz = (s, w) => { const p = P(s, 0, w); return [p[0], p[2]]; }, bed = s => on(s)[2], ground = (s, w) => { const p = xz(s, w); return G.heightAt(p[0], p[1]); };
  for (const e of [1, -1]) { // the two faces
    const S = u => e > 0 ? u : L - u, F = Object.assign((u, v, w) => P(S(u), v, e * (HW + w)), { W: L }), O = arches.map(o => ({ ...o, u: S(o.s) })).sort((p, q) => p.u - q.u), cut = [0, ...O.slice(1).map((o, i) => (O[i].u + O[i].w / 2 + o.u - o.w / 2) / 2), L];
    O.forEach((o, i) => { const r = o.w / 2, a = cut[i], c = cut[i + 1], v0 = Math.min(...[0, 0.25, 0.5, 0.75, 1].map(t => ground(S(mix(a, c, t)), e * (HW + 0.3)))) - 0.7, V = o.spr + r + 0.05, n = 4;
      b.set(mat, stone, false); b.cell(F, a, c, v0, V, { uc: o.u, v: v0 + 0.02, w: o.w, h: V - 0.05 - v0 - 0.02, arch: 1, depth: 0.02, none: true, door: true, seg: 24 }); for (let k = 0; k < n; k++) { const x = mix(a, c, k / n), y = mix(a, c, (k + 1) / n); b.face([F(x, V, 0), F(y, V, 0), F(y, bed(S(y)) + 0.02, 0), F(x, bed(S(x)) + 0.02, 0)]); }
      const nv = Math.max(11, Math.round(PI * r / 0.42) | 1); for (let k = 0; k < nv; k++) { const key = k === nv >> 1, a0 = PI - PI * k / nv, a1 = PI - PI * (k + 0.96) / nv; b.set(dress, ring, false); b.tone = 0.1 + 0.8 * ((k * 37 + i * 11) % 13) / 13; b.band(F, arc(o.u, o.spr, r, r, 2, a0, a1), key ? 0.5 + KEY : k % 2 ? 0.52 : 0.42, 0, key ? KEY : 0.06); } b.tone = 0.5;
      for (const m of [-1, 1]) { const u = o.u + m * (r + 0.2); b.set(dress, ring, false); b.box(F, Math.max(0, u - 0.28), Math.min(L, u + 0.28), o.spr - 0.24, o.spr, 0, 0.09); } b.drip(F, o.u - r, o.u + r, o.spr + r + 0.5, 1.1, 0.9, 0.08); // rain from above, smoke from below
      if (!Builder.level) for (let k = 0; k < 9; k++) { const t = PI * (0.24 + 0.52 * k / 9), t1 = PI * (0.24 + 0.52 * (k + 1) / 9), x1 = o.u + Math.cos(t) * r, x0 = o.u + Math.cos(t1) * r, y = o.spr + Math.sin((t + t1) / 2) * r, U = (u, v, w) => F(o.u * 2 - u, 2 * y - v, w); for (const [w, e] of soot > 0.8 ? [[0.013, 0.46], [0.016, 0.46]] : [[0.013, 0.46]]) b.drip(U, 2 * o.u - x1, 2 * o.u - x0, y - e, 0.7 + 0.5 * ((k * 5) % 4) / 4, soot, w); } });
    // string course, parapet with coping, following the rails
    const Z = Object.assign((u, v, w) => F(u, v + bed(S(u)), w), { W: L }), N = Math.max(2, Math.round(L / 1.4)); for (let k = 0; k < N; k++) { const x = L * k / N, y = L * (k + 1) / N; b.set(dress, ring, false); b.box(Z, x, y, -0.2, 0.0, -0.05, 0.1, true); b.set(mat, stone, false); b.box(Z, x, y, 0, parapet, -0.05, 0.05, false, true); b.set(dress, ring, false); b.box(Z, x + 0.008, y - 0.008, parapet, parapet + 0.14, -0.1, 0.11, true, true); if (k % 2 === 0) b.drip(Z, x, y, -0.2, 1.5, 0.9, 0.012); }
  }
  // vaults and jambs, dark with soot
  for (const o of arches) { const r = o.w / 2, gy = Math.min(ground(o.s - r, 0), ground(o.s + r, 0), ground(o.s, HW), ground(o.s, -HW)) - 0.7, Q = [[-r, gy], [-r, o.spr - 0.9], ...arc(0, o.spr, r, r, Builder.level ? 10 : 24), [r, o.spr - 0.9], [r, gy]], M = Builder.level ? 1 : 4; b.set(vault, dark, false); for (let j = 0; j < M; j++) { const w0 = mix(-HW, HW, j / M), w1 = mix(-HW, HW, (j + 1) / M), at = (q, w) => P(o.s + q[0], q[1], w); for (let i = 0; i < Q.length - 1; i++) b.face([at(Q[i + 1], w0), at(Q[i + 1], w1), at(Q[i], w1), at(Q[i], w0)]); } }
  // solid piers between the openings, up to the parapet; their ends are closed
  const cutS = [0, ...arches.slice().sort((p, q) => p.s - q.s).flatMap(o => [o.s - o.w / 2, o.s + o.w / 2]), L]; for (let i = 0; i < cutS.length; i += 2) { const a = cutS[i], c = cutS[i + 1]; if (c - a < 0.1) continue; const q = [xz(a, -HW), xz(c, -HW), xz(c, HW), xz(a, HW)]; K.C.addRing(q, Math.min(ground(a, 0), ground(c, 0)) - 1, bed((a + c) / 2) + parapet, 'wall'); }
  // guard stones at the corners: round, flush with the jamb, so a touch slides off
  for (const o of arches) for (const m of [-1, 1]) for (const e of [-1, 1]) { const s = o.s + m * (o.w / 2 + 0.3), p = xz(s, e * (HW + 0.05)), g = ground(s, e * (HW + 0.05)); b.set(dress, ring, false); b.lathe(p[0], g - 0.4, p[1], [[0.3, 0], [0.3, 0.95], [0.25, 1.2], [0.14, 1.32], [0, 1.36]], Builder.level ? 6 : 12); K.C.addCircle(p[0], p[1], 0.3, g - 0.5, g + 1.0, 'wall'); }
  for (const [s, k] of [[0, 1], [L, 0]]) { b.set(mat, stone, false); const g = Math.min(ground(s, -HW), ground(s, HW)) - 0.7, q = [P(s, g, -HW), P(s, g, HW), P(s, bed(s), HW), P(s, bed(s), -HW)]; b.face(k ? q : q.reverse()); }
  return { b, P, on, L, HW };
}

export function lukVodovodna(K) { // one lane wide, squared stone, dark and tagged inside
  const m = masonry(K, 'luk-vodovodna', [[330.94, -173.82, 21.5], [325.83, -174.76, 22], [320.73, -175.69, 22], [315.62, -176.63, 22]], [{ s: 8.22, w: 7.0, spr: 17.0 }], { mat: 'rustic', vault: 'ashlar', stone: '#aca38f', ring: '#c4bca8', dark: '#787162', key: 0.24, soot: 0.95 }), { b, P } = m, r = 3.5, s = 8.22;
  for (const [u, y, z, w, o] of [[-1.7, 16.2, 0.5, 'GAT', { col: '#c9ccd0', t: 0.09 }], [0.2, 15.9, 0.6, 'BURA', { col: '#2f4f86', fill: '#a9b9c9' }]]) tag(b, (q, v, d) => P(s - r + d, v, -q), u, y, z, w, { w: 0.015, ...o });
  for (const [u, y, z, w, o] of [[-2.0, 16.6, 0.45, 'SIDRO', { col: '#8c2f2a', t: 0.09 }]]) tag(b, (q, v, d) => P(s + r - d, v, q), u, y, z, w, { w: 0.015, ...o });
  K.done(b);
}
/** four large round arches between the embankment and the river; two of them stand over service roads */
export function vijaduktSkoljic(K) {
  const m = masonry(K, 'vijadukt-skoljic', [[446.28, -125.59, 11.49], [451.14, -122.43, 11.41], [456.0, -119.26, 11.37], [460.23, -115.91, 11.42], [464.46, -112.56, 11.54], [468.69, -109.22, 11.75], [472.92, -105.87, 12.04], [476.67, -102.23, 12.41]], [8.1, 16.5, 24.9, 33.3].map(s => ({ s, w: 6.6, spr: 7.2 })), { stone: '#b3aa96', ring: '#c4bba6', dark: '#7d7567' }), { b, P, HW } = m;
  for (const [u, y, z, w, o] of [[11.4, 6.2, 0.5, 'VAL', { col: '#23262b', t: 0.09 }], [28.2, 6.0, 0.42, 'RIBA', { col: '#7a1f22', t: 0.09 }]]) tag(b, (q, v, d) => P(q, v, HW + d), u, y, z, w, { w: 0.02, ...o });
  K.done(b);
}