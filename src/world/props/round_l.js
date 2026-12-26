// Places after the last stops of comparison rounds K and L (docs/review/compare_k.md: k16 Korzo, k27 Matije Gupca; compare_l.md: l18 Franje Rackoga, l19 Vodovodna). Positions are our own free choice on our own pavements and house lines.
// Runs after round_k.js. Fixed places, no random numbers, the same at every quality level.
import * as THREE from 'three';
import { yawTo, sent } from './kit.js';
import { FG, weathered } from './furn_kit.js';
import { signOff } from './atlas.js';
import { SHAPE_OF } from './furniture.js';
import { hydrant } from './extra_models.js';
/** Korzo before the corner of 436636511: the street itself is free, tables stand only close to the houses */
const FREE = (x, z) => x > -101.5 && x < -81 && z > 34.5 && z < 47.3;
/** the four orange posts in Matije Gupca */
const ORANGE = [[189.34, 251.78], [190.66, 252.5], [186.76, 256.52], [188.08, 257.24]];
/** traffic island in Ribarska (k12): fence round the bed, 0.2 m or more inside its edge, at least 4.5 m from the axis of r03, r10 and d02 (race: 1 m outside the free width); x, z to x, z. Drawn only when the island of streets is there */
const ISLAND = [[282.75,209.45,282.34,211],[282.34,211,281.93,212.6],[281.93,212.6,281.56,214.1],[281.56,214.1,281.9,214.1],[281.9,214.1,282.67,212.6],[282.67,212.6,283.47,211],[283.47,211,284.24,209.45],[284.24,209.45,282.75,209.45]], ISLAND_SIGNS = [[281.4, 211.8, ['bothways']], [281.9, 209.8, ['nostopping']]];
/** l19: containers at the house wall in the side lane; wall line = outline of the house on the map, 0.85 m in front of it: x, z, front, colour */
const BINS = [[721.52, -468.84, 0x3f7a4c], [722.85, -469.27, 0xb8622a], [724.18, -469.7, 0x35608f]], BINS_F = [-0.307, -0.952];
/** l18: street side of the low wall in Ulica Franje Rackoga (streets' wall, west side); the railing stands on its top */
const ON_WALL = [853, -504.5, 846, -545.5];
/** l16: warning triangle behind the crash barrier, speed display on the valley side: x, z and the direction the driver looks */
const TRIANGLE = [952.39, -694.82, 121], DISPLAY = [944.4, -700, 301];
/** one small picture for both: left edge white (plain paint), triangle with an own falling-stone symbol, dark display with amber digits */
function roadTex(ctx) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'), poly = (p, col) => { g.fillStyle = col; g.beginPath(); p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...q)); g.closePath(); g.fill(); }; g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 256);
  g.clearRect(30, 0, 228, 256); g.lineJoin = 'round'; g.strokeStyle = '#f2f2ee'; g.lineWidth = 16; g.beginPath(); g.moveTo(144, 34); g.lineTo(242, 208); g.lineTo(46, 208); g.closePath(); g.stroke(); poly([[144, 34], [242, 208], [46, 208]], '#c4161c'); poly([[144, 76], [208, 190], [80, 190]], '#f2f2ee');
  poly([[96, 186], [96, 150], [108, 134], [112, 158], [124, 170], [128, 186]], '#141414'); for (const [x, y, r] of [[134, 142, 7], [150, 158, 8], [146, 178, 6], [170, 176, 9], [186, 184, 5]]) { g.fillStyle = '#141414'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  g.fillStyle = '#101314'; g.fillRect(266, 8, 238, 240); g.fillStyle = '#e8e8e2'; g.fillRect(266, 8, 238, 46); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#16191b'; g.font = '700 32px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; g.fillText('VAŠA BRZINA', 385, 32, 220); g.fillStyle = '#ffb02a';
  const SEG = { 4: 'bcfg', 2: 'abged' }, dot = (x, y) => { g.beginPath(); g.arc(x, y, 6.6, 0, 7); g.fill(); }; [4, 2].forEach((n, k) => { const X = 300 + k * 98, Y = 78, L = { a: [0, 0, 1, 0], g: [0, 4, 1, 0], d: [0, 8, 1, 0], f: [0, 0, 0, 1], b: [4, 0, 0, 1], e: [0, 4, 0, 1], c: [4, 4, 0, 1] }; for (const s of SEG[n]) { const [a, b, u, v] = L[s]; for (let i = 0; i <= 4; i++) dot(X + (a + u * i) * 15, Y + (b + v * i) * 15); } }); g.font = '700 24px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; g.fillText('km/h', 385, 230);
  const x = new THREE.CanvasTexture(c); x.flipY = false; x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = ctx.quality.aniso; sent(ctx, x); return x;
}
const pole = (g, h, r) => { g.m('#a9afb0', 0.42, 0.5).cyl(0, 0, 0, r, r, h, 12); return g.m('#26292b', 0.6).cyl(0, h, 0, r * 1.1, r * 1.1, 0.012, 12); };
const triangle = () => { const g = pole(new FG(), 2.9, 0.03); g.m('#8f9698', 0.45, 0.5).box(0, 2.42, -0.036, 0.3, 0.035, 0.02); g.box(0, 2.66, -0.036, 0.16, 0.035, 0.02); g.mat('#fff', 0.42, 0, 0, 0).face(0, 2.55, -0.05, 0.9, 1.01, [30 / 512, 0, 228 / 512, 1]); g.m('#8a8f90', 0.6, 0.3).poly([[[0.4, 2.23, -0.047], [0, 2.95, -0.047], [-0.4, 2.23, -0.047]]]); return g.build(); };
const display = () => { const g = pole(new FG(), 3.3, 0.045); g.m('#8d9395', 0.5, 0.3).bev(0, 2.38, -0.13, 0.78, 0.8, 0.14, 0.012); g.m('#24292c', 0.5, 0.3).bev(0, 3.18, -0.2, 0.8, 0.02, 0.3, 0.004); for (const y of [2.5, 3.0]) g.box(0, y, -0.03, 0.12, 0.06, 0.12); g.mat('#fff', 0.35, 0, 0.8, 0).face(0, 2.78, -0.203, 0.72, 0.74, [266 / 512, 8 / 256, 238 / 512, 240 / 256]); g.m('#1b2a3c', 0.25, 0.2).bev(0, 3.36, 0, 0.5, 0.02, 0.4, 0.004, 0, 0.5); return g.build(); };
export function* roundL({ ctx, P, Q, S, one, post, span, inc, flora, signs, drop, all }) {
  const out = new Set(), clear = o => { for (const [p, id] of o.prop?.refs ?? []) p.items[id]?.m.fill(0, 0, 11); out.add(o); };
  for (const o of all()) {
    if (P.foreign.has(o)) continue; const x = o.t ? o.x : (o.ax + o.bx) / 2, z = o.t ? o.z : (o.az + o.bz) / 2, name = o.prop?.refs?.[0]?.[0]?.name ?? '';
    if (FREE(x, z) && (o.t ? /^(parasol|table|menuBoard)/.test(name) : /^(wall|barrier)$/.test(o.kind))) { clear(o); inc('korzoFree'); }
    else if (name === 'bollardFlex' && ORANGE.some(q => Math.hypot(q[0] - x, q[1] - z) < 0.3)) { clear(o); inc('orangeAway'); }
  } yield 1;
  const tubs = []; for (const n of ['screen', 'darkPlanter']) S(n)?.items.forEach(q => { if (q.m[5] && FREE(q.m[12], q.m[14])) { if (n === 'darkPlanter') tubs.push([q.m[12], q.m[14]]); q.m.fill(0, 0, 11); inc(n + 'Away'); } });
  flora?.cut(o => o.kind === 'laurel' && tubs.some(q => Math.hypot(q[0] - o.x, q[1] - o.z) < 0.5)); drop(out); // only the laurels that extras.js has put into these tubs, nothing of the finished planting yield 2;
  { const [x, z] = [-91.93, 49.26], p = one('hydrantBlue', hydrant('#1f4fa0'), 80); post(x, z, 0.16, 0.9, [[p, p.add(x, P.y(x, z) - 0.01, z, 2.1)]]); P.occupy(x, z, 0.4); inc('hydrantBlue'); }
  const F = n => signs?.pools.find(p => p.name === n), pole = F('signPole'), sign = (x, z, L, view) => { const a = view * Math.PI / 180, yaw = yawTo(-Math.sin(a), Math.cos(a)), H = 2.15 + 0.68 * L.length, y = P.y(x, z), refs = [[pole, pole.add(x, y - 0.05, z, yaw, 1, H, 1)]]; L.forEach((n, i) => { const u = signOff(n); for (const q of [F('sign_' + (SHAPE_OF[n] ?? 'sq')), F('signFar')]) if (q) refs.push([q, q.add(x, y + H - 0.36 - 0.68 * i, z, yaw, 1, 1, 1, u[0], u[1])]); }); post(x, z, 0.06, H, refs); P.occupy(x, z, 0.4); inc('signL'); };
  if (pole) sign(174.59, 252.17, ['parking', 'oneway'], 252); yield 3;
  { const bin = S('waste1100'); if (bin) for (const [x, z, c] of BINS) { post(x, z, 0.62, 1.2, [[bin, bin.add(x, P.y(x, z), z, yawTo(...BINS_F), 1, 1, 1, 0, 0, c)]]); P.occupy(x, z, 0.9); inc('binsL'); } }
  { const p = S('whiteRail'), [ax, az, bx, bz] = ON_WALL, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, W = []; // the wall is two lines of solids, one per face; the railing runs in the middle between them
    for (const o of all()) { if (o.t || o.kind !== 'wall') continue; const mx = (o.ax + o.bx) / 2 - ax, mz = (o.az + o.bz) / 2 - az, s = mx * ux + mz * uz; if (s < 0 || s > L || Math.abs(mx * uz - mz * ux) > 3) continue; W.push(o); }
    if (p) for (const o of W) { const mx = (o.ax + o.bx) / 2, mz = (o.az + o.bz) / 2, q = W.find(w => w !== o && Math.hypot((w.ax + w.bx) / 2 - mx, (w.az + w.bz) / 2 - mz) < 0.75 && Math.abs(w.y1 - o.y1) < 0.3); if (!q || W.indexOf(q) < W.indexOf(o)) continue; const turn = (q.bx - q.ax) * (o.bx - o.ax) + (q.bz - q.az) * (o.bz - o.az) < 0, A = [(o.ax + (turn ? q.bx : q.ax)) / 2, (o.az + (turn ? q.bz : q.az)) / 2], B = [(o.bx + (turn ? q.ax : q.bx)) / 2, (o.bz + (turn ? q.az : q.bz)) / 2], top = (x, z) => Math.min(o.y1, ...W.filter(w => Math.min(Math.hypot(w.ax - x, w.az - z), Math.hypot(w.bx - x, w.bz - z)) < 0.35).map(w => w.y1)); span(p, [A[0], top(o.ax, o.az), A[1]], [B[0], top(o.bx, o.bz), B[1]], 2.08); inc('wallRail'); } }
  { const mat = weathered(ctx, roadTex(ctx), { ground: 1, dirt: 0.7 }); for (const [name, geo, [x, z, view], r, h] of [['stoneSign', triangle(), TRIANGLE, 0.06, 2.9], ['speedDisplay', display(), DISPLAY, 0.06, 3.3]]) { const p = one(name, geo, 160, null, 0, mat), a = view * Math.PI / 180; post(x, z, r, h, [[p, p.add(x, P.y(x, z) - 0.02, z, yawTo(-Math.sin(a), Math.cos(a)))]]); P.occupy(x, z, 0.4); inc(name); } } yield 4;
  if (P.surf(282.2, 213) === 'grass') {
    const p = S('lowFence'); if (p) for (const [ax, az, bx, bz] of ISLAND) { const ya = P.y(ax, az), yb = P.y(bx, bz), n = p.items.length; span(p, [ax, ya, az], [bx, yb, bz], 2); p.items[n].t = 0x3a6b46; Q.addSegment(ax, az, bx, bz, Math.min(ya, yb) - 1, Math.max(ya, yb) + 0.7, 'barrier'); P.occupy((ax + bx) / 2, (az + bz) / 2, 1.1); inc('islandFence'); }
    if (pole) for (const [x, z, L] of ISLAND_SIGNS) sign(x, z, L, 28);
  }
}
