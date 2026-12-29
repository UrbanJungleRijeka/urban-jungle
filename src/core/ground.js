// Single source of truth for "how high is the ground here". Physics AND meshes use it, so they always agree.
// Surface offsets above the heightfield (metres). Keep meshes at exactly these offsets.
import { evenClimb } from '../world/streets/climb.js'; // streets without the false hills of the terrain model
import { levelYards } from '../world/streets/yards.js';
import { underpass, shape, meetGround, laneRails, lowWater, wideSteps } from '../world/streets/levels.js';
import { buildPodzidi, Steps } from '../world/streets/podzid.js';
import { profile } from '../world/streets/profile.js';
import { kozala } from '../world/streets/kozala.js'; // the A7 under the junction Kozala
import { RUN } from './device.js';
export const OFFSET = { road: 0, parking: 0, rail: 0, sidewalk: 0.13, pedestrian: 0.13, steps: 0.13, paved: 0.02, grass: 0.06, pitch: 0.03, wild: 0.0 };
export const GRIP = { road: 1, deck: 1, parking: 0.98, pedestrian: 0.92, sidewalk: 0.95, steps: 0.85, paved: 0.95, rail: 0.75, grass: 0.55, pitch: 0.7, wild: 0.5 };
const ORDER = ['wild', 'paved', 'grass', 'pitch', 'rail', 'parking', 'sidewalk', 'pedestrian', 'steps', 'road'];
const DECK_CELL = 32, APRON = 9;
/** Raised kerb beside the road in the gallery on Bulevar oslobođenja, where the hill is cut away: width, height, chamfer (the walls behind it are in landmarks) */
export const GALLERY = { way: 53270827, w: 0.6, h: 0.12, bevel: 0.07 };
/** slope from the heights at +e and -e; beside a wall the side without the step counts */
const slope = (y, p, q, e) => { const a = p - y, b = y - q; return Math.abs(a - b) > 0.6 ? (Math.abs(a) < Math.abs(b) ? a : b) / e : (p - q) / (2 * e); };
/** Old town lanes without a kerb: asphalt runs from wall to wall (docs/REFERENCES.md 6). Pavements there lie at road level. [x, z, radius] */
const FLUSH = [[-184.1, -91.55, 1.6] /* Dolac: lowered kerb at the gate of the yard, compare_p.md p5 */, [900, -55, 24] /* Vidikovac: no pavement, compare_h.md H25 */, [92, -36, 44], [44, -52, 34], [62, -76, 22], ...[[1069, 216], [1086, 231], [1103, 246], [1120, 261], [1136, 278], [1147, 296], [1132, 317], [1113, 311], [1093, 298], [1074, 283], [1056, 269], [1039, 255], [1168, 323], [1186, 339], [1195, 360], [1214, 378], [1233, 393], [1251, 409], [1266, 427], [1276, 447]].map(p => [...p, 11])], FLUSH_IN = 4;
/** Lanes on the hill: no raised pavement on the side of the wall (docs/review/compare_d.md D25 to D27, D36, D38). box: x0, x1, z0, z1; side(nx, nz): does this normal of the street point to the wall */
const HILL = [
  { street: 'Bošket', box: [820, 926, -402, -190], side: () => true },
  { street: 'Put Vinka Valkovića - Poleta', box: [1074, 1146, -182, -124], side: (x, z) => x - z > 0 },
  { street: 'Šetalište Vladimira Nazora', box: [226, 302, -272, -248], side: (x, z) => z < 0 },
  { street: 'Vidikovac', box: [830, 872, -125, -85], side: (x, z) => x - z > 0 }, { street: 'Vidikovac', box: [928, 972, -32, 10], side: (x, z) => x - z > 0 }, { street: 'Vidikovac', box: [1027, 1071, 46, 90], side: (x, z) => x - z > 0 },
  { street: 'Šetalište Joakima Rakovca', box: [950, 1052, -352, -298], side: (x, z) => x + z > 0 },
  { street: 'Brajdica', box: [600, 1000, 290, 470], side: () => true }, // open asphalt between car parks and sheds (compare_e.md E30, F4, F5, F6)
  { street: 'Ulica Franje Račkoga', box: [944, 1062, -706, -606], side: (x, z) => z > 0 }, // rock instead of a pavement (compare_d.md D3)
];
/** pieces of those lanes in a 16 m grid */
function hillLanes(city) { const g = new Map(); for (const h of HILL) for (const e of city.edges) { if (e.name !== h.street || e.layer) continue; for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], b = e.pts[k], l = Math.hypot(b[0] - a[0], b[2] - a[2]); if (l < 0.01) continue; const [x0, x1, z0, z1] = h.box; if (Math.max(a[0], b[0]) < x0 || Math.min(a[0], b[0]) > x1 || Math.max(a[2], b[2]) < z0 || Math.min(a[2], b[2]) > z1) continue; const s = { x: a[0], z: a[2], dx: (b[0] - a[0]) / l, dz: (b[2] - a[2]) / l, l, h, w: e.w / 2 }, r = s.w + 12; for (let i = Math.floor((Math.min(a[0], b[0]) - r) / 16); i <= Math.floor((Math.max(a[0], b[0]) + r) / 16); i++) for (let j = Math.floor((Math.min(a[2], b[2]) - r) / 16); j <= Math.floor((Math.max(a[2], b[2]) + r) / 16); j++) { const c = i * 4096 + j; g.has(c) ? g.get(c).push(s) : g.set(c, [s]); } } } return g; }

/** Viaduct fork (794, 339): the slip road leaves the main deck while the two still overlap. It keeps the main deck's height until they are clear of each other (21 m), then goes down to its own height at 55 m. */
function forkLevel(city) {
  const E = city.edges, A = E.find(e => e.way === 577024939), B = E.find(e => e.way === 144880116 && A && e.a === A.a); if (!A || !B) return; const CLEAR = 21, END = 55;
  const main = (x, z) => { let d = 1e9, y = 0; for (let k = 1; k < B.pts.length; k++) { const a = B.pts[k - 1], b = B.pts[k], dx = b[0] - a[0], dz = b[2] - a[2], u = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1))), q = Math.hypot(x - a[0] - dx * u, z - a[2] - dz * u); if (q < d) { d = q; y = a[1] + (b[1] - a[1]) * u; } } return y; };
  let s = 0, top = 0; A.pts.forEach((p, k) => { if (k) s += Math.hypot(p[0] - A.pts[k - 1][0], p[2] - A.pts[k - 1][2]); if (s >= END) return; if (s <= CLEAR) top = main(p[0], p[2]); const u = Math.max(0, (s - CLEAR) / (END - CLEAR)), w = u * u * (3 - 2 * u); p[1] = +(top * (1 - w) + p[1] * w).toFixed(3); });
}
/** Rock on the south side of Ulica Franje Račkoga (compare_c.md P30, compare_d.md D3). The terrain model has a dip of 6 m there; in reality the hill rises from the kerb. [x, foot: metres behind the kerb, depth of the rock face, height]. Sources: OpenStreetMap has a cliff line there, 6.3 to 7 m behind the kerb from x 954 to 1061: that is the top edge (foot + depth = 6.4) and gives both ends. Height: our terrain model, 7.6 m over the street 12 m behind the kerb at x 1044, east of the dip; the same height is kept through the dip. Foot: our own choice, room for a gutter; in the west the rock runs out in a slope 22 m long, own choice */
const ROCK = [[940, 2.4, 4, 0], [962, 2.4, 4, 7.6], [1050, 2.4, 4, 7.6], [1062, 2.4, 4, 0]], ROCKWAY = 1353985403, soft01 = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
export function rockAt(x) { if (x <= ROCK[0][0] || x >= ROCK[ROCK.length - 1][0]) return null; let k = 1; while (ROCK[k][0] < x) k++; const a = ROCK[k - 1], b = ROCK[k], t = (x - a[0]) / (b[0] - a[0]); return [1, 2, 3].map(i => a[i] + (b[i] - a[i]) * t); }
export const rockEdge = city => city.edges.find(e => e.way === ROCKWAY && !e.layer);
/** the hill behind that rock: from the foot up to the top, then on gently, back to the terrain between 22 and 56 m */
function rockHill(city, h, m) {
  const e = rockEdge(city); if (!e) return; const P = e.pts; for (let j = Math.floor((-725 - m.z0) / m.cell); j <= (-555 - m.z0) / m.cell; j++) for (let i = Math.floor((925 - m.x0) / m.cell); i <= (1100 - m.x0) / m.cell; i++) {
    const x = m.x0 + i * m.cell, z = m.z0 + j * m.cell; let d = 1e9, cx = 0, y = 0, up = 0; for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], dx = b[0] - a[0], dz = b[2] - a[2], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1))), qx = x - a[0] - dx * t, qz = z - a[2] - dz * t, q = Math.hypot(qx, qz); if (q < d) { d = q; cx = a[0] + dx * t; y = a[1] + (b[1] - a[1]) * t; up = qz; } }
    const r = rockAt(cx); d -= e.w / 2; if (!r || up <= 0 || d < 1.6 || d > 56) continue; const [f, w, H] = r, q = j * m.nx + i, old = h[q] / 200 - 10, end = soft01((cx - 940) / 12) * soft01((1062 - cx) / 8), want = y + H * soft01((d - f - 1) / w) + Math.max(0, Math.min(d, 24) - f - w) * 0.07 * end;
    const add = Math.max(0, want - old) * (1 - soft01((d - 22) / 34)) * soft01((cx - 940) / 6); if (add > 0.005) h[q] = Math.round((old + add + 10) * 200);
  }
}
/** Islands in junctions where the terrain model has a heap: there the ground lies between the heights of the streets around it. [x, z, radius] */
const ISLANDS = [[868, 122, 13]];
function islands(ground, city, h, m) {
  for (const [cx, cz, r] of ISLANDS) { const L = []; for (const e of city.edges) if (!e.layer && e.pts.some(p => Math.hypot(p[0] - cx, p[2] - cz) < r + 25)) for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], b = e.pts[k]; if (Math.hypot((a[0] + b[0]) / 2 - cx, (a[2] + b[2]) / 2 - cz) < r + 14 + Math.hypot(b[0] - a[0], b[2] - a[2]) / 2) L.push([a, b, e.w / 2]); } const put = [];
    for (let j = Math.floor((cz - r - m.z0) / m.cell); j <= (cz + r - m.z0) / m.cell; j++) for (let i = Math.floor((cx - r - m.x0) / m.cell); i <= (cx + r - m.x0) / m.cell; i++) { const x = m.x0 + i * m.cell, z = m.z0 + j * m.cell, q = j * m.nx + i, d0 = Math.hypot(x - cx, z - cz); if (d0 > r) continue; let s = 0, w = 0, near = 1e9;
      for (const [a, b, hw] of L) { const dx = b[0] - a[0], dz = b[2] - a[2], u = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1))), px = a[0] + dx * u, pz = a[2] + dz * u, d = Math.hypot(x - px, z - pz) - hw; near = Math.min(near, d); const g = 1 / (Math.max(0, d) + 0.6) ** 3; s += g * ground.heightAt(px, pz); w += g; }
      if (near < 1.5 || !w) continue; const y = (s / w + 10) * 200, f = Math.min(1, (r - d0) / 3); if (h[q] > y) put.push([q, Math.round(h[q] + (y - h[q]) * f)]); }
    for (const [q, v] of put) h[q] = v; }
}
/** Car park at Trg braće Mažuranića (compare_h.md t30): one even slope from the street above to the street below. The block between the four streets; the heights are those of the streets, our own reading */
const PARK = { up: 438407141, down: 56180054, ends: [438407138, 99875945] };
function carPark(ground, city, h, m) {
  const of = ids => city.edges.filter(e => ids.includes(e.way) && !e.layer), near = (E, x, z) => { let d = 1e9, px = 0, pz = 0; for (const e of E) for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], b = e.pts[k], dx = b[0] - a[0], dz = b[2] - a[2], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1))), q = Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t); if (q - e.w / 2 < d) { d = q - e.w / 2; px = a[0] + dx * t; pz = a[2] + dz * t; } } return [d, px, pz]; };
  const U = of([PARK.up]), L = of([PARK.down]), N = of(PARK.ends); if (!U.length || !L.length || !N.length) return; const line = (id, x, z) => { const P = of([id]).flatMap(e => e.pts.map(p => [p[0], p[2]])); return Math.hypot(P[0][0] - x, P[0][1] - z) < Math.hypot(P[P.length - 1][0] - x, P[P.length - 1][1] - z) ? P : P.reverse(); }, R = [...line(PARK.up, 857, 108), ...line(PARK.ends[1], 892, 135), ...line(PARK.down, 878, 146)], inside = (x, z) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const a = R[i], b = R[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }, put = [];
  for (let j = Math.floor((104 - m.z0) / m.cell); j <= (150 - m.z0) / m.cell; j++) for (let i = Math.floor((848 - m.x0) / m.cell); i <= (896 - m.x0) / m.cell; i++) { const x = m.x0 + i * m.cell, z = m.z0 + j * m.cell, u = near(U, x, z), l = near(L, x, z); if (!inside(x, z) || u[0] < 0.3 || l[0] < 0.3 || u[0] + l[0] > 24) continue; const e = near(N, x, z)[0]; if (e < 0.5) continue;
    const q = j * m.nx + i, y = (ground.heightAt(u[1], u[2]) * l[0] + ground.heightAt(l[1], l[2]) * u[0]) / (u[0] + l[0]), f = soft01((e - 0.5) / 4); put.push([q, Math.round(h[q] + ((y + 10) * 200 - h[q]) * f)]); }
  for (const [q, v] of put) h[q] = v;
}
/** Terrace north of Ulica žrtava fašizma: Trg Riccarda Zanelle, a dead-end lane, one house and the park stand up behind a wall (compare_c.md P6, compare_d.md D2). The map has the wall, the terrain model has no step there. [x, height of the terrace], from our terrain model: east of x 14 its mean height 24 to 28 m behind the kerb, where it has reached the level of the park; west of x -26 the height of the lane up there (Trg Riccarda Zanelle in OpenStreetMap); level in between by our own choice */
const TERRACE = [[-46, 28.9], [-37, 28.7], [-26, 28.5], [-18, 28.4], [14, 28.4], [26, 28.2], [32, 28.4], [38, 28.7], [44, 29.0], [50, 29.4], [56, 29.6], [62, 29.4], [68, 28.8], [74, 28.3], [80, 28.0], [86, 27.7], [92, 27.4], [98, 27.1], [104, 26.7], [110, 26.1], [116, 25.6], [127, 24.9]], TERRACE_WAYS = [808033911, 437315258, 305171622], TERRACE_OFF = 1.4;
/** what the wall looks like from west to east: squared stone, tall blind arches, rough stone below the house, lower wall with pillars. Where they change is our own choice: arches where our wall is 3 m high or more and no house stands behind it, pillars where the terrace falls below 27.6 m */
const TERRACE_LOOK = [[-42, 48, { style: 'ashlar', balusters: 1 }], [48, 64, { style: 'rubble', balusters: 1, arch: [5.2, 2.6, 3.4] }], [64, 88, { style: 'rubble', balusters: 1 }], [88, 124, { style: 'rubble', balusters: 1, pillars: 5 }]];
const stairs01 = (a, b, v) => soft01((v - a) / (b - a)), level = x => { const f = v => { if (v <= TERRACE[0][0]) return TERRACE[0][1]; for (let k = 1; k < TERRACE.length; k++) if (v <= TERRACE[k][0]) { const a = TERRACE[k - 1], b = TERRACE[k]; return a[1] + (b[1] - a[1]) * (v - a[0]) / (b[0] - a[0]); } return TERRACE[TERRACE.length - 1][1]; }; let s = 0; for (let i = -4; i <= 4; i++) s += f(x + i); return s / 9; };
function terrace(ground, city, h, m) {
  const E = TERRACE_WAYS.map(w => city.edges.find(e => e.way === w && !e.layer)); if (E.some(e => !e)) return; const raw = [];
  for (const e of E) for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], b = e.pts[k], l = Math.hypot(b[0] - a[0], b[2] - a[2]); for (let i = 0, n = Math.max(1, Math.round(l)); i < n; i++) raw.push([a[0] + (b[0] - a[0]) * i / n, a[2] + (b[2] - a[2]) * i / n, e.w / 2 + TERRACE_OFF]); }
  raw.forEach((p, k) => { let w = p[2]; for (let i = Math.max(0, k - 7); i <= Math.min(raw.length - 1, k + 7); i++) w = Math.max(w, raw[i][2]); p[3] = w; }); const mean = (k, R, f) => { let s = 0, n = 0; for (let i = Math.max(0, k - R); i <= Math.min(raw.length - 1, k + R); i++) { s += f(raw[i]); n++; } return s / n; };
  let P = raw.map((p, k) => { const a = raw[Math.max(0, k - 3)], b = raw[Math.min(raw.length - 1, k + 3)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, D = mean(k, 6, q => q[3]); return [p[0] + (b[1] - a[1]) / L * D, p[1] - (b[0] - a[0]) / L * D]; }).filter(p => p[0] >= -42 && p[0] <= 124); // eastwards, so the high side is on the left
  P = P.filter((_, k) => k % 2 === 0 || k === P.length - 1); const cum = [0]; for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1])); const len = cum[cum.length - 1];
  const E1 = P[P.length - 1], E0 = P[P.length - 4], EL = Math.hypot(E1[0] - E0[0], E1[1] - E0[1]), past = (x, z) => ((x - E1[0]) * (E1[0] - E0[0]) + (z - E1[1]) * (E1[1] - E0[1])) / EL; // metres beyond the east end
  const rise = (x, z, lo, n) => { let k = 1; while (k < P.length - 1 && cum[k] < n[1]) k++; const t = Math.min(1, Math.max(0, (n[1] - cum[k - 1]) / (cum[k] - cum[k - 1] || 1))), px = P[k - 1][0] + (P[k][0] - P[k - 1][0]) * t, d = level(px) - lo, R = 0.5, up = d < -R ? 0 : d > R ? d : (d + R) * (d + R) / (4 * R); /* no kink where terrace and slope meet */ return lo + up * (1 - stairs01(22, 36, n[0])) * stairs01(0, 5, n[1]) * (1 - stairs01(-10, 4, past(x, z))); };
  const back = (x, z) => { let d = 1e9; for (const p of P) d = Math.min(d, Math.hypot(p[0] - x, p[1] - z)); return d; }, street = new Map(raw.map(p => [p, ground.heightAt(p[0], p[1])])); const before = (x, z) => ground.heightAt(x, z), objs = []; for (const l of city.lines) if (l.type !== 'podzid') for (const p of l.pts) objs.push([p, before(p[0], p[2])]); for (const p of city.points) objs.push([p, before(p.x, p.z)]);
  for (let j = Math.floor((-215 - m.z0) / m.cell); j <= (-110 - m.z0) / m.cell; j++) for (let i = Math.floor((-34 - m.x0) / m.cell); i <= (116 - m.x0) / m.cell; i++) { const x = m.x0 + i * m.cell, z = m.z0 + j * m.cell; if (back(x, z) > 3.6) continue; let d = 1e9, r = null; for (const p of raw) { const v = Math.hypot(p[0] - x, p[1] - z); if (v < d) { d = v; r = p; } } if (d < r[2] - TERRACE_OFF - 0.3 || z > r[1]) continue; const y = Math.round((street.get(r) + 0.04 + 10) * 200), q = j * m.nx + i, f = stairs01(-34, -28, x) * stairs01(116, 108, x); if (h[q] > y) h[q] = Math.round(h[q] + (y - h[q]) * f); } // the foot of the wall is level with the street
  ground.steps.add(h, P, rise, 36); const near = p => p[0] > -60 && p[0] < 140 && p[2] > -260 && p[2] < -95; for (const [p, y] of objs) { const at = Array.isArray(p) ? p : [p.x, 0, p.z]; if (!near(at)) continue; const d = ground.heightAt(at[0], at[2]) - y; if (Math.abs(d) < 0.02) continue; if (Array.isArray(p)) p[1] = +(p[1] + d).toFixed(3); else if (p.y !== undefined) p.y = +(p.y + d).toFixed(3); }
  city.lines = city.lines.filter(l => !(l.kind === 'steps' && l.count <= 3 && near(l.pts[0]) && l.pts[0][0] < 126 && back(l.pts[0][0], l.pts[0][2]) < 7)); // three steps each up into the old, low park
  const old = city.lines.find(l => l.type === 'retaining_wall' && Math.hypot(l.pts[0][0] + 44.8, l.pts[0][2] + 206.1) < 1); if (old) old.pts = old.pts.filter(p => p[0] > 126);
  for (const [x0, x1, o] of TERRACE_LOOK) { const Q = P.filter((p, k) => (p[0] >= x0 && p[0] <= x1) || (p[0] < x0 && P[k + 1]?.[0] > x0)); if (Q.length > 2) city.lines.push({ kind: 'barrier', type: 'podzid', layer: 0, over: true, apron: TERRACE_OFF - 0.02, pts: Q.map(p => [+p[0].toFixed(2), 0, +p[1].toFixed(2)]), ...o }); }
}
/** Timber shed at Brajdica (critic5.md 9): its floor follows the street in front and is level across; the higher ground behind ends at a wall. Same axes as the shed in buildings/places.js: s along the street, d into the shed */
const SHED = { o: [790.08, 412.27], e: [0.9716, 0.2375], parts: [[0, 51.8, 19.36], [51.8, 132.3, 29.1], [132.3, 172.7, 17.45]], in: 0.4 };
function shedFloor(ground, city, h, m) {
  const { o, e, parts, in: I } = SHED, at = (s, d) => [o[0] + e[0] * s + e[1] * d, o[1] + e[1] * s - e[0] * d], end = parts[2][1], P = [[I, 1], [I, parts[0][2] - I], [parts[1][0] + I, parts[0][2] - I], [parts[1][0] + I, parts[1][2] - I], [parts[1][1] - I, parts[1][2] - I], [parts[1][1] - I, parts[2][2] - I], [end - I, parts[2][2] - I], [end - I, 1]].map(p => at(...p)); // the high side is on the left
  const old = new Map(), put = [], C = [at(0, 0), at(end, 0), at(0, 30), at(end, 30)], lim = (k, f) => f(...C.map(p => p[k])); for (let j = Math.floor((lim(1, Math.min) - 5 - m.z0) / m.cell); j <= (lim(1, Math.max) + 5 - m.z0) / m.cell; j++) for (let i = Math.floor((lim(0, Math.min) - 5 - m.x0) / m.cell); i <= (lim(0, Math.max) + 5 - m.x0) / m.cell; i++) {
    const x = m.x0 + i * m.cell - o[0], z = m.z0 + j * m.cell - o[1], s = x * e[0] + z * e[1], d = x * e[1] - z * e[0]; if (d <= 0 || !parts.some(p => s > p[0] - 4 && s < p[1] + 4 && d < p[2] + 4)) continue; const q = j * m.nx + i, f = at(Math.min(end - I, Math.max(I, s)), 0); old.set(q, h[q]); put.push([q, Math.min(h[q], Math.round((ground.heightAt(f[0], f[1]) + 10) * 200))]); }
  for (const [q, v] of put) h[q] = v; ground.steps.add(h, P, (x, z, lo, n, q) => (old.has(q) ? old.get(q) / 200 - 10 : lo), 7);
  city.lines.push({ kind: 'barrier', type: 'podzid', layer: 0, inner: 1, style: 'concrete', pts: P.map(p => [+p[0].toFixed(2), 0, +p[1].toFixed(2)]) });
}
/** Pavement at the foot of a retaining wall lies level with the street; the step to the upper street is in the wall alone. The terrain model has a slope there, which stood on the pavement in heaps. [street (way), a point of the wall (podzid.js)] */
const FEET = [[648276092, 580, -124]];
/** Cindrića, end of the bridge before the ochre palace: the pavement of the bridge ended in a cut 0.3 to 0.6 m high. The ground beside the deck comes up to its height there: [x, z, lowest height in metres] of points of the grid (zones.js lays the pavement) */
const BRIDGE_END = [[840, 338, 16.12], [840, 340, 16.14], [842, 336, 16.1], [842, 338, 16.18], [842, 340, 16.16], [844, 336, 16.2], [844, 338, 16.21], [844, 340, 16.2], [846, 338, 16.24]];
function bridgeEnd(h, m) { for (const [x, z, y] of BRIDGE_END) { const q = Math.round((z - m.z0) / m.cell) * m.nx + Math.round((x - m.x0) / m.cell); h[q] = Math.max(h[q], Math.round((y + 10) * 200)); } }
function wallFeet(ground, city, h, m) {
  const on = (P, x, z) => { let b = null; for (let k = 1; k < P.length; k++) { const a = P[k - 1], c = P[k], dx = c[0] - a[0], dz = c[2] - a[2], L = Math.hypot(dx, dz) || 1e-9, u = ((x - a[0]) * dx + (z - a[2]) * dz) / L / L, t = Math.min(1, Math.max(0, u)), px = a[0] + dx * t, pz = a[2] + dz * t, d = Math.hypot(x - px, z - pz); if (!b || d < b.d) b = { d, px, pz, left: (x - a[0]) * dz - (z - a[2]) * dx > 0, past: (k === 1 && u < 0) || (k === P.length - 1 && u > 1) }; } return b; }, S = ground.steps;
  for (const [way, ax, az] of FEET) { const E = city.edges.filter(e => e.way === way && !e.layer), w = city.lines.find(l => l.type === 'podzid' && !l.h && on(l.pts, ax, az).d < 4); if (!E.length || !w) continue; const X = w.pts.map(p => p[0]), Z = w.pts.map(p => p[2]), put = [];
    for (let j = Math.floor((Math.min(...Z) - 5 - m.z0) / m.cell); j <= (Math.max(...Z) + 5 - m.z0) / m.cell; j++) for (let i = Math.floor((Math.min(...X) - 5 - m.x0) / m.cell); i <= (Math.max(...X) + 5 - m.x0) / m.cell; i++) {
      const x = m.x0 + i * m.cell, z = m.z0 + j * m.cell, q = j * m.nx + i, n = on(w.pts, x, z), lu = S.lu.get(q); if (n.past || n.d > (n.left ? 3.2 : 5) || (n.left && !lu)) continue; let r = null, e = null; for (const c of E) { const v = on(c.pts, x, z); if (!r || v.d < r.d) { r = v; e = c; } }
      const d = r.d - e.w / 2; if (d < -0.4) continue; put.push([q, n.left, Math.round((ground.heightAt(r.px, r.pz) + 0.015 * Math.max(0, d) + 10) * 200), lu]); }
    for (const [q, left, y, lu] of put) { if (lu && lu[0] > y) lu[0] = y; if (!left && h[q] > y) h[q] = y; } }
}
/** Retaining walls of the map between two levels: both sides stay level up to the wall and the step is in the wall. The terrain model spreads that step over 2 to 3 m, and it lay on the pavement as a slope (docs/review/streets_next.md). [a point of the wall, metres from the wall to the level ground below, above, high side: 1 left of the line, -1 right]. Position: OpenStreetMap; heights: our terrain model beside the slope */
const WALL_STEPS = [[980, 356.1, 2.1, 1.9, -1, 0.95, -1] /* between Strossmayerova and Kamova */, [955.7, 368, 1, 2.2, 1] /* Kamova, above XIII. divizije */, [1192.6, 532.9, 1.6, 3, 1, 0.85, 1] /* Vevcevski prolaz */];
/** Moves a mapped wall that stands on the edge of a carriageway: its middle keeps clear metres from it, towards the high (1) or low (-1) side. P: high side on the left. The distance is our own choice, the map is not exact to half a metre */
function standClear(city, P, clear, to) {
  const E = city.edges.filter(e => !e.layer && e.cls !== 'footway' && e.cls !== 'steps'), Q = []; for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)); for (let i = k === 1 ? 0 : 1; i <= n; i++) Q.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); }
  const N = Q.map((_, k) => { const a = Q[Math.max(0, k - 2)], b = Q[Math.min(Q.length - 1, k + 2)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / L * to, -(b[0] - a[0]) / L * to]; }); // the way it moves
  let D = Q.map((p, k) => { let d = 1e9; for (const e of E) for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], dx = b[0] - a[0], dz = b[2] - a[2], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[2]) * dz) / (dx * dx + dz * dz || 1))), qx = p[0] - a[0] - dx * t, qz = p[1] - a[2] - dz * t, q = Math.hypot(qx, qz); if (q > e.w / 2 + 2 || qx * N[k][0] + qz * N[k][1] < 0) continue; d = Math.min(d, q - e.w / 2); } return Math.max(0, clear - d); });
  D = D.map((_, k) => Math.max(...D.slice(Math.max(0, k - 3), k + 4))); for (let i = 0; i < 4; i++) D = D.map((v, k) => ((D[k - 1] ?? v) + 2 * v + (D[k + 1] ?? v)) / 4); const M = Q.map((p, k) => [p[0] + N[k][0] * D[k], p[1] + N[k][1] * D[k]]), room = p => E.every(e => e.pts.every((b, i) => { if (!i) return true; const a = e.pts[i - 1], dx = b[0] - a[0], dz = b[2] - a[2], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[2]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[2] - dz * t) > e.w / 2 + 0.6; })); while (M.length > 4 && !room(M[0])) M.shift(); while (M.length > 4 && !room(M[M.length - 1])) M.pop(); return M; // it ends where two carriageways meet
}
function wallSteps(ground, city, h, m) {
  const S = ground.steps, soft = (a, b, v) => soft01((v - a) / (b - a));
  for (const [wx, wz, below, above, g, clear, to] of WALL_STEPS) {
    const l = city.lines.find(l => l.type === 'retaining_wall' && !l.layer && l.pts.some(p => Math.hypot(p[0] - wx, p[2] - wz) < 0.8)); if (!l) continue; let P = l.pts.map(p => [p[0], p[2]]); if (g < 0) P.reverse(); /* now the high side is on the left */ if (clear) { P = standClear(city, P, clear, to); l.pts = P.map(p => [+p[0].toFixed(2), 0, +p[1].toFixed(2)]); if (g < 0) l.pts.reverse(); }
    const cum = [0]; for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1])); const len = cum[cum.length - 1], N = Math.max(4, Math.round(len / 0.5)), at = s => { let k = 1; while (k < P.length - 1 && cum[k] < s) k++; const t = (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1); return [P[k - 1][0] + (P[k][0] - P[k - 1][0]) * t, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t]; };
    let lo = [], hi = []; for (let i = 0; i <= N; i++) { const s = len * i / N, p = at(s), a = at(Math.max(0, s - 1)), b = at(Math.min(len, s + 1)), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L; lo.push(ground.heightAt(p[0] - nx * below, p[1] - nz * below)); hi.push(ground.heightAt(p[0] + nx * above, p[1] + nz * above)); }
    for (let q = 0; q < 4; q++) [lo, hi] = [lo, hi].map(A => A.map((v, i) => ((A[i - 1] ?? v) + 2 * v + (A[i + 1] ?? v)) / 4)); const pick = (A, s) => { const f = s / len * N, i = Math.min(N - 1, Math.floor(f)); return A[i] + (A[i + 1] - A[i]) * (f - i); }, X = P.map(p => p[0]), Z = P.map(p => p[1]), put = [], R = Math.max(3.2, below, above);
    for (let j = Math.floor((Math.min(...Z) - R - m.z0) / m.cell); j <= (Math.max(...Z) + R - m.z0) / m.cell; j++) for (let i = Math.floor((Math.min(...X) - R - m.x0) / m.cell); i <= (Math.max(...X) + R - m.x0) / m.cell; i++) {
      const x = m.x0 + i * m.cell, z = m.z0 + j * m.cell, q = j * m.nx + i; if (S.lu.has(q)) continue; let d = 1e9, s = 0, left = false, past = false;
      for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1e-9, u = ((x - a[0]) * dx + (z - a[1]) * dz) / L / L, t = Math.min(1, Math.max(0, u)), v = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (v < d) { d = v; s = cum[k - 1] + L * t; left = (x - a[0]) * dz - (z - a[1]) * dx > 0; past = (k === 1 && u < 0) || (k === P.length - 1 && u > 1); } }
      if (past || d > R) continue; const old = h[q] / 200 - 10, a = pick(lo, s), b = pick(hi, s), w = soft(0.25, 0.7, b - a) * soft(0, 3, s) * soft(len, len - 3, s), unit = y => Math.round((old + (y - old) * w + 10) * 200), low = unit(a), top = unit(b); put.push([q, left ? (d < above ? top : h[q]) : d < below ? low : h[q], d < 3.2 ? [low, top] : null]);
    }
    for (const [q, y, lu] of put) { h[q] = y; if (lu) S.lu.set(q, lu); } S._cells(P, cum); l.step = 1; /* the ground mesh is cut open along it (podzid.js slits) */
  }
}
/** low kerb before garage doors at the pavement: [x, z] just before the door, direction along the street (away from the street = (dz, -dx)), half width. Vidikovac, garage 378436955 */
const DOOR_RAMPS = [[974.4, 2.33, 0.78, 0.626, 1.6]];
export class Ground {
  constructor(city, heights, wet) {
    const m = this.meta = city.meta;
    this.city = city; this.h = heights; this.wet = wet; for (const b of city.buildings) if (b.id === 1090333739 || b.id === 1217117613 /* Ulica Franje Račkoga: an open gravel yard now */) b.minH = 5; /* small glass box in front of the sugar palace: it no longer stands there (buildings leave it out), so shade, camera and planting pass over it too. The entry stays: the order of the list matters */
    if (city.made) { this.steps = Steps.unpack(city.made, m); this.levels = null; /* only the shaping below needs levels: do not read them anywhere else */ } /* already shaped (core/load.js made(), tools/bake_ground.mjs) */ else { this.steps = null; evenClimb(city, heights, m, wet); underpass(city); wideSteps(city); lowWater(city); this.levels = shape(city, heights, m, wet); // map tags the coarse terrain does not know: walls, stairs, the underpass
    this.levels.profile = profile(city, heights, m); /* smooth length profile of every street */ const fixed = this.levels.fixed; delete this.levels.fixed; this.steps = buildPodzidi(city, heights, m, fixed); this.levels.profile.again(this.steps); delete this.levels.profile.again; /* sharp steps at retaining walls */ for (const p of rockEdge(city)?.pts ?? []) p[1] = +this.heightAt(p[0], p[2]).toFixed(3); rockHill(city, heights, m); terrace(this, city, heights, m); islands(this, city, heights, m); carPark(this, city, heights, m); shedFloor(this, city, heights, m); wallFeet(this, city, heights, m); bridgeEnd(heights, m); wallSteps(this, city, heights, m); levelYards(this, city, heights, m); kozala(this, city, heights, m); meetGround(city, (x, z) => this.heightAt(x, z)); laneRails(city); for (const e of city.edges) if (!e.layer || e.flat) { for (const p of e.pts) p[1] = +this.heightAt(p[0], p[2]).toFixed(3); city.nodes[e.a][1] = e.pts[0][1]; city.nodes[e.b][1] = e.pts[e.pts.length - 1][1]; } /* the map's own heights follow the ground */ forkLevel(city); } this._buildDecks(city.edges); this._raster = this._tiles = null; this._ramps = null; this._rasterScale = 1; void m;
  }
  /** Terrain height, no decks, no kerbs (bilinear). Extends smoothly under water at bank level. */
  heightAt(x, z) {
    if (this.region?.outside(x, z)) return this.region.height(x, z);
    const m = this.meta;
    let u = (x - m.x0) / m.cell, v = (z - m.z0) / m.cell;
    u = Math.min(m.nx - 1.001, Math.max(0, u)); v = Math.min(m.nz - 1.001, Math.max(0, v));
    const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * m.nx + i, h = this.h, S = this.steps; if (S !== null && S.flag[k]) return S.height(h, k, a, b, x, z) / 200 - 10;
    return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + m.nx] * (1 - a) + h[k + m.nx + 1] * a) * b) / 200 - 10;
  }
  /** How far (metres) a pavement is lowered at x,z: dropped kerbs at both ends of every pedestrian crossing. Pavement height = heightAt + OFFSET - kerbDrop. */
  kerbDrop(x, z) { return Math.max(0.108 * this.flush(x, z), this._rampDrop(x, z)); }
  /** 1 inside a lane area without kerbs, 0 outside, smooth over 4 m */
  flush(x, z, hill = true) { let f = hill ? this.hill(x, z) : 0; for (const [cx, cz, r] of FLUSH) { const d = Math.hypot(x - cx, z - cz); if (d < r + FLUSH_IN) { const t = Math.min(1, (r + FLUSH_IN - d) / FLUSH_IN); f = Math.max(f, t * t * (3 - 2 * t)); } } return f; }
  /** the same for the wall side of the lanes on the hill: fades over 4 m at both ends of the box, and between 7 and 11 m from the kerb */
  hill(x, z) { const L = (this._hills ??= hillLanes(this.city)).get(Math.floor(x / 16) * 4096 + Math.floor(z / 16)); if (!L) return 0; let best = 1e9, f = 0; for (const s of L) { const px = x - s.x, pz = z - s.z, t = Math.min(s.l, Math.max(0, px * s.dx + pz * s.dz)), qx = px - s.dx * t, qz = pz - s.dz * t, d = Math.hypot(qx, qz); if (d >= best) continue; best = d; f = 0; if (d > s.w + 11 || !s.h.side(qx, qz)) continue; const b = s.h.box, cx = s.x + s.dx * t, cz = s.z + s.dz * t, m = Math.min(1, Math.max(0, Math.min(cx - b[0], b[1] - cx, cz - b[2], b[3] - cz, s.w + 11 - d) / FLUSH_IN)); f = m * m * (3 - 2 * m); } return f; }
  _rampDrop(x, z) {
    if (!this._ramps) this._findRamps(); const L = this._ramps.get(Math.floor(x / 16) * 4096 + Math.floor(z / 16)); if (!L) return 0; let r = 0;
    for (const c of L) { const px = x - c.x, pz = z - c.z, al = Math.abs(px * c.dx + pz * c.dz), la = px * c.nx + pz * c.nz; if (al > c.half + 1.1 || la < -1 || la > 1.75) continue; const a = Math.min(1, (c.half + 1.1 - al) / 1.1), b = Math.min(1, (1.75 - la) / 1.45); r = Math.max(r, 0.108 * a * b); }
    return r;
  }
  nearRamp(x, z) { const h = this.hill(x, z); if (h > 0.001 && h < 0.999) return true; for (const [cx, cz, r] of FLUSH) if (Math.abs(Math.hypot(x - cx, z - cz) - r - FLUSH_IN / 2) < FLUSH_IN / 2 + 0.6) return true; if (!this._ramps) this._findRamps(); const L = this._ramps.get(Math.floor(x / 16) * 4096 + Math.floor(z / 16)); return !!L && L.some(c => { const px = x - c.x, pz = z - c.z, al = Math.abs(px * c.dx + pz * c.dz), la = px * c.nx + pz * c.nz; return al < c.half + 1.6 && la > -1 && la < 2.3; }); }
  _addRamp(c) { for (let i = Math.floor((c.x - 5) / 16); i <= Math.floor((c.x + 5) / 16); i++) for (let j = Math.floor((c.z - 5) / 16); j <= Math.floor((c.z + 5) / 16); j++) { const key = i * 4096 + j; if (!this._ramps.has(key)) this._ramps.set(key, []); this._ramps.get(key).push(c); } }
  _findRamps() { // one per crossing side: middle of the kerb line, road direction (dx,dz), direction away from the road (nx,nz)
    this._ramps = new Map(); this.ramps = []; const E = this.city.edges, up = new Set(['sidewalk', 'pedestrian']);
    for (const p of this.city.points) {
      if (p.kind !== 'highway' || p.type !== 'crossing' || p.edge == null || p.crossing === 'unmarked' || p['crossing:markings'] === 'no') continue; const e = E[p.edge]; if (!e || e.layer || (e.cls === 'service' && e.w < 4)) continue;
      let k = 0, s = 0; for (; k < e.pts.length - 2; k++) { const l = Math.hypot(e.pts[k + 1][0] - e.pts[k][0], e.pts[k + 1][2] - e.pts[k][2]); if (s + l >= p.s) break; s += l; }
      const a = e.pts[k], b = e.pts[k + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L, x = a[0] + dx * (p.s - s), z = a[2] + dz * (p.s - s), major = !['residential', 'service', 'living_street', 'unclassified'].includes(e.cls);
      for (const g of [-1, 1]) { const nx = -dz * g, nz = dx * g; let d = 1; while (d < e.w / 2 + 3 && !up.has(this.surfaceAt(x + nx * d, z + nz * d))) d += 0.1; if (d >= e.w / 2 + 3) continue;
        const c = { x: x + nx * (d - 0.05), z: z + nz * (d - 0.05), dx, dz, nx, nz, half: major ? 2 : 1.5, edge: p.edge, major }; this.ramps.push(c); this._addRamp(c); }
    }
    for (const [x, z, dx, dz, half] of DOOR_RAMPS) { const nx = dz, nz = -dx; let d = 0; while (d < 5 && up.has(this.surfaceAt(x - nx * d, z - nz * d))) d += 0.1; if (d > 0.3 && d < 5) this._addRamp({ x: x - nx * (d - 0.05), z: z - nz * (d - 0.05), dx, dz, nx, nz, half }); } // no tactile slabs there: not in this.ramps
  }
  isWater(x, z) {
    if (this.region?.outside(x, z)) return this.region.surface(x, z) === 'water';
    const m = this.meta, i = Math.round((x - m.x0) / m.cell), j = Math.round((z - m.z0) / m.cell);
    return i < 0 || j < 0 || i >= m.nx || j >= m.nz ? false : this.wet[j * m.nx + i] === 1;
  }
  inBounds(x, z, pad = 0) {
    const m = this.meta;
    if (this.region) return this.region.distance(x, z) > pad;
    return x > m.x0 + pad && x < m.x1 - pad && z > m.z0 + pad && z < m.z1 - pad;
  }
  _setRaster(data, W, H, scale) { this._raster = data; this._tiles = null; this._rw = W; this._rh = H; this._rasterScale = scale; this._ramps = null; }
  /** The same labels for phones (tools/bake_surface.mjs): squares of 8 x 8 texels, 4 bits each, every different square once. 2 MB instead of 17. False: the caller takes the plain file */
  async loadTiles(url) {
    try {
      const { unpack } = await import('./packed.js'), b = await unpack(url); if (!b) return false; const [id, W, H, scale, n] = new Uint32Array(b, 0, 5), m = this.meta, nx = Math.ceil(W / 8), k = nx * Math.ceil(H / 8);
      if (id !== 0x31534a55 || W !== Math.round((m.x1 - m.x0) * scale) || H !== Math.round((m.z1 - m.z0) * scale) || b.byteLength !== 20 + n * 32 + k * 2) return false; this._setRaster(null, W, H, scale); this._tiles = { nx, of: new Uint16Array(b, 20 + n * 32, k), t: new Uint8Array(b, 20, n * 32) }; return true;
    } catch (e) { console.warn('surface tiles', e); return false; }
  }
  /** label of a texel, 0 to 10; i, j must lie inside */
  label(i, j) { const T = this._tiles; return T === null ? this._raster[j * this._rw + i] : T.t[T.of[(j >> 3) * T.nx + (i >> 3)] * 32 + ((j & 7) << 2) + ((i & 7) >> 1)] >> ((i & 1) << 2) & 15; }
  get labelled() { return this._raster !== null || this._tiles !== null; }
  /** all labels, one byte per texel: only for the slow ways that have no baked file. Not kept */
  wholeRaster() { if (this._raster || !this._tiles) return this._raster; const W = this._rw, H = this._rh, o = new Uint8Array(W * H); for (let j = 0, q = 0; j < H; j++) for (let i = 0; i < W; i++) o[q++] = this.label(i, j); return o; }
  /** Prebaked surface labels (tools/bake_streets.mjs), one byte per 0.5 m texel, rows XORed with the row above, gzipped. False if missing or for another map size. */
  async loadSurface(url) {
    if (RUN.lite && await this.loadTiles(url.replace('surface.bin', 'surface_t.bin'))) return true;
    try {
      const r = await fetch(url); if (!r.ok) return false; let b = new Uint8Array(await r.arrayBuffer());
      if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); // some hosts unpack it already
      const v = new DataView(b.buffer, b.byteOffset), W = v.getUint32(0, true), H = v.getUint32(4, true), scale = v.getUint32(8, true), m = this.meta;
      if (W !== Math.round((m.x1 - m.x0) * scale) || H !== Math.round((m.z1 - m.z0) * scale) || b.length !== 16 + W * H) return false;
      const d = b.subarray(16); for (let i = W; i < d.length; i++) d[i] ^= d[i - W];
      this._setRaster(d, W, H, scale); return true;
    } catch (e) { console.warn('surface map', e); return false; }
  }
  /** Slow fallback, same result: rasterises the surface polygons here. */
  async buildSurfaceRaster(scale = 2) { const { rasterise } = await import('../world/streets/raster.js'), r = rasterise(this.city, scale); this._setRaster(r.data, r.W, r.H, r.scale); }
  /** 'road' | 'sidewalk' | ... | null (water / outside / under a building) */
  surfaceAt(x, z) {
    if (this.region?.outside(x, z)) return this.region.surface(x, z);
    if (!this.labelled) return 'road';
    const m = this.meta, i = ((x - m.x0) * this._rasterScale) | 0, j = ((z - m.z0) * this._rasterScale) | 0;
    if (i < 0 || j < 0 || i >= this._rw || j >= this._rh) return null;
    const v = this.label(i, j); return v ? ORDER[v - 1] : null;
  }
  _buildDecks(edges) {
    this.deckGrid = new Map();
    const joins = new Map(); // deck edges per node: a deck end is only 'open' (meets terrain) if no other deck continues there
    for (const e of edges) if (e.layer && !e.flat) for (const n of [e.a, e.b]) joins.set(n, (joins.get(n) ?? 0) + 1);
    const land = new Map(); for (const e of edges) if (!e.layer && e.cls !== 'service') for (const end of [0, 1]) { const P = end ? [...e.pts].reverse() : e.pts, n = end ? e.b : e.a; let k = 1; while (k < P.length - 1 && Math.hypot(P[k][0] - P[0][0], P[k][2] - P[0][2]) < 5) k++; const L = Math.hypot(P[k][0] - P[0][0], P[k][2] - P[0][2]) || 1; if (!land.has(n)) land.set(n, []); land.get(n).push([(P[k][0] - P[0][0]) / L, (P[k][2] - P[0][2]) / L, (P[k][1] - P[0][1]) / L]); }
    /** slope of the street that takes over behind a deck end, null if none does */
    const beyond = (n, dx, dz) => { let b = null, bc = 0.8; for (const q of land.get(n) ?? []) { const c = q[0] * dx + q[1] * dz; if (c > bc) { bc = c; b = q[2]; } } return b; };
    edges.forEach((e, id) => {
      if (!e.layer) return;
      for (let k = 0; k < e.pts.length - 1; k++) {
        const a = e.pts[k], b = e.pts[k + 1], s = { a, b, hw: e.w / 2 + (e.bridge ? 0.6 : 0.4), tunnel: e.tunnel, flat: !!e.flat, open: !!e.levels && e.way !== 1219513451 /* a ramp between walls, no roof: there is no street above it */, kerb: e.way === GALLERY.way ? GALLERY.w : 0, last: e.pts.length - 2, k, roof: e.levels ? 4.4 : 3 /* above this a car is on top of the tunnel */, soft: !e.flat && (!e.tunnel || !!e.levels), id, openA: k === 0 && joins.get(e.a) === 1, openB: k === e.pts.length - 2 && joins.get(e.b) === 1 };
        const Ls = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, ux = (b[0] - a[0]) / Ls, uz = (b[2] - a[2]) / Ls; if (s.soft) { const cum = [0]; for (let q = 1; q < e.pts.length; q++) cum.push(cum[q - 1] + Math.hypot(e.pts[q][0] - e.pts[q - 1][0], e.pts[q][2] - e.pts[q - 1][2])); const P = e.pts, N = P.length - 1, D = (a, b) => { const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; }; s.sA = cum[k]; s.sB = cum[N] - cum[k]; if (joins.get(e.a) === 1 && land.has(e.a)) { s.eA = P[0]; s.dA = D(P[0], P[1]); } if (joins.get(e.b) === 1 && land.has(e.b)) { s.eB = P[N]; s.dB = D(P[N - 1], P[N]); } }
        s.gA = s.openA && e.bridge ? beyond(e.a, -ux, -uz) : null; s.gB = s.openB && e.bridge ? beyond(e.b, ux, uz) : null; if (s.gA !== null || s.gB !== null) s.hwx = APRON; const hx = s.hw + (s.hwx ?? 0) + s.kerb;
        for (let i = Math.floor((Math.min(a[0], b[0]) - hx) / DECK_CELL); i <= Math.floor((Math.max(a[0], b[0]) + hx) / DECK_CELL); i++)
          for (let j = Math.floor((Math.min(a[2], b[2]) - hx) / DECK_CELL); j <= Math.floor((Math.max(a[2], b[2]) + hx) / DECK_CELL); j++) {
            const key = i * 4096 + j; if (!this.deckGrid.has(key)) this.deckGrid.set(key, []); this.deckGrid.get(key).push(s);
          }
      }
    });
  }
  /** what the ground across a deck end has more (or less) than the middle of the deck, fading out over 16 m */
  _meet(s, along, o) {
    let r = 0; for (const [p, d, dir] of [[s.eA, s.sA + along, s.dA], [s.eB, s.sB - along, s.dB]]) { if (!p || d >= 16) continue; const h = this.heightAt(p[0] - dir[1] * o, p[2] + dir[0] * o) - p[1], t = 1 - Math.max(0, d) / 16; r += Math.min(0.4, Math.max(-0.4, h)) * t * t * (3 - 2 * t); } return r;
  }
  /** height of the deck surface at a point known to lie on a deck at about height y (meshes and paint use this) */
  deckY(x, z, y) { const o = this.sample(x, z, y + 0.4, this._tmp ??= {}); return o.deck && Math.abs(o.y - y) < 1 ? o.y : y; }
  /** Decks are cut square, banks are not: how far a deck runs on past its end at each 0.2 m of its width until it meets land. -1: no land within reach. Only known once the surface labels are there. */
  apron(s, atB) {
    const key = atB ? 'apB' : 'apA'; if (s[key]) return s[key]; if (!this.labelled) return null; const p = atB ? s.b : s.a, q = atB ? s.a : s.b, L = Math.hypot(p[0] - q[0], p[2] - q[2]) || 1, dx = (p[0] - q[0]) / L, dz = (p[2] - q[2]) / L, n = Math.round(s.hw * 2 / 0.2), A = [];
    for (let i = 0; i <= n; i++) { const o = -s.hw + s.hw * 2 * i / n; let t = 0; for (; t <= APRON; t += 0.1) { const x = p[0] + dx * t - dz * o, z = p[2] + dz * t + dx * o, k = this.surfaceAt(x, z); if (k && k !== 'wild') break; } A.push(t > APRON ? -1 : +(t + 0.06).toFixed(2)); }
    A.dx = dx; A.dz = dz; A.p = p; A.g = atB ? s.gB : s.gA; return s[key] = A;
  }
  /**
   * Drivable surface under a point. yHint = current body/wheel height: picks bridge deck vs street below, tunnel vs hill above.
   * out: {y, nx, ny, nz, surface, grip, deck, edge, water}
   */
  sample(x, z, yHint = 1e9, out = {}) {
    if (this.region?.outside(x, z)) return this.region.sample(x, z, yHint, out);
    let best = null, bd = Infinity, cand = null, side = null;
    const list = this.deckGrid.get(Math.floor(x / DECK_CELL) * 4096 + Math.floor(z / DECK_CELL));
    const terrain = this.heightAt(x, z);
    if (list) for (const s of list) {
      const dx = s.b[0] - s.a[0], dz = s.b[2] - s.a[2], L2 = dx * dx + dz * dz || 1e-6;
      const raw = ((x - s.a[0]) * dx + (z - s.a[2]) * dz) / L2, t = Math.min(1, Math.max(0, raw));
      let d = Math.hypot(x - s.a[0] - dx * t, z - s.a[2] - dz * t), apron = 0; const g = raw < 0 ? s.gA : raw > 1 ? s.gB : null;
      if (g !== null) { const A = this.apron(s, raw > 1), r = (raw < 0 ? -raw : raw - 1) * Math.sqrt(L2), o = ((x - A?.p[0]) * -A?.dz + (z - A?.p[2]) * A?.dx); if (A && r <= APRON && Math.abs(o) <= s.hw && r <= A[Math.round((o + s.hw) / (s.hw * 2) * (A.length - 1))]) { d = Math.abs(o); apron = r; } }
      if (d > s.hw) { if (s.kerb && d <= s.hw + s.kerb && (!side || d < side.d) && (raw < 0 ? -raw : raw > 1 ? raw - 1 : 0) * Math.sqrt(L2) <= ((raw < 0 ? s.k === 0 : s.k === s.last) ? 0 : 0.9)) { const y = s.a[1] + (s.b[1] - s.a[1]) * t; if (yHint >= y - 1.6 && yHint <= y + s.roof) side = { d, y, h: GALLERY.h * Math.min(1, (d - s.hw) / GALLERY.bevel) }; } continue; }
      const y = apron ? (raw < 0 ? s.a[1] : s.b[1]) + g * apron : s.a[1] + (s.b[1] - s.a[1]) * t;
      if (yHint < y - 1.6) continue;                       // deck is above us
      if (s.tunnel && !s.open && yHint > y + s.roof) continue;              // we are on the hill over the tunnel
      if (!s.tunnel && terrain > y + 4.5 && yHint > y + 4.5) continue; // deck buried deep under a hill we are standing on
      const past = (raw < 0 ? -raw : raw > 1 ? raw - 1 : 0) * Math.sqrt(L2);   // no round caps where the deck hands over to terrain
      if (!apron && past > ((raw < 0 ? s.openA : s.openB) ? 0 : 0.9)) continue;
      if (s.soft) { // the end of a bridge takes the height of the street across its whole width; decks that overlap flow into each other
        const o = ((x - s.a[0]) * -dz + (z - s.a[2]) * dx) / Math.sqrt(L2), Y = y + this._meet(s, t * Math.sqrt(L2), o), u = Math.min(1, d / s.hw), w = ((1 - u * u) ** 2 + 1e-5) * s.hw * s.hw; const c = (cand ??= []).find(q => q[0] === s.id); if (!c) cand.push([s.id, d, Y, w]); else if (d < c[1]) { c[1] = d; c[2] = Y; c[3] = w; } }
      if (d < bd) { bd = d; best = { s, y, g: (s.b[1] - s.a[1]) / Math.sqrt(L2), dx: dx / Math.sqrt(L2), dz: dz / Math.sqrt(L2) }; }
    }
    if (best && !best.s.flat) {
      const l = Math.hypot(best.g, 1);
      if (best.s.soft) { const y0 = cand.find(q => q[0] === best.s.id)[2]; let a = 0, b = 0; for (const c of cand) if (Math.abs(c[2] - y0) < 1.2) { a += c[3] * c[2]; b += c[3]; } out.y = a / b; } else out.y = best.y; out.nx = -best.g * best.dx / l; out.ny = 1 / l; out.nz = -best.g * best.dz / l;
      out.surface = 'deck'; out.grip = GRIP.deck; out.deck = true; out.edge = best.s.id; out.water = false; return out;
    }
    if (side && !best) { out.y = side.y + side.h; out.nx = 0; out.ny = 1; out.nz = 0; out.surface = 'sidewalk'; out.grip = GRIP.sidewalk; out.deck = false; out.edge = -1; out.water = false; return out; }
    const s = best ? 'road' : this.surfaceAt(x, z), e = 0.6; // a street at grade that the map calls a tunnel
    const hx = slope(terrain, this.heightAt(x + e, z), this.heightAt(x - e, z), e), hz = slope(terrain, this.heightAt(x, z + e), this.heightAt(x, z - e), e), l = Math.hypot(hx, 1, hz);
    out.water = !s && this.isWater(x, z);
    out.y = out.water ? -4 : terrain + (OFFSET[s] ?? 0) - (s === 'sidewalk' || s === 'pedestrian' ? this.kerbDrop(x, z) : 0); out.nx = -hx / l; out.ny = 1 / l; out.nz = -hz / l;
    out.surface = s ?? (out.water ? 'water' : 'paved'); out.grip = GRIP[s] ?? 0.9; out.deck = false; out.edge = -1; return out;
  }
}
