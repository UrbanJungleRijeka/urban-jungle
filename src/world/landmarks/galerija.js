// Half-open concrete gallery over Bulevar oslobođenja: solid board-marked wall against the hill, low wall and square columns towards the railway, ribbed ceiling with one row of lamps
import { Builder } from './kit.js';
import { GAL, gallery } from './galerija_data.js';
import { tag } from './harbour.js';
const CON = [0x9a, 0x94, 0x87], hash = n => { const q = Math.sin(n * 127.1) * 43758.5453; return q - Math.floor(q); }, tone = (c, k) => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0')).join('');

export function galerija(K) {
  const g = gallery(K.city); if (!g) return; const { from: A, to: E, half: H, wall: T, ceil: C, roof: R, parapet: PA, beam: BM, lamp: LH } = GAL, EB = C - BM, b = K.b('galerija'), L = Builder.level, P = g.at, D = E - A, side = f => Object.assign(f, { W: D });
  // frames that follow the bend: u along the wall as seen from the road, v above the road, w towards the road (NO, SO: the outer faces)
  const N = side((u, v, w) => P(A + u, w - H, v)), S = side((u, v, w) => P(E - u, H - w, v)), SO = side((u, v, w) => P(A + u, H + T + w, v));
  const gh = (s, d) => { const p = P(s, d, 0); return K.G.heightAt(p[0], p[2]) - p[1]; }, n = L ? 28 : 56, st = D / n, low = s => Math.max(PA, gh(s, H + T) + 0.2, gh(s, H + T + 0.8) + 0.2);
  // night: a weak warm glow on the inner faces near the lamps; the real lamp light comes from the light module
  const lit = k => (x, y, z) => { let q = 0; for (const l of g.lamps) { const d2 = (x - l[0]) ** 2 + (y - l[1]) ** 2 + (z - l[2]) ** 2; q += 1 / (1 + d2 * 0.16); } return Math.min(1, q * k * 0.45); };
  const slab = (s0, s1, d0, d1, h0, h1, f) => { const q = (s, d, h) => P(s, d, typeof h === 'function' ? h(s) : h); // f: which faces, t top, b bottom, l towards the hill, r towards the railway, w west, e east
    if (f.includes('t')) b.face([q(s0, d0, h1), q(s0, d1, h1), q(s1, d1, h1), q(s1, d0, h1)]); if (f.includes('b')) b.face([q(s0, d0, h0), q(s1, d0, h0), q(s1, d1, h0), q(s0, d1, h0)]);
    if (f.includes('r')) b.face([q(s0, d1, h0), q(s1, d1, h0), q(s1, d1, h1), q(s0, d1, h1)]); if (f.includes('l')) b.face([q(s1, d0, h0), q(s0, d0, h0), q(s0, d0, h1), q(s1, d0, h1)]);
    if (f.includes('w')) b.face([q(s0, d0, h0), q(s0, d1, h0), q(s0, d1, h1), q(s0, d0, h1)]); if (f.includes('e')) b.face([q(s1, d1, h0), q(s1, d0, h0), q(s1, d0, h1), q(s1, d1, h1)]); };
  for (let i = 0; i < n; i++) {
    const s0 = A + st * i, s1 = s0 + st, ends = (i ? '' : 'w') + (i < n - 1 ? '' : 'e'), k = 0.96 + 0.08 * hash(i >> 2);
    // wall against the hill
    b.flood = lit(0.42); if (L) { b.set('plaster', tone(CON, 0.93), false); slab(s0, s1, -H - T, -H, -0.6, C, 'r'); }
    else for (const [j, v0, v1] of [[0, -0.6, 2.45], [1, 2.45, C]]) { const m = Math.max(3, Math.round(st / 0.2)); for (let q = 0; q < m; q++) { b.set('plaster', tone(CON, (0.86 + 0.13 * hash(i * 31 + q * 7 + j * 400)) * (0.96 + 0.08 * hash((i >> 2) + j * 60))), false); slab(s0 + st * q / m, s0 + st * (q + 1) / m, -H - T, -H, v0, v1, 'r'); } }
    b.flood = null; b.set('plaster', tone(CON, 0.88), false); slab(s0, s1, -H - T, -H, -0.6, R, 'l' + ends);
    // low wall towards the railway, higher where the ground behind it is higher
    b.flood = lit(0.34); b.set('plaster', tone(CON, 0.95 * k), false); slab(s0, s1, H, H + T, -0.6, low, 'l' + ends); b.set('plaster', tone(CON, 1.08), false); slab(s0, s1, H - 0.05, H + T + 0.05, s => low(s), s => low(s) + 0.1, 'tlr' + ends);
    b.flood = null; b.set('plaster', tone(CON, 0.9 * k), false); slab(s0, s1, H, H + T, s => Math.min(-0.6, gh(s, H + T + 0.1) - 0.5), low, 'r');
    // edge beam, roof slab with an upstand
    b.flood = lit(0.3); b.set('plaster', tone(CON, 0.9), false); slab(s0, s1, H - 0.02, H + T + 0.12, EB, C, 'lb'); b.flood = null; b.set('plaster', tone(CON, 1.02 * k), false); slab(s0, s1, H, H + T + 0.12, EB, R + 0.18, 'r' + ends); slab(s0, s1, H + 0.3, H + T + 0.12, R, R + 0.18, 'tl');
    b.set('plaster', tone(CON, 0.8), false); slab(s0, s1, -H - T, H + 0.3, C, R, 't' + ends);
    // ceiling with cross ribs
    b.flood = lit(0.3); if (L) { b.set('plaster', tone(CON, 0.66), false); slab(s0, s1, -H, H, C, R, 'b'); } else for (let q = 0; q < 6; q++) { const m = Math.abs(q - 2.5) / 2.5; b.set('plaster', tone(CON, (0.6 + 0.12 * m) * (0.88 + 0.2 * hash(i * 13 + q * 5))), false); slab(s0, s1, -H + H * q / 3, -H + H * (q + 1) / 3, C, R, 'b'); } // shuttering panels, darker with soot over the lanes
  }
  if (L !== 3) { const m = GAL.bays * 4; for (let i = 0; i <= m; i++) { const s = A + 0.16 + (D - 0.32) * i / m, big = i % 4 === 0, w = big ? 0.2 : 0.12; if (L > 1 && !big) continue; const lo = big ? EB + 0.02 : C - 0.24; if (L) { b.set('plaster', tone(CON, 0.74), false); slab(s - w, s + w, -H, H, lo, C, 'bwe'); continue; }
    for (let q = 0; q < 3; q++) { b.set('plaster', tone(CON, (big ? 0.8 : 0.75) * (q === 1 ? 0.88 : 1) * (0.92 + 0.14 * hash(i * 3 + q))), false); slab(s - w, s + w, -H + H * 2 * q / 3, -H + H * 2 * (q + 1) / 3, lo, C, 'bwe'); }
    // water that has come through the joints: dark runs, lime and a little rust on the sides of the beams
    for (const [f, e] of [[(u, v, o) => P(s - w - o, -H + u, v), 0], [(u, v, o) => P(s + w + o, H - u, v), 1]]) for (let q = 0; q < 3; q++) { const x = hash(i * 17 + q * 3 + e * 50), u = 0.2 + 2.75 * q + 1.6 * x, r = hash(i * 7 + q + e * 31); b.drip(f, u, u + 0.4 + 0.9 * r, C, (C - lo) * (1.3 + r), 1.0, 0.008, r > 0.62 ? 1 : 0.15); }
    if (hash(i + 200) > 0.72) { const d = -H + 0.7 + 6.6 * hash(i + 210); b.set('plaster', '#6e452c', true); slab(s - w * 0.7, s + w * 0.5, d, d + 0.012, lo - 0.003, lo, 'b'); b.set('plaster', '#b9b3a3', true); slab(s - w * 0.9, s + w * 0.9, d + 0.3, d + 0.335, lo - 0.003, lo, 'b'); } } }
  // columns
  for (const [i, s] of g.columns.entries()) { b.flood = lit(0.34); b.set('plaster', tone(CON, 0.96 + 0.08 * hash(i + 90)), false); const h = low(s) + 0.1; slab(s - 0.22, s + 0.22, H + 0.03, H + T - 0.03, h - 0.12, EB + 0.01, 'lwer'); if (!L) { b.set('plaster', tone(CON, 0.6), true); slab(s - 0.225, s + 0.225, H + 0.025, H + T - 0.025, h, h + 0.05, 'lwer'); } }
  // lamps
  for (let i = 0; i < g.lamps.length; i++) { const s = A + g.bay * (i + 0.5); b.flood = null; b.set('paint', '#4d4f4e', false); slab(s - 0.5, s + 0.5, -0.17, 0.17, LH + 0.04, C - 0.22, 'blrwet'); if (L < 3) { b.set('paint', '#ffc27a', false); b.flood = () => 2.38; /* above 2.35: lit by day too (materials.js) */ slab(s - 0.44, s + 0.44, -0.12, 0.12, LH, LH + 0.04, 'blrwe'); } }
  b.flood = null;
  // both mouths: old plate with the clear height, the lower edge of the front beam black with soot
  for (const [m, M] of [[0, (u, v, w) => P(A - 0.045 - w, u - H, v)], [1, (u, v, w) => P(E + 0.045 + w, H - u, v)]]) { const c = H, lo = EB, up = (u, v, w) => M(2 * H - u, lo + C - v, w), y = EB + 0.08, h = 0.74, hw = 0.98;
    b.set('paint', '#8d4a3f', false); b.box(M, c - hw, c + hw, y, y + h, 0, 0.05, true); b.set('paint', '#c3bca9', false); b.box(M, c - hw + 0.09, c + hw - 0.09, y + 0.09, y + h - 0.09, 0.02, 0.056, true); if (L) continue;
    tag(b, M, c - 0.62, y + 0.19, 0.27, '4,5m', { col: '#3a3936', w: 0.062, slant: 0, t: 0.1, jig: 0 }); b.set('paint', '#6f3a30', true); for (const [u, v] of [[c - hw + 0.03, y + 0.03], [c + hw - 0.07, y + 0.03], [c - hw + 0.03, y + h - 0.07], [c + hw - 0.07, y + h - 0.07]]) b.box(M, u, u + 0.04, v, v + 0.04, 0.05, 0.062, true); b.set(null, null, false);
    for (const [u, w, r] of [[c - 0.8, 0.12, 1], [c + 0.45, 0.2, 0.7], [c + 0.72, 0.14, 1]]) b.drip(M, u, u + w, y + h, 0.8, 1.0, 0.06, r); b.drip(M, c - hw - 0.1, c + hw + 0.1, y + 0.02, 0.1, 1, 0.012, 1);
    for (let k = 0; k < 6; k++) { const a = 0.05 + (2 * H - 0.1) * k / 6, e = 0.05 + (2 * H - 0.1) * (k + 1) / 6; for (const q of [0, 1]) b.drip(up, a - 0.12, e + 0.12, C, 0.34 + 0.12 * hash(k + 40 * m), 1.0, 0.006 + 0.002 * q); } }
  if (!L) {
    // cable duct above the wall, joints of the pours, tie holes, water stains, our own tags
    b.set('paint', '#5f6261', true); for (let i = 0; i < n; i++) slab(A + st * i, A + st * (i + 1), -H, -H + 0.1, 4.2, 4.3, 'br'); b.set('plaster', '#4b473f', true);
    for (let i = 1; i < GAL.bays; i++) { const u = g.bay * i; b.rect(N, u - 0.012, u + 0.012, -0.1, C - 0.05, 0.004); b.rect(S, D - u - 0.012, D - u + 0.012, -0.1, low(A + u), 0.004); } for (let i = 0; i < n; i++) b.rect(N, st * i, st * (i + 1), 2.438, 2.462, 0.004);
    for (let u = 0.7; u < D - 0.4; u += 1.36) for (const v of [0.8, 1.9, 3.2, 4.1]) b.rect(N, u - 0.022, u + 0.022, v - 0.022, v + 0.022, 0.005);
    b.set(null, null, false); for (let i = 0; i < 26; i++) { const u = 1 + (D - 4) * (i + hash(i)) / 26, w = 0.5 + 1.1 * hash(i + 50); b.drip(N, u, u + w, C - 0.35, 1.4 + 2.6 * hash(i + 80), 1.0, 0.008, hash(i + 120) > 0.7 ? 0.8 : 0); } for (let i = 0; i < 18; i++) { const u = 1.5 + (D - 3) * (i + hash(i + 60)) / 18; b.drip(N, u, u + 0.12 + 0.2 * hash(i + 30), 4.2, 0.7 + 1.5 * hash(i + 40), 1.0, 0.011, 1); } for (let i = 0; i < 28; i++) { const u = D * i / 28; b.drip(S, u + 0.1, u + D / 28 - 0.1, low(E - u - 1.3), 0.7 + 0.4 * hash(i + 9), 0.9, 0.006); b.drip(SO, u + 0.1, u + D / 28 - 0.1, R + 0.14, 0.9, 1.0, 0.13); }
    for (const [u, v, s, w, o] of [[5.2, 0.8, 0.62, 'BURA', { col: '#1f2226', t: 0.08 }], [13.5, 0.55, 0.8, 'GALEB', { col: '#1c2f4a', fill: '#8fb7c9' }], [24.6, 1.3, 0.42, 'GAT', { col: '#7a1f22', t: 0.09 }], [29.0, 0.7, 0.7, 'SKUTER', { col: '#22262a', t: 0.07 }], [38.6, 0.9, 0.66, 'ZORA', { col: '#2b2440', fill: '#c96f5a', t: 0.08 }], [47.2, 1.1, 0.5, 'BONACA', { col: '#25422f', t: 0.08 }], [56.2, 0.6, 0.92, 'RIBA', { col: '#1f2226', fill: '#c9c4b6' }], [64.5, 0.9, 0.55, 'SIDRO', { col: '#23262b', t: 0.08 }], [70.6, 1.5, 0.4, 'KONOBA', { col: '#5b2230', t: 0.09 }]]) tag(b, N, u, v, s, w, { w: 0.022, bend: 0.22, ...o }); // the wall bends: strokes in short pieces
  }
  // solid parts. The circles of the columns are thinner than 0.45 m: the chase camera looks past them
  const col = (d, top) => { for (let i = 0; i < 38; i++) { const s0 = A + D * i / 38, s1 = A + D * (i + 1) / 38, p = P(s0, d, 0), q = P(s1, d, 0); K.C.addSegment(p[0], p[2], q[0], q[2], Math.min(p[1], q[1]) - 0.6, Math.max(p[1], q[1]) + top(s0, s1), 'wall'); } }, rim = (a, e) => Math.max(low(a), low(e)) + 0.1;
  col(-H, () => C); col(-H - T, () => C); col(H, rim); col(H + T, rim); for (const s of g.columns) { const p = P(s, H + T / 2, 0); K.C.addCircle(p[0], p[2], 0.22, p[1] - 0.5, p[1] + C, 'pole'); }
  for (const s of [A, E]) for (const [d, h] of [[-H - T, C], [H, low(s) + 0.1]]) { const p = P(s, d, 0), q = P(s, d + T, 0); K.C.addSegment(p[0], p[2], q[0], q[2], p[1] - 0.6, p[1] + h, 'wall'); }
  K.done(b);
}