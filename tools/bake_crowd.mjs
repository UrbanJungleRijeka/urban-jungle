// The way of the crowd race (docs/ONLINE.md, "Crowd race"): Riva to Preluk on the game's own roads, and the places on the grid.
//   node tools/bake_crowd.mjs          after every change of roads.bin or of the centre's roads; then install the server folder again
//   node tools/bake_crowd.mjs --check  only says whether the file is still right
// Writes src/arcade/crowd_route.js and its copy server/crowd_route.js. .shots/world.json (node tools/bot.mjs dump) keeps the grid clear of posts and parked cars.
import fs from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { Ground } from '../src/core/ground.js'; import { Colliders } from '../src/core/collide.js'; import { RoadGraph } from '../src/core/roads.js'; import { Nav } from '../src/game/nav.js';
import { regionalGraph } from '../src/world/expansion/graph.js'; import { createSurface } from '../src/world/expansion/surface.js'; import { createRoads } from '../src/world/expansion/roads.js';
/** the start line is where free roam starts, the finish on the flat piece by the sea; the road goes on behind it, to brake */
const START = { x: -172, y: 1.9, z: 125, heading: 118 }, FINISH = { x: -8611, z: -2955 }, END = { x: -8616, z: -3088 }, BACK = ['Riva'], STEP = 10, ROWS = 20, ROW = 8, LANES = [-4.5, -1.5, 1.5, 4.5];
const read = f => fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url)), bytes = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), D = Math.PI / 180;
globalThis.fetch = async f => ({ ok: true, arrayBuffer: async () => bytes(read(f)) });
const city = JSON.parse(read('city.json')), ground = new Ground(city, new Uint16Array(bytes(read('heights.bin'))), new Uint8Array(bytes(read('wet.bin')))), roads = new RoadGraph(city), nav = new Nav(city, roads), ctx = { city, ground, roads, mods: { game: { nav } }, colliders: new Colliders(), textures: { pbr: () => ({}) }, shared: { uWet: { value: 0 } } };
if (!await ground.loadSurface('surface.bin')) throw new Error('surface.bin'); const api = createSurface(ctx, JSON.parse(read('expansion/region.json')), bytes(gunzipSync(read('expansion/terrain.bin')))), tiles = JSON.parse(gunzipSync(read('expansion/roads.bin'))); api.road = createRoads(ctx, tiles, api).sample; ground.region = api; regionalGraph(ctx, tiles, api).install();
const wf = new URL('../.shots/world.json', import.meta.url), world = fs.existsSync(wf) ? JSON.parse(fs.readFileSync(wf)).C : []; if (!world.length) console.warn('no .shots/world.json: the grid is not checked against posts and parked cars');

const r = nav.route(START, END), P = r.p, at = s => { const u = Math.min(r.n - 1.001, Math.max(0, s / r.step)), i = u | 0, t = u - i; return [0, 1, 2].map(k => P[i * 3 + k] * (1 - t) + P[i * 3 + 3 + k] * t); }, r1 = v => Math.round(v * 10) / 10;
const line = []; for (let s = 0; s <= r.length; s += STEP) line.push(at(s).map(v => Math.round(v))); let fin = 0, fd = 1e9; for (let s = r.length / 2; s < r.length; s += 1) { const p = at(s), d = Math.hypot(p[0] - FINISH.x, p[2] - FINISH.z); if (d < fd) { fd = d; fin = s; } }
// the grid: back from the start line along the same street
const grid = [], near = (x, z) => { let m = 9; for (const c of world) { let d; if (c[0]) d = Math.hypot(c[1] - x, c[2] - z) - c[3]; else { const vx = c[3] - c[1], vz = c[4] - c[2], l = vx * vx + vz * vz, t = l ? Math.max(0, Math.min(1, ((x - c[1]) * vx + (z - c[2]) * vz) / l)) : 0; d = Math.hypot(c[1] + vx * t - x, c[2] + vz * t - z); } if (d < m) m = d; } return m; };
let h = r.hops[0], id = h.id, s = h.s0; const walk = d => { s -= d; while (s < 0) { const e = nav.edges[id], n = nav.at_[e.a].map(q => q.id ?? q[0] ?? q).find(i => i !== id && nav.edges[i].b === e.a && BACK.includes(nav.edges[i].name)); if (n === undefined) return false; id = n; s += nav.edges[n].len; } return true; };
let blocked = 0; for (let k = 0; k < ROWS && walk(k ? ROW : 5); k++) { const c = nav.point(id, s, true), a = c.heading * D; for (const o of [1, 2, 0, 3].map(i => LANES[i])) { const x = c.x + Math.cos(a) * o, z = c.z + Math.sin(a) * o; if (Math.min(...[-1.5, 0, 1.5].map(f => near(x + Math.sin(a) * f, z - Math.cos(a) * f))) < 1.05) { blocked++; continue; } grid.push([r1(x), r1(ground.heightAt(x, z, c.y + 1)), r1(z), Math.round(c.heading), -(5 + k * ROW)]); } }
const text = `// written by tools/bake_crowd.mjs: the crowd race from the Riva to Preluk. One file for the game and for the service.
/** metres between two points of the line, and where the finish lies on it */
export const STEP = ${STEP}, FINISH = ${Math.round(fin)};
/** x y z in whole metres, from the start line on; it goes on behind the finish */
export const LINE = [${line.flat().join(',')}];
/** places on the grid, the best first: x, y, z, heading, metres from the start line */
export const GRID = [${grid.map(g => `[${g.join(',')}]`).join(',')}];
/** where the game's own guidance starts and ends */
export const FROM = ${JSON.stringify(START)}, TO = ${JSON.stringify(END)};
`, F = ['../src/arcade/crowd_route.js', '../server/crowd_route.js'].map(f => new URL(f, import.meta.url));
console.log(`${line.length} points, finish after ${Math.round(fin)} m (${fd.toFixed(1)} m from the mark), ${Math.round(r.length - fin)} m to brake, ${grid.length} places on the grid, ${blocked} left out, ${text.length} bytes`);
if (fin < 9000 || fd > 8 || grid.length < 40) { console.error('this is not the way it should be; nothing written'); process.exit(1); }
if (process.argv.includes('--check')) { const same = F.every(f => fs.existsSync(f) && fs.readFileSync(f, 'utf8') === text); console.log(same ? 'up to date' : 'OLD: run it without --check'); process.exit(same ? 0 : 1); }
for (const f of F) fs.writeFileSync(f, text);
