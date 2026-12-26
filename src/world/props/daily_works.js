// Larger things that stand at a house wall for a while (props/daily.js): a scooter under a tarpaulin, a pallet of mortar sacks, a sack of sand, washing over a balcony railing. Metres, front = -z, the wall stands at z = 0, origin on the ground. Own shapes, no maker's marks.
import { FG } from './furn_kit.js';
const G = () => new FG(), pair = f => { f(-1); f(1); };
const rand = (q, n = 6) => { const R = () => (q = (q * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) R(); return R; };

/** the cloth along the scooter: x, half width at the top, height of the top, height of the hem; the bars and mirrors hold it up like a tent, the seat is flat, the sides hang straight */
const TARP = [[-0.96, 0.1, 0.62, 0.33], [-0.93, 0.13, 0.76, 0.3], [-0.78, 0.16, 0.84, 0.27], [-0.5, 0.17, 0.83, 0.25], [-0.2, 0.16, 0.81, 0.24], [0.04, 0.15, 0.85, 0.23], [0.24, 0.2, 0.96, 0.22], [0.38, 0.33, 1.08, 0.22], [0.44, 0.36, 1.11, 0.22], [0.52, 0.27, 1.09, 0.23], [0.66, 0.15, 0.86, 0.25], [0.84, 0.1, 0.62, 0.28], [0.9, 0.08, 0.52, 0.3]], WHEELS = [-0.64, 0.68], ZC = -0.46;
/** motor scooter under a tarpaulin: the length runs along x, wheels and stand show below the hem; the tint colours the cloth */
export const coveredScooter = () => {
  const g = G(), n = 9;
  for (const x of WHEELS) { g.m('#17181a', 0.9).tube(Array.from({ length: 18 }, (_, k) => { const a = k / 18 * 6.2832; return [x + Math.cos(a) * 0.185, 0.235 + Math.sin(a) * 0.185, ZC]; }), 0.052, 7, { closed: true }); g.m('#8d9194', 0.4, 0.7).tube([[x, 0.235, ZC - 0.05], [x, 0.235, ZC + 0.05]], 0.125, 12); }
  g.m('#2a2c2e', 0.6, 0.3).bev(-0.02, 0.16, ZC, 0.62, 0.12, 0.3, 0.03); g.tube([[-0.16, 0.2, ZC - 0.1], [-0.2, 0.01, ZC - 0.24]], 0.012, 5); g.m('#6f7376', 0.35, 0.8).tube([[-0.3, 0.24, ZC - 0.17], [-0.78, 0.31, ZC - 0.18]], 0.045, 8);
  const side = ([x, w, top, hem], i, d) => { const o = []; for (let j = 0; j <= n; j++) { const t = j / n, k = Math.max(0, (t - 0.12) / 0.88), wave = Math.sin(i * 2.4 + d) * 0.024 * k + Math.sin(i * 1.1 + 2 * d) * 0.014 * k, ends = Math.min(1, (x + 0.98) / 0.2, (0.94 - x) / 0.32), hang = Math.max(w, 0.09 + 0.12 * ends) + 0.06 * k * ends; o.push([x + Math.sin(i * 1.7 + d * 2) * 0.01 * k, t < 0.12 ? top - (t / 0.12) * 0.035 : top - 0.035 - (top - 0.035 - hem - 0.018 * Math.sin(i * 2.4 + d)) * k, ZC + d * (t < 0.12 ? w * (0.82 + t / 0.12 * 0.18) : w + (hang - w) * Math.min(1, k * 1.15) + wave)]); } return o; };
  const fine = []; for (let i = 0; i < TARP.length - 1; i++) for (let k = 0; k < 3; k++) fine.push(TARP[i].map((v, j) => v + (TARP[i + 1][j] - v) * k / 3)); fine.push(TARP[TARP.length - 1]);
  const rows = fine.map((q, i) => { const L = side(q, i, -1).reverse(), R = side(q, i, 1), dip = q[0] > 0.3 && q[0] < 0.56 ? 0.03 : -0.012; return [...L, [q[0], q[2] - dip, ZC], ...R]; });
  const end = (r, dx) => r.map(([x, y, z], i) => [x + dx * (1 - Math.abs(i / (r.length - 1) * 2 - 1)) * 0.5, y, ZC + (z - ZC) * 0.25]); rows.unshift(end(rows[0], -0.04)); rows.push(end(rows[rows.length - 1], 0.04));
  g.m('#ffffff', 0.6, 0, 'cloth', 1).skin(rows, { wrap: false, both: 0.004 });
  g.m('#2c2f31', 0.8, 0, 'cloth'); { const r = rows[10]; g.tube(r.map(([x, y, z]) => [x, y + 0.005, ZC + (z - ZC) * 1.03]), 0.007, 5, { caps: false }); } return g.build();
};
export const coveredScooterFar = () => {
  const g = G().m('#e4e4e4', 0.6, 0, 'paint', 1), P = [0, 2, 5, 6, 8, 9, 10, 12].map(i => TARP[i]), sec = ([x, w, top, hem]) => { const h = 0.09 + 0.18 * Math.min(1, (x + 0.98) / 0.2, (0.94 - x) / 0.32); return [[x, hem, ZC - h], [x, top - 0.03, ZC - w], [x, top - 0.03, ZC + w], [x, hem, ZC + h]]; };
  for (let i = 0; i < P.length - 1; i++) { const A = sec(P[i]), B = sec(P[i + 1]); for (let k = 0; k < 3; k++) { const q = [A[k], B[k], B[k + 1], A[k + 1]]; g.poly([q, q.slice().reverse()]); } } g.m('#17181a', 0.9); for (const x of WHEELS) g.box(x, 0.03, ZC, 0.36, 0.36, 0.09); return g.build();
};

/** pallet with paper sacks of mortar */
export const sacks = () => {
  const g = G(), zc = -0.52, R = rand(7); g.m('#a98b62', 0.9, 0, 'wood'); for (let k = 0; k < 7; k++) g.bev(-0.54 + k * 0.18, 0.122, zc, 0.13, 0.022, 0.8, 0.003); for (const z of [-0.36, 0, 0.36]) { g.bev(0, 0, zc + z, 1.2, 0.022, 0.1, 0.003); for (const x of [-0.52, 0, 0.52]) g.bev(x, 0.022, zc + z, 0.14, 0.1, 0.1, 0.003); }
  for (let l = 0; l < 4; l++) for (let k = 0; k < (l === 3 ? 3 : 4); k++) { const x = -0.28 + (k % 2) * 0.56, z = zc + (k < 2 ? -0.19 : 0.19), y = 0.146 + l * 0.118; g.m(['#b9a98c', '#c4b599', '#ad9d80'][(R() * 3) | 0], 0.92, 0, 'cloth').bev(x + (R() - 0.5) * 0.04, y, z + (R() - 0.5) * 0.03, 0.55, 0.125, 0.37, 0.045, (R() - 0.5) * 0.09); if (k < 2) g.m('#7e3a2c', 0.85, 0, 'clean').bev(x, y + 0.035, z - 0.196, 0.3, 0.05, 0.02, 0.002); }
  return g.build();
};
export const sacksFar = () => { const g = G().m('#a98b62', 0.9).box(0, 0, -0.52, 1.2, 0.14, 0.8); g.m('#b9a98c', 0.92).box(0, 0.14, -0.52, 1.13, 0.36, 0.76); g.box(-0.1, 0.5, -0.5, 0.8, 0.12, 0.6); return g.build(); };

/** white woven sack of sand, open at the top, four loops */
export const sandBag = () => {
  const g = G(), zc = -0.5, ring = (w, y, r) => Array.from({ length: 20 }, (_, k) => { const a = -k / 20 * 6.2832, c = Math.cos(a), s = Math.sin(a), wob = 1 + 0.025 * Math.sin(k * 3.1 + y * 9); return [Math.sign(c) * Math.abs(c) ** 0.42 * w * wob, y + r * Math.sin(k * 2.3), zc + Math.sign(s) * Math.abs(s) ** 0.42 * w * wob]; });
  g.m('#d6d3c8', 0.85, 0, 'cloth').skin([ring(0.38, 0, 0), ring(0.43, 0.08, 0), ring(0.455, 0.35, 0), ring(0.44, 0.62, 0.006), ring(0.42, 0.78, 0.018), ring(0.39, 0.74, 0.012)], { both: 0.004 }); g.m('#b49a6c', 1, 0, 'stone').skin([ring(0.41, 0.66, 0), ring(0.27, 0.74, 0.01), ring(0.1, 0.83, 0.006), ring(0.01, 0.845, 0)]);
  g.m('#3a5f8a', 0.8, 0, 'cloth'); pair(a => pair(b => g.tube([[a * 0.36, 0.72, zc + b * 0.22], [a * 0.4, 0.92, zc + b * 0.3], [a * 0.33, 0.95, zc + b * 0.36], [a * 0.24, 0.72, zc + b * 0.38]], 0.011, 5))); return g.build();
};
export const sandBagFar = () => { const g = G().m('#d6d3c8', 0.85).box(0, 0, -0.5, 0.88, 0.75, 0.88); g.m('#b49a6c', 1).box(0, 0.75, -0.5, 0.55, 0.06, 0.55); return g.build(); };

/** washing over the railing of a balcony: origin in the middle of the railing's outer edge at the height of the floor, railing 1 m high; x along the railing, at most 2.2 m wide. Three sets: bed linen, shirts and trousers, towels */
const SETS = [[[-0.5, 1.02, 0.74, 0.6, '#d9d6cc'], [0.5, 0.52, 0.42, 0.4, '#d3d0c6'], [0.92, 0.26, 0.3, 0.3, '#8fa3ad']], [[-0.88, 0.36, 0.7, 0.62, '#2f3c4d'], [-0.42, 0.34, 0.66, 0.6, '#5b5548'], [0.12, 0.5, 0.52, 0.5, '#c9c6bc'], [0.66, 0.46, 0.5, 0.48, '#7a3b36']], [[-0.86, 0.42, 0.6, 0.44, '#5f7f98'], [-0.36, 0.42, 0.56, 0.5, '#d8cdb0'], [0.34, 0.66, 0.72, 0.62, '#6c7f63'], [0.94, 0.24, 0.32, 0.3, '#b9b4a8']]];
export const railWash = (k = 0) => { const g = G(); for (const [x, w, a, b, c] of SETS[k]) { g.m(c, 0.95, 0, 'cloth'); const row = (y, z) => Array.from({ length: 10 }, (_, i) => { const u = i / 9 - 0.5, d = 1.03 - y; return [x + u * w * (1 - d * 0.08), y + Math.cos(u * 8 + x) * 0.01 * (d > 0.1 ? 1 : 0.3), z + Math.sin(u * w * 26 + x * 9) * 0.014 * (0.4 + d * 2)]; }); g.skin([row(1.03 - a, -0.05), row(1.03 - a * 0.5, -0.045), row(1.0, -0.035), row(1.035, 0), row(1.0, 0.035), row(1.03 - b, 0.045)], { wrap: false, both: 0.003 }); } return g.build(); };
export const railWashFar = (k = 0) => { const g = G(); for (const [x, w, a, , c] of SETS[k]) g.m(c, 0.95, 0, 'cloth').box(x, 1.03 - a, -0.03, w, a, 0.04); return g.build(); };
