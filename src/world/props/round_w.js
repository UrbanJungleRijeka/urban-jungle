// Version 39: contact wire on slim masts along the single track at Krešimirova, a low raw concrete wall with spray art on the bank beside it, the second post of the yellow plate,
// thin grey posts at Krešimirova and Pomerio, a tall green cabinet, a red tube railing at Laginjina, the open steel roof west of the long hall.
// What stands there and on which side: words of the comparison (Sep 2026). Places only from the track of OpenStreetMap, our kerbs, ground and houses; every size is our own choice.
import * as THREE from 'three';
import { yawTo } from './kit.js';
import { FG } from './furn_kit.js';
import { TAG } from './art.js';
const G = () => new FG(), PLAIN = [0.006, 0.012, 0.012, 0.024]; // PLAIN: a spot in the plain corner of both atlases

/** foot x, z, direction of the track, side (as MASTS in spots.js): 3.1 m from the middle of the track. The first stands before the low wall where the tunnel begins, the last where the tracks part */
const MASTS = [[-426.16, -163.16, -0.963, 0.27, -1], [-460.97, -153.6, -0.971, 0.237, -1], [-497.35, -148.78, -1, -0.002, -1], [-523.31, -155.13, -1, -0.012, 1], [-571.44, -155.68, -0.979, -0.202, -1], [-605.28, -166.05, -0.944, -0.33, -1], [-635.44, -183.02, -0.952, -0.307, 1]];
const STEEL = '#aeb4b0', REACH = 3.1, CONTACT = 5.7, CARRY = 6.95;
/** slim pale mast: one narrow closed section on a concrete foot, one arm with a brace, two brown insulators; origin at the foot, arm along -z */
export const slimMast = q => {
  const g = G().m(STEEL, 0.6, 0.25); if (!q) return g.box(0, -0.3, 0, 0.15, 8.0, 0.13).box(0, 6.95, -1.5, 0.05, 0.05, 2.9).build();
  g.bev(0, -0.5, 0, 0.15, 8.15, 0.13, 0.015); g.box(0, 7.65, 0, 0.18, 0.02, 0.16); g.bev(0, 0.08, 0, 0.3, 0.025, 0.28, 0.005);
  g.m('#a3a097', 0.92, 0, 'stone').box(0, -1.2, 0, 0.5, 1.28, 0.5);
  g.m(STEEL, 0.5, 0.3).rod([0, 6.95, -0.06], [0, 7.02, -REACH], 0.026, 0.026, 6); g.rod([0, 5.95, -0.06], [0, 6.93, -2.1], 0.022, 0.022, 6); g.rod([0, 6.12, -0.4], [0, CONTACT + 0.03, -REACH + 0.06], 0.015, 0.015, 5);
  g.m('#5a2f22', 0.35); for (const y of [6.84, 5.86]) g.cyl(0, y, -0.24, 0.05, 0.05, 0.22, 7); return g.build();
};

/** middle line of the wall, 3.6 m from the middle of the track, on the bank that rises behind it */
const WALL = [[-490.26, -156.12], [-492.19, -155.91], [-494.12, -155.71], [-496.05, -155.5], [-497.6, -155.48], [-499.54, -155.49], [-501.48, -155.49], [-503.42, -155.49], [-505.36, -155.5], [-507.3, -155.5], [-509.24, -155.5], [-511.18, -155.51], [-513.08, -155.52], [-515.02, -155.54], [-516.96, -155.56], [-518.9, -155.58], [-520.84, -155.61]];
const WALL_H = 1.15;
/** one piece, 2 m along x: two rows of raw grey concrete blocks with open joints, thin coping */
export const paintWall = () => {
  const g = G().m('#55544f', 0.96, 0, 'stone').box(0, -0.45, 0, 2, 1.54, 0.19); for (let r = 0; r < 3; r++) for (let k = 0; k < (r % 2 ? 5 : 4); k++) { const w = r % 2 && (k === 0 || k === 4) ? 0.25 : 0.5, x = r % 2 ? (k === 0 ? -0.875 : k === 4 ? 0.875 : -1 + k * 0.5) : -0.75 + k * 0.5; g.m(['#6d6b65', '#64625c', '#75736c'][(r * 2 + k) % 3], 0.95, 0, 'stone').box(x, 0.02 + r * 0.355, 0, w - 0.014, 0.341, 0.22); }
  g.m('#7f7d75', 0.92, 0, 'stone').box(0, 1.09, 0, 2, 0.06, 0.29); return g.build();
};
/** rolled patches of paint under the pieces: [segment of the wall, colour, width, height] and our own pieces, each once: [segment, piece, width] */
const PAINT = [[2, '#4f6973', 1.95, 0.94], [3, '#4f6973', 1.95, 0.94], [5, '#8a6f3c', 1.95, 0.98], [6, '#8a6f3c', 1.95, 0.98], [8, '#474a4b', 1.95, 0.9], [9, '#474a4b', 1.95, 0.9], [11, '#4a6350', 1.95, 0.96], [12, '#4a6350', 1.95, 0.96], [14, '#79463a', 1.95, 0.88], [15, '#8d8a80', 1.95, 0.88]], PIECES = [[2, 0, 1.7], [5, 3, 1.9], [6, 5, 1.5], [9, 4, 1.7], [11, 1, 1.8]];

/** the other end of the two wires with the yellow plate: before the track, behind the crash barrier of the lane, so that nothing crosses the contact wire. foot x, z and height of the top (as LANE in round_v.js) */
export const FAR_POST = [-571.94, -162.53, 12.4];
const wirePost = h => q => { const g = G().m('#c9ccc6', 0.55, 0.35); return (q ? g.rod([0, -0.1, 0], [0, h, 0], 0.085, 0.055, 10).ball(0, h, 0, 0.06, 8, 0.5) : g.box(0, -0.1, 0, 0.14, h + 0.1, 0.14)).build(); };

/** thin grey posts. Krešimirova, house side: between the plane trees up to the side street, then round the corner of house 103680331. Pomerio, side of the green: along the wall, a gap at the opening of the wall, closer before the house */
const POSTS = [[-801.59, -312.74], [-799.97, -312.53], [-798.46, -311.99], [-796.96, -311.45], [-795.45, -310.91], [-793.65, -310.28], [-792.14, -309.76], [-786.1, -307.64], [-784.57, -307.11], [-781.68, -305.67], [-778.53, -304.99], [-777.06, -304.42], [-775.53, -303.94], [-773.93, -303.6], [-762.2, -303.89], [-759.84, -298.3], [-756.79, -297.33], [-755.27, -296.79], [-753.9, -295.87],
  [-464.66, -302.28], [-462.86, -302.38], [-461.05, -302.47], [-459.25, -302.56], [-457.45, -302.65], [-453.87, -302.84], [-452.06, -302.93], [-450.26, -303.02], [-447.88, -303.16], [-446.08, -303.26], [-444.27, -303.36], [-442.47, -303.46], [-440.67, -303.56], [-438.88, -303.66], [-433.48, -303.96], [-429.49, -304.18], [-428.09, -304.26], [-426.69, -304.34], [-425.3, -304.42]];

/** tall green cabinet near the corner of the side street: x, z, direction it looks to (the road) */
const TALL = [-780.16, -307.89, 0.329, 0.944];
export const tallCabinet = q => {
  const g = G(); if (!q) return g.m('#4d6a56', 0.6).box(0, 0, 0, 0.72, 1.72, 0.42).build();
  g.m('#a19c90', 0.9, 0, 'stone').bev(0, -0.15, 0, 0.78, 0.25, 0.48, 0.015); g.m('#4d6a56', 0.6, 0.05).bev(0, 0.1, 0, 0.72, 1.58, 0.42, 0.012); g.m('#43604c', 0.55, 0.05).bev(0, 1.68, -0.01, 0.8, 0.06, 0.5, 0.014);
  g.m('#55725e', 0.58, 0.05).bev(0, 0.16, -0.212, 0.64, 1.46, 0.02, 0.006); g.m('#33473a', 0.7); for (let k = 0; k < 6; k++) g.box(0, 1.42 + k * 0.026, -0.225, 0.4, 0.01, 0.005); for (const y of [0.36, 1.34]) g.cyl(-0.33, y, -0.222, 0.012, 0.012, 0.1, 6); g.m('#2c3133', 0.45, 0.5).bev(0.25, 0.84, -0.23, 0.03, 0.14, 0.02, 0.005);
  g.mat('#fff', 0.7).face(-0.02, 0.72, -0.2265, 0.56, 0.5, TAG(2)); return g.build();
};

/** middle line of the low wall that carries the red railing, 0.4 m before the edge where the ground falls to the office house */
const RED = [[-139.33, -398.88], [-137.7, -396.95], [-134.99, -393.77], [-132.28, -390.61], [-126.85, -384.26], [-121.99, -378.56]];
const RED_L = 2.2;
/** one piece between two gaps, along x: posts stay upright on a slope because the piece is sheared, not turned */
export const redRail = q => {
  const g = G().m('#a29f95', 0.94, 0, 'stone').box(0, -0.7, 0, RED_L + 0.02, 0.92, 0.26); if (!q) { g.m('#a8322b', 0.5, 0.15).box(0, 1.0, 0, 2.02, 0.05, 0.05).box(0, 0.6, 0, 1.9, 0.04, 0.04); for (const x of [-0.96, 0.96]) g.box(x, 0.2, 0, 0.05, 0.82, 0.05); return g.build(); }
  const e = 0.99, r = 0.13, y = 1.03, T = [[-e, 0.2, 0], [-e, y - r, 0]]; for (let k = 1; k < 4; k++) { const a = k * Math.PI / 8; T.push([-e + r - Math.cos(a) * r, y - r + Math.sin(a) * r, 0]); } T.push([-e + r, y, 0]); T.push(...T.slice().reverse().map(p => [-p[0], p[1], 0]));
  g.m('#a8322b', 0.45, 0.15).tube(T, 0.027, 8); g.rod([-e, 0.62, 0], [e, 0.62, 0], 0.02, 0.02, 7); g.rod([0, 0.2, 0], [0, y, 0], 0.022, 0.022, 7); g.m('#8a8d88', 0.6, 0.4); for (const x of [-e, 0, e]) g.cyl(x, 0.215, 0, 0.055, 0.055, 0.014, 8); return g.build();
};

/** open steel roof beside the long hall 103680338, behind the brick wall. Frame: u along the hall to the west from its west end, v from its street side towards the road. Two rows of five posts */
const HALL = { c: [-1205.39, -387.33], u: [-0.9816, -0.1912], v: [0.1912, -0.9816] }, ROOF = { u: [0.6, 31.4], v: [-9.2, 2.6], rows: [1.6, -8], posts: [3, 9.5, 16, 22.5, 29], base: 11.4, under: 3.0, fall: 0.012 };
const hallAt = (u, v) => [HALL.c[0] + HALL.u[0] * u + HALL.v[0] * v, HALL.c[1] + HALL.u[1] * u + HALL.v[1] * v];
/** origin in the middle of the roof at the height of the ground; -z = road, +x = the hall */
export const steelRoof = q => {
  const { u, v, rows, posts, under, fall } = ROOF, L = u[1] - u[0], D = v[1] - v[0], um = (u[0] + u[1]) / 2, vm = (v[0] + v[1]) / 2, g = G(), BAND = 1.05, top = under + BAND;
  g.m('#7c8281', 0.6, 0.35); for (const w of rows) { g.box(0, under - 0.24, -(w - vm), L - 0.3, 0.24, 0.13); for (const p of posts) { const x = um - p, z = -(w - vm); if (q) { g.box(x, -2.4, z, 0.012, 2.4 + under - 0.24, 0.17); for (const s of [-0.085, 0.085]) g.box(x, -2.4, z + s, 0.17, 2.4 + under - 0.24, 0.014); } else g.box(x, -2.4, z, 0.16, 2.4 + under - 0.24, 0.16); } }
  if (q) for (const p of posts) g.box(um - p, under - 0.2, 0, 0.12, 0.2, D - 0.4);
  g.m('#6d6f6c', 0.8, 0.1).box(0, under, 0, L - 0.04, 0.06, D - 0.04); g.m('#9b9c96', 0.85, 0.1).box(0, top - 0.24, 0, L - 0.1, 0.05, D - 0.1);
  const col = '#b9b5a8', BEND = 0.38, n = q ? Math.round(L / 0.4) : 0, m = q ? Math.round(D / 0.4) : 0; g.m(col, 0.62, 0.15); for (const s of [-1, 1]) { g.box(0, under - 0.06, s * (D / 2 - 0.03), L, BAND + 0.06, 0.05); g.box(s * (L / 2 - 0.03), under - 0.06, 0, 0.05, BAND + 0.06, D); }
  for (const [N, W, side] of [[n, L, 0], [m, D, 1]]) for (let k = 0; k < N; k++) for (const s of [-1, 1]) { const c = W / N / 2, a = -W / 2 + (k + 0.5) * W / N + s * c / 2, w = c / Math.cos(BEND), o = 0.012 + c * Math.tan(BEND) / 2, y = under + BAND / 2 - 0.03; if (side) g.face(-L / 2 - o, y, a, w, BAND + 0.05, PLAIN, Math.PI / 2 + s * BEND); else g.face(a, y, -D / 2 - o, w, BAND + 0.05, PLAIN, -s * BEND); } // sheet with folds
  g.m('#8f8d84', 0.6, 0.2).box(0, top, -D / 2, L + 0.22, 0.05, 0.22); g.box(-L / 2, top, 0, 0.22, 0.05, D + 0.22);
  const o = g.build(), P = o.attributes.position; for (let i = 0; i < P.count; i++) if (P.getY(i) > 1) P.setY(i, P.getY(i) + P.getX(i) * fall); return o;
};

export function roundW({ P, Q, S, one, post, span, inc, wires, art }) {
  { const p = one('slimMast', slimMast(1), 420, slimMast(0), 55), W = []; let last = null; for (const [x, z, dx, dz, sd] of MASTS) { const nx = dz * sd, nz = -dx * sd, X = x + nx * REACH, Z = z + nz * REACH, y = P.y(X, Z); p.add(x, y, z, yawTo(nx, nz)); Q.addCircle(x, z, 0.2, P.y(x, z) - 1, y + 7.6, 'pole'); P.occupy(x, z, 0.6); if (last) { W.push([[last[0], last[1] + CARRY + 0.05, last[2]], [X, y + CARRY + 0.05, Z], 0.8, 0.011]); W.push([[last[0], last[1] + CONTACT, last[2]], [X, y + CONTACT, Z], 0.05, 0.011]); } last = [X, y, Z]; inc('slimMast'); } wires(W); }
  { const p = one('paintWall', paintWall(), 240); for (let i = 1; i < WALL.length; i++) { const [ax, az] = WALL[i - 1], [bx, bz] = WALL[i], ya = P.y(ax, az), yb = P.y(bx, bz); span(p, [ax, ya, az], [bx, yb, bz], 2); Q.addSegment(ax, az, bx, bz, Math.min(ya, yb) - 1, Math.max(ya, yb) + WALL_H, 'wall'); P.occupy((ax + bx) / 2, (az + bz) / 2, 1); inc('paintWall'); } }
  if (art) { // paint and pieces on the side of the track; one shape
    const [OX, OZ] = WALL[8], OY = P.y(OX, OZ), g = G(), at = (i, o) => { const [ax, az] = WALL[i - 1], [bx, bz] = WALL[i], l = Math.hypot(bx - ax, bz - az); return [(ax + bx) / 2 + (bz - az) / l * o - OX, (P.y(ax, az) + P.y(bx, bz)) / 2 - OY, (az + bz) / 2 - (bx - ax) / l * o - OZ, yawTo((bz - az) / l, -(bx - ax) / l)]; };
    for (const [i, c, w, h] of PAINT) { const [x, y, z, yaw] = at(i, 0.114); g.m(c, 0.9, 0, 'stone').face(x, y + 0.06 + h / 2, z, w, h, PLAIN, yaw); } g.mat('#fff', 0.85); for (const [i, k, w] of PIECES) { const [x, y, z, yaw] = at(i, 0.12); g.face(x, y + 0.56, z, w, 0.98, TAG(k), yaw); }
    const p = one('trackArt', g.build(), 170, null, 0, art); p.pad = 17; p.add(OX, OY, OZ, 0); inc('trackArt'); }
  { const [x, z, top] = FAR_POST, y = P.y(x, z), m = wirePost(top - y); one('wirePost', m(1), 260, m(0), 60).add(x, y, z, 0); Q.addCircle(x, z, 0.09, y - 1, top, 'pole'); P.occupy(x, z, 0.3); inc('wirePost'); }
  { const p = S('steelPost'); if (p) for (const [x, z] of POSTS) { post(x, z, 0.05, 0.95, [[p, p.add(x, P.y(x, z) - 0.02, z, 0)]]); P.occupy(x, z, 0.2); inc('thinW'); } }
  if (art) { const [x, z, fx, fz] = TALL, y = P.y(x, z); one('tallCabinet', tallCabinet(1), 130, tallCabinet(0), 20, art).add(x, y, z, yawTo(fx, fz)); Q.addCircle(x, z, 0.4, y - 1, y + 1.7, 'pole'); P.occupy(x, z, 0.7); inc('tallCabinet'); }
  { const p = one('edgeRail', redRail(1), 170, redRail(0), 26), M = new THREE.Matrix4(); for (let i = 1; i < RED.length; i++) { const [ax, az] = RED[i - 1], [bx, bz] = RED[i], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / RED_L)), at = k => [ax + (bx - ax) * k / n, az + (bz - az) * k / n];
    for (let k = 0; k < n; k++) { const a = at(k), b = at(k + 1), ya = P.y(...a), yb = P.y(...b), ux = (b[0] - a[0]) / RED_L, uz = (b[1] - a[1]) / RED_L, h = Math.hypot(ux, uz); M.set(ux, 0, -uz / h, (a[0] + b[0]) / 2, (yb - ya) / RED_L, 1, 0, (ya + yb) / 2, uz, 0, ux / h, (a[1] + b[1]) / 2, 0, 0, 0, 1); p.addM(M); P.occupy((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1.1); inc('edgeRail'); }
    const ya = P.y(ax, az), yb = P.y(bx, bz); Q.addSegment(ax, az, bx, bz, Math.min(ya, yb) - 1, Math.max(ya, yb) + 1.05, 'barrier'); } }
  { const { u, v, rows, posts, base } = ROOF, [x, z] = hallAt((u[0] + u[1]) / 2, (v[0] + v[1]) / 2), p = one('steelRoof', steelRoof(1), 520, steelRoof(0), 90); p.pad = 17; p.add(x, base, z, yawTo(HALL.v[0], HALL.v[1])); inc('steelRoof'); for (const w of rows) for (const q of posts) { const [X, Z] = hallAt(q, w); Q.addCircle(X, Z, 0.13, P.y(X, Z) - 1, base + 3, 'pole'); P.occupy(X, Z, 0.4); inc('roofPost'); } }
}
