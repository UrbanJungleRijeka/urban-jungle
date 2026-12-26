// The world in squares of 50 m: stable names, what is in each, and the way from a player's position to a square. No browser, no packages.
// Name: E01 = x 0..50, W01 = x -50..0, S01 = z 0..50, N01 = z -50..0. It hangs on the origin of the map only, so it never changes when the map grows.
import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
export const SIZE = 50, AHEAD = 25, REACH = 85, NEAR_TRACK = 30;
const D2R = Math.PI / 180, two = n => String(n).padStart(2, '0'), r1 = v => Math.round(v * 10) / 10;

export const codeOf = (x, z) => { const i = Math.floor(x / SIZE), j = Math.floor(z / SIZE); return `${i < 0 ? 'W' + two(-i) : 'E' + two(i + 1)}-${j < 0 ? 'N' + two(-j) : 'S' + two(j + 1)}`; };
export const isCode = s => typeof s === 'string' && /^[EW]\d\d-[NS]\d\d$/.test(s);
export function boxOf(code) { const i = +code.slice(1, 3), j = +code.slice(5, 7), x0 = (code[0] === 'W' ? -i : i - 1) * SIZE, z0 = (code[4] === 'N' ? -j : j - 1) * SIZE; return [x0, z0, x0 + SIZE, z0 + SIZE]; }
export const aheadOf = (x, z, heading, d) => [x + Math.sin(heading * D2R) * d, z - Math.cos(heading * D2R) * d];

const inRing = (R, x, z) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > z) !== (R[j][1] > z) && x < (R[j][0] - R[i][0]) * (z - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; };
/** nearest point of an outline: [distance, x, z] */
export function toRing(R, x, z) { let b = [1e9, 0, 0]; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const dx = R[i][0] - R[j][0], dz = R[i][1] - R[j][1], t = Math.max(0, Math.min(1, ((x - R[j][0]) * dx + (z - R[j][1]) * dz) / (dx * dx + dz * dz || 1))), px = R[j][0] + dx * t, pz = R[j][1] + dz * t, d = Math.hypot(px - x, pz - z); if (d < b[0]) b = [d, px, pz]; } return b; }

export async function loadWorld(root) {
  const at = (...p) => path.join(root, ...p), buf = f => { const b = fs.readFileSync(at('public/data', f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, imp = f => import(pathToFileURL(at('src', f)).href);
  const city = JSON.parse(fs.readFileSync(at('public/data/city.json'), 'utf8')), M = city.meta, { Ground } = await imp('core/ground.js'), ground = new Ground(city, new Uint16Array(buf('heights.bin')), new Uint8Array(buf('wet.bin'))); // the ground first: it also changes a few streets
  const { RoadGraph } = await imp('core/roads.js'), roads = new RoadGraph(city);
  const S = new Map(), get = (x, z) => { if (x < M.x0 || x >= M.x1 || z < M.z0 || z >= M.z1) return null; const c = codeOf(x, z); let s = S.get(c); if (!s) S.set(c, s = { code: c, streets: new Map(), tracks: new Map(), houses: new Set(), landmarks: new Set(), points: {} }); return s; };
  const walk = (ax, az, bx, bz, f) => { const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 5)); for (let k = 0; k <= n; k++) f(ax + (bx - ax) * k / n, az + (bz - az) * k / n, L / (n + 1)); };
  for (const e of city.edges) for (let k = 1; k < e.pts.length; k++) walk(e.pts[k - 1][0], e.pts[k - 1][2], e.pts[k][0], e.pts[k][2], (x, z, l) => { const s = get(x, z), n = e.name || '(' + e.cls + ')'; if (s) s.streets.set(n, (s.streets.get(n) ?? 0) + l); });
  // houses that src/world/landmarks draws instead of src/world/buildings
  let skip = new Set(); try { skip = new Set(landmarkIds(new Uint8Array(buf('landmarks.bin')))); } catch (e) { console.error('sections: landmarks.bin not read, every house counts as "buildings":', e.message); }
  const houses = new Map(); for (const b of city.buildings) { houses.set(b.id, b); for (let i = 0, j = b.ring.length - 1; i < b.ring.length; j = i++) walk(b.ring[j][0], b.ring[j][1], b.ring[i][0], b.ring[i][1], (x, z) => { const s = get(x, z); if (s) (skip.has(b.id) ? s.landmarks : s.houses).add(b.id); }); }
  for (const p of city.points) { const s = get(p.x, p.z); if (s) s.points[p.kind] = (s.points[p.kind] ?? 0) + 1; }
  // circuits, with metres along the lap. Walls only move the racing line inside the road, so none are needed here
  const C = await imp('game/circuits.js'), keep = globalThis.fetch;
  globalThis.fetch = async u => ({ ok: true, arrayBuffer: async () => buf(String(u).split('/').pop()) }); try { if (!await ground.loadSurface('surface.bin')) await ground.buildSurfaceRaster(2); } finally { globalThis.fetch = keep; }
  const colliders = { query: () => [], addSegment() {}, addRing() {}, addCircle() {} }, tracks = [], lost = [];
  for (const d of C.CIRCUITS) try { const B = C.buildCircuit(d, { city, roads, ground, colliders }, true); tracks.push({ id: d.id, laps: B.laps ?? 1, length: B.length, step: B.step, n: B.n, c: B.c }); for (let i = 0; i < B.n; i++) { const s = get(B.c[i * 3], B.c[i * 3 + 2]), m = i * B.step; if (!s) continue; const q = s.tracks.get(d.id) ?? []; const l = q[q.length - 1]; if (l && m - l[1] <= 3 * B.step) l[1] = m; else q.push([m, m]); s.tracks.set(d.id, q); } } catch (e) { lost.push(d.id + ': ' + e.message); }
  if (lost.length) console.error('sections: circuits without metres:', lost.join(' | '));
  return { city, roads, houses, skip, sections: S, tracks, meta: M };
}
/** ids of the houses inside landmarks.bin (gzip( u32 length, JSON header, .. ), see src/world/landmarks/pack.js); only its header is read */
function landmarkIds(a) { const u = a[0] === 0x1f && a[1] === 0x8b ? zlib.gunzipSync(a) : Buffer.from(a), h = JSON.parse(u.toString('utf8', 4, 4 + u.readUInt32LE(0))); if (!Array.isArray(h.skip)) throw new Error('no list of houses in it'); return h.skip; }
/** circuits within NEAR_TRACK metres of a point: [{id, s}] */
export function tracksAt(W, x, z, reach = NEAR_TRACK) { const out = []; for (const t of W.tracks) { let b = reach, s = -1; for (let i = 0; i < t.n; i++) { const d = Math.hypot(t.c[i * 3] - x, t.c[i * 3 + 2] - z); if (d < b) { b = d; s = i * t.step; } } if (s >= 0) out.push({ id: t.id, s }); } return out; }
export function houseAt(W, x, z, reach = 2.5) { let b = null, d = reach; const near = new Set(); for (const [i, j] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) { const q = W.sections.get(codeOf(x + i, z + j)); if (q) for (const id of [...q.houses, ...q.landmarks]) near.add(id); }
  for (const id of near) { const h = W.houses.get(id); if (h.part) continue; const q = inRing(h.ring, x, z) ? 0 : toRing(h.ring, x, z)[0]; if (q < d || (q === 0 && !b)) { d = q; b = h; if (!q) break; } } return b; }

/** position + heading + faced point -> {code, x, z, faced, house, street, circuits, name}; null when the car is not on the map */
export function locate(W, pos, heading, face = null) {
  const M = W.meta, inside = (x, z) => x >= M.x0 && x < M.x1 && z >= M.z0 && z < M.z1; if (!inside(pos[0], pos[2])) return null;
  let x, z, faced = false; const d = face ? Math.hypot(face[0] - pos[0], face[2] - pos[2]) : 1e9;
  if (d <= REACH && inside(face[0], face[2])) { const k = d > 0.1 ? (d + 0.5) / d : 1; x = pos[0] + (face[0] - pos[0]) * k; z = pos[2] + (face[2] - pos[2]) * k; faced = true; } // half a metre into the thing, so that a wall on the border counts for its own side
  else [x, z] = aheadOf(pos[0], pos[2], heading, AHEAD);
  if (!inside(x, z)) { x = pos[0]; z = pos[2]; }
  const house = faced ? houseAt(W, x, z) : null, code = codeOf(x, z), circuits = tracksAt(W, pos[0], pos[2]);
  return { code, x: r1(x), z: r1(z), faced, house: house?.id ?? null, landmark: !!house && W.skip.has(house.id), circuits, name: placeName(W, x, z, house) };
}
/** "Riva 12, house 436632696" or "Riva" or "Korzo, near Trg Republike"; the code is added by whoever prints it */
export function placeName(W, x, z, house = null) {
  const s = W.roads.nearest(x, z, null, 60, e => !!e.name), street = s?.edge.name ?? null, bits = [];
  if (house?.name) bits.push(house.name); const own = house?.street && house.no ? `${house.street} ${house.no}` : null; bits.push(own ?? street ?? 'away from named streets'); if (house) bits.push(`house ${house.id}`); return bits.join(', ');
}
export function describe(W, code) {
  const s = W.sections.get(code), box = boxOf(code), x = box[0] + SIZE / 2, z = box[1] + SIZE / 2; if (!s) return { code, box, name: placeName(W, x, z), streets: [], circuits: [], houses: [], landmarks: [], owners: [] };
  const streets = [...s.streets].filter(q => q[0][0] !== '(').sort((a, b) => b[1] - a[1]).map(q => q[0]), named = [...s.landmarks].map(i => W.houses.get(i)).filter(h => h?.name).sort((a, b) => b.area - a.area)[0];
  const circuits = [...s.tracks].map(([id, q]) => ({ id, m: q.map(([a, b]) => [Math.round(a), Math.round(b)]) })).sort((a, b) => a.id < b.id ? -1 : 1), owners = [];
  if (s.streets.size) owners.push('streets', 'asphalt'); if (s.houses.size) owners.push('buildings'); if (s.landmarks.size) owners.push('landmarks'); if (s.points.tree) owners.push('flora'); if (Object.keys(s.points).some(k => k !== 'tree')) owners.push('props');
  return { code, box, name: [streets[0] ?? placeName(W, x, z), named?.name].filter(Boolean).join(', '), streets, circuits, houses: [...s.houses], landmarks: [...s.landmarks], owners };
}
