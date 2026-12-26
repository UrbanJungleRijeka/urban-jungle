// Two shop pavilions in front of the church of St Nicholas and the railing of its forecourt. Outlines and both shops (Mlinar, Kuća Zelenog Čaja) are from OpenStreetMap; every height and width is our own choice, made to fit the description: one high storey, pale wide cornice with a reddish-brown underside, stone pillars with a bronze wreath, dark green steel shop fronts, a rounded corner.
import { Builder, edge, frame, shift, STRING } from './kit.js';
import { tag } from './harbour.js';
const PI = Math.PI, GREEN = '#24392f', STONE = '#bfa596', PALE = '#d9d3c5', BROWN = '#7d4c3a', BRONZE = '#6f5a33', IRON = '#1f2324', GREY = '#8d8a83';
const HT = 4.4, B0 = 2.9, B1 = 3.36, OUT = 1.0; // underside of the cornice, dark green band from B0 to B1, small panes above it, overhang

/** corner i of the ring as a quarter round of radius R in n pieces */
function rounded(r, i, R, n) {
  const p = r[i], a = r[(i + r.length - 1) % r.length], c = r[(i + 1) % r.length], U = q => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; }, A = U(a), C = U(c), th = Math.acos(A[0] * C[0] + A[1] * C[1]), t = R / Math.tan(th / 2), k = R / Math.sin(th / 2), l = Math.hypot(A[0] + C[0], A[1] + C[1]), m = [p[0] + (A[0] + C[0]) / l * k, p[1] + (A[1] + C[1]) / l * k];
  const f = Math.atan2(p[1] + A[1] * t - m[1], p[0] + A[0] * t - m[0]); let d = Math.atan2(p[1] + C[1] * t - m[1], p[0] + C[0] * t - m[0]) - f; d = Math.atan2(Math.sin(d), Math.cos(d)); return Array.from({ length: n + 1 }, (_, j) => [m[0] + Math.cos(f + d * j / n) * R, m[1] + Math.sin(f + d * j / n) * R]);
}
/** moulding along an open line of ring points; both ends are cut off square, so nothing reaches over to the neighbours */
function along(b, L, y, pts, cap = true) {
  const N = L.map((p, i) => { const g = (a, c) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]); return [(c[1] - a[1]) / l, -(c[0] - a[0]) / l]; }, u = i ? g(L[i - 1], p) : g(p, L[1]), v = i < L.length - 1 ? g(p, L[i + 1]) : u, k = 1 + u[0] * v[0] + u[1] * v[1]; return [(u[0] + v[0]) / k, (u[1] + v[1]) / k]; }), F0 = edge([L[0], L[1]], 0, 0), t = F0(0, 0, 1), o = F0(0, 0, 0), s = N[0][0] * (t[0] - o[0]) + N[0][1] * (t[2] - o[2]) > 0 ? 1 : -1, P = (i, q) => [L[i][0] + N[i][0] * s * q[0], y + q[1], L[i][1] + N[i][1] * s * q[0]];
  for (let i = 0; i < L.length - 1; i++) for (let k = 0; k < pts.length - 1; k++) b.face([P(i + 1, pts[k]), P(i, pts[k]), P(i, pts[k + 1]), P(i + 1, pts[k + 1])]);
  if (cap) for (const [i, j] of [[0, 1], [L.length - 1, L.length - 2]]) { const q = [[0, pts[0][1]], ...pts].map(p => P(i, p)), g = [L[i][0] - L[j][0], L[i][1] - L[j][1]], u = [q[1][0] - q[0][0], q[1][2] - q[0][2]]; b.face(u[1] * g[0] - u[0] * g[1] < 0 ? q : q.reverse()); }
}
function pillar(b, F, a, e, wreath) {
  b.set('dress', STONE, false); b.box(F, a, e, -1, HT, -0.1, 0.16, false); b.set('dress', GREY, false); b.box(F, a - 0.02, e + 0.02, -1, 0.42, 0, 0.2, false); if (Builder.level || !wreath) return;
  const u = (a + e) / 2, v = HT - 0.62; b.set('paint', BRONZE, false); b.arch(F, u, v, 0.13, 0.075, 0.16, 0.2, 12, PI, -PI); for (let k = 0; k < 10; k++) { const t = PI * 2 * k / 10, p = F(u + Math.cos(t) * 0.168, v + Math.sin(t) * 0.168, 0.2); b.ball(p[0], p[1], p[2], 0.034, 5); } for (const m of [-1, 1]) b.poly(F, [[u + m * 0.02 - 0.03, v - 0.4], [u + m * 0.02 + 0.03, v - 0.4], [u + 0.03, v - 0.19], [u - 0.03, v - 0.19]].map(([x, y]) => [x + (y < v - 0.3 ? m * 0.07 : 0), y]), 0.16, 0.18);
}
/** glazed bay between two pillars: big panes, dark green band (with the name), two rows of small panes */
function bay(b, F, a, e, k, door, key) {
  b.set('paint', GREEN, false); b.cell(F, a, e, -1, B0, { uc: (a + e) / 2, v: 0.04, w: e - a - 0.08, h: B0 - 0.1, depth: 0.16, shop: { k, c: GREEN, r: 0.3, door, m: e - a > 2.4 ? 1 : 0 } });
  b.set('paint', GREEN, false); b.box(F, a, e, B0, B1, -0.1, 0.06, true); b.set('glass', '#000000', false); b.uvRect(F, a, e, B1, HT, -0.07); b.set('paint', GREEN, false); const n = Math.max(1, Math.round((e - a) / 0.62)), st = Builder.level ? Math.max(1, n >> 1) : 1, h = HT - B1; if (Builder.level < 2) { for (let j = 0; j <= n; j += st) { const u = a + 0.03 + (e - a - 0.06) * j / n; b.box(F, u - 0.03, u + 0.03, B1, HT, -0.07, 0.0, false); } b.box(F, a, e, B1 + h / 2 - 0.025, B1 + h / 2 + 0.025, -0.07, -0.01, true); }
  if (key) b.fascia(shift(F, 0, 0, 0.03), (a + e) / 2, B0 + 0.02, e - a - 0.1, B1 - B0 - 0.04, key, '!#eee6d2', 0.9);
}
/** tea shop: a dresser with rows of tins and packets fills both side windows, the door between them has a wooden lower half. Our own invention, no real brands */
function teaShelves(b, F, a, e) {
  if (Builder.level) return; const uc = (a + e) / 2, w = e - a - 0.08, x0 = uc - w / 2, x1 = uc + w / 2, bot = Math.max(0.04, b.over(F, uc, w) + 0.03), dw = Math.min(1.05, w * 0.6), lo = bot + 0.37, hi = Math.min(bot + 2.33, B0 - 0.2), rows = 4, h = (hi - lo) / rows, W0 = -0.155, TIN = ['#2f5b43', '#b08a3a', '#1f2a2a', '#d9cda8', '#8a3b2c', '#5c7f5a', '#33506a', '#c9a85c'], fl = b.flood; let q = 7; const rnd = () => (q = q * 48271 % 2147483647) / 2147483647; b.flood = () => 0.7;
  for (const [p, r] of [[x0 + 0.07, uc - dw / 2 - 0.01], [uc + dw / 2 + 0.01, x1 - 0.07]]) {
    b.set('paint', '#5a4230', false); b.rect(F, p, r, lo - 0.05, hi, W0); for (let k = 0; k <= rows; k++) b.box(F, p, r, lo + h * k - 0.028, lo + h * k, W0, -0.035, true);
    for (let k = 0; k < rows; k++) for (let u = p + 0.03, s = 0; u < r - 0.12; s++) {
      const y = lo + h * k, round = (k + s) % 3 === 0, d = round ? 0.1 : 0.09 + 0.05 * rnd(), t = h * (round ? 0.45 : 0.42 + 0.3 * rnd()), c = TIN[(k * 3 + (s >> 1)) % TIN.length]; if (u + d > r - 0.02) break;
      if (round) { const o = F(u + d / 2, y, -0.098); b.set('paint', c, true); b.lathe(o[0], o[1], o[2], [[d / 2, 0], [d / 2, t * 0.82]], 8); b.set('paint', '#c8b87e', true); b.lathe(o[0], o[1], o[2], [[d / 2 + 0.004, t * 0.8], [d / 2 + 0.004, t], [0, t]], 8); } else { b.set('paint', c, true); b.box(F, u, u + d, y, y + t, W0, -0.055, false, true); b.set('paint', '#e6ddc4', true); b.rect(F, u + 0.015, u + d - 0.015, y + t * 0.3, y + t * 0.62, -0.053); }
      u += d + 0.018 + 0.03 * rnd(); }
  }
  b.flood = fl; b.set('paint', GREEN, false); b.box(F, uc - dw / 2 + 0.09, uc + dw / 2 - 0.09, bot + 0.2, bot + 1.12, W0, -0.075, true);
}
/** L = the open line of ring points along the street, bays per piece from cfg(i, F) -> {n, k(j), door(j), key(j)} */
function pavilion(K, id, name, ring, from, to, cfg) {
  const b = K.b(name), L = ring.slice(from, to + 1), low = Math.min(...L.map(p => K.G.heightAt(p[0], p[1]))), Y = low + 0.04, top = HT + 0.62; b.flood = () => 0.12;
  ring.forEach((_, i) => {
    const F = edge(ring, i, Y), W = F.W; if (i >= from && i < to) { const c = cfg(i - from, F), s = W / c.n, h = c.arc ? 0.09 : 0.32; for (let j = 0; j < c.n; j++) { bay(b, F, s * j + h, s * (j + 1) - h, c.k(j), c.door(j), c.key(j)); if (c.tea) teaShelves(b, F, s * j + h, s * (j + 1) - h); } for (let j = 0; j <= c.n; j++) { const u = s * j; if (c.arc) { b.set('paint', GREEN, false); b.box(F, Math.max(0, u - h), Math.min(W, u + h), -1, HT, -0.1, 0.03, false); } else pillar(b, F, Math.max(0, u - h), Math.min(W, u + h), j > 0 && j < c.n || W < 6); } return; }
    b.set('plaster', '#b7ab99', false); b.rect(F, 0, W, -1.2, top); if (W > 3) { b.set('plaster', PALE, false); b.prof(F, 0, W, top - 0.26, STRING(0.1, 0.26)); b.splash(F, 0, W, b.over(F, W / 2, W) - 0.05, 0.6, 0.8); if (!Builder.level) for (let u = 2.5; u < W - 1; u += 5) { b.set('paint', '#4e534f', false); b.box(F, u - 0.45, u + 0.45, 2.9, 3.6, 0, 0.05, true); b.set('paint', '#20262a', false); b.box(F, u - 0.38, u + 0.38, 2.97, 3.53, 0.02, 0.055, false); b.drip(F, u - 0.45, u + 0.45, 2.88, 0.8, 0.7); } } });
  b.set('plaster', BROWN, false); along(b, L, Y + HT, [[0, 0], [OUT, 0]], false); b.set('plaster', PALE, false); along(b, L, Y + HT, [[OUT, 0], [OUT, 0.42], [OUT + 0.07, 0.46], [OUT + 0.07, 0.56], [0, 0.62]]);
  b.set('plaster', '#8b877e', false); b.flat(ring, Y + top); if (Builder.level < 2) { const F = edge(ring, to - 1, Y + top); b.set('paint', '#a9aba6', false); for (const u of [3.2, 11.5, 20.5]) if (u < F.W - 2 && ring.length > 6) b.box(F, u, u + 1.1, 0, 0.75, -3.4, -2.4, false, true); }
  K.C.addRing(ring, Y - 1, Y + top, 'building'); K.done(b); void id;
}
export function paviljoni(K) {
  const A = K.own(781769392, null), B = K.own(781769391, null);
  if (A) { const q = rounded(A.ring, 1, 2.2, 5), r = [A.ring[0], ...q, ...A.ring.slice(2)], N = q.length; // west end, round corner, long front
    const kinds = [10, 6, 2, 2, 8, 9, 3, 1]; pavilion(K, 781769392, 'paviljon-mlinar', r, 0, N + 1, (i, F) => i === 0 ? { n: 1, k: () => 1, door: () => null, key: () => null } : i < N ? { n: 1, arc: true, k: () => 1, door: () => null, key: () => null } : { n: Math.round(F.W / 4.4), k: j => kinds[j % 8], door: j => j % 2 ? 1 : -1, key: (j) => j === Math.round(F.W / 4.4) - 1 ? 'mlinar' : null }); }
  if (B) pavilion(K, 781769391, 'paviljon-caj', B.ring, 1, 2, () => ({ n: 1, k: () => 6, door: () => 0, key: () => 'caj', tea: true }));
  if (A && B) ograda(K, A.ring[0], B.ring[2]);
}
/** railing of the forecourt from pavilion to pavilion: wrought iron between heavy grey stone pillars on a stone base, double gate in the middle. 2.4 m high, our own choice */
function ograda(K, p, q) {
  let F = frame(p, q, 0); { const c = F(F.W / 2, 0, 1), d = F(F.W / 2, 0, 0); if (c[0] > d[0]) F = frame(q, p, 0); } // w towards the street (west)
  const b = K.b('ograda-nikola'), W = F.W, L = Builder.level, GT = 1.35, PH = 2.4, PW = 0.3, y = u => { const g = F(u, 0, 0); return K.G.heightAt(g[0], g[2]); }, c = W / 2, posts = [PW + 0.02, (PW + c - GT - PW) / 2, c - GT - PW, c + GT + PW, W - (PW + c - GT - PW) / 2, W - PW - 0.02]; b.flood = null;
  for (const u of posts) { const g = y(u); b.set('dress', GREY, false); b.box(F, u - PW, u + PW, g - 0.6, g + PH - 0.2, -PW, PW, false, true); b.box(F, u - PW - 0.07, u + PW + 0.07, g - 0.6, g + 0.35, -PW - 0.07, PW + 0.07, false, true); b.box(F, u - PW - 0.09, u + PW + 0.09, g + PH - 0.2, g + PH, -PW - 0.09, PW + 0.09, true, true); if (L < 2) { const m = F(u, g + PH, 0); b.lathe(m[0], m[1], m[2], [[0.36, 0], [0.05, 0.2]], 4, { phase: PI / 4 + Math.atan2(F(1, 0, 0)[2] - F(0, 0, 0)[2], F(1, 0, 0)[0] - F(0, 0, 0)[0]), smooth: false }); } }
  const grid = (a, e, v0, h, bow) => { const g = Math.max(y(a), y(e)), n = Math.max(2, Math.round((e - a) / (L ? 0.5 : 0.13))); b.set('paint', IRON, false); for (const v of [v0, h - 0.32]) b.box(F, a, e, g + v, g + v + 0.045, -0.022, 0.022, true, true); if (L > 1) return; for (let k = 0; k <= n; k++) { const u = a + (e - a) * k / n, t = g + h + (bow ? 0.22 * Math.sin(PI * k / n / 1) : 0); b.box(F, u - 0.011, u + 0.011, g + v0, t - 0.1, -0.011, 0.011, false, true); if (!L) b.poly(F, [[u - 0.028, t - 0.1], [u + 0.028, t - 0.1], [u, t]], -0.008, 0.008); if (!L && k < n && k % 2) b.arch(F, u + (e - a) / n / 2, g + h - 0.55, 0.05, 0.014, -0.008, 0.008, 8, PI, -PI); } };
  for (const [i, j] of [[0, 1], [1, 2], [3, 4], [4, 5]]) { const a = posts[i] + PW, e = posts[j] - PW, g0 = Math.min(y(a), y(e)), g1 = Math.max(y(a), y(e)); b.set('dress', GREY, false); b.box(F, a, e, g0 - 0.6, g1 + 0.55, -0.2, 0.2, false, true); b.box(F, a, e, g1 + 0.55, g1 + 0.65, -0.25, 0.25, true, true); grid(a, e, 0.7, 2.2); }
  grid(c - GT, c - 0.02, 0.1, 2.1, 1); grid(c + 0.02, c + GT, 0.1, 2.1, 1); b.set('paint', IRON, false); for (const u of [c - GT + 0.03, c - 0.045, c + 0.045, c + GT - 0.03]) b.box(F, u - 0.03, u + 0.03, y(c) + 0.05, y(c) + 2.05, -0.03, 0.03, false, true); if (!L) { b.set('paint', BRONZE, false); b.box(F, c - 0.12, c + 0.12, y(c) + 1.02, y(c) + 1.2, 0.03, 0.05, true, false); }
  { const a = F(0, 0, 0), e = F(W, 0, 0); K.C.addSegment(a[0], a[2], e[0], e[2], Math.min(y(0), y(W)) - 0.5, Math.max(y(0), y(W)) + PH, 'wall'); } for (const u of posts) { const g = F(u, 0, 0); K.C.addCircle(g[0], g[2], PW, y(u) - 0.5, y(u) + PH, 'wall'); }
  K.done(b);
}

/** hut 1304924955 beside Ulica Franje Račkoga, behind the crash barrier: one storey, grey render, pitched roof with grey-brown tiles; towards the road one door and one tall opening with a dark red-brown shutter and a grille, an air unit between them; in the gable towards the rock a bricked-up window, tags (comparison agent, Sep 2026). CHECK, own choice: heights, sizes, which opening is on the left */
export function kucaRackoga(K) {
  const o = K.own(1304924955, null); if (!o) return; const r = o.ring, Y = 52.25, H = 2.75, C = '#a29f97', b = K.b('kuca-rackoga'); b.flood = null;
  r.forEach((_, i) => { const F = edge(r, i, Y), W = F.W, front = i === 2, gable = i % 2 === 1; b.set('plaster', C, false);
    if (front) { const s = W / 3; b.cell(F, 0, s, -2.2, H, { uc: 1.5, v: -0.12, w: 0.95, h: 2.15, depth: 0.16, leaf: '#4b4a45' }); b.rect(F, s, 2 * s, -2.2, H); b.cell(F, 2 * s, W, -2.2, H, { uc: 2.45 * s, v: 0.1, w: 1.25, h: 2.15, depth: 0.14, leaf: '#54281f' }); b.aircon(F, W / 2, 1.75);
      if (!Builder.level) { const c = 2.45 * s; b.set('paint', '#2a2c2d', false); for (let k = 0; k <= 8; k++) b.box(F, c - 0.6 + k * 0.15 - 0.009, c - 0.6 + k * 0.15 + 0.009, 0.14, 2.2, -0.03, -0.01, false, true); for (const v of [0.4, 1.2, 1.95]) b.box(F, c - 0.62, c + 0.62, v, v + 0.03, -0.035, -0.005, true, true); } }
    else b.rect(F, 0, W, -2.6, H);
    if (gable) { b.poly(F, [[0, H], [W, H], [W / 2, H + 1.15]], -0.2, 0, false); if (i === 1) { b.set('brick', '#8d6a56', false); b.box(F, W / 2 - 0.4, W / 2 + 0.4, 1.75, 2.75, -0.02, 0.012, false); if (!Builder.level) { b.set('dress', '#8f8b81', false); b.box(F, W / 2 - 0.5, W / 2 + 0.5, 1.66, 1.75, 0, 0.06); tag(b, F, 0.5, 0.75, 0.42, 'KRAS', { col: '#2f4a63', w: 0.045 }); tag(b, F, 2.2, 1.3, 0.24, 'NEVA', { col: '#6b2c2a', w: 0.035 }); } } }
    b.splash(F, 0, W, 0.02, 0.7, 0.6, 0.012); if (front) b.drip(F, 0.2, W - 0.2, H - 0.12, 0.9, 0.5); });
  const F = edge(r, 2, Y), W = F.W, D = Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]); b.set('tiles', '#5b534b', false); b.gable(F, 0, W, -D, 0, H, 1.15, 0.28);
  K.C.addRing(r, 49.2, Y + H, 'building'); K.done(b);
}