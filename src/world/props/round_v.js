// Version 38: true shapes for railings we already had (Zajca, Bačića), the wooden kiosk before the lattice hall in Krešimirova, the yellow plate between two wires over the lane down.
// What stands there and on which side: words of the comparison (new look 25 Dec, pictures Sep 2026). Places only from OpenStreetMap, our kerbs and our own older places; every size is our own choice.
import { yawTo } from './kit.js';
import { FG } from './furn_kit.js';
import { FAR_POST } from './round_w.js';
const G = () => new FG(), WHITE = '#e9e8e2';

/** Zajca: single white hoops side by side with small gaps, two legs, rounded corners, nothing inside. One per 2.08 m */
export const hoop = q => {
  const g = G().m(WHITE, 0.45, 0.15), w = 0.93, H = 0.98, r = 0.16, n = q ? 5 : 1, p = [[-w, -0.15, 0]];
  for (let i = 0; i <= n; i++) { const a = Math.PI / 2 * i / n; p.push([-w + r - Math.cos(a) * r, H - r + Math.sin(a) * r, 0]); }
  for (let i = 0; i <= n; i++) { const a = Math.PI / 2 * i / n; p.push([w - r + Math.sin(a) * r, H - r + Math.cos(a) * r, 0]); }
  p.push([w, -0.15, 0]); return g.tube(p, 0.028, q ? 8 : 3).build();
};
/** Zajca, on the line of the railing: from three hoops before the joint of the middle and the plain house, and before the market hall */
export const isHoop = (x, z) => z > 226 && z < 294 && x > 34 && x < 125;

/** Bačića: upper tube brown-red, lower tube and posts white. 2.08 m along x */
export const redRail = q => {
  const g = G().m(WHITE, 0.45, 0.15); for (const x of [-1.02, 1.02]) q ? g.rod([x, -0.15, 0], [x, 0.96, 0], 0.03, 0.03, 7) : g.box(x, 0, 0, 0.055, 0.97, 0.055);
  if (q) g.rod([-1.05, 0.5, 0], [1.05, 0.5, 0], 0.024, 0.024, 7); else g.box(0, 0.48, 0, 2.1, 0.045, 0.045);
  g.m('#7a3226', 0.5, 0.12); if (q) g.rod([-1.05, 0.98, 0], [1.05, 0.98, 0], 0.03, 0.03, 8); else g.box(0, 0.95, 0, 2.1, 0.06, 0.06); return g.build();
};

/** wooden kiosk, 4.4 x 3 m, on the slab of the pavilion that stood here: honey boards below, dark brown frames, band of glass with pale blinds behind it, dark roof with a wide edge that slopes a little, door on the west side, a plant on a frame beside it. Front = -z */
export const woodKiosk = q => {
  let s = 41; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, X = 2.1, Z = 1.4, g = G().m('#b1a996', 0.9, 0, 'stone').box(0, -0.5, 0, 4.7, 0.56, 3.3), HONEY = ['#b98a4e', '#b28146', '#c09355', '#ad7d45'];
  // boards: near one by one, far one plain wall
  if (q) for (let k = 0; k < 6; k++) { const y = 0.06 + k * 0.165; for (const e of [-1, 1]) { g.m(HONEY[(k * 3 + (e > 0 ? 1 : 0)) % 4], 0.78, 0, 'wood').box(0, y, e * Z, 2 * X, 0.158, 0.05); g.m(HONEY[(k + 2) % 4], 0.78, 0, 'wood').box(e * X, y, 0, 0.05, 0.158, 2 * Z); } }
  else { g.m('#b5864b', 0.8, 0, 'wood'); for (const e of [-1, 1]) { g.box(0, 0.06, e * Z, 2 * X, 0.99, 0.05); g.box(e * X, 0.06, 0, 0.05, 0.99, 2 * Z); } }
  // window band: one smooth pane, so that it mirrors the sky a little; the colour is that of the pale blinds behind it
  g.m('#aeada3', 0.09, 0.3); for (const e of [-1, 1]) { g.box(0, 1.05, e * (Z - 0.03), 2 * X - 0.1, 1.2, 0.02); g.box(e * (X - 0.03), 1.05, 0, 0.02, 1.2, 2 * Z - 0.1); }
  g.m('#46301f', 0.7, 0, 'wood'); for (const e of [-1, 1]) { for (const y of [1.03, 2.2]) { g.box(0, y, e * Z, 2 * X + 0.08, 0.09, 0.09); g.box(e * X, y, 0, 0.09, 0.09, 2 * Z + 0.08); } for (const x of q ? [-X, -0.7, 0.7, X] : [-X, X]) g.box(x, 0.06, e * Z, 0.1, 2.24, 0.1); if (q) g.box(e * X, 1.05, 0.5, 0.08, 1.2, 0.08); }
  // door in one end wall
  g.m('#4d3522', 0.7, 0, 'wood').box(-X - 0.03, 0.06, -0.62, 0.05, 2.1, 0.88); if (q) { g.m('#b9b3a4', 0.4, 0.4).box(-X - 0.075, 1.05, -0.28, 0.03, 0.14, 0.035); g.m('#aeada3', 0.09, 0.3).box(-X - 0.058, 1.25, -0.62, 0.012, 0.7, 0.56); }
  // roof with a wide dark edge
  g.m('#3b3a38', 0.88); if (q) g.box(0, 2.36, 0, 2 * X + 1.1, 0.07, 2 * Z + 1.1, 0, -0.045); else g.box(0, 2.34, 0, 2 * X + 1.1, 0.12, 2 * Z + 1.1); if (q) { g.m('#33261b', 0.75, 0, 'wood').box(0, 2.22, -Z - 0.52, 2 * X + 1.1, 0.16, 0.05); g.box(0, 2.36, Z + 0.52, 2 * X + 1.1, 0.16, 0.05); }
  // plant on its frame, beside the corner with the door
  g.m('#5d452c', 0.85, 0, 'wood'); for (const x of [-X + 0.1, -X + 1.2]) g.box(x, 0, -Z - 0.28, 0.05, 2.1, 0.05); for (const y of q ? [0.6, 1.1, 1.6, 2.05] : [2.05]) g.box(-X + 0.65, y, -Z - 0.28, 1.15, 0.035, 0.035);
  // pointed leaves, tip down, both faces; thick at the top, thin towards the foot; a dark layer close to the frame, lighter leaves before it
  const V = ['#22381a', '#2c4620', '#36532a', '#435f2e'], n = q ? 340 : 72, F = [[0, -0.56], [0.44, -0.08], [0.27, 0.4], [-0.27, 0.4], [-0.44, -0.08]], L = [[], [], [], []];
  for (let k = 0; k < n; k++) {
    const y = 0.12 + 2.08 * (1 - Math.pow(R(), 1.7)), deep = k % 3 === 0, w = 0.34 + 0.86 * Math.min(1, y / 1.5), cx = -X + 0.65 + (R() - 0.5) * w, cz = -Z - (deep ? 0.27 : 0.31 + R() * 0.07), d = (q ? 0.1 + R() * 0.06 : 0.23), a = (R() - 0.5) * 1.5, b = (R() - 0.35) * 0.9, c = (R() - 0.5) * 1.3;
    const o = F.map(([u, v]) => { const x = (u * Math.cos(c) - v * Math.sin(c)) * d, h = (u * Math.sin(c) + v * Math.cos(c)) * d, z = h * Math.sin(b); return [cx + x * Math.cos(a) + z * Math.sin(a), y + h * Math.cos(b), cz - x * Math.sin(a) + z * Math.cos(a)]; }); L[deep ? k % 2 : 1 + (k * 7 + (k >> 2)) % 3].push(o, o.slice().reverse());
  }
  L.forEach((l, k) => g.m(V[k], 0.82, 0, 'clean').poly(l)); if (q) { g.m('#4a3a28', 0.9, 0, 'wood'); for (const [a, b] of [[0.5, 0.3], [0.66, 0.62], [0.78, 1.0]]) { g.rod([-X + 0.6 + (a - 0.6) * 0.4, 0, -Z - 0.3], [-X + a, 0.95, -Z - 0.27], 0.014, 0.011, 5); g.rod([-X + a, 0.95, -Z - 0.27], [-X + b, 2.05, -Z - 0.3], 0.011, 0.007, 5); } }
  return g.build();
};

/** Krešimirova, the lane down: post in the line of the parapet between the lane and the ramp, before the word VLAK; the other end of the wires on a second post before the track (round_w.js); front = against those who drive down.
 *  The post stands on the wall (0.45 m thick, top at about 5.98), 0.11 m from its solid and behind the crash barrier, so it needs no solid of its own. Heights are our own choice: 5.7 m clear under the plate */
const LANE = { post: [-569.63, -167.52], front: [-0.796, -0.605], side: [-2.25, 0.49], foot: 5.65, plate: 11.42, top: 12.4 };
/** pale post with the plate in one model; origin at the foot of the post. The plate: yellow with a dark diamond, no letters */
const platePost = q => {
  const [x, z] = LANE.side, y = LANE.plate - LANE.foot, g = G().m('#c9ccc6', 0.55, 0.35); q ? g.rod([0, 0, 0], [0, LANE.top - LANE.foot, 0], 0.085, 0.055, 10) : g.box(0, 0, 0, 0.14, LANE.top - LANE.foot, 0.14); if (q) g.ball(0, LANE.top - LANE.foot, 0, 0.06, 8, 0.5);
  g.m('#e0b21c', 0.5, 0.1).box(x, y, z, 0.76, 0.56, 0.02); g.m('#24262a', 0.6); for (const e of [-1, 1]) g.box(x, y + 0.14, z + e * 0.012, 0.28, 0.28, 0.004, 0, 0, Math.PI / 4); if (q) { g.m('#8a8f90', 0.5, 0.5); for (const o of [-0.24, 0.24]) for (const h of [0.56, -0.05]) g.box(x + o, y + h, z, 0.03, 0.05, 0.03); } return g.build();
};
/** Krešimirova: low wall of grey blocks with a white rail of two bars along the pavement before the kiosk and on both sides of it. Our own line: 1.8 m behind the crash barrier, west of the kiosk behind the plane tree; it ends at the next tree in the east. Points x, z */
const LOW = [[-601.23, -182.12], [-599.76, -181], [-598.29, -179.88], [-596.81, -178.76], [-595.34, -177.65], [-593.87, -176.53], [-592.39, -175.41], [-591.74, -176.27], [-590.18, -175.08], [-588.61, -173.89], [-587.04, -172.7], [-585.48, -171.51], [-583.91, -170.32], [-582.35, -169.13], [-580.78, -167.94], [-579.22, -166.75], [-577.65, -165.56]];
const blockWall = q => {
  const g = G(), C = ['#98968f', '#8b8983', '#a19f97', '#918f88']; g.m('#77756f', 0.95, 0, 'stone').box(0, -0.35, 0, 2, 0.95, q ? 0.25 : 0.3); if (q) for (let r = 0; r < 3; r++) for (let k = 0; k < 5; k++) { const w = 0.388, x = -1 + 0.4 * k + 0.2; if (r % 2 && k === 4) continue; g.m(C[(k * 3 + r * 5) % 4], 0.92, 0, 'stone').box(x + (r % 2 ? 0.2 : 0), 0.004 + r * 0.196, 0, w, 0.186, 0.29); } if (q) for (const e of [-1, 1]) g.m(C[e > 0 ? 1 : 2], 0.92, 0, 'stone').box(e * 0.9, 0.2, 0, 0.19, 0.186, 0.29);
  g.m('#aaa89f', 0.88, 0, 'stone').box(0, 0.59, 0, 2, 0.07, 0.35); g.m(WHITE, 0.45, 0.15); for (const x of q ? [-0.98, 0] : [-0.98]) g.box(x, 0.65, 0, 0.05, 0.47, 0.05); for (const y of [0.84, 1.08]) q ? g.rod([-1, y, 0], [1, y, 0], 0.022, 0.022, 7) : g.box(0, y - 0.02, 0, 2, 0.045, 0.045); return g.build();
};
export function roundV({ P, Q, one, span, inc, wires }) {
  { const p = one('blockWall', blockWall(1), 190, blockWall(0), 26); for (let i = 1; i < LOW.length; i++) { const [ax, az] = LOW[i - 1], [bx, bz] = LOW[i], ya = P.y(ax, az), yb = P.y(bx, bz); span(p, [ax, ya, az], [bx, yb, bz], 2); Q.addSegment(ax, az, bx, bz, Math.min(ya, yb) - 1, Math.max(ya, yb) + 1.1, 'wall'); P.occupy((ax + bx) / 2, (az + bz) / 2, 1); inc('blockWall'); } }
  const { post: [x, z], front, foot, plate } = LANE, [X, Z] = FAR_POST; one('platePost', platePost(1), 260, platePost(0), 60).add(x, foot, z, yawTo(...front)); wires([plate - 0.05, plate + 0.61].map(y => [[x, y + 0.03, z], [X, y + 0.03, Z], 0.03, 0.008])); inc('platePost');
}
