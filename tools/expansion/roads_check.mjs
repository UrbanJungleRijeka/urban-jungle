// From the repo root: node tools/expansion/roads_check.mjs
// Exercise the real suspension and tyre contact at the seam, under a tunnel
// and on a raised deck, including the street collisions shipped to players.
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { Ground } from '../../src/core/ground.js';
import { Colliders } from '../../src/core/collide.js';
import { create as createVehicle } from '../../src/vehicle/physics.js';
import { createRoads } from '../../src/world/expansion/roads.js';
import { createSurface } from '../../src/world/expansion/surface.js';
import { regionalGraph } from '../../src/world/expansion/graph.js';
import { closeCore, reservePerimeter } from '../../src/world/streets/apron.js';
import { open } from '../../src/world/streets/pack.js';

function read(file, compressed = false) {
  const b = fs.readFileSync('public/data/' + file);
  const bytes = compressed ? gunzipSync(b) : b;
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}
globalThis.fetch = async url => ({ ok: true, arrayBuffer: async () => read(String(url).split('/').pop()) });
const city = JSON.parse(fs.readFileSync('public/data/city.json'));
const ground = new Ground(city, new Uint16Array(read('heights.bin')), new Uint8Array(read('wet.bin')));
assert(await ground.loadSurface('surface.bin'));
const tiles = JSON.parse(gunzipSync(fs.readFileSync('public/data/expansion/roads.bin')));
const paths = Object.values(tiles).flat();
const state = { throttle: 0, steer: 0, brake: 0 };
const ctx = {
  ground, city, colliders: new Colliders(), textures: { pbr: () => ({}) }, shared: { uWet: { value: 0 } },
  mods: { input: { state } }, settings: { handling: 'arcade' }, state: { paused: false },
  events: { on() {}, emit(name, event) { if (name === 'respawn') throw Error('Respawn ' + event.reason); } },
};
const api = createSurface(ctx, JSON.parse(fs.readFileSync('public/data/expansion/region.json')), read('expansion/terrain.bin', true));
const roads = createRoads(ctx, tiles, api);
api.road = roads.sample;
const at = p => Math.max(p[0] - 1370, -1370 - p[0], p[2] - 776, -832 - p[2]);
const length = (p, q) => Math.hypot(p[0]-q[0], p[2]-q[2]);
const arc = pts => pts.slice(1).reduce((s, p, k) => s + length(p,pts[k]), 0);
let count = 0, error = 0, samples = 0;
for (const row of paths) {
  for (const p of row[6]) {
    const [x,y,z] = p, q = roads.sample(x,z,y);
    assert(q && Number.isFinite(q.y) && Math.abs(y-q.y)<1.5, 'Invalid sample on ' + row[7]);
    samples++;
    if (Math.abs(at(p)) > .01) continue;
    error = Math.max(error, Math.abs(ground.sample(x,z,y).y - q.y));
    count++;
  }
}
assert(count >= 65 && error < .01, 'Seam disconnected from core terrain');
console.log(samples, 'road vertices,', count, 'seam points, max difference', error.toFixed(4), 'm');

// This used to pass with an empty core even when streets.bin sealed all exits.
const desktop = open(read('streets.bin', true)), phone = open(read('streets_base.bin', true));
assert.equal(desktop.info.apron.barriers, 0, 'Rebuild streets without city limits');
assert.equal(phone.info.apron.barriers, 0, 'Rebuild phone street tiles');
assert.deepEqual(phone.walls, desktop.walls, 'Phone and desktop collisions differ');
const { data: W, kinds } = desktop.walls;
for (let i = 0; i < W.length; i += 7) {
  ctx.colliders.addSegment(...W.slice(i, i + 6).map(v => v / 1000), kinds[W[i + 6]]);
}
const fallback = reservePerimeter({ ...ctx, colliders: new Colliders() });
assert(closeCore(ctx, fallback).barriers > 0 && fallback.length === 4 && fallback.every(o => !o.off));
const perimeter = reservePerimeter(ctx);
ground.region = api;
assert.equal(closeCore(ctx, perimeter), null, 'City limits enabled in the expanded world');
assert(perimeter.every(o => o.off), 'An invisible perimeter wall is active');
regionalGraph(ctx,tiles,api).install();
const car = await createVehicle(ctx);
function drive(way, crossing, inbound = false) {
  const options = paths.filter(q => q[7] === way && (!crossing || q[6].some(p => Math.abs(at(p)) < .01)));
  const picked = options.sort((a,b) => arc(b[6])-arc(a[6]))[0];
  assert(picked, 'Missing route ' + way);
  const path = picked[6].slice();
  if (crossing && Math.abs(at(path[0])) > .01) path.reverse();
  if (crossing) {
    const [x,y,z] = path[0], d = length(path[0],path[1]);
    path.unshift([x - 12*(path[1][0]-x)/d, y, z - 12*(path[1][2]-z)/d]);
    if (inbound) path.reverse();
  }
  const [x,y,z] = path[0], dx = path[1][0]-x, dz = path[1][2]-z;
  const total = arc(path), speed = crossing ? 10 : 11;
  car.reset({ x, z, y, heading: Math.atan2(dx, -dz) * 180/Math.PI, speed });
  const s = car.state;
  let i = 1, peak = 0;
  for (let tick = 0; i < path.length && tick < 60*2.5*total/speed; tick++) {
    const f = s.pos, p = path[i];
    if (Math.hypot(p[0]-f.x,p[2]-f.z)<7) { i++; continue; }
    const a = Math.atan2(p[0]-f.x, f.z-p[2]) - s.heading * Math.PI/180;
    state.steer = Math.min(.57, Math.max(-.57, Math.atan2(Math.sin(a),Math.cos(a))*1.28));
    state.throttle = Math.max(0, Math.min(.7, (speed-s.speed)*.23 + .085));
    state.brake = Math.max(0, Math.min(.5, (s.speed-speed)*.2));
    const old = f.y;
    car.update(1/60);
    assert(Number.isFinite(s.speed+s.pos.y) && !s.inWater, 'Bad pose on ' + way);
    peak = Math.max(peak, Math.abs(s.pos.y-old));
  }
  assert(i === path.length && peak < .1, 'Blocked route or vertical step on ' + way);
  if (crossing) assert.equal(api.outside(s.pos.x,s.pos.z), !inbound, 'Did not cross the old border on ' + way);
  console.log(way, picked[2], Math.round(total), 'm, largest vertical step at 60 Hz', peak.toFixed(3), 'm');
}
for (const id of [150277457,1414107277,99427094,99868375,808069444,171708641,171708620]) drive(id,true);
drive(150277457,true,true); // Krešimirova back into town
for (const id of [350363041,161458187,134451226,151155053,253831605]) drive(id,false);
roads.dispose();
