// What stands at the starts and finishes of the circuits (docs/review/compare_e.md section 3). Called from spots.js: fixed places, nothing random, at least 1 m outside every free width.
// After a change: a dump, `node tools/baytest.mjs <dump.json>` and `node tools/arcade_bot.mjs verify`.
import * as THREE from 'three';
import { Geo, yawTo, sent } from './kit.js';
import { weathered } from './furn_kit.js';
import { steelPost } from './extra_models.js';
import { MESH } from './places.js';

const G = () => new Geo(), PI = Math.PI, D2 = Math.hypot, BLACK = 0x24272a, GREY = 0xffffff, SIDE = -1;

/* ---------------------------------------------------------------- places */
/** rows of steel posts: tint, then x, z, x, z ... */
const POST_ROWS = [
  [GREY, -252.11, -618.66, -256.29, -616.35, -258.65, -617.45, -260.7, -618.7, -262.79, -619.88, -268.47, -624.54, -270.59, -625.66, -272.69, -626.83, -274.82, -627.94, -276.94, -629.06, -279.07, -630.17, -281.19, -631.3, -283.48, -632.53, -285.6, -633.66, -287.72, -634.79, -289.8, -635.98],
  [GREY, -256.19, -605.89, -258.31, -607.02, -260.6, -608.25, -262.72, -609.38, -265.02, -610.6, -267.31, -611.82, -274.55, -613.97, -276.7, -615.05, -278.96, -616.32, -281.08, -617.45, -283.2, -618.58, -285.32, -619.71, -287.46, -620.8, -289.56, -621.97, -291.87, -623.15, -293.97, -624.31, -296.09, -625.44],
  [GREY, 561.91, -99.81, 563.93, -101.09, 566.22, -101.91, 568.07, -103.47, 570.13, -104.68, 572.14, -105.97, 574.29, -107.04, 576.32, -108.31, 578.39, -109.52, 580.51, -110.65, 582.55, -111.9, 584.64, -113.06, 586.7, -114.26, 588.87, -115.27, 590.85, -116.65, 592.93, -117.83, 595.02, -119.01, 597.11, -120.19, 599.21, -121.38, 601.32, -122.59, 603.55, -123.66],
  [BLACK, 677.52, 236.79, 675.5, 235.46, 673.48, 234.11, 671.48, 232.77, 669.49, 231.42, 667.49, 230.07, 665.51, 228.65, 663.44, 227.28, 661.56, 225.91, 659.7, 224.45, 657.91, 222.9, 656.21, 221.3, 654.57, 219.68, 652.85, 217.93, 651.17, 216.18, 649.5, 214.43, 647.58, 212.94, 646.32, 210.81, 644.58, 209.13, 642.85, 207.41, 641.18, 205.6, 639.65, 203.65],
  [BLACK, -1108.81, -387.98, -1106.28, -387.41, -1104.02, -386.52, -1101.48, -385.97, -1098.94, -385.42, -1096.55, -385.12, -1091.89, -383.88, -1089.52, -383.35, -1087.01, -383.4, -1084.76, -382.27, -1082.04, -382.95, -1080.05, -381.52, -1077.71, -380.68, -1075.4, -379.86, -1072.69, -380.57, -1071.13, -378.68, -1068.63, -377.99, -1066.13, -377.29],
];
/** wheeled containers at the kerb: x, z, front, colour */
const BINS = [[88.3, -123.75, 0.319, -0.948, 0x2f6b3c], [89.81, -123.23, 0.319, -0.948, 0xd9a91e], [-296.96, -607.18, -0.776, 0.631, 0x2f6b3c], [-295.92, -605.97, -0.776, 0.631, 0x2f6b3c], [-294.93, -604.71, -0.776, 0.631, 0x2f6b3c], [-293.92, -603.47, -0.776, 0.631, 0x2f6b3c], [-292.9, -602.24, -0.776, 0.631, 0x2f6b3c], [-291.92, -600.98, -0.776, 0.631, 0xd9a91e], [-290.91, -599.74, -0.776, 0.631, 0xd9a91e], [-289.9, -598.49, -0.776, 0.631, 0xd9a91e], [1046.73, 72.11, 0.623, -0.782, 0x2a5a94], [1045.43, 71.17, 0.623, -0.782, 0xd9a91e]];
/** Riva: grey masts on the quay behind the tracks: x, z, lean along the quay and across it in radians, height. Looks only: they stand 17 m and more from the road */
const MASTS = [[-150.2, 159.6, 0.1, 0.03, 15.2], [-144.6, 162.5, -0.13, 0.02, 14.4], [-140.9, 164.8, 0.02, -0.04, 16], [-134.3, 168.1, 0.15, 0, 14.8], [-129.8, 170.7, -0.09, 0.05, 15.6], [-122.9, 174.4, -0.16, -0.02, 14.2], [-118.7, 176.9, 0.07, 0.03, 15.8], [-111.6, 180.6, 0.13, -0.03, 14.6], [-107.4, 183.1, -0.03, 0.04, 16.2], [-101.8, 186.2, -0.12, 0, 15]], QUAY = [0.877, 0.481];
/** Bačića: slab-shaped advert tower: x, z, front. Own choice from OpenStreetMap: the line of the yard road (edge 1189) carried on 8 m beyond its end, on the paving just behind the green strip; front against
 *  the driving direction of the road (edge 450). Size and picture are our own design */
const TOWER = [443.21, 410.67, -0.96, -0.28];
/** Trg braće Mažuranića: cafe on the corner. Corner of the house, radius of the fence, its angles; parasols [angle, radius] */
const CAFE = { c: [844.9, 112.3], r: 5.4, from: -30, to: 95, para: [[-8, 3.2], [62, 3.2]], along: [0.465, -0.885], bench: [[27, 4.55], [88, 4.5]] };
/** Trsat: terrace left of the finish. Origin at the edge of the pavement, u along it, v away from the road */
const TRSAT = { o: [1105.5, -407.6], u: [0.8, -0.6], v: [-0.6, -0.8], from: 2.2, to: 8.8, back: 6.6 }, POLES = [[1111.2, -397.6], [1113.6, -399.4], [1115.9, -401.3]];
/** Radićeva: white rail in front of the hedge outside the bend. It follows our own kerb line round the whole outside of the bend; that length is our own choice */
const WHITE_RAIL = [[982.25, -259.31], [987.42, -264.58], [993, -270.83], [996.34, -274.54], [1003.14, -282.14], [1009.33, -289.06], [1013.41, -293.62], [1015.47, -295.65]];

/** Nazora: green mesh fence south of the start, painted stones at its foot */
const GREEN_FENCE = [[229, -251], [226.97, -250.87], [223.02, -250.31], [219.11, -249.75], [215.25, -249.14], [211.49, -248.11], [207.71, -247.71], [204.24, -246.84], [202, -246.02]];
/** Delta: brown direction sign: x, z, front */
const BROWN = [384.02, 290.21, -0.738, 0.675];

/* ---------------------------------------------------------------- models */
/** slim dark post: the light steel post takes no tint */
export const darkPost = () => steelPost('#2b3033', '#3c4346', 0.42, 0.35);
const greenMesh = () => { const g = G().mat('#2f6b46', 0.55, 0.25); g.rod([-1.2, -0.15, 0], [-1.2, 2.3, 0], 0.03, 0.03, 6); for (const y of [0.08, 2.24]) g.rod([-1.2, y, 0], [1.2, y, 0], 0.016, 0.016, 4); g.mat('#3f8f60', 0.6, 0.2); for (const x of [-0.6, 0.6]) for (const a of [0, PI]) g.face(x, 1.16, 0, 1.2, 2.2, MESH, a); return g.build(); };
const stone = () => { const g = G().mat('#dedbd0', 0.85); g.ball(0, 0.07, 0, 0.17, 9, 0.72); return g.build(); };
const signGeo = () => { const g = G().mat('#8d9293', 0.45, 0.5); for (const x of [-0.85, 0.85]) g.rod([x, -0.2, 0.06], [x, 3.1, 0.06], 0.035, 0.035, 8); g.mat('#777c7d', 0.6, 0.3).box(0, 1.55, 0.02, 2.36, 1.5, 0.03); g.mat('#fff', 0.4).face(0, 2.3, 0, 2.4, 1.54, [0.02, 0, 0.98, 1]); return g.build(); };
const slant = (h, far) => { const g = G().mat('#8f9698', 0.45, 0.45); g.cyl(0, -0.3, 0, 0.13, 0.055, h + 0.3, far ? 5 : 10); if (!far) { g.mat('#6d7375', 0.5, 0.45).cyl(0, 0, 0, 0.24, 0.24, 0.05, 12).cyl(0, 0.05, 0, 0.17, 0.15, 0.5, 10).cyl(0, h, 0, 0.075, 0.075, 0.08, 8); } return g.build(); };
const towerGeo = far => { const g = G().mat('#c9ccc8', 0.55, 0.2); for (const s of [-1, 1]) g.box(s * 1.52, 0, 0, 0.16, 7.7, 0.5); g.box(0, 7.54, 0, 2.9, 0.16, 0.5).box(0, 0, 0, 2.9, 1.25, 0.44); if (!far) g.mat('#8d9190', 0.7).box(0, -0.4, 0, 3.6, 0.5, 0.95).mat('#a7aba7', 0.55, 0.2).box(0, 1.25, 0, 2.9, 0.07, 0.5); g.mat('#fff', 0.35).face(0, 4.43, -0.2, 2.9, 6.24, [0.03, 0, 0.97, 1]).face(0, 4.43, 0.2, 2.9, 6.24, [0.03, 0, 0.97, 1], PI); return g.build(); };
/** low fence of brown boards with a plant box behind it, 1.2 m */
const boardFence = far => { const g = G().mat('#4b3627', 0.8); if (far) g.box(0, 0.06, 0, 1.2, 0.74, 0.06); else { for (let k = 0; k < 5; k++) g.box(0, 0.08 + k * 0.145, 0, 1.2, 0.12, 0.028); g.mat('#3b2a1f', 0.8); for (const x of [-0.56, 0.56]) g.box(x, -0.12, 0.03, 0.07, 0.96, 0.07); g.box(0, 0.8, 0.01, 1.22, 0.035, 0.11); }
  g.mat('#463124', 0.85).box(0, 0.42, 0.2, 1.12, 0.3, 0.28).mat('#33271b', 1).box(0, 0.715, 0.2, 1.06, 0.012, 0.23);
  let s = 11; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; const n = far ? 7 : 64; for (let i = 0; i < n; i++) { g.mat(['#4d6b35', '#5d7c3e', '#3f5a2c', '#6d8748'][i % 4], 0.85); const x = -0.5 + R(), z = 0.2 + (R() - 0.5) * 0.26, a = R() * 6.28, h = (far ? 0.3 : 0.12) + R() * 0.24, w = far ? 0.16 : 0.035 + R() * 0.03, lx = Math.cos(a) * 0.09, lz = Math.sin(a) * 0.09, px = -Math.sin(a) * w, pz = Math.cos(a) * w, A = [x - px * 0.3, 0.72, z - pz * 0.3], B = [x + px * 0.3, 0.72, z + pz * 0.3], C = [x + lx + px, 0.72 + h * 0.6, z + lz + pz], T = [x + lx * 1.9, 0.72 + h, z + lz * 1.9], D = [x + lx - px, 0.72 + h * 0.6, z + lz - pz]; g.poly([[A, B, C, T, D], [D, T, C, B, A]]); } return g.build(); };
/** brown wind screen, 1.7 m wide */
const windScreen = far => { const g = G().mat('#3d2c22', 0.55, 0.2); if (far) return g.mat('#5b3d2c', 0.8).box(0, 0.05, 0, 1.7, 1.3, 0.04).build(); for (const x of [-0.83, 0.83]) g.box(x, 0, 0, 0.05, 1.38, 0.05).box(x, 0, 0, 0.09, 0.015, 0.5); g.box(0, 1.33, 0, 1.7, 0.045, 0.05).box(0, 0.12, 0, 1.62, 0.04, 0.04).mat('#5b3d2c', 0.85).box(0, 0.16, 0, 1.6, 0.76, 0.02).mat('#6b4a36', 0.8).box(0, 0.92, 0, 1.6, 0.03, 0.035).mat('#5b3d2c', 0.85).box(0, 0.95, 0, 1.6, 0.38, 0.018); return g.build(); };
/** white pipe rail with two bars, 2 m */
export const pipe2 = far => { const g = G().mat('#dfe1dd', 0.45, 0.1); if (far) return g.box(0, 0.93, 0, 2, 0.05, 0.05).box(0, 0.48, 0, 2, 0.045, 0.045).box(-1, -0.1, 0, 0.045, 1.05, 0.045).build(); g.rod([-1, -0.12, 0], [-1, 0.95, 0], 0.022, 0.022, 7).rod([1, -0.12, 0], [1, 0.95, 0], 0.022, 0.022, 7); for (const y of [0.5, 0.95]) g.rod([-1, y, 0], [1, y, 0], 0.024, 0.024, 7); return g.build(); };

/** own motif: night sea with a pale moon and a gull, no text */
function motif(ctx) {
  const W = ctx.quality.name === 'low' ? 256 : 512, H = W * 2, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), k = W / 512; g.scale(k, k);
  const sky = g.createLinearGradient(0, 0, 0, 1024); sky.addColorStop(0, '#122544'); sky.addColorStop(1, '#1d3d66'); g.fillStyle = sky; g.fillRect(0, 0, 512, 1024); g.fillStyle = '#e9e2cb'; g.beginPath(); g.arc(300, 330, 112, 0, 7); g.fill(); g.fillStyle = '#d5ccb0'; for (const [x, y, r] of [[262, 300, 20], [330, 372, 28], [340, 280, 12]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  for (const [y, a, l, p, col] of [[640, 16, 78, 0.4, '#2f638f'], [716, 20, 64, 2.2, '#27547c'], [800, 18, 86, 4.1, '#1c4064'], [890, 22, 70, 1.1, '#142f4c']]) { g.fillStyle = col; g.beginPath(); g.moveTo(0, 1024); for (let x = 0; x <= 512; x += 8) g.lineTo(x, y + Math.sin(x / l + p) * a); g.lineTo(512, 1024); g.fill(); }
  g.strokeStyle = '#f0ece0'; g.lineWidth = 11; g.lineCap = 'round'; for (const [x, y, s] of [[150, 200, 1.3], [96, 300, 0.7]]) { g.beginPath(); g.moveTo(x - 58 * s, y - 14 * s); g.quadraticCurveTo(x - 24 * s, y - 40 * s, x, y); g.quadraticCurveTo(x + 24 * s, y - 40 * s, x + 58 * s, y - 14 * s); g.stroke(); }
  g.fillStyle = '#fff'; g.fillRect(0, 0, 14, 1024); // plain parts of the model take their colour from this strip
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ctx.quality.aniso; sent(ctx, t); return t;
}

/** brown board with two directions */
function board(ctx) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 480; const g = c.getContext('2d'); g.fillStyle = '#5b3a22'; g.fillRect(0, 0, 768, 480); g.strokeStyle = '#f1ede2'; g.lineWidth = 9; g.strokeRect(26, 14, 728, 452); g.beginPath(); g.moveTo(26, 240); g.lineTo(754, 240); g.stroke();
  g.fillStyle = '#f1ede2'; g.font = '700 104px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; g.textBaseline = 'middle'; g.fillText('Trsat', 230, 132); g.fillText('Stari grad', 230, 358); g.lineWidth = 18; g.lineCap = g.lineJoin = 'round'; for (const [y, a] of [[128, 0], [354, -0.8]]) { g.save(); g.translate(130, y); g.rotate(a); g.beginPath(); g.moveTo(0, 62); g.lineTo(0, -62); g.moveTo(-34, -24); g.lineTo(0, -62); g.lineTo(34, -24); g.stroke(); g.restore(); }
  g.fillStyle = '#fff'; g.fillRect(0, 0, 14, 480); const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ctx.quality.aniso; sent(ctx, t); return t;
}

export function* createStarts({ ctx, P, S, one, post, span, inc, dark }) {
  const Q = ctx.colliders, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
  /** thin floor that follows the ground: rows of points [x, z] */
  yield 74; const floor = (rows, col, up = 0.045) => { const g = G().mat(col, 0.95), at = rows.map(r => r.map(([x, z]) => [x, P.y(x, z) + up, z])); let x0 = at[0][0][0], y0 = at[0][0][1], z0 = at[0][0][2]; for (const r of at) for (const p of r) { p[0] -= x0; p[1] -= y0; p[2] -= z0; } for (let i = 1; i < at.length; i++) for (let j = 1; j < at[i].length; j++) { const a = at[i - 1][j - 1], b = at[i - 1][j], c = at[i][j], d = at[i][j - 1], up1 = (b[0] - a[0]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[0] - a[0]) < 0; g.poly([up1 ? [a, b, c, d] : [d, c, b, a]]); } return { geo: g.build(), at: [x0, y0, z0] }; };
  yield 75; const lay = (name, f) => { const p = one(name, f.geo, 170); p.pad = 9; p.lods[0].cast = false; p.add(...f.at, 0); };

  yield 77; { for (const [tint, ...a] of POST_ROWS) { const sp = tint === BLACK ? dark : S('steelPost'); if (sp) for (let i = 0; i < a.length; i += 2) { const x = a[i], z = a[i + 1]; post(x, z, 0.06, 0.95, [[sp, sp.add(x, P.y(x, z) - 0.02, z, 0)]]); inc('startPost'); } } }
  yield 78; { const w = S('waste1100'); if (w) for (const [x, z, fx, fz, t] of BINS) { post(x, z, 0.5, 1.25, [[w, w.add(x, P.y(x, z), z, yawTo(fx, fz) + ((x * 7) % 1) * 0.1, 1, 1, 1, 0, 0, t)]]); P.occupy(x, z, 0.8); inc('startBin'); } }
  yield 79; { const p = one('quayMast', slant(15, 0), 900, slant(15, 1), 120); for (const [x, z, a, b, h] of MASTS) { _q.setFromEuler(_e.set(b, Math.atan2(-QUAY[1], QUAY[0]), -a, 'YXZ')); _m.compose(new THREE.Vector3(x, P.y(x, z) - 0.02, z), _q, new THREE.Vector3(1, h / 15, 1)); p.addM(_m); inc('quayMast'); } }
  yield 80; { const [x, z, fx, fz] = TOWER, y = P.y(x, z), p = one('advertTower', towerGeo(0), 700, towerGeo(1), 90, weathered(ctx, motif(ctx), { ground: 1, dirt: 0.8 })); p.add(x, y, z, yawTo(fx, fz)); Q.addRing([[-1.65, -0.3], [1.65, -0.3], [1.65, 0.3], [-1.65, 0.3]].map(([a, b]) => [x - fz * a + fx * b, z + fx * a + fz * b]), y - 1, y + 7.7, 'building'); P.occupy(x, z, 1.8); inc('advertTower'); }

  yield 82; const tables = (X, Z, a0, i, tone, para = null) => { const M = S(i % 2 ? 'tableR' : 'tableA'), C = S('chairWicker') ?? S('chairBistro'); if (!M || !C) return; const set = [[M, M.add(X, P.y(X, Z) + 0.04, Z, a0)]]; for (let c = 0; c < 4; c++) { if ((i * 5 + 3) % 7 === c) continue; const a = a0 + c * PI / 2, d = 0.63 + ((i + c) % 3) * 0.05, x = X + Math.sin(a) * d, z = Z + Math.cos(a) * d; set.push([C, C.add(x, P.y(x, z) + 0.04, z, a + ((i * 3 + c) % 5 - 2) * 0.08, 1, 1, 1, 0, 0, tone)]); } post(X, Z, 0.42, 0.9, set); inc('startTable'); };
  yield 83; { const { c, r, from, to, para, along, bench } = CAFE, pt = (a, d) => [c[0] + Math.cos(a * PI / 180) * d, c[1] + Math.sin(a * PI / 180) * d], N = 11, yaw = yawTo(-along[1], along[0]), rows = []; for (let i = 0; i <= 12; i++) rows.push([0.4, 1.7, 3, 4.2, r - 0.05].map(d => pt(-45 + (to + 45) * i / 12, d))); lay('cafeFloor', floor(rows, '#4f6b45'));
    const f = one('boardFence', boardFence(0), 150, boardFence(1), 24); for (let i = 0; i < N; i++) { const a = pt(to - (to - from) * i / N, r), b = pt(to - (to - from) * (i + 1) / N, r), ya = P.y(...a), yb = P.y(...b); span(f, [b[0], yb, b[1]], [a[0], ya, a[1]], 1.2); Q.addSegment(...a, ...b, Math.min(ya, yb) - 1, Math.max(ya, yb) + 0.95, 'barrier'); inc('boardFence'); }
    const pa = S('parasol'); para.forEach(([a, d], i) => { const [x, z] = pt(a, d); if (pa) { post(x, z, 0.14, 2.8, [[pa, pa.add(x, P.y(x, z) + 0.03, z, yaw, 1, 1, 1, 0, 0, 0xece6d6)]]); inc('parasol'); } for (const s of [-0.95, 0.95]) tables(x + along[0] * s, z + along[1] * s, yaw + s * 0.07, i * 2 + (s > 0 ? 1 : 0), 0xa04a38); });
    const bn = S('bench'); if (bn) for (const [a, d] of bench) { const [x, z] = pt(a, d), q = a * PI / 180; post(x, z, 0.4, 0.8, [[bn, bn.add(x, P.y(x, z) + 0.03, z, yawTo(-Math.cos(q), -Math.sin(q)))]]); inc('bench'); } }
  yield 87; { const { o, u, v, from, to, back } = TRSAT, pt = (s, q) => [o[0] + u[0] * s + v[0] * q, o[1] + u[1] * s + v[1] * q], rows = []; for (let i = 0; i <= 6; i++) rows.push([0.6, 2.1, 3.6, 5.1, back].map(q => pt(from + (to - from) * i / 6, q))); lay('terraceFloor', floor(rows, '#a39c8f'));
    const sp = S('steelPost'), tub = S('darkPlanter'), ws = one('windScreen', windScreen(0), 160, windScreen(1), 26); for (let s = from; s <= to + 0.1; s += 1.65) { const [x, z] = pt(s, -0.25); if (sp) post(x, z, 0.06, 0.95, [[sp, sp.add(x, P.y(x, z) - 0.02, z, 0)]]); inc('startPost'); }
    const wall = (a, b, h, k) => { const ya = P.y(...a), yb = P.y(...b); Q.addSegment(...a, ...b, Math.min(ya, yb) - 1, Math.max(ya, yb) + h, k); }, yaw = yawTo(-v[0], -v[1]), n = Math.floor((to - from) / 1.75), s0 = (from + to) / 2 - (n - 1) * 0.875;
    for (let i = 0; i < n; i++) { const [x, z] = pt(s0 + i * 1.75, 1.7), [tx, tz] = pt(s0 + i * 1.75, 1.05); if (i !== 1) { ws.add(x, P.y(x, z) + 0.03, z, yaw); wall(pt(s0 + i * 1.75 - 0.85, 1.7), pt(s0 + i * 1.75 + 0.85, 1.7), 1.4, 'barrier'); inc('windScreen'); if (tub) { tub.add(tx, P.y(tx, tz) + 0.02, tz, yaw, 1, 1, 1, 0, 0, 0x4a4a4a); inc('tub'); } } }
    for (const s of [from + 0.1, to - 0.1]) for (const q of [2.7, 4.45]) { const [x, z] = pt(s, q); ws.add(x, P.y(x, z) + 0.03, z, yawTo(u[0], u[1])); wall(pt(s, q - 0.85), pt(s, q + 0.85), 1.4, 'barrier'); inc('windScreen'); }
    let i = 0; for (const q of [3.1, 5.1]) for (const s of [from + 1.3, (from + to) / 2, to - 1.3]) tables(...pt(s, q), yaw + (i % 3 - 1) * 0.08, i++, 0x5b4636);
    const fp = S('flagpole'); if (fp) for (const [x, z] of POLES) { const y = P.y(x, z); fp.add(x, y - 0.02, z, 0, 1.15); Q.addCircle(x, z, 0.12, y - 1, y + 9, 'pole'); inc('flagpole'); } }
  yield 94; if (WHITE_RAIL.length) { const p = one('pipeRail', pipe2(0), 190, pipe2(1), 26); for (let i = 1; i < WHITE_RAIL.length; i++) { const A = WHITE_RAIL[i - 1], B = WHITE_RAIL[i], L = D2(B[0] - A[0], B[1] - A[1]), n = Math.max(1, Math.round(L / 2)); for (let k = 0; k < n; k++) { const at = t => { const x = A[0] + (B[0] - A[0]) * t, z = A[1] + (B[1] - A[1]) * t; return [x, P.y(x, z) + (A[2] ?? 0), z]; }; const a = at(k / n), b = at((k + 1) / n); span(p, a, b, 2); Q.addSegment(a[0], a[2], b[0], b[2], Math.min(a[1], b[1]) - 1, Math.max(a[1], b[1]) + 1, 'barrier'); inc('pipeRail'); } } }

  yield 96; { const p = one('greenFence', greenMesh(), 120), st = one('paintedStone', stone(), 60); let L = 0; for (let i = 1; i < GREEN_FENCE.length; i++) { const A = GREEN_FENCE[i - 1], B = GREEN_FENCE[i], l = D2(B[0] - A[0], B[1] - A[1]), n = Math.max(1, Math.round(l / 2.2)), at = t => { const x = A[0] + (B[0] - A[0]) * t, z = A[1] + (B[1] - A[1]) * t; return [x, P.y(x, z), z]; }, nx = -(B[1] - A[1]) / l, nz = (B[0] - A[0]) / l;
      for (let k = 0; k < n; k++) { const a = at(k / n), b = at((k + 1) / n); span(p, a, b, 2.4); Q.addSegment(a[0], a[2], b[0], b[2], Math.min(a[1], b[1]) - 1, Math.max(a[1], b[1]) + 2.2, 'barrier'); inc('greenFence'); }
      for (let d = (1.3 - L % 1.3) % 1.3; d < l; d += 1.3) { const [x, , z] = at(d / l), X = x - nx * 0.42 * SIDE, Z = z - nz * 0.42 * SIDE, s = 0.85 + ((x * 13) % 1) * 0.35; st.add(X, P.y(X, Z), Z, x * 9, s, s, s * 0.9); inc('paintedStone'); } L += l; } }
  yield 99; { const [x, z, fx, fz] = BROWN, y = P.y(x, z), p = one('brownSign', signGeo(), 200, null, 0, weathered(ctx, board(ctx), { ground: 1, dirt: 0.7 })), id = p.add(x, y, z, yawTo(fx, fz)); for (const s of [-0.85, 0.85]) post(x - fz * s, z + fx * s, 0.06, 3, [[p, id]]); inc('brownSign'); }
}