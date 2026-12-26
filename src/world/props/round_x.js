// Version 40: single stone half-balls at Nazora, the row of half-balls on the south kerb of Krešimirova goes on to the east, six containers and a slim globe lamp at the low wall
// of Trinajstićeva, the warning light of the railway for the lane to the east, the speed display of Račkoga on the road side of its wall, night light for the globes of Križanićeva.
// What stands there and on which side: words of the comparison (Sep 2026). Places only from our kerbs, walls and free widths and the track of OpenStreetMap; every size is our own choice.
import * as THREE from 'three';
import { yawTo } from './kit.js';
import { FG } from './furn_kit.js';

/** Nazora, west of the row at the corner: single, with gaps, 0.3 m behind the kerb */
const NAZORA = [[103.43, -204.31], [106.4, -204.8], [109.35, -205.3], [112.32, -205.8], [114.96, -206.82], [117.93, -207.33]];
/** Krešimirova, south kerb: goes on from the row in round_k.js, every 2.35 m where no tree or pole stands. The parked cars there are in the GONE list of the vehicles */
const SOUTH = [[-1245.05, -412.23], [-1242.91, -411.2], [-1240.79, -410.18], [-1238.68, -409.17], [-1236.57, -408.15], [-1234.44, -407.13], [-1231.65, -405.84], [-1229.86, -405.06], [-1227.69, -404.18], [-1225.53, -403.25], [-1223.35, -402.3], [-1221.24, -401.3], [-1219.09, -400.36], [-1217.57, -399.7], [-1214.77, -398.49], [-1212.62, -397.55], [-1210.47, -396.62], [-1208.28, -395.76], [-1206.47, -395], [-1203.97, -393.85]];

/** Trinajstićeva, going down: green, green, green with an orange lid, yellow, blue, green; backs to the wall, front to the road. x, z, colour, orange lid */
const GREEN = 3894085, YELLOW = 14198815, BLUE = 3104670;
const ROW = [[14.36, -317.99, GREEN], [15.16, -316.75, GREEN], [15.93, -315.48, GREEN, 1], [16.71, -314.22, YELLOW], [17.73, -313.12, BLUE], [18.53, -311.87, GREEN]], FRONT = [0.85, -0.53];
/** a lid in another colour: a thin skin over the lid of the container (container1100 in furniture.js) */
const lidSkin = q => {
  const n = q ? 9 : 5, X = 0.678, arc = (x, k) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI; return [x, 1.115 + (Math.pow(Math.sin(a), 0.75) * 0.27 + 0.008) * k, -Math.cos(a) * 0.54 * k]; });
  const g = new FG().m('#b9611f', 0.52); g.skin([arc(-X, 1), arc(X, 1)], { wrap: false }); g.poly([arc(X, 1), arc(-X, 1).reverse()]); return g.build();
};
/** the globe lamp from the other side of the road (round_m.js) now stands after the containers; the wooden pole that stood there goes, its wires with it (LOOSE in details.js) */
const LAMP = { from: [25.03, -313.8], to: [19.34, -310.72] }, WOOD = [20.34, -310.72];

/** Krešimirova, the lane to the east: two dark lamps, 6 m before the track on the right, seen by those who come down */
const LIGHT = [-561.82, -156.97, -0.81, -0.58];
/** Račkoga: road side of the wall that is newer than the first place of the display (round_l.js, 0.2 m further from the road, inside the wall); looks to the south-east */
const DISPLAY = [944.3, -699.83, 301];

/** Križanićeva: the eight globes on the stone columns of streets' balustrade, centre x, height, z. Streets draws them as white glass of 0.19 m that never glows; this glass around them goes on with the dark. No post, no solid */
const GLOBES = [[549.56, 19.91, 65.1], [560.99, 21.81, 82.3], [572.34, 23.07, 99.54], [584.12, 23.96, 116.49], [596.25, 24.52, 133.19], [608.99, 24.4, 149.44], [621.66, 23.94, 165.73], [634.19, 22.21, 182.14]];
const glass = (r, n) => new FG().m('#f4efe2', 0.22, 0, 'paint', 0, 5).ball(0, 0, 0, r, n).build();

const at = (o, [x, z], r) => Math.hypot(o.x - x, o.z - z) < r;
export function roundX({ P, Q, S, street, one, post, inc, all, drop }) {
  { const p = S('stoneDome'); if (p) for (const [x, z] of [...NAZORA, ...SOUTH]) { const y = P.y(x, z); p.add(x, y - 0.02, z, x); Q.addCircle(x, z, 0.36, y - 1, y + 0.4, 'pole'); P.occupy(x, z, 0.56); inc('domeX'); } }
  { const bin = S('waste1100'), lid = one('lidOrange', lidSkin(1), 150, lidSkin(0), 17), [fx, fz] = FRONT, M = new THREE.Matrix4(); if (bin) for (const [x, z, c, o] of ROW) { // tilted with the street; the height is that of the front wheels, because the ground falls away at the foot of the wall
    const h = k => P.y(x + fx * 0.35 - fz * k, z + fz * 0.35 + fx * k), s = Math.max(-0.2, Math.min(0.2, h(0.5) - h(-0.5))), l = Math.hypot(1, s), y = (h(0.5) + h(-0.5)) / 2;
    M.makeBasis(new THREE.Vector3(-fz / l, s / l, fx / l), new THREE.Vector3(fz * s / l, 1 / l, -fx * s / l), new THREE.Vector3(-fx, 0, -fz)).setPosition(x, y, z);
    const refs = [[bin, bin.addM(M, 0, 0, c)]]; if (o) refs.push([lid, lid.addM(M)]); post(x, z, 0.62, 1.2, refs); P.occupy(x, z, 0.9); inc('binsX'); } }
  { const out = new Set(), wood = S('utilityPole'), globe = S('lampGlobe'); let old = null; for (const o of all()) { if (!o.t || P.foreign.has(o) || o.kind !== 'pole') continue; if (at(o, WOOD, 0.1) && o.r < 0.2) { out.add(o); inc('woodAwayX'); } else if (at(o, LAMP.from, 0.1) && o.prop?.refs?.[0]?.[0] === globe) old = o; }
    wood?.items.forEach(q => { if (Math.hypot(q.m[12] - WOOD[0], q.m[14] - WOOD[1]) < 0.1) { q.m.fill(0, 0, 11); inc('woodDrawnAwayX'); } });
    if (old && globe) { const [x, z] = LAMP.to, y = P.y(x, z), prop = { ...old.prop, x, y, z }; for (const [p, i] of old.prop.refs) { const m = p.items[i]?.m; if (m) { m[12] = x; m[13] = y - 0.03; m[14] = z; } } for (const i of prop.glow ?? []) { const h = street.heads[i]; if (h) { h[0] = x; h[1] = y + 3.94; h[2] = z; h[3] = y; } } S('lampFooting')?.items.forEach(q => { if (Math.hypot(q.m[12] - LAMP.from[0], q.m[14] - LAMP.from[1]) < 0.1) { q.m.fill(0, 0, 11); inc('footAwayX'); } }); out.add(old); Q.addCircle(x, z, 0.13, y - 1, y + 6, 'pole', { prop }); P.occupy(x, z, 0.8); inc('globeMovedX'); }
    drop(out); }
  { const p = S('hosp_lamps'), [x, z, fx, fz] = LIGHT; if (p) { post(x, z, 0.05, 2.7, [[p, p.add(x, P.y(x, z) - 0.03, z, yawTo(fx, fz))]]); P.occupy(x, z, 0.35); inc('railLightX'); } }
  { const p = S('speedDisplay'), [x, z, view] = DISPLAY, a = view * Math.PI / 180; if (p) { post(x, z, 0.06, 3.3, [[p, p.add(x, P.y(x, z) - 0.02, z, yawTo(-Math.sin(a), Math.cos(a)))]]); P.occupy(x, z, 0.4); inc('displayX'); } }
  { const p = one('globeNight', glass(0.215, 14), 260, glass(0.235, 8), 30); for (const [x, y, z] of GLOBES) { p.add(x, y, z, 0); street.heads.push([x, y, z, P.y(x + 1.5, z), 0.55, 'park']); inc('globeNight'); } }
}
