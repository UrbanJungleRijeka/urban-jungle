// The simple far version of all houses, always there (phones): outline, roof, mean colours and a window pattern. Written once by tools/bake_houses.mjs, no three.js here.
// Walls come from the plan of each house, not from its finished walls: one quad per piece of front, one more for its ground floor. Roofs are the upper faces of the finished roofs without the small ones, so far and near have the same outline against the sky.
import { FILL } from './facade.js';
const S8 = v => Math.max(0, Math.min(255, Math.round(v * 255))), root = c => c.slice(0, 3).map(v => S8(Math.sqrt(Math.max(0, v)))), mul = (c, k) => c.map(v => v * k);
/** what weather, plaster and joints take away from the plain colour on average (facade.js); one number for all, set by eye in the picture */
export const WALL = 0.89, FOOT = 0.84;
const fract = v => v - Math.floor(v), SLEEP = col => { const b = root(col).map(v => v / 255), h = fract(b[0] * 37.1 + b[1] * 71.7 + b[2] * 13.3); return S8(fract(Math.sin(h * 23.9 + 2) * 437.5)); }; // hr.z in facade.js: how awake a house is at night
export class FarBuf {
  constructor() { this.P = []; this.N = []; this.UV = []; this.col = []; this.foot = []; this.box = []; this.id = []; this.I = []; this.n = 0; }
  /** corners [x, y, z, u, v] counter-clockwise from outside; col three bytes; win: { foot: colour below v = 0, seed, n, rows, box: [half width, bottom, top, awake] } or null. u, v count windows and storeys */
  poly(pts, nrm, col, win) { const v = this.n, by = (a, b, c, d = 0) => (a | b << 8 | c << 16 | d << 24) | 0, c = by(...col), F = win ? by(...win.foot) : 0, X = win?.box ? by(...win.box) : 0, S = win?.box ? by(win.seed & 255, win.seed >> 8, win.n, win.rows) : 0, m = q => Math.max(1, Math.min(65535, Math.round(q * 256) + 2048)); for (const p of pts) { this.P.push(p[0], p[1], p[2]); this.N.push(Math.round(nrm[0] * 127), Math.round(nrm[1] * 127), Math.round(nrm[2] * 127), 0); if (win) this.UV.push(m(p[3]), m(p[4])); else this.UV.push(0, 0); this.col.push(c); this.foot.push(F); this.box.push(X); this.id.push(S); this.n++; } for (let i = 2; i < pts.length; i++) this.I.push(v, v + i - 1, v + i); }
}
/** a house of the plan: its fronts */
export function farWalls(B, f) {
  const { W } = B; if (!B.walls || !W?.up) return; const yRoof = B.yE + B.parapet, up = mul(W.up.col, WALL), g0 = mul(W.ground?.col ?? W.up.col, FOOT), gl = [0.05, 0.055, 0.06];
  for (const w of B.walls) {
    const at = (s, y, u, v) => [w.ax + w.dx * s, y, w.az + w.dz * s, u, v], N = [w.nx, 0, w.nz], quad = (s0, s1, y0, y1, col, cell) => { if (s1 - s0 < 0.05 || y1 - y0 < 0.05) return; const c = cell ?? { u: () => 0, v: () => 0, win: null }; f.poly([at(s1, y0, c.u(s1), c.v(y0)), at(s0, y0, c.u(s0), c.v(y0)), at(s0, y1, c.u(s0), c.v(y1)), at(s1, y1, c.u(s1), c.v(y1))], N, root(col), c.win); };
    for (const r of w.runs) { if (r.state === 'hidden') continue; const s0 = r.i0 === 0 ? 0 : w.m + r.i0 * w.bw, s1 = r.i1 >= w.n - 1 ? w.L : w.m + (r.i1 + 1) * w.bw, top = r.topY ?? yRoof, o = w.win?.o, fill = w.win?.fill;
      if (r.state === 'blank') { quad(s0, s1, r.bot, top, W.fire0 ? mul(W.fire0.col, WALL) : up); continue; } if (r.state === 'above') quad(s0, s1, r.bot, r.y, up);
      const glass = w.n > 0 && r.rows > 0 && fill && (fill !== FILL.BLIND || B.spec?.farwin) && o && o[2] > o[1], own = r.state === 'open' ? w.bays.filter(q => q.i >= r.i0 && q.i <= r.i1) : []; let bot = r.y, foot = null;
      if (own.length) { const is = (...k) => own.filter(q => k.includes(q.draw ?? q.use)).length / own.length, open = is('shop', 'roller', 'high') * 0.55 + is('window') * 0.2; bot = Math.min(...own.map(q => q.gMin)) - 0.4; foot = g0.map((v, i) => v * (1 - open) + gl[i] * open); } // the ground floor is the part below v = 0 of the same face
      const cell = glass || foot ? { u: s => (glass ? (s - w.m) / w.bw : 0), v: y => (y - r.y) / B.Hf, win: { foot: root(foot ?? up), seed: w.seed & 65535, n: Math.min(255, w.n), rows: Math.min(255, r.rows), box: glass ? [S8(Math.min(1, 2 * o[0] / w.bw)), S8(Math.max(0, o[1]) / B.Hf), S8(Math.min(1, o[2] / B.Hf)), SLEEP(W.up.col)] : null } } : null;
      quad(s0, s1, bot, Math.max(top, bot), w.win ? mul(w.win.col ?? W.up.col, WALL) : up, cell); }
    if (!w.runs.length && w.L > 1) quad(0, w.L, B.y0 - 0.4, B.yE, up); // sheds keep no runs
  }
}
/** upper faces of a finished roof buffer (facade.js RoofBuf): from = first vertex of this tile. least: square metres below which a face is left out. mean: the average look of tiles, flat roof and sheet */
const LOOK = [[0.48, 0.31, 0.225], [0.58, 0.49, 0.38], [0.8, 0.8, 0.8]]; // mean of the pictures times what roofMaterial makes of them
export function farRoof(b, f, least = 5) {
  const [P, N, , C] = b.a; let i = 0; while (i < b.idx.length) { const v = b.idx[i]; let k = 2; while (i < b.idx.length && b.idx[i] === v && b.idx[i + 1] === v + k - 1) { i += 3; k++; } if (N[v * 3 + 1] < 20) continue; const p = j => [P[(v + j) * 3], P[(v + j) * 3 + 1], P[(v + j) * 3 + 2], 0, 0]; let A = 0; const a = p(0); for (let j = 2; j < k; j++) { const c = p(j - 1), d = p(j), x = (c[1] - a[1]) * (d[2] - a[2]) - (c[2] - a[2]) * (d[1] - a[1]), y = (c[2] - a[2]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[2] - a[2]), z = (c[0] - a[0]) * (d[1] - a[1]) - (c[1] - a[1]) * (d[0] - a[0]); A += Math.hypot(x, y, z) / 2; } if (A < least) continue;
    const kind = Math.min(2, Math.floor(C[v * 4 + 3] / 255 * 4 + 0.5)), t = [0, 1, 2].map(c => (C[v * 4 + c] / 255) ** 2 * LOOK[kind][c]); f.poly(Array.from({ length: k }, (_, j) => p(j)), [N[v * 3] / 127, N[v * 3 + 1] / 127, N[v * 3 + 2] / 127], root(t), null); }
}
