// Version 30: open props points of the player reports (docs/review/compare_p.md: p2 Ciottina, p4 Ulica Ivana Pavla II, p5 Dolac) and of the race streets (compare_n.md N5, N10; compare_o.md n03, n04, n26).
// What stands there and on which side: seen in the comparison. Places: our own choice on free pavement, picked by a script, every solid at least 1.3 m outside the free width of all 20 circuits, off the crossings and doors. Forms by eye, no makers' marks, no words. The same at every quality level.
import { yawTo, Geo } from './kit.js';
import { FG } from './furn_kit.js';
import { SHAPE_OF } from './furniture.js';
import { signOff } from './atlas.js';
import { POSTER } from './art.js';
const G = () => new FG(), GREEN = 3894085, ART = [6 / 2048, 6 / 1024, 86 / 2048, 86 / 1024]; // ART: plain painted patch of the poster picture, as in round_n.js
/** x, z, direction of the front */
const STAND = [-410.4, -163.3, 0.94, -0.34], MAST = [-67.2, 104.7, -0.485, 0.875];
/** x, z, compass of the view that sees the front, sign */
const SIGN = [-226, -224.3, 48, 'nostopping'], PANEL = [-138, -400.25, 320];
/** tall single lamps between the two that stand along the railing, halfway between flora's trees behind it: x, z, direction of the arm */
const RAIL_LAMPS = [[-211, -214.1, -0.23, -0.973], [-197.7, -217, -0.16, -0.987]];
const BANDED = [-202, -97.6], BASKETS = [[246, 185], [254, 178.5], [262.5, 176]];
/** x, z, direction of the front */
const BINS = [[-65, 101, -0.485, 0.875], [-63.75, 101.7, -0.485, 0.875], [963.05, 63.1, -0.486, 0.874]];
/** smaller findings (compare_m.md m07, m12, m19, m27; compare_l.md l08, l09, l22; compare_o.md n16): containers x, z, front, colour */
const MORE_BINS = [[648.47, 214.63, 0.726, -0.688, 14198815], [96.21, 258.24, -0.485, 0.875, GREEN], [97.53, 258.97, -0.485, 0.875, 3104670], [98.84, 259.69, -0.485, 0.875, 14198815], [467.57, -252.58, -0.438, -0.899, GREEN], [466.22, -251.93, -0.438, -0.899, GREEN], [462.26, -249.78, -0.438, -0.899, 14198815], [510.46, 329.63, 0.914, 0.407, GREEN]];
/** dark posts at the kerb: Šetalište Andrije Kačića Miošića (l08, l09) and east side of Milana Smokvine Tvrdog (m07); grey ones on its west side */
const DARK = [[499.99, 305.61], [500.45, 307.38], [501.18, 309.02], [501.91, 310.67], [502.92, 312.19], [503.47, 313.91], [504.29, 315.52], [504.93, 317.2], [535.92, 386.73], [536.44, 388.48], [537.41, 390.01], [538.38, 391.54], [538.99, 393.24], [539.96, 394.77], [540.48, 396.52], [541.45, 398.05], [555.95, 99.37], [554.83, 102.94], [554.55, 104.71], [554.32, 106.51]];
const GREY = [[540.8, 96.36], [540.75, 98.12], [540.35, 99.89], [540.39, 101.67], [540.13, 103.46], [539.97, 105.25], [539.62, 107.03], [539.36, 108.81]];
/** benches on the quay that look at the canal: x, z, front; pale stone block: x, z, turn; sign pole that carries a solar panel: x, z */
const BENCHES = [[499.4, 309.8, -0.914, -0.407], [502.4, 316.4, -0.914, -0.407]], BLOCK = [-915.99, -342.49, 0.21], SOLAR = [73.32, -198.5];
/** rows of grey posts on both sides of the square at Jadranski trg, 1.8 m apart, only between the two crossings; a place next to another post stays empty */
const ROWS = [[-119.97, 77.48], [-121.53, 76.59], [-123.1, 75.7], [-126.23, 73.92], [-127.79, 73.03], [-129.36, 72.13], [-130.92, 71.24], [-124.85, 86.04], [-126.41, 85.15], [-127.97, 84.26], [-129.54, 83.37], [-131.1, 82.48], [-132.67, 81.59], [-134.23, 80.69], [-135.8, 79.8]];
const redStand = q => { const g = G().m('#3a3d3f', 0.6, 0.3); if (q) { for (const x of [-0.17, 0.17]) g.bev(x, 0, 0, 0.05, 0.42, 0.24, 0.006); g.bev(0, 0, 0, 0.46, 0.03, 0.36, 0.006); g.m('#b3261f', 0.42, 0.1).bev(0, 0.4, 0, 0.5, 0.66, 0.4, 0.018); g.bev(0, 1.05, 0.02, 0.52, 0.05, 0.42, 0.012, 0, 0.16); g.m('#15191b', 0.18, 0.1).bev(0, 0.62, -0.203, 0.38, 0.34, 0.012, 0.004); g.m('#d9d6cc', 0.6).bev(0, 0.47, -0.203, 0.38, 0.09, 0.01, 0.003); g.m('#8d9395', 0.35, 0.6).bev(0, 0.585, -0.214, 0.16, 0.02, 0.022, 0.005); } else { g.box(0, 0, 0, 0.44, 0.4, 0.28); g.m('#b3261f', 0.42, 0.1).box(0, 0.4, 0, 0.5, 0.7, 0.4); } return g.build(); };
const bandedPost = q => { const g = G().m('#7b8184', 0.5, 0.35), n = q ? 12 : 5; g.cyl(0, 0, 0, 0.042, 0.04, 1.06, n); if (q) { g.lathe([[0.08, 0], [0.08, 0.014], [0.044, 0.028]], 12); g.lathe([[0.041, 1.05], [0.03, 1.08], [0, 1.09]], 12); } for (const [y, c] of [[0.72, '#b8281f'], [0.8, '#ecebe4'], [0.88, '#b8281f']]) g.m(c, 0.45).cyl(0, y, 0, 0.0445, 0.0445, 0.08, n, true); return g.build(); };
/** square lattice mast, 7.6 m, with a flat lattice frame that reaches 8.4 m over the road (front = -z), underside at 6.2 m */
const latticeMast = q => { const g = G().m('#a5a195', 0.92, 0, 'stone').box(0, -0.3, 0, 0.6, 0.36, 0.6), s = q ? 5 : 3, w = 0.19, H = 7.6, step = q ? 0.6 : 1.9, c = [[-w, -w], [w, -w], [w, w], [-w, w]]; g.m('#868d8f', 0.55, 0.5);
  for (const [x, z] of c) g.rod([x, 0, z], [x, H, z], 0.026, 0.026, s); for (let y = 0.1, k = 0; y + step <= H + 0.01; y += step, k++) for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], f = (k + i) % 2; g.rod([a[0], y + (f ? step : 0), a[1]], [b[0], y + (f ? 0 : step), b[1]], 0.012, 0.012, 3); }
  const L = 8.4, y0 = 6.2, y1 = 6.75, m = q ? 0.7 : 1.68; for (const x of [-w, w]) { for (const y of [y0, y1]) g.rod([x, y, w], [x, y, -L], 0.022, 0.022, s); for (let z = -w, k = 0; z - m >= -L - 0.01; z -= m, k++) g.rod([x, k % 2 ? y1 : y0, z], [x, k % 2 ? y0 : y1, z - m], 0.011, 0.011, 3); } for (let z = -L; z < 0; z += m * 2) for (const y of [y0, y1]) g.rod([-w, y, z], [w, y, z], 0.013, 0.013, 3);
  for (const y of [y0, y1]) g.rod([-w, y, -L], [w, y, -L], 0.022, 0.022, s); for (const x of [-w, w]) g.rod([x, y0, -L], [x, y1, -L], 0.022, 0.022, s); return g.build(); };
/** lit poster panel on a brown pole, both faces with our own posters */
const litPanel = q => { const old = Geo.PLAIN; Geo.PLAIN = ART; try { const g = new Geo().mat('#4a3426', 0.55, 0.2).cyl(0, 0, 0, 0.07, 0.065, 1.02, q ? 12 : 5); if (q) g.cyl(0, 0, 0, 0.15, 0.15, 0.02, 12); g.box(0, 1, 0, 1.2, 1.76, 0.16); g.mat('#fff', 0.35, 0, 1.1, 2).face(0, 1.88, -0.085, 1.04, 1.56, POSTER(1)).face(0, 1.88, 0.085, 1.04, 1.56, POSTER(4), Math.PI); return g.build(); } finally { Geo.PLAIN = old; } };
/** concrete footing for lamps that stand in grass or earth: its top looks 5 cm out of the ground */
const footing = () => G().m('#8f8b81', 0.94, 0, 'stone').bev(0, -0.6, 0, 0.5, 0.65, 0.5, 0.02).build();
const stoneBlock = () => G().m('#cfcabd', 0.88, 0, 'stone').bev(0, -0.05, 0, 0.62, 0.5, 0.62, 0.03).build();
/** small solar panel on top of a sign pole, looks south and up; origin at the top of the pole */
const solar = () => { const g = G().m('#7d8487', 0.5, 0.4).cyl(0, -0.12, 0, 0.034, 0.034, 0.2, 8); g.m('#c3c7c8', 0.4, 0.5).bev(0, 0.1, 0, 0.44, 0.03, 0.36, 0.006, 0, 0.6); g.m('#141d30', 0.16, 0.2).bev(0, 0.122, -0.012, 0.4, 0.012, 0.32, 0.003, 0, 0.6); return g.build(); };
export function* roundP({ ctx, P, Q, S, signs, bin, street, one, post, inc, all, art }) {
  { const p = one('redStand', redStand(1), 90, redStand(0), 18), [x, z, fx, fz] = STAND; post(x, z, 0.3, 1.1, [[p, p.add(x, P.y(x, z), z, yawTo(fx, fz))]]); P.occupy(x, z, 0.5); inc('redStand'); } yield 0;
  { const p = one('bandedPost', bandedPost(1), 90, bandedPost(0), 15), [x, z] = BANDED; post(x, z, 0.05, 1.05, [[p, p.add(x, P.y(x, z) - 0.02, z)]]); P.occupy(x, z, 0.2); inc('bandedPost'); }
  { const F = n => signs?.pools.find(p => p.name === n), pole = F('signPole'), [x, z, view, kind] = SIGN, u = signOff(kind); if (pole) { const a = view * Math.PI / 180, yaw = yawTo(-Math.sin(a), Math.cos(a)), H = 2.83, y = P.y(x, z), refs = [[pole, pole.add(x, y - 0.05, z, yaw, 1, H, 1)]]; for (const q of [F('sign_' + (SHAPE_OF[kind] ?? 'sq')), F('signFar')]) if (q) refs.push([q, q.add(x, y + H - 0.36, z, yaw, 1, 1, 1, u[0], u[1])]); post(x, z, 0.06, H, refs); P.occupy(x, z, 0.4); inc('signP4'); } } yield 0;
  for (const [x, z, fx, fz] of RAIL_LAMPS) { street.lamp('plain', x, z, fx, fz); inc('railLamp'); } yield 0;
  { const p = S('lampBasket'); if (p) for (const [x, z] of BASKETS) { const y = P.y(x, z), id = p.add(x, y - 0.02, z, 0.5), g = street.heads.push([x, y + 4.5, z, y, 0.75, 'ornate']) - 1; Q.addCircle(x, z, 0.32, y - 1, y + 4.8, 'pole', { prop: { x, y, z, refs: [[p, id]], glow: [g] } }); P.occupy(x, z, 0.8); inc('basketP'); } } yield 0;
  { const p = one('latticeMast', latticeMast(1), 300, latticeMast(0), 45), [x, z, fx, fz] = MAST, y = P.y(x, z); p.add(x, y, z, yawTo(fx, fz)); Q.addCircle(x, z, 0.3, y - 1, y + 7.6, 'pole'); P.occupy(x, z, 0.6); inc('latticeMast'); } yield 0;
  if (bin) for (const [x, z, fx, fz, c = GREEN] of [...BINS, ...MORE_BINS]) { post(x, z, 0.62, 1.2, [[bin, bin.add(x, P.y(x, z), z, yawTo(fx, fz), 1, 1, 1, 0, 0, c)]]); P.occupy(x, z, 0.9); inc('binsP30'); } yield 0;
  if (art) { const p = one('litPanel', litPanel(1), 160, litPanel(0), 25, art), [x, z, view] = PANEL, a = view * Math.PI / 180, y = P.y(x, z); post(x, z, 0.08, 2.75, [[p, p.add(x, y, z, yawTo(-Math.sin(a), Math.cos(a)))]]); P.occupy(x, z, 0.7); inc('litPanel'); } yield 0;
  { const p = S('steelPost'); if (p) for (const [x, z] of [...ROWS, ...GREY]) { post(x, z, 0.05, 0.95, [[p, p.add(x, P.y(x, z) - 0.02, z)]]); P.occupy(x, z, 0.12); inc('rowPost'); } } yield 0;
  { const p = S('darkPost'); if (p) for (const [x, z] of DARK) { post(x, z, 0.05, 0.95, [[p, p.add(x, P.y(x, z) - 0.02, z)]]); P.occupy(x, z, 0.12); inc('darkPostP'); } } yield 0;
  { const p = S('bench'); if (p) for (const [x, z, fx, fz] of BENCHES) { post(x, z, 0.4, 0.85, [[p, p.add(x, P.y(x, z), z, yawTo(fx, fz))]]); P.occupy(x, z, 1); inc('benchP'); } }
  { const p = one('stoneBlock', stoneBlock(), 110), [x, z, a] = BLOCK, y = P.y(x, z); p.add(x, y, z, a); Q.addCircle(x, z, 0.4, y - 1, y + 0.45, 'pole'); P.occupy(x, z, 0.6); inc('stoneBlock'); } yield 0;
  { let n = 0; for (const o of all()) { if (!(n++ & 1023)) yield 0; const r = o.prop?.refs, q = r?.[0]; if (!o.t || q?.[0]?.name !== 'signPole' || Math.hypot(o.x - SOLAR[0], o.z - SOLAR[1]) > 0.3) continue; const m = q[0].items[q[1]]?.m; if (!m) break; const p = one('solarPanel', solar(), 60); r.push([p, p.add(m[12] + m[4], m[13] + m[5], m[14] + m[6], Math.PI)]); inc('solarPanel'); break; } } yield 0;
  { const p = one('lampFooting', footing(), 70); let n = 0; for (const o of all()) { if (!(n++ & 1023)) yield 0; const name = o.prop?.refs?.[0]?.[0]?.name; if (!o.t || P.foreign.has(o) || !/^lamp(Plain|Twin|Curved|Park|Globe|Riva)$/.test(name ?? '') || !/grass|earth|wild/.test(ctx.ground.surfaceAt(o.x, o.z) ?? '')) continue; p.add(o.x, P.y(o.x, o.z), o.z, (o.x * 7) % 1.5); inc('lampFooting'); } }
}