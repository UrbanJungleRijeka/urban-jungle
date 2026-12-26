// Railway viaduct in pale squared stone at the foot of the Trsat stairs: a tall narrow arch over the steps, a wide one over the path beside them.
// The rails, their bed and the girders are drawn by the streets module; this puts the masonry around them. Heights: top of the bed measured along the line.
import { frame, shift, arc } from './kit.js';
const PI = Math.PI;
export const VIJADUKT = { C: [522.6, -48.4], d: [-0.574, -0.819], s0: -6.6, s1: 11.9 }; // s = metres along the rails from the crossing, towards the river

export function vijadukt(K) {
  const { C, d, s0, s1 } = VIJADUKT, n = [0.819, -0.574], G = K.G, b = K.b('trsat-vijadukt'), HW = 2.9, SK = 0.2827, ST = '#aba491', DR = '#b3ac9a', DK = '#8f8878'; b.flood = (x, y) => Math.max(0, 0.55 - 0.07 * (y - 11.5));
  const bed = s => 18.16 - 0.063 * s, P = (s, y, w) => [C[0] + d[0] * s + n[0] * w, y, C[1] + d[1] * s + n[1] * w], xz = (s, w) => { const p = P(s, 0, w); return [p[0], p[2]]; };
  const A = [{ s: 0, w: 3.3, spr: 14.5, k: SK }, { s: 5.3, w: 4.4, spr: 14.0, k: 0 }], V1 = 16.85; // openings, measured on the axis
  for (const e of [1, -1]) { // east face looks up the stairs, west face to the street
    const w = e * HW, L = e > 0 ? s0 : s1, R = e > 0 ? s1 : s0, F = frame(xz(L, w), xz(R, w), 0), W = F.W, U = s => e > 0 ? s - s0 : s1 - s, S = u => e > 0 ? s0 + u : s1 - u, low = (a, c) => { let y = 1e9; for (let k = 0; k <= 6; k++) { const p = F(a + (c - a) * k / 6, 0, 0.3); y = Math.min(y, G.heightAt(p[0], p[2])); } return y - 0.8; };
    const O = A.map(o => ({ ...o, u: U(o.s + o.k * w) })).sort((p, q) => p.u - q.u), cut = [0, (O[0].u + O[0].w / 2 + O[1].u - O[1].w / 2) / 2, W];
    O.forEach((o, i) => { const v0 = low(cut[i], cut[i + 1]); b.set('ashlar', ST, false); b.cell(F, cut[i], cut[i + 1], v0, V1, { uc: o.u, v: v0 + 0.02, w: o.w, h: o.spr + o.w / 2 - v0 - 0.02, arch: 1, depth: 0.02, none: true, door: true, seg: 24 });
      // arch ring: cut voussoirs, every other one longer; imposts
      const nv = o.w > 4 ? 21 : 13, r = o.w / 2; for (let k = 0; k < nv; k++) { const key = k === nv >> 1, a0 = PI - PI * k / nv, a1 = PI - PI * (k + 0.985) / nv; b.set('rustic', DR, false); b.tone = 0.15 + 0.7 * ((k * 37 + i * 11) % 13) / 13; b.band(F, arc(o.u, o.spr, r, r, 2, a0, a1), (o.w > 4 ? 0.8 : 0.56) + 0.05 * ((k * 5) % 3), 0, key ? 0.075 : 0.055); } b.tone = 0.5; // fan of long rough blocks, one even ring
      });
    // rock-faced piers up to the imposts
    for (const [a, c, t] of [[0, O[0].u - O[0].w / 2, O[0].spr], [O[0].u + O[0].w / 2, O[1].u - O[1].w / 2, Math.min(O[0].spr, O[1].spr)], [O[1].u + O[1].w / 2, W, O[1].spr]]) { const y = low(a, c); b.set('rustic', '#a29b89', false); b.box(F, a, c, y, t, 0, 0.055, false); b.drip(F, a, c, t - 0.1, 2.4, 0.9, 0.07, 0.55); for (let u = a; u < c - 0.2; u += 1.4) b.splash(F, u, Math.min(c, u + 1.4), b.over(F, u + 0.6, 1) - 0.05, 0.9, 0.8, 0.07); }
    // wall head following the rails, string course, parapet with coping
    const top = u => bed(S(u)), Z = (u, v, q) => F(u, v + top(u), q); b.set('ashlar', ST, false); b.face([F(0, V1, 0), F(W, V1, 0), F(W, top(W) - 0.05, 0), F(0, top(0) - 0.05, 0)]);
    b.set('dress', DR, false); for (const [y0, y1, o0] of [[-0.42, -0.3, 0.1], [-0.3, -0.12, 0.2]]) b.box(Z, 0, W, y0, y1, -0.05, o0, true); const N = Math.round(W / 1.25); for (let k = 0; k < N; k++) { b.set('dress', DR, false); b.box(Z, W * k / N + 0.006, W * (k + 1) / N - 0.006, -0.12, 0.06, -0.3, 0.3, true, true); b.set('paint', '#2c3130', false); const u = W * (k + 0.5) / N; b.box(Z, u - 0.03, u + 0.03, 0.06, 1.12, -0.03, 0.03, true, true); if (!k) for (const v of [0.56, 1.08]) b.box(Z, 0, W, v, v + 0.05, -0.025, 0.025, true, true); }
    for (let u = 0.7; u < W - 1; u += 1.9) { b.drip(Z, u, u + 0.9 + 0.3 * ((u * 7 | 0) % 3), -0.42, 1.6 + 0.7 * ((u * 5 | 0) % 4), 0.95, 0.018, (u * 3 | 0) % 2 ? 0.75 : 0); }
    b.drip(Z, 0, W, -0.42, 1.7, 0.95); for (const o of O) b.drip(F, o.u - 0.5, o.u + 0.5, o.spr + o.w / 2 - 0.02, 0.4, 0.4, 0.1);
    b.set('dress', DK, true); for (const u of [O[0].u + O[0].w / 2 + 0.7, O[1].u + O[1].w / 2 + 0.7]) if (u < W - 0.3) b.box(F, u - 0.07, u + 0.07, V1 - 0.5, V1 - 0.36, 0, 0.16); b.set(null, null, false);
  }
  // skewed barrels: jambs and vault run with the stairs, not square to the rails
  for (const o of A) { const r = o.w / 2, gy = Math.min(...[-1, 0, 1].map(k => { const p = xz(o.s + o.k * HW * k, HW * k); return G.heightAt(p[0], p[1]); })) - 0.9, Q = [[-r, gy], ...arc(0, o.spr, r, r, 24), [r, gy]], M = 4; b.set('ashlar', o.k ? '#8b8474' : '#9c9584', false);
    for (let j = 0; j < M; j++) { const w0 = -HW + 2 * HW * j / M, w1 = -HW + 2 * HW * (j + 1) / M, at = (q, w) => P(o.s + q[0] + o.k * w, q[1], w); for (let i = 0; i < Q.length - 1; i++) b.face([at(Q[i], w0), at(Q[i], w1), at(Q[i + 1], w1), at(Q[i + 1], w0)].reverse()); }
    for (const m of [-1, 1]) for (const k of [0]) { void k; const J = m > 0 ? frame(xz(o.s + m * r - o.k * HW, -HW), xz(o.s + m * r + o.k * HW, HW), 0) : frame(xz(o.s + m * r + o.k * HW, HW), xz(o.s + m * r - o.k * HW, -HW), 0); b.drip(J, 0.3, J.W - 0.3, o.spr - 0.3, 1.9, 0.9); } }
  // ends of the masonry
  for (const [s, k] of [[s0, 1], [s1, 0]]) { const E = k ? frame(xz(s, -HW), xz(s, HW), 0) : frame(xz(s, HW), xz(s, -HW), 0), g = Math.min(G.heightAt(...xz(s, -HW)), G.heightAt(...xz(s, HW))) - 0.9; b.set('ashlar', ST, false); b.rect(E, 0, E.W, g, bed(s) - 0.75); }
  const piers = [[s0, A[0].s - A[0].w / 2, 0, SK], [A[0].s + A[0].w / 2, A[1].s - A[1].w / 2, SK, 0], [A[1].s + A[1].w / 2, s1, 0, 0]]; for (const [a, c, ka, kc] of piers) { const q = [xz(a - ka * HW, -HW), xz(c - kc * HW, -HW), xz(c + kc * HW, HW), xz(a + ka * HW, HW)]; K.C.addRing(q, 9, 18.8, 'building'); }
  // foot of the stairs: ball posts and spiked fence on the right (the handrail on the left belongs to the streets module)
  const t = [0.632, -0.776], rt = [0.776, 0.632], T0 = [516.2, -40.6], at = (l, q) => [T0[0] + t[0] * l + rt[0] * q, T0[1] + t[1] * l + rt[1] * q], hy = (l, q) => { const p = at(l, q); return G.heightAt(p[0], p[1]); };
  const posts = [0.2, 3.3, 6.4]; posts.forEach((l, i) => { const p = at(l, 1.7), y = hy(l, 1.7), f = frame([p[0] - rt[0] * 0.5, p[1] - rt[1] * 0.5], [p[0] + rt[0] * 0.5, p[1] + rt[1] * 0.5], y); b.set('dress', '#bdb6a4', false); b.box(f, 0.24, 0.76, -0.6, 0.3, -0.26, 0.26, false, true); b.set('rustic', '#b9b29f', false); b.box(f, 0.28, 0.72, 0.3, 1.45, -0.22, 0.22, false, true); b.set('dress', DR, false); b.box(f, 0.22, 0.78, 1.45, 1.6, -0.28, 0.28, true, true); b.ball(p[0], y + 1.82, p[1], 0.22, 12); K.C.addCircle(p[0], p[1], 0.3, y - 1, y + 2, 'wall');
    if (i === posts.length - 1) return; const l1 = posts[i + 1], a = at(l + 0.26, 1.7), c = at(l1 - 0.26, 1.7), ya = hy(l, 1.7), yc = hy(l1, 1.7), H = frame(a, c, 0), g = (u, v, w) => H(u, v + ya + (yc - ya) * u / H.W, w); b.set('rubble', '#b3ab98', false); b.box(g, 0, H.W, -0.6, 0.45, -0.18, 0.18, false, true); b.set('dress', '#bdb6a4', false); b.box(g, 0, H.W, 0.45, 0.55, -0.22, 0.22, true, true); b.set('paint', '#23282a', false); for (const v of [0.68, 1.28]) b.box(g, 0, H.W, v, v + 0.04, -0.02, 0.02, true, true);
    b.set('paint', '#23282a', true); const m = Math.round(H.W / 0.13); for (let k = 1; k < m; k++) { const u = H.W * k / m; b.box(g, u - 0.011, u + 0.011, 0.55, 1.42, -0.011, 0.011, false, true); b.poly(g, [[u - 0.028, 1.42], [u + 0.028, 1.42], [u, 1.56]], -0.008, 0.008); } b.set(null, null, false); K.C.addSegment(a[0], a[1], c[0], c[1], ya - 1, ya + 1.6, 'wall'); });
  K.done(b);
}
