// Run node tools/expansion/grade_check.mjs after changing the baked heights.
// Cross in both directions with normal suspension at speed. A frame-by-frame
// height bound alone can miss a car that has launched above the road.
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { Ground } from '../../src/core/ground.js';
import { Colliders } from '../../src/core/collide.js';
import { create as createVehicle } from '../../src/vehicle/physics.js';
import { createRoads } from '../../src/world/expansion/roads.js';
import { createSurface } from '../../src/world/expansion/surface.js';
import { regionalGraph } from '../../src/world/expansion/graph.js';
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
const desktop = open(read('streets.bin', true));
const { data: W, kinds } = desktop.walls;
for (let i = 0; i < W.length; i += 7) {
  ctx.colliders.addSegment(...W.slice(i, i + 6).map(v => v / 1000), kinds[W[i + 6]]);
}
ground.region = api;
regionalGraph(ctx,tiles,api).install();
const car = await createVehicle(ctx);

function check(way, reverse, speed, offset) {
  const candidates = paths.filter(q => q[7] === way && q[6].some(p=>Math.abs(at(p)) < .01));
  const path = candidates.sort((a,b)=>arc(b[6])-arc(a[6]))[0][6].slice();
  if(Math.abs(at(path[0])) > .01) path.reverse();
  const [x0,y0,z0] = path[0], L=length(path[0],path[1]);
  const dx=(path[1][0]-x0)/L, dz=(path[1][2]-z0)/L;
  const span=way===150277457 ? 23 : 15;
  path.unshift([x0-dx*span,y0,z0-dz*span]);
  const pieces = [];
  let distance=0;
  for(let i=1;i<path.length && distance < span+138;i++){
    const a=path[i-1], b=path[i], l=length(a,b);
    for(let k=0;k<l;k+=1){
      const x=a[0]+(b[0]-a[0])*k/l-offset*(b[2]-a[2])/l;
      const z=a[2]+(b[2]-a[2])*k/l+offset*(b[0]-a[0])/l;
      pieces.push([x,a[1]+(b[1]-a[1])*k/l,z]);
    }
    distance+=l;
  }
  if(reverse) pieces.reverse();
  const [x,y,z]=pieces[0], dir=Math.atan2(pieces[6][0]-x,z-pieces[6][2]);
  car.reset({x,y,z,heading:dir*180/Math.PI,speed});
  const s=car.state;
  let i=1, min=4, peak=0, pass=0;
  for (let tick=0;tick<1500 && i<pieces.length; tick++){
    const f=s.pos, p=pieces[i];
    if(Math.hypot(p[0]-f.x,p[2]-f.z)<speed*.62){i++;continue}
    const a=Math.atan2(p[0]-f.x,f.z-p[2])-s.heading*Math.PI/180;
    state.steer=Math.min(.57,Math.max(-.57,Math.atan2(Math.sin(a),Math.cos(a))*1.12));
    state.throttle=Math.max(0,Math.min(.7,(speed-s.speed)*.23+.085));
    state.brake=Math.max(0,Math.min(.5,(s.speed-speed)*.2));
    const old=f.y;
    car.update(1/120);
    const contacts=s.wheels.filter(w=>w.contact).length;
    min=Math.min(min,contacts);
    if (Math.abs(at([s.pos.x,0,s.pos.z])) < .4) pass = Math.max(pass,s.speed);
    peak=Math.max(peak,Math.abs(s.pos.y-old))
  }
  const id = [way, reverse ? 'in' : 'out', 'offset', offset].join(' ');
  assert(i===pieces.length && api.outside(s.pos.x,s.pos.z)!==reverse, 'Blocked crossing ' + id);
  assert(pass > speed*.70 && peak < .05, 'Speed loss or abrupt height step ' + id);
  assert(min >= 3, 'Lost wheel contact ' + id);
  if (way === 150277457) assert.equal(min,4,'Krešimirova tyre lift ' + id);
  console.log(id, Math.round(pass*3.6), 'km/h at seam, minimum grounded wheels', min);
}
for (const way of [150277457,1414107277,99427094,99868375,808069444,171708641,171708620])
 for(const reverse of [false,true]) check(way,reverse,way===150277457?25:18,0);
for (const lane of [-2,2]) for(const reverse of [false,true]) check(150277457,reverse,30,lane);
roads.dispose();