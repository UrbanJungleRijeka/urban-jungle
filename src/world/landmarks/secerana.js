// Palača šećerane on Krešimirova, now the city museum. Outline 279351355 and height 16.3 m from OpenStreetMap. Three semicircular portals in a symmetrical south front, a balcony with winding lines
// and alternating triangular and round window tops: published description on rijekaheritage.org (rafinerijasecera). Colour, dark doors, diamond bars and the small square windows: comparison agent, Sep 2026.
// CHECK, own choice: number of axes, storey heights, all sizes of openings and of the balcony.
import { Builder, frame, edge, offset, storeys, CORNICE, STRING, RAIL } from './kit.js';
// Below: the City library in the former tobacco factory, outline 279351361.
const WL = '#a5a195', T = '#b8b4a9', DOOR = '#2c2723', BAR = '#232526', H = 16.77, G = 5.47, /* above the lowest pavement at the front */ M = 2.35, N1 = 4.8, AXES = 15, PORTAL = [7, 11], BALC = [6, 8];

/** diamond bars in front of an opening */
function lattice(b, F, u, v, w, h, s = 0.24, d = -0.05) {
  if (Builder.level) return; b.set('paint', BAR, true); const t = 0.013, x0 = u - w / 2;
  for (const m of [1, -1]) for (let c = -w + s / 2; c < h; c += s) { // the line y = x + c inside the opening, mirrored for m = -1
    const a = Math.max(0, -c), e = Math.min(w, h - c); if (e - a < 0.04) continue; const X = x => m > 0 ? x0 + x : x0 + w - x, P = [[X(a), v + a + c - t], [X(e), v + e + c - t], [X(e), v + e + c + t], [X(a), v + a + c + t]]; b.poly(F, m > 0 ? P : P.reverse(), d, d + 0.015, false);
  }
}
/** balcony with winding front: stone slab on brackets, bellied iron rail */
function balcony(b, F, u0, u1, v) {
  const D = 1.05, n = Builder.level ? 8 : 28, W = u1 - u0, at = t => { const e = Math.min(1, Math.min(t, 1 - t) * 9); return [u0 + W * t, D * Math.sqrt(e * (2 - e)) + 0.16 * Math.cos(t * Math.PI * 6) * e]; }, P = Array.from({ length: n + 1 }, (_, k) => at(k / n));
  b.set('dress', T, false); for (let k = 0; k < n; k++) { const [a, c] = P[k], [e, f] = P[k + 1]; b.face([F(a, v, c), F(e, v, f), F(e, v, 0), F(a, v, 0)]); b.face([F(a, v - 0.22, 0), F(e, v - 0.22, 0), F(e, v - 0.22, f), F(a, v - 0.22, c)]); b.face([F(a, v - 0.22, c), F(e, v - 0.22, f), F(e, v, f), F(a, v, c)]); }
  for (let k = 0; k < 4; k++) { const u = u0 + 0.2 + (W - 0.4) * k / 3; b.box(F, u - 0.15, u + 0.15, v - 0.5, v - 0.22, 0, 0.84); b.box(F, u - 0.13, u + 0.13, v - 0.8, v - 0.5, 0, 0.5); b.box(F, u - 0.11, u + 0.11, v - 1.05, v - 0.8, 0, 0.24); }
  const rail = (h, t, q) => { for (let k = 0; k < n; k++) { const [a, c] = P[k], [e, f] = P[k + 1]; b.face([F(a, v + h, c - q), F(e, v + h, f - q), F(e, v + h + t, f - q), F(a, v + h + t, c - q)]); b.face([F(a, v + h + t, c - q), F(e, v + h + t, f - q), F(e, v + h + t, f - q - 0.05), F(a, v + h + t, c - q - 0.05)]); } };
  if (Builder.level) { b.set('paint', BAR, false); rail(0.95, 0.05, 0.08); rail(0.08, 0.03, 0.08); return; }
  b.set('rail', BAR, false); const m = Math.round(W / 0.14), B = [[0, 0], [0.08, 0], [0.26, 0.14], [0.5, 0.12], [0.74, 0], [1, 0]]; for (let k = 0; k < n; k++) { const [a, c] = P[k], [e, f] = P[k + 1]; for (let j = 0; j < 5; j++) { const [y0, q0] = B[j], [y1, q1] = B[j + 1]; b.uvFace([F(a, v + y0, c - 0.08 + q0), F(e, v + y0, f - 0.08 + q0), F(e, v + y1, f - 0.08 + q1), F(a, v + y1, c - 0.08 + q1)], [-m * (1 - k / n) / RAIL, y0, -m * (1 - (k + 1) / n) / RAIL, y1], 0); } }
}

export function secerana(K) {
  const o = K.own(279351355, 'Palača šećerane', 40), r = o.ring, b = K.b('secerana'), Y = 5.77; b.flood = (x, y) => 0.08 + 0.12 * Math.max(0, 1 - (y - Y) / 6);
  r.forEach((_, i) => {
    const F = edge(r, i, Y), W = F.W, front = i === 0, n = front ? AXES : Math.max(1, Math.round(W / 3.6)), tall = (k, t) => ['tri', 'seg'][(k + t) % 2]; let g = 1e9; for (let k = 0; k <= 6; k++) { const p = F(W * k / 6, 0, 0.3); g = Math.min(g, K.G.heightAt(p[0], p[2]) - Y); }
    const P = 1.52, segs = []; b.set('dress', '#b5b0a3', false); { let a = 0; const cut = front ? PORTAL.map(j => W * (j + 0.5) / n) : i === 4 ? [W / 2] : [], hw = front ? 1.3 : 0.9; for (const c of [...cut, W + hw]) { const e = c - hw; b.box(F, a, e, g - 1, P, 0, 0.07, false); segs.push([a, e]); a = c + hw; } for (const c of cut) b.rect(F, c - hw, c + hw, g - 1, 0, 0); } b.set('plaster', WL, false); if (W < 5) { b.rect(F, 0, W, 0, H); return; }
    const portal = j => front && PORTAL.includes(j), door = j => i === 4 && j === n >> 1;
    storeys(b, F, 0, W, n, 0, [
      { h: G, o: j => portal(j) ? (v => ({ v, w: 2.35, h: 4.9 - v, arch: 1, depth: 0.55, leaf: DOOR }))(Math.max(0, K.G.heightAt(...(p => [p[0], p[2]])(F(W * (j + 0.5) / n, 0, 0.5))) - Y) + 0.05) : door(j) ? (v => ({ v, w: 1.6, h: 2.8, depth: 0.4, leaf: DOOR }))(Math.max(0, K.G.heightAt(...(p => [p[0], p[2]])(F(W / 2, 0, 0.5))) - Y) + 0.05) : 2.2 < b.over(F, W * (j + 0.5) / n) + 0.2 ? null : { v: 2.32, w: 1.2, h: 1.95, depth: 0.34, frame: '#8d8a80' },
        t: (u, v, q) => { b.set('dress', T, false); if (q.arch) { b.trim(F, u, v, q.w, q.h, 'arch', { rise: q.w / 2, s: 0.34, d: 0.14, sill: false, key: true, big: 1.4 }); return; } b.trim(F, u, v, q.w, q.h, 'plain', { s: 0.18, sill: !q.leaf }); if (!q.leaf) lattice(b, F, u, v, q.w, q.h); } },
      { h: M, o: () => ({ v: 0.55, w: 1.1, h: 1.1, depth: 0.26, frame: '#dcd8cc' }), t: (u, v, q) => { b.set('plaster', T, false); b.trim(F, u, v, q.w, q.h, 'plain', { s: 0.14 }); } },
      { h: N1, o: () => ({ v: 0.95, w: 1.25, h: 2.35, depth: 0.26, frame: '#dcd8cc' }), t: (u, v, q, j) => { b.set('plaster', T, false); b.trim(F, u, v, q.w, q.h, front ? tall(j, 0) : 'flat', { s: 0.17, d: 0.1, sill: q.h < 2.9 }); } },
      { h: H - G - M - N1, o: j => front && j >= BALC[0] && j <= BALC[1] ? { v: 0.12, w: 1.2, h: 2.38, depth: 0.26, frame: '#dcd8cc' } : { v: 0.7, w: 1.2, h: 1.8, depth: 0.26, frame: '#dcd8cc' }, t: (u, v, q, j) => { b.set('plaster', T, false); b.trim(F, u, v, q.w, q.h, front ? tall(j, 1) : 'plain', { s: 0.15, d: 0.08, sill: q.h < 2 }); } }]);
    b.set('plaster', T, false); b.prof(F, 0, W, G + M - 0.12, STRING(0.18, 0.3)); if (front) { b.box(F, 0, W, H - 0.62, H - 0.46, 0, 0.06); balcony(b, F, W * BALC[0] / n + 0.2, W * (BALC[1] + 1) / n - 0.2, G + M + N1 + 0.08); const u = W / 2; b.set('dress', T, false); b.prof(F, u - 1.95, u + 1.95, 5.24, [[0.12, 0], [0.24, 0.08], [0.36, 0.14], [0.36, 0.26], [0, 0.3]]); b.set('paint', '#a8873f', false); for (const m of [-1, 1]) b.box(F, u + m * 1.98 - 0.24, u + m * 1.98 + 0.24, 2.0, 3.7, 0, 0.05); } // panels and balcony: comparison agent
    b.drip(F, W * 0.21, W * 0.21 + 0.5, H - 0.7, 2.1, 0.3); b.drip(F, W * 0.71, W * 0.71 + 0.4, H - 0.7, 1.5, 0.28, 0.018); for (const [a, e] of segs) b.splash(F, a, e, P + 0.02, 0.5, 0.3); if (W > 12) for (const u of [0.25, W - 0.25]) b.pipe(F, u, Math.max(0, b.over(F, u)), H, 0.1, '#a9a69c');
  });
  b.set('plaster', T, false); b.ringProf(r, Y + H - 0.12, CORNICE(0.62, 0.55)); const main = [r[0], r[1], r[2], r[7]], back = [r[3], r[4], r[5], r[6]].map(p => p.slice()), k = 4 / Math.hypot(r[3][0] - r[4][0], r[3][1] - r[4][1]); for (const [a, c] of [[0, 1], [3, 2]]) back[a] = [back[a][0] + (back[a][0] - back[c][0]) * k, back[a][1] + (back[a][1] - back[c][1]) * k];
  b.set('tiles', '#96604a', false); b.loft(offset(main, 0.5), Y + H + 0.46, [[11, 4.6]]); b.loft(offset(back, 0.5), Y + H + 0.45, [[3.9, 1.6]]);
  { const F = edge(r, 0, Y); for (const [u, w] of [[8, -7], [17, -14], [33, -13], [42, -7]]) { b.set('plaster', '#aaa395', false); b.box(F, u, u + 1.1, H + 1, H + 5, w - 0.6, w, false, true); b.box(F, u - 0.08, u + 1.18, H + 5, H + 5.16, w - 0.68, w + 0.08, true, true); } }
  { // lower white part between the west end and house 279351354, with one large arched gate framed in blocks (comparison agent, Sep 2026). Stands between two mapped corners. CHECK, own choice: height, depth, size of the gate
    const nb = K.byId(279351354)?.ring; if (nb) {
      const L = nb.reduce((a, p) => Math.hypot(p[0] - r[1][0], p[1] - r[1][1]) < Math.hypot(a[0] - r[1][0], a[1] - r[1][1]) ? p : a), F0 = frame(L, r[1], Y), F = (u, v, w) => F0(u, v, w - 0.3), W = F.W = F0.W, c = W / 2, T1 = 6.3, g = b.over(F, c, 3.2), w = 3.1, h = 4.3, rise = w / 2;
      b.set('plaster', '#ada99e', false); b.rect(F, 0, W, -1.5, 0); b.cell(F, 0, W, 0, T1, { uc: c, v: g + 0.05, w, h, arch: 1, depth: 0.7, leaf: '#3a3430' });
      b.set('dress', '#b9b4a7', false); b.trim(F, c, g + 0.05, w, h, 'arch', { rise, s: 0.42, d: 0.12, sill: false, key: true, big: 1.3 }); for (const m of [-1, 1]) for (let k = 0, v = g; v < g + h - rise - 0.1; v += 0.46, k++) { const e = c + m * w / 2, q = e + m * (k % 2 ? 0.44 : 0.66); b.box(F, Math.min(e, q), Math.max(e, q), v, Math.min(v + 0.43, g + h - rise), 0, 0.16, false); }
      b.set('plaster', T, false); b.prof(F, 0, W, T1 - 0.1, STRING(0.22, 0.34)); b.set('plaster', '#8f8a80', false); b.face([F(0, T1 + 0.2, 0), F(W, T1 + 0.2, 0), F(W, T1 + 0.2, -4.5), F(0, T1 + 0.2, -4.5)]); b.set('plaster', '#aaa598', false); b.face([F(W, -1, -4.5), F(0, -1, -4.5), F(0, T1 + 0.2, -4.5), F(W, T1 + 0.2, -4.5)]);
      for (const [a, e] of [[0, c - w / 2 - 0.7], [c + w / 2 + 0.7, W]]) b.splash(F, a, e, b.over(F, (a + e) / 2) - 0.03, 0.6, 0.4); const p = F(0, 0, 0), q = F(W, 0, 0); K.C.addSegment(p[0], p[2], q[0], q[2], Y - 3, Y + T1, 'building'); } }
  K.C.addRing(r, Y - 3, Y + H, 'building'); K.done(b);
}

/** City library, the former tobacco factory (T-shaped). Outline and height 13.2 m: OpenStreetMap. Ground floor and three upper floors: novilist.hr. Joint lines on the ground floor, slightly curved window heads there, straight cornices on brackets above, bracketed eaves, cream-white, three full rows and a row of tiny paired windows under the eaves,
 *  dark roof, dark green frames and down pipes: comparison agent, Aug 2026. CHECK, own choice: number of axes, storey heights, sizes, doors on the square */
export function knjiznica(K) {
  const o = K.own(279351361, 'Gradska knjižnica Rijeka', 45), r = o.ring, b = K.b('knjiznica'), Y = 11.55, C = '#d2cec4', C2 = '#dcd9d0', GR = '#22382c', P = 1.35, TOP = 14.35; b.flood = (x, y) => 0.07 + 0.1 * Math.max(0, 1 - (y - Y) / 6);
  r.forEach((_, i) => {
    const F = edge(r, i, Y), W = F.W, n = Math.max(1, Math.round(W / 3.05)), gy = u => { const p = F(u, 0, 0.5); return Math.max(0, K.G.heightAt(p[0], p[2]) - Y); }, low = i === 0 ? (n >> 1) + 3 : -1, doors = { 4: [(n >> 1) - 1, n >> 1, (n >> 1) + 1] }[i] ?? [], cu = j => W * (j + 0.5) / n, s0 = W / n / 2;
    const sash = { frame: GR, depth: 0.24 }, rim = (u, v, q) => { b.set('plaster', C2, false); b.trim(F, u, v, q.w, q.h, 'plain', { s: 0.15, rise: q.arch ? 0.18 : 0, sill: q.h < 3 }); }, crown = (u, v, q) => { b.set('plaster', C2, false); b.trim(F, u, v, q.w, q.h, 'flat', { s: 0.15, d: 0.08 }); for (const m of [-1, 1]) b.box(F, u + m * 0.82 - 0.07, u + m * 0.82 + 0.07, v + q.h + 0.05, v + q.h + 0.4, 0, 0.2, true); };
    b.set('band', C, false); storeys(b, F, 0, W, n, 0, [
      { h: 4.95, mat: null, o: j => { const v = gy(cu(j)) + 0.05; return doors.includes(j) ? { v, w: 1.7, h: 4.1 - v, arch: 1, depth: 0.4, leaf: GR } : (s => ({ v: s, w: 1.2, h: 4.25 - s, arch: 0.3, ...sash }))(j === low ? v + 0.1 : Math.max(2.1, v + 0.5)); }, t: (u, v, q) => q.arch === 1 ? (b.set('plaster', C2, false), b.trim(F, u, v, q.w, q.h, 'arch', { rise: q.w / 2, s: 0.22, d: 0.1, sill: false, key: true })) : rim(u, v, q) },
      { h: 3.85, pre: () => b.set('plaster', C, false), o: () => ({ v: 0.95, w: 1.2, h: 2.1, ...sash }), t: crown }, { h: 3.7, pre: () => b.set('plaster', C, false), o: () => ({ v: 0.9, w: 1.2, h: 2.0, ...sash }), t: rim }]);
    { const v0 = 12.5, s = W / n; b.set('plaster', C, false); for (let j = 0; j < n; j++) for (const [m, a, e] of [[-0.36, 0, 0.5], [0.36, 0.5, 1]]) b.cell(F, s * (j + a), s * (j + e), v0, TOP, { uc: cu(j) + m, v: v0 + 0.55, w: 0.46, h: 0.62, ...sash, mull: false }); }
    b.set('dress', '#aaa698', false); { let a = 0; const gaps = low < 0 ? doors : [low]; for (const c of [...gaps.map(cu), W + 1.1]) { b.box(F, a, c - 1.1, -1.5, P, 0, 0.06, false); b.splash(F, a, c - 1.1, P + 0.02, 0.5, 0.25); a = c + 1.1; } for (const j of gaps) b.rect(F, cu(j) - 1.1, cu(j) + 1.1, -1.5, 0); }
    b.set('plaster', C2, false); b.prof(F, 0, W, 4.82, STRING(0.14, 0.24)); b.dentils(F, 0.1, W - 0.1, TOP - 0.42, { w: 0.16, h: 0.3, d: 0.34, sp: s0 }); if (W > 14) for (const u of i ? [0.3] : [0.3, W / 3, W * 2 / 3, W - 0.3]) b.pipe(F, u, gy(u), TOP, 0.1, GR);
  });
  b.set('plaster', C2, false); b.ringProf(r, Y + TOP - 0.1, CORNICE(0.5, 0.42)); const main = [r[0], r[1], r[2], r[7]], back = [r[3], r[4], r[5], r[6]].map(p => p.slice()); for (const [a, c] of [[0, 1], [3, 2]]) { const l = Math.hypot(back[a][0] - back[c][0], back[a][1] - back[c][1]); back[a] = [back[a][0] + (back[a][0] - back[c][0]) * 8 / l, back[a][1] + (back[a][1] - back[c][1]) * 8 / l]; }
  b.set('tiles', '#5b544d', false); b.loft(offset(main, 0.4), Y + TOP + 0.33, [[9.3, 3.9]]); b.loft(offset(back, 0.4), Y + TOP + 0.32, [[7.1, 3.0]]); { const F = edge(r, 0, Y); b.set('paint', '#34383a', false); for (const u of [F.W * 0.3, F.W * 0.66]) b.box(F, u - 1.3, u + 1.3, TOP + 0.4, TOP + 1.75, -3.4, -0.9, false, true); } // two low dark boxes at the edge of the roof
  K.C.addRing(r, Y - 3, Y + TOP, 'building'); K.done(b);
}