// Compare every race and drift layout before and after the navigation merge.
// Run from project root with node tools/expansion/network_check.mjs.
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { Ground } from '../../src/core/ground.js';
import { Colliders } from '../../src/core/collide.js';
import { RoadGraph } from '../../src/core/roads.js';
import { Nav } from '../../src/game/nav.js';
import { CIRCUITS, buildCircuit } from '../../src/game/circuits.js';
import { regionalGraph } from '../../src/world/expansion/graph.js';
import { createSurface } from '../../src/world/expansion/surface.js';
import { createRoads } from '../../src/world/expansion/roads.js';
import { findMapPose, findRoadPose } from '../../src/vehicle/phys/respawn.js';

const read = f => fs.readFileSync('public/data/' + f);
const bytes = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const city = JSON.parse(read('city.json'));
const ground = new Ground(city, new Uint16Array(bytes(read('heights.bin'))), new Uint8Array(bytes(read('wet.bin'))));
const roads = new RoadGraph(city);
const ctx = { city, ground, roads, mods: { game: { nav: new Nav(city,roads) } }, colliders: new Colliders(),
  textures: { pbr: () => ({}) }, shared: { uWet: { value: 0 } } };
globalThis.fetch = async f => ({ ok: true, arrayBuffer: async () => bytes(read(f)) });
assert(await ground.loadSurface('surface.bin'));
const lengths = () => CIRCUITS.map(c => buildCircuit(c,ctx,true).length);
const original = lengths();
const meta = JSON.parse(read('expansion/region.json'));
const api = createSurface(ctx, meta, bytes(gunzipSync(read('expansion/terrain.bin'))));
const tiles = JSON.parse(gunzipSync(read('expansion/roads.bin')));
const streets = createRoads(ctx, tiles, api);
api.road = streets.sample;
ctx.ground.region = api;
const net = regionalGraph(ctx,tiles,api);
net.install();
assert.deepEqual(lengths(), original, 'Arcade course length changed');
const nav = ctx.mods.game.nav;
assert(net.stats.connected / net.stats.edges > .97);
assert(ground.inBounds(0,0) && !ground.inBounds(-10000,-9000));
const centre = { x:-254, z:81.55 };
for (const [x,z] of [[-5008,-1399],[-8056,-2574],[1848,-193],[-7,-3996],[9251,3269],[-3222,-7300]]) {
  const b = { x, z }, f = nav.route(centre,b), r = nav.route(b,centre);
  assert(f?.length && r?.length, 'Unreachable road at ' + [x,z]);
  const reset = findRoadPose(ctx, x, null, z, 90);
  assert(reset && Math.hypot(x-reset.x,z-reset.z)<60 && Number.isFinite(reset.y));
  const pick = findMapPose(ctx, x, z, 90);
  assert(pick && Math.hypot(x-pick.pose.x,z-pick.pose.z) < 33, 'Map lane unavailable at '+[x,z]);
  assert.equal(pick.name,ctx.roads.nearest(x,z).edge.name);
  console.log(ctx.roads.nearest(x,z).edge.name, 'outbound and return metres', Math.round(f.length), Math.round(r.length));
}
const istarska = findMapPose(ctx,-5008.11,-1398.86,270);
assert(istarska.reverse && Math.abs(istarska.reverse.heading-istarska.pose.heading)>165);
assert.equal(findMapPose(ctx,0,3600,270),null,'No fallback when clicking the sea');
assert.equal(findMapPose(ctx,50000,50000,270),null,'Outside the polygon');
assert.equal(findMapPose(ctx,NaN,0,270),null);
console.log(original.length,'original courses unchanged',net.stats);
streets.dispose();
