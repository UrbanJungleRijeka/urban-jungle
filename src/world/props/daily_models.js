// Things people leave at a house wall (props/daily.js): ladder, crates, parcels, bucket and broom, a kitchen chair, a clothes horse. Metres, front = -z, the wall stands at z = 0, origin on the ground. Own shapes, no maker's marks.
import { FG } from './furn_kit.js';
const G = () => new FG(), pair = f => { f(-1); f(1); };
const GALV = '#a9afb0', CARD = ['#a98458', '#b7926a', '#9a784f'];

/** aluminium ladder of 3 m leaning on the wall */
export const ladder = () => { const g = G().m(GALV, 0.42, 0.75), H = 2.95, z = y => -0.78 + 0.74 * y / H, tilt = Math.atan2(0.74, H); pair(s => g.bev(s * 0.2, 0, -0.41, 0.026, 3.04, 0.062, 0.004, 0, tilt)); for (let y = 0.26; y < H; y += 0.28) g.tube([[-0.2, y, z(y)], [0.2, y, z(y)]], 0.015, 7, { caps: false }); g.m('#1d1f20', 0.9); pair(s => g.bev(s * 0.2, 0, -0.785, 0.036, 0.05, 0.08, 0.005)); return g.build(); };
export const ladderFar = () => { const g = G().m(GALV, 0.42, 0.75), t = Math.atan2(0.74, 2.95); pair(s => g.box(s * 0.2, 0, -0.41, 0.03, 3.04, 0.06, 0, t)); for (let y = 0.54; y < 2.9; y += 0.56) g.box(0, y, -0.78 + 0.74 * y / 2.95, 0.4, 0.03, 0.03); return g.build(); };

/** one open plastic crate, 60 x 40 x 27 cm: floor, two rails round, corner posts; the tint colours it */
const crate = (g, x, y, z, ry) => { const c = Math.cos(ry), s = Math.sin(ry), at = (a, b) => [x + a * c + b * s, z - a * s + b * c], B = (a, h, b, w, H, d) => { const [X, Z] = at(a, b); g.bev(X, y + h, Z, w, H, d, 0.004, ry); };
  B(0, 0, 0, 0.56, 0.015, 0.36); for (const h of [0.0, 0.1, 0.215]) { pair(k => B(0, h, k * 0.19, 0.6, h > 0.2 ? 0.055 : 0.05, 0.014)); pair(k => B(k * 0.293, h, 0, 0.014, h > 0.2 ? 0.055 : 0.05, 0.37)); } pair(a => pair(b => B(a * 0.285, 0, b * 0.185, 0.03, 0.27, 0.03))); };
export const crates = () => { const g = G().m('#ffffff', 0.62, 0, 'paint', 1); crate(g, -0.02, 0, -0.27, 0.03); crate(g, 0.01, 0.272, -0.26, -0.06); crate(g, -0.03, 0.544, -0.27, 0.09); crate(g, 0.68, 0, -0.3, -0.22); return g.build(); };
export const cratesFar = () => { const g = G().m('#d8d8d8', 0.62, 0, 'paint', 1); g.box(-0.01, 0, -0.27, 0.6, 0.8, 0.4); g.box(0.68, 0, -0.3, 0.6, 0.27, 0.4, -0.22); return g.build(); };

/** three parcels, taped, two with a paper label */
export const parcels = () => { const g = G(), box = (x, y, z, w, h, d, ry, k, label) => { g.m(CARD[k], 0.88, 0, 'clean').bev(x, y, z, w, h, d, 0.005, ry); const c = Math.cos(ry), s = Math.sin(ry); g.m('#c8a878', 0.35, 0, 'clean').bev(x, y + h - 0.001, z, 0.05, 0.0025, d + 0.002, 0.001, ry); g.bev(x - s * (d / 2), y + h - 0.08, z - c * (d / 2), 0.05, 0.08, 0.003, 0.001, ry); if (label) g.m('#e6e4dc', 0.7, 0, 'clean').bev(x + c * w * 0.26 - s * (d / 2), y + h * 0.34, z - s * w * 0.26 - c * (d / 2), 0.13, 0.09, 0.003, 0.001, ry); };
  box(0, 0, -0.24, 0.52, 0.34, 0.38, 0.05, 0, true); box(0.03, 0.34, -0.22, 0.36, 0.2, 0.28, -0.12, 1, false); box(-0.44, 0, -0.2, 0.28, 0.22, 0.24, 0.2, 2, true); return g.build(); };
export const parcelsFar = () => { const g = G().m(CARD[0], 0.88, 0, 'clean'); g.box(0, 0, -0.24, 0.52, 0.34, 0.38, 0.05); g.box(0.03, 0.34, -0.22, 0.36, 0.2, 0.28, -0.12); g.box(-0.44, 0, -0.2, 0.28, 0.22, 0.24, 0.2); return g.build(); };

/** bucket with a bail, a broom and a mop leaning beside it */
export const broomSet = () => { const g = G(); g.m('#ffffff', 0.5, 0, 'paint', 1).lathe([[0, 0.012], [0.105, 0.012], [0.11, 0], [0.142, 0.255], [0.152, 0.26], [0.152, 0.275], [0.138, 0.272], [0.106, 0.03], [0, 0.03]], 18, 0, 0, -0.24);
  g.m(GALV, 0.4, 0.8).tube(Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI; return [Math.cos(a) * 0.15, 0.262 - Math.sin(a) * 0.045, -0.24 - Math.sin(a) * 0.14]; }), 0.0028, 5);
  g.m('#a8834f', 0.7, 0, 'wood').tube([[0.34, 0.1, -0.3], [0.29, 1.36, -0.02]], 0.0125, 7); g.m('#7e2f26', 0.6).bev(0.342, 0.075, -0.305, 0.28, 0.05, 0.05, 0.008, 0.1); g.m('#3a3226', 0.95, 0, 'cloth').bev(0.342, 0, -0.31, 0.27, 0.078, 0.062, 0.006, 0.1);
  g.m('#c9ccc8', 0.45, 0.3).tube([[-0.31, 0.12, -0.2], [-0.27, 1.28, -0.02]], 0.0115, 7); g.m('#b9b3a2', 0.95, 0, 'cloth'); for (let k = 0; k < 9; k++) { const a = k * 0.698; g.tube([[-0.31, 0.13, -0.2], [-0.31 + Math.cos(a) * 0.045, 0.07, -0.2 + Math.sin(a) * 0.045], [-0.31 + Math.cos(a) * 0.1, 0.008, -0.2 + Math.sin(a) * 0.09]], 0.011, 5); } return g.build(); };
export const broomSetFar = () => { const g = G().m('#d8d8d8', 0.5, 0, 'paint', 1); g.box(0, 0, -0.24, 0.24, 0.27, 0.24); g.m('#a8834f', 0.7).box(0.315, 0.08, -0.16, 0.025, 1.3, 0.025, 0, 0.21); g.m('#3a3226', 0.95).box(0.342, 0, -0.31, 0.27, 0.12, 0.06); return g.build(); };

/** an old kitchen chair put out beside the door, straw seat */
export const homeChair = () => { const g = G().m('#ffffff', 0.62, 0, 'wood', 1), z0 = -0.5, z1 = -0.12; pair(s => { g.tube([[s * 0.19, 0, z0], [s * 0.18, 0.45, z0 + 0.01]], 0.017, 8); g.tube([[s * 0.18, 0, z1 + 0.02], [s * 0.175, 0.45, z1], [s * 0.17, 0.88, z1 + 0.07]], 0.017, 8); for (const y of [0.17, 0.3]) g.tube([[s * 0.187, y, z0], [s * 0.18, y, z1 + 0.01]], 0.009, 6, { caps: false }); });
  for (const [y, z] of [[0.22, z0], [0.34, z0], [0.25, z1 + 0.01]]) g.tube([[-0.185, y, z], [0.185, y, z]], 0.009, 6, { caps: false }); for (const y of [0.6, 0.76]) g.bev(0, y, z1 + 0.028 + (y - 0.6) * 0.16, 0.34, 0.07, 0.014, 0.005, 0, 0.16); g.m('#b99a5f', 0.9, 0, 'wicker').bev(0, 0.435, (z0 + z1) / 2, 0.4, 0.035, 0.4, 0.014); return g.build(); };
export const homeChairFar = () => { const g = G().m('#d8d8d8', 0.62, 0, 'paint', 1); g.box(0, 0.43, -0.31, 0.4, 0.04, 0.4); g.box(0, 0.6, -0.08, 0.36, 0.22, 0.02); pair(s => { g.box(s * 0.18, 0, -0.5, 0.035, 0.44, 0.035); g.box(s * 0.175, 0, -0.11, 0.035, 0.88, 0.035); }); return g.build(); };

/** folding clothes horse with washing: cloth hangs over the bars on both sides */
const CL = ['#d9d6cc', '#5f7f98', '#a5483c', '#c9b27a', '#3d4650', '#8aa08c'];
export const dryer = () => { const g = G().m('#dfe2e2', 0.4, 0.5), zc = -0.42; pair(s => { g.tube([[s * 0.44, 0, zc - 0.3], [s * 0.44, 0.92, zc + 0.26]], 0.009, 6); g.tube([[s * 0.42, 0, zc + 0.3], [s * 0.42, 0.92, zc - 0.26]], 0.009, 6); }); for (let k = 0; k < 6; k++) { const z = zc - 0.26 + k * 0.104; g.tube([[-0.45, 0.93, z], [0.45, 0.93, z]], 0.005, 5, { caps: false }); } pair(s => g.tube([[-0.44, 0.02, zc + s * 0.29], [0.44, 0.02, zc + s * 0.29]], 0.008, 6, { caps: false }));
  const hang = (x, z, w, l1, l2, c) => { g.m(CL[c], 0.95, 0, 'cloth'); const row = (y, Z) => Array.from({ length: 7 }, (_, i) => { const u = i / 6 - 0.5; return [x + u * w * (1 - (0.94 - y) * 0.08), y + Math.cos(u * 9) * 0.006, Z + Math.sin(u * 17 + c) * 0.008 * (1 + (0.94 - y) * 3)]; }); g.skin([row(0.938 - l1, z - 0.016), row(0.938 - l1 * 0.5, z - 0.013), row(0.925, z - 0.01), row(0.94, z), row(0.925, z + 0.01), row(0.938 - l2 * 0.5, z + 0.013), row(0.938 - l2, z + 0.016)], { wrap: false, both: 0.003 }); };
  hang(-0.2, zc - 0.26, 0.42, 0.56, 0.4, 0); hang(0.26, zc - 0.156, 0.3, 0.42, 0.42, 1); hang(-0.14, zc - 0.052, 0.5, 0.48, 0.5, 3); hang(0.24, zc + 0.052, 0.36, 0.5, 0.34, 2); hang(-0.22, zc + 0.156, 0.38, 0.38, 0.44, 5); hang(0.2, zc + 0.26, 0.44, 0.5, 0.52, 4); return g.build(); };
export const dryerFar = () => { const g = G(), zc = -0.42; for (const [x, k, w, h, c] of [[-0.2, 0, 0.42, 0.5, 0], [0.26, 1, 0.3, 0.42, 1], [-0.14, 2, 0.5, 0.48, 3], [0.24, 3, 0.36, 0.45, 2], [-0.22, 4, 0.38, 0.42, 5], [0.2, 5, 0.44, 0.5, 4]]) g.m(CL[c], 0.95, 0, 'cloth').box(x, 0.94 - h, zc - 0.26 + k * 0.104, w, h, 0.02); g.m('#dfe2e2', 0.4, 0.5); pair(s => g.box(s * 0.44, 0, zc, 0.02, 0.94, 0.02)); return g.build(); };
