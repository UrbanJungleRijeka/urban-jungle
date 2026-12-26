// Local character of the ground: which paving a square has, where hillsides are terraced gardens, and small corrections to the map data.
import { noise } from './soup.js';
import { riverBanks } from './podzid.js';
import { now } from './pieces.js';
import { hospital, redMouth } from './hospital.js';
import { STOPS as OPEN, STOPS_LATER } from '../buildings/places.js'; const STOPS = { ...OPEN, ...STOPS_LATER }; // the later ones are still closed boxes: paved already, so that nothing changes here when they open
const within = (r, x, z) => { let n = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) n = !n; return n; };

/** Paving of pedestrian ground: 1 pink-brown granite with pale bands (Korzo, Jadranski trg), 3 grey stone (old town and elsewhere), 4 grey slabs with wide pale curved bands (market), 5 old limestone blocks (Riva quay), 6 pale concrete with brick-red lines (square on the canal), 8 granite setts (gates and lanes of the old town that OpenStreetMap tags as sett), 9 irregular polygons of limestone (forecourt on Trsat), 10 large worn dark grey slabs (Jelačićev trg), 11 square pale beige slabs (east end of Korzo). Pavements: 0, or 7 = asphalt from wall to wall. */
const KORZO = [[-300, -38], [-215, -2], [-110, 28], [-60, 45], [0, 74], [50, 104], [92, 150], [128, 186], [200, 178], [270, 160]], SETTS = [[166, -18, 17], [48, 6, 19], [94, 18, 15], [110, 45, 17]];
export function pavingZone(x, z, out = null) {
  let d = 1e9, a = 0; for (let k = 0; k < KORZO.length - 1; k++) { const [ax, az] = KORZO[k], [bx, bz] = KORZO[k + 1], ex = bx - ax, ez = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez))), q = Math.hypot(x - ax - ex * t, z - az - ez * t); if (q < d) { d = q; a = Math.atan2(ez, ex); } }
  if (out) out.angle = x < 50 ? 0.37 : x < 128 ? 0.81 : -0.17; void a; // one direction for the whole street: a pattern that turns every few metres breaks its own bands
  for (const [sx, sz, r] of SETTS) if (Math.hypot(x - sx, z - sz) < r) return 8;
  if ((x > -960 && x < -873 && z > -326 && z < -290) || redMouth(x, z)) return 12; /* forecourt of the railway station: one red-brown paving from the kerb to the hedge, under the shelter too */ if (Math.hypot(x - 1121, z + 386) < 40) return 9; if (x > 236 && x < 312 && z > 92 && z < 205) return 10; if (x > 184 && x <= 236 && z > 160 && z < 205) return 11;
  if (Math.hypot(x - 352, z - 62) < 62 || (x > 415 && x < 470 && z > 20 && z < 95)) return 6;
  if (x > -40 && x < 215 && z > 232 && z < 425) return 4;
  if (d < (x < -190 ? 40 : 27) || (x > -170 && x < -80 && z > 20 && z < 135) || (x > -40 && x < 30 && z > 90 && z < 165)) return 1;
  if (x > -104 && x < -33 && z > -17 && z < 27) return 7; // Trg Riječke rezolucije is old asphalt (compare_k.md k19)
  if (x > -400 && x < -60 && z > 40 + (x + 370) * 0.5) return 5; return 3;
}

const TH = 0.23;
/** Smoothed steepness of the terrain, minus the slope where yards give way to terraces. > 0 = terraced. */
export class Steep {
  constructor(G) { now(this.fill(G)); }
  /** the same in pieces */
  static *steps(G) { const s = Object.create(Steep.prototype); yield* s.fill(G); return s; }
  *fill(G) {
    const m = G.meta, h = G.h, { nx, nz } = m, a = new Float32Array(nx * nz), b = new Float32Array(nx * nz), R = 2; this.m = m; this.G = G; const T = G.steps?.lu, F = G.steps?.flat; // the step at a retaining wall is not a steep yard
    for (let j = 0; j < nz; j++) { if (j % 32 === 0) yield; const j0 = Math.max(0, j - 1) * nx, j1 = Math.min(nz - 1, j + 1) * nx; for (let i = 0; i < nx; i++) { const i0 = i ? i - 1 : 0, i1 = i < nx - 1 ? i + 1 : i, gx = h[j * nx + i1] - h[j * nx + i0], gz = h[j1 + i] - h[j0 + i]; a[j * nx + i] = T?.has(j * nx + i) || F?.has(j * nx + i) ? 0 : Math.sqrt(gx * gx + gz * gz) / 800; } }
    for (let j = 0; j < nz; j++, j % 32 ? 0 : yield) for (let i = 0; i < nx; i++) { let s = 0; for (let k = -R; k <= R; k++) s += a[j * nx + Math.min(nx - 1, Math.max(0, i + k))]; b[j * nx + i] = s / 5; }
    for (let i = 0; i < nx; i++, i % 32 ? 0 : yield) for (let j = 0; j < nz; j++) { let s = 0; for (let k = -R; k <= R; k++) s += b[Math.min(nz - 1, Math.max(0, j + k)) * nx + i]; a[j * nx + i] = s / 5; }
    this.s = a;
  }
  at(x, z) { const m = this.m, u = Math.min(m.nx - 1.001, Math.max(0, (x - m.x0) / m.cell)), v = Math.min(m.nz - 1.001, Math.max(0, (z - m.z0) / m.cell)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * m.nx + i, s = this.s; return (s[k] * (1 - a) + s[k + 1] * a) * (1 - b) + (s[k + m.nx] * (1 - a) + s[k + m.nx + 1] * a) * b - TH + (noise(x * 0.08, z * 0.08) - 0.5) * 0.07; }
}
/** terraces: dry-stone walls every STEP metres of height, each holding a shelf that slopes gently up to the next */
export const STEP = 2.6, WALL = 0.95;
export const shelf = h => { const l = Math.floor(h / STEP) * STEP; return l + WALL + (h - l) * (1 - WALL / STEP); };

/** Closed part of the underpass in Krešimirova (edge of way 1219513451, straight), a little larger than the tube: middle, direction, half length, half width in metres. No ceiling lamps in there (compare_t.md t3), so materials.js draws no pools of warm light in this box */
export const DARK_TUBE = { x: -541.35, z: -151.28, dx: 0.79571, dz: 0.60568, half: 18.11, side: 4.6 };
/** Angled bays on the right of Frana Kurelca (compare_q.md q08 and the scout's words of 24 December: only on the right, two groups with the mapped zebra between them, slanted with the driving direction, nose at the pavement, yellow marks for disabled drivers in the first group). Number, width, angle and depth: our own choice. Own axes: s along the street in driving direction, d to the right of its middle line. About 1 m of pavement stays between the bays and the slab */
const KO = [-160.4, -158.3], KE = [0.829, 0.559], kur = (s, d) => [KO[0] + KE[0] * s - KE[1] * d, KO[1] + KE[1] * s + KE[0] * d];
/** first: s of the middle of the first bay at depth 3.95 */
export const BAYS = [{ n: 2, first: 6.9, yellow: true }, { n: 7, first: 25.18 } /* up to the dark old house, which begins at s 45.9 */], BAY = { step: 3.28, back: 6.15, line: (g, k) => { const s = g.first - 3.95 + (k - 0.5) * BAY.step, d = 1.98 + 0.0041 * (s + 15.9); return [kur(s + d, d), kur(s + BAY.back, BAY.back)]; } };
function bays(city) {
  const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.03, A = [-172.94, -164.37], B = [-118.97, -125.42], kerb = [...BAYS.flatMap(g => { const a = BAY.line(g, 0), b = BAY.line(g, g.n); return [a[0], a[1], b[1], b[0]]; }), kur(47.68, 2.14), kur(48.14, 2.21), kur(49.44, 2.9)]; let n = 0, walk = null;
  for (const kind of ['road', 'sidewalk']) for (const poly of city.surfaces[kind]) for (const r of [poly.ring, ...poly.holes]) {
    const a = r.findIndex(p => same(p, A)), b = r.findIndex(p => same(p, B)); if (a < 0 || b < 0) continue; const back = b < a, lo = Math.min(a, b), hi = Math.max(a, b); if (hi - lo > 6) continue;
    r.splice(lo + 1, hi - lo - 1, ...(back ? [...kerb].reverse() : kerb).map(p => [...p])); n++; if (kind === 'sidewalk') walk = poly;
  }
  if (n !== 2 || !walk) return; const strip = kur(17.05, 4.23), has = r => r.some(p => Math.hypot(p[0] - strip[0], p[1] - strip[1]) < 0.06); walk.holes = walk.holes.filter(h => !has(h)); const P = city.surfaces.paved, i = P.findIndex(p => p.ring.length === 7 && has(p.ring)); if (i >= 0) P.splice(i, 1);
}
/** Traffic island on Ribarska (compare_k.md k12). The street splits at (271, 244) in OpenStreetMap; the island is the gap between the two carriageways: 3.5 m from the axis of the western one, 3.4 m from the axis of the eastern one (three circuits drive there). The bed in it, 0.65 m inside the kerb, is our own choice */
const NOSE = [[280.76, 212.79], [280.47, 215], [279.96, 217], [279.43, 219], [278.95, 220.7], [278.87, 221.1], [278.96, 221.38], [279.15, 221.43], [279.33, 221.3], [279.66, 220.7], [280.6, 219], [281.68, 217], [282.75, 215], [283.36, 213.85], [283.97, 212.45], [284.82, 211.01]], BED = [[282.6, 209.2], [282.13, 211], [281.62, 213], [281.12, 215], [280.95, 216], [281.05, 216.35], [281.3, 216.4], [281.6, 216], [282.14, 215], [283.14, 213], [284.13, 211], [285, 209.2]];
function island(city) {
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.03, A = [282.7, 205.07], B = [291.16, 198.13]; let n = 0, walk = null;
  for (const kind of ['road', 'sidewalk']) for (const poly of city.surfaces[kind]) for (const r of [poly.ring, ...poly.holes]) {
    const a = r.findIndex(p => near(p, A)), b = r.findIndex(p => near(p, B)); if (a < 0 || b < 0) continue; const back = b < a, lo = Math.min(a, b), hi = Math.max(a, b); if (hi - lo > 14) continue;
    r.splice(lo + 1, hi - lo - 1, ...(back ? [...NOSE].reverse() : NOSE).map(p => [...p])); n++; if (kind === 'sidewalk') walk = poly;
  }
  if (n !== 2 || !walk) return; const area = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return s; }, bed = BED.map(p => [...p]); if (area(bed) * area(walk.ring) < 0) bed.reverse(); city.surfaces.grass.push({ ring: bed, holes: [] }); walk.holes.push(bed.map(p => [...p]).reverse());
}

/** Soil where trees stand in yards: Dolac, at the foot of the wall under Frana Kurelca and round the plane beside the drive; Ulica Ivana Pavla II, under the trees behind the railing on the south side and on the slope to the north, and the bank behind the concrete wall beside the garage. Pavements, streets and car parks stay on top. Sizes: our own choice */
const SOIL = [[[-170.33, -157.4], [-160.15, -150.49], [-161.67, -148.26], [-171.85, -155.17]], [[-187.43, -102.93], [-184.11, -100.71], [-182.44, -103.21], [-185.77, -105.43]], [[-230, -209], [-184, -218], [-184.2, -215.2], [-192.4, -214.8], [-199.4, -213.7], [-206, -212], [-205, -203.6], [-230, -199]], [[-168, -227], [-156, -226], [-156, -237], [-166, -238]], [[-235.4, -229], [-214.3, -229], [-213.5, -233], [-218.2, -237.4], [-238, -237.4]],
  [[-184, -218], [-177.6, -216.5], [-175, -215.9], [-175.4, -213.7], [-184.2, -215.2]], // compare_q.md q05: the bed of grasses goes on behind the seat wall
  [[-126.6, -191.1], [-134.7, -196.5], [-144.6, -202.9], [-149.2, -205.7], [-151.3, -204.8], [-157.9, -193], [-147.6, -186.9], [-135.5, -186.4]], // q06: under the tall trees behind the iron fence
  [[-170.2, -231.3], [-165.8, -230], [-165.8, -236.5], [-169.6, -234.6]], // q06 left: grass between the pavement and the slope
  [[-182.2, -164.7], [-180.8, -164.7], [-180.8, -163.3], [-182.2, -163.3]], // q07: pit of the low round tree at the foot of the street
  [[-166.8, -212], [-165, -210.4], [-164.9, -206.6], [-169.4, -198.3], [-176.4, -202.4], [-173.6, -211]], // q07: under the big tree behind the high wall
  [[15.2, -314.4], [16.85, -310.85], [19.16, -307.72], [21.24, -304.43], [24.09, -301.65], [26.17, -298.37], [28.22, -295.08], [30.23, -291.77], [32.23, -288.45], [31.3, -288.4], [26.6, -294.8], [22.9, -300], [19.3, -304.5], [16.1, -307.9], [12.7, -311.2]], // Laginjina, foot of the low wall of Trinajstićeva (podzid.js TRI): earth on the slope behind the pavement
  [[5.2, -300.95], [6.17, -300.2], [9.7, -296.7], [12.2, -294.25], [11.15, -293.35], [8.75, -295.75], [5.1, -299.3], [4.2, -299.9]]]; // Laginjina, before the villa 344266301: earth behind the low wall (lines.js); size: our own choice
/** the small park with gravel at the bend (compare_q.md q05); drawn as gravel, for wheels and feet it counts as grass. Shape and size: our own choice */
/** compare u13, Ulica Franje Račkoga: gravel yard behind the fence (yards.js) from the edge of our pavement to the foot of the rock; the bare slope of the map begins there. The house 1217117613 that stood on it is gone */
const YARD = [[813.19, -354.66], [812.01, -352.52], [811.36, -352.57], [811.27, -351.19], [809.76, -348.46], [805.98, -338.36], [806.09, -338.32], [806.91, -340.32], [812.9, -337.87], [817, -346.6], [818.6, -351.2], [818.5, -354.07]], near2 = (q, x, z) => Math.hypot(q[0] - x, q[1] - z) < 0.05;
const GRAVEL = [[[-206, -212], [-199.4, -213.7], [-192.4, -214.8], [-184.2, -215.2], [-175.4, -213.7], [-174.6, -210.4], [-177, -203.8], [-181, -205.2], [-190, -206.4], [-205, -203.6]]];
/** Yards of the map that are worn asphalt from house to house, without kerbs and without bays of their own: [x, z of a corner, number of corners]. The lane between the harbour warehouse and the houses at Demetrova ulica (compare_t.md report 10); the slivers beside the bus lane before the railway station (compare_t.md report 8) */
const BARE = [[-116.62, 386.39, 46], [60.06, 444.29, 4], [72.47, 453.56, 9], [79.5, 455.07, 10], [-945.7, -327.6, 19], [-1017, -335.2, 67], [-1014, -345.2, 18]];
/** car parks where people park in one row along the lane, blue lines (compare_t.md report 10) */
const ROWS = [[78.6, 457.94, 14], [65.6, 464.2, 21]];
const corner = (p, [x, z, n]) => p.ring.length === n && p.ring.some(q => Math.hypot(q[0] - x, q[1] - z) < 1.2);
/** A crack a few centimetres wide between two yards of the map (Nazora, 25 December: two loose bars of kerb across the ground): it stays yard. Is there a yard on both sides of its longest edge? */
function crack(P, i) {
  const r = P[i].ring; let a = r[0], b = r[1], L = 0; r.forEach((p, k) => { const q = r[(k + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > L) { L = l; a = p; b = q; } });
  return [-0.25, 0.25].every(o => { const x = (a[0] + b[0]) / 2 - (b[1] - a[1]) / L * o, z = (a[1] + b[1]) / 2 + (b[0] - a[0]) / L * o; return P.some((p, k) => k !== i && within(p.ring, x, z) && !p.holes.some(h => within(h, x, z))); });
}
/** Corrections made before anything is built. Žabica: the strips between the bus lanes are raised platforms. Leftover slivers of yard inside pavements become pavement. */
export function amend(city) {
  island(city); bays(city); hospital(city);
  const P = city.surfaces.paved, S = city.surfaces.sidewalk;
  for (const b of BARE) { const i = P.findIndex(p => corner(p, b)); if (i >= 0) { const [p] = P.splice(i, 1); p.bare = 1; city.surfaces.parking.push(p); } }
  for (const r of ROWS) { const p = city.surfaces.parking.find(q => corner(q, r)); if (p) p.row = 1; } for (const ring of SOIL) city.surfaces.grass.push({ ring: ring.map(p => [...p]), holes: [] }); { const w = city.surfaces.wild.find(p => p.ring.some(q => near2(q, 806.91, -340.32)) && p.ring.some(q => near2(q, 813.19, -354.66))); if (w) { const a = w.ring.findIndex(q => near2(q, 806.91, -340.32)), b = w.ring.findIndex(q => near2(q, 813.19, -354.66)); w.ring.splice(a, b - a + 1, ...YARD.slice(8).map(p => [...p])); city.surfaces.grass.push({ ring: YARD.map(p => [...p]), holes: [], code: 2 }); } } for (const ring of GRAVEL) city.surfaces.grass.push({ ring: ring.map(p => [...p]), holes: [], code: 2 }); city.surfaces.grass.push({ ring: [[118.6, -29.3], [129, -27.3], [129.4, -31], [129.7, -39.5], [124.4, -40.4], [122.9, -37]], holes: [] }); // bank above the lane to sv. Vid
  { const i = P.findIndex(p => p.ring.length < 14 && Math.hypot(p.ring[0][0] + 328.2, p.ring[0][1] + 203.5) < 0.3); if (i >= 0) S.push(...P.splice(i, 1)); } // q03: the strip before the glass front of Zagrad belongs to the pavement
  for (const [kind, x, z] of [['grass', -190.7, -233.4], ['grass', -198.4, -239.9], ['steps', -198.1, -239.5]]) { const w = city.surfaces[kind], i = w.findIndex(p => p.ring.length < 8 && Math.hypot(p.ring[0][0] - x, p.ring[0][1] - z) < 0.3); if (i >= 0) S.push(...w.splice(i, 1)); } // q05 left: OpenStreetMap has two small lawns and a flight of steps before the retaining wall; the comparison of 24 December (Jul 2026) saw no lawn there, only asphalt, and our ground is level
  { const i = P.findIndex(p => p.ring.length < 16 && Math.hypot(p.ring[0][0] + 205.3, p.ring[0][1] + 233) < 0.3); if (i >= 0) city.surfaces.road.push(...P.splice(i, 1)); } // q05: a wedge left over between the garage lane and the street
  for (const [x, zz] of [[759.4, -330], [759, -335.1], [763, -350.6], [765.8, -361.6], [770.3, -372.7], [771.8, -376.4]]) { const w = city.surfaces.wild, i = w.findIndex(p => p.ring.length < 10 && Math.hypot(p.ring[0][0] - x, p.ring[0][1] - zz) < 0.3); if (i >= 0) S.push(...w.splice(i, 1)); } // compare_r.md l23 Ružićeva: dark asphalt behind a low kerb between the road and the hall (surfaces.js TAR)
  { const b = city.buildings.find(b => b.id === 1090333739); if (b) S.push({ ring: b.ring.map(p => [...p]), holes: [] }); } // the glass box in front of the sugar palace is gone (core/ground.js): pavement where it stood, there was no ground type
  // Houses of the map that are really open bus shelters (STOPS in buildings/places.js): the paving goes through under them, the map leaves a hole there. An outline that lies on the road itself stays road: the game stands that shelter further back, where the map has pavement already (a second piece there would flicker)
  for (const id of Object.keys(STOPS)) {
    const b = city.buildings.find(o => o.id === +id); if (!b) continue; const n = b.ring.length, m = [0, 1].map(k => b.ring.reduce((s, p) => s + p[k], 0) / n), kind = b.ring.filter(p => { const L = Math.hypot(p[0] - m[0], p[1] - m[1]), x = p[0] + (p[0] - m[0]) / L * 0.8, z = p[1] + (p[1] - m[1]) / L * 0.8; return city.surfaces.pedestrian.some(q => within(q.ring, x, z) && !q.holes.some(h => within(h, x, z))); }).length > n / 2 ? 'pedestrian' : 'sidewalk';
    if (!city.surfaces.road.some(p => within(p.ring, ...m) && !p.holes.some(h => within(h, ...m)))) city.surfaces[kind].push({ ring: b.ring.map(p => [...p]), holes: [] });
  }
  { const w = city.surfaces.wild, i = w.findIndex(p => p.ring.length < 6 && Math.hypot(p.ring[0][0] - 1117.9, p.ring[0][1] + 397.1) < 1); if (i >= 0) city.surfaces.pedestrian.push(...w.splice(i, 1)); } // paved forecourt of the church on Trsat
  { const w = city.surfaces.wild, i = w.findIndex(p => p.ring.length < 7 && Math.hypot(p.ring[0][0] - 858, p.ring[0][1] - 126.7) < 1); if (i >= 0) city.surfaces.parking.push(...w.splice(i, 1)); } // Trg braće Mažuranića: the leftover corner beside the mapped car park belongs to it (t30)
  for (const r of riverBanks(city)) { const ring = [...r.map(q => [q.x + q.nx * 0.02, q.z + q.nz * 0.02]), ...r.map(q => [q.x + q.nx * q.D * 0.7, q.z + q.nz * q.D * 0.7]).reverse()]; let A = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) A += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]; city.surfaces.wild.push({ ring: A > 0 ? ring : ring.reverse(), holes: [] }); } // dry part of the banks inside the river walls
  S.push({ ring: [[840.95, 339.3], [841.45, 338.35], [844.4, 336.7], [847.35, 334.9], [849.65, 332.5], [852.15, 330.3], [853.55, 329], [853.44, 329.38], [851.9, 332.57], [849.14, 336.49], [848.42, 337.31], [846.45, 338.43], [844.41, 339.48], [842.58, 340.38], [841.32, 340.8]], holes: [], like: [596.09, 160.38] /* the same paving as the pavement it joins */ }); // Cindrića (0.5 m of it under the deck): the pavement of the bridge goes on to the pavement before the ochre palace (core/ground.js BRIDGE_END) and up to the crash barrier (lines.js), no strip of grass (Sep 2026)
  { const W = city.surfaces.wild, foot = W.filter(p => p.ring.every(q => q[0] > 18 && q[0] < 44.5 && q[1] > -326 && q[1] < -285.2)); city.surfaces.wild = W.filter(p => !foot.includes(p)); city.surfaces.paved.push(...foot); } // Trinajstićeva, uphill side: asphalt up to the high wall (compare_l.md l30, Sep 2026)
  { const w = city.surfaces.wild.find(p => p.ring.length < 40 && p.ring.some(q => near2(q, -820.21, -323.61)) && p.ring.some(q => near2(q, -799.52, -320.07))); if (w) { // Krešimirova, north side (comparison, Sep 2026): no grass, dark asphalt from the pavement up to the walls of the red house 279351356 and the long pale house 279351357; it ends at the corner of the pale one
      const r = w.ring, i = r.findIndex(q => near2(q, -799.52, -320.07)), j = r.findIndex(q => near2(q, -820.21, -323.61)), end = [-800.65, -316.87], n = r.length, walk = (from, to) => { const o = []; for (let k = from; ; k = (k + 1) % n) { o.push([...r[k]]); if (k === to) return o; } };
      const belt = [end, ...walk(j, i)], rest = [end, ...walk(i, (j + n - 1) % n)]; w.ring = rest.map(q => [...q]); S.push({ ring: belt.map(q => [...q]), holes: [] }); } }
  { const p = city.surfaces.wild.find(q => q.ring.length < 14 && within(q.ring, -800, -313.4)); if (p) { p.draw = 'paving'; p.code = 8; } } // Krešimirova (compare_t.md t9, compare_s.md s16): the narrow strip between the two pavements, where two planes stand, is laid with small cobbles. Only the drawing: it stays wild ground at its height
  for (let i = P.length - 1; i >= 0; i--) {
    const r = P[i].ring; if (r.length > 80) continue; let A = 0, U = 0; for (let k = 0, l = r.length - 1; k < r.length; l = k++) { A += r[l][0] * r[k][1] - r[k][0] * r[l][1]; U += Math.hypot(r[k][0] - r[l][0], r[k][1] - r[l][1]); } if (!P[i].holes.length && Math.abs(A) < 60 && Math.abs(A) / U < 1.1) { if (Math.abs(A) / U < 0.03 && crack(P, i)) continue; S.push(...P.splice(i, 1)); continue; }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of r) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } if (x0 > -456 && x1 < -409 && z0 > -72 && z1 < -20 && z1 - z0 > 25) S.push(...P.splice(i, 1)); }
}
