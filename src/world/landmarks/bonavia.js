// Grand Hotel Bonavia, Dolac: a white slab on the corner, dark curtain walls on both sides, stone-faced base with the restaurant (after photos on Wikimedia Commons).
// Towards Dolac (comparison agent, Jul 2026): first a white block with five rows of plain dark windows over a ground floor of grey-brown stone slabs, then the higher dark glass slab with an H near the top. CHECK: where the two parts meet (step of the map outline at (-104,-44)), window sizes
import { edge, frame, shift, offset, storeys, Builder } from './kit.js';
import { REG } from './materials.js';
const DG = '#0000ff'; // solar glass: see tint in materials.js

/** curtain wall of dark glass: rows of vision panes over spandrels in a thin black grid. white(k) = [[u0, u1], ..] spans of the white bands at the foot of row k */
function curtain(b, F, u0, u1, v0, rows, fh, white = () => []) {
  const L = Builder.level, n = Math.max(1, Math.round((u1 - u0) / 1.32)), s = (u1 - u0) / n, step = L > 1 ? 4 : L ? 2 : 1, v1 = v0 + rows * fh;
  if (L === 3) { b.set('plaster', '#222222', false); b.rect(F, u0, u1, v0, v1); return; }
  for (let k = 0; k < rows; k++) { const v = v0 + k * fh, W = white(k), hid = (a, e) => W.some(q => a >= q[0] - 0.01 && e <= q[1] + 0.01);
    for (let i = 0; i < n; i += step) { const a = u0 + s * i, e = Math.min(u1, u0 + s * (i + step)); b.set('glass', DG, false); if (!hid(a, e)) b.uvRect(F, a, e, v, v + 1.05, 0, [0, 0, 1, 1], 0.05); b.uvRect(F, a, e, v + 1.05, v + fh, 0);
      if (!L && (i * 7 + k * 11) % 37 === 5) { b.set('paint', '#2a333c', false); const P = [F(a + 0.04, v + 1.9, 0.42), F(e - 0.04, v + 1.9, 0.42), F(e - 0.04, v + fh - 0.1, 0.07), F(a + 0.04, v + fh - 0.1, 0.07)]; b.face(P); b.face(P.slice().reverse()); } }
    b.set('paint', '#16181b', true); b.box(F, u0, u1, v + 1.02, v + 1.09, 0, 0.022); b.box(F, u0, u1, v - 0.03, v + 0.03, 0, 0.022);
    b.set('slab', '#e4e2dc', false); for (const [a, e] of W) b.box(F, a, e, v, v + 1.12, 0, 0.16); }
  b.set('paint', '#16181b', true); for (let i = 0; i <= n; i++) b.box(F, u0 + s * i - 0.03, u0 + s * i + 0.03, v0, v1, 0, 0.028, false);
}

export function bonavia(K) {
  const o = K.own(436538314, 'Hotel Bonavia', 32), r = o.ring, b = K.b('bonavia'), WH = '#e4e2dc', GS = '#9b9992', FH = 3.15, N = 7, L1 = 19.2, top = L1 + N * FH + 0.9, G = K.G; b.flood = (x, y) => y < L1 ? 0.3 : 0.14;
  const inn = offset(r, -1.2), NW = 5, topW = L1 + NW * FH + 0.9, over = new Set([0, 1, 2, 14]), gr = (F, w = 0.4) => { let a = 1e9, c = -1e9; for (let k = 0; k <= 6; k++) { const p = F(F.W * k / 6, 0, w), y = G.heightAt(p[0], p[2]); a = Math.min(a, y); c = Math.max(c, y); } return [a, c]; };
  r.forEach((_, i) => {
    const F = edge(r, i, 0), W = F.W, j = (i + 1) % r.length, [g0, g1] = gr(F);
    if (i === 3) return dolac(b, F, g0, g1, L1, FH, NW, topW);
    if (over.has(i)) {
      if (i === 0) { b.set('slab', WH, false); b.rect(F, 0, W, L1, top); for (const [u, v, key, h] of [[W - 2.75, L1 + 8.1, 'grand', 1.15], [W - 2.75, L1 + 6.6, 'hotel', 1.15], [W - 2.75, L1 + 3.6, 'bonavia1', 1.15]]) b.fascia(F, u, v, 5.4, h, key, '!#1b1c1e', 0.8); b.set('paint', '#1b1c1e', true); for (let k = 0; k < 4; k++) b.poly(F, [[W - 0.62, L1 + 6.75 + k * 0.62], [W - 0.44, L1 + 6.93 + k * 0.62], [W - 0.62, L1 + 7.11 + k * 0.62], [W - 0.8, L1 + 6.93 + k * 0.62]], 0, 0.04); }
      else if (i === 14) { // over the stairs of Dolac: white fingers reach in from the upper end
        const T = W - 5.4, x = [0, 14.5, 0, 8, 0, 9.3, 5.4]; curtain(b, F, 0.6, W - 0.6, L1 + 1.0, N, FH, k => k === 0 ? [[W - 12, W - 0.6]] : k === 1 ? [[T - x[1], W - 0.6]] : [[T + (k % 2 ? 1.5 : 0), W - 0.6]]); b.set('slab', WH, false); b.box(F, 0, W, L1, L1 + 1.12, -0.1, 0.16); b.box(F, W - 0.7, W, L1 + 1.1, top, -0.1, 0.16); b.box(F, 0, 0.62, L1 + 1.1, top, -0.1, 0.16); b.rect(F, 0.6, W - 0.6, L1 + 1.0 + N * FH - 0.02, top, 0.02); }
      else { curtain(b, F, 0, W, L1 + 1.0, N, FH, k => i === 3 && k === N - 1 ? [[W - 9, W]] : []); b.set('slab', WH, false); b.box(F, 0, W, L1, L1 + 1.12, -0.1, 0.16, true); b.box(F, 0, W, L1 + 1.0 + N * FH - 0.1, top, -0.1, 0.16); }
      // soffit and the base behind it
      b.set('plaster', '#c9c7c1', false); b.face([[r[i][0], L1, r[i][1]], [r[j][0], L1, r[j][1]], [inn[j][0], L1, inn[j][1]], [inn[i][0], L1, inn[i][1]]]);
      const B = edge(inn, i, 0), w = B.W, m = i === 14 ? 9 : Math.max(1, Math.round(w / 3.9)); b.set('slab', GS, false); if (w < 3) { b.rect(B, 0, w, g0 - 1.5, L1); return; } b.rect(B, 0, w, g0 - 1.5, g1);
      storeys(b, B, 0, w, m, g1, [{ h: L1 - g1, o: q => i === 14 ? { v: Math.max(0.1, L1 - g1 - 2.05), w: w / m - 0.35, h: 1.75, depth: 0.15, frame: '#2a2d30', trans: 0, mull: 2 } : i === 3 && q === 3 ? { v: 0.05, w: 3.0, h: 3.3, depth: 0.5, shop: { k: 4, c: '#25282b', r: 0.1, door: 0 } } : { v: 0.35, w: w / m - 0.7, h: L1 - g1 - 1.1, depth: 0.25, shop: { k: 3, c: '#25282b', r: 0.12, door: null, m: 1 } } }]);
      if (i === 3 || i === 0) { b.set('plaster', '#d8d6d0', false); for (let k = 0; k <= 3; k++) { const p = F(0.6 + (W - 1.2) * k / 3, 0, -0.55), y = G.heightAt(p[0], p[2]); b.lathe(p[0], y - 0.3, p[2], [[0.24, 0], [0.24, L1 - y + 0.3]], 14); } }
      if (i === 3) { b.set('paint', '#202326', false); b.box(F, W * 0.5 - 2.2, W * 0.5 + 3.0, g1 + 3.7, g1 + 3.95, -1.2, 1.4); b.fascia(shift(F, 0, 0, 1.38), W * 0.5 + 0.4, g1 + 3.62, 4.6, 0.4, 'bonavia1', '!#eeeeea', 1.4); }
      return;
    }
    // courtyard and rear: plain white cladding with punched windows
    b.set('slab', GS, false); b.rect(F, 0, W, g0 - 1.5, L1); b.set('slab', '#d3d1ca', false); const n = Math.round(W / 3.4), low = i > 3 && i < 12, N1 = low ? NW : N, T1 = low ? topW : top;
    if (W < 3) b.rect(F, 0, W, L1, T1); else { storeys(b, F, 0, W, n, L1, Array.from({ length: N1 }, () => ({ h: FH, o: () => ({ v: 0.95, w: 1.7, h: 1.6, depth: 0.14, blind: DG, frame: '#26292c', trans: 0 }) }))); b.rect(F, 0, W, L1 + N1 * FH, T1); }
  });
  const HI = [r[0], r[1], r[2], r[3], r[12], r[13], r[14]], LO = r.slice(3, 13); for (const [q, y] of [[HI, top], [LO, topW]]) { b.set('plaster', '#8b8a85', false); b.flat(q, Builder.level ? y + 0.06 : y - 0.35); b.set('paint', '#c9c8c4', false); b.ringProf(q, y, Builder.level ? [[0.2, -0.02], [0.2, 0.06], [0, 0.06]] : [[0.2, -0.02], [0.2, 0.06], [-0.2, 0.06], [-0.2, -0.35]]); /* coarse forms: roof level with its edge, so nobody looks behind the edge */ }
  { // side of the glass slab above the roof of the white block, with the H; below it the wall between both parts
    const S = edge(HI, 3, 0), W = S.W; b.set('slab', GS, false); b.rect(S, 0, W, 12, topW); b.rect(frame(r[3], r[12], 0), 0, W, 12, L1); curtain(b, S, 0, W, topW - 0.4, 2, (top - topW) / 2); b.set('paint', '#e4e2dc', false); const h = W - 2.6, y = top - 2.6; b.box(S, h - 0.75, h - 0.45, y, y + 1.9, 0, 0.14); b.box(S, h + 0.45, h + 0.75, y, y + 1.9, 0, 0.14); b.box(S, h - 0.45, h + 0.45, y + 0.8, y + 1.1, 0, 0.14); }
  { const I = offset(r, -4.5), P = [edge(I, 14, 0), edge(I, 3, 0)]; b.set('slab', '#a9a8a3', false); for (const [k, E] of P.entries()) { const m = E.W * 0.5; const top0 = k ? topW : top; b.box(E, m - (k ? 3 : 7), m + (k ? 3 : 7), top0 - 0.4, top0 + 2.5, -5, 0, false, true); b.set('paint', '#7c8083', true); for (let u = -2.6; u < 2.6; u += 0.22) b.box(E, m + u, m + u + 0.05, top0 + 0.5, top0 + 2.1, 0, 0.06); b.set('slab', '#a9a8a3', false); } }
  K.ringCollider(r, o.y0, top); K.done(b);
}/** the white block along Dolac */
function dolac(b, F, g0, g1, L1, FH, rows, top) {
  const W = F.W, n = 10, s = W / n, SL = '#857c70', door = 6; b.set('slab', SL, false); b.rect(F, 0, W, g0 - 1.5, g0);
  storeys(b, F, 0, W, n, g0, [{ h: L1 - g0, o: j => { const g = g0 + Math.max(0, b.over(F, s * (j + 0.5), s, 0.4) - g0); return j === door ? { v: g - g0 + 0.05, w: 2.0, h: 2.7, depth: 0.4, shop: { k: 4, c: '#25282b', r: 0.1, door: 0 } } : j !== 3 && j !== 8 ? { v: g - g0 + 0.7, w: j % 2 ? 1.7 : 1.2, h: 1.9, depth: 0.22, frame: '#2b2e31', trans: 0 } : null; } }]);
  if (Builder.level < 2) { // big stone slabs above the openings and between them, each in its own tone
    const C = ['#8b8275', '#7f776c', '#877b6c', '#7c746a', '#8e8579']; for (let k = 0, v = g1 + 3.35; v < L1 - 0.5; v += 1.15, k++) { const v1 = Math.min(L1 - 0.02, v + 1.13), m = Math.round(W / 1.8); for (let j = 0; j < m; j++) { b.set('slab', C[(j * 7 + k * 3 + (j * j) % 4) % 5], false); b.rect(F, W * j / m + 0.01, W * (j + 1) / m - 0.01, v, v1, 0.012); } }
    for (const j of [3, 8]) for (let k = 0, v = g1 + 0.1; v < g1 + 3.3; v += 1.08, k++) for (const m of [0, 1]) { b.set('slab', C[(j + k * 2 + m) % 5], false); b.rect(F, s * (j + m * 0.5) + 0.01, s * (j + 0.5 + m * 0.5) - 0.01, v, v + 1.06, 0.012); } }
  { const u = s * (door + 0.5), g = b.over(F, u, 2, 0.6); b.set('paint', '#2a2d2f', false); b.box(F, u - 2, u + 2, g + 3.0, g + 3.18, 0, 1.5, true); }
  b.set('slab', '#a5a39a', false); b.box(F, 0, W, L1 - 0.02, L1 + 0.2, 0, 0.05, true);
  storeys(b, F, 0, W, n + 1, L1, Array.from({ length: rows }, () => ({ h: FH, o: () => ({ v: 0.95, w: 0.95, h: 1.55, depth: 0.16, frame: '#33373a', trans: 0 }) }))); b.rect(F, 0, W, L1 + rows * FH, top);
  b.set('paint', '#2c2f31', false); b.box(F, 0, W, L1 + (rows - 1) * FH + 0.34, L1 + (rows - 1) * FH + 0.42, 0, 0.03);
}