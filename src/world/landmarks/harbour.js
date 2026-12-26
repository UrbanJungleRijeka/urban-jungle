// Harbour side: red level-luffing cranes, the concrete Ivex hall, spray tags, the glazed footbridge over Vodovodna
import { QUAY as CRANES } from '../coast.js';
import { Builder, frame, edge, CORNICE, shift, storeys } from './kit.js';
import { REG } from './materials.js';
const PI = Math.PI, mix = (a, b, t) => a + (b - a) * t;

/** square bar between two points in space; r = half thickness */
function bar(b, A, B, r, r2 = r) {
  if (Builder.level > 1 && r < 0.045 || Builder.level === 1 && r < 0.03) return; const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l = Math.hypot(...d); if (l < 1e-3) return; const n = d.map(v => v / l), up = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], s = cr(up, n), sl = Math.hypot(...s), S = s.map(v => v / sl), T = cr(n, S), at = (P, i, j, k) => P.map((v, q) => v + S[q] * i * k + T[q] * j * k), q = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let i = 0; i < 4; i++) { const e = q[i], f = q[(i + 1) % 4]; b.face([at(A, e[0], e[1], r), at(A, f[0], f[1], r), at(B, f[0], f[1], r2), at(B, e[0], e[1], r2)]); }
}
/** four-chord lattice girder from A to B, half widths wa to wb; X = across, Y = second axis */
function lattice(b, A, B, wa, wb, n, r, X, Y) {
  const L = Builder.level; if (L) n = Math.max(2, Math.ceil(n / (L === 2 ? 2.4 : 1.4))); const c = (t, i) => { const w = mix(wa, wb, t), sx = i & 1 ? w : -w, sy = (i & 2 ? w : -w) * 0.8; return A.map((v, q) => mix(v, B[q], t) + X[q] * sx + Y[q] * sy); };
  for (let i = 0; i < 4; i++) bar(b, c(0, i), c(1, i), r, r * 0.8); const f = L === 2 ? 0.05 : r * 0.5;
  for (let k = 0; k < n; k++) for (const [i, j] of [[0, 1], [2, 3], [0, 2], [1, 3]]) { const s = k / n, e = (k + 1) / n, o = k % 2; bar(b, c(s, o ? j : i), c(e, o ? i : j), f); if (!L) bar(b, c(e, i), c(e, j), f * 0.85); }
}



export function dizalice(K) {
  CRANES.forEach(([x, z, h, sw, reach], ci) => {
    const b = K.b('dizalica' + ci), y = K.G.heightAt(x, z), a0 = h * PI / 180, L = Builder.level, RED = ci ? '#b03c2c' : '#a8362a', DK = '#7f2c22', GR = '#4a4d4f'; b.flood = null;
    const ax = a => { const f = [Math.sin(a), 0, -Math.cos(a)], r = [-f[2], 0, f[0]]; return { f, r, P: (u, v, w) => [x + r[0] * u + f[0] * w, y + v, z + r[2] * u + f[2] * w], F: (u, v, w) => [x - r[0] * u + f[0] * w, y + v, z - r[2] * u + f[2] * w] }; }, lo = ax(a0), hi = ax(a0 + sw * PI / 180), up = [0, 1, 0];
    // portal: four splayed legs on bogies, ring beam, bracing
    b.set('paint', RED, false); for (const u of [-1, 1]) for (const w of [-1, 1]) { bar(b, lo.P(u * 4.5, 1.3, w * 4.5), lo.P(u * 2.5, 9.6, w * 2.5), 0.42, 0.34); K.C.addCircle(...(p => [p[0], p[2]])(lo.P(u * 4.5, 0, w * 4.5)), 1.0, y - 1, y + 9, 'pole'); }
    for (const u of [-1, 1]) { bar(b, lo.P(u * 4.45, 1.75, -4.45), lo.P(u * 4.45, 1.75, 4.45), 0.34); bar(b, lo.P(u * 3.5, 5.4, -3.5), lo.P(u * 3.5, 5.4, 3.5), 0.2); bar(b, lo.P(u * 4.1, 2.6, -4.1), lo.P(u * 3.5, 5.4, 3.4), 0.12); } for (const w of [-1, 1]) bar(b, lo.P(-3.1, 7.2, w * 3.1), lo.P(3.1, 7.2, w * 3.1), 0.24);
    b.box(lo.F, -2.9, 2.9, 9.3, 10.1, -2.9, 2.9, true, true); b.set('paint', GR, false); for (const u of [-1, 1]) for (const w of [-1, 1]) { b.box(lo.F, u * 4.5 - 0.42, u * 4.5 + 0.42, 0.16, 1.2, w * 4.5 - 1.5, w * 4.5 + 1.5, false, true); if (!L) for (const k of [-0.9, 0.9]) b.box(lo.F, u * 4.5 - 0.5, u * 4.5 + 0.5, 0.02, 0.62, w * 4.5 + k - 0.3, w * 4.5 + k + 0.3, false, true); }
    { const p = lo.P(0, 10.1, 0); b.lathe(p[0], p[1], p[2], [[2.3, 0], [2.3, 0.45], [1.8, 0.5], [1.8, 1.15], [2.2, 1.2]], 20); }
    // revolving part: platform, machinery house, cabin, frame tower, counterweight
    b.set('paint', DK, false); b.box(hi.F, -2.4, 2.4, 11.3, 11.8, -5.6, 3.6, true, true); b.set('paint', RED, false); b.box(hi.F, -2.1, 2.1, 11.8, 15.0, -5.4, -0.6, false, true); b.set('paint', '#8d8f8d', false); b.box(hi.F, -2.25, 2.25, 15.0, 15.2, -5.6, -0.4, true, true); b.set('paint', '#5b5f60', false); b.box(hi.F, -1.9, 1.9, 11.9, 14.2, -7.2, -5.4, true, true);
    b.set('paint', '#d8d4c8', false); b.box(hi.F, -2.9, -1.2, 11.9, 14.3, 1.7, 3.9, true, true); if (L < 3) { b.set('glass', '#000000', false); b.uvRect((u, v, w) => hi.F(u, v, w + 3.92), -2.8, -1.3, 12.7, 14.1, 0); b.set(null, null, false); }
    if (!L) { b.set('paint', '#6e2a20', true); for (let k = 0; k < 6; k++) for (const s of [-1, 1]) b.box(hi.F, s * 2.11 - 0.02, s * 2.11 + 0.02, 12.3 + k * 0.3, 12.42 + k * 0.3, -4.6, -2.6, false, true); b.set('paint', '#c9c4b4', true); for (const s of [-1, 1]) for (let k = 0; k <= 6; k++) { bar(b, hi.P(s * 2.35, 11.8, -5.4 + k * 1.45), hi.P(s * 2.35, 12.85, -5.4 + k * 1.45), 0.025); if (k < 6) for (const v of [12.3, 12.85]) bar(b, hi.P(s * 2.35, v, -5.4 + k * 1.45), hi.P(s * 2.35, v, -3.95 + k * 1.45), 0.022); } b.set(null, null, false); }
    b.set('paint', RED, false); const top = hi.P(0, 26, -1.6), ang = mix(1.05, 0.62, reach), jl = 30, foot = hi.P(0, 12.6, 2.6), tip = hi.P(0, 12.6 + Math.sin(ang) * jl, 2.6 + Math.cos(ang) * jl), jn = hi.f.map((v, q) => -v * Math.sin(ang) + up[q] * Math.cos(ang));
    for (const s of [-1, 1]) { bar(b, hi.P(s * 1.7, 11.8, 1.6), hi.P(s * 0.45, 26, -1.6), 0.2, 0.15); bar(b, hi.P(s * 1.7, 15.1, -4.6), hi.P(s * 0.45, 26, -1.6), 0.16, 0.13); for (const [v, t] of [[16.2, 0.31], [20.4, 0.6]]) bar(b, hi.P(s * mix(1.7, 0.45, t), mix(11.8, 26, t), mix(1.6, -1.6, t)), hi.P(s * mix(1.7, 0.45, (v - 15.1) / 10.9), v, mix(-4.6, -1.6, (v - 15.1) / 10.9)), 0.1); } for (const t of [0.35, 0.62, 0.9]) bar(b, hi.P(-mix(1.7, 0.45, t), mix(11.8, 26, t), mix(1.6, -1.6, t)), hi.P(mix(1.7, 0.45, t), mix(11.8, 26, t), mix(1.6, -1.6, t)), 0.1);
    lattice(b, foot, tip, 1.15, 0.45, 13, 0.13, hi.r, jn); { const nose = hi.P(0, tip[1] - y - 1.6, (tip[0] - x) * hi.f[0] + (tip[2] - z) * hi.f[2] + 4.6); lattice(b, tip, nose, 0.45, 0.2, 3, 0.09, hi.r, up); b.set('paint', '#26292a', false); for (const s of [-0.3, 0.3]) { bar(b, [top[0] + hi.r[0] * s, top[1], top[2] + hi.r[2] * s], [tip[0] + hi.r[0] * s, tip[1] + 0.4, tip[2] + hi.r[2] * s], 0.05); bar(b, [nose[0] + hi.r[0] * s * 0.4, nose[1], nose[2] + hi.r[2] * s * 0.4], [nose[0] + hi.r[0] * s * 0.4, y + 11.2, nose[2] + hi.r[2] * s * 0.4], 0.03); } const N = (u, v, w) => [nose[0] + u, v, nose[2] + w]; b.set('paint', '#d2a024', false); b.box(N, -0.35, 0.35, y + 10.2, y + 11.3, -0.25, 0.25, true, true); b.set('paint', '#26292a', false); b.box(N, -0.1, 0.1, y + 9.5, y + 10.2, -0.1, 0.1, true, true);
      // balance arm with counterweight behind the frame head
      b.set('paint', RED, false); const cw = hi.P(0, 21.6, -9.4); lattice(b, top, cw, 0.5, 0.75, 4, 0.1, hi.r, up); b.set('paint', '#5b5f60', false); b.box((u, v, w) => [cw[0] - hi.r[0] * u + hi.f[0] * w, cw[1] + v, cw[2] - hi.r[2] * u + hi.f[2] * w], -1.3, 1.3, -1.3, 0.7, -1.1, 0.9, true, true);
      b.set('paint', '#e0402c', false); b.flood = () => 2.3; b.ball(top[0], top[1] + 0.5, top[2], 0.2, 6); b.ball(tip[0], tip[1] + 0.9, tip[2], 0.2, 6); b.flood = null; }
    K.done(b);
  });
}

/** flat sheet-metal roof with standing seams; F = frame at roof height, seams run along its w axis */
export function seamed(b, F, ring, col, seam) {
  const o = F(0, 0, 0), U = F(1, 0, 0), V = F(0, 0, 1), q = ring.map(p => [(p[0] - o[0]) * (U[0] - o[0]) + (p[1] - o[2]) * (U[2] - o[2]), (p[0] - o[0]) * (V[0] - o[0]) + (p[1] - o[2]) * (V[2] - o[2])]), a0 = Math.min(...q.map(p => p[0])), a1 = Math.max(...q.map(p => p[0]));
  b.set('paint', col, false); b.flat(ring, o[1]); b.set('paint', seam, true); for (let u = a0 + 0.4; u < a1; u += 0.62) { const x = []; q.forEach((p, i) => { const e = q[(i + 1) % q.length]; if ((p[0] > u) !== (e[0] > u)) x.push(p[1] + (e[1] - p[1]) * (u - p[0]) / (e[0] - p[0])); }); x.sort((m, n) => m - n); for (let i = 0; i + 1 < x.length; i += 2) b.box(F, u - 0.02, u + 0.02, 0, 0.045, x[i], x[i + 1], false); } b.set(null, null, false);
}

/** strokes of our own letters on a 1 x 1.4 field */
const GL = { C: ['.85,1.25 .45,1.4 .02,.95 .05,.3 .45,0 .9,.2'], D: ['0,0 0,1.4', '0,1.4 .8,1.1 .85,.35 0,0'], B: ['0,0 0,1.4', '0,1.4 .7,1.25 .75,.9 0,.75', '0,.75 .85,.6 .85,.1 0,0'], U: ['0,1.4 .05,.2 .4,0 .8,.2 .85,1.4'], R: ['0,0 0,1.4', '0,1.4 .75,1.3 .75,.85 0,.7', '.2,.7 .9,-.1'], A: ['0,0 .4,1.4 .85,0', '.12,.5 .75,.5'], M: ['0,0 .1,1.4 .5,.6 .9,1.4 1,0'], O: ['.45,1.4 .02,1 .02,.35 .45,0 .9,.35 .9,1 .45,1.4'], G: ['.85,1.2 .4,1.4 .02,.9 .05,.3 .45,0 .9,.25 .9,.65 .5,.65'], L: ['0,1.4 0,0 .8,.05'], E: ['.8,1.4 0,1.35 0,0 .85,.05', '0,.7 .65,.72'], K: ['0,0 0,1.4', '.8,1.4 .02,.65 .9,-.05'], V: ['0,1.4 .42,0 .9,1.45'], N: ['0,0 .05,1.4 .8,0 .85,1.45'], I: ['.2,0 .2,1.4'], T: ['-.1,1.35 .9,1.4', '.4,1.4 .4,0'], S: ['.85,1.25 .4,1.4 .02,1.05 .8,.45 .45,0 -.05,.2'], J: ['.7,1.4 .72,.3 .35,0 0,.25'], Z: ['0,1.38 .85,1.4 0,.02 .9,0'], 4: ['.68,0 .68,1.4 0,.42 1,.42'], 5: ['.85,1.4 .15,1.4 .08,.8 .5,.92 .88,.5 .5,0 .02,.16'], ',': ['.42,.14 .24,-.24'], m: ['0,0 0,.9', '0,.75 .3,.92 .48,.7 .48,0', '.48,.72 .78,.92 .96,.7 .96,0'] };
/** a sprayed word on the wall plane: one thin line, or a fat letter with outline and fill */
export function tag(b, F, u, v, s, word, { col = '#23262b', fill = null, w = 0.012, slant = 0.18, t = 0.055, jig = 0.07, bend = 0 } = {}) {
  const L = Builder.level; if (L > 1 || L && !fill) return; const k = [b.m, b.c, b.d], pass = (c, half, o) => { b.set('plaster', c, false); [...word].forEach((ch, i) => { const dy = Math.sin(i * 2.1 + word.length) * jig; for (const line of GL[ch] ?? []) { const p = line.split(' ').map(q => q.split(',').map(Number)).map(([a, e]) => [u + s * (i * 1.16 + a + (e - 0.7) * slant), v + s * (e + dy)]); for (let j = 1; j < p.length; j++) { const [ax, ay] = p[j - 1], [bx, by] = p[j], l = Math.hypot(bx - ax, by - ay) || 1, dx = (bx - ax) / l * half, dy2 = (by - ay) / l * half; const x0 = ax - dx, y0 = ay - dy2, x1 = bx + dx, y1 = by + dy2, n = bend && !L ? Math.max(1, Math.ceil(Math.abs(x1 - x0) / bend)) : 1; for (let q = 0; q < n; q++) { const e = q / n, f = (q + 1) / n, X = t => x0 + (x1 - x0) * t, Y = t => y0 + (y1 - y0) * t; b.face([F(X(e) + dy2, Y(e) - dx, o), F(X(f) + dy2, Y(f) - dx, o), F(X(f) - dy2, Y(f) + dx, o), F(X(e) - dy2, Y(e) + dx, o)]); } } } }); };
  if (fill) { pass(col, s * 0.24, w); pass(fill, s * 0.15, w + (bend ? 0.014 : 0.008)); } else pass(col, s * t, w); b.set(...k);
}
export const tagWidth = (word, s) => word.length * 1.16 * s;

/** painted strip along the foot of a wall, our own plant motif: coloured fields, one long winding stem with leaves, round flowers and fans of tall leaves. runs = [[from, to]] between the doors, top = upper edge, foot(u) = lower edge */
function plants(b, F, runs, top, foot, sd) {
  const L = Builder.level; if (L > 2) return; const M0 = b.m, C0 = b.c, D0 = b.d, rnd = k => { const x = Math.sin((k + sd * 57) * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const FIELD = ['#41595a', '#94744c', '#50604a', '#774f46', '#a08c69', '#474f61'], LEAF = ['#7b8d58', '#33473a', '#9b9c66', '#4c7466'], BLOOM = ['#a65d4e', '#b8934f', '#a57482', '#bdb7a5'];
  const flat = (P, w) => { let A = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; A += p[0] * q[1] - q[0] * p[1]; }); b.face((A < 0 ? P.slice().reverse() : P).map(p => F(p[0], p[1], w))); };
  const leaf = (u, v, a, l, h, w) => { const c = Math.cos(a), s = Math.sin(a); flat((L ? [[0, 0], [0.45, -0.5], [1, 0], [0.45, 0.5]] : [[0, 0], [0.18, -0.36], [0.45, -0.5], [0.75, -0.32], [1, 0], [0.75, 0.32], [0.45, 0.5], [0.18, 0.36]]).map(([x, y]) => [u + c * x * l - s * y * h, v + s * x * l + c * y * h]), w); };
  for (const [a, e] of runs) {
    if (e - a < 0.6) continue; const n = Math.max(1, Math.round((e - a) / (L > 1 ? 9 : 3.1))), R = L ? 1 : 5, z = (e - a) / n, k0 = Math.round(a * 3);
    const cut = (k, t) => a + z * k + (k && k < n ? (rnd(k0 + k) - 0.5) * 1.6 * (t - 0.5) + (L ? 0 : 0.16 * Math.sin(t * 5 + k)) : 0), at = (k, t) => { const u = cut(k, t); return F(u, foot(u) + (top - foot(u)) * t, 0.03); };
    for (let k = 0; k < n; k++) { b.set('plaster', FIELD[(k + k0) % 6], false); for (let r = 0; r < R; r++) b.face([at(k, r / R), at(k + 1, r / R), at(k + 1, (r + 1) / R), at(k, (r + 1) / R)]); }
    if (L > 1) continue;
    for (let k = 0; k < n; k++) { // a fan of tall leaves from the foot in every field
      const u = a + z * (k + 0.5) + (rnd(k0 + k * 7) - 0.5) * 0.5, v = foot(u) + 0.04; b.set('plaster', LEAF[(k * 3 + k0 + 1) % 4], false);
      for (let j = 0; j < 5; j++) { const g = PI * (0.16 + 0.17 * j), l = Math.min((top - 0.05 - v) / Math.sin(g), 1.25, (g < PI / 2 ? e - u : u - a) / Math.max(0.05, Math.abs(Math.cos(g)))) * (0.8 + 0.2 * rnd(k * 5 + j)); leaf(u, v, g, l, 0.3, 0.044); }
    }
    const mid = u => { const f = foot(u) + 0.35; return f + (top - f) * (0.48 + 0.26 * Math.sin(u * 1.25 + sd)); }, m = Math.max(2, Math.round((e - a) / (L ? 0.85 : 0.3))), d = (e - a) / m;
    b.set('plaster', '#2a382f', false); for (let j = 0; j < m; j++) { const p = a + d * j, q = p + d, h = 0.038; b.face([F(p, mid(p) - h, 0.054), F(q, mid(q) - h, 0.054), F(q, mid(q) + h, 0.054), F(p, mid(p) + h, 0.054)]); }
    for (let j = 0, u = a + 0.35; u < e - 0.45; j++, u += 0.52) { const up = j % 2 ? 1 : -1, l = 0.42 + 0.2 * rnd(j + k0), v = mid(u), g = up * 0.95 + 0.33 * Math.cos(u * 1.25 + sd), y = v + l * Math.sin(g); if (y > top - 0.04 || y < foot(u) + 0.05) continue; b.set('plaster', LEAF[(j + (j >> 2) + k0) % 4], false); leaf(u, v, g, l, 0.2, 0.054); }
    for (let k = 0; k < n; k++) { const u = a + z * (k + (k % 2 ? 0.12 : 0.9)), v = mid(u), h = Math.min(0.32 + 0.16 * rnd(k + k0 * 3), top - 0.03 - v, u - a, e - u); if (h < 0.16) continue; b.set('plaster', BLOOM[(k + k0) % 4], false);
      if (L) flat(Array.from({ length: 6 }, (_, j) => [u + h * 0.92 * Math.cos(j * PI / 3), v + h * 0.92 * Math.sin(j * PI / 3)]), 0.062); else for (let j = 0; j < 9; j++) leaf(u, v, j * PI / 4.5, h, h * 0.62, 0.062);
      b.set('plaster', k % 2 ? '#3d2620' : '#b08d4c', false); flat(Array.from({ length: L ? 4 : 10 }, (_, j) => [u + h * 0.3 * Math.cos(j * PI / (L ? 2 : 5)), v + h * 0.3 * Math.sin(j * PI / (L ? 2 : 5))]), 0.07); }
  }
  b.set(M0, C0, D0);
}

/** hall of Ivex on the port side of Ulica Hinka Bačića: dirty grey concrete with long black stains, almost black at the top, ground floor of plaster under a thin concrete canopy, two rows of windows above that read as long bands, a painted strip with plants (our own motif) along the foot, the name high up on the narrow west end. Outline from OpenStreetMap; all heights and window sizes are our own choice (the hall keeps its height of 7.6 m) */
export function ivex(K) {
  const o = K.own(262364245, 'Ivex', 40), r = o.ring, Y = 3.0, H = 7.6, CV = 3.35, b = K.b('ivex', Y), T = 0.45, WL = '#716e66', GF = '#8d897d', CAN = '#6d6a63', DIRT = ['#716e66', '#66635c', '#77746b', '#5b5852', '#6c6961'], L = Builder.level; b.flood = () => 0.1;
  const holes = (F, u, v, w, h, s) => { if (L || s % 5 > 1) return; const N = shift(F, 0, 0, -0.165), x = u - w / 2 + (s % 2) * w / 2, y = v + (s % 3) * h / 3; b.set('paint', '#0b0c0d', true); b.poly(N, [[x + 0.05, y + 0.05], [x + w * 0.3, y + 0.04], [x + w * 0.45, y + h * 0.14], [x + w * 0.36, y + h * 0.29], [x + w * 0.12, y + h * 0.25]], 0, 0.004, false); b.set(null, null, false); };
  r.forEach((_, i) => {
    const F = edge(r, i, Y), W = F.W, street = i === 2 || i === 3, name = i === 1, half = street && !L, n = L > 1 ? Math.max(1, Math.round(W / 6)) : Math.max(1, Math.round(W / (street ? 3.24 : 2.7))) * (half ? 2 : 1), s = W / n, ev = half ? 6 : street ? 3 : 4, pier = L > 1 ? 0.5 : street ? 0.75 : 0.9, last = j => L > 1 || j % ev === ev - 1, ww = j => s * (half ? 0.94 : 0.965) - (last(j) ? pier : 0), /* windows stand side by side; a pier only after every tenth metre or so */ m = Math.max(1, Math.round(W / 3.3)), z = W / m, gate = i === 3 ? m >> 1 : -1, dock = j => i === 5 && j % 5 === 2;
    b.set('plaster', GF, false); b.rect(F, 0, W, -1.5, 0);
    storeys(b, F, 0, W, m, 0, [{ h: CV, o: j => { const g = b.over(F, z * (j + 0.5), 2.6); if (j === gate) return { v: g + 0.03, w: 3.0, h: CV - 0.3 - g, depth: 0.3, blind: '#5c2723', frame: '#47201d', mull: 1, trans: 0 }; if (dock(j)) return { v: g + 0.04, w: 2.9, h: CV - 0.25 - g, depth: 0.25, blind: '#8d9192', frame: '#2a2c2e' }; if (street && j % 6 === 4) return { v: g + 0.03, w: 1.05, h: 2.15, depth: 0.25, leaf: '#565b5a' }; return g > 1.55 || name ? null : { v: 2.38, w: 1.75, h: 0.72, depth: 0.2, frame: '#4a4d4c', mull: 2, trans: 0, clear: 2 }; }, t: (u, v, c, j) => { if (c.w === 1.75 && j % 4 === 1 && !L) { b.set('paint', '#3a3d3d', true); for (let k = 0; k <= 11; k++) b.box(F, u - 0.87 + 1.74 * k / 11 - 0.01, u - 0.87 + 1.74 * k / 11 + 0.01, v, v + c.h, 0.0, 0.025, false); b.set(null, null, false); } b.set('plaster', GF, false); } }]);
    b.set('slab', WL, false); storeys(b, F, 0, W, n, CV, [[2.3, 0.45, 1.62], [H - CV - 2.3 - T, 0.24, 1.26]].map(([h, v, hh], k) => ({ h, pre: j => b.set('slab', DIRT[((half ? j >> 1 : j) * 3 + k * 2 + i) % 5], false), o: j => name && k ? null : { v, w: ww(j), uc: s * (j + 0.5) - (last(j) ? pier / 2 : 0), h: hh, depth: 0.18, frame: (j * 7 + k * 3 + i) % 6 === 0 ? '#5f2b27' : '#3b3e3f', mull: 1, trans: 2, clear: 2 }, t: (u, y, c, j) => { holes(F, u, y, c.w, c.h, j * 3 + k * 7 + i); if (!L && (j + k) % 2) b.drip(F, u - 0.6, u + 0.6, y - 0.02, k ? 0.52 : 0.4, 0.95); b.set('slab', WL, false); if (!L && !last(j)) { b.set('slab', '#33312e', true); b.rect(F, s * (j + 1) - (s - ww(j)) / 2 + 0.005, Math.min(W, s * (j + 1) + (s - ww(j)) / 2 - 0.005), y, y + c.h, 0.012); b.set('slab', WL, false); } } })));
    b.set('slab', '#2c2b28', false); b.rect(F, 0, W, H - T, H); // soot: a nearly black strip under the roof edge
    // years of soot and rain, darkest under the roof edge; the long black stains run down the piers, not over the glass
    for (let j = 0; j < Math.ceil(W / 4); j++) { const u0 = W * j / Math.ceil(W / 4), u1 = W * (j + 1) / Math.ceil(W / 4); b.drip(F, u0, u1, H - T + 0.02, 0.3, 1); if (street) b.drip(F, u0, u1, CV - 0.05, 0.9, 0.7); }
    if (L < 2) for (let j = 0; j < n; j++) if (last(j)) { const u1 = s * (j + 1) - s * 0.02, u0 = u1 - pier + 0.02, l = 2.6 + ((j * 7 + i * 3) % 5) * 0.28; if (L) { b.set('slab', '#383632', false); b.face([F(u0 + 0.2, H - T - l, 0.02), F(u1 - 0.14, H - T - l, 0.02), F(u1, H - T, 0.02), F(u0, H - T, 0.02)]); } else { b.set('slab', '#413e39', true); const x = (u1 - u0) / 5; for (let q = 0; q < 5; q++) { const c = u0 + x * (q + 0.5), y = H - T - l * (0.45 + 0.55 * (((q * 3 + j + i) % 5) / 4)); b.face([F(c - x * 0.16, y, 0.008), F(c + x * 0.16, y, 0.008), F(c + x * 0.5, H - T, 0.008), F(c - x * 0.5, H - T, 0.008)]); } b.set('slab', WL, false); for (const [e, g, d, w] of [[0, 0, 0.5, 0.014], [0.06, 0.04, 0.2, 0.02], [0.12, 0.1, -0.3, 0.026]]) b.drip(F, u0 + e, u1 - g, H - T + 0.02, l + d, 1, w); } }
    b.set('slab', '#32312d', false); b.box(F, 0, W, H, H + 0.3, -0.3, 0.12, true, true);
    if (street) { b.set('slab', CAN, false); b.box(F, i === 3 ? 0 : -0.02, W, CV - 0.08, CV + 0.1, 0, 1.25, true); b.drip(F, 0, W, CV + 0.08, 0.17, 1.0, 1.262); }
    b.set('plaster', '#7b7870', false); { const c = Math.max(1, Math.ceil(W / 8)); for (let j = 0; j < c; j++) { const g = b.over(F, W * (j + 0.5) / c, W / c); b.box(F, W * j / c, W * (j + 1) / c, -1.5, g + 0.3, 0, 0.07, false); } }
    if (street || i === 4) { // the painting, from door to door
      const runs = [], foot = u => b.over(F, u, 0.4) + 0.24; let a = 0.05; for (let j = 0; j < m; j++) { const w = j === gate ? 1.55 : street && j % 6 === 4 ? 0.58 : 0, u = z * (j + 0.5); if (w) { runs.push([a, u - w]); a = u + w; } } runs.push([a, W - 0.05]); plants(b, F, runs, 2.27, foot, i);
      for (const [p, e] of runs) for (let k = Math.max(1, Math.round((e - p) / 4)), j = 0; j < k; j++) { const u0 = p + (e - p) * j / k, u1 = p + (e - p) * (j + 1) / k; b.splash(F, u0, u1, foot((u0 + u1) / 2) + 0.02, 0.5, 0.6, 0.085); b.drip(F, u0, u1, 2.3, 0.7, 0.5, 0.085); } }
    if (name) b.sign(F, W / 2, 6.35, 0.06, 4.4, 1.15, REG.ivex, 1.1);
  });
  if (L < 2) { // thick silver pipes below the canopy in the western part
    b.set('paint', '#a7abac', false); const tube = (F, u0, u1, v, w, R) => { const k = L ? 5 : 9, P = (u, t) => F(u, v + Math.sin(t) * R, w + Math.cos(t) * R); for (let j = 0; j < k; j++) { const t0 = j / k * 2 * PI, t1 = (j + 1) / k * 2 * PI; b.face([P(u0, t0), P(u1, t0), P(u1, t1), P(u0, t1)]); } };
    const F2 = edge(r, 2, Y), F3 = edge(r, 3, Y); for (const [w, R] of [[0.55, 0.17], [0.98, 0.13]]) { tube(F2, 0, F2.W - 0.4, CV - 0.32, w, R); tube(F3, F3.W - 14, F3.W, CV - 0.32, w, R); } }
  b.set('plaster', '#6d6b66', false); b.flat(r, Y + H); { const F = edge(r, 5, Y); b.set('paint', '#9a9d9c', false); for (let k = 0; k < 6; k++) { const u = 8 + k * 15; b.box(F, u, u + 2.2, H, H + 1.1, -7, -5.2, false, true); } }
  K.ringCollider(r, Y, Y + H); K.done(b);
}

/** glazed footbridge from house to house over Vodovodna ulica. Place: our own choice from the two outlines of OpenStreetMap, one twelfth of the street front of 1191258444 from its western corner, square to that front, up to the front of 1191258442 */
export function mostic(K) {
  const [a0, a1] = [[349.02, -188.49], [448.67, -240.23]], [c0, c1] = [[334.7, -195.22], [408.01, -232.24]], fx = a1[0] - a0[0], fz = a1[1] - a0[1], S = [a0[0] + fx / 12, a0[1] + fz / 12], cx = c1[0] - c0[0], cz = c1[1] - c0[1], r = ((c0[0] - S[0]) * cz - (c0[1] - S[1]) * cx) / (fz * cz + fx * cx), N = [S[0] + fz * r, S[1] - fx * r], b = K.b('mostic'), y = Math.max(...[0.15, 0.3, 0.5, 0.7, 0.85].map(t => K.G.heightAt(N[0] + (S[0] - N[0]) * t, N[1] + (S[1] - N[1]) * t))) + 6.1, L = Math.hypot(S[0] - N[0], S[1] - N[1]), d = [(S[0] - N[0]) / L, (S[1] - N[1]) / L], p = [d[1], -d[0]], hw = 1.35, ST = '#4c5a57', PN = '#8fa198'; b.flood = () => 0.1;
  const at = (t, s) => [N[0] + d[0] * t + p[0] * s, N[1] + d[1] * t + p[1] * s], W = L + 0.8, sides = [frame(at(-0.4, -hw), at(L + 0.4, -hw), y), frame(at(L + 0.4, hw), at(-0.4, hw), y)], n = 9, s = W / n;
  for (const F of sides) {
    b.set('slab', '#a39d90', false); b.box(F, 0, W, -0.3, 0, -hw, 0.1, true); b.set('paint', ST, false); b.box(F, 0, W, -0.72, -0.3, -0.24, 0.02, true, true); b.box(F, 0, W, -0.76, -0.7, -0.34, 0.08, true, true); b.box(F, 0, W, 2.62, 2.82, -0.1, 0.1, true);
    b.set('paint', PN, false); b.rect(F, 0, W, 0, 0.82, 0.02); b.set('paint', ST, false); b.box(F, 0, W, 0.8, 0.9, 0, 0.09); for (let j = 0; j <= n; j++) { const u = Math.min(W - 0.04, Math.max(0.04, s * j)); b.box(F, u - 0.045, u + 0.045, 0, 2.64, 0, 0.09, false); }
    for (let j = 0; j < n; j++) { b.set('glass', '#000000', false); b.uvRect(F, s * j + 0.04, s * (j + 1) - 0.04, 0.9, 2.62, 0.02); b.set('paint', ST, true); b.box(F, s * j + 0.04, s * (j + 1) - 0.04, 2.02, 2.07, 0.02, 0.06, true); if (j % 4 === 2) { b.set('paint', j % 8 === 2 ? '#7d9187' : '#a5a894', true); b.rect(F, s * j + 0.05, s * (j + 1) - 0.05, 0.04, 0.8, 0.03); } b.set(null, null, false); }
    b.drip(F, 0.4, W - 0.4, 0.82, 0.8, 0.9, 0.035); b.drip(F, 0.4, W - 0.4, -0.02, 0.3, 1.0, 0.11); b.set('paint', '#5b605e', false); b.prof(F, 0, W, 2.8, CORNICE(0.26, 0.2)); b.face([F(0, 3.0, 0.2), F(W, 3.0, 0.2), F(W, 3.32, -hw), F(0, 3.32, -hw)]);
    if (!Builder.level) for (const u of [0.42, W - 0.42]) { b.set('paint', ST, false); const q = u < 1 ? 1 : -1; b.poly((a, v, w) => F(u + q * a, v, w - 0.1), [[0, -1.9], [0.12, -1.9], [1.2, -0.74], [0, -0.74]], -0.08, 0.08); b.pipe(F, u + q * 0.25, -0.7, 2.7, 0.12); }
  }
  b.set('paint', '#3a4240', false); { const F = sides[0]; for (let k = 1; k < 5; k++) b.box(F, W * k / 5 - 0.08, W * k / 5 + 0.08, -0.6, -0.3, -2 * hw + 0.1, -0.1, true, true); }
  K.done(b);
}
