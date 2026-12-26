// Croatian road signs, street name plates and direction boards, placed from the road graph.
import { weathered } from './furn_kit.js';
import { Pool, along, each, sliced, yawTo } from './kit.js';
import * as M from './furniture.js';
import { wallIndex } from './details.js';
import { signOff, plateOff, boardOff, PLATES } from './atlas.js';
const OKS = ['sidewalk', 'pedestrian', 'paved', 'grass', 'wild', 'steps'], wrongWay = [];
export const BOARDS = [
  [['^', 'TRSAT', 'y'], ['^', 'SUŠAK', 'y'], ['>', 'LUKA', 'y'], ['', '300 m', 'w']],
  [['^', 'CENTAR', 'w'], ['^', 'TRSAT', 'y'], ['^', 'ZAGREB', 'g'], ['>', 'LUKA', 'w']],
  [['^', 'OPATIJA', 'b'], ['^', 'PULA', 'b'], ['9', 'ZAGREB', 'g'], ['>', 'CENTAR', 'w']],
  [['^', 'ZAGREB', 'y'], ['<', 'TRSAT', 'y'], ['>', 'LUKA', 'y'], ['', '150 m', 'w']],
  [['^', 'CENTAR', 'w'], ['^', 'OPATIJA', 'b'], ['^', 'PULA', 'b'], ['<', 'LUKA', 'w']],
  [['^', 'TRSAT', 'y'], ['7', 'CENTAR', 'w'], ['9', 'ZAGREB', 'g']],
];
// approximate spot, compass heading of the traffic that reads it, board number
const SPOTS = [[-345, 30, 118, 0], [-190, 118, 118, 0], [-960, -345, 105, 1], [-700, -262, 120, 1], [-560, -190, 300, 2], [-800, -300, 290, 2], [60, 252, 118, 0], [395, 30, 215, 3], [480, 418, 100, 3], [700, 436, 275, 4], [900, 465, 285, 4], [540, 70, 0, 5], [-420, -300, 100, 1], [100, -120, 115, 3], [300, -155, 270, 2]];
export function streetNames(city) { const len = new Map(); for (const e of city.edges) if (e.name && !(e.cls === 'service' && e.access === 'private')) len.set(e.name, (len.get(e.name) ?? 0) + e.len); return [...len].sort((a, b) => b[1] - a[1]).slice(0, PLATES).map(q => q[0]); }

/** streets that turned out to be open the other way: their no-entry signs go, model and solid */
export const opener = (ctx, wrongWay, stats) => function openStreets(ids) { let n = 0; const away = new Set(); for (const w of wrongWay) if (!w.gone && ids.has(w.edge)) { w.gone = true; w.co.off = true; away.add(w.co); for (const [pool, i] of w.refs) { const o = pool.slot[i] * 16; for (let c = 0; c < 12; c++) pool.mats[o + c] = 0; pool.dirty = true; } n++; } if (n) { for (const l of ctx.colliders.grid.values()) for (let i = l.length - 1; i >= 0; i--) if (away.has(l[i])) l.splice(i, 1); ctx.colliders.count -= n; } stats.noentryRemoved = (stats.noentryRemoved ?? 0) + n; return n; };
export const createSigns = (ctx, P, mat, names) => sliced(ctx, steps(ctx, P, mat, names));
function* steps(ctx, P, mat, names) {
  const { city, roads } = ctx, E = city.edges, stats = {}, placed = [], drop = {}, id = new Map(E.map((e, i) => [e, i])), pole = new Pool('signPole', [{ geo: M.signPole(), max: 130, cast: true }], weathered(ctx, mat.map)), sf = M.signFaceFar(), faces = Object.fromEntries(M.SHAPE_NAMES.map(n => [n, new Pool(`sign_${n}`, [{ geo: M.signFaceOf(n), max: 32, cast: true }], mat, { near: 14 })])), faceFar = new Pool('signFar', [{ geo: M.nothing(), max: 32, cast: false }, { geo: sf, max: 170, cast: false }], mat, { near: 14 }), plate = new Pool('plate', [{ geo: M.plate(), max: 110, cast: false }], mat), wplate = new Pool('wallPlate', [{ geo: M.wallPlate(), max: 90, cast: false }], mat), board = new Pool('board', [{ geo: M.boardBig(), max: 260, cast: true }], mat), W = wallIndex(ctx);
  yield 22; const main = e => e.cls !== 'service' && e.layer === 0 && !e.tunnel, plateNo = new Map(names.map((n, i) => [n, i])), o = {}, seen = {};
  /** free spot at the right-hand kerb of traffic moving in direction dir (+1 along the edge) */
  yield 24; function kerb(e, s, dir, r = 0.3, lo = 0.45, hi = 3.2) { along(e, Math.min(e.len, Math.max(0, s)), o); const rx = o.rx * dir, rz = o.rz * dir; for (let q = e.w / 2 + lo; q < e.w / 2 + hi; q += 0.35) { const x = o.x + rx * q, z = o.z + rz * q; if (P.clear(x, z, r, OKS) && !P.deck(x, z) && !P.near(x, z, 0.35 + r)) return { x, z, dx: o.dx * dir, dz: o.dz * dir, e: id.get(e), dir }; } return null; }
  /** Drivers read the sign that stands closest to their own right-hand kerb. False when another carriageway in the same direction passes closer than edge k.e. */
  yield 26; const near = []; const edgeCells = new Map(); yield* each(E, (e, i) => { if (!main(e)) return; for (let s = 0; s <= e.len; s += 6) { const q = along(e, Math.min(s, e.len), {}), c = Math.floor(q.x / 16) * 65536 + Math.floor(q.z / 16); let l = edgeCells.get(c); if (!l) edgeCells.set(c, l = new Set()); l.add(i); } });
  yield 27; const gap = (e, k) => { let b = 1e9, dot = 0; const p = e.pts; for (let j = 1; j < p.length; j++) { const ax = p[j - 1][0], az = p[j - 1][2], dx = p[j][0] - ax, dz = p[j][2] - az, L = dx * dx + dz * dz || 1e-9, t = Math.min(1, Math.max(0, ((k.x - ax) * dx + (k.z - az) * dz) / L)), d = Math.hypot(k.x - ax - dx * t, k.z - az - dz * t); if (d < b) { b = d; dot = (dx * k.dx + dz * k.dz) / Math.sqrt(L); } } return [b - e.w / 2, dot]; };
  yield 28; function belongs(k) { near.length = 0; const own = gap(E[k.e], k)[0], ci = Math.floor(k.x / 16), cj = Math.floor(k.z / 16); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const i of edgeCells.get((ci + a) * 65536 + cj + b) ?? []) { if (i === k.e || E[i].name === E[k.e].name && (E[i].a === E[k.e].b || E[i].b === E[k.e].a) && !E[i].one === !E[k.e].one) continue; const [d, c] = gap(E[i], k), same = E[i].one ? c > 0.75 : Math.abs(c) > 0.75; if (same && d < own - 0.15) return false; } return true; }
  /** signs on one post, first one on top, facing traffic that moves in (dx,dz) */
  yield 30; function post(k, list, extra = null, edge = -1) {
    if (!k) return false; if (k.e !== undefined && !belongs(k)) { for (const s of list) drop[s] = (drop[s] ?? 0) + 1; return false; } for (const s of list) placed.push([s, k.x, k.z, k.dx, k.dz, k.e ?? -1, k.dir ?? 0]);
    const y = P.y(k.x, k.z), n = list.length, h = 2.15 + 0.68 * n + (extra ? 0.28 : 0), yaw = yawTo(-k.dx, -k.dz), refs = [[pole, pole.add(k.x, y - 0.05, k.z, yaw, 1, h, 1)]];
    list.forEach((s, i) => { const u = signOff(s); const face = faces[M.SHAPE_OF[s] ?? 'sq']; refs.push([face, face.add(k.x, y + h - 0.36 - 0.68 * i, k.z, yaw, 1, 1, 1, u[0], u[1])], [faceFar, faceFar.add(k.x, y + h - 0.36 - 0.68 * i, k.z, yaw, 1, 1, 1, u[0], u[1])]); stats[s] = (stats[s] ?? 0) + 1; });
    P.occupy(k.x, k.z, 0.4); const co = ctx.colliders.addCircle(k.x, k.z, 0.06, y - 1, y + h, 'pole', { breakable: true, prop: { x: k.x, y, z: k.z, refs } }); if (edge >= 0) wrongWay.push({ edge, refs, co }); return true;
  }
  yield 36; const spaced = (type, x, z, d) => { for (const q of seen[type] ??= []) if (Math.hypot(q[0] - x, q[1] - z) < d) return false; seen[type].push([x, z]); return true; };
  // 1. stop and give way from the map
  yield 38; for (const p of city.points) if ((p.type === 'stop' || p.type === 'give_way') && p.edge !== undefined && E[p.edge] && !p.layer) { yield 0; const e = E[p.edge], dir = p.direction === 'backward' && !e.one ? -1 : 1; post(kerb(e, p.s, dir) ?? kerb(e, p.s - 3 * dir, dir), [p.type === 'stop' ? 'stop' : 'giveway']); }
  // 2. pedestrian crossings, seen from both directions
  yield 40; for (const p of city.points) if (p.type === 'crossing' && p.edge !== undefined && !p.layer) { yield 0; const e = E[p.edge]; if (!e || !main(e)) continue; for (const dir of e.one ? [1] : [1, -1]) { along(e, p.s, o); if (spaced(`x${Math.round(Math.atan2(o.dz * dir, o.dx * dir) / 1.57)}`, p.x, p.z, 14)) post(kerb(e, p.s - 1.8 * dir, dir), ['crossing']); } }
  // 3. junction logic
  yield 42; const IN = city.nodes.map(() => []), OUT = city.nodes.map(() => []); E.forEach((e, i) => { OUT[e.a].push([i, 1]); IN[e.b].push([i, 1]); if (!e.one) { OUT[e.b].push([i, -1]); IN[e.a].push([i, -1]); } });
  yield 43; const start = (e, d) => (d > 0 ? 0 : e.len), vec = (e, d, atStart) => { along(e, (d > 0) === atStart ? Math.min(2, e.len) : Math.max(0, e.len - 2), o); return [o.dx * d, o.dz * d]; };
  yield 44; yield* each(E, (e, i) => {
    if (!main(e) || e.len < 14) return; const inn = IN[e.a].filter(([j]) => j !== i && main(E[j])), others = inn.filter(([j]) => E[j].name !== e.name);
    for (const d of e.one ? [1] : [1, -1]) { // speed limit where it changes
      const from = IN[d > 0 ? e.a : e.b].filter(([j]) => j !== i && main(E[j])); if (from.length && from.some(([j]) => E[j].speed !== e.speed) && ['30', '40', '50', '60', '70', '20', '10'].includes(String(e.speed))) { const k = kerb(e, start(e, d) + d * 9, d); if (k && spaced(`v${e.speed}`, k.x, k.z, 90)) post(k, [`v${e.speed}`]); }
    }
    if (e.one) {
      if (others.length && e.cls !== 'motorway') { const k = kerb(e, 4, 1); if (k && spaced('one', k.x, k.z, 22)) post(k, ['oneway']); }
      // no entry: seen by somebody arriving at the far end who could wrongly turn in
      const v = vec(e, 1, false), wrong = IN[e.b].some(([j, dj]) => { if (j === i || !main(E[j])) return false; const q = vec(E[j], dj, false); return q[0] * v[0] + q[1] * v[1] < 0.6; });
      if (wrong) { const k = kerb(e, e.len - 4, -1); if (k && spaced('no', k.x, k.z, 14)) post(k, ['noentry'], null, i); }
    }
    if (['primary', 'secondary', 'trunk'].includes(e.cls)) for (const d of e.one ? [1] : [1, -1]) { const side = IN[d > 0 ? e.a : e.b].some(([j]) => main(E[j]) && !['primary', 'secondary', 'trunk', 'primary_link', 'secondary_link'].includes(E[j].cls)); if (side) { const k = kerb(e, start(e, d) + d * 7, d); if (k && spaced(`p${d}`, k.x, k.z, 160)) post(k, ['priority']); } }
    if (['residential', 'tertiary', 'secondary'].includes(e.cls) && e.len > 45 && i % 3 === 0) { const k = kerb(e, e.len * 0.45, 1); if (k && spaced('np', k.x, k.z, 120)) post(k, ['noparking']); }
  });
  // 4. dead ends, pedestrian zone at the entrances of Korzo and the old town
  // A dead end is a residential street whose last node touches nothing else at all: no service road, bridge, tunnel, steps of another class, and no other road within reach.
  yield 60; const touch = city.nodes.map(() => []); E.forEach((e, i) => { touch[e.a].push(i); touch[e.b].push(i); });
  yield 61; const BIG = /^(motorway|trunk|primary|secondary|tertiary)/, M0 = city.meta, open = (n, i, e) => E.some((q, j) => q !== e && !touch[i].includes(j) && q.pts.some(p => Math.hypot(p[0] - n[0], p[2] - n[2]) < 11)) || city.lines.some(l => l.kind === 'footbridge' && l.pts.some(p => Math.hypot(p[0] - n[0], p[2] - n[2]) < 4));
  yield 62; yield* each(city.nodes, (n, i) => { if (touch[i].length !== 1) return; const e = E[touch[i][0]], d = e.b === i ? 1 : -1, from = d > 0 ? e.a : e.b; if (!main(e) || BIG.test(e.cls) || e.bridge || e.len <= 25 || n[0] < M0.x0 + 25 || n[0] > M0.x1 - 25 || n[2] < M0.z0 + 25 || n[2] > M0.z1 - 25 || touch[from].length < 2 || open(n, i, e) || (e.one && d < 0)) return; const k = kerb(e, start(e, d) + d * 5, d); if (k && spaced('dead', k.x, k.z, 40)) post(k, ['deadend']); });
  yield 63; for (const e of E) if (e.cls === 'service' && ['permit', 'no'].includes(e.access) && Math.hypot(e.pts[0][0] - 20, e.pts[0][2] - 50) < 260 || e.cls === 'living_street') { const k = kerb(e, 3, 1) ?? kerb(e, 3, -1); if (k && (P.surf(k.x, k.z) === 'pedestrian' || e.cls === 'living_street') && spaced('pz', k.x, k.z, 45)) post(k, ['pedzone']); }
  // where a street touches the pedestrian zone
  yield 65; yield* each(E, e => { if (!main(e) || Math.abs(e.pts[0][0]) > 480) return; for (const [s, d] of [[0, -1], [e.len, 1]]) { along(e, s, o); let q = 0; for (let k = 3; k < 14; k += 2) if (P.surf(o.x + o.dx * d * k, o.z + o.dz * d * k) === 'pedestrian') q++; if (q >= 3) { const c = { x: o.x + o.dx * d * 4 + o.rx * d * 2, z: o.z + o.dz * d * 4 + o.rz * d * 2, dx: o.dx * d, dz: o.dz * d }; if (P.clear(c.x, c.z, 0.4, ['pedestrian', 'sidewalk']) && spaced('pz', c.x, c.z, 30)) post(c, ['pedzone']); } } });
  // 5. roundabouts: short one-way loops
  yield 67; const ring = new Set(), next = i => OUT[E[i].b].filter(([j]) => E[j].one && main(E[j])); yield* each(E, (e, i) => { if (!e.one || !main(e)) return; const go = (j, L, path) => { if (L > 100 || path.length > 6) return; for (const [k] of next(j)) { if (k === i) { let A = 0; const pts = path.flatMap(q => E[q].pts); pts.forEach((p, n) => { const r = pts[(n + 1) % pts.length]; A += p[0] * r[2] - r[0] * p[2]; }); if (L > 40 && Math.abs(A / 2) > L * L * 0.035) path.forEach(q => ring.add(q)); } else if (!path.includes(k)) go(k, L + E[k].len, [...path, k]); } }; go(i, e.len, [i]); });
  yield 68; yield* each(E, (e, i) => { if (ring.has(i) || !main(e)) return; for (const [d, n] of e.one ? [[1, e.b]] : [[1, e.b], [-1, e.a]]) if (OUT[n].some(([j]) => ring.has(j))) { const k = kerb(e, d > 0 ? e.len - 4 : 4, d); if (k) post(k, ['roundabout', 'giveway']); } });
  // 6. street name plates on corners
  yield 70; yield* each(city.nodes, (n, i) => {
    const by = new Map(); for (const [j, d] of OUT[i].concat(IN[i].map(([j, d]) => [j, -d]))) { const e = E[j]; if (main(e) && plateNo.has(e.name) && !by.has(e.name)) by.set(e.name, [e, d]); } if (by.size < 2) return;
    for (const [nm, [e, d]] of by) { if (!spaced(`n${nm}`, n[0], n[2], 70)) continue; const s = d > 0 ? 7 : e.len - 7; if (e.len < 12) continue;
      let wall = null; for (let a = 3; a < Math.min(e.len, 24) && !wall; a += 1.5) { along(e, d > 0 ? a : e.len - a, o); for (const sd of [1, -1]) { const q = W.near(o.x + o.rx * sd * e.w / 2, o.z + o.rz * sd * e.w / 2, 6.5, w => Math.abs(w.nx * o.rx + w.nz * o.rz) > 0.85 && w.b.h > 5 && w.L > 3); if (!q) continue; const end = (n[0] - q.ax) * q.dx + (n[2] - q.az) * q.dz > q.L / 2, s = end ? q.L - Math.min(0.72, q.L / 2) : Math.min(0.72, q.L / 2), x = q.ax + q.dx * s, z = q.az + q.dz * s, ux = x + q.nx * 0.7, uz = z + q.nz * 0.7; if (Math.hypot(x - n[0], z - n[2]) > 34 || !P.surf(ux, uz)) continue; wall = [x, P.y(ux, uz) + 3.5, z, q]; break; } }
      if (wall) { const [x, y, z, q] = wall, u = plateOff(plateNo.get(nm)); wplate.add(x + q.nx * 0.045, y, z + q.nz * 0.045, yawTo(q.nx, q.nz), 1, 1, 1, u[0], u[1]); stats.wallPlates = (stats.wallPlates ?? 0) + 1; continue; }
      const k = kerb(e, s, 1, 0.3, 0.5) ?? kerb(e, s, -1, 0.3, 0.5); if (!k) continue; const y = P.y(k.x, k.z), yaw = yawTo(-k.dz, k.dx), u = plateOff(plateNo.get(nm)); const refs = [[pole, pole.add(k.x, y - 0.05, k.z, yaw, 1, 2.75, 1)], [plate, plate.add(k.x, y + 2.6, k.z, yaw, 1, 1, 1, u[0], u[1])]]; P.occupy(k.x, k.z, 0.4); ctx.colliders.addCircle(k.x, k.z, 0.06, y - 1, y + 2.7, 'pole', { breakable: true, prop: { x: k.x, y, z: k.z, refs } }); stats.plates = (stats.plates ?? 0) + 1; }
  });
  // 7. direction boards
  yield 78; for (const [x, z, h, b] of SPOTS) { yield 0;
    const hx = Math.sin(h * Math.PI / 180), hz = -Math.cos(h * Math.PI / 180), q = roads.nearest(x, z, null, 60, e => main(e) && ['primary', 'secondary', 'tertiary', 'trunk', 'unclassified'].includes(e.cls)); if (!q) continue; const d = q.dirx * hx + q.dirz * hz > 0 ? 1 : -1; if (q.edge.one && d < 0) { stats.boardSkipped = (stats.boardSkipped ?? 0) + 1; continue; }
    let k = null; for (const f of [0, -6, 6, -12, 12, -20, 20]) if ((k = kerb(q.edge, q.s + f, d, 1.25, 1.75, 6))) break; if (!k) { stats.boardSkipped = (stats.boardSkipped ?? 0) + 1; continue; }
    const y = P.y(k.x, k.z), u = boardOff(b); board.add(k.x, y - 0.05, k.z, yawTo(-k.dx, -k.dz), 1, 1, 1, u[0], u[1]); for (const s of [-1, 1]) ctx.colliders.addCircle(k.x - k.dz * s, k.z + k.dx * s, 0.07, y - 1, y + 4, 'pole'); for (const s of [-3.5, 0, 3.5]) P.occupy(k.x + k.dx * s, k.z + k.dz * s, 1.4); stats.boards = (stats.boards ?? 0) + 1;
  }
  yield 83; stats.ring = ring.size; stats.dropped = drop; 
  /** the game may open one-way streets in both directions; their no-entry (and nothing else) signs then disappear */
  yield 85; const openStreets = opener(ctx, wrongWay, stats);
  return { pools: [pole, ...Object.values(faces), faceFar, plate, wplate, board], stats, placed, openStreets, wrongWay };
}
